import crypto from 'node:crypto';

const DEFAULT_SYSTEM_PROMPT = [
  'You are a helpful, precise AI assistant.',
  'Use available tools when needed to compute, read project files, search the web, or manage memory.',
  'Always ground your final answer in observed tool results and state clearly if something could not be verified.'
].join(' ');

function mergeUsage(acc, next = {}) {
  return {
    promptTokens: (acc.promptTokens ?? 0) + (next.prompt_tokens ?? next.promptTokenCount ?? next.promptTokens ?? 0),
    completionTokens: (acc.completionTokens ?? 0) + (next.completion_tokens ?? next.candidatesTokenCount ?? next.completionTokens ?? 0),
    totalTokens: (acc.totalTokens ?? 0) + (next.total_tokens ?? next.totalTokenCount ?? next.totalTokens ?? 0)
  };
}

function formatToolResultForHistory(toolName, payload) {
  if (toolName === 'delegate_task' && payload?.ok && payload.result) {
    return JSON.stringify({
      ok: true,
      result: {
        specialist: payload.result.specialist,
        status: payload.result.status,
        answer: payload.result.answer
      }
    });
  }
  return JSON.stringify(payload);
}
function isTruncatedFinishReason(reason) {
  if (typeof reason !== 'string') return false;
  const normalized = reason.trim().toLowerCase();
  return normalized === 'length' || normalized === 'max_tokens';
}

function summarizeAgentsUsed(primaryName, primarySteps, primaryToolCount, primaryStatus, toolTrace) {
  const byName = new Map();
  byName.set(primaryName, {
    name: primaryName,
    role: primaryName === 'manager' ? 'orchestrator' : 'primary',
    steps: primarySteps,
    toolCount: primaryToolCount,
    status: primaryStatus
  });

  for (const call of toolTrace) {
    if (call.toolName === 'delegate_task' && call.ok && call.result?.specialist) {
      const childAgents = Array.isArray(call.result.agentsUsed) && call.result.agentsUsed.length > 0
        ? call.result.agentsUsed
        : [{
            name: call.result.specialist,
            role: 'specialist',
            steps: call.result.steps ?? 1,
            toolCount: Array.isArray(call.result.toolCalls) ? call.result.toolCalls.length : 0,
            status: call.result.status ?? 'completed'
          }];

      for (const child of childAgents) {
        const existing = byName.get(child.name);
        if (existing) {
          existing.steps += child.steps ?? 0;
          existing.toolCount += child.toolCount ?? 0;
          existing.status = child.status ?? existing.status;
        } else {
          byName.set(child.name, {
            name: child.name,
            role: child.role === 'orchestrator' ? 'orchestrator' : 'specialist',
            steps: child.steps ?? 1,
            toolCount: child.toolCount ?? 0,
            status: child.status ?? 'completed'
          });
        }
      }
    }
  }

  return Array.from(byName.values());
}

/**
 * Reusable Agent with bounded tool-calling execution loop, JSON memory, and approval gating.
 */
export class Agent {
  constructor({
    name = 'assistant',
    systemPrompt = DEFAULT_SYSTEM_PROMPT,
    llmProvider,
    toolRegistry,
    memoryStore = null,
    allowedTools = null,
    maxSteps = 10,
    temperature = 0.2,
    maxTokens = null,
    historyLimit = null
  }) {
    if (!llmProvider) {
      throw new Error('Agent requires an llmProvider');
    }
    if (!toolRegistry) {
      throw new Error('Agent requires a toolRegistry');
    }
    this.name = name;
    this.systemPrompt = systemPrompt;
    this.llmProvider = llmProvider;
    this.toolRegistry = toolRegistry;
    this.memoryStore = memoryStore;
    this.allowedTools = allowedTools;
    this.maxSteps = maxSteps;
    this.temperature = temperature;
    this.maxTokens = maxTokens;
    this.historyLimit = historyLimit;
  }

