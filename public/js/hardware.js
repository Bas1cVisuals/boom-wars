// GPU/CPU hardware profiling, quality tier definitions, and adaptive dynamic resolution scaler.

export const QUALITY_PROFILES = {
  low: {
    key: 'low', label: 'LOW (Eco / Old GPU)',
    minDpr: 0.65, maxDpr: 1.0, antialias: false,
    shadows: false, shadowSize: 512, shadowRange: 64,
    pbr: false, bump: false, shells: false,
    fogNear: 95, fogFar: 240, camFar: 460,
    dustCount: 36, cloudCount: 8, maxEffects: 65,
    toneMapping: false, exposure: 1.0, texScale: 0.5,
    skySize: 128, botLodDist: 85
  },
  medium: {
    key: 'medium', label: 'MEDIUM (Balanced)',
    minDpr: 0.75, maxDpr: 1.25, antialias: true,
    shadows: true, shadowSize: 1024, shadowRange: 95,
    pbr: false, bump: true, shells: true,
    fogNear: 125, fogFar: 300, camFar: 600,
    dustCount: 85, cloudCount: 14, maxEffects: 120,
    toneMapping: true, exposure: 1.02, texScale: 1.0,
    skySize: 256, botLodDist: 125
  },
  high: {
    key: 'high', label: 'HIGH (Desktop / Flagship)',
    minDpr: 0.9, maxDpr: 1.5, antialias: true,
    shadows: true, shadowSize: 2048, shadowRange: 125,
    pbr: true, bump: true, shells: true,
    fogNear: 150, fogFar: 360, camFar: 780,
    dustCount: 150, cloudCount: 20, maxEffects: 180,
    toneMapping: true, exposure: 1.08, texScale: 1.0,
    skySize: 256, botLodDist: 170
  },
  ultra: {
    key: 'ultra', label: 'ULTRA (High-End GPU)',
    minDpr: 1.0, maxDpr: 2.0, antialias: true,
    shadows: true, shadowSize: 2048, shadowRange: 150,
    pbr: true, bump: true, shells: true,
    fogNear: 170, fogFar: 420, camFar: 920,
    dustCount: 220, cloudCount: 24, maxEffects: 240,
    toneMapping: true, exposure: 1.12, texScale: 1.0,
    skySize: 512, botLodDist: 230
  }
};

function detectPlatform(ua) {
  if (/iPad|iPhone|iPod/i.test(ua)) return 'iOS';
  if (/Android/i.test(ua)) return 'Android';
  if (/CrOS/i.test(ua)) return 'ChromeOS';
  if (/Win(dows|32|64)/i.test(ua)) return 'Windows';
  if (/Mac OS X|Macintosh/i.test(ua)) return 'macOS';
  if (/Linux|X11|Ubuntu|Fedora|Arch/i.test(ua)) return 'Linux';
  return 'Web';
}

export function detectHardware(gl = null) {
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  const cores = Number(nav.hardwareConcurrency) || 4;
  const memory = Number(nav.deviceMemory) || 0;
  const ua = String(nav.userAgent || '');
  const platform = detectPlatform(ua);
  const isTouch = (typeof window !== 'undefined' && ('ontouchstart' in window || (nav.maxTouchPoints || 0) > 0));
  const isMobile = /Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile/i.test(ua) || (isTouch && typeof window !== 'undefined' && window.innerWidth <= 900);

  let gpu = 'Standard GPU';
  let maxTex = 4096;
  let isSoftware = false;
  if (gl && gl.getParameter) {
    try {
      maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
      const ext = gl.getExtension && gl.getExtension('WEBGL_debug_renderer_info');
      const raw = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      if (raw) gpu = String(raw).replace(/\s+/g, ' ').trim();
    } catch (_) {}
  }
  const gpuLow = gpu.toLowerCase();
  if (/swiftshader|llvmpipe|softpipe|software|warp|subzero|basic render/i.test(gpuLow)) isSoftware = true;
  const isIntegratedWeak = /intel.*(hd [2345]|uhd 60[05]|celeron|pentium)|adreno [345]|mali-(400|450|t6|t7|t8|g31|g51|g52)|powervr|mesa.*(intel.*(hd|bay|haswell|ivy))/i.test(gpuLow);
  const isHighEndGpu = /rtx|rx [6789]|radeon pro|radv|gtx 1[06]|gtx 20|apple m[1-5]|apple gpu|adreno [78]|mali-g7[789]|mali-g71[05]|immortalis|arc a[57]/i.test(gpuLow);

  let tier = 'high';
  if (isSoftware || maxTex <= 2048 || cores <= 2 || (memory > 0 && memory <= 2)) {
    tier = 'low';
  } else if (isIntegratedWeak || (isMobile && !isHighEndGpu) || (memory > 0 && memory <= 4)) {
    tier = 'medium';
  } else if (!isMobile && isHighEndGpu && cores >= 8 && (memory === 0 || memory >= 8)) {
    tier = 'ultra';
  } else if (!isMobile && cores >= 4) {
    tier = 'high';
  } else {
    tier = 'medium';
  }

  const shortGpu = gpu.length > 36 ? gpu.slice(0, 33) + '…' : gpu;
  return {
    gpu: shortGpu,
    gpuFull: gpu,
    platform,
    cores,
    memory,
    maxTex,
    isMobile,
    isTouch,
    isSoftware,
    tier,
    summary: `${tier.toUpperCase()} · ${platform} · ${cores}C${memory ? ` · ${memory}GB` : ''} · ${shortGpu}`
  };
}

