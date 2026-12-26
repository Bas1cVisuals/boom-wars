// High-detail procedural PBR-ready CanvasTexture + bump/height map generators
// (zero external downloads; adapts gracefully for low-end and high-end GPUs).

function makePrng(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
}

export function createCanvasTexture(T, size, drawFn, repeatX = 1, repeatY = 1, isColor = true) {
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
    if (isColor && 'SRGBColorSpace' in T) tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  } catch (_) {
    return null;
  }
}

export function buildTexturePack(T) {
  const sand = createCanvasTexture(T, 256, (g, s) => {
    const r = makePrng(101);
    g.fillStyle = '#b4b18e'; g.fillRect(0, 0, s, s);
    // Soft wind dune ripples
    for (let y = 0; y < s; y += 16) {
      const grad = g.createLinearGradient(0, y, 0, y + 16);
      grad.addColorStop(0, 'rgba(246,232,190,0.16)');
      grad.addColorStop(0.5, 'rgba(92,88,62,0.11)');
      grad.addColorStop(1, 'rgba(246,232,190,0.0)');
      g.fillStyle = grad;
      g.fillRect(0, y, s, 16);
    }
    // Mineral grain & desert pebbles
    for (let i = 0; i < 3200; i++) {
      const px = r() * s, py = r() * s;
      g.fillStyle = r() > 0.48 ? 'rgba(248,236,200,.2)' : 'rgba(84,78,56,.18)';
      g.fillRect(px, py, 1 + r() * 3, 1 + r() * 2);
    }
    for (let i = 0; i < 65; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(130,118,90,.35)' : 'rgba(218,206,174,.3)';
      g.fillRect(r() * s, r() * s, 2 + r() * 4, 2 + r() * 3);
    }
  }, 30, 30);

  const sandBump = createCanvasTexture(T, 128, (g, s) => {
    const r = makePrng(109);
    g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 8) {
      g.fillStyle = y % 16 === 0 ? 'rgba(220,220,220,0.28)' : 'rgba(40,40,40,0.22)';
      g.fillRect(0, y, s, 5);
    }
    for (let i = 0; i < 900; i++) {
      const v = Math.floor(70 + r() * 140);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(r() * s, r() * s, 2, 2);
    }
  }, 30, 30, false);

  const grass = createCanvasTexture(T, 256, (g, s) => {
    const r = makePrng(155);
    g.fillStyle = '#758b5f'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 2400; i++) {
      g.fillStyle = r() > 0.45 ? 'rgba(162,188,116,.24)' : 'rgba(44,64,38,.26)';
      g.fillRect(r() * s, r() * s, 2 + r() * 3, 3 + r() * 5);
    }
  }, 10, 10);

  const road = createCanvasTexture(T, 256, (g, s) => {
    const r = makePrng(202);
    g.fillStyle = '#626058'; g.fillRect(0, 0, s, s);
    // Subtle worn tire lanes
    g.fillStyle = 'rgba(40,40,36,0.22)';
    g.fillRect(s * 0.22, 0, s * 0.14, s);
    g.fillRect(s * 0.64, 0, s * 0.14, s);
    // Asphalt aggregate grit
    for (let i = 0; i < 3200; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(196,190,174,.16)' : 'rgba(28,28,24,.24)';
      g.fillRect(r() * s, r() * s, 1 + r() * 2.5, 1 + r() * 2.5);
    }
    // Weathered crack lines
    g.strokeStyle = 'rgba(26,26,22,0.28)';
    g.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      const x = r() * s, y = r() * s;
      g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 40, y + r() * 44); g.stroke();
    }
  }, 2, 22);

  const roadBump = createCanvasTexture(T, 128, (g, s) => {
    const r = makePrng(211);
    g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 1600; i++) {
      const v = Math.floor(60 + r() * 150);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(r() * s, r() * s, 2, 2);
    }
  }, 2, 22, false);

  const wall = createCanvasTexture(T, 128, (g, s) => {
    const r = makePrng(303);
    g.fillStyle = '#f8f5ec'; g.fillRect(0, 0, s, s);
    // Stucco grain
    for (let i = 0; i < 950; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(255,252,242,.2)' : 'rgba(84,74,56,.12)';
      g.fillRect(r() * s, r() * s, 2 + r() * 4, 1 + r() * 3);
    }
    // Subtle weathering & dark base dampness
    const grad = g.createLinearGradient(0, s * 0.72, 0, s);
    grad.addColorStop(0, 'rgba(72,64,48,0)');
    grad.addColorStop(1, 'rgba(62,56,42,0.28)');
    g.fillStyle = grad;
    g.fillRect(0, s * 0.72, s, s * 0.28);
    // Top roof edge dust shadow
    g.fillStyle = 'rgba(58,54,44,0.14)';
    g.fillRect(0, 0, s, s * 0.08);
  }, 1, 1);

  const wallBump = createCanvasTexture(T, 128, (g, s) => {
    const r = makePrng(311);
    g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 1200; i++) {
      const v = Math.floor(75 + r() * 115);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(r() * s, r() * s, 3, 2);
    }
  }, 1, 1, false);

  const metal = createCanvasTexture(T, 128, (g, s) => {
    g.fillStyle = '#cfd8d0'; g.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 12) {
      g.fillStyle = 'rgba(38,52,46,.2)'; g.fillRect(x, 0, 3, s);
      g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x + 3, 0, 3, s);
    }
    // Corner rivets
    g.fillStyle = 'rgba(42,50,48,0.45)';
    for (let y = 10; y < s; y += 36) {
      for (let x = 6; x < s; x += 24) g.fillRect(x, y, 2, 2);
    }
  }, 1, 1);

  const metalBump = createCanvasTexture(T, 128, (g, s) => {
    g.fillStyle = '#707070'; g.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 12) {
      g.fillStyle = '#404040'; g.fillRect(x, 0, 3, s);
      g.fillStyle = '#c8c8c8'; g.fillRect(x + 3, 0, 4, s);
    }
  }, 1, 1, false);

  const water = createCanvasTexture(T, 256, (g, s) => {
    const r = makePrng(404);
    g.fillStyle = '#4b787b'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 480; i++) {
      const y = r() * s;
      g.fillStyle = r() > 0.44 ? 'rgba(205,232,232,.22)' : 'rgba(24,52,58,.24)';
      g.fillRect(r() * s, y, 12 + r() * 34, 1 + r() * 2.5);
    }
  }, 34, 34);

  const waterBump = createCanvasTexture(T, 128, (g, s) => {
    const r = makePrng(419);
    g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 320; i++) {
      const v = Math.floor(55 + r() * 160);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(r() * s, r() * s, 10 + r() * 22, 2);
    }
  }, 34, 34, false);

  return { sand, sandBump, grass, road, roadBump, wall, wallBump, metal, metalBump, water, waterBump };
}

export function buildSkyTexture(T, stops, size = 256) {
  return createCanvasTexture(T, size, (g, s) => {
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
