import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { evaluateMathExpression, createCalculatorTool } from '../src/tools/calculator.js';
import { createFileReaderTool } from '../src/tools/fileReader.js';
import { createWebSearchTool } from '../src/tools/webSearch.js';
import { createMemoryTools } from '../src/tools/memoryTools.js';
import { createBrowserTool } from '../src/tools/browser.js';
import { ToolRegistry } from '../src/tools/registry.js';
import { JsonMemoryStore } from '../src/memory/jsonMemory.js';

describe('Calculator tool', () => {
  it('evaluates arithmetic expressions with precedence and functions', () => {
    assert.equal(evaluateMathExpression('(10 + 5) * 2 - 4 / 2'), 28);
    assert.equal(evaluateMathExpression('2 ^ 3 + sqrt(16)'), 12);
    assert.equal(evaluateMathExpression('max(3, 9, 2)'), 9);
  });

  it('rejects division by zero and unsafe identifiers', () => {
    assert.throws(() => evaluateMathExpression('10 / 0'), /Division by zero/);
    assert.throws(() => evaluateMathExpression('unknownFn(1)'), /Unknown function/);
    assert.throws(() => evaluateMathExpression('process.exit()'), /Invalid number|Unsupported/);
  });

  it('executes via tool interface', async () => {
    const tool = createCalculatorTool();
    const res = await tool.execute({ expression: '6 * 7' });
    assert.deepEqual(res, { expression: '6 * 7', value: 42 });
  });
});

describe('FileReader tool', () => {
  let tempDir;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-fw-files-'));
    await fs.writeFile(path.join(tempDir, 'notes.txt'), 'hello agent', 'utf8');
    await fs.writeFile(path.join(tempDir, '.env'), 'LLM_API_KEY=secret', 'utf8');
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('reads a file inside project root', async () => {
    const tool = createFileReaderTool({ projectRoot: tempDir });
    const res = await tool.execute({ filePath: 'notes.txt' });
    assert.equal(res.content, 'hello agent');
    assert.equal(res.filePath, 'notes.txt');
  });

  it('blocks path traversal outside project root', async () => {
    const tool = createFileReaderTool({ projectRoot: tempDir });
    await assert.rejects(() => tool.execute({ filePath: '../outside.txt' }), /outside the project directory/);
  });

  it('blocks reading .env secret files', async () => {
    const tool = createFileReaderTool({ projectRoot: tempDir });
    await assert.rejects(() => tool.execute({ filePath: '.env' }), /protected environment file/);
  });
});

describe('WebSearch tool', () => {
  it('queries Tavily-compatible search API and normalizes results', async () => {
    const mockFetch = async () => ({
      ok: true,
      async json() {
        return {
          results: [{ title: 'Node.js', url: 'https://nodejs.org', content: 'JS runtime' }]
        };
      }
    });
    const tool = createWebSearchTool({
      searchConfig: { provider: 'tavily', apiKey: 'test-key' },
      fetchImpl: mockFetch
    });
    const res = await tool.execute({ query: 'nodejs' });
    assert.equal(res.provider, 'tavily');
    assert.equal(res.results.length, 1);
    assert.equal(res.results[0].title, 'Node.js');
  });

  it('fails clearly when SEARCH_API_KEY is missing', async () => {
    const tool = createWebSearchTool({ searchConfig: { provider: 'tavily', apiKey: '' } });
    await assert.rejects(() => tool.execute({ query: 'nodejs' }), /SEARCH_API_KEY is not configured/);
  });
});

describe('Memory tools & ToolRegistry approval gate', () => {
  let tempDir;
  let memoryStore;
  let registry;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-fw-mem-'));
    memoryStore = new JsonMemoryStore(tempDir);
    registry = new ToolRegistry({ memoryStore });
    for (const tool of createMemoryTools(memoryStore)) {
      registry.register(tool);
    }
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('allows creating a new memory key without approval, but requires approval to overwrite or delete', async () => {
    const createRes = await registry.execute('memory_write', { key: 'goal', value: 'ship v1' });
    assert.equal(createRes.ok, true);

    const overwriteBlocked = await registry.execute('memory_write', { key: 'goal', value: 'ship v2' });
    assert.equal(overwriteBlocked.ok, false);
    assert.equal(overwriteBlocked.requiresApproval, true);

    const overwriteApproved = await registry.execute(
      'memory_write',
      { key: 'goal', value: 'ship v2' },
      { approved: true }
    );
    assert.equal(overwriteApproved.ok, true);

    const deleteBlocked = await registry.execute('memory_delete', { key: 'goal' });
    assert.equal(deleteBlocked.requiresApproval, true);

    const deleteApproved = await registry.execute('memory_delete', { key: 'goal' }, { approved: true });
    assert.equal(deleteApproved.ok, true);
    assert.equal(deleteApproved.result.deleted, true);
  });
});

describe('Browser tool (web_browse)', () => {
  it('extracts title, clean text, and links from HTML pages', async () => {
    const mockFetch = async () => ({
      ok: true,
      status: 200,
      url: 'https://example.com/docs',
      headers: new Map([['content-type', 'text/html; charset=utf-8']]),
      text: async () =>
        '<html><head><title>Example Docs</title><script>evil()</script></head>' +
        '<body><h1>Welcome</h1><p>Read <a href="/guide">the guide</a>.</p></body></html>'
    });

    const browser = createBrowserTool({ fetchImpl: mockFetch });
    const res = await browser.execute({ url: 'https://example.com/docs' });
    assert.equal(res.title, 'Example Docs');
    assert.ok(res.text.includes('Welcome'));
    assert.ok(!res.text.includes('evil()'));
    assert.equal(res.links.length, 1);
    assert.equal(res.links[0].url, 'https://example.com/guide');
  });

  it('blocks localhost and private IP addresses to prevent SSRF', async () => {
    const browser = createBrowserTool({ fetchImpl: async () => { throw new Error('Should not fetch'); } });
    await assert.rejects(() => browser.execute({ url: 'http://127.0.0.1:3000/api/health' }), /blocked/i);
    await assert.rejects(() => browser.execute({ url: 'http://localhost:8080' }), /blocked/i);
    await assert.rejects(() => browser.execute({ url: 'http://192.168.1.10/admin' }), /blocked/i);
    await assert.rejects(() => browser.execute({ url: 'file:///etc/passwd' }), /protocol/i);
  });
});
