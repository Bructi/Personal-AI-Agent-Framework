const RETRYABLE_STATUS = new Set([429, 503]);

async function fetchWithRetry(fetchImpl, url, init, { maxRetries = 3, baseDelayMs = 600, signal = null } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (signal?.aborted) {
      throw signal.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError');
    }
    try {
      const response = await fetchImpl(url, signal ? { ...init, signal } : init);
      if (!RETRYABLE_STATUS.has(response.status) || attempt === maxRetries) {
        return response;
      }
    } catch (err) {
      if (signal?.aborted || err?.name === 'AbortError') {
        throw err;
      }
      lastError = err;
      if (attempt === maxRetries) throw err;
    }
    if (baseDelayMs > 0) {
      const jitter = Math.floor(Math.random() * 200);
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, baseDelayMs * (2 ** attempt) + jitter);
        if (signal) {
          const onAbort = () => {
            clearTimeout(timer);
            reject(signal.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError'));
          };
          signal.addEventListener('abort', onAbort, { once: true });
        }
      });
    }
  }
  throw lastError;
}

/**
 * Base contract for all LLM providers.
 */
export class BaseLLMProvider {
  constructor(name) {
    this.name = name;
  }

  /**
   * @param {object} params
   * @param {Array<object>} params.messages - Normalized conversation messages
   * @param {Array<object>} [params.tools] - Tool definitions ({ name, description, parameters })
   * @param {number} [params.temperature]
   * @param {number} [params.maxTokens]
   * @returns {Promise<{ content: string|null, toolCalls: Array<{id: string, name: string, arguments: object}>, usage: object }>}
   */
  async complete(_params) {
    throw new Error(`${this.name}.complete() is not implemented`);
  }
}

function safeParseJson(rawArgs) {
  if (typeof rawArgs === 'object' && rawArgs !== null) {
    return rawArgs;
  }
  if (typeof rawArgs !== 'string' || !rawArgs.trim()) {
    return {};
  }
  try {
    return JSON.parse(rawArgs);
  } catch {
    return { _raw: rawArgs };
  }
}

function toOpenAIMessages(messages) {
  return messages.map((msg) => {
    if (msg.role === 'tool') {
      return {
        role: 'tool',
        tool_call_id: msg.toolCallId,
        content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content)
      };
    }
    if (msg.role === 'assistant' && Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
      return {
        role: 'assistant',
        content: msg.content ?? null,
        tool_calls: msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.arguments ?? {})
          }
        }))
      };
    }
    return {
      role: msg.role,
      content: msg.content ?? ''
    };
  });
}

function isLocalBaseUrl(baseUrl) {
  try {
    const { hostname } = new URL(baseUrl);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]';
  } catch {
    return false;
  }
}

/**
 * OpenAI-compatible Chat Completions provider (OpenAI, Groq, OpenRouter, Together, local servers, etc.).
 */
export class OpenAICompatibleProvider extends BaseLLMProvider {
  constructor({ apiKey = '', baseUrl = 'https://api.openai.com/v1', model = 'gpt-4o-mini', maxTokens = 8192, fetchImpl = fetch, retryDelayMs = 600 }) {
    super('OpenAICompatibleProvider');
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.model = model;
    this.defaultMaxTokens = maxTokens;
    this.fetch = fetchImpl;
    this.retryDelayMs = retryDelayMs;
  }

  #buildRequest({ messages, tools = [], temperature = 0.2, maxTokens = this.defaultMaxTokens, stream = false }) {
    if (!this.apiKey && !isLocalBaseUrl(this.baseUrl)) {
      throw new Error('LLM_API_KEY is required for OpenAICompatibleProvider');
    }

    const body = {
      model: this.model,
      messages: toOpenAIMessages(messages),
      temperature,
      max_tokens: maxTokens,
      ...(stream ? { stream: true } : {})
    };

    if (tools.length > 0) {
      body.tools = tools.map((tool) => ({
        type: 'function',
        function: {
          name: tool.name,
          description: tool.description,
          parameters: tool.parameters
        }
      }));
      body.tool_choice = 'auto';
    }

