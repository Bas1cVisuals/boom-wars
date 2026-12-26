// Player Data Protection, Privacy Consent, Safe Text Escaping, and Export/Delete Controls.
// Aligned with GDPR, India DPDP Act, and CCPA principles: data minimization, transparency,
// player consent, portability (JSON export), and right to erasure (one-click wipe).

const CONSENT_KEY = 'boom_wars_privacy_v1';
const MANAGED_KEYS = [
  'dustline_pubg_settings_v2',
  'dustline_pubg_career_v2',
  'boom_wars_economy_v1',
  'boom_wars_privacy_v1',
  'boom_wars_eos_session_v1'
];

export function escapeText(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeCallsign(name) {
  return String(name || 'OPERATOR')
    .replace(/[^\w\- ]/g, '')
    .trim()
    .slice(0, 16) || 'OPERATOR';
}

export function loadPrivacyConsent() {
  const base = {
    decided: false,
    essential: true,        // required for saving settings/progress locally
    shareCallsign: true,    // show callsign to other players in multiplayer rooms
    diagnostics: false,     // anonymous FPS/device error metrics (OFF by default)
    updatedAt: null,
    version: '1.0'
  };
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') return { ...base, ...p, essential: true };
    }
  } catch (_) {}
  return base;
}

export function savePrivacyConsent(consent) {
  const payload = {
    ...consent,
    essential: true,
    updatedAt: new Date().toISOString(),
    version: '1.0'
  };
  try {
    localStorage.setItem(CONSENT_KEY, JSON.stringify(payload));
  } catch (_) {}
  return payload;
}

export async function sha256Hex(text) {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const bytes = new TextEncoder().encode(text);
    const buf = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // Lightweight non-crypto fallback checksum if Web Crypto is unavailable
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export async function collectPlayerDataExport() {
  const data = {};
  for (const key of MANAGED_KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) data[key] = JSON.parse(raw);
    } catch (_) {
      try { data[key] = localStorage.getItem(key); } catch (__) {}
    }
  }
  const body = JSON.stringify(data);
  const checksum = await sha256Hex(body);
  return {
    game: 'Boom Wars',
    schemaVersion: '1.0',
    exportedAt: new Date().toISOString(),
    integritySha256: checksum,
    note: 'All Boom Wars data is stored locally in your browser/app. Multiplayer rooms keep only ephemeral in-memory state while connected.',
    data
  };
}

export async function downloadPlayerDataExport() {
  const bundle = await collectPlayerDataExport();
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `boom-wars-my-data-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return bundle;
}

export async function deleteAllPlayerData() {
  for (const key of MANAGED_KEYS) {
    try { localStorage.removeItem(key); } catch (_) {}
  }
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.clear();
  } catch (_) {}
  try {
    if (typeof caches !== 'undefined' && caches.keys) {
      const ks = await caches.keys();
      await Promise.all(ks.map(k => caches.delete(k)));
    }
  } catch (_) {}
  return true;
}
