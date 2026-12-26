'use strict';

const PACE_CONFIG = {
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

const START_RADIUS = 320;

function lerp(a, b, t) { return a + (b - a) * t; }

function computeZoneState(elapsed, paceKey, tx, tz) {
  const pace = PACE_CONFIG[paceKey] || PACE_CONFIG.standard;
  const phases = pace.phases;
  let tCursor = 0;
  let prevR = START_RADIUS, prevX = 0, prevZ = 0;
  for (let i = 0; i < phases.length; i++) {
    const p = phases[i];
    const frac = (i + 1) / phases.length;
    const nextX = tx * frac;
    const nextZ = tz * frac;
    if (elapsed < tCursor + p.wait) {
      return {
        phase: i + 1, shrinking: false,
        remain: tCursor + p.wait - elapsed,
        radius: prevR, x: prevX, z: prevZ,
        nextRadius: p.radius, nextX, nextZ
      };
    }
    tCursor += p.wait;
    if (elapsed < tCursor + p.shrink) {
      const k = (elapsed - tCursor) / p.shrink;
      return {
        phase: i + 1, shrinking: true,
        remain: tCursor + p.shrink - elapsed,
        radius: lerp(prevR, p.radius, k), x: lerp(prevX, nextX, k), z: lerp(prevZ, nextZ, k),
        nextRadius: p.radius, nextX, nextZ
      };
    }
    tCursor += p.shrink;
    prevR = p.radius; prevX = nextX; prevZ = nextZ;
  }
  return { phase: phases.length, shrinking: true, remain: 0, radius: 0, x: tx, z: tz, nextRadius: 0, nextX: tx, nextZ: tz };
}

class Room {
  constructor(code, hostId) {
    this.code = code;
    this.hostId = hostId;
    this.clients = new Map(); // id -> { ws, id, name, team, ready, alive, hp, shield, kills, state }
    this.settings = {
      pace: 'standard',
      lobbySize: 36,
      difficulty: 'normal',
      botBackfill: true,
      redZone: true,
      friendlyFire: false,
      timeOfDay: 'golden',
      teamMode: 'solo'
    };
    this.phase = 'lobby'; // lobby | playing | ended
    this.seed = 0;
    this.elapsed = 0;
    this.zoneTargetX = 0;
    this.zoneTargetZ = 0;
    this.airdrops = [];
    this.nextAirdropAt = 55;
    this.redZone = null;
    this.nextRedZoneAt = 48;
    this.takenLoot = new Set();
    this.vehicles = new Map();
    this.tickTimer = null;
    this.stateTimer = null;
    this.lastTick = Date.now();
    this.createdAt = Date.now();
  }

  addClient(ws, name) {
    const cleanName = String(name || 'OPERATOR').replace(/[^\w\- ]/g, '').trim().slice(0, 16) || `OP-${ws.id.slice(0, 4)}`;
    const member = {
      ws,
      id: ws.id,
      name: cleanName,
      team: this.settings.teamMode === 'squad' ? 1 : this.clients.size + 1,
      ready: false,
      alive: true,
      hp: 200,
      shield: 0,
      kills: 0,
      state: { x: 0, y: 80, z: 0, yaw: 0, pitch: 0, stance: 'stand', lean: 0, airState: 'plane', weapon: 0, speed: 0, vehicleId: -1 }
    };
    this.clients.set(ws.id, member);
    if (!this.hostId || !this.clients.has(this.hostId)) this.hostId = ws.id;
    this.broadcastLobby();
    return member;
  }

  removeClient(id) {
    const wasHost = this.hostId === id;
    const member = this.clients.get(id);
    this.clients.delete(id);
    if (this.clients.size === 0) {
      this.stopTimers();
      return;
    }
    if (wasHost) this.hostId = this.clients.keys().next().value;
    // Free any vehicle owned by disconnected player
    for (const [vid, v] of this.vehicles) {
      if (v.driverId === id) v.driverId = null;
    }
    this.broadcast({ type: 'player_left', id, name: member ? member.name : 'Player' });
    this.broadcastLobby();
  }

  updateSettings(senderId, patch) {
    if (senderId !== this.hostId || this.phase === 'playing') return;
    if (patch.pace && PACE_CONFIG[patch.pace]) this.settings.pace = patch.pace;
    if ([20, 36, 60].includes(Number(patch.lobbySize))) this.settings.lobbySize = Number(patch.lobbySize);
    if (['easy', 'normal', 'hard'].includes(patch.difficulty)) this.settings.difficulty = patch.difficulty;
    if (typeof patch.botBackfill === 'boolean') this.settings.botBackfill = patch.botBackfill;
    if (typeof patch.redZone === 'boolean') this.settings.redZone = patch.redZone;
    if (typeof patch.friendlyFire === 'boolean') this.settings.friendlyFire = patch.friendlyFire;
    if (['noon', 'golden', 'dusk', 'overcast'].includes(patch.timeOfDay)) this.settings.timeOfDay = patch.timeOfDay;
    if (['solo', 'squad'].includes(patch.teamMode)) {
      this.settings.teamMode = patch.teamMode;
      let idx = 1;
      for (const m of this.clients.values()) m.team = patch.teamMode === 'squad' ? 1 : idx++;
    }
    this.broadcastLobby();
  }

  startMatch(senderId) {
    if (senderId !== this.hostId || this.phase === 'playing') return;
    this.phase = 'playing';
    this.seed = ((Math.random() * 0xffffffff) >>> 0) || 481516;
    this.elapsed = 0;
    const ang = Math.random() * Math.PI * 2;
    const rad = 25 + Math.random() * 68;
    this.zoneTargetX = Math.cos(ang) * rad;
    this.zoneTargetZ = Math.sin(ang) * rad;
    this.airdrops = [];
    this.nextAirdropAt = this.settings.pace === 'blitz' ? 32 : this.settings.pace === 'full' ? 75 : 52;
    this.redZone = null;
    this.nextRedZoneAt = this.settings.pace === 'blitz' ? 28 : 48;
    this.takenLoot.clear();
    this.vehicles.clear();

    let teamIdx = 1;
    for (const m of this.clients.values()) {
      m.alive = true;
      m.hp = 200;
      m.shield = 0;
      m.kills = 0;
      m.team = this.settings.teamMode === 'squad' ? 1 : teamIdx++;
      m.state = { x: 0, y: 80, z: 210, yaw: 0, pitch: -.35, stance: 'stand', lean: 0, airState: 'plane', weapon: 0, speed: 0, vehicleId: -1 };
    }

    this.broadcast({
      type: 'match_start',
      seed: this.seed,
      settings: this.settings,
      zoneTargetX: this.zoneTargetX,
      zoneTargetZ: this.zoneTargetZ,
      players: this._rosterSnapshot()
    });

    this.lastTick = Date.now();
    this.stopTimers();
    this.tickTimer = setInterval(() => this._tick(), 250);
    this.stateTimer = setInterval(() => this._broadcastSnapshot(), 50); // 20 Hz state sync
  }

  _tick() {
    if (this.phase !== 'playing') return;
    const now = Date.now();
    const dt = Math.min(1, (now - this.lastTick) / 1000);
    this.lastTick = now;
    this.elapsed += dt;

    const zone = computeZoneState(this.elapsed, this.settings.pace, this.zoneTargetX, this.zoneTargetZ);

    // Mid-match supply airdrops
    if (this.airdrops.length < 3 && this.elapsed >= this.nextAirdropAt && zone.radius > 35) {
      const a = Math.random() * Math.PI * 2;
      const r = 10 + Math.random() * Math.max(12, zone.nextRadius * 0.55);
      const tx = zone.nextX + Math.cos(a) * r;
      const tz = zone.nextZ + Math.sin(a) * r;
      const id = this.airdrops.length + 1;
      this.airdrops.push({ id, tx, tz, claimed: false });
      this.nextAirdropAt = this.elapsed + (this.settings.pace === 'blitz' ? 50 : this.settings.pace === 'full' ? 120 : 80);
      this.broadcast({ type: 'airdrop', id, tx, tz });
    }

    // Red Zone artillery barrage
    if (this.settings.redZone && zone.radius > 45 && this.elapsed >= this.nextRedZoneAt) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * Math.max(18, zone.radius * 0.55);
      const rx = zone.x + Math.cos(a) * r;
      const rz = zone.z + Math.sin(a) * r;
      this.redZone = { x: rx, z: rz, radius: 28, duration: 22, started: this.elapsed };
      this.nextRedZoneAt = this.elapsed + (this.settings.pace === 'blitz' ? 45 : 78);
      this.broadcast({ type: 'red_zone', x: rx, z: rz, radius: 28, duration: 22 });
    }
    if (this.redZone && this.elapsed - this.redZone.started > this.redZone.duration) {
      this.redZone = null;
    }

    this.broadcast({ type: 'clock', elapsed: this.elapsed, zone });
  }

  _broadcastSnapshot() {
    if (this.phase !== 'playing') return;
    const players = [];
    for (const m of this.clients.values()) {
      players.push({
        id: m.id, name: m.name, team: m.team, alive: m.alive, hp: m.hp, shield: m.shield, kills: m.kills, ...m.state
      });
    }
    const vehicles = [];
    for (const [vid, v] of this.vehicles) {
      vehicles.push({ id: vid, ...v });
    }
    this.broadcast({ type: 'snapshot', t: this.elapsed, players, vehicles });
  }

  handleMessage(ws, msg) {
    const member = this.clients.get(ws.id);
    if (!member) return;
    switch (msg.type) {
      case 'ready':
        member.ready = !!msg.ready;
        this.broadcastLobby();
        break;
      case 'settings':
        this.updateSettings(ws.id, msg.settings || {});
        break;
      case 'start':
        this.startMatch(ws.id);
        break;
      case 'return_lobby':
        if (ws.id === this.hostId) {
          this.phase = 'lobby';
          this.stopTimers();
          for (const m of this.clients.values()) { m.ready = false; m.alive = true; }
          this.broadcastLobby();
        }
        break;
      case 'state':
        if (this.phase !== 'playing') return;
        if (msg.state && typeof msg.state === 'object') {
          const s = msg.state;
          member.state.x = Number(s.x) || 0;
          member.state.y = Number(s.y) || 0;
          member.state.z = Number(s.z) || 0;
          member.state.yaw = Number(s.yaw) || 0;
          member.state.pitch = Number(s.pitch) || 0;
          member.state.stance = s.stance === 'prone' ? 'prone' : s.stance === 'crouch' ? 'crouch' : 'stand';
          member.state.lean = Number(s.lean) || 0;
          member.state.airState = s.airState || 'ground';
          member.state.weapon = Number(s.weapon) || 0;
          member.state.speed = Number(s.speed) || 0;
          member.state.vehicleId = Number.isInteger(s.vehicleId) ? s.vehicleId : -1;
          if (Number.isFinite(s.hp)) member.hp = Math.max(0, Math.min(200, s.hp));
          if (Number.isFinite(s.shield)) member.shield = Math.max(0, Math.min(100, s.shield));
        }
        break;
      case 'vehicle':
        if (this.phase !== 'playing' || !Number.isInteger(msg.id)) return;
        const vid = msg.id;
        const cur = this.vehicles.get(vid);
        if (msg.action === 'enter') {
          if (cur && cur.driverId && cur.driverId !== ws.id) return;
          this.vehicles.set(vid, {
            x: Number(msg.x) || 0, z: Number(msg.z) || 0, angle: Number(msg.angle) || 0,
            speed: Number(msg.speed) || 0, hp: Number(msg.hp) || 300, destroyed: !!msg.destroyed, driverId: ws.id
          });
          this.broadcast({ type: 'vehicle_lock', id: vid, driverId: ws.id }, ws.id);
        } else if (msg.action === 'exit') {
          if (cur && cur.driverId === ws.id) cur.driverId = null;
          this.broadcast({ type: 'vehicle_lock', id: vid, driverId: null }, ws.id);
        } else if (msg.action === 'sync') {
          if (!cur || cur.driverId === ws.id || !cur.driverId) {
            this.vehicles.set(vid, {
              x: Number(msg.x) || 0, z: Number(msg.z) || 0, angle: Number(msg.angle) || 0,
              speed: Number(msg.speed) || 0, hp: Number(msg.hp) || 300, destroyed: !!msg.destroyed,
              driverId: cur ? cur.driverId : null
            });
          }
        }
        break;
      case 'shoot':
        this.broadcast({ type: 'shoot', from: ws.id, ox: msg.ox, oy: msg.oy, oz: msg.oz, ex: msg.ex, ey: msg.ey, ez: msg.ez, weapon: msg.weapon }, ws.id);
        break;
      case 'grenade':
        this.broadcast({ type: 'grenade', from: ws.id, kind: msg.kind || 'frag', px: msg.px, py: msg.py, pz: msg.pz, vx: msg.vx, vy: msg.vy, vz: msg.vz }, ws.id);
        break;
      case 'damage': {
        const target = this.clients.get(msg.targetId);
        if (!target || !target.alive) return;
        if (!this.settings.friendlyFire && target.team === member.team && target.id !== member.id) return;
        const dmg = Math.max(0, Math.min(200, Number(msg.amount) || 0));
        target.ws.sendJSON({ type: 'take_damage', fromId: ws.id, fromName: member.name, amount: dmg, weaponTag: msg.weaponTag || '', x: member.state.x, z: member.state.z });
        break;
      }
      case 'elim':
        member.alive = false;
        if (msg.killerId && this.clients.has(msg.killerId) && msg.killerId !== ws.id) {
          this.clients.get(msg.killerId).kills++;
        }
        this.broadcast({ type: 'player_elim', id: ws.id, name: member.name, killerName: msg.killerName || 'ZONE', weaponTag: msg.weaponTag || '' });
        break;
      case 'loot_take':
        if (msg.lootId !== undefined && !this.takenLoot.has(msg.lootId)) {
          this.takenLoot.add(msg.lootId);
          this.broadcast({ type: 'loot_gone', lootId: msg.lootId }, ws.id);
        }
        break;
      case 'airdrop_claim':
        const drop = this.airdrops.find(d => d.id === msg.id);
        if (drop && !drop.claimed) {
          drop.claimed = true;
          this.broadcast({ type: 'airdrop_claimed', id: drop.id, by: member.name });
        }
        break;
      case 'ping':
        this.broadcast({ type: 'ping', from: ws.id, name: member.name, team: member.team, x: Number(msg.x) || 0, z: Number(msg.z) || 0 });
        break;
      case 'chat': {
        const text = String(msg.text || '').trim().slice(0, 140);
        if (text) this.broadcast({ type: 'chat', from: ws.id, name: member.name, text });
        break;
      }
      case 'rtt':
        ws.sendJSON({ type: 'rtt_pong', ts: msg.ts });
        break;
    }
  }

  _rosterSnapshot() {
    const list = [];
    for (const m of this.clients.values()) {
      list.push({ id: m.id, name: m.name, team: m.team, ready: m.ready, isHost: m.id === this.hostId, alive: m.alive });
    }
    return list;
  }

  broadcastLobby() {
    this.broadcast({
      type: 'lobby',
      code: this.code,
      hostId: this.hostId,
      phase: this.phase,
      settings: this.settings,
      players: this._rosterSnapshot()
    });
  }

  broadcast(obj, excludeId = null) {
    const raw = JSON.stringify(obj);
    for (const m of this.clients.values()) {
      if (m.id === excludeId || m.ws.closed) continue;
      m.ws._sendRaw(0x1, Buffer.from(raw, 'utf8'));
    }
  }

  stopTimers() {
    if (this.tickTimer) { clearInterval(this.tickTimer); this.tickTimer = null; }
    if (this.stateTimer) { clearInterval(this.stateTimer); this.stateTimer = null; }
  }
}

module.exports = { Room, PACE_CONFIG, START_RADIUS, computeZoneState };
