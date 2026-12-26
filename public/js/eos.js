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

export const EOS_PUBLIC_IDS = {
  productId: '94c6566a8d4b483a87f3b22c329b7d71',
  sandboxId: 'fa8acbb45fca4582a5bda89db63a8ef6',
  deploymentId: '66557efbecfc43298a0bf830bf0c00a1'
};

export function wsUrlToHttpBase(wsUrl) {
  const s = String(wsUrl || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    const proto = u.protocol === 'wss:' || u.protocol === 'https:' ? 'https:' : 'http:';
    return `${proto}//${u.host}`;
  } catch (_) {
    return '';
  }
}

export class EosClient {
  constructor() {
    this.config = {
      configured: false,
      clientId: '',
      sandboxId: EOS_PUBLIC_IDS.sandboxId,
      deploymentId: EOS_PUBLIC_IDS.deploymentId,
      productId: EOS_PUBLIC_IDS.productId,
      redirectUri: ''
    };
    this.session = this._loadSession();
    this.apiBase = '';
    this._nativeBound = false;
    this._pollTimer = null;
    this._onChange = null;
  }

  onChange(fn) {
    this._onChange = typeof fn === 'function' ? fn : null;
  }

  _emitChange(err) {
    if (this._onChange) {
      try { this._onChange(this.session, err || null); } catch (_) {}
    }
  }

  _bindNativeEvents(nat) {
    if (this._nativeBound || !nat || typeof nat.addListener !== 'function') return;
    this._nativeBound = true;
    try {
      nat.addListener('eosLoginResult', (ev) => {
        if (ev && ev.pendingAction) {
          this.config.reason = ev.error || 'Complete Epic verification in your browser to finish sign-in.';
          this._emitChange(new Error(this.config.reason));
          this._startPolling();
          return;
        }
        this._stopPolling();
        if (ev && ev.success) {
          this._saveSession({
            accountId: ev.accountId || 'epic-native',
            displayName: ev.displayName || 'EPIC PLAYER',
            expiresAt: Date.now() + 86400000
          });
          this.config.reason = '';
          this._emitChange(null);
        } else if (ev && ev.error) {
          this.config.reason = ev.error;
          this._emitChange(new Error(ev.error));
        }
      });
    } catch (_) {}
  }

  _stopPolling() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
  }

  _startPolling() {
    this._stopPolling();
    let ticks = 0;
    this._pollTimer = setInterval(async () => {
      ticks++;
      if (ticks > 240) { this._stopPolling(); return; }
      const nat = this._nativePlugin();
      if (!nat || !nat.getStatus) { this._stopPolling(); return; }
      try {
        const st = await nat.getStatus();
        if (st && st.loggedIn) {
          this._stopPolling();
          this._saveSession({
            accountId: st.accountId || 'epic-native',
            displayName: st.displayName || 'EPIC PLAYER',
            expiresAt: Date.now() + 86400000
          });
          this.config.reason = '';
          this._emitChange(null);
        } else if (st && !st.loginInProgress && st.error) {
          this._stopPolling();
          this.config.reason = st.error;
          this._emitChange(new Error(st.error));
        }
      } catch (_) {}
    }, 750);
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

  _nativePlugin() {
    if (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.EosNative) {
      return window.Capacitor.Plugins.EosNative;
    }
    return null;
  }

  async loadConfig() {
    const nat = this._nativePlugin();
    if (nat && nat.getStatus) {
      this._bindNativeEvents(nat);
      try {
        const st = await nat.getStatus();
        if (st && st.nativeLoaded) {
          this.config = {
            ...this.config,
            configured: !!st.initialized,
            native: true,
            productId: st.productId || this.config.productId,
            sandboxId: st.sandboxId || this.config.sandboxId,
            deploymentId: st.deploymentId || this.config.deploymentId,
            reason: st.initialized ? (st.error || '') : (st.error || 'Native EOS SDK bundled — rebuild with real EOS_CLIENT_ID & EOS_CLIENT_SECRET to activate sign-in.')
          };
          if (st.loggedIn) {
            this._saveSession({ accountId: st.accountId || 'epic-native', displayName: st.displayName || 'EPIC PLAYER', expiresAt: Date.now() + 86400000 });
            this._stopPolling();
          } else if (st.loginInProgress) {
            this._startPolling();
          }
          return this.config;
        }
      } catch (_) {}
    }

    if (typeof fetch === 'undefined') return this.config;
    // On static hosts (GitHub Pages / file:// / Capacitor localhost), require apiBase pointing to the Node server.
    const host = (typeof location !== 'undefined' && location.hostname) || '';
    const proto = (typeof location !== 'undefined' && location.protocol) || '';
    const isStatic = !proto.startsWith('http') || host.endsWith('.github.io') || (host === 'localhost' && typeof window !== 'undefined' && !!(window.Capacitor || window.boomWarsNative));
    const url = this.apiBase ? `${this.apiBase}/api/eos/config` : (isStatic ? '' : '/api/eos/config');
    if (!url) {
      this.config = {
        ...this.config,
        configured: false,
        reason: 'Product/Sandbox/Deployment IDs linked. Start your multiplayer server with EOS_CLIENT_ID & EOS_CLIENT_SECRET to enable Epic Sign-In.'
      };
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
    return !!(this.config && this.config.configured && (this.config.native || this.config.clientId));
  }

  isSignedIn() {
    return !!(this.session && this.session.expiresAt > Date.now());
  }

  getDisplayName() {
    return this.isSignedIn() ? (this.session.displayName || 'EPIC PLAYER') : null;
  }

  async beginLogin() {
    const nat = this._nativePlugin();
    if (nat && nat.login && this.config.native && this.config.configured) {
      this._bindNativeEvents(nat);
      this._startPolling();
      try {
        const res = await nat.login();
        this._stopPolling();
        if (res && (res.accountId || res.displayName || res.native)) {
          this._saveSession({
            accountId: res.accountId || 'epic-native',
            displayName: res.displayName || 'EPIC PLAYER',
            expiresAt: Date.now() + 86400000
          });
          this._emitChange(null);
        }
        return this.session;
      } catch (err) {
        // Keep polling briefly in case login completes via resume/deep-link
        throw err;
      }
    }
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
    this._stopPolling();
    const nat = this._nativePlugin();
    if (nat && nat.logout) { try { nat.logout(); } catch (_) {} }
    this._saveSession(null);
    this._emitChange(null);
  }
}
