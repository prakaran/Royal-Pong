import * as THREE from 'three';

/**
 * Procedural PBR texture factory.
 * Zero external image dependencies — all maps are generated on HTML5 canvases.
 * Color/albedo maps use SRGBColorSpace; roughness/bump maps stay linear.
 */

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

// Deterministic pseudo-random helper for repeatable organic textures
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface TableTextures {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export function createTableTopTextures(anisotropy: number): TableTextures {
  const w = 1024;
  const h = 2048;
  const [c, ctx] = makeCanvas(w, h);
  const [rc, rctx] = makeCanvas(w, h);
  const rng = mulberry32(4021);

  // Classic ITTF matte dark slate-blue surface (slight sheen variation)
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#1c3e68');
  grad.addColorStop(0.5, '#19385e');
  grad.addColorStop(1, '#163254');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Base roughness: matte tournament coating (~0.68)
  rctx.fillStyle = 'rgb(174,174,174)';
  rctx.fillRect(0, 0, w, h);

  // Subtle micro-grain & slight wear in hitting zones
  for (let i = 0; i < 6500; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 1 + rng() * 3;
    const v = rng() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},0.014)`;
    ctx.fillRect(x, y, r, r);

    const rv = 165 + Math.floor(rng() * 24);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(x, y, r * 2, r * 2);
  }

  // Faint scuff marks from orange ball bounces & paddle play (adds realism)
  const scuffCenters = [
    [w * 0.5, h * 0.25],
    [w * 0.5, h * 0.75],
    [w * 0.35, h * 0.3],
    [w * 0.65, h * 0.7],
  ];
  for (const [cx, cy] of scuffCenters) {
    const sg = rctx.createRadialGradient(cx, cy, 10, cx, cy, 240);
    sg.addColorStop(0, 'rgba(138,138,138,0.42)');
    sg.addColorStop(1, 'rgba(174,174,174,0)');
    rctx.fillStyle = sg;
    rctx.fillRect(0, 0, w, h);
  }

  // Crisp ITTF white lines (2cm edge lines, 3mm center line)
  const edge = Math.round((0.02 / 1.525) * w);
  const edgeLen = Math.round((0.02 / 2.74) * h);
  const center = Math.max(4, Math.round((0.006 / 1.525) * w));

  ctx.fillStyle = '#f2f0ea';
  // Left & right sidelines
  ctx.fillRect(0, 0, edge, h);
  ctx.fillRect(w - edge, 0, edge, h);
  // Top & bottom baselines
  ctx.fillRect(0, 0, w, edgeLen);
  ctx.fillRect(0, h - edgeLen, w, edgeLen);
  // Center dividing line
  ctx.fillRect(w / 2 - center / 2, 0, center, h);

  // Subtle net center divider shadow line
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.fillRect(0, h / 2 - 4, w, 8);

  // Paint slightly smoother gloss on white lines
  rctx.fillStyle = 'rgb(148,148,148)';
  rctx.fillRect(0, 0, edge, h);
  rctx.fillRect(w - edge, 0, edge, h);
  rctx.fillRect(0, 0, w, edgeLen);
  rctx.fillRect(0, h - edgeLen, w, edgeLen);

  return {
    map: configureTexture(c, true, anisotropy),
    roughnessMap: configureTexture(rc, false, anisotropy),
  };
}

export function createNetTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const [c, ctx] = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  // Crisp top white cotton tape band
  const tapeH = 18;
  ctx.fillStyle = '#f3f0e7';
  ctx.fillRect(0, 0, w, tapeH);
  ctx.fillStyle = 'rgba(120,115,105,0.28)';
  ctx.fillRect(0, tapeH - 3, w, 3);

  // Fine woven dark-grey mesh threads
  const step = 8;
  ctx.strokeStyle = 'rgba(218, 222, 226, 0.72)';
  ctx.lineWidth = 1.6;
  for (let x = 0; x <= w; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, tapeH);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(175, 182, 190, 0.65)';
  ctx.lineWidth = 1.4;
  for (let y = tapeH; y <= h; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Slight bottom cord
  ctx.fillStyle = '#cfd4d8';
  ctx.fillRect(0, h - 4, w, 4);

  return configureTexture(c, true, anisotropy, 3, 1);
}

export interface RubberTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Generates procedural crimson-red (or charcoal-black) inverted table tennis rubber
 * with subtle pimple/dimple micro-bump and satin-gloss top-sheet sheen.
 */
export function createRubberTextures(
  variant: 'crimson' | 'charcoal',
  anisotropy: number,
): RubberTextures {
  const size = 512;
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const [rc, rctx] = makeCanvas(size, size);
  const rng = mulberry32(variant === 'crimson' ? 99 : 211);

  const base = variant === 'crimson' ? '#b81d2a' : '#1f2228';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // Subtle rubber radial wear sheen (slightly darker/tacky in sweet spot)
  const rg = ctx.createRadialGradient(size * 0.5, size * 0.45, 20, size * 0.5, size * 0.45, size * 0.48);
  if (variant === 'crimson') {
    rg.addColorStop(0, 'rgba(218, 42, 54, 0.25)');
    rg.addColorStop(1, 'rgba(92, 10, 18, 0.35)');
  } else {
    rg.addColorStop(0, 'rgba(54, 58, 66, 0.28)');
    rg.addColorStop(1, 'rgba(14, 16, 20, 0.38)');
  }
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, size, size);

  // Bump & roughness base
  bctx.fillStyle = 'rgb(112,112,112)';
  bctx.fillRect(0, 0, size, size);
  rctx.fillStyle = 'rgb(96,96,96)'; // satin-gloss (~0.37)
  rctx.fillRect(0, 0, size, size);

  // Sub-surface dimple grid (classic inverted pimples-in rubber impression)
  const spacing = 8;
  for (let y = 0; y < size; y += spacing) {
    const off = (Math.floor(y / spacing) % 2) * (spacing * 0.5);
    for (let x = 0; x < size; x += spacing) {
      const px = x + off;
      const py = y;
      // Gentle bump dome
      bctx.fillStyle = 'rgba(205,205,205,0.45)';
      bctx.beginPath();
      bctx.arc(px, py, 2.2, 0, Math.PI * 2);
      bctx.fill();

      // Tiny tonal speck
      const shade = rng() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.arc(px, py, 2.1, 0, Math.PI * 2);
      ctx.fill();

      // Micro-roughness variation between dimples and top sheet
      const rv = 84 + Math.floor(rng() * 34);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(px - 2, py - 2, 4, 4);
    }
  }

  return {
    map: configureTexture(c, true, anisotropy),
    bumpMap: configureTexture(bc, false, anisotropy),
    roughnessMap: configureTexture(rc, false, anisotropy),
  };
}

export function createRawWoodTexture(anisotropy: number, flaredStripes = true): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const rng = mulberry32(777);

  // Warm raw hinoki / ash wood base
  ctx.fillStyle = '#c89b6b';
  ctx.fillRect(0, 0, w, h);

  // Wood grain fibers running vertically along the handle
  for (let x = 0; x < w; x += 2) {
    const shade = 14 + Math.sin(x * 0.14) * 10 + (rng() - 0.5) * 18;
    const r = Math.min(255, Math.max(0, 198 + shade));
    const g = Math.min(255, Math.max(0, 152 + shade * 0.8));
    const b = Math.min(255, Math.max(0, 102 + shade * 0.6));
    ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
    ctx.fillRect(x, 0, 2, h);
  }

  // Soft growth rings
  ctx.strokeStyle = 'rgba(112, 70, 38, 0.22)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 18; i++) {
    const bx = rng() * w;
    ctx.beginPath();
    ctx.moveTo(bx, 0);
    ctx.bezierCurveTo(
      bx + (rng() - 0.5) * 24,
      h * 0.35,
      bx + (rng() - 0.5) * 24,
      h * 0.7,
      bx + (rng() - 0.5) * 10,
      h,
    );
    ctx.stroke();
  }

  if (flaredStripes) {
    // Classic flared paddle dark-walnut & crimson inlay stripes
    ctx.fillStyle = '#3b2416';
    ctx.fillRect(w * 0.18, 0, w * 0.08, h);
    ctx.fillRect(w * 0.74, 0, w * 0.08, h);
    ctx.fillStyle = '#9e2629';
    ctx.fillRect(w * 0.27, 0, w * 0.04, h);
    ctx.fillRect(w * 0.69, 0, w * 0.04, h);
  }

  return configureTexture(c, true, anisotropy);
}

/** Layered 5-ply edge texture wrapping the outer rim of the wooden paddle blade */
export function createPlywoodEdgeTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 128;
  const h = 64;
  const [c, ctx] = makeCanvas(w, h);
  const plies = [
    '#d9b589',
    '#7c5234',
    '#e4c69c',
    '#7c5234',
    '#d9b589',
  ];
  const plyH = h / plies.length;
  plies.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.fillRect(0, i * plyH, w, plyH + 1);
  });
  return configureTexture(c, true, anisotropy, 6, 1);
}

export function createBallTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const [c, ctx] = makeCanvas(w, h);
  const rng = mulberry32(404);

  // Natural matte-orange celluloid 3-star training ball
  ctx.fillStyle = '#ee741c';
  ctx.fillRect(0, 0, w, h);

  // Subtle organic celluloid variance
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,210,165,0.035)' : 'rgba(120,45,5,0.035)';
    ctx.beginPath();
    ctx.arc(rng() * w, rng() * h, 4 + rng() * 14, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ultra-faint equatorial celluloid seam so spin is subtly readable up close
  ctx.fillStyle = 'rgba(255, 198, 145, 0.22)';
  ctx.fillRect(0, h / 2 - 2, w, 4);

  // Small crisp 3-star stamp (helps players visually read topspin/sidespin rotation!)
  ctx.save();
  ctx.translate(w * 0.25, h * 0.36);
  ctx.fillStyle = 'rgba(42, 22, 10, 0.72)';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('★ ★ ★', 0, 0);
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('40+', 0, 18);
  ctx.restore();

  return configureTexture(c, true, anisotropy);
}

/** Soft radial drop-shadow texture projected vertically beneath the ball onto the table */
export function createDropShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const [c, ctx] = makeCanvas(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(6, 12, 24, 0.78)');
  g.addColorStop(0.45, 'rgba(6, 12, 24, 0.42)');
  g.addColorStop(0.8, 'rgba(6, 12, 24, 0.08)');
  g.addColorStop(1, 'rgba(6, 12, 24, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export interface BrickTextures {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

/** Classic Kirtipur / Patan Newari terracotta brick masonry */
export function createNewariBrickTextures(anisotropy: number): BrickTextures {
  const size = 512;
  const [c, ctx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const rng = mulberry32(3141);

  // Recessed warm dusty lime mortar
  ctx.fillStyle = '#8b7766';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = 'rgb(60,60,60)';
  bctx.fillRect(0, 0, size, size);

  const rows = 12;
  const cols = 5;
  const mortar = 5;
  const rowH = size / rows;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let col = -1; col <= cols; col++) {
      const x = col * colW + offset + mortar * 0.5;
      const y = r * rowH + mortar * 0.5;
      const w = colW - mortar;
      const h = rowH - mortar;

      // Rich kiln-fired terracotta variation
      const hueShift = (rng() - 0.5) * 28;
      const red = Math.min(220, Math.max(120, 166 + hueShift));
      const grn = Math.min(130, Math.max(55, 76 + hueShift * 0.45));
      const blu = Math.min(95, Math.max(38, 52 + hueShift * 0.3));
      ctx.fillStyle = `rgb(${red | 0},${grn | 0},${blu | 0})`;
      ctx.fillRect(x, y, w, h);

      // Slight weathering smudge
      ctx.fillStyle = rng() > 0.5 ? 'rgba(42,20,10,0.14)' : 'rgba(240,190,145,0.08)';
      ctx.fillRect(x + rng() * w * 0.4, y, w * (0.2 + rng() * 0.4), h);

      const bv = 185 + Math.floor(rng() * 55);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x, y, w, h);
    }
  }

  return {
    map: configureTexture(c, true, anisotropy, 3, 1),
    bumpMap: configureTexture(bc, false, anisotropy, 3, 1),
  };
}

/** Sun-baked weathered concrete rooftop slab texture */
export function createRooftopConcreteTextures(anisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const [c, ctx] = makeCanvas(size, size);
  const [rc, rctx] = makeCanvas(size, size);
  const rng = mulberry32(8088);

  ctx.fillStyle = '#9f9486';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = 'rgb(222,222,222)';
  rctx.fillRect(0, 0, size, size);

  // Subtle dusty patches & aggregate mottling
  for (let i = 0; i < 450; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 8 + rng() * 34;
    const dark = rng() > 0.48;
    ctx.fillStyle = dark ? 'rgba(68,60,52,0.075)' : 'rgba(218,200,174,0.065)';
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();

    const rv = 205 + Math.floor(rng() * 42);
    rctx.fillStyle = `rgba(${rv},${rv},${rv},0.28)`;
    rctx.beginPath();
    rctx.arc(x, y, rad, 0, Math.PI * 2);
    rctx.fill();
  }

  // Expansion joint grid lines (authentic poured concrete roof terrace)
  ctx.strokeStyle = 'rgba(58,50,42,0.38)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, size - 4);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(58,50,42,0.22)';
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  return {
    map: configureTexture(c, true, anisotropy, 6, 6),
    roughnessMap: configureTexture(rc, false, anisotropy, 6, 6),
  };
}

/** Authentic 5-color Himalayan Lung Ta prayer flag canvas texture */
export function createPrayerFlagTexture(colorHex: string, anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const [c, ctx] = makeCanvas(size, size);
  ctx.fillStyle = colorHex;
  ctx.fillRect(0, 0, size, size);

  // Faint sun-bleached woven cotton texture
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let y = 0; y < size; y += 6) {
    ctx.fillRect(0, y, size, 1);
  }

  // Subtle woodblock-style decorative border & lines (abstract script impression)
  const ink = colorHex === '#f2ede0' || colorHex === '#e6b82e'
    ? 'rgba(38, 28, 22, 0.42)'
    : 'rgba(255, 248, 232, 0.42)';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(12, 12, size - 24, size - 24);

  // Central rosette circle
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 20, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = ink;
  for (let row = 0; row < 4; row++) {
    ctx.fillRect(24, 24 + row * 7, size - 48, 2);
    ctx.fillRect(24, size - 48 + row * 7, size - 48, 2);
  }

  return configureTexture(c, true, anisotropy);
}

/**
 * Multi-story Kathmandu Valley building facade texture with cornice ledges,
 * shuttered dark timber windows, weathering streaks, and subtle warm evening lights.
 */
export function createKathmanduFacadeTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const [c, ctx] = makeCanvas(w, h);
  const rng = mulberry32(6042);

  // Neutral white/light-warm plaster base so InstancedMesh setColorAt tints naturally
  ctx.fillStyle = '#ddd4c8';
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical rain/monsoon weathering bands
  for (let i = 0; i < 65; i++) {
    const x = rng() * w;
    const sw = 3 + rng() * 14;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(65,50,38,0.06)' : 'rgba(255,248,238,0.05)';
    ctx.fillRect(x, 0, sw, h);
  }

  const floors = 5;
  const floorH = h / floors;
  const winCols = 3;
  const colW = w / winCols;

  for (let f = 0; f < floors; f++) {
    const fy = f * floorH;

    // Horizontal concrete slab cornice shadow line
    ctx.fillStyle = 'rgba(42,30,22,0.28)';
    ctx.fillRect(0, fy, w, 7);
    ctx.fillStyle = 'rgba(255,244,228,0.22)';
    ctx.fillRect(0, fy + 7, w, 3);

    // Subtle dado band / brick course accent
    ctx.fillStyle = 'rgba(84,48,34,0.14)';
    ctx.fillRect(0, fy + floorH - 18, w, 18);

    // Recessed shuttered windows across each story
    for (let col = 0; col < winCols; col++) {
      const wx = col * colW + 18;
      const wy = fy + 24;
      const ww = colW - 36;
      const wh = floorH - 46;

      // Dark sal-wood frame
      ctx.fillStyle = '#3b2418';
      ctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);

      // Subtle window glass: occasional soft golden-hour interior lamp glow!
      const isLit = rng() > 0.72;
      if (isLit) {
        const lg = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        lg.addColorStop(0, '#ffd48a');
        lg.addColorStop(1, '#c97e38');
        ctx.fillStyle = lg;
      } else {
        const dg = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        dg.addColorStop(0, '#2a303a');
        dg.addColorStop(1, '#14171c');
        ctx.fillStyle = dg;
      }
      ctx.fillRect(wx, wy, ww, wh);

      // Center mullion & horizontal transom bar
      ctx.fillStyle = '#3b2418';
      ctx.fillRect(wx + ww / 2 - 2, wy, 4, wh);
      ctx.fillRect(wx, wy + wh * 0.48, ww, 4);

      // Stone sill shadow below window
      ctx.fillStyle = 'rgba(30,20,14,0.34)';
      ctx.fillRect(wx - 6, wy + wh + 4, ww + 12, 5);
    }
  }

  return configureTexture(c, true, anisotropy);
}

/** Authentic Newari carved dark-wood tikijhya lattice window for rooftop stairwell housing */
export function createCarvedWindowTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);

  // Outer weathered dark sal-wood frame
  ctx.fillStyle = '#3b2216';
  ctx.fillRect(0, 0, size, size);

  // Carved tiered lintel & sill highlights
  ctx.fillStyle = '#5e3824';
  ctx.fillRect(10, 12, size - 20, 16);
  ctx.fillRect(10, size - 28, size - 20, 16);
  ctx.strokeStyle = '#24130b';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 28, size - 36, size - 56);

  // Deep interior shadow pane
  const paneX = 34;
  const paneY = 44;
  const paneW = size - 68;
  const paneH = size - 88;
  const bg = ctx.createLinearGradient(paneX, paneY, paneX, paneY + paneH);
  bg.addColorStop(0, '#181412');
  bg.addColorStop(0.7, '#221c18');
  bg.addColorStop(1, '#3b2919');
  ctx.fillStyle = bg;
  ctx.fillRect(paneX, paneY, paneW, paneH);

  // Delicate diagonal Newari diamond lattice (tikijhya)
  ctx.strokeStyle = '#4e2e1d';
  ctx.lineWidth = 5;
  const step = 22;
  ctx.save();
  ctx.beginPath();
  ctx.rect(paneX, paneY, paneW, paneH);
  ctx.clip();
  for (let i = -size; i < size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + size, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }
  ctx.restore();

  // Heavy central wooden divider mullions
  ctx.fillStyle = '#3b2216';
  ctx.fillRect(size / 2 - 7, paneY, 14, paneH);
  ctx.fillRect(paneX, size / 2 - 6, paneW, 12);

  // Subtle carved brass rosette knobs along upper cornice
  ctx.fillStyle = '#8b683b';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(34 + i * 38, 20, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  return configureTexture(c, true, anisotropy);
}

/** Soft rooftop perimeter AO decal that grounds brick parapet walls into the concrete slab */
export function createRooftopAoTexture(): THREE.CanvasTexture {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  const edge = 36;
  const top = ctx.createLinearGradient(0, 0, 0, edge);
  top.addColorStop(0, 'rgba(32, 22, 16, 0.56)');
  top.addColorStop(1, 'rgba(32, 22, 16, 0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, size, edge);

  const bot = ctx.createLinearGradient(0, size, 0, size - edge);
  bot.addColorStop(0, 'rgba(32, 22, 16, 0.56)');
  bot.addColorStop(1, 'rgba(32, 22, 16, 0)');
  ctx.fillStyle = bot;
  ctx.fillRect(0, size - edge, size, edge);

  const left = ctx.createLinearGradient(0, 0, edge, 0);
  left.addColorStop(0, 'rgba(32, 22, 16, 0.52)');
  left.addColorStop(1, 'rgba(32, 22, 16, 0)');
  ctx.fillStyle = left;
  ctx.fillRect(0, 0, edge, size);

  const right = ctx.createLinearGradient(size, 0, size - edge, 0);
  right.addColorStop(0, 'rgba(32, 22, 16, 0.52)');
  right.addColorStop(1, 'rgba(32, 22, 16, 0)');
  ctx.fillStyle = right;
  ctx.fillRect(size - edge, 0, edge, size);

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

