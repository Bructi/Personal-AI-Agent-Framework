import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IMPORTED_AGENT_META, CURATED_AGENTS } from './curatedAgents.js';
import { EXPANSION_AGENTS } from './expansionAgents.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_AGENTS_DIR = path.resolve(__dirname, '..', '..', '.agents', 'agents');

const TOOL_MAP = {
  read: 'read_file',
  view_file: 'read_file',
  read_file: 'read_file',
  grep: 'read_file',
  grep_search: 'read_file',
  glob: 'read_file',
  find_by_name: 'read_file',
  websearch: 'web_search',
  web_search: 'web_search',
  search_web: 'web_search',
  calculator: 'calculator',
  memory_read: 'memory_read',
  memory_write: 'memory_write'
};

function parseFrontmatter(markdown) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) {
    return { meta: {}, body: markdown.trim() };
  }

  const rawYaml = match[1];
  const body = match[2].trim();
  const meta = {};
  let currentListKey = null;

  for (const line of rawYaml.split(/\r?\n/)) {
    const listItem = line.match(/^\s*-\s+(.+)$/);
    if (listItem && currentListKey) {
      meta[currentListKey].push(listItem[1].trim().replace(/^["']|["']$/g, ''));
      continue;
    }

    const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (kv) {
      const key = kv[1];
      const val = kv[2].trim().replace(/^["']|["']$/g, '');
      if (val === '') {
        meta[key] = [];
        currentListKey = key;
      } else {
        meta[key] = val;
        currentListKey = null;
      }
    }
  }

  return { meta, body };
}

function mapTools(rawTools) {
  const list = Array.isArray(rawTools)
    ? rawTools
    : typeof rawTools === 'string'
      ? rawTools.split(',').map((t) => t.trim())
      : [];

  const mapped = new Set(['memory_read']);
  for (const item of list) {
    const normalized = TOOL_MAP[item.toLowerCase()];
    if (normalized) {
      mapped.add(normalized);
    }
  }
  return Array.from(mapped);
}

let cachedCatalog = null;

/**
 * Loads and caches the 100-agent roster (68 imported from .agents/agents + 32 curated).
 */
export function loadAgentCatalog({ agentsDir = DEFAULT_AGENTS_DIR, useCache = true } = {}) {
  if (useCache && cachedCatalog && agentsDir === DEFAULT_AGENTS_DIR) {
    return cachedCatalog;
  }

  const byId = new Map();

  if (fs.existsSync(agentsDir)) {
    const files = fs.readdirSync(agentsDir)
      .filter((name) => name.endsWith('.md'))
      .sort();

    for (const fileName of files) {
      const id = fileName.slice(0, -3);
      const raw = fs.readFileSync(path.join(agentsDir, fileName), 'utf8');
      const { meta, body } = parseFrontmatter(raw);
      const extra = IMPORTED_AGENT_META[id] ?? { codename: id, category: 'General Specialists' };

      byId.set(id, {
        id: meta.name || id,
        codename: extra.codename,
        category: extra.category,
        description: meta.description || `Specialist agent: ${id}`,
        allowedTools: mapTools(meta.tools),
        source: 'imported',
        systemPrompt: body
      });
    }
  }

  for (const [id, meta] of Object.entries(IMPORTED_AGENT_META)) {
    if (!byId.has(id)) {
      const isResearch = /docs|explorer|spec|seo|marketing/i.test(id);
      const isPerf = /perf|evaluator|optimizer/i.test(id);
      const tools = isResearch
        ? ['web_search', 'read_file', 'memory_read']
        : isPerf
          ? ['calculator', 'read_file', 'memory_read']
          : ['read_file', 'memory_read'];
      byId.set(id, {
        id,
        codename: meta.codename,
        category: meta.category,
        description: `${meta.codename} — ${meta.category} specialist (${id}).`,
        allowedTools: tools,
        source: 'builtin',
        systemPrompt: `You are ${meta.codename} (${id}), a specialist in ${meta.category}. Focus on high-precision analysis, clear recommendations, and verified tool outputs.`
      });
    }
  }

  for (const agent of [...CURATED_AGENTS, ...EXPANSION_AGENTS]) {
    if (!byId.has(agent.id)) {
      byId.set(agent.id, { ...agent });
    }
  }

  const agents = Array.from(byId.values()).sort((a, b) => a.id.localeCompare(b.id));
  if (useCache && agentsDir === DEFAULT_AGENTS_DIR) {
    cachedCatalog = agents;
  }
  return agents;
}

export function searchAgentCatalog(catalog, { query = '', category = '' } = {}) {
  const q = query.trim().toLowerCase();
  const cat = category.trim().toLowerCase();

  return catalog.filter((agent) => {
    if (cat && agent.category.toLowerCase() !== cat) {
      return false;
    }
    if (!q) return true;
    return (
      agent.id.toLowerCase().includes(q) ||
      agent.codename.toLowerCase().includes(q) ||
      agent.category.toLowerCase().includes(q) ||
      agent.description.toLowerCase().includes(q)
    );
  });
}

export function getAgentFromCatalog(catalog, agentId) {
  return catalog.find((a) => a.id === agentId) ?? null;
}
