/**
 * External web search tool supporting Tavily and Brave Search APIs.
 */
export function createWebSearchTool({ searchConfig, fetchImpl = fetch }) {
  return {
    name: 'web_search',
    description: 'Search the web for current information using an external search API.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search query string'
        },
        maxResults: {
          type: 'number',
          description: 'Maximum number of results to return (1-10, default 5)'
        }
      },
      required: ['query']
    },
    destructive: false,
    async execute({ query, maxResults = 5 }) {
      if (typeof query !== 'string' || !query.trim()) {
        throw new Error('query must be a non-empty string');
      }
      if (!searchConfig?.apiKey) {
        throw new Error('SEARCH_API_KEY is not configured in environment variables');
      }

      const limit = Math.max(1, Math.min(10, Number(maxResults) || 5));
      const provider = (searchConfig.provider ?? 'tavily').toLowerCase();

      if (provider === 'brave') {
        const endpoint = searchConfig.apiUrl || 'https://api.search.brave.com/res/v1/web/search';
        const url = `${endpoint}?q=${encodeURIComponent(query)}&count=${limit}`;
        const response = await fetchImpl(url, {
          headers: {
            Accept: 'application/json',
            'X-Subscription-Token': searchConfig.apiKey
          }
        });
        if (!response.ok) {
          throw new Error(`Brave Search API error (${response.status}): ${await response.text()}`);
        }
        const data = await response.json();
        const results = (data.web?.results ?? []).map((item) => ({
          title: item.title,
          url: item.url,
          snippet: item.description ?? ''
        }));
        return { provider: 'brave', query, results };
      }

      // Default: Tavily-compatible POST API
      const endpoint = searchConfig.apiUrl || 'https://api.tavily.com/search';
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: searchConfig.apiKey,
          query,
          max_results: limit
        })
      });
      if (!response.ok) {
        throw new Error(`Tavily Search API error (${response.status}): ${await response.text()}`);
      }
      const data = await response.json();
      const results = (data.results ?? []).map((item) => ({
        title: item.title,
        url: item.url,
        snippet: item.content ?? ''
      }));
      return { provider: 'tavily', query, results };
    }
  };
}
