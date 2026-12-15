import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { loadAgentCatalog, searchAgentCatalog, getAgentFromCatalog } from '../src/agents/catalog.js';
import { MockProvider } from '../src/llm/provider.js';
import { JsonMemoryStore } from '../src/memory/jsonMemory.js';
import { ToolRegistry } from '../src/tools/registry.js';
import { createMemoryTools } from '../src/tools/memoryTools.js';
import { createManagerAgent } from '../src/multiagent/manager.js';
import { loadConfig } from '../src/config.js';
import { createAppServer } from '../src/server.js';

const ALLOWED_SANDBOX_TOOLS = new Set([
  'calculator',
  'read_file',
  'web_search',
  'memory_read',
  'memory_write',
  'generate_image',
  'generate_video'
]);

describe('200-Agent Catalog', () => {
  it('loads exactly 200 unique agents with valid codenames, categories, and sandboxed tools', () => {
    const catalog = loadAgentCatalog({ useCache: false });
    assert.equal(catalog.length, 200);

    const ids = new Set();
    for (const agent of catalog) {
      assert.ok(agent.id && typeof agent.id === 'string');
      assert.equal(ids.has(agent.id), false, `Duplicate agent ID: ${agent.id}`);
      ids.add(agent.id);
      assert.ok(agent.codename && typeof agent.codename === 'string');
      assert.ok(agent.category && typeof agent.category === 'string');
      assert.ok(agent.systemPrompt && agent.systemPrompt.length > 20);
      for (const tool of agent.allowedTools) {
        assert.ok(ALLOWED_SANDBOX_TOOLS.has(tool), `Disallowed tool ${tool} on ${agent.id}`);
      }
    }
  });

  it('searches agents by codename, ID, and category', () => {
    const catalog = loadAgentCatalog();
    const byCodename = searchAgentCatalog(catalog, { query: 'Aegis' });
    assert.ok(byCodename.some((a) => a.id === 'security-reviewer'));
    assert.ok(getAgentFromCatalog(catalog, 'architect'));
  });
});

describe('100-Agent Manager & HTTP API Integration', () => {
  let tempDir;
  let memoryStore;
  let server;
  let baseUrl;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-fw-cat-'));
    memoryStore = new JsonMemoryStore(tempDir);
    const config = loadConfig({ LLM_PROVIDER: 'mock', DATA_DIR: tempDir }, process.cwd());
    const provider = new MockProvider((params) => {
      const sys = params.messages[0]?.content ?? '';
      const last = params.messages.at(-1);
      if (sys.includes('Manager Agent')) {
        if (last.role === 'user') {
          return {
            content: null,
            toolCalls: [{ id: 's1', name: 'search_agents', arguments: { query: 'security' } }]
          };
        }
        if (last.role === 'tool' && last.toolName === 'search_agents') {
          return {
            content: null,
            toolCalls: [
              {
                id: 'd1',
                name: 'delegate_task',
                arguments: { specialist: 'security-reviewer', task: 'Review auth boundary' }
              }
            ]
          };
        }
        return { content: 'Security review completed via Aegis.', toolCalls: [] };
      }
      return { content: `Response from ${sys.slice(0, 30)}`, toolCalls: [] };
    });

    server = createAppServer({ config, llmProvider: provider, memoryStore });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('Manager discovers and delegates to any agent in the 100-agent catalog', async () => {
    const baseRegistry = new ToolRegistry({ memoryStore });
    for (const tool of createMemoryTools(memoryStore)) baseRegistry.register(tool);

    const provider = new MockProvider((params) => {
      const sys = params.messages[0]?.content ?? '';
      const last = params.messages.at(-1);
      if (sys.includes('Manager Agent')) {
        if (last.role === 'user') {
          return { content: null, toolCalls: [{ id: 's1', name: 'search_agents', arguments: { query: 'Aegis' } }] };
        }
        if (last.role === 'tool' && last.toolName === 'search_agents') {
          return {
            content: null,
            toolCalls: [{ id: 'd1', name: 'delegate_task', arguments: { specialist: 'security-reviewer', task: 'Audit' } }]
          };
        }
        return { content: 'Done via Aegis.', toolCalls: [] };
      }
      return { content: 'Aegis audit clear.', toolCalls: [] };
    });

    const manager = createManagerAgent({ llmProvider: provider, baseToolRegistry: baseRegistry, memoryStore });
    const res = await manager.run('Run a security audit');
    assert.equal(res.status, 'completed');
    assert.equal(res.answer, 'Done via Aegis.');
    assert.equal(res.toolCalls[0].toolName, 'search_agents');
    assert.equal(res.toolCalls[1].result.specialist, 'security-reviewer');
  });

  it('GET /api/agents returns 200 agents and POST /api/chat supports agentId', async () => {
    const listRes = await fetch(`${baseUrl}/api/agents`);
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.equal(listData.total, 200);

    const chatRes = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Check security', mode: 'single', agentId: 'security-reviewer' })
    });
    assert.equal(chatRes.status, 200);
    const chatData = await chatRes.json();
    assert.equal(chatData.agentName, 'security-reviewer');

    const missingRes = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Hi', mode: 'single', agentId: 'non-existent-agent' })
    });
    assert.equal(missingRes.status, 404);
  });
});
