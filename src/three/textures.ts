/* ============================================================
   TEXTURES — floors, wallpapers, lawns and paving, all painted in
   code onto small canvases the first time they are needed.
   Floor and ground textures repeat every `span` tiles and are laid
   out in world coordinates; wall textures cover the full height of
   a wall and repeat every four tiles along it.
   ============================================================ */
import * as THREE from 'three';
import { normalFrom } from './surface';

type Ctx = CanvasRenderingContext2D;
type Rng = () => number;
const rng = (seed: number): Rng => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const hash = (a: number, b: number, c = 0) => rng((a * 73856093) ^ (b * 19349663) ^ (c * 83492791))();

/** lighten (>0) or darken (<0) a #rrggbb colour */
export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16), t = amt >= 0 ? 255 : 0, a = Math.abs(amt);
  const ch = (s: number) => Math.round(((n >> s) & 255) * (1 - a) + t * a);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}
/** how a painted sheet takes the light: which way its grain and joints lean, and how dull it is */
export interface Relief { normal?: THREE.Texture; rough?: number }
/** give a finished sheet its relief: `bump` for the joints, `rough` from 0 (mirror) to 1 (chalk) */
function relief(t: THREE.CanvasTexture, bump: number, rough: number): THREE.CanvasTexture {
  const r = t.userData as Relief, n = normalFrom(t.image as HTMLCanvasElement, bump);
  n.wrapT = t.wrapT;
  r.normal = n; r.rough = rough;
  return t;
}
function finish(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
/** the same colour, fully clear: fading to black would leave dirty rims */
const clear = (c: string) => c[0] === '#' ? c + '00' : c.replace('rgb(', 'rgba(').replace(')', ',0)');
/** soft blotches that wrap round the edges */
function blotches(g: Ctx, w: number, h: number, r: Rng, n: number, size: number, color: string, alpha: number) {
  g.save();
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, s = size * (0.5 + r());
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
      if (x + dx + s < 0 || x + dx - s > w || y + dy + s < 0 || y + dy - s > h) continue;
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, s);
      gr.addColorStop(0, color); gr.addColorStop(1, clear(color));
      g.globalAlpha = alpha * (0.5 + r() * 0.5); g.fillStyle = gr;
      g.fillRect(x + dx - s, y + dy - s, s * 2, s * 2);
    }
  }
  g.restore();
}
function speckle(g: Ctx, w: number, h: number, r: Rng, n: number, colors: string[], alpha: number, size = 1.5) {
  g.save(); g.globalAlpha = alpha;
  for (let i = 0; i < n; i++) { g.fillStyle = colors[Math.floor(r() * colors.length)]; g.fillRect(r() * w, r() * h, size, size); }
  g.restore();
}
/** one wandering line: marble veins, plaster cracks */
function vein(g: Ctx, r: Rng, x: number, y: number, len: number, ang: number, color: string, width: number, alpha: number) {
  g.save(); g.strokeStyle = color; g.lineCap = 'round'; g.globalAlpha = alpha;
  let a = ang;
  for (let i = 0; i < len; i++) {
    const nx = x + Math.cos(a) * 9, ny = y + Math.sin(a) * 9;
    g.lineWidth = width * (0.5 + r());
    g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
    x = nx; y = ny; a += (r() - 0.5) * 0.9;
    if (r() < 0.05) vein(g, r, x, y, Math.floor(len * 0.4), a + (r() < 0.5 ? 0.8 : -0.8), color, width * 0.6, alpha * 0.8);
  }
  g.restore();
}
/** a board or block with grain, a lit edge and a dark edge */
function board(g: Ctx, x: number, y: number, w: number, h: number, base: string, v: number, across: boolean, r: Rng) {
  g.fillStyle = shade(base, (v - 0.5) * 0.2);
  g.fillRect(x, y, w, h);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  const lines = Math.max(2, Math.round((across ? h : w) / 5));
  for (let i = 0; i < lines; i++) {
    g.strokeStyle = r() < 0.7 ? 'rgba(40,20,8,.16)' : 'rgba(255,235,200,.14)';
    g.lineWidth = 0.6 + r();
    const p = r() * (across ? h : w), bend = (r() - 0.5) * 5;
    g.beginPath();
    if (across) { g.moveTo(x, y + p); g.quadraticCurveTo(x + w / 2, y + p + bend, x + w, y + p); }
    else { g.moveTo(x + p, y); g.quadraticCurveTo(x + p + bend, y + h / 2, x + p, y + h); }
    g.stroke();
  }
  g.restore();
  g.fillStyle = 'rgba(255,240,215,.2)'; if (across) g.fillRect(x, y, w, 1.2); else g.fillRect(x, y, 1.2, h);
  g.fillStyle = 'rgba(25,12,5,.42)'; g.fillRect(x, y + h - 1.4, w, 1.4); g.fillRect(x + w - 1.4, y, 1.4, h);
}

