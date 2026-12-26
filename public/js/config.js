// Shared constants, weapons, POIs, match paces, and defaults for Boom Wars: Tactical BR.

export const WORLD_RADIUS = 320;
export const ISLAND_LIMIT = 308;
export const GRID_MIN = -336;
export const GRID_MAX = 336;
export const CELL_SIZE = 16;
export const GRID_N = 42;
export const BODY_HEIGHT = 2.18;
export const BODY_RADIUS = 0.42;
export const NAV_N = 161;
export const NAV_STEP = 4;
export const CAR_N = 65;
export const CAR_STEP = 10;
export const FIXED_DT = 1 / 60;

export const DEFAULT_PLAYIT_HOST = 'wap-antiques.tun.ply.gg';

export const POIS = [
  { name: 'TOWNSHIP', x: -64, z: -52, r: 46 },
  { name: 'COMPOUND', x: 60, z: -50, r: 44 },
  { name: 'CROSSROADS', x: 0, z: 0, r: 30 },
  { name: 'AIRFIELD', x: -12, z: -158, r: 54 },
  { name: 'MILITARY BASE', x: 145, z: -150, r: 58 },
  { name: 'OASIS', x: -108, z: 86, r: 44 },
  { name: 'DOCKS', x: 112, z: 96, r: 46 },
  { name: 'RADIO HILL', x: -158, z: -66, r: 34 },
  { name: 'OUTPOST', x: 162, z: -26, r: 36 },
  { name: 'SOLAR FARM', x: -14, z: 205, r: 56 },
  { name: 'CANYON CAMP', x: -222, z: 18, r: 48 },
  { name: 'LIGHTHOUSE', x: 222, z: 186, r: 38 }
];

export const PACE_CONFIG = {
  blitz: {
    label: 'BLITZ (~5m)',
    phases: [
      { wait: 18, shrink: 40, radius: 210 },
      { wait: 16, shrink: 38, radius: 132 },
      { wait: 14, shrink: 34, radius: 70 },
      { wait: 12, shrink: 28, radius: 24 },
      { wait: 10, shrink: 22, radius: 0 }
    ]
  },
  standard: {
    label: 'STANDARD (~9m)',
    phases: [
      { wait: 35, shrink: 58, radius: 220 },
      { wait: 30, shrink: 54, radius: 148 },
      { wait: 25, shrink: 48, radius: 92 },
      { wait: 20, shrink: 42, radius: 48 },
      { wait: 18, shrink: 34, radius: 18 },
      { wait: 14, shrink: 26, radius: 0 }
    ]
  },
  full: {
    label: 'FULL (~15m)',
    phases: [
      { wait: 65, shrink: 90, radius: 228 },
      { wait: 52, shrink: 80, radius: 156 },
      { wait: 44, shrink: 70, radius: 96 },
      { wait: 36, shrink: 60, radius: 52 },
      { wait: 28, shrink: 48, radius: 20 },
      { wait: 22, shrink: 36, radius: 0 }
    ]
  }
};

export const TIME_OF_DAY = {
  noon: {
    label: 'NOON', bg: '#b8d0d6', fog: '#cad8d6', hemiTop: '#fff7e8', hemiBot: '#6a7866', hemiInt: 2.15,
    sunColor: '#fff6e0', sunInt: 2.55, sunPos: [-65, 190, 45],
    sky: ['#3d7091', '#7eaec2', '#cde0df', '#e5dfcb', '#b7af94']
  },
  golden: {
    label: 'GOLDEN HOUR', bg: '#cfcac0', fog: '#d9cbb6', hemiTop: '#ffe5be', hemiBot: '#5c6658', hemiInt: 1.9,
    sunColor: '#ffd49b', sunInt: 2.45, sunPos: [-125, 112, 75],
    sky: ['#3f637f', '#899ca4', '#e4c9a6', '#f2bf89', '#ab9578']
  },
  dusk: {
    label: 'DUSK', bg: '#4f5a69', fog: '#6f6770', hemiTop: '#c49d92', hemiBot: '#2f383e', hemiInt: 1.25,
    sunColor: '#ff9c6e', sunInt: 1.85, sunPos: [-165, 62, 95],
    sky: ['#1e2b45', '#4c5270', '#a96e6b', '#e09a6e', '#584e4c']
  },
  overcast: {
    label: 'OVERCAST', bg: '#aeb6b5', fog: '#b5bcba', hemiTop: '#e4e8e6', hemiBot: '#636c66', hemiInt: 2.25,
    sunColor: '#eceee8', sunInt: 1.35, sunPos: [-60, 175, 30],
    sky: ['#6e7c82', '#95a1a3', '#b8c0be', '#cfd3cc', '#9c9e93']
  }
};

