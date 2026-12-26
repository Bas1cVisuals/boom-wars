// Larger PUBG-inspired island builder with 8 POIs, spatial grid, dynamic time-of-day, and living atmosphere.
import { WORLD_RADIUS, ISLAND_LIMIT, GRID_MIN, CELL_SIZE, GRID_N, BODY_HEIGHT, BODY_RADIUS, TIME_OF_DAY, POIS } from './config.js';
import { buildTexturePack, buildSkyTexture } from './textures.js';

const clamp = (n, a, b) => (n < a ? a : n > b ? b : n);

export class World {
  constructor(T, scene, settings) {
    this.T = T;
    this.scene = scene;
    this.settings = settings;
    this.group = new T.Group();
    this.atmosphere = new T.Group();
    scene.add(this.atmosphere, this.group);

    this.textures = buildTexturePack(T);
    this.mats = new Map();
    this.geos = {
      box: new T.BoxGeometry(1, 1, 1),
      sphere: new T.IcosahedronGeometry(1, 0),
      cyl: new T.CylinderGeometry(1, 1, 1, 7),
      cone: new T.ConeGeometry(1, 1, 5),
      wheel: new T.CylinderGeometry(0.52, 0.52, 0.36, 12),
      halo: new T.RingGeometry(0.62, 0.78, 18),
      ring: new T.RingGeometry(0.55, 0.85, 28)
    };

    this.blockers = [];
    this.solidGround = [];
    this.houses = [];
    this.blockerGrid = Array.from({ length: GRID_N * GRID_N }, () => []);
    this.blockerStamp = new Int32Array(0);
    this.curStamp = 0;

    this.clouds = [];
    this.birds = [];
    this.swayTrees = [];
    this.beaconMesh = null;
    this.waterMesh = null;
    this.dustPoints = null;
    this.dustPositions = null;
    this.skyMesh = null;
    this.skyTex = null;
    this.builtSeed = null;

    this.hemi = new T.HemisphereLight('#ffe5be', '#5c6658', 1.9);
    scene.add(this.hemi);
    this.sun = new this.T.DirectionalLight('#ffd49b', 2.45);
    this.sun.position.set(-125, 112, 75);
    this.sun.castShadow = !!settings.shadows;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.left = -120;
    this.sun.shadow.camera.right = 120;
    this.sun.shadow.camera.top = 120;
    this.sun.shadow.camera.bottom = -120;
    this.sun.shadow.camera.near = 15;
    this.sun.shadow.camera.far = 420;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.08;
    scene.add(this.sun);
    if (this.sun.target) scene.add(this.sun.target);
    this.sunOffset = [-115, 112, 70];
    this.maxClouds = 20;
    this.dustCount = 140;
    this.usePbr = false;
    this.useBump = true;
    this.ownedGeos = [];

    this.flashLight = new T.PointLight('#ffbd7a', 0, 22, 2);
    scene.add(this.flashLight);
    this.flashLife = 0;

    this._buildAtmosphere();
    this.applyTimeOfDay(settings.timeOfDay || 'golden');
  }

  material(color, opts = null) {
    const mode = this.usePbr ? 'pbr' : this.useBump ? 'bmp' : 'lam';
    const key = opts ? `${mode}|${color}|${opts.tag}` : `${mode}|${color}`;
    let m = this.mats.get(key);
    if (!m) {
      const hasStd = !!this.T.MeshStandardMaterial;
      if (this.usePbr && hasStd) {
        const rough = opts && opts.rough !== undefined ? opts.rough : 0.86;
        const metal = opts && opts.metal !== undefined ? opts.metal : 0.04;
        const p = { color, roughness: rough, metalness: metal };
        if (opts && opts.map) p.map = opts.map;
        if (this.useBump && opts && opts.bump) { p.bumpMap = opts.bump; p.bumpScale = opts.bumpScale || 0.08; }
        m = new this.T.MeshStandardMaterial(p);
      } else {
        const p = { color, flatShading: true };
        if (opts && opts.map) p.map = opts.map;
        if (this.useBump && opts && opts.bump) { p.bumpMap = opts.bump; p.bumpScale = opts.bumpScale || 0.06; }
        m = new this.T.MeshLambertMaterial(p);
      }
      this.mats.set(key, m);
    }
    return m;
  }

  mesh(geo, color, x, y, z, sx = 1, sy = 1, sz = 1, parent = this.group, cast = true, receive = true, matOpts = null) {
    const m = new this.T.Mesh(geo, this.material(color, matOpts));
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = cast;
    m.receiveShadow = receive;
    parent.add(m);
    return m;
  }

