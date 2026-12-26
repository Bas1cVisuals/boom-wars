// Minimap (cached base), Full Tactical Map (M), Inventory (Tab), compass, banners, and debrief.
import { WORLD_RADIUS, POIS, WEAPON_DEFS, LOOT_META } from './config.js';
import { computeCarryWeight, backpackCap } from './entities.js';

export function formatTime(n) {
  n = Math.max(0, Math.floor(n));
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
}

export class HudManager {
  constructor(dom) {
    this.dom = dom;
    this.cache = new WeakMap();
    this.mapBase = null;
    this.mapBaseDpr = 0;
    this.mapBaseSize = 0;
    this.bigMapBase = null;
    this.bigMapBaseSize = 0;
    this.lastFeedKey = '';
    this.lastNearKey = '';
    this.mapView = { zoom: 1, panX: 0, panY: 0 };
  }

  resetMapView() {
    this.mapView.zoom = 1;
    this.mapView.panX = 0;
    this.mapView.panY = 0;
  }

  zoomMap(delta) {
    this.mapView.zoom = Math.max(1, Math.min(4, this.mapView.zoom + delta));
    if (this.mapView.zoom === 1) { this.mapView.panX = 0; this.mapView.panY = 0; }
  }

  panMap(dx, dy, size) {
    const lim = Math.max(0, (this.mapView.zoom - 1) * size * 0.48);
    this.mapView.panX = Math.max(-lim, Math.min(lim, this.mapView.panX + dx));
    this.mapView.panY = Math.max(-lim, Math.min(lim, this.mapView.panY + dy));
  }

  screenToWorldMap(px, py, size) {
    const c = size / 2;
    const s = (size * 0.44) / WORLD_RADIUS;
    const ux = (px - c - this.mapView.panX) / this.mapView.zoom + c;
    const uy = (py - c - this.mapView.panY) / this.mapView.zoom + c;
    return { x: (ux - c) / s, z: (uy - c) / s };
  }

  setText(el, text) {
    if (!el) return;
    const s = String(text);
    let c = this.cache.get(el); if (!c) { c = {}; this.cache.set(el, c); }
    if (c.t !== s) { c.t = s; el.textContent = s; }
  }

  setWidth(el, pct) {
    if (!el) return;
    const s = Math.max(0, Math.min(100, pct)).toFixed(1) + '%';
    let c = this.cache.get(el); if (!c) { c = {}; this.cache.set(el, c); }
    if (c.w !== s) { c.w = s; el.style.width = s; }
  }

  setHidden(el, hidden) { if (el && el.hidden !== !!hidden) el.hidden = !!hidden; }
  setDisabled(el, d) { if (el && el.disabled !== !!d) el.disabled = !!d; }
  setClass(el, cls, on) { if (el && el.classList.contains(cls) !== !!on) el.classList.toggle(cls, !!on); }

  invalidateMapBase() {
    this.mapBase = null;
    this.bigMapBase = null;
  }

