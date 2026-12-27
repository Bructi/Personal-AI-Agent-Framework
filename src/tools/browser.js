import net from 'node:net';

const PRIVATE_HOSTNAMES = new Set(['localhost', 'ip6-localhost', 'ip6-loopback']);

function isPrivateIp(ip) {
  const normalized = ip.replace(/^\[|\]$/g, '').toLowerCase();
  if (normalized === '::1' || normalized === '::' || normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd')) {
    return true;
  }
  const v4 = normalized.startsWith('::ffff:') ? normalized.slice(7) : normalized;
  if (net.isIPv4(v4)) {
    const parts = v4.split('.').map(Number);
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  }
  return false;
}

export function assertSafePublicUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error('url must be a non-empty string');
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`Invalid URL: "${rawUrl}"`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported protocol "${parsed.protocol}". Only http and https are allowed.`);
  }
  const host = parsed.hostname.toLowerCase();
  if (PRIVATE_HOSTNAMES.has(host) || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error(`Access to local/private host "${host}" is blocked`);
  }
  if (net.isIP(host.replace(/^\[|\]$/g, '')) && isPrivateIp(host)) {
    throw new Error(`Access to private IP "${host}" is blocked`);
  }
  return parsed;
}

function decodeHtmlEntities(text) {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

export function extractPageData(html, baseUrl, maxChars = 12000) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : '';

  const links = [];
  const seenUrls = new Set();
  const linkRegex = /<a\s+[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = linkRegex.exec(html)) !== null && links.length < 25) {
    const rawHref = match[1].trim();
    if (!rawHref || rawHref.startsWith('javascript:') || rawHref.startsWith('mailto:')) continue;
    let resolvedHref;
    try {
      resolvedHref = new URL(rawHref, baseUrl).toString();
    } catch {
      continue;
    }
    if (!resolvedHref.startsWith('http://') && !resolvedHref.startsWith('https://')) continue;
    if (seenUrls.has(resolvedHref)) continue;
    seenUrls.add(resolvedHref);
    const label = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    links.push({ text: label || resolvedHref, url: resolvedHref });
  }

  const cleaned = html
    .replace(/<(script|style|noscript|svg|head)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|header|footer|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const text = decodeHtmlEntities(cleaned)
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();

  const truncated = text.length > maxChars;
  return {
    title,
    text: truncated ? `${text.slice(0, maxChars)}\n\n[Truncated]` : text,
    truncated,
    links
  };
}

export async function fetchWebPage(rawUrl, { fetchImpl = fetch, timeoutMs = 15000, maxChars = 12000 } = {}) {
  const parsed = assertSafePublicUrl(rawUrl);
  const init = {
    method: 'GET',
    redirect: 'follow',
    headers: {
      'User-Agent': 'Personal-AI-Agent-Browser/1.0',
      Accept: 'text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.8'
    }
  };
  if (typeof AbortSignal?.timeout === 'function') {
    init.signal = AbortSignal.timeout(timeoutMs);
  }

  const response = await fetchImpl(parsed.toString(), init);
  const finalUrl = response.url || parsed.toString();
  if (response.url) {
    assertSafePublicUrl(response.url);
  }

  const contentType = response.headers?.get?.('content-type') || 'text/plain';
  const rawBody = await response.text();

  if (!response.ok) {
    throw new Error(`Browser fetch failed (${response.status}): ${rawBody.slice(0, 300)}`);
  }

  if (contentType.includes('html')) {
    const extracted = extractPageData(rawBody, finalUrl, maxChars);
    return {
      url: parsed.toString(),
      finalUrl,
      status: response.status,
      contentType,
      title: extracted.title,
      text: extracted.text,
      truncated: extracted.truncated,
      links: extracted.links,
      html: rawBody.slice(0, 250000)
    };
  }

  const truncated = rawBody.length > maxChars;
  return {
    url: parsed.toString(),
    finalUrl,
    status: response.status,
    contentType,
    title: finalUrl,
    text: truncated ? `${rawBody.slice(0, maxChars)}\n\n[Truncated]` : rawBody,
    truncated,
    links: [],
    html: null
  };
}

/**
 * Built-in web browser tool for fetching and reading public web pages.
 */
export function createBrowserTool({ fetchImpl = fetch } = {}) {
  return {
    name: 'web_browse',
    description: 'Open and read a public web page URL (http/https) in the built-in browser. Returns the page title, extracted text, and links.',
    parameters: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          description: 'The http:// or https:// URL to open'
        },
        maxChars: {
          type: 'number',
          description: 'Maximum characters of page text to return (default 8000, max 24000)'
        }
      },
      required: ['url']
    },
    destructive: false,
    async execute({ url, maxChars = 8000 }) {
      const limit = Math.max(500, Math.min(24000, Number(maxChars) || 8000));
      const page = await fetchWebPage(url, { fetchImpl, maxChars: limit });
      return {
        url: page.url,
        finalUrl: page.finalUrl,
        status: page.status,
        title: page.title,
        text: page.text,
        truncated: page.truncated,
        links: page.links
      };
    }
  };
}