/* ============================================================
   FLOORS
   ============================================================ */
export interface GroundTex { map: THREE.Texture; span: number }
const floors = new Map<string, GroundTex>();
export function floorTexture(id: string, c1: string, c2: string): GroundTex {
  const hit = floors.get(id);
  if (hit) return hit;
  const r = rng(id.length * 977 + id.charCodeAt(0));
  const N = 512;
  const [c, g] = canvas(N, N);
  let span = 4;
  if (id === 'planks') {
    // long boards, eight to two tiles, joints staggered
    const rows = 16, bw = N / rows;
    for (let i = 0; i < rows; i++) {
      let y = -hash(i, 3) * 200;
      while (y < N) {
        const len = 150 + hash(i, Math.round(y) + 900) * 120;
        board(g, i * bw, y, bw, Math.min(len, N - y), hash(i, Math.round(y)) < 0.5 ? c1 : c2, hash(i, Math.round(y), 7), false, r);
        y += len;
      }
    }
  } else if (id === 'parquet') {
    // herringbone: m picks the direction, the rest picks the block
    span = 2;
    const L = 4, cells = 16, u = N / cells;
    for (let v = -L * 2; v < cells + L; v++) for (let n = -3; n < 4; n++) {
      const x = v + n * L * 2;
      const wrap = (a: number) => ((a % cells) + cells) % cells;
      board(g, x * u, v * u, L * u, u, hash(wrap(x), wrap(v)) < 0.5 ? c1 : c2, hash(wrap(x), wrap(v), 5), true, r);
      // the standing block in column x + L ends level with this one
      board(g, (x + L) * u, (v - L + 1) * u, u, L * u, hash(wrap(x + L), wrap(v), 2) < 0.5 ? c1 : c2, hash(wrap(x + L), wrap(v), 9), false, r);
    }
  } else if (id === 'checker') {
    span = 2;
    const t = N / 4;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const dark = (i + j) % 2 === 1;
      g.fillStyle = shade(dark ? c2 : c1, (hash(i, j) - 0.5) * 0.1);
      g.fillRect(i * t, j * t, t, t);
      g.save(); g.beginPath(); g.rect(i * t, j * t, t, t); g.clip();
      for (let k = 0; k < 2; k++) vein(g, r, i * t + r() * t, j * t + r() * t, 14, r() * 6, dark ? '#aeb8c4' : '#9a9184', 1, 0.28);
      g.restore();
      g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(i * t + 2, j * t + 2, t - 4, 1.6); g.fillRect(i * t + 2, j * t + 2, 1.6, t - 4);
      g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(i * t, (j + 1) * t - 1.6, t, 1.6); g.fillRect((i + 1) * t - 1.6, j * t, 1.6, t);
    }
  } else if (id === 'marble') {
    // big veined slabs with small dark insets at the crossings
    const t = N / 2;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      g.save(); g.beginPath(); g.rect(i * t, j * t, t, t); g.clip();
      g.fillStyle = (i + j) % 2 ? c2 : c1; g.fillRect(i * t, j * t, t, t);
      for (let k = 0; k < 9; k++) {
        const x = i * t + r() * t, y = j * t + r() * t, s = 50 + r() * 60;
        const gr = g.createRadialGradient(x, y, 0, x, y, s);
        gr.addColorStop(0, r() < 0.5 ? 'rgba(255,255,255,.4)' : 'rgba(176,166,150,.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(x - s, y - s, s * 2, s * 2);
      }
      const lean = (i + j) % 2 ? 0.7 : 2.3;
      for (let k = 0; k < 4; k++) vein(g, r, i * t + r() * t, j * t + r() * t * 0.4, 30, lean, '#8f8779', 1.7, 0.42);
      for (let k = 0; k < 2; k++) vein(g, r, i * t + r() * t, j * t + r() * t * 0.4, 26, lean, '#c39a4e', 1, 0.4);
      g.restore();
      g.strokeStyle = 'rgba(90,80,64,.45)'; g.lineWidth = 2; g.strokeRect(i * t, j * t, t, t);
      g.strokeStyle = 'rgba(255,255,255,.65)'; g.lineWidth = 1; g.strokeRect(i * t + 2, j * t + 2, t - 4, t - 4);
    }
    for (const x of [0, t, N]) for (const y of [0, t, N]) {
      g.save(); g.translate(x, y); g.rotate(Math.PI / 4);
      g.fillStyle = '#4d4a52'; g.fillRect(-15, -15, 30, 30);
      g.strokeStyle = '#c39a4e'; g.lineWidth = 2.4; g.strokeRect(-15, -15, 30, 30); g.restore();
    }
  } else {
    // polished concrete slabs, or the dusty floor of a space nobody has rented yet
    const dusty = id === 'dusty';
    g.fillStyle = c1; g.fillRect(0, 0, N, N);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = shade(c1, (hash(i, j, 3) - 0.5) * (dusty ? 0.05 : 0.09)); g.fillRect(i * N / 4, j * N / 4, N / 4, N / 4); }
    blotches(g, N, N, r, 30, 70, '#ffffff', dusty ? 0.1 : 0.07); blotches(g, N, N, r, 30, 60, '#6b6152', dusty ? 0.14 : 0.06);
    speckle(g, N, N, r, 5200, ['#4a443a', '#fff', '#7d7668', '#a08c70'], 0.16, 1.6);
    if (dusty) for (let k = 0; k < 3; k++) vein(g, r, r() * N, r() * N, 18, r() * 6, '#4c463c', 1.2, 0.35);
    for (let p = 0; p < N; p += N / 4) { g.fillStyle = 'rgba(40,34,26,.4)'; g.fillRect(p, 0, 2, N); g.fillRect(0, p, N, 2); g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(p + 2, 0, 1.5, N); g.fillRect(0, p + 2, N, 1.5); }
  }
  const [bump, rough] = ({ planks: [2.4, 0.42], parquet: [2.4, 0.36], checker: [1.6, 0.2], marble: [1.1, 0.14] } as Record<string, [number, number]>)[id] ?? [1.4, id === 'dusty' ? 0.9 : 0.5];
  const out = { map: relief(finish(c), bump, rough), span };
  floors.set(id, out);
  return out;
}

