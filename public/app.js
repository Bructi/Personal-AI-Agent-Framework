import { sanitizeMermaidSource } from '/mermaidSanitizer.js';

const state = {
  conversationId: null,
  pendingApproval: null,
  mode: 'single',
  fastMode: false,
  selectedAgentId: null,
  agents: [],
  workflows: [],
  conversations: [],
  connectors: [],
  files: [],
  attachments: [],
  memory: {},
  logs: [],
  sessionTokens: 0,
  busy: false,
  abortController: null,
  activeAutocomplete: null,
  acItems: [],
  acIndex: 0,
  cmdItems: [],
  cmdIndex: 0,
  lastTranscript: []
};

const el = {
  shell: document.querySelector('.studio-shell'),
  sidebar: document.getElementById('sidebar'),
  sidebarToggleBtn: document.getElementById('sidebar-toggle-btn'),
  sidebarCloseBtn: document.getElementById('sidebar-close-btn'),
  statusBadge: document.getElementById('status-badge'),
  statusText: document.getElementById('status-text'),
  sessionSearch: document.getElementById('session-search'),
  sessionsList: document.getElementById('sessions-list'),
  sessionsCount: document.getElementById('sessions-count'),
  workflowsList: document.getElementById('workflows-list'),
  newWorkflowBtn: document.getElementById('new-workflow-btn'),
  workflowModal: document.getElementById('workflow-modal'),
  workflowCloseBtn: document.getElementById('workflow-close-btn'),
  workflowForm: document.getElementById('workflow-form'),
  wfName: document.getElementById('wf-name'),
  wfCategory: document.getElementById('wf-category'),
  wfMode: document.getElementById('wf-mode'),
  wfDesc: document.getElementById('wf-desc'),
  wfPrompt: document.getElementById('wf-prompt'),

  modeSelect: document.getElementById('mode-select'),
  fastModeBtn: document.getElementById('fast-mode-btn'),
  segBtns: document.querySelectorAll('.seg-btn'),
  activeAgentBar: document.getElementById('active-agent-bar'),
  activeAgentPill: document.getElementById('active-agent-pill'),
  multiBar: document.getElementById('multi-bar'),
  sessionTokensPill: document.getElementById('session-tokens-pill'),

  rosterBtn: document.getElementById('roster-btn'),
  rosterModal: document.getElementById('roster-modal'),
  rosterCloseBtn: document.getElementById('roster-close-btn'),
  rosterSearch: document.getElementById('roster-search'),
  rosterCategory: document.getElementById('roster-category'),
  rosterResetBtn: document.getElementById('roster-reset-btn'),
  rosterGrid: document.getElementById('roster-grid'),

  connectorsBtn: document.getElementById('connectors-btn'),
  connectorsModal: document.getElementById('connectors-modal'),
  connectorsCloseBtn: document.getElementById('connectors-close-btn'),
  connectorsSearch: document.getElementById('connectors-search'),
  connectorsCategory: document.getElementById('connectors-category'),
  connectorsGrid: document.getElementById('connectors-grid'),
  googleAuthStatus: document.getElementById('google-auth-status'),
  googlePlaygroundLink: document.getElementById('google-playground-link'),
  googleTokenInput: document.getElementById('google-token-input'),
  googleAuthBtn: document.getElementById('google-auth-btn'),

  cmdPaletteBtn: document.getElementById('cmd-palette-btn'),
  cmdModal: document.getElementById('cmd-modal'),
  cmdInput: document.getElementById('cmd-input'),
  cmdResults: document.getElementById('cmd-results'),

  lightboxModal: document.getElementById('lightbox-modal'),
  lightboxCloseBtn: document.getElementById('lightbox-close-btn'),
  lightboxBody: document.getElementById('lightbox-body'),

  layout: document.querySelector('.layout'),
  resizer: document.getElementById('resizer'),
  inspectorToggleBtn: document.getElementById('inspector-toggle-btn'),
  themeBtn: document.getElementById('theme-btn'),
  themeLabel: document.getElementById('theme-label'),
  newChat: document.getElementById('new-chat-btn'),

  messages: document.getElementById('messages'),
  form: document.getElementById('chat-form'),
  input: document.getElementById('prompt-input'),
  sendBtn: document.getElementById('send-btn'),
  stopBtn: document.getElementById('stop-btn'),
  attachmentsBar: document.getElementById('attachments-bar'),
  autocompletePopover: document.getElementById('autocomplete-popover'),
  attachFileBtn: document.getElementById('attach-file-btn'),
  mentionAgentBtn: document.getElementById('mention-agent-btn'),
  slashPlaybookBtn: document.getElementById('slash-playbook-btn'),

  approvalBanner: document.getElementById('approval-banner'),
  approvalDetails: document.getElementById('approval-details'),
  approveBtn: document.getElementById('approve-btn'),
  rejectBtn: document.getElementById('reject-btn'),

  refreshBtn: document.getElementById('refresh-btn'),
  tabTools: document.getElementById('tab-tools'),
  tabBrowser: document.getElementById('tab-browser'),
  tabMemory: document.getElementById('tab-memory'),
  tabLogs: document.getElementById('tab-logs'),
  tabFiles: document.getElementById('tab-files'),

  browserToggleBtn: document.getElementById('browser-toggle-btn'),
  browserForm: document.getElementById('browser-form'),
  browserBackBtn: document.getElementById('browser-back-btn'),
  browserFwdBtn: document.getElementById('browser-fwd-btn'),
  browserUrlInput: document.getElementById('browser-url-input'),
  browserGoBtn: document.getElementById('browser-go-btn'),
  browserViewBtn: document.getElementById('browser-view-btn'),
  browserMeta: document.getElementById('browser-meta'),
  browserFrame: document.getElementById('browser-frame'),
  browserReader: document.getElementById('browser-reader'),

  toastStack: document.getElementById('toast-stack')
};

const STARTER_HTML = el.messages.innerHTML;

function showToast(message, variant = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast${variant === 'error' ? ' error' : ''}`;
  toast.textContent = message;
  el.toastStack.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

function setMode(mode) {
  state.mode = mode === 'multi' ? 'multi' : 'single';
  el.modeSelect.value = state.mode;
  el.segBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.mode === state.mode));
  el.multiBar.classList.toggle('hidden', state.mode !== 'multi');
  el.activeAgentBar.classList.toggle('hidden', state.mode === 'multi');
}

function selectAgent(agent) {
  state.selectedAgentId = agent ? agent.id : null;
  el.activeAgentPill.textContent = agent
    ? `${agent.codename} (${agent.id})`
    : 'Default Assistant';
  if (agent) {
    setMode('single');
  }
  el.rosterModal.classList.add('hidden');
}

function applyTheme(theme) {
  const isLight = theme === 'ivory' || theme === 'editorial';
  if (isLight) {
    document.documentElement.setAttribute('data-theme', 'ivory');
    el.themeLabel.textContent = 'Ivory';
    localStorage.setItem('agent_ui_theme', 'ivory');
  } else {
    document.documentElement.setAttribute('data-theme', 'obsidian');
    el.themeLabel.textContent = 'Obsidian';
    localStorage.setItem('agent_ui_theme', 'obsidian');
  }
  if (window.mermaid) {
    window.mermaid.initialize({
      startOnLoad: false,
      suppressErrorRendering: true,
      theme: isLight ? 'default' : 'dark'
    });
  }
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function autoResizeInput() {
  el.input.style.height = 'auto';
  el.input.style.height = `${Math.min(el.input.scrollHeight, 160)}px`;
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
}

function enhanceSingleCodeBlock(preEl) {
  if (!preEl || preEl.closest('.code-block')) return;
  const codeEl = preEl.querySelector('code');
  if (!codeEl || codeEl.classList.contains('language-mermaid')) return;

  const rawCode = codeEl.textContent || '';
  const langMatch = codeEl.className.match(/language-([a-zA-Z0-9_-]+)/);
  const lang = langMatch ? langMatch[1].toLowerCase() : 'code';

  const wrapper = document.createElement('div');
  wrapper.className = 'code-block';

  const header = document.createElement('div');
  header.className = 'code-header';

  const langLabel = document.createElement('span');
  langLabel.className = 'code-lang';
  langLabel.textContent = lang;

  const actions = document.createElement('div');
  actions.className = 'code-actions';

  const isHtml = lang === 'html' || lang === 'htm' || /^\s*<!doctype\s+html/i.test(rawCode) || /^\s*<html\b/i.test(rawCode);
  if (isHtml) {
    const previewBtn = document.createElement('button');
    previewBtn.type = 'button';
    previewBtn.className = 'code-btn';
    previewBtn.textContent = 'Preview';
    previewBtn.addEventListener('click', () => previewHtmlInBrowser(rawCode, 'HTML Prototype'));
    actions.appendChild(previewBtn);
  }

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'code-btn';
  copyBtn.textContent = 'Copy';
  copyBtn.addEventListener('click', async () => {
    try {
      await copyTextToClipboard(rawCode);
      copyBtn.textContent = 'Copied';
      copyBtn.classList.add('copied');
      setTimeout(() => {
        copyBtn.textContent = 'Copy';
        copyBtn.classList.remove('copied');
      }, 1800);
    } catch {
      copyBtn.textContent = 'Failed';
    }
  });
  actions.appendChild(copyBtn);

  header.append(langLabel, actions);
  preEl.parentNode.insertBefore(wrapper, preEl);
  wrapper.append(header, preEl);
}

function enhanceCodeBlocks(container) {
  container.querySelectorAll('pre').forEach((preEl) => enhanceSingleCodeBlock(preEl));
}

function renderRichMarkdown(container, rawText) {
  if (!window.marked || !window.DOMPurify) {
    container.textContent = rawText;
    return;
  }

  const tokens = [];
  const stash = (value) => {
    const key = `@@RICH_TOKEN_${tokens.length}@@`;
    tokens.push(value);
    return key;
  };

  let protectedText = rawText.replace(/```[\s\S]*?```|`[^`\n]+`/g, (m) => stash({ type: 'code', value: m }));
  protectedText = protectedText.replace(
    /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)([^\n$]*?[^\s$\\])\$(?!\d)/g,
    (m) => stash({ type: 'math', value: m })
  );

  protectedText = protectedText.replace(/@@RICH_TOKEN_(\d+)@@/g, (full, idx) => {
    const item = tokens[Number(idx)];
    return item.type === 'code' ? item.value : full;
  });

  const html = window.marked.parse(protectedText, { breaks: true, gfm: true });
  let safeHtml = window.DOMPurify.sanitize(html);

  safeHtml = safeHtml.replace(/@@RICH_TOKEN_(\d+)@@/g, (full, idx) => {
    const item = tokens[Number(idx)];
    return item?.type === 'math' ? escapeHtml(item.value) : full;
  });

  container.innerHTML = safeHtml;

  if (window.renderMathInElement) {
    try {
      window.renderMathInElement(container, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '\\[', right: '\\]', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false }
        ],
        throwOnError: false
      });
    } catch {
      // Leave raw TeX text if KaTeX fails
    }
  }

  const mermaidBlocks = container.querySelectorAll('pre > code.language-mermaid');
  if (mermaidBlocks.length > 0 && window.mermaid) {
    mermaidBlocks.forEach(async (codeEl, index) => {
      const source = codeEl.textContent.trim();
      const preEl = codeEl.parentElement;

      const wrap = document.createElement('div');
      wrap.className = 'mermaid-wrap';

      const head = document.createElement('div');
      head.className = 'mermaid-head';
      const title = document.createElement('span');
      title.textContent = 'Mermaid Diagram';
      const actions = document.createElement('div');
      actions.className = 'code-actions';

      const expandBtn = document.createElement('button');
      expandBtn.type = 'button';
      expandBtn.className = 'code-btn';
      expandBtn.textContent = 'Expand';

      const copySrcBtn = document.createElement('button');
      copySrcBtn.type = 'button';
      copySrcBtn.className = 'code-btn';
      copySrcBtn.textContent = 'Copy Source';
      copySrcBtn.addEventListener('click', async () => {
        await copyTextToClipboard(source);
        showToast('Mermaid source copied');
      });

      actions.append(expandBtn, copySrcBtn);
      head.append(title, actions);

      const diagramEl = document.createElement('div');
      diagramEl.className = 'mermaid';
      wrap.append(head, diagramEl);
      preEl.replaceWith(wrap);

      try {
        const cleanSource = sanitizeMermaidSource(source);
        const renderId = `mermaid_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 7)}`;
        const { svg } = await window.mermaid.render(renderId, cleanSource);
        diagramEl.innerHTML = svg;
        expandBtn.addEventListener('click', () => {
          el.lightboxBody.innerHTML = svg;
          el.lightboxModal.classList.remove('hidden');
        });
      } catch {
        wrap.replaceWith(preEl);
        enhanceSingleCodeBlock(preEl);
      }
    });
  }

  enhanceCodeBlocks(container);
}

