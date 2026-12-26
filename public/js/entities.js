// Avatars, remote multiplayer players, loot & gear tiers, vehicles, and airdrop crates.
import { BOT_NAMES, WEAPON_DEFS, LOOT_META, BACKPACK_CAPACITY } from './config.js';

export function computeCarryWeight(player, weapons) {
  if (!player) return 0;
  let total = player.medkits * LOOT_META.medkit.w + player.bandages * LOOT_META.bandage.w +
    player.drinks * LOOT_META.drink.w + player.painkillers * LOOT_META.painkiller.w;
  if (weapons && weapons[5]) total += weapons[5].ammo * LOOT_META.frag.w;
  if (weapons && weapons[6]) total += weapons[6].ammo * LOOT_META.smoke.w;
  return total;
}

export function backpackCap(bagLv = 1) {
  return BACKPACK_CAPACITY[Math.max(0, Math.min(3, bagLv || 0))] || 140;
}

export function effectiveMagSize(wDef, hasExtMag) {
  if (!wDef || wDef.kind === 'grenade' || wDef.kind === 'smoke') return wDef ? wDef.size : 0;
  return hasExtMag ? Math.ceil(wDef.size * 1.35) : wDef.size;
}

export function makeAvatar(T, world, parent, isPlayer, index, remoteTeam = false) {
  const root = new T.Group();
  root.rotation.order = 'YXZ';
  parent.add(root);
  const cloth = isPlayer ? '#3c6252' : remoteTeam ? '#3f7c8a' : index % 3 === 0 ? '#7c6b4e' : index % 3 === 1 ? '#5f6853' : '#5e594d';
  const torso = world.box(cloth, 0, 1.22, 0, 0.75, 0.9, 0.43, root);
  const vest = world.box('#2e3e34', 0, 1.3, -0.255, 0.64, 0.56, 0.12, root, false, true);
  const head = world.box('#b2a984', 0, 1.95, 0, 0.46, 0.48, 0.45, root);
  const visor = world.box('#24382f', 0, 1.98, -0.244, 0.41, 0.16, 0.05, root, false, false);
  const helmet = world.box('#3b4e43', 0, 2.13, 0, 0.52, 0.24, 0.52, root, false, true);
  helmet.visible = false;
  const belt = world.box(isPlayer ? '#f1efe5' : remoteTeam ? '#5be3d0' : '#ffac78', 0, 1.66, -0.04, 0.62, 0.11, 0.49, root, false, false);
  const left = world.box('#455747', -0.22, 0.43, 0, 0.27, 0.85, 0.31, root);
  const right = world.box('#455747', 0.22, 0.43, 0, 0.27, 0.85, 0.31, root);
  const armL = world.box(cloth, -0.49, 1.28, -0.12, 0.24, 0.68, 0.25, root);
  const armR = world.box(cloth, 0.49, 1.31, -0.18, 0.24, 0.62, 0.25, root);
  armL.rotation.x = -0.45;
  armR.rotation.x = -0.65;
  const pack = world.box('#899074', 0, 1.26, 0.32, 0.58, 0.61, 0.21, root);

  const gun = new T.Group();
  gun.position.set(0.34, 1.35, -0.54);
  root.add(gun);
  const receiver = world.box('#263e36', 0, 0, 0, 0.17, 0.17, 0.57, gun, false, true);
  const barrel = world.box('#263e36', 0, 0, -0.56, 0.075, 0.075, 0.65, gun, false, true);
  const stock = world.box('#82765c', 0, -0.005, 0.38, 0.15, 0.16, 0.27, gun, false, true);
  const mag = world.box('#263e36', 0, -0.2, -0.06, 0.13, 0.3, 0.17, gun, false, true);
  const fore = world.box('#82765c', 0, -0.015, -0.29, 0.19, 0.17, 0.25, gun, false, true);
  const scope = world.box('#263e36', 0, 0.2, -0.06, 0.13, 0.13, 0.45, gun, false, false);
  const bomb = world.mesh(world.geos.sphere, '#657c6a', 0, 0, -0.08, 0.18, 0.23, 0.18, gun, false, false);
  const muzzle = new T.Mesh(world.geos.sphere, new T.MeshBasicMaterial({ color: '#ffe49e', transparent: true, opacity: 0.95 }));
  muzzle.position.set(0, 0, -0.95);
  muzzle.scale.setScalar(0.18);
  muzzle.visible = false;
  gun.add(muzzle);
  scope.visible = bomb.visible = false;

  const bar = new T.Group();
  parent.add(bar);
  world.box('#263e36', 0, 0, 0, 1.18, 0.105, 0.025, bar, false, false);
  const hpbar = world.box(remoteTeam ? '#5be3d0' : '#ffac78', 0, 0, 0.025, 1.12, 0.06, 0.025, bar, false, false);
  bar.visible = false;

  return { root, torso, vest, head, visor, helmet, belt, left, right, armL, armR, pack, gun, receiver, barrel, stock, mag, fore, scope, bomb, muzzle, bar, hpbar };
}

