import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { loadConfig } from '../src/config.js';
import { MockProvider } from '../src/llm/provider.js';
import { JsonMemoryStore } from '../src/memory/jsonMemory.js';
import { createAppServer } from '../src/server.js';

describe('HTTP API Server & Web Interface', () => {
  let tempDir;
  let server;
  let baseUrl;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-fw-srv-'));
    const config = loadConfig(
      { LLM_PROVIDER: 'mock', LLM_API_KEY: 'super-secret-key', LLM_MODEL: 'mock-model', DATA_DIR: tempDir },
      process.cwd()
    );
    const memoryStore = new JsonMemoryStore(tempDir);
    const provider = new MockProvider([
      {
        content: null,
        toolCalls: [{ id: 'c1', name: 'calculator', arguments: { expression: '7 * 6' } }]
      },
      {
        content: 'The answer is 42.',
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

  it('serves health endpoint without exposing API keys', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.text();
    assert.equal(body.includes('super-secret-key'), false);
    const data = JSON.parse(body);
    assert.equal(data.ok, true);
    assert.equal(data.provider, 'mock');
  });

  it('handles /api/chat and records tool logs', async () => {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'What is 7 * 6?', mode: 'single' })
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, 'completed');
    assert.equal(data.answer, 'The answer is 42.');
    assert.equal(data.toolCalls[0].result.value, 42);

    const logsRes = await fetch(`${baseUrl}/api/logs`);
    const logsData = await logsRes.json();
    assert.equal(logsData.logs.length, 1);
  });

  it('serves static index.html and blocks static path traversal', async () => {
    const indexRes = await fetch(`${baseUrl}/`);
    assert.equal(indexRes.status, 200);
    const html = await indexRes.text();
    assert.match(html, /Personal AI Agent Framework/);

    const { port } = server.address();
    const status = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: '/%2e%2e/package.json', method: 'GET' }, (res) => {
        res.resume();
        resolve(res.statusCode);
      });
      req.on('error', reject);
      req.end();
    });
    assert.equal(status, 403);
  });

  it('serves /api/memory endpoint', async () => {
    const res = await fetch(`${baseUrl}/api/memory`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.deepEqual(data, { memory: {} });
  });

  it('lists and restores saved conversations via /api/conversations', async () => {
    const chatRes = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'What is 7 * 6?', mode: 'single' })
    });
    const chatData = await chatRes.json();

    const listRes = await fetch(`${baseUrl}/api/conversations`);
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.equal(listData.conversations.length, 1);
    assert.equal(listData.conversations[0].id, chatData.conversationId);

    const getRes = await fetch(`${baseUrl}/api/conversations/${chatData.conversationId}`);
    assert.equal(getRes.status, 200);
    const conv = await getRes.json();
    assert.equal(conv.messages.length, 4);
  });
});
