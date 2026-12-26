// WebSocket multiplayer client tailored for playit.gg (wap-antiques.tun.ply.gg) and local LAN.
import { DEFAULT_PLAYIT_HOST } from './config.js';

export function detectDefaultServerUrl() {
  if (typeof window !== 'undefined' && window.location && window.location.host && window.location.protocol.startsWith('http')) {
    if (window.location.hostname.endsWith('.github.io')) return `wss://${DEFAULT_PLAYIT_HOST}/ws`;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }
  return `wss://${DEFAULT_PLAYIT_HOST}/ws`;
}

export class NetClient {
  constructor(handlers) {
    this.handlers = handlers || {};
    this.ws = null;
    this.connected = false;
    this.myId = null;
    this.roomCode = null;
    this.isHost = false;
    this.rtt = 0;
    this.rttTimer = null;
    this.stateTimer = null;
    this.players = [];
    this.lastUrl = '';
    this.lastName = '';
    this.lastCode = '';
    this.manualClose = false;
    this.autoReconnect = true;
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
  }

  connect(url, name, roomCode, isReconnect = false) {
    if (!isReconnect) this.disconnect();
    else this._clearTimers();
    this.manualClose = false;
    this.lastUrl = url;
    this.lastName = name;
    this.lastCode = roomCode || '';

    if (typeof window !== 'undefined' && window.location && window.location.protocol === 'https:' && /^ws:\/\//i.test(url)) {
      return Promise.reject(new Error('HTTPS sites block plain ws:// — use wss:// for playit.gg or open locally over http://localhost:8080.'));
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      try {
        this.ws = new WebSocket(url);
      } catch (e) {
        reject(e);
        return;
      }
      const timeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.disconnect();
          reject(new Error('Connection timed out. Check server & playit.gg tunnel.'));
        }
      }, 9000);

      this.ws.onopen = () => {
        this.connected = true;
        this.reconnectAttempts = 0;
        this.send({ type: 'join', name, code: roomCode || '' });
        this.rttTimer = setInterval(() => this.send({ type: 'rtt', ts: performance.now() }), 3000);
        if (this.handlers.onStatus) this.handlers.onStatus('connected', isReconnect ? 'RECONNECTED' : 'CONNECTED');
      };

      this.ws.onmessage = ev => {
        let msg;
        try { msg = JSON.parse(ev.data); } catch (_) { return; }
        if (msg.type === 'welcome') {
          this.myId = msg.id;
        } else if (msg.type === 'joined') {
          this.roomCode = msg.code;
          this.myId = msg.id;
          if (!settled) { settled = true; clearTimeout(timeout); resolve(msg); }
        } else if (msg.type === 'lobby') {
          this.players = msg.players || [];
          this.isHost = msg.hostId === this.myId;
        } else if (msg.type === 'rtt_pong') {
          this.rtt = Math.round(performance.now() - msg.ts);
        } else if (msg.type === 'error' && !settled) {
          settled = true; clearTimeout(timeout);
          reject(new Error(msg.message || 'Server error'));
          return;
        }
        if (this.handlers.onMessage) this.handlers.onMessage(msg);
      };

      this.ws.onerror = () => {
        if (!settled) {
          settled = true; clearTimeout(timeout);
          reject(new Error('Unable to connect to ' + url));
        }
      };

      this.ws.onclose = () => {
        const wasConnected = this.connected;
        this.connected = false;
        this._clearTimers();
        if (wasConnected && !this.manualClose && this.autoReconnect && this.lastUrl && this.reconnectAttempts < 5) {
          this.reconnectAttempts++;
          const delay = Math.min(8000, 1200 * this.reconnectAttempts);
          if (this.handlers.onStatus) this.handlers.onStatus('reconnecting', `RECONNECTING (${this.reconnectAttempts}/5)…`);
          this.reconnectTimer = setTimeout(() => {
            this.connect(this.lastUrl, this.lastName, this.lastCode || this.roomCode || '', true).catch(() => {});
          }, delay);
          return;
        }
        this.roomCode = null;
        this.isHost = false;
        if (this.handlers.onStatus) this.handlers.onStatus('disconnected', wasConnected ? 'DISCONNECTED' : 'OFFLINE');
      };
    });
  }

  _clearTimers() {
    if (this.rttTimer) { clearInterval(this.rttTimer); this.rttTimer = null; }
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
  }

  rttQuality() {
    if (!this.connected) return 'off';
    if (this.rtt <= 80) return 'good';
    if (this.rtt <= 160) return 'ok';
    return 'poor';
  }

  send(obj) {
    if (this.ws && this.ws.readyState === 1) {
      try { this.ws.send(JSON.stringify(obj)); } catch (_) {}
    }
  }

  setReady(ready) { this.send({ type: 'ready', ready }); }
  updateSettings(settings) { this.send({ type: 'settings', settings }); }
  startMatch() { this.send({ type: 'start' }); }
  returnToLobby() { this.send({ type: 'return_lobby' }); }
  sendState(state) { this.send({ type: 'state', state }); }
  sendShoot(ox, oy, oz, ex, ey, ez, weapon) { this.send({ type: 'shoot', ox, oy, oz, ex, ey, ez, weapon }); }
  sendGrenade(kind, px, py, pz, vx, vy, vz) { this.send({ type: 'grenade', kind, px, py, pz, vx, vy, vz }); }
  sendDamage(targetId, amount, weaponTag) { this.send({ type: 'damage', targetId, amount, weaponTag }); }
  sendElim(killerId, killerName, weaponTag) { this.send({ type: 'elim', killerId, killerName, weaponTag }); }
  sendLootTake(lootId) { this.send({ type: 'loot_take', lootId }); }
  sendAirdropClaim(id) { this.send({ type: 'airdrop_claim', id }); }
  sendVehicle(action, v) {
    this.send({ type: 'vehicle', action, id: v.id, x: v.pos.x, z: v.pos.z, angle: v.angle, speed: v.speed, hp: v.hp, destroyed: v.destroyed });
  }
  sendPing(x, z) { this.send({ type: 'ping', x, z }); }
  sendChat(text) { this.send({ type: 'chat', text }); }

  disconnect() {
    this.manualClose = true;
    this._clearTimers();
    if (this.ws) {
      try { this.ws.close(); } catch (_) {}
      this.ws = null;
    }
    this.connected = false;
    this.roomCode = null;
    this.isHost = false;
    this.players = [];
  }
}
