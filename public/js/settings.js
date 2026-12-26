// Persistent settings manager backed by localStorage.
import { DEFAULT_SETTINGS } from './config.js';

const STORAGE_KEY = 'dustline_pubg_settings_v2';
const CAREER_KEY = 'dustline_pubg_career_v2';

export function loadSettings() {
  let saved = {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) saved = JSON.parse(raw) || {};
  } catch (_) {}
  return { ...DEFAULT_SETTINGS, ...saved };
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (_) {}
}

export function resetSettings() {
  const fresh = { ...DEFAULT_SETTINGS };
  saveSettings(fresh);
  return fresh;
}

export function loadCareer() {
  const base = { matches: 0, wins: 0, bestKills: 0, totalKills: 0, headshots: 0, bestPlace: 60, totalDamage: 0 };
  try {
    const raw = localStorage.getItem(CAREER_KEY);
    if (raw) {
      const c = JSON.parse(raw);
      if (c && Number.isFinite(c.wins)) return { ...base, ...c };
    }
  } catch (_) {}
  return base;
}

export function saveCareer(career) {
  try {
    localStorage.setItem(CAREER_KEY, JSON.stringify(career));
  } catch (_) {}
}
