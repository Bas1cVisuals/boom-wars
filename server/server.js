'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { handleUpgrade } = require('./ws');
const { Room } = require('./room');
const { getPublicEosConfig, handleEosTokenExchange } = require('./eos_proxy');

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

const rooms = new Map();
const clientRoom = new Map(); // clientId -> { room, ws }

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? makeCode() : code;
}

function getOrCreateRoom(code, hostId) {
  const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || makeCode();
  let room = rooms.get(clean);
  if (!room) {
    room = new Room(clean, hostId);
    rooms.set(clean, room);
  }
  return room;
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()'
};

const server = http.createServer((req, res) => {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size, players: clientRoom.size, eosConfigured: getPublicEosConfig().configured, uptime: Math.round(process.uptime()) }));
    return;
  }

  // Epic Online Services public config & secure server-side OAuth2 PKCE token exchange
  if (urlPath === '/api/eos/config' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(getPublicEosConfig()));
    return;
  }
  if (urlPath === '/api/eos/token' && req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' });
    res.end();
    return;
  }
  if (urlPath === '/api/eos/token' && req.method === 'POST') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 8192) req.destroy();
    });
    req.on('end', () => {
      let body = {};
      try { body = JSON.parse(raw || '{}'); } catch (_) {}
      handleEosTokenExchange(body, res);
    });
    return;
  }

  let relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  let filePath = path.resolve(PUBLIC_DIR, relPath);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404); res.end('Not found'); return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
    });
    fs.createReadStream(filePath).pipe(res);
  });
});

server.on('upgrade', (req, socket) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath !== '/ws' && urlPath !== '/') {
    socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
    socket.destroy();
    return;
  }
  const id = crypto.randomBytes(6).toString('hex');
  const ws = handleUpgrade(req, socket, id);
  if (!ws) return;

  ws.sendJSON({ type: 'welcome', id });
  let msgCount = 0, windowStart = Date.now();

  ws.on('message', raw => {
    // Per-connection rate limit to protect rooms & players from spam/DoS
    const nowMs = Date.now();
    if (nowMs - windowStart >= 1000) { msgCount = 0; windowStart = nowMs; }
    msgCount++;
    if (msgCount > 60) return;

    let msg;
    try { msg = JSON.parse(raw); } catch (_) { return; }
    if (!msg || typeof msg.type !== 'string') return;

    if (msg.type === 'join') {
      const prev = clientRoom.get(id);
      if (prev) {
        prev.room.removeClient(id);
        if (prev.room.clients.size === 0) rooms.delete(prev.room.code);
      }
      const room = getOrCreateRoom(msg.code, id);
      if (room.clients.size >= 16) {
        ws.sendJSON({ type: 'error', message: 'Room is full (max 16 humans per room).' });
        return;
      }
      clientRoom.set(id, { room, ws });
      ws.sendJSON({ type: 'joined', code: room.code, id });
      room.addClient(ws, msg.name);
      return;
    }

    if (msg.type === 'leave') {
      const entry = clientRoom.get(id);
      if (entry) {
        entry.room.removeClient(id);
        if (entry.room.clients.size === 0) rooms.delete(entry.room.code);
        clientRoom.delete(id);
      }
      return;
    }

    const entry = clientRoom.get(id);
    if (entry) entry.room.handleMessage(ws, msg);
  });

  ws.on('close', () => {
    const entry = clientRoom.get(id);
    if (entry) {
      entry.room.removeClient(id);
      if (entry.room.clients.size === 0) rooms.delete(entry.room.code);
      clientRoom.delete(id);
    }
  });
});

// Keepalive ping every 25s (prevents playit.gg idle tunnel drops!)
setInterval(() => {
  for (const entry of clientRoom.values()) {
    if (!entry.ws.closed) entry.ws.ping();
  }
}, 25000);

server.listen(PORT, HOST, () => {
  console.log(`Boom Wars server listening on http://${HOST}:${PORT}`);
  console.log(`WebSocket endpoint: ws://localhost:${PORT}/ws`);
  console.log(`playit.gg ready:    https://wap-antiques.tun.ply.gg  (forward to 127.0.0.1:${PORT})`);
});
