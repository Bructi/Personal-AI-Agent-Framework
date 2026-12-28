import path from 'node:path';

/**
 * Loads runtime configuration from environment variables with safe defaults.
 * Secrets are never exposed outside server-side modules.
 */
export function loadConfig(env = process.env, projectRoot = process.cwd()) {
  const port = Number.parseInt(env.PORT || '3000', 10);
  const provider = (env.LLM_PROVIDER || 'openai').trim().toLowerCase();
  const isLocal = provider === 'llamacpp' || provider === 'locallyuncensored' || /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])/i.test(env.LLM_BASE_URL || '');
  const defaultMaxTokens = isLocal ? '2048' : '8192';
  const maxSteps = Number.parseInt(env.MAX_AGENT_STEPS || '10', 10);
  const maxTokens = Number.parseInt(env.LLM_MAX_TOKENS || defaultMaxTokens, 10);
  const historyLimitRaw = env.MAX_HISTORY_MESSAGES ? Number.parseInt(env.MAX_HISTORY_MESSAGES, 10) : (isLocal ? 20 : 0);
  const dataDir = path.resolve(projectRoot, env.DATA_DIR || './data');
  const defaultModel = provider === 'gemini'
    ? 'gemini-2.5-flash'
    : provider === 'llamacpp'
      ? 'claude-sonnet-5'
      : provider === 'locallyuncensored'
        ? 'lu/LFM2.5-2.6B-heretic-Q8_0'
        : 'gpt-4o-mini';
  const defaultBaseUrl = provider === 'llamacpp'
    ? 'http://localhost:8081/v1'
    : provider === 'locallyuncensored'
      ? 'http://127.0.0.1:8129/v1'
      : 'https://api.openai.com/v1';

  return Object.freeze({
    projectRoot: path.resolve(projectRoot),
    dataDir,
    port: Number.isFinite(port) && port > 0 ? port : 3000,
    maxSteps: Number.isFinite(maxSteps) && maxSteps > 0 ? maxSteps : 10,
    llm: Object.freeze({
      provider,
      apiKey: (env.LLM_API_KEY || '').trim(),
      geminiApiKey: (env.GEMINI_API_KEY || env.LLM_API_KEY || '').trim(),
      baseUrl: (env.LLM_BASE_URL || defaultBaseUrl).trim().replace(/\/+$/, ''),
      model: (env.LLM_MODEL || defaultModel).trim(),
      fallbackModel: (env.LLM_FALLBACK_MODEL || (provider === 'gemini' ? 'gemini-3.0-flash' : '')).trim(),
      maxTokens: Number.isFinite(maxTokens) && maxTokens > 0 ? maxTokens : 8192,
      historyLimit: Number.isFinite(historyLimitRaw) && historyLimitRaw > 0 ? historyLimitRaw : null
    }),
    search: Object.freeze({
      provider: (env.SEARCH_PROVIDER || 'tavily').trim().toLowerCase(),
      apiKey: (env.SEARCH_API_KEY || '').trim(),
      apiUrl: (env.SEARCH_API_URL || '').trim()
    }),
    media: Object.freeze({
      dir: path.join(dataDir, 'media'),
      imageProvider: (env.IMAGE_PROVIDER || 'auto').trim().toLowerCase(),
      imageModel: (env.IMAGE_MODEL || 'imagen-3.0-generate-002').trim(),
      geminiApiKey: (env.GEMINI_API_KEY || env.LLM_API_KEY || '').trim(),
      videoProvider: (env.VIDEO_PROVIDER || 'auto').trim().toLowerCase(),
      videoModel: (env.VIDEO_MODEL || 'veo-2.0-generate-001').trim(),
      videoApiKey: (env.VIDEO_API_KEY || env.GEMINI_API_KEY || env.LLM_API_KEY || '').trim()
    }),
    googleOAuth: Object.freeze({
      clientId: (env.GOOGLE_CLIENT_ID || '').trim(),
      clientSecret: (env.GOOGLE_CLIENT_SECRET || '').trim(),
      redirectUri: (env.GOOGLE_REDIRECT_URI || `http://127.0.0.1:${Number.isFinite(port) && port > 0 ? port : 3000}/api/auth/google/callback`).trim()
    })
  });
}
