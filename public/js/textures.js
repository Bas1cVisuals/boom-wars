// Procedural CanvasTexture generators (zero external image downloads).

function makePrng(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
}

export function createCanvasTexture(T, size, drawFn, repeatX = 1, repeatY = 1) {
  if (!T.CanvasTexture || typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    if (!g || !g.fillRect) return null;
    drawFn(g, size);
    const tex = new T.CanvasTexture(c);
    if (T.RepeatWrapping) {
      tex.wrapS = T.RepeatWrapping;
      tex.wrapT = T.RepeatWrapping;
    }
    if (tex.repeat && tex.repeat.set) tex.repeat.set(repeatX, repeatY);
    if ('SRGBColorSpace' in T) tex.colorSpace = T.SRGBColorSpace;
    return tex;
  } catch (_) {
    return null;
  }
}

export function buildTexturePack(T) {
  const sand = createCanvasTexture(T, 128, (g, s) => {
    const r = makePrng(101);
    g.fillStyle = '#aeb28c'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 1100; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(240,226,184,.17)' : 'rgba(92,98,72,.15)';
      g.fillRect(r() * s, r() * s, 1 + r() * 5, 1 + r() * 2);
    }
    g.strokeStyle = 'rgba(228,214,170,.14)';
    for (let y = 6; y < s; y += 14) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(s, y + 3); g.stroke();
    }
  }, 28, 28);

  const grass = createCanvasTexture(T, 128, (g, s) => {
    const r = makePrng(155);
    g.fillStyle = '#7f9268'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = r() > 0.48 ? 'rgba(165,184,120,.2)' : 'rgba(54,70,44,.22)';
      g.fillRect(r() * s, r() * s, 2 + r() * 3, 2 + r() * 4);
    }
  }, 8, 8);

  const road = createCanvasTexture(T, 128, (g, s) => {
    const r = makePrng(202);
    g.fillStyle = '#6f6c62'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 850; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(188,180,162,.14)' : 'rgba(34,34,30,.18)';
      g.fillRect(r() * s, r() * s, 2 + r() * 3, 2 + r() * 3);
    }
  }, 2, 22);

  const wall = createCanvasTexture(T, 64, (g, s) => {
    const r = makePrng(303);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 380; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(255,250,238,.16)' : 'rgba(84,76,58,.1)';
      g.fillRect(r() * s, r() * s, 2 + r() * 4, 1 + r() * 2);
    }
    g.fillStyle = 'rgba(72,66,54,.12)';
    g.fillRect(0, s * 0.82, s, s * 0.18);
  }, 1, 1);

  const metal = createCanvasTexture(T, 64, (g, s) => {
    g.fillStyle = '#d4dcd4'; g.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 8) {
      g.fillStyle = 'rgba(40,54,48,.16)'; g.fillRect(x, 0, 2, s);
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 2, 0, 2, s);
    }
  }, 1, 1);

  const water = createCanvasTexture(T, 128, (g, s) => {
    const r = makePrng(404);
    g.fillStyle = '#5c8484'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 200; i++) {
      g.fillStyle = r() > 0.44 ? 'rgba(205,228,225,.18)' : 'rgba(36,62,68,.2)';
      g.fillRect(r() * s, r() * s, 10 + r() * 20, 1 + r() * 2);
    }
  }, 30, 30);

  return { sand, grass, road, wall, metal, water };
}

export function buildSkyTexture(T, stops) {
  return createCanvasTexture(T, 256, (g, s) => {
    const grad = g.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, stops[0]);
    grad.addColorStop(0.32, stops[1]);
    grad.addColorStop(0.50, stops[2]);
    grad.addColorStop(0.62, stops[3]);
    grad.addColorStop(1, stops[4]);
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
  }, 1, 1);
}
