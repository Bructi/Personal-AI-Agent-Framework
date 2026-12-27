import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { assertSafePublicUrl } from '../tools/browser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CATALOG_PATH = path.join(__dirname, 'publicApisCatalog.json');

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_CHARS = 20_000;

let cachedCatalog = null;

/**
 * Curated direct-callable JSON endpoint recipes mapped to entries in public-apis
 * so both the UI "Try Live" button and the agent get instant, zero-guesswork JSON endpoints.
 */
export const LIVE_ENDPOINT_RECIPES = [
  {
    name: 'Cat Facts',
    category: 'Animals',
    method: 'GET',
    endpoint: 'https://catfact.ninja/fact',
    description: 'Random cat fact (JSON)'
  },
  {
    name: 'Dog CEO',
    category: 'Animals',
    method: 'GET',
    endpoint: 'https://dog.ceo/api/breeds/image/random',
    description: 'Random dog image URL (JSON)'
  },
  {
    name: 'RandomFox',
    category: 'Animals',
    method: 'GET',
    endpoint: 'https://randomfox.ca/floof/',
    description: 'Random fox photo & link'
  },
  {
    name: 'Jikan',
    category: 'Anime',
    method: 'GET',
    endpoint: 'https://api.jikan.moe/v4/anime?q=frieren&limit=3',
    description: 'Search MyAnimeList via Jikan v4'
  },
  {
    name: 'Art Institute of Chicago',
    category: 'Art & Design',
    method: 'GET',
    endpoint: 'https://api.artic.edu/api/v1/artworks/search?q=monet&limit=3',
    description: 'Search museum artworks'
  },
  {
    name: 'Metropolitan Museum of Art',
    category: 'Art & Design',
    method: 'GET',
    endpoint: 'https://collectionapi.metmuseum.org/public/collection/v1/search?q=sunflowers',
    description: 'Search Met Museum collection IDs'
  },
  {
    name: 'Open Library',
    category: 'Books',
    method: 'GET',
    endpoint: 'https://openlibrary.org/search.json?q=dune&limit=3',
    description: 'Search books & authors'
  },
  {
    name: 'Gutendex',
    category: 'Books',
    method: 'GET',
    endpoint: 'https://gutendex.com/books/?search=sherlock',
    description: 'Project Gutenberg public-domain books'
  },
  {
    name: 'Nager.Date',
    category: 'Calendar',
    method: 'GET',
    endpoint: 'https://date.nager.at/api/v3/PublicHolidays/2026/US',
    description: 'Public holidays by year & country code'
  },
  {
    name: 'CoinGecko',
    category: 'Cryptocurrency',
    method: 'GET',
    endpoint: 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd,eur',
    description: 'Live crypto spot prices'
  },
  {
    name: 'Frankfurter',
    category: 'Currency Exchange',
    method: 'GET',
    endpoint: 'https://api.frankfurter.app/latest?from=USD&to=EUR,GBP,JPY',
    description: 'ECB foreign exchange rates'
  },
  {
    name: 'GitHub',
    category: 'Development',
    method: 'GET',
    endpoint: 'https://api.github.com/search/repositories?q=ai+agent&sort=stars&per_page=3',
    description: 'Search public GitHub repositories'
  },
  {
    name: 'ipify',
    category: 'Development',
    method: 'GET',
    endpoint: 'https://api.ipify.org?format=json',
    description: 'Get caller public IP address'
  },
  {
    name: 'Agify.io',
    category: 'Development',
    method: 'GET',
    endpoint: 'https://api.agify.io?name=alex',
    description: 'Predict age demographics from a first name'
  },
  {
    name: 'Free Dictionary',
    category: 'Dictionaries',
    method: 'GET',
    endpoint: 'https://api.dictionaryapi.dev/api/v2/entries/en/serendipity',
    description: 'English definitions, phonetics & examples'
  },
  {
    name: 'Datamuse',
    category: 'Dictionaries',
    method: 'GET',
    endpoint: 'https://api.datamuse.com/words?ml=calm+ocean&max=6',
    description: 'Find related words, rhymes & synonyms'
  },
  {
    name: 'JokeAPI',
    category: 'Entertainment',
    method: 'GET',
    endpoint: 'https://v2.jokeapi.dev/joke/Programming?safe-mode',
    description: 'Safe-mode programming jokes'
  },
  {
    name: 'Chuck Norris',
    category: 'Entertainment',
    method: 'GET',
    endpoint: 'https://api.chucknorris.io/jokes/random',
    description: 'Random Chuck Norris joke'
  },
  {
    name: 'Open-Meteo Air Quality',
    category: 'Environment',
    method: 'GET',
    endpoint: 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=40.71&longitude=-74.01&current=us_aqi,pm2_5',
    description: 'Live air quality & PM2.5'
  },
  {
    name: 'TheMealDB',
    category: 'Food & Drink',
    method: 'GET',
    endpoint: 'https://www.themealdb.com/api/json/v1/1/search.php?s=pasta',
    description: 'Search meals & cooking recipes'
  },
  {
    name: 'TheCocktailDB',
    category: 'Food & Drink',
    method: 'GET',
    endpoint: 'https://www.thecocktaildb.com/api/json/v1/1/search.php?s=mojito',
    description: 'Search drinks & mocktail recipes'
  },
  {
    name: 'Open Trivia',
    category: 'Games & Comics',
    method: 'GET',
    endpoint: 'https://opentdb.com/api.php?amount=3&type=multiple',
    description: 'Multiple-choice trivia questions'
  },
  {
    name: 'PokéAPI',
    category: 'Games & Comics',
    method: 'GET',
    endpoint: 'https://pokeapi.co/api/v2/pokemon/pikachu',
    description: 'Pokémon stats, types & abilities'
  },
  {
    name: 'Rick and Morty',
    category: 'Games & Comics',
    method: 'GET',
    endpoint: 'https://rickandmortyapi.com/api/character?name=rick',
    description: 'Rick and Morty character data'
  },
  {
    name: 'REST Countries',
    category: 'Geocoding',
    method: 'GET',
    endpoint: 'https://restcountries.com/v3.1/name/japan?fields=name,capital,population,region,currencies',
    description: 'Country facts, capitals & currencies'
  },
  {
    name: 'Zippopotam.us',
    category: 'Geocoding',
    method: 'GET',
    endpoint: 'https://api.zippopotam.us/us/90210',
    description: 'Postal code to city/coordinates'
  },
  {
    name: 'OpenFDA',
    category: 'Health',
    method: 'GET',
    endpoint: 'https://api.fda.gov/drug/label.json?search=openfda.generic_name:ibuprofen&limit=1',
    description: 'Public US FDA drug label info'
  },
  {
    name: 'iTunes Search',
    category: 'Music',
    method: 'GET',
    endpoint: 'https://itunes.apple.com/search?term=daft+punk&entity=album&limit=3',
    description: 'Search music tracks & albums'
  },
  {
    name: 'HackerNews',
    category: 'Open Data',
    method: 'GET',
    endpoint: 'https://hacker-news.firebaseio.com/v0/topstories.json',
    description: 'Top Hacker News story IDs'
  },
  {
    name: 'Wikipedia',
    category: 'Open Data',
    method: 'GET',
    endpoint: 'https://en.wikipedia.org/api/rest_v1/page/summary/Alan_Turing',
    description: 'Wikipedia article summary JSON'
  },
  {
    name: 'University Domains and Names',
    category: 'Open Data',
    method: 'GET',
    endpoint: 'https://universities.hipolabs.com/search?country=Canada&name=Toronto',
    description: 'Global universities & domains'
  },
  {
    name: 'Advice Slip',
    category: 'Personality',
    method: 'GET',
    endpoint: 'https://api.adviceslip.com/advice',
    description: 'Random piece of advice'
  },
  {
    name: 'Quotable',
    category: 'Personality',
    method: 'GET',
    endpoint: 'https://zenquotes.io/api/random',
    description: 'Inspirational quote JSON'
  },
  {
    name: 'Open Notify ISS',
    category: 'Science & Math',
    method: 'GET',
    endpoint: 'http://api.open-notify.org/iss-now.json',
    description: 'Real-time International Space Station position'
  },
  {
    name: 'SpaceX',
    category: 'Science & Math',
    method: 'GET',
    endpoint: 'https://api.spacexdata.com/v4/launches/latest',
    description: 'Latest SpaceX launch details'
  },
  {
    name: 'arXiv',
    category: 'Science & Math',
    method: 'GET',
    endpoint: 'https://export.arxiv.org/api/query?search_query=all:agent&max_results=2',
    description: 'Search scientific preprints'
  },
  {
    name: 'TheSportsDB',
    category: 'Sports & Fitness',
    method: 'GET',
    endpoint: 'https://www.thesportsdb.com/api/v1/json/3/searchteams.php?t=Arsenal',
    description: 'Search sports teams & leagues'
  },
  {
    name: 'JSONPlaceholder',
    category: 'Test Data',
    method: 'GET',
    endpoint: 'https://jsonplaceholder.typicode.com/posts?_limit=3',
    description: 'Mock REST posts for prototyping'
  },
  {
    name: 'RandomUser',
    category: 'Test Data',
    method: 'GET',
    endpoint: 'https://randomuser.me/api/?results=2',
    description: 'Fake user profiles for testing'
  },
  {
    name: 'Open-Meteo',
    category: 'Weather',
    method: 'GET',
    endpoint: 'https://api.open-meteo.com/v1/forecast?latitude=35.68&longitude=139.77&current=temperature_2m,wind_speed_10m',
    description: 'Free global weather forecast (no key)'
  },
  {
    name: 'TVMaze',
    category: 'Video',
    method: 'GET',
    endpoint: 'https://api.tvmaze.com/search/shows?q=severance',
    description: 'Search TV shows & episodes'
  }
];

