import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;

function sanitizeId(id) {
  if (typeof id !== 'string' || !SAFE_ID_PATTERN.test(id)) {
    throw new Error(`Invalid conversation ID: "${id}"`);
  }
  return id;
}

async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

async function readJsonFile(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return fallback;
    }
    throw error;
  }
}

async function writeJsonFile(filePath, data) {
  await ensureDir(path.dirname(filePath));
  const tempPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tempPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await fs.rename(tempPath, filePath);
}

/**
 * JSON-file-backed store for conversations, key-value memory, and tool audit logs.
 */
export class JsonMemoryStore {
  constructor(dataDir) {
    this.dataDir = path.resolve(dataDir);
    this.conversationsDir = path.join(this.dataDir, 'conversations');
    this.memoryFile = path.join(this.dataDir, 'memory', 'store.json');
    this.studioFile = path.join(this.dataDir, 'memory', 'studio-prefs.json');
    this.logFile = path.join(this.dataDir, 'logs', 'tool-calls.jsonl');
  }

  conversationPath(conversationId) {
    const safeId = sanitizeId(conversationId);
    return path.join(this.conversationsDir, `${safeId}.json`);
  }

  async getConversation(conversationId) {
    const filePath = this.conversationPath(conversationId);
    const existing = await readJsonFile(filePath, null);
    if (existing) {
      return existing;
    }
    const now = new Date().toISOString();
    return {
      id: sanitizeId(conversationId),
      createdAt: now,
      updatedAt: now,
      messages: [],
      pendingApproval: null
    };
  }

  async saveConversation(conversation) {
    const safeId = sanitizeId(conversation.id);
    const updated = {
      ...conversation,
      id: safeId,
      updatedAt: new Date().toISOString(),
      messages: [...(conversation.messages ?? [])]
    };
    await writeJsonFile(this.conversationPath(safeId), updated);
    return updated;
  }

  async listConversations() {
    await ensureDir(this.conversationsDir);
    const entries = await fs.readdir(this.conversationsDir, { withFileTypes: true });
    const ids = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
      .map((entry) => entry.name.slice(0, -5));
    return ids.sort();
  }

  async deleteConversation(conversationId) {
    const filePath = this.conversationPath(conversationId);
    try {
      await fs.unlink(filePath);
      return { id: sanitizeId(conversationId), deleted: true };
    } catch (error) {
      if (error.code === 'ENOENT') {
        return { id: sanitizeId(conversationId), deleted: false };
      }
      throw error;
    }
  }

  async renameConversation(conversationId, title) {
    if (typeof title !== 'string' || !title.trim()) {
      throw new Error('Conversation title must be a non-empty string');
    }
    const existing = await this.getConversation(conversationId);
    if (existing.messages.length === 0 && !existing.pendingApproval) {
      throw new Error(`Conversation "${conversationId}" not found`);
    }
    const saved = await this.saveConversation({
      ...existing,
      customTitle: title.trim().slice(0, 120)
    });
    return {
      id: saved.id,
      title: saved.customTitle,
      updatedAt: saved.updatedAt,
      messageCount: saved.messages.length
    };
  }

  async listConversationSummaries() {
    const ids = await this.listConversations();
    const summaries = [];
    const subConvPattern = /^[a-zA-Z0-9-]+_[a-z0-9-]+_[0-9a-f]{8}$/i;
    for (const id of ids) {
      // Skip internal multi-agent sub-conversations from top-level history
      if (id.includes('_researcher_') || id.includes('_analyst_') || id.includes('_writer_') || subConvPattern.test(id)) {
        continue;
      }
      const conv = await readJsonFile(this.conversationPath(id), null);
      if (!conv || !Array.isArray(conv.messages) || conv.messages.length === 0) {
        continue;
      }
      const firstUser = conv.messages.find((m) => m.role === 'user' && typeof m.content === 'string');
      const fallbackTitle = firstUser
        ? firstUser.content.trim().slice(0, 64) + (firstUser.content.trim().length > 64 ? '…' : '')
        : id;
      const title = typeof conv.customTitle === 'string' && conv.customTitle.trim()
        ? conv.customTitle.trim()
        : fallbackTitle;
      summaries.push({
        id: conv.id,
        title,
        updatedAt: conv.updatedAt ?? conv.createdAt,
        messageCount: conv.messages.length
      });
    }
    return summaries.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  }

