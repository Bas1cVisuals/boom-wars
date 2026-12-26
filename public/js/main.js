// Boom Wars v3.0 — Main game orchestrator connecting all modular subsystems.
import { WORLD_RADIUS, ISLAND_LIMIT, PACE_CONFIG, WEAPON_DEFS, VEST_REDUCTION, HELMET_REDUCTION, BODY_HEIGHT, BODY_RADIUS, FIXED_DT, DEFAULT_PLAYIT_HOST, LOOT_META, gridSector } from './config.js';
import { loadSettings, saveSettings, resetSettings, loadCareer, saveCareer } from './settings.js';
import { SoundEngine } from './audio.js';
import { World } from './world.js';
import { Physics } from './physics.js';
import { createEntity, makeChute, makeVehicle, createLootItem, applyWeaponVisual, applyGearVisual, applyCosmetics, computeCarryWeight, backpackCap, effectiveMagSize } from './entities.js';
import { updateBots } from './ai.js';
import { NetClient, detectDefaultServerUrl } from './net.js';
import { HudManager, formatTime } from './hud.js';
import { detectHardware, resolveQualityProfile, AdaptiveScaler, RefreshRateMonitor } from './hardware.js';
import { TouchController, GamepadController } from './controls.js';
import { STORE_CATALOG, loadEconomy, saveEconomy, getStoreItem, getEquippedOutfit, getEquippedWeaponSkin, getEquippedChute, calcMatchReward } from './store.js';
import { loadPrivacyConsent, savePrivacyConsent, downloadPlayerDataExport, deleteAllPlayerData, sanitizeCallsign } from './privacy.js';
import { EosClient, wsUrlToHttpBase } from './eos.js';

const $ = id => document.getElementById(id);
const clamp = (n, a, b) => (n < a ? a : n > b ? b : n);
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
const lerp = (a, b, t) => a + (b - a) * t;
const dist2D = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// Cache DOM refs
const dom = {
  world: $('world'), top: $('top'), menu: $('menu'), hud: $('hud'), hurt: $('hurt'), healFlash: $('healFlash'), toast: $('toast'),
  netBadge: $('netBadge'), fpsBadge: $('fpsBadge'), muteBtn: $('muteBtn'), fullBtn: $('fullBtn'), pauseBtn: $('pauseBtn'),
  menuEyebrow: $('menuEyebrow'), menuTitle: $('menuTitle'), menuIntro: $('menuIntro'), errorBox: $('errorBox'),
  debriefCard: $('debriefCard'), quickMatchOpts: $('quickMatchOpts'),
  resPlace: $('resPlace'), resKills: $('resKills'), resTime: $('resTime'), resDmg: $('resDmg'), resHS: $('resHS'), resAcc: $('resAcc'), resDist: $('resDist'),
  optPace: $('optPace'), optLobby: $('optLobby'), optDiff: $('optDiff'), optTime: $('optTime'),
  deployBtn: $('deployBtn'), restartBtn: $('restartBtn'),
  mpName: $('mpName'), mpRoom: $('mpRoom'), mpUrl: $('mpUrl'), mpConnectBtn: $('mpConnectBtn'), mpLeaveBtn: $('mpLeaveBtn'), mpCopyBtn: $('mpCopyBtn'),
  mpStatus: $('mpStatus'), mpRoomBox: $('mpRoomBox'), mpRoomCode: $('mpRoomCode'), mpPing: $('mpPing'),
  mpTeamMode: $('mpTeamMode'), mpBots: $('mpBots'), mpRedZone: $('mpRedZone'), mpFF: $('mpFF'),
  mpRoster: $('mpRoster'), mpReadyBtn: $('mpReadyBtn'), mpStartBtn: $('mpStartBtn'),
  alive: $('alive'), kills: $('kills'), phaseTxt: $('phaseTxt'), clock: $('clock'), squadList: $('squadList'),
  compassHeading: $('compassHeading'), poiLabel: $('poiLabel'), zoneDist: $('zoneDist'), zoneNotice: $('zoneNotice'), redZoneBanner: $('redZoneBanner'),
  map: $('map'), zoneRadius: $('zoneRadius'), killfeed: $('killfeed'), killBanner: $('killBanner'),
  reticle: $('reticle'), hitmarker: $('hitmarker'), damageArc: $('damageArc'), dmgLayer: $('dmgLayer'),
  scope: $('scope'), scopeRange: $('scopeRange'),
  chatLog: $('chatLog'), chatInput: $('chatInput'),
  dropPanel: $('dropPanel'), dropAlt: $('dropAlt'), dropAboard: $('dropAboard'), dropTitle: $('dropTitle'), dropHint: $('dropHint'), dropBtn: $('dropBtn'), dropFill: $('dropFill'),
  vehiclePrompt: $('vehiclePrompt'), vehicleHint: $('vehicleHint'), vehicleBtn: $('vehicleBtn'),
  vitalsStance: $('stanceBadge'), camBadge: $('camBadge'), gearBadge: $('gearBadge'), hpText: $('hpText'),
  hpBar: $('hpBar'), shieldBar: $('shieldBar'), boostBar: $('boostBar'), staminaBar: $('staminaBar'),
  medQuick: $('medQuick'), boostQuick: $('boostQuick'),
  actionBox: $('actionBox'), actionText: $('actionText'), actionFill: $('actionFill'),
  weaponSlots: $('weaponSlots'), vehHud: $('vehHud'), vehHpTxt: $('vehHpTxt'), vehHpBar: $('vehHpBar'), vehBoostBar: $('vehBoostBar'),
  wName: $('wName'), wMag: $('wMag'), wRes: $('wRes'), wHint: $('wHint'),
  bigMapOverlay: $('bigMapOverlay'), bigMapCanvas: $('bigMapCanvas'), closeMapBtn: $('closeMapBtn'),
  mapZoomInBtn: $('mapZoomInBtn'), mapZoomOutBtn: $('mapZoomOutBtn'), mapResetBtn: $('mapResetBtn'), mapZoomLabel: $('mapZoomLabel'),
  invOverlay: $('invOverlay'), invBody: $('invBody'), closeInvBtn: $('closeInvBtn'),
  invVest: $('invVest'), invHelmet: $('invHelmet'), invBag: $('invBag'),
  invWeightTxt: $('invWeightTxt'), invWeightBar: $('invWeightBar'),
  invAttComp: $('invAttComp'), invAttMag: $('invAttMag'), invAttScope: $('invAttScope'),
  invMeds: $('invMeds'), invBandages: $('invBandages'),
  invDrinks: $('invDrinks'), invPains: $('invPains'), invFrags: $('invFrags'), invSmokes: $('invSmokes'),
  invWeapons: $('invWeapons'), invNearby: $('invNearby'),
  touchHud: $('touchHud'), hwSummary: $('hwSummary'), perfBadge: $('perfBadge'), glLostBanner: $('glLostBanner'),
  rotateOverlay: $('rotateOverlay'), rotateLockBtn: $('rotateLockBtn'), rotateDismissBtn: $('rotateDismissBtn'),
  windLines: $('windLines'),
  splashOverlay: $('splashOverlay'), fadeScreen: $('fadeScreen'),
  coinsBadge: $('coinsBadge'), storeCoins: $('storeCoins'), storeGrid: $('storeGrid'),
  deathOverlay: $('deathOverlay'), deathEyebrow: $('deathEyebrow'), deathTitle: $('deathTitle'), deathKiller: $('deathKiller'),
  dPlace: $('dPlace'), dKills: $('dKills'), dDmg: $('dDmg'), dTime: $('dTime'), dCoins: $('dCoins'),
  deathCountdown: $('deathCountdown'), deathFill: $('deathFill'),
  deathPlayBtn: $('deathPlayBtn'), deathLobbyBtn: $('deathLobbyBtn'), deathStayBtn: $('deathStayBtn'),
  eosBadge: $('eosBadge'), eosStatus: $('eosStatus'), eosLoginBtn: $('eosLoginBtn'), eosLogoutBtn: $('eosLogoutBtn'),
  pShareCallsign: $('pShareCallsign'), pDiagnostics: $('pDiagnostics'),
  exportDataBtn: $('exportDataBtn'), deleteDataBtn: $('deleteDataBtn'),
  privacyBanner: $('privacyBanner'), pbEssentialBtn: $('pbEssentialBtn'), pbAcceptBtn: $('pbAcceptBtn'),
  gameShell: $('gameShell')
};
const slotBtns = Array.from(dom.weaponSlots.children);
const slotCnts = slotBtns.map(b => b.querySelector('small'));

const settings = loadSettings();
const career = loadCareer();
const economy = loadEconomy();
let privacyConsent = loadPrivacyConsent();
const eos = new EosClient();
const sound = new SoundEngine(settings);
const hud = new HudManager(dom);

if (!window.THREE) {
  dom.errorBox.hidden = false;
  dom.errorBox.textContent = 'Three.js CDN failed to load. Check your internet connection and reload.';
  throw new Error('THREE missing');
}
const T = window.THREE;
const initialHw = detectHardware(null);
let activeProfile = resolveQualityProfile(settings.quality, initialHw.tier);
const renderer = new T.WebGLRenderer({ antialias: activeProfile.antialias, powerPreference: activeProfile.key === 'low' ? 'low-power' : 'high-performance' });
const hw = detectHardware(renderer.getContext ? renderer.getContext() : null);
activeProfile = resolveQualityProfile(settings.quality, hw.tier);
if (dom.hwSummary) dom.hwSummary.textContent = `Detected: ${hw.summary}`;
const scene = new T.Scene();
scene.background = new T.Color('#cfcac0');
scene.fog = new T.Fog('#d9cbb6', activeProfile.fogNear, activeProfile.fogFar);
const camera = new T.PerspectiveCamera(settings.fov, Math.max(1, innerWidth) / Math.max(1, innerHeight), 0.08, activeProfile.camFar);
camera.rotation.order = 'YXZ';
renderer.setSize(innerWidth, innerHeight);
const scaler = new AdaptiveScaler(renderer, activeProfile);
scaler.setProfile(activeProfile, !!settings.adaptiveRes);
const refreshMon = new RefreshRateMonitor();
renderer.shadowMap.enabled = !!(settings.shadows && activeProfile.shadows);
renderer.shadowMap.type = T.PCFSoftShadowMap;
if ('SRGBColorSpace' in T) renderer.outputColorSpace = T.SRGBColorSpace;
if ('ACESFilmicToneMapping' in T && 'NoToneMapping' in T) {
  renderer.toneMapping = activeProfile.toneMapping ? T.ACESFilmicToneMapping : T.NoToneMapping;
  renderer.toneMappingExposure = activeProfile.exposure;
}
renderer.domElement.tabIndex = 0;
dom.world.appendChild(renderer.domElement);
renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); if (dom.glLostBanner) dom.glLostBanner.hidden = false; });
renderer.domElement.addEventListener('webglcontextrestored', () => { if (dom.glLostBanner) dom.glLostBanner.hidden = true; });

const world = new World(T, scene, settings);
world.applyQualityProfile(activeProfile, settings.shadows);
const physics = new Physics(T, world);
const dynamic = new T.Group();
scene.add(dynamic);

function applyGraphicsSettings() {
  const prevPbr = activeProfile.pbr, prevBump = activeProfile.bump;
  activeProfile = resolveQualityProfile(settings.quality, hw.tier);
  scaler.setProfile(activeProfile, !!settings.adaptiveRes);
  world.applyQualityProfile(activeProfile, settings.shadows);
  camera.far = activeProfile.camFar;
  camera.updateProjectionMatrix();
  if ('ACESFilmicToneMapping' in T && 'NoToneMapping' in T) {
    renderer.toneMapping = activeProfile.toneMapping ? T.ACESFilmicToneMapping : T.NoToneMapping;
    renderer.toneMappingExposure = activeProfile.exposure;
  }
  renderer.shadowMap.enabled = !!(settings.shadows && activeProfile.shadows);
  if ((prevPbr !== activeProfile.pbr || prevBump !== activeProfile.bump) && world.builtSeed) {
    world.build(world.builtSeed);
    physics.rebuildNav();
    hud.invalidateMapBase();
  }
}

const gamepad = new GamepadController();
const touchCtrl = new TouchController(dom.touchHud, {
  onLook: (dx, dy) => {
    if (state !== 'playing') return;
    const scoped = aiming || aimToggle;
    const mult = scoped ? (weapons[weaponIndex].kind === 'sniper' || player.hasScope ? settings.scopeMult : settings.adsMult) : 1;
    yaw -= dx * 0.0042 * settings.sensitivity * mult;
    pitch = clamp(pitch - dy * 0.0036 * settings.sensitivity * mult * (settings.invertY ? -1 : 1), -1.3, 1.05);
  },
  onFireStart: () => { if (state === 'playing') { sound.unlock(); firing = true; } },
  onFireEnd: () => { firing = false; },
  onAction: act => handleQuickAction(act)
});
touchCtrl.bind();
function updateTouchVisibility() {
  const show = state === 'playing' && dom.bigMapOverlay.hidden && dom.invOverlay.hidden &&
    (settings.touchControls === 'on' || (settings.touchControls === 'auto' && hw.isTouch));
  touchCtrl.setVisible(show);
}

// Detailed C-130 tactical insertion aircraft & cargo airdrop plane (spinning props, nav lights, strobes!)
const planeProps = [], cargoProps = [], planeStrobes = [];
const aircraft = new T.Group(); scene.add(aircraft); aircraft.visible = false;
{
  const hull = world.mesh(world.geos.cyl, '#d8cfad', 0, 0, 0, 1.75, 16, 1.75, aircraft, false, false); hull.rotation.x = Math.PI / 2;
  world.mesh(world.geos.cone, '#c8bfa0', 0, 0, -9.8, 1.7, 3.8, 1.7, aircraft, false, false).rotation.x = -Math.PI / 2;
  world.box('#1f3330', 0, 0.72, -7.2, 1.85, 0.72, 1.6, aircraft, false, false); // cockpit canopy
  world.box('#ffac78', 0, -0.55, 7.6, 2.2, 0.95, 1.4, aircraft, false, false); // glowing open rear ramp
  world.box('#4e6555', 0, 0.65, 0, 27, 0.34, 3.6, aircraft, false, false); // main wing
  world.box('#4e6555', 0, 2.6, 7.1, 0.34, 4.4, 2.9, aircraft, false, false); // vertical tail fin
  world.box('#ffac78', 0, 4.75, 7.1, 0.38, 0.42, 2.8, aircraft, false, false);
  world.box('#4e6555', 0, 0.55, 7.2, 10.5, 0.28, 2.1, aircraft, false, false); // horizontal stabilizer
  // 4 wing-mounted turboprop engines + spinning propellers
  for (const ex of [-9.2, -4.6, 4.6, 9.2]) {
    const pod = world.mesh(world.geos.cyl, '#3b4a42', ex, 0.15, -1.6, 0.56, 3.1, 0.56, aircraft, false, false);
    pod.rotation.x = Math.PI / 2;
    const pGroup = new T.Group(); pGroup.position.set(ex, 0.15, -3.25);
    world.box('#1b221e', 0, 0, 0, 3.4, 0.18, 0.08, pGroup, false, false);
    world.box('#1b221e', 0, 0, 0, 0.18, 3.4, 0.08, pGroup, false, false);
    world.mesh(world.geos.sphere, '#e8e4d4', 0, 0, -0.1, 0.24, 0.24, 0.24, pGroup, false, false);
    aircraft.add(pGroup); planeProps.push(pGroup);
  }
  // Red/green wingtip nav lights + blinking tail strobe
  const navL = new T.Mesh(world.geos.sphere, new T.MeshBasicMaterial({ color: '#ff3a28' }));
  navL.position.set(-13.5, 0.7, 0); navL.scale.setScalar(0.28); aircraft.add(navL);
  const navR = new T.Mesh(world.geos.sphere, new T.MeshBasicMaterial({ color: '#38ff90' }));
  navR.position.set(13.5, 0.7, 0); navR.scale.setScalar(0.28); aircraft.add(navR);
  const strobe = new T.Mesh(world.geos.sphere, new T.MeshBasicMaterial({ color: '#ffffff' }));
  strobe.position.set(0, 5.05, 7.2); strobe.scale.setScalar(0.32); aircraft.add(strobe); planeStrobes.push(strobe);
}

const cargoPlane = new T.Group(); scene.add(cargoPlane); cargoPlane.visible = false;
{
  const cHull = world.mesh(world.geos.cyl, '#526b5c', 0, 0, 0, 1.38, 12.5, 1.38, cargoPlane, false, false); cHull.rotation.x = Math.PI / 2;
  world.box('#1d302c', 0, 0.62, -5.8, 1.5, 0.56, 1.3, cargoPlane, false, false);
  world.box('#ffac78', 0, 0.25, 0, 20, 0.3, 2.7, cargoPlane, false, false);
  world.box('#43594d', 0, 1.9, 5.5, 0.28, 3.2, 2.2, cargoPlane, false, false);
  for (const ex of [-5.2, 5.2]) {
    const pGroup = new T.Group(); pGroup.position.set(ex, 0.1, -1.9);
    world.box('#1b221e', 0, 0, 0, 2.8, 0.15, 0.06, pGroup, false, false);
    world.box('#1b221e', 0, 0, 0, 0.15, 2.8, 0.06, pGroup, false, false);
    cargoPlane.add(pGroup); cargoProps.push(pGroup);
  }
  const cStrobe = new T.Mesh(world.geos.sphere, new T.MeshBasicMaterial({ color: '#5be3d0' }));
  cStrobe.position.set(0, 3.6, 5.5); cStrobe.scale.setScalar(0.3); cargoPlane.add(cStrobe); planeStrobes.push(cStrobe);
}
let contrailTimer = 0;

// Zone rings & Red Zone disc
const zoneWall = new T.Mesh(new T.CylinderGeometry(1, 1, 22, 96, 1, true), new T.MeshBasicMaterial({ color: '#ff9652', transparent: true, opacity: 0.14, side: T.DoubleSide, depthWrite: false }));
zoneWall.position.y = 11; scene.add(zoneWall);
const zoneRing = new T.Mesh(new T.TorusGeometry(1, 0.003, 4, 128), new T.MeshBasicMaterial({ color: '#ffac78' }));
zoneRing.rotation.x = Math.PI / 2; zoneRing.position.y = 0.16; scene.add(zoneRing);
const nextZoneRing = new T.Mesh(new T.TorusGeometry(1, 0.002, 4, 96), new T.MeshBasicMaterial({ color: '#e8f7f2', transparent: true, opacity: 0.52 }));
nextZoneRing.rotation.x = Math.PI / 2; nextZoneRing.position.y = 0.25; nextZoneRing.visible = false; scene.add(nextZoneRing);
const redZoneRing = new T.Mesh(new T.RingGeometry(0.95, 1, 48), new T.MeshBasicMaterial({ color: '#ff4a2e', side: T.DoubleSide, transparent: true, opacity: 0.55 }));
redZoneRing.rotation.x = -Math.PI / 2; redZoneRing.position.y = 0.22; redZoneRing.visible = false; scene.add(redZoneRing);

// Grenade arc line
const ARC_N = 24;
const arcPos = new Float32Array(ARC_N * 3);
const arcGeo = new T.BufferGeometry();
arcGeo.setAttribute('position', new T.Float32BufferAttribute(arcPos, 3));
const grenadeArc = new T.Line(arcGeo, new T.LineBasicMaterial({ color: '#ffd480', transparent: true, opacity: 0.8 }));
grenadeArc.visible = false; scene.add(grenadeArc);

// Reusable scratch
const _v0 = new T.Vector3(), _v1 = new T.Vector3(), _v2 = new T.Vector3(), _proj = new T.Vector3();
const _euler = new T.Euler(0, 0, 0, 'YXZ');
const up = new T.Vector3(0, 1, 0);
const hitRay = new T.Raycaster();
const tempMeshes = [];

// Deterministic match PRNG
let seed = 4721;
function rand() { seed = (Math.imul(1664525, seed) + 1013904223) | 0; return (seed >>> 0) / 4294967296; }
function between(a, b) { return a + (b - a) * rand(); }

// Floating damage numbers pool
const dmgPool = [];
for (let i = 0; i < 12; i++) {
  const el = document.createElement('div'); el.className = 'dmg-num'; el.hidden = true; dom.dmgLayer.appendChild(el);
  dmgPool.push({ el, pos: new T.Vector3(), life: 0, total: 0, vy: 0 });
}
function spawnDmgNum(x, y, z, text, kind = '') {
  if (!settings.showDamageNumbers) return;
  let slot = dmgPool[0];
  for (let i = 0; i < dmgPool.length; i++) { if (dmgPool[i].life <= 0) { slot = dmgPool[i]; break; } if (dmgPool[i].life < slot.life) slot = dmgPool[i]; }
  slot.pos.set(x + between(-0.2, 0.2), y, z + between(-0.2, 0.2));
  slot.life = slot.total = 0.82; slot.vy = 1.65;
  slot.el.textContent = text; slot.el.className = 'dmg-num' + (kind ? ' ' + kind : ''); slot.el.hidden = false;
}