export function applyCosmetics(world, model, chute, outfit, weaponSkin, chuteSkin) {
  if (model && outfit) {
    const cm = world.material(outfit.cloth);
    const pm = world.material(outfit.pants);
    model.torso.material = cm;
    model.armL.material = cm;
    model.armR.material = cm;
    model.left.material = pm;
    model.right.material = pm;
    if (model.belt) model.belt.material = world.material(outfit.accent);
  }
  if (model && weaponSkin) {
    const bm = world.material(weaponSkin.body);
    const sm = world.material(weaponSkin.stock);
    model.receiver.material = bm;
    model.barrel.material = bm;
    model.mag.material = bm;
    model.stock.material = sm;
    model.fore.material = sm;
  }
  if (chute && chuteSkin && chute.children) {
    let idx = 0;
    for (const c of chute.children) {
      if (c.isMesh) {
        c.material = world.material(idx % 2 === 0 ? chuteSkin.a : chuteSkin.b);
        idx++;
      }
    }
  }
}

export function applyWeaponVisual(model, weaponId) {
  const def = WEAPON_DEFS[weaponId] || WEAPON_DEFS[0];
  const isThrown = def.kind === 'grenade' || def.kind === 'smoke';
  model.receiver.visible = !isThrown;
  model.barrel.visible = !isThrown;
  model.stock.visible = !isThrown;
  model.mag.visible = !isThrown;
  model.fore.visible = !isThrown;
  model.scope.visible = def.kind === 'sniper';
  model.bomb.visible = isThrown;
  if (isThrown) model.bomb.material.color && model.bomb.material.color.set(def.kind === 'smoke' ? '#b8cbc6' : '#586d5c');
  model.gun.scale.setScalar(def.kind === 'smg' ? 0.84 : def.kind === 'shotgun' ? 1.08 : 1);
  model.barrel.scale.z = def.kind === 'sniper' ? 1.12 : def.kind === 'smg' ? 0.32 : def.kind === 'shotgun' ? 0.52 : 0.65;
  model.barrel.position.z = def.kind === 'sniper' ? -0.82 : -0.5;
  model.barrel.scale.x = model.barrel.scale.y = def.kind === 'shotgun' ? 0.11 : 0.075;
  model.mag.scale.y = def.kind === 'sniper' ? 0.16 : def.kind === 'shotgun' ? 0.14 : 0.3;
  model.mag.rotation.x = def.id === 0 ? -0.2 : 0;
}

export function applyGearVisual(world, model, vestLv, helmetLv) {
  const vCols = ['#2e3e34', '#7a8a78', '#52807a', '#c99352'];
  const hCols = ['#3b4e43', '#7a8a78', '#4f7a74', '#c99352'];
  model.vest.material = world.material(vCols[vestLv] || vCols[0]);
  model.helmet.visible = helmetLv > 0;
  if (helmetLv > 0) model.helmet.material = world.material(hCols[helmetLv] || hCols[1]);
}

export function createBrain(index, rand) {
  const r = index % 10;
  // 0: AKM, 1: M416, 2: UMP, 3: S12K, 4: Kar98k
  const weaponId = r < 3 ? 0 : r < 6 ? 1 : r < 8 ? 2 : r < 9 ? 3 : 4;
  return {
    weaponId,
    mode: 'LAND',
    landed: -1,
    senseAt: 0,
    decisionAt: 0,
    goal: null,
    path: [],
    pathAt: 0,
    stuck: 0,
    target: null,
    memory: null,
    rememberUntil: 0,
    visible: false,
    contacts: 0,
    lastHurt: -100,
    heal: 0,
    shots: 0,
    mag: WEAPON_DEFS[weaponId].size,
    reloadUntil: 0,
    burstUntil: 0,
    reactionAt: 0,
    claim: null,
    claimUntil: 0,
    vehicle: null,
    vehicleAfter: 0,
    rideAt: 0,
    driveGoal: null,
    drivePath: [],
    drivePlanAt: 0,
    controlAt: 0,
    driveThrottle: 0,
    driveSteer: 0,
    driveStuck: 0,
    preferLoot: rand() < 0.45
  };
}

