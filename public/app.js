import { sanitizeMermaidSource } from '/mermaidSanitizer.js';

const state = {
  conversationId: null,
  pendingApproval: null,
  mode: 'single',
  selectedAgentId: null,
  agents: [],
  busy: false
};

const el = {
  badge: document.getElementById('status-badge'),
  modeSelect: document.getElementById('mode-select'),
  segBtns: document.querySelectorAll('.seg-btn'),
  activeAgentBar: document.getElementById('active-agent-bar'),
  activeAgentPill: document.getElementById('active-agent-pill'),
  multiBar: document.getElementById('multi-bar'),
  rosterBtn: document.getElementById('roster-btn'),
  rosterModal: document.getElementById('roster-modal'),
  rosterCloseBtn: document.getElementById('roster-close-btn'),
  rosterSearch: document.getElementById('roster-search'),
  rosterCategory: document.getElementById('roster-category'),
  rosterResetBtn: document.getElementById('roster-reset-btn'),
  rosterGrid: document.getElementById('roster-grid'),
  historyBtn: document.getElementById('history-btn'),
  historyModal: document.getElementById('history-modal'),
  historyCloseBtn: document.getElementById('history-close-btn'),
  historyGrid: document.getElementById('history-grid'),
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
  layout: document.querySelector('.layout'),
  resizer: document.getElementById('resizer'),
  inspectorToggleBtn: document.getElementById('inspector-toggle-btn'),
  themeBtn: document.getElementById('theme-btn'),
  newChat: document.getElementById('new-chat-btn'),
  messages: document.getElementById('messages'),
  form: document.getElementById('chat-form'),
  input: document.getElementById('prompt-input'),
  sendBtn: document.getElementById('send-btn'),
  approvalBanner: document.getElementById('approval-banner'),
  approvalDetails: document.getElementById('approval-details'),
  approveBtn: document.getElementById('approve-btn'),
  rejectBtn: document.getElementById('reject-btn'),
  refreshBtn: document.getElementById('refresh-btn'),
  tabTools: document.getElementById('tab-tools'),
  tabMemory: document.getElementById('tab-memory'),
  tabLogs: document.getElementById('tab-logs')
};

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
    ? `${agent.codename} (${agent.id}) • ${agent.allowedTools.join(', ')}`
    : 'Default Assistant (All Tools)';
  if (agent) {
    setMode('single');
  }
  el.rosterModal.classList.add('hidden');
}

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
    category.textContent = `${agent.category} • ${agent.allowedTools.join(', ')}`;

    const desc = document.createElement('div');
    desc.className = 'roster-desc';
    desc.textContent = agent.description;

    card.append(top, category, desc);
    card.addEventListener('click', () => selectAgent(agent));
    el.rosterGrid.appendChild(card);
  }
}

function applyTheme(theme) {
  if (theme === 'linear') {
    document.documentElement.setAttribute('data-theme', 'linear');
    el.themeBtn.textContent = 'Editorial Light';
  } else {
    document.documentElement.removeAttribute('data-theme');
    el.themeBtn.textContent = 'Linear Dark';
  }
  localStorage.setItem('agent_ui_theme', theme);
  if (window.mermaid) {
    window.mermaid.initialize({
      startOnLoad: false,
      suppressErrorRendering: true,
      theme: theme === 'linear' ? 'dark' : 'default'
    });
  }
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderRichMarkdown(container, rawText) {
  if (!window.marked || !window.DOMPurify) {
    container.textContent = rawText;
    return;
  }

  // Protect code blocks and TeX math from Marked before parsing Markdown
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

  // Restore code blocks so Marked parses them into <pre><code>
  protectedText = protectedText.replace(/@@RICH_TOKEN_(\d+)@@/g, (full, idx) => {
    const item = tokens[Number(idx)];
    return item.type === 'code' ? item.value : full;
  });

  const html = window.marked.parse(protectedText, { breaks: true, gfm: true });
  let safeHtml = window.DOMPurify.sanitize(html);

  // Restore math blocks as escaped text for KaTeX auto-render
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
      const wrapper = document.createElement('div');
      wrapper.className = 'mermaid';
      preEl.replaceWith(wrapper);

      try {
        const cleanSource = sanitizeMermaidSource(source);
        const renderId = `mermaid_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 7)}`;
        const { svg } = await window.mermaid.render(renderId, cleanSource);
        wrapper.innerHTML = svg;
      } catch {
        // Fallback cleanly to readable code block instead of Mermaid's error bomb
        wrapper.replaceWith(preEl);
      }
    });
  }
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
  el.messages.scrollTop = el.messages.scrollHeight;
}