// Match state
let state = 'lobby'; // lobby | playing | paused | ended
let multiplayer = false;
let player = null, bots = [], loot = [], effects = [], grenades = [], airdrops = [], pings = [], teamPings = [], feed = [], redBombs = [];
const remotePlayers = new Map();
let vehicles = physics.vehicles;
let weapons = WEAPON_DEFS.map(w => ({ ...w, ammo: w.size, reserve: w.startReserve }));
let elapsed = 0, aiTime = 0, flightTime = 0, insertion = true, combatStarted = false;
let zone = { phase: 1, shrinking: false, remain: 35, radius: WORLD_RADIUS, x: 0, z: 0, nextRadius: 155, nextX: 0, nextZ: 0 };
let zoneTargetX = 0, zoneTargetZ = 0, redZone = null, nextRedZoneAt = 48, nextAirdropAt = 52, airdropCount = 0, cargoFlight = null;
let drivenVehicle = null, weaponIndex = 0, yaw = 0, pitch = -0.1, cameraDistance = 6.5, cameraBoom = 6.5, camEyeCur = 1.68, camLeanCur = 0;
let fppMode = settings.defaultCam === 'fpp', leanDir = 0, firing = false, aiming = false, aimToggle = false, crouchToggled = false;
let shootCooldown = 0, reloadRemaining = 0, useRemaining = 0, useKind = null, useTotal = 1;
let damageFlash = 0, healFlash = 0, hitFlash = 0, hitKind = '', screenShake = 0, kickPitch = 0, damageAngle = null, damageArcLife = 0;
let kills = 0, damageDealt = 0, headshots = 0, shotsFired = 0, shotsHit = 0, distanceTraveled = 0, streakCount = 0, lastElimTime = -10;
let footDistance = 0, footRouteBudget = 2, netStateTimer = 0, hudTick = 0;
let toastUntil = 0, bannerUntil = 0, lockPending = false, lockCooldownUntil = 0, mousePoint = null, fpsFrames = 0, fpsTimer = 0;
let activePace = settings.pace, activeLobbySize = settings.lobbySize, activeRedZone = settings.redZone;
let lastKillerName = 'BLUE ZONE', lastKillerWeapon = '';
let deathAutoLeft = 0, deathAutoPaused = false, lockFallbackTimer = null;
const keys = new Set();

function updateTouchLeanUI() {
  if (!dom.touchHud || !dom.touchHud.querySelectorAll) return;
  const bl = dom.touchHud.querySelector('[data-tact="leanL"]');
  const br = dom.touchHud.querySelector('[data-tact="leanR"]');
  if (bl && bl.classList) bl.classList.toggle('active', leanDir === -1);
  if (br && br.classList) br.classList.toggle('active', leanDir === 1);
}
function clearInputs() {
  keys.clear();
  firing = aiming = aimToggle = false;
  touchCtrl.firing = false;
  leanDir = 0;
  if (player) player.lean = 0;
  updateTouchLeanUI();
}
function softFadeTo(fn) {
  if (!dom.fadeScreen || !dom.fadeScreen.classList) { fn(); return; }
  dom.fadeScreen.classList.add('show');
  setTimeout(() => {
    try { fn(); } finally {
      setTimeout(() => dom.fadeScreen.classList.remove('show'), 80);
    }
  }, 420);
}

function toast(text, sec = 3) {
  hud.setText(dom.toast, text); dom.toast.hidden = false; toastUntil = performance.now() + sec * 1000;
}
function showBanner(text, kind = '') {
  dom.killBanner.textContent = text; dom.killBanner.className = 'kill-banner' + (kind ? ' ' + kind : '');
  dom.killBanner.hidden = false; bannerUntil = performance.now() + 1900;
}
function addFeed(text) { feed.unshift({ text, t: aiTime }); if (feed.length > 6) feed.pop(); }
function addChat(name, text) {
  const d = document.createElement('div'); d.textContent = `${name}: ${text}`; dom.chatLog.appendChild(d);
  while (dom.chatLog.children.length > 6) dom.chatLog.firstChild.remove();
}
function addPing(x, z, color = '#ffac78') { if (pings.length > 16) pings.shift(); pings.push({ x, z, color, t: aiTime }); }

// Multiplayer Client
const net = new NetClient({
  onStatus(st, label) {
    dom.netBadge.textContent = st === 'connected' ? `ONLINE · ${net.roomCode || 'LOBBY'}` : st === 'reconnecting' ? label : 'SOLO / LOCAL';
    dom.netBadge.classList.toggle('online', st === 'connected');
    if (st === 'reconnecting') {
      dom.mpStatus.textContent = label + ' — keeping your session alive…';
      toast(label, 2.5);
    } else if (st === 'disconnected') {
      multiplayer = false;
      dom.mpRoomBox.hidden = true; dom.mpLeaveBtn.hidden = true; dom.mpCopyBtn.hidden = true;
      dom.mpConnectBtn.hidden = false;
      dom.mpStatus.textContent = label === 'DISCONNECTED' ? 'Disconnected from server.' : 'Not connected. Run start_server.bat & point playit.gg to port 8080.';
    }
  },
  onMessage(msg) { handleNetMessage(msg); }
});
net.autoReconnect = settings.autoReconnect !== false;

function handleNetMessage(msg) {
  switch (msg.type) {
    case 'lobby':
      dom.mpRoomBox.hidden = false; dom.mpLeaveBtn.hidden = false; dom.mpCopyBtn.hidden = false;
      dom.mpConnectBtn.hidden = true;
      dom.mpRoomCode.textContent = msg.code;
      dom.mpStartBtn.hidden = !net.isHost;
      dom.netBadge.textContent = `ROOM ${msg.code} · ${msg.players.length}`;
      dom.netBadge.classList.add('online');
      dom.mpRoster.replaceChildren();
      for (const p of msg.players) {
        const li = document.createElement('li');
        if (p.ready) li.classList.add('ready');
        li.textContent = `${p.name}${p.isHost ? ' [HOST]' : ''}`;
        const sp = document.createElement('span'); sp.textContent = p.ready ? 'READY' : 'WAITING';
        li.appendChild(sp); dom.mpRoster.appendChild(li);
      }
      if (!net.isHost && msg.settings) {
        dom.mpTeamMode.value = msg.settings.teamMode;
        dom.mpBots.checked = msg.settings.botBackfill;
        dom.mpRedZone.checked = msg.settings.redZone;
        dom.mpFF.checked = msg.settings.friendlyFire;
      }
      dom.mpStatus.textContent = net.isHost ? 'You are HOST. Share room code or invite link, then click START MATCH.' : 'Connected! Ready up and wait for host to start.';
      break;
    case 'match_start':
      multiplayer = true;
      activePace = msg.settings.pace;
      activeLobbySize = msg.settings.lobbySize;
      activeRedZone = msg.settings.redZone;
      settings.difficulty = msg.settings.difficulty;
      settings.timeOfDay = msg.settings.timeOfDay;
      world.applyTimeOfDay(settings.timeOfDay);
      startMatchLocal(msg.seed, msg.zoneTargetX, msg.zoneTargetZ, msg.players, msg.settings.botBackfill);
      break;
    case 'clock':
      if (multiplayer) { elapsed = msg.elapsed; zone = msg.zone; applyZoneVisuals(); }
      break;
    case 'snapshot':
      if (!multiplayer || state !== 'playing') return;
      for (const p of msg.players) {
        if (p.id === net.myId) continue;
        let r = remotePlayers.get(p.id);
        if (!r) {
          r = createEntity(T, world, dynamic, false, 0, new T.Vector3(p.x, p.y, p.z), rand, p.name, true, p.team);
          r.remoteId = p.id;
          makeChute(T, world, dynamic, r);
          remotePlayers.set(p.id, r);
        }
        r.alive = p.alive; r.hp = p.hp; r.shield = p.shield; r.team = p.team;
        r.airState = p.airState; r.stance = p.stance; r.lean = p.lean; r.speed = p.speed;
        r.targetPos = new T.Vector3(p.x, p.y, p.z);
        r.targetYaw = p.yaw;
        if (r.weaponId !== p.weapon) { r.weaponId = p.weapon; applyWeaponVisual(r.model, p.weapon); }
        r.model.root.visible = r.alive && r.airState !== 'plane';
        r.chute.visible = r.alive && r.airState === 'chute';
      }
      if (Array.isArray(msg.vehicles)) {
        for (const sv of msg.vehicles) {
          const v = vehicles[sv.id];
          if (!v || v === drivenVehicle || sv.driverId === net.myId) continue;
          v.remoteDriverId = sv.driverId;
          v.pos.set(sv.x, 0, sv.z); v.angle = sv.angle; v.cos = Math.cos(sv.angle); v.sin = Math.sin(sv.angle);
          v.speed = sv.speed; v.hp = sv.hp;
          if (sv.destroyed && !v.destroyed) { v.destroyed = true; for (const bm of v.bodyMeshes) bm.material = world.material('#343430'); }
          v.root.position.copy(v.pos); v.root.rotation.y = v.angle;
      // Subtle realistic suspension pitch (accel/brake) and body roll (turns)
      const targetPitch = braking ? -0.055 : v.boosting ? 0.045 : fz * 0.024;
      const targetRoll = clamp(-v.steer * Math.abs(v.speed) * 0.0085, -0.08, 0.08);
      v.root.rotation.x = lerp(v.root.rotation.x || 0, targetPitch, 1 - Math.exp(-dt * 9));
      v.root.rotation.z = lerp(v.root.rotation.z || 0, targetRoll, 1 - Math.exp(-dt * 9));
        }
      }
      break;
    case 'vehicle_lock':
      if (vehicles[msg.id]) vehicles[msg.id].remoteDriverId = msg.driverId;
      break;
    case 'shoot': {
      if (state !== 'playing') return;
      const a = new T.Vector3(msg.ox, msg.oy, msg.oz), b = new T.Vector3(msg.ex, msg.ey, msg.ez);
      const wd = WEAPON_DEFS[msg.weapon] || WEAPON_DEFS[0];
      spawnTracer(a, b, wd.color, wd.kind === 'sniper' ? 0.16 : 0.085);
      sound.gunshot(wd.sound, a, player.pos, yaw, !!world.houseAt(player.pos));
      addPing(a.x, a.z, '#ffac78');
      break;
    }
    case 'grenade':
      spawnGrenadeMesh(msg.kind, new T.Vector3(msg.px, msg.py, msg.pz), new T.Vector3(msg.vx, msg.vy, msg.vz), null);
      break;
    case 'take_damage':
      if (player && player.alive) {
        const attacker = remotePlayers.get(msg.fromId) || { name: msg.fromName, pos: { x: msg.x, z: msg.z } };
        applyDamage(player, msg.amount, attacker, false, msg.weaponTag);
      }
      break;
    case 'player_elim':
      addFeed(`${msg.killerName}${msg.weaponTag ? ' [' + msg.weaponTag + ']' : ''} > ${msg.name}`);
      const rem = remotePlayers.get(msg.id); if (rem) { rem.alive = false; rem.model.root.visible = false; }
      break;
    case 'loot_gone': {
      const it = loot.find(l => l.id === msg.lootId);
      if (it && it.active) { it.active = false; it.root.visible = it.halo.visible = false; }
      break;
    }
    case 'airdrop':
      spawnAirdropVisual(msg.id, msg.tx, msg.tz);
      break;
    case 'airdrop_claimed': {
      const d = airdrops.find(a => a.id === msg.id);
      if (d) { d.claimed = true; d.root.visible = false; }
      toast(`SUPPLY CLAIMED BY ${msg.by}`, 3);
      break;
    }
    case 'red_zone':
      redZone = { x: msg.x, z: msg.z, radius: msg.radius, duration: msg.duration, elapsed: 0, bombTimer: 1.5 };
      toast('⚠ RED ZONE ACTIVE — GET INDOORS!', 3.5);
      break;
    case 'ping':
      teamPings.push({ x: msg.x, z: msg.z, t: aiTime, name: msg.name });
      sound.event('ping');
      toast(`${msg.name} marked a location on the map`, 2);
      break;
    case 'chat':
      addChat(msg.name, msg.text);
      sound.event('ping');
      break;
  }
}

// Zone math
function computeLocalZone() {
  const pace = PACE_CONFIG[activePace] || PACE_CONFIG.standard;
  const phases = pace.phases;
  let tc = 0, prevR = WORLD_RADIUS, prevX = 0, prevZ = 0;
  for (let i = 0; i < phases.length; i++) {
    const p = phases[i], frac = (i + 1) / phases.length;
    const nx = zoneTargetX * frac, nz = zoneTargetZ * frac;
    if (elapsed < tc + p.wait) return { phase: i + 1, shrinking: false, remain: tc + p.wait - elapsed, radius: prevR, x: prevX, z: prevZ, nextRadius: p.radius, nextX: nx, nextZ: nz };
    tc += p.wait;
    if (elapsed < tc + p.shrink) {
      const k = (elapsed - tc) / p.shrink;
      return { phase: i + 1, shrinking: true, remain: tc + p.shrink - elapsed, radius: lerp(prevR, p.radius, k), x: lerp(prevX, nx, k), z: lerp(prevZ, nz, k), nextRadius: p.radius, nextX: nx, nextZ: nz };
    }
    tc += p.shrink; prevR = p.radius; prevX = nx; prevZ = nz;
  }
  return { phase: phases.length, shrinking: true, remain: 0, radius: 0, x: zoneTargetX, z: zoneTargetZ, nextRadius: 0, nextX: zoneTargetX, nextZ: zoneTargetZ };
}
function applyZoneVisuals() {
  zoneWall.position.set(zone.x, 11, zone.z);
  zoneRing.position.set(zone.x, 0.16, zone.z);
  const s = Math.max(0.01, zone.radius);
  zoneWall.scale.set(s, 1, s); zoneRing.scale.setScalar(s);
  nextZoneRing.visible = !insertion && zone.nextRadius > 0.5 && Math.abs(zone.radius - zone.nextRadius) > 0.5;
  if (nextZoneRing.visible) { nextZoneRing.position.set(zone.nextX, 0.25, zone.nextZ); nextZoneRing.scale.setScalar(zone.nextRadius); }
  redZoneRing.visible = !!redZone;
  if (redZone) { redZoneRing.position.set(redZone.x, 0.22, redZone.z); redZoneRing.scale.setScalar(redZone.radius); }
}

// Effects helpers
function disposeEffect(f) { dynamic.remove(f.mesh); if (f.line) f.mesh.geometry.dispose(); if (f.ownMat) f.mesh.material.dispose(); }
function spawnTracer(a, b, color, life = 0.09) {
  const m = new T.Line(new T.BufferGeometry().setFromPoints([a, b]), new T.LineBasicMaterial({ color, transparent: true, opacity: 0.9 }));
  dynamic.add(m); effects.push({ mesh: m, life, total: life, line: true, ownMat: true });
}
function spawnSparks(pt, color, n = 4) {
  if (!settings.particles || effects.length > activeProfile.maxEffects) return;
  for (let i = 0; i < n; i++) {
    const m = world.mesh(world.geos.box, color, pt.x, pt.y, pt.z, 0.09, 0.09, 0.09, dynamic, false, false);
    effects.push({ mesh: m, life: 0.3, total: 0.3, v: new T.Vector3(between(-2.4, 2.4), between(1, 3.6), between(-2.4, 2.4)) });
  }
}
function spawnShellCasing(pos, rightDir) {
  if (!activeProfile.shells || !settings.particles || effects.length > activeProfile.maxEffects) return;
  const m = world.mesh(world.geos.box, '#d9b568', pos.x, pos.y, pos.z, 0.04, 0.035, 0.11, dynamic, false, false);
  const vel = new T.Vector3(rightDir.x * between(2.2, 3.8) + between(-0.4, 0.4), between(2.1, 3.4), rightDir.z * between(2.2, 3.8) + between(-0.4, 0.4));
  effects.push({ mesh: m, life: 0.65, total: 0.65, v: vel, shell: true });
}
function spawnDust(pt, color = '#cbbda0', scale = 0.42, rise = 0.85, life = 0.8) {
  if (!settings.particles || effects.length > activeProfile.maxEffects) return;
  const m = new T.Mesh(world.geos.sphere, new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, depthWrite: false }));
  m.position.copy(pt); m.scale.setScalar(scale); dynamic.add(m);
  effects.push({ mesh: m, life, total: life, dust: true, ownMat: true, startScale: scale, rise });
}
function spawnBlast(center, radius = 9.5) {
  const f = new T.Mesh(world.geos.sphere, new T.MeshBasicMaterial({ color: '#ffac78', transparent: true, opacity: 0.9, depthWrite: false }));
  f.position.copy(center); dynamic.add(f); effects.push({ mesh: f, life: 0.55, total: 0.55, blast: true, ownMat: true });
  const r = new T.Mesh(world.geos.ring, new T.MeshBasicMaterial({ color: '#ffe3a8', side: T.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false }));
  r.rotation.x = -Math.PI / 2; r.position.set(center.x, Math.max(0.1, center.y * 0.12) + 0.08, center.z); dynamic.add(r);
  effects.push({ mesh: r, life: 0.6, total: 0.6, ring: true, ownMat: true, radius });
  spawnSparks(center, '#ffac78', 14);
  spawnDust(center, '#7d7260', 1.4, 2.6, 1.3);
  world.flashAt(center.x, center.y, center.z, 22, 0.22);
}

// Airdrops & Red Zone
function spawnAirdropVisual(id, tx, tz) {
  cargoFlight = { id, tx, tz, z: 245, t: 0, dropped: false };
  cargoPlane.position.set(tx, 78, 245); cargoPlane.visible = true;
  sound.event('airdrop'); showBanner('AIRDROP INBOUND', 'drop');
  toast('SUPPLY DROP INCOMING — WATCH FOR ORANGE SMOKE!', 4);
}
function createAirdropCrate(id, x, z, y) {
  const root = new T.Group(); dynamic.add(root); root.position.set(x, y, z);
  world.box('#c85a3a', 0, 0.78, 0, 1.7, 1.56, 1.7, root, true, true);
  world.box('#f1efe5', 0, 0.78, 0, 1.76, 0.24, 1.76, root, false, false);
  const chute = new T.Group();
  for (let i = -2; i <= 2; i++) world.mesh(world.geos.sphere, i % 2 === 0 ? '#e8f7f2' : '#ff8a45', i * 0.75, 4.4 - Math.abs(i) * 0.15, 0, 0.6, 0.45, 1.5, chute, false, false);
  root.add(chute);
  airdrops.push({ id, root, chute, pos: new T.Vector3(x, y, z), landed: false, claimed: false, smokeTimer: 0 });
}

// Clear dynamic entities
function clearMatch() {
  for (const f of effects) disposeEffect(f);
  for (const l of loot) l.halo.material.dispose();
  for (const g of grenades) if (g.warn) g.warn.material.dispose();
  for (const s of physics.smokes) dynamic.remove(s.mesh);
  dynamic.clear();
  effects = []; loot = []; grenades = []; airdrops = []; pings = []; teamPings = []; feed = []; redBombs = [];
  physics.vehicles.length = 0; physics.smokes.length = 0;
  remotePlayers.clear();
  cargoPlane.visible = false; cargoFlight = null; redZone = null;
  drivenVehicle = null;
  for (const d of dmgPool) { d.life = 0; d.el.hidden = true; }
}

function freeSpot(minR = 12, maxR = 185) {
  for (let i = 0; i < 400; i++) {
    const a = rand() * Math.PI * 2, r = between(minR, maxR);
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (physics.free(x, z, 1.1, 0)) return new T.Vector3(x, 0.05, z);
  }
  return new T.Vector3(0, 0.05, 0);
}