  _drawStaticBase(canvas, size, dpr, world, showLabels = false) {
    canvas.width = canvas.height = Math.round(size * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const c = size / 2;
    const s = (size * 0.44) / WORLD_RADIUS;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#152421'; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#6f8166'; ctx.beginPath(); ctx.arc(c, c, WORLD_RADIUS * s, 0, Math.PI * 2); ctx.fill();
    // Oasis
    ctx.fillStyle = '#538a85'; ctx.beginPath(); ctx.arc(c + (-108) * s, c + 86 * s, 16 * s, 0, Math.PI * 2); ctx.fill();
    // Roads & airfield runway + solar farm + military base
    ctx.fillStyle = '#9c967a';
    ctx.fillRect(c - 7 * s, c - 280 * s, 14 * s, 560 * s);
    ctx.fillRect(c - 280 * s, c - 6.5 * s, 560 * s, 13 * s);
    ctx.fillStyle = '#5c5f58';
    ctx.fillRect(c + (-72) * s, c + (-170) * s, 120 * s, 24 * s);
    ctx.fillStyle = '#2c4f6b';
    ctx.fillRect(c + (-69) * s, c + 167 * s, 110 * s, 76 * s);
    ctx.fillStyle = '#4c574d';
    ctx.fillRect(c + 97 * s, c + (-193) * s, 96 * s, 86 * s);
    // Buildings
    ctx.fillStyle = '#2d4034';
    for (let i = 0; i < world.blockers.length; i++) {
      const b = world.blockers[i];
      if (b.maxY > 0.6 && b.minY < 2.2) {
        ctx.fillRect(c + b.minX * s, c + b.minZ * s, Math.max(0.7, b.w * s), Math.max(0.7, b.d * s));
      }
    }
    if (showLabels) {
      // Tactical sector grid A-H / 1-8
      ctx.strokeStyle = 'rgba(232,247,242,0.14)';
      ctx.lineWidth = 0.8;
      const gSize = WORLD_RADIUS * 2 * s;
      const x0 = c - gSize / 2, y0 = c - gSize / 2;
      const step = gSize / 8;
      for (let i = 0; i <= 8; i++) {
        ctx.beginPath(); ctx.moveTo(x0 + i * step, y0); ctx.lineTo(x0 + i * step, y0 + gSize); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x0, y0 + i * step); ctx.lineTo(x0 + gSize, y0 + i * step); ctx.stroke();
      }
      ctx.font = 'bold 9px "Courier New", monospace';
      ctx.fillStyle = 'rgba(232,247,242,0.45)';
      ctx.textAlign = 'center';
      for (let i = 0; i < 8; i++) {
        ctx.fillText('ABCDEFGH'[i], x0 + (i + 0.5) * step, y0 - 4);
        ctx.fillText(String(i + 1), x0 - 8, y0 + (i + 0.5) * step + 3);
      }

      ctx.font = 'bold 10px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(241,239,229,0.9)';
      ctx.strokeStyle = 'rgba(18,30,26,0.88)';
      ctx.lineWidth = 3;
      for (let i = 0; i < POIS.length; i++) {
        const p = POIS[i];
        const px = c + p.x * s, pz = c + p.z * s;
        ctx.strokeText(p.name, px, pz);
        ctx.fillText(p.name, px, pz);
      }
    }
  }

