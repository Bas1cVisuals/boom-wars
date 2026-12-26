// Fast spatial-grid collision, 2D DDA raycasting, swept grenades, and typed-array A* navigation.
import { ISLAND_LIMIT, GRID_MIN, GRID_MAX, CELL_SIZE, GRID_N, BODY_HEIGHT, BODY_RADIUS, NAV_N, NAV_STEP, CAR_N, CAR_STEP } from './config.js';

const clamp = (n, a, b) => (n < a ? a : n > b ? b : n);
const DIRS = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];

export function rayAABB(ox, oy, oz, dx, dy, dz, minX, maxX, minY, maxY, minZ, maxZ, maxT) {
  let tMin = 0, tMax = maxT;
  if (Math.abs(dx) < 1e-8) { if (ox < minX || ox > maxX) return -1; }
  else { let t1 = (minX - ox) / dx, t2 = (maxX - ox) / dx; if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; } if (t1 > tMin) tMin = t1; if (t2 < tMax) tMax = t2; if (tMin > tMax) return -1; }
  if (Math.abs(dy) < 1e-8) { if (oy < minY || oy > maxY) return -1; }
  else { let t1 = (minY - oy) / dy, t2 = (maxY - oy) / dy; if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; } if (t1 > tMin) tMin = t1; if (t2 < tMax) tMax = t2; if (tMin > tMax) return -1; }
  if (Math.abs(dz) < 1e-8) { if (oz < minZ || oz > maxZ) return -1; }
  else { let t1 = (minZ - oz) / dz, t2 = (maxZ - oz) / dz; if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; } if (t1 > tMin) tMin = t1; if (t2 < tMax) tMax = t2; if (tMin > tMax) return -1; }
  return tMin;
}

export function crossesRect(ax, az, bx, bz, minX, maxX, minZ, maxZ) {
  let lo = 0, hi = 1;
  let d = bx - ax;
  if (Math.abs(d) < 1e-8) { if (ax < minX || ax > maxX) return false; }
  else { let t0 = (minX - ax) / d, t1 = (maxX - ax) / d; if (t0 > t1) { const tmp = t0; t0 = t1; t1 = tmp; } if (t0 > lo) lo = t0; if (t1 < hi) hi = t1; if (lo > hi) return false; }
  d = bz - az;
  if (Math.abs(d) < 1e-8) { if (az < minZ || az > maxZ) return false; }
  else { let t0 = (minZ - az) / d, t1 = (maxZ - az) / d; if (t0 > t1) { const tmp = t0; t0 = t1; t1 = tmp; } if (t0 > lo) lo = t0; if (t1 < hi) hi = t1; if (lo > hi) return false; }
  return true;
}

export function rectanglesOverlap(ax, az, ac, as, ahw, ahl, bx, bz, bc, bs, bhw, bhl) {
  const dx = bx - ax, dz = bz - az;
  for (let k = 0; k < 4; k++) {
    let nx, nz;
    if (k === 0) { nx = ac; nz = -as; } else if (k === 1) { nx = as; nz = ac; } else if (k === 2) { nx = bc; nz = -bs; } else { nx = bs; nz = bc; }
    if (Math.abs(dx * nx + dz * nz) >= ahw * Math.abs(nx * ac - nz * as) + ahl * Math.abs(nx * as + nz * ac) + bhw * Math.abs(nx * bc - nz * bs) + bhl * Math.abs(nx * bs + nz * bc)) return false;
  }
  return true;
}

export class Physics {
  constructor(T, world) {
    this.T = T;
    this.world = world;
    this.vehicles = [];
    this.smokes = [];
    this.lastHitVehicle = null;
    this.sightCache = new WeakMap();

    // Nav buffers
    this.nav = new Uint8Array(NAV_N * NAV_N);
    this.navMask = new Uint8Array(NAV_N * NAV_N);
    this.navReady = new Uint8Array(NAV_N * NAV_N);
    const maxN = NAV_N * NAV_N;
    this.aG = new Float32Array(maxN);
    this.aParent = new Int32Array(maxN);
    this.aStamp = new Int32Array(maxN);
    this.aClosed = new Int32Array(maxN);
    this.heapId = new Int32Array(maxN);
    this.heapF = new Float32Array(maxN);
    this.searchId = 0;
  }

