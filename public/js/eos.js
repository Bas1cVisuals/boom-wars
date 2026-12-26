// Epic Online Services (EOS) Web / Cross-Platform Adapter (OAuth 2.0 + PKCE).
// Requires real credentials from your Epic Games Developer Portal configured on the server
// via environment variables (EOS_PRODUCT_ID, EOS_SANDBOX_ID, EOS_DEPLOYMENT_ID, EOS_CLIENT_ID,
// EOS_CLIENT_SECRET, EOS_REDIRECT_URI). Secrets are NEVER placed in client code.

const EOS_SESSION_KEY = 'boom_wars_eos_session_v1';
const EOS_PKCE_KEY = 'boom_wars_eos_pkce_v1';

function base64Url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function generatePkce() {
  const raw = new Uint8Array(32);
  crypto.getRandomValues(raw);
  const verifier = base64Url(raw);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = base64Url(new Uint8Array(hash));
  return { verifier, challenge };
}

export class EosClient {
  constructor() {
    this.config = { configured: false, clientId: '', sandboxId: '', deploymentId: '', productId: '', redirectUri: '' };
    this.session = this._loadSession();
    this.apiBase = '';
  }

  _loadSession() {
    try {
      const raw = localStorage.getItem(EOS_SESSION_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && s.expiresAt > Date.now()) return s;
      }
    } catch (_) {}
    return null;
  }

  _saveSession(sess) {
    this.session = sess;
    try {
      if (sess) localStorage.setItem(EOS_SESSION_KEY, JSON.stringify(sess));
      else localStorage.removeItem(EOS_SESSION_KEY);
    } catch (_) {}
  }

  setApiBase(baseUrl) {
    this.apiBase = String(baseUrl || '').replace(/\/+$/, '');
  }

  async loadConfig() {
    if (typeof fetch === 'undefined') return this.config;
    // On GitHub Pages static hosting, no backend exists unless user specifies a server URL.
    const url = this.apiBase ? `${this.apiBase}/api/eos/config` : (location.hostname.endsWith('.github.io') ? '' : '/api/eos/config');
    if (!url) {
      this.config = { configured: false, reason: 'Static host — set your multiplayer server URL with EOS env vars enabled.' };
      return this.config;
    }
    try {
      const res = await fetch(url, { method: 'GET', credentials: 'omit' });
      if (res.ok) {
        const cfg = await res.json();
        this.config = { ...this.config, ...cfg };
      }
    } catch (_) {
      this.config = { configured: false, reason: 'EOS config endpoint unreachable.' };
    }
    return this.config;
  }

  isConfigured() {
    return !!(this.config && this.config.configured && this.config.clientId);
  }

  isSignedIn() {
    return !!(this.session && this.session.expiresAt > Date.now());
  }

  getDisplayName() {
    return this.isSignedIn() ? (this.session.displayName || 'EPIC PLAYER') : null;
  }

  async beginLogin() {
    if (!this.isConfigured()) {
      throw new Error(this.config.reason || 'Epic Online Services is not configured on the server yet. Add EOS_* env vars from Epic Developer Portal.');
    }
    if (typeof crypto === 'undefined' || !crypto.subtle) {
      throw new Error('Secure Web Crypto (HTTPS) is required for Epic OAuth2 PKCE login.');
    }
    const { verifier, challenge } = await generatePkce();
    const stateBytes = new Uint8Array(16);
    crypto.getRandomValues(stateBytes);
    const state = base64Url(stateBytes);
    try {
      sessionStorage.setItem(EOS_PKCE_KEY, JSON.stringify({ verifier, state }));
    } catch (_) {}

    const redirectUri = this.config.redirectUri || (location.origin + location.pathname);
    const params = new URLSearchParams({
      client_id: this.config.clientId,
      response_type: 'code',
      scope: 'basic_profile friends_list presence',
      redirect_uri: redirectUri,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256'
    });
    location.href = `https://www.epicgames.com/id/authorize?${params.toString()}`;
  }

  async handleOAuthCallback() {
    const qs = new URLSearchParams(location.search);
    const code = qs.get('code');
    const state = qs.get('state');
    if (!code || !state) return null;

    let pkce = null;
    try {
      pkce = JSON.parse(sessionStorage.getItem(EOS_PKCE_KEY) || 'null');
      sessionStorage.removeItem(EOS_PKCE_KEY);
    } catch (_) {}
    if (!pkce || pkce.state !== state) {
      throw new Error('EOS login state mismatch — cancelled for security.');
    }

    const tokenUrl = this.apiBase ? `${this.apiBase}/api/eos/token` : '/api/eos/token';
    const res = await fetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        codeVerifier: pkce.verifier,
        redirectUri: this.config.redirectUri || (location.origin + location.pathname)
      })
    });
    const data = await res.json();
    if (!res.ok || !data.accountId) {
      throw new Error(data.error || 'EOS token exchange failed.');
    }
    this._saveSession({
      accountId: data.accountId,
      displayName: data.displayName || 'EPIC PLAYER',
      expiresAt: Date.now() + (Number(data.expiresIn) || 3600) * 1000
    });
    // Strip OAuth params from URL bar cleanly
    history.replaceState({}, document.title, location.pathname);
    return this.session;
  }

  signOut() {
    this._saveSession(null);
  }
}