export const WEAPON_DEFS = [
  { id: 0, name: 'AKM', short: 'AKM', kind: 'rifle', size: 30, damage: 29, delay: 0.132, reload: 2.05, spread: 0.0075, range: 220, recoil: 0.011, pellets: 1, startReserve: 180, pickup: 60, color: '#ffe8b5', sound: 'ak' },
  { id: 1, name: 'M416', short: 'M416', kind: 'rifle', size: 30, damage: 24, delay: 0.105, reload: 1.85, spread: 0.0055, range: 230, recoil: 0.0075, pellets: 1, startReserve: 180, pickup: 60, color: '#fff2cc', sound: 'm4' },
  { id: 2, name: 'UMP45', short: 'UMP', kind: 'smg', size: 32, damage: 19, delay: 0.088, reload: 1.45, spread: 0.016, range: 115, recoil: 0.0045, pellets: 1, startReserve: 160, pickup: 64, color: '#ffe29c', sound: 'smg' },
  { id: 3, name: 'S12K SHOTGUN', short: 'S12K', kind: 'shotgun', size: 6, damage: 16, delay: 0.72, reload: 2.2, spread: 0.072, range: 38, recoil: 0.032, pellets: 8, startReserve: 24, pickup: 12, color: '#ffbf7a', sound: 'sg' },
  { id: 4, name: 'KAR98K', short: 'KAR98', kind: 'sniper', size: 5, damage: 96, delay: 1.25, reload: 2.8, spread: 0.014, range: 340, recoil: 0.034, pellets: 1, startReserve: 25, pickup: 10, color: '#d8f7ff', sound: 'sniper' },
  { id: 5, name: 'FRAG GRENADE', short: 'FRAG', kind: 'grenade', size: 3, damage: 135, delay: 0.85, reload: 0, spread: 0, range: 10.5, pellets: 0, startReserve: 0, pickup: 1, color: '#ffac78', sound: 'frag' },
  { id: 6, name: 'SMOKE GRENADE', short: 'SMOKE', kind: 'smoke', size: 2, damage: 0, delay: 0.85, reload: 0, spread: 0, range: 9, pellets: 0, startReserve: 0, pickup: 1, color: '#e2f0ed', sound: 'smoke' }
];

export const VEST_REDUCTION = [0, 0.30, 0.44, 0.58];
export const HELMET_REDUCTION = [0, 0.30, 0.42, 0.55];
export const BACKPACK_CAPACITY = [100, 140, 200, 280];

export const LOOT_META = {
  ammo: { name: 'Ammo Crate', short: 'AMMO', w: 0, cat: 'ammo' },
  medkit: { name: 'First Aid Kit', short: 'MED', w: 10, cat: 'heal' },
  bandage: { name: 'Bandage', short: 'BAND', w: 3, cat: 'heal' },
  drink: { name: 'Energy Drink', short: 'DRINK', w: 4, cat: 'boost' },
  painkiller: { name: 'Painkiller', short: 'PAIN', w: 6, cat: 'boost' },
  frag: { name: 'Frag Grenade', short: 'FRAG', w: 14, cat: 'throw' },
  smoke: { name: 'Smoke Grenade', short: 'SMOKE', w: 12, cat: 'throw' },
  vest2: { name: 'Lv.2 Armor Vest', short: 'V2', w: 0, cat: 'gear' },
  vest3: { name: 'Lv.3 Heavy Vest', short: 'V3', w: 0, cat: 'gear' },
  helmet2: { name: 'Lv.2 Helmet', short: 'H2', w: 0, cat: 'gear' },
  helmet3: { name: 'Lv.3 Helmet', short: 'H3', w: 0, cat: 'gear' },
  bag2: { name: 'Lv.2 Backpack (+60 cap)', short: 'B2', w: 0, cat: 'gear' },
  bag3: { name: 'Lv.3 Backpack (+140 cap)', short: 'B3', w: 0, cat: 'gear' },
  comp: { name: 'Compensator (−32% recoil)', short: 'COMP', w: 0, cat: 'att' },
  extmag: { name: 'Extended Mag (+35% mag)', short: 'EXT', w: 0, cat: 'att' },
  scope4: { name: '4× Tactical Scope', short: '4×', w: 0, cat: 'att' }
};

export function gridSector(x, z) {
  const step = (WORLD_RADIUS * 2) / 8;
  const col = Math.max(0, Math.min(7, Math.floor((x + WORLD_RADIUS) / step)));
  const row = Math.max(0, Math.min(7, Math.floor((z + WORLD_RADIUS) / step)));
  return 'ABCDEFGH'[col] + (row + 1);
}

export const BOT_NAMES = [
  'KESTREL','MICA','ROOK','SABLE','FLINT','NOVA','DUNE','COBALT','WREN','EMBER',
  'ASH','ECHO','SLATE','HAZE','QUILL','VIPER','ORION','JACKAL','ATLAS','CINDER',
  'LYNX','TALON','FROST','DELTA','NOMAD','RAVEN','GHOST','SPECTRE','VORTEX','STORM',
  'DRIFT','CIPHER','VECTOR','PULSE','ONYX','COBALT','IRON','RECON','TITAN','APEX'
];

export const DEFAULT_SETTINGS = {
  // Audio
  masterVolume: 0.65,
  sfxVolume: 0.8,
  ambienceVolume: 0.45,
  vehicleVolume: 0.55,
  spatialAudio: true,
  muted: false,
  // Controls
  sensitivity: 1.0,
  adsMult: 0.65,
  scopeMult: 0.32,
  invertY: false,
  crouchMode: 'toggle', // 'toggle' | 'hold'
  aimMode: 'hold',      // 'hold' | 'toggle'
  defaultCam: 'tpp',    // 'tpp' | 'fpp'
  fov: 72,
  autoPickup: true,
  touchControls: 'auto', // 'auto' | 'on' | 'off'
  gamepadEnabled: true,
  // Graphics
  quality: 'auto',       // 'auto' | 'low' | 'medium' | 'high' | 'ultra'
  adaptiveRes: true,
  fpsCap: 'auto',        // 'auto' | '60' | '90' | '120' | '144' | 'uncapped'
  shadows: true,
  particles: true,
  clouds: true,
  showFps: false,
  showPerf: false,
  timeOfDay: 'golden',
  // HUD
  crosshairColor: '#f1efe5',
  crosshairStyle: 'tactical', // 'tactical' | 'classic' | 'dot'
  showDamageNumbers: true,
  showKillfeed: true,
  minimapSize: 162,
  // Gameplay / Match
  pace: 'standard',
  lobbySize: 36,
  difficulty: 'normal',
  redZone: true,
  botBackfill: true,
  friendlyFire: false,
  autoReconnect: true,
  teamMode: 'solo',
  callsign: 'OPERATOR'
};
