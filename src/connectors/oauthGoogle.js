import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/documents.readonly',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
  'https://www.googleapis.com/auth/presentations.readonly',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar'
].join(' ');

/**
 * Server-side Google OAuth 2.0 manager storing tokens in data/connectors/oauth-tokens.json.
 */
export class GoogleOAuthManager {
  constructor({ dataDir, googleOAuth = {}, env = process.env, fetchImpl = fetch } = {}) {
    this.tokenFile = path.join(path.resolve(dataDir), 'connectors', 'oauth-tokens.json');
    this.clientId = googleOAuth.clientId || '';
    this.clientSecret = googleOAuth.clientSecret || '';
    this.redirectUri = googleOAuth.redirectUri || 'http://127.0.0.1:3000/api/auth/google/callback';
    this.env = env;
    this.fetch = fetchImpl;
    this.pendingStates = new Set();
  }

  isClientConfigured() {
    return Boolean(this.clientId && this.clientSecret);
  }

  async #readTokens() {
    try {
      const raw = await fs.readFile(this.tokenFile, 'utf8');
      return JSON.parse(raw);
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw err;
    }
  }

  async #writeTokens(tokens) {
    await fs.mkdir(path.dirname(this.tokenFile), { recursive: true });
    const temp = `${this.tokenFile}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(temp, `${JSON.stringify(tokens, null, 2)}\n`, 'utf8');
    await fs.rename(temp, this.tokenFile);
  }

  createAuthUrl() {
    if (!this.isClientConfigured()) {
      throw new Error('GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set in .env for Google Sign-In');
    }
    const state = crypto.randomUUID();
    this.pendingStates.add(state);
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: GOOGLE_SCOPES,
      access_type: 'offline',
      prompt: 'consent',
      state
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async handleCallback({ code, state }) {
    if (!state || !this.pendingStates.has(state)) {
      throw new Error('Invalid or expired OAuth state');
    }
    this.pendingStates.delete(state);
    if (!code) {
      throw new Error('Missing authorization code');
    }

    const res = await this.fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: this.clientId,
        client_secret: this.clientSecret,
        redirect_uri: this.redirectUri,
        grant_type: 'authorization_code'
      }).toString()
    });
    if (!res.ok) {
      throw new Error(`Google token exchange failed (${res.status}): ${await res.text()}`);
    }
    const data = await res.json();
    let email = '';
    if (data.access_token) {
      try {
        const userRes = await this.fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
          headers: { Authorization: `Bearer ${data.access_token}` }
        });
        if (userRes.ok) {
          const user = await userRes.json();
          email = user.email || '';
        }
      } catch {
        // Optional userinfo lookup
      }
    }

    const record = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || '',
      expiresAt: Date.now() + ((data.expires_in || 3600) * 1000),
      email
    };
    await this.#writeTokens(record);
    return { connected: true, email };
  }

  async getValidAccessToken() {
    const envToken = (this.env.GOOGLE_ACCESS_TOKEN || '').trim();
    const saved = await this.#readTokens();
    if (!saved?.accessToken) {
      return envToken || '';
    }
    if (saved.expiresAt && Date.now() < saved.expiresAt - 60_000) {
      return saved.accessToken;
    }
    if (saved.refreshToken && this.isClientConfigured()) {
      const res = await this.fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          refresh_token: saved.refreshToken,
          client_id: this.clientId,
          client_secret: this.clientSecret,
          grant_type: 'refresh_token'
        }).toString()
      });
      if (res.ok) {
        const refreshed = await res.json();
        const next = {
          ...saved,
          accessToken: refreshed.access_token,
          expiresAt: Date.now() + ((refreshed.expires_in || 3600) * 1000)
        };
        await this.#writeTokens(next);
        return next.accessToken;
      }
    }
    return saved.accessToken || envToken || '';
  }

  async getStatus() {
    const saved = await this.#readTokens();
    const envToken = Boolean((this.env.GOOGLE_ACCESS_TOKEN || '').trim());
    return {
      clientConfigured: this.isClientConfigured(),
      connected: Boolean(saved?.accessToken || envToken),
      email: saved?.email || (envToken ? 'via GOOGLE_ACCESS_TOKEN' : '')
    };
  }

  async saveManualToken({ accessToken, email = 'Google Workspace' }) {
    if (typeof accessToken !== 'string' || !accessToken.trim()) {
      throw new Error('accessToken must be a non-empty string');
    }
    let resolvedEmail = email;
    try {
      const userRes = await this.fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${accessToken.trim()}` }
      });
      if (userRes.ok) {
        const user = await userRes.json();
        if (user.email) resolvedEmail = user.email;
      }
    } catch {
      // Optional userinfo lookup
    }
    await this.#writeTokens({
      accessToken: accessToken.trim(),
      refreshToken: '',
      expiresAt: Date.now() + 3600 * 1000,
      email: resolvedEmail
    });
    return { connected: true, email: resolvedEmail };
  }

  async logout() {
    try {
      await fs.unlink(this.tokenFile);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    return { connected: false };
  }
}