export function createEntity(T, world, parent, isPlayer, index, pos, rand, nameOverride = null, isRemote = false, team = 0) {
  const model = makeAvatar(T, world, parent, isPlayer, index, isRemote && team === 1);
  const maxHp = isPlayer ? 200 : isRemote ? 200 : 100;
  const e = {
    isPlayer,
    isRemote,
    remoteId: null,
    team: isPlayer ? 1 : team,
    name: nameOverride || (isPlayer ? 'YOU' : BOT_NAMES[index % BOT_NAMES.length] + (index >= BOT_NAMES.length ? '-' + (Math.floor(index / BOT_NAMES.length) + 1) : '')),
    pos: pos.clone(),
    model,
    hp: maxHp,
    maxHp,
    shield: isPlayer ? 25 : isRemote ? 25 : 20,
    boost: 0,
    vestLv: isPlayer ? 1 : 0,
    helmetLv: isPlayer ? 1 : 0,
    bagLv: isPlayer ? 1 : 0,
    hasComp: false,
    hasExtMag: false,
    hasScope: false,
    alive: true,
    vy: 0,
    grounded: true,
    stamina: 100,
    stance: 'stand', // stand | crouch | prone
    lean: 0,         // -1 | 0 | 1
    medkits: 1,
    bandages: 3,
    drinks: 1,
    painkillers: 1,
    cooldown: 0.4 + rand() * 1.4,
    target: null,
    alert: 0,
    walk: rand() * 6,
    barTime: 0,
    speed: 0,
    avoid: rand() * 6,
    airState: 'plane',
    dropVelocity: new T.Vector3(),
    jumpAt: 0,
    landingTarget: null,
    chute: null,
    vehicleImpactUntil: 0,
    muzzleLife: 0,
    gunKick: 0,
    stanceBlend: 0,
    landSquash: 0,
    hitFlinch: 0,
    meshes: [],
    brain: isPlayer || isRemote ? null : createBrain(index, rand),
    weaponId: isPlayer ? 0 : isRemote ? 0 : 0,
    targetPos: null,
    targetYaw: 0
  };
  if (e.brain) e.weaponId = e.brain.weaponId;
  model.root.position.copy(pos);
  model.root.traverse(m => {
    if (m.isMesh && m !== model.muzzle) { m.userData.entity = e; e.meshes.push(m); }
  });
  applyGearVisual(world, model, e.vestLv, e.helmetLv);
  applyWeaponVisual(model, e.weaponId);
  return e;
}

export function makeChute(T, world, parent, e) {
  const canopy = new T.Group();
  canopy.rotation.order = 'YXZ';
  parent.add(canopy);
  for (let i = -3; i <= 3; i++) {
    world.mesh(world.geos.sphere, i % 2 === 0 ? '#ffac78' : '#f1efe5', i * 0.78, 5.1 - Math.abs(i) * 0.17, 0, 0.62, 0.48, 1.65, canopy, false, false);
  }
  const pts = [];
  for (const x of [-1, 1]) for (const z of [-1, 1]) pts.push(new T.Vector3(x * 0.45, 1.6, 0), new T.Vector3(x * 2.5, 4.5, z * 1.2));
  const cordGeo = new T.BufferGeometry().setFromPoints(pts);
  canopy.add(new T.LineSegments(cordGeo, new T.LineBasicMaterial({ color: '#f1efe5' })));
  canopy.visible = false;
  e.chute = canopy;
}

