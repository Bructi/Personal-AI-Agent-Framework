const RETRYABLE_STATUS = new Set([429, 503]);

async function fetchWithRetry(fetchImpl, url, init, { maxRetries = 3, baseDelayMs = 600 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const response = await fetchImpl(url, init);
      if (!RETRYABLE_STATUS.has(response.status) || attempt === maxRetries) {
        return response;
      }
    } catch (err) {
      lastError = err;
      if (attempt === maxRetries) throw err;
    }
    if (baseDelayMs > 0) {
      const jitter = Math.floor(Math.random() * 200);
      await new Promise((r) => setTimeout(r, baseDelayMs * (2 ** attempt) + jitter));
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
  return JSON.parse(rawArgs);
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

/**
 * OpenAI-compatible Chat Completions provider (OpenAI, Groq, OpenRouter, Together, etc.).
 */
export class OpenAICompatibleProvider extends BaseLLMProvider {
  constructor({ apiKey, baseUrl = 'https://api.openai.com/v1', model = 'gpt-4o-mini', fetchImpl = fetch, retryDelayMs = 600 }) {
    super('OpenAICompatibleProvider');
    this.apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.model = model;
    this.fetch = fetchImpl;
    this.retryDelayMs = retryDelayMs;
  }

  async complete({ messages, tools = [], temperature = 0.2, maxTokens = 1024 }) {
    if (!this.apiKey) {
      throw new Error('LLM_API_KEY is required for OpenAICompatibleProvider');
    }

    const body = {
      model: this.model,
      messages: toOpenAIMessages(messages),
      temperature,
      max_tokens: maxTokens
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

    const response = await fetchWithRetry(this.fetch, `${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`
      },
      body: JSON.stringify(body)
    }, { baseDelayMs: this.retryDelayMs });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`LLM API error (${response.status}): ${errorText}`);
    }

    const data = await response.json();
    const choice = data.choices?.[0]?.message;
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
      usage: data.usage ?? {}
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
  constructor({ apiKey, model = 'gemini-2.5-flash', fallbackModel = '', fetchImpl = fetch, retryDelayMs = 600 }) {
    super('GeminiProvider');
    this.apiKey = apiKey;
    this.model = model;
    this.fallbackModel = fallbackModel;
    this.fetch = fetchImpl;
    this.retryDelayMs = retryDelayMs;
  }

  async complete({ messages, tools = [], temperature = 0.2, maxTokens = 1024 }) {
    if (!this.apiKey) {
      throw new Error('GEMINI_API_KEY (or LLM_API_KEY) is required for GeminiProvider');
    }

    const payload = toGeminiPayload(messages, tools, temperature, maxTokens);
    const candidates = [this.model, this.fallbackModel, 'gemini-3.0-flash', 'gemini-2.5-flash-lite']
      .filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx);

    let response;
    for (let i = 0; i < candidates.length; i += 1) {
      const targetModel = candidates[i];
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
      response = await fetchWithRetry(this.fetch, url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }, { baseDelayMs: this.retryDelayMs });

      if (response.ok) break;
      const isLast = i === candidates.length - 1;
      const shouldTryNextModel = RETRYABLE_STATUS.has(response.status) || response.status === 404;
      if (!shouldTryNextModel || isLast) {
        const errorText = await response.text();
        throw new Error(`Gemini API error (${response.status}): ${errorText}`);
      }
    }

    const data = await response.json();
    const parts = data.candidates?.[0]?.content?.parts ?? [];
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
        fallbackModel: llmConfig.fallbackModel
      });
    case 'mock':
      return new MockProvider();
    case 'openai':
    default:
      return new OpenAICompatibleProvider({
        apiKey: llmConfig.apiKey,
        baseUrl: llmConfig.baseUrl,
        model: llmConfig.model
      });
  }
}