  async run(userInput, { conversationId = crypto.randomUUID(), approvedAction = null, onEvent = null, signal = null } = {}) {
    if (typeof userInput !== 'string' || !userInput.trim()) {
      throw new Error('User input must be a non-empty string');
    }

    const conversation = this.memoryStore
      ? await this.memoryStore.getConversation(conversationId)
      : { id: conversationId, messages: [], pendingApproval: null };

    const history = [...conversation.messages, { role: 'user', content: userInput }];
    return this.#executeLoop({
      conversationId,
      history,
      startingStep: 1,
      approvedAction,
      onEvent,
      signal
    });
  }

  async resolveApproval(conversationId, { approvalId, approved }) {
    if (!this.memoryStore) {
      throw new Error('Cannot resolve approval without a memoryStore');
    }
    const conversation = await this.memoryStore.getConversation(conversationId);
    const pending = conversation.pendingApproval;
    if (!pending || pending.id !== approvalId) {
      throw new Error(`No matching pending approval "${approvalId}" for conversation "${conversationId}"`);
    }

    const history = [...conversation.messages];
    const toolCall = pending.toolCall;

    if (!approved) {
      const rejectionPayload = { ok: false, rejected: true, reason: 'User rejected destructive action.' };
      history.push({
        role: 'tool',
        toolCallId: toolCall.id,
        toolName: toolCall.name,
        content: JSON.stringify(rejectionPayload)
      });
      await this.memoryStore.appendToolLog({
        agentName: this.name,
        conversationId,
        toolName: toolCall.name,
        arguments: toolCall.arguments,
        status: 'rejected',
        outcome: rejectionPayload
      });
      await this.memoryStore.saveConversation({
        ...conversation,
        messages: history,
        pendingApproval: null
      });
      return this.#executeLoop({
        conversationId,
        history,
        startingStep: pending.step + 1
      });
    }

    return this.#executeLoop({
      conversationId,
      history,
      startingStep: pending.step,
      approvedAction: {
        toolCall,
        remainingToolCalls: pending.remainingToolCalls ?? []
      }
    });
  }

  async #executeLoop({ conversationId, history, startingStep = 1, approvedAction = null, onEvent = null, signal = null }) {
    let workingHistory = [...history];
    const toolTrace = [];
    const agentFlow = [];
    const answerSegments = [];
    let totalUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    const toolDefinitions = this.toolRegistry.listDefinitions(this.allowedTools);
    const checkAborted = () => {
      if (signal?.aborted) {
        throw signal.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError');
      }
    };

    // If resuming an approved destructive tool call, execute it first before continuing the loop.
    if (approvedAction?.toolCall) {
      const callsToRun = [approvedAction.toolCall, ...(approvedAction.remainingToolCalls ?? [])];
      for (let i = 0; i < callsToRun.length; i += 1) {
        checkAborted();
        const tc = callsToRun[i];
        const outcome = await this.#runToolCall(tc, { conversationId, approved: i === 0, onEvent, signal, step: startingStep });
        if (outcome.requiresApproval) {
          return this.#pauseForApproval({
            conversationId,
            workingHistory,
            step: startingStep,
            toolCall: tc,
            remainingToolCalls: callsToRun.slice(i + 1),
            toolTrace,
            agentFlow,
            totalUsage
          });
        }
        toolTrace.push({ step: startingStep, agentName: this.name, ...outcome.traceEntry });
        agentFlow.push({
          type: 'tool',
          agentName: this.name,
          step: startingStep,
          toolName: tc.name,
          ok: outcome.payload.ok,
          durationMs: outcome.traceEntry.durationMs
        });
        workingHistory = [
          ...workingHistory,
          {
            role: 'tool',
            toolCallId: tc.id,
            toolName: tc.name,
            content: formatToolResultForHistory(tc.name, outcome.payload)
          }
        ];
      }
      startingStep += 1;
    }

    for (let step = startingStep; step <= this.maxSteps; step += 1) {
      checkAborted();
      const recentHistory = this.historyLimit && workingHistory.length > this.historyLimit
        ? workingHistory.slice(-this.historyLimit)
        : workingHistory;
      const messages = [{ role: 'system', content: this.systemPrompt }, ...recentHistory];
      if (onEvent) onEvent({ type: 'step', agentName: this.name, step, maxSteps: this.maxSteps });

      const completionParams = {
        messages,
        tools: toolDefinitions,
        temperature: this.temperature,
        ...(this.maxTokens ? { maxTokens: this.maxTokens } : {}),
        ...(signal ? { signal } : {})
      };
      const completion = onEvent && typeof this.llmProvider.completeStream === 'function'
        ? await this.llmProvider.completeStream({
            ...completionParams,
            onToken: (text) => onEvent({ type: 'token', agentName: this.name, step, text }),
            onReasoning: (text) => onEvent({ type: 'reasoning', agentName: this.name, step, text })
          })
        : await this.llmProvider.complete(completionParams);

      totalUsage = mergeUsage(totalUsage, completion.usage);
      const toolCalls = completion.toolCalls ?? [];
      const truncated = toolCalls.length === 0 && isTruncatedFinishReason(completion.finishReason);

      workingHistory = [
        ...workingHistory,
        {
          role: 'assistant',
          content: completion.content ?? '',
          ...(toolCalls.length > 0 ? { toolCalls } : {})
        }
      ];

      agentFlow.push({
        type: 'step',
        agentName: this.name,
        step,
        status: toolCalls.length > 0 ? 'tool_use' : (truncated ? 'continuing' : 'completed'),
        toolNames: toolCalls.map((tc) => tc.name)
      });

      if (toolCalls.length === 0) {
        if (completion.content) {
          answerSegments.push(completion.content);
        }

        if (truncated && step < this.maxSteps) {
          workingHistory = [
            ...workingHistory,
            {
              role: 'user',
              content: 'Continue exactly from where you left off without repeating anything.'
            }
          ];
          continue;
        }

        const finalAnswer = answerSegments.join('');
        if (this.memoryStore) {
          await this.memoryStore.saveConversation({
            id: conversationId,
            messages: workingHistory,
            pendingApproval: null
          });
        }
        return {
          status: 'completed',
          agentName: this.name,
          conversationId,
          answer: finalAnswer,
          steps: step,
          toolCalls: toolTrace,
          agentsUsed: summarizeAgentsUsed(this.name, step, toolTrace.length, 'completed', toolTrace),
          agentFlow,
          usage: totalUsage,
          pendingApproval: null
        };
      }

      for (let i = 0; i < toolCalls.length; i += 1) {
        checkAborted();
        const tc = toolCalls[i];
        if (this.allowedTools && !this.allowedTools.includes(tc.name)) {
          const denied = { ok: false, error: `Tool "${tc.name}" is not permitted for agent "${this.name}"` };
          toolTrace.push({ step, agentName: this.name, toolName: tc.name, arguments: tc.arguments, durationMs: 0, ...denied });
          agentFlow.push({ type: 'tool', agentName: this.name, step, toolName: tc.name, ok: false, durationMs: 0 });
          workingHistory = [
            ...workingHistory,
            { role: 'tool', toolCallId: tc.id, toolName: tc.name, content: JSON.stringify(denied) }
          ];
          continue;
        }

        const outcome = await this.#runToolCall(tc, { conversationId, approved: false, onEvent, signal, step });
        if (outcome.requiresApproval) {
          return this.#pauseForApproval({
            conversationId,
            workingHistory,
            step,
            toolCall: tc,
            remainingToolCalls: toolCalls.slice(i + 1),
            toolTrace,
            agentFlow,
            totalUsage
          });
        }
        if (tc.name === 'delegate_task' && outcome.payload.ok && outcome.payload.result?.usage) {
          totalUsage = mergeUsage(totalUsage, outcome.payload.result.usage);
        }
        toolTrace.push({ step, agentName: this.name, ...outcome.traceEntry });
        agentFlow.push({
          type: 'tool',
          agentName: this.name,
          step,
          toolName: tc.name,
          ok: outcome.payload.ok,
          durationMs: outcome.traceEntry.durationMs,
          ...(tc.name === 'delegate_task' && outcome.payload.ok && outcome.payload.result
            ? {
                specialist: outcome.payload.result.specialist,
                specialistSteps: outcome.payload.result.steps,
                childFlow: outcome.payload.result.agentFlow ?? []
              }
            : {})
        });
        workingHistory = [
          ...workingHistory,
          {
            role: 'tool',
            toolCallId: tc.id,
            toolName: tc.name,
            content: formatToolResultForHistory(tc.name, outcome.payload)
          }
        ];
      }
    }

    if (this.memoryStore) {
      await this.memoryStore.saveConversation({
        id: conversationId,
        messages: workingHistory,
        pendingApproval: null
      });
    }

    return {
      status: 'max_steps_reached',
      agentName: this.name,
      conversationId,
      answer: answerSegments.length > 0
        ? `${answerSegments.join('')}\n\n[Stopped after reaching maximum execution steps (${this.maxSteps}).]`
        : `Stopped after reaching maximum execution steps (${this.maxSteps}).`,
      steps: this.maxSteps,
      toolCalls: toolTrace,
      agentsUsed: summarizeAgentsUsed(this.name, this.maxSteps, toolTrace.length, 'max_steps_reached', toolTrace),
      agentFlow,
      usage: totalUsage,
      pendingApproval: null
    };
  }

  async #runToolCall(toolCall, { conversationId, approved, onEvent = null, signal = null, step = 1 }) {
    const startedAt = Date.now();
    if (onEvent) {
      onEvent({
        type: 'tool_start',
        agentName: this.name,
        step,
        toolCallId: toolCall.id,
        toolName: toolCall.name,
        arguments: toolCall.arguments ?? {}
      });
    }

    const execution = await this.toolRegistry.execute(toolCall.name, toolCall.arguments, {
      agentName: this.name,
      conversationId,
      approved,
      onEvent,
      signal
    });

    const durationMs = Date.now() - startedAt;

    if (execution.requiresApproval) {
      if (onEvent) {
        onEvent({
          type: 'tool_end',
          agentName: this.name,
          step,
          toolCallId: toolCall.id,
          toolName: toolCall.name,
          ok: false,
          requiresApproval: true,
          durationMs
        });
      }
      return { requiresApproval: true };
    }

    const payload = execution.ok ? { ok: true, result: execution.result } : { ok: false, error: execution.error };
    if (onEvent) {
      onEvent({
        type: 'tool_end',
        agentName: this.name,
        step,
        toolCallId: toolCall.id,
        toolName: toolCall.name,
        ok: execution.ok,
        durationMs,
        ...(execution.ok ? {} : { error: execution.error })
      });
    }
    return {
      requiresApproval: false,
      payload,
      traceEntry: {
        toolName: toolCall.name,
        arguments: toolCall.arguments,
        durationMs,
        ...payload
      }
    };
  }

  async #pauseForApproval({
    conversationId,
    workingHistory,
    step,
    toolCall,
    remainingToolCalls,
    toolTrace,
    agentFlow = [],
    totalUsage
  }) {
    const pendingApproval = {
      id: crypto.randomUUID(),
      toolCall,
      remainingToolCalls,
      step,
      reason: `Tool "${toolCall.name}" requires user approval before execution.`
    };

    if (this.memoryStore) {
      await this.memoryStore.saveConversation({
        id: conversationId,
        messages: workingHistory,
        pendingApproval
      });
    }

    return {
      status: 'approval_required',
      agentName: this.name,
      conversationId,
      answer: null,
      steps: step,
      toolCalls: toolTrace,
      agentsUsed: summarizeAgentsUsed(this.name, step, toolTrace.length, 'approval_required', toolTrace),
      agentFlow,
      usage: totalUsage,
      pendingApproval
    };
  }
}
