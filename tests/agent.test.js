import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { Agent } from '../src/agent/agent.js';
import { MockProvider } from '../src/llm/provider.js';
import { JsonMemoryStore } from '../src/memory/jsonMemory.js';
import { ToolRegistry } from '../src/tools/registry.js';
import { createCalculatorTool } from '../src/tools/calculator.js';
import { createMemoryTools } from '../src/tools/memoryTools.js';

describe('Single-Agent execution loop', () => {
  let tempDir;
  let memoryStore;
  let registry;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-fw-loop-'));
    memoryStore = new JsonMemoryStore(tempDir);
    registry = new ToolRegistry({ memoryStore });
    registry.register(createCalculatorTool());
    for (const tool of createMemoryTools(memoryStore)) {
      registry.register(tool);
    }
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('executes tool calls, observes results, persists conversation, and logs tool calls', async () => {
    const provider = new MockProvider([
      {
        content: null,
        toolCalls: [{ id: 'c1', name: 'calculator', arguments: { expression: '15 * 4' } }],
        usage: { total_tokens: 20 }
      },
      {
        content: '15 multiplied by 4 is 60.',
        toolCalls: [],
        usage: { total_tokens: 15 }
      }
    ]);

    const agent = new Agent({
      name: 'single-agent',
      llmProvider: provider,
      toolRegistry: registry,
      memoryStore,
      maxSteps: 5
    });

    const result = await agent.run('What is 15 * 4?', { conversationId: 'conv-1' });
    assert.equal(result.status, 'completed');
    assert.equal(result.answer, '15 multiplied by 4 is 60.');
    assert.equal(result.steps, 2);
    assert.equal(result.toolCalls.length, 1);
    assert.equal(result.toolCalls[0].result.value, 60);

    const saved = await memoryStore.getConversation('conv-1');
    assert.equal(saved.messages.length, 4); // user, assistant+toolCall, tool, assistant

    const logs = await memoryStore.readToolLogs(10);
    assert.equal(logs.length, 1);
    assert.equal(logs[0].toolName, 'calculator');
    assert.equal(logs[0].status, 'success');
  });

  it('pauses on destructive action and resumes after approval', async () => {
    await memoryStore.setMemoryKey('status', 'draft');

    const provider = new MockProvider([
      {
        content: null,
        toolCalls: [{ id: 'c1', name: 'memory_delete', arguments: { key: 'status' } }]
      },
      {
        content: 'Deleted the status key as approved.',
        toolCalls: []
      }
    ]);

    const agent = new Agent({
      name: 'single-agent',
      llmProvider: provider,
      toolRegistry: registry,
      memoryStore
    });

    const paused = await agent.run('Delete status from memory', { conversationId: 'conv-approve' });
    assert.equal(paused.status, 'approval_required');
    assert.equal(paused.pendingApproval.toolCall.name, 'memory_delete');

    const resumed = await agent.resolveApproval('conv-approve', {
      approvalId: paused.pendingApproval.id,
      approved: true
    });
    assert.equal(resumed.status, 'completed');
    assert.equal(resumed.answer, 'Deleted the status key as approved.');
    assert.equal(await memoryStore.getMemoryKey('status'), null);
  });

  it('stops when maxSteps is reached to prevent infinite loops', async () => {
    const provider = new MockProvider(() => ({
      content: null,
      toolCalls: [{ id: 'loop', name: 'calculator', arguments: { expression: '1 + 1' } }]
    }));

    const agent = new Agent({
      name: 'loopy',
      llmProvider: provider,
      toolRegistry: registry,
      memoryStore,
      maxSteps: 3
    });

    const result = await agent.run('Loop forever', { conversationId: 'conv-loop' });
    assert.equal(result.status, 'max_steps_reached');
    assert.equal(result.steps, 3);
    assert.equal(result.toolCalls.length, 3);
  });

  it('auto-continues when finishReason indicates token truncation and records agentFlow', async () => {
    const provider = new MockProvider([
      {
        content: '<html><body>Part 1 ',
        toolCalls: [],
        finishReason: 'MAX_TOKENS',
        usage: { promptTokenCount: 10, candidatesTokenCount: 20, totalTokenCount: 30 }
      },
      {
        content: 'Part 2</body></html>',
        toolCalls: [],
        finishReason: 'STOP',
        usage: { promptTokenCount: 15, candidatesTokenCount: 10, totalTokenCount: 25 }
      }
    ]);

    const agent = new Agent({
      name: 'coder',
      llmProvider: provider,
      toolRegistry: registry,
      memoryStore,
      maxSteps: 5
    });

    const result = await agent.run('Write full HTML', { conversationId: 'conv-continue' });
    assert.equal(result.status, 'completed');
    assert.equal(result.steps, 2);
    assert.equal(result.answer, '<html><body>Part 1 Part 2</body></html>');
    assert.equal(result.agentsUsed.length, 1);
    assert.equal(result.agentsUsed[0].name, 'coder');
    assert.equal(result.agentFlow.length, 2);
    assert.equal(result.agentFlow[0].status, 'continuing');
    assert.equal(result.agentFlow[1].status, 'completed');
  });
});