function extractMediaItems(toolCalls = []) {
  const items = [];
  for (const call of toolCalls) {
    if (call.ok && (call.toolName === 'generate_image' || call.toolName === 'generate_video' || call.toolName === 'elevenlabs_tts') && call.result?.url) {
      items.push({
        kind: call.toolName === 'generate_video' ? 'video' : call.toolName === 'elevenlabs_tts' ? 'audio' : 'image',
        url: call.result.url,
        prompt: call.result.prompt || '',
        provider: call.result.provider || ''
      });
    }
    if (call.ok && call.toolName === 'delegate_task' && Array.isArray(call.result?.toolCalls)) {
      items.push(...extractMediaItems(call.result.toolCalls));
    }
  }
  return items;
}

function appendMediaGallery(card, mediaItems) {
  if (!mediaItems.length) return;
  const gallery = document.createElement('div');
  gallery.className = 'msg-media';

  for (const item of mediaItems) {
    const figure = document.createElement('figure');
    figure.className = 'media-card';

    if (item.kind === 'video') {
      const video = document.createElement('video');
      video.controls = true;
      video.preload = 'metadata';
      video.src = item.url;
      figure.appendChild(video);
    } else if (item.kind === 'audio') {
      const audio = document.createElement('audio');
      audio.controls = true;
      audio.src = item.url;
      audio.style.width = '100%';
      figure.appendChild(audio);
    } else {
      const img = document.createElement('img');
      img.src = item.url;
      img.alt = item.prompt || 'Generated image';
      img.loading = 'lazy';
      figure.appendChild(img);
    }

    const caption = document.createElement('figcaption');
    const link = document.createElement('a');
    link.href = item.url;
    link.download = '';
    link.textContent = `Download (${item.provider || item.kind})`;
    caption.appendChild(link);
    figure.appendChild(caption);
    gallery.appendChild(figure);
  }

  card.appendChild(gallery);
}

function buildExportMarkdown(items = state.lastTranscript) {
  return items.map((entry) => {
    const header = entry.role === 'user' ? '## You' : `## ${entry.label || 'Assistant'}`;
    return `${header}\n\n${entry.text}`;
  }).join('\n\n---\n\n');
}

function downloadMarkdown(filename, content) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function appendMessage(role, label, text, opts = {}) {
  const { rightMeta = '', mediaItems = [], attachments = [], ribbonEvents = [], recordTranscript = true } = opts;
  const empty = el.messages.querySelector('.empty-state');
  if (empty) empty.remove();

  if (recordTranscript && (role === 'user' || role === 'assistant')) {
    state.lastTranscript.push({ role, label, text });
  }

  const card = document.createElement('div');
  card.className = `msg ${role}`;

  if (role === 'user') {
    if (attachments.length > 0) {
      const attWrap = document.createElement('div');
      attWrap.className = 'msg-attachments';
      for (const att of attachments) {
        const chip = document.createElement('span');
        chip.className = 'file-chip-static';
        chip.textContent = att;
        attWrap.appendChild(chip);
      }
      card.appendChild(attWrap);
    }
    const bubble = document.createElement('div');
    bubble.className = 'user-bubble';
    bubble.textContent = text;
    card.appendChild(bubble);
    el.messages.appendChild(card);
    el.messages.scrollTop = el.messages.scrollHeight;
    return card;
  }

  if (role === 'error') {
    card.textContent = text;
    el.messages.appendChild(card);
    el.messages.scrollTop = el.messages.scrollHeight;
    return card;
  }

  const meta = document.createElement('div');
  meta.className = 'msg-meta';

  const left = document.createElement('span');
  left.className = 'msg-agent-tag';
  const dot = document.createElement('span');
  dot.className = 'msg-agent-dot';
  const labelSpan = document.createElement('span');
  labelSpan.textContent = label;
  left.append(dot, labelSpan);

  const right = document.createElement('span');
  right.className = 'msg-meta-right';
  right.textContent = rightMeta;
  meta.append(left, right);
  card.appendChild(meta);

  if (ribbonEvents.length > 0) {
    const ribbon = document.createElement('div');
    ribbon.className = 'live-ribbon';
    for (const ev of ribbonEvents) {
      const pill = document.createElement('span');
      pill.className = `ribbon-pill ${ev.status || ''}`;
      pill.textContent = ev.text;
      ribbon.appendChild(pill);
    }
    card.appendChild(ribbon);
  }

  const body = document.createElement('div');
  body.className = 'msg-body';
  renderRichMarkdown(body, text);
  card.appendChild(body);

  appendMediaGallery(card, mediaItems);

  if (!role.includes('loading')) {
    const footer = document.createElement('div');
    footer.className = 'msg-footer';

    const info = document.createElement('span');
    info.textContent = rightMeta || 'Completed';

    const actions = document.createElement('div');
    actions.className = 'msg-footer-actions';

    const copyMdBtn = document.createElement('button');
    copyMdBtn.type = 'button';
    copyMdBtn.className = 'btn-ghost';
    copyMdBtn.textContent = 'Copy MD';
    copyMdBtn.addEventListener('click', async () => {
      await copyTextToClipboard(text);
      showToast('Markdown copied to clipboard');
    });

    const exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.className = 'btn-ghost';
    exportBtn.textContent = 'Export .md';
    exportBtn.addEventListener('click', () => {
      const md = buildExportMarkdown();
      downloadMarkdown(`agent-session-${state.conversationId || 'draft'}.md`, md);
      showToast('Session exported as Markdown');
    });

    actions.append(copyMdBtn, exportBtn);
    footer.append(info, actions);
    card.appendChild(footer);
  }

  el.messages.appendChild(card);
  el.messages.scrollTop = el.messages.scrollHeight;
  return card;
}

/* Tool Trace Rendering */
function flattenToolCalls(toolCalls = [], fallbackAgent = 'assistant') {
  const flat = [];
  for (const call of toolCalls) {
    const agent = call.agentName || fallbackAgent;
    flat.push({ ...call, agentName: agent });
    if (call.ok && call.toolName === 'delegate_task' && Array.isArray(call.result?.toolCalls)) {
      flat.push(...flattenToolCalls(call.result.toolCalls, call.result.specialist || 'specialist'));
    }
  }
  return flat;
}

