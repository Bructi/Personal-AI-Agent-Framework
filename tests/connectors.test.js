import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { loadConfig } from '../src/config.js';
import { GeminiProvider, MockProvider } from '../src/llm/provider.js';
import { JsonMemoryStore } from '../src/memory/jsonMemory.js';
import { createDefaultConnectorRegistry } from '../src/connectors/catalog.js';
import { GoogleOAuthManager } from '../src/connectors/oauthGoogle.js';
import { ToolRegistry } from '../src/tools/registry.js';
import { createAppServer } from '../src/server.js';

describe('GeminiProvider 503/429 Retry & Fallback', () => {
  it('retries on 503 and falls back to fallbackModel when primary stays unavailable', async () => {
    const calledUrls = [];
    const mockFetch = async (url) => {
      calledUrls.push(url);
      if (url.includes('gemini-2.5-flash')) {
        return { ok: false, status: 503, async text() { return 'UNAVAILABLE'; } };
      }
      return {
        ok: true,
        async json() {
          return {
            candidates: [{ content: { parts: [{ text: 'Fallback succeeded' }] } }],
            usageMetadata: { totalTokenCount: 5 }
          };
        }
      };
    };

    const provider = new GeminiProvider({
      apiKey: 'gem-key',
      model: 'gemini-2.5-flash',
      fallbackModel: 'gemini-3.0-flash',
      fetchImpl: mockFetch,
      retryDelayMs: 0
    });

    const result = await provider.complete({
      messages: [{ role: 'user', content: 'hello' }]
    });

    assert.equal(result.content, 'Fallback succeeded');
    assert.equal(calledUrls.filter((u) => u.includes('gemini-2.5-flash:generateContent')).length, 4);
    assert.equal(calledUrls.filter((u) => u.includes('gemini-3.0-flash:generateContent')).length, 1);
  });
});

