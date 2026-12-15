import crypto from 'node:crypto';

const DEFAULT_SYSTEM_PROMPT = [
  'You are a helpful, precise AI assistant.',
  'Use available tools when needed to compute, read project files, search the web, or manage memory.',
  'Always ground your final answer in observed tool results and state clearly if something could not be verified.'
].join(' ');

function mergeUsage(acc, next = {}) {
  return {
    promptTokens: (acc.promptTokens ?? 0) + (next.prompt_tokens ?? next.promptTokenCount ?? 0),
    completionTokens: (acc.completionTokens ?? 0) + (next.completion_tokens ?? next.candidatesTokenCount ?? 0),
    totalTokens: (acc.totalTokens ?? 0) + (next.total_tokens ?? next.totalTokenCount ?? 0)
  };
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
    temperature = 0.2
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
  }

  async run(userInput, { conversationId = crypto.randomUUID(), approvedAction = null } = {}) {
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
      approvedAction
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

  async #executeLoop({ conversationId, history, startingStep = 1, approvedAction = null }) {
    let workingHistory = [...history];
    const toolTrace = [];
    let totalUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    const toolDefinitions = this.toolRegistry.listDefinitions(this.allowedTools);

    // If resuming an approved destructive tool call, execute it first before continuing the loop.
    if (approvedAction?.toolCall) {
      const callsToRun = [approvedAction.toolCall, ...(approvedAction.remainingToolCalls ?? [])];
      for (let i = 0; i < callsToRun.length; i += 1) {
        const tc = callsToRun[i];
        const outcome = await this.#runToolCall(tc, {
          conversationId,
          approved: i === 0
        });
        if (outcome.requiresApproval) {
          return this.#pauseForApproval({
            conversationId,
            workingHistory,
            step: startingStep,
            toolCall: tc,
            remainingToolCalls: callsToRun.slice(i + 1),
            toolTrace,
            totalUsage
          });
        }
        toolTrace.push(outcome.traceEntry);
        workingHistory = [
          ...workingHistory,
          {
            role: 'tool',
            toolCallId: tc.id,
            toolName: tc.name,
            content: JSON.stringify(outcome.payload)
          }
        ];
      }
      startingStep += 1;
    }

    for (let step = startingStep; step <= this.maxSteps; step += 1) {
      const messages = [{ role: 'system', content: this.systemPrompt }, ...workingHistory];
      const completion = await this.llmProvider.complete({
        messages,
        tools: toolDefinitions,
        temperature: this.temperature
      });

      totalUsage = mergeUsage(totalUsage, completion.usage);
      const toolCalls = completion.toolCalls ?? [];

      workingHistory = [
        ...workingHistory,
        {
          role: 'assistant',
          content: completion.content ?? '',
          ...(toolCalls.length > 0 ? { toolCalls } : {})
        }
      ];

      if (toolCalls.length === 0) {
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
          answer: completion.content ?? '',
          steps: step,
          toolCalls: toolTrace,
          usage: totalUsage,
          pendingApproval: null
        };
      }

      for (let i = 0; i < toolCalls.length; i += 1) {
        const tc = toolCalls[i];
        if (this.allowedTools && !this.allowedTools.includes(tc.name)) {
          const denied = { ok: false, error: `Tool "${tc.name}" is not permitted for agent "${this.name}"` };
          toolTrace.push({ step, toolName: tc.name, arguments: tc.arguments, ...denied });
          workingHistory = [
            ...workingHistory,
            { role: 'tool', toolCallId: tc.id, toolName: tc.name, content: JSON.stringify(denied) }
          ];
          continue;
        }

        const outcome = await this.#runToolCall(tc, { conversationId, approved: false });
        if (outcome.requiresApproval) {
          return this.#pauseForApproval({
            conversationId,
            workingHistory,
            step,
            toolCall: tc,
            remainingToolCalls: toolCalls.slice(i + 1),
            toolTrace,
            totalUsage
          });
        }
        toolTrace.push({ step, ...outcome.traceEntry });
        workingHistory = [
          ...workingHistory,
          {
            role: 'tool',
            toolCallId: tc.id,
            toolName: tc.name,
            content: JSON.stringify(outcome.payload)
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
      answer: `Stopped after reaching maximum execution steps (${this.maxSteps}).`,
      steps: this.maxSteps,
      toolCalls: toolTrace,
      usage: totalUsage,
      pendingApproval: null
    };
  }

  async #runToolCall(toolCall, { conversationId, approved }) {
    const execution = await this.toolRegistry.execute(toolCall.name, toolCall.arguments, {
      agentName: this.name,
      conversationId,
      approved
    });

    if (execution.requiresApproval) {
      return { requiresApproval: true };
    }

    const payload = execution.ok ? { ok: true, result: execution.result } : { ok: false, error: execution.error };
    return {
      requiresApproval: false,
      payload,
      traceEntry: {
        toolName: toolCall.name,
        arguments: toolCall.arguments,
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
      usage: totalUsage,
      pendingApproval
    };
  }
}