function renderFlowNodes(container, flowNodes = []) {
  for (const node of flowNodes) {
    const row = document.createElement('div');
    row.className = `flow-node flow-${node.type}`;

    if (node.type === 'step') {
      const badge = document.createElement('span');
      badge.className = 'flow-agent-badge';
      badge.textContent = `${node.agentName} s${node.step}`;

      const detail = document.createElement('span');
      detail.className = 'flow-detail';
      if (node.status === 'tool_use' && Array.isArray(node.toolNames) && node.toolNames.length > 0) {
        detail.textContent = `→ ${node.toolNames.join(', ')}`;
      } else if (node.status === 'continuing') {
        detail.textContent = '→ continuing output';
      } else {
        detail.textContent = '→ completed';
      }
      row.append(badge, detail);
      container.appendChild(row);
    } else if (node.type === 'tool') {
      const badge = document.createElement('span');
      badge.className = node.ok ? 'pill-ok' : 'pill-err';
      badge.textContent = node.ok ? '✓' : '✕';

      const label = document.createElement('span');
      label.className = 'flow-tool-label';
      const dur = typeof node.durationMs === 'number' ? ` (${node.durationMs}ms)` : '';
      label.textContent = node.specialist
        ? `${node.agentName} → ${node.specialist} (${node.specialistSteps ?? 1} step${node.specialistSteps === 1 ? '' : 's'})${dur}`
        : `${node.agentName} ran ${node.toolName}${dur}`;

      row.append(badge, label);
      container.appendChild(row);

      if (Array.isArray(node.childFlow) && node.childFlow.length > 0) {
        const subWrap = document.createElement('div');
        subWrap.className = 'flow-children';
        renderFlowNodes(subWrap, node.childFlow);
        container.appendChild(subWrap);
      }
    }
  }
}

function renderToolTrace(dataOrCalls = []) {
  const isArray = Array.isArray(dataOrCalls);
  const rawCalls = isArray ? dataOrCalls : (dataOrCalls.toolCalls ?? []);
  const primaryAgent = isArray ? 'assistant' : (dataOrCalls.agentName || 'assistant');
  const agentsUsed = isArray
    ? []
    : (dataOrCalls.agentsUsed && dataOrCalls.agentsUsed.length > 0
        ? dataOrCalls.agentsUsed
        : [{ name: primaryAgent, role: primaryAgent === 'manager' ? 'orchestrator' : 'primary', steps: dataOrCalls.steps ?? 1, toolCount: rawCalls.length, status: dataOrCalls.status ?? 'completed' }]);
  const agentFlow = isArray ? [] : (dataOrCalls.agentFlow ?? []);

  el.tabTools.textContent = '';

  if (agentsUsed.length > 0) {
    const agentsSection = document.createElement('div');
    agentsSection.className = 'trace-section';

    const heading = document.createElement('div');
    heading.className = 'trace-section-title';
    heading.textContent = 'Agents Used';
    agentsSection.appendChild(heading);

    const pillWrap = document.createElement('div');
    pillWrap.className = 'agent-pills';
    for (const ag of agentsUsed) {
      const pill = document.createElement('span');
      pill.className = `agent-pill role-${ag.role || 'specialist'}`;
      pill.textContent = `${ag.name} (${ag.role || 'agent'} · ${ag.steps ?? 1}s · ${ag.toolCount ?? 0}t)`;
      pillWrap.appendChild(pill);
    }
    agentsSection.appendChild(pillWrap);
    el.tabTools.appendChild(agentsSection);
  }

  if (agentFlow.length > 0) {
    const flowSection = document.createElement('div');
    flowSection.className = 'trace-section';

    const heading = document.createElement('div');
    heading.className = 'trace-section-title';
    heading.textContent = 'Execution Flow';
    flowSection.appendChild(heading);

    const flowList = document.createElement('div');
    flowList.className = 'flow-list';
    renderFlowNodes(flowList, agentFlow);
    flowSection.appendChild(flowList);
    el.tabTools.appendChild(flowSection);
  }

  const allCalls = flattenToolCalls(rawCalls, primaryAgent);
  const toolsHeading = document.createElement('div');
  toolsHeading.className = 'trace-section-title';
  toolsHeading.textContent = `Tools & Connectors (${allCalls.length})`;
  el.tabTools.appendChild(toolsHeading);

  if (allCalls.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'inspector-empty';
    empty.textContent = 'No tool or connector calls in the latest turn.';
    el.tabTools.appendChild(empty);
    return;
  }

  for (const call of allCalls) {
    const item = document.createElement('div');
    item.className = 'trace-item';

    const head = document.createElement('div');
    head.className = 'trace-head';

    const title = document.createElement('strong');
    title.textContent = `[${call.agentName} · s${call.step ?? '?'}] ${call.toolName}`;

    const rightWrap = document.createElement('div');
    rightWrap.className = 'trace-head-actions';

    if (typeof call.durationMs === 'number') {
      const dur = document.createElement('span');
      dur.className = 'duration-badge';
      dur.textContent = `${call.durationMs}ms`;
      rightWrap.appendChild(dur);
    }

    if (call.ok && call.toolName === 'web_browse' && call.result?.finalUrl) {
      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'code-btn';
      openBtn.textContent = 'Open';
      openBtn.addEventListener('click', () => navigateBrowser(call.result.finalUrl));
      rightWrap.appendChild(openBtn);
    }

    const status = document.createElement('span');
    status.className = call.ok ? 'pill-ok' : 'pill-err';
    status.textContent = call.ok ? 'ok' : 'error';
    rightWrap.appendChild(status);

    head.append(title, rightWrap);

    const details = document.createElement('details');
    details.className = 'trace-details';
    if (!call.ok || allCalls.length <= 2) {
      details.open = true;
    }

    const summary = document.createElement('summary');
    summary.textContent = call.ok ? 'Arguments & Result' : 'Error Details';

    const pre = document.createElement('pre');
    pre.textContent = JSON.stringify({ arguments: call.arguments, result: call.result ?? call.error }, null, 2);

    details.append(summary, pre);
    item.append(head, details);
    el.tabTools.appendChild(item);
  }
}

/* Interactive Memory, Logs, and Files Tabs */
let memorySearchTerm = '';
let showAddMemoryForm = false;

function renderMemoryTab() {
  el.tabMemory.textContent = '';

  const toolbar = document.createElement('div');
  toolbar.className = 'inspector-toolbar';

  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = 'Filter memory keys…';
  search.value = memorySearchTerm;
  search.addEventListener('input', () => {
    memorySearchTerm = search.value;
    renderMemoryTab();
  });

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'btn-primary';
  addBtn.textContent = showAddMemoryForm ? 'Cancel' : '+ Add Key';
  addBtn.addEventListener('click', () => {
    showAddMemoryForm = !showAddMemoryForm;
    renderMemoryTab();
  });

  toolbar.append(search, addBtn);
  el.tabMemory.appendChild(toolbar);

  if (showAddMemoryForm) {
    const form = document.createElement('form');
    form.className = 'kv-add-form';
    const keyInput = document.createElement('input');
    keyInput.placeholder = 'Key name (e.g. project_goal)';
    keyInput.required = true;
    const valInput = document.createElement('textarea');
    valInput.rows = 3;
    valInput.placeholder = 'Value (string or JSON)';
    const saveBtn = document.createElement('button');
    saveBtn.type = 'submit';
    saveBtn.className = 'btn-primary';
    saveBtn.textContent = 'Save Memory Entry';

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const k = keyInput.value.trim();
      if (!k) return;
      let parsedVal = valInput.value;
      try {
        parsedVal = JSON.parse(valInput.value);
      } catch {
        // Keep string value
      }
      const res = await fetch('/api/memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: k, value: parsedVal })
      });
      if (res.ok) {
        showAddMemoryForm = false;
        showToast(`Saved memory "${k}"`);
        await refreshInspectorData();
      } else {
        showToast('Failed to save memory key', 'error');
      }
    });

    form.append(keyInput, valInput, saveBtn);
    el.tabMemory.appendChild(form);
  }

  const entries = Object.entries(state.memory || {}).filter(([k, entry]) => {
    if (!memorySearchTerm.trim()) return true;
    const q = memorySearchTerm.toLowerCase();
    return k.toLowerCase().includes(q) || JSON.stringify(entry.value).toLowerCase().includes(q);
  });

  if (entries.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'inspector-empty';
    empty.textContent = 'No matching persistent memory keys.';
    el.tabMemory.appendChild(empty);
    return;
  }

  for (const [key, entry] of entries) {
    const card = document.createElement('div');
    card.className = 'kv-card';

    const head = document.createElement('div');
    head.className = 'kv-head';

    const keyEl = document.createElement('span');
    keyEl.className = 'kv-key';
    keyEl.textContent = key;

    const actions = document.createElement('div');
    actions.className = 'trace-head-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'mini-icon-btn';
    editBtn.textContent = 'Edit';

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'mini-icon-btn danger';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', async () => {
      const res = await fetch(`/api/memory/${encodeURIComponent(key)}`, { method: 'DELETE' });
      if (res.ok) {
        showToast(`Deleted "${key}"`);
        await refreshInspectorData();
      }
    });

    actions.append(editBtn, delBtn);
    head.append(keyEl, actions);

    const valPre = document.createElement('pre');
    valPre.className = 'kv-val';
    valPre.textContent = typeof entry.value === 'string' ? entry.value : JSON.stringify(entry.value, null, 2);

    editBtn.addEventListener('click', () => {
      if (card.querySelector('.kv-add-form')) {
        renderMemoryTab();
        return;
      }
      const editForm = document.createElement('form');
      editForm.className = 'kv-add-form';
      editForm.style.marginTop = '0.4rem';
      const ta = document.createElement('textarea');
      ta.rows = 3;
      ta.value = typeof entry.value === 'string' ? entry.value : JSON.stringify(entry.value, null, 2);
      const save = document.createElement('button');
      save.type = 'submit';
      save.className = 'btn-primary';
      save.textContent = 'Update';
      editForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        let nextVal = ta.value;
        try {
          nextVal = JSON.parse(ta.value);
        } catch {
          // String
        }
        const res = await fetch('/api/memory', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key, value: nextVal })
        });
        if (res.ok) {
          showToast(`Updated "${key}"`);
          await refreshInspectorData();
        }
      });
      editForm.append(ta, save);
      card.appendChild(editForm);
    });

    card.append(head, valPre);
    el.tabMemory.appendChild(card);
  }
}