/* ============================================================
   WALLS — four tiles wide, floor (canvas bottom) to ceiling
   ============================================================ */
export const WALL_SPAN = 4;
const walls = new Map<string, THREE.Texture>();
/** `kind` is the finish id: each has its own paper, paint or panelling */
export function wallTexture(kind: string, color: string): THREE.Texture {
  const hit = walls.get(kind);
  if (hit) return hit;
  const r = rng(kind.length * 313 + kind.charCodeAt(1));
  const W = 1024, H = 614;                      // 256 px to a tile
  const [c, g] = canvas(W, H);
  const y = (m: number) => H - m * 256;         // metres above the floor -> canvas
  g.fillStyle = color; g.fillRect(0, 0, W, H);
  blotches(g, W, H, r, 22, 130, '#ffffff', 0.08); blotches(g, W, H, r, 22, 120, '#3a2a30', 0.06);

  const wainscot = (tone: number, top: number, panel: number) => {
    const col = shade(color, tone);
    g.fillStyle = col; g.fillRect(0, y(top), W, H - y(top));
    const n = Math.round(W / panel);
    for (let i = 0; i < n; i++) {
      const x = i * panel + 14, w = panel - 28, t = y(top) + 20, h = H - t - 34;
      g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x, t, w, 3); g.fillRect(x, t, 3, h);
      g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x, t + h - 3, w, 3); g.fillRect(x + w - 3, t, 3, h);
      g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(x + 10, t + 10, w - 20, h - 20);
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x + 10, t + 10, w - 20, 2); g.fillRect(x + 10, t + 10, 2, h - 20);
      g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x + 10, t + h - 12, w - 20, 2); g.fillRect(x + w - 12, t + 10, 2, h - 20);
    }
  };
  if (kind === 'plaster') {
    // tired plaster: stains, cracks and a corner where the bricks show through
    blotches(g, W, H, r, 16, 90, '#c9ae7c', 0.2);
    for (let k = 0; k < 8; k++) vein(g, r, r() * W, r() * H * 0.7, 16, 1.2 + r(), '#7d6f58', 1.2, 0.4);
    for (const [cx, cy, s] of [[180, y(0.4), 66], [790, y(1.98), 46], [905, y(0.16), 40]]) {
      g.save(); g.beginPath();
      for (let i = 0; i <= 18; i++) { const a = i / 18 * Math.PI * 2, q = s * (0.72 + hash(i % 18, cx) * 0.5); g.lineTo(cx + Math.cos(a) * q * 1.25, cy + Math.sin(a) * q * 0.8); }
      g.closePath(); g.fillStyle = '#b08a72'; g.fill();
      g.strokeStyle = 'rgba(255,250,235,.8)'; g.lineWidth = 4; g.stroke(); g.clip();
      for (let j = -5; j < 6; j++) for (let i = -4; i < 5; i++) {
        g.fillStyle = shade('#c58a6c', (hash(i, j, cx) - 0.5) * 0.3);
        g.fillRect(cx + i * 34 + (j % 2 ? 17 : 0), cy + j * 15, 31, 12);
      }
      g.restore();
    }
  } else if (kind === 'white') {
    // clean gallery boards: a hairline joint and a shadow gap
    g.fillStyle = 'rgba(60,55,45,.12)'; for (const x of [0, 512]) g.fillRect(x, 0, 2, H);
    speckle(g, W, H, r, 1600, ['#000', '#fff'], 0.03);
  } else if (kind === 'charcoal') {
    for (let i = 0; i < 32; i++) {
      const x = i * 32;
      g.fillStyle = shade(color, (hash(i, 1) - 0.5) * 0.12); g.fillRect(x, 0, 32, H);
      g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(x + 1, 0, 2, H);
      g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(x + 29, 0, 3, H);
    }
  } else if (kind === 'burgundy') {
    // watered silk: broad and narrow stripes, with a sheen across them
    for (let i = 0; i < 16; i++) {
      const x = i * 64;
      g.fillStyle = i % 2 ? shade(color, 0.09) : shade(color, -0.1); g.fillRect(x, 0, 64, H);
      g.fillStyle = 'rgba(226,178,92,.55)'; g.fillRect(x + 1, 0, 2, H); g.fillRect(x + 7, 0, 1, H);
      if (i % 2) for (let k = 0; k < 6; k++) {
        const cy = k * 102 + 51, cx = x + 32;
        g.fillStyle = 'rgba(226,178,92,.42)';
        for (let p = 0; p < 4; p++) { g.beginPath(); g.ellipse(cx + Math.cos(p * Math.PI / 2) * 8, cy + Math.sin(p * Math.PI / 2) * 8, 7, 4, p * Math.PI / 2, 0, 7); g.fill(); }
        g.beginPath(); g.arc(cx, cy, 3, 0, 7); g.fill();
      }
    }
    for (let k = 0; k < 60; k++) { g.fillStyle = 'rgba(255,220,220,.05)'; g.fillRect(0, r() * H, W, 1 + r() * 2); }
    wainscot(-0.42, 0.62, 256);
  } else if (kind === 'emerald') {
    // damask: a leafy medallion, repeated in a half drop
    const motif = (cx: number, cy: number, s: number) => {
      g.save(); g.translate(cx, cy); g.scale(s, s); g.fillStyle = shade(color, 0.2); g.globalAlpha = 0.75;
      for (const k of [-1, 1]) for (const [px, py, rx, ry, rot] of [[14, -20, 8, 20, 0.7], [20, 6, 7, 18, 1.3], [12, 28, 6, 16, 2.2]]) {
        g.beginPath(); g.ellipse(px * k, py, rx, ry, rot * k, 0, 7); g.fill();
      }
      g.beginPath(); g.moveTo(0, -52); g.quadraticCurveTo(13, -28, 0, -10); g.quadraticCurveTo(-13, -28, 0, -52); g.fill();
      g.beginPath(); g.ellipse(0, 4, 6, 12, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(226,190,110,.8)'; g.beginPath(); g.arc(0, 4, 3.5, 0, 7); g.fill();
      g.beginPath(); g.arc(0, 44, 3, 0, 7); g.fill();
      g.restore();
    };
    for (let i = 0; i < 8; i++) for (let j = -1; j < 6; j++) for (const w of i === 0 ? [0, W] : [0]) motif(i * 128 + w, j * 124 + (i % 2 ? 62 : 0), 1);
    wainscot(-0.34, 0.62, 256);
  } else {
    // painted walls: tongue-and-groove below, brushed paint above
    for (let k = 0; k < 180; k++) { g.fillStyle = r() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.03)'; g.fillRect(r() * W, r() * y(0.6), 40 + r() * 120, 2 + r() * 3); }
    g.fillStyle = shade(color, -0.13); g.fillRect(0, y(0.6), W, H - y(0.6));
    for (let i = 0; i < 32; i++) { g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(i * 32, y(0.6), 2.5, H); g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(i * 32 + 2.5, y(0.6), 1.5, H); }
  }
  // the light falls off towards the ceiling and the floor
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, 'rgba(20,12,24,.3)'); gr.addColorStop(0.1, 'rgba(20,12,24,.08)'); gr.addColorStop(0.3, 'rgba(255,244,220,.1)');
  gr.addColorStop(0.62, 'rgba(20,12,24,0)'); gr.addColorStop(1, 'rgba(20,12,24,.3)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  const t = finish(c);
  t.wrapT = THREE.ClampToEdgeWrapping;
  relief(t, kind === 'white' ? 0.5 : 1.6, kind === 'burgundy' || kind === 'emerald' ? 0.55 : 0.8);
  walls.set(kind, t);
  return t;
}
/** how far up the wall a finish has a rail to cap its panelling, if it has any */
export const DADO: Record<string, number> = { sage: 0.6, navy: 0.6, terracotta: 0.6, burgundy: 0.62, emerald: 0.62 };

