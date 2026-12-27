import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { ToolRegistry } from '../tools/registry.js';

/**
 * Manages Claude-style Connectors, persisting enabled state in data/connectors/state.json
 * without ever storing secrets on disk or exposing them to the frontend.
 */
export class ConnectorRegistry {
  constructor({ dataDir, env = process.env, defaultEnabled = ['context7', 'github'] } = {}) {
    this.stateFile = path.join(path.resolve(dataDir), 'connectors', 'state.json');
    this.secretsFile = path.join(path.resolve(dataDir), 'connectors', 'secrets.json');
    this.env = env;
    this.runtimeSecrets = {};
    this.connectors = new Map();
    this.enabledIds = new Set(defaultEnabled);
    this.loaded = false;
  }

  register(connector) {
    if (!connector || typeof connector.id !== 'string' || !connector.id.trim()) {
      throw new Error('Connector must have a valid non-empty id');
    }
    this.connectors.set(connector.id, connector);
    return this;
  }

  async init() {
    if (this.loaded) return;
    try {
      const raw = await fs.readFile(this.stateFile, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.enabledIds)) {
        this.enabledIds = new Set(parsed.enabledIds);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    try {
      const rawSecrets = await fs.readFile(this.secretsFile, 'utf8');
      const parsedSecrets = JSON.parse(rawSecrets);
      if (parsedSecrets && typeof parsedSecrets === 'object') {
        this.runtimeSecrets = parsedSecrets;
        for (const [k, v] of Object.entries(parsedSecrets)) {
          if (!this.env[k] && typeof v === 'string' && v.trim()) {
            this.env[k] = v.trim();
          }
        }
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    this.loaded = true;
  }

  async setCredentials(connectorId, values = {}) {
    await this.init();
    const connector = this.connectors.get(connectorId);
    if (!connector) {
      const err = new Error(`Unknown connector: "${connectorId}"`);
      err.statusCode = 404;
      throw err;
    }
    const allowedKeys = new Set(connector.envVars ?? []);
    const nextSecrets = { ...this.runtimeSecrets };
    for (const [k, v] of Object.entries(values)) {
      if (allowedKeys.has(k) && typeof v === 'string' && v.trim()) {
        nextSecrets[k] = v.trim();
        this.env[k] = v.trim();
      }
    }
    this.runtimeSecrets = nextSecrets;
    await fs.mkdir(path.dirname(this.secretsFile), { recursive: true });
    const temp = `${this.secretsFile}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(temp, `${JSON.stringify(nextSecrets, null, 2)}\n`, 'utf8');
    await fs.rename(temp, this.secretsFile);
    this.enabledIds.add(connectorId);
    await this.#saveState();
    const all = await this.list();
    return all.find((c) => c.id === connectorId);
  }

  async #saveState() {
    await fs.mkdir(path.dirname(this.stateFile), { recursive: true });
    const temp = `${this.stateFile}.${crypto.randomUUID()}.tmp`;
    const payload = { enabledIds: Array.from(this.enabledIds).sort() };
    await fs.writeFile(temp, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    await fs.rename(temp, this.stateFile);
  }

  isConfigured(connector, { googleConnected = false } = {}) {
    const required = connector.envVars ?? [];
    if (required.length === 0) return true;
    if (googleConnected && required.includes('GOOGLE_ACCESS_TOKEN')) return true;
    return required.every((name) => Boolean((this.env[name] || '').trim()));
  }

  async list({ googleConnected = false } = {}) {
    await this.init();
    const out = [];
    for (const c of this.connectors.values()) {
      out.push({
        id: c.id,
        name: c.name,
        vendor: c.vendor,
        category: c.category,
        description: c.description,
        envVars: c.envVars ?? [],
        configured: this.isConfigured(c, { googleConnected }),
        enabled: this.enabledIds.has(c.id),
        tools: (c.tools ?? []).map((t) => ({
          name: t.name,
          description: t.description,
          destructive: Boolean(t.destructive)
        }))
      });
    }
    return out;
  }

  async setEnabled(connectorId, enabled) {
    await this.init();
    if (!this.connectors.has(connectorId)) {
      const err = new Error(`Unknown connector: "${connectorId}"`);
      err.statusCode = 404;
      throw err;
    }
    if (enabled) {
      this.enabledIds.add(connectorId);
    } else {
      this.enabledIds.delete(connectorId);
    }
    await this.#saveState();
    const all = await this.list();
    return all.find((c) => c.id === connectorId);
  }

  async createCombinedToolRegistry(baseRegistry, memoryStore, { onlyConfigured = false, googleConnected = false, allowToolNames = null } = {}) {
    await this.init();
    const combined = new ToolRegistry({ memoryStore });
    for (const tool of baseRegistry.tools.values()) {
      combined.register(tool);
    }
    const extraAllowed = allowToolNames instanceof Set ? allowToolNames : new Set(allowToolNames || []);
    for (const c of this.connectors.values()) {
      if (!this.enabledIds.has(c.id)) continue;
      const configured = this.isConfigured(c, { googleConnected });
      for (const tool of c.tools ?? []) {
        if (onlyConfigured && !configured && !extraAllowed.has(tool.name)) continue;
        combined.register(tool);
      }
    }
    return combined;
  }
}