let logsFilter = 'all';
let logsQuery = '';

function renderLogsTab() {
  el.tabLogs.textContent = '';

  const toolbar = document.createElement('div');
  toolbar.className = 'inspector-toolbar';

  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = 'Search audit logs…';
  search.value = logsQuery;
  search.addEventListener('input', () => {
    logsQuery = search.value;
    renderLogsTab();
  });

  const select = document.createElement('select');
  for (const [val, label] of [['all', 'All'], ['executed', 'Executed'], ['error', 'Errors'], ['rejected', 'Rejected']]) {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = label;
    if (logsFilter === val) opt.selected = true;
    select.appendChild(opt);
  }
  select.addEventListener('change', () => {
    logsFilter = select.value;
    renderLogsTab();
  });

  toolbar.append(search, select);
  el.tabLogs.appendChild(toolbar);

  const items = (state.logs || [])
    .slice()
    .reverse()
    .filter((log) => {
      if (logsFilter !== 'all' && log.status !== logsFilter) return false;
      if (!logsQuery.trim()) return true;
      return JSON.stringify(log).toLowerCase().includes(logsQuery.toLowerCase());
    });

  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'inspector-empty';
    empty.textContent = 'No matching tool audit logs.';
    el.tabLogs.appendChild(empty);
    return;
  }

  for (const log of items) {
    const card = document.createElement('div');
    card.className = 'trace-item';

    const head = document.createElement('div');
    head.className = 'trace-head';

    const title = document.createElement('strong');
    title.textContent = `${log.agentName || 'agent'} · ${log.toolName}`;

    const right = document.createElement('div');
    right.className = 'trace-head-actions';
    const time = document.createElement('span');
    time.className = 'duration-badge';
    time.textContent = log.timestamp ? new Date(log.timestamp).toLocaleTimeString() : '';

    const status = document.createElement('span');
    status.className = log.status === 'executed' ? 'pill-ok' : 'pill-err';
    status.textContent = log.status || 'ok';
    right.append(time, status);
    head.append(title, right);

    const details = document.createElement('details');
    details.className = 'trace-details';
    const summary = document.createElement('summary');
    summary.textContent = 'Payload';
    const pre = document.createElement('pre');
    pre.textContent = JSON.stringify({ arguments: log.arguments, outcome: log.outcome }, null, 2);
    details.append(summary, pre);

    card.append(head, details);
    el.tabLogs.appendChild(card);
  }
}

let filesQuery = '';
let selectedFilePreview = null;

function renderAttachments() {
  el.attachmentsBar.textContent = '';
  if (state.attachments.length === 0) {
    el.attachmentsBar.classList.add('hidden');
    return;
  }
  el.attachmentsBar.classList.remove('hidden');
  for (const filePath of state.attachments) {
    const chip = document.createElement('span');
    chip.className = 'attach-chip';
    const label = document.createElement('span');
    label.textContent = filePath;
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.textContent = '✕';
    removeBtn.title = 'Remove attachment';
    removeBtn.addEventListener('click', () => {
      state.attachments = state.attachments.filter((p) => p !== filePath);
      renderAttachments();
    });
    chip.append(label, removeBtn);
    el.attachmentsBar.appendChild(chip);
  }
}

function attachWorkspaceFile(filePath) {
  if (!state.attachments.includes(filePath)) {
    state.attachments.push(filePath);
    renderAttachments();
    showToast(`Attached ${filePath}`);
  }
  el.input.focus();
}

async function openWorkspaceFile(filePath) {
  const res = await fetch(`/api/files/read?path=${encodeURIComponent(filePath)}`);
  if (!res.ok) {
    showToast('Could not read file', 'error');
    return;
  }
  selectedFilePreview = await res.json();
  renderFilesTab();
}

function renderFilesTab() {
  el.tabFiles.textContent = '';

  const toolbar = document.createElement('div');
  toolbar.className = 'inspector-toolbar';

  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = 'Filter workspace files…';
  search.value = filesQuery;
  search.addEventListener('input', () => {
    filesQuery = search.value;
    renderFilesTab();
  });

  toolbar.appendChild(search);
  el.tabFiles.appendChild(toolbar);

  if (selectedFilePreview) {
    const box = document.createElement('div');
    box.className = 'file-preview-box';

    const head = document.createElement('div');
    head.className = 'file-preview-head';
    const name = document.createElement('span');
    name.textContent = selectedFilePreview.path;
    const acts = document.createElement('div');
    acts.className = 'trace-head-actions';

    const attachBtn = document.createElement('button');
    attachBtn.type = 'button';
    attachBtn.className = 'code-btn';
    attachBtn.textContent = '+ Attach';
    attachBtn.addEventListener('click', () => attachWorkspaceFile(selectedFilePreview.path));

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'code-btn';
    closeBtn.textContent = 'Close';
    closeBtn.addEventListener('click', () => {
      selectedFilePreview = null;
      renderFilesTab();
    });

    acts.append(attachBtn, closeBtn);
    head.append(name, acts);

    const code = document.createElement('pre');
    code.className = 'file-preview-code';
    code.textContent = selectedFilePreview.content;

    box.append(head, code);
    el.tabFiles.appendChild(box);
  }

  const q = filesQuery.trim().toLowerCase();
  const filtered = (state.files || []).filter((f) => !q || f.path.toLowerCase().includes(q));

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'inspector-empty';
    empty.textContent = 'No workspace files match.';
    el.tabFiles.appendChild(empty);
    return;
  }

  for (const f of filtered.slice(0, 120)) {
    const row = document.createElement('div');
    row.className = 'file-row';

    const pathBtn = document.createElement('button');
    pathBtn.type = 'button';
    pathBtn.className = 'btn-ghost';
    pathBtn.style.padding = '0';
    pathBtn.style.color = 'inherit';
    pathBtn.style.flex = '1';
    pathBtn.style.justifyContent = 'flex-start';
    pathBtn.textContent = f.path;
    pathBtn.addEventListener('click', () => openWorkspaceFile(f.path));

    const attachQuick = document.createElement('button');
    attachQuick.type = 'button';
    attachQuick.className = 'mini-icon-btn';
    attachQuick.textContent = '+';
    attachQuick.title = `Attach ${f.path}`;
    attachQuick.addEventListener('click', (e) => {
      e.stopPropagation();
      attachWorkspaceFile(f.path);
    });

    row.append(pathBtn, attachQuick);
    el.tabFiles.appendChild(row);
  }
}

async function refreshInspectorData() {
  const [memRes, logsRes] = await Promise.all([fetch('/api/memory'), fetch('/api/logs')]);
  if (memRes.ok) {
    const { memory } = await memRes.json();
    state.memory = memory ?? {};
    renderMemoryTab();
  }
  if (logsRes.ok) {
    const { logs } = await logsRes.json();
    state.logs = logs ?? [];
    renderLogsTab();
  }
}

async function refreshFilesList() {
  const res = await fetch('/api/files');
  if (res.ok) {
    const { files } = await res.json();
    state.files = files ?? [];
    renderFilesTab();
  }
}

