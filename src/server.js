import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadConfig } from './config.js';
import { createLLMProvider } from './llm/provider.js';
import { JsonMemoryStore } from './memory/jsonMemory.js';
import { createDefaultToolRegistry } from './tools/index.js';
import { Agent } from './agent/agent.js';
import { createManagerAgent } from './multiagent/manager.js';
import { loadAgentCatalog, searchAgentCatalog, getAgentFromCatalog } from './agents/catalog.js';
import { createDefaultConnectorRegistry } from './connectors/catalog.js';
import { GoogleOAuthManager } from './connectors/oauthGoogle.js';
import { searchPublicApis, executePublicApiUrl, LIVE_ENDPOINT_RECIPES } from './connectors/publicApis.js';
import { selectSmartAllowedTools } from './tools/smartRouter.js';
import { fetchWebPage } from './tools/browser.js';
import { listWorkflows, saveCustomWorkflow, deleteCustomWorkflow } from './workflows/catalog.js';
import { listProjectFiles, readProjectFileSafe } from './tools/workspaceFiles.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_PUBLIC_DIR = path.resolve(__dirname, '..', 'public');
const MAX_BODY_BYTES = 1024 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg'
};

const SAFE_MEDIA_FILE_PATTERN = /^[a-zA-Z0-9_-]+\.(png|jpg|jpeg|webp|mp4|mp3)$/;

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY'
  });
  res.end(body);
}

async function readJsonBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw new Error('Request body too large');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return {};
  return JSON.parse(raw);
}

async function serveStatic(res, publicDir, requestPath) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(requestPath);
  } catch {
    sendJson(res, 400, { error: 'Invalid URL encoding' });
    return;
  }
  const cleanPath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const resolved = path.resolve(publicDir, cleanPath);
  const relative = path.relative(publicDir, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }

  try {
    const content = await fs.readFile(resolved);
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY'
    });
    res.end(content);
  } catch (error) {
    if (error.code === 'ENOENT') {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }
    throw error;
  }
}

