const CORE_ALWAYS_ON_TOOLS = new Set([
  'calculator',
  'read_file',
  'web_search',
  'web_browse',
  'memory_read',
  'memory_write',
  'memory_delete',
  'delegate_task',
  'public_api_search',
  'public_api_call'
]);

const MEDIA_TOOLS = new Set(['generate_image', 'generate_video']);

const DOMAIN_HINTS = [
  {
    keywords: ['weather', 'forecast', 'temperature', 'rain', 'wind', 'climate', 'humidity', 'aqi', 'air quality'],
    tools: ['open_meteo_weather', 'public_api_search', 'public_api_call']
  },
  {
    keywords: ['joke', 'funny', 'trivia', 'quiz', 'cat', 'dog', 'advice', 'quote', 'fun', 'inspire', 'bored', 'riddle'],
    tools: ['public_fun_spark', 'public_api_search', 'public_api_call']
  },
  {
    keywords: ['define', 'definition', 'meaning', 'dictionary', 'synonym', 'word', 'phonetic', 'rhyme'],
    tools: ['public_dictionary_define', 'wikipedia_search', 'public_api_call']
  },
  {
    keywords: ['holiday', 'holidays', 'public holiday', 'vacation', 'calendar date'],
    tools: ['public_holidays_lookup', 'public_api_call']
  },
  {
    keywords: ['space', 'iss', 'station', 'spacex', 'rocket', 'launch', 'nasa', 'astronomy', 'planet', 'orbit'],
    tools: ['public_space_iss', 'nasa_apod', 'public_api_call']
  },
  {
    keywords: ['recipe', 'cook', 'meal', 'food', 'dinner', 'lunch', 'breakfast', 'cocktail', 'drink', 'ingredient'],
    tools: ['public_food_recipe', 'public_api_call']
  },
  {
    keywords: ['art', 'painting', 'museum', 'sculpture', 'artwork', 'monet', 'chicago'],
    tools: ['public_art_search', 'wikipedia_search']
  },
  {
    keywords: ['university', 'universities', 'college', 'campus', 'school'],
    tools: ['public_universities_search', 'wikipedia_search']
  },
  {
    keywords: ['anime', 'manga', 'myanimelist', 'jikan', 'episode'],
    tools: ['public_anime_search', 'public_api_call']
  },
  {
    keywords: ['crypto', 'bitcoin', 'btc', 'ethereum', 'eth', 'solana', 'token', 'coin', 'market cap'],
    tools: ['coingecko_price', 'coincap_assets']
  },
  {
    keywords: ['currency', 'exchange rate', 'forex', 'fx', 'usd', 'eur', 'inr', 'gbp', 'jpy', 'convert'],
    tools: ['frankfurter_rates']
  },
  {
    keywords: ['country', 'countries', 'capital', 'population', 'flag', 'continent'],
    tools: ['rest_countries_lookup']
  },
  {
    keywords: ['book', 'books', 'author', 'isbn', 'novel', 'library', 'read'],
    tools: ['open_library_search', 'wikipedia_search']
  },
  {
    keywords: ['paper', 'arxiv', 'pubmed', 'citation', 'doi', 'journal', 'study', 'clinical', 'medical', 'bio'],
    tools: ['arxiv_search', 'pubmed_search', 'crossref_works', 'semanticscholar_search']
  },
  {
    keywords: ['github', 'repo', 'repository', 'issue', 'pull request', 'star', 'open source'],
    tools: ['github_search_repos', 'github_create_issue', 'context7_search_libs', 'context7_get_docs']
  },
  {
    keywords: ['npm', 'pypi', 'python', 'pip', 'crate', 'cargo', 'rust', 'package', 'library', 'docs', 'sdk'],
    tools: ['npm_package_info', 'pypi_package_info', 'crates_search', 'context7_search_libs', 'context7_get_docs']
  },
  {
    keywords: ['hackernews', 'hacker news', 'hn', 'news', 'trending', 'tech news'],
    tools: ['hackernews_top', 'wikipedia_search']
  },
  {
    keywords: ['model', 'huggingface', 'dataset', 'transformer', 'llm', 'weights'],
    tools: ['huggingface_models']
  },
  {
    keywords: ['image', 'picture', 'draw', 'illustration', 'render', 'photo', 'generate image'],
    tools: ['generate_image']
  },
  {
    keywords: ['video', 'clip', 'animation', 'movie', 'generate video'],
    tools: ['generate_video']
  },
  {
    keywords: ['api', 'apis', 'public api', 'no auth', 'free api', 'endpoint', 'json api'],
    tools: ['public_api_search', 'public_api_call']
  }
];

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9_./:-]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

/**
 * Selects only configured, responsive, intent-matched tools for a prompt so local and cloud
 * models never pick unconfigured/unresponsive connectors like unauthenticated Google Slides.
 */