    const headers = { 'Content-Type': 'application/json' };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    return { body, headers };
  }

  async complete(params) {
    const { body, headers } = this.#buildRequest({ ...params, stream: false });

    const response = await fetchWithRetry(this.fetch, `${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    }, { baseDelayMs: this.retryDelayMs, signal: params.signal ?? null });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`LLM API error (${response.status}): ${errorText}`);
    }

    const data = await response.json();
    const rawChoice = data.choices?.[0];
    const choice = rawChoice?.message;
    if (!choice) {
      throw new Error('LLM API returned no choices');
    }

    const toolCalls = (choice.tool_calls ?? []).map((tc, index) => ({
      id: tc.id ?? `call_${index}`,
      name: tc.function?.name,
      arguments: safeParseJson(tc.function?.arguments)
    }));

    return {
      content: choice.content ?? null,
      toolCalls,
      finishReason: rawChoice?.finish_reason ?? null,
      usage: data.usage ?? {}
    };
  }

  async completeStream({ messages, tools = [], temperature = 0.2, maxTokens = this.defaultMaxTokens, onToken = null, onReasoning = null, signal = null }) {
    const { body, headers } = this.#buildRequest({ messages, tools, temperature, maxTokens, stream: true });

    const response = await fetchWithRetry(this.fetch, `${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    }, { baseDelayMs: this.retryDelayMs, signal });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`LLM API error (${response.status}): ${errorText}`);
    }

    if (!response.body) {
      return this.complete({ messages, tools, temperature, maxTokens });
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let content = '';
    let finishReason = null;
    let usage = {};
    const toolCallMap = new Map();
    let streamInterruptedError = null;

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;

          let chunk;
          try {
            chunk = JSON.parse(payload);
          } catch {
            continue;
          }
          if (chunk.usage) usage = chunk.usage;

          const choice = chunk.choices?.[0];
          if (!choice) continue;
          if (choice.finish_reason) finishReason = choice.finish_reason;

          const delta = choice.delta ?? {};
          if (typeof delta.reasoning_content === 'string' && delta.reasoning_content && onReasoning) {
            onReasoning(delta.reasoning_content);
          }
          if (typeof delta.content === 'string' && delta.content) {
            content += delta.content;
            if (onToken) onToken(delta.content);
          }
          if (Array.isArray(delta.tool_calls)) {
            for (const tc of delta.tool_calls) {
              const idx = tc.index ?? 0;
              const existing = toolCallMap.get(idx) ?? { id: tc.id || `call_${idx}`, name: '', rawArgs: '' };
              if (tc.id) existing.id = tc.id;
              if (tc.function?.name) existing.name += tc.function.name;
              if (typeof tc.function?.arguments === 'string') existing.rawArgs += tc.function.arguments;
              toolCallMap.set(idx, existing);
            }
          }
        }
      }
    } catch (err) {
      if (signal?.aborted || err?.name === 'AbortError') {
        throw err;
      }
      streamInterruptedError = err;
    } finally {
      try {
        await reader.cancel();
      } catch {
        // Ignore reader cancel errors on already-closed streams
      }
    }

    if (streamInterruptedError) {
      if (content.trim().length > 0 || toolCallMap.size > 0) {
        finishReason = finishReason || 'stream_interrupted';
      } else {
        return this.complete({ messages, tools, temperature, maxTokens, signal });
      }
    }

    const toolCalls = Array.from(toolCallMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, tc]) => ({
        id: tc.id,
        name: tc.name,
        arguments: safeParseJson(tc.rawArgs)
      }));

    return {
      content: content || null,
      toolCalls,
      finishReason,
      usage
    };
  }
}

function toGeminiPayload(messages, tools, temperature, maxTokens) {
  const systemParts = messages
    .filter((m) => m.role === 'system')
    .map((m) => ({ text: m.content }));

  const contents = [];
  for (const msg of messages) {
    if (msg.role === 'system') continue;
    if (msg.role === 'user') {
      contents.push({ role: 'user', parts: [{ text: msg.content }] });
    } else if (msg.role === 'assistant') {
      const parts = [];
      if (msg.content) parts.push({ text: msg.content });
      for (const tc of msg.toolCalls ?? []) {
        const part = { functionCall: { name: tc.name, args: tc.arguments ?? {} } };
        if (tc.thoughtSignature) {
          part.thoughtSignature = tc.thoughtSignature;
        }
        parts.push(part);
      }
      contents.push({ role: 'model', parts });
    } else if (msg.role === 'tool') {
      const parsed = typeof msg.content === 'string' ? safeParseJsonOrWrap(msg.content) : msg.content;
      const fnPart = { functionResponse: { name: msg.toolName, response: parsed } };
      const prev = contents.at(-1);
      if (prev && prev.role === 'user' && prev.parts.every((p) => p.functionResponse)) {
        prev.parts.push(fnPart);
      } else {
        contents.push({ role: 'user', parts: [fnPart] });
      }
    }
  }

  const payload = {
    contents,
    generationConfig: { temperature, maxOutputTokens: maxTokens }
  };

  if (systemParts.length > 0) {
    payload.systemInstruction = { parts: systemParts };
  }

  if (tools.length > 0) {
    payload.tools = [{
      functionDeclarations: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters
      }))
    }];
  }

  return payload;
}