/* Sidebar Sessions & Playbooks */
function renderSessionsSidebar() {
  const q = el.sessionSearch.value.trim().toLowerCase();
  const list = state.conversations.filter((c) => !q || c.title.toLowerCase().includes(q));
  el.sessionsCount.textContent = String(state.conversations.length);
  el.sessionsList.textContent = '';

  if (list.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'sidebar-empty';
    empty.textContent = q ? 'No matching sessions.' : 'No saved sessions yet.';
    el.sessionsList.appendChild(empty);
    return;
  }

  for (const conv of list) {
    const row = document.createElement('div');
    row.className = `session-row${state.conversationId === conv.id ? ' active' : ''}`;

    const main = document.createElement('div');
    main.className = 'session-main';
    const title = document.createElement('div');
    title.className = 'session-title';
    title.textContent = conv.title;
    const meta = document.createElement('div');
    meta.className = 'session-meta';
    meta.textContent = `${conv.messageCount} msgs · ${new Date(conv.updatedAt).toLocaleDateString()}`;
    main.append(title, meta);

    const actions = document.createElement('div');
    actions.className = 'session-actions';

    const renameBtn = document.createElement('button');
    renameBtn.type = 'button';
    renameBtn.className = 'mini-icon-btn';
    renameBtn.title = 'Rename session';
    renameBtn.textContent = '✎';
    renameBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const next = prompt('Rename session:', conv.title);
      if (!next || !next.trim()) return;
      const res = await fetch(`/api/conversations/${encodeURIComponent(conv.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: next.trim() })
      });
      if (res.ok) {
        await refreshSessionsList();
        showToast('Session renamed');
      }
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'mini-icon-btn danger';
    delBtn.title = 'Delete session';
    delBtn.textContent = '✕';
    delBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const res = await fetch(`/api/conversations/${encodeURIComponent(conv.id)}`, { method: 'DELETE' });
      if (res.ok) {
        if (state.conversationId === conv.id) {
          resetToNewSession();
        }
        await refreshSessionsList();
        showToast('Session deleted');
      }
    });

    actions.append(renameBtn, delBtn);
    row.append(main, actions);
    row.addEventListener('click', () => {
      loadConversation(conv.id);
      if (window.innerWidth <= 980) {
        el.shell.classList.add('sidebar-collapsed');
      }
    });
    el.sessionsList.appendChild(row);
  }
}

async function refreshSessionsList() {
  const res = await fetch('/api/conversations');
  if (res.ok) {
    const { conversations } = await res.json();
    state.conversations = conversations ?? [];
    renderSessionsSidebar();
  }
}

function applyPlaybook(wf) {
  setMode(wf.mode === 'multi' ? 'multi' : 'single');
  if (wf.mode === 'single' && wf.agentId) {
    const agent = state.agents.find((a) => a.id === wf.agentId);
    if (agent) selectAgent(agent);
  }
  let promptText = wf.prompt;
  if (promptText.includes('{{topic}}')) {
    const current = el.input.value.trim();
    promptText = promptText.replace(/\{\{topic\}\}/g, current || '[describe your topic or target file here]');
  }
  el.input.value = promptText;
  autoResizeInput();
  el.input.focus();
  showToast(`Loaded playbook: ${wf.name}`);
}

function renderWorkflowsSidebar() {
  el.workflowsList.textContent = '';
  for (const wf of state.workflows) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'workflow-item';
    btn.title = wf.description;

    const name = document.createElement('span');
    name.className = 'workflow-item-name';
    name.textContent = wf.name;

    const right = document.createElement('div');
    right.style.display = 'flex';
    right.style.alignItems = 'center';
    right.style.gap = '0.25rem';

    const badge = document.createElement('span');
    badge.className = 'workflow-item-badge';
    badge.textContent = wf.mode === 'multi' ? 'Multi' : 'Hero';
    right.appendChild(badge);

    if (!wf.builtin) {
      const del = document.createElement('span');
      del.className = 'mini-icon-btn danger';
      del.textContent = '✕';
      del.title = 'Delete custom playbook';
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        const res = await fetch(`/api/workflows/${encodeURIComponent(wf.id)}`, { method: 'DELETE' });
        if (res.ok) {
          await refreshWorkflows();
          showToast('Playbook deleted');
        }
      });
      right.appendChild(del);
    }

    btn.append(name, right);
    btn.addEventListener('click', () => applyPlaybook(wf));
    el.workflowsList.appendChild(btn);
  }
}

async function refreshWorkflows() {
  const res = await fetch('/api/workflows');
  if (res.ok) {
    const { workflows } = await res.json();
    state.workflows = workflows ?? [];
    renderWorkflowsSidebar();
  }
}

/* Approval & Chat Loop */
function updateApprovalUI(pending) {
  state.pendingApproval = pending;
  if (!pending) {
    el.approvalBanner.classList.add('hidden');
    el.approvalDetails.textContent = '';
    return;
  }
  el.approvalDetails.textContent = `${pending.toolCall.name}(${JSON.stringify(pending.toolCall.arguments)})`;
  el.approvalBanner.classList.remove('hidden');
}

function updateSessionTokenDisplay(addedTokens = 0) {
  state.sessionTokens += addedTokens;
  if (state.sessionTokens > 0) {
    el.sessionTokensPill.classList.remove('hidden');
    el.sessionTokensPill.textContent = `${state.sessionTokens.toLocaleString()} tok`;
  } else {
    el.sessionTokensPill.classList.add('hidden');
  }
}

function setBusy(isBusy) {
  state.busy = isBusy;
  el.sendBtn.classList.toggle('hidden', isBusy);
  el.stopBtn.classList.toggle('hidden', !isBusy);
  el.approveBtn.disabled = isBusy;
  el.rejectBtn.disabled = isBusy;
}

async function handleResponse(data, { durationMs = null, ribbonEvents = [] } = {}) {
  state.conversationId = data.conversationId;
  if (state.conversationId) {
    localStorage.setItem('agent_last_conversation_id', state.conversationId);
  }
  renderToolTrace(data);
  updateApprovalUI(data.pendingApproval ?? null);

  if (data.status === 'approval_required') {
    appendMessage('assistant', `${data.agentName} · paused`, 'Waiting for approval to run a destructive action.', {
      ribbonEvents
    });
  } else {
    const tok = data.usage?.totalTokens ?? 0;
    updateSessionTokenDisplay(tok);
    const metaParts = [];
    if (tok) metaParts.push(`${tok.toLocaleString()} tok`);
    if (typeof durationMs === 'number') metaParts.push(`${(durationMs / 1000).toFixed(1)}s`);
    const mediaItems = extractMediaItems(data.toolCalls ?? []);
    appendMessage(
      'assistant',
      `${data.agentName} · ${data.steps} step${data.steps === 1 ? '' : 's'}`,
      data.answer || '(No text output)',
      {
        rightMeta: metaParts.join(' · '),
        mediaItems,
        ribbonEvents
      }
    );
  }
  await Promise.all([refreshInspectorData(), refreshSessionsList()]);
}

async function submitMessage(rawMessage) {
  if (!rawMessage || state.busy) return;
  const attached = [...state.attachments];
  const message = attached.length > 0
    ? `${rawMessage}\n\n[Attached workspace files to inspect with read_file: ${attached.join(', ')}]`
    : rawMessage;

  appendMessage('user', 'You', rawMessage, { attachments: attached });
  el.input.value = '';
  autoResizeInput();
  state.attachments = [];
  renderAttachments();
  closeAutocomplete();

  const startedAt = Date.now();
  const abortController = new AbortController();
  state.abortController = abortController;
  setBusy(true);

  const loadingCard = appendMessage(
    'assistant loading',
    state.mode === 'multi' ? 'manager · orchestrating' : `${state.selectedAgentId || 'assistant'} · thinking`,
    'Starting execution…',
    { recordTranscript: false }
  );
  const loadingLabel = loadingCard.querySelector('.msg-agent-tag span:last-child');
  const loadingMetaRight = loadingCard.querySelector('.msg-meta-right');
  const loadingBody = loadingCard.querySelector('.msg-body');

  const liveRibbon = document.createElement('div');
  liveRibbon.className = 'live-ribbon';
  loadingCard.insertBefore(liveRibbon, loadingBody);

  const ribbonState = new Map();
  const ribbonEvents = [];
  const syncRibbon = () => {
    liveRibbon.textContent = '';
    for (const item of ribbonState.values()) {
      const pill = document.createElement('span');
      pill.className = `ribbon-pill ${item.status}`;
      pill.textContent = item.text;
      liveRibbon.appendChild(pill);
    }
  };

  let streamedText = '';
  let reasoningChars = 0;

  try {
    const res = await fetch('/api/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: abortController.signal,
      body: JSON.stringify({
        message,
        mode: state.mode,
        fast: state.mode === 'single' && state.fastMode,
        agentId: state.mode === 'single' ? state.selectedAgentId : null,
        conversationId: state.conversationId
      })
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error ?? 'Request failed');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalData = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        let eventName = 'message';
        let dataLine = '';
        for (const line of frame.split('\n')) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) continue;
        const payload = JSON.parse(dataLine);

        if (eventName === 'step') {
          loadingLabel.textContent = `${payload.agentName} · step ${payload.step}`;
          loadingMetaRight.textContent = `${((Date.now() - startedAt) / 1000).toFixed(1)}s`;
        } else if (eventName === 'delegate_start') {
          const key = `del_${payload.specialist}_${ribbonState.size}`;
          ribbonState.set(key, { status: 'running', text: `→ ${payload.specialist}` });
          syncRibbon();
        } else if (eventName === 'delegate_end') {
          for (const [k, v] of ribbonState.entries()) {
            if (k.startsWith(`del_${payload.specialist}_`) && v.status === 'running') {
              ribbonState.set(k, { status: 'ok', text: `✓ ${payload.specialist} (${payload.steps}s)` });
              break;
            }
          }
          syncRibbon();
        } else if (eventName === 'tool_start') {
          const key = `tool_${payload.toolCallId || payload.toolName}`;
          ribbonState.set(key, { status: 'running', text: `${payload.toolName}…` });
          syncRibbon();
        } else if (eventName === 'tool_end') {
          const key = `tool_${payload.toolCallId || payload.toolName}`;
          const dur = typeof payload.durationMs === 'number' ? ` ${payload.durationMs}ms` : '';
          const status = payload.ok ? 'ok' : 'err';
          const entry = { status, text: `${payload.ok ? '✓' : '✕'} ${payload.toolName}${dur}` };
          ribbonState.set(key, entry);
          ribbonEvents.push(entry);
          syncRibbon();
        } else if (eventName === 'reasoning') {
          reasoningChars += payload.text?.length ?? 0;
          if (!streamedText) {
            loadingBody.textContent = `Reasoning… (${reasoningChars} chars)`;
          }
        } else if (eventName === 'token') {
          streamedText += payload.text ?? '';
          loadingCard.classList.remove('loading');
          loadingBody.textContent = streamedText;
          el.messages.scrollTop = el.messages.scrollHeight;
        } else if (eventName === 'aborted') {
          throw new DOMException('Aborted', 'AbortError');
        } else if (eventName === 'error') {
          throw new Error(payload.error || 'Streaming error');
        } else if (eventName === 'done') {
          finalData = payload;
        }
      }
    }

    loadingCard.remove();
    if (!finalData) throw new Error('Stream ended without final response');
    await handleResponse(finalData, { durationMs: Date.now() - startedAt, ribbonEvents });
  } catch (error) {
    loadingCard.remove();
    if (error?.name === 'AbortError') {
      appendMessage('assistant', 'Stopped', streamedText || '_Run cancelled by user._');
      showToast('Agent run stopped');
    } else {
      appendMessage('error', 'Error', error.message);
    }
  } finally {
    state.abortController = null;
    setBusy(false);
  }
}

el.stopBtn.addEventListener('click', () => {
  if (state.abortController) {
    state.abortController.abort();
  }
});

async function sendApproval(approved) {
  if (!state.pendingApproval || state.busy) return;
  setBusy(true);
  try {
    const res = await fetch('/api/approvals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        conversationId: state.conversationId,
        approvalId: state.pendingApproval.id,
        approved,
        mode: state.mode,
        agentId: state.mode === 'single' ? state.selectedAgentId : null
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? 'Approval failed');
    await handleResponse(data);
  } catch (error) {
    appendMessage('error', 'Error', error.message);
  } finally {
    setBusy(false);
  }
}

el.approveBtn.addEventListener('click', () => sendApproval(true));
el.rejectBtn.addEventListener('click', () => sendApproval(false));

function resetToNewSession() {
  state.conversationId = null;
  state.lastTranscript = [];
  state.sessionTokens = 0;
  updateSessionTokenDisplay(0);
  localStorage.removeItem('agent_last_conversation_id');
  updateApprovalUI(null);
  el.messages.innerHTML = STARTER_HTML;
  renderToolTrace([]);
  renderSessionsSidebar();
}

async function loadConversation(conversationId) {
  const res = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}`);
  if (!res.ok) return false;
  const conv = await res.json();

  state.conversationId = conv.id;
  state.lastTranscript = [];
  state.sessionTokens = 0;
  updateSessionTokenDisplay(0);
  localStorage.setItem('agent_last_conversation_id', conv.id);
  el.messages.textContent = '';

  for (const msg of conv.messages ?? []) {
    if (msg.role === 'user') {
      appendMessage('user', 'You', msg.content);
    } else if (msg.role === 'assistant' && msg.content && msg.content.trim()) {
      appendMessage('assistant', 'assistant · restored', msg.content);
    }
  }

  updateApprovalUI(conv.pendingApproval ?? null);
  renderSessionsSidebar();
  return true;
}

/* Inline @agent and /playbook Autocomplete */
function closeAutocomplete() {
  state.activeAutocomplete = null;
  state.acItems = [];
  el.autocompletePopover.classList.add('hidden');
}

function renderAutocomplete() {
  if (!state.acItems.length) {
    el.autocompletePopover.classList.add('hidden');
    return;
  }
  el.autocompletePopover.textContent = '';
  state.acItems.forEach((item, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ac-item${idx === state.acIndex ? ' active' : ''}`;
    const left = document.createElement('span');
    left.textContent = item.label;
    const right = document.createElement('span');
    right.className = 'ac-item-sub';
    right.textContent = item.sub;
    btn.append(left, right);
    btn.addEventListener('click', () => applyAutocompleteItem(item));
    el.autocompletePopover.appendChild(btn);
  });
  el.autocompletePopover.classList.remove('hidden');
}

function applyAutocompleteItem(item) {
  const val = el.input.value;
  if (item.kind === 'agent') {
    selectAgent(item.agent);
    el.input.value = val.replace(/(?:^|\s)@[^\s]*$/, ' ').trimStart();
    showToast(`Summoned ${item.agent.codename}`);
  } else if (item.kind === 'workflow') {
    el.input.value = '';
    applyPlaybook(item.workflow);
  }
  closeAutocomplete();
  autoResizeInput();
  el.input.focus();
}

function checkAutocompleteTrigger() {
  const val = el.input.value;
  const cursor = el.input.selectionStart ?? val.length;
  const prefix = val.slice(0, cursor);

  const atMatch = prefix.match(/(?:^|\s)@([^\s]*)$/);
  if (atMatch) {
    const q = atMatch[1].toLowerCase();
    state.activeAutocomplete = 'agent';
    state.acIndex = 0;
    state.acItems = state.agents
      .filter((a) => !q || a.codename.toLowerCase().includes(q) || a.id.toLowerCase().includes(q) || a.category.toLowerCase().includes(q))
      .slice(0, 8)
      .map((a) => ({ kind: 'agent', label: `${a.codename} (@${a.id})`, sub: a.category, agent: a }));
    renderAutocomplete();
    return;
  }

  const slashMatch = prefix.match(/^\/([^\s]*)$/);
  if (slashMatch) {
    const q = slashMatch[1].toLowerCase();
    state.activeAutocomplete = 'workflow';
    state.acIndex = 0;
    state.acItems = state.workflows
      .filter((w) => !q || w.name.toLowerCase().includes(q) || w.id.toLowerCase().includes(q))
      .slice(0, 8)
      .map((w) => ({ kind: 'workflow', label: `/${w.id} — ${w.name}`, sub: w.mode, workflow: w }));
    renderAutocomplete();
    return;
  }

  closeAutocomplete();
}

el.input.addEventListener('input', () => {
  autoResizeInput();
  checkAutocompleteTrigger();
});

el.input.addEventListener('keydown', (event) => {
  if (!el.autocompletePopover.classList.contains('hidden') && state.acItems.length > 0) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      state.acIndex = (state.acIndex + 1) % state.acItems.length;
      renderAutocomplete();
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      state.acIndex = (state.acIndex - 1 + state.acItems.length) % state.acItems.length;
      renderAutocomplete();
      return;
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      applyAutocompleteItem(state.acItems[state.acIndex]);
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      closeAutocomplete();
      return;
    }
  }

  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    submitMessage(el.input.value.trim());
  }
});

el.mentionAgentBtn.addEventListener('click', () => {
  el.input.value = `${el.input.value}${el.input.value && !el.input.value.endsWith(' ') ? ' ' : ''}@`;
  el.input.focus();
  checkAutocompleteTrigger();
});

el.slashPlaybookBtn.addEventListener('click', () => {
  el.input.value = '/';
  el.input.focus();
  checkAutocompleteTrigger();
});

el.attachFileBtn.addEventListener('click', async () => {
  switchInspectorTab('files');
  await refreshFilesList();
});

el.form.addEventListener('submit', (event) => {
  event.preventDefault();
  submitMessage(el.input.value.trim());
});

el.messages.addEventListener('click', (event) => {
  const btn = event.target.closest('.starter-btn');
  if (btn?.dataset.prompt) {
    if (btn.dataset.mode) setMode(btn.dataset.mode);
    submitMessage(btn.dataset.prompt);
  }
});

/* Roster Modal (200 Agents) */
function renderRoster() {
  const q = el.rosterSearch.value.trim().toLowerCase();
  const cat = el.rosterCategory.value;
  const filtered = state.agents.filter((a) => {
    if (cat && a.category !== cat) return false;
    if (!q) return true;
    return (
      a.id.toLowerCase().includes(q) ||
      a.codename.toLowerCase().includes(q) ||
      a.description.toLowerCase().includes(q)
    );
  });

  el.rosterGrid.textContent = '';
  for (const agent of filtered) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `roster-card${state.selectedAgentId === agent.id ? ' selected' : ''}`;

    const top = document.createElement('div');
    top.className = 'roster-card-top';
    const codename = document.createElement('span');
    codename.className = 'roster-codename';
    codename.textContent = agent.codename;
    const id = document.createElement('span');
    id.className = 'roster-id';
    id.textContent = agent.id;
    top.append(codename, id);

    const category = document.createElement('div');
    category.className = 'roster-cat';
    category.textContent = `${agent.category} · ${agent.allowedTools.join(', ')}`;

    const desc = document.createElement('div');
    desc.className = 'roster-desc';
    desc.textContent = agent.description;

    card.append(top, category, desc);
    card.addEventListener('click', () => {
      selectAgent(agent);
      showToast(`Active specialist: ${agent.codename}`);
    });
    el.rosterGrid.appendChild(card);
  }
}

el.activeAgentBar.addEventListener('click', () => {
  renderRoster();
  el.rosterModal.classList.remove('hidden');
});
el.rosterBtn.addEventListener('click', () => {
  renderRoster();
  el.rosterModal.classList.remove('hidden');
});
el.rosterCloseBtn.addEventListener('click', () => el.rosterModal.classList.add('hidden'));
el.rosterResetBtn.addEventListener('click', () => selectAgent(null));
el.rosterSearch.addEventListener('input', renderRoster);
el.rosterCategory.addEventListener('change', renderRoster);

/* Connectors Modal (100) */
let googleAuthState = { clientConfigured: false, connected: false, email: '' };

function updateGoogleAuthBar() {
  if (googleAuthState.connected) {
    el.googleAuthStatus.textContent = `Google Connected (${googleAuthState.email || 'OAuth'})`;
    el.googlePlaygroundLink.style.display = 'none';
    el.googleTokenInput.style.display = 'none';
    el.googleAuthBtn.textContent = 'Disconnect';
    el.googleAuthBtn.className = 'btn-secondary';
  } else if (googleAuthState.clientConfigured) {
    el.googleAuthStatus.textContent = 'Google Workspace:';
    el.googlePlaygroundLink.style.display = 'none';
    el.googleTokenInput.style.display = 'none';
    el.googleAuthBtn.textContent = 'Sign in with Google';
    el.googleAuthBtn.className = 'btn-primary';
  } else {
    el.googleAuthStatus.textContent = 'Google (public Docs/Sheets free; or paste token):';
    el.googlePlaygroundLink.style.display = '';
    el.googleTokenInput.style.display = '';
    el.googleAuthBtn.textContent = 'Connect';
    el.googleAuthBtn.className = 'btn-primary';
  }
}

el.googleAuthBtn.addEventListener('click', async () => {
  if (googleAuthState.connected) {
    await fetch('/api/auth/google/logout', { method: 'POST' });
    await openConnectorsModal();
  } else if (googleAuthState.clientConfigured) {
    window.location.href = '/api/auth/google/start';
  } else {
    const token = el.googleTokenInput.value.trim();
    if (!token) {
      el.googleTokenInput.focus();
      return;
    }
    const res = await fetch('/api/auth/google/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accessToken: token })
    });
    if (res.ok) {
      el.googleTokenInput.value = '';
      await openConnectorsModal();
    }
  }
});

function renderConnectors() {
  const q = el.connectorsSearch.value.trim().toLowerCase();
  const cat = el.connectorsCategory.value;
  const filtered = state.connectors.filter((c) => {
    if (cat && c.category !== cat) return false;
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q) ||
      c.tools.some((t) => t.name.toLowerCase().includes(q))
    );
  });

  el.connectorsGrid.textContent = '';
  for (const c of filtered) {
    const card = document.createElement('div');
    card.className = `roster-card${c.enabled ? ' selected' : ''}`;

    const top = document.createElement('div');
    top.className = 'roster-card-top';
    const title = document.createElement('span');
    title.className = 'roster-codename';
    title.textContent = c.name;
    const status = document.createElement('span');
    status.className = 'roster-id';
    status.textContent = c.configured ? (c.enabled ? 'Connected' : 'Ready') : `Needs ${c.envVars.join(', ')}`;
    top.append(title, status);

    const meta = document.createElement('div');
    meta.className = 'roster-cat';
    meta.textContent = `${c.category} · ${c.tools.map((t) => t.name).join(', ')}`;

    const desc = document.createElement('div');
    desc.className = 'roster-desc';
    desc.textContent = c.description;

    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.gap = '0.4rem';
    actions.style.marginTop = '0.35rem';

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = c.enabled ? 'btn-secondary' : 'btn-primary';
    toggleBtn.textContent = c.enabled ? 'Disable' : 'Enable';
    toggleBtn.addEventListener('click', async () => {
      const res = await fetch(`/api/connectors/${encodeURIComponent(c.id)}/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !c.enabled })
      });
      if (res.ok) {
        const { connector } = await res.json();
        state.connectors = state.connectors.map((item) => (item.id === connector.id ? connector : item));
        renderConnectors();
        showToast(`${connector.name} ${connector.enabled ? 'enabled' : 'disabled'}`);
      }
    });
    actions.appendChild(toggleBtn);

    if ((c.envVars ?? []).length > 0 && !c.envVars.includes('GOOGLE_ACCESS_TOKEN')) {
      const keyBtn = document.createElement('button');
      keyBtn.type = 'button';
      keyBtn.className = 'btn-secondary';
      keyBtn.textContent = c.configured ? 'Update Key' : 'Set Key';
      keyBtn.addEventListener('click', () => {
        let form = card.querySelector('.kv-add-form');
        if (form) {
          form.remove();
          return;
        }
        form = document.createElement('div');
        form.className = 'kv-add-form';
        form.style.marginTop = '0.45rem';
        const inputs = {};
        for (const varName of c.envVars) {
          const inp = document.createElement('input');
          inp.type = 'password';
          inp.placeholder = varName;
          inputs[varName] = inp;
          form.appendChild(inp);
        }
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'btn-primary';
        saveBtn.textContent = 'Save & Enable';
        saveBtn.addEventListener('click', async () => {
          const values = {};
          for (const [k, inp] of Object.entries(inputs)) {
            if (inp.value.trim()) values[k] = inp.value.trim();
          }
          const res = await fetch(`/api/connectors/${encodeURIComponent(c.id)}/credentials`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ values })
          });
          if (res.ok) {
            const { connector } = await res.json();
            state.connectors = state.connectors.map((item) => (item.id === connector.id ? connector : item));
            renderConnectors();
            showToast(`Configured ${connector.name}`);
          }
        });
        form.appendChild(saveBtn);
        card.appendChild(form);
      });
      actions.appendChild(keyBtn);
    }

    card.append(top, meta, desc, actions);
    el.connectorsGrid.appendChild(card);
  }
}