export function createAppServer({
  config = loadConfig(),
  llmProvider = null,
  memoryStore = null,
  fetchImpl = fetch,
  publicDir = DEFAULT_PUBLIC_DIR,
  catalog = loadAgentCatalog(),
  connectorRegistry = null,
  googleOAuthManager = null
} = {}) {
  const store = memoryStore ?? new JsonMemoryStore(config.dataDir);
  const provider = llmProvider ?? createLLMProvider(config.llm);
  const baseRegistry = createDefaultToolRegistry({ config, memoryStore: store, fetchImpl });
  const googleOAuth = googleOAuthManager ?? new GoogleOAuthManager({
    dataDir: config.dataDir,
    googleOAuth: config.googleOAuth,
    fetchImpl
  });
  const connectors = connectorRegistry ?? createDefaultConnectorRegistry({ config, fetchImpl, googleOAuth });

  const buildAgent = async (mode, agentId = null, { fast = false, userMessage = '' } = {}) => {
    const googleAuth = await googleOAuth.getStatus();
    const googleConnected = Boolean(googleAuth?.connected);
    const explicitPublicGoogleTools = new Set();
    if (/docs\.google\.com\/document\//i.test(userMessage)) explicitPublicGoogleTools.add('gdocs_read');
    if (/docs\.google\.com\/spreadsheets\//i.test(userMessage)) explicitPublicGoogleTools.add('gsheets_read');

    const registry = await connectors.createCombinedToolRegistry(baseRegistry, store, {
      onlyConfigured: true,
      googleConnected,
      allowToolNames: explicitPublicGoogleTools
    });
    const connectorList = await connectors.list({ googleConnected });
    const allToolNames = Array.from(registry.tools.keys());
    const allToolDefs = registry.listDefinitions();

    const commonOpts = {
      maxSteps: config.maxSteps,
      maxTokens: config.llm.maxTokens,
      historyLimit: config.llm.historyLimit ?? null
    };
    if (mode === 'multi') {
      return createManagerAgent({
        llmProvider: provider,
        baseToolRegistry: registry,
        memoryStore: store,
        maxSteps: config.maxSteps,
        catalog
      });
    }
    if (agentId) {
      const entry = getAgentFromCatalog(catalog, agentId);
      if (!entry) {
        const err = new Error(`Unknown agentId: "${agentId}"`);
        err.statusCode = 404;
        throw err;
      }
      const smartAllowed = fast
        ? []
        : selectSmartAllowedTools({
            userMessage,
            availableToolNames: allToolNames,
            toolDefinitions: allToolDefs,
            connectorsList: connectorList,
            googleConnected,
            baseAllowedTools: entry.allowedTools
          });
      return new Agent({
        name: entry.id,
        systemPrompt: entry.systemPrompt,
        llmProvider: provider,
        toolRegistry: registry,
        memoryStore: store,
        allowedTools: smartAllowed,
        ...commonOpts
      });
    }
    const smartAllowed = fast
      ? []
      : selectSmartAllowedTools({
          userMessage,
          availableToolNames: allToolNames,
          toolDefinitions: allToolDefs,
          connectorsList: connectorList,
          googleConnected
        });
    return new Agent({
      name: 'assistant',
      llmProvider: provider,
      toolRegistry: registry,
      memoryStore: store,
      allowedTools: smartAllowed,
      ...commonOpts
    });
  };

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const pathname = url.pathname;

      if (req.method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          ok: true,
          provider: config.llm.provider,
          model: config.llm.model,
          maxSteps: config.maxSteps,
          agentCount: catalog.length
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/agents') {
        const query = url.searchParams.get('q') ?? '';
        const category = url.searchParams.get('category') ?? '';
        const matches = searchAgentCatalog(catalog, { query, category });
        const categories = Array.from(new Set(catalog.map((a) => a.category))).sort();
        sendJson(res, 200, {
          total: catalog.length,
          count: matches.length,
          categories,
          agents: matches.map((a) => ({
            id: a.id,
            codename: a.codename,
            category: a.category,
            description: a.description,
            allowedTools: a.allowedTools,
            source: a.source
          }))
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/memory') {
        const memory = await store.getAllMemory();
        sendJson(res, 200, { memory });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/memory') {
        const body = await readJsonBody(req);
        if (typeof body.key !== 'string' || !body.key.trim()) {
          sendJson(res, 400, { error: 'key must be a non-empty string' });
          return;
        }
        const updated = await store.setMemoryKey(body.key.trim(), body.value ?? '');
        sendJson(res, 200, { ok: true, ...updated });
        return;
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/memory/')) {
        const key = decodeURIComponent(pathname.slice('/api/memory/'.length));
        if (!key.trim()) {
          sendJson(res, 400, { error: 'key is required' });
          return;
        }
        const result = await store.deleteMemoryKey(key);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/logs') {
        const limit = Number.parseInt(url.searchParams.get('limit') || '100', 10);
        const logs = await store.readToolLogs(Number.isFinite(limit) && limit > 0 ? limit : 100);
        sendJson(res, 200, { logs });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/conversations') {
        const conversations = await store.listConversationSummaries();
        sendJson(res, 200, { conversations });
        return;
      }

      if (req.method === 'GET' && pathname.startsWith('/api/conversations/')) {
        const id = decodeURIComponent(pathname.slice('/api/conversations/'.length));
        const conv = await store.getConversation(id);
        if (conv.messages.length === 0 && !conv.pendingApproval) {
          sendJson(res, 404, { error: `Conversation "${id}" not found` });
          return;
        }
        sendJson(res, 200, conv);
        return;
      }

      if (req.method === 'PATCH' && pathname.startsWith('/api/conversations/')) {
        const id = decodeURIComponent(pathname.slice('/api/conversations/'.length));
        const body = await readJsonBody(req);
        if (typeof body.title !== 'string' || !body.title.trim()) {
          sendJson(res, 400, { error: 'title must be a non-empty string' });
          return;
        }
        const summary = await store.renameConversation(id, body.title);
        sendJson(res, 200, { ok: true, conversation: summary });
        return;
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/conversations/')) {
        const id = decodeURIComponent(pathname.slice('/api/conversations/'.length));
        const result = await store.deleteConversation(id);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/workflows') {
        const workflows = await listWorkflows(config.dataDir);
        sendJson(res, 200, { workflows });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/workflows') {
        const body = await readJsonBody(req);
        const workflow = await saveCustomWorkflow(config.dataDir, body);
        sendJson(res, 200, { ok: true, workflow });
        return;
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/workflows/')) {
        const id = decodeURIComponent(pathname.slice('/api/workflows/'.length));
        const result = await deleteCustomWorkflow(config.dataDir, id);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/files') {
        const query = url.searchParams.get('q') ?? '';
        const files = await listProjectFiles(config.projectRoot, { query });
        sendJson(res, 200, { files });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/files/read') {
        const filePath = url.searchParams.get('path') ?? '';
        const file = await readProjectFileSafe(config.projectRoot, filePath);
        sendJson(res, 200, { ok: true, ...file });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/studio') {
        const studio = await store.getStudioState();
        sendJson(res, 200, studio);
        return;
      }

      if (req.method === 'PUT' && pathname === '/api/studio') {
        const body = await readJsonBody(req);
        const studio = await store.saveStudioState(body);
        sendJson(res, 200, { ok: true, ...studio });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/studio/pins') {
        const body = await readJsonBody(req);
        const result = await store.addPinnedMoment(body);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/studio/pins/')) {
        const id = decodeURIComponent(pathname.slice('/api/studio/pins/'.length));
        const result = await store.deletePinnedMoment(id);
        sendJson(res, 200, { ok: true, ...result });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/auth/google/status') {
        sendJson(res, 200, await googleOAuth.getStatus());
        return;
      }

      if (req.method === 'GET' && pathname === '/api/auth/google/start') {
        const authUrl = googleOAuth.createAuthUrl();
        res.writeHead(302, { Location: authUrl });
        res.end();
        return;
      }

      const enableGoogleConnectors = async () => {
        for (const id of ['google-drive', 'google-sheets-slides', 'gmail', 'google-calendar']) {
          if (connectors.connectors.has(id)) {
            await connectors.setEnabled(id, true);
          }
        }
      };

      if (req.method === 'GET' && pathname === '/api/auth/google/callback') {
        const code = url.searchParams.get('code') ?? '';
        const state = url.searchParams.get('state') ?? '';
        await googleOAuth.handleCallback({ code, state });
        await enableGoogleConnectors();
        res.writeHead(302, { Location: '/?google_auth=connected' });
        res.end();
        return;
      }

      if (req.method === 'POST' && pathname === '/api/auth/google/token') {
        const body = await readJsonBody(req);
        if (typeof body.accessToken !== 'string' || !body.accessToken.trim()) {
          sendJson(res, 400, { error: 'accessToken is required' });
          return;
        }
        const status = await googleOAuth.saveManualToken({ accessToken: body.accessToken });
        await enableGoogleConnectors();
        sendJson(res, 200, status);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/auth/google/logout') {
        sendJson(res, 200, await googleOAuth.logout());
        return;
      }

      if (req.method === 'GET' && pathname === '/api/connectors') {
        const [rawList, googleAuth] = await Promise.all([connectors.list(), googleOAuth.getStatus()]);
        const list = rawList.map((c) => {
          if (googleAuth.connected && (c.envVars ?? []).includes('GOOGLE_ACCESS_TOKEN')) {
            return { ...c, configured: true };
          }
          return c;
        });
        const categories = Array.from(new Set(list.map((c) => c.category))).sort();
        sendJson(res, 200, { total: list.length, categories, googleAuth, connectors: list });
        return;
      }

      if (req.method === 'POST' && pathname.startsWith('/api/connectors/') && pathname.endsWith('/credentials')) {
        const id = decodeURIComponent(pathname.slice('/api/connectors/'.length, -'/credentials'.length));
        const body = await readJsonBody(req);
        const updated = await connectors.setCredentials(id, body.values ?? {});
        sendJson(res, 200, { connector: updated });
        return;
      }

      if (req.method === 'POST' && pathname.startsWith('/api/connectors/') && pathname.endsWith('/toggle')) {
        const id = decodeURIComponent(pathname.slice('/api/connectors/'.length, -'/toggle'.length));
        const body = await readJsonBody(req);
        if (typeof body.enabled !== 'boolean') {
          sendJson(res, 400, { error: 'boolean enabled is required' });
          return;
        }
        const updated = await connectors.setEnabled(id, body.enabled);
        sendJson(res, 200, { connector: updated });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/public-apis') {
        const query = url.searchParams.get('q') ?? '';
        const category = url.searchParams.get('category') ?? '';
        const httpsOnly = url.searchParams.get('httpsOnly') === 'true';
        const corsOnly = url.searchParams.get('corsOnly') === 'true';
        const liveOnly = url.searchParams.get('liveOnly') === 'true';
        const limit = Number(url.searchParams.get('limit') ?? 40);
        const offset = Number(url.searchParams.get('offset') ?? 0);
        const result = searchPublicApis({ query, category, httpsOnly, corsOnly, liveOnly, limit, offset });
        sendJson(res, 200, {
          ...result,
          presets: LIVE_ENDPOINT_RECIPES
        });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/public-apis/test') {
        const body = await readJsonBody(req);
        if (typeof body.url !== 'string' || !body.url.trim()) {
          sendJson(res, 400, { error: 'url must be a non-empty string' });
          return;
        }
        const result = await executePublicApiUrl(body.url, {
          method: body.method || 'GET',
          params: body.params ?? null,
          fetchImpl
        });
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/browser/fetch') {
        const body = await readJsonBody(req);
        if (typeof body.url !== 'string' || !body.url.trim()) {
          sendJson(res, 400, { error: 'url must be a non-empty string' });
          return;
        }
        const page = await fetchWebPage(body.url, { fetchImpl });
        sendJson(res, 200, { ok: true, ...page });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/chat/stream') {
        const body = await readJsonBody(req);
        if (typeof body.message !== 'string' || !body.message.trim()) {
          sendJson(res, 400, { error: 'message must be a non-empty string' });
          return;
        }
        req.setTimeout?.(0);
        res.setTimeout?.(0);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Content-Type-Options': 'nosniff'
        });
        res.flushHeaders?.();
        try {
          res.write(': connected\n\n');
        } catch {
          // Ignore write errors if client closed immediately
        }

        const abortController = new AbortController();
        res.on('close', () => {
          if (!res.writableEnded) {
            abortController.abort(new Error('Client disconnected'));
          }
        });
        const writeEvent = (eventName, payload) => {
          if (res.writableEnded || abortController.signal.aborted) return;
          try {
            res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
          } catch {
            // Ignore socket write errors if client disconnected mid-write
          }
        };

        const heartbeat = setInterval(() => {
          if (res.writableEnded || abortController.signal.aborted) return;
          try {
            res.write(': ping\n\n');
          } catch {
            // Ignore socket write errors after close
          }
        }, 15_000);
        heartbeat.unref?.();

        try {
          const mode = body.mode === 'multi' ? 'multi' : 'single';
          const agent = await buildAgent(mode, body.agentId ?? null, {
            fast: Boolean(body.fast),
            userMessage: body.message.trim()
          });
          const result = await agent.run(body.message.trim(), {
            ...(body.conversationId ? { conversationId: body.conversationId } : {}),
            signal: abortController.signal,
            onEvent: (ev) => writeEvent(ev.type, ev)
          });
          writeEvent('done', result);
        } catch (err) {
          if (abortController.signal.aborted || err?.name === 'AbortError') {
            writeEvent('aborted', { aborted: true });
          } else {
            writeEvent('error', { error: err instanceof Error ? err.message : 'Streaming failed' });
          }
        } finally {
          clearInterval(heartbeat);
          if (!res.writableEnded) {
            res.end();
          }
        }
        return;
      }

      if (req.method === 'POST' && pathname === '/api/chat') {
        const body = await readJsonBody(req);
        if (typeof body.message !== 'string' || !body.message.trim()) {
          sendJson(res, 400, { error: 'message must be a non-empty string' });
          return;
        }
        req.setTimeout?.(0);
        res.setTimeout?.(0);
        const abortController = new AbortController();
        res.on('close', () => {
          if (!res.writableEnded) {
            abortController.abort(new Error('Client disconnected'));
          }
        });
        const mode = body.mode === 'multi' ? 'multi' : 'single';
        const agent = await buildAgent(mode, body.agentId ?? null, {
          fast: Boolean(body.fast),
          userMessage: body.message.trim()
        });
        const result = await agent.run(body.message.trim(), {
          ...(body.conversationId ? { conversationId: body.conversationId } : {}),
          signal: abortController.signal
        });
        if (!res.writableEnded) {
          sendJson(res, 200, result);
        }
        return;
      }

      if (req.method === 'POST' && pathname === '/api/approvals') {
        const body = await readJsonBody(req);
        if (!body.conversationId || !body.approvalId || typeof body.approved !== 'boolean') {
          sendJson(res, 400, { error: 'conversationId, approvalId, and boolean approved are required' });
          return;
        }
        const mode = body.mode === 'multi' ? 'multi' : 'single';
        const agent = await buildAgent(mode, body.agentId ?? null);
        const result = await agent.resolveApproval(body.conversationId, {
          approvalId: body.approvalId,
          approved: body.approved
        });
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'GET' && pathname.startsWith('/media/')) {
        const filename = pathname.slice('/media/'.length);
        if (!SAFE_MEDIA_FILE_PATTERN.test(filename)) {
          sendJson(res, 403, { error: 'Invalid media filename' });
          return;
        }
        const mediaDir = config.media?.dir ?? path.join(config.dataDir, 'media');
        const resolved = path.resolve(mediaDir, filename);
        try {
          const content = await fs.readFile(resolved);
          const ext = path.extname(filename).toLowerCase();
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
            'X-Content-Type-Options': 'nosniff',
            'X-Frame-Options': 'DENY'
          });
          res.end(content);
        } catch (err) {
          if (err.code === 'ENOENT') {
            sendJson(res, 404, { error: 'Media not found' });
            return;
          }
          throw err;
        }
        return;
      }

      if (req.method === 'GET') {
        const rawPath = (req.url ?? '/').split('?')[0];
        await serveStatic(res, publicDir, rawPath);
        return;
      }

      sendJson(res, 405, { error: 'Method not allowed' });
    } catch (error) {
      const status = error instanceof SyntaxError ? 400 : (error.statusCode ?? 500);
      if (!res.headersSent && !res.writableEnded) {
        sendJson(res, status, { error: error instanceof Error ? error.message : 'Internal server error' });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Disable Node's default 300s requestTimeout so long local LLM streams do not get cut mid-response
  server.requestTimeout = 0;
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 70_000;
  return server;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const config = loadConfig();
  const server = createAppServer({ config });
  server.listen(config.port, '127.0.0.1', () => {
    console.log(`Personal AI Agent Framework listening at http://127.0.0.1:${config.port}`);
  });
}