function safeParseJsonOrWrap(text) {
  try {
    return JSON.parse(text);
  } catch {
    return { result: text };
  }
}

/**
 * Google Gemini REST API provider.
 */
export class GeminiProvider extends BaseLLMProvider {
  constructor({ apiKey, model = 'gemini-2.5-flash', fallbackModel = '', maxTokens = 8192, fetchImpl = fetch, retryDelayMs = 600 }) {
    super('GeminiProvider');
    this.apiKey = apiKey;
    this.model = model;
    this.fallbackModel = fallbackModel;
    this.defaultMaxTokens = maxTokens;
    this.fetch = fetchImpl;
    this.retryDelayMs = retryDelayMs;
  }

  async complete({ messages, tools = [], temperature = 0.2, maxTokens = this.defaultMaxTokens, signal = null }) {
    if (!this.apiKey) {
      throw new Error('GEMINI_API_KEY (or LLM_API_KEY) is required for GeminiProvider');
    }

    const payload = toGeminiPayload(messages, tools, temperature, maxTokens);
    const candidates = [this.model, this.fallbackModel, 'gemini-3.0-flash', 'gemini-3.5-flash-lite', 'gemini-2.0-flash']
      .filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx);

    let response;
    for (let i = 0; i < candidates.length; i += 1) {
      const targetModel = candidates[i];
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
      response = await fetchWithRetry(this.fetch, url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }, { baseDelayMs: this.retryDelayMs, signal });

      if (response.ok) break;
      const isLast = i === candidates.length - 1;
      const shouldTryNextModel = RETRYABLE_STATUS.has(response.status) || response.status === 404;
      if (!shouldTryNextModel || isLast) {
        const errorText = await response.text();
        if (response.status === 400 && errorText.includes('API_KEY_INVALID')) {
          throw new Error(
            'Google rejected your Gemini API key (API_KEY_INVALID). The key in .env may have been revoked, expired, or had the Generative Language API disabled. Generate or copy a fresh key from https://aistudio.google.com/apikey, update GEMINI_API_KEY in .env, and restart the server.'
          );
        }
        throw new Error(`Gemini API error (${response.status}): ${errorText}`);
      }
    }

    const data = await response.json();
    const candidate = data.candidates?.[0];
    const parts = candidate?.content?.parts ?? [];
    const textParts = parts
      .filter((p) => typeof p.text === 'string' && !p.thought)
      .map((p) => p.text);
    const toolCalls = parts
      .filter((p) => p.functionCall)
      .map((p, index) => ({
        id: `gemini_call_${index}`,
        name: p.functionCall.name,
        arguments: p.functionCall.args ?? {},
        ...(p.thoughtSignature ? { thoughtSignature: p.thoughtSignature } : {})
      }));

    return {
      content: textParts.length > 0 ? textParts.join('\n') : null,
      toolCalls,
      finishReason: candidate?.finishReason ?? null,
      usage: data.usageMetadata ?? {}
    };
  }
}

/**
 * Deterministic mock provider for unit and integration testing.
 */
export class MockProvider extends BaseLLMProvider {
  constructor(handlerOrResponses = []) {
    super('MockProvider');
    this.handlerOrResponses = handlerOrResponses;
    this.callIndex = 0;
    this.calls = [];
  }

  async complete(params) {
    this.calls.push(params);
    if (typeof this.handlerOrResponses === 'function') {
      return this.handlerOrResponses(params, this.callIndex++);
    }
    const next = this.handlerOrResponses[this.callIndex];
    this.callIndex += 1;
    if (!next) {
      return { content: 'No more mock responses configured.', toolCalls: [], usage: {} };
    }
    return {
      content: next.content ?? null,
      toolCalls: next.toolCalls ?? [],
      finishReason: next.finishReason ?? null,
      usage: next.usage ?? { total_tokens: 0 }
    };
  }
}

export function createLLMProvider(llmConfig) {
  switch (llmConfig.provider) {
    case 'gemini':
      return new GeminiProvider({
        apiKey: llmConfig.geminiApiKey,
        model: llmConfig.model,
        fallbackModel: llmConfig.fallbackModel,
        maxTokens: llmConfig.maxTokens
      });
    case 'mock':
      return new MockProvider();
    case 'openai':
    default:
      return new OpenAICompatibleProvider({
        apiKey: llmConfig.apiKey,
        baseUrl: llmConfig.baseUrl,
        model: llmConfig.model,
        maxTokens: llmConfig.maxTokens
      });
  }
}
