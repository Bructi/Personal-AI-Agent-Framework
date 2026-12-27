import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const BUILTIN_WORKFLOWS = [
  {
    id: 'codebase-audit',
    name: 'Codebase Architecture & Security Audit',
    category: 'Engineering',
    mode: 'multi',
    agentId: null,
    description: 'Orchestrates The Visionary (architect) and Aegis (security-reviewer) to map architecture, audit boundaries, and output a Mermaid diagram + action checklist.',
    prompt: 'Perform an architecture and security review of this repository. First inspect README.md, src/server.js, and src/tools/fileReader.js. Delegate architecture mapping to architect and security checks to security-reviewer, then synthesize a Mermaid flowchart plus prioritized findings.'
  },
  {
    id: 'research-dossier',
    name: 'Deep Research & Analyst Dossier',
    category: 'Research',
    mode: 'multi',
    agentId: null,
    description: 'Runs Scout (researcher), Cerebro (analyst), and Scribe (writer) in sequence to gather live sources, verify numbers, and deliver an executive brief.',
    prompt: 'Prepare a structured research dossier on: {{topic}}. Delegate source gathering to researcher, quantitative checks to analyst, and final executive synthesis to writer with citations.'
  },
  {
    id: 'ui-prototype',
    name: 'Interactive HTML UI Prototype',
    category: 'Design',
    mode: 'single',
    agentId: 'ui-ux-designer',
    description: 'Summons Canvas (ui-ux-designer) to build a complete, self-contained HTML/CSS/JS prototype ready for 1-click live preview in the built-in Browser.',
    prompt: 'Design and write a complete, self-contained single-file HTML/CSS/JS prototype inside a ```html code block for: {{topic}}. Focus on refined typography, clean spacing, responsive layout, and real interactivity.'
  },
  {
    id: 'connector-brief',
    name: 'Live Connector Intelligence Brief',
    category: 'Integrations',
    mode: 'multi',
    agentId: null,
    description: 'Uses enabled zero-key or connected integrations (Context7, GitHub, Hacker News, arXiv, Wikipedia) to assemble a live technical briefing.',
    prompt: 'Use available enabled connectors (such as Hacker News, GitHub, arXiv, Context7, or Wikipedia) to gather current, verified intelligence on: {{topic}}. Summarize key takeaways in a structured table.'
  },
  {
    id: 'test-hardening',
    name: 'Test Matrix & Edge-Case Hardening',
    category: 'Quality',
    mode: 'single',
    agentId: 'qa-engineer',
    description: 'Inspects a target file and generates a comprehensive node:test edge-case matrix and regression checklist.',
    prompt: 'Read {{topic}} and design a comprehensive node:test test matrix covering happy paths, boundary inputs, security invariants, and error handling.'
  }
];

function customFilePath(dataDir) {
  return path.join(path.resolve(dataDir), 'workflows', 'custom.json');
}

async function readCustomWorkflows(dataDir) {
  try {
    const raw = await fs.readFile(customFilePath(dataDir), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

async function writeCustomWorkflows(dataDir, list) {
  const filePath = customFilePath(dataDir);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(list, null, 2)}\n`, 'utf8');
  await fs.rename(tmp, filePath);
}

export async function listWorkflows(dataDir) {
  const custom = await readCustomWorkflows(dataDir);
  return [
    ...BUILTIN_WORKFLOWS.map((w) => ({ ...w, builtin: true })),
    ...custom.map((w) => ({ ...w, builtin: false }))
  ];
}

export async function saveCustomWorkflow(dataDir, input) {
  const name = typeof input?.name === 'string' ? input.name.trim() : '';
  const prompt = typeof input?.prompt === 'string' ? input.prompt.trim() : '';
  if (!name || !prompt) {
    throw new Error('Workflow name and prompt are required');
  }

  const category = typeof input.category === 'string' && input.category.trim() ? input.category.trim() : 'Custom';
  const mode = input.mode === 'multi' ? 'multi' : 'single';
  const agentId = mode === 'single' && typeof input.agentId === 'string' && input.agentId.trim() ? input.agentId.trim() : null;
  const description = typeof input.description === 'string' && input.description.trim()
    ? input.description.trim()
    : `Custom ${mode === 'multi' ? 'multi-agent' : 'single-agent'} playbook`;

  const slugBase = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'playbook';
  const id = typeof input.id === 'string' && /^[a-zA-Z0-9_-]{2,64}$/.test(input.id)
    ? input.id
    : `${slugBase}-${crypto.randomUUID().slice(0, 6)}`;

  const existing = await readCustomWorkflows(dataDir);
  const entry = {
    id,
    name: name.slice(0, 80),
    category: category.slice(0, 40),
    mode,
    agentId,
    description: description.slice(0, 240),
    prompt,
    updatedAt: new Date().toISOString()
  };

  const next = existing.filter((w) => w.id !== id);
  next.unshift(entry);
  await writeCustomWorkflows(dataDir, next);
  return { ...entry, builtin: false };
}

export async function deleteCustomWorkflow(dataDir, id) {
  if (BUILTIN_WORKFLOWS.some((w) => w.id === id)) {
    throw new Error('Built-in workflows cannot be deleted');
  }
  const existing = await readCustomWorkflows(dataDir);
  const next = existing.filter((w) => w.id !== id);
  if (next.length === existing.length) {
    return { id, deleted: false };
  }
  await writeCustomWorkflows(dataDir, next);
  return { id, deleted: true };
}