// Match initialization (shared by Solo & Multiplayer!)
let isDeploying = false;
function startMatchLocal(matchSeed, ztx, ztz, roster = null, botBackfill = true, forceRebuild = false) {
  if (isDeploying) return;
  isDeploying = true;
  try {
    clearMatch();
    seed = (matchSeed >>> 0) || ((Date.now() & 0xffffffff) || 9182);
    if (forceRebuild || world.builtSeed !== seed || world.blockers.length === 0) {
      world.build(seed);
      physics.rebuildNav();
      hud.invalidateMapBase();
    }

  elapsed = 0; aiTime = 0; flightTime = 0; insertion = true; combatStarted = false;
  zoneTargetX = ztx; zoneTargetZ = ztz;
  zone = computeLocalZone(); applyZoneVisuals();
  kills = damageDealt = headshots = shotsFired = shotsHit = distanceTraveled = 0;
  streakCount = 0; lastElimTime = -10;
  airdropCount = 0; nextAirdropAt = activePace === 'blitz' ? 32 : activePace === 'full' ? 75 : 52;
  nextRedZoneAt = activePace === 'blitz' ? 28 : 48;
  weaponIndex = 0; fppMode = settings.defaultCam === 'fpp'; leanDir = 0; crouchToggled = false; aimToggle = false;
  damageFlash = healFlash = hitFlash = screenShake = kickPitch = damageArcLife = 0;
  reloadRemaining = useRemaining = shootCooldown = 0; useKind = null;
  weapons = WEAPON_DEFS.map(w => ({ ...w, ammo: w.size, reserve: w.startReserve }));

  // 12 vehicles distributed across the 320m open world & new POIs
  const vSpawns = [
    [-8, 72, 0], [8, 38, Math.PI], [8, -82, Math.PI], [-8, -46, 0],
    [-88, 4, Math.PI / 2], [92, -4, -Math.PI / 2], [-22, -142, Math.PI / 2], [86, 78, -Math.PI / 4],
    [138, -124, Math.PI], [-16, 178, 0], [-192, 16, Math.PI / 2], [198, 164, -Math.PI / 2]
  ];
  for (let i = 0; i < vSpawns.length; i++) {
    vehicles.push(makeVehicle(T, world, dynamic, vSpawns[i][0], vSpawns[i][1], vSpawns[i][2], i));
  }

  // Player + equipped cosmetics & starter perks from Store
  player = createEntity(T, world, dynamic, true, 0, new T.Vector3(0, 80, 295), rand, settings.callsign || 'YOU', false, 1);
  makeChute(T, world, dynamic, player);
  applyCosmetics(world, player.model, player.chute, getEquippedOutfit(economy), getEquippedWeaponSkin(economy), getEquippedChute(economy));
  if (economy.owned.includes('perk_med')) player.medkits += 1;
  if (economy.owned.includes('perk_boost')) { player.drinks += 1; player.painkillers += 1; }
  if (economy.owned.includes('perk_gren')) { weapons[5].ammo += 1; weapons[6].ammo += 1; }

  // Remote friends in multiplayer
  let humanCount = 1;
  if (roster && multiplayer) {
    for (const rp of roster) {
      if (rp.id === net.myId) { player.team = rp.team; continue; }
      humanCount++;
      const ent = createEntity(T, world, dynamic, false, 0, new T.Vector3(0, 80, 210), rand, rp.name, true, rp.team);
      ent.remoteId = rp.id; makeChute(T, world, dynamic, ent);
      remotePlayers.set(rp.id, ent);
    }
  }

  // Bots (backfill up to activeLobbySize)
  bots = [];
  const botTotal = (!multiplayer || botBackfill) ? Math.max(0, activeLobbySize - humanCount) : 0;
  for (let i = 0; i < botTotal; i++) {
    const b = createEntity(T, world, dynamic, false, i, new T.Vector3(0, 80, 210), rand);
    makeChute(T, world, dynamic, b);
    b.jumpAt = 3.0 + i * (18 / Math.max(1, botTotal - 1));
    const rz = 210 - b.jumpAt * 16;
    b.landingTarget = freeSpot(12, 165);
    if (Math.hypot(b.landingTarget.x, b.landingTarget.z) > 175) b.landingTarget.set(between(-70, 70), 0.05, clamp(rz, -150, 150));
    bots.push(b);
  }

  // Loot inside every house + airfield + docks + scattered (including Backpacks & Attachments!)
  const lootPool = ['ammo','ammo','bandage','medkit','drink','painkiller','vest2','helmet2','bag2','comp','extmag','scope4','frag','smoke','vest3','helmet3','bag3'];
  let lid = 0;
  for (let i = 0; i < world.houses.length; i++) {
    const h = world.houses[i];
    loot.push(createLootItem(T, world, dynamic, lid++, new T.Vector3(h.x - 1.2, 0.05, h.z + 1.0), lootPool[Math.floor(rand() * lootPool.length)], rand() * 6));
    loot.push(createLootItem(T, world, dynamic, lid++, new T.Vector3(h.x + 1.3, 0.05, h.z - 1.2), lootPool[Math.floor(rand() * (lootPool.length - 1))], rand() * 6));
  }
  for (let i = 0; i < 68; i++) {
    loot.push(createLootItem(T, world, dynamic, lid++, freeSpot(16, 265), lootPool[i % lootPool.length], rand() * 6));
  }

  // Insertion flight across the bigger 320m island
  aircraft.position.set(0, 86, 295); aircraft.visible = true;
  player.airState = 'plane'; player.model.root.visible = false;
  for (const b of bots) { b.airState = 'plane'; b.model.root.visible = false; }
  yaw = 0.2; pitch = -0.34; cameraBoom = 22;
  lastKillerName = 'BLUE ZONE'; lastKillerWeapon = '';
  if (lobbyStage) lobbyStage.visible = false;
  if (dom.deathOverlay) dom.deathOverlay.hidden = true;
  clearInputs();

  state = 'playing';
  dom.errorBox.hidden = true;
  dom.menu.hidden = true; dom.hud.hidden = false; dom.pauseBtn.hidden = false;
  dom.bigMapOverlay.hidden = true; dom.invOverlay.hidden = true; dom.chatInput.hidden = true;
  applyWeaponVisual(player.model, weaponIndex);
  updateTouchVisibility();
  sound.unlock(); sound.applyMix(true);
  renderer.domElement.focus();
  updateCamera(true, FIXED_DT); updateHUD();
  tryLock();
  } catch (err) {
    state = 'lobby';
    dom.menu.hidden = false; dom.hud.hidden = true; dom.pauseBtn.hidden = true;
    throw err;
  } finally {
    isDeploying = false;
  }
}

// Combat / Damage / Weapons
function applyDamage(e, amount, source, zoneDamage = false, weaponTag = '', isHeadshot = false) {
  if (!e || !e.alive || amount <= 0) return;
  if (!zoneDamage && !e.isRemote) {
    const red = isHeadshot ? (HELMET_REDUCTION[e.helmetLv] || 0) : (VEST_REDUCTION[e.vestLv] || 0);
    const absorbed = Math.min(e.shield, amount * red);
    e.shield = Math.max(0, e.shield - absorbed);
    amount -= absorbed;
    if (e.isPlayer && absorbed > 0 && e.shield <= 0.5) sound.event('armor_crack');
  }
  if (e.isRemote && multiplayer && source && source.isPlayer) {
    net.sendDamage(e.remoteId, amount, weaponTag);
    damageDealt += amount;
    return;
  }
  const dealt = Math.min(e.hp, amount);
  e.hp = Math.max(0, e.hp - amount); e.barTime = 3.2;
  if (source && source.isPlayer && !e.isPlayer) damageDealt += dealt;
  if (e.brain) {
    e.brain.heal = 0;
    if (!zoneDamage) { e.brain.lastHurt = aiTime; e.brain.senseAt = 0; if (source && source.pos) { e.brain.target = source; e.brain.memory = source.pos.clone(); } }
  }
  if (e.isPlayer) {
    const playHurt = damageFlash <= 0;
    damageFlash = Math.max(damageFlash, zoneDamage ? 0.08 : 0.28);
    if (!zoneDamage) {
      e.hitFlinch = 1;
      screenShake = Math.max(screenShake, 0.1);
      if (playHurt) sound.event('hurt');
      if (source && source.pos) { damageAngle = Math.atan2(source.pos.x - player.pos.x, -(source.pos.z - player.pos.z)) - yaw; damageArcLife = 0.85; }
    }
    if (useRemaining > 0) { useRemaining = 0; useKind = null; toast('Item use interrupted!', 1.5); }
  }
  if (e.hp > 0) return;

  e.alive = false; e.model.root.visible = false; e.model.bar.visible = false; if (e.chute) e.chute.visible = false;
  if (e.brain && e.brain.vehicle) { e.brain.vehicle.npcDriver = null; e.brain.vehicle = null; }
  const tag = weaponTag ? ` [${weaponTag}]` : '';
  addFeed(`${source ? source.name : 'BLUE ZONE'}${tag} > ${e.name}`);
  if (source && source.isPlayer && !e.isPlayer) {
    kills++;
    if (aiTime - lastElimTime < 6) streakCount++; else streakCount = 1;
    lastElimTime = aiTime;
    sound.event('elim');
    showBanner(streakCount >= 3 ? 'TRIPLE ELIM!' : streakCount === 2 ? 'DOUBLE ELIM!' : isHeadshot ? 'HEADSHOT ELIM!' : `ELIMINATED ${e.name}`, streakCount >= 2 || isHeadshot ? 'crit' : '');
  }
  if (!e.isPlayer) {
    loot.push(createLootItem(T, world, dynamic, loot.length + 1000, e.pos, rand() < 0.5 ? 'ammo' : rand() < 0.78 ? 'medkit' : 'drink', rand() * 6));
  } else {
    lastKillerName = source ? source.name : 'BLUE ZONE';
    lastKillerWeapon = weaponTag || '';
    if (multiplayer) net.sendElim(source ? source.remoteId : null, lastKillerName, lastKillerWeapon);
    finishMatch(false);
  }
}

function damageVehicle(v, amount, source = null) {
  if (!v || v.destroyed || amount <= 0) return;
  v.hp = Math.max(0, v.hp - amount);
  if (v === drivenVehicle && v.hp > 0 && v.hp < v.maxHp * 0.35 && v.hp + amount >= v.maxHp * 0.35) toast('VEHICLE CRITICAL — BAIL OUT [F]!', 2.5);
  if (v.hp > 0) return;
  v.destroyed = true; v.speed = 0; v.boosting = false;
  for (const bm of v.bodyMeshes) bm.material = world.material('#343430');
  const center = new T.Vector3(v.pos.x, 1.3, v.pos.z);
  if (v === drivenVehicle) {
    drivenVehicle = null;
    player.pos.set(v.pos.x + 2.4, 0.05, v.pos.z); player.model.gun.visible = true;
    applyWeaponVisual(player.model, weaponIndex); applyDamage(player, 60, source, false, 'BOOM');
  }
  if (v.npcDriver) { const d = v.npcDriver; v.npcDriver = null; applyDamage(d, 140, source, false, 'BOOM'); }
  spawnBlast(center, 8.5);
  sound.event('blast', center, player.pos, yaw);
}

function hitscan(ox, oy, oz, dx, dy, dz, maxDist, exclude) {
  const worldT = physics.raycastWorld(ox, oy, oz, dx, dy, dz, maxDist, null, true, false);
  let bestT = worldT, bestEnt = null, bestVeh = physics.lastHitVehicle, bestY = oy + dy * worldT;
  hitRay.set(_v0.set(ox, oy, oz), _v1.set(dx, dy, dz));
  const checkEnt = e => {
    if (!e || e === exclude || !e.alive || e.airState !== 'ground') return;
    if (exclude && exclude.isPlayer && e.isRemote && e.team === exclude.team && !settings.friendlyFire) return;
    const tx = e.pos.x, ty = e.pos.y, tz = e.pos.z;
    const rx = ox - tx, rz = oz - tz;
    if (rx * rx + rz * rz > (bestT + 2) * (bestT + 2)) return;
    // Fast cylinder-ish AABB precheck
    const loY = ty, hiY = e.stance === 'prone' ? ty + 0.75 : e.stance === 'crouch' ? ty + 1.65 : ty + 2.25;
    if (Math.abs((ox + dx * clamp(((tx - ox) * dx + (tz - oz) * dz) / (dx * dx + dz * dz + 1e-6), 0, bestT)) - tx) > 0.95) return;
    e.model.root.updateMatrixWorld();
    tempMeshes.length = 0;
    for (let m = 0; m < e.meshes.length; m++) if (e.meshes[m].visible) tempMeshes.push(e.meshes[m]);
    hitRay.far = bestT;
    const hits = hitRay.intersectObjects(tempMeshes, false);
    if (hits.length && hits[0].distance < bestT) { bestT = hits[0].distance; bestEnt = e; bestVeh = null; bestY = hits[0].point.y; }
  };
  if (player !== exclude) checkEnt(player);
  for (const r of remotePlayers.values()) checkEnt(r);
  for (let i = 0; i < bots.length; i++) checkEnt(bots[i]);
  hitRay.far = Infinity;
  return { t: bestT, entity: bestEnt, vehicle: bestVeh, hitY: bestY, hit: bestEnt !== null || bestVeh !== null || bestT < maxDist };
}

function playerShoot() {
  if (!player || !player.alive || drivenVehicle || player.airState !== 'ground' || shootCooldown > 0 || reloadRemaining > 0) return;
  const w = weapons[weaponIndex];
  if (w.kind === 'grenade' || w.kind === 'smoke') { throwThrowable(w.kind); return; }
  if (!w.ammo) { if (w.reserve > 0) startReload(); else firing = false; return; }
  useRemaining = 0; useKind = null; w.ammo--; shootCooldown = w.delay; shotsFired++;
  player.muzzleLife = 0.065; player.gunKick = 1;
  sound.gunshot(w.sound, null, player.pos, yaw, !!world.houseAt(player.pos));
  addPing(player.pos.x, player.pos.z, '#f1efe5');

  const eyeY = player.stance === 'prone' ? 0.6 : player.stance === 'crouch' ? 1.15 : 1.55;
  const cx = player.pos.x, oy = player.pos.y + eyeY, cz = player.pos.z;
  const rdx = Math.cos(yaw), rdz = -Math.sin(yaw);
  const desiredLean = leanDir * 0.45;
  const leanWall = leanDir !== 0 ? Math.max(0.05, physics.raycastWorld(cx, oy, cz, rdx * Math.sign(desiredLean), 0, rdz * Math.sign(desiredLean), Math.abs(desiredLean) + 0.16, null, true, false) - 0.16) : 0;
  const effLean = leanDir !== 0 ? Math.sign(desiredLean) * Math.min(Math.abs(desiredLean), leanWall) : 0;
  const ox = cx + rdx * effLean;
  const oz = cz + rdz * effLean;

  _euler.set(pitch, yaw, 0, 'YXZ');
  const aimDir = _v2.set(0, 0, -1).applyEuler(_euler).normalize();
  const minAimT = Math.max(0.7, (ox - camera.position.x) * aimDir.x + (oy - camera.position.y) * aimDir.y + (oz - camera.position.z) * aimDir.z + 0.35);
  const wT = physics.raycastWorld(camera.position.x, camera.position.y, camera.position.z, aimDir.x, aimDir.y, aimDir.z, w.range, null, true, false);
  const aimT = wT >= minAimT ? wT : w.range;
  const ax = camera.position.x + aimDir.x * aimT, ay = camera.position.y + aimDir.y * aimT, az = camera.position.z + aimDir.z * aimT;
  const bdx = ax - ox, bdy = ay - oy, bdz = az - oz;
  const blen = Math.hypot(bdx, bdy, bdz) || 1;
  const baseX = bdx / blen, baseY = bdy / blen, baseZ = bdz / blen;

  const scoped = aiming || aimToggle || gamepad.aiming;
  const stanceMult = player.stance === 'prone' ? 0.45 : player.stance === 'crouch' ? 0.68 : 1;
  const compMult = player.hasComp ? 0.68 : 1;
  const spread = w.spread * (scoped ? (w.kind === 'sniper' ? 0.01 : player.hasScope ? 0.22 : 0.38) : 1) * stanceMult * compMult;
  world.flashAt(ox + baseX * 0.7, oy, oz + baseZ * 0.7, w.kind === 'sniper' ? 9 : 5, 0.06);

  const pellets = w.pellets || 1;
  let anyHit = false, anyHS = false;
  const totals = new Map();
  for (let p = 0; p < pellets; p++) {
    const dx = baseX + between(-spread, spread), dy = baseY + between(-spread, spread), dz = baseZ + between(-spread, spread);
    const inv = 1 / Math.hypot(dx, dy, dz);
    const res = hitscan(ox, oy, oz, dx * inv, dy * inv, dz * inv, w.range, player);
    const end = new T.Vector3(ox + dx * inv * res.t, oy + dy * inv * res.t, oz + dz * inv * res.t);
    spawnTracer(new T.Vector3(ox, oy, oz), end, w.color, w.kind === 'sniper' ? 0.18 : 0.085);
    if (p === 0 && multiplayer) net.sendShoot(ox, oy, oz, end.x, end.y, end.z, weaponIndex);
    if (res.entity) {
      anyHit = true;
      const hs = res.hitY - res.entity.pos.y > (res.entity.stance === 'crouch' ? 1.25 : 1.72);
      if (hs) anyHS = true;
      const dmg = w.damage * (hs ? 1.7 : 1);
      const prev = totals.get(res.entity) || { dmg: 0, hs: false, x: end.x, y: res.hitY, z: end.z };
      prev.dmg += dmg; prev.hs = prev.hs || hs; totals.set(res.entity, prev);
      spawnSparks(end, '#ffac78', pellets > 1 ? 2 : 4);
    } else if (res.vehicle) {
      damageVehicle(res.vehicle, w.damage * 0.9, player);
      spawnSparks(end, '#ffe0a3', 3);
    } else if (res.hit) {
      spawnDust(end, '#d8ccb2', 0.22, 0.35, 0.35);
    }
  }
  if (anyHit) {
    shotsHit++;
    if (anyHS) { headshots++; sound.event('headshot'); hitKind = 'crit'; } else { sound.event('hit'); hitKind = 'hit'; }
    hitFlash = 0.18;
    for (const [target, info] of totals) {
      spawnDmgNum(info.x, info.y + 0.3, info.z, Math.round(info.dmg) + (info.hs ? '★' : ''), info.hs ? 'crit' : '');
      applyDamage(target, info.dmg, player, false, w.short + (info.hs ? '★' : ''), info.hs);
    }
  }
  const recoilMult = stanceMult * (player.hasComp ? 0.68 : 1);
  if (w.kind !== 'grenade' && w.kind !== 'smoke') {
    spawnShellCasing({ x: ox, y: oy - 0.12, z: oz }, { x: Math.cos(yaw), z: -Math.sin(yaw) });
  }
  kickPitch = Math.min(0.09, kickPitch + w.recoil * 0.85 * (player.hasComp ? 0.68 : 1));
  pitch = Math.min(1.05, pitch + w.recoil * recoilMult);
  screenShake = Math.max(screenShake, w.kind === 'sniper' ? 0.16 : w.kind === 'shotgun' ? 0.14 : 0.03);
}

// Throwables (Frag & Smoke Grenades)
function spawnGrenadeMesh(kind, pos, vel, owner) {
  const root = new T.Group(); dynamic.add(root);
  world.mesh(world.geos.sphere, kind === 'smoke' ? '#b8cbc6' : '#586e5d', 0, 0, 0, 0.16, 0.19, 0.16, root, false, true);
  world.box(kind === 'smoke' ? '#5be3d0' : '#ff9652', 0, 0.16, 0, 0.1, 0.07, 0.12, root, false, false);
  root.position.copy(pos);
  const warn = kind === 'frag' ? new T.Mesh(world.geos.ring, new T.MeshBasicMaterial({ color: '#ff4a2e', side: T.DoubleSide, transparent: true, opacity: 0.5, depthWrite: false })) : null;
  if (warn) { warn.rotation.x = -Math.PI / 2; warn.visible = false; dynamic.add(warn); }
  grenades.push({ kind, mesh: root, warn, pos, velocity: vel, fuse: kind === 'smoke' ? 1.8 : 2.8, beepAt: 1.2, resting: false, owner, bounceDelay: 0 });
}
function throwThrowable(kind) {
  if (state !== 'playing' || !player.alive || drivenVehicle || player.airState !== 'ground' || shootCooldown > 0) return;
  const idx = kind === 'smoke' ? 6 : 5;
  if (weapons[idx].ammo <= 0) { toast(`No ${kind} grenades left.`, 1.8); return; }
  weapons[idx].ammo--; shootCooldown = 0.85; sound.event('throw');
  _euler.set(clamp(pitch, -0.8, 0.8), yaw, 0, 'YXZ');
  const dir = new T.Vector3(0, 0, -1).applyEuler(_euler); dir.y += 0.3; dir.normalize();
  const pos = new T.Vector3(player.pos.x, player.pos.y + (player.stance === 'crouch' ? 1.1 : 1.5), player.pos.z);
  const vel = dir.multiplyScalar(16).add(new T.Vector3(0, 3, 0));
  spawnGrenadeMesh(kind, pos, vel, player);
  if (multiplayer) net.sendGrenade(kind, pos.x, pos.y, pos.z, vel.x, vel.y, vel.z);
  updateHUD();
}
function detonateGrenade(g) {
  dynamic.remove(g.mesh); if (g.warn) { dynamic.remove(g.warn); g.warn.material.dispose(); }
  const c = g.pos;
  if (g.kind === 'smoke') {
    sound.event('smoke', c, player.pos, yaw);
    const grp = new T.Group(); grp.position.set(c.x, Math.max(0, c.y), c.z);
    for (let i = 0; i < 6; i++) {
      const m = new T.Mesh(world.geos.sphere, new T.MeshBasicMaterial({ color: '#cfd8d4', transparent: true, opacity: 0.78, depthWrite: false }));
      m.position.set(between(-2.4, 2.4), 1.3 + between(0, 1.5), between(-2.4, 2.4));
      m.scale.setScalar(between(2.3, 3.6)); grp.add(m);
    }
    dynamic.add(grp);
    physics.smokes.push({ mesh: grp, pos: c.clone(), radius: 5.5, life: 16 });
    return;
  }
  sound.event('blast', c, player.pos, yaw);
  spawnBlast(c, 10.5);
  screenShake = Math.max(screenShake, Math.max(0, 1 - c.distanceTo(player.pos) / 36) * 0.6);
  for (const v of vehicles) if (!v.destroyed && dist2D(v.pos.x, v.pos.z, c.x, c.z) < 10.5) damageVehicle(v, 190 * (1 - dist2D(v.pos.x, v.pos.z, c.x, c.z) / 10.5), g.owner);
  const targets = [player, ...bots];
  for (const e of targets) {
    if (!e.alive || e.airState !== 'ground') continue;
    const d = Math.hypot(e.pos.x - c.x, e.pos.y + 1 - c.y, e.pos.z - c.z);
    if (d < 10.5 && physics.rayClearXYZ(c.x, c.y, c.z, e.pos.x, e.pos.y + 1.1, e.pos.z)) {
      const dmg = 135 * Math.pow(1 - d / 10.5, 1.1);
      if (g.owner && g.owner.isPlayer && !e.isPlayer) spawnDmgNum(e.pos.x, e.pos.y + 2.2, e.pos.z, Math.round(dmg), 'crit');
      applyDamage(e, dmg, g.owner, false, 'FRAG');
    }
  }
}