async function openConnectorsModal() {
  el.connectorsGrid.textContent = 'Loading…';
  el.connectorsModal.classList.remove('hidden');
  const res = await fetch('/api/connectors');
  if (!res.ok) {
    el.connectorsGrid.textContent = 'Failed to load connectors.';
    return;
  }
  const data = await res.json();
  state.connectors = data.connectors ?? [];
  googleAuthState = data.googleAuth ?? { clientConfigured: false, connected: false, email: '' };
  updateGoogleAuthBar();
  if (el.connectorsCategory.options.length <= 1) {
    for (const cat of data.categories ?? []) {
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = cat;
      el.connectorsCategory.appendChild(opt);
    }
  }
  renderConnectors();
}

el.connectorsBtn.addEventListener('click', openConnectorsModal);
el.connectorsCloseBtn.addEventListener('click', () => el.connectorsModal.classList.add('hidden'));
el.connectorsSearch.addEventListener('input', renderConnectors);
el.connectorsCategory.addEventListener('change', renderConnectors);

/* Custom Playbook Modal */
el.newWorkflowBtn.addEventListener('click', () => el.workflowModal.classList.remove('hidden'));
el.workflowCloseBtn.addEventListener('click', () => el.workflowModal.classList.add('hidden'));
el.workflowForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    name: el.wfName.value.trim(),
    category: el.wfCategory.value.trim() || 'Custom',
    mode: el.wfMode.value,
    description: el.wfDesc.value.trim(),
    prompt: el.wfPrompt.value.trim()
  };
  const res = await fetch('/api/workflows', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (res.ok) {
    el.workflowForm.reset();
    el.workflowModal.classList.add('hidden');
    await refreshWorkflows();
    showToast(`Saved playbook "${payload.name}"`);
  } else {
    showToast('Failed to save playbook', 'error');
  }
});