const RECIPE_BY_NAME = new Map(LIVE_ENDPOINT_RECIPES.map((r) => [r.name.toLowerCase(), r]));

export function loadPublicApisCatalog() {
  if (cachedCatalog) return cachedCatalog;
  const raw = readFileSync(CATALOG_PATH, 'utf8');
  const parsed = JSON.parse(raw);
  cachedCatalog = parsed.map((entry, idx) => {
    const recipe = RECIPE_BY_NAME.get(entry.name.toLowerCase()) ?? null;
    return {
      id: `pub_${idx + 1}`,
      name: entry.name,
      category: entry.category,
      description: entry.description,
      url: entry.url,
      https: Boolean(entry.https),
      cors: entry.cors || 'Unknown',
      auth: 'No',
      liveEndpoint: recipe?.endpoint ?? null
    };
  });
  return cachedCatalog;
}

export function searchPublicApis({
  query = '',
  category = '',
  httpsOnly = false,
  corsOnly = false,
  liveOnly = false,
  limit = 40,
  offset = 0
} = {}) {
  const catalog = loadPublicApisCatalog();
  const q = String(query || '').trim().toLowerCase();
  const cat = String(category || '').trim().toLowerCase();

  const categoryCounts = {};
  for (const item of catalog) {
    categoryCounts[item.category] = (categoryCounts[item.category] || 0) + 1;
  }

  const matches = catalog.filter((item) => {
    if (cat && item.category.toLowerCase() !== cat) return false;
    if (httpsOnly && !item.https) return false;
    if (corsOnly && item.cors.toLowerCase() !== 'yes') return false;
    if (liveOnly && !item.liveEndpoint) return false;
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.url.toLowerCase().includes(q)
    );
  });

  // Sort entries with ready-to-call live endpoints first when searching/browsing
  matches.sort((a, b) => Number(Boolean(b.liveEndpoint)) - Number(Boolean(a.liveEndpoint)));

  const safeLimit = Math.min(Math.max(Number(limit) || 40, 1), 200);
  const safeOffset = Math.max(Number(offset) || 0, 0);

  return {
    totalCatalog: catalog.length,
    totalMatched: matches.length,
    categories: Object.keys(categoryCounts).sort(),
    categoryCounts,
    livePresetsCount: LIVE_ENDPOINT_RECIPES.length,
    apis: matches.slice(safeOffset, safeOffset + safeLimit)
  };
}

