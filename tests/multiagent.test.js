import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { MockProvider } from '../src/llm/provider.js';
import { JsonMemoryStore } from '../src/memory/jsonMemory.js';
import { ToolRegistry } from '../src/tools/registry.js';
import { createCalculatorTool } from '../src/tools/calculator.js';
import { createMemoryTools } from '../src/tools/memoryTools.js';
import { createManagerAgent } from '../src/multiagent/manager.js';

describe('Multi-Agent Manager & Specialists', () => {
  let tempDir;
  let memoryStore;
  let baseRegistry;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-fw-multi-'));
    memoryStore = new JsonMemoryStore(tempDir);
    baseRegistry = new ToolRegistry({ memoryStore });
    baseRegistry.register(createCalculatorTool());
    for (const tool of createMemoryTools(memoryStore)) {
      baseRegistry.register(tool);
    }
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('delegates subtasks to analyst and writer and synthesizes the final response', async () => {
    const provider = new MockProvider((params) => {
      const system = params.messages[0]?.content ?? '';
      const lastMsg = params.messages.at(-1);

      if (system.includes('Manager Agent')) {
        if (lastMsg.role === 'user') {
          return {
            content: null,
            toolCalls: [
              {
                id: 'm1',
                name: 'delegate_task',
                arguments: { specialist: 'analyst', task: 'Calculate 25 * 4' }
              }
            ]
          };
        }
        if (lastMsg.role === 'tool' && lastMsg.toolName === 'delegate_task') {
          const parsed = JSON.parse(lastMsg.content);
          if (parsed.result?.specialist === 'analyst') {
            return {
              content: null,
              toolCalls: [
                {
                  id: 'm2',
                  name: 'delegate_task',
                  arguments: {
                    specialist: 'writer',
                    task: 'Summarize the result',
                    context: parsed.result.answer
                  }
                }
              ]
            };
          }
          return {
            content: `Final Report: ${parsed.result.answer}`,
            toolCalls: []
          };
        }
      }

      if (system.includes('Analyst specialist')) {
        if (lastMsg.role === 'user') {
          return {
            content: null,
            toolCalls: [{ id: 'a1', name: 'calculator', arguments: { expression: '25 * 4' } }]
          };
        }
        return { content: 'Computed value is 100.', toolCalls: [] };
      }

      if (system.includes('Writer specialist')) {
        return { content: 'The verified calculation yields 100.', toolCalls: [] };
      }

      return { content: 'Fallback response', toolCalls: [] };
    });

    const manager = createManagerAgent({
      llmProvider: provider,
      baseToolRegistry: baseRegistry,
      memoryStore,
      maxSteps: 8
    });

    const result = await manager.run('Compute 25 * 4 and write a summary.', { conversationId: 'multi-1' });
    assert.equal(result.status, 'completed');
    assert.equal(result.answer, 'Final Report: The verified calculation yields 100.');
    assert.equal(result.toolCalls.length, 2);
    assert.equal(result.toolCalls[0].result.specialist, 'analyst');
    assert.equal(result.toolCalls[1].result.specialist, 'writer');
    assert.deepEqual(
      result.agentsUsed.map((a) => a.name),
      ['manager', 'analyst', 'writer']
    );
    assert.ok(result.agentFlow.some((node) => node.type === 'tool' && node.specialist === 'analyst' && node.childFlow.length > 0));
  });
});