/* Command Palette (Ctrl+K / Cmd+K) */
function openCommandPalette() {
  el.cmdModal.classList.remove('hidden');
  el.cmdInput.value = '';
  state.cmdIndex = 0;
  renderCommandResults();
  el.cmdInput.focus();
}

function closeCommandPalette() {
  el.cmdModal.classList.add('hidden');
}

function renderCommandResults() {
  const q = el.cmdInput.value.trim().toLowerCase();
  const items = [];

  const actions = [
    { type: 'Action', title: 'New Session', sub: 'Start a fresh conversation', run: () => resetToNewSession() },
    { type: 'Action', title: 'Switch to Multi-Agent Mode', sub: 'Orchestrate 200 specialists automatically', run: () => setMode('multi') },
    { type: 'Action', title: 'Switch to Single-Agent Mode', sub: 'Direct hero or assistant chat', run: () => setMode('single') },
    { type: 'Action', title: 'Toggle Theme (Obsidian / Ivory)', sub: 'Switch dark or light studio palette', run: () => el.themeBtn.click() },
    { type: 'Action', title: 'Toggle Inspector Drawer', sub: 'Show or hide Trace, Browser, Memory, Logs, Files', run: () => el.inspectorToggleBtn.click() },
    { type: 'Action', title: 'Open Connectors (100)', sub: 'Manage integrations and OAuth', run: () => openConnectorsModal() }
  ];

  for (const act of actions) {
    if (!q || act.title.toLowerCase().includes(q) || act.sub.toLowerCase().includes(q)) {
      items.push(act);
    }
  }
  for (const wf of state.workflows) {
    if (!q || wf.name.toLowerCase().includes(q) || wf.category.toLowerCase().includes(q)) {
      items.push({ type: 'Playbook', title: wf.name, sub: wf.description, run: () => applyPlaybook(wf) });
    }
  }
  for (const ag of state.agents.slice(0, q ? 200 : 12)) {
    if (!q || ag.codename.toLowerCase().includes(q) || ag.id.toLowerCase().includes(q) || ag.category.toLowerCase().includes(q)) {
      items.push({ type: 'Agent', title: `${ag.codename} (${ag.id})`, sub: `${ag.category} · ${ag.description}`, run: () => selectAgent(ag) });
    }
    if (items.length > 35) break;
  }
  for (const f of state.files) {
    if (q && f.path.toLowerCase().includes(q)) {
      items.push({
        type: 'File',
        title: f.path,
        sub: 'Attach workspace file to prompt',
        run: () => attachWorkspaceFile(f.path)
      });
    }
    if (items.length > 45) break;
  }

  state.cmdItems = items.slice(0, 20);
  if (state.cmdIndex >= state.cmdItems.length) state.cmdIndex = 0;

  el.cmdResults.textContent = '';
  state.cmdItems.forEach((item, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cmd-item${idx === state.cmdIndex ? ' active' : ''}`;

    const left = document.createElement('div');
    left.className = 'cmd-item-left';
    const title = document.createElement('span');
    title.className = 'cmd-item-title';
    title.textContent = item.title;
    const sub = document.createElement('span');
    sub.className = 'cmd-item-sub';
    sub.textContent = item.sub;
    left.append(title, sub);

    const badge = document.createElement('span');
    badge.className = 'cmd-item-type';
    badge.textContent = item.type;

    btn.append(left, badge);
    btn.addEventListener('click', () => {
      closeCommandPalette();
      item.run();
    });
    el.cmdResults.appendChild(btn);
  });
}

el.cmdPaletteBtn.addEventListener('click', openCommandPalette);
el.cmdInput.addEventListener('input', () => {
  state.cmdIndex = 0;
  renderCommandResults();
});
el.cmdInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' && state.cmdItems.length) {
    e.preventDefault();
    state.cmdIndex = (state.cmdIndex + 1) % state.cmdItems.length;
    renderCommandResults();
  } else if (e.key === 'ArrowUp' && state.cmdItems.length) {
    e.preventDefault();
    state.cmdIndex = (state.cmdIndex - 1 + state.cmdItems.length) % state.cmdItems.length;
    renderCommandResults();
  } else if (e.key === 'Enter' && state.cmdItems[state.cmdIndex]) {
    e.preventDefault();
    const chosen = state.cmdItems[state.cmdIndex];
    closeCommandPalette();
    chosen.run();
  } else if (e.key === 'Escape') {
    closeCommandPalette();
  }
});

window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (el.cmdModal.classList.contains('hidden')) openCommandPalette();
    else closeCommandPalette();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
    e.preventDefault();
    el.shell.classList.toggle('sidebar-collapsed');
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
    e.preventDefault();
    setInspectorHidden(!el.layout.classList.contains('inspector-hidden'));
  } else if (e.key === 'Escape') {
    [el.cmdModal, el.rosterModal, el.connectorsModal, el.workflowModal, el.lightboxModal].forEach((m) => m.classList.add('hidden'));
  }
});

el.lightboxCloseBtn.addEventListener('click', () => el.lightboxModal.classList.add('hidden'));
[el.cmdModal, el.rosterModal, el.connectorsModal, el.workflowModal, el.lightboxModal].forEach((modal) => {
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.add('hidden');
  });
});

/* Inspector & Built-in Browser */
function switchInspectorTab(tabName) {
  if (el.layout.classList.contains('inspector-hidden')) {
    setInspectorHidden(false);
  }
  document.querySelectorAll('.tab').forEach((b) => {
    const active = b.dataset.tab === tabName;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
  document.getElementById(`tab-${tabName}`)?.classList.add('active');
}

document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    switchInspectorTab(btn.dataset.tab);
    if (btn.dataset.tab === 'files' && state.files.length === 0) {
      refreshFilesList();
    }
  });
});

const browserState = {
  history: [],
  index: -1,
  viewMode: 'page',
  currentPage: null
};

function updateBrowserNavButtons() {
  el.browserBackBtn.disabled = browserState.index <= 0;
  el.browserFwdBtn.disabled = browserState.index >= browserState.history.length - 1;
}

function renderBrowserPage() {
  const page = browserState.currentPage;
  if (!page) return;

  if (page.isLocalPreview) {
    el.browserFrame.classList.remove('hidden');
    el.browserReader.classList.add('hidden');
    el.browserFrame.srcdoc = page.html;
    el.browserMeta.textContent = page.title || 'HTML Preview';
    return;
  }

  const showReader = browserState.viewMode === 'reader' || !page.html;
  el.browserViewBtn.textContent = showReader ? 'Page' : 'Reader';
  el.browserMeta.textContent = `${page.status} · ${page.title || page.finalUrl}`;

  if (showReader) {
    el.browserFrame.classList.add('hidden');
    el.browserReader.classList.remove('hidden');
    el.browserReader.textContent = '';

    const titleEl = document.createElement('h3');
    titleEl.className = 'browser-reader-title';
    titleEl.textContent = page.title || page.finalUrl;

    const textEl = document.createElement('pre');
    textEl.className = 'browser-reader-text';
    textEl.textContent = page.text || '(No readable text extracted)';
    el.browserReader.append(titleEl, textEl);

    if (Array.isArray(page.links) && page.links.length > 0) {
      const linksTitle = document.createElement('div');
      linksTitle.className = 'trace-section-title';
      linksTitle.textContent = `Links (${page.links.length})`;
      el.browserReader.appendChild(linksTitle);

      const linksList = document.createElement('div');
      linksList.className = 'browser-links';
      for (const link of page.links) {
        const a = document.createElement('button');
        a.type = 'button';
        a.className = 'browser-link-btn';
        a.textContent = `${link.text} — ${link.url}`;
        a.addEventListener('click', () => navigateBrowser(link.url));
        linksList.appendChild(a);
      }
      el.browserReader.appendChild(linksList);
    }
  } else {
    el.browserReader.classList.add('hidden');
    el.browserFrame.classList.remove('hidden');
    const baseTag = `<base href="${page.finalUrl.replace(/"/g, '&quot;')}">`;
    const injected = /<head[^>]*>/i.test(page.html)
      ? page.html.replace(/<head[^>]*>/i, (m) => `${m}${baseTag}`)
      : `${baseTag}${page.html}`;
    el.browserFrame.srcdoc = injected;
  }
}