// Actions: reload, heals, boosts, stance, vehicle
function startReload() {
  if (state !== 'playing' || drivenVehicle || player.airState !== 'ground' || reloadRemaining > 0) return;
  const w = weapons[weaponIndex]; if (w.kind === 'grenade' || w.kind === 'smoke' || w.ammo >= w.size || w.reserve <= 0) return;
  useRemaining = 0; useKind = null; reloadRemaining = w.reload; sound.event('reload');
}
function startItem(kind) {
  if (state !== 'playing' || drivenVehicle || player.airState !== 'ground' || useRemaining > 0) return;
  if (kind === 'med' && (player.medkits < 1 || player.hp >= player.maxHp)) { toast(player.hp >= player.maxHp ? 'Health full' : 'No First Aid Kits', 1.5); return; }
  if (kind === 'band' && (player.bandages < 1 || player.hp >= player.maxHp)) { toast(player.hp >= player.maxHp ? 'Health full' : 'No Bandages', 1.5); return; }
  if (kind === 'drink' && player.drinks < 1) { toast('No Energy Drinks', 1.5); return; }
  if (kind === 'pain' && player.painkillers < 1) { toast('No Painkillers', 1.5); return; }
  reloadRemaining = 0; useKind = kind;
  useTotal = useRemaining = kind === 'med' ? 3.2 : kind === 'pain' ? 3.0 : kind === 'drink' ? 2.0 : 1.8;
  sound.event(kind === 'drink' ? 'drink' : 'reload');
}
function switchWeapon(idx) {
  if (state !== 'playing' || drivenVehicle || player.airState !== 'ground' || idx < 0 || idx >= weapons.length || idx === weaponIndex) return;
  weaponIndex = idx; reloadRemaining = useRemaining = 0; useKind = null; shootCooldown = Math.max(shootCooldown, 0.18);
  applyWeaponVisual(player.model, idx); sound.event('ready'); updateHUD();
}
function useVehicle() {
  if (state !== 'playing' || !player.alive || player.airState !== 'ground') return;
  if (drivenVehicle) {
    if (Math.abs(drivenVehicle.speed) > 2) { toast('Brake to exit [SPACE]', 1.6); return; }
    const v = drivenVehicle;
    const exit = new T.Vector3(v.pos.x + v.cos * -2.2, 0.05, v.pos.z - v.sin * -2.2);
    if (multiplayer) net.sendVehicle('exit', v);
    v.speed = 0; v.steer = 0; v.boosting = false; drivenVehicle = null;
    player.pos.copy(physics.free(exit.x, exit.z, 0.45, 0) ? exit : new T.Vector3(v.pos.x, 0.05, v.pos.z + 3.2));
    player.model.gun.visible = true; player.model.left.rotation.x = player.model.right.rotation.x = 0;
    applyWeaponVisual(player.model, weaponIndex); sound.event('ready'); cameraBoom = 6.5;
  } else {
    let best = null, bd = 4.2;
    for (const v of vehicles) {
      if (v.destroyed || v.npcDriver || v.remoteDriverId) continue;
      const d = dist2D(player.pos.x, player.pos.z, v.pos.x, v.pos.z);
      if (d < bd) { bd = d; best = v; }
    }
    if (!best) { toast('Walk close to a jeep or pickup, then press F', 1.8); return; }
    drivenVehicle = best; player.stance = 'stand'; crouchToggled = false; leanDir = 0;
    reloadRemaining = useRemaining = 0; useKind = null; yaw = best.angle; pitch = -0.2; cameraBoom = 9.5;
    if (multiplayer) net.sendVehicle('enter', best);
    sound.event('ready'); toast('DRIVING / SHIFT boost · SPACE brake · F horn/exit', 2.8);
  }
}
function seatInVehicle(e, v) {
  e.pos.set(v.pos.x + v.cos * -0.48 + v.sin * -0.1, v.pos.y + 0.48, v.pos.z - v.sin * -0.48 + v.cos * -0.1);
  e.vy = 0; e.grounded = true; e.speed = 0; e.model.root.position.copy(e.pos); e.model.root.rotation.set(0, v.angle, 0);
  e.model.left.rotation.x = e.model.right.rotation.x = -1.22; e.model.gun.visible = false;
}

// Camera (TPP / FPP + Lean + Stance height + Shake!)
function updateCamera(immediate, dt) {
  if (!player) return;
  screenShake = Math.max(0, screenShake - dt * 1.6);
  kickPitch = Math.max(0, kickPitch - dt * 0.32);
  const sx = screenShake > 0 ? (Math.random() - 0.5) * screenShake * 0.3 : 0;
  const sy = screenShake > 0 ? (Math.random() - 0.5) * screenShake * 0.25 : 0;

  if (drivenVehicle) {
    const v = drivenVehicle;
    const tFov = settings.fov + 8 + Math.abs(v.speed) * 0.16 + (v.boosting ? 7 : 0);
    camera.fov = lerp(camera.fov, tFov, immediate ? 1 : 1 - Math.exp(-dt * 10));
    camera.updateProjectionMatrix();
    camera.rotation.set(clamp(pitch, -1.1, 0.32), yaw, 0, 'YXZ');
    const dir = _v0.set(0, 0, -1).applyEuler(camera.rotation);
    const len = clamp(cameraDistance + 3, 6, 17);
    const allowed = Math.max(0.4, physics.raycastWorld(v.pos.x, 2.2, v.pos.z, -dir.x, -dir.y, -dir.z, len, v, true, false) - 0.3);
    cameraBoom = immediate ? allowed : lerp(cameraBoom, allowed, 1 - Math.exp(-dt * 10));
    camera.position.set(v.pos.x - dir.x * cameraBoom + sx, Math.max(0.3, 2.2 - dir.y * cameraBoom + sy), v.pos.z - dir.z * cameraBoom);
    player.model.root.visible = player.alive;
    dom.scope.hidden = true; return;
  }

  const aboard = player.airState === 'plane', airborne = player.airState !== 'ground';
  const aimingNow = !airborne && weapons[weaponIndex].kind !== 'grenade' && weapons[weaponIndex].kind !== 'smoke' && (aiming || aimToggle || gamepad.aiming);
  const scoped = aimingNow && (weapons[weaponIndex].kind === 'sniper' || (player.hasScope && weapons[weaponIndex].kind === 'rifle'));
  const targetFov = aboard ? 78 : player.airState === 'fall' ? 90 : airborne ? 77 : scoped ? (weapons[weaponIndex].kind === 'sniper' ? 19 : 28) : aimingNow ? 48 : settings.fov + (player.speed > 6.8 ? 5 : 0);
  camera.fov = lerp(camera.fov, targetFov, immediate ? 1 : 1 - Math.exp(-dt * 12));
  camera.updateProjectionMatrix();

  const targetEye = player.stance === 'prone' ? 0.58 : player.stance === 'crouch' ? 1.16 : 1.68;
  camEyeCur = immediate ? targetEye : lerp(camEyeCur, targetEye, 1 - Math.exp(-dt * 13));
  const right = _v1.set(1, 0, 0).applyAxisAngle(up, yaw);

  // Safe peek/lean raycast from un-leaned torso center so camera never clips inside walls!
  const isFpp = !airborne && (fppMode || scoped);
  const leanAmt = player.stance === 'prone' ? 0.35 : player.stance === 'crouch' ? 0.52 : 0.62;
  const desiredCamLean = airborne ? 0 : leanDir * leanAmt;
  let safeLean = desiredCamLean;
  if (!aboard && !airborne && Math.abs(desiredCamLean) > 0.02) {
    const ld = Math.sign(desiredCamLean);
    const maxL = Math.max(0, physics.raycastWorld(player.pos.x, player.pos.y + camEyeCur, player.pos.z, right.x * ld, 0, right.z * ld, Math.abs(desiredCamLean) + 0.24, null, true, false) - 0.24);
    safeLean = ld * Math.min(Math.abs(desiredCamLean), maxL);
  }
  camLeanCur = immediate ? safeLean : lerp(camLeanCur, safeLean, 1 - Math.exp(-dt * 14));

  camera.rotation.set(clamp(pitch + kickPitch, -1.3, 1.05), yaw, -camLeanCur * (isFpp ? 0.22 : 0.14), 'YXZ');
  const dir = _v0.set(0, 0, -1).applyEuler(camera.rotation);

  const px = (aboard ? aircraft.position.x : player.pos.x) + right.x * camLeanCur;
  const py = aboard ? aircraft.position.y : player.pos.y + camEyeCur;
  const pz = (aboard ? aircraft.position.z : player.pos.z) + right.z * camLeanCur;

  if (isFpp) {
    cameraBoom = 0.08;
    const fppWall = physics.raycastWorld(px, py, pz, dir.x, dir.y, dir.z, 0.22, null, true, false);
    const fppDist = Math.min(0.08, Math.max(0.0, fppWall - 0.14));
    camera.position.set(px + dir.x * fppDist + sx, Math.max(0.2, py + dir.y * fppDist + sy), pz + dir.z * fppDist);
    player.model.root.visible = false;
  } else {
    const len = aboard ? 24 : airborne ? Math.max(11, cameraDistance) : aimingNow ? 2.9 : cameraDistance;
    const baseSide = aboard ? 2 : airborne ? 0.8 : leanDir < 0 ? -0.45 : leanDir > 0 ? 0.92 : 0.65;
    let side = baseSide;
    if (!aboard && !airborne && Math.abs(baseSide) > 0.02) {
      const sd = Math.sign(baseSide);
      const maxS = Math.max(0, physics.raycastWorld(px, py, pz, right.x * sd, 0, right.z * sd, Math.abs(baseSide) + 0.22, null, true, false) - 0.22);
      side = sd * Math.min(Math.abs(baseSide), maxS);
    }
    const ox = -dir.x * len + right.x * side, oy = -dir.y * len, oz = -dir.z * len + right.z * side;
    const fl = Math.hypot(ox, oy, oz) || 1;
    const allowed = Math.max(0.25, physics.raycastWorld(px, py, pz, ox / fl, oy / fl, oz / fl, fl + 0.2, null, true, false) - 0.25);
    cameraBoom = immediate ? allowed : lerp(cameraBoom, allowed, 1 - Math.exp(-dt * 12));
    camera.position.set(px + (ox / fl) * cameraBoom + sx, Math.max(0.2, py + (oy / fl) * cameraBoom + sy), pz + (oz / fl) * cameraBoom);
    player.model.root.visible = player.alive && !aboard && cameraBoom > 0.95;
  }
  dom.scope.hidden = !scoped;
  if (scoped) {
    const rt = physics.raycastWorld(camera.position.x, camera.position.y, camera.position.z, dir.x, dir.y, dir.z, 360, null, true, false);
    hud.setText(dom.scopeRange, Math.round(rt) + ' m');
  }
}

// Simulation tick
function moveEntity(e, dx, dz, dt) {
  const ox = e.pos.x, oz = e.pos.z, nx = ox + dx * dt, nz = oz + dz * dt;
  if (physics.free(nx, e.pos.z, BODY_RADIUS, e.pos.y)) e.pos.x = nx;
  if (physics.free(e.pos.x, nz, BODY_RADIUS, e.pos.y)) e.pos.z = nz;
  const moved = Math.hypot(e.pos.x - ox, e.pos.z - oz);
  if (e.isPlayer && !insertion) distanceTraveled += moved;
  e.speed = moved / Math.max(dt, 0.001);
  e.model.root.position.copy(e.pos);
}
function bodyPhysics(e, dt) {
  const floor = physics.surfaceBelow(e.pos.x, e.pos.z, e.pos.y + 0.08);
  e.vy -= 20 * dt; let ny = e.pos.y + e.vy * dt;
  if (ny <= floor && e.vy <= 0) { e.pos.y = floor; e.vy = 0; e.grounded = true; } else { e.pos.y = ny; e.grounded = false; }
}
function animateEntity(e, dt) {
  e.model.root.position.copy(e.pos);
  // Smooth stance blending (stand=0, crouch=0.35, prone=0.92)
  const targetDrop = e.stance === 'prone' ? 0.92 : e.stance === 'crouch' ? 0.35 : 0;
  e.stanceBlend = lerp(e.stanceBlend || 0, targetDrop, 1 - Math.exp(-dt * 12));
  const drop = -e.stanceBlend;
  e.landSquash = Math.max(0, (e.landSquash || 0) - dt * 4.5);
  e.hitFlinch = Math.max(0, (e.hitFlinch || 0) - dt * 6);
  const sq = e.landSquash * 0.22;

  const moving = e.speed > 0.25;
  const sprinting = e.speed > 6.6 && e.stance === 'stand';
  e.walk += e.speed * dt * (sprinting ? 1.95 : 1.7);
  const stride = moving ? Math.sin(e.walk) : 0;
  const breath = Math.sin(aiTime * 2.1 + e.avoid) * 0.014;
  const reloading = e.isPlayer && reloadRemaining > 0;

  if (e.airState === 'fall') {
    // Skydiving belly-down arch pose with wide spread limbs & slight wind flutter
    const flutter = Math.sin(aiTime * 18 + e.avoid) * 0.08;
    e.model.left.rotation.x = 0.85 + flutter; e.model.left.rotation.z = -0.35;
    e.model.right.rotation.x = 0.85 - flutter; e.model.right.rotation.z = 0.35;
    e.model.armL.rotation.x = -1.35 + flutter; e.model.armL.rotation.z = -0.95;
    e.model.armR.rotation.x = -1.35 - flutter; e.model.armR.rotation.z = 0.95;
    e.model.torso.rotation.x = 0.12;
  } else if (e.airState === 'chute') {
    // Parachute harness hang with gentle swinging legs & arms up on risers
    const swg = Math.sin(aiTime * 3.1 + e.avoid) * 0.18;
    e.model.left.rotation.x = 0.22 + swg; e.model.left.rotation.z = 0;
    e.model.right.rotation.x = 0.22 - swg; e.model.right.rotation.z = 0;
    e.model.armL.rotation.x = -2.35; e.model.armL.rotation.z = -0.25;
    e.model.armR.rotation.x = -2.35; e.model.armR.rotation.z = 0.25;
    e.model.torso.rotation.x = 0;
  } else {
    const legAmp = e.stance === 'prone' ? 0.35 : sprinting ? 0.72 : 0.48;
    e.model.left.rotation.x = e.stance === 'prone' ? -1.4 + stride * legAmp : !e.grounded ? 0.48 : stride * legAmp;
    e.model.right.rotation.x = e.stance === 'prone' ? -1.4 - stride * legAmp : !e.grounded ? -0.22 : -stride * legAmp;
    e.model.left.rotation.z = e.model.right.rotation.z = 0;
    // Expressive arms: swing when sprinting, hold magazine when reloading, brace weapon otherwise
    if (reloading) {
      e.model.armL.rotation.x = -1.05; e.model.armL.rotation.z = 0.45;
      e.model.armR.rotation.x = -0.78; e.model.armR.rotation.z = 0;
    } else if (sprinting) {
      e.model.armL.rotation.x = -0.35 - stride * 0.4; e.model.armL.rotation.z = 0;
      e.model.armR.rotation.x = -0.85 + stride * 0.25; e.model.armR.rotation.z = 0;
    } else {
      e.model.armL.rotation.x = -0.45 - stride * 0.14; e.model.armL.rotation.z = 0;
      e.model.armR.rotation.x = -0.65 + stride * 0.08; e.model.armR.rotation.z = 0;
    }
    e.model.torso.rotation.x = (sprinting ? -0.18 : 0) + e.hitFlinch * 0.18;
  }

  e.model.torso.position.y = 1.22 + drop * 0.68 - sq + breath * 0.6;
  e.model.head.position.y = 1.95 + drop - sq + breath;
  e.model.helmet.position.y = 2.13 + drop - sq + breath;
  e.model.visor.position.y = 1.98 + drop - sq + breath;
  if (e.model.belt) e.model.belt.position.y = 1.66 + drop * 0.72 - sq;
  if (e.model.vest) e.model.vest.position.y = 1.3 + drop * 0.68 - sq + breath * 0.6;
  if (e.model.pack) e.model.pack.position.y = 1.26 + drop * 0.68 - sq + breath * 0.5;
  const bob = moving ? Math.sin(e.walk * 2) * (sprinting ? 0.042 : 0.025) : breath;
  e.model.gun.position.y = 1.35 + drop - sq + bob - (reloading ? 0.26 : 0);
  e.model.gun.position.z = -0.54 + e.gunKick * 0.12 + (sprinting ? 0.08 : 0);
  e.model.gun.rotation.x = reloading ? 0.55 : e.hitFlinch * -0.14;
  e.model.gun.rotation.z = reloading ? 0.42 : sprinting ? 0.36 : 0;
  e.model.root.rotation.z = (e.lean || 0) * -0.22 + (e.airState === 'chute' ? clamp(-e.dropVelocity.x * 0.032, -0.35, 0.35) : e.airState === 'fall' ? clamp(-e.dropVelocity.x * 0.04, -0.45, 0.45) : e.hitFlinch * 0.09);

  if (e.muzzleLife > 0) { e.muzzleLife -= dt; e.model.muzzle.visible = e.muzzleLife > 0; }
  if (e.gunKick > 0) e.gunKick = Math.max(0, e.gunKick - dt * 7);
  const farSkip = !e.isPlayer && player && dist2D(e.pos.x, e.pos.z, player.pos.x, player.pos.z) > activeProfile.botLodDist;
  const showBar = !farSkip && !e.isPlayer && e.alive && (e.barTime > 0 || (e.isRemote && e.team === player.team));
  e.model.bar.visible = showBar;
  if (showBar) { e.model.bar.position.set(e.pos.x, e.pos.y + 2.65 + drop, e.pos.z); e.model.bar.quaternion.copy(camera.quaternion); e.model.hpbar.scale.x = 1.12 * Math.max(0, e.hp / e.maxHp); }
}
function descendEntity(e, dt, ix, iz) {
  let g = physics.surfaceBelow(e.pos.x, e.pos.z, e.pos.y + 0.04);
  if (e.airState === 'fall' && e.pos.y - g < 36) { e.airState = 'chute'; e.chute.visible = true; sound.event('chute', e.isPlayer ? null : e.pos, player.pos, yaw); if (e.isPlayer) screenShake = Math.max(screenShake, 0.28); }
  const pc = e.airState === 'chute';
  e.vy = pc ? Math.min(-5.2, e.vy + dt * 30) : Math.max(-28, e.vy - dt * 18);
  const spd = pc ? 12.5 : 9.5;
  e.dropVelocity.x += (ix * spd - e.dropVelocity.x) * (1 - Math.exp(-dt * 3));
  e.dropVelocity.z += (iz * spd - e.dropVelocity.z) * (1 - Math.exp(-dt * 3));
  moveEntity(e, e.dropVelocity.x, e.dropVelocity.z, dt);
  g = physics.surfaceBelow(e.pos.x, e.pos.z, e.pos.y + 0.04);
  if (e.pos.y + e.vy * dt <= g) {
    e.pos.y = g; e.vy = 0; e.grounded = true; e.airState = 'ground'; e.chute.visible = false;
    e.model.root.rotation.x = 0; e.model.root.rotation.z = 0; e.landSquash = 1.0;
    if (e.isPlayer) { insertion = false; combatStarted = true; screenShake = 0.28; spawnDust(e.pos, '#cbbda0', 0.85, 0.6, 0.65); sound.event('land'); toast('LANDED! Loot up [F/Auto], watch the white ring!', 3); }
    else if (e.brain) { e.brain.landed = aiTime; }
  } else {
    e.pos.y += e.vy * dt; e.grounded = false;
    e.model.root.rotation.x = pc ? -0.06 + Math.sin(aiTime * 2.2 + e.avoid) * 0.05 : -1.18;
    if (e.chute) {
      e.chute.position.copy(e.pos);
      e.chute.rotation.y = e.model.root.rotation.y;
      e.chute.rotation.z = clamp(-e.dropVelocity.x * 0.036, -0.35, 0.35) + Math.sin(aiTime * 2.4 + e.avoid) * 0.05;
      e.chute.visible = pc;
    }
  }
  animateEntity(e, dt);
}