export function makeVehicle(T, world, parent, x, z, angle, index) {
  const root = new T.Group();
  root.rotation.order = 'YXZ';
  parent.add(root);
  const pickup = index % 2 === 1;
  const color = pickup ? '#b8ad88' : index % 3 === 0 ? '#556f5d' : '#73654e';
  const maxHp = pickup ? 360 : 300;
  const v = {
    id: index, root, pos: new T.Vector3(x, 0, z), angle,
    cos: Math.cos(angle), sin: Math.sin(angle),
    halfWidth: 1.46, halfLength: 2.5, height: 2.82,
    speed: 0, steer: 0, travel: 0, impactUntil: 0,
    hp: maxHp, maxHp, boost: 100, boosting: false, destroyed: false,
    smokeTimer: 0, dustTimer: 0,
    name: pickup ? 'OUTPOST PICKUP' : 'FIELD JEEP', pickup,
    parts: [], wheels: [], brakeLights: [], bodyMeshes: [],
    npcDriver: null, remoteDriverId: null, reservedBy: null, reservationUntil: 0, coasting: false
  };
  const part = (col, px, py, pz, w, h, d, cast = true) => {
    const m = world.box(col, px, py, pz, w, h, d, root, cast, true);
    m.userData.vehicle = v;
    v.parts.push({ minX: px - w / 2, maxX: px + w / 2, minY: py - h / 2, maxY: py + h / 2, minZ: pz - d / 2, maxZ: pz + d / 2 });
    return m;
  };
  v.bodyMeshes.push(part('#263e36', 0, 0.69, 0, 2.12, 0.24, 4.55));
  v.bodyMeshes.push(part(color, 0, 1.05, 0, 2.22, 0.48, 4.35));
  v.bodyMeshes.push(part(color, 0, 1.38, -1.55, 2.22, 0.2, 1.25));
  part('#263e36', 0, 1.14, -2.23, 1.2, 0.27, 0.08, false);
  part('#d8cfad', 0, 0.82, -2.36, 2.42, 0.17, 0.18, false);
  part('#d8cfad', 0, 0.82, 2.36, 2.42, 0.17, 0.18, false);
  for (const side of [-1, 1]) {
    v.bodyMeshes.push(part(color, side * 1.07, 1.44, -0.04, 0.15, 0.53, 1.73));
    part('#43594d', side * 1.02, 2.13, -0.93, 0.1, 1.23, 0.11);
    part('#43594d', side * 1.02, 2.13, pickup ? 0.64 : 1.45, 0.1, 1.23, 0.11);
    part('#fff5d2', side * 0.77, 1.3, -2.2, 0.35, 0.21, 0.08, false);
    const bl = new T.Mesh(world.geos.box, new T.MeshBasicMaterial({ color: '#a84a2d' }));
    bl.position.set(side * 0.82, 1.24, 2.2); bl.scale.set(0.28, 0.17, 0.08); root.add(bl);
    v.brakeLights.push(bl);
    part('#263e36', side * 0.53, 1.26, 0.18, 0.67, 0.19, 0.65, false);
    part('#263e36', side * 0.53, 1.57, 0.51, 0.68, 0.61, 0.13, false);
    for (const axle of [-1.46, 1.46]) {
      const pivot = new T.Group(); pivot.position.set(side * 1.22, 0.52, axle); root.add(pivot);
      const roll = new T.Group(); pivot.add(roll);
      const tire = new T.Mesh(world.geos.wheel, world.material('#263e36')); tire.rotation.z = Math.PI / 2; tire.castShadow = true; roll.add(tire);
      world.box('#d8cfad', side * 0.19, 0, 0, 0.045, 0.34, 0.14, roll, false, false);
      v.parts.push({ minX: side * 1.22 - 0.18, maxX: side * 1.22 + 0.18, minY: 0, maxY: 1.04, minZ: axle - 0.52, maxZ: axle + 0.52 });
      v.wheels.push({ pivot, roll, front: axle < 0 });
    }
  }
  v.bodyMeshes.push(part(color, 0, 2.72, pickup ? -0.15 : 0.2, 2.25, 0.16, pickup ? 1.8 : 2.92));
  part('#43594d', 0, 1.6, -0.85, 1.95, 0.21, 0.24, false);
  if (pickup) {
    v.bodyMeshes.push(part(color, 0, 1.43, 2.09, 2.19, 0.65, 0.14));
    for (const side of [-1, 1]) v.bodyMeshes.push(part(color, side * 1.05, 1.43, 1.42, 0.14, 0.65, 1.3));
  } else {
    v.bodyMeshes.push(part(color, 0, 1.42, 1.94, 2.19, 0.58, 0.19));
    world.box('#d8cfad', 0, 2.82, 0.2, 0.22, 0.035, 2.75, root, false, false);
  }
  const dw = world.mesh(world.geos.cyl, '#263e36', -0.53, 1.85, -0.68, 0.23, 0.055, 0.23, root, false, false);
  dw.rotation.x = 0.75;
  root.position.copy(v.pos); root.rotation.y = v.angle; root.updateMatrixWorld(true);
  return v;
}