/* ============================================================
   OUTDOORS
   ============================================================ */
const outdoors = new Map<string, GroundTex>();
function outdoor(key: string, span: number, w: number, h: number, paint: (g: Ctx, r: Rng) => void, bump = 1.6): GroundTex {
  let t = outdoors.get(key);
  if (!t) {
    const [c, g] = canvas(w, h);
    paint(g, rng(key.length * 131 + 5));
    t = { map: relief(finish(c), bump, 0.88), span };
    outdoors.set(key, t);
  }
  return t;
}
export const grassTexture = (color: string) => outdoor('grass' + color, 16, 1024, 1024, (g, r) => {
  const N = 1024;
  g.fillStyle = color; g.fillRect(0, 0, N, N);
  blotches(g, N, N, r, 26, 190, shade(color, 0.3), 0.5); blotches(g, N, N, r, 30, 170, shade(color, -0.22), 0.4);
  for (let i = 0; i < 6200; i++) {
    const x = r() * N, y = r() * N, l = 4 + r() * 6;
    g.strokeStyle = r() < 0.55 ? shade(color, -0.2 - r() * 0.15) : shade(color, 0.2 + r() * 0.15);
    g.globalAlpha = 0.5; g.lineWidth = 1.3;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 5, y - l); g.stroke();
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 90; i++) {
    const x = r() * N, y = r() * N, col = ['#fffdf2', '#ffe38a', '#f6b7c8', '#cfd9ff'][Math.floor(r() * 4)];
    for (let k = 0; k < 4; k++) { g.fillStyle = col; g.beginPath(); g.arc(x + (r() - 0.5) * 22, y + (r() - 0.5) * 22, 2 + r() * 1.4, 0, 7); g.fill(); }
  }
});
export const pavingTexture = () => outdoor('paving', 4, 512, 512, (g, r) => {
  const N = 512, t = N / 8;
  g.fillStyle = '#a39b8b'; g.fillRect(0, 0, N, N);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) {
    const x = i * t * 2 + (j % 2 ? t : 0);
    for (const dx of [0, -N]) {
      g.fillStyle = shade('#d6cebd', (hash(i, j) - 0.5) * 0.22); g.fillRect(x + dx + 2, j * t + 2, t * 2 - 4, t - 4);
      g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x + dx + 2, j * t + 2, t * 2 - 4, 2);
      g.fillStyle = 'rgba(60,50,30,.2)'; g.fillRect(x + dx + 2, j * t + t - 5, t * 2 - 4, 3);
    }
  }
  speckle(g, N, N, r, 1800, ['#6b6354', '#fff'], 0.16, 2);
});
export const stoneTexture = () => outdoor('stone', 2, 512, 128, (g, r) => {
  g.fillStyle = '#7d766a'; g.fillRect(0, 0, 512, 128);
  for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) {
    const x = i * 128 + (j ? 64 : 0);
    for (const dx of [0, -512]) {
      g.fillStyle = shade('#a89f90', (hash(i, j, 4) - 0.5) * 0.25); g.fillRect(x + dx + 3, j * 64 + 3, 122, 58);
      g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x + dx + 3, j * 64 + 3, 122, 4);
    }
  }
  speckle(g, 512, 128, r, 700, ['#4d473d', '#fff'], 0.2, 2);
});
export const roadTexture = () => outdoor('road', 4, 512, 512, (g, r) => {
  const N = 512;
  g.fillStyle = '#5b5f69'; g.fillRect(0, 0, N, N);
  blotches(g, N, N, r, 20, 90, '#2f323a', 0.25);
  speckle(g, N, N, r, 5200, ['#2f323a', '#8d929c', '#777c86'], 0.35, 2);
});
/** flat roofs and hatches, seen from an upper floor */
export const roofTexture = () => outdoor('roof', 6, 512, 512, (g, r) => {
  const N = 512;
  g.fillStyle = '#93a3b5'; g.fillRect(0, 0, N, N);
  blotches(g, N, N, r, 18, 120, '#6f8093', 0.35); blotches(g, N, N, r, 14, 110, '#ffffff', 0.18);
  g.fillStyle = 'rgba(50,62,78,.28)'; for (let i = 0; i < 6; i++) g.fillRect(0, i * N / 6, N, 2.5);
  speckle(g, N, N, r, 2200, ['#5d6c7e', '#c9d4df'], 0.3, 2);
});
/** a terraced house front: rows of windows on a coloured wall, some of them lit */
export function houseTexture(i: number): THREE.Texture {
  return outdoor('house' + i, 1, 256, 256, (g, r) => {
    const col = ['#d9a08a', '#e3c98f', '#a9bfc9', '#c9b6d1', '#b9c9a4', '#e0b5a0'][i % 6];
    g.fillStyle = col; g.fillRect(0, 0, 256, 256);
    if (i % 2) for (let j = 0; j < 32; j++) { g.fillStyle = `rgba(90,40,20,${j % 2 ? 0.08 : 0.03})`; g.fillRect(0, j * 8, 256, 8); }
    for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) {
      const x = 26 + k * 76, y = 22 + j * 80;
      g.fillStyle = '#fbf6ea'; g.fillRect(x - 6, y - 6, 60, 60);
      g.fillStyle = r() < 0.25 ? '#ffe9a8' : '#6d8aa3'; g.fillRect(x, y, 48, 48);
      g.fillStyle = 'rgba(255,255,255,.3)'; g.beginPath(); g.moveTo(x, y + 30); g.lineTo(x + 30, y); g.lineTo(x + 42, y); g.lineTo(x, y + 42); g.fill();
      g.fillStyle = '#fbf6ea'; g.fillRect(x + 22, y, 4, 48); g.fillRect(x, y + 20, 48, 4);
      g.fillStyle = 'rgba(60,40,30,.35)'; g.fillRect(x - 8, y + 54, 64, 5);
    }
  }).map;
}

/* ============================================================
   SOFT LIGHT AND SHADE
   ============================================================ */
let pool: THREE.Texture | null = null;
/** the scallop of light a picture lamp throws on the wall */
export function lightPool(): THREE.Texture {
  if (pool) return pool;
  const [c, g] = canvas(128, 128);
  const gr = g.createRadialGradient(64, 30, 4, 64, 60, 64);
  gr.addColorStop(0, 'rgba(255,236,190,1)'); gr.addColorStop(0.45, 'rgba(255,220,160,.42)'); gr.addColorStop(1, 'rgba(255,210,140,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  pool = finish(c);
  return pool;
}
let blob: THREE.Texture | null = null;
/** a round soft shadow, also used for the shade of passing clouds */
export function softBlob(): THREE.Texture {
  if (blob) return blob;
  const [c, g] = canvas(128, 128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  blob = finish(c);
  return blob;
}