  async getAllMemory() {
    return readJsonFile(this.memoryFile, {});
  }

  async getMemoryKey(key) {
    if (typeof key !== 'string' || !key.trim()) {
      throw new Error('Memory key must be a non-empty string');
    }
    const store = await this.getAllMemory();
    return Object.hasOwn(store, key) ? store[key] : null;
  }

  async setMemoryKey(key, value) {
    if (typeof key !== 'string' || !key.trim()) {
      throw new Error('Memory key must be a non-empty string');
    }
    const store = await this.getAllMemory();
    const existed = Object.hasOwn(store, key);
    const nextStore = {
      ...store,
      [key]: {
        value,
        updatedAt: new Date().toISOString()
      }
    };
    await writeJsonFile(this.memoryFile, nextStore);
    return { key, existed, entry: nextStore[key] };
  }

  async deleteMemoryKey(key) {
    if (typeof key !== 'string' || !key.trim()) {
      throw new Error('Memory key must be a non-empty string');
    }
    const store = await this.getAllMemory();
    if (!Object.hasOwn(store, key)) {
      return { key, deleted: false };
    }
    const { [key]: _removed, ...rest } = store;
    await writeJsonFile(this.memoryFile, rest);
    return { key, deleted: true };
  }

  async appendToolLog(entry) {
    await ensureDir(path.dirname(this.logFile));
    const record = {
      timestamp: new Date().toISOString(),
      ...entry
    };
    await fs.appendFile(this.logFile, `${JSON.stringify(record)}\n`, 'utf8');
    return record;
  }

  async readToolLogs(limit = 50) {
    try {
      const raw = await fs.readFile(this.logFile, 'utf8');
      const lines = raw.split('\n').filter((line) => line.trim().length > 0);
      const sliced = limit > 0 ? lines.slice(-limit) : lines;
      return sliced.map((line) => JSON.parse(line));
    } catch (error) {
      if (error.code === 'ENOENT') {
        return [];
      }
      throw error;
    }
  }

  async getStudioState() {
    const raw = await readJsonFile(this.studioFile, {});
    return {
      scratchpad: typeof raw.scratchpad === 'string' ? raw.scratchpad : '',
      pinnedMoments: Array.isArray(raw.pinnedMoments) ? raw.pinnedMoments : [],
      favoriteAgents: Array.isArray(raw.favoriteAgents) ? raw.favoriteAgents : []
    };
  }

  async saveStudioState(patch = {}) {
    const current = await this.getStudioState();
    const next = {
      scratchpad: typeof patch.scratchpad === 'string'
        ? patch.scratchpad.slice(0, 20000)
        : current.scratchpad,
      pinnedMoments: Array.isArray(patch.pinnedMoments)
        ? patch.pinnedMoments.slice(0, 100)
        : current.pinnedMoments,
      favoriteAgents: Array.isArray(patch.favoriteAgents)
        ? Array.from(new Set(patch.favoriteAgents.filter((id) => typeof id === 'string' && id.trim()))).slice(0, 50)
        : current.favoriteAgents
    };
    await writeJsonFile(this.studioFile, next);
    return next;
  }

  async addPinnedMoment({ id, label = 'Assistant', text, conversationId = null }) {
    if (typeof text !== 'string' || !text.trim()) {
      throw new Error('Pinned text must be a non-empty string');
    }
    const current = await this.getStudioState();
    const pinId = typeof id === 'string' && id.trim() ? id.trim() : crypto.randomUUID().slice(0, 12);
    const entry = {
      id: pinId,
      label: String(label || 'Assistant').slice(0, 80),
      text: text.slice(0, 8000),
      conversationId: conversationId || null,
      createdAt: new Date().toISOString()
    };
    const filtered = current.pinnedMoments.filter((p) => p.id !== pinId);
    const saved = await this.saveStudioState({
      pinnedMoments: [entry, ...filtered].slice(0, 100)
    });
    return { pin: entry, studio: saved };
  }

  async deletePinnedMoment(pinId) {
    const current = await this.getStudioState();
    const next = current.pinnedMoments.filter((p) => p.id !== pinId);
    const removed = next.length !== current.pinnedMoments.length;
    const saved = await this.saveStudioState({ pinnedMoments: next });
    return { id: pinId, deleted: removed, studio: saved };
  }
}
