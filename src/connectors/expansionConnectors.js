import { fetchWithTimeout } from './publicApis.js';

function reqEnv(env, name, label) {
  const val = (env[name] || '').trim();
  if (!val) throw new Error(`${label} connector requires ${name} in .env`);
  return val;
}

async function apiJson(fetchImpl, url, init = {}, label = 'Connector', timeoutMs = 10_000) {
  const res = await fetchWithTimeout(fetchImpl, url, init, timeoutMs);
  if (!res.ok) {
    throw new Error(`${label} error (${res.status}): ${(await res.text()).slice(0, 240)}`);
  }
  return res.json();
}

function bearerConnector({ id, name, vendor, category, description, envVar, toolName, toolDesc, paramName = 'query', buildRequest, destructive = false }) {
  return ({ env, fetchImpl }) => ({
    id,
    name,
    vendor,
    category,
    description,
    envVars: envVar ? [envVar] : [],
    tools: [
      {
        name: toolName,
        description: toolDesc,
        parameters: {
          type: 'object',
          properties: { [paramName]: { type: 'string', description: `${name} query or identifier` } },
          required: envVar || paramName === 'query' ? [paramName] : []
        },
        destructive,
        async execute(args = {}) {
          const token = envVar ? reqEnv(env, envVar, name) : '';
          const req = buildRequest(args[paramName] ?? '', token);
          return apiJson(fetchImpl, req.url, req.init ?? {}, name);
        }
      }
    ]
  });
}

function publicConnector({ id, name, vendor, category, description, toolName, toolDesc, paramName = 'query', buildUrl }) {
  return bearerConnector({
    id, name, vendor, category, description, envVar: '', toolName, toolDesc, paramName,
    buildRequest: (val) => ({ url: buildUrl(val) })
  });
}

