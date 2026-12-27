import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { ConnectorRegistry } from './registry.js';
import { createExpansionConnectors } from './expansionConnectors.js';
import { fetchWithTimeout } from './publicApis.js';

const CONNECTOR_TIMEOUT_MS = 10_000;
const GOOGLE_WORKSPACE_TIMEOUT_MS = 8_000;

function requireEnv(env, name, connectorName) {
  const val = (env[name] || '').trim();
  if (!val) {
    throw new Error(`${connectorName} connector requires ${name} in .env`);
  }
  return val;
}

async function resolveGoogleToken(env, googleOAuth, label) {
  if (googleOAuth) {
    const token = await googleOAuth.getValidAccessToken();
    if (token) return token;
  }
  return requireEnv(env, 'GOOGLE_ACCESS_TOKEN', label);
}

async function optionalGoogleToken(env, googleOAuth) {
  if (googleOAuth) {
    const token = await googleOAuth.getValidAccessToken();
    if (token) return token;
  }
  return (env.GOOGLE_ACCESS_TOKEN || '').trim();
}

async function fetchJson(fetchImpl, url, init = {}, label = 'Connector API', timeoutMs = CONNECTOR_TIMEOUT_MS) {
  const res = await fetchWithTimeout(fetchImpl, url, init, timeoutMs);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${label} error (${res.status}): ${text.slice(0, 300)}`);
  }
  return res.json();
}

export function createBuiltinConnectors({ config, env = process.env, fetchImpl = fetch, googleOAuth = null } = {}) {
  const mediaDir = config?.media?.dir ?? path.join(config?.dataDir ?? './data', 'media');

  return [
    {
      id: 'context7',
      name: 'Context7',
      vendor: 'Context7',
      category: 'Developer Docs',
      description: 'Search up-to-date library documentation and code examples without needing an API key.',
      envVars: [],
      tools: [
        {
          name: 'context7_search_libs',
          description: 'Search Context7 for a library ID by name (e.g., "react", "nodejs", "tailwindcss").',
          parameters: {
            type: 'object',
            properties: { query: { type: 'string', description: 'Library name to search' } },
            required: ['query']
          },
          destructive: false,
          async execute({ query }) {
            const url = `https://context7.com/api/v1/search?query=${encodeURIComponent(query)}`;
            return fetchJson(fetchImpl, url, {}, 'Context7');
          }
        },
        {
          name: 'context7_get_docs',
          description: 'Fetch documentation snippets for a Context7 library ID (e.g., "/vercel/next.js").',
          parameters: {
            type: 'object',
            properties: {
              libraryId: { type: 'string', description: 'Library ID from context7_search_libs' },
              topic: { type: 'string', description: 'Optional topic filter' }
            },
            required: ['libraryId']
          },
          destructive: false,
          async execute({ libraryId, topic = '' }) {
            const cleanId = libraryId.replace(/^\/+/, '');
            const url = `https://context7.com/api/v1/${cleanId}?type=txt${topic ? `&topic=${encodeURIComponent(topic)}` : ''}`;
            const res = await fetchImpl(url);
            if (!res.ok) throw new Error(`Context7 docs error (${res.status})`);
            const text = await res.text();
            return { libraryId, content: text.slice(0, 8000), truncated: text.length > 8000 };
          }
        }
      ]
    },

    {
      id: 'github',
      name: 'GitHub',
      vendor: 'Anthropic / GitHub',
      category: 'Developer Tools',
      description: 'Search public repositories, read issues, and create issues (GITHUB_TOKEN optional for public reads; required for writes).',
      envVars: [],
      tools: [
        {
          name: 'github_search_repos',
          description: 'Search GitHub repositories by query.',
          parameters: {
            type: 'object',
            properties: { query: { type: 'string' } },
            required: ['query']
          },
          destructive: false,
          async execute({ query }) {
            const token = (env.GITHUB_TOKEN || '').trim();
            const headers = {
              Accept: 'application/vnd.github+json',
              'User-Agent': 'PersonalAIAgentFramework/0.1',
              ...(token ? { Authorization: `Bearer ${token}` } : {})
            };
            const data = await fetchJson(
              fetchImpl,
              `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&per_page=5`,
              { headers },
              'GitHub'
            );
            return (data.items ?? []).map((r) => ({ full_name: r.full_name, stars: r.stargazers_count, url: r.html_url, description: r.description }));
          }
        },
        {
          name: 'github_list_issues',
          description: 'List open issues for a GitHub repository (owner/repo).',
          parameters: {
            type: 'object',
            properties: { repo: { type: 'string', description: 'owner/repo' } },
            required: ['repo']
          },
          destructive: false,
          async execute({ repo }) {
            const token = (env.GITHUB_TOKEN || '').trim();
            const headers = {
              Accept: 'application/vnd.github+json',
              'User-Agent': 'PersonalAIAgentFramework/0.1',
              ...(token ? { Authorization: `Bearer ${token}` } : {})
            };
            const items = await fetchJson(
              fetchImpl,
              `https://api.github.com/repos/${repo}/issues?per_page=10`,
              { headers },
              'GitHub'
            );
            return items.map((i) => ({ number: i.number, title: i.title, state: i.state, url: i.html_url }));
          }
        },
        {
          name: 'github_create_issue',
          description: 'Create a new issue in a GitHub repository (requires approval).',
          parameters: {
            type: 'object',
            properties: {
              repo: { type: 'string', description: 'owner/repo' },
              title: { type: 'string' },
              body: { type: 'string' }
            },
            required: ['repo', 'title']
          },
          destructive: true,
          async execute({ repo, title, body = '' }) {
            const token = requireEnv(env, 'GITHUB_TOKEN', 'GitHub');
            return fetchJson(
              fetchImpl,
              `https://api.github.com/repos/${repo}/issues`,
              {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
                body: JSON.stringify({ title, body })
              },
              'GitHub'
            );
          }
        }
      ]
    },

    {
      id: 'slack',
      name: 'Slack',
      vendor: 'Slack',
      category: 'Communication',
      description: 'List channels, read channel history, and post messages (approval-gated).',
      envVars: ['SLACK_BOT_TOKEN'],
      tools: [
        {
          name: 'slack_list_channels',
          description: 'List public Slack channels.',
          parameters: { type: 'object', properties: {}, required: [] },
          destructive: false,
          async execute() {
            const token = requireEnv(env, 'SLACK_BOT_TOKEN', 'Slack');
            return fetchJson(
              fetchImpl,
              'https://slack.com/api/conversations.list?limit=20',
              { headers: { Authorization: `Bearer ${token}` } },
              'Slack'
            );
          }
        },
        {
          name: 'slack_post_message',
          description: 'Post a message to a Slack channel (requires approval).',
          parameters: {
            type: 'object',
            properties: { channel: { type: 'string' }, text: { type: 'string' } },
            required: ['channel', 'text']
          },
          destructive: true,
          async execute({ channel, text }) {
            const token = requireEnv(env, 'SLACK_BOT_TOKEN', 'Slack');
            return fetchJson(
              fetchImpl,
              'https://slack.com/api/chat.postMessage',
              {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ channel, text })
              },
              'Slack'
            );
          }
        }
      ]
    },

    {
      id: 'notion',
      name: 'Notion',
      vendor: 'Notion',
      category: 'Productivity',
      description: 'Search Notion workspace pages and databases or create pages (approval-gated).',
      envVars: ['NOTION_API_KEY'],
      tools: [
        {
          name: 'notion_search',
          description: 'Search Notion pages and databases.',
          parameters: {
            type: 'object',
            properties: { query: { type: 'string' } },
            required: ['query']
          },
          destructive: false,
          async execute({ query }) {
            const token = requireEnv(env, 'NOTION_API_KEY', 'Notion');
            return fetchJson(
              fetchImpl,
              'https://api.notion.com/v1/search',
              {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${token}`,
                  'Notion-Version': '2022-06-28',
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({ query, page_size: 10 })
              },
              'Notion'
            );
          }
        },
        {
          name: 'notion_create_page',
          description: 'Create a page under a parent Notion page ID (requires approval).',
          parameters: {
            type: 'object',
            properties: { parentPageId: { type: 'string' }, title: { type: 'string' } },
            required: ['parentPageId', 'title']
          },
          destructive: true,
          async execute({ parentPageId, title }) {
            const token = requireEnv(env, 'NOTION_API_KEY', 'Notion');
            return fetchJson(
              fetchImpl,
              'https://api.notion.com/v1/pages',
              {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${token}`,
                  'Notion-Version': '2022-06-28',
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                  parent: { page_id: parentPageId },
                  properties: { title: [{ text: { content: title } }] }
                })
              },
              'Notion'
            );
          }
        }
      ]
    },

    {
      id: 'supabase',
      name: 'Supabase',
      vendor: 'Supabase',
      category: 'Database',
      description: 'Query Supabase PostgREST tables and insert rows (approval-gated).',
      envVars: ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY'],
      tools: [
        {
          name: 'supabase_select',
          description: 'Read rows from a Supabase table via REST.',
          parameters: {
            type: 'object',
            properties: { table: { type: 'string' }, limit: { type: 'number' } },
            required: ['table']
          },
          destructive: false,
          async execute({ table, limit = 20 }) {
            const url = requireEnv(env, 'SUPABASE_URL', 'Supabase').replace(/\/+$/, '');
            const key = requireEnv(env, 'SUPABASE_SERVICE_KEY', 'Supabase');
            return fetchJson(
              fetchImpl,
              `${url}/rest/v1/${encodeURIComponent(table)}?select=*&limit=${Math.min(100, Number(limit) || 20)}`,
              { headers: { apikey: key, Authorization: `Bearer ${key}` } },
              'Supabase'
            );
          }
        },
        {
          name: 'supabase_insert',
          description: 'Insert a JSON row into a Supabase table (requires approval).',
          parameters: {
            type: 'object',
            properties: { table: { type: 'string' }, rowJson: { type: 'string', description: 'JSON object string' } },
            required: ['table', 'rowJson']
          },
          destructive: true,
          async execute({ table, rowJson }) {
            const url = requireEnv(env, 'SUPABASE_URL', 'Supabase').replace(/\/+$/, '');
            const key = requireEnv(env, 'SUPABASE_SERVICE_KEY', 'Supabase');
            return fetchJson(
              fetchImpl,
              `${url}/rest/v1/${encodeURIComponent(table)}`,
              {
                method: 'POST',
                headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
                body: rowJson
              },
              'Supabase'
            );
          }
        }
      ]
    },

    {
      id: 'google-drive',
      name: 'Google Drive & Docs',
      vendor: 'Google',
      category: 'Google Workspace',
      description: 'Search Google Drive files and read Google Docs content.',
      envVars: ['GOOGLE_ACCESS_TOKEN'],
      tools: [
        {
          name: 'gdrive_search',
          description: 'Search files in Google Drive by name.',
          parameters: {
            type: 'object',
            properties: { query: { type: 'string' } },
            required: ['query']
          },
          destructive: false,
          async execute({ query }) {
            const token = await resolveGoogleToken(env, googleOAuth, 'Google Drive');
            const q = encodeURIComponent(`name contains '${query.replace(/'/g, "\\'")}' and trashed = false`);
            return fetchJson(
              fetchImpl,
              `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=10&fields=files(id,name,mimeType)`,
              { headers: { Authorization: `Bearer ${token}` } },
              'Google Drive'
            );
          }
        },
        {
          name: 'gdocs_read',
          description: 'Read plain text content of a Google Doc by document ID (works without login for public/shared docs).',
          parameters: {
            type: 'object',
            properties: { documentId: { type: 'string' } },
            required: ['documentId']
          },
          destructive: false,
          async execute({ documentId }) {
            const token = await optionalGoogleToken(env, googleOAuth);
            if (token) {
              return fetchJson(
                fetchImpl,
                `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`,
                { headers: { Authorization: `Bearer ${token}` } },
                'Google Docs'
              );
            }
            const pubRes = await fetchImpl(`https://docs.google.com/document/d/${encodeURIComponent(documentId)}/export?format=txt`);
            if (!pubRes.ok) {
              throw new Error('Google Docs requires Google sign-in for private docs (or share the doc as "Anyone with the link")');
            }
            return { documentId, publicExport: true, content: (await pubRes.text()).slice(0, 12000) };
          }
        }
      ]
    },

    {
      id: 'google-sheets-slides',
      name: 'Google Sheets & Slides',
      vendor: 'Google',
      category: 'Google Workspace',
      description: 'Read spreadsheet ranges from Google Sheets and presentations from Google Slides.',
      envVars: ['GOOGLE_ACCESS_TOKEN'],
      tools: [
        {
          name: 'gsheets_read',
          description: 'Read cell values from a Google Sheet (works without login for public/shared sheets).',
          parameters: {
            type: 'object',
            properties: { spreadsheetId: { type: 'string' }, range: { type: 'string', description: 'e.g. Sheet1!A1:D20' } },
            required: ['spreadsheetId', 'range']
          },
          destructive: false,
          async execute({ spreadsheetId, range }) {
            const token = await optionalGoogleToken(env, googleOAuth);
            if (token) {
              return fetchJson(
                fetchImpl,
                `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}`,
                { headers: { Authorization: `Bearer ${token}` } },
                'Google Sheets'
              );
            }
            const pubRes = await fetchImpl(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/export?format=csv`);
            if (!pubRes.ok) {
              throw new Error('Google Sheets requires Google sign-in for private sheets (or share the sheet as "Anyone with the link")');
            }
            return { spreadsheetId, publicExport: true, csv: (await pubRes.text()).slice(0, 12000) };
          }
        },
        {
          name: 'gslides_read',
          description: 'Read metadata and slide text from a Google Slides presentation (requires Google sign-in or public link sharing; fails fast if unresponsive).',
          parameters: {
            type: 'object',
            properties: { presentationId: { type: 'string' } },
            required: ['presentationId']
          },
          destructive: false,
          async execute({ presentationId }) {
            const token = await optionalGoogleToken(env, googleOAuth);
            if (token) {
              return fetchJson(
                fetchImpl,
                `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presentationId)}`,
                { headers: { Authorization: `Bearer ${token}` } },
                'Google Slides',
                GOOGLE_WORKSPACE_TIMEOUT_MS
              );
            }
            const pubRes = await fetchWithTimeout(
              fetchImpl,
              `https://docs.google.com/presentation/d/${encodeURIComponent(presentationId)}/export/txt`,
              {},
              GOOGLE_WORKSPACE_TIMEOUT_MS
            );
            if (!pubRes.ok) {
              throw new Error('Google Slides requires Google sign-in for private presentations (or share the presentation as "Anyone with the link")');
            }
            return { presentationId, publicExport: true, content: (await pubRes.text()).slice(0, 12000) };
          }
        }
      ]
    },

    {
      id: 'gmail',
      name: 'Gmail',
      vendor: 'Google',
      category: 'Google Workspace',
      description: 'Search Gmail inbox threads (with subject, sender, date, snippet) and read message details.',
      envVars: ['GOOGLE_ACCESS_TOKEN'],
      tools: [
        {
          name: 'gmail_search',
          description: 'Search Gmail messages by query and return subject, sender, date, and snippet.',
          parameters: {
            type: 'object',
            properties: {
              query: { type: 'string', description: 'Gmail search query (e.g. "label:INBOX" or "from:someone")' },
              maxResults: { type: 'number', description: 'Number of emails to fetch (1-10, default 5)' }
            },
            required: ['query']
          },
          destructive: false,
          async execute({ query, maxResults = 5 }) {
            const token = await resolveGoogleToken(env, googleOAuth, 'Gmail');
            const limit = Math.max(1, Math.min(10, Number(maxResults) || 5));
            const list = await fetchJson(
              fetchImpl,
              `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(query)}&maxResults=${limit}`,
              { headers: { Authorization: `Bearer ${token}` } },
              'Gmail'
            );
            const refs = list.messages ?? [];
            const details = await Promise.all(
              refs.map(async (m) => {
                const msg = await fetchJson(
                  fetchImpl,
                  `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(m.id)}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
                  { headers: { Authorization: `Bearer ${token}` } },
                  'Gmail'
                );
                const headers = msg.payload?.headers ?? [];
                const getHeader = (name) => headers.find((h) => h.name?.toLowerCase() === name)?.value ?? '';
                return {
                  id: msg.id,
                  threadId: msg.threadId,
                  subject: getHeader('subject') || '(No Subject)',
                  from: getHeader('from'),
                  date: getHeader('date'),
                  snippet: msg.snippet ?? ''
                };
              })
            );
            return { query, count: details.length, messages: details };
          }
        },
        {
          name: 'gmail_read_message',
          description: 'Read the full metadata and snippet/body of a specific Gmail message by ID.',
          parameters: {
            type: 'object',
            properties: { messageId: { type: 'string' } },
            required: ['messageId']
          },
          destructive: false,
          async execute({ messageId }) {
            const token = await resolveGoogleToken(env, googleOAuth, 'Gmail');
            return fetchJson(
              fetchImpl,
              `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`,
              { headers: { Authorization: `Bearer ${token}` } },
              'Gmail'
            );
          }
        }
      ]
    },

    {
      id: 'google-calendar',
      name: 'Google Calendar',
      vendor: 'Google',
      category: 'Google Workspace',
      description: 'List upcoming calendar events and schedule events (approval-gated).',
      envVars: ['GOOGLE_ACCESS_TOKEN'],
      tools: [
        {
          name: 'gcal_list_events',
          description: 'List upcoming events from primary Google Calendar.',
          parameters: { type: 'object', properties: {}, required: [] },
          destructive: false,
          async execute() {
            const token = await resolveGoogleToken(env, googleOAuth, 'Google Calendar');
            const now = encodeURIComponent(new Date().toISOString());
            return fetchJson(
              fetchImpl,
              `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${now}&maxResults=10&singleEvents=true&orderBy=startTime`,
              { headers: { Authorization: `Bearer ${token}` } },
              'Google Calendar'
            );
          }
        },
        {
          name: 'gcal_create_event',
          description: 'Create a Google Calendar event (requires approval).',
          parameters: {
            type: 'object',
            properties: { summary: { type: 'string' }, startIso: { type: 'string' }, endIso: { type: 'string' } },
            required: ['summary', 'startIso', 'endIso']
          },
          destructive: true,
          async execute({ summary, startIso, endIso }) {
            const token = await resolveGoogleToken(env, googleOAuth, 'Google Calendar');
            return fetchJson(
              fetchImpl,
              'https://www.googleapis.com/calendar/v3/calendars/primary/events',
              {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ summary, start: { dateTime: startIso }, end: { dateTime: endIso } })
              },
              'Google Calendar'
            );
          }
        }
      ]
    },

    {
      id: 'figma',
      name: 'Figma',
      vendor: 'Figma',
      category: 'Design & Creative',
      description: 'Inspect Figma file structures, components, and comments.',
      envVars: ['FIGMA_ACCESS_TOKEN'],
      tools: [
        {
          name: 'figma_get_file',
          description: 'Fetch a Figma file summary by file key.',
          parameters: {
            type: 'object',
            properties: { fileKey: { type: 'string' } },
            required: ['fileKey']
          },
          destructive: false,
          async execute({ fileKey }) {
            const token = requireEnv(env, 'FIGMA_ACCESS_TOKEN', 'Figma');
            return fetchJson(
              fetchImpl,
              `https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}?depth=2`,
              { headers: { 'X-Figma-Token': token } },
              'Figma'
            );
          }
        }
      ]
    },

    {
      id: 'atlassian',
      name: 'Atlassian',
      vendor: 'Atlassian',
      category: 'Project Management',
      description: 'Search Jira issues and Confluence pages.',
      envVars: ['ATLASSIAN_BASE_URL', 'ATLASSIAN_EMAIL', 'ATLASSIAN_API_TOKEN'],
      tools: [
        {
          name: 'jira_search_issues',
          description: 'Search Jira issues using JQL.',
          parameters: {
            type: 'object',
            properties: { jql: { type: 'string' } },
            required: ['jql']
          },
          destructive: false,
          async execute({ jql }) {
            const base = requireEnv(env, 'ATLASSIAN_BASE_URL', 'Atlassian').replace(/\/+$/, '');
            const email = requireEnv(env, 'ATLASSIAN_EMAIL', 'Atlassian');
            const token = requireEnv(env, 'ATLASSIAN_API_TOKEN', 'Atlassian');
            const auth = Buffer.from(`${email}:${token}`).toString('base64');
            return fetchJson(
              fetchImpl,
              `${base}/rest/api/3/search?jql=${encodeURIComponent(jql)}&maxResults=10`,
              { headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' } },
              'Jira'
            );
          }
        }
      ]
    },

    {
      id: 'shopify',
      name: 'Shopify',
      vendor: 'Shopify',
      category: 'Commerce',
      description: 'List Shopify store products and recent orders.',
      envVars: ['SHOPIFY_STORE_URL', 'SHOPIFY_ACCESS_TOKEN'],
      tools: [
        {
          name: 'shopify_list_products',
          description: 'List products from a Shopify store.',
          parameters: { type: 'object', properties: {}, required: [] },
          destructive: false,
          async execute() {
            const store = requireEnv(env, 'SHOPIFY_STORE_URL', 'Shopify').replace(/\/+$/, '');
            const token = requireEnv(env, 'SHOPIFY_ACCESS_TOKEN', 'Shopify');
            return fetchJson(
              fetchImpl,
              `${store}/admin/api/2024-10/products.json?limit=10`,
              { headers: { 'X-Shopify-Access-Token': token } },
              'Shopify'
            );
          }
        }
      ]
    },

    {
      id: 'elevenlabs',
      name: 'ElevenLabs',
      vendor: 'ElevenLabs',
      category: 'Voice & Audio',
      description: 'Convert text into natural speech MP3 audio via ElevenLabs.',
      envVars: ['ELEVENLABS_API_KEY'],
      tools: [
        {
          name: 'elevenlabs_tts',
          description: 'Generate spoken MP3 audio from text and return a /media/ URL.',
          parameters: {
            type: 'object',
            properties: {
              text: { type: 'string', description: 'Text to speak' },
              voiceId: { type: 'string', description: 'Optional ElevenLabs voice ID' }
            },
            required: ['text']
          },
          destructive: false,
          async execute({ text, voiceId = '21m00Tcm4TlvDq8ikWAM' }) {
            const key = requireEnv(env, 'ELEVENLABS_API_KEY', 'ElevenLabs');
            const res = await fetchImpl(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`, {
              method: 'POST',
              headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
              body: JSON.stringify({ text, model_id: 'eleven_multilingual_v2' })
            });
            if (!res.ok) throw new Error(`ElevenLabs error (${res.status}): ${await res.text()}`);
            const buf = Buffer.from(await res.arrayBuffer());
            await fs.mkdir(mediaDir, { recursive: true });
            const filename = `aud_${crypto.randomUUID().slice(0, 12)}.mp3`;
            await fs.writeFile(path.join(mediaDir, filename), buf);
            return { url: `/media/${filename}`, filePath: `data/media/${filename}`, mimeType: 'audio/mpeg', provider: 'elevenlabs' };
          }
        }
      ]
    },

    {
      id: 'canva',
      name: 'Canva',
      vendor: 'Canva',
      category: 'Design & Creative',
      description: 'List and inspect Canva designs via the Canva Connect API.',
      envVars: ['CANVA_ACCESS_TOKEN'],
      tools: [
        {
          name: 'canva_list_designs',
          description: 'List user Canva designs.',
          parameters: { type: 'object', properties: {}, required: [] },
          destructive: false,
          async execute() {
            const token = requireEnv(env, 'CANVA_ACCESS_TOKEN', 'Canva');
            return fetchJson(
              fetchImpl,
              'https://api.canva.com/rest/v1/designs',
              { headers: { Authorization: `Bearer ${token}` } },
              'Canva'
            );
          }
        }
      ]
    },

    {
      id: 'microsoft-365',
      name: 'Microsoft 365',
      vendor: 'Anthropic / Microsoft',
      category: 'Productivity',
      description: 'Search Outlook mail and list calendar events via Microsoft Graph.',
      envVars: ['M365_ACCESS_TOKEN'],
      tools: [
        {
          name: 'm365_search_mail',
          description: 'Search Outlook mail messages via Microsoft Graph.',
          parameters: {
            type: 'object',
            properties: { query: { type: 'string' } },
            required: ['query']
          },
          destructive: false,
          async execute({ query }) {
            const token = requireEnv(env, 'M365_ACCESS_TOKEN', 'Microsoft 365');
            return fetchJson(
              fetchImpl,
              `https://graph.microsoft.com/v1.0/me/messages?$search="${encodeURIComponent(query)}"&$top=10`,
              { headers: { Authorization: `Bearer ${token}` } },
              'Microsoft 365'
            );
          }
        }
      ]
    }
  ];
}

export function createDefaultConnectorRegistry({ config, env = process.env, fetchImpl = fetch, googleOAuth = null } = {}) {
  const registry = new ConnectorRegistry({ dataDir: config.dataDir, env });
  const all = [
    ...createBuiltinConnectors({ config, env, fetchImpl, googleOAuth }),
    ...createExpansionConnectors({ env, fetchImpl })
  ];
  for (const connector of all) {
    registry.register(connector);
  }
  return registry;
}