export async function fetchWithTimeout(fetchImpl, url, init = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`Request timed out after ${timeoutMs}ms`));
  }, timeoutMs);
  timer.unref?.();

  let signal = controller.signal;
  if (init?.signal && typeof AbortSignal.any === 'function') {
    signal = AbortSignal.any([init.signal, controller.signal]);
  }

  try {
    return await fetchImpl(url, { ...init, signal });
  } catch (err) {
    if (controller.signal.aborted && err?.name !== 'AbortError') {
      throw new Error(`Request to ${url} timed out after ${timeoutMs}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function executePublicApiUrl(
  rawUrl,
  { method = 'GET', params = null, headers = {}, fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = {}
) {
  const parsed = assertSafePublicUrl(rawUrl);
  if (params && typeof params === 'object') {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        parsed.searchParams.set(k, String(v));
      }
    }
  }

  const safeMethod = String(method || 'GET').toUpperCase() === 'POST' ? 'POST' : 'GET';
  const startedAt = Date.now();
  const res = await fetchWithTimeout(
    fetchImpl,
    parsed.toString(),
    {
      method: safeMethod,
      headers: {
        Accept: 'application/json, text/plain;q=0.9, */*;q=0.8',
        'User-Agent': 'PersonalAIAgentStudio/1.0 (+public-apis)',
        ...(headers && typeof headers === 'object' ? headers : {})
      }
    },
    timeoutMs
  );

  const durationMs = Date.now() - startedAt;
  const contentType = res.headers?.get?.('content-type') || '';
  const text = await res.text();
  const clipped = text.length > MAX_RESPONSE_CHARS ? text.slice(0, MAX_RESPONSE_CHARS) : text;

  let data = clipped;
  if (contentType.includes('json') || clipped.trim().startsWith('{') || clipped.trim().startsWith('[')) {
    try {
      data = JSON.parse(text);
    } catch {
      data = clipped;
    }
  }

  if (!res.ok) {
    throw new Error(`Public API HTTP ${res.status} from ${parsed.hostname}: ${typeof data === 'string' ? data.slice(0, 200) : JSON.stringify(data).slice(0, 200)}`);
  }

  return {
    ok: true,
    status: res.status,
    durationMs,
    url: parsed.toString(),
    contentType,
    truncated: text.length > MAX_RESPONSE_CHARS,
    data
  };
}

export function createPublicApiTools({ fetchImpl = fetch } = {}) {
  return [
    {
      name: 'public_api_search',
      description: 'Search 1,490+ free no-auth APIs from the public-apis directory by keyword or category (weather, trivia, animals, finance, books, food, space, anime, dictionaries, etc.) without needing any API key.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Keyword like "weather", "joke", "pokemon", "books", "space", "currency"' },
          category: { type: 'string', description: 'Optional category filter (e.g., Animals, Weather, Science & Math)' },
          liveOnly: { type: 'boolean', description: 'If true, return only APIs with ready-to-call JSON endpoints' },
          limit: { type: 'number', description: 'Max results to return (default 10)' }
        }
      },
      destructive: false,
      async execute({ query = '', category = '', liveOnly = false, limit = 10 } = {}) {
        const result = searchPublicApis({
          query,
          category,
          liveOnly,
          limit: Math.min(Math.max(Number(limit) || 10, 1), 25)
        });
        return {
          totalCatalog: result.totalCatalog,
          totalMatched: result.totalMatched,
          apis: result.apis.map((a) => ({
            name: a.name,
            category: a.category,
            description: a.description,
            url: a.url,
            https: a.https,
            cors: a.cors,
            ...(a.liveEndpoint ? { liveEndpoint: a.liveEndpoint } : {})
          }))
        };
      }
    },
    {
      name: 'public_api_call',
      description: 'Call any free no-auth public REST/JSON API endpoint directly over HTTPS/HTTP with fast timeout protection and JSON parsing.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'Full public http/https API URL (e.g., https://catfact.ninja/fact or https://api.dictionaryapi.dev/api/v2/entries/en/hello)' },
          params: { type: 'object', description: 'Optional query string key/value parameters' }
        },
        required: ['url']
      },
      destructive: false,
      async execute({ url, params = null }) {
        return executePublicApiUrl(url, { params, fetchImpl });
      }
    },
    {
      name: 'public_dictionary_define',
      description: 'Look up English word definitions, phonetics, and synonyms using Free Dictionary & Datamuse (zero API key required).',
      parameters: {
        type: 'object',
        properties: {
          word: { type: 'string', description: 'Word to define' }
        },
        required: ['word']
      },
      destructive: false,
      async execute({ word }) {
        const clean = encodeURIComponent(String(word || '').trim());
        const res = await executePublicApiUrl(`https://api.dictionaryapi.dev/api/v2/entries/en/${clean}`, { fetchImpl });
        const first = Array.isArray(res.data) ? res.data[0] : res.data;
        return {
          word: first?.word ?? word,
          phonetic: first?.phonetic ?? '',
          meanings: (first?.meanings ?? []).slice(0, 3).map((m) => ({
            partOfSpeech: m.partOfSpeech,
            definitions: (m.definitions ?? []).slice(0, 2).map((d) => d.definition)
          }))
        };
      }
    },
    {
      name: 'public_holidays_lookup',
      description: 'Look up official public holidays for any country code and year via Nager.Date (no API key).',
      parameters: {
        type: 'object',
        properties: {
          year: { type: 'number', description: '4-digit year (e.g. 2026)' },
          countryCode: { type: 'string', description: 'ISO 2-letter country code (e.g. US, IN, GB, JP, DE)' }
        },
        required: ['countryCode']
      },
      destructive: false,
      async execute({ year = new Date().getFullYear(), countryCode = 'US' }) {
        const y = Number(year) || new Date().getFullYear();
        const cc = encodeURIComponent(String(countryCode).trim().toUpperCase());
        const res = await executePublicApiUrl(`https://date.nager.at/api/v3/PublicHolidays/${y}/${cc}`, { fetchImpl });
        return {
          year: y,
          countryCode: cc,
          holidays: Array.isArray(res.data) ? res.data.slice(0, 25) : res.data
        };
      }
    },
    {
      name: 'public_fun_spark',
      description: 'Fetch fun free no-auth content: programming/random jokes, trivia questions, cat/dog facts, advice, or inspirational quotes.',
      parameters: {
        type: 'object',
        properties: {
          kind: {
            type: 'string',
            enum: ['joke', 'trivia', 'cat_fact', 'dog_pic', 'advice', 'quote'],
            description: 'Type of fun spark to fetch'
          },
          amount: { type: 'number', description: 'Number of trivia questions (1-5)' }
        },
        required: ['kind']
      },
      destructive: false,
      async execute({ kind = 'joke', amount = 3 }) {
        if (kind === 'cat_fact') return (await executePublicApiUrl('https://catfact.ninja/fact', { fetchImpl })).data;
        if (kind === 'dog_pic') return (await executePublicApiUrl('https://dog.ceo/api/breeds/image/random', { fetchImpl })).data;
        if (kind === 'advice') return (await executePublicApiUrl('https://api.adviceslip.com/advice', { fetchImpl })).data;
        if (kind === 'quote') return (await executePublicApiUrl('https://zenquotes.io/api/random', { fetchImpl })).data;
        if (kind === 'trivia') {
          const n = Math.min(Math.max(Number(amount) || 3, 1), 5);
          return (await executePublicApiUrl(`https://opentdb.com/api.php?amount=${n}&type=multiple`, { fetchImpl })).data;
        }
        return (await executePublicApiUrl('https://v2.jokeapi.dev/joke/Programming?safe-mode', { fetchImpl })).data;
      }
    },
    {
      name: 'public_food_recipe',
      description: 'Search meal or drink recipes for free using TheMealDB or TheCocktailDB (no API key required).',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Meal or drink name (e.g. pasta, curry, mojito)' },
          type: { type: 'string', enum: ['meal', 'drink'], description: 'meal or drink (default meal)' }
        },
        required: ['query']
      },
      destructive: false,
      async execute({ query, type = 'meal' }) {
        const q = encodeURIComponent(String(query || '').trim());
        const url = type === 'drink'
          ? `https://www.thecocktaildb.com/api/json/v1/1/search.php?s=${q}`
          : `https://www.themealdb.com/api/json/v1/1/search.php?s=${q}`;
        const res = await executePublicApiUrl(url, { fetchImpl });
        const list = res.data?.meals ?? res.data?.drinks ?? [];
        return {
          query,
          type,
          results: Array.isArray(list)
            ? list.slice(0, 4).map((item) => ({
                name: item.strMeal || item.strDrink,
                category: item.strCategory,
                area: item.strArea || item.strAlcoholic,
                instructions: String(item.strInstructions || '').slice(0, 500),
                thumb: item.strMealThumb || item.strDrinkThumb
              }))
            : []
        };
      }
    },
    {
      name: 'public_space_iss',
      description: 'Fetch live International Space Station coordinates or latest SpaceX launch telemetry (zero API key required).',
      parameters: {
        type: 'object',
        properties: {
          target: { type: 'string', enum: ['iss', 'spacex'], description: 'iss or spacex' }
        }
      },
      destructive: false,
      async execute({ target = 'iss' } = {}) {
        if (target === 'spacex') {
          const res = await executePublicApiUrl('https://api.spacexdata.com/v4/launches/latest', { fetchImpl });
          const d = res.data || {};
          return { name: d.name, date_utc: d.date_utc, success: d.success, details: d.details, webcast: d.links?.webcast };
        }
        return (await executePublicApiUrl('http://api.open-notify.org/iss-now.json', { fetchImpl })).data;
      }
    },
    {
      name: 'public_universities_search',
      description: 'Search universities worldwide by name and/or country using Hipolabs University Domains API (no key).',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          country: { type: 'string' }
        }
      },
      destructive: false,
      async execute({ name = '', country = '' } = {}) {
        const res = await executePublicApiUrl('https://universities.hipolabs.com/search', {
          params: { ...(name ? { name } : {}), ...(country ? { country } : {}) },
          fetchImpl
        });
        return {
          count: Array.isArray(res.data) ? res.data.length : 0,
          universities: Array.isArray(res.data) ? res.data.slice(0, 12) : res.data
        };
      }
    },
    {
      name: 'public_art_search',
      description: 'Search artworks from the Art Institute of Chicago open collection (no API key required).',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Artist, movement, or artwork title' }
        },
        required: ['query']
      },
      destructive: false,
      async execute({ query }) {
        const res = await executePublicApiUrl('https://api.artic.edu/api/v1/artworks/search', {
          params: { q: query, limit: 5, fields: 'id,title,artist_display,date_display,medium_display' },
          fetchImpl
        });
        return { query, artworks: res.data?.data ?? [] };
      }
    },
    {
      name: 'public_anime_search',
      description: 'Search anime titles, scores, and synopses using the Jikan (MyAnimeList) no-auth API.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Anime title or keyword' }
        },
        required: ['query']
      },
      destructive: false,
      async execute({ query }) {
        const res = await executePublicApiUrl('https://api.jikan.moe/v4/anime', {
          params: { q: query, limit: 5 },
          fetchImpl
        });
        return {
          query,
          results: (res.data?.data ?? []).map((a) => ({
            title: a.title,
            score: a.score,
            episodes: a.episodes,
            status: a.status,
            year: a.year,
            synopsis: String(a.synopsis || '').slice(0, 260),
            url: a.url
          }))
        };
      }
    }
  ];
}