export function resolveQualityProfile(settingKey, hwTier) {
  if (settingKey && settingKey !== 'auto' && QUALITY_PROFILES[settingKey]) {
    return QUALITY_PROFILES[settingKey];
  }
  return QUALITY_PROFILES[hwTier] || QUALITY_PROFILES.medium;
}

const STD_REFRESH = [60, 75, 90, 120, 144, 165, 240];

export function snapRefreshRate(hz) {
  let best = 60, bd = Infinity;
  for (let i = 0; i < STD_REFRESH.length; i++) {
    const d = Math.abs(hz - STD_REFRESH[i]);
    if (d < bd) { bd = d; best = STD_REFRESH[i]; }
  }
  return best;
}

export class RefreshRateMonitor {
  constructor() {
    this.samples = [];
    this.detectedHz = 60;
    this.locked = false;
    this.lastStamp = 0;
  }

  sample(nowMs) {
    if (this.lastStamp > 0) {
      const dtMs = nowMs - this.lastStamp;
      if (dtMs >= 3 && dtMs <= 34) {
        this.samples.push(dtMs);
        if (this.samples.length > 48) this.samples.shift();
        if (this.samples.length >= 18) {
          const sorted = this.samples.slice().sort((a, b) => a - b);
          const q1 = sorted[Math.floor(sorted.length * 0.25)];
          const rawHz = 1000 / Math.max(3.5, q1);
          this.detectedHz = snapRefreshRate(rawHz);
          this.locked = true;
        }
      }
    }
    this.lastStamp = nowMs;
    return this.detectedHz;
  }
}

export class AdaptiveScaler {
  constructor(renderer, profile) {
    this.renderer = renderer;
    this.profile = profile;
    this.enabled = true;
    const native = typeof devicePixelRatio !== 'undefined' ? (devicePixelRatio || 1) : 1;
    this.nativeDpr = Math.max(1, Math.min(native, 2.5));
    this.scale = Math.min(this.nativeDpr, profile.maxDpr);
    this.minScale = Math.min(this.nativeDpr, profile.minDpr);
    this.maxScale = Math.min(this.nativeDpr, profile.maxDpr);
    this.targetHz = 60;
    this.frames = 0;
    this.time = 0;
    this.lastFps = 60;
    this.lastMs = 16.7;
    this.cooldown = 0;
    this.apply();
  }

  setTargetHz(hz) {
    this.targetHz = Math.max(30, Math.min(240, Number(hz) || 60));
  }

  setProfile(profile, enabled = this.enabled) {
    this.profile = profile;
    this.enabled = !!enabled;
    this.minScale = Math.min(this.nativeDpr, profile.minDpr);
    this.maxScale = Math.min(this.nativeDpr, profile.maxDpr);
    this.scale = this.maxScale;
    this.frames = 0;
    this.time = 0;
    this.cooldown = 1.0;
    this.apply();
  }

  apply() {
    if (this.renderer && this.renderer.setPixelRatio) {
      this.renderer.setPixelRatio(Number(this.scale.toFixed(2)));
    }
  }

  sample(dt, active) {
    if (!active || dt <= 0 || dt > 0.25) return false;
    this.frames++;
    this.time += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.time < 0.75) return false;
    this.lastFps = Math.round(this.frames / this.time);
    this.lastMs = (this.time / this.frames) * 1000;
    this.frames = 0;
    this.time = 0;

    if (!this.enabled || this.cooldown > 0) return true;
    const prev = this.scale;
    const lowThresh = this.targetHz * 0.68;
    const midThresh = this.targetHz * 0.82;
    const highThresh = this.targetHz * 0.94;
    if (this.lastFps < lowThresh && this.scale > this.minScale) {
      this.scale = Math.max(this.minScale, this.scale - 0.12);
      this.cooldown = 1.4;
    } else if (this.lastFps < midThresh && this.scale > this.minScale + 0.05) {
      this.scale = Math.max(this.minScale, this.scale - 0.06);
      this.cooldown = 1.8;
    } else if (this.lastFps >= highThresh && this.scale < this.maxScale) {
      this.scale = Math.min(this.maxScale, this.scale + 0.06);
      this.cooldown = 2.2;
    }
    if (Math.abs(this.scale - prev) >= 0.02) this.apply();
    return true;
  }

  getScalePct() {
    return Math.round((this.scale / Math.max(0.5, this.nativeDpr)) * 100);
  }
}