function pickupLootItem(l) {
  if (!l || !l.active || !player || !player.alive) return false;
  const meta = LOOT_META[l.type];
  if (meta && meta.w > 0 && computeCarryWeight(player, weapons) + meta.w > backpackCap(player.bagLv)) {
    toast('Backpack full! Find a Lv.2/3 bag or use supplies.', 1.8);
    return false;
  }
  let took = false;
  if (l.type === 'ammo') { for (let i = 0; i < 5; i++) weapons[i].reserve = Math.min(weapons[i].startReserve * 2, weapons[i].reserve + weapons[i].pickup); took = true; toast('+Ammo for all guns', 1.3); }
  else if (l.type === 'medkit' && player.medkits < 8) { player.medkits++; took = true; toast('+1 First Aid Kit [H]', 1.3); }
  else if (l.type === 'bandage' && player.bandages < 15) { player.bandages++; took = true; toast('+1 Bandage [B]', 1.3); }
  else if (l.type === 'drink' && player.drinks < 8) { player.drinks++; took = true; toast('+1 Energy Drink [J]', 1.3); }
  else if (l.type === 'painkiller' && player.painkillers < 6) { player.painkillers++; took = true; toast('+1 Painkiller [K]', 1.3); }
  else if (l.type === 'frag' && weapons[5].ammo < 8) { weapons[5].ammo++; took = true; toast('+1 Frag Grenade [G]', 1.3); }
  else if (l.type === 'smoke' && weapons[6].ammo < 6) { weapons[6].ammo++; took = true; toast('+1 Smoke Grenade [T]', 1.3); }
  else if (l.type === 'vest2' && (player.vestLv < 2 || player.shield < 70)) { player.vestLv = Math.max(player.vestLv, 2); player.shield = Math.max(player.shield, 75); applyGearVisual(world, player.model, player.vestLv, player.helmetLv); took = true; toast('Equipped Lv.2 Armor Vest', 1.5); }
  else if (l.type === 'vest3' && (player.vestLv < 3 || player.shield < 100)) { player.vestLv = 3; player.shield = 100; applyGearVisual(world, player.model, player.vestLv, player.helmetLv); took = true; toast('Equipped Lv.3 Heavy Vest!', 1.8); }
  else if (l.type === 'helmet2' && player.helmetLv < 2) { player.helmetLv = 2; applyGearVisual(world, player.model, player.vestLv, player.helmetLv); took = true; toast('Equipped Lv.2 Helmet', 1.5); }
  else if (l.type === 'helmet3' && player.helmetLv < 3) { player.helmetLv = 3; applyGearVisual(world, player.model, player.vestLv, player.helmetLv); took = true; toast('Equipped Lv.3 Helmet!', 1.8); }
  else if (l.type === 'bag2' && player.bagLv < 2) { player.bagLv = 2; took = true; toast('Equipped Lv.2 Backpack (200 cap)', 1.6); }
  else if (l.type === 'bag3' && player.bagLv < 3) { player.bagLv = 3; took = true; toast('Equipped Lv.3 Backpack (280 cap)!', 1.8); }
  else if (l.type === 'comp' && !player.hasComp) { player.hasComp = true; took = true; toast('Attached Compensator (−32% recoil)', 1.8); }
  else if (l.type === 'extmag' && !player.hasExtMag) {
    player.hasExtMag = true;
    for (let i = 0; i < 5; i++) {
      weapons[i].size = effectiveMagSize(WEAPON_DEFS[i], true);
      const add = Math.min(weapons[i].size - weapons[i].ammo, weapons[i].reserve);
      if (add > 0) { weapons[i].ammo += add; weapons[i].reserve -= add; }
    }
    took = true; toast('Attached Extended Mag (+35% mag)!', 1.8);
  }
  else if (l.type === 'scope4' && !player.hasScope) { player.hasScope = true; took = true; toast('Equipped 4× Tactical Scope on rifles!', 1.8); }
  if (took) {
    l.active = false; l.root.visible = l.halo.visible = false;
    sound.event('pickup');
    if (multiplayer) net.sendLootTake(l.id);
    hud.lastNearKey = '';
  }
  return took;
}

function handleQuickAction(act) {
  if (act === 'pause') { if (state === 'playing') pauseGame(); else if (state === 'paused') resumeGame(); return; }
  if (state !== 'playing') return;
  if (act === 'map') { dom.bigMapOverlay.hidden = !dom.bigMapOverlay.hidden; if (!dom.bigMapOverlay.hidden) { releaseLock(); hud.resetMapView(); } else tryLock(); updateTouchVisibility(); }
  else if (act === 'inv') { dom.invOverlay.hidden = !dom.invOverlay.hidden; if (!dom.invOverlay.hidden) releaseLock(); else tryLock(); updateTouchVisibility(); }
  else if (act === 'cam') { fppMode = !fppMode; toast(`Camera: ${fppMode ? 'First Person (FPP)' : 'Third Person (TPP)'}`, 1.2); }
  else if (act === 'ads') { aimToggle = !aimToggle; }
  else if (act === 'reload') startReload();
  else if (act === 'heal') startItem(player.medkits > 0 ? 'med' : player.bandages > 0 ? 'band' : player.drinks > 0 ? 'drink' : 'pain');
  else if (act === 'frag') throwThrowable('frag');
  else if (act === 'smoke') throwThrowable('smoke');
  else if (act === 'use') { if (drivenVehicle) { sound.event('horn', drivenVehicle.pos, player.pos, yaw); if (Math.abs(drivenVehicle.speed) < 2) useVehicle(); } else useVehicle(); }
  else if (act === 'crouch' && !drivenVehicle) { crouchToggled = false; player.stance = player.stance === 'crouch' ? 'stand' : 'crouch'; }
  else if (act === 'prone' && !drivenVehicle) { player.stance = player.stance === 'prone' ? 'stand' : 'prone'; crouchToggled = player.stance === 'prone'; }
  else if (act === 'leanL') { leanDir = leanDir === -1 ? 0 : -1; updateTouchLeanUI(); }
  else if (act === 'leanR') { leanDir = leanDir === 1 ? 0 : 1; updateTouchLeanUI(); }
  else if (act === 'nextW') switchWeapon((weaponIndex + 1) % weapons.length);
  else if (act === 'jump') {
    if (insertion) dom.dropBtn.click();
    else if (!drivenVehicle && player.grounded) { player.stance = 'stand'; crouchToggled = false; player.vy = 7.8; player.grounded = false; sound.event('jump'); }
  }
}

function simulation(dt) {
  aiTime += dt;
  world.updateAtmosphere(dt, aiTime, player.pos, settings.clouds, settings.particles);

  // Plane flight + spinning propellers + banking turbulence + contrail ribbons
  if (aircraft.visible) {
    flightTime += dt; aircraft.position.z = 295 - flightTime * 19;
    aircraft.position.y = 86 + Math.sin(flightTime * 0.9) * 0.55;
    aircraft.rotation.z = Math.sin(flightTime * 0.65) * 0.045;
    aircraft.rotation.x = Math.cos(flightTime * 0.8) * 0.015;
    for (let i = 0; i < planeProps.length; i++) planeProps[i].rotation.z += dt * 44;
    if (player.airState === 'plane') { player.pos.copy(aircraft.position); player.pos.y -= 1.8; if (flightTime >= 30) { player.airState = 'fall'; player.model.root.visible = true; sound.event('jump'); } }
    for (const b of bots) { if (b.airState === 'plane') { b.pos.copy(aircraft.position); b.pos.y -= 1.8; if (flightTime >= b.jumpAt) { b.airState = 'fall'; b.model.root.visible = true; } } }
    if (flightTime > 46) aircraft.visible = false;
  }
  const blinkOn = Math.sin(aiTime * 10) > 0.65;
  for (let i = 0; i < planeStrobes.length; i++) planeStrobes[i].visible = blinkOn;
  contrailTimer -= dt;
  if (contrailTimer <= 0 && (aircraft.visible || cargoPlane.visible)) {
    contrailTimer = activeProfile.key === 'low' ? 0.25 : 0.1;
    if (aircraft.visible) {
      spawnDust(new T.Vector3(aircraft.position.x - 13.0, aircraft.position.y + 0.5, aircraft.position.z + 1.5), '#eef2f0', 0.62, 0.05, 1.4);
      spawnDust(new T.Vector3(aircraft.position.x + 13.0, aircraft.position.y + 0.5, aircraft.position.z + 1.5), '#eef2f0', 0.62, 0.05, 1.4);
    }
    if (cargoPlane.visible) {
      spawnDust(new T.Vector3(cargoPlane.position.x - 9.2, cargoPlane.position.y + 0.2, cargoPlane.position.z + 1.2), '#d8ebe8', 0.5, 0.05, 1.2);
      spawnDust(new T.Vector3(cargoPlane.position.x + 9.2, cargoPlane.position.y + 0.2, cargoPlane.position.z + 1.2), '#d8ebe8', 0.5, 0.05, 1.2);
    }
  }
  if (dom.windLines && dom.windLines.classList) dom.windLines.classList.toggle('active', insertion && player.airState === 'fall');

  // Movement input (Keyboard + Touch thumbstick + Gamepad!)
  const gpActive = gamepad.poll(dt, settings.gamepadEnabled !== false, handleQuickAction);
  if (gpActive && (gamepad.lookX || gamepad.lookY)) {
    const scoped = aiming || aimToggle;
    const mult = scoped ? (weapons[weaponIndex].kind === 'sniper' || player.hasScope ? settings.scopeMult : settings.adsMult) : 1;
    yaw -= gamepad.lookX * 0.012 * settings.sensitivity * mult;
    pitch = clamp(pitch - gamepad.lookY * 0.010 * settings.sensitivity * mult * (settings.invertY ? -1 : 1), -1.3, 1.05);
  }
  let rx = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + touchCtrl.moveX + gamepad.moveX;
  let fz = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) + touchCtrl.moveY + gamepad.moveY;
  const mag = Math.hypot(rx, fz), norm = Math.max(1, mag); rx /= norm; fz /= norm;
  const mx = Math.cos(yaw) * rx - Math.sin(yaw) * fz;
  const mz = -Math.sin(yaw) * rx - Math.cos(yaw) * fz;
  const isFiring = firing || touchCtrl.firing || gamepad.firing;
  const isAiming = aiming || aimToggle || gamepad.aiming;

  if (!multiplayer) { elapsed += dt; zone = computeLocalZone(); applyZoneVisuals(); }

  if (insertion) {
    if (player.airState !== 'plane') descendEntity(player, dt, mx, mz);
  } else {
    // Player Boost passive regen
    if (player.boost > 0) {
      player.boost = Math.max(0, player.boost - dt * 1.4);
      if (player.hp < player.maxHp) player.hp = Math.min(player.maxHp, player.hp + dt * (player.boost > 60 ? 4.5 : 2.2));
    }

    if (drivenVehicle && player.alive) {
      const v = drivenVehicle;
      const braking = keys.has('Space');
      v.boosting = !braking && fz > 0.2 && (keys.has('ShiftLeft') || keys.has('ShiftRight')) && v.boost > 4;
      v.boost = clamp(v.boost + (v.boosting ? -34 : 13) * dt, 0, 100);
      const maxF = (v.pickup ? 24 : 22) * (v.boosting ? 1.38 : 1);
      if (braking) v.speed = Math.sign(v.speed) * Math.max(0, Math.abs(v.speed) - 22 * dt);
      else if (Math.abs(fz) > 0.05) v.speed += fz * (v.boosting ? 17 : 10) * dt;
      else v.speed = Math.sign(v.speed) * Math.max(0, Math.abs(v.speed) - (1.8 + 0.025 * v.speed * v.speed) * dt);
      v.speed = clamp(v.speed, -8, maxF);
      for (const bl of v.brakeLights) bl.material.color.set(braking || fz < -0.1 ? '#ff4422' : '#a84a2d');
      v.steer += (-rx * (0.48 / (1 + Math.abs(v.speed) * 0.02)) - v.steer) * (1 - Math.exp(-dt * 9));
      const na = v.angle + v.speed / 2.92 * Math.tan(v.steer) * dt;
      const nx = v.pos.x - Math.sin(na) * v.speed * dt, nz = v.pos.z - Math.cos(na) * v.speed * dt;
      if (physics.vehiclePoseClear(v, nx, nz, na)) {
        v.pos.set(nx, 0, nz); v.angle = na; v.cos = Math.cos(na); v.sin = Math.sin(na); v.travel += v.speed * dt;
        distanceTraveled += Math.abs(v.speed * dt);
        for (const b of bots) {
          if (b.alive && b.airState === 'ground' && dist2D(b.pos.x, b.pos.z, nx, nz) < 2.6 && Math.abs(v.speed) > 4 && aiTime > b.vehicleImpactUntil) {
            b.vehicleImpactUntil = aiTime + 0.7; applyDamage(b, Math.min(180, Math.abs(v.speed) * 9), player, false, 'ROADKILL');
            screenShake = Math.max(screenShake, 0.22);
          }
        }
      } else { if (Math.abs(v.speed) > 10) damageVehicle(v, Math.abs(v.speed) * 1.4); v.speed = 0; }
      v.root.position.copy(v.pos); v.root.rotation.y = v.angle;
      // Subtle realistic suspension pitch (accel/brake) and body roll (turns)
      const targetPitch = braking ? -0.055 : v.boosting ? 0.045 : fz * 0.024;
      const targetRoll = clamp(-v.steer * Math.abs(v.speed) * 0.0085, -0.08, 0.08);
      v.root.rotation.x = lerp(v.root.rotation.x || 0, targetPitch, 1 - Math.exp(-dt * 9));
      v.root.rotation.z = lerp(v.root.rotation.z || 0, targetRoll, 1 - Math.exp(-dt * 9));
      for (const w of v.wheels) { w.pivot.rotation.y = w.front ? v.steer : 0; w.roll.rotation.x = -v.travel / 0.52; }
      if (Math.abs(v.speed) > 9 && world.surfaceTypeAt(v.pos) === 'sand') {
        v.dustTimer -= dt;
        if (v.dustTimer <= 0) {
          v.dustTimer = activeProfile.key === 'low' ? 0.24 : 0.1;
          spawnDust(new T.Vector3(v.pos.x + Math.sin(v.angle) * 2.2, 0.25, v.pos.z + Math.cos(v.angle) * 2.2), '#cbbda0', 0.48, 0.65, 0.65);
        }
      }
      seatInVehicle(player, v);
      if (multiplayer && netStateTimer <= 0) net.sendVehicle('sync', v);
    } else if (player.alive) {
      if (settings.crouchMode === 'hold') player.stance = keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyC') ? 'crouch' : crouchToggled ? 'prone' : 'stand';
      const kLean = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
      if (kLean !== 0 || gamepad.lean !== 0) leanDir = kLean || gamepad.lean;
      else if (!touchCtrl.enabled) leanDir = 0;
      player.lean = leanDir;
      const sprint = player.stance === 'stand' && (keys.has('ShiftLeft') || keys.has('ShiftRight') || touchCtrl.sprint || gamepad.sprint) && player.stamina > 3 && mag > 0.1 && !isFiring && !isAiming && useRemaining <= 0;
      const boostSpd = player.boost > 60 ? 1.09 : 1;
      const spd = (useRemaining > 0 ? 1.9 : player.stance === 'prone' ? 2.1 : player.stance === 'crouch' ? 3.5 : sprint ? 8.8 : isAiming ? 3.2 : 5.7) * boostSpd;
      player.stamina = clamp(player.stamina + (sprint ? -22 : 19) * dt, 0, 100);
      const wg = player.grounded;
      moveEntity(player, mx * spd, mz * spd, dt); bodyPhysics(player, dt);
      if (player.grounded) {
        if (!wg) { sound.event('land'); spawnDust(player.pos, '#cbbda0', 0.45, 0.4, 0.4); }
        footDistance += player.speed * dt;
        if (footDistance > (player.stance === 'prone' ? 1.6 : player.stance === 'crouch' ? 2.5 : 2.1)) {
          footDistance = 0; sound.footstep(world.surfaceTypeAt(player.pos), player.stance);
          if (sprint) spawnDust(new T.Vector3(player.pos.x, 0.16, player.pos.z), '#d1c3a5', 0.3, 0.45, 0.45);
        }
      }
      player.model.root.rotation.y = isFiring || isAiming || leanDir !== 0 ? yaw : mag > 0.08 ? player.model.root.rotation.y + wrapAngle(Math.atan2(-mx, -mz) - player.model.root.rotation.y) * (1 - Math.exp(-dt * 14)) : player.model.root.rotation.y;
      animateEntity(player, dt);
    }

    // Timers
    shootCooldown = Math.max(0, shootCooldown - dt);
    damageFlash = Math.max(0, damageFlash - dt); healFlash = Math.max(0, healFlash - dt);
    hitFlash = Math.max(0, hitFlash - dt); damageArcLife = Math.max(0, damageArcLife - dt);
    if (reloadRemaining > 0) { reloadRemaining -= dt; if (reloadRemaining <= 0) { const w = weapons[weaponIndex]; const cnt = Math.min(w.size - w.ammo, w.reserve); w.ammo += cnt; w.reserve -= cnt; reloadRemaining = 0; sound.event('ready'); } }
    if (useRemaining > 0) {
      useRemaining -= dt;
      if (useRemaining <= 0) {
        if (useKind === 'med') { player.medkits--; player.hp = Math.min(player.maxHp, player.hp + 80); sound.event('heal'); healFlash = 0.45; }
        else if (useKind === 'band') { player.bandages--; player.hp = Math.min(player.maxHp, player.hp + 28); sound.event('heal'); healFlash = 0.25; }
        else if (useKind === 'drink') { player.drinks--; player.boost = Math.min(100, player.boost + 35); sound.event('drink'); }
        else if (useKind === 'pain') { player.painkillers--; player.boost = Math.min(100, player.boost + 60); sound.event('drink'); }
        useKind = null; useRemaining = 0;
      }
    }
    if (isFiring) playerShoot();

    // Auto-pickup loot (distance-culled animations for CPU savings on low-end/mobile)
    if (player.alive && !drivenVehicle) {
      for (const l of loot) {
        if (!l.active) continue;
        const d = dist2D(player.pos.x, player.pos.z, l.pos.x, l.pos.z);
        if (d < 48) {
          l.root.rotation.y += dt * 1.1; l.root.position.y = l.pos.y + 0.58 + Math.sin(aiTime * 2.2 + l.phase) * 0.1;
        }
        if (!settings.autoPickup || d > 1.7) continue;
        pickupLootItem(l);
      }
    }

    // Blue zone damage
    if (combatStarted && Math.hypot(player.pos.x - zone.x, player.pos.z - zone.z) > zone.radius) {
      applyDamage(player, (zone.phase >= 5 ? 16 : zone.phase >= 3 ? 8 : 3.5) * dt, null, true);
    }
  }

  // Grenade arc preview
  const showArc = !insertion && player.alive && !drivenVehicle && (weapons[weaponIndex].kind === 'grenade' || weapons[weaponIndex].kind === 'smoke') && weapons[weaponIndex].ammo > 0;
  grenadeArc.visible = showArc;
  if (showArc) {
    _euler.set(clamp(pitch, -0.8, 0.8), yaw, 0, 'YXZ');
    const dir = _v2.set(0, 0, -1).applyEuler(_euler); dir.y += 0.3; dir.normalize();
    let px = player.pos.x, py = player.pos.y + 1.5, pz = player.pos.z, vx = dir.x * 16, vy = dir.y * 16 + 3, vz = dir.z * 16;
    for (let i = 0; i < ARC_N; i++) {
      arcPos[i * 3] = px; arcPos[i * 3 + 1] = Math.max(0.08, py); arcPos[i * 3 + 2] = pz;
      vy -= 14 * 0.085; px += vx * 0.085; py += vy * 0.085; pz += vz * 0.085; if (py < 0.08) { py = 0.08; vx *= 0.3; vz *= 0.3; vy = 0; }
    }
    arcGeo.attributes.position.needsUpdate = true;
  }

  // Grenades physics
  for (let i = grenades.length - 1; i >= 0; i--) {
    const g = grenades[i]; g.fuse -= dt; g.bounceDelay -= dt;
    if (g.fuse <= 0) { grenades.splice(i, 1); detonateGrenade(g); continue; }
    if (g.kind === 'frag' && g.fuse < g.beepAt) { sound.event('beep', g.pos, player.pos, yaw); g.beepAt -= g.fuse < 0.5 ? 0.14 : 0.28; }
    if (!g.resting) {
      g.velocity.y -= 14 * dt; let rem = dt;
      for (let k = 0; k < 4 && rem > 1e-4; k++) {
        const dx = g.velocity.x * rem, dy = g.velocity.y * rem, dz = g.velocity.z * rem;
        const col = physics.grenadeSweep(g.pos, dx, dy, dz, 0.18);
        if (!col) { g.pos.x += dx; g.pos.y += dy; g.pos.z += dz; break; }
        g.pos.x += dx * col.t + col.nx * 0.01; g.pos.y += dy * col.t + col.ny * 0.01; g.pos.z += dz * col.t + col.nz * 0.01;
        const vn = g.velocity.x * col.nx + g.velocity.y * col.ny + g.velocity.z * col.nz;
        if (vn < 0) { g.velocity.x -= 1.42 * vn * col.nx; g.velocity.y -= 1.42 * vn * col.ny; g.velocity.z -= 1.42 * vn * col.nz; }
        if (col.ny > 0.5) { g.velocity.x *= 0.65; g.velocity.z *= 0.65; if (g.velocity.lengthSq() < 0.9) { g.velocity.set(0, 0, 0); g.resting = true; break; } }
        if (g.bounceDelay <= 0) { sound.event('bounce', g.pos, player.pos, yaw); g.bounceDelay = 0.1; }
        rem *= Math.max(0, 1 - col.t);
      }
      g.mesh.rotation.x += g.velocity.z * dt * 3;
    }
    g.mesh.position.copy(g.pos);
    if (g.warn) { g.warn.visible = g.fuse < 1.6; if (g.warn.visible) { g.warn.position.set(g.pos.x, 0.12, g.pos.z); g.warn.scale.setScalar(2.8 + Math.sin(aiTime * 16) * 0.6); } }
  }

  // Smokes decay
  for (let i = physics.smokes.length - 1; i >= 0; i--) {
    const s = physics.smokes[i]; s.life -= dt;
    if (s.life <= 0) { dynamic.remove(s.mesh); physics.smokes.splice(i, 1); }
    else if (s.life < 3) s.mesh.children.forEach(c => { c.material.opacity = 0.78 * (s.life / 3); });
  }

  // Solo Airdrop & Red Zone spawners
  if (!multiplayer && combatStarted) {
    if (!cargoFlight && airdropCount < 3 && elapsed >= nextAirdropAt && zone.radius > 35) {
      airdropCount++; nextAirdropAt = elapsed + (activePace === 'blitz' ? 50 : activePace === 'full' ? 120 : 80);
      const a = rand() * Math.PI * 2, r = between(8, Math.max(12, zone.nextRadius * 0.55));
      spawnAirdropVisual(airdropCount, zone.nextX + Math.cos(a) * r, zone.nextZ + Math.sin(a) * r);
    }
    if (activeRedZone && !redZone && elapsed >= nextRedZoneAt && zone.radius > 45) {
      const a = rand() * Math.PI * 2, r = rand() * Math.max(15, zone.radius * 0.55);
      redZone = { x: zone.x + Math.cos(a) * r, z: zone.z + Math.sin(a) * r, radius: 28, duration: 22, elapsed: 0, bombTimer: 1.5 };
      nextRedZoneAt = elapsed + (activePace === 'blitz' ? 45 : 78);
      toast('⚠ RED ZONE ACTIVE — GET INDOORS!', 3.5);
    }
  }
  if (cargoFlight) {
    cargoFlight.t += dt; cargoFlight.z = 325 - cargoFlight.t * 36;
    cargoPlane.position.set(cargoFlight.tx, 78 + Math.sin(cargoFlight.t * 1.1) * 0.4, cargoFlight.z);
    for (let i = 0; i < cargoProps.length; i++) cargoProps[i].rotation.z += dt * 48;
    if (!cargoFlight.dropped && cargoFlight.z <= cargoFlight.tz) { cargoFlight.dropped = true; createAirdropCrate(cargoFlight.id, cargoFlight.tx, cargoFlight.tz, 74); }
    if (cargoFlight.z < -335) { cargoPlane.visible = false; cargoFlight = null; }
  }
  for (const d of airdrops) {
    if (d.claimed) continue;
    if (!d.landed) { const g = physics.surfaceBelow(d.pos.x, d.pos.z, d.pos.y + 0.2); d.pos.y = Math.max(g, d.pos.y - 8.5 * dt); d.root.position.copy(d.pos); if (d.pos.y <= g + 0.02) { d.landed = true; d.chute.visible = false; sound.event('land', d.pos, player.pos, yaw); } }
    d.smokeTimer -= dt; if (d.smokeTimer <= 0) { d.smokeTimer = 0.2; spawnDust(new T.Vector3(d.pos.x + between(-0.2, 0.2), d.pos.y + 1.6, d.pos.z + between(-0.2, 0.2)), '#ff8a45', 0.65, 2.0, 2.4); }
    if (d.landed && player.alive && !drivenVehicle && dist2D(player.pos.x, player.pos.z, d.pos.x, d.pos.z) < 2.6) {
      d.claimed = true; d.root.visible = false;
      player.vestLv = 3; player.helmetLv = 3; player.shield = 100; player.hp = player.maxHp;
      player.medkits = Math.min(5, player.medkits + 2); player.drinks = Math.min(6, player.drinks + 2); player.painkillers = Math.min(4, player.painkillers + 2);
      weapons[5].ammo = Math.min(6, weapons[5].ammo + 2); weapons[6].ammo = Math.min(5, weapons[6].ammo + 2);
      for (let w = 0; w < 5; w++) weapons[w].reserve = Math.min(weapons[w].startReserve * 2, weapons[w].reserve + weapons[w].pickup);
      applyGearVisual(world, player.model, 3, 3); sound.event('airdrop'); healFlash = 0.5;
      showBanner('AIRDROP CLAIMED!', 'drop'); if (multiplayer) net.sendAirdropClaim(d.id);
    }
  }
  if (redZone) {
    redZone.elapsed += dt; redZone.bombTimer -= dt;
    if (redZone.bombTimer <= 0 && redZone.elapsed < redZone.duration - 2) {
      redZone.bombTimer = between(1.0, 1.9);
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * redZone.radius;
      const bx = redZone.x + Math.cos(a) * r, bz = redZone.z + Math.sin(a) * r;
      sound.event('whistle', { x: bx, z: bz }, player.pos, yaw);
      redBombs.push({ x: bx, z: bz, t: 1.25 });
    }
    if (redZone.elapsed >= redZone.duration) redZone = null;
  }
  for (let i = redBombs.length - 1; i >= 0; i--) {
    const rb = redBombs[i]; rb.t -= dt;
    if (rb.t <= 0) {
      redBombs.splice(i, 1);
      const c = new T.Vector3(rb.x, 0.5, rb.z);
      spawnBlast(c, 11); sound.event('redzone', c, player.pos, yaw);
      screenShake = Math.max(screenShake, Math.max(0, 1 - dist2D(player.pos.x, player.pos.z, rb.x, rb.z) / 55) * 0.45);
      for (const e of [player, ...bots]) {
        if (e.alive && e.airState === 'ground' && !world.houseAt(e.pos) && dist2D(e.pos.x, e.pos.z, rb.x, rb.z) < 9.5) applyDamage(e, 95, null, false, 'ARTILLERY');
      }
    }
  }

  // Remote players smooth interpolation
  for (const r of remotePlayers.values()) {
    if (!r.alive || !r.targetPos) continue;
    r.pos.x = lerp(r.pos.x, r.targetPos.x, 1 - Math.exp(-dt * 14));
    r.pos.y = lerp(r.pos.y, r.targetPos.y, 1 - Math.exp(-dt * 14));
    r.pos.z = lerp(r.pos.z, r.targetPos.z, 1 - Math.exp(-dt * 14));
    r.model.root.rotation.y += wrapAngle(r.targetYaw - r.model.root.rotation.y) * (1 - Math.exp(-dt * 14));
    animateEntity(r, dt);
  }

  // Bots AI
  updateBots({
    T, bots, player, remotePlayers, physics, world, zone, airdrops, redZone, grenades, vehicles,
    settings, aiTime, combatStarted, elapsed, rand,
    getDrivenVehicle: () => drivenVehicle,
    canPlanFoot: () => footRouteBudget > 0,
    useFootBudget: () => { footRouteBudget--; },
    moveEntity, bodyPhysics, animateEntity, descendEntity, seatInVehicle,
    damageEntity: (e, amt, src, zd) => applyDamage(e, amt, src, zd),
    botShoot: (b, t, w, dmg, spread, pellets, range) => {
      const ox = b.pos.x, oy = b.pos.y + 1.45, oz = b.pos.z;
      const dx0 = t.pos.x - ox, dy0 = t.pos.y + 1.25 - oy, dz0 = t.pos.z - oz;
      const ln = Math.hypot(dx0, dy0, dz0) || 1;
      b.muzzleLife = 0.06; b.gunKick = 0.8;
      sound.gunshot(w.sound, b.pos, player.pos, yaw, !!world.houseAt(player.pos));
      if (dist2D(b.pos.x, b.pos.z, player.pos.x, player.pos.z) < 75) addPing(b.pos.x, b.pos.z, '#ffac78');
      for (let p = 0; p < pellets; p++) {
        const dx = dx0 / ln + between(-spread, spread), dy = dy0 / ln + between(-spread, spread), dz = dz0 / ln + between(-spread, spread);
        const inv = 1 / Math.hypot(dx, dy, dz);
        const res = hitscan(ox, oy, oz, dx * inv, dy * inv, dz * inv, range, b);
        const end = new T.Vector3(ox + dx * inv * res.t, oy + dy * inv * res.t, oz + dz * inv * res.t);
        spawnTracer(new T.Vector3(ox, oy, oz), end, w.color, w.kind === 'sniper' ? 0.16 : 0.08);
        if (res.entity) { applyDamage(res.entity, dmg, b, false, w.short); spawnSparks(end, '#d9b98c', 2); }
        else if (res.vehicle) damageVehicle(res.vehicle, dmg * 0.7, b);
      }
    }
  }, dt);

  // Effects update
  for (let i = effects.length - 1; i >= 0; i--) {
    const f = effects[i]; f.life -= dt;
    if (f.life <= 0) { disposeEffect(f); effects.splice(i, 1); continue; }
    const p = f.life / f.total;
    if (f.line) f.mesh.material.opacity = p;
    else if (f.blast) { f.mesh.scale.setScalar(0.25 + (1 - p) * 6); f.mesh.material.opacity = 0.78 * p; }
    else if (f.ring) { f.mesh.scale.setScalar(0.4 + (1 - p) * f.radius); f.mesh.material.opacity = 0.85 * p; }
    else if (f.dust) { f.mesh.position.y += f.rise * dt; f.mesh.scale.setScalar(f.startScale * (1 + (1 - p) * 1.9)); f.mesh.material.opacity = 0.42 * p; }
    else if (f.shell) { f.v.y -= 13 * dt; f.mesh.position.addScaledVector(f.v, dt); if (f.mesh.position.y < 0.05) { f.mesh.position.y = 0.05; f.v.y *= -0.35; f.v.x *= 0.5; f.v.z *= 0.5; } f.mesh.rotation.x += dt * 14; f.mesh.rotation.z += dt * 10; }
    else { f.v.y -= 10 * dt; f.mesh.position.addScaledVector(f.v, dt); f.mesh.scale.setScalar(0.09 * p); }
  }

  // Vehicle smoke
  for (const v of vehicles) {
    if (!v.destroyed && v.hp < v.maxHp * 0.42) {
      v.smokeTimer -= dt;
      if (v.smokeTimer <= 0) { v.smokeTimer = 0.16; spawnDust(new T.Vector3(v.pos.x, 1.5, v.pos.z), v.hp < v.maxHp * 0.2 ? '#34322e' : '#7a7970', 0.45, 1.5, 0.9); }
    }
  }

  // Damage numbers projection
  const vw = innerWidth, vh = innerHeight;
  for (const d of dmgPool) {
    if (d.life <= 0) continue; d.life -= dt;
    if (d.life <= 0) { d.el.hidden = true; continue; }
    d.pos.y += d.vy * dt; d.vy *= 0.94; _proj.copy(d.pos).project(camera);
    if (_proj.z > 1 || _proj.z < -1) { d.el.hidden = true; continue; }
    d.el.style.transform = `translate(${((_proj.x * 0.5 + 0.5) * vw).toFixed(1)}px,${((-_proj.y * 0.5 + 0.5) * vh).toFixed(1)}px) translate(-50%,-50%)`;
    d.el.style.opacity = Math.min(1, d.life / 0.28).toFixed(2);
  }

  // Network state send (20 Hz)
  if (multiplayer) {
    netStateTimer -= dt;
    if (netStateTimer <= 0) {
      netStateTimer = 0.05;
      net.sendState({
        x: player.pos.x, y: player.pos.y, z: player.pos.z, yaw, pitch,
        stance: player.stance, lean: leanDir, airState: player.airState,
        weapon: weaponIndex, speed: player.speed, hp: player.hp, shield: player.shield,
        vehicleId: drivenVehicle ? drivenVehicle.id : -1
      });
    }
  }

  // Victory check
  let aliveEnemies = 0;
  for (const b of bots) if (b.alive) aliveEnemies++;
  for (const r of remotePlayers.values()) if (r.alive && r.team !== player.team) aliveEnemies++;
  if (combatStarted && aliveEnemies === 0 && (bots.length > 0 || remotePlayers.size > 0)) finishMatch(true);

  updateCamera(false, dt);

  // Dynamic crosshair, hitmarker, damage arc
  dom.reticle.className = settings.crosshairStyle + (hitFlash > 0 ? ' hit' : '');
  dom.reticle.style.setProperty('--cc', settings.crosshairColor);
  dom.reticle.style.setProperty('--spread', Math.round((player.stance === 'prone' ? 2 : player.stance === 'crouch' ? 4 : aiming ? 3 : 7) + player.speed * 1.2 + kickPitch * 140) + 'px');
  dom.reticle.hidden = insertion || !!drivenVehicle || ((aiming || aimToggle) && weapons[weaponIndex].kind === 'sniper');
  dom.hitmarker.hidden = hitFlash <= 0; dom.hitmarker.className = 'hitmarker' + (hitKind === 'crit' ? ' crit' : '');
  dom.damageArc.hidden = damageArcLife <= 0 || damageAngle === null;
  if (!dom.damageArc.hidden) { dom.damageArc.style.transform = `translate(-50%,-50%) rotate(${(damageAngle * 180 / Math.PI).toFixed(1)}deg)`; dom.damageArc.style.opacity = Math.min(1, damageArcLife / 0.4).toFixed(2); }
  dom.hurt.style.borderWidth = damageFlash > 0 ? (Math.ceil(damageFlash * 26) + 2) + 'px' : '0px';
  dom.healFlash.style.opacity = healFlash > 0 ? (healFlash * 1.1).toFixed(2) : '0';

  hudTick += dt; if (hudTick > 0.08) { hudTick = 0; updateHUD(); }
}

