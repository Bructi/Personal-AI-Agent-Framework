import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { loadConfig } from '../src/config.js';
import { MockProvider } from '../src/llm/provider.js';
import { JsonMemoryStore } from '../src/memory/jsonMemory.js';
import { createAppServer } from '../src/server.js';
import { Agent } from '../src/agent/agent.js';
import { createDefaultToolRegistry } from '../src/tools/index.js';
import { createManagerAgent } from '../src/multiagent/manager.js';

describe('Studio Features (Streaming Telemetry, Abort, CRUD, Workflows, Workspace Files)', () => {
  let tempDir;
  let server;
  let baseUrl;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-fw-studio-'));
    const config = loadConfig(
      { LLM_PROVIDER: 'mock', LLM_MODEL: 'mock-model', DATA_DIR: tempDir },
      process.cwd()
    );
    const memoryStore = new JsonMemoryStore(tempDir);
    const provider = new MockProvider([
      {
        content: null,
        toolCalls: [{ id: 'tc1', name: 'calculator', arguments: { expression: '12 * 12' } }]
      },
      {
        content: '144',
        toolCalls: []
      }
    ]);

    server = createAppServer({ config, llmProvider: provider, memoryStore });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('emits tool_start, tool_end with durationMs, and supports AbortSignal cancellation', async () => {
    const config = loadConfig({ LLM_PROVIDER: 'mock', DATA_DIR: tempDir }, process.cwd());
    const memoryStore = new JsonMemoryStore(tempDir);
    const registry = createDefaultToolRegistry({ config, memoryStore });
    const provider = new MockProvider([
      { content: null, toolCalls: [{ id: 'c1', name: 'calculator', arguments: { expression: '3 + 4' } }] },
      { content: '7', toolCalls: [] }
    ]);
    const agent = new Agent({ llmProvider: provider, toolRegistry: registry, memoryStore });

    const events = [];
    const result = await agent.run('3 + 4?', { onEvent: (ev) => events.push(ev) });
    assert.equal(result.answer, '7');
    assert.equal(typeof result.toolCalls[0].durationMs, 'number');
    assert.ok(events.some((e) => e.type === 'tool_start' && e.toolName === 'calculator'));
    assert.ok(events.some((e) => e.type === 'tool_end' && e.toolName === 'calculator' && e.ok === true));

    const ac = new AbortController();
    ac.abort(new Error('User cancelled'));
    await assert.rejects(
      () => agent.run('abort me', { signal: ac.signal }),
      /User cancelled/
    );
  });

  it('propagates delegate_start and delegate_end events in Multi-Agent Manager', async () => {
    const config = loadConfig({ LLM_PROVIDER: 'mock', DATA_DIR: tempDir }, process.cwd());
    const memoryStore = new JsonMemoryStore(tempDir);
    const registry = createDefaultToolRegistry({ config, memoryStore });
    const provider = new MockProvider([
      { content: null, toolCalls: [{ id: 'd1', name: 'delegate_task', arguments: { specialist: 'analyst', task: 'Compute 9*9' } }] },
      { content: null, toolCalls: [{ id: 'c1', name: 'calculator', arguments: { expression: '9 * 9' } }] },
      { content: '81', toolCalls: [] },
      { content: 'Analyst verified: 81.', toolCalls: [] }
    ]);
    const manager = createManagerAgent({ llmProvider: provider, baseToolRegistry: registry, memoryStore });
    const events = [];
    const result = await manager.run('What is 9*9?', { onEvent: (e) => events.push(e) });
    assert.equal(result.answer, 'Analyst verified: 81.');
    assert.ok(events.some((e) => e.type === 'delegate_start' && e.specialist === 'analyst'));
    assert.ok(events.some((e) => e.type === 'delegate_end' && e.specialist === 'analyst'));
    assert.ok(events.some((e) => e.type === 'tool_start' && e.agentName === 'analyst' && e.toolName === 'calculator'));
  });

  it('supports conversation rename & delete, and memory create/update/delete', async () => {
    const chatRes = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Compute 12 * 12' })
    });
    const chatData = await chatRes.json();
    const convId = chatData.conversationId;

    const renameRes = await fetch(`${baseUrl}/api/conversations/${convId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Square of 12' })
    });
    assert.equal(renameRes.status, 200);
    const renameData = await renameRes.json();
    assert.equal(renameData.conversation.title, 'Square of 12');

    const delConvRes = await fetch(`${baseUrl}/api/conversations/${convId}`, { method: 'DELETE' });
    assert.equal(delConvRes.status, 200);
    const delConvData = await delConvRes.json();
    assert.equal(delConvData.deleted, true);

    const setMemRes = await fetch(`${baseUrl}/api/memory`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'studio_theme', value: 'obsidian' })
    });
    assert.equal(setMemRes.status, 200);

    const getMemRes = await fetch(`${baseUrl}/api/memory`);
    const { memory } = await getMemRes.json();
    assert.equal(memory.studio_theme.value, 'obsidian');

    const delMemRes = await fetch(`${baseUrl}/api/memory/studio_theme`, { method: 'DELETE' });
    assert.equal(delMemRes.status, 200);
    const delMemData = await delMemRes.json();
    assert.equal(delMemData.deleted, true);
  });

  it('supports built-in and custom workflows CRUD', async () => {
    const listRes = await fetch(`${baseUrl}/api/workflows`);
    assert.equal(listRes.status, 200);
    const { workflows } = await listRes.json();
    assert.ok(workflows.length >= 5);
    assert.ok(workflows.some((w) => w.id === 'codebase-audit' && w.builtin === true));

    const createRes = await fetch(`${baseUrl}/api/workflows`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Daily Digest',
        category: 'Ops',
        mode: 'single',
        prompt: 'Summarize recent logs.'
      })
    });
    assert.equal(createRes.status, 200);
    const { workflow } = await createRes.json();
    assert.equal(workflow.builtin, false);

    const delRes = await fetch(`${baseUrl}/api/workflows/${workflow.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
    const delData = await delRes.json();
    assert.equal(delData.deleted, true);
  });

  it('lists and safely reads workspace files while blocking traversal and .env', async () => {
    const listRes = await fetch(`${baseUrl}/api/files?q=package.json`);
    assert.equal(listRes.status, 200);
    const { files } = await listRes.json();
    assert.ok(files.some((f) => f.path === 'package.json'));

    const readRes = await fetch(`${baseUrl}/api/files/read?path=package.json`);
    assert.equal(readRes.status, 200);
    const file = await readRes.json();
    assert.match(file.content, /personal-ai-agent-framework/);

    const blockedTraversal = await fetch(`${baseUrl}/api/files/read?path=../secret.txt`);
    assert.equal(blockedTraversal.status, 403);

    const blockedEnv = await fetch(`${baseUrl}/api/files/read?path=.env`);
    assert.equal(blockedEnv.status, 403);
  });

  it('streams SSE tool_start, tool_end, and done events on /api/chat/stream', async () => {
    assert.equal(server.requestTimeout, 0);
    const res = await fetch(`${baseUrl}/api/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: '12 * 12?' })
    });
    assert.equal(res.status, 200);
    const raw = await res.text();
    assert.match(raw, /: connected/);
    assert.match(raw, /event: step/);
    assert.match(raw, /event: tool_start/);
    assert.match(raw, /event: tool_end/);
    assert.match(raw, /event: done/);
  });

  it('persists cozy studio scratchpad, favorite agents, and pinned moments', async () => {
    const putRes = await fetch(`${baseUrl}/api/studio`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scratchpad: 'Ideas for cozy agent workflows',
        favoriteAgents: ['architect', 'code-simplifier']
      })
    });
    assert.equal(putRes.status, 200);
    const putData = await putRes.json();
    assert.equal(putData.scratchpad, 'Ideas for cozy agent workflows');
    assert.deepEqual(putData.favoriteAgents, ['architect', 'code-simplifier']);

    const pinRes = await fetch(`${baseUrl}/api/studio/pins`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        label: 'The Visionary',
        text: 'Keep the architecture calm and modular.'
      })
    });
    assert.equal(pinRes.status, 200);
    const { pin } = await pinRes.json();
    assert.ok(pin.id);

    const getRes = await fetch(`${baseUrl}/api/studio`);
    const studio = await getRes.json();
    assert.equal(studio.pinnedMoments.length, 1);

    const delRes = await fetch(`${baseUrl}/api/studio/pins/${pin.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
    const delData = await delRes.json();
    assert.equal(delData.deleted, true);
    assert.equal(delData.studio.pinnedMoments.length, 0);
  });
});