function previewHtmlInBrowser(htmlSource, label = 'HTML Preview') {
  switchInspectorTab('browser');
  el.browserUrlInput.value = 'preview://local-html';
  browserState.currentPage = { isLocalPreview: true, title: label, html: htmlSource };
  renderBrowserPage();
}

async function navigateBrowser(rawUrl, pushHistory = true) {
  let url = (rawUrl || '').trim();
  if (!url) return;
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  switchInspectorTab('browser');
  el.browserUrlInput.value = url;
  el.browserMeta.textContent = `Loading ${url}…`;
  el.browserGoBtn.disabled = true;

  try {
    const res = await fetch('/api/browser/fetch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load page');

    if (pushHistory) {
      browserState.history = browserState.history.slice(0, browserState.index + 1);
      browserState.history.push(data.finalUrl || url);
      browserState.index = browserState.history.length - 1;
    }
    browserState.currentPage = data;
    el.browserUrlInput.value = data.finalUrl || url;
    updateBrowserNavButtons();
    renderBrowserPage();
  } catch (err) {
    el.browserFrame.classList.add('hidden');
    el.browserReader.classList.remove('hidden');
    el.browserMeta.textContent = `Error: ${err.message}`;
    el.browserReader.textContent = err.message;
  } finally {
    el.browserGoBtn.disabled = false;
  }
}

el.browserToggleBtn.addEventListener('click', () => switchInspectorTab('browser'));
el.browserForm.addEventListener('submit', (e) => {
  e.preventDefault();
  navigateBrowser(el.browserUrlInput.value);
});
el.browserBackBtn.addEventListener('click', () => {
  if (browserState.index > 0) {
    browserState.index -= 1;
    updateBrowserNavButtons();
    navigateBrowser(browserState.history[browserState.index], false);
  }
});
el.browserFwdBtn.addEventListener('click', () => {
  if (browserState.index < browserState.history.length - 1) {
    browserState.index += 1;
    updateBrowserNavButtons();
    navigateBrowser(browserState.history[browserState.index], false);
  }
});
el.browserViewBtn.addEventListener('click', () => {
  browserState.viewMode = browserState.viewMode === 'page' ? 'reader' : 'page';
  renderBrowserPage();
});

/* Sidebar, Inspector, Theme, Controls */
el.sidebarToggleBtn.addEventListener('click', () => el.shell.classList.toggle('sidebar-collapsed'));
el.sidebarCloseBtn.addEventListener('click', () => el.shell.classList.add('sidebar-collapsed'));
el.sessionSearch.addEventListener('input', renderSessionsSidebar);
el.newChat.addEventListener('click', resetToNewSession);
el.refreshBtn.addEventListener('click', () => Promise.all([refreshInspectorData(), refreshFilesList(), refreshSessionsList()]));

el.segBtns.forEach((btn) => btn.addEventListener('click', () => setMode(btn.dataset.mode)));

el.fastModeBtn.addEventListener('click', () => {
  state.fastMode = !state.fastMode;
  el.fastModeBtn.setAttribute('aria-pressed', state.fastMode ? 'true' : 'false');
  el.fastModeBtn.textContent = state.fastMode ? 'Fast: On' : 'Fast: Off';
  el.fastModeBtn.classList.toggle('active-toggle', state.fastMode);
});

el.themeBtn.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  applyTheme(current === 'ivory' ? 'obsidian' : 'ivory');
});

function setInspectorHidden(hidden) {
  el.layout.classList.toggle('inspector-hidden', hidden);
  el.inspectorToggleBtn.textContent = hidden ? 'Show Inspector' : 'Inspector';
  localStorage.setItem('agent_inspector_hidden', hidden ? '1' : '0');
}

function setInspectorWidth(px) {
  const min = 260;
  const max = Math.max(min, Math.floor(window.innerWidth * 0.72));
  const clamped = Math.max(min, Math.min(max, px));
  document.documentElement.style.setProperty('--inspector-width', `${clamped}px`);
  localStorage.setItem('agent_inspector_width', String(clamped));
}

el.inspectorToggleBtn.addEventListener('click', () => {
  setInspectorHidden(!el.layout.classList.contains('inspector-hidden'));
});

let isResizing = false;
el.resizer.addEventListener('mousedown', (event) => {
  event.preventDefault();
  isResizing = true;
  el.resizer.classList.add('dragging');
  document.body.style.userSelect = 'none';
});
window.addEventListener('mousemove', (event) => {
  if (!isResizing) return;
  setInspectorWidth(window.innerWidth - event.clientX);
});
window.addEventListener('mouseup', () => {
  if (!isResizing) return;
  isResizing = false;
  el.resizer.classList.remove('dragging');
  document.body.style.userSelect = '';
});
el.resizer.addEventListener('keydown', (event) => {
  const current = Number.parseInt(getComputedStyle(document.documentElement).getPropertyValue('--inspector-width') || '400', 10);
  if (event.key === 'ArrowLeft') setInspectorWidth(current + 24);
  if (event.key === 'ArrowRight') setInspectorWidth(current - 24);
});

async function init() {
  applyTheme(localStorage.getItem('agent_ui_theme') || 'obsidian');
  const savedWidth = Number.parseInt(localStorage.getItem('agent_inspector_width') || '', 10);
  if (Number.isFinite(savedWidth) && savedWidth >= 260) {
    setInspectorWidth(savedWidth);
  }
  const savedHidden = localStorage.getItem('agent_inspector_hidden');
  setInspectorHidden(savedHidden === null ? window.innerWidth <= 980 : savedHidden === '1');
  if (window.innerWidth <= 980) {
    el.shell.classList.add('sidebar-collapsed');
  }
  setMode('single');
  renderToolTrace([]);

  try {
    const [healthRes, agentsRes] = await Promise.all([fetch('/api/health'), fetch('/api/agents')]);
    const health = await healthRes.json();
    el.statusText.textContent = `${health.provider} · ${health.model}`;

    if (agentsRes.ok) {
      const rosterData = await agentsRes.json();
      state.agents = rosterData.agents ?? [];
      for (const cat of rosterData.categories ?? []) {
        const opt = document.createElement('option');
        opt.value = cat;
        opt.textContent = cat;
        el.rosterCategory.appendChild(opt);
      }
    }

    await Promise.all([refreshSessionsList(), refreshWorkflows(), refreshFilesList(), refreshInspectorData()]);

    const lastConvId = localStorage.getItem('agent_last_conversation_id');
    if (lastConvId) {
      await loadConversation(lastConvId);
    }
  } catch {
    el.statusBadge.classList.add('offline');
    el.statusText.textContent = 'Offline';
  }
}

init();
