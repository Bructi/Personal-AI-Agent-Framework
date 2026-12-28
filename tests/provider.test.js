import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  OpenAICompatibleProvider,
  GeminiProvider,
  createLLMProvider
} from '../src/llm/provider.js';
import { loadConfig } from '../src/config.js';

describe('LLM Providers', () => {
  it('OpenAICompatibleProvider formats requests and parses tool_calls', async () => {
    let capturedUrl = '';
    let capturedBody = null;
    const mockFetch = async (url, init) => {
      capturedUrl = url;
      capturedBody = JSON.parse(init.body);
      return {
        ok: true,
        async json() {
          return {
            choices: [
              {
                message: {
                  content: null,
                  tool_calls: [
                    {
                      id: 'call_1',
                      type: 'function',
                      function: { name: 'calculator', arguments: '{"expression":"2+2"}' }
                    }
                  ]
                }
              }
            ],
            usage: { total_tokens: 12 }
          };
        }
      };
    };

    const provider = new OpenAICompatibleProvider({
      apiKey: 'test-key',
      baseUrl: 'https://api.example.com/v1',
      model: 'gpt-test',
      fetchImpl: mockFetch
    });

    const result = await provider.complete({
      messages: [
        { role: 'system', content: 'Be helpful' },
        { role: 'user', content: '2+2?' }
      ],
      tools: [{ name: 'calculator', description: 'Math', parameters: { type: 'object', properties: {} } }]
    });

    assert.equal(capturedUrl, 'https://api.example.com/v1/chat/completions');
    assert.equal(capturedBody.model, 'gpt-test');
    assert.equal(result.toolCalls[0].name, 'calculator');
    assert.deepEqual(result.toolCalls[0].arguments, { expression: '2+2' });
  });

  it('GeminiProvider formats requests and parses functionCall parts with thoughtSignature', async () => {
    const capturedBodies = [];
    const mockFetch = async (_url, init) => {
      capturedBodies.push(JSON.parse(init.body));
      return {
        ok: true,
        async json() {
          return {
            candidates: [
              {
                content: {
                  parts: [
                    { text: 'Computing...' },
                    {
                      functionCall: { name: 'calculator', args: { expression: '3*3' } },
                      thoughtSignature: 'sig_abc_123'
                    }
                  ]
                }
              }
            ],
            usageMetadata: { totalTokenCount: 10 }
          };
        }
      };
    };

    const provider = new GeminiProvider({
      apiKey: 'gem-key',
      model: 'gemini-test',
      fetchImpl: mockFetch
    });

    const first = await provider.complete({
      messages: [
        { role: 'system', content: 'Sys' },
        { role: 'user', content: '3*3' }
      ],
      tools: [{ name: 'calculator', description: 'Math', parameters: { type: 'object', properties: {} } }]
    });

    assert.equal(first.content, 'Computing...');
    assert.equal(first.toolCalls[0].name, 'calculator');
    assert.equal(first.toolCalls[0].thoughtSignature, 'sig_abc_123');

    await provider.complete({
      messages: [
        { role: 'system', content: 'Sys' },
        { role: 'user', content: '3*3' },
        { role: 'assistant', content: 'Computing...', toolCalls: first.toolCalls },
        { role: 'tool', toolCallId: first.toolCalls[0].id, toolName: 'calculator', content: '{"value":9}' }
      ],
      tools: []
    });

    const modelPart = capturedBodies[1].contents[1].parts.find((p) => p.functionCall);
    assert.equal(modelPart.thoughtSignature, 'sig_abc_123');
  });

  it('createLLMProvider selects provider by config', () => {
    assert.equal(createLLMProvider({ provider: 'openai', apiKey: 'k' }).name, 'OpenAICompatibleProvider');
    assert.equal(createLLMProvider({ provider: 'gemini', geminiApiKey: 'k' }).name, 'GeminiProvider');
    assert.equal(createLLMProvider({ provider: 'mock' }).name, 'MockProvider');
  });

  it('loadConfig defaults to gemini-2.5-flash when LLM_PROVIDER=gemini and LLM_MODEL is empty', () => {
    const cfg = loadConfig({ LLM_PROVIDER: 'gemini', LLM_MODEL: '', GEMINI_API_KEY: 'test' });
    assert.equal(cfg.llm.provider, 'gemini');
    assert.equal(cfg.llm.model, 'gemini-2.5-flash');
    assert.equal(cfg.llm.geminiApiKey, 'test');
  });

  it('loadConfig defaults to localhost:8081 and claude-sonnet-5 when LLM_PROVIDER=llamacpp', () => {
    const cfg = loadConfig({ LLM_PROVIDER: 'llamacpp' });
    assert.equal(cfg.llm.provider, 'llamacpp');
    assert.equal(cfg.llm.baseUrl, 'http://localhost:8081/v1');
    assert.equal(cfg.llm.model, 'claude-sonnet-5');
    assert.equal(cfg.llm.maxTokens, 2048);
    assert.equal(cfg.llm.historyLimit, 20);
    assert.equal(createLLMProvider(cfg.llm).name, 'OpenAICompatibleProvider');
  });

  it('OpenAICompatibleProvider.completeStream parses SSE content, reasoning, and tool_calls', async () => {
    const ssePayload = [
      'data: {"choices":[{"delta":{"reasoning_content":"Think"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"world"},"finish_reason":"stop"}]}\n\n',
      'data: [DONE]\n\n'
    ].join('');

    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(ssePayload));
        controller.close();
      }
    });

    const provider = new OpenAICompatibleProvider({
      apiKey: '',
      baseUrl: 'http://127.0.0.1:8129/v1',
      model: 'lu/LFM2.5-2.6B-heretic-Q8_0',
      fetchImpl: async () => new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
    });

    const tokens = [];
    const reasoning = [];
    const result = await provider.completeStream({
      messages: [{ role: 'user', content: 'Hi' }],
      onToken: (t) => tokens.push(t),
      onReasoning: (r) => reasoning.push(r)
    });

    assert.equal(result.content, 'Hello world');
    assert.equal(result.finishReason, 'stop');
    assert.deepEqual(tokens, ['Hello ', 'world']);
    assert.deepEqual(reasoning, ['Think']);
  });

  it('OpenAICompatibleProvider.completeStream preserves partial content if upstream stream drops mid-response', async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Partial "}}]}\n\n'));
      },
      pull() {
        throw new TypeError('terminated');
      }
    });

    const provider = new OpenAICompatibleProvider({
      apiKey: '',
      baseUrl: 'http://127.0.0.1:8129/v1',
      model: 'local-test',
      fetchImpl: async () => new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
    });

    const result = await provider.completeStream({
      messages: [{ role: 'user', content: 'Hi' }]
    });

    assert.equal(result.content, 'Partial ');
    assert.equal(result.finishReason, 'stream_interrupted');
  });

  it('OpenAICompatibleProvider.completeStream falls back to complete() when stream drops before any output', async () => {
    let callCount = 0;
    const provider = new OpenAICompatibleProvider({
      apiKey: '',
      baseUrl: 'http://127.0.0.1:8129/v1',
      model: 'local-test',
      retryDelayMs: 0,
      fetchImpl: async () => {
        callCount += 1;
        if (callCount === 1) {
          const brokenStream = new ReadableStream({
            pull() {
              throw new TypeError('network error');
            }
          });
          return new Response(brokenStream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
        }
        return new Response(JSON.stringify({
          choices: [{ message: { content: 'Recovered cleanly' }, finish_reason: 'stop' }],
          usage: { total_tokens: 5 }
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
    });

    const result = await provider.completeStream({
      messages: [{ role: 'user', content: 'Hi' }]
    });

    assert.equal(callCount, 2);
    assert.equal(result.content, 'Recovered cleanly');
  });
});