  box(color, x, y, z, w, h, d, parent = this.group, cast = true, receive = true, matOpts = null) {
    return this.mesh(this.geos.box, color, x, y, z, w, h, d, parent, cast, receive, matOpts);
  }

  registerSolid(m) {
    m.updateMatrixWorld(true);
    const b = new this.T.Box3().setFromObject(m);
    const entry = {
      id: this.blockers.length,
      minX: b.min.x, maxX: b.max.x, minY: b.min.y, maxY: b.max.y, minZ: b.min.z, maxZ: b.max.z,
      w: b.max.x - b.min.x, d: b.max.z - b.min.z,
      isGround: b.max.y > 0.08 && b.min.y < 2.85,
      mesh: m
    };
    this.blockers.push(entry);
    if (entry.isGround) this.solidGround.push(entry);
    return m;
  }

  solidAt(color, x, y, z, w, h, d, cast = true, matOpts = null) {
    return this.registerSolid(this.box(color, x, y, z, w, h, d, this.group, cast, true, matOpts));
  }

  solid(color, x, z, w, h, d, cast = true, matOpts = null) {
    return this.solidAt(color, x, h / 2, z, w, h, d, cast, matOpts);
  }

  _buildAtmosphere() {
    const T = this.T;
    if (T.BackSide !== undefined) {
      const geo = new T.SphereGeometry(760, 24, 14);
      const mat = new T.MeshBasicMaterial({ color: '#b9cbc4', side: T.BackSide, fog: false });
      this.skyMesh = new T.Mesh(geo, mat);
      this.atmosphere.add(this.skyMesh);
    }
    this.sunDisc = new T.Mesh(new T.IcosahedronGeometry(16, 1), new T.MeshBasicMaterial({ color: '#fff3ce', fog: false }));
    this.atmosphere.add(this.sunDisc);
    this.sunHalo = new T.Mesh(new T.IcosahedronGeometry(34, 1), new T.MeshBasicMaterial({ color: '#ffd49b', transparent: true, opacity: 0.16, depthWrite: false, fog: false }));
    this.atmosphere.add(this.sunHalo);

    // Drifting low-poly clouds
    for (let i = 0; i < 20; i++) {
      const g = new T.Group();
      const ang = (i / 20) * Math.PI * 2 + Math.sin(i * 1.9) * 0.2;
      const dist = 90 + (i % 4) * 65;
      g.position.set(Math.cos(ang) * dist, 86 + (i % 3) * 14, Math.sin(ang) * dist);
      const puffs = 2 + (i % 3);
      for (let p = 0; p < puffs; p++) {
        const cm = new T.Mesh(this.geos.sphere, new T.MeshBasicMaterial({ color: i % 2 ? '#f7f4e9' : '#e8e5d8', transparent: true, opacity: 0.62, fog: false }));
        cm.position.set((p - puffs / 2) * 11, (p % 2) * 1.6, ((p * 3) % 2) * 3);
        cm.scale.set(11 + (p % 2) * 6, 3 + (p % 2) * 1.4, 7 + (i % 2) * 2.5);
        g.add(cm);
      }
      this.atmosphere.add(g);
      this.clouds.push({ g, speed: 1.4 + (i % 4) * 0.6 });
    }

    // Soaring bird flocks high above the desert
    for (let i = 0; i < 10; i++) {
      const bg = new T.Group();
      this.box('#2d312e', -0.45, 0, 0, 0.9, 0.08, 0.25, bg, false, false);
      this.box('#2d312e', 0.45, 0, 0, 0.9, 0.08, 0.25, bg, false, false);
      this.atmosphere.add(bg);
      this.birds.push({ g: bg, r: 45 + i * 14, h: 42 + (i % 4) * 9, angle: i * 0.7, speed: 0.14 + (i % 3) * 0.04 });
    }

    // Wind-borne dust motes around the player
    if (T.Points && T.PointsMaterial && T.Float32BufferAttribute) {
      const count = 140;
      this.dustPositions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        this.dustPositions[i * 3] = (Math.random() - 0.5) * 120;
        this.dustPositions[i * 3 + 1] = 0.6 + Math.random() * 14;
        this.dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 120;
      }
      const dGeo = new T.BufferGeometry();
      dGeo.setAttribute('position', new T.Float32BufferAttribute(this.dustPositions, 3));
      const dMat = new T.PointsMaterial({ color: '#f0dfba', size: 0.34, transparent: true, opacity: 0.4, depthWrite: false });
      this.dustPoints = new T.Points(dGeo, dMat);
      this.atmosphere.add(this.dustPoints);
    }
  }

  applyTimeOfDay(key) {
    const preset = TIME_OF_DAY[key] || TIME_OF_DAY.golden;
    const T = this.T;
    if (this.scene.background && this.scene.background.set) this.scene.background.set(preset.bg);
    if (this.scene.fog && this.scene.fog.color && this.scene.fog.color.set) this.scene.fog.color.set(preset.fog);
    if (this.hemi.color && this.hemi.color.set) this.hemi.color.set(preset.hemiTop);
    if (this.hemi.groundColor && this.hemi.groundColor.set) this.hemi.groundColor.set(preset.hemiBot);
    this.hemi.intensity = preset.hemiInt;
    if (this.sun.color && this.sun.color.set) this.sun.color.set(preset.sunColor);
    this.sun.intensity = preset.sunInt;
    this.sun.position.set(preset.sunPos[0], preset.sunPos[1], preset.sunPos[2]);
    this.sunOffset = [preset.sunPos[0], preset.sunPos[1], preset.sunPos[2]];
    this.sunDisc.position.set(preset.sunPos[0] * 2.1, preset.sunPos[1] * 2.1, preset.sunPos[2] * 2.1);
    if (this.sunHalo) {
      this.sunHalo.position.copy(this.sunDisc.position);
      if (this.sunHalo.material && this.sunHalo.material.color) this.sunHalo.material.color.set(preset.sunColor);
    }
    if (this.skyMesh) {
      if (this.skyTex && this.skyTex.dispose) this.skyTex.dispose();
      this.skyTex = buildSkyTexture(T, preset.sky);
      if (this.skyTex) {
        this.skyMesh.material.map = this.skyTex;
        this.skyMesh.material.needsUpdate = true;
      } else {
        this.skyMesh.material.color.set(preset.bg);
      }
    }
  }

  applyQualityProfile(profile, shadowsOverride = true) {
    if (!profile) return;
    this.maxClouds = profile.cloudCount || 14;
    this.dustCount = profile.dustCount || 80;
    this.usePbr = !!profile.pbr;
    this.useBump = !!profile.bump;
    const cast = !!(profile.shadows && shadowsOverride);
    this.sun.castShadow = cast;
    const s = profile.shadowSize || 1024;
    if (this.sun.shadow && this.sun.shadow.mapSize) {
      this.sun.shadow.mapSize.set(s, s);
      if (this.sun.shadow.map && this.sun.shadow.map.dispose) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
    }
    const r = profile.shadowRange || 110;
    if (this.sun.shadow && this.sun.shadow.camera) {
      const sc = this.sun.shadow.camera;
      sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r;
      if (sc.updateProjectionMatrix) sc.updateProjectionMatrix();
    }
    if (this.scene.fog) {
      this.scene.fog.near = profile.fogNear || 135;
      this.scene.fog.far = profile.fogFar || 340;
    }
  }

  updateAtmosphere(dt, aiTime, playerPos, showClouds = true, showParticles = true) {
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i];
      const vis = showClouds && i < this.maxClouds;
      c.g.visible = vis;
      if (!vis) continue;
      c.g.position.x += c.speed * dt;
      if (c.g.position.x > 280) c.g.position.x = -280;
    }
    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];
      b.angle += b.speed * dt;
      b.g.position.set(Math.cos(b.angle) * b.r, b.h + Math.sin(aiTime * 1.4 + i) * 1.2, Math.sin(b.angle) * b.r);
      b.g.rotation.y = -b.angle;
      b.g.rotation.z = Math.sin(aiTime * 7 + i * 2) * 0.28;
    }
    for (let i = 0; i < this.swayTrees.length; i++) {
      this.swayTrees[i].rotation.z = Math.sin(aiTime * 1.15 + i * 0.9) * 0.032;
    }
    if (this.beaconMesh) {
      const blink = Math.sin(aiTime * 4.5) > 0.35;
      this.beaconMesh.material = this.material(blink ? '#ff4a2e' : '#5e231a');
    }
    if (this.lighthouseBeacon) {
      this.lighthouseBeacon.rotation.y += dt * 1.9;
    }
    if (this.textures.water && this.textures.water.offset) {
      this.textures.water.offset.x = (this.textures.water.offset.x + dt * 0.015) % 1;
      this.textures.water.offset.y = (this.textures.water.offset.y + dt * 0.008) % 1;
    }
    // Keep shadow frustum centered near player for razor-sharp shadows at lower GPU cost
    if (playerPos && this.sun.castShadow && this.sun.target) {
      this.sun.target.position.set(playerPos.x, 0, playerPos.z);
      this.sun.position.set(playerPos.x + this.sunOffset[0], this.sunOffset[1], playerPos.z + this.sunOffset[2]);
    }
    if (this.dustPoints) {
      this.dustPoints.visible = showParticles;
      if (showParticles && playerPos && this.dustPositions) {
        const dp = this.dustPositions;
        const limit = Math.min(140, this.dustCount);
        if (this.dustPoints.geometry.setDrawRange) this.dustPoints.geometry.setDrawRange(0, limit);
        for (let i = 0; i < limit; i++) {
          const ix = i * 3;
          dp[ix] += dt * 2.8;
          dp[ix + 1] += Math.sin(aiTime * 1.2 + i) * 0.14 * dt;
          if (dp[ix] > playerPos.x + 60) dp[ix] = playerPos.x - 60;
          if (dp[ix] < playerPos.x - 60) dp[ix] = playerPos.x + 60;
          if (dp[ix + 2] > playerPos.z + 60) dp[ix + 2] = playerPos.z - 60;
          if (dp[ix + 2] < playerPos.z - 60) dp[ix + 2] = playerPos.z + 60;
        }
        this.dustPoints.geometry.attributes.position.needsUpdate = true;
      }
    }
    if (this.flashLife > 0) {
      this.flashLife -= dt;
      this.flashLight.intensity = this.flashLife > 0 ? this.flashLife * 95 : 0;
    }
  }

  build(seed = 4721) {
    // Dispose per-build geometries to avoid GPU memory leaks across map rebuilds
    for (let i = 0; i < this.ownedGeos.length; i++) {
      if (this.ownedGeos[i] && this.ownedGeos[i].dispose) this.ownedGeos[i].dispose();
    }
    this.ownedGeos.length = 0;
    // Clear previous world if rebuilding with a new multiplayer seed
    this.group.clear();
    this.blockers.length = 0;
    this.solidGround.length = 0;
    this.houses.length = 0;
    this.swayTrees.length = 0;
    for (let i = 0; i < this.blockerGrid.length; i++) this.blockerGrid[i].length = 0;

    let s = seed | 0;
    const rand = () => { s = (Math.imul(1664525, s) + 1013904223) | 0; return (s >>> 0) / 4294967296; };
    const between = (a, b) => a + (b - a) * rand();

    const waterOpts = this.textures.water ? { tag: 'water', map: this.textures.water, bump: this.textures.waterBump, bumpScale: 0.12, rough: 0.18, metal: 0.25 } : null;
    const sandOpts = this.textures.sand ? { tag: 'sand', map: this.textures.sand, bump: this.textures.sandBump, bumpScale: 0.14, rough: 0.94, metal: 0.0 } : null;
    const grassOpts = this.textures.grass ? { tag: 'grass', map: this.textures.grass, rough: 0.92, metal: 0.0 } : null;
    const roadOpts = this.textures.road ? { tag: 'road', map: this.textures.road, bump: this.textures.roadBump, bumpScale: 0.09, rough: 0.88, metal: 0.02 } : null;
    const wallOpts = this.textures.wall ? { tag: 'wall', map: this.textures.wall, bump: this.textures.wallBump, bumpScale: 0.08, rough: 0.85, metal: 0.02 } : null;
    const metalOpts = this.textures.metal ? { tag: 'metal', map: this.textures.metal, bump: this.textures.metalBump, bumpScale: 0.1, rough: 0.42, metal: 0.62 } : null;

    // Ocean & expanded 320m island
    this.waterMesh = this.mesh(this.geos.cyl, '#5f8786', 0, -2.6, 0, 740, 2, 740, this.group, false, false, waterOpts);
    const islandGeo = new this.T.CylinderGeometry(WORLD_RADIUS + 10, WORLD_RADIUS + 24, 3.2, 64);
    this.ownedGeos.push(islandGeo);
    const island = new this.T.Mesh(islandGeo, this.material('#b5ba95', sandOpts));
    island.position.y = -1.62; island.receiveShadow = true; this.group.add(island);
    this.mesh(this.geos.cyl, '#c0b58d', 0, -0.2, 0, 290, 0.32, 290, this.group, false, true, sandOpts);

    // Oasis lush patch & shallow water pond
    this.mesh(this.geos.cyl, '#7d9264', -108, 0.015, 86, 40, 0.03, 36, this.group, false, true, grassOpts);
    this.mesh(this.geos.cyl, '#5e9694', -108, 0.04, 86, 15, 0.02, 13, this.group, false, false, waterOpts);

    // Expanded cross-island highway network
    this.box('#787366', 0, 0.01, 0, 14, 0.025, 560, this.group, false, true, roadOpts);
    this.box('#787366', 0, 0.012, 0, 560, 0.025, 13, this.group, false, true, roadOpts);
    for (let z = -266; z <= 266; z += 16) {
      if (Math.abs(z) > 10) this.box('#e6d4a3', 0, 0.032, z, 0.22, 0.02, 4.5, this.group, false, false);
    }
    for (let x = -266; x <= 266; x += 16) {
      if (Math.abs(x) > 10) this.box('#e6d4a3', x, 0.034, 0, 4.5, 0.02, 0.22, this.group, false, false);
    }

    // AIRFIELD runway (North)
    this.box('#555852', -12, 0.015, -158, 120, 0.03, 24, this.group, false, true, roadOpts);
    for (let x = -60; x <= 38; x += 12) this.box('#f0ece0', x, 0.038, -158, 5, 0.02, 0.6, this.group, false, false);
    // Airfield hangar (open front & back)
    this.solidAt('#52645a', -40, 3.2, -186, 1.2, 6.4, 20, true, metalOpts);
    this.solidAt('#52645a', -18, 3.2, -186, 1.2, 6.4, 20, true, metalOpts);
    this.solidAt('#43534b', -29, 6.5, -186, 24, 0.6, 20.8, true, metalOpts);

    // MILITARY BASE (Far North-East)
    this.box('#5e6258', 145, 0.015, -150, 96, 0.03, 86, this.group, false, true, roadOpts);
    this.solidAt('#4b5d50', 120, 3.4, -172, 1.4, 6.8, 22, true, metalOpts);
    this.solidAt('#4b5d50', 142, 3.4, -172, 1.4, 6.8, 22, true, metalOpts);
    this.solidAt('#3b4a40', 131, 6.9, -172, 24, 0.6, 22.8, true, metalOpts);
    this.solid('#6d7463', 172, -162, 14, 4.4, 10, true, wallOpts);
    this.solid('#556051', 124, -124, 12, 3.2, 6, true, metalOpts);
    this.solid('#6d7463', 172, -128, 7, 8.2, 7, true, wallOpts); // Military watchtower

    // SOLAR FARM (Far South)
    this.box('#6b6e62', -14, 0.014, 205, 110, 0.025, 76, this.group, false, true, roadOpts);
    for (let row = -1; row <= 1; row++) {
      for (let col = -2; col <= 2; col++) {
        const px = -14 + col * 18, pz = 205 + row * 19;
        this.solid('#4b534c', px, pz, 1.0, 1.6, 1.0, true, metalOpts);
        const pnl = this.box('#214563', px, 1.9, pz, 11, 0.16, 4.6, this.group, true, true, { tag: 'solar', rough: 0.2, metal: 0.72 });
        pnl.rotation.x = 0.28;
      }
    }

    // CANYON CAMP (Far West)
    this.solid('#7b6d54', -246, 8, 12, 12, 18, true);
    this.solid('#8d7c60', -242, 42, 16, 9, 14, true);
    this.solid('#5d745a', -218, 22, 7, 3.0, 9, true, metalOpts);
    this.solid('#b58d58', -208, 6, 6, 2.8, 7, true, wallOpts);
    this.mesh(this.geos.cyl, '#d9d4c4', -226, 5.2, 42, 2.6, 0.5, 2.6, this.group, false, true);

    // LIGHTHOUSE (Far South-East coastal cliff)
    this.mesh(this.geos.cyl, '#7d7a6c', 222, 2.2, 186, 13, 4.4, 13, this.group, true, true);
    this.mesh(this.geos.cyl, '#f0ede4', 222, 9.5, 186, 3.0, 11, 3.0, this.group, true, true);
    this.mesh(this.geos.cyl, '#c84b36', 222, 17, 186, 2.5, 4.2, 2.5, this.group, true, true);
    this.mesh(this.geos.cyl, '#f0ede4', 222, 21.5, 186, 2.2, 4.8, 2.2, this.group, true, true);
    this.mesh(this.geos.cyl, '#2f3d37', 222, 25.5, 186, 2.4, 2.2, 2.4, this.group, false, false);
    const lhGroup = new this.T.Group();
    lhGroup.position.set(222, 24.4, 186);
    const beamMat = new this.T.MeshBasicMaterial({ color: '#ffe69a', transparent: true, opacity: 0.24, depthWrite: false });
    const b1 = new this.T.Mesh(this.geos.cone, beamMat); b1.rotation.z = Math.PI / 2; b1.position.x = 18; b1.scale.set(3.2, 34, 3.2); lhGroup.add(b1);
    const b2 = new this.T.Mesh(this.geos.cone, beamMat); b2.rotation.z = -Math.PI / 2; b2.position.x = -18; b2.scale.set(3.2, 34, 3.2); lhGroup.add(b2);
    this.group.add(lhGroup);
    this.lighthouseBeacon = lhGroup;

    // Build house helper (two real doorways + two open windows + parapet roof + interior cover)
    const buildHouse = (x, z, w, h, d, index) => {
      const color = index % 3 === 0 ? '#ded4b4' : index % 3 === 1 ? '#c8c6a6' : '#d2c2a3';
      const th = 0.34, door = 3.4, doorH = 2.95;
      this.houses.push({ x, z, w, h, d, index });
      this.solidAt('#b4a882', x, 0.025, z, w, 0.05, d, false);
      for (const side of [-1, 1]) {
        const zz = z + side * d / 2, seg = (w - door) / 2;
        this.solid(color, x - (door / 2 + seg / 2), zz, seg, h, th, true, wallOpts);
        this.solid(color, x + (door / 2 + seg / 2), zz, seg, h, th, true, wallOpts);
        this.solidAt(color, x, doorH + (h - doorH) / 2, zz, door, h - doorH, th, true, wallOpts);
        this.box('#ffac78', x, doorH - 0.06, zz - side * 0.19, door + 0.15, 0.13, 0.1, this.group, false, false);
      }
      const winW = 2.9, sill = 0.95, winTop = 2.65;
      for (const side of [-1, 1]) {
        const xx = x + side * w / 2, seg = (d - winW) / 2;
        this.solid(color, xx, z - (winW / 2 + seg / 2), th, h, seg, true, wallOpts);
        this.solid(color, xx, z + (winW / 2 + seg / 2), th, h, seg, true, wallOpts);
        this.solid(color, xx, z, th, sill, winW, true, wallOpts);
        this.solidAt(color, xx, winTop + (h - winTop) / 2, z, th, h - winTop, winW, true, wallOpts);
        this.box('#607867', xx, sill, z, 0.5, 0.12, winW + 0.2, this.group, false, true);
      }
      this.solidAt(index % 2 ? '#59705f' : '#6e6f56', x, h + 0.15, z, w + 0.5, 0.3, d + 0.5, true);
      this.box('#495c4d', x, h + 0.42, z - d / 2 - 0.16, w + 0.5, 0.28, 0.16, this.group, false, true);
      this.box('#495c4d', x, h + 0.42, z + d / 2 + 0.16, w + 0.5, 0.28, 0.16, this.group, false, true);
      // Refined architectural details: rooftop AC/vent unit & concrete foundation skirt
      this.box('#7e8578', x + w * 0.22, h + 0.55, z - d * 0.18, 1.35, 0.55, 1.1, this.group, true, true, metalOpts);
      this.box('#464e46', x + w * 0.22, h + 0.84, z - d * 0.18, 0.72, 0.06, 0.72, this.group, false, false);
      this.box('#6b6a5d', x, 0.08, z, w + 0.42, 0.16, d + 0.42, this.group, false, true);
      // Interior furniture
      this.solid('#5e7463', x - w * 0.32, z + d * 0.22, 1.3, 0.85, 1.8);
      this.solid('#82765c', x + w * 0.32, z - d * 0.23, 1.4, 0.75, 1.15);
      this.box('#e3dabf', x + w * 0.32, 0.88, z - d * 0.23, 0.7, 0.24, 0.55, this.group, false, true);
      if (index % 2 === 0) {
        this.solid('#9d8f68', x + w / 2 + 2.2, z + 3, 1.8, 1.8, 1.8);
        this.solid('#7c8361', x + w / 2 + 2.2, z + 5.1, 1.8, 1.1, 1.8);
      }
    };

    const homes = [
      // TOWNSHIP (NW)
      [-42, -32, 10, 6, 9], [-62, -33, 9, 4.6, 11], [-46, -58, 12, 5, 9], [-72, -62, 10, 5.2, 9], [-82, -36, 9, 4.5, 9],
      // COMPOUND (NE)
      [38, -36, 11, 5.5, 9], [60, -35, 9, 4.4, 11], [48, -62, 11, 6, 9], [76, -64, 9, 4.5, 9],
      // OASIS (SW)
      [-68, 56, 10, 4.6, 9], [-112, 92, 10, 5.2, 9], [-44, 72, 11, 4.6, 9],
      // DOCKS / SE VILLAGE
      [58, 52, 10, 5, 10], [88, 58, 10, 4.5, 11], [54, 84, 11, 5.8, 9],
      // OUTPOST (E)
      [130, -32, 10, 5, 9], [148, -16, 9, 4.4, 10],
      // RADIO HILL (W)
      [-126, -34, 10, 4.8, 9],
      // AIRFIELD TOWER
      [28, -158, 9, 7.5, 9]
    ];
    homes.forEach((h, i) => buildHouse(...h, i));

    // DOCKS shipping containers
    const containers = [
      [82, 82, 6.5, 2.7, 2.6, '#5c7868'], [92, 82, 6.5, 2.7, 2.6, '#a05a3e'], [104, 82, 6.5, 2.7, 2.6, '#5a6e82'],
      [86, 94, 6.5, 2.7, 2.6, '#a05a3e'], [100, 94, 6.5, 2.7, 2.6, '#6a7a5c'], [114, 88, 2.6, 2.7, 6.5, '#5c7868'],
      // Mid-map containers
      [-24, -12, 6, 2.7, 2.6, '#5d7868'], [26, 14, 6, 2.7, 2.6, '#a05a3e'], [-12, -88, 6, 2.7, 2.6, '#5a6e82'], [14, 72, 6, 2.7, 2.6, '#5d7868']
    ];
    for (const [x, z, w, h, d, col] of containers) {
      this.solid(col, x, z, w, h, d, true, metalOpts);
    }

    // Tactical crossroads barricades & barrels
    for (const [x, z, w, d] of [[-12, 26, 3.2, 1.2], [12, -26, 3.2, 1.2], [-26, 12, 1.2, 3.2], [26, -12, 1.2, 3.2], [-18, 18, 3, 1.4], [18, -18, 3, 1.4]]) {
      this.solid('#a99e7a', x, z, w, 1.2, d);
    }
    for (const [x, z] of [[-14, 26], [14, -26], [20, 20], [-20, -20], [38, -122], [-44, -122]]) {
      this.registerSolid(this.mesh(this.geos.cyl, '#a85a3b', x, 0.58, z, 0.44, 1.15, 0.44));
    }

    // Radio hill tower with blinking beacon
    this.solid('#65745f', -138, -56, 3.6, 2.2, 3.6);
    this.mesh(this.geos.cyl, '#43594d', -138, 12, -56, 0.18, 22, 0.18);
    this.box('#ded7b9', -138, 18, -56, 5, 0.35, 0.35, this.group, false, false);
    this.beaconMesh = this.box('#ff4a2e', -138, 23.2, -56, 0.65, 0.65, 0.65, this.group, false, false);

    // Roadside posts
    for (let z = -150; z <= 150; z += 45) {
      if (Math.abs(z) < 20 || Math.abs(z + 135) < 22) continue;
      this.box('#43594d', -9.2, 2.0, z, 0.15, 4.0, 0.15, this.group, true, false);
      this.box('#ffd18c', -9.2, 4.05, z, 0.36, 0.18, 0.36, this.group, false, false);
      this.box('#43594d', 9.2, 2.0, z, 0.15, 4.0, 0.15, this.group, true, false);
      this.box('#ffd18c', 9.2, 4.05, z, 0.36, 0.18, 0.36, this.group, false, false);
    }

    // Build grid temporarily for tree/rock clearance checks
    this._rebuildGrid();

    // Trees with gentle canopy sway (scaled for 320m open world)
    const treeCount = 155;
    for (let i = 0; i < treeCount; i++) {
      const a = rand() * Math.PI * 2;
      const r = between(42, ISLAND_LIMIT - 16);
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (Math.abs(x) < 13 || Math.abs(z) < 13) continue;
      if (Math.abs(x + 12) < 66 && z < -138 && z > -202) continue; // airfield clear
      if (x > 92 && x < 200 && z < -102 && z > -198) continue;     // military base clear
      if (x > -72 && x < 44 && z > 162 && z < 248) continue;       // solar farm clear
      if (!this._tempFree(x, z, 3.2)) continue;
      const h = between(4.5, 9.8);
      this.registerSolid(this.mesh(this.geos.cyl, '#7d7056', x, h * 0.32, z, 0.32, h * 0.64, 0.32));
      const foliage = new this.T.Group();
      foliage.position.set(x, h * 0.62, z);
      const oasis = Math.hypot(x + 108, z - 86) < 42;
      this.mesh(this.geos.cone, oasis ? '#4f7a4b' : i % 2 ? '#597254' : '#6e815a', 0, h * 0.22, 0, 2.2, h * 0.78, 2.2, foliage);
      this.mesh(this.geos.cone, oasis ? '#6fa062' : '#8a9a6e', 0, h * 0.52, 0, 1.5, h * 0.45, 1.5, foliage);
      this.group.add(foliage);
      this.swayTrees.push(foliage);
    }

    // Boulders
    for (let i = 0; i < 68; i++) {
      const a = rand() * Math.PI * 2;
      const r = between(30, ISLAND_LIMIT - 16);
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      if (Math.abs(x) < 13 || Math.abs(z) < 13) continue;
      if (Math.abs(x + 12) < 66 && z < -138 && z > -202) continue;
      if (x > 92 && x < 200 && z < -102 && z > -198) continue;
      if (x > -72 && x < 44 && z > 162 && z < 248) continue;
      if (!this._tempFree(x, z, 2.2)) continue;
      const sz = between(1.2, 3.4);
      const m = this.mesh(this.geos.sphere, '#96967a', x, sz * 0.58, z, sz, sz * 0.8, sz * 0.9);
      m.rotation.y = rand() * 5;
      this.registerSolid(m);
    }

    // Distant perimeter mountain ring
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const d = 415 + (i % 3) * 45;
      this.mesh(this.geos.cone, i % 2 ? '#8f9d87' : '#a6ae94', Math.sin(a) * d, 18, Math.cos(a) * d, between(34, 62), between(52, 92), between(34, 62), this.group, false, false);
    }

    this._rebuildGrid();
    this.pois = POIS;
    this.builtSeed = seed;
  }

  _tempFree(x, z, r) {
    if (x * x + z * z > (ISLAND_LIMIT - 4) * (ISLAND_LIMIT - 4)) return false;
    for (let i = 0; i < this.blockers.length; i++) {
      const b = this.blockers[i];
      if (x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r) return false;
    }
    return true;
  }

  _rebuildGrid() {
    for (let i = 0; i < this.blockerGrid.length; i++) this.blockerGrid[i].length = 0;
    this.group.updateMatrixWorld(true);
    for (let i = 0; i < this.blockers.length; i++) {
      const blk = this.blockers[i];
      const x0 = clamp(Math.floor((blk.minX - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
      const x1 = clamp(Math.floor((blk.maxX - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
      const z0 = clamp(Math.floor((blk.minZ - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
      const z1 = clamp(Math.floor((blk.maxZ - GRID_MIN) / CELL_SIZE), 0, GRID_N - 1);
      for (let gz = z0; gz <= z1; gz++) {
        const row = gz * GRID_N;
        for (let gx = x0; gx <= x1; gx++) this.blockerGrid[row + gx].push(blk);
      }
    }
    this.blockerStamp = new Int32Array(this.blockers.length);
    this.curStamp = 0;
  }

  nextStamp() {
    this.curStamp++;
    if (this.curStamp >= 0x7fffffff) { this.blockerStamp.fill(0); this.curStamp = 1; }
    return this.curStamp;
  }

  houseAt(pos) {
    for (let i = 0; i < this.houses.length; i++) {
      const h = this.houses[i];
      if (pos.x > h.x - h.w / 2 && pos.x < h.x + h.w / 2 && pos.z > h.z - h.d / 2 && pos.z < h.z + h.d / 2 && pos.y < h.h - 0.3) return h;
    }
    return null;
  }

  surfaceTypeAt(pos) {
    if (this.houseAt(pos)) return 'wood';
    if (Math.abs(pos.x) < 7.5 || Math.abs(pos.z) < 7 || (Math.abs(pos.x) < 56 && pos.z < -123 && pos.z > -147)) return 'road';
    return 'sand';
  }

  poiAt(pos) {
    for (let i = 0; i < POIS.length; i++) {
      const p = POIS[i];
      if (Math.hypot(pos.x - p.x, pos.z - p.z) < p.r) return p.name;
    }
    return 'DESERT';
  }

  flashAt(x, y, z, intensity = 12, life = 0.08) {
    this.flashLight.position.set(x, y, z);
    this.flashLight.intensity = intensity;
    this.flashLife = Math.max(this.flashLife, life);
  }
}