function updateHUD() {
  if (!player) return;
  const w = weapons[weaponIndex];
  let alive = player.alive ? 1 : 0;
  for (const b of bots) if (b.alive) alive++;
  for (const r of remotePlayers.values()) if (r.alive) alive++;
  hud.setText(dom.alive, alive); hud.setText(dom.kills, kills);
  hud.setText(dom.phaseTxt, zone.phase); hud.setText(dom.clock, formatTime(elapsed));
  const heading = ((Math.round(-yaw * 180 / Math.PI) % 360) + 360) % 360;
  const dir = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(heading / 45) % 8];
  const sector = gridSector(player.pos.x, player.pos.z);
  hud.setText(dom.compassHeading, `${dir} · ${String(heading).padStart(3, '0')}° · ${sector}`);
  hud.setText(dom.poiLabel, insertion ? 'AIRBORNE' : world.poiAt(player.pos));
  const lastPing = teamPings.length ? teamPings[teamPings.length - 1] : null;
  const nextD = Math.max(0, Math.ceil(Math.hypot(player.pos.x - zone.nextX, player.pos.z - zone.nextZ) - zone.nextRadius));
  if (lastPing && aiTime - lastPing.t < 20) {
    const pd = Math.round(dist2D(player.pos.x, player.pos.z, lastPing.x, lastPing.z));
    hud.setText(dom.zoneDist, `PING ${pd}m`);
  } else {
    hud.setText(dom.zoneDist, `NEXT ${nextD}m`);
  }
  const out = Math.hypot(player.pos.x - zone.x, player.pos.z - zone.z) > zone.radius;
  hud.setText(dom.zoneNotice, insertion ? 'ZONE OPENS ON LANDING' : out ? 'OUTSIDE BLUE ZONE — MOVE IN!' : (zone.shrinking ? `ZONE ${zone.phase} SHRINKING · ` : `ZONE ${zone.phase} IN `) + formatTime(zone.remain));
  hud.setClass(dom.zoneNotice, 'outside', !insertion && out);
  hud.setHidden(dom.redZoneBanner, !redZone);
  hud.setText(dom.zoneRadius, `R ${Math.ceil(zone.radius)}m`);

  hud.setText(dom.vitalsStance, player.stance.toUpperCase());
  hud.setText(dom.camBadge, fppMode ? 'FPP' : 'TPP');
  hud.setText(dom.gearBadge, `V${player.vestLv}·H${player.helmetLv}`);
  hud.setText(dom.hpText, Math.ceil(player.hp));
  hud.setWidth(dom.hpBar, player.hp / player.maxHp * 100);
  hud.setWidth(dom.shieldBar, player.shield);
  hud.setWidth(dom.boostBar, player.boost);
  hud.setWidth(dom.staminaBar, player.stamina);
  hud.setText(dom.medQuick, `[H]×${player.medkits} [B]×${player.bandages}`);
  hud.setText(dom.boostQuick, `[J]×${player.drinks} [K]×${player.painkillers}`);

  for (let i = 0; i < slotBtns.length; i++) {
    hud.setClass(slotBtns[i], 'active', i === weaponIndex);
    hud.setText(slotCnts[i], weapons[i].ammo);
  }

  dom.dropPanel.hidden = !insertion;
  if (insertion) {
    const alt = Math.max(0, Math.ceil(player.pos.y - physics.surfaceBelow(player.pos.x, player.pos.z, player.pos.y + 0.1)));
    let aboard = player.airState === 'plane' ? 1 : 0; for (const b of bots) if (b.airState === 'plane') aboard++;
    hud.setText(dom.dropAlt, `ALT ${alt}m`); hud.setText(dom.dropAboard, `${aboard} ABOARD`);
    hud.setText(dom.dropTitle, player.airState === 'plane' ? 'CHOOSE YOUR DROP' : player.airState === 'fall' ? 'FREEFALL' : 'PARACHUTE');
    dom.dropBtn.hidden = player.airState === 'chute';
    dom.dropBtn.disabled = player.airState === 'plane' && flightTime < 0.6;
    hud.setText(dom.dropBtn, player.airState === 'plane' ? (flightTime < 0.6 ? 'PREPARING DROP…' : 'TAP / SPACE — JUMP') : 'TAP / SPACE — CHUTE');
    hud.setWidth(dom.dropFill, player.airState === 'plane' ? flightTime / 22 * 100 : alt / 82 * 100);
  }

  dom.vehHud.hidden = !drivenVehicle;
  if (drivenVehicle) {
    hud.setText(dom.wName, drivenVehicle.name);
    hud.setText(dom.wMag, Math.round(Math.abs(drivenVehicle.speed) * 3.6));
    hud.setText(dom.wRes, 'km/h');
    hud.setText(dom.vehHpTxt, `CHASSIS ${Math.round(drivenVehicle.hp / drivenVehicle.maxHp * 100)}%`);
    hud.setWidth(dom.vehHpBar, drivenVehicle.hp / drivenVehicle.maxHp * 100);
    hud.setWidth(dom.vehBoostBar, drivenVehicle.boost);
  } else {
    hud.setText(dom.wName, `0${weaponIndex + 1} / ${w.name}`);
    hud.setText(dom.wMag, w.ammo);
    hud.setText(dom.wRes, w.kind === 'grenade' || w.kind === 'smoke' ? '' : `/ ${w.reserve}`);
  }

  const nearVeh = !insertion && !drivenVehicle ? vehicles.find(v => !v.destroyed && !v.npcDriver && !v.remoteDriverId && dist2D(player.pos.x, player.pos.z, v.pos.x, v.pos.z) < 4.2) : null;
  dom.vehiclePrompt.hidden = !nearVeh;
  if (nearVeh) hud.setText(dom.vehicleHint, `${nearVeh.name} (${Math.round(nearVeh.hp / nearVeh.maxHp * 100)}%)`);

  const act = reloadRemaining > 0 || useRemaining > 0;
  dom.actionBox.hidden = !act;
  if (reloadRemaining > 0) { hud.setText(dom.actionText, `RELOADING ${reloadRemaining.toFixed(1)}s`); hud.setWidth(dom.actionFill, (1 - reloadRemaining / w.reload) * 100); }
  else if (useRemaining > 0) { hud.setText(dom.actionText, `USING ${useKind.toUpperCase()} ${useRemaining.toFixed(1)}s`); hud.setWidth(dom.actionFill, (1 - useRemaining / useTotal) * 100); }

  // Squad list in multiplayer
  const mates = [...remotePlayers.values()].filter(r => r.team === player.team);
  dom.squadList.hidden = !multiplayer || mates.length === 0;
  if (!dom.squadList.hidden) {
    dom.squadList.replaceChildren();
    for (const m of mates) {
      const div = document.createElement('div');
      div.className = 'squad-item' + (m.alive ? '' : ' dead');
      div.textContent = `${m.name} · ${m.alive ? Math.ceil(m.hp) + 'HP' : 'DEAD'}`;
      dom.squadList.appendChild(div);
    }
  }

  hud.updateKillfeed(feed, aiTime, settings.showKillfeed);
  hud.updateInventory(player, weapons, loot);
  const mapState = { zone, redZone, player, yaw, bots, remotePlayers, vehicles, airdrops, pings, teamPings, grenades, aircraft, cargoPlane, aiTime };
  const effMapSize = (window.innerHeight <= 540 && window.innerWidth > window.innerHeight) ? Math.min(92, settings.minimapSize) : window.innerWidth <= 860 ? Math.min(104, settings.minimapSize) : settings.minimapSize;
  hud.drawMinimap(world, mapState, effMapSize);
  hud.drawBigMap(world, mapState);
  if (multiplayer) dom.mpPing.textContent = net.rtt;
}

