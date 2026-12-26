// Layered procedural Web Audio sound engine for Boom Wars: Tactical BR.
// No external audio files required; supports spatial panning, canyon echo tails,
// surface-aware footsteps, blue-zone hum, red-zone whistles, and multi-harmonic vehicles.

const clamp = (n, a, b) => (n < a ? a : n > b ? b : n);

export class SoundEngine {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.ambBus = null;
    this.vehBus = null;
    this.noiseBuf = null;
    this.pinkBuf = null;
    this.echoNode = null;
    this.windGain = null;
    this.windFilter = null;
    this.zoneHumGain = null;
    this.planeGain = null;
    this.planeOsc = null;
    this.vehMotor = null;
    this.npcMotor = null;
    this.failed = false;
  }

  unlock() {
    if (this.failed) return;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) throw new Error('Web Audio unavailable');
        const c = (this.ctx = new AC());

        // Master -> Compressor -> Destination
        const comp = c.createDynamicsCompressor();
        comp.threshold.value = -16;
        comp.knee.value = 18;
        comp.ratio.value = 6;
        comp.attack.value = 0.004;
        comp.release.value = 0.14;
        comp.connect(c.destination);

        this.master = c.createGain();
        this.master.gain.value = 0;
        this.master.connect(comp);

        this.sfxBus = c.createGain();
        this.sfxBus.connect(this.master);
        this.ambBus = c.createGain();
        this.ambBus.connect(this.master);
        this.vehBus = c.createGain();
        this.vehBus.connect(this.master);

        // Simple outdoor canyon slapback echo send (lightweight & atmospheric)
        const delay = c.createDelay(0.6);
        delay.delayTime.value = 0.24;
        const fb = c.createGain();
        fb.gain.value = 0.22;
        const echoLP = c.createBiquadFilter();
        echoLP.type = 'lowpass';
        echoLP.frequency.value = 1350;
        const echoWet = c.createGain();
        echoWet.gain.value = 0.28;
        delay.connect(echoLP);
        echoLP.connect(fb);
        fb.connect(delay);
        echoLP.connect(echoWet);
        echoWet.connect(this.sfxBus);
        this.echoNode = delay;

        // White noise buffer (2s)
        this.noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
        const w = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < w.length; i++) w[i] = Math.random() * 2 - 1;

        // Pink-ish noise buffer (3s) for natural wind / ambience
        this.pinkBuf = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
        const pk = this.pinkBuf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < pk.length; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + white * 0.029;
          b1 = 0.985 * b1 + white * 0.032;
          b2 = 0.950 * b2 + white * 0.048;
          pk[i] = clamp((b0 + b1 + b2 + white * 0.18) * 1.4, -1, 1);
        }

        // Continuous desert wind bed
        const wind = c.createBufferSource();
        wind.buffer = this.pinkBuf;
        wind.loop = true;
        this.windFilter = c.createBiquadFilter();
        this.windFilter.type = 'bandpass';
        this.windFilter.frequency.value = 420;
        this.windFilter.Q.value = 0.65;
        this.windGain = c.createGain();
        this.windGain.gain.value = 0;
        wind.connect(this.windFilter);
        this.windFilter.connect(this.windGain);
        this.windGain.connect(this.ambBus);
        wind.start();

        // Blue zone electric hum
        const zOsc = c.createOscillator();
        zOsc.type = 'sawtooth';
        zOsc.frequency.value = 82;
        const zFilter = c.createBiquadFilter();
        zFilter.type = 'lowpass';
        zFilter.frequency.value = 210;
        this.zoneHumGain = c.createGain();
        this.zoneHumGain.gain.value = 0;
        zOsc.connect(zFilter);
        zFilter.connect(this.zoneHumGain);
        this.zoneHumGain.connect(this.ambBus);
        zOsc.start();

        // Aircraft / cargo plane drone
        this.planeOsc = c.createOscillator();
        this.planeOsc.type = 'sawtooth';
        this.planeOsc.frequency.value = 58;
        const pF = c.createBiquadFilter();
        pF.type = 'lowpass';
        pF.frequency.value = 185;
        this.planeGain = c.createGain();
        this.planeGain.gain.value = 0;
        this.planeOsc.connect(pF);
        pF.connect(this.planeGain);
        this.planeGain.connect(this.ambBus);
        this.planeOsc.start();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      this.applyMix(true);
    } catch (_) {
      this.failed = true;
    }
  }

  applyMix(active = true) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = this.settings;
    const on = !s.muted && active;
    this.master.gain.setTargetAtTime(on ? s.masterVolume : 0, t, 0.04);
    this.sfxBus.gain.setTargetAtTime(s.sfxVolume, t, 0.04);
    this.ambBus.gain.setTargetAtTime(s.ambienceVolume, t, 0.04);
    this.vehBus.gain.setTargetAtTime(s.vehicleVolume, t, 0.04);
  }

  _spatial(pos, listenerPos, listenerYaw, maxDist = 175) {
    if (!pos || !listenerPos) return { gain: 1, pan: 0, cutoff: 14000, dist: 0 };
    const dx = pos.x - listenerPos.x;
    const dz = pos.z - listenerPos.z;
    const d = Math.hypot(dx, dz);
    if (d > maxDist) return { gain: 0, pan: 0, cutoff: 400, dist: d };
    const gain = 1 / (1 + d * 0.068 + d * d * 0.00075);
    const pan = this.settings.spatialAudio
      ? clamp((dx * Math.cos(listenerYaw) - dz * Math.sin(listenerYaw)) / Math.max(4, d), -0.92, 0.92)
      : 0;
    const cutoff = clamp(14000 - d * 95, 750, 14000);
    return { gain, pan, cutoff, dist: d };
  }

  _route(node, duration, gain, pan, delay, bus, sendEcho = false) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + delay;
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    node.connect(env);
    let out = env;
    let panner = null;
    if (c.createStereoPanner && Math.abs(pan) > 0.01) {
      panner = c.createStereoPanner();
      panner.pan.value = pan;
      env.connect(panner);
      out = panner;
    }
    out.connect(bus || this.sfxBus);
    if (sendEcho && this.echoNode) out.connect(this.echoNode);
    return { t, env, panner };
  }

  noise(duration, gain, cutoff, pan = 0, delay = 0, type = 'lowpass', q = 1, buf = null, bus = null, sendEcho = false) {
    if (!this.ctx || this.settings.muted || gain < 0.002) return;
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = buf || this.noiseBuf;
    const flt = c.createBiquadFilter();
    flt.type = type;
    flt.frequency.value = clamp(cutoff, 80, 16000);
    flt.Q.value = q;
    src.connect(flt);
    const r = this._route(flt, duration, gain, pan, delay, bus, sendEcho);
    src.start(r.t);
    src.stop(r.t + duration + 0.02);
    src.onended = () => {
      src.disconnect(); flt.disconnect(); r.env.disconnect();
      if (r.panner) r.panner.disconnect();
    };
  }

  tone(f0, f1, duration, gain, type = 'sine', pan = 0, delay = 0, bus = null, sendEcho = false) {
    if (!this.ctx || this.settings.muted || gain < 0.002) return;
    const c = this.ctx;
    const osc = c.createOscillator();
    osc.type = type;
    const r = this._route(osc, duration, gain, pan, delay, bus, sendEcho);
    osc.frequency.setValueAtTime(Math.max(18, f0), r.t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, f1), r.t + duration);
    osc.start(r.t);
    osc.stop(r.t + duration + 0.02);
    osc.onended = () => {
      osc.disconnect(); r.env.disconnect();
      if (r.panner) r.panner.disconnect();
    };
  }

  gunshot(kind, pos, listenerPos, listenerYaw, inside = false) {
    if (!this.ctx || this.settings.muted) return;
    const sp = this._spatial(pos, listenerPos, listenerYaw, kind === 'sniper' ? 240 : 185);
    if (sp.gain < 0.008) return;
    const g = sp.gain;
    const p = sp.pan;
    const self = !pos;
    const echo = !inside && (self || sp.dist < 130);
    const lp = Math.min(sp.cutoff, inside ? 5200 : 14000);

    if (kind === 'sniper') {
      // Thunderous crack + punch + desert echo + bolt cycle (self)
      this.noise(0.55, g * 0.85, Math.min(lp, 2600), p, 0, 'lowpass', 0.8, null, null, echo);
      this.noise(0.11, g * 0.55, Math.min(lp, 5800), p, 0, 'highpass', 0.9);
      this.tone(140, 32, 0.42, g * 0.85, 'triangle', p, 0, null, echo);
      this.tone(68, 22, 0.48, g * 0.45, 'sawtooth', p);
      if (self) {
        this.noise(0.06, 0.14, 3400, 0.25, 0.36, 'bandpass', 2.4);
        this.tone(420, 290, 0.055, 0.08, 'square', 0.25, 0.42);
        this.noise(0.06, 0.14, 3900, 0.25, 0.54, 'bandpass', 2.4);
      }
    } else if (kind === 'sg') {
      // Heavy booming 12-gauge + pump rack
      this.noise(0.32, g * 0.78, Math.min(lp, 2400), p, 0, 'lowpass', 0.9, null, null, echo);
      this.tone(138, 26, 0.28, g * 0.8, 'triangle', p);
      this.tone(62, 20, 0.34, g * 0.55, 'sawtooth', p, 0.01);
      if (self) {
        this.noise(0.08, 0.18, 2600, 0.2, 0.30, 'bandpass', 2);
        this.noise(0.08, 0.16, 3100, 0.2, 0.40, 'bandpass', 2.2);
      }
    } else if (kind === 'smg') {
      // Crisp tight pop + fast bolt
      this.noise(0.085, g * 0.36, Math.min(lp, 4900), p, 0, 'bandpass', 1.1, null, null, false);
      this.tone(245, 58, 0.068, g * 0.32, 'triangle', p);
      if (self) this.tone(3200, 2400, 0.025, 0.03, 'sine', 0.35, 0.18);
    } else if (kind === 'm4') {
      // Clean punchy tactical rifle
      this.noise(0.14, g * 0.46, Math.min(lp, 4200), p, 0, 'lowpass', 0.8, null, null, echo);
      this.noise(0.045, g * 0.32, Math.min(lp, 6200), p, 0, 'highpass', 1.0);
      this.tone(195, 44, 0.09, g * 0.38, 'triangle', p);
      if (self) this.tone(3900, 2800, 0.028, 0.032, 'sine', 0.38, 0.22);
    } else {
      // AKM: deeper metallic bark
      this.noise(0.18, g * 0.54, Math.min(lp, 3400), p, 0, 'lowpass', 0.85, null, null, echo);
      this.tone(162, 36, 0.11, g * 0.46, 'triangle', p);
      this.tone(92, 32, 0.12, g * 0.25, 'sawtooth', p);
      if (self) this.tone(3600, 2300, 0.032, 0.035, 'sine', 0.4, 0.25);
    }
  }

  footstep(surface = 'sand', stance = 'stand', pos = null, listenerPos = null, listenerYaw = 0) {
    if (!this.ctx || this.settings.muted) return;
    const sp = this._spatial(pos, listenerPos, listenerYaw, 38);
    if (sp.gain < 0.02) return;
    const vol = (stance === 'prone' ? 0.04 : stance === 'crouch' ? 0.07 : 0.15) * sp.gain;
    if (surface === 'wood') {
      this.tone(145, 72, 0.05, vol * 0.85, 'triangle', sp.pan);
      this.noise(0.05, vol * 0.7, 1750, sp.pan, 0, 'bandpass', 1.6);
    } else if (surface === 'road') {
      this.noise(0.06, vol * 0.9, 1300, sp.pan, 0, 'bandpass', 1.2);
      this.tone(120, 52, 0.04, vol * 0.5, 'sine', sp.pan);
    } else {
      // Desert sand crunch
      this.noise(0.08, vol * 0.95, 780, sp.pan, 0, 'bandpass', 0.9, this.pinkBuf);
      this.tone(96, 44, 0.045, vol * 0.45, 'sine', sp.pan);
    }
  }

  event(kind, pos = null, listenerPos = null, listenerYaw = 0) {
    if (!this.ctx || this.settings.muted) return;
    const sp = this._spatial(pos, listenerPos, listenerYaw, kind === 'blast' || kind === 'redzone' ? 250 : 120);
    const g = sp.gain;
    const p = sp.pan;
    if (g < 0.01 && pos) return;

    switch (kind) {
      case 'reload':
        this.noise(0.09, 0.14, 2900, 0, 0, 'bandpass', 1.8);
        this.tone(330, 140, 0.05, 0.1, 'square');
        this.noise(0.08, 0.16, 4200, 0, 0.25, 'bandpass', 2);
        break;
      case 'ready':
        this.tone(510, 190, 0.045, 0.11, 'square');
        this.noise(0.045, 0.12, 4300);
        break;
      case 'jump': this.noise(0.11, 0.11, 780, 0, 0, 'lowpass', 1, this.pinkBuf); break;
      case 'land':
        this.noise(0.17, g * 0.24, 520, p, 0, 'lowpass', 1, this.pinkBuf);
        this.tone(98, 30, 0.14, g * 0.26, 'sine', p);
        break;
      case 'chute':
        this.noise(0.7, g * 0.36, 1300, p, 0, 'lowpass', 0.8, this.pinkBuf);
        this.tone(125, 38, 0.2, g * 0.22, 'triangle', p);
        break;
      case 'throw':
        this.noise(0.14, 0.17, 2300);
        this.tone(620, 290, 0.05, 0.07, 'square');
        break;
      case 'bounce': this.tone(240, 78, 0.065, g * 0.22, 'triangle', p); break;
      case 'beep': this.tone(1320, 1210, 0.055, g * 0.12, 'square', p); break;
      case 'smoke':
        this.noise(1.6, g * 0.34, 1500, p, 0, 'bandpass', 0.8, this.pinkBuf);
        break;
      case 'whistle':
        this.tone(1180, 290, 1.35, g * 0.18, 'sine', p);
        this.noise(1.1, g * 0.12, 1600, p, 0.2, 'bandpass', 1.5, this.pinkBuf);
        break;
      case 'blast':
      case 'redzone':
        this.noise(1.25, g * 0.95, Math.min(sp.cutoff, 980), p, 0, 'lowpass', 0.7, this.pinkBuf, null, true);
        this.noise(0.45, g * 0.65, 2200, p, 0, 'lowpass', 0.9);
        this.tone(92, 18, 0.82, g * 0.98, 'sine', p);
        this.tone(52, 16, 0.95, g * 0.5, 'sawtooth', p);
        break;
      case 'hit': this.tone(920, 390, 0.04, 0.095, 'triangle'); break;
      case 'armor_crack':
        this.noise(0.16, 0.24, 3400, 0, 0, 'bandpass', 2);
        this.tone(880, 240, 0.14, 0.16, 'sawtooth');
        break;
      case 'headshot':
        this.tone(1820, 1340, 0.085, 0.15, 'sine');
        this.tone(2520, 1980, 0.095, 0.1, 'triangle', 0, 0.025);
        break;
      case 'elim':
        this.tone(523, 660, 0.11, 0.14, 'triangle');
        this.tone(784, 1046, 0.2, 0.13, 'sine', 0, 0.075);
        break;
      case 'hurt':
        this.noise(0.12, 0.22, 480);
        this.tone(145, 42, 0.13, 0.2);
        break;
      case 'pickup':
        this.tone(540, 620, 0.08, 0.1);
        this.tone(820, 920, 0.11, 0.09, 'sine', 0, 0.065);
        break;
      case 'drink':
        this.noise(0.14, 0.12, 5200, 0, 0, 'highpass', 1.2);
        this.noise(0.32, 0.1, 3800, 0, 0.12, 'bandpass', 1.5, this.pinkBuf);
        this.tone(420, 660, 0.12, 0.07, 'sine', 0, 0.35);
        break;
      case 'heal':
        this.tone(440, 700, 0.16, 0.1);
        this.tone(740, 920, 0.16, 0.09, 'sine', 0, 0.12);
        break;
      case 'airdrop':
        this.tone(330, 440, 0.22, 0.11, 'triangle');
        this.tone(440, 554, 0.24, 0.11, 'triangle', 0, 0.14);
        this.tone(660, 880, 0.36, 0.1, 'sine', 0, 0.28);
        break;
      case 'ping':
        this.tone(980, 1320, 0.07, 0.09, 'sine');
        this.tone(1320, 1320, 0.06, 0.06, 'sine', 0, 0.06);
        break;
      case 'horn':
        this.tone(392, 392, 0.38, g * 0.18, 'sawtooth', p, 0, this.vehBus);
        this.tone(494, 494, 0.38, g * 0.15, 'sawtooth', p, 0, this.vehBus);
        break;
    }
  }

  tick(opts) {
    if (!this.ctx) return;
    const { active, aboard, falling, chute, inZone, nearZone, planeDist, drivenVeh, nearestNpcVeh, listenerPos, listenerYaw } = opts;
    this.applyMix(active);
    const t = this.ctx.currentTime;

    // Wind shifts louder during freefall / parachute / blue zone
    const windAmt = !active ? 0 : falling ? 0.26 : chute ? 0.11 : aboard ? 0.06 : inZone ? 0.095 : 0.028;
    const windFreq = falling ? 920 : chute ? 620 : inZone ? 540 : 390;
    this.windGain.gain.setTargetAtTime(windAmt, t, 0.14);
    this.windFilter.frequency.setTargetAtTime(windFreq, t, 0.18);

    // Blue zone electric hum near or outside the storm wall
    const zHum = active ? (inZone ? 0.075 : nearZone ? 0.032 : 0) : 0;
    this.zoneHumGain.gain.setTargetAtTime(zHum, t, 0.16);

    // Aircraft drone
    const pGain = active && planeDist < 380 ? (aboard ? 0.075 : 0.055 / (1 + planeDist * 0.035)) : 0;
    this.planeGain.gain.setTargetAtTime(pGain, t, 0.12);

    // Player vehicle multi-oscillator engine + turbo
    if (!this.vehMotor && active && drivenVeh) {
      const c = this.ctx;
      const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 44;
      const o2 = c.createOscillator(); o2.type = 'triangle'; o2.frequency.value = 88;
      const flt = c.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = 380;
      const gain = c.createGain(); gain.gain.value = 0;
      o1.connect(flt); o2.connect(flt); flt.connect(gain); gain.connect(this.vehBus);
      o1.start(); o2.start();
      this.vehMotor = { o1, o2, flt, gain };
    }
    if (this.vehMotor) {
      const driving = active && drivenVeh && !drivenVeh.destroyed;
      const spd = driving ? Math.abs(drivenVeh.speed) : 0;
      const boost = driving && drivenVeh.boosting ? 26 : 0;
      this.vehMotor.gain.gain.setTargetAtTime(driving ? 0.045 + spd * 0.0022 : 0, t, 0.06);
      this.vehMotor.o1.frequency.setTargetAtTime(44 + spd * 5.2 + boost, t, 0.08);
      this.vehMotor.o2.frequency.setTargetAtTime(88 + spd * 10.4 + boost * 1.8, t, 0.08);
      this.vehMotor.flt.frequency.setTargetAtTime(340 + spd * 24 + boost * 14, t, 0.08);
    }

    // Nearest NPC vehicle engine
    if (!this.npcMotor && nearestNpcVeh) {
      const c = this.ctx;
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 48;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 360;
      const g = c.createGain(); g.gain.value = 0;
      o.connect(f); f.connect(g);
      let pan = null;
      if (c.createStereoPanner) { pan = c.createStereoPanner(); g.connect(pan); pan.connect(this.vehBus); }
      else g.connect(this.vehBus);
      o.start();
      this.npcMotor = { o, f, g, pan };
    }
    if (this.npcMotor) {
      const sp = nearestNpcVeh ? this._spatial(nearestNpcVeh.pos, listenerPos, listenerYaw, 110) : { gain: 0, pan: 0 };
      const spd = nearestNpcVeh ? Math.abs(nearestNpcVeh.speed) : 0;
      this.npcMotor.g.gain.setTargetAtTime(sp.gain * (0.04 + spd * 0.0025), t, 0.12);
      this.npcMotor.o.frequency.setTargetAtTime(48 + spd * 5.5, t, 0.12);
      if (this.npcMotor.pan) this.npcMotor.pan.pan.setTargetAtTime(sp.pan, t, 0.12);
    }
  }
}