export function selectSmartAllowedTools({
  userMessage = '',
  availableToolNames = [],
  toolDefinitions = [],
  connectorsList = [],
  googleConnected = false,
  baseAllowedTools = null,
  maxConnectorTools = 8
} = {}) {
  if (Array.isArray(baseAllowedTools) && baseAllowedTools.length === 0) {
    return [];
  }

  const promptLower = String(userMessage || '').toLowerCase();
  const promptTokens = new Set(tokenize(promptLower));

  // Build map from toolName -> connector metadata
  const toolToConnector = new Map();
  for (const c of connectorsList) {
    const isGoogle = (c.envVars ?? []).includes('GOOGLE_ACCESS_TOKEN');
    const effectivelyConfigured = Boolean(c.configured || (isGoogle && googleConnected));
    for (const t of c.tools ?? []) {
      toolToConnector.set(t.name, {
        connectorId: c.id,
        name: c.name,
        category: c.category,
        description: c.description,
        enabled: Boolean(c.enabled),
        configured: effectivelyConfigured,
        isGoogle
      });
    }
  }

  // Determine Google Workspace explicit intent
  const hasGoogleDocsUrl = /docs\.google\.com\/document\//i.test(promptLower);
  const hasGoogleSheetsUrl = /docs\.google\.com\/spreadsheets\//i.test(promptLower);
  const hasGoogleSlidesUrl = /docs\.google\.com\/presentation\//i.test(promptLower);
  const mentionsSlides = hasGoogleSlidesUrl || /\b(google slides?|gslides?|presentation deck|slides?)\b/i.test(promptLower);
  const mentionsGmail = /\b(gmail|email|inbox|mail)\b/i.test(promptLower);
  const mentionsCalendar = /\b(calendar|schedule|meeting|events?)\b/i.test(promptLower);
  const mentionsDrive = /\b(google drive|gdrive|drive file)\b/i.test(promptLower);

  const isToolEligible = (toolName) => {
    const conn = toolToConnector.get(toolName);
    if (!conn) return true; // core or public-apis tool
    if (!conn.enabled) return false;

    // Strict guard for Google Slides: never expose unless explicitly requested AND (Google connected or explicit presentation URL)
    if (toolName === 'gslides_read') {
      return (googleConnected && mentionsSlides) || hasGoogleSlidesUrl;
    }
    if (toolName === 'gdocs_read' && !conn.configured) {
      return hasGoogleDocsUrl;
    }
    if (toolName === 'gsheets_read' && !conn.configured) {
      return hasGoogleSheetsUrl;
    }
    if (!conn.configured) {
      return false;
    }
    if (conn.isGoogle) {
      if (toolName.startsWith('gmail_') && !mentionsGmail) return false;
      if (toolName.startsWith('gcal_') && !mentionsCalendar) return false;
      if (toolName.startsWith('gdrive_') && !mentionsDrive) return false;
      if (toolName === 'gdocs_read' && !hasGoogleDocsUrl && !/\b(google doc|gdoc)\b/i.test(promptLower)) return false;
      if (toolName === 'gsheets_read' && !hasGoogleSheetsUrl && !/\b(google sheet|gsheet|spreadsheet)\b/i.test(promptLower)) return false;
    }
    return true;
  };

  const eligibleNames = availableToolNames.filter(isToolEligible);
  const eligibleSet = new Set(eligibleNames);

  // Score candidate optional tools (connector tools + specialized public-* tools)
  const hintBoosts = new Map();
  for (const hint of DOMAIN_HINTS) {
    const matched = hint.keywords.some((kw) => (kw.includes(' ') ? promptLower.includes(kw) : promptTokens.has(kw) || promptLower.includes(kw)));
    if (matched) {
      for (const toolName of hint.tools) {
        hintBoosts.set(toolName, (hintBoosts.get(toolName) || 0) + 12);
      }
    }
  }

  const defMap = new Map(toolDefinitions.map((d) => [d.name, d]));
  const scoredOptional = [];

  const chosen = new Set();
  const baseList = Array.isArray(baseAllowedTools) ? baseAllowedTools : null;

  for (const name of eligibleNames) {
    if (baseList && !baseList.includes(name) && !toolToConnector.has(name) && !name.startsWith('public_')) {
      continue;
    }
    if (CORE_ALWAYS_ON_TOOLS.has(name)) {
      if (!baseList || baseList.includes(name) || name.startsWith('public_')) {
        chosen.add(name);
      }
      continue;
    }
    if (MEDIA_TOOLS.has(name)) {
      if ((hintBoosts.get(name) || 0) > 0) {
        chosen.add(name);
      }
      continue;
    }

    let score = hintBoosts.get(name) || 0;
    const def = defMap.get(name);
    const conn = toolToConnector.get(name);
    const haystack = `${name} ${def?.description || ''} ${conn?.name || ''} ${conn?.category || ''}`.toLowerCase();

    if (promptLower.includes(name.toLowerCase())) {
      score += 30;
    }
    for (const tok of promptTokens) {
      if (tok.length >= 3 && haystack.includes(tok)) {
        score += 3;
      }
    }
    if (conn?.isGoogle && isToolEligible(name)) {
      score += 20;
    }

    if (score > 0) {
      scoredOptional.push({ name, score });
    }
  }

  scoredOptional.sort((a, b) => b.score - a.score);
  for (const item of scoredOptional.slice(0, maxConnectorTools)) {
    if (eligibleSet.has(item.name)) {
      chosen.add(item.name);
    }
  }

  // If user didn't match any domain keyword, keep up to 3 friendly zero-key discovery connectors if enabled
  if (scoredOptional.length === 0) {
    for (const fallbackName of ['context7_search_libs', 'context7_get_docs', 'wikipedia_search']) {
      if (eligibleSet.has(fallbackName) && chosen.size < 13) {
        chosen.add(fallbackName);
      }
    }
  }

  return Array.from(chosen);
}