function appendMessage(role, label, text, rightMeta = '', mediaItems = []) {
  const empty = el.messages.querySelector('.empty-state');
  if (empty) empty.remove();

  const card = document.createElement('div');
  card.className = `msg ${role}`;

  const meta = document.createElement('div');
  meta.className = 'msg-meta';
  const left = document.createElement('span');
  left.textContent = label;
  const right = document.createElement('span');
  right.textContent = rightMeta;
  meta.append(left, right);

  const body = document.createElement('div');
  body.className = 'msg-body';
  if (role === 'assistant') {
    renderRichMarkdown(body, text);
  } else {
    body.textContent = text;
  }

  card.append(meta, body);
  appendMediaGallery(card, mediaItems);
  el.messages.appendChild(card);
  el.messages.scrollTop = el.messages.scrollHeight;
  return card;
}

function renderToolTrace(toolCalls = []) {
  el.tabTools.textContent = '';
  if (toolCalls.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'inspector-empty';
    empty.textContent = 'No tool calls in the latest turn.';
    el.tabTools.appendChild(empty);
    return;
  }

  for (const call of toolCalls) {
    const item = document.createElement('div');
    item.className = 'trace-item';

    const head = document.createElement('div');
    head.className = 'trace-head';

    const title = document.createElement('strong');
    title.textContent = `[step ${call.step ?? '?'}] ${call.toolName}`;

    const status = document.createElement('span');
    status.className = call.ok ? 'pill-ok' : 'pill-err';
    status.textContent = call.ok ? 'ok' : 'error';

    head.append(title, status);

    const pre = document.createElement('pre');
    pre.textContent = JSON.stringify({ arguments: call.arguments, result: call.result ?? call.error }, null, 2);

    item.append(head, pre);
    el.tabTools.appendChild(item);
  }
}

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

async function refreshInspectorData() {
  const [memRes, logsRes] = await Promise.all([fetch('/api/memory'), fetch('/api/logs')]);
  if (memRes.ok) {
    const { memory } = await memRes.json();
    const keys = Object.keys(memory);
    el.tabMemory.textContent = keys.length
      ? JSON.stringify(memory, null, 2)
      : 'No persistent JSON memory keys stored yet.';
  }
  if (logsRes.ok) {
    const { logs } = await logsRes.json();
    el.tabLogs.textContent = logs.length
      ? JSON.stringify(logs.slice().reverse(), null, 2)
      : 'No tool call audit logs recorded yet.';
  }
}

async function handleResponse(data) {
  state.conversationId = data.conversationId;
  if (state.conversationId) {
    localStorage.setItem('agent_last_conversation_id', state.conversationId);
  }
  renderToolTrace(data.toolCalls ?? []);
  updateApprovalUI(data.pendingApproval ?? null);

  if (data.status === 'approval_required') {
    appendMessage('assistant', `${data.agentName} • paused`, 'Waiting for approval to run destructive action.');
  } else {
    const tokens = data.usage?.totalTokens ? `${data.usage.totalTokens} tok` : '';
    const mediaItems = extractMediaItems(data.toolCalls ?? []);
    appendMessage(
      'assistant',
      `${data.agentName} • ${data.status} (${data.steps} step${data.steps === 1 ? '' : 's'})`,
      data.answer || '(No text output)',
      tokens,
      mediaItems
    );
  }
  await refreshInspectorData();
}

function setBusy(isBusy) {
  state.busy = isBusy;
  el.sendBtn.disabled = isBusy;
  el.approveBtn.disabled = isBusy;
  el.rejectBtn.disabled = isBusy;
}

async function submitMessage(message) {
  if (!message || state.busy) return;
  appendMessage('user', 'You', message);
  el.input.value = '';
  setBusy(true);
  const loadingCard = appendMessage('assistant loading', state.mode === 'multi' ? 'manager' : 'assistant', 'Thinking…');

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        mode: state.mode,
        agentId: state.mode === 'single' ? state.selectedAgentId : null,
        conversationId: state.conversationId
      })
    });
    const data = await res.json();
    loadingCard.remove();
    if (!res.ok) throw new Error(data.error ?? 'Request failed');
    await handleResponse(data);
  } catch (error) {
    loadingCard.remove();
    appendMessage('error', 'Error', error.message);
  } finally {
    setBusy(false);
  }
}

el.form.addEventListener('submit', (event) => {
  event.preventDefault();
  submitMessage(el.input.value.trim());
});