const EXPANSION_BUILDERS = [
  // 16-30: Zero-Key Open Knowledge, Registries & Public Data (15)
  publicConnector({
    id: 'wikipedia', name: 'Wikipedia', vendor: 'Wikimedia', category: 'Knowledge & Research',
    description: 'Search Wikipedia articles and summaries with zero API key.',
    toolName: 'wikipedia_search', toolDesc: 'Search Wikipedia articles by title/query.',
    buildUrl: (q) => `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&format=json&srlimit=5`
  }),
  publicConnector({
    id: 'arxiv', name: 'arXiv', vendor: 'Cornell arXiv', category: 'Knowledge & Research',
    description: 'Search scientific preprints across CS, AI, math, and physics.',
    toolName: 'arxiv_search', toolDesc: 'Query arXiv papers via Atom/JSON search.',
    buildUrl: (q) => `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(q)}&limit=5&fields=title,year,authors,url`
  }),
  publicConnector({
    id: 'hackernews', name: 'Hacker News', vendor: 'Y Combinator', category: 'Knowledge & Research',
    description: 'Search Hacker News discussions and top tech stories.',
    toolName: 'hn_search', toolDesc: 'Search Hacker News stories via Algolia HN API.',
    buildUrl: (q) => `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&hitsPerPage=8`
  }),
  publicConnector({
    id: 'npm-registry', name: 'npm Registry', vendor: 'npm', category: 'Package Registries',
    description: 'Look up npm packages, versions, and descriptions.',
    toolName: 'npm_search', toolDesc: 'Search npm packages.',
    buildUrl: (q) => `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(q)}&size=5`
  }),
  publicConnector({
    id: 'pypi', name: 'PyPI', vendor: 'Python PSF', category: 'Package Registries',
    description: 'Inspect Python package metadata and latest releases on PyPI.',
    toolName: 'pypi_package', toolDesc: 'Get PyPI package info by exact package name.', paramName: 'packageName',
    buildUrl: (pkg) => `https://pypi.org/pypi/${encodeURIComponent(pkg)}/json`
  }),
  publicConnector({
    id: 'crates-io', name: 'Crates.io', vendor: 'Rust', category: 'Package Registries',
    description: 'Search Rust crates and download stats on Crates.io.',
    toolName: 'crates_search', toolDesc: 'Search Rust crates.',
    buildUrl: (q) => `https://crates.io/api/v1/crates?q=${encodeURIComponent(q)}&per_page=5`
  }),
  publicConnector({
    id: 'docker-hub', name: 'Docker Hub', vendor: 'Docker', category: 'Package Registries',
    description: 'Search container images and tags on Docker Hub.',
    toolName: 'dockerhub_search', toolDesc: 'Search Docker Hub repositories.',
    buildUrl: (q) => `https://hub.docker.com/v2/search/repositories/?query=${encodeURIComponent(q)}&page_size=5`
  }),
  publicConnector({
    id: 'open-meteo', name: 'Open-Meteo Weather', vendor: 'Open-Meteo', category: 'Public Data',
    description: 'Geocode cities and fetch live weather forecasts without an API key.',
    toolName: 'weather_geocode', toolDesc: 'Search location coordinates and timezone for weather.',
    buildUrl: (q) => `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5`
  }),
  publicConnector({
    id: 'rest-countries', name: 'REST Countries', vendor: 'Open Data', category: 'Public Data',
    description: 'Look up country codes, currencies, languages, and populations.',
    toolName: 'country_lookup', toolDesc: 'Search country metadata by name.',
    buildUrl: (q) => `https://restcountries.com/v3.1/name/${encodeURIComponent(q)}?fields=name,capital,population,currencies,region`
  }),
  publicConnector({
    id: 'frankfurter-fx', name: 'Frankfurter FX', vendor: 'ECB Open Data', category: 'Finance & Crypto',
    description: 'Get live European Central Bank foreign exchange rates.',
    toolName: 'fx_rates', toolDesc: 'Get latest FX rates for a base currency (e.g. USD, EUR).', paramName: 'base',
    buildUrl: (b) => `https://api.frankfurter.app/latest?from=${encodeURIComponent(b || 'USD')}`
  }),
  publicConnector({
    id: 'coingecko', name: 'CoinGecko', vendor: 'CoinGecko', category: 'Finance & Crypto',
    description: 'Look up live cryptocurrency market prices and search coins.',
    toolName: 'coingecko_search', toolDesc: 'Search crypto assets on CoinGecko.',
    buildUrl: (q) => `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`
  }),
  publicConnector({
    id: 'open-library', name: 'Open Library', vendor: 'Internet Archive', category: 'Knowledge & Research',
    description: 'Search millions of books, authors, and ISBN metadata.',
    toolName: 'openlibrary_search', toolDesc: 'Search books in Open Library.',
    buildUrl: (q) => `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=5`
  }),
  publicConnector({
    id: 'pubmed', name: 'PubMed', vendor: 'NCBI / NIH', category: 'Knowledge & Research',
    description: 'Search biomedical literature and clinical abstracts on PubMed.',
    toolName: 'pubmed_search', toolDesc: 'Search PubMed article IDs.',
    buildUrl: (q) => `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(q)}&retmode=json&retmax=5`
  }),
  publicConnector({
    id: 'crossref', name: 'CrossRef', vendor: 'CrossRef', category: 'Knowledge & Research',
    description: 'Resolve DOIs and academic citations via CrossRef.',
    toolName: 'crossref_search', toolDesc: 'Search scholarly works and DOIs.',
    buildUrl: (q) => `https://api.crossref.org/works?query=${encodeURIComponent(q)}&rows=5`
  }),
  publicConnector({
    id: 'huggingface-hub', name: 'Hugging Face Hub', vendor: 'Hugging Face', category: 'AI & ML',
    description: 'Search open-source models and datasets on Hugging Face.',
    toolName: 'hf_search_models', toolDesc: 'Search Hugging Face models.',
    buildUrl: (q) => `https://huggingface.co/api/models?search=${encodeURIComponent(q)}&limit=5`
  }),

  // 31-45: Cloud, Hosting & DevOps (15)
  bearerConnector({
    id: 'vercel', name: 'Vercel', vendor: 'Vercel', category: 'Cloud & Hosting',
    description: 'List Vercel projects and recent deployments.', envVar: 'VERCEL_TOKEN',
    toolName: 'vercel_list_projects', toolDesc: 'List Vercel projects.',
    buildRequest: (_q, tok) => ({ url: 'https://api.vercel.com/v9/projects', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'cloudflare', name: 'Cloudflare', vendor: 'Cloudflare', category: 'Cloud & Hosting',
    description: 'List Cloudflare zones, Workers, and DNS records.', envVar: 'CLOUDFLARE_API_TOKEN',
    toolName: 'cloudflare_list_zones', toolDesc: 'List Cloudflare DNS zones.',
    buildRequest: (_q, tok) => ({ url: 'https://api.cloudflare.com/client/v4/zones', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'netlify', name: 'Netlify', vendor: 'Netlify', category: 'Cloud & Hosting',
    description: 'List Netlify sites and deploy statuses.', envVar: 'NETLIFY_TOKEN',
    toolName: 'netlify_list_sites', toolDesc: 'List Netlify sites.',
    buildRequest: (_q, tok) => ({ url: 'https://api.netlify.com/api/v1/sites', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'render', name: 'Render', vendor: 'Render', category: 'Cloud & Hosting',
    description: 'Inspect Render web services, jobs, and deploys.', envVar: 'RENDER_API_KEY',
    toolName: 'render_list_services', toolDesc: 'List Render services.',
    buildRequest: (_q, tok) => ({ url: 'https://api.render.com/v1/services?limit=10', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'fly-io', name: 'Fly.io', vendor: 'Fly.io', category: 'Cloud & Hosting',
    description: 'Inspect Fly.io apps and Machines.', envVar: 'FLY_API_TOKEN',
    toolName: 'fly_list_apps', toolDesc: 'List Fly.io apps for an org.',
    buildRequest: (org, tok) => ({ url: `https://api.machines.dev/v1/apps?org_slug=${encodeURIComponent(org || 'personal')}`, init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'railway', name: 'Railway', vendor: 'Railway', category: 'Cloud & Hosting',
    description: 'Query Railway projects and deployments via GraphQL.', envVar: 'RAILWAY_TOKEN',
    toolName: 'railway_projects', toolDesc: 'List Railway projects.',
    buildRequest: (_q, tok) => ({
      url: 'https://backboard.railway.app/graphql/v2',
      init: { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: '{ projects { edges { node { id name } } } }' }) }
    })
  }),
  bearerConnector({
    id: 'digitalocean', name: 'DigitalOcean', vendor: 'DigitalOcean', category: 'Cloud & Hosting',
    description: 'List DigitalOcean Droplets, Apps, and Databases.', envVar: 'DO_API_TOKEN',
    toolName: 'do_list_droplets', toolDesc: 'List DigitalOcean Droplets.',
    buildRequest: (_q, tok) => ({ url: 'https://api.digitalocean.com/v2/droplets?per_page=10', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'heroku', name: 'Heroku', vendor: 'Heroku', category: 'Cloud & Hosting',
    description: 'List Heroku apps and dynos.', envVar: 'HEROKU_API_KEY',
    toolName: 'heroku_list_apps', toolDesc: 'List Heroku apps.',
    buildRequest: (_q, tok) => ({ url: 'https://api.heroku.com/apps', init: { headers: { Authorization: `Bearer ${tok}`, Accept: 'application/vnd.heroku+json; version=3' } } })
  }),
  bearerConnector({
    id: 'gitlab', name: 'GitLab', vendor: 'GitLab', category: 'Developer Tools',
    description: 'Search GitLab projects and merge requests.', envVar: 'GITLAB_TOKEN',
    toolName: 'gitlab_search_projects', toolDesc: 'Search GitLab projects.',
    buildRequest: (q, tok) => ({ url: `https://gitlab.com/api/v4/projects?search=${encodeURIComponent(q)}&per_page=5`, init: { headers: { 'PRIVATE-TOKEN': tok } } })
  }),
  bearerConnector({
    id: 'bitbucket', name: 'Bitbucket', vendor: 'Atlassian', category: 'Developer Tools',
    description: 'List Bitbucket repositories and pull requests.', envVar: 'BITBUCKET_TOKEN',
    toolName: 'bitbucket_list_repos', toolDesc: 'List repositories in a Bitbucket workspace.', paramName: 'workspace',
    buildRequest: (ws, tok) => ({ url: `https://api.bitbucket.org/2.0/repositories/${encodeURIComponent(ws)}`, init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'circleci', name: 'CircleCI', vendor: 'CircleCI', category: 'Developer Tools',
    description: 'Inspect CircleCI pipelines and workflow runs.', envVar: 'CIRCLECI_TOKEN',
    toolName: 'circleci_pipelines', toolDesc: 'Get recent CircleCI pipelines for a project slug.', paramName: 'projectSlug',
    buildRequest: (slug, tok) => ({ url: `https://circleci.com/api/v2/project/${slug}/pipeline`, init: { headers: { 'Circle-Token': tok } } })
  }),
  bearerConnector({
    id: 'terraform-cloud', name: 'HCP Terraform', vendor: 'HashiCorp', category: 'Cloud & Hosting',
    description: 'List Terraform Cloud workspaces and run states.', envVar: 'TFC_TOKEN',
    toolName: 'tfc_list_workspaces', toolDesc: 'List workspaces for a Terraform Cloud org.', paramName: 'org',
    buildRequest: (org, tok) => ({ url: `https://app.terraform.io/api/v2/organizations/${encodeURIComponent(org)}/workspaces`, init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'sentry', name: 'Sentry', vendor: 'Sentry', category: 'Observability',
    description: 'List Sentry organizations, projects, and unresolved issues.', envVar: 'SENTRY_AUTH_TOKEN',
    toolName: 'sentry_list_projects', toolDesc: 'List Sentry projects.',
    buildRequest: (_q, tok) => ({ url: 'https://sentry.io/api/0/projects/', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'datadog', name: 'Datadog', vendor: 'Datadog', category: 'Observability',
    description: 'Query Datadog monitors and alert statuses.', envVar: 'DD_API_KEY',
    toolName: 'datadog_monitors', toolDesc: 'List Datadog monitors.',
    buildRequest: (_q, tok) => ({ url: 'https://api.datadoghq.com/api/v1/monitor?page_size=10', init: { headers: { 'DD-API-KEY': tok } } })
  }),
  bearerConnector({
    id: 'pagerduty', name: 'PagerDuty', vendor: 'PagerDuty', category: 'Observability',
    description: 'List active PagerDuty incidents and on-call schedules.', envVar: 'PAGERDUTY_TOKEN',
    toolName: 'pagerduty_incidents', toolDesc: 'List PagerDuty incidents.',
    buildRequest: (_q, tok) => ({ url: 'https://api.pagerduty.com/incidents?limit=10', init: { headers: { Authorization: `Token token=${tok}`, Accept: 'application/vnd.pagerduty+json;version=2' } } })
  }),

  // 46-60: Project Management, CRM & Productivity (15)
  bearerConnector({
    id: 'linear', name: 'Linear', vendor: 'Linear', category: 'Project Management',
    description: 'Query Linear issues, cycles, and team roadmaps via GraphQL.', envVar: 'LINEAR_API_KEY',
    toolName: 'linear_list_issues', toolDesc: 'List recent Linear issues.',
    buildRequest: (_q, tok) => ({
      url: 'https://api.linear.app/graphql',
      init: { method: 'POST', headers: { Authorization: tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: '{ issues(first: 10) { nodes { id identifier title state { name } } } }' }) }
    })
  }),
  bearerConnector({
    id: 'asana', name: 'Asana', vendor: 'Asana', category: 'Project Management',
    description: 'List Asana workspaces, projects, and tasks.', envVar: 'ASANA_ACCESS_TOKEN',
    toolName: 'asana_workspaces', toolDesc: 'List Asana workspaces.',
    buildRequest: (_q, tok) => ({ url: 'https://app.asana.com/api/1.0/workspaces', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'trello', name: 'Trello', vendor: 'Atlassian', category: 'Project Management',
    description: 'List Trello boards and cards.', envVar: 'TRELLO_TOKEN',
    toolName: 'trello_boards', toolDesc: 'List Trello boards for current member.',
    buildRequest: (_q, tok) => ({ url: `https://api.trello.com/1/members/me/boards?token=${encodeURIComponent(tok)}`, init: {} })
  }),
  bearerConnector({
    id: 'clickup', name: 'ClickUp', vendor: 'ClickUp', category: 'Project Management',
    description: 'List ClickUp workspaces, spaces, and tasks.', envVar: 'CLICKUP_API_TOKEN',
    toolName: 'clickup_teams', toolDesc: 'List ClickUp teams/workspaces.',
    buildRequest: (_q, tok) => ({ url: 'https://api.clickup.com/api/v2/team', init: { headers: { Authorization: tok } } })
  }),
  bearerConnector({
    id: 'monday', name: 'Monday.com', vendor: 'Monday.com', category: 'Project Management',
    description: 'Query Monday.com boards and items via GraphQL.', envVar: 'MONDAY_API_TOKEN',
    toolName: 'monday_boards', toolDesc: 'List Monday.com boards.',
    buildRequest: (_q, tok) => ({
      url: 'https://api.monday.com/v2',
      init: { method: 'POST', headers: { Authorization: tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: '{ boards(limit: 10) { id name } }' }) }
    })
  }),
  bearerConnector({
    id: 'airtable', name: 'Airtable', vendor: 'Airtable', category: 'Database',
    description: 'List Airtable bases and read table records.', envVar: 'AIRTABLE_API_KEY',
    toolName: 'airtable_list_bases', toolDesc: 'List accessible Airtable bases.',
    buildRequest: (_q, tok) => ({ url: 'https://api.airtable.com/v0/meta/bases', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'hubspot', name: 'HubSpot', vendor: 'HubSpot', category: 'CRM & Support',
    description: 'Search HubSpot CRM contacts, deals, and companies.', envVar: 'HUBSPOT_ACCESS_TOKEN',
    toolName: 'hubspot_contacts', toolDesc: 'List HubSpot CRM contacts.',
    buildRequest: (_q, tok) => ({ url: 'https://api.hubapi.com/crm/v3/objects/contacts?limit=10', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'intercom', name: 'Intercom', vendor: 'Intercom', category: 'CRM & Support',
    description: 'Search Intercom conversations and customer contacts.', envVar: 'INTERCOM_ACCESS_TOKEN',
    toolName: 'intercom_conversations', toolDesc: 'List recent Intercom conversations.',
    buildRequest: (_q, tok) => ({ url: 'https://api.intercom.io/conversations?per_page=10', init: { headers: { Authorization: `Bearer ${tok}`, Accept: 'application/json' } } })
  }),
  bearerConnector({
    id: 'zendesk', name: 'Zendesk', vendor: 'Zendesk', category: 'CRM & Support',
    description: 'Search Zendesk support tickets.', envVar: 'ZENDESK_API_TOKEN',
    toolName: 'zendesk_search', toolDesc: 'Search Zendesk tickets.',
    buildRequest: (q, tok) => ({ url: `https://zendesk.com/api/v2/search.json?query=${encodeURIComponent(q)}`, init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'pipedrive', name: 'Pipedrive', vendor: 'Pipedrive', category: 'CRM & Support',
    description: 'List Pipedrive deals and sales pipelines.', envVar: 'PIPEDRIVE_API_TOKEN',
    toolName: 'pipedrive_deals', toolDesc: 'List Pipedrive deals.',
    buildRequest: (_q, tok) => ({ url: `https://api.pipedrive.com/v1/deals?limit=10&api_token=${encodeURIComponent(tok)}`, init: {} })
  }),
  bearerConnector({
    id: 'todoist', name: 'Todoist', vendor: 'Doist', category: 'Productivity',
    description: 'List Todoist projects and active tasks.', envVar: 'TODOIST_API_TOKEN',
    toolName: 'todoist_tasks', toolDesc: 'List active Todoist tasks.',
    buildRequest: (_q, tok) => ({ url: 'https://api.todoist.com/rest/v2/tasks', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'dropbox', name: 'Dropbox', vendor: 'Dropbox', category: 'Storage',
    description: 'Search files and folders in Dropbox.', envVar: 'DROPBOX_ACCESS_TOKEN',
    toolName: 'dropbox_search', toolDesc: 'Search files in Dropbox.',
    buildRequest: (q, tok) => ({
      url: 'https://api.dropboxapi.com/2/files/search_v2',
      init: { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q }) }
    })
  }),
  bearerConnector({
    id: 'box', name: 'Box', vendor: 'Box', category: 'Storage',
    description: 'Search enterprise files and folders in Box.', envVar: 'BOX_ACCESS_TOKEN',
    toolName: 'box_search', toolDesc: 'Search Box content.',
    buildRequest: (q, tok) => ({ url: `https://api.box.com/2.0/search?query=${encodeURIComponent(q)}&limit=10`, init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'coda', name: 'Coda', vendor: 'Coda', category: 'Productivity',
    description: 'List Coda docs and tables.', envVar: 'CODA_API_TOKEN',
    toolName: 'coda_docs', toolDesc: 'List Coda docs.',
    buildRequest: (_q, tok) => ({ url: 'https://coda.io/apis/v1/docs?limit=10', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'calendly', name: 'Calendly', vendor: 'Calendly', category: 'Productivity',
    description: 'Inspect Calendly user profile and scheduled events.', envVar: 'CALENDLY_TOKEN',
    toolName: 'calendly_me', toolDesc: 'Get current Calendly user info.',
    buildRequest: (_q, tok) => ({ url: 'https://api.calendly.com/users/me', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),

  // 61-75: AI, Search, Scraping & Vector DBs (15)
  bearerConnector({
    id: 'exa-search', name: 'Exa Search', vendor: 'Exa', category: 'AI & Search',
    description: 'Semantic neural web search via Exa.', envVar: 'EXA_API_KEY',
    toolName: 'exa_search', toolDesc: 'Run neural search on Exa.',
    buildRequest: (q, tok) => ({
      url: 'https://api.exa.ai/search',
      init: { method: 'POST', headers: { 'x-api-key': tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q, numResults: 5 }) }
    })
  }),
  bearerConnector({
    id: 'firecrawl', name: 'Firecrawl', vendor: 'Firecrawl', category: 'AI & Search',
    description: 'Scrape and convert any webpage to clean LLM-ready Markdown.', envVar: 'FIRECRAWL_API_KEY',
    toolName: 'firecrawl_scrape', toolDesc: 'Scrape a URL into Markdown.', paramName: 'url',
    buildRequest: (u, tok) => ({
      url: 'https://api.firecrawl.dev/v1/scrape',
      init: { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ url: u, formats: ['markdown'] }) }
    })
  }),
  bearerConnector({
    id: 'serper', name: 'Serper', vendor: 'Serper', category: 'AI & Search',
    description: 'Google SERP search results via Serper.dev.', envVar: 'SERPER_API_KEY',
    toolName: 'serper_search', toolDesc: 'Search Google via Serper.',
    buildRequest: (q, tok) => ({
      url: 'https://google.serper.dev/search',
      init: { method: 'POST', headers: { 'X-API-KEY': tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ q }) }
    })
  }),
  bearerConnector({
    id: 'perplexity', name: 'Perplexity', vendor: 'Perplexity', category: 'AI & Search',
    description: 'Grounded web-answering via Perplexity Sonar API.', envVar: 'PERPLEXITY_API_KEY',
    toolName: 'perplexity_ask', toolDesc: 'Ask Perplexity Sonar a question.',
    buildRequest: (q, tok) => ({
      url: 'https://api.perplexity.ai/chat/completions',
      init: { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'sonar', messages: [{ role: 'user', content: q }] }) }
    })
  }),
  bearerConnector({
    id: 'pinecone', name: 'Pinecone', vendor: 'Pinecone', category: 'AI & ML',
    description: 'List Pinecone vector indexes and stats.', envVar: 'PINECONE_API_KEY',
    toolName: 'pinecone_indexes', toolDesc: 'List Pinecone indexes.',
    buildRequest: (_q, tok) => ({ url: 'https://api.pinecone.io/indexes', init: { headers: { 'Api-Key': tok } } })
  }),
  bearerConnector({
    id: 'qdrant', name: 'Qdrant', vendor: 'Qdrant', category: 'AI & ML',
    description: 'List collections in a Qdrant vector database.', envVar: 'QDRANT_API_KEY',
    toolName: 'qdrant_collections', toolDesc: 'List Qdrant collections.',
    buildRequest: (url, tok) => ({ url: `${url.replace(/\/+$/, '')}/collections`, init: { headers: { 'api-key': tok } } })
  }),
  bearerConnector({
    id: 'replicate', name: 'Replicate', vendor: 'Replicate', category: 'AI & ML',
    description: 'Search and inspect Replicate AI models.', envVar: 'REPLICATE_API_TOKEN',
    toolName: 'replicate_models', toolDesc: 'Search Replicate models.',
    buildRequest: (q, tok) => ({ url: `https://api.replicate.com/v1/models?query=${encodeURIComponent(q)}`, init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'deepgram', name: 'Deepgram', vendor: 'Deepgram', category: 'Voice & Audio',
    description: 'Inspect Deepgram speech-to-text projects.', envVar: 'DEEPGRAM_API_KEY',
    toolName: 'deepgram_projects', toolDesc: 'List Deepgram projects.',
    buildRequest: (_q, tok) => ({ url: 'https://api.deepgram.com/v1/projects', init: { headers: { Authorization: `Token ${tok}` } } })
  }),
  bearerConnector({
    id: 'openrouter', name: 'OpenRouter', vendor: 'OpenRouter', category: 'AI & ML',
    description: 'List available models and pricing on OpenRouter.', envVar: 'OPENROUTER_API_KEY',
    toolName: 'openrouter_models', toolDesc: 'List OpenRouter models.',
    buildRequest: (_q, tok) => ({ url: 'https://openrouter.ai/api/v1/models', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'groq', name: 'Groq', vendor: 'Groq', category: 'AI & ML',
    description: 'List ultra-fast Groq inference models.', envVar: 'GROQ_API_KEY',
    toolName: 'groq_models', toolDesc: 'List Groq models.',
    buildRequest: (_q, tok) => ({ url: 'https://api.groq.com/openai/v1/models', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'together-ai', name: 'Together AI', vendor: 'Together AI', category: 'AI & ML',
    description: 'List open-weight models on Together AI.', envVar: 'TOGETHER_API_KEY',
    toolName: 'together_models', toolDesc: 'List Together AI models.',
    buildRequest: (_q, tok) => ({ url: 'https://api.together.xyz/v1/models', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'mistral', name: 'Mistral AI', vendor: 'Mistral', category: 'AI & ML',
    description: 'List Mistral AI models and capabilities.', envVar: 'MISTRAL_API_KEY',
    toolName: 'mistral_models', toolDesc: 'List Mistral models.',
    buildRequest: (_q, tok) => ({ url: 'https://api.mistral.ai/v1/models', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'cohere', name: 'Cohere', vendor: 'Cohere', category: 'AI & ML',
    description: 'List Cohere Command and Rerank models.', envVar: 'COHERE_API_KEY',
    toolName: 'cohere_models', toolDesc: 'List Cohere models.',
    buildRequest: (_q, tok) => ({ url: 'https://api.cohere.com/v1/models', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'stability-ai', name: 'Stability AI', vendor: 'Stability AI', category: 'Design & Creative',
    description: 'Inspect Stability AI account balance and engines.', envVar: 'STABILITY_API_KEY',
    toolName: 'stability_account', toolDesc: 'Check Stability AI account balance.',
    buildRequest: (_q, tok) => ({ url: 'https://api.stability.ai/v1/user/balance', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'algolia', name: 'Algolia', vendor: 'Algolia', category: 'AI & Search',
    description: 'List Algolia search indexes.', envVar: 'ALGOLIA_API_KEY',
    toolName: 'algolia_indexes', toolDesc: 'List Algolia indexes for an App ID.', paramName: 'appId',
    buildRequest: (appId, tok) => ({ url: `https://${appId}-dsn.algolia.net/1/indexes`, init: { headers: { 'X-Algolia-API-Key': tok, 'X-Algolia-Application-Id': appId } } })
  }),

  // 76-90: Payments, Email, Messaging & Social (15)
  bearerConnector({
    id: 'stripe', name: 'Stripe', vendor: 'Stripe', category: 'Commerce',
    description: 'List Stripe customers, products, and recent charges.', envVar: 'STRIPE_SECRET_KEY',
    toolName: 'stripe_list_customers', toolDesc: 'List recent Stripe customers.',
    buildRequest: (_q, tok) => ({ url: 'https://api.stripe.com/v1/customers?limit=10', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'resend', name: 'Resend', vendor: 'Resend', category: 'Communication',
    description: 'List Resend email domains and send transactional emails.', envVar: 'RESEND_API_KEY',
    toolName: 'resend_domains', toolDesc: 'List Resend verified domains.',
    buildRequest: (_q, tok) => ({ url: 'https://api.resend.com/domains', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'sendgrid', name: 'SendGrid', vendor: 'Twilio SendGrid', category: 'Communication',
    description: 'Inspect SendGrid email stats and templates.', envVar: 'SENDGRID_API_KEY',
    toolName: 'sendgrid_templates', toolDesc: 'List SendGrid transactional templates.',
    buildRequest: (_q, tok) => ({ url: 'https://api.sendgrid.com/v3/templates?generations=dynamic', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'postmark', name: 'Postmark', vendor: 'Postmark', category: 'Communication',
    description: 'Inspect Postmark server and bounce stats.', envVar: 'POSTMARK_SERVER_TOKEN',
    toolName: 'postmark_server', toolDesc: 'Get Postmark server details.',
    buildRequest: (_q, tok) => ({ url: 'https://api.postmarkapp.com/server', init: { headers: { 'X-Postmark-Server-Token': tok, Accept: 'application/json' } } })
  }),
  bearerConnector({
    id: 'mailchimp', name: 'Mailchimp', vendor: 'Intuit Mailchimp', category: 'Communication',
    description: 'List Mailchimp audiences and campaigns.', envVar: 'MAILCHIMP_API_KEY',
    toolName: 'mailchimp_lists', toolDesc: 'List Mailchimp audiences.',
    buildRequest: (_q, tok) => {
      const dc = tok.split('-')[1] || 'us1';
      return { url: `https://${dc}.api.mailchimp.com/3.0/lists?count=10`, init: { headers: { Authorization: `Bearer ${tok}` } } };
    }
  }),
  bearerConnector({
    id: 'discord', name: 'Discord', vendor: 'Discord', category: 'Communication',
    description: 'Read Discord guild channels and post bot messages.', envVar: 'DISCORD_BOT_TOKEN',
    toolName: 'discord_guilds', toolDesc: 'List Discord guilds for the bot.',
    buildRequest: (_q, tok) => ({ url: 'https://discord.com/api/v10/users/@me/guilds', init: { headers: { Authorization: `Bot ${tok}` } } })
  }),
  bearerConnector({
    id: 'telegram', name: 'Telegram', vendor: 'Telegram', category: 'Communication',
    description: 'Inspect Telegram bot updates and send messages.', envVar: 'TELEGRAM_BOT_TOKEN',
    toolName: 'telegram_updates', toolDesc: 'Get recent Telegram bot updates.',
    buildRequest: (_q, tok) => ({ url: `https://api.telegram.org/bot${encodeURIComponent(tok)}/getUpdates?limit=10`, init: {} })
  }),
  bearerConnector({
    id: 'twilio', name: 'Twilio', vendor: 'Twilio', category: 'Communication',
    description: 'Inspect Twilio SMS messages and phone numbers.', envVar: 'TWILIO_AUTH_TOKEN',
    toolName: 'twilio_accounts', toolDesc: 'List Twilio subaccounts.',
    buildRequest: (_q, tok) => ({ url: 'https://api.twilio.com/2010-04-01/Accounts.json', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'spotify', name: 'Spotify', vendor: 'Spotify', category: 'Media & Social',
    description: 'Search Spotify tracks, artists, and playlists.', envVar: 'SPOTIFY_ACCESS_TOKEN',
    toolName: 'spotify_search', toolDesc: 'Search Spotify catalog.',
    buildRequest: (q, tok) => ({ url: `https://api.spotify.com/v1/search?q=${encodeURIComponent(q)}&type=track,artist&limit=5`, init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'youtube', name: 'YouTube', vendor: 'Google', category: 'Media & Social',
    description: 'Search YouTube videos and channels.', envVar: 'GEMINI_API_KEY',
    toolName: 'youtube_search', toolDesc: 'Search YouTube videos.',
    buildRequest: (q, tok) => ({ url: `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(q)}&maxResults=5&key=${encodeURIComponent(tok)}`, init: {} })
  }),
  bearerConnector({
    id: 'reddit', name: 'Reddit', vendor: 'Reddit', category: 'Media & Social',
    description: 'Search Reddit posts and subreddit discussions.', envVar: '',
    toolName: 'reddit_search', toolDesc: 'Search public Reddit posts.',
    buildRequest: (q) => ({ url: `https://www.reddit.com/search.json?q=${encodeURIComponent(q)}&limit=5`, init: { headers: { 'User-Agent': 'PersonalAIAgentFramework/0.1' } } })
  }),
  bearerConnector({
    id: 'x-twitter', name: 'X (Twitter)', vendor: 'X Corp', category: 'Media & Social',
    description: 'Search recent posts on X via v2 API.', envVar: 'X_BEARER_TOKEN',
    toolName: 'x_search_recent', toolDesc: 'Search recent X posts.',
    buildRequest: (q, tok) => ({ url: `https://api.twitter.com/2/tweets/search/recent?query=${encodeURIComponent(q)}&max_results=10`, init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'linkedin', name: 'LinkedIn', vendor: 'Microsoft', category: 'Media & Social',
    description: 'Read LinkedIn profile metadata.', envVar: 'LINKEDIN_ACCESS_TOKEN',
    toolName: 'linkedin_userinfo', toolDesc: 'Get LinkedIn userinfo.',
    buildRequest: (_q, tok) => ({ url: 'https://api.linkedin.com/v2/userinfo', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'miro', name: 'Miro', vendor: 'Miro', category: 'Design & Creative',
    description: 'List Miro boards and inspect items.', envVar: 'MIRO_ACCESS_TOKEN',
    toolName: 'miro_boards', toolDesc: 'List Miro boards.',
    buildRequest: (_q, tok) => ({ url: 'https://api.miro.com/v2/boards?limit=10', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'loom', name: 'Loom', vendor: 'Atlassian', category: 'Design & Creative',
    description: 'Inspect Loom video metadata.', envVar: 'LOOM_ACCESS_TOKEN',
    toolName: 'loom_videos', toolDesc: 'List Loom videos.',
    buildRequest: (_q, tok) => ({ url: 'https://www.loom.com/v1/videos', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),

  // 91-100: Analytics, Auth, Security & Automation (10)
  bearerConnector({
    id: 'posthog', name: 'PostHog', vendor: 'PostHog', category: 'Analytics',
    description: 'Inspect PostHog product analytics projects and insights.', envVar: 'POSTHOG_API_KEY',
    toolName: 'posthog_projects', toolDesc: 'List PostHog projects.',
    buildRequest: (_q, tok) => ({ url: 'https://app.posthog.com/api/projects/', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'mixpanel', name: 'Mixpanel', vendor: 'Mixpanel', category: 'Analytics',
    description: 'Query Mixpanel top events.', envVar: 'MIXPANEL_SECRET',
    toolName: 'mixpanel_top_events', toolDesc: 'Get Mixpanel top events.',
    buildRequest: (_q, tok) => ({ url: 'https://mixpanel.com/api/2.0/events/top?type=general', init: { headers: { Authorization: `Basic ${Buffer.from(`${tok}:`).toString('base64')}` } } })
  }),
  bearerConnector({
    id: 'clerk', name: 'Clerk', vendor: 'Clerk', category: 'Auth & Security',
    description: 'List Clerk users and session counts.', envVar: 'CLERK_SECRET_KEY',
    toolName: 'clerk_users', toolDesc: 'List Clerk users.',
    buildRequest: (_q, tok) => ({ url: 'https://api.clerk.com/v1/users?limit=10', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'auth0', name: 'Auth0', vendor: 'Okta Auth0', category: 'Auth & Security',
    description: 'Inspect Auth0 Management API clients and users.', envVar: 'AUTH0_MGMT_TOKEN',
    toolName: 'auth0_clients', toolDesc: 'List Auth0 applications for a domain.', paramName: 'domain',
    buildRequest: (domain, tok) => ({ url: `https://${domain}/api/v2/clients?per_page=10`, init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'snyk', name: 'Snyk', vendor: 'Snyk', category: 'Auth & Security',
    description: 'List Snyk security organizations and vulnerability projects.', envVar: 'SNYK_TOKEN',
    toolName: 'snyk_orgs', toolDesc: 'List Snyk orgs.',
    buildRequest: (_q, tok) => ({ url: 'https://api.snyk.io/rest/orgs?version=2024-06-21', init: { headers: { Authorization: `token ${tok}` } } })
  }),
  bearerConnector({
    id: 'launchdarkly', name: 'LaunchDarkly', vendor: 'LaunchDarkly', category: 'Developer Tools',
    description: 'List LaunchDarkly projects and feature flags.', envVar: 'LAUNCHDARKLY_TOKEN',
    toolName: 'ld_projects', toolDesc: 'List LaunchDarkly projects.',
    buildRequest: (_q, tok) => ({ url: 'https://app.launchdarkly.com/api/v2/projects', init: { headers: { Authorization: tok } } })
  }),
  bearerConnector({
    id: 'neon-db', name: 'Neon Postgres', vendor: 'Neon', category: 'Database',
    description: 'List Neon serverless Postgres projects and branches.', envVar: 'NEON_API_KEY',
    toolName: 'neon_projects', toolDesc: 'List Neon Postgres projects.',
    buildRequest: (_q, tok) => ({ url: 'https://console.neon.tech/api/v2/projects', init: { headers: { Authorization: `Bearer ${tok}` } } })
  }),
  bearerConnector({
    id: 'upstash-redis', name: 'Upstash Redis', vendor: 'Upstash', category: 'Database',
    description: 'List Upstash serverless Redis databases.', envVar: 'UPSTASH_API_KEY',
    toolName: 'upstash_databases', toolDesc: 'List Upstash Redis databases.',
    buildRequest: (_q, tok) => ({ url: 'https://api.upstash.com/v2/redis/databases', init: { headers: { Authorization: `Basic ${tok}` } } })
  }),
  bearerConnector({
    id: 'zapier-nla', name: 'Zapier Webhooks', vendor: 'Zapier', category: 'Automation',
    description: 'Trigger Zapier Catch Hooks (approval-gated).', envVar: 'ZAPIER_WEBHOOK_URL',
    toolName: 'zapier_trigger_hook', toolDesc: 'Send a JSON payload to ZAPIER_WEBHOOK_URL (requires approval).',
    paramName: 'payloadJson', destructive: true,
    buildRequest: (payloadJson, webhookUrl) => ({
      url: webhookUrl,
      init: { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payloadJson || '{}' }
    })
  }),
  bearerConnector({
    id: 'n8n', name: 'n8n Workflows', vendor: 'n8n', category: 'Automation',
    description: 'List and inspect n8n automation workflows.', envVar: 'N8N_API_KEY',
    toolName: 'n8n_workflows', toolDesc: 'List workflows from an n8n base URL.', paramName: 'baseUrl',
    buildRequest: (baseUrl, tok) => ({ url: `${baseUrl.replace(/\/+$/, '')}/api/v1/workflows`, init: { headers: { 'X-N8N-API-KEY': tok } } })
  })
];

export function createExpansionConnectors({ env = process.env, fetchImpl = fetch } = {}) {
  return EXPANSION_BUILDERS.map((build) => build({ env, fetchImpl }));
}