function finishMatch(won) {
  if (state !== 'playing') return;
  state = 'ended'; releaseLock(); clearInputs(); sound.applyMix(false);
  touchCtrl.setVisible(false);
  dom.hud.hidden = true; dom.pauseBtn.hidden = true;
  dom.bigMapOverlay.hidden = true; dom.invOverlay.hidden = true;
  let aliveOthers = 0; for (const b of bots) if (b.alive) aliveOthers++;
  for (const r of remotePlayers.values()) if (r.alive && r.team !== player.team) aliveOthers++;
  const place = won ? 1 : aliveOthers + 1;
  const reward = calcMatchReward(won, place, kills, headshots, elapsed);
  economy.coins += reward; saveEconomy(economy); refreshCoinsUI();

  dom.resPlace.textContent = `#${place}`; dom.resKills.textContent = kills; dom.resTime.textContent = formatTime(elapsed);
  dom.resDmg.textContent = Math.round(damageDealt); dom.resHS.textContent = headshots;
  dom.resAcc.textContent = `${shotsFired > 0 ? Math.round(shotsHit / shotsFired * 100) : 0}%`;
  dom.resDist.textContent = `${Math.round(distanceTraveled)}m`;
  career.matches++; if (won) career.wins++; career.bestKills = Math.max(career.bestKills, kills);
  career.totalKills += kills; career.headshots += headshots; career.totalDamage += Math.round(damageDealt);
  career.bestPlace = Math.min(career.bestPlace || 60, place);
  saveCareer(career); refreshCareerUI();

  if (dom.deathOverlay) {
    dom.deathOverlay.hidden = false;
    if (dom.deathOverlay.classList) dom.deathOverlay.classList.toggle('victory', !!won);
    dom.deathEyebrow.textContent = won ? 'WINNER WINNER / CHICKEN DINNER' : 'MATCH COMPLETE';
    dom.deathTitle.textContent = won ? 'VICTORY!' : 'ELIMINATED';
    dom.deathKiller.innerHTML = won ? 'LAST SURVIVOR STANDING' : `BY <strong>${lastKillerName}</strong>${lastKillerWeapon ? ` [${lastKillerWeapon}]` : ''}`;
    dom.dPlace.textContent = `#${place}`;
    dom.dKills.textContent = kills;
    dom.dDmg.textContent = Math.round(damageDealt);
    dom.dTime.textContent = formatTime(elapsed);
    dom.dCoins.textContent = `+${reward}`;
    dom.menu.hidden = true;
    deathAutoLeft = 6.0;
    deathAutoPaused = false;
    if (dom.deathStayBtn) dom.deathStayBtn.textContent = 'VIEW';
    if (dom.deathFill) dom.deathFill.style.width = '100%';
    if (dom.deathCountdown) dom.deathCountdown.textContent = 'Returning to lobby in 6s…';
  } else {
    returnToLobby(true);
  }
}
function returnToLobby(showDebrief = false) {
  state = 'lobby'; releaseLock(); clearInputs(); sound.applyMix(false);
  touchCtrl.setVisible(false);
  if (dom.deathOverlay) dom.deathOverlay.hidden = true;
  dom.menu.hidden = false; dom.hud.hidden = true; dom.pauseBtn.hidden = true;
  dom.bigMapOverlay.hidden = true; dom.invOverlay.hidden = true;
  dom.menuEyebrow.textContent = 'BOOM WARS v3.0 / LOBBY SHOWCASE';
  dom.menuTitle.textContent = 'SURVIVE THE\nOUTPOST.';
  dom.debriefCard.hidden = !showDebrief;
  dom.restartBtn.hidden = true;
  dom.deployBtn.textContent = 'DEPLOY TO OUTPOST';
  if (lobbyStage) lobbyStage.visible = true;
  refreshShowcaseCosmetics();
}
function pauseGame() {
  if (state !== 'playing') return; state = 'paused'; releaseLock(); clearInputs(); sound.applyMix(false); touchCtrl.setVisible(false);
  dom.menu.hidden = false; dom.hud.hidden = true; dom.pauseBtn.hidden = true;
  dom.menuEyebrow.textContent = 'TIMEOUT / PAUSED'; dom.menuTitle.textContent = 'TAKE A\nBREATHER.';
  dom.deployBtn.textContent = 'RESUME MATCH'; dom.restartBtn.hidden = false;
}
function resumeGame() {
  if (state !== 'paused') return; state = 'playing';
  dom.menu.hidden = true; dom.hud.hidden = false; dom.pauseBtn.hidden = false;
  updateTouchVisibility();
  sound.applyMix(true); renderer.domElement.focus(); tryLock();
}
function tryLock(force = false) {
  if (state !== 'playing' || lockPending || document.pointerLockElement === renderer.domElement) return;
  if (hw && hw.isTouch) return;
  if (!force && performance.now() < lockCooldownUntil) return;
  if (!dom.bigMapOverlay.hidden || !dom.invOverlay.hidden) return;
  try {
    lockPending = true;
    if (lockFallbackTimer) clearTimeout(lockFallbackTimer);
    lockFallbackTimer = setTimeout(() => { lockPending = false; }, 700);
    const r = renderer.domElement.requestPointerLock && renderer.domElement.requestPointerLock();
    if (r && r.then) {
      r.then(() => { lockPending = false; if (lockFallbackTimer) clearTimeout(lockFallbackTimer); })
       .catch(() => { lockPending = false; if (lockFallbackTimer) clearTimeout(lockFallbackTimer); lockCooldownUntil = performance.now() + 900; });
    }
  } catch (_) { lockPending = false; lockCooldownUntil = performance.now() + 900; }
}
function releaseLock() { if (document.pointerLockElement === renderer.domElement && document.exitPointerLock) document.exitPointerLock(); }

// Bind Tabs & Settings
document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab-body').forEach(p => { p.hidden = p.dataset.pane !== btn.dataset.tab; });
  });
});
function refreshCareerUI() {
  $('stMatches').textContent = career.matches; $('stWins').textContent = career.wins;
  $('stBestPlace').textContent = career.matches ? `#${career.bestPlace}` : '#--';
  $('stBestKills').textContent = career.bestKills; $('stTotalKills').textContent = career.totalKills;
  $('stHeadshots').textContent = career.headshots; $('stDamage').textContent = career.totalDamage;
  $('stWinRate').textContent = career.matches ? Math.round(career.wins / career.matches * 100) + '%' : '0%';
}
function bindSettingsUI() {
  const bind = (id, key, isBool = false, isNum = false, onChange = null) => {
    const el = $(id); if (!el) return;
    if (isBool) el.checked = !!settings[key]; else el.value = settings[key];
    el.addEventListener(isBool || el.tagName === 'SELECT' ? 'change' : 'input', () => {
      settings[key] = isBool ? el.checked : isNum ? Number(el.value) : el.value;
      saveSettings(settings);
      if (onChange) onChange(settings[key]);
    });
  };
  bind('optPace', 'pace'); bind('optLobby', 'lobbySize', false, true); bind('optDiff', 'difficulty');
  bind('optTime', 'timeOfDay', false, false, v => world.applyTimeOfDay(v));
  bind('sMaster', 'masterVolume', false, true, () => sound.applyMix(state === 'playing'));
  bind('sSfx', 'sfxVolume', false, true, () => sound.applyMix(state === 'playing'));
  bind('sAmb', 'ambienceVolume', false, true, () => sound.applyMix(state === 'playing'));
  bind('sVeh', 'vehicleVolume', false, true, () => sound.applyMix(state === 'playing'));
  bind('sSpatial', 'spatialAudio', true);
  bind('sSens', 'sensitivity', false, true); bind('sAds', 'adsMult', false, true); bind('sScope', 'scopeMult', false, true);
  bind('sFov', 'fov', false, true); bind('sCam', 'defaultCam', false, false, v => { fppMode = v === 'fpp'; });
  bind('sCrouch', 'crouchMode'); bind('sInvertY', 'invertY', true); bind('sAutoLoot', 'autoPickup', true);
  bind('sTouch', 'touchControls', false, false, () => updateTouchVisibility());
  bind('sGamepad', 'gamepadEnabled', true);
  bind('sReconnect', 'autoReconnect', true, false, v => { net.autoReconnect = v; });
  bind('sQuality', 'quality', false, false, () => applyGraphicsSettings());
  bind('sAdaptive', 'adaptiveRes', true, false, () => applyGraphicsSettings());
  bind('sFpsCap', 'fpsCap');
  bind('sShadows', 'shadows', true, false, () => applyGraphicsSettings());
  bind('sClouds', 'clouds', true); bind('sParticles', 'particles', true);
  bind('sFps', 'showFps', true, false, v => { dom.fpsBadge.hidden = !v; });
  bind('sPerf', 'showPerf', true, false, v => { if (dom.perfBadge) dom.perfBadge.hidden = !v; });
  bind('sCrossStyle', 'crosshairStyle'); bind('sCrossColor', 'crosshairColor');
  bind('sDmgNums', 'showDamageNumbers', true); bind('sFeed', 'showKillfeed', true);
  bind('sMapSize', 'minimapSize', false, true, () => hud.invalidateMapBase());
  bind('sRedZone', 'redZone', true);
  dom.fpsBadge.hidden = !settings.showFps;
  if (dom.perfBadge) dom.perfBadge.hidden = !settings.showPerf;
  $('resetSettingsBtn').addEventListener('click', () => {
    Object.assign(settings, resetSettings()); bindSettingsUI(); applyGraphicsSettings(); world.applyTimeOfDay(settings.timeOfDay); sound.applyMix(state === 'playing'); updateTouchVisibility();
    toast('Settings reset to defaults', 2);
  });
}
bindSettingsUI(); refreshCareerUI();

// Multiplayer UI wiring
dom.mpName.value = settings.callsign || 'OPERATOR';
dom.mpUrl.value = detectDefaultServerUrl();
const urlParams = new URLSearchParams(location.search);
if (urlParams.get('room')) {
  dom.mpRoom.value = urlParams.get('room').toUpperCase();
  document.querySelector('.tab[data-tab="mp"]').click();
}
document.querySelectorAll('.preset-row button').forEach(b => b.addEventListener('click', () => {
  dom.mpUrl.value = b.dataset.ws;
  eos.setApiBase(wsUrlToHttpBase(dom.mpUrl.value));
  eos.loadConfig().then(() => refreshEosUI()).catch(() => {});
}));
dom.mpUrl.addEventListener('change', () => {
  eos.setApiBase(wsUrlToHttpBase(dom.mpUrl.value));
  eos.loadConfig().then(() => refreshEosUI()).catch(() => {});
});
dom.mpConnectBtn.addEventListener('click', async () => {
  settings.callsign = sanitizeCallsign(dom.mpName.value); saveSettings(settings);
  const netName = privacyConsent.shareCallsign ? settings.callsign : 'PLAYER';
  eos.setApiBase(wsUrlToHttpBase(dom.mpUrl.value));
  dom.mpStatus.textContent = `Connecting to ${dom.mpUrl.value}…`;
  try { await net.connect(dom.mpUrl.value.trim(), netName, dom.mpRoom.value.trim().toUpperCase()); }
  catch (e) { dom.mpStatus.textContent = `Failed: ${e.message}`; }
});

// Privacy & Data Protection UI wiring
if (dom.pShareCallsign) {
  dom.pShareCallsign.checked = !!privacyConsent.shareCallsign;
  dom.pShareCallsign.addEventListener('change', () => {
    privacyConsent = savePrivacyConsent({ ...privacyConsent, shareCallsign: dom.pShareCallsign.checked, decided: true });
    toast(privacyConsent.shareCallsign ? 'Callsign sharing enabled' : 'Anonymous callsign mode active', 1.8);
  });
}
if (dom.pDiagnostics) {
  dom.pDiagnostics.checked = !!privacyConsent.diagnostics;
  dom.pDiagnostics.addEventListener('change', () => {
    privacyConsent = savePrivacyConsent({ ...privacyConsent, diagnostics: dom.pDiagnostics.checked, decided: true });
  });
}
if (dom.exportDataBtn) dom.exportDataBtn.addEventListener('click', async () => {
  await downloadPlayerDataExport();
  toast('Your Boom Wars data was exported as JSON (with SHA-256 checksum).', 2.6);
});
if (dom.deleteDataBtn) dom.deleteDataBtn.addEventListener('click', async () => {
  const ok = typeof confirm !== 'function' || confirm('Permanently delete ALL local Boom Wars data (settings, career stats, coins, skins, EOS session)?');
  if (!ok) return;
  await deleteAllPlayerData();
  eos.signOut();
  toast('All player data deleted. Reloading…', 1.8);
  setTimeout(() => location.reload(), 900);
});
if (dom.privacyBanner && !privacyConsent.decided) {
  dom.privacyBanner.hidden = false;
  const closeBanner = diag => {
    privacyConsent = savePrivacyConsent({ ...privacyConsent, decided: true, diagnostics: diag });
    if (dom.pDiagnostics) dom.pDiagnostics.checked = diag;
    dom.privacyBanner.hidden = true;
  };
  if (dom.pbEssentialBtn) dom.pbEssentialBtn.addEventListener('click', () => closeBanner(false));
  if (dom.pbAcceptBtn) dom.pbAcceptBtn.addEventListener('click', () => closeBanner(true));
}

// Epic Online Services (EOS) wiring
function refreshEosUI() {
  if (!dom.eosBadge) return;
  if (eos.isSignedIn()) {
    dom.eosBadge.textContent = 'SIGNED IN';
    if (dom.eosBadge.classList) dom.eosBadge.classList.add('online');
    dom.eosStatus.textContent = `Connected as ${eos.getDisplayName()} via Epic Games OAuth2.`;
    dom.eosLoginBtn.hidden = true;
    dom.eosLogoutBtn.hidden = false;
  } else if (eos.isConfigured()) {
    dom.eosBadge.textContent = 'READY';
    if (dom.eosBadge.classList) dom.eosBadge.classList.remove('online');
    dom.eosStatus.textContent = 'Epic Online Services configured. Sign in with Epic Games.';
    dom.eosLoginBtn.hidden = false;
    dom.eosLogoutBtn.hidden = true;
  } else {
    dom.eosBadge.textContent = 'NOT CONFIGURED';
    if (dom.eosBadge.classList) dom.eosBadge.classList.remove('online');
    dom.eosStatus.textContent = eos.config.reason || 'Add EOS_* env vars from Epic Developer Portal to enable Epic sign-in.';
    dom.eosLoginBtn.hidden = false;
    dom.eosLogoutBtn.hidden = true;
  }
}
let lastEosToastName = '';
eos.onChange((sess, err) => {
  if (err && dom.eosStatus) dom.eosStatus.textContent = err.message || 'EOS login error.';
  if (sess && sess.displayName && sess.displayName !== lastEosToastName) {
    lastEosToastName = sess.displayName;
    settings.callsign = sanitizeCallsign(sess.displayName);
    dom.mpName.value = settings.callsign;
    saveSettings(settings);
    toast(`Signed in with Epic as ${sess.displayName}`, 2.6);
  }
  if (!sess) lastEosToastName = '';
  refreshEosUI();
});
const syncEosOnResume = () => { eos.loadConfig().then(() => refreshEosUI()).catch(() => {}); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncEosOnResume(); });
window.addEventListener('focus', syncEosOnResume);
(async () => {
  try {
    eos.setApiBase(wsUrlToHttpBase(dom.mpUrl.value));
    await eos.loadConfig();
    if (new URLSearchParams(location.search).has('code')) {
      const sess = await eos.handleOAuthCallback();
      if (sess) { settings.callsign = sanitizeCallsign(sess.displayName); dom.mpName.value = settings.callsign; saveSettings(settings); toast(`Signed in with Epic as ${sess.displayName}`, 2.6); }
    }
  } catch (err) {
    if (dom.eosStatus) dom.eosStatus.textContent = `EOS notice: ${err.message || err}`;
  }
  refreshEosUI();
})();
if (dom.eosLoginBtn) dom.eosLoginBtn.addEventListener('click', async () => {
  if (dom.eosStatus) dom.eosStatus.textContent = 'Opening Epic Games sign-in...';
  try {
    const sess = await eos.beginLogin();
    if (sess) {
      settings.callsign = sanitizeCallsign(sess.displayName);
      dom.mpName.value = settings.callsign;
      saveSettings(settings);
      refreshEosUI();
    }
  }
  catch (err) { toast(err.message || 'EOS not configured yet', 3.2); if (dom.eosStatus) dom.eosStatus.textContent = err.message || 'EOS unavailable.'; }
});
if (dom.eosLogoutBtn) dom.eosLogoutBtn.addEventListener('click', () => {
  eos.signOut();
  refreshEosUI();
  toast('Signed out of Epic Games.', 1.8);
});
dom.mpLeaveBtn.addEventListener('click', () => net.disconnect());
dom.mpCopyBtn.addEventListener('click', () => {
  const link = `${location.origin}${location.pathname}?room=${net.roomCode || ''}`;
  navigator.clipboard && navigator.clipboard.writeText(link).then(() => toast('Invite link copied!', 2)).catch(() => toast(link, 4));
});
let readyState = false;
dom.mpReadyBtn.addEventListener('click', () => { readyState = !readyState; net.setReady(readyState); dom.mpReadyBtn.textContent = readyState ? 'UNREADY' : 'READY UP'; });
dom.mpStartBtn.addEventListener('click', () => {
  net.updateSettings({ pace: settings.pace, lobbySize: settings.lobbySize, difficulty: settings.difficulty, timeOfDay: settings.timeOfDay, teamMode: dom.mpTeamMode.value, botBackfill: dom.mpBots.checked, redZone: dom.mpRedZone.checked, friendlyFire: dom.mpFF.checked });
  net.startMatch();
});
for (const [el, key, isBool] of [[dom.mpTeamMode, 'teamMode', false], [dom.mpBots, 'botBackfill', true], [dom.mpRedZone, 'redZone', true], [dom.mpFF, 'friendlyFire', true]]) {
  el.addEventListener('change', () => { if (net.isHost) net.updateSettings({ [key]: isBool ? el.checked : el.value }); });
}

// Mobile landscape orientation lock + friendly Rotate-to-Landscape prompt
let rotateDismissed = false;
function tryLockLandscape() {
  if (dom.gameShell && dom.gameShell.requestFullscreen && !document.fullscreenElement && hw.isMobile) {
    dom.gameShell.requestFullscreen().catch(() => {});
  }
  if (typeof screen !== 'undefined' && screen.orientation && screen.orientation.lock) {
    screen.orientation.lock('landscape').catch(() => {});
  }
}
function checkOrientationPrompt() {
  if (!dom.rotateOverlay) return;
  const isPortrait = window.innerHeight > window.innerWidth;
  const mobileLike = hw.isTouch || hw.isMobile || window.innerWidth <= 640;
  dom.rotateOverlay.hidden = rotateDismissed || !mobileLike || !isPortrait;
}
if (dom.rotateLockBtn) dom.rotateLockBtn.addEventListener('click', () => {
  tryLockLandscape();
  setTimeout(checkOrientationPrompt, 250);
});
if (dom.rotateDismissBtn) dom.rotateDismissBtn.addEventListener('click', () => {
  rotateDismissed = true;
  if (dom.rotateOverlay) dom.rotateOverlay.hidden = true;
});
checkOrientationPrompt();

// Header & Start Buttons
dom.deployBtn.disabled = false; dom.deployBtn.textContent = 'DEPLOY TO OUTPOST';
dom.deployBtn.addEventListener('click', () => {
  try {
    if (hw.isMobile) tryLockLandscape();
    if (state === 'paused') resumeGame();
    else {
      multiplayer = false; activePace = settings.pace; activeLobbySize = settings.lobbySize; activeRedZone = settings.redZone;
      const za = Math.random() * Math.PI * 2, zr = 25 + Math.random() * 68;
      // Reuse initial lobby island seed on first deploy so the map doesn't jump/rebuild unnecessarily
      const matchSeed = state === 'lobby' && world.builtSeed ? world.builtSeed : ((Date.now() & 0xffffffff) || 9182);
      startMatchLocal(matchSeed, Math.cos(za) * zr, Math.sin(za) * zr, null, true, false);
    }
  } catch (err) {
    console.error(err);
    dom.errorBox.hidden = false;
    dom.errorBox.textContent = `Match start failed: ${err.message || err}`;
  }
});
dom.restartBtn.addEventListener('click', () => {
  try {
    multiplayer = false; activePace = settings.pace; activeLobbySize = settings.lobbySize; activeRedZone = settings.redZone;
    const za = Math.random() * Math.PI * 2, zr = 25 + Math.random() * 68;
    startMatchLocal((Date.now() & 0xffffffff) || 9182, Math.cos(za) * zr, Math.sin(za) * zr, null, true, true);
  } catch (err) {
    console.error(err);
    dom.errorBox.hidden = false;
    dom.errorBox.textContent = `Match start failed: ${err.message || err}`;
  }
});
dom.pauseBtn.addEventListener('click', pauseGame);
dom.muteBtn.addEventListener('click', () => {
  settings.muted = !settings.muted; saveSettings(settings); sound.applyMix(state === 'playing');
  dom.muteBtn.textContent = settings.muted ? 'MUTED' : 'AUDIO ON';
});
dom.fullBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    if (dom.gameShell.requestFullscreen) dom.gameShell.requestFullscreen().then(() => { if (hw.isMobile) tryLockLandscape(); }).catch(() => {});
  } else document.exitFullscreen && document.exitFullscreen().catch(() => {});
});
dom.dropBtn.addEventListener('click', () => { if (player.airState === 'plane' && flightTime >= 0.6) { player.airState = 'fall'; player.model.root.visible = true; sound.event('jump'); } else if (player.airState === 'fall') { player.airState = 'chute'; player.chute.visible = true; sound.event('chute'); } });
dom.vehicleBtn.addEventListener('click', useVehicle);
dom.weaponSlots.addEventListener('click', e => { const b = e.target.closest('button'); if (b) switchWeapon(Number(b.dataset.w)); });
dom.invBody.addEventListener('click', e => { const b = e.target.closest('.inv-use'); if (b) { startItem(b.dataset.use); dom.invOverlay.hidden = true; updateTouchVisibility(); tryLock(); } });
if (dom.invNearby) dom.invNearby.addEventListener('click', e => {
  const b = e.target.closest('.inv-pick');
  if (!b) return;
  const id = Number(b.dataset.pick);
  const it = loot.find(l => l.id === id && l.active);
  if (it) { pickupLootItem(it); hud.updateInventory(player, weapons, loot); }
});
dom.closeMapBtn.addEventListener('click', () => { dom.bigMapOverlay.hidden = true; updateTouchVisibility(); tryLock(); });
dom.closeInvBtn.addEventListener('click', () => { dom.invOverlay.hidden = true; updateTouchVisibility(); tryLock(); });
if (dom.mapZoomInBtn) dom.mapZoomInBtn.addEventListener('click', () => hud.zoomMap(0.6));
if (dom.mapZoomOutBtn) dom.mapZoomOutBtn.addEventListener('click', () => hud.zoomMap(-0.6));
if (dom.mapResetBtn) dom.mapResetBtn.addEventListener('click', () => hud.resetMapView());