  _drawDynamicOverlay(ctx, size, state) {
    const c = size / 2;
    const s = (size * 0.44) / WORLD_RADIUS;
    const { zone, redZone, player, yaw, bots, remotePlayers, vehicles, airdrops, pings, teamPings, grenades, aircraft, cargoPlane, aiTime } = state;

    // Red Zone warning disk
    if (redZone) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,70,40,0.22)';
      ctx.strokeStyle = '#ff4a2e';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(c + redZone.x * s, c + redZone.z * s, redZone.radius * s, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    // Next safe zone dashed white preview ring
    if (zone.nextRadius > 0.5) {
      ctx.save();
      ctx.strokeStyle = 'rgba(232,247,242,0.82)';
      ctx.lineWidth = 1.3;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(c + zone.nextX * s, c + zone.nextZ * s, zone.nextRadius * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Guiding line when outside safe zone
    if (player && Math.hypot(player.pos.x - zone.x, player.pos.z - zone.z) > zone.radius) {
      ctx.save();
      ctx.strokeStyle = '#ffe0a3';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(c + player.pos.x * s, c + player.pos.z * s);
      ctx.lineTo(c + zone.nextX * s, c + zone.nextZ * s);
      ctx.stroke();
      ctx.restore();
    }

    // Current blue/orange storm zone
    ctx.strokeStyle = '#ff9652';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c + zone.x * s, c + zone.z * s, Math.max(0, zone.radius) * s, 0, Math.PI * 2);
    ctx.stroke();

    // Gunshot pings
    for (let i = 0; i < pings.length; i++) {
      const pg = pings[i], age = aiTime - pg.t;
      if (age > 1.5) continue;
      ctx.strokeStyle = pg.color;
      ctx.globalAlpha = Math.max(0, 1 - age / 1.5);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(c + pg.x * s, c + pg.z * s, 2 + age * 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Vehicles
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      ctx.save();
      ctx.translate(c + v.pos.x * s, c + v.pos.z * s);
      ctx.rotate(-v.angle);
      ctx.fillStyle = v.destroyed ? '#222' : '#17251f';
      ctx.strokeStyle = v.destroyed ? '#666' : v.npcDriver || v.remoteDriverId ? '#ffac78' : '#f1efe5';
      ctx.lineWidth = 1;
      ctx.fillRect(-2.4, -3.5, 4.8, 7);
      ctx.strokeRect(-2.4, -3.5, 4.8, 7);
      ctx.restore();
    }

    // Nearby bots (or all on full map? Only nearby for fair PUBG play!)
    ctx.fillStyle = '#ff8c52';
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i];
      if (!b.alive) continue;
      if (player && Math.hypot(b.pos.x - player.pos.x, b.pos.z - player.pos.z) < 52) {
        ctx.fillRect(c + b.pos.x * s - 1.7, c + b.pos.z * s - 1.7, 3.4, 3.4);
      }
    }

    // Remote multiplayer players (teammates always visible!)
    for (const r of remotePlayers.values()) {
      if (!r.alive) continue;
      const isMate = player && r.team === player.team;
      if (!isMate && player && Math.hypot(r.pos.x - player.pos.x, r.pos.z - player.pos.z) > 65) continue;
      ctx.fillStyle = isMate ? '#5be3d0' : '#ff5a36';
      ctx.beginPath();
      ctx.arc(c + r.pos.x * s, c + r.pos.z * s, isMate ? 4 : 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Supply airdrops (cyan diamond)
    for (let i = 0; i < airdrops.length; i++) {
      const d = airdrops[i];
      if (d.claimed) continue;
      ctx.save();
      ctx.translate(c + d.pos.x * s, c + d.pos.z * s);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#5be3d0';
      ctx.strokeStyle = '#17251f';
      ctx.lineWidth = 1.2;
      ctx.fillRect(-3.8, -3.8, 7.6, 7.6);
      ctx.strokeRect(-3.8, -3.8, 7.6, 7.6);
      ctx.restore();
    }

    // Tactical team pings / map waypoint
    for (let i = 0; i < teamPings.length; i++) {
      const tp = teamPings[i];
      if (aiTime - tp.t > 20) continue;
      const px = c + tp.x * s, pz = c + tp.z * s;
      ctx.strokeStyle = '#ffe066';
      ctx.fillStyle = '#ffe066';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(px, pz, 5, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(px, pz, 2, 0, Math.PI * 2); ctx.fill();
    }

    // Grenades
    for (let i = 0; i < grenades.length; i++) {
      const g = grenades[i];
      ctx.strokeStyle = g.kind === 'smoke' ? '#e8f7f2' : '#ff4a2e';
      ctx.beginPath(); ctx.arc(c + g.pos.x * s, c + g.pos.z * s, 3, 0, Math.PI * 2); ctx.stroke();
    }

    // Planes
    if (aircraft && aircraft.visible) {
      ctx.save(); ctx.strokeStyle = 'rgba(241,239,229,0.75)'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(c, c + WORLD_RADIUS * s); ctx.lineTo(c, c - WORLD_RADIUS * s); ctx.stroke(); ctx.setLineDash([]);
      const py = c + aircraft.position.z * s;
      ctx.fillStyle = '#f1efe5'; ctx.fillRect(c - 1.5, py - 6, 3, 12); ctx.fillRect(c - 7, py - 1, 14, 2.5);
      ctx.restore();
    }
    if (cargoPlane && cargoPlane.visible) {
      const px = c + cargoPlane.position.x * s, py = c + cargoPlane.position.z * s;
      ctx.fillStyle = '#5be3d0'; ctx.fillRect(px - 1.5, py - 5, 3, 10); ctx.fillRect(px - 6, py - 1, 12, 2);
    }

    // Player chevron
    if (player) {
      ctx.save();
      ctx.translate(c + player.pos.x * s, c + player.pos.z * s);
      ctx.rotate(-yaw);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#17251f';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(4.2, 4.2); ctx.lineTo(0, 2); ctx.lineTo(-4.2, 4.2); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  drawMinimap(world, state, size = 162) {
    const canvas = this.dom.map;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (!this.mapBase || this.mapBaseDpr !== dpr || this.mapBaseSize !== size) {
      this.mapBaseDpr = dpr; this.mapBaseSize = size;
      this.mapBase = document.createElement('canvas');
      this._drawStaticBase(this.mapBase, size, dpr, world, false);
    }
    const px = Math.round(size * dpr);
    if (canvas.width !== px || canvas.height !== px) { canvas.width = canvas.height = px; }
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.mapBase, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._drawDynamicOverlay(ctx, size, state);
  }

  drawBigMap(world, state) {
    const canvas = this.dom.bigMapCanvas;
    if (!canvas || this.dom.bigMapOverlay.hidden) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = Math.min(540, Math.floor(Math.min(window.innerWidth - 36, window.innerHeight - 150)));
    if (size < 180) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (!this.bigMapBase || this.bigMapBaseSize !== size) {
      this.bigMapBaseSize = size;
      this.bigMapBase = document.createElement('canvas');
      this._drawStaticBase(this.bigMapBase, size, dpr, world, true);
    }
    const px = Math.round(size * dpr);
    if (canvas.width !== px || canvas.height !== px) { canvas.width = canvas.height = px; }
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    const c = size / 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0f1a17';
    ctx.fillRect(0, 0, size, size);
    ctx.save();
    ctx.translate(c + this.mapView.panX, c + this.mapView.panY);
    ctx.scale(this.mapView.zoom, this.mapView.zoom);
    ctx.translate(-c, -c);
    ctx.drawImage(this.bigMapBase, 0, 0, size, size);
    this._drawDynamicOverlay(ctx, size, state);
    ctx.restore();
    if (this.dom.mapZoomLabel) this.setText(this.dom.mapZoomLabel, `${this.mapView.zoom.toFixed(1)}×`);
  }

  updateKillfeed(feed, aiTime, enabled) {
    this.setHidden(this.dom.killfeed, !enabled);
    if (!enabled) return;
    let key = '';
    const list = [];
    for (let i = 0; i < feed.length; i++) {
      if (aiTime - feed[i].t < 8) { list.push(feed[i].text); key += feed[i].text + '|'; }
    }
    if (key !== this.lastFeedKey) {
      this.lastFeedKey = key;
      this.dom.killfeed.replaceChildren();
      for (let i = 0; i < list.length; i++) {
        const d = document.createElement('div');
        d.textContent = list[i];
        this.dom.killfeed.appendChild(d);
      }
    }
  }

  updateInventory(player, weapons, loot = []) {
    if (!this.dom.invBody || this.dom.invOverlay.hidden) return;
    const cap = backpackCap(player.bagLv);
    const weight = computeCarryWeight(player, weapons);
    this.setText(this.dom.invVest, `LV.${player.vestLv} (${Math.ceil(player.shield)})`);
    this.setText(this.dom.invHelmet, `LV.${player.helmetLv}`);
    if (this.dom.invBag) this.setText(this.dom.invBag, `LV.${player.bagLv}`);
    if (this.dom.invWeightTxt) this.setText(this.dom.invWeightTxt, `${weight} / ${cap}`);
    if (this.dom.invWeightBar) this.setWidth(this.dom.invWeightBar, (weight / cap) * 100);
    if (this.dom.invAttComp) this.setText(this.dom.invAttComp, player.hasComp ? 'EQUIPPED' : 'EMPTY');
    if (this.dom.invAttMag) this.setText(this.dom.invAttMag, player.hasExtMag ? 'EQUIPPED' : 'EMPTY');
    if (this.dom.invAttScope) this.setText(this.dom.invAttScope, player.hasScope ? '4× READY' : 'EMPTY');
    this.setText(this.dom.invMeds, player.medkits);
    this.setText(this.dom.invBandages, player.bandages);
    this.setText(this.dom.invDrinks, player.drinks);
    this.setText(this.dom.invPains, player.painkillers);
    this.setText(this.dom.invFrags, weapons[5].ammo);
    this.setText(this.dom.invSmokes, weapons[6].ammo);

    if (this.dom.invWeapons) {
      let wk = '';
      for (let i = 0; i < 5; i++) wk += `${weapons[i].ammo}/${weapons[i].reserve}|`;
      if (this.lastWeaponsKey !== wk) {
        this.lastWeaponsKey = wk;
        this.dom.invWeapons.replaceChildren();
        for (let i = 0; i < 5; i++) {
          const w = weapons[i];
          const div = document.createElement('div');
          div.className = 'inv-wcard';
          div.innerHTML = `<span>${i + 1}. ${w.name}</span><strong>${w.ammo} / ${w.reserve}</strong>`;
          this.dom.invWeapons.appendChild(div);
        }
      }
    }

    if (this.dom.invNearby) {
      const near = [];
      for (let i = 0; i < loot.length && near.length < 10; i++) {
        const l = loot[i];
        if (!l.active) continue;
        const d = Math.hypot(l.pos.x - player.pos.x, l.pos.z - player.pos.z);
        if (d <= 6.5) near.push({ l, d });
      }
      near.sort((a, b) => a.d - b.d);
      const nk = near.map(n => `${n.l.id}:${n.l.type}`).join('|');
      if (nk !== this.lastNearKey) {
        this.lastNearKey = nk;
        this.dom.invNearby.replaceChildren();
        if (!near.length) {
          const empty = document.createElement('div');
          empty.className = 'inv-empty';
          empty.textContent = 'No loot within 6.5m.';
          this.dom.invNearby.appendChild(empty);
        } else {
          for (const { l, d } of near) {
            const meta = LOOT_META[l.type] || { name: l.type.toUpperCase() };
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'inv-pick';
            b.dataset.pick = String(l.id);
            b.innerHTML = `<span>${meta.name}</span><strong>${d.toFixed(1)}m · TAKE</strong>`;
            this.dom.invNearby.appendChild(b);
          }
        }
      }
    }
  }
}
