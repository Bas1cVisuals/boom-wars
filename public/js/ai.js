// Archetype-driven Battle Royale AI (zone rotation, red zone evasion, grenade dodge, airdrops & vehicles).
import { WEAPON_DEFS, BODY_HEIGHT } from './config.js';

const dist2D = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
const aiDist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
const between = (a, b, rand) => a + (b - a) * rand();

export function updateBots(ctx, dt) {
  const { T, bots, player, remotePlayers, physics, world, zone, airdrops, redZone, grenades, vehicles, settings, aiTime, combatStarted, elapsed } = ctx;
  const senseCandidates = [];

  const getAllTargets = (exclude) => {
    senseCandidates.length = 0;
    if (player && player !== exclude && player.alive && player.airState === 'ground') senseCandidates.push(player);
    for (const r of remotePlayers.values()) {
      if (r !== exclude && r.alive && r.airState === 'ground') senseCandidates.push(r);
    }
    for (let i = 0; i < bots.length; i++) {
      const e = bots[i];
      if (e !== exclude && e.alive && e.airState === 'ground') senseCandidates.push(e);
    }
    return senseCandidates;
  };

  const outsideZone = (x, z, margin = 0) => Math.hypot(x - zone.x, z - zone.z) > zone.radius - margin;

  const abandonCar = b => {
    const a = b.brain;
    if (a.claim && a.claim.reservedBy === b) a.claim.reservedBy = null;
    a.claim = null;
  };

  const carAvailable = (v, b = null) =>
    !v.destroyed && v !== ctx.getDrivenVehicle() && !v.remoteDriverId &&
    (!v.npcDriver || !v.npcDriver.alive) &&
    (!v.reservedBy || !v.reservedBy.alive || v.reservationUntil < aiTime || v.reservedBy === b) &&
    Math.abs(v.speed) < 0.15;

  const usableDoor = (e, v) => {
    let best = null, bestD = Infinity;
    for (const side of [-1, 1]) {
      const px = v.pos.x + v.cos * (side * 2.14) + v.sin * (-0.1);
      const pz = v.pos.z - v.sin * (side * 2.14) + v.cos * (-0.1);
      if (physics.free(px, pz, 0.46, 0)) {
        const d = dist2D(e.pos.x, e.pos.z, px, pz);
        if (d < bestD) { bestD = d; best = new T.Vector3(px, 0.05, pz); }
      }
    }
    return best;
  };

  const chooseGoal = (b, urgent) => {
    const a = b.brain;
    const t = a.target && a.target.alive && a.target.airState === 'ground' ? a.target : null;
    a.heal = 0;
    const limit = Math.max(0, Math.min(210, zone.radius - (urgent ? 20 : 4)));

    // Flee red zone if inside
    if (redZone && dist2D(b.pos.x, b.pos.z, redZone.x, redZone.z) < redZone.radius + 6) {
      const ang = Math.atan2(b.pos.x - redZone.x, b.pos.z - redZone.z);
      a.goal = new T.Vector3(redZone.x + Math.sin(ang) * (redZone.radius + 16), 0.05, redZone.z + Math.cos(ang) * (redZone.radius + 16));
      a.path.length = 0; a.pathAt = 0; a.decisionAt = aiTime + 1.2; return;
    }

    // Contest nearby landed airdrop
    if (!urgent && airdrops.length) {
      for (let i = 0; i < airdrops.length; i++) {
        const d = airdrops[i];
        if (d.landed && !d.claimed && !outsideZone(d.pos.x, d.pos.z, 10) && aiDist(b.pos, d.pos) < 55) {
          a.goal = new T.Vector3(d.pos.x + between(-3, 3, ctx.rand), 0.05, d.pos.z + between(-3, 3, ctx.rand));
          a.path.length = 0; a.pathAt = 0; a.decisionAt = aiTime + 1.5; return;
        }
      }
    }

    let best = null, bestScore = Infinity;
    const prefDist = a.weaponId === 3 ? 6 : a.weaponId === 4 ? 34 : 14;
    const tryCand = (px, pz) => {
      if (Math.hypot(px - zone.x, pz - zone.z) > limit) return;
      if (!physics.free(px, pz, 0.48, 0.05) || !physics.aiClearXZ(px, pz, px, pz)) return;
      const d = dist2D(b.pos.x, b.pos.z, px, pz);
      const eng = t && !urgent ? dist2D(t.pos.x, t.pos.z, px, pz) : 0;
      const score = d + Math.abs(eng - prefDist) * 0.45;
      if (score < bestScore) { bestScore = score; best = new T.Vector3(px, 0.05, pz); }
    };

    if (urgent || !t) {
      const ang = Math.atan2(b.pos.x - zone.x, b.pos.z - zone.z);
      const r = Math.min(limit, urgent ? Math.hypot(b.pos.x - zone.x, b.pos.z - zone.z) * 0.72 : 24);
      for (const off of [0, 0.38, -0.38, 0.75, -0.75, 1.35, -1.35, Math.PI]) tryCand(zone.x + Math.sin(ang + off) * r, zone.z + Math.cos(ang + off) * r);
      tryCand(zone.x, zone.z);
    } else {
      const dir = Math.atan2(b.pos.x - t.pos.x, b.pos.z - t.pos.z);
      const ring = a.weaponId === 3 ? [5, 9, 3] : a.weaponId === 4 ? [32, 22, 14] : [14, 9, 4];
      for (const r of ring) for (const off of [0, 0.6, -0.6, 1.2, -1.2, Math.PI]) tryCand(t.pos.x + Math.sin(dir + off) * r, t.pos.z + Math.cos(dir + off) * r);
    }

    if (!best) {
      const curD2 = (b.pos.x - zone.x) ** 2 + (b.pos.z - zone.z) ** 2;
      for (let i = 0; i < 12; i++) {
        const ang = b.avoid + i * Math.PI / 6;
        const px = b.pos.x + Math.sin(ang) * 6, pz = b.pos.z + Math.cos(ang) * 6;
        if (physics.free(px, pz, 0.48, 0.05) && physics.aiClearXZ(b.pos.x, b.pos.z, px, pz) && (!urgent || (px - zone.x) ** 2 + (pz - zone.z) ** 2 < curD2)) {
          best = new T.Vector3(px, 0.05, pz); break;
        }
      }
    }
    a.goal = best || b.pos.clone();
    a.path.length = 0; a.pathAt = 0;
    a.decisionAt = aiTime + between(0.7, 1.2, ctx.rand);
  };

  const senseThreats = b => {
    const a = b.brain;
    a.senseAt = aiTime + between(0.32, 0.58, ctx.rand);
    const list = getAllTargets(b);
    list.sort((p, q) => aiDist(b.pos, p.pos) - aiDist(b.pos, q.pos));
    let target = null, bestRank = Infinity;
    const maxSight = a.weaponId === 4 ? 105 : 70;
    const checkN = Math.min(6, list.length);
    for (let i = 0; i < checkN; i++) {
      const e = list[i], d = aiDist(b.pos, e.pos);
      if (d > maxSight || !physics.canSee(b, e, aiTime)) continue;
      const rank = d - (e === a.target ? 6 : 0);
      if (rank < bestRank) { bestRank = rank; target = e; }
    }
    const vis = !!target;
    if (!target) target = list[0] || null;
    if (a.target !== target) { a.reactionAt = aiTime + (aiTime - a.landed < 0.2 ? 0 : between(0.14, 0.34, ctx.rand)); a.decisionAt = 0; }
    a.target = target; a.visible = vis;
    if (target) { a.memory = target.pos.clone(); a.rememberUntil = aiTime + 4.5; }
  };

  const moveSmartBot = (b, goal, speed) => {
    const a = b.brain; b.speed = 0;
    if (!goal || aiDist(b.pos, goal) < 0.45) return;
    let wp = goal;
    if (b.pos.y < 0.3) {
      if (aiTime >= a.pathAt && ctx.canPlanFoot()) {
        ctx.useFootBudget();
        a.path = physics.aiRoute(b.pos, goal, null);
        a.pathAt = aiTime + between(1.4, 2.3, ctx.rand);
      }
      while (a.path.length && aiDist(b.pos, a.path[0]) < 0.5) a.path.shift();
      if (a.path.length) {
        if (a.path.length > 1 && aiDist(b.pos, a.path[1]) < 8 && physics.aiClearXZ(b.pos.x, b.pos.z, a.path[1].x, a.path[1].z)) a.path.shift();
        wp = a.path[0];
      } else if (!physics.aiClearXZ(b.pos.x, b.pos.z, goal.x, goal.z)) { a.stuck += dt; return; }
    }
    const dx = wp.x - b.pos.x, dz = wp.z - b.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.05) return;
    let best = -Infinity, mx = 0, mz = 0;
    for (const turn of [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4]) {
      const ct = Math.cos(turn), st = Math.sin(turn);
      const x = (dx * ct - dz * st) / d, z = (dx * st + dz * ct) / d;
      const px = b.pos.x + x * 0.65, pz = b.pos.z + z * 0.65;
      if (!physics.free(px, pz, 0.45, b.pos.y)) continue;
      let score = 2 * ct;
      for (let i = 0; i < bots.length; i++) {
        const o = bots[i];
        if (o !== b && o.alive && o.airState === 'ground' && Math.abs(o.pos.y - b.pos.y) < 1 && dist2D(o.pos.x, o.pos.z, px, pz) < 0.85) score -= 5;
      }
      if (score > best) { best = score; mx = x; mz = z; }
    }
    if (best > -0.5) {
      ctx.moveEntity(b, mx * Math.min(speed, d / dt), mz * Math.min(speed, d / dt), dt);
      if (b.speed > 0.1) b.model.root.rotation.y += wrapAngle(Math.atan2(-mx, -mz) - b.model.root.rotation.y) * (1 - Math.exp(-dt * 9));
    }
    a.stuck = b.speed < 0.15 ? a.stuck + dt : Math.max(0, a.stuck - dt * 2);
    if (a.stuck > 2) { a.pathAt = 0; a.path.length = 0; }
    if (a.stuck > 5) { abandonCar(b); a.vehicleAfter = aiTime + 10; chooseGoal(b, true); a.stuck = 0; }
  };

  const tryBotFire = b => {
    const a = b.brain, t = a.target, w = WEAPON_DEFS[a.weaponId];
    if (!b.alive || b.airState !== 'ground' || a.vehicle) return false;
    if (a.reloadUntil) { if (aiTime < a.reloadUntil) return false; a.reloadUntil = 0; a.mag = w.size; }
    const maxR = a.weaponId === 3 ? 24 : a.weaponId === 4 ? 105 : 68;
    if (!t || !t.alive || t.airState !== 'ground' || !a.visible || aiTime < a.reactionAt || b.cooldown > 0 || aiTime < a.burstUntil || aiDist(b.pos, t.pos) > maxR) return false;
    if (!physics.canSee(b, t, aiTime)) return false;
    if (a.mag <= 0) { a.reloadUntil = aiTime + w.reload + 0.5; return false; }

    b.model.root.rotation.y = Math.atan2(b.pos.x - t.pos.x, b.pos.z - t.pos.z);
    b.model.root.updateMatrixWorld();
    const diff = settings.difficulty || 'normal';
    const mult = diff === 'easy' ? 0.72 : diff === 'hard' ? 1.18 : 1;
    const baseSpread = a.weaponId === 3 ? 0.075 : a.weaponId === 4 ? 0.018 : a.weaponId === 2 ? 0.036 : 0.028;
    const spread = baseSpread * (diff === 'easy' ? 1.45 : diff === 'hard' ? 0.68 : 1);
    const dmg = (a.weaponId === 3 ? 5 : a.weaponId === 4 ? 26 : a.weaponId === 2 ? 6.5 : 9) * mult;
    const pellets = a.weaponId === 3 ? 4 : 1;

    ctx.botShoot(b, t, w, dmg, spread, pellets, maxR + 8);
    a.mag--; a.shots++;
    const delay = a.weaponId === 3 ? 0.95 : a.weaponId === 4 ? 1.65 : a.weaponId === 2 ? 0.24 : 0.34;
    b.cooldown = delay * (diff === 'easy' ? 1.3 : diff === 'hard' ? 0.75 : 1);
    if (a.shots >= (a.weaponId === 3 || a.weaponId === 4 ? 1 : 4)) { a.shots = 0; a.burstUntil = aiTime + between(0.55, 1.15, ctx.rand); }
    return true;
  };

  for (let i = 0; i < bots.length; i++) {
    const b = bots[i];
    if (!b.alive) continue;
    const a = b.brain;

    if (b.airState !== 'ground') {
      if (b.airState === 'plane') continue;
      const dx = b.landingTarget.x - b.pos.x, dz = b.landingTarget.z - b.pos.z;
      const div = Math.max(8, Math.hypot(dx, dz));
      ctx.descendEntity(b, dt, dx / div, dz / div);
      continue;
    }

    if (a.landed < 0) { a.landed = aiTime; a.senseAt = 0; a.decisionAt = 0; b.cooldown = 0; }
    b.cooldown = Math.max(0, b.cooldown - dt);
    b.barTime = Math.max(0, b.barTime - dt);

    if (combatStarted && outsideZone(b.pos.x, b.pos.z)) {
      ctx.damageEntity(b, (zone.phase >= 5 ? 16 : zone.phase >= 3 ? 8 : 3.5) * dt, null, true);
      if (!b.alive) continue;
    }

    // Evade live frag grenades
    let fledGrenade = false;
    for (let gi = 0; gi < grenades.length; gi++) {
      const g = grenades[gi];
      if (g.kind !== 'frag') continue;
      const d = aiDist(b.pos, g.pos);
      if (d < 10.5) {
        const inv = 1 / Math.max(0.1, d);
        ctx.moveEntity(b, (b.pos.x - g.pos.x) * inv * 6.0, (b.pos.z - g.pos.z) * inv * 6.0, dt);
        ctx.bodyPhysics(b, dt);
        ctx.animateEntity(b, dt);
        fledGrenade = true; break;
      }
    }
    if (fledGrenade) continue;

    if (a.vehicle) {
      const v = a.vehicle;
      if (v.destroyed) { a.vehicle = null; continue; }
      const stop = !a.driveGoal || zone.radius < 30 || aiTime - a.rideAt > 24 || aiDist(v.pos, a.driveGoal) < 6;
      if (stop) {
        v.speed = Math.sign(v.speed) * Math.max(0, Math.abs(v.speed) - 16 * dt);
        if (Math.abs(v.speed) < 0.2) {
          v.npcDriver = null; v.speed = v.steer = 0; a.vehicle = null; a.vehicleAfter = aiTime + 22;
          const exit = new T.Vector3(v.pos.x + v.cos * -2.2, 0.05, v.pos.z - v.sin * -2.2);
          b.pos.copy(physics.free(exit.x, exit.z, 0.45, 0) ? exit : new T.Vector3(v.pos.x, 0.05, v.pos.z + 3.2));
          b.model.gun.visible = true; b.model.left.rotation.x = b.model.right.rotation.x = 0;
          chooseGoal(b, false);
        } else ctx.seatInVehicle(b, v);
      } else {
        const angTo = Math.atan2(v.pos.x - a.driveGoal.x, v.pos.z - a.driveGoal.z);
        const diff = wrapAngle(angTo - v.angle);
        v.steer += (Math.max(-0.42, Math.min(0.42, diff * 0.8)) - v.steer) * (1 - Math.exp(-dt * 6));
        v.speed = Math.min(13, v.speed + 6 * dt);
        const nextA = v.angle + v.speed / 2.92 * Math.tan(v.steer) * dt;
        const nx = v.pos.x - Math.sin(nextA) * v.speed * dt;
        const nz = v.pos.z - Math.cos(nextA) * v.speed * dt;
        if (physics.vehiclePoseClear(v, nx, nz, nextA)) {
          v.pos.set(nx, 0, nz); v.angle = nextA; v.cos = Math.cos(nextA); v.sin = Math.sin(nextA);
          v.travel += v.speed * dt; v.root.position.copy(v.pos); v.root.rotation.y = v.angle;
          for (let wi = 0; wi < v.wheels.length; wi++) { const w = v.wheels[wi]; w.pivot.rotation.y = w.front ? v.steer : 0; w.roll.rotation.x = -v.travel / 0.52; }
        } else { v.speed = 0; a.driveGoal = null; }
        ctx.seatInVehicle(b, v);
      }
      ctx.animateEntity(b, dt);
      continue;
    }

    if (aiTime >= a.senseAt || (a.target && !a.target.alive)) senseThreats(b);
    const distToZ = Math.hypot(b.pos.x - zone.x, b.pos.z - zone.z);
    const urgent = distToZ > zone.radius - 16;
    const recent = aiTime - a.lastHurt < 3.2;
    const t = a.target && a.target.alive && a.target.airState === 'ground' ? a.target : null;
    const d = t ? aiDist(b.pos, t.pos) : Infinity;

    // Walk off house roofs
    if (b.pos.y > 1.5) {
      const h = world.houseAt({ x: b.pos.x, y: 0.05, z: b.pos.z });
      const goal = h ? new T.Vector3(h.x + (b.pos.x >= h.x ? 1 : -1) * (h.w / 2 + 2), 0.05, b.pos.z) : a.goal;
      moveSmartBot(b, goal, 4.4); ctx.bodyPhysics(b, dt); ctx.animateEntity(b, dt); tryBotFire(b); continue;
    }

    // Grab an escape vehicle when very far from safe zone
    if (!a.claim && aiTime - a.landed > 5 && aiTime >= a.vehicleAfter && zone.radius > 45 && urgent && distToZ > 65 && !world.houseAt(b.pos)) {
      for (let vi = 0; vi < vehicles.length; vi++) {
        const v = vehicles[vi];
        if (!carAvailable(v, b) || aiDist(v.pos, b.pos) > 36) continue;
        const door = usableDoor(b, v);
        if (door) { v.reservedBy = b; v.reservationUntil = aiTime + 12; a.claim = v; a.claimUntil = aiTime + 12; a.vehicleAfter = aiTime + 8; break; }
      }
    }
    if (a.claim) {
      const v = a.claim;
      const door = usableDoor(b, v);
      if (!carAvailable(v, b) || aiTime > a.claimUntil || !door) { abandonCar(b); }
      else {
        moveSmartBot(b, door, 5.4);
        if (aiDist(b.pos, door) < 1.2) {
          abandonCar(b); v.npcDriver = b; a.vehicle = v; a.rideAt = aiTime;
          a.driveGoal = new T.Vector3(zone.nextX + between(-25, 25, ctx.rand), 0, zone.nextZ + between(-25, 25, ctx.rand));
          ctx.seatInVehicle(b, v); continue;
        }
        ctx.bodyPhysics(b, dt); ctx.animateEntity(b, dt); tryBotFire(b); continue;
      }
    }

    // Heal if hurt and out of sight
    if (b.hp < b.maxHp * 0.45 && b.medkits > 0 && !urgent && !a.visible && !recent && d > 30 && !world.houseAt(b.pos)) {
      b.speed = 0; a.heal += dt;
      if (a.heal >= 2.6) { b.medkits--; b.hp = Math.min(b.maxHp, b.hp + 55); a.heal = 0; a.decisionAt = 0; }
      ctx.bodyPhysics(b, dt); ctx.animateEntity(b, dt); continue;
    }
    a.heal = 0;

    if (t && a.visible && d < (a.weaponId === 4 ? 46 : 26) && !urgent) {
      a.path.length = 0;
      const dx = t.pos.x - b.pos.x, dz = t.pos.z - b.pos.z, dist = Math.max(0.1, Math.hypot(dx, dz));
      const sign = Math.sin(aiTime * 0.8 + b.avoid) >= 0 ? 1 : -1;
      const radial = d < (a.weaponId === 3 ? 4 : 9) ? -1 : d > (a.weaponId === 4 ? 36 : 20) ? 0.65 : 0;
      let mx = (dz / dist) * sign + (dx / dist) * radial, mz = (-dx / dist) * sign + (dz / dist) * radial;
      const n = Math.hypot(mx, mz) || 1; mx /= n; mz /= n;
      ctx.moveEntity(b, mx * 2.7, mz * 2.7, dt);
    } else {
      if (!a.goal || aiTime >= a.decisionAt || aiDist(b.pos, a.goal) < 1.2) chooseGoal(b, urgent);
      moveSmartBot(b, a.goal, urgent ? 5.6 : t ? 4.8 : 4.0);
    }
    if (t && a.visible) b.model.root.rotation.y = Math.atan2(b.pos.x - t.pos.x, b.pos.z - t.pos.z);
    ctx.bodyPhysics(b, dt);
    ctx.animateEntity(b, dt);
    b.model.root.updateMatrixWorld();
    tryBotFire(b);
  }
}