export function createLootItem(T, world, parent, id, pos, type, phase) {
  const root = new T.Group();
  root.rotation.order = 'YXZ';
  parent.add(root);
  root.position.set(pos.x, pos.y + 0.58, pos.z);
  const colors = {
    ammo: '#d6dbb5', medkit: '#f2efe6', bandage: '#d8e0d8', drink: '#5be3d0', painkiller: '#ffcf6e',
    vest2: '#6ec4b4', vest3: '#f0b85e', helmet2: '#6ec4b4', helmet3: '#f0b85e',
    bag2: '#6aa586', bag3: '#e8a856', comp: '#9ec4d8', extmag: '#b6c9e0', scope4: '#6ef2df',
    frag: '#ff9652', smoke: '#c4d8d4'
  };
  const col = colors[type] || '#d6dbb5';
  if (type === 'medkit') {
    world.box('#f2efe6', 0, 0, 0, 0.68, 0.44, 0.5, root, false, true);
    world.box('#ff5a36', 0, 0, 0.26, 0.36, 0.1, 0.04, root, false, false);
    world.box('#ff5a36', 0, 0, 0.27, 0.1, 0.3, 0.04, root, false, false);
  } else if (type === 'drink') {
    world.mesh(world.geos.cyl, col, 0, 0, 0, 0.16, 0.48, 0.16, root, false, true);
    world.mesh(world.geos.cyl, '#f1efe5', 0, 0.26, 0, 0.15, 0.06, 0.15, root, false, false);
  } else if (type === 'painkiller') {
    world.mesh(world.geos.cyl, '#f0a838', 0, 0, 0, 0.15, 0.42, 0.15, root, false, true);
    world.box('#f2efe6', 0, 0.24, 0, 0.24, 0.08, 0.24, root, false, false);
  } else if (type === 'bandage') {
    world.box('#eceae0', 0, 0, 0, 0.45, 0.26, 0.45, root, false, true);
    world.box('#ff7c52', 0, 0.14, 0, 0.14, 0.04, 0.46, root, false, false);
  } else if (type === 'vest2' || type === 'vest3') {
    world.mesh(world.geos.sphere, col, 0, 0, 0, 0.44, 0.52, 0.26, root, false, true);
    world.box('#2e3e34', 0, 0, -0.27, 0.16, 0.38, 0.04, root, false, false);
  } else if (type === 'helmet2' || type === 'helmet3') {
    world.mesh(world.geos.sphere, col, 0, 0.08, 0, 0.36, 0.3, 0.36, root, false, true);
    world.box('#24382f', 0, -0.02, -0.28, 0.38, 0.12, 0.1, root, false, false);
  } else if (type === 'bag2' || type === 'bag3') {
    world.box(col, 0, 0, 0, 0.52, 0.62, 0.34, root, false, true);
    world.box('#2e3e34', 0, 0.12, 0.19, 0.38, 0.2, 0.08, root, false, false);
  } else if (type === 'comp' || type === 'extmag' || type === 'scope4') {
    world.box('#263e36', 0, 0, 0, type === 'scope4' ? 0.24 : 0.42, 0.22, type === 'extmag' ? 0.44 : 0.58, root, false, true);
    world.box(col, 0, 0.14, 0, 0.18, 0.07, 0.34, root, false, false);
  } else if (type === 'frag' || type === 'smoke') {
    world.mesh(world.geos.sphere, type === 'smoke' ? '#b2cac5' : '#586e5d', 0, 0, 0, 0.24, 0.32, 0.24, root, false, true);
    world.box(col, 0, 0.29, 0, 0.12, 0.1, 0.14, root, false, false);
  } else {
    world.box('#43594d', 0, 0, 0, 0.65, 0.42, 0.45, root, false, true);
    for (let j = -1; j <= 1; j++) world.box(col, j * 0.17, 0.12, 0, 0.08, 0.34, 0.48, root, false, false);
  }
  const halo = new T.Mesh(world.geos.halo, new T.MeshBasicMaterial({ color: col, side: T.DoubleSide, transparent: true, opacity: 0.78 }));
  halo.rotation.x = -Math.PI / 2;
  halo.position.set(pos.x, pos.y + 0.04, pos.z);
  parent.add(halo);
  return { id, root, halo, type, pos: pos.clone(), active: true, phase };
}