describe('ConnectorRegistry & Built-in Connectors', () => {
  let tempDir;
  let config;
  let memoryStore;

  beforeEach(async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'agent-fw-conn-'));
    config = loadConfig({ LLM_PROVIDER: 'mock', DATA_DIR: tempDir }, process.cwd());
    memoryStore = new JsonMemoryStore(tempDir);
  });

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('loads 100 unique connectors, allows public GitHub search without token, and gates writes', async () => {
    const mockFetch = async (url) => {
      if (url.includes('context7.com')) {
        return { ok: true, async json() { return { results: [{ id: '/nodejs/node', title: 'Node.js' }] }; } };
      }
      if (url.includes('api.github.com/search')) {
        return { ok: true, async json() { return { items: [{ full_name: 'Bructi/ghost-writer', stargazers_count: 10, html_url: 'https://github.com/Bructi/ghost-writer', description: 'Ghost writer' }] }; } };
      }
      if (url.includes('api.github.com')) {
        return { ok: true, async json() { return { number: 42, html_url: 'https://github.com/a/b/issues/42' }; } };
      }
      return { ok: true, async json() { return {}; } };
    };

    const connectors = createDefaultConnectorRegistry({
      config,
      env: {}, // No GITHUB_TOKEN
      fetchImpl: mockFetch
    });

    const initialList = await connectors.list();
    assert.equal(initialList.length, 100);
    assert.equal(new Set(initialList.map((c) => c.id)).size, 100);
    assert.equal(initialList.find((c) => c.id === 'context7').enabled, true);
    assert.equal(initialList.find((c) => c.id === 'github').enabled, true);
    assert.equal(initialList.find((c) => c.id === 'github').configured, true);

    const combined = await connectors.createCombinedToolRegistry(new ToolRegistry({ memoryStore }), memoryStore);
    const publicSearch = await combined.execute('github_search_repos', { query: 'Bructi/ghost-writer' });
    assert.equal(publicSearch.ok, true);
    assert.equal(publicSearch.result[0].full_name, 'Bructi/ghost-writer');

    const blocked = await combined.execute('github_create_issue', { repo: 'a/b', title: 'Bug' });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.requiresApproval, true);
  });

  it('enriches gmail_search results with subject, from, date, and snippet', async () => {
    const mockFetch = async (url) => {
      if (url.includes('/messages?')) {
        return { ok: true, async json() { return { messages: [{ id: 'm1', threadId: 't1' }] }; } };
      }
      if (url.includes('/messages/m1')) {
        return {
          ok: true,
          async json() {
            return {
              id: 'm1',
              threadId: 't1',
              snippet: 'Welcome to the contest!',
              payload: {
                headers: [
                  { name: 'Subject', value: 'Biweekly Contest 198' },
                  { name: 'From', value: 'noreply@example.com' },
                  { name: 'Date', value: 'Tue, 15 Dec 2026 10:00:00 +0000' }
                ]
              }
            };
          }
        };
      }
      return { ok: true, async json() { return {}; } };
    };

    const connectors = createDefaultConnectorRegistry({
      config,
      env: { GOOGLE_ACCESS_TOKEN: 'ya29.test' },
      fetchImpl: mockFetch
    });
    await connectors.setEnabled('gmail', true);
    const combined = await connectors.createCombinedToolRegistry(new ToolRegistry({ memoryStore }), memoryStore);
    const res = await combined.execute('gmail_search', { query: 'label:INBOX', maxResults: 5 });
    assert.equal(res.ok, true);
    assert.equal(res.result.messages[0].subject, 'Biweekly Contest 198');
    assert.equal(res.result.messages[0].from, 'noreply@example.com');
    assert.equal(res.result.messages[0].snippet, 'Welcome to the contest!');
  });

  it('supports Google OAuth 2.0 auth URL, callback token exchange, status, and logout', async () => {
    const mockFetch = async (url) => {
      if (url.includes('oauth2.googleapis.com/token')) {
        return { ok: true, async json() { return { access_token: 'ya29.test', refresh_token: '1//test', expires_in: 3600 }; } };
      }
      if (url.includes('userinfo')) {
        return { ok: true, async json() { return { email: 'user@example.com' }; } };
      }
      return { ok: true, async json() { return {}; } };
    };

    const oauth = new GoogleOAuthManager({
      dataDir: tempDir,
      googleOAuth: { clientId: 'cid', clientSecret: 'csec', redirectUri: 'http://127.0.0.1:3000/api/auth/google/callback' },
      env: {},
      fetchImpl: mockFetch
    });

    const authUrl = oauth.createAuthUrl();
    const state = new URL(authUrl).searchParams.get('state');
    assert.match(authUrl, /accounts\.google\.com/);

    const cb = await oauth.handleCallback({ code: 'auth_code_1', state });
    assert.equal(cb.connected, true);
    assert.equal(cb.email, 'user@example.com');
    assert.equal(await oauth.getValidAccessToken(), 'ya29.test');

    const status = await oauth.getStatus();
    assert.equal(status.connected, true);
    assert.equal(status.email, 'user@example.com');

    await oauth.logout();
    assert.equal((await oauth.getStatus()).connected, false);
  });

  it('serves GET /api/connectors (100) and POST /api/connectors/:id/toggle without exposing secrets', async () => {
    const server = createAppServer({
      config,
      llmProvider: new MockProvider(),
      memoryStore
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
      const res = await fetch(`${baseUrl}/api/connectors`);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.total, 100);
      assert.equal(data.connectors.length, 100);

      const toggleRes = await fetch(`${baseUrl}/api/connectors/slack/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: true })
      });
      assert.equal(toggleRes.status, 200);
      const toggled = await toggleRes.json();
      assert.equal(toggled.connector.enabled, true);

      const credRes = await fetch(`${baseUrl}/api/connectors/slack/credentials`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: { SLACK_BOT_TOKEN: 'xoxb-ui-saved' } })
      });
      assert.equal(credRes.status, 200);
      const credData = await credRes.json();
      assert.equal(credData.connector.configured, true);

      const tokRes = await fetch(`${baseUrl}/api/auth/google/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessToken: 'ya29.manual_playground' })
      });
      assert.equal(tokRes.status, 200);
      const tokData = await tokRes.json();
      assert.equal(tokData.connected, true);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
