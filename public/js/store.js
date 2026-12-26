// Boom Wars persistent coin economy, Store catalog, and equipped cosmetics (zero real-money).

const ECON_KEY = 'boom_wars_economy_v1';

export const STORE_CATALOG = [
  // Operator Outfits
  { id: 'outfit_ranger', cat: 'outfit', name: 'Desert Ranger', price: 0, swatch: '#3c6252', cloth: '#3c6252', pants: '#455747', accent: '#f1efe5', desc: 'Standard desert tactical fatigues.' },
  { id: 'outfit_arctic', cat: 'outfit', name: 'Arctic Ghost', price: 180, swatch: '#cbd6dc', cloth: '#cfd8de', pants: '#7e8c96', accent: '#5be3d0', desc: 'Winter recon suit with cyan trim.' },
  { id: 'outfit_shadow', cat: 'outfit', name: 'Shadow Ops', price: 260, swatch: '#22282a', cloth: '#252b2e', pants: '#191d1f', accent: '#ffac78', desc: 'Matte night-stealth tactical armor.' },
  { id: 'outfit_crimson', cat: 'outfit', name: 'Crimson Fury', price: 380, swatch: '#9c342e', cloth: '#9c342e', pants: '#342626', accent: '#ffd066', desc: 'Elite assault combat uniform.' },
  { id: 'outfit_cyber', cat: 'outfit', name: 'Cyber Teal', price: 480, swatch: '#1f7a7c', cloth: '#1f7a7c', pants: '#1b353c', accent: '#6ef2df', desc: 'High-contrast futuristic spec-ops.' },
  { id: 'outfit_gold', cat: 'outfit', name: 'Golden Warlord', price: 750, swatch: '#d4a03a', cloth: '#c89232', pants: '#332c20', accent: '#fff0b3', desc: 'Prestige gold-trim champion rig.' },

  // Weapon Finishes
  { id: 'gun_matte', cat: 'weapon', name: 'Tactical Matte', price: 0, swatch: '#263e36', body: '#263e36', stock: '#82765c', desc: 'Factory issue finish.' },
  { id: 'gun_sand', cat: 'weapon', name: 'Sand Camo', price: 140, swatch: '#bfa87a', body: '#9a8660', stock: '#d6c69e', desc: 'Arid outpost desert coating.' },
  { id: 'gun_cobalt', cat: 'weapon', name: 'Cobalt Pulse', price: 240, swatch: '#3d6ea8', body: '#2e5888', stock: '#5be3d0', desc: 'Anodized tactical blue steel.' },
  { id: 'gun_neon', cat: 'weapon', name: 'Neon Strike', price: 340, swatch: '#2bd4a8', body: '#203230', stock: '#2bd4a8', desc: 'Carbon frame with teal accents.' },
  { id: 'gun_gold', cat: 'weapon', name: 'Gold Plated', price: 520, swatch: '#e2b144', body: '#d8a638', stock: '#3a3022', desc: 'Polished champion gold receiver.' },
  { id: 'gun_lava', cat: 'weapon', name: 'Lava Forge', price: 640, swatch: '#e05828', body: '#2b2422', stock: '#ff6a2e', desc: 'Ember-hot volcanic finish.' },

  // Parachute Canopies
  { id: 'chute_sunset', cat: 'chute', name: 'Sunset Stripes', price: 0, swatch: '#ffac78', a: '#ffac78', b: '#f1efe5', desc: 'Classic high-visibility canopy.' },
  { id: 'chute_stealth', cat: 'chute', name: 'Stealth Black', price: 160, swatch: '#262d2b', a: '#262d2b', b: '#47524f', desc: 'Low-profile night drop canopy.' },
  { id: 'chute_arctic', cat: 'chute', name: 'Arctic White', price: 200, swatch: '#e6eef2', a: '#e6eef2', b: '#9cb5c4', desc: 'Clean glacier drop wing.' },
  { id: 'chute_teal', cat: 'chute', name: 'Teal Surge', price: 300, swatch: '#5be3d0', a: '#20756e', b: '#5be3d0', desc: 'Bright electric-teal wing.' },
  { id: 'chute_royal', cat: 'chute', name: 'Royal Gold', price: 480, swatch: '#e6b240', a: '#d49a2a', b: '#1f2622', desc: 'Champion gold & obsidian stripes.' },

  // Drop Supply Perks (cosmetic / match starter boost)
  { id: 'perk_med', cat: 'perk', name: 'Bonus Med Pack', price: 120, swatch: '#74e0a0', desc: 'Start matches with +1 extra First Aid Kit.' },
  { id: 'perk_boost', cat: 'perk', name: 'Energy Pack', price: 150, swatch: '#ffd466', desc: 'Start matches with +1 Drink & +1 Painkiller.' },
  { id: 'perk_gren', cat: 'perk', name: 'Demolition Pack', price: 220, swatch: '#ff8a45', desc: 'Start matches with +1 Frag & +1 Smoke.' }
];

export function loadEconomy() {
  const base = {
    coins: 500, // starter welcome bonus
    owned: ['outfit_ranger', 'gun_matte', 'chute_sunset'],
    equipped: {
      outfit: 'outfit_ranger',
      weapon: 'gun_matte',
      chute: 'chute_sunset'
    }
  };
  try {
    const raw = localStorage.getItem(ECON_KEY);
    if (raw) {
      const e = JSON.parse(raw);
      if (e && Number.isFinite(e.coins)) {
        const owned = Array.isArray(e.owned) ? Array.from(new Set([...base.owned, ...e.owned])) : base.owned;
        return {
          coins: Math.max(0, Math.floor(e.coins)),
          owned,
          equipped: { ...base.equipped, ...(e.equipped || {}) }
        };
      }
    }
  } catch (_) {}
  return base;
}

export function saveEconomy(econ) {
  try {
    localStorage.setItem(ECON_KEY, JSON.stringify(econ));
  } catch (_) {}
}

export function getStoreItem(id) {
  return STORE_CATALOG.find(it => it.id === id) || null;
}

export function getEquippedOutfit(econ) {
  return getStoreItem(econ.equipped.outfit) || STORE_CATALOG[0];
}

export function getEquippedWeaponSkin(econ) {
  return getStoreItem(econ.equipped.weapon) || STORE_CATALOG.find(i => i.id === 'gun_matte');
}

export function getEquippedChute(econ) {
  return getStoreItem(econ.equipped.chute) || STORE_CATALOG.find(i => i.id === 'chute_sunset');
}

export function calcMatchReward(won, place, kills, headshots, elapsed) {
  let coins = 25; // participation
  coins += kills * 25;
  coins += headshots * 15;
  coins += Math.min(60, Math.floor(elapsed / 20) * 5);
  if (won) coins += 220;
  else if (place <= 5) coins += 110;
  else if (place <= 10) coins += 55;
  return coins;
}