  rebuildNav() {
    this.navReady.fill(0);
    this.sightCache = new WeakMap();
    const half = Math.floor(NAV_N / 2) * NAV_STEP;
    for (let gz = 0; gz < NAV_N; gz++) {
      const z = gz * NAV_STEP - half, row = gz * NAV_N;
      for (let gx = 0; gx < NAV_N; gx++) {
        this.nav[row + gx] = this.staticFree(gx * NAV_STEP - half, z, 0.46, 0) ? 1 : 0;
      }
    }
  }

  staticFree(x, z, r = BODY_RADIUS, y = 0) {
    if (x * x + z * z > ISLAND_LIMIT * ISLAND_LIMIT) return false;
    const x0 = clamp(Math.floor((x - r - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
    const x1 = clamp(Math.floor((x + r - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
    const z0 = clamp(Math.floor((z - r - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
    const z1 = clamp(Math.floor((z + r - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
    const yLo = y + 0.08, yHi = y + BODY_HEIGHT;
    const grid = this.world.blockerGrid;
    for (let gz = z0; gz <= z1; gz++) {
      const row = gz * GRID_N;
      for (let gx = x0; gx <= x1; gx++) {
        const cell = grid[row + gx];
        for (let i = 0; i < cell.length; i++) {
          const b = cell[i];
          if (yLo < b.maxY && yHi > b.minY + 0.025 && x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r) return false;
        }
      }
    }
    return true;
  }

  vehicleFootFree(x, z, r, y, ignore = null) {
    const yLo = y + 0.08, yHi = y + BODY_HEIGHT;
    for (let vi = 0; vi < this.vehicles.length; vi++) {
      const v = this.vehicles[vi];
      if (v === ignore || y > v.pos.y + v.height || yHi < v.pos.y) continue;
      const dx = x - v.pos.x, dz = z - v.pos.z;
      const lx = dx * v.cos - dz * v.sin, lz = dx * v.sin + dz * v.cos;
      if (Math.abs(lx) > v.halfWidth + r || Math.abs(lz) > v.halfLength + r) continue;
      for (let i = 0; i < v.parts.length; i++) {
        const p = v.parts[i];
        if (yLo < v.pos.y + p.maxY && yHi > v.pos.y + p.minY + 0.025 && lx > p.minX - r && lx < p.maxX + r && lz > p.minZ - r && lz < p.maxZ + r) return false;
      }
    }
    return true;
  }

  free(x, z, r = BODY_RADIUS, y = 0) {
    return this.staticFree(x, z, r, y) && this.vehicleFootFree(x, z, r, y);
  }

  surfaceBelow(x, z, ceiling = 150) {
    let y = 0, ceil = ceiling + 0.002;
    const gx = Math.floor((x - GRID_MIN) / CELL_SIZE);
    const gz = Math.floor((z - GRID_MIN) / CELL_SIZE);
    if (gx >= 0 && gx < GRID_N && gz >= 0 && gz < GRID_N) {
      const cell = this.world.blockerGrid[gz * GRID_N + gx];
      for (let i = 0; i < cell.length; i++) {
        const b = cell[i];
        if (b.maxY <= ceil && b.maxY > y && x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) y = b.maxY;
      }
    }
    for (let vi = 0; vi < this.vehicles.length; vi++) {
      const v = this.vehicles[vi];
      if (v.pos.y > ceil || v.pos.y + v.height <= y) continue;
      const dx = x - v.pos.x, dz = z - v.pos.z;
      const lx = dx * v.cos - dz * v.sin, lz = dx * v.sin + dz * v.cos;
      if (Math.abs(lx) > v.halfWidth || Math.abs(lz) > v.halfLength) continue;
      for (let i = 0; i < v.parts.length; i++) {
        const p = v.parts[i], top = v.pos.y + p.maxY;
        if (top <= ceil && top > y && lx >= p.minX && lx <= p.maxX && lz >= p.minZ && lz <= p.maxZ) y = top;
      }
    }
    return y;
  }

  raycastWorld(ox, oy, oz, dx, dy, dz, maxDist, ignoreVehicle = null, includeVehicles = true, earlyExit = false) {
    let bestT = maxDist;
    this.lastHitVehicle = null;
    let gt0 = 0, gt1 = maxDist;
    if (Math.abs(dx) < 1e-8) { if (ox < GRID_MIN || ox > GRID_MAX) gt1 = -1; }
    else { let t1 = (GRID_MIN - ox) / dx, t2 = (GRID_MAX - ox) / dx; if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; } if (t1 > gt0) gt0 = t1; if (t2 < gt1) gt1 = t2; }
    if (gt0 <= gt1) {
      if (Math.abs(dz) < 1e-8) { if (oz < GRID_MIN || oz > GRID_MAX) gt1 = -1; }
      else { let t1 = (GRID_MIN - oz) / dz, t2 = (GRID_MAX - oz) / dz; if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; } if (t1 > gt0) gt0 = t1; if (t2 < gt1) gt1 = t2; }
    }
    if (gt0 <= gt1) {
      const stamp = this.world.nextStamp();
      const bStamp = this.world.blockerStamp;
      const grid = this.world.blockerGrid;
      const sx = ox + dx * gt0, sz = oz + dz * gt0;
      let cx = clamp(Math.floor((sx - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
      let cz = clamp(Math.floor((sz - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
      const stepX = dx > 1e-8 ? 1 : dx < -1e-8 ? -1 : 0;
      const stepZ = dz > 1e-8 ? 1 : dz < -1e-8 ? -1 : 0;
      const tDeltaX = stepX !== 0 ? Math.abs(CELL_SIZE / dx) : Infinity;
      const tDeltaZ = stepZ !== 0 ? Math.abs(CELL_SIZE / dz) : Infinity;
      let tMaxX = stepX > 0 ? (GRID_MIN + (cx + 1) * CELL_SIZE - ox) / dx : stepX < 0 ? (GRID_MIN + cx * CELL_SIZE - ox) / dx : Infinity;
      let tMaxZ = stepZ > 0 ? (GRID_MIN + (cz + 1) * CELL_SIZE - oz) / dz : stepZ < 0 ? (GRID_MIN + cz * CELL_SIZE - oz) / dz : Infinity;
      for (let iter = 0; iter < GRID_N * 3; iter++) {
        const cell = grid[cz * GRID_N + cx];
        for (let i = 0; i < cell.length; i++) {
          const b = cell[i];
          if (bStamp[b.id] === stamp) continue;
          bStamp[b.id] = stamp;
          const t = rayAABB(ox, oy, oz, dx, dy, dz, b.minX, b.maxX, b.minY, b.maxY, b.minZ, b.maxZ, bestT);
          if (t >= 0 && t < bestT) { bestT = t; if (earlyExit) return bestT; }
        }
        const nextT = tMaxX < tMaxZ ? tMaxX : tMaxZ;
        if (nextT > bestT || nextT > gt1) break;
        if (tMaxX < tMaxZ) { cx += stepX; tMaxX += tDeltaX; if (cx < 0 || cx >= GRID_N) break; }
        else { cz += stepZ; tMaxZ += tDeltaZ; if (cz < 0 || cz >= GRID_N) break; }
      }
    }
    if (includeVehicles) {
      for (let vi = 0; vi < this.vehicles.length; vi++) {
        const v = this.vehicles[vi];
        if (v === ignoreVehicle) continue;
        const rx = ox - v.pos.x, ry = oy - v.pos.y, rz = oz - v.pos.z;
        const lox = rx * v.cos - rz * v.sin, loz = rx * v.sin + rz * v.cos;
        const ldx = dx * v.cos - dz * v.sin, ldz = dx * v.sin + dz * v.cos;
        if (rayAABB(lox, ry, loz, ldx, dy, ldz, -v.halfWidth, v.halfWidth, 0, v.height, -v.halfLength, v.halfLength, bestT) < 0) continue;
        for (let i = 0; i < v.parts.length; i++) {
          const p = v.parts[i];
          const t = rayAABB(lox, ry, loz, ldx, dy, ldz, p.minX, p.maxX, p.minY, p.maxY, p.minZ, p.maxZ, bestT);
          if (t >= 0 && t < bestT) { bestT = t; this.lastHitVehicle = v; if (earlyExit) return bestT; }
        }
      }
    }
    return bestT;
  }

  rayClearXYZ(ax, ay, az, bx, by, bz, ignoreVehicle = null, includeVehicles = true, checkSmoke = false) {
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const d = Math.hypot(dx, dy, dz);
    if (d < 0.1) return true;
    const limit = d - 0.05, inv = 1 / d;
    if (checkSmoke && this.smokes.length) {
      for (let i = 0; i < this.smokes.length; i++) {
        const s = this.smokes[i];
        const t = clamp(((s.pos.x - ax) * dx + (s.pos.z - az) * dz) / (dx * dx + dz * dz + 1e-6), 0, 1);
        const cx = ax + dx * t - s.pos.x, cz = az + dz * t - s.pos.z;
        if (cx * cx + cz * cz < s.radius * s.radius) return false;
      }
    }
    return this.raycastWorld(ax, ay, az, dx * inv, dy * inv, dz * inv, limit, ignoreVehicle, includeVehicles, true) >= limit;
  }

  canSee(a, b, aiTime) {
    let entries = this.sightCache.get(a);
    if (!entries) { entries = new WeakMap(); this.sightCache.set(a, entries); }
    const item = entries.get(b);
    if (item && item.until > aiTime) {
      const dax = a.pos.x - item.ax, daz = a.pos.z - item.az;
      const dbx = b.pos.x - item.bx, dbz = b.pos.z - item.bz;
      if (dax * dax + daz * daz < 0.36 && dbx * dbx + dbz * dbz < 0.36) return item.visible;
    }
    const vis = this.rayClearXYZ(a.pos.x, a.pos.y + 1.5, a.pos.z, b.pos.x, b.pos.y + 1.3, b.pos.z, null, true, true);
    entries.set(b, { until: aiTime + 0.1, ax: a.pos.x, az: a.pos.z, bx: b.pos.x, bz: b.pos.z, visible: vis });
    return vis;
  }

  aiClearXZ(ax, az, bx, bz, r = 0.46, height = BODY_HEIGHT, ignore = null, includeCars = true) {
    const lim = ISLAND_LIMIT - r;
    if (ax * ax + az * az > lim * lim || bx * bx + bz * bz > lim * lim) return false;
    const minX = Math.min(ax, bx) - r, maxX = Math.max(ax, bx) + r;
    const minZ = Math.min(az, bz) - r, maxZ = Math.max(az, bz) + r;
    const x0 = clamp(Math.floor((minX - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
    const x1 = clamp(Math.floor((maxX - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
    const z0 = clamp(Math.floor((minZ - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
    const z1 = clamp(Math.floor((maxZ - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
    const hLim = height + 0.04;
    const grid = this.world.blockerGrid;
    for (let gz = z0; gz <= z1; gz++) {
      const row = gz * GRID_N;
      for (let gx = x0; gx <= x1; gx++) {
        const cell = grid[row + gx];
        for (let i = 0; i < cell.length; i++) {
          const s = cell[i];
          if (!s.isGround || s.minY >= hLim || s.maxX < minX || s.minX > maxX || s.maxZ < minZ || s.minZ > maxZ) continue;
          if (crossesRect(ax, az, bx, bz, s.minX - r, s.maxX + r, s.minZ - r, s.maxZ + r)) return false;
        }
      }
    }
    if (includeCars) {
      for (let vi = 0; vi < this.vehicles.length; vi++) {
        const v = this.vehicles[vi]; if (v === ignore) continue;
        const c = v.cos, s = v.sin;
        const d0x = ax - v.pos.x, d0z = az - v.pos.z, d1x = bx - v.pos.x, d1z = bz - v.pos.z;
        if (crossesRect(d0x * c - d0z * s, d0x * s + d0z * c, d1x * c - d1z * s, d1x * s + d1z * c, -v.halfWidth - r, v.halfWidth + r, -v.halfLength - r, v.halfLength + r)) return false;
      }
    }
    return true;
  }

  vehiclePoseClear(v, x, z, angle) {
    const c = Math.cos(angle), s = Math.sin(angle), hw = v.halfWidth, hl = v.halfLength;
    for (const xx of [-hw, hw]) for (const zz of [-hl, hl]) {
      const cx = x + c * xx + s * zz, cz = z - s * xx + c * zz;
      if (cx * cx + cz * cz > (ISLAND_LIMIT - 2) * (ISLAND_LIMIT - 2)) return false;
    }
    const ex = Math.abs(c) * hw + Math.abs(s) * hl, ez = Math.abs(s) * hw + Math.abs(c) * hl;
    const x0 = clamp(Math.floor((x - ex - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
    const x1 = clamp(Math.floor((x + ex - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
    const z0 = clamp(Math.floor((z - ez - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
    const z1 = clamp(Math.floor((z + ez - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
    const stamp = this.world.nextStamp(), bStamp = this.world.blockerStamp, grid = this.world.blockerGrid;
    for (let gz = z0; gz <= z1; gz++) {
      const row = gz * GRID_N;
      for (let gx = x0; gx <= x1; gx++) {
        const cell = grid[row + gx];
        for (let i = 0; i < cell.length; i++) {
          const b = cell[i];
          if (bStamp[b.id] === stamp) continue; bStamp[b.id] = stamp;
          if (b.maxY < 0.16 || b.minY > v.height || b.maxX < x - ex || b.minX > x + ex || b.maxZ < z - ez || b.minZ > z + ez) continue;
          if (rectanglesOverlap(x, z, c, s, hw, hl, (b.minX + b.maxX) * 0.5, (b.minZ + b.maxZ) * 0.5, 1, 0, b.w * 0.5, b.d * 0.5)) return false;
        }
      }
    }
    for (let i = 0; i < this.vehicles.length; i++) {
      const o = this.vehicles[i]; if (o === v) continue;
      if (rectanglesOverlap(x, z, c, s, hw, hl, o.pos.x, o.pos.z, o.cos, o.sin, o.halfWidth, o.halfLength)) return false;
    }
    return true;
  }

  grenadeSweep(pos, dx, dy, dz, r) {
    let bestT = Infinity, nx = 0, ny = 0, nz = 0, hit = false;
    const minX = Math.min(pos.x, pos.x + dx) - r, maxX = Math.max(pos.x, pos.x + dx) + r;
    const minZ = Math.min(pos.z, pos.z + dz) - r, maxZ = Math.max(pos.z, pos.z + dz) + r;
    const x0 = clamp(Math.floor((minX - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
    const x1 = clamp(Math.floor((maxX - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
    const z0 = clamp(Math.floor((minZ - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
    const z1 = clamp(Math.floor((maxZ - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
    const stamp = this.world.nextStamp(), bStamp = this.world.blockerStamp, grid = this.world.blockerGrid;
    let hx = 0, hy = 0, hz = 0;
    const testBox = (px, py, pz, vx, vy, vz, loX, hiX, loY, hiY, loZ, hiZ) => {
      let enter = 0, exit = 1, tx = 0, ty = 0, tz = 0;
      if (Math.abs(vx) < 1e-9) { if (px < loX || px > hiX) return -1; }
      else { let t1 = (loX - px) / vx, t2 = (hiX - px) / vx, s = -1; if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; } if (t1 >= enter) { enter = t1; tx = s; ty = 0; tz = 0; } if (t2 < exit) exit = t2; if (enter > exit) return -1; }
      if (Math.abs(vy) < 1e-9) { if (py < loY || py > hiY) return -1; }
      else { let t1 = (loY - py) / vy, t2 = (hiY - py) / vy, s = -1; if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; } if (t1 >= enter) { enter = t1; tx = 0; ty = s; tz = 0; } if (t2 < exit) exit = t2; if (enter > exit) return -1; }
      if (Math.abs(vz) < 1e-9) { if (pz < loZ || pz > hiZ) return -1; }
      else { let t1 = (loZ - pz) / vz, t2 = (hiZ - pz) / vz, s = -1; if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; } if (t1 >= enter) { enter = t1; tx = 0; ty = 0; tz = s; } if (t2 < exit) exit = t2; if (enter > exit) return -1; }
      if (enter >= 0 && enter <= 1 && (tx || ty || tz) && enter < bestT) { hx = tx; hy = ty; hz = tz; return enter; }
      return -1;
    };
    for (let gz = z0; gz <= z1; gz++) {
      const row = gz * GRID_N;
      for (let gx = x0; gx <= x1; gx++) {
        const cell = grid[row + gx];
        for (let i = 0; i < cell.length; i++) {
          const b = cell[i]; if (bStamp[b.id] === stamp) continue; bStamp[b.id] = stamp;
          const t = testBox(pos.x, pos.y, pos.z, dx, dy, dz, b.minX - r, b.maxX + r, b.minY - r, b.maxY + r, b.minZ - r, b.maxZ + r);
          if (t >= 0) { bestT = t; nx = hx; ny = hy; nz = hz; hit = true; }
        }
      }
    }
    if (dy < 0 && pos.y + dy < r) {
      const t = Math.max(0, (r - pos.y) / dy);
      if (t < bestT) { bestT = t; nx = 0; ny = 1; nz = 0; hit = true; }
    }
    const dLen = Math.hypot(dx, dy, dz);
    for (let vi = 0; vi < this.vehicles.length; vi++) {
      const v = this.vehicles[vi];
      if (Math.hypot(pos.x - v.pos.x, pos.z - v.pos.z) > v.halfLength + v.halfWidth + dLen + r) continue;
      const c = v.cos, s = v.sin, rx = pos.x - v.pos.x, rz = pos.z - v.pos.z;
      const lx = rx * c - rz * s, ly = pos.y - v.pos.y, lz = rx * s + rz * c;
      const ldx = dx * c - dz * s, ldz = dx * s + dz * c;
      for (let i = 0; i < v.parts.length; i++) {
        const p = v.parts[i];
        const t = testBox(lx, ly, lz, ldx, dy, ldz, p.minX - r, p.maxX + r, p.minY - r, p.maxY + r, p.minZ - r, p.maxZ + r);
        if (t >= 0) { bestT = t; nx = c * hx + s * hz; ny = hy; nz = -s * hx + c * hz; hit = true; }
      }
    }
    return hit ? { t: bestT, nx, ny, nz } : null;
  }

  aiRoute(start, goal, car = null) {
    const step = car ? CAR_STEP : NAV_STEP, n = car ? CAR_N : NAV_N;
    const half = Math.floor(n / 2) * step;
    const r = car ? 3.2 : 0.46, height = car ? 2.82 : BODY_HEIGHT;
    if (this.aiClearXZ(start.x, start.z, goal.x, goal.z, r, height, car, true)) return [goal.clone()];
    const px = id => (id % n) * step - half;
    const pz = id => Math.floor(id / n) * step - half;
    const findNear = p => {
      const gx = Math.round((p.x + half) / step), gz = Math.round((p.z + half) / step);
      let bestId = -1, bestD = Infinity;
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        const x = gx + dx, z = gz + dz; if (x < 0 || x >= n || z < 0 || z >= n) continue;
        const id = z * n + x; if (!car && !this.nav[id]) continue;
        const qx = x * step - half, qz = z * step - half;
        const d = (qx - p.x) * (qx - p.x) + (qz - p.z) * (qz - p.z);
        if (d >= bestD) continue;
        if (car && !this.aiClearXZ(qx, qz, qx, qz, r, height, car, true)) continue;
        if (this.aiClearXZ(p.x, p.z, qx, qz, r, height, car, true)) { bestD = d; bestId = id; }
      }
      return bestId;
    };
    const first = findNear(start), last = findNear(goal);
    if (first < 0 || last < 0) return [];
    this.searchId++;
    if (this.searchId >= 0x7fffffff) { this.aStamp.fill(0); this.aClosed.fill(0); this.searchId = 1; }
    const sid = this.searchId, tx = px(last), tz = pz(last);
    const { aG, aParent, aStamp, aClosed, heapId, heapF } = this;
    let heapLen = 0;
    const push = (id, f) => { let i = heapLen++; heapId[i] = id; heapF[i] = f; while (i > 0) { const j = (i - 1) >> 1; if (heapF[j] <= f) break; const ti = heapId[j], tf = heapF[j]; heapId[j] = heapId[i]; heapF[j] = heapF[i]; heapId[i] = ti; heapF[i] = tf; i = j; } };
    const pop = () => { const top = heapId[0]; heapLen--; if (heapLen > 0) { const lid = heapId[heapLen], lf = heapF[heapLen]; heapId[0] = lid; heapF[0] = lf; let i = 0; while (true) { let j = i * 2 + 1; if (j >= heapLen) break; if (j + 1 < heapLen && heapF[j + 1] < heapF[j]) j++; if (lf <= heapF[j]) break; heapId[i] = heapId[j]; heapF[i] = heapF[j]; heapId[j] = lid; heapF[j] = lf; i = j; } } return top; };
    aStamp[first] = sid; aG[first] = 0; aParent[first] = -1;
    push(first, Math.hypot(px(first) - tx, pz(first) - tz));
    let best = first, bestH = Infinity, visits = 0;
    const limit = car ? 1400 : 1500;
    while (heapLen > 0 && visits++ < limit) {
      const id = pop(); if (aClosed[id] === sid) continue; aClosed[id] = sid;
      const cx = id % n, cz = Math.floor(id / n), wx = cx * step - half, wz = cz * step - half;
      const h = Math.hypot(wx - tx, wz - tz);
      if (h < bestH) { best = id; bestH = h; }
      if (id === last) { best = id; break; }
      let mask = 0;
      if (!car) {
        if (this.navReady[id]) mask = this.navMask[id];
        else {
          for (let k = 0; k < 8; k++) {
            const nx = cx + DIRS[k][0], nz = cz + DIRS[k][1];
            if (nx < 0 || nx >= n || nz < 0 || nz >= n || !this.nav[nz * n + nx]) continue;
            if (this.aiClearXZ(wx, wz, nx * step - half, nz * step - half, r, height, null, false)) mask |= 1 << k;
          }
          this.navMask[id] = mask; this.navReady[id] = 1;
        }
      }
      const baseG = aG[id];
      for (let k = 0; k < 8; k++) {
        const dx = DIRS[k][0], dz = DIRS[k][1], nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nx >= n || nz < 0 || nz >= n) continue;
        const next = nz * n + nx; if (aClosed[next] === sid) continue;
        const nwx = nx * step - half, nwz = nz * step - half;
        if (!car) {
          if ((mask & (1 << k)) === 0) continue;
          let blocked = false;
          for (let vi = 0; vi < this.vehicles.length; vi++) {
            const v = this.vehicles[vi], c = v.cos, s = v.sin;
            const d0x = wx - v.pos.x, d0z = wz - v.pos.z, d1x = nwx - v.pos.x, d1z = nwz - v.pos.z;
            if (crossesRect(d0x * c - d0z * s, d0x * s + d0z * c, d1x * c - d1z * s, d1x * s + d1z * c, -v.halfWidth - r, v.halfWidth + r, -v.halfLength - r, v.halfLength + r)) { blocked = true; break; }
          }
          if (blocked) continue;
        } else if (!this.aiClearXZ(wx, wz, nwx, nwz, r, height, car, true)) continue;
        const g = baseG + step * (dx && dz ? Math.SQRT2 : 1);
        if (aStamp[next] !== sid || g < aG[next]) {
          aStamp[next] = sid; aG[next] = g; aParent[next] = id;
          push(next, g + Math.hypot(nwx - tx, nwz - tz));
        }
      }
    }
    const route = [];
    for (let id = best; id !== first && id >= 0; id = aParent[id]) route.push(new this.T.Vector3(px(id), 0.05, pz(id)));
    route.push(new this.T.Vector3(px(first), 0.05, pz(first)));
    route.reverse();
    if (best === last) route.push(goal.clone());
    return route;
  }
}