// Interactive Full Tactical Map: drag to pan, wheel to zoom, tap/click to ping waypoint synced with friends!
let mapDrag = null;
dom.bigMapCanvas.addEventListener('pointerdown', e => {
  mapDrag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false };
});
dom.bigMapCanvas.addEventListener('pointermove', e => {
  if (!mapDrag) return;
  const dx = e.clientX - mapDrag.x, dy = e.clientY - mapDrag.y;
  mapDrag.x = e.clientX; mapDrag.y = e.clientY;
  if (Math.hypot(e.clientX - mapDrag.sx, e.clientY - mapDrag.sy) > 6) mapDrag.moved = true;
  if (mapDrag.moved && hud.mapView.zoom > 1) hud.panMap(dx, dy, dom.bigMapCanvas.getBoundingClientRect().width || 360);
});
dom.bigMapCanvas.addEventListener('pointerup', e => {
  const wasMoved = mapDrag && mapDrag.moved;
  mapDrag = null;
  if (wasMoved) return;
  const rect = dom.bigMapCanvas.getBoundingClientRect();
  const pt = hud.screenToWorldMap(e.clientX - rect.left, e.clientY - rect.top, rect.width);
  teamPings.push({ x: pt.x, z: pt.z, t: aiTime, name: 'YOU' });
  sound.event('ping');
  if (multiplayer) net.sendPing(pt.x, pt.z);
  toast(`Waypoint marked (${gridSector(pt.x, pt.z)})`, 1.6);
});
dom.bigMapCanvas.addEventListener('wheel', e => {
  e.preventDefault();
  hud.zoomMap(e.deltaY < 0 ? 0.35 : -0.35);
}, { passive: false });

// Keyboard & Mouse
window.addEventListener('keydown', e => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) {
    if (e.target === dom.chatInput && e.code === 'Enter') {
      const txt = dom.chatInput.value.trim();
      if (txt && multiplayer) net.sendChat(txt);
      else if (txt) addChat('YOU', txt);
      dom.chatInput.value = ''; dom.chatInput.hidden = true; dom.chatInput.blur(); tryLock();
    } else if (e.code === 'Escape' && e.target === dom.chatInput) {
      dom.chatInput.hidden = true; dom.chatInput.blur();
    }
    return;
  }
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && state === 'playing') e.preventDefault();
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (e.repeat) return;
    if (!dom.bigMapOverlay.hidden) { dom.bigMapOverlay.hidden = true; tryLock(); return; }
    if (!dom.invOverlay.hidden) { dom.invOverlay.hidden = true; tryLock(); return; }
    if (state === 'playing') pauseGame(); else if (state === 'paused' && e.code === 'KeyP') resumeGame();
    return;
  }
  if (state !== 'playing') return;
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'Enter') { dom.chatInput.hidden = false; releaseLock(); dom.chatInput.focus(); return; }
  if (e.code === 'KeyM') { dom.bigMapOverlay.hidden = !dom.bigMapOverlay.hidden; if (!dom.bigMapOverlay.hidden) { releaseLock(); hud.resetMapView(); } else tryLock(); updateTouchVisibility(); return; }
  if (e.code === 'Tab') { dom.invOverlay.hidden = !dom.invOverlay.hidden; if (!dom.invOverlay.hidden) releaseLock(); else tryLock(); updateTouchVisibility(); return; }
  if (e.code === 'KeyV') { fppMode = !fppMode; toast(`Camera: ${fppMode ? 'First Person (FPP)' : 'Third Person (TPP)'}`, 1.2); }
  else if (e.code === 'KeyR') startReload();
  else if (e.code === 'KeyH') startItem('med');
  else if (e.code === 'KeyB') startItem('band');
  else if (e.code === 'KeyJ') startItem('drink');
  else if (e.code === 'KeyK') startItem('pain');
  else if (e.code === 'KeyG') throwThrowable('frag');
  else if (e.code === 'KeyT') throwThrowable('smoke');
  else if (e.code === 'KeyF') { if (drivenVehicle) { sound.event('horn', drivenVehicle.pos, player.pos, yaw); if (Math.abs(drivenVehicle.speed) < 2) useVehicle(); } else useVehicle(); }
  else if (e.code === 'KeyC' && settings.crouchMode === 'toggle' && !drivenVehicle) { crouchToggled = false; player.stance = player.stance === 'crouch' ? 'stand' : 'crouch'; }
  else if (e.code === 'KeyZ' && !drivenVehicle) { player.stance = player.stance === 'prone' ? 'stand' : 'prone'; crouchToggled = player.stance === 'prone'; }
  else if (e.code === 'Space') {
    if (insertion) dom.dropBtn.click();
    else if (!drivenVehicle && player.grounded) { player.stance = 'stand'; crouchToggled = false; player.vy = 7.8; player.grounded = false; sound.event('jump'); }
  }
  else if (/^Digit[1-7]$/.test(e.code)) switchWeapon(Number(e.code.slice(-1)) - 1);
  else if (e.code === 'KeyL') tryLock(true);
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('mousedown', e => {
  if (state !== 'playing' || !dom.bigMapOverlay.hidden || !dom.invOverlay.hidden) return;
  if (e.target !== renderer.domElement && document.pointerLockElement !== renderer.domElement) return;
  sound.unlock();
  if (e.button === 0) { firing = true; tryLock(); }
  if (e.button === 2) { if (settings.aimMode === 'toggle') aimToggle = !aimToggle; else aiming = true; }
});
window.addEventListener('mouseup', e => { if (e.button === 0) firing = false; if (e.button === 2) aiming = false; });
window.addEventListener('mousemove', e => {
  if (state !== 'playing' || !dom.bigMapOverlay.hidden || !dom.invOverlay.hidden) return;
  const locked = document.pointerLockElement === renderer.domElement;
  if (!locked && !mousePoint) { mousePoint = { x: e.clientX, y: e.clientY }; return; }
  const dx = locked ? e.movementX : e.clientX - mousePoint.x;
  const dy = locked ? e.movementY : e.clientY - mousePoint.y;
  mousePoint = { x: e.clientX, y: e.clientY };
  const scoped = aiming || aimToggle;
  const mult = scoped ? (weapons[weaponIndex].kind === 'sniper' ? settings.scopeMult : settings.adsMult) : 1;
  yaw -= clamp(dx, -180, 180) * 0.0024 * settings.sensitivity * mult;
  pitch = clamp(pitch - clamp(dy, -180, 180) * 0.002 * settings.sensitivity * mult * (settings.invertY ? -1 : 1), -1.3, 1.05);
});
renderer.domElement.addEventListener('wheel', e => { if (state === 'playing') { e.preventDefault(); cameraDistance = clamp(cameraDistance + Math.sign(e.deltaY) * 0.7, 3, 14); } }, { passive: false });
renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('pointerlockchange', () => {
  lockPending = false;
  if (lockFallbackTimer) { clearTimeout(lockFallbackTimer); lockFallbackTimer = null; }
  if (document.pointerLockElement !== renderer.domElement) { firing = aiming = false; leanDir = 0; updateTouchLeanUI(); }
});
window.addEventListener('blur', () => { if (state === 'playing') clearInputs(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'playing') clearInputs(); });
window.addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); checkOrientationPrompt(); });
window.addEventListener('orientationchange', () => setTimeout(checkOrientationPrompt, 120));

// Splash Logo Intro dismissal
if (dom.splashOverlay) {
  let splashDone = false;
  const hideSplash = () => {
    if (splashDone) return;
    splashDone = true;
    if (dom.splashOverlay.classList) dom.splashOverlay.classList.add('done');
    setTimeout(() => { dom.splashOverlay.hidden = true; }, 600);
  };
  setTimeout(hideSplash, 2200);
  dom.splashOverlay.addEventListener('click', hideSplash);
  window.addEventListener('keydown', hideSplash, { once: true });
}

// Death UI buttons
if (dom.deathLobbyBtn) dom.deathLobbyBtn.addEventListener('click', () => softFadeTo(() => returnToLobby(true)));
if (dom.deathPlayBtn) dom.deathPlayBtn.addEventListener('click', () => softFadeTo(() => {
  multiplayer = false; activePace = settings.pace; activeLobbySize = settings.lobbySize; activeRedZone = settings.redZone;
  const za = Math.random() * Math.PI * 2, zr = 25 + Math.random() * 90;
  startMatchLocal((Date.now() & 0xffffffff) || 9182, Math.cos(za) * zr, Math.sin(za) * zr, null, true, false);
}));
if (dom.deathStayBtn) dom.deathStayBtn.addEventListener('click', () => {
  deathAutoPaused = !deathAutoPaused;
  dom.deathStayBtn.textContent = deathAutoPaused ? 'RESUME' : 'VIEW';
  if (deathAutoPaused && dom.deathCountdown) dom.deathCountdown.textContent = 'Auto-return paused — click Return to Lobby anytime.';
});

// Store UI & Economy
let storeCat = 'all';
function refreshCoinsUI() {
  if (dom.coinsBadge) dom.coinsBadge.textContent = `● ${economy.coins}`;
  if (dom.storeCoins) dom.storeCoins.textContent = `● ${economy.coins} COINS`;
}
function renderStore() {
  refreshCoinsUI();
  if (!dom.storeGrid) return;
  dom.storeGrid.replaceChildren();
  const list = STORE_CATALOG.filter(it => storeCat === 'all' || it.cat === storeCat);
  for (const it of list) {
    const owned = economy.owned.includes(it.id);
    const equipped = economy.equipped[it.cat] === it.id;
    const card = document.createElement('div');
    card.className = 'store-card' + (equipped ? ' equipped' : '');
    const label = it.cat === 'perk' && owned ? 'ACTIVE' : equipped ? 'EQUIPPED' : owned ? 'EQUIP' : `BUY · ● ${it.price}`;
    const btnCls = it.cat === 'perk' && owned ? 'on' : equipped ? 'on' : owned ? 'equip' : 'buy';
    card.innerHTML = `<div class="store-top"><span class="store-swatch" style="background:${it.swatch}"></span><div><strong>${it.name}</strong><small>${it.cat.toUpperCase()}</small></div></div><small>${it.desc}</small><button type="button" class="${btnCls}" data-item="${it.id}">${label}</button>`;
    dom.storeGrid.appendChild(card);
  }
}
document.querySelectorAll('.store-cats button').forEach(b => {
  b.addEventListener('click', () => {
    storeCat = b.dataset.cat || 'all';
    document.querySelectorAll('.store-cats button').forEach(x => x.classList.toggle('active', x === b));
    renderStore();
  });
});
if (dom.storeGrid) dom.storeGrid.addEventListener('click', e => {
  const b = e.target.closest('button[data-item]');
  if (!b) return;
  const it = getStoreItem(b.dataset.item);
  if (!it) return;
  if (!economy.owned.includes(it.id)) {
    if (economy.coins < it.price) { toast(`Need ${it.price - economy.coins} more coins! Play matches to earn.`, 2); return; }
    economy.coins -= it.price;
    economy.owned.push(it.id);
    sound.event('pickup');
    toast(`Unlocked ${it.name}!`, 2);
  }
  if (it.cat !== 'perk') {
    economy.equipped[it.cat] = it.id;
    refreshShowcaseCosmetics();
    sound.event('ready');
  }
  saveEconomy(economy);
  renderStore();
});
renderStore();

// Build initial open world + 3D Lobby Player Showcase
world.build(4721);
physics.rebuildNav();

const lobbyStage = new T.Group();
scene.add(lobbyStage);
world.mesh(world.geos.cyl, '#2f3d37', 0, 0.08, 0, 3.3, 0.16, 3.3, lobbyStage, false, true);
world.mesh(world.geos.cyl, '#ffac78', 0, 0.17, 0, 2.7, 0.02, 2.7, lobbyStage, false, false);
world.mesh(world.geos.cyl, '#23312b', 0, 0.19, 0, 2.52, 0.02, 2.52, lobbyStage, false, true);
world.box('#c85a3a', -2.4, 0.65, -2.0, 1.3, 1.15, 1.3, lobbyStage, true, true);
world.box('#f1efe5', -2.4, 0.65, -2.0, 1.35, 0.16, 1.35, lobbyStage, false, false);
const lobbyHero = createEntity(T, world, lobbyStage, true, 0, new T.Vector3(0, 0.2, 0), rand, 'HERO', false, 1);
lobbyHero.model.root.rotation.y = Math.PI + 0.25;
makeChute(T, world, lobbyStage, lobbyHero);
if (lobbyHero.chute) lobbyHero.chute.visible = false;
makeVehicle(T, world, lobbyStage, 4.4, -3.2, -0.55, 0);
// Waving outpost flag on the showcase podium
world.mesh(world.geos.cyl, '#43594d', 2.4, 2.2, -2.0, 0.06, 4.4, 0.06, lobbyStage, false, false);
const lobbyFlag = world.box('#ffac78', 3.05, 3.85, -2.0, 1.25, 0.72, 0.04, lobbyStage, false, false);
function refreshShowcaseCosmetics() {
  if (!lobbyHero) return;
  applyCosmetics(world, lobbyHero.model, lobbyHero.chute, getEquippedOutfit(economy), getEquippedWeaponSkin(economy), getEquippedChute(economy));
  applyGearVisual(world, lobbyHero.model, 2, 2);
  applyWeaponVisual(lobbyHero.model, 1);
}
refreshShowcaseCosmetics();

// Main loop (refresh-rate adaptive for 60Hz / 90Hz / 120Hz / 144Hz / 165Hz / 240Hz+)
let last = performance.now(), lastDraw = 0, acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const displayHz = refreshMon.sample(now);
  const capSetting = settings.fpsCap || 'auto';
  const targetCap = capSetting === 'uncapped' ? 0 : capSetting === 'auto' ? displayHz : Number(capSetting) || displayHz;
  scaler.setTargetHz(targetCap || displayHz);
  if (capSetting !== 'auto' && capSetting !== 'uncapped' && targetCap > 0) {
    const minInterval = 1000 / targetCap;
    if (now - lastDraw < minInterval - 1.5) return;
  }
  lastDraw = now;
  const dt = Math.min((now - last) / 1000, 0.12); last = now;
  fpsFrames++; fpsTimer += dt;
  if (scaler.sample(dt, state === 'playing') && settings.showPerf && dom.perfBadge) {
    const info = renderer.info && renderer.info.render ? renderer.info.render : { calls: 0, triangles: 0 };
    dom.perfBadge.textContent = `${scaler.lastFps}/${displayHz}Hz · ${scaler.lastMs.toFixed(1)}ms · ${info.calls || 0} calls · ${Math.round((info.triangles || 0) / 1000)}k tris · ${activeProfile.key.toUpperCase()} ${scaler.getScalePct()}%`;
  }
  if (dom.perfBadge) dom.perfBadge.hidden = !settings.showPerf || state !== 'playing';
  if (fpsTimer >= 0.5) { if (settings.showFps) dom.fpsBadge.textContent = `${Math.round(fpsFrames / fpsTimer)} FPS · ${displayHz}Hz`; fpsFrames = 0; fpsTimer = 0; }

  if (state === 'playing') {
    footRouteBudget = 2; acc += dt; let steps = 0;
    while (acc >= FIXED_DT && steps < 8 && state === 'playing') { simulation(FIXED_DT); acc -= FIXED_DT; steps++; }
    if (steps === 8 && acc > FIXED_DT) acc = FIXED_DT;
  } else {
    acc = 0;
    if (state === 'lobby') {
      const t = now * 0.001;
      lobbyHero.model.root.rotation.y = Math.PI + 0.28 + Math.sin(t * 0.45) * 0.34;
      lobbyHero.model.head.rotation.y = Math.sin(t * 0.85) * 0.22;
      lobbyHero.model.helmet.rotation.y = lobbyHero.model.head.rotation.y;
      lobbyHero.model.visor.rotation.y = lobbyHero.model.head.rotation.y;
      lobbyHero.model.torso.position.y = 1.22 + Math.sin(t * 2.0) * 0.018;
      lobbyHero.model.gun.position.y = 1.35 + Math.sin(t * 2.0) * 0.02;
      lobbyHero.model.armL.rotation.x = -0.45 + Math.sin(t * 1.4) * 0.06;
      lobbyHero.model.armR.rotation.x = -0.65 - Math.sin(t * 1.4) * 0.04;
      if (lobbyFlag) {
        lobbyFlag.rotation.y = Math.sin(t * 3.8) * 0.22;
        lobbyFlag.position.x = 3.05 + Math.sin(t * 3.8) * 0.06;
      }
      const isWide = innerWidth > 860;
      const cx = (isWide ? -1.4 : 0) + Math.sin(t * 0.22) * 0.9;
      const cy = 2.05 + Math.sin(t * 0.35) * 0.08;
      const cz = isWide ? 6.2 : 6.9;
      camera.position.set(cx, cy, cz);
      camera.lookAt(isWide ? -1.55 : 0, 1.35, 0);
      world.updateAtmosphere(dt, t, null, settings.clouds, settings.particles);
    } else if (state === 'ended' && player) {
      const a = now * 0.00022;
      camera.position.set(player.pos.x + Math.sin(a) * 10, player.pos.y + 6.5, player.pos.z + Math.cos(a) * 10);
      camera.lookAt(player.pos.x, player.pos.y + 0.9, player.pos.z);
      if (!deathAutoPaused && deathAutoLeft > 0) {
        deathAutoLeft = Math.max(0, deathAutoLeft - dt);
        if (dom.deathFill) dom.deathFill.style.width = `${(deathAutoLeft / 6) * 100}%`;
        if (dom.deathCountdown) dom.deathCountdown.textContent = `Returning to lobby in ${Math.ceil(deathAutoLeft)}s…`;
        if (deathAutoLeft <= 0) softFadeTo(() => returnToLobby(true));
      }
    }
  }

  let nearestNpcVeh = null, nd2 = Infinity;
  if (state === 'playing' && player) {
    for (const v of vehicles) { if (!v.npcDriver) continue; const d2 = (v.pos.x - player.pos.x) ** 2 + (v.pos.z - player.pos.z) ** 2; if (d2 < nd2) { nd2 = d2; nearestNpcVeh = v; } }
  }
  const inZone = state === 'playing' && player && !insertion && Math.hypot(player.pos.x - zone.x, player.pos.z - zone.z) > zone.radius;
  const nearZone = state === 'playing' && player && !insertion && Math.abs(Math.hypot(player.pos.x - zone.x, player.pos.z - zone.z) - zone.radius) < 18;
  sound.tick({
    active: state === 'playing',
    aboard: state === 'playing' && player && player.airState === 'plane',
    falling: state === 'playing' && player && player.airState === 'fall',
    chute: state === 'playing' && player && player.airState === 'chute',
    inZone, nearZone,
    planeDist: player ? Math.min(aircraft.visible ? aircraft.position.distanceTo(player.pos) : 999, cargoPlane.visible ? cargoPlane.position.distanceTo(player.pos) : 999) : 999,
    drivenVeh: drivenVehicle, nearestNpcVeh,
    listenerPos: player ? player.pos : null, listenerYaw: yaw
  });

  if (!document.hidden) renderer.render(scene, camera);
  if (!dom.toast.hidden && now > toastUntil) dom.toast.hidden = true;
  if (!dom.killBanner.hidden && now > bannerUntil) dom.killBanner.hidden = true;
}
requestAnimationFrame(frame);