el.input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    submitMessage(el.input.value.trim());
  }
});

el.messages.addEventListener('click', (event) => {
  const btn = event.target.closest('.starter-btn');
  if (btn?.dataset.prompt) {
    submitMessage(btn.dataset.prompt);
  }
});

el.segBtns.forEach((btn) => {
  btn.addEventListener('click', () => setMode(btn.dataset.mode));
});

el.themeBtn.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme') === 'linear' ? 'linear' : 'editorial';
  applyTheme(current === 'linear' ? 'editorial' : 'linear');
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
el.refreshBtn.addEventListener('click', () => refreshInspectorData());

const STARTER_HTML = el.messages.innerHTML;

function resetToNewSession() {
  state.conversationId = null;
  localStorage.removeItem('agent_last_conversation_id');
  updateApprovalUI(null);
  el.messages.innerHTML = STARTER_HTML;
  renderToolTrace([]);
}

async function loadConversation(conversationId) {
  const res = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}`);
  if (!res.ok) return false;
  const conv = await res.json();

  state.conversationId = conv.id;
  localStorage.setItem('agent_last_conversation_id', conv.id);
  el.messages.textContent = '';

  for (const msg of conv.messages ?? []) {
    if (msg.role === 'user') {
      appendMessage('user', 'You', msg.content);
    } else if (msg.role === 'assistant' && msg.content && msg.content.trim()) {
      appendMessage('assistant', 'assistant • restored', msg.content);
    }
  }

  updateApprovalUI(conv.pendingApproval ?? null);
  el.historyModal.classList.add('hidden');
  return true;
}

async function openHistoryModal() {
  el.historyGrid.textContent = 'Loading…';
  el.historyModal.classList.remove('hidden');
  const res = await fetch('/api/conversations');
  if (!res.ok) {
    el.historyGrid.textContent = 'Failed to load conversations.';
    return;
  }
  const { conversations } = await res.json();
  el.historyGrid.textContent = '';
  if (!conversations.length) {
    el.historyGrid.textContent = 'No saved conversations yet.';
    return;
  }
  for (const conv of conversations) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `roster-card${state.conversationId === conv.id ? ' selected' : ''}`;

    const top = document.createElement('div');
    top.className = 'roster-card-top';
    const title = document.createElement('span');
    title.className = 'roster-codename';
    title.textContent = conv.title;
    const count = document.createElement('span');
    count.className = 'roster-id';
    count.textContent = `${conv.messageCount} msgs`;
    top.append(title, count);

    const meta = document.createElement('div');
    meta.className = 'roster-cat';
    meta.textContent = new Date(conv.updatedAt).toLocaleString();

    card.append(top, meta);
    card.addEventListener('click', () => loadConversation(conv.id));
    el.historyGrid.appendChild(card);
  }
}

el.newChat.addEventListener('click', resetToNewSession);
el.historyBtn.addEventListener('click', openHistoryModal);
el.historyCloseBtn.addEventListener('click', () => el.historyModal.classList.add('hidden'));

let cachedConnectors = [];
let googleAuthState = { clientConfigured: false, connected: false, email: '' };

function updateGoogleAuthBar() {
  if (googleAuthState.connected) {
    el.googleAuthStatus.textContent = `Google Connected (${googleAuthState.email || 'OAuth'})`;
    el.googlePlaygroundLink.style.display = 'none';
    el.googleTokenInput.style.display = 'none';
    el.googleAuthBtn.textContent = 'Disconnect';
    el.googleAuthBtn.className = 'btn-secondary';
    el.googleAuthBtn.disabled = false;
  } else if (googleAuthState.clientConfigured) {
    el.googleAuthStatus.textContent = 'Google Workspace:';
    el.googlePlaygroundLink.style.display = 'none';
    el.googleTokenInput.style.display = 'none';
    el.googleAuthBtn.textContent = 'Sign in with Google';
    el.googleAuthBtn.className = 'btn-primary';
    el.googleAuthBtn.disabled = false;
  } else {
    el.googleAuthStatus.textContent = 'Google (public Docs/Sheets work free; or paste token):';
    el.googlePlaygroundLink.style.display = '';
    el.googleTokenInput.style.display = '';
    el.googleAuthBtn.textContent = 'Connect';
    el.googleAuthBtn.className = 'btn-primary';
    el.googleAuthBtn.disabled = false;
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
  const filtered = cachedConnectors.filter((c) => {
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
    meta.textContent = `${c.category} • ${c.tools.map((t) => t.name).join(', ')}`;

    const desc = document.createElement('div');
    desc.className = 'roster-desc';
    desc.textContent = c.description;

    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.gap = '0.4rem';
    actions.style.marginTop = '0.45rem';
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
        cachedConnectors = cachedConnectors.map((item) => (item.id === connector.id ? connector : item));
        renderConnectors();
      }
    });
    actions.appendChild(toggleBtn);

    if ((c.envVars ?? []).length > 0 && !c.envVars.includes('GOOGLE_ACCESS_TOKEN')) {
      const keyBtn = document.createElement('button');
      keyBtn.type = 'button';
      keyBtn.className = 'btn-secondary';
      keyBtn.textContent = c.configured ? 'Update Key' : 'Set Key';
      keyBtn.addEventListener('click', () => {
        let form = card.querySelector('.key-form');
        if (form) {
          form.remove();
          return;
        }
        form = document.createElement('div');
        form.className = 'key-form';
        form.style.display = 'flex';
        form.style.flexDirection = 'column';
        form.style.gap = '0.35rem';
        form.style.marginTop = '0.45rem';
        const inputs = {};
        for (const varName of c.envVars) {
          const inp = document.createElement('input');
          inp.type = 'password';
          inp.placeholder = varName;
          inp.style.padding = '0.3rem 0.5rem';
          inp.style.borderRadius = '4px';
          inp.style.border = '1px solid var(--hairline)';
          inp.style.background = 'var(--surface-elevated)';
          inp.style.color = 'var(--ink)';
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
            cachedConnectors = cachedConnectors.map((item) => (item.id === connector.id ? connector : item));
            renderConnectors();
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
  cachedConnectors = data.connectors ?? [];
  googleAuthState = data.googleAuth ?? { clientConfigured: false, connected: false, email: '' };
  updateGoogleAuthBar();
  el.connectorsBtn.textContent = `Connectors (${data.total ?? cachedConnectors.length})`;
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

document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
  });
});

el.rosterBtn.addEventListener('click', () => {
  renderRoster();
  el.rosterModal.classList.remove('hidden');
});
el.rosterCloseBtn.addEventListener('click', () => el.rosterModal.classList.add('hidden'));
el.rosterResetBtn.addEventListener('click', () => selectAgent(null));
el.rosterSearch.addEventListener('input', renderRoster);
el.rosterCategory.addEventListener('change', renderRoster);

function setInspectorHidden(hidden) {
  el.layout.classList.toggle('inspector-hidden', hidden);
  el.inspectorToggleBtn.textContent = hidden ? 'Show Inspector' : 'Hide Inspector';
  localStorage.setItem('agent_inspector_hidden', hidden ? '1' : '0');
}

function setInspectorWidth(px) {
  const min = 240;
  const max = Math.max(min, Math.floor(window.innerWidth * 0.75));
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
  const current = Number.parseInt(getComputedStyle(document.documentElement).getPropertyValue('--inspector-width') || '420', 10);
  if (event.key === 'ArrowLeft') setInspectorWidth(current + 24);
  if (event.key === 'ArrowRight') setInspectorWidth(current - 24);
});

async function init() {
  applyTheme(localStorage.getItem('agent_ui_theme') || 'editorial');
  const savedWidth = Number.parseInt(localStorage.getItem('agent_inspector_width') || '', 10);
  if (Number.isFinite(savedWidth) && savedWidth >= 240) {
    setInspectorWidth(savedWidth);
  }
  setInspectorHidden(localStorage.getItem('agent_inspector_hidden') === '1');
  setMode('single');
  renderToolTrace([]);
  try {
    const [healthRes, agentsRes] = await Promise.all([fetch('/api/health'), fetch('/api/agents')]);
    const health = await healthRes.json();
    el.badge.textContent = `${health.provider} • ${health.model}`;
    if (agentsRes.ok) {
      const rosterData = await agentsRes.json();
      state.agents = rosterData.agents ?? [];
      el.rosterBtn.textContent = `Agents (${rosterData.total ?? state.agents.length})`;
      for (const cat of rosterData.categories ?? []) {
        const opt = document.createElement('option');
        opt.value = cat;
        opt.textContent = cat;
        el.rosterCategory.appendChild(opt);
      }
    }
    const lastConvId = localStorage.getItem('agent_last_conversation_id');
    if (lastConvId) {
      await loadConversation(lastConvId);
    }
    await refreshInspectorData();
  } catch {
    el.badge.textContent = 'Offline';
  }
}

init();
