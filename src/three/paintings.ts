/* ============================================================
   PAINTINGS — deterministic procedural canvases.
   Every painting in the catalogue gets a small, flat, blocky
   picture generated from a hash of its id: one generator family
   per art style, each with a few sub-variants (picked by keywords
   in the title first, then by seed). Nothing here touches three.js.
   ============================================================ */
import type { Artifact, StyleId } from '../data/types';

type Ctx = CanvasRenderingContext2D;
type Fill = string | CanvasGradient;

/** drawing context handed to every generator */
interface P {
  c: Ctx; w: number; h: number;
  /** min(w, h) — handy unit for sizes that should not stretch */
  u: number;
  r: () => number;
  /** score >= 100: a little extra detail */
  rich: boolean;
  name: string;
}

type Aspect = 'p' | 'l' | 's' | 't' | 'w';
const ASPECT: Record<Aspect, number> = { p: 0.75, l: 4 / 3, s: 1, t: 0.62, w: 1.7 };

interface Variant {
  /** title keywords that force this variant */
  re?: RegExp;
  asp: Aspect[];
  /** false = only ever chosen through `re` */
  seeded?: boolean;
  draw: (p: P) => void;
}

/* --- rng ------------------------------------------------------ */
function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = (p: P, a: number, b: number) => a + (b - a) * p.r();
const ri = (p: P, a: number, b: number) => Math.floor(a + (b - a + 1) * p.r());
const pk = <T,>(p: P, arr: readonly T[]): T => arr[Math.floor(p.r() * arr.length)];
const hsl = (h: number, s: number, l: number, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;
const TAU = Math.PI * 2;

/* --- primitives ------------------------------------------------ */
function rect(c: Ctx, x: number, y: number, w: number, h: number, col: Fill) {
  c.fillStyle = col; c.fillRect(x, y, w, h);
}
function poly(c: Ctx, pts: number[], col: Fill, stroke?: string, lw = 1) {
  c.beginPath(); c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.closePath();
  c.fillStyle = col; c.fill();
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.lineJoin = 'round'; c.stroke(); }
}
function circ(c: Ctx, x: number, y: number, r: number, col: Fill) {
  c.fillStyle = col; c.beginPath(); c.arc(x, y, Math.max(0.1, r), 0, TAU); c.fill();
}
function ell(c: Ctx, x: number, y: number, rx: number, ry: number, col: Fill, rot = 0, a0 = 0, a1 = TAU) {
  c.fillStyle = col; c.beginPath();
  c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, a0, a1); c.fill();
}
function ring(c: Ctx, x: number, y: number, r: number, col: string, lw: number, a0 = 0, a1 = TAU) {
  c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.arc(x, y, Math.max(0.1, r), a0, a1); c.stroke();
}
function line(c: Ctx, x0: number, y0: number, x1: number, y1: number, col: string, lw: number, cap: CanvasLineCap = 'round') {
  c.strokeStyle = col; c.lineWidth = lw; c.lineCap = cap;
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
}
function curve(c: Ctx, pts: number[], col: string, lw: number) {
  c.strokeStyle = col; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(pts[0], pts[1]);
  if (pts.length === 8) c.bezierCurveTo(pts[2], pts[3], pts[4], pts[5], pts[6], pts[7]);
  else if (pts.length === 6) c.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]);
  else for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.stroke();
}
function vgrad(c: Ctx, x: number, y: number, w: number, h: number, stops: string[]): CanvasGradient {
  const g = c.createLinearGradient(0, y, 0, y + h);
  stops.forEach((s, i) => g.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), s));
  c.fillStyle = g; c.fillRect(x, y, w, h);
  return g;
}
function glow(c: Ctx, x: number, y: number, r: number, inner: string, outer: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, inner); g.addColorStop(1, outer);
  c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
}
function starPts(cx: number, cy: number, ro: number, rin: number, n: number, rot = -Math.PI / 2): number[] {
  const out: number[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i * Math.PI) / n, rr = i % 2 ? rin : ro;
    out.push(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  return out;
}
/** jagged horizon polygon reaching down to `bottom` */
function ridge(p: P, y: number, amp: number, n: number, col: Fill, bottom = p.h) {
  const { c, w } = p;
  c.fillStyle = col; c.beginPath(); c.moveTo(0, bottom);
  for (let i = 0; i <= n; i++) c.lineTo((i / n) * w, y + (p.r() - 0.5) * 2 * amp);
  c.lineTo(w, bottom); c.closePath(); c.fill();
}
/** low-poly mountain: a light and a dark facet */
function peak(p: P, cx: number, top: number, base: number, half: number, light: Fill, dark: Fill) {
  const { c } = p;
  const k = cx + rnd(p, -0.15, 0.25) * half;
  poly(c, [cx - half, base, cx, top, k, base], light);
  poly(c, [k, base, cx, top, cx + half, base], dark);
}
/** short brush dabs scattered in a rectangle */
function dabs(p: P, x0: number, y0: number, x1: number, y1: number, n: number,
  col: () => string, len: number, ang: number, lw: number, jit = 0.5) {
  const { c } = p;
  c.lineCap = 'round'; c.lineWidth = lw;
  for (let i = 0; i < n; i++) {
    const x = rnd(p, x0, x1), y = rnd(p, y0, y1), a = ang + rnd(p, -jit, jit), l = len * rnd(p, 0.6, 1.3);
    c.strokeStyle = col();
    c.beginPath(); c.moveTo(x - Math.cos(a) * l, y - Math.sin(a) * l);
    c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
  }
}
function halftone(c: Ctx, x: number, y: number, w: number, h: number, col: string, step: number, rad: number) {
  c.fillStyle = col;
  let row = 0;
  for (let yy = y + step / 2; yy < y + h; yy += step * 0.86, row++) {
    for (let xx = x + (row % 2 ? step : step / 2); xx < x + w; xx += step) {
      c.beginPath(); c.arc(xx, yy, rad, 0, TAU); c.fill();
    }
  }
}
/** draw into a tiny offscreen canvas and blow it up as chunky tesserae */
function pixelate(p: P, lw: number, lh: number, grout: string, draw: (c2: Ctx, w2: number, h2: number) => void) {
  const off = document.createElement('canvas');
  off.width = lw; off.height = lh;
  const c2 = off.getContext('2d')!;
  draw(c2, lw, lh);
  const { c, w, h } = p;
  c.imageSmoothingEnabled = false;
  c.drawImage(off, 0, 0, w, h);
  c.imageSmoothingEnabled = true;
  c.fillStyle = grout;
  for (let i = 1; i < lw; i++) c.fillRect(Math.round((i / lw) * w), 0, 1, h);
  for (let j = 1; j < lh; j++) c.fillRect(0, Math.round((j / lh) * h), w, 1);
}

const SKIN = ['#ecc8a2', '#dcab80', '#f2d6b6', '#c9905f', '#e3b78e'];

/* ============================================================
   RENAISSANCE
   ============================================================ */
function hazyLandscape(p: P, horizon: number) {
  const { c, w, h } = p;
  vgrad(c, 0, 0, w, horizon, ['#7fa3a8', '#b9c9a8', '#dccf9c']);
  ridge(p, horizon * 0.62, h * 0.05, 7, '#7d9c9a', horizon);
  ridge(p, horizon * 0.78, h * 0.04, 6, '#6d8a6c', horizon);
  ridge(p, horizon * 0.92, h * 0.025, 5, '#566b45', horizon);
  // winding river
  curve(c, [w * rnd(p, 0.1, 0.3), horizon, w * 0.5, horizon * 0.86, w * 0.2, horizon * 0.8, w * rnd(p, 0.3, 0.5), horizon * 0.7], '#c9dccd', Math.max(1.5, p.u * 0.025));
}
function bustFigure(p: P, cx: number, faceY: number, s: number, o: { skin: string; dress: string; hair: string }) {
  // s = face half-height
  const { c, h } = p;
  // hair mass behind
  ell(c, cx, faceY - s * 0.1, s * 1.05, s * 1.2, o.hair);
  rect(c, cx - s * 1.0, faceY - s * 0.1, s * 2.0, s * 1.7, o.hair);
  // shoulders
  ell(c, cx, h + s * 0.4, s * 2.7, h - faceY - s * 1.25 + s * 0.4, o.dress);
  // neck + neckline
  rect(c, cx - s * 0.32, faceY + s * 0.6, s * 0.64, s * 0.9, o.skin);
  poly(c, [cx - s * 0.75, faceY + s * 1.45, cx + s * 0.75, faceY + s * 1.45, cx, faceY + s * 2.3], o.skin);
  // face
  ell(c, cx, faceY, s * 0.78, s, o.skin);
  // shaded half
  ell(c, cx, faceY, s * 0.78, s, 'rgba(60,30,10,0.22)', 0, -Math.PI / 2, Math.PI / 2);
  // features
  rect(c, cx - s * 0.42, faceY - s * 0.12, s * 0.24, s * 0.1, '#2a1a12');
  rect(c, cx + s * 0.18, faceY - s * 0.12, s * 0.24, s * 0.1, '#2a1a12');
  rect(c, cx - s * 0.16, faceY + s * 0.5, s * 0.32, s * 0.07, '#8a3a30');
}
function renPortrait(p: P) {
  const { c, w, h } = p;
  const skin = pk(p, SKIN);
  const dress = pk(p, ['#2f3a2a', '#5a1f1c', '#27221f', '#1f3350', '#5a4318', '#3d1f3a']);
  const hair = pk(p, ['#2a1a10', '#4a2c14', '#6b4320', '#1a1410', '#8a5a26']);
  const withView = p.rich || p.r() < 0.45;
  if (withView) {
    hazyLandscape(p, h * 0.66);
    rect(c, 0, h * 0.64, w, h * 0.36, '#3a3020');
    rect(c, 0, h * 0.64, w, h * 0.02, '#5a4a30');
  } else {
    vgrad(c, 0, 0, w, h, [pk(p, ['#3d3220', '#2c3326', '#3a2620']), '#1c140e']);
    glow(c, w * 0.5, h * 0.36, w * 0.6, 'rgba(190,150,90,0.35)', 'rgba(190,150,90,0)');
  }
  const cx = w * rnd(p, 0.46, 0.54), s = h * rnd(p, 0.15, 0.175), fy = h * rnd(p, 0.34, 0.38);
  bustFigure(p, cx, fy, s, { skin, dress, hair });
  const acc = ri(p, 0, 3);
  if (acc === 0) { // beret / cap
    ell(c, cx, fy - s * 0.95, s * 1.15, s * 0.42, pk(p, ['#5a1f1c', '#1f1a18', '#22324a']));
  } else if (acc === 1) { // veil
    const veil = 'rgba(240,232,210,0.9)';
    ell(c, cx, fy - s * 0.62, s * 0.95, s * 0.55, veil, 0, Math.PI, TAU);
    poly(c, [cx - s * 0.95, fy - s * 0.64, cx - s * 0.68, fy - s * 0.64, cx - s * 0.8, fy + s * 0.5, cx - s * 1.3, fy + s * 1.6], veil);
    poly(c, [cx + s * 0.95, fy - s * 0.64, cx + s * 0.68, fy - s * 0.64, cx + s * 0.8, fy + s * 0.5, cx + s * 1.3, fy + s * 1.6], veil);
  } else if (acc === 2) { // necklace
    ring(c, cx, fy + s * 1.2, s * 0.62, '#e2c060', Math.max(1, s * 0.09), 0.25, Math.PI - 0.25);
  }
  // trim on the dress
  curve(c, [cx - s * 1.9, h, cx - s * 0.8, fy + s * 1.9, cx - s * 0.75, fy + s * 1.45], '#c9a24a', Math.max(1, s * 0.1));
  curve(c, [cx + s * 1.9, h, cx + s * 0.8, fy + s * 1.9, cx + s * 0.75, fy + s * 1.45], '#c9a24a', Math.max(1, s * 0.1));
  if (p.rich) { // folded hands
    ell(c, cx - s * 0.2, h * 0.93, s * 0.75, s * 0.3, skin, -0.15);
    ell(c, cx + s * 0.35, h * 0.955, s * 0.7, s * 0.26, skin, 0.2);
  }
}
function archPath(c: Ctx, x: number, y: number, w: number, h: number, pointed = false) {
  // rectangle with an arched top
  c.beginPath(); c.moveTo(x, y + h); c.lineTo(x, y + w / 2);
  if (pointed) {
    c.quadraticCurveTo(x + w * 0.05, y + w * 0.05, x + w / 2, y - w * 0.12);
    c.quadraticCurveTo(x + w * 0.95, y + w * 0.05, x + w, y + w / 2);
  } else {
    c.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0);
  }
  c.lineTo(x + w, y + h); c.closePath();
}
function cypress(c: Ctx, x: number, base: number, hgt: number, col: string) {
  poly(c, [x - hgt * 0.13, base, x, base - hgt, x + hgt * 0.13, base], col);
  poly(c, [x, base, x, base - hgt, x + hgt * 0.13, base], 'rgba(0,0,0,0.25)');
}
function robedFigure(p: P, cx: number, base: number, H: number, o: { robe: string; mantle?: string; skin: string; halo?: string; hair?: string }) {
  const { c } = p;
  const hr = H * 0.11, hy = base - H + hr;
  if (o.halo) { circ(c, cx, hy, hr * 1.85, o.halo); ring(c, cx, hy, hr * 1.85, 'rgba(140,60,20,0.7)', Math.max(0.8, H * 0.012)); }
  poly(c, [cx - H * 0.13, hy + hr * 0.9, cx + H * 0.13, hy + hr * 0.9, cx + H * 0.27, base, cx - H * 0.27, base], o.robe);
  if (o.mantle) {
    poly(c, [cx - H * 0.15, hy + hr * 0.9, cx - H * 0.02, hy + hr * 0.9, cx - H * 0.12, base, cx - H * 0.29, base], o.mantle);
    poly(c, [cx + H * 0.15, hy + hr * 0.9, cx + H * 0.05, hy + hr * 0.9, cx + H * 0.2, base, cx + H * 0.29, base], o.mantle);
  }
  if (o.hair) circ(c, cx, hy - hr * 0.15, hr * 1.12, o.hair);
  circ(c, cx, hy, hr, o.skin);
  ell(c, cx, hy, hr, hr, 'rgba(60,30,10,0.18)', 0, -Math.PI / 2, Math.PI / 2);
}
function renArch(p: P) {
  const { c, w, h } = p;
  vgrad(c, 0, 0, w, h, ['#4a3d2c', '#2b2218']);
  const ax = w * 0.14, aw = w * 0.72, ay = h * 0.07, ah = h * 0.72;
  c.save(); archPath(c, ax, ay, aw, ah); c.clip();
  hazyLandscape(p, ay + ah);
  for (let i = 0, n = ri(p, 2, 4); i < n; i++) cypress(c, ax + aw * rnd(p, 0.08, 0.92), ay + ah * rnd(p, 0.8, 0.95), h * rnd(p, 0.1, 0.2), '#2f4a2c');
  c.restore();
  c.strokeStyle = '#8a7350'; c.lineWidth = Math.max(1.5, p.u * 0.03); archPath(c, ax, ay, aw, ah); c.stroke();
  // sill + pilasters
  rect(c, 0, ay + ah, w, h * 0.035, '#9a8460');
  rect(c, ax - w * 0.08, ay + aw * 0.5, w * 0.06, ah - aw * 0.5, '#6a5a40');
  rect(c, ax + aw + w * 0.02, ay + aw * 0.5, w * 0.06, ah - aw * 0.5, '#6a5a40');
  // madonna-like figure in front
  const robe = pk(p, ['#274a86', '#1f3f73', '#30558f']);
  robedFigure(p, w * 0.5, h * 1.02, h * rnd(p, 0.66, 0.74), {
    robe: pk(p, ['#a8322a', '#b5452f']), mantle: robe, skin: pk(p, SKIN),
    halo: 'rgba(232,196,90,0.9)', hair: robe,
  });
  if (p.rich || p.r() < 0.5) { // child / book
    circ(c, w * 0.58, h * 0.66, h * 0.045, '#f0d2b0');
    ell(c, w * 0.58, h * 0.75, h * 0.055, h * 0.07, '#f0e6d0');
  }
}
function renGroup(p: P) {
  const { c, w, h } = p;
  // coffered hall in one-point perspective
  vgrad(c, 0, 0, w, h, ['#c9b48a', '#a8906a']);
  const vx = w * 0.5;
  poly(c, [0, 0, w, 0, w * 0.7, h * 0.22, w * 0.3, h * 0.22], '#7d6a4c');
  poly(c, [0, 0, w * 0.3, h * 0.22, w * 0.3, h * 0.62, 0, h * 0.8], '#b59c72');
  poly(c, [w, 0, w * 0.7, h * 0.22, w * 0.7, h * 0.62, w, h * 0.8], '#9a8460');
  for (let i = 1; i < 4; i++) {
    line(c, (w * 0.3 * i) / 4, h * 0.22 * (i / 4) + 0, (w * 0.3 * i) / 4, h * (0.8 - 0.18 * (i / 4)), 'rgba(70,50,30,0.5)', 1, 'butt');
    line(c, w - (w * 0.3 * i) / 4, h * 0.22 * (i / 4), w - (w * 0.3 * i) / 4, h * (0.8 - 0.18 * (i / 4)), 'rgba(70,50,30,0.5)', 1, 'butt');
  }
  // three windows with sky
  for (let i = -1; i <= 1; i++) {
    const ww = w * 0.085, x = vx + i * w * 0.125 - ww / 2;
    c.save(); archPath(c, x, h * 0.26, ww, h * 0.3); c.clip();
    vgrad(c, x, h * 0.26, ww, h * 0.3, ['#9fc0d0', '#e3dcb0', '#7a9a6a']); c.restore();
  }
  rect(c, 0, h * 0.78, w, h * 0.22, '#7a6248');
  const table = /supper|feast|wedding|banquet/i.test(p.name) || p.r() < 0.5;
  const n = ri(p, 7, 11), base = table ? h * 0.74 : h * 0.9;
  const robes = ['#a8322a', '#274a86', '#c99a2e', '#3f6b45', '#7a3b6a', '#d9cdb0', '#c9683a', '#4f6d8f'];
  for (let i = 0; i < n; i++) {
    const x = w * (0.08 + (0.84 * i) / (n - 1)) + rnd(p, -1, 1) * w * 0.01;
    const centre = Math.abs(i - (n - 1) / 2) < 0.6;
    const H = h * (centre ? 0.36 : rnd(p, 0.28, 0.33));
    robedFigure(p, x, base, H, {
      robe: centre ? '#a8322a' : pk(p, robes), mantle: centre ? '#274a86' : p.r() < 0.5 ? pk(p, robes) : undefined,
      skin: pk(p, SKIN), hair: p.r() < 0.6 ? pk(p, ['#3a2414', '#6b4320', '#cfc8b8']) : undefined,
      halo: centre && table ? 'rgba(240,210,120,0.7)' : undefined,
    });
  }
  if (table) {
    rect(c, w * 0.04, h * 0.64, w * 0.92, h * 0.1, '#efe8d8');
    rect(c, w * 0.04, h * 0.74, w * 0.92, h * 0.05, '#cfc5ae');
    for (let i = 0; i < 9; i++) circ(c, w * rnd(p, 0.08, 0.92), h * 0.675, p.u * 0.014, pk(p, ['#b5452f', '#c99a2e', '#6a4a2a']));
  }
}
function renShell(p: P) {
  // a goddess on a shell, pale sea and sky
  const { c, w, h } = p;
  vgrad(c, 0, 0, w, h * 0.5, ['#a9c9c4', '#dfe3c4']);
  vgrad(c, 0, h * 0.5, w, h * 0.5, ['#8fbcae', '#5f9a94']);
  for (let i = 0; i < 26; i++) {
    const x = rnd(p, 0, w), y = rnd(p, h * 0.53, h);
    curve(c, [x - 3, y, x, y - 2, x + 3, y], 'rgba(240,250,240,0.7)', 1);
  }
  // shore with trees
  poly(c, [w, h * 0.3, w * 0.8, h * 0.42, w * 0.72, h * 0.52, w, h * 0.56], '#5c7a48');
  for (let i = 0; i < 3; i++) { rect(c, w * (0.84 + i * 0.05), h * 0.12, w * 0.012, h * 0.3, '#4a3a22'); circ(c, w * (0.845 + i * 0.05), h * 0.13, w * 0.04, '#3f6238'); }
  // shell
  const cx = w * 0.48, sy = h * 0.82;
  for (let i = 0; i < 7; i++) {
    const a = Math.PI + (i / 7) * Math.PI, a2 = Math.PI + ((i + 1) / 7) * Math.PI;
    poly(c, [cx, sy + h * 0.06, cx + Math.cos(a) * w * 0.3, sy + Math.sin(a) * h * 0.14, cx + Math.cos(a2) * w * 0.3, sy + Math.sin(a2) * h * 0.14], i % 2 ? '#f0d9c4' : '#e3bfa6');
  }
  // figure
  const skin = '#f2d9bd';
  poly(c, [cx - w * 0.05, h * 0.36, cx + w * 0.05, h * 0.36, cx + w * 0.04, h * 0.6, cx + w * 0.055, h * 0.8, cx - w * 0.03, h * 0.8, cx - w * 0.055, h * 0.58], skin);
  circ(c, cx + w * 0.01, h * 0.3, w * 0.045, skin);
  curve(c, [cx - w * 0.02, h * 0.26, cx - w * 0.12, h * 0.36, cx - w * 0.06, h * 0.5, cx - w * 0.16, h * 0.62], '#c98a3a', w * 0.035);
  ell(c, cx + w * 0.005, h * 0.27, w * 0.05, w * 0.03, '#c98a3a');
  // zephyr cloak on the left
  poly(c, [0, h * 0.2, w * 0.24, h * 0.3, w * 0.2, h * 0.46, 0, h * 0.5], '#7c8fb5');
  circ(c, w * 0.2, h * 0.27, w * 0.035, '#e6c0a0');
}

/* ============================================================
   BAROQUE
   ============================================================ */
function darkGround(p: P, lx: number, ly: number) {
  const { c, w, h } = p;
  rect(c, 0, 0, w, h, '#0e0a08');
  glow(c, lx, ly, Math.max(w, h) * 0.9, 'rgba(120,70,30,0.55)', 'rgba(20,10,5,0)');
  // diagonal shaft of light
  c.save(); c.globalAlpha = 0.16;
  poly(c, [0, 0, w * 0.34, 0, w, h * 0.72, w, h, w * 0.6, h], '#f2c878');
  c.restore();
}
function baroqueFigure(p: P) {
  const { c, w, h } = p;
  darkGround(p, w * 0.3, h * 0.3);
  const cx = w * rnd(p, 0.48, 0.56), s = h * rnd(p, 0.155, 0.18), fy = h * rnd(p, 0.36, 0.4);
  const skin = pk(p, ['#f0cfa4', '#e6c090', '#f2d8b8']);
  const kind = /pearl|girl|turban/i.test(p.name) ? 0 : /merchant|dutch|burgher|self/i.test(p.name) ? 1 : ri(p, 0, 2);
  // shoulders
  ell(c, cx, h + s * 0.2, s * 2.6, h - fy - s * 1.0, kind === 0 ? pk(p, ['#7a5a22', '#5a3a1c', '#3f4a2a', '#6a2a22']) : kind === 1 ? '#14110f' : pk(p, ['#4a1a16', '#1f2a3a', '#3a2a14']));
  ell(c, cx - s * 1.2, h + s * 0.2, s * 1.3, h - fy - s * 1.2, 'rgba(240,200,120,0.16)');
  rect(c, cx - s * 0.3, fy + s * 0.6, s * 0.6, s * 0.8, '#b98a5c');
  // face: dark side first, then the lit half
  ell(c, cx, fy, s * 0.8, s, '#6a4226');
  ell(c, cx, fy, s * 0.8, s, skin, 0, Math.PI / 2, Math.PI * 1.5);
  ell(c, cx - s * 0.12, fy, s * 0.45, s * 0.92, skin);
  rect(c, cx - s * 0.46, fy - s * 0.1, s * 0.22, s * 0.1, '#1a100a');
  rect(c, cx + s * 0.16, fy - s * 0.1, s * 0.2, s * 0.1, '#1a100a');
  rect(c, cx - s * 0.2, fy + s * 0.5, s * 0.3, s * 0.08, '#a03a30');
  if (kind === 0) { // turban + pearl
    const t1 = pk(p, ['#3f6fb0', '#2f5f9a', '#4a8a9a', '#a8322a', '#e8e0cc', '#3f7a4a']), t2 = pk(p, ['#e2c060', '#e2c060', '#e8e0cc', '#c9683a']);
    ell(c, cx, fy - s * 0.72, s * 1.02, s * 0.62, t1);
    ell(c, cx - s * 0.3, fy - s * 0.86, s * 0.6, s * 0.3, 'rgba(255,255,255,0.22)');
    poly(c, [cx + s * 0.5, fy - s * 0.9, cx + s * 1.05, fy - s * 0.5, cx + s * 1.2, fy + s * 1.5, cx + s * 0.75, fy + s * 0.9], t2);
    circ(c, cx + s * 0.62, fy + s * 0.82, s * 0.17, '#f4f0e6');
    circ(c, cx + s * 0.57, fy + s * 0.77, s * 0.06, '#ffffff');
  } else if (kind === 1) { // tall hat + ruff
    rect(c, cx - s * 1.35, fy - s * 0.95, s * 2.7, s * 0.2, '#0a0807');
    poly(c, [cx - s * 0.75, fy - s * 0.95, cx - s * 0.6, fy - s * 2.0, cx + s * 0.6, fy - s * 2.0, cx + s * 0.75, fy - s * 0.95], '#16110f');
    ell(c, cx, fy + s * 1.2, s * 1.5, s * 0.42, '#efe8d8');
    ell(c, cx + s * 0.5, fy + s * 1.22, s * 0.95, s * 0.36, '#b5ab96');
    for (let i = -3; i <= 3; i++) line(c, cx + i * s * 0.36, fy + s * 0.9, cx + i * s * 0.42, fy + s * 1.5, 'rgba(90,80,60,0.6)', 1);
  } else { // long curls + lace collar
    const hair = pk(p, ['#3a2414', '#5a3a1c', '#191210']);
    ell(c, cx - s * 0.85, fy + s * 0.3, s * 0.5, s * 1.3, hair);
    ell(c, cx + s * 0.85, fy + s * 0.3, s * 0.5, s * 1.3, hair);
    ell(c, cx, fy - s * 0.75, s * 0.95, s * 0.5, hair);
    poly(c, [cx - s * 1.0, fy + s * 1.2, cx + s * 1.0, fy + s * 1.2, cx + s * 0.5, fy + s * 1.9, cx, fy + s * 1.55, cx - s * 0.5, fy + s * 1.9], '#efe8d8');
  }
}
function fruit(c: Ctx, x: number, y: number, r: number, col: string) {
  circ(c, x, y, r, col);
  ell(c, x + r * 0.25, y + r * 0.2, r * 0.85, r * 0.85, 'rgba(0,0,0,0.3)', 0, -Math.PI / 2.4, Math.PI / 1.6);
  circ(c, x - r * 0.35, y - r * 0.35, r * 0.22, 'rgba(255,255,255,0.55)');
}
function baroqueStill(p: P) {
  const { c, w, h } = p;
  darkGround(p, w * 0.25, h * 0.35);
  const ty = h * rnd(p, 0.68, 0.74);
  rect(c, 0, ty, w, h - ty, '#3a2414');
  rect(c, 0, ty, w, h * 0.025, '#8a6236');
  // white cloth
  poly(c, [w * 0.05, ty, w * 0.5, ty - h * 0.02, w * 0.42, h, w * 0.1, h], '#e8e0cc');
  poly(c, [w * 0.3, ty - h * 0.012, w * 0.5, ty - h * 0.02, w * 0.42, h, w * 0.3, h], '#b5ab94');
  const skull = /vanitas|skull/i.test(p.name);
  // jug or goblet at the back
  const jx = w * rnd(p, 0.62, 0.78);
  if (p.r() < 0.5) {
    poly(c, [jx - w * 0.07, ty, jx - w * 0.09, ty - h * 0.2, jx - w * 0.04, ty - h * 0.36, jx + w * 0.04, ty - h * 0.36, jx + w * 0.09, ty - h * 0.2, jx + w * 0.07, ty], '#7a8a8a');
    poly(c, [jx - w * 0.07, ty, jx - w * 0.09, ty - h * 0.2, jx - w * 0.04, ty - h * 0.36, jx - w * 0.01, ty - h * 0.36, jx - w * 0.03, ty], '#c9d4d0');
  } else {
    poly(c, [jx - w * 0.05, ty, jx + w * 0.05, ty, jx + w * 0.012, ty - h * 0.03, jx + w * 0.012, ty - h * 0.16, jx + w * 0.07, ty - h * 0.32, jx - w * 0.07, ty - h * 0.32, jx - w * 0.012, ty - h * 0.16, jx - w * 0.012, ty - h * 0.03], '#c9a24a');
    poly(c, [jx - w * 0.07, ty - h * 0.32, jx - w * 0.03, ty - h * 0.32, jx - w * 0.012, ty - h * 0.16, jx - w * 0.03, ty - h * 0.18], '#f2dc94');
  }
  // candle
  if (skull || p.r() < 0.6) {
    const kx = w * rnd(p, 0.12, 0.26), kh = h * rnd(p, 0.2, 0.3);
    glow(c, kx, ty - kh - h * 0.04, p.u * 0.3, 'rgba(255,200,110,0.6)', 'rgba(255,200,110,0)');
    rect(c, kx - w * 0.02, ty - kh, w * 0.04, kh, '#e6dcc0');
    poly(c, [kx - w * 0.018, ty - kh, kx, ty - kh - h * 0.09, kx + w * 0.018, ty - kh], '#ffd35a');
    rect(c, kx - w * 0.045, ty - h * 0.02, w * 0.09, h * 0.02, '#a8842e');
  }
  if (skull) {
    const sx = w * 0.46, sy = ty - h * 0.11;
    ell(c, sx, sy, w * 0.11, h * 0.11, '#e3d9bf');
    rect(c, sx - w * 0.07, sy + h * 0.04, w * 0.12, h * 0.08, '#cfc4a6');
    circ(c, sx - w * 0.04, sy + h * 0.01, w * 0.028, '#1c120c');
    circ(c, sx + w * 0.04, sy + h * 0.01, w * 0.028, '#1c120c');
  }
  // fruit pile
  const cols = ['#d9662a', '#b5282a', '#e2b33a', '#7a9a3a', '#c94a3a', '#e88a2a'];
  const n = ri(p, 4, 6) + (p.rich ? 2 : 0);
  for (let i = 0; i < n; i++) {
    const r0 = p.u * rnd(p, 0.055, 0.085);
    fruit(c, w * rnd(p, 0.28, 0.6), ty - r0 * rnd(p, 0.8, 1.6), r0, pk(p, cols));
  }
  // grapes
  const gx = w * rnd(p, 0.5, 0.6), gy = ty - h * 0.03;
  for (let i = 0; i < 9; i++) fruit(c, gx + ((i % 3) - 1) * p.u * 0.045 + (Math.floor(i / 3) % 2) * p.u * 0.02, gy - Math.floor(i / 3) * p.u * 0.04 + p.u * 0.06, p.u * 0.028, pk(p, ['#5a2a5a', '#6a8a3a', '#4a2248']));
  if (/lobster/i.test(p.name)) {
    ell(c, w * 0.36, ty - h * 0.03, w * 0.14, h * 0.045, '#d93a2a', -0.1);
    curve(c, [w * 0.46, ty - h * 0.05, w * 0.55, ty - h * 0.12, w * 0.58, ty - h * 0.04], '#d93a2a', p.u * 0.03);
    circ(c, w * 0.59, ty - h * 0.05, p.u * 0.035, '#e8503a');
  }
}
function baroqueGroup(p: P) {
  const { c, w, h } = p;
  darkGround(p, w * 0.35, h * 0.4);
  // hint of an arch behind
  c.save(); c.globalAlpha = 0.25; c.strokeStyle = '#5a4630'; c.lineWidth = p.u * 0.05;
  archPath(c, w * 0.32, h * 0.06, w * 0.36, h * 0.9); c.stroke(); c.restore();
  const n = ri(p, 6, 9), star = ri(p, 2, n - 3);
  for (let i = 0; i < n; i++) {
    const x = w * (0.1 + (0.8 * i) / (n - 1)) + rnd(p, -0.02, 0.02) * w;
    const H = h * rnd(p, 0.42, 0.56), base = h * rnd(p, 0.9, 1.0);
    const lit = i === star, red = i === star + 1;
    const body = lit ? '#e8d08a' : red ? '#1a1412' : pk(p, ['#2a1c14', '#3a2a1c', '#1f1a16', '#4a2a1a']);
    const hr = H * 0.11, hy = base - H + hr;
    poly(c, [x - H * 0.16, hy + hr, x + H * 0.16, hy + hr, x + H * 0.2, base, x - H * 0.2, base], body);
    if (red) poly(c, [x - H * 0.16, hy + hr * 1.2, x - H * 0.08, hy + hr, x + H * 0.18, hy + H * 0.5, x + H * 0.12, hy + H * 0.56], '#b5282a');
    if (lit) poly(c, [x - H * 0.16, hy + hr, x, hy + hr, x - H * 0.04, base, x - H * 0.2, base], '#f6e6ae');
    // collar
    ell(c, x, hy + hr * 1.15, hr * 1.25, hr * 0.4, lit || red || p.r() < 0.5 ? '#e8e0cc' : '#6a5a48');
    circ(c, x, hy, hr, '#8a5a36');
    ell(c, x, hy, hr, hr, lit ? '#f2d8b0' : '#d9aa7c', 0, Math.PI / 2, Math.PI * 1.5);
    // hats
    if (p.r() < 0.75) {
      rect(c, x - hr * 1.6, hy - hr * 0.9, hr * 3.2, hr * 0.3, '#0c0a08');
      rect(c, x - hr * 0.85, hy - hr * 1.9, hr * 1.7, hr * 1.1, '#14100e');
      if (lit) line(c, x + hr * 0.5, hy - hr * 1.6, x + hr * 2.0, hy - hr * 2.6, '#f4f0e6', Math.max(1, hr * 0.35));
    }
  }
  for (let i = 0; i < 4; i++) { // pikes
    const x = w * rnd(p, 0.1, 0.9);
    line(c, x, h * 0.75, x + w * rnd(p, -0.18, 0.18), h * rnd(p, 0.02, 0.15), '#7a6240', Math.max(1, p.u * 0.012));
  }
  // banner
  poly(c, [w * 0.12, h * 0.08, w * 0.3, h * 0.12, w * 0.27, h * 0.3, w * 0.13, h * 0.26], '#8a6a22');
  poly(c, [w * 0.12, h * 0.08, w * 0.21, h * 0.1, w * 0.2, h * 0.28, w * 0.13, h * 0.26], '#2f4f7a');
}

/* ============================================================
   ROMANTICISM
   ============================================================ */
function stormSky(p: P, hz: number, night = false) {
  const { c, w } = p;
  const top = night ? '#0f1830' : pk(p, ['#2c3a52', '#39405a', '#3a4a5c', '#4a3f52']);
  const mid = night ? '#22405f' : pk(p, ['#8a8fa0', '#a08a8a', '#7f97a8']);
  const low = night ? '#3f6f7f' : pk(p, ['#f2d39a', '#f0c0a0', '#e8dcb0', '#f4b77a']);
  vgrad(c, 0, 0, w, hz, [top, mid, low]);
  // blocky cloud banks
  for (let i = 0, n = ri(p, 4, 7); i < n; i++) {
    const cx = rnd(p, 0, w), cy = rnd(p, hz * 0.05, hz * 0.6), rw = w * rnd(p, 0.14, 0.32), rh = hz * rnd(p, 0.05, 0.11);
    const dark = p.r() < 0.6;
    c.save(); c.globalAlpha = 0.75;
    ell(c, cx, cy, rw, rh, dark ? top : mid);
    ell(c, cx - rw * 0.3, cy - rh * 0.5, rw * 0.5, rh * 0.8, dark ? top : mid);
    ell(c, cx, cy - rh * 0.25, rw * 0.9, rh * 0.5, dark ? 'rgba(255,255,255,0.12)' : 'rgba(255,240,210,0.45)');
    c.restore();
  }
}
function tinyFigure(c: Ctx, x: number, base: number, H: number, coat: string) {
  rect(c, x - H * 0.1, base - H * 0.42, H * 0.08, H * 0.42, '#15171c');
  rect(c, x + H * 0.02, base - H * 0.42, H * 0.08, H * 0.42, '#15171c');
  poly(c, [x - H * 0.14, base - H * 0.36, x + H * 0.14, base - H * 0.36, x + H * 0.1, base - H * 0.82, x - H * 0.1, base - H * 0.82], coat);
  circ(c, x, base - H * 0.9, H * 0.1, '#b5762e');
  line(c, x + H * 0.2, base, x + H * 0.13, base - H * 0.55, '#15171c', Math.max(1, H * 0.04));
}
function romWanderer(p: P) {
  const { c, w, h } = p;
  const hz = h * 0.62;
  stormSky(p, hz);
  vgrad(c, 0, hz, w, h - hz, ['#cfd6d8', '#8f9aa5']);
  // receding ranges, lighter with distance
  const tones: [string, string][] = [['#b9c3cf', '#a3afbf'], ['#93a2b5', '#7d8ca2'], ['#6f7f96', '#566680']];
  tones.forEach((t, k) => {
    for (let i = 0, n = ri(p, 2, 3); i < n; i++) {
      const cx = w * rnd(p, 0, 1), top = h * (0.3 + k * 0.09 + rnd(p, -0.05, 0.05));
      peak(p, cx, top, h * (0.72 + k * 0.06), w * rnd(p, 0.2, 0.36), t[0], t[1]);
    }
    // fog band
    const fy = h * (0.6 + k * 0.07);
    const g = c.createLinearGradient(0, fy - h * 0.07, 0, fy + h * 0.07);
    g.addColorStop(0, 'rgba(236,236,230,0)'); g.addColorStop(0.5, 'rgba(236,236,230,0.85)'); g.addColorStop(1, 'rgba(236,236,230,0)');
    rect(c, 0, fy - h * 0.07, w, h * 0.14, g);
  });
  // foreground crag
  const rx = w * rnd(p, 0.4, 0.6), ry = h * rnd(p, 0.66, 0.72);
  poly(c, [w * 0.08, h, rx - w * 0.2, h * 0.86, rx - w * 0.06, ry + h * 0.02, rx + w * 0.05, ry, rx + w * 0.2, h * 0.85, w * 0.95, h], '#2a2622');
  poly(c, [rx - w * 0.06, ry + h * 0.02, rx + w * 0.05, ry, rx + w * 0.02, h * 0.86, rx - w * 0.2, h * 0.86], '#4a4038');
  tinyFigure(c, rx, ry + h * 0.012, h * 0.2, pk(p, ['#1f3a34', '#2a2a3a', '#3a1f1f']));
}
function waves(p: P, y0: number, col: string[], cap: string) {
  const { c, w, h } = p;
  for (let row = 0; row < 5; row++) {
    const y = y0 + ((h - y0) * row) / 5, amp = h * (0.03 + row * 0.012);
    const n = 5 + row;
    c.fillStyle = col[row % col.length]; c.beginPath(); c.moveTo(0, h);
    const xs: number[] = [];
    for (let i = 0; i <= n * 2; i++) {
      const x = (i / (n * 2)) * w, yy = y + (i % 2 ? -amp * rnd(p, 0.5, 1.2) : amp * 0.3);
      c.lineTo(x, yy); if (i % 2) xs.push(x, yy);
    }
    c.lineTo(w, h); c.closePath(); c.fill();
    for (let i = 0; i < xs.length; i += 2) {
      if (p.r() < 0.6) poly(c, [xs[i], xs[i + 1], xs[i] + w * 0.035, xs[i + 1] + amp * 0.5, xs[i] - w * 0.02, xs[i + 1] + amp * 0.45], cap);
    }
  }
}
function romSea(p: P) {
  const { c, w, h } = p;
  const hz = h * rnd(p, 0.52, 0.6);
  stormSky(p, hz);
  glow(c, w * rnd(p, 0.55, 0.8), hz * 0.75, p.u * 0.5, 'rgba(255,236,180,0.7)', 'rgba(255,236,180,0)');
  rect(c, 0, hz, w, h - hz, '#1f3a44');
  const raft = /raft|medusa/i.test(p.name);
  // ship (drawn before the nearest waves so it sits in the swell)
  const sx = w * rnd(p, 0.3, 0.5), sy = hz + h * 0.1, S = p.u * rnd(p, 0.3, 0.38);
  c.save(); c.translate(sx, sy); c.rotate(rnd(p, -0.32, -0.12));
  if (raft) {
    rect(c, -S * 0.7, -S * 0.06, S * 1.4, S * 0.1, '#5a4228');
    line(c, 0, 0, S * 0.1, -S * 0.9, '#2a1c12', Math.max(1, S * 0.04));
    poly(c, [S * 0.1, -S * 0.9, S * 0.55, -S * 0.3, S * 0.06, -S * 0.2], '#d9c8a0');
    for (let i = 0; i < 5; i++) circ(c, -S * 0.5 + i * S * 0.22, -S * 0.12, S * 0.05, '#d9aa7c');
  } else {
    poly(c, [-S * 0.55, -S * 0.1, S * 0.6, -S * 0.14, S * 0.42, S * 0.1, -S * 0.42, S * 0.1], '#1c1410');
    for (const m of [-0.25, 0.12]) {
      line(c, S * m, -S * 0.1, S * m, -S * 0.95, '#1c1410', Math.max(1, S * 0.035), 'butt');
      poly(c, [S * (m - 0.17), -S * 0.52, S * (m + 0.17), -S * 0.55, S * (m + 0.2), -S * 0.2, S * (m - 0.2), -S * 0.18], '#e8dcc0');
      poly(c, [S * (m - 0.12), -S * 0.88, S * (m + 0.12), -S * 0.9, S * (m + 0.15), -S * 0.6, S * (m - 0.15), -S * 0.58], '#cfc0a0');
    }
    poly(c, [S * 0.12, -S * 0.95, S * 0.34, -S * 0.9, S * 0.12, -S * 0.84], '#b5282a');
  }
  c.restore();
  waves(p, hz + h * 0.06, ['#1f3a44', '#28505a', '#1a2f3a', '#2f5f66'], '#e3ece6');
  // rocks
  if (p.r() < 0.7) {
    const rxx = p.r() < 0.5 ? 0 : w, d = rxx === 0 ? 1 : -1;
    poly(c, [rxx, h * 0.45, rxx + d * w * 0.12, h * 0.56, rxx + d * w * 0.2, h * 0.9, rxx, h], '#15120f');
    poly(c, [rxx + d * w * 0.12, h * 0.56, rxx + d * w * 0.2, h * 0.9, rxx + d * w * 0.1, h * 0.9], '#3a322a');
  }
}
function bareTree(p: P, x: number, y: number, len: number, ang: number, depth: number, col: string) {
  const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
  line(p.c, x, y, x2, y2, col, Math.max(0.8, depth * p.u * 0.008));
  if (depth <= 0) return;
  bareTree(p, x2, y2, len * 0.68, ang - rnd(p, 0.3, 0.7), depth - 1, col);
  bareTree(p, x2, y2, len * 0.68, ang + rnd(p, 0.3, 0.7), depth - 1, col);
}
function romRuin(p: P) {
  const { c, w, h } = p;
  const hz = h * 0.74;
  stormSky(p, hz, true);
  const mx = w * rnd(p, 0.2, 0.8), my = h * rnd(p, 0.15, 0.3), mr = p.u * 0.08;
  glow(c, mx, my, mr * 5, 'rgba(230,240,220,0.5)', 'rgba(230,240,220,0)');
  circ(c, mx, my, mr, '#f2f0d8');
  circ(c, mx + mr * 0.3, my - mr * 0.2, mr * 0.22, 'rgba(180,190,170,0.6)');
  ridge(p, hz - h * 0.03, h * 0.02, 6, '#16222e');
  rect(c, 0, hz, w, h - hz, '#10161c');
  // ruined gothic wall with a pointed window
  const ax = w * rnd(p, 0.3, 0.5), aw = w * 0.3, ay = h * 0.24, col = '#0c1016';
  poly(c, [ax - aw * 0.25, hz + h * 0.04, ax - aw * 0.25, ay + h * 0.12, ax - aw * 0.1, ay + h * 0.04, ax + aw * 0.5, ay - h * 0.08, ax + aw * 1.0, ay + h * 0.1, ax + aw * 1.2, ay + h * 0.26, ax + aw * 1.2, hz + h * 0.04], col);
  c.save(); c.globalCompositeOperation = 'destination-out';
  archPath(c, ax + aw * 0.22, ay + h * 0.1, aw * 0.56, h * 0.42, true); c.fill();
  c.restore();
  // re-paint the sky seen through the window
  c.save(); archPath(c, ax + aw * 0.22, ay + h * 0.1, aw * 0.56, h * 0.42, true); c.clip();
  vgrad(c, 0, 0, w, hz, ['#0f1830', '#22405f', '#3f6f7f']);
  line(c, ax + aw * 0.5, ay, ax + aw * 0.5, hz, col, Math.max(1, p.u * 0.02), 'butt');
  c.restore();
  bareTree(p, w * (ax < w * 0.4 ? 0.84 : 0.12), hz + h * 0.04, h * 0.2, -Math.PI / 2 + rnd(p, -0.15, 0.15), 3, '#0a0d12');
  for (let i = 0; i < 4; i++) { // gravestones
    const gx = w * rnd(p, 0.05, 0.95), gh = h * rnd(p, 0.04, 0.07);
    rect(c, gx, hz + h * 0.07 - gh, w * 0.035, gh, '#1c2630');
  }
  rect(c, 0, hz + h * 0.07, w, h, '#0b0f14');
}
function romPastoral(p: P) {
  const { c, w, h } = p;
  const hz = h * 0.56;
  vgrad(c, 0, 0, w, hz, ['#5f86a8', '#a9c0c8', '#efe3b8']);
  for (let i = 0; i < 5; i++) { // towering cumulus
    const cx = rnd(p, 0, w), cy = rnd(p, hz * 0.15, hz * 0.6), r0 = p.u * rnd(p, 0.08, 0.16);
    circ(c, cx, cy, r0, '#f4efe0'); circ(c, cx + r0 * 0.9, cy + r0 * 0.25, r0 * 0.75, '#e6ddc8'); circ(c, cx - r0 * 0.8, cy + r0 * 0.3, r0 * 0.6, '#f4efe0');
    rect(c, cx - r0 * 1.4, cy + r0 * 0.45, r0 * 3, r0 * 0.5, 'rgba(160,170,180,0.5)');
  }
  ridge(p, hz - h * 0.03, h * 0.015, 8, '#7f9a7a');
  rect(c, 0, hz, w, h - hz, '#7d9450');
  // river
  poly(c, [w * 0.3, h, w * 0.75, h, w * 0.62, h * 0.74, w * 0.9, hz, w * 0.8, hz, w * 0.44, h * 0.72], '#9fbcc4');
  // trees
  for (let i = 0; i < 3; i++) {
    const tx = w * (i === 0 ? rnd(p, 0.08, 0.2) : rnd(p, 0.05, 0.4)), th = h * rnd(p, 0.24, 0.4), by = hz + h * rnd(p, 0.04, 0.12);
    rect(c, tx - w * 0.012, by - th * 0.5, w * 0.024, th * 0.5, '#3a2a18');
    circ(c, tx, by - th * 0.68, th * 0.34, '#2f5230'); circ(c, tx + th * 0.2, by - th * 0.5, th * 0.24, '#3f6a3a'); circ(c, tx - th * 0.22, by - th * 0.48, th * 0.22, '#24402a');
  }
  // cottage + cart in the ford
  rect(c, w * 0.02, hz + h * 0.02, w * 0.16, h * 0.1, '#c9a888'); poly(c, [w * 0.0, hz + h * 0.03, w * 0.1, hz - h * 0.05, w * 0.2, hz + h * 0.03], '#8a4a30');
  const kx = w * 0.56, ky = h * 0.8;
  rect(c, kx - w * 0.07, ky - h * 0.05, w * 0.14, h * 0.035, '#6a4a2a');
  ring(c, kx - w * 0.045, ky, h * 0.03, '#2a1c12', 1.5); ring(c, kx + w * 0.045, ky, h * 0.03, '#2a1c12', 1.5);
  circ(c, kx, ky - h * 0.07, h * 0.018, '#b5282a');
}
function romLiberty(p: P) {
  // a figure with a banner striding over a barricade
  const { c, w, h } = p;
  stormSky(p, h * 0.8);
  glow(c, w * 0.5, h * 0.35, p.u * 0.55, 'rgba(250,230,180,0.6)', 'rgba(250,230,180,0)');
  ridge(p, h * 0.66, h * 0.02, 10, '#5a5a66');
  ridge(p, h * 0.8, h * 0.04, 9, '#2a2420');
  const cx = w * 0.5, base = h * 0.82, H = h * 0.5;
  poly(c, [cx - H * 0.14, base - H * 0.75, cx + H * 0.1, base - H * 0.75, cx + H * 0.24, base, cx - H * 0.22, base], '#d9b85a');
  poly(c, [cx - H * 0.14, base - H * 0.75, cx - H * 0.02, base - H * 0.75, cx - H * 0.06, base, cx - H * 0.22, base], '#f0e0a8');
  circ(c, cx, base - H * 0.84, H * 0.09, '#e6c090');
  poly(c, [cx - H * 0.1, base - H * 0.9, cx + H * 0.06, base - H * 0.98, cx + H * 0.12, base - H * 0.86], '#a8322a');
  line(c, cx + H * 0.08, base - H * 0.7, cx + H * 0.3, base - H * 1.3, '#3a2a18', Math.max(1, H * 0.03));
  const fx = cx + H * 0.3, fy = base - H * 1.3;
  ['#2f4f9a', '#f0ece0', '#c93030'].forEach((col, i) => poly(c, [fx + i * H * 0.13, fy + i * H * 0.03, fx + (i + 1) * H * 0.13, fy + (i + 1) * H * 0.03, fx + (i + 1) * H * 0.13, fy + H * 0.26 + (i + 1) * H * 0.02, fx + i * H * 0.13, fy + H * 0.24 + i * H * 0.02], col));
  for (let i = 0; i < 4; i++) tinyFigure(c, w * (0.12 + i * 0.25) + rnd(p, -5, 5), h * rnd(p, 0.86, 0.94), h * rnd(p, 0.2, 0.26), pk(p, ['#2a2a3a', '#3a1f1f', '#3a3424']));
  rect(c, 0, h * 0.93, w, h * 0.07, '#1a1512');
}

/* ============================================================
   IMPRESSIONISM
   ============================================================ */
function impLilies(p: P) {
  const { c, w, h } = p;
  vgrad(c, 0, 0, w, h, ['#5f8fa0', '#6fa5a0', '#4f7f8f']);
  const blues = ['#7fb3c0', '#5f95b0', '#8fc0b0', '#a8c8d8', '#6a8fc0', '#9a9fd0'];
  dabs(p, 0, 0, w, h, 260, () => pk(p, blues), p.u * 0.05, 0, p.u * 0.03, 0.25);
  // willow reflections
  for (let i = 0; i < 3; i++) {
    const x = w * rnd(p, 0, 1);
    dabs(p, x - w * 0.08, 0, x + w * 0.08, h * rnd(p, 0.4, 0.8), 40, () => pk(p, ['#2f6a55', '#3f7f5f', '#27584a']), p.u * 0.05, Math.PI / 2, p.u * 0.03, 0.15);
  }
  const n = ri(p, 5, 8) + (p.rich ? 3 : 0);
  for (let i = 0; i < n; i++) {
    const cx = w * rnd(p, 0.08, 0.92), cy = h * rnd(p, 0.2, 0.95), s = p.u * rnd(p, 0.07, 0.12) * (0.6 + cy / h);
    for (let k = 0; k < 4; k++) ell(c, cx + rnd(p, -1, 1) * s, cy + rnd(p, -0.4, 0.4) * s, s * rnd(p, 0.5, 0.8), s * rnd(p, 0.18, 0.28), pk(p, ['#8fc07a', '#a8d08a', '#6aa86a', '#b8d8a0']));
    ell(c, cx, cy + s * 0.2, s * 1.2, s * 0.14, 'rgba(30,70,70,0.4)');
    const fl = pk(p, ['#f7c0d0', '#ffffff', '#f48fb0', '#fff0b0']);
    circ(c, cx + rnd(p, -0.5, 0.5) * s, cy - s * 0.12, s * 0.2, fl);
    circ(c, cx + rnd(p, -0.8, 0.8) * s, cy - s * 0.05, s * 0.14, '#fff6e0');
  }
}
function impHaystacks(p: P) {
  const { c, w, h } = p;
  const hz = h * rnd(p, 0.46, 0.54);
  const warm = p.r() < 0.5;
  vgrad(c, 0, 0, w, hz, warm ? ['#9fc0e0', '#f7d8c0', '#fbe8a8'] : ['#c0b0e0', '#f0c0d0', '#f8e0c0']);
  dabs(p, 0, 0, w, hz, 110, () => pk(p, ['#ffffff66', '#f7c0c088', '#ffe8a088', '#b0d0f088']), p.u * 0.05, 0.2, p.u * 0.03, 0.4);
  rect(c, 0, hz - h * 0.06, w, h * 0.07, '#8f8fc0');
  dabs(p, 0, hz - h * 0.07, w, hz, 70, () => pk(p, ['#7f7fb8', '#9f8fc8', '#6f9f9f', '#a8a0d0']), p.u * 0.035, Math.PI / 2, p.u * 0.03, 0.4);
  vgrad(c, 0, hz, w, h - hz, ['#d8d078', '#c8b860', '#a8a858']);
  dabs(p, 0, hz, w, h, 200, () => pk(p, ['#e8d880', '#c0c060', '#f0c070', '#a8b860', '#f0e0a0', '#d8a868']), p.u * 0.05, 0.1, p.u * 0.03, 0.3);
  const n = ri(p, 1, 2);
  for (let i = 0; i < n; i++) {
    const cx = w * (n === 1 ? rnd(p, 0.4, 0.6) : i === 0 ? rnd(p, 0.26, 0.36) : rnd(p, 0.66, 0.78));
    const s = p.u * (i === 0 ? rnd(p, 0.26, 0.32) : rnd(p, 0.18, 0.22)), base = hz + h * (i === 0 ? 0.26 : 0.16);
    // long violet shadow
    poly(c, [cx - s * 0.6, base, cx + s * 0.6, base, cx + s * 2.0, base + s * 0.5, cx + s * 0.4, base + s * 0.5], 'rgba(110,90,170,0.55)');
    // rounded stack: a squat drum with a domed cap, lit from the left
    ell(c, cx, base, s * 0.66, s * 0.14, '#d88838');
    rect(c, cx - s * 0.66, base - s * 0.5, s * 1.32, s * 0.5, '#e09a3c');
    c.fillStyle = '#eaa844'; c.beginPath(); c.moveTo(cx - s * 0.76, base - s * 0.46);
    c.quadraticCurveTo(cx - s * 0.3, base - s * 1.2, cx, base - s * 1.18); c.quadraticCurveTo(cx + s * 0.3, base - s * 1.2, cx + s * 0.76, base - s * 0.46); c.closePath(); c.fill();
    // violet shadow side
    c.fillStyle = 'rgba(140,80,150,0.6)'; c.beginPath(); c.moveTo(cx + s * 0.76, base - s * 0.46);
    c.quadraticCurveTo(cx + s * 0.3, base - s * 1.2, cx, base - s * 1.18); c.lineTo(cx + s * 0.22, base - s * 0.46); c.lineTo(cx + s * 0.2, base + s * 0.1); c.lineTo(cx + s * 0.66, base); c.lineTo(cx + s * 0.66, base - s * 0.46); c.closePath(); c.fill();
    dabs(p, cx - s * 0.6, base - s * 0.9, cx + s * 0.1, base, 26, () => pk(p, ['#f8c860', '#f0a848', '#ffe090']), s * 0.1, 1.2, p.u * 0.028, 0.3);
    dabs(p, cx + s * 0.15, base - s * 0.6, cx + s * 0.6, base, 12, () => pk(p, ['#8858a0', '#c07080']), s * 0.1, 1.2, p.u * 0.028, 0.3);
  }
}
function impSunrise(p: P) {
  const { c, w, h } = p;
  vgrad(c, 0, 0, w, h, ['#8f9fc0', '#c8a8b0', '#f0b890', '#7f9fb0', '#5f7fa0']);
  dabs(p, 0, 0, w, h * 0.5, 120, () => pk(p, ['#a8b0d088', '#f0c0a888', '#d0a0b088']), p.u * 0.06, 0.1, p.u * 0.035, 0.3);
  // harbour ghosts
  for (let i = 0; i < 6; i++) {
    const x = w * rnd(p, 0, 1), hh = h * rnd(p, 0.08, 0.2);
    line(c, x, h * 0.48, x, h * 0.48 - hh, 'rgba(90,110,150,0.55)', Math.max(1, p.u * 0.012), 'butt');
    if (p.r() < 0.5) line(c, x, h * 0.48 - hh * 0.8, x + w * 0.06, h * 0.48 - hh * 0.5, 'rgba(90,110,150,0.5)', 1);
  }
  rect(c, 0, h * 0.46, w, h * 0.03, 'rgba(90,110,150,0.45)');
  dabs(p, 0, h * 0.5, w, h, 220, () => pk(p, ['#6f8fb0', '#8fa8c0', '#5f7f9f', '#a8a0b8', '#7fa0a8']), p.u * 0.06, 0, p.u * 0.03, 0.12);
  const sx = w * rnd(p, 0.55, 0.75), sy = h * rnd(p, 0.24, 0.32), sr = p.u * 0.06;
  glow(c, sx, sy, sr * 4, 'rgba(255,150,80,0.45)', 'rgba(255,150,80,0)');
  circ(c, sx, sy, sr, '#ff6a2a');
  for (let i = 0; i < 12; i++) { // reflection
    const y = h * 0.52 + i * h * 0.036, ww = sr * rnd(p, 0.6, 1.6);
    line(c, sx - ww + rnd(p, -3, 3), y, sx + ww + rnd(p, -3, 3), y, '#ff8a3a', Math.max(1.2, p.u * 0.022));
  }
  // rowing boats
  for (let i = 0, n = ri(p, 1, 3); i < n; i++) {
    const bx = w * rnd(p, 0.15, 0.6), by = h * (0.62 + i * 0.12), s = p.u * (0.07 + i * 0.03);
    ell(c, bx, by, s, s * 0.22, '#1f2f44');
    rect(c, bx - s * 0.1, by - s * 0.75, s * 0.2, s * 0.7, '#1f2f44');
    circ(c, bx, by - s * 0.85, s * 0.14, '#1f2f44');
  }
}
function impPoplars(p: P) {
  const { c, w, h } = p;
  const hz = h * rnd(p, 0.6, 0.68);
  vgrad(c, 0, 0, w, hz, ['#8fc0e8', '#c8e0f0', '#f0f0d8']);
  dabs(p, 0, 0, w, hz * 0.8, 60, () => pk(p, ['#ffffffaa', '#f8f0e0aa', '#d8e8f8aa']), p.u * 0.06, 0.1, p.u * 0.045, 0.3);
  rect(c, 0, hz, w, h - hz, '#7fb0c8');
  // far bank
  dabs(p, 0, hz - h * 0.04, w, hz, 80, () => pk(p, ['#6fa860', '#8fc070', '#5f9858', '#c8d070']), p.u * 0.03, 0, p.u * 0.035, 0.6);
  const n = ri(p, 4, 6);
  for (let i = 0; i < n; i++) {
    const x = w * (0.1 + (0.8 * i) / (n - 1)) + rnd(p, -0.02, 0.02) * w;
    const th = h * rnd(p, 0.44, 0.56);
    line(c, x, hz, x, hz - th, '#5a4a3a', Math.max(1, p.u * 0.014), 'butt');
    const fc = () => pk(p, ['#5f9f50', '#8fc060', '#c8d060', '#3f7f48', '#e8d870']);
    dabs(p, x - w * 0.04, hz - th, x + w * 0.04, hz - th * 0.3, 34, fc, p.u * 0.03, Math.PI / 2, p.u * 0.035, 0.5);
    // reflection
    dabs(p, x - w * 0.04, hz + h * 0.02, x + w * 0.04, h, 16, () => pk(p, ['#4f8f68', '#6fa878', '#8fb890']), p.u * 0.04, 0, p.u * 0.03, 0.1);
  }
  dabs(p, 0, hz, w, h, 80, () => pk(p, ['#a8d0e0aa', '#ffffff88', '#6fa0c0aa']), p.u * 0.05, 0, p.u * 0.025, 0.1);
}
function impGarden(p: P) {
  const { c, w, h } = p;
  const hz = h * 0.42;
  vgrad(c, 0, 0, w, hz, ['#7fb8e8', '#d8ecf8']);
  for (let i = 0; i < 4; i++) { const cx = rnd(p, 0, w), cy = rnd(p, 0, hz * 0.8); circ(c, cx, cy, p.u * 0.09, '#ffffffcc'); circ(c, cx + p.u * 0.08, cy + p.u * 0.02, p.u * 0.07, '#f4f4ffcc'); }
  vgrad(c, 0, hz, w, h - hz, ['#8fc068', '#6aa850']);
  dabs(p, 0, hz, w, h, 240, () => pk(p, ['#a8d070', '#5f9f48', '#c8e080', '#7fb858', '#e8e890']), p.u * 0.04, Math.PI / 2, p.u * 0.03, 0.5);
  dabs(p, 0, hz + h * 0.1, w, h, 50, () => pk(p, ['#e83a30', '#f05a40', '#ff8a70']), p.u * 0.012, 0, p.u * 0.045, 1);
  // woman with parasol
  const cx = w * rnd(p, 0.4, 0.62), base = h * 0.78, H = h * 0.42;
  poly(c, [cx - H * 0.08, base - H * 0.7, cx + H * 0.08, base - H * 0.7, cx + H * 0.3, base, cx - H * 0.22, base], '#f4f0f8');
  poly(c, [cx + H * 0.02, base - H * 0.7, cx + H * 0.08, base - H * 0.7, cx + H * 0.3, base, cx + H * 0.1, base], '#c8d0e8');
  circ(c, cx, base - H * 0.78, H * 0.07, '#e8c0a0');
  ell(c, cx, base - H * 0.84, H * 0.12, H * 0.035, '#e8d890');
  line(c, cx + H * 0.1, base - H * 0.55, cx + H * 0.2, base - H * 1.05, '#6a5a40', 1.2);
  ell(c, cx + H * 0.2, base - H * 1.05, H * 0.3, H * 0.14, '#7fb070', -0.25, Math.PI, TAU);
  ell(c, cx + H * 0.2, base - H * 1.05, H * 0.3, H * 0.05, '#e8f0d0', -0.25);
}
function impStreet(p: P) {
  const { c, w, h } = p;
  vgrad(c, 0, 0, w, h * 0.6, ['#1f2f6a', '#3f4f9a', '#7f6fa8']);
  for (let i = 0; i < 14; i++) circ(c, rnd(p, 0, w), rnd(p, 0, h * 0.35), p.u * rnd(p, 0.008, 0.02), '#fff0a8');
  // buildings in perspective, lit terrace on the left
  poly(c, [0, h * 0.08, w * 0.42, h * 0.38, w * 0.42, h * 0.66, 0, h * 0.86], '#f0c040');
  poly(c, [0, h * 0.3, w * 0.4, h * 0.46, w * 0.4, h * 0.5, 0, h * 0.4], '#f8e070');
  poly(c, [w, h * 0.12, w * 0.6, h * 0.4, w * 0.6, h * 0.64, w, h * 0.8], '#27356a');
  for (let i = 0; i < 6; i++) rect(c, w * rnd(p, 0.64, 0.94), h * rnd(p, 0.3, 0.6), w * 0.03, h * 0.04, '#f8c850');
  poly(c, [0, h * 0.86, w * 0.42, h * 0.66, w * 0.6, h * 0.64, w, h * 0.8, w, h, 0, h], '#5f6f9a');
  dabs(p, 0, h * 0.68, w, h, 130, () => pk(p, ['#f0a84088', '#8f9fd088', '#3f4f8a88', '#f8d87088', '#c06a4088']), p.u * 0.03, 0, p.u * 0.03, 0.2);
  for (let i = 0; i < 4; i++) { const tx = w * (0.06 + i * 0.09), ty = h * (0.84 - i * 0.045); circ(c, tx, ty, p.u * 0.035, '#f4f0e0'); line(c, tx, ty, tx, ty + h * 0.05, '#3a2a1a', 1); }
  for (let i = 0; i < 5; i++) tinyFigure(c, w * rnd(p, 0.42, 0.62), h * rnd(p, 0.7, 0.82), h * 0.09, '#1a1a2a');
}

/* ============================================================
   MODERNISM
   ============================================================ */
function modCubist(p: P) {
  const { c, w, h } = p;
  const grey = /guernica|grey|gray/i.test(p.name);
  const pal = grey ? ['#e8e8e4', '#b8b8b4', '#8a8a88', '#5a5a5c', '#2a2a2e', '#d0d0c8']
    : pk(p, [['#c9a26a', '#8a9fb0', '#6a4a3a', '#e8dcc0', '#b5644a', '#4a5a6a'], ['#d9b44a', '#5f8f8a', '#a8483a', '#f0e6d0', '#3a4a7a', '#8a6a9a']]);
  rect(c, 0, 0, w, h, pal[3]);
  const ol = '#1a1614', lw = Math.max(1.4, p.u * 0.022);
  for (let i = 0; i < 9; i++) { // shattered ground
    const x = rnd(p, -0.2, 1) * w, y = rnd(p, -0.2, 1) * h;
    poly(c, [x, y, x + rnd(p, 0.2, 0.6) * w, y + rnd(p, -0.2, 0.3) * h, x + rnd(p, -0.1, 0.4) * w, y + rnd(p, 0.3, 0.7) * h], pk(p, pal), ol, lw * 0.5);
  }
  const heads = grey ? 3 : 1;
  for (let k = 0; k < heads; k++) {
    const cx = w * (heads === 1 ? rnd(p, 0.44, 0.56) : 0.2 + k * 0.3), cy = h * (heads === 1 ? 0.46 : rnd(p, 0.4, 0.55));
    const s = (heads === 1 ? Math.min(w, h * 0.8) * 0.3 : p.u * 0.17);
    const a = pk(p, pal.slice(0, 3)), b = pk(p, pal.slice(3));
    // neck + shoulders
    poly(c, [cx - s * 0.3, cy + s * 0.8, cx + s * 0.3, cy + s * 0.9, cx + s * 1.3, cy + s * 2.4, cx - s * 1.3, cy + s * 2.4], pk(p, pal), ol, lw);
    // two-faced head: frontal half + profile half
    poly(c, [cx, cy - s * 1.1, cx - s * 0.75, cy - s * 0.6, cx - s * 0.8, cy + s * 0.5, cx - s * 0.2, cy + s * 1.1, cx, cy + s * 1.0], a, ol, lw);
    poly(c, [cx, cy - s * 1.1, cx + s * 0.6, cy - s * 0.7, cx + s * 0.55, cy - s * 0.1, cx + s * 0.95, cy + s * 0.3, cx + s * 0.5, cy + s * 0.45, cx + s * 0.55, cy + s * 0.85, cx, cy + s * 1.0], b, ol, lw);
    // eyes at odd heights
    ell(c, cx - s * 0.38, cy - s * 0.15, s * 0.2, s * 0.12, '#f4f0e6'); circ(c, cx - s * 0.38, cy - s * 0.15, s * 0.08, ol);
    ell(c, cx + s * 0.3, cy - s * 0.38, s * 0.16, s * 0.1, '#f4f0e6', 0.4); circ(c, cx + s * 0.3, cy - s * 0.38, s * 0.07, ol);
    line(c, cx, cy - s * 1.1, cx, cy + s * 1.0, ol, lw);
    line(c, cx - s * 0.4, cy + s * 0.6, cx + s * 0.25, cy + s * 0.66, ol, lw);
    // hair wedge
    poly(c, [cx - s * 0.75, cy - s * 0.6, cx - s * 0.2, cy - s * 1.45, cx + s * 0.6, cy - s * 0.7, cx, cy - s * 1.1], grey ? '#2a2a2e' : pk(p, ['#1a1614', '#3a4a7a', '#6a2a2a']), ol, lw);
  }
  if (grey) { // lamp eye + rays
    const lx = w * 0.5, ly = h * 0.14;
    poly(c, starPts(lx, ly, p.u * 0.16, p.u * 0.08, 9), '#f4f4ee', ol, lw * 0.6);
    circ(c, lx, ly, p.u * 0.03, ol);
  }
}
function modMondrian(p: P) {
  const { c, w, h } = p;
  rect(c, 0, 0, w, h, '#f4f1e8');
  const cells: number[][] = [[0, 0, w, h]];
  for (let i = 0; i < 7; i++) {
    cells.sort((a, b) => b[2] * b[3] - a[2] * a[3]);
    const k = Math.min(cells.length - 1, ri(p, 0, 1)), cell = cells[k];
    const [x, y, cw, ch] = cell;
    const t = rnd(p, 0.3, 0.7);
    if (cw > ch) cells.splice(k, 1, [x, y, cw * t, ch], [x + cw * t, y, cw * (1 - t), ch]);
    else cells.splice(k, 1, [x, y, cw, ch * t], [x, y + ch * t, cw, ch * (1 - t)]);
  }
  const cols = ['#d42a20', '#1f4fa0', '#f2c81e', '#d42a20', '#151515'];
  let painted = 0;
  cells.forEach((cell, i) => {
    if ((p.r() < 0.42 && painted < 4) || (i === cells.length - 1 && painted === 0)) { rect(c, cell[0], cell[1], cell[2], cell[3], cols[painted % cols.length]); painted++; }
  });
  c.strokeStyle = '#151515'; c.lineWidth = Math.max(2.5, p.u * 0.035);
  for (const cell of cells) c.strokeRect(cell[0], cell[1], cell[2], cell[3]);
}
function modKandinsky(p: P) {
  const { c, w, h } = p;
  const dark = p.r() < 0.35;
  rect(c, 0, 0, w, h, dark ? '#1c2440' : pk(p, ['#f0e6c8', '#e8dcc0', '#dfe6e0']));
  const cols = ['#d43a2a', '#f2b81e', '#1f5fb0', '#2a9a8a', '#e87a2a', '#7a3a9a', '#f4f0e0', '#151515'];
  // soft colour clouds
  for (let i = 0; i < 4; i++) { c.save(); c.globalAlpha = 0.3; circ(c, rnd(p, 0, w), rnd(p, 0, h), p.u * rnd(p, 0.2, 0.4), pk(p, cols)); c.restore(); }
  const ink = dark ? '#f4f0e0' : '#151515';
  for (let i = 0, n = ri(p, 4, 6); i < n; i++) {
    const x = rnd(p, 0.1, 0.9) * w, y = rnd(p, 0.1, 0.9) * h, r0 = p.u * rnd(p, 0.06, i === 0 ? 0.26 : 0.16);
    circ(c, x, y, r0 * 1.25, ink);
    circ(c, x, y, r0, pk(p, cols));
    circ(c, x + r0 * 0.1, y - r0 * 0.1, r0 * 0.55, pk(p, cols));
    if (p.r() < 0.6) circ(c, x, y, r0 * 0.22, ink);
  }
  for (let i = 0; i < 6; i++) line(c, rnd(p, 0, w), rnd(p, 0, h), rnd(p, 0, w), rnd(p, 0, h), ink, Math.max(1, p.u * rnd(p, 0.008, 0.025)), 'butt');
  for (let i = 0; i < 3; i++) ring(c, rnd(p, 0, w), rnd(p, 0, h), p.u * rnd(p, 0.15, 0.35), ink, Math.max(1, p.u * 0.012), rnd(p, 0, 3), rnd(p, 3.5, 5.5));
  for (let i = 0; i < 3; i++) { const x = rnd(p, 0.1, 0.9) * w, y = rnd(p, 0.1, 0.9) * h, s = p.u * rnd(p, 0.06, 0.14); poly(c, [x, y - s, x + s, y + s, x - s, y + s * 0.7], pk(p, cols), ink, 1); }
  // checker strip
  const gx = rnd(p, 0.1, 0.6) * w, gy = rnd(p, 0.1, 0.8) * h, gs = p.u * 0.04;
  c.save(); c.translate(gx, gy); c.rotate(rnd(p, -0.6, 0.6));
  for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) rect(c, i * gs, j * gs, gs, gs, (i + j) % 2 ? ink : pk(p, cols));
  c.restore();
}
function modStarry(p: P) {
  const { c, w, h } = p;
  vgrad(c, 0, 0, w, h, ['#16245c', '#27489a', '#3f6fb8']);
  const sw = () => pk(p, ['#6f9fe0', '#a8c8f0', '#3f5fb0', '#f0f0c8', '#8fb8e8']);
  dabs(p, 0, 0, w, h * 0.75, 150, sw, p.u * 0.035, 0.2, p.u * 0.022, 0.3);
  // the big swirl
  const sx = w * rnd(p, 0.4, 0.55), sy = h * rnd(p, 0.32, 0.42);
  for (let k = 0; k < 2; k++) {
    const ox = sx + (k ? p.u * 0.26 : 0), oy = sy + (k ? p.u * 0.06 : 0), dir = k ? -1 : 1;
    for (let i = 0; i < 46; i++) {
      const t = i / 46, a = t * 9 * dir, rr = p.u * (0.02 + t * 0.17);
      const x = ox + Math.cos(a) * rr, y = oy + Math.sin(a) * rr * 0.75;
      c.strokeStyle = sw(); c.lineWidth = p.u * 0.024; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - Math.sin(a) * p.u * 0.045 * dir, y + Math.cos(a) * p.u * 0.035 * dir); c.stroke();
    }
  }
  // stars with dashed halos
  const stars = ri(p, 6, 9) + (p.rich ? 2 : 0);
  for (let i = 0; i < stars; i++) {
    const x = w * rnd(p, 0.08, 0.95), y = h * rnd(p, 0.05, 0.5), r0 = p.u * rnd(p, 0.018, 0.035);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; line(c, x + Math.cos(a) * r0 * 1.7, y + Math.sin(a) * r0 * 1.7, x + Math.cos(a + 0.5) * r0 * 2.3, y + Math.sin(a + 0.5) * r0 * 2.3, k % 2 ? '#f8e88a' : '#c8e0f0', p.u * 0.018); }
    circ(c, x, y, r0, '#fff2a0');
  }
  // crescent moon
  const mx = w * 0.86, my = h * 0.14, mr = p.u * 0.075;
  glow(c, mx, my, mr * 2.6, 'rgba(250,220,110,0.55)', 'rgba(250,220,110,0)');
  circ(c, mx, my, mr, '#f8c838'); circ(c, mx - mr * 0.42, my - mr * 0.1, mr * 0.78, '#f4a82a');
  // hills + village
  ridge(p, h * 0.7, h * 0.035, 7, '#1f3a7a');
  ridge(p, h * 0.8, h * 0.02, 9, '#16285a');
  for (let i = 0; i < 9; i++) {
    const x = w * rnd(p, 0.3, 0.95), bw = w * rnd(p, 0.04, 0.07), bh = h * rnd(p, 0.04, 0.08), by = h * rnd(p, 0.84, 0.95);
    rect(c, x, by - bh, bw, bh, '#101a3a');
    poly(c, [x - 1, by - bh, x + bw / 2, by - bh * 1.5, x + bw + 1, by - bh], '#1c2c5a');
    rect(c, x + bw * 0.3, by - bh * 0.65, bw * 0.3, bh * 0.3, '#f8d048');
  }
  poly(c, [w * 0.62, h * 0.86, w * 0.635, h * 0.62, w * 0.65, h * 0.86], '#101a3a'); // spire
  rect(c, 0, h * 0.93, w, h * 0.07, '#0e1630');
  // cypress flame in the foreground
  const cx = w * rnd(p, 0.12, 0.22);
  poly(c, [cx - w * 0.07, h, cx - w * 0.05, h * 0.6, cx - w * 0.01, h * 0.42, cx + w * 0.005, h * 0.16, cx + w * 0.035, h * 0.45, cx + w * 0.06, h * 0.7, cx + w * 0.08, h], '#0f1a1c');
  dabs(p, cx - w * 0.04, h * 0.3, cx + w * 0.05, h, 26, () => pk(p, ['#1f3a34', '#2a4a3a', '#3a2a1a']), p.u * 0.035, Math.PI / 2 - 0.15, p.u * 0.02, 0.2);
}
function modSunflowers(p: P) {
  const { c, w, h } = p;
  const ty = h * rnd(p, 0.68, 0.74);
  rect(c, 0, 0, w, ty, pk(p, ['#f2cc3a', '#7fc8c0', '#f0d870', '#a8d8d0']));
  rect(c, 0, ty, w, h - ty, pk(p, ['#d9a02a', '#c88a2a', '#e8b83a']));
  line(c, 0, ty, w, ty, '#3f5f9a', Math.max(1.2, p.u * 0.014), 'butt');
  const cx = w * 0.5;
  // stems, then heads
  const n = ri(p, 6, 9) + (p.rich ? 2 : 0);
  const heads: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + rnd(p, -1.15, 1.15), d = h * rnd(p, 0.2, 0.44);
    const x = cx + Math.cos(a) * d * 0.9, y = ty - h * 0.14 + Math.sin(a) * d;
    curve(c, [cx + rnd(p, -0.03, 0.03) * w, ty - h * 0.16, cx, y + h * 0.1, x, y], '#4f7f2a', Math.max(1.4, p.u * 0.022));
    heads.push([x, y, p.u * rnd(p, 0.075, 0.11)]);
  }
  for (const [x, y, r0] of heads) {
    poly(c, starPts(x, y, r0 * 1.3, r0 * 0.75, ri(p, 9, 12), rnd(p, 0, 1)), pk(p, ['#f8c81e', '#f2a81e', '#fbe04a']), '#a8641a', 1);
    circ(c, x, y, r0 * 0.62, pk(p, ['#6a3a14', '#8a5a1a', '#4a2a10']));
    circ(c, x - r0 * 0.15, y - r0 * 0.15, r0 * 0.25, '#a87a2a');
  }
  // vase
  poly(c, [cx - w * 0.08, ty - h * 0.18, cx + w * 0.08, ty - h * 0.18, cx + w * 0.13, ty - h * 0.06, cx + w * 0.09, ty + h * 0.1, cx - w * 0.09, ty + h * 0.1, cx - w * 0.13, ty - h * 0.06], '#e8b83a', '#3f5f9a', 1.2);
  poly(c, [cx - w * 0.13, ty - h * 0.06, cx + w * 0.13, ty - h * 0.06, cx + w * 0.09, ty + h * 0.1, cx - w * 0.09, ty + h * 0.1], '#f4e6a8', '#3f5f9a', 1.2);
}
function modSurreal(p: P) {
  const { c, w, h } = p;
  const hz = h * 0.42;
  vgrad(c, 0, 0, w, hz, ['#3f7f9a', '#a8d0c8', '#f2dc94']);
  rect(c, 0, hz, w, h - hz, '#8a6a3a');
  vgrad(c, 0, hz, w, h - hz, ['#c9a45a', '#6a4a2a', '#3a2a1c']);
  rect(c, 0, hz - h * 0.02, w, h * 0.04, '#5fa8b8');
  // golden cliffs
  poly(c, [w * 0.55, hz, w * 0.66, hz - h * 0.12, w * 0.82, hz - h * 0.15, w, hz - h * 0.08, w, hz + h * 0.03, w * 0.6, hz + h * 0.02], '#e8b84a');
  poly(c, [w * 0.82, hz - h * 0.15, w, hz - h * 0.08, w, hz + h * 0.03, w * 0.86, hz + h * 0.02], '#b5822a');
  // block + bare branch
  poly(c, [0, h * 0.62, w * 0.36, h * 0.58, w * 0.4, h * 0.66, w * 0.4, h, 0, h], '#7a5230');
  poly(c, [0, h * 0.62, w * 0.36, h * 0.58, w * 0.4, h * 0.66, 0, h * 0.72], '#a87a48');
  line(c, w * 0.16, h * 0.62, w * 0.16, h * 0.28, '#3a2a1c', Math.max(1.5, p.u * 0.022), 'butt');
  line(c, w * 0.16, h * 0.34, w * 0.42, h * 0.3, '#3a2a1c', Math.max(1.2, p.u * 0.016));
  // melting clocks
  const clock = (x: number, y: number, rx: number, ry: number, drip: number, rot: number) => {
    c.save(); c.translate(x, y); c.rotate(rot);
    poly(c, [-rx * 0.5, 0, rx * 0.5, 0, rx * 0.3, drip, -rx * 0.1, drip * 0.9], '#9fc8d8');
    ell(c, 0, 0, rx, ry, '#c9a24a'); ell(c, 0, 0, rx * 0.84, ry * 0.8, '#cfe6ee');
    line(c, 0, 0, rx * 0.4, -ry * 0.3, '#1a1614', 1.2); line(c, 0, 0, -rx * 0.1, ry * 0.5, '#1a1614', 1.2);
    c.restore();
  };
  clock(w * 0.36, h * 0.33, p.u * 0.1, p.u * 0.05, p.u * 0.16, 0.1);
  clock(w * 0.33, h * 0.63, p.u * 0.12, p.u * 0.06, p.u * 0.2, 0.25);
  clock(w * 0.66, h * 0.8, p.u * 0.13, p.u * 0.055, p.u * 0.02, -0.1);
  ell(c, w * 0.66, h * 0.84, p.u * 0.2, p.u * 0.06, 'rgba(240,220,190,0.5)');
}
function blob(p: P, cx: number, cy: number, r0: number, lobes: number, col: string) {
  const { c } = p;
  c.fillStyle = col; c.beginPath();
  const rot = rnd(p, 0, TAU);
  for (let i = 0; i <= lobes * 2; i++) {
    const a = rot + (i / (lobes * 2)) * TAU, rr = i % 2 ? r0 * 0.38 : r0;
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    if (i === 0) c.moveTo(x, y);
    else {
      const am = rot + ((i - 0.5) / (lobes * 2)) * TAU, rm = i % 2 ? r0 * 1.05 : r0 * 0.5;
      c.quadraticCurveTo(cx + Math.cos(am) * rm, cy + Math.sin(am) * rm, x, y);
    }
  }
  c.closePath(); c.fill();
}
function modCutouts(p: P) {
  const { c, w, h } = p;
  const cols = ['#e8452a', '#1f5fb0', '#f2b81e', '#2a9a5a', '#f08ab0', '#f4f0e0', '#151515', '#e87a2a', '#3ab0c0'];
  const nx = ri(p, 2, 3), ny = ri(p, 2, 3);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const bg = pk(p, cols);
    rect(c, (i / nx) * w, (j / ny) * h, w / nx + 1, h / ny + 1, bg);
    let fg = pk(p, cols); if (fg === bg) fg = bg === '#f4f0e0' ? '#1f5fb0' : '#f4f0e0';
    blob(p, ((i + 0.5) / nx) * w, ((j + 0.5) / ny) * h, Math.min(w / nx, h / ny) * rnd(p, 0.34, 0.44), ri(p, 4, 7), fg);
  }
}

/* ============================================================
   CONTEMPORARY
   ============================================================ */
function softRect(c: Ctx, x: number, y: number, w: number, h: number, col: string, blur: number) {
  c.save(); c.shadowColor = col; c.shadowBlur = blur; c.fillStyle = col;
  c.fillRect(x, y, w, h); c.fillRect(x, y, w, h); c.restore();
}
function conField(p: P) {
  const { c, w, h } = p;
  const sets = [['#7a1f1c', '#e8502a', '#f2a01e'], ['#1c2a5a', '#3a5fc0', '#16162a'], ['#5a1f3a', '#f2b81e', '#e86a2a'], ['#2a2a2a', '#7a2a2a', '#3a2a4a'], ['#e88a1e', '#f4d83a', '#d43a5a'], ['#1f4a4a', '#3aa89a', '#e8dcc0']];
  const s = pk(p, sets);
  rect(c, 0, 0, w, h, s[0]);
  const m = w * 0.1, n = ri(p, 2, 3);
  let y = h * 0.07;
  const hs = n === 2 ? [rnd(p, 0.3, 0.52), 0] : [rnd(p, 0.2, 0.34), rnd(p, 0.2, 0.3), 0];
  for (let i = 0; i < n; i++) {
    const hh = i === n - 1 ? h * 0.93 - y : h * hs[i];
    softRect(c, m, y, w - m * 2, hh - h * 0.03, s[1 + (i % 2)], p.u * 0.06);
    y += hh + h * 0.03;
  }
}
function conDrips(p: P) {
  const { c, w, h } = p;
  const dark = p.r() < 0.3;
  rect(c, 0, 0, w, h, dark ? '#1c1a18' : '#e8dfc8');
  const cols = dark ? ['#f4f0e0', '#e8b83a', '#d43a2a', '#3a9ab0', '#f4f0e0'] : ['#151515', '#151515', '#f4f0e0', '#c98a2a', '#2a6a8a', '#8a2a2a'];
  const n = 46 + (p.rich ? 20 : 0);
  for (let i = 0; i < n; i++) {
    const x = rnd(p, -0.1, 1.1) * w, y = rnd(p, -0.1, 1.1) * h, s = p.u * rnd(p, 0.2, 0.6);
    curve(c, [x, y, x + rnd(p, -1, 1) * s, y + rnd(p, -1, 1) * s, x + rnd(p, -1, 1) * s, y + rnd(p, -1, 1) * s, x + rnd(p, -1, 1) * s, y + rnd(p, -1, 1) * s], pk(p, cols), p.u * rnd(p, 0.006, 0.028));
  }
  for (let i = 0; i < 60; i++) circ(c, rnd(p, 0, w), rnd(p, 0, h), p.u * rnd(p, 0.004, 0.022), pk(p, cols));
  for (let i = 0; i < 5; i++) { // runs
    const x = rnd(p, 0, w), y = rnd(p, 0, h * 0.6), col = pk(p, cols);
    circ(c, x, y, p.u * 0.03, col); line(c, x, y, x + rnd(p, -2, 2), y + h * rnd(p, 0.1, 0.35), col, p.u * 0.012);
  }
}
function conGesture(p: P) {
  const { c, w, h } = p;
  rect(c, 0, 0, w, h, pk(p, ['#f4f1ea', '#efe9dc', '#f6f4ee']));
  const ink = pk(p, ['#141414', '#141414', '#1c2a6a']);
  const pts = [w * rnd(p, 0.08, 0.2), h * rnd(p, 0.2, 0.8), w * rnd(p, 0.3, 0.6), h * rnd(p, -0.1, 0.3), w * rnd(p, 0.4, 0.7), h * rnd(p, 0.7, 1.1), w * rnd(p, 0.8, 0.92), h * rnd(p, 0.2, 0.8)];
  // a loaded brush: a fat stroke and a few dry-bristle echoes
  curve(c, pts, ink, p.u * 0.16);
  for (let i = 0; i < 5; i++) {
    const o = p.u * rnd(p, -0.11, 0.11);
    curve(c, pts.map((v, k) => v + (k % 2 ? o : o * 0.3)), i % 2 ? ink : 'rgba(244,241,234,0.7)', p.u * rnd(p, 0.008, 0.02));
  }
  for (let i = 0; i < 16; i++) circ(c, pts[6] + rnd(p, -0.15, 0.1) * w, pts[7] + rnd(p, -0.2, 0.2) * h, p.u * rnd(p, 0.005, 0.02), ink);
  const acc = pk(p, ['#d42a20', '#e86a1e', '#f2b81e']);
  if (p.r() < 0.6) circ(c, w * rnd(p, 0.2, 0.8), h * rnd(p, 0.15, 0.85), p.u * rnd(p, 0.06, 0.1), acc);
  else curve(c, [w * rnd(p, 0.1, 0.5), h * rnd(p, 0.6, 0.9), w * rnd(p, 0.5, 0.9), h * rnd(p, 0.6, 0.9)], acc, p.u * 0.06);
}
function conSlash(p: P) {
  const { c, w, h } = p;
  const col = pk(p, ['#d4281e', '#f4f1ea', '#1f3fb0', '#f2c21e', '#e8a0b8', '#14806a', '#f08a1e']);
  rect(c, 0, 0, w, h, col);
  vgrad(c, 0, 0, w, h, ['rgba(255,255,255,0.10)', 'rgba(0,0,0,0.10)']);
  const n = ri(p, 1, 3);
  for (let i = 0; i < n; i++) {
    const x = w * (n === 1 ? 0.5 : 0.3 + (0.4 * i) / (n - 1)) + rnd(p, -0.03, 0.03) * w;
    const y0 = h * rnd(p, 0.14, 0.24), y1 = h * rnd(p, 0.76, 0.86), bend = w * rnd(p, -0.06, 0.06), sw = p.u * 0.022;
    c.fillStyle = '#0c0a0a'; c.beginPath(); c.moveTo(x, y0);
    c.quadraticCurveTo(x + bend + sw, (y0 + y1) / 2, x + bend * 0.3, y1);
    c.quadraticCurveTo(x + bend - sw, (y0 + y1) / 2, x, y0); c.fill();
    curve(c, [x + sw * 0.6, y0 + 2, x + bend + sw * 1.8, (y0 + y1) / 2, x + bend * 0.3 + sw * 0.5, y1 - 2], 'rgba(255,255,255,0.35)', 1);
  }
}
function conStripes(p: P) {
  const { c, w, h } = p;
  const pal = pk(p, [['#e8452a', '#f2b81e', '#1f5fb0', '#f4f0e0', '#2a9a8a'], ['#151515', '#f4f0e0'], ['#f08ab0', '#f2b81e', '#3ab0c0', '#7a3a9a', '#f4f0e0'], ['#e87a2a', '#d4281e', '#7a1f3a', '#f2c21e']]);
  const kind = ri(p, 0, 2);
  if (kind === 0) { // concentric squares
    const n = ri(p, 4, 6);
    for (let i = 0; i < n; i++) { const t = i / n; rect(c, (w * t) / 2, (h * t) / 2 + (h * t * 0.12), w * (1 - t), h * (1 - t), pal[i % pal.length]); }
  } else if (kind === 1) { // vertical stripes
    const n = ri(p, 7, 12);
    for (let i = 0; i < n; i++) rect(c, (i / n) * w, 0, w / n + 1, h, pal[i % pal.length]);
  } else { // target
    rect(c, 0, 0, w, h, pal[pal.length - 1]);
    const n = ri(p, 4, 6), R = Math.max(w, h) * 0.52;
    for (let i = 0; i < n; i++) circ(c, w / 2, h / 2, R * (1 - i / n), pal[i % pal.length]);
  }
}
function conScrawl(p: P) {
  // street-art crown and mask scrawl
  const { c, w, h } = p;
  rect(c, 0, 0, w, h, pk(p, ['#3a8fd0', '#f2c21e', '#e8502a', '#e8dfc8']));
  for (let i = 0; i < 5; i++) rect(c, rnd(p, 0, w * 0.8), rnd(p, 0, h * 0.8), w * rnd(p, 0.15, 0.4), h * rnd(p, 0.1, 0.3), pk(p, ['#151515', '#f4f0e0', '#d4281e', '#f2c21e', '#2a9a5a']));
  const cx = w * 0.5, cy = h * 0.52, s = p.u * 0.26;
  poly(c, [cx - s, cy - s * 0.9, cx + s, cy - s * 0.9, cx + s * 0.8, cy + s * 0.9, cx - s * 0.8, cy + s * 0.9], '#151515');
  rect(c, cx - s * 0.6, cy - s * 0.45, s * 0.42, s * 0.36, '#f4f0e0'); rect(c, cx + s * 0.18, cy - s * 0.45, s * 0.42, s * 0.36, '#d4281e');
  for (let i = 0; i < 6; i++) rect(c, cx - s * 0.6 + i * s * 0.2, cy + s * 0.3, s * 0.12, s * 0.34, '#f4f0e0');
  poly(c, [cx - s * 0.7, cy - s * 1.1, cx - s * 0.7, cy - s * 1.7, cx - s * 0.35, cy - s * 1.35, cx, cy - s * 1.8, cx + s * 0.35, cy - s * 1.35, cx + s * 0.7, cy - s * 1.7, cx + s * 0.7, cy - s * 1.1], '#f2c21e', '#151515', 1.5);
  for (let i = 0; i < 10; i++) line(c, rnd(p, 0, w), rnd(p, 0, h), rnd(p, 0, w), rnd(p, 0, h), pk(p, ['#151515', '#f4f0e0']), 1.2);
}

/* ============================================================
   POP CULTURE
   ============================================================ */
function popMotif(p: P, kind: number, x: number, y: number, s: number, a: string, b: string, ink: string) {
  const { c } = p;
  const cx = x + s / 2, cy = y + s / 2;
  if (kind === 0) { // glam face
    ell(c, cx, cy - s * 0.04, s * 0.36, s * 0.38, a);
    ell(c, cx, cy + s * 0.06, s * 0.22, s * 0.28, '#f6e0c8');
    rect(c, cx - s * 0.16, cy - s * 0.02, s * 0.12, s * 0.05, b); rect(c, cx + s * 0.04, cy - s * 0.02, s * 0.12, s * 0.05, b);
    circ(c, cx - s * 0.1, cy + s * 0.015, s * 0.022, ink); circ(c, cx + s * 0.1, cy + s * 0.015, s * 0.022, ink);
    ell(c, cx, cy + s * 0.19, s * 0.085, s * 0.04, '#e0202a');
    circ(c, cx + s * 0.13, cy + s * 0.13, s * 0.014, ink);
  } else if (kind === 1) { // soup can
    rect(c, cx - s * 0.2, cy - s * 0.3, s * 0.4, s * 0.6, '#f4f0e6');
    rect(c, cx - s * 0.2, cy - s * 0.3, s * 0.4, s * 0.28, a);
    ell(c, cx, cy - s * 0.3, s * 0.2, s * 0.05, '#c8c8c8'); ell(c, cx, cy + s * 0.3, s * 0.2, s * 0.05, '#b0b0b0');
    circ(c, cx, cy - s * 0.02, s * 0.06, b);
    rect(c, cx - s * 0.13, cy + s * 0.1, s * 0.26, s * 0.04, ink);
  } else if (kind === 2) { // banana
    c.save(); c.translate(cx, cy); c.rotate(-0.5);
    c.fillStyle = a; c.beginPath(); c.moveTo(-s * 0.32, -s * 0.05);
    c.quadraticCurveTo(0, s * 0.32, s * 0.34, -s * 0.12); c.quadraticCurveTo(0, s * 0.1, -s * 0.32, -s * 0.05); c.fill();
    c.strokeStyle = ink; c.lineWidth = Math.max(1, s * 0.02); c.stroke();
    c.restore();
  } else if (kind === 3) { // flower
    for (let i = 0; i < 4; i++) { const an = (i / 4) * TAU + 0.5; ell(c, cx + Math.cos(an) * s * 0.17, cy + Math.sin(an) * s * 0.17, s * 0.2, s * 0.17, a, an); }
    circ(c, cx, cy, s * 0.07, ink);
  } else { // star
    poly(c, starPts(cx, cy, s * 0.36, s * 0.16, 5), a, ink, Math.max(1, s * 0.025));
  }
}
function popGrid(p: P) {
  const { c, w, h } = p;
  const kind = /marilyn|diva|star|portrait|idol/i.test(p.name) ? 0 : /soup|can/i.test(p.name) ? 1 : ri(p, 0, 4);
  const sets = [['#f23a8a', '#f8e01e', '#1f8fe0'], ['#1fc0b0', '#f2501e', '#f8e01e'], ['#f8e01e', '#e0202a', '#1f5fe0'], ['#7a3ad0', '#3ae08a', '#f23a8a'], ['#f2801e', '#1fa0e0', '#f23a8a'], ['#e0202a', '#f4f0e0', '#1f8fe0']];
  const n = p.rich && p.r() < 0.5 ? 3 : 2;
  const start = ri(p, 0, sets.length - 1);
  const s = Math.min(w, h) / n, ox = (w - s * n) / 2, oy = (h - s * n) / 2;
  rect(c, 0, 0, w, h, '#151515');
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const set = sets[(start + i + j * n) % sets.length];
    rect(c, ox + i * s, oy + j * s, s, s, set[0]);
    popMotif(p, kind, ox + i * s, oy + j * s, s, set[1], set[2], '#151515');
  }
}
function popBurst(p: P) {
  const { c, w, h } = p;
  const bg = pk(p, ['#1f8fe0', '#f23a8a', '#e0202a', '#7a3ad0', '#1fc0b0']);
  rect(c, 0, 0, w, h, bg);
  halftone(c, 0, 0, w, h, 'rgba(255,255,255,0.35)', p.u * 0.075, p.u * 0.022);
  const cx = w * rnd(p, 0.45, 0.55), cy = h * rnd(p, 0.45, 0.55);
  // speed rays
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + 0.1, R = Math.max(w, h);
    poly(c, [cx, cy, cx + Math.cos(a) * R, cy + Math.sin(a) * R, cx + Math.cos(a + 0.1) * R, cy + Math.sin(a + 0.1) * R], 'rgba(255,255,255,0.28)');
  }
  const R = p.u * 0.46, n = ri(p, 9, 13), rot = rnd(p, 0, 1);
  const jag = (ro: number, rin: number) => { const out: number[] = []; const r2 = mulberry32(n * 977); for (let i = 0; i < n * 2; i++) { const a = rot + (i * Math.PI) / n, rr = (i % 2 ? rin : ro) * (0.85 + r2() * 0.3); out.push(cx + Math.cos(a) * rr * (w >= h ? 1.15 : 1), cy + Math.sin(a) * rr * (h > w ? 1.15 : 1)); } return out; };
  poly(c, jag(R * 1.08, R * 0.68).map((v, i) => v + (i % 2 ? p.u * 0.03 : p.u * 0.03)), '#151515');
  poly(c, jag(R, R * 0.62), '#f8e01e', '#151515', Math.max(2, p.u * 0.03));
  poly(c, jag(R * 0.66, R * 0.4), '#f2501e', '#151515', Math.max(1.5, p.u * 0.02));
  poly(c, starPts(cx, cy, R * 0.34, R * 0.14, 5, rnd(p, -1.8, -1.3)), '#ffffff', '#151515', Math.max(1.5, p.u * 0.02));
  for (let i = 0; i < 3; i++) poly(c, starPts(w * rnd(p, 0.08, 0.92), h * rnd(p, 0.08, 0.92), p.u * 0.06, p.u * 0.02, 4), '#ffffff');
}
function popComicFace(p: P) {
  const { c, w, h } = p;
  const ink = '#151515', lw = Math.max(1.8, p.u * 0.028);
  rect(c, 0, 0, w, h, pk(p, ['#1f8fe0', '#e0202a', '#f8e01e', '#1fc0b0']));
  halftone(c, 0, 0, w, h, 'rgba(0,0,0,0.16)', p.u * 0.07, p.u * 0.02);
  const cx = w * 0.46, cy = h * 0.56, s = p.u * 0.36;
  const hair = pk(p, ['#f8e01e', '#e0202a', '#1f3fb0', '#151515']);
  // hair
  c.fillStyle = hair; c.strokeStyle = ink; c.lineWidth = lw; c.beginPath();
  c.moveTo(cx - s * 1.2, h); c.bezierCurveTo(cx - s * 1.6, cy - s * 1.2, cx - s * 0.4, cy - s * 1.7, cx + s * 0.6, cy - s * 1.25);
  c.bezierCurveTo(cx + s * 1.5, cy - s * 0.9, cx + s * 1.3, cy + s * 0.6, cx + s * 1.5, h); c.closePath(); c.fill(); c.stroke();
  // face
  c.fillStyle = '#fbe6d4'; c.beginPath(); c.ellipse(cx, cy, s * 0.82, s * 1.02, 0, 0, TAU); c.fill();
  c.save(); c.beginPath(); c.ellipse(cx, cy, s * 0.82, s * 1.02, 0, 0, TAU); c.clip();
  halftone(c, cx - s, cy - s * 1.1, s * 2, s * 2.2, '#f08a8a', p.u * 0.05, p.u * 0.016); c.restore();
  ring(c, cx, cy, s * 0.9, ink, lw, 0, 0.001); c.beginPath(); c.ellipse(cx, cy, s * 0.82, s * 1.02, 0, 0, TAU); c.strokeStyle = ink; c.lineWidth = lw; c.stroke();
  // fringe
  c.fillStyle = hair; c.beginPath(); c.moveTo(cx - s * 0.85, cy - s * 0.3); c.quadraticCurveTo(cx - s * 0.2, cy - s * 0.4, cx + s * 0.1, cy - s * 1.0);
  c.quadraticCurveTo(cx - s * 0.6, cy - s * 1.25, cx - s * 0.85, cy - s * 0.3); c.fill(); c.stroke();
  // eyes, brows, lips, tear
  for (const d of [-1, 1]) {
    ell(c, cx + d * s * 0.36, cy - s * 0.05, s * 0.2, s * 0.11, '#ffffff'); circ(c, cx + d * s * 0.36, cy - s * 0.05, s * 0.09, '#1f8fe0'); circ(c, cx + d * s * 0.36, cy - s * 0.05, s * 0.04, ink);
    curve(c, [cx + d * s * 0.15, cy - s * 0.16, cx + d * s * 0.36, cy - s * 0.28, cx + d * s * 0.58, cy - s * 0.14], ink, lw);
  }
  ell(c, cx, cy + s * 0.55, s * 0.26, s * 0.12, '#e0202a'); line(c, cx - s * 0.24, cy + s * 0.55, cx + s * 0.24, cy + s * 0.55, ink, lw * 0.6);
  c.fillStyle = '#bfe6ff'; c.beginPath(); c.moveTo(cx + s * 0.5, cy + s * 0.1); c.quadraticCurveTo(cx + s * 0.72, cy + s * 0.5, cx + s * 0.5, cy + s * 0.52); c.quadraticCurveTo(cx + s * 0.3, cy + s * 0.5, cx + s * 0.5, cy + s * 0.1); c.fill(); c.strokeStyle = ink; c.lineWidth = lw * 0.6; c.stroke();
  // speech bubble
  const bx = w * 0.7, by = h * 0.16;
  c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(bx, by, w * 0.24, h * 0.11, 0, 0, TAU); c.fill(); c.strokeStyle = ink; c.lineWidth = lw; c.stroke();
  poly(c, [bx - w * 0.1, by + h * 0.09, bx - w * 0.14, by + h * 0.2, bx - w * 0.02, by + h * 0.1], '#ffffff', ink, lw);
  rect(c, bx - w * 0.09, by + h * 0.06, w * 0.1, h * 0.045, '#ffffff');
  rect(c, bx - w * 0.15, by - h * 0.04, w * 0.3, h * 0.025, ink); rect(c, bx - w * 0.12, by + h * 0.01, w * 0.2, h * 0.025, ink);
}
function popPoster(p: P) {
  const { c, w, h } = p;
  const a = pk(p, ['#e0202a', '#1f3fb0', '#f2801e', '#151515', '#7a3ad0']), b = pk(p, ['#f8e01e', '#f4f0e0', '#1fc0b0']);
  rect(c, 0, 0, w, h, a);
  const cx = w * 0.5, cy = h * 0.46;
  for (let i = 0; i < 16; i += 2) { const an = (i / 16) * TAU, R = Math.max(w, h); poly(c, [cx, cy, cx + Math.cos(an) * R, cy + Math.sin(an) * R, cx + Math.cos(an + TAU / 16) * R, cy + Math.sin(an + TAU / 16) * R], 'rgba(255,255,255,0.14)'); }
  const kind = /sci-fi|robot|space|ray|serial/i.test(p.name) ? 0 : /concert|rock|tour|music/i.test(p.name) ? 1 : ri(p, 0, 2);
  if (kind === 0) { // rocket + ringed planet
    circ(c, w * 0.3, h * 0.3, p.u * 0.16, b); ell(c, w * 0.3, h * 0.3, p.u * 0.26, p.u * 0.05, 'rgba(0,0,0,0.5)', -0.3);
    c.save(); c.translate(w * 0.6, h * 0.48); c.rotate(0.5);
    poly(c, [0, -p.u * 0.3, p.u * 0.09, -p.u * 0.08, p.u * 0.09, p.u * 0.16, -p.u * 0.09, p.u * 0.16, -p.u * 0.09, -p.u * 0.08], '#f4f0e0', '#151515', 1.5);
    poly(c, [-p.u * 0.09, p.u * 0.04, -p.u * 0.18, p.u * 0.2, -p.u * 0.09, p.u * 0.16], '#e0202a', '#151515', 1.2); poly(c, [p.u * 0.09, p.u * 0.04, p.u * 0.18, p.u * 0.2, p.u * 0.09, p.u * 0.16], '#e0202a', '#151515', 1.2);
    circ(c, 0, -p.u * 0.06, p.u * 0.04, '#1f8fe0');
    poly(c, [-p.u * 0.06, p.u * 0.16, 0, p.u * 0.36, p.u * 0.06, p.u * 0.16], '#f8e01e');
    c.restore();
  } else if (kind === 1) { // guitar silhouette
    c.save(); c.translate(cx, cy); c.rotate(0.5);
    circ(c, 0, p.u * 0.12, p.u * 0.17, b); circ(c, 0, -p.u * 0.06, p.u * 0.12, b);
    rect(c, -p.u * 0.025, -p.u * 0.46, p.u * 0.05, p.u * 0.4, '#151515'); rect(c, -p.u * 0.045, -p.u * 0.52, p.u * 0.09, p.u * 0.08, '#151515');
    circ(c, 0, p.u * 0.04, p.u * 0.05, '#151515');
    c.restore();
  } else { // hero silhouette with a cape
    poly(c, [cx - p.u * 0.08, cy - p.u * 0.12, cx + p.u * 0.08, cy - p.u * 0.12, cx + p.u * 0.36, cy + p.u * 0.36, cx - p.u * 0.3, cy + p.u * 0.3], b);
    poly(c, [cx - p.u * 0.1, cy - p.u * 0.12, cx + p.u * 0.1, cy - p.u * 0.12, cx + p.u * 0.06, cy + p.u * 0.14, cx + p.u * 0.09, cy + p.u * 0.38, cx - p.u * 0.09, cy + p.u * 0.38, cx - p.u * 0.06, cy + p.u * 0.14], '#151515');
    circ(c, cx, cy - p.u * 0.19, p.u * 0.075, '#151515');
    line(c, cx + p.u * 0.08, cy - p.u * 0.1, cx + p.u * 0.26, cy - p.u * 0.3, '#151515', p.u * 0.05);
  }
  // title blocks
  rect(c, w * 0.08, h * 0.78, w * 0.84, h * 0.09, b);
  for (let i = 0; i < 6; i++) rect(c, w * (0.12 + i * 0.13), h * 0.8, w * 0.09, h * 0.05, a);
  rect(c, w * 0.2, h * 0.9, w * 0.6, h * 0.03, '#f4f0e0');
  rect(c, w * 0.08, h * 0.05, w * 0.5, h * 0.035, '#f4f0e0');
}

/* ============================================================
   ASIAN
   ============================================================ */
const PAPER = ['#f0e6cc', '#ece0c4', '#f2e9d4', '#e8dcbc'];
function seal(p: P, x: number, y: number, s: number) {
  const { c } = p;
  rect(c, x, y, s, s, '#c9302a');
  rect(c, x + s * 0.2, y + s * 0.2, s * 0.25, s * 0.6, '#f0e6cc'); rect(c, x + s * 0.55, y + s * 0.2, s * 0.25, s * 0.25, '#f0e6cc'); rect(c, x + s * 0.55, y + s * 0.55, s * 0.25, s * 0.25, '#f0e6cc');
}
function calligraphy(p: P, x: number, y: number, s: number, n: number) {
  const { c } = p;
  for (let i = 0; i < n; i++) {
    const yy = y + i * s * 1.5;
    line(c, x - s * 0.4, yy, x + s * 0.4, yy + rnd(p, -0.2, 0.2) * s, '#1a1a1a', Math.max(1, s * 0.22));
    line(c, x + rnd(p, -0.2, 0.2) * s, yy - s * 0.4, x + rnd(p, -0.3, 0.3) * s, yy + s * 0.6, '#1a1a1a', Math.max(1, s * 0.2));
  }
}
function inkPeak(p: P, cx: number, top: number, half: number, base: number, shade: number) {
  const { c } = p;
  const g = c.createLinearGradient(0, top, 0, base);
  g.addColorStop(0, `rgba(${shade},${shade + 4},${shade + 8},0.95)`); g.addColorStop(0.55, `rgba(${shade + 50},${shade + 54},${shade + 56},0.5)`); g.addColorStop(1, 'rgba(240,230,204,0)');
  const pts = [cx - half, base];
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, x = cx - half + t * half * 2;
    const y = base - (base - top) * Math.pow(1 - Math.abs(t - 0.5) * 2, 0.7) * rnd(p, 0.82, 1);
    pts.push(x, i === 0 || i === steps ? base : y);
  }
  pts.push(cx + half, base);
  poly(c, pts, g);
}
function pine(p: P, x: number, y: number, s: number, col: string) {
  const { c } = p;
  curve(c, [x, y, x + s * 0.15, y - s * 0.5, x - s * 0.05, y - s], col, Math.max(1, s * 0.09));
  for (let i = 0; i < 3; i++) ell(c, x + (i % 2 ? 1 : -1) * s * 0.25, y - s * (0.55 + i * 0.2), s * 0.4, s * 0.1, col);
}
function asiaInk(p: P) {
  const { c, w, h } = p;
  rect(c, 0, 0, w, h, pk(p, PAPER));
  vgrad(c, 0, 0, w, h, ['rgba(200,190,160,0.25)', 'rgba(240,230,204,0)', 'rgba(200,190,160,0.2)']);
  const layers = 3;
  for (let k = 0; k < layers; k++) {
    const n = w > h ? ri(p, 3, 4) : ri(p, 1, 2);
    for (let i = 0; i < n; i++) {
      const cx = w * rnd(p, 0.05, 0.95), top = h * (0.1 + k * 0.17 + rnd(p, 0, 0.1));
      inkPeak(p, cx, top, p.u * rnd(p, 0.16, 0.3), top + h * rnd(p, 0.36, 0.5), 150 - k * 50);
    }
  }
  // mist + water
  const g = c.createLinearGradient(0, h * 0.55, 0, h * 0.8);
  g.addColorStop(0, 'rgba(240,232,210,0)'); g.addColorStop(0.5, 'rgba(240,232,210,0.9)'); g.addColorStop(1, 'rgba(240,232,210,0)');
  rect(c, 0, h * 0.55, w, h * 0.25, g);
  // near bank with pines and a hut
  poly(c, [0, h, 0, h * 0.86, w * 0.2, h * 0.82, w * 0.45, h * 0.9, w * 0.6, h], '#3a3a38');
  pine(p, w * rnd(p, 0.1, 0.2), h * 0.84, h * 0.16, '#1c1c1c'); pine(p, w * rnd(p, 0.24, 0.36), h * 0.86, h * 0.12, '#2a2a2a');
  const hx = w * 0.42, hy = h * 0.88;
  rect(c, hx - w * 0.03, hy - h * 0.03, w * 0.06, h * 0.03, '#5a4a3a'); poly(c, [hx - w * 0.05, hy - h * 0.03, hx, hy - h * 0.065, hx + w * 0.05, hy - h * 0.03], '#2a2a2a');
  if (w > h * 1.3) { // boats on a long scroll
    for (let i = 0; i < 3; i++) { const bx = w * rnd(p, 0.5, 0.95), by = h * rnd(p, 0.74, 0.92); ell(c, bx, by, w * 0.03, h * 0.012, '#2a2a2a'); line(c, bx, by, bx, by - h * 0.06, '#2a2a2a', 1); }
  }
  seal(p, w * 0.86, h * 0.08, p.u * 0.08);
  calligraphy(p, w * 0.89, h * 0.24, p.u * 0.03, p.rich ? 5 : 3);
}
function asiaWave(p: P) {
  const { c, w, h } = p;
  rect(c, 0, 0, w, h, '#efe4c6');
  vgrad(c, 0, 0, w, h * 0.6, ['#8f9fa0', '#d9d4b8', '#efe4c6']);
  // little Fuji
  const fx = w * rnd(p, 0.56, 0.68), fy = h * 0.6;
  poly(c, [fx - w * 0.13, fy + h * 0.14, fx, fy, fx + w * 0.13, fy + h * 0.14], '#2f4f7f');
  poly(c, [fx - w * 0.035, fy + h * 0.04, fx, fy, fx + w * 0.035, fy + h * 0.04, fx + w * 0.015, fy + h * 0.03, fx, fy + h * 0.045, fx - w * 0.015, fy + h * 0.03], '#f4f0e6');
  // far swell
  const navy = '#1f3a66', blue = '#3f6a9f';
  c.fillStyle = blue; c.beginPath(); c.moveTo(0, h); c.lineTo(0, h * 0.72); c.quadraticCurveTo(w * 0.5, h * 0.9, w, h * 0.66); c.lineTo(w, h); c.fill();
  // the great wave curling from the left
  c.fillStyle = navy; c.beginPath(); c.moveTo(0, h); c.lineTo(0, h * 0.34);
  c.bezierCurveTo(w * 0.12, h * 0.1, w * 0.42, h * 0.06, w * 0.56, h * 0.3);
  c.bezierCurveTo(w * 0.46, h * 0.24, w * 0.36, h * 0.3, w * 0.34, h * 0.44);
  c.bezierCurveTo(w * 0.3, h * 0.62, w * 0.5, h * 0.84, w * 0.78, h); c.closePath(); c.fill();
  // inner stripes
  for (let i = 0; i < 4; i++) curve(c, [w * (0.04 + i * 0.07), h * 0.95, w * (0.02 + i * 0.05), h * 0.6, w * (0.1 + i * 0.07), h * (0.36 - i * 0.02)], blue, Math.max(1.2, p.u * 0.02));
  // foam claws along the crest
  const crest = [[0.02, 0.33], [0.1, 0.2], [0.2, 0.13], [0.3, 0.1], [0.4, 0.12], [0.48, 0.18], [0.55, 0.29], [0.5, 0.25], [0.42, 0.26], [0.36, 0.33]];
  for (const [fx2, fy2] of crest) {
    const x = fx2 * w, y = fy2 * h, r0 = p.u * rnd(p, 0.035, 0.05);
    circ(c, x, y, r0, '#f6f2e6');
    for (let k = 0; k < 3; k++) circ(c, x + rnd(p, 0, 1.6) * r0, y + rnd(p, 0.4, 1.8) * r0, r0 * 0.4, '#f6f2e6');
  }
  for (let i = 0; i < (p.rich ? 22 : 12); i++) circ(c, w * rnd(p, 0.3, 0.75), h * rnd(p, 0.2, 0.6), p.u * 0.008, '#f6f2e6');
  // boats
  for (let i = 0; i < 2; i++) {
    const bx = w * (0.52 + i * 0.26), by = h * (0.8 - i * 0.07);
    c.fillStyle = '#d9b06a'; c.beginPath(); c.moveTo(bx - w * 0.12, by - h * 0.03); c.quadraticCurveTo(bx, by + h * 0.05, bx + w * 0.12, by - h * 0.04); c.quadraticCurveTo(bx, by + h * 0.01, bx - w * 0.12, by - h * 0.03); c.fill();
    for (let k = 0; k < 4; k++) circ(c, bx - w * 0.06 + k * w * 0.04, by - h * 0.012, p.u * 0.012, '#2a3a5a');
  }
  rect(c, w * 0.05, h * 0.05, w * 0.12, h * 0.2, '#f6f0dc'); c.strokeStyle = '#1a1a1a'; c.lineWidth = 1; c.strokeRect(w * 0.05, h * 0.05, w * 0.12, h * 0.2);
  calligraphy(p, w * 0.11, h * 0.09, p.u * 0.025, 3);
  seal(p, w * 0.19, h * 0.19, p.u * 0.055);
}
function asiaBranch(p: P) {
  const { c, w, h } = p;
  rect(c, 0, 0, w, h, pk(p, PAPER));
  const sx = w * rnd(p, 0.55, 0.72), sy = h * rnd(p, 0.26, 0.38);
  circ(c, sx, sy, p.u * rnd(p, 0.2, 0.26), '#d4382a');
  const bamboo = /bamboo/i.test(p.name) || (!/cherry|plum|blossom/i.test(p.name) && p.r() < 0.4);
  if (bamboo) {
    for (let k = 0; k < 3; k++) {
      const x0 = w * (0.18 + k * 0.16) + rnd(p, -0.03, 0.03) * w, lean = rnd(p, -0.08, 0.1) * w, col = k === 1 ? '#2f4a2a' : '#1c1c1c';
      const seg = 5;
      for (let i = 0; i < seg; i++) {
        const y0 = h - (i / seg) * h * 1.02, y1 = h - ((i + 1) / seg) * h * 1.02 + h * 0.012;
        line(c, x0 + (lean * i) / seg, y0, x0 + (lean * (i + 1)) / seg, y1, col, Math.max(2, p.u * (0.045 - k * 0.008)), 'butt');
      }
      for (let i = 0; i < 5; i++) {
        const y = h * rnd(p, 0.1, 0.7), x = x0 + lean * (1 - y / h), d = p.r() < 0.5 ? -1 : 1, L = p.u * rnd(p, 0.12, 0.2);
        poly(c, [x, y, x + d * L * 0.5, y - L * 0.1, x + d * L, y + L * 0.5, x + d * L * 0.4, y + L * 0.16], col);
      }
    }
  } else {
    const ink = '#2a1c16';
    const pts = [w * -0.02, h * rnd(p, 0.75, 0.95), w * 0.3, h * 0.72, w * 0.36, h * 0.42, w * 0.86, h * rnd(p, 0.3, 0.48)];
    curve(c, pts, ink, p.u * 0.045);
    const tw: number[][] = [];
    for (let i = 0; i < 6; i++) {
      const t = rnd(p, 0.2, 1), mt = 1 - t;
      const x = mt * mt * mt * pts[0] + 3 * mt * mt * t * pts[2] + 3 * mt * t * t * pts[4] + t * t * t * pts[6];
      const y = mt * mt * mt * pts[1] + 3 * mt * mt * t * pts[3] + 3 * mt * t * t * pts[5] + t * t * t * pts[7];
      const x2 = x + rnd(p, -0.16, 0.2) * w, y2 = y - rnd(p, 0.06, 0.24) * h;
      line(c, x, y, x2, y2, ink, p.u * 0.018);
      tw.push([x2, y2], [(x + x2) / 2, (y + y2) / 2], [x, y - p.u * 0.02]);
    }
    for (const [x, y] of tw) {
      const r0 = p.u * rnd(p, 0.028, 0.042), col = pk(p, ['#f4a8c0', '#f7c0d0', '#ffffff', '#f08aa8']);
      for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; circ(c, x + Math.cos(a) * r0, y + Math.sin(a) * r0, r0 * 0.7, col); }
      circ(c, x, y, r0 * 0.4, '#e8b83a');
    }
    if (p.r() < 0.5) { // a small bird
      const bx = w * 0.3, by = h * 0.66; ell(c, bx, by, p.u * 0.06, p.u * 0.04, '#3a4a5a', -0.3); circ(c, bx + p.u * 0.05, by - p.u * 0.04, p.u * 0.03, '#3a4a5a'); poly(c, [bx + p.u * 0.075, by - p.u * 0.045, bx + p.u * 0.11, by - p.u * 0.035, bx + p.u * 0.075, by - p.u * 0.025], '#e8b83a');
    }
  }
  seal(p, w * 0.08, h * 0.08, p.u * 0.09);
  calligraphy(p, w * 0.125, h * 0.24, p.u * 0.03, 3);
}
function asiaScreen(p: P) {
  const { c, w, h } = p;
  vgrad(c, 0, 0, w, h, ['#e8c45a', '#d9b048', '#c99a38']);
  for (let i = 0; i < 30; i++) rect(c, rnd(p, 0, w), rnd(p, 0, h), p.u * 0.06, p.u * 0.06, 'rgba(255,236,150,0.18)');
  // gold clouds
  for (let i = 0; i < 4; i++) { const cx = rnd(p, 0, w), cy = rnd(p, 0, h * 0.5); ell(c, cx, cy, w * 0.16, h * 0.05, '#f2d67a'); ell(c, cx + w * 0.06, cy + h * 0.03, w * 0.12, h * 0.04, '#f2d67a'); }
  // pine
  const tx = w * rnd(p, 0.12, 0.25);
  curve(c, [tx, h, tx + w * 0.1, h * 0.6, tx - w * 0.08, h * 0.4, tx + w * 0.16, h * 0.14], '#4a3020', p.u * 0.06);
  curve(c, [tx + w * 0.03, h * 0.55, tx + w * 0.2, h * 0.5, tx + w * 0.34, h * 0.4], '#4a3020', p.u * 0.03);
  for (let i = 0; i < 6; i++) {
    const cx = tx + w * rnd(p, -0.1, 0.36), cy = h * rnd(p, 0.1, 0.5);
    ell(c, cx, cy, w * 0.1, h * 0.045, '#2f5a3a'); ell(c, cx, cy - h * 0.012, w * 0.08, h * 0.02, '#4a7a4a');
  }
  // cranes
  const n = ri(p, 2, 3);
  for (let i = 0; i < n; i++) {
    const cx = w * (0.5 + i * 0.18) + rnd(p, -0.03, 0.03) * w, by = h * rnd(p, 0.78, 0.9), s = p.u * rnd(p, 0.17, 0.22), d = p.r() < 0.5 ? 1 : -1;
    line(c, cx - s * 0.1, by, cx - s * 0.1, by - s * 0.6, '#1c1c1c', 1.2); line(c, cx + s * 0.1, by, cx + s * 0.08, by - s * 0.6, '#1c1c1c', 1.2);
    ell(c, cx, by - s * 0.8, s * 0.42, s * 0.26, '#f6f4ee', -0.2 * d);
    poly(c, [cx - d * s * 0.3, by - s * 0.9, cx - d * s * 0.7, by - s * 0.6, cx - d * s * 0.2, by - s * 0.62], '#1c1c1c');
    curve(c, [cx + d * s * 0.3, by - s * 0.9, cx + d * s * 0.5, by - s * 1.3, cx + d * s * 0.25, by - s * 1.55], '#f6f4ee', s * 0.11);
    curve(c, [cx + d * s * 0.36, by - s * 1.1, cx + d * s * 0.46, by - s * 1.3, cx + d * s * 0.3, by - s * 1.5], '#1c1c1c', s * 0.05);
    circ(c, cx + d * s * 0.25, by - s * 1.58, s * 0.09, '#f6f4ee'); circ(c, cx + d * s * 0.25, by - s * 1.65, s * 0.05, '#d4382a');
    line(c, cx + d * s * 0.3, by - s * 1.58, cx + d * s * 0.55, by - s * 1.52, '#4a4a3a', 1.2);
  }
  // panel folds
  const panels = w > h ? 6 : 4;
  for (let i = 1; i < panels; i++) rect(c, (i / panels) * w - 0.5, 0, 1.5, h, 'rgba(60,40,10,0.5)');
  c.strokeStyle = '#2a1c14'; c.lineWidth = Math.max(2, p.u * 0.03); c.strokeRect(0, 0, w, h);
}
function asiaActor(p: P) {
  const { c, w, h } = p;
  rect(c, 0, 0, w, h, pk(p, ['#b8b4a8', '#d9c9a0', '#e8d8b0', '#8fa0a0']));
  const cx = w * rnd(p, 0.46, 0.54), k1 = pk(p, ['#1f3a66', '#7a2a2a', '#2f5a4a', '#3a2a5a', '#151515']), k2 = pk(p, ['#d4382a', '#e8b83a', '#f4f0e6', '#4a8a9a']);
  // kimono mass
  poly(c, [cx - w * 0.5, h, cx - w * 0.4, h * 0.56, cx - w * 0.12, h * 0.44, cx + w * 0.12, h * 0.44, cx + w * 0.42, h * 0.58, cx + w * 0.5, h], k1);
  poly(c, [cx - w * 0.12, h * 0.44, cx, h * 0.72, cx + w * 0.12, h * 0.44, cx + w * 0.05, h * 0.42, cx, h * 0.58, cx - w * 0.05, h * 0.42], k2);
  for (let i = 0; i < 9; i++) { const x = cx + rnd(p, -0.42, 0.42) * w, y = h * rnd(p, 0.62, 0.98); poly(c, starPts(x, y, p.u * 0.04, p.u * 0.02, 4, 0), k2); }
  // sleeve + hand
  poly(c, [cx + w * 0.1, h * 0.7, cx + w * 0.42, h * 0.6, cx + w * 0.46, h * 0.86, cx + w * 0.16, h * 0.9], k1, '#151515', 1);
  circ(c, cx + w * 0.12, h * 0.78, p.u * 0.045, '#f2e6d4');
  // face
  rect(c, cx - w * 0.05, h * 0.36, w * 0.1, h * 0.09, '#f2e6d4');
  poly(c, [cx - w * 0.14, h * 0.16, cx + w * 0.14, h * 0.16, cx + w * 0.15, h * 0.3, cx + w * 0.06, h * 0.41, cx - w * 0.06, h * 0.41, cx - w * 0.15, h * 0.3], '#f6ecdc');
  // hair + topknot
  poly(c, [cx - w * 0.17, h * 0.26, cx - w * 0.15, h * 0.1, cx, h * 0.06, cx + w * 0.15, h * 0.1, cx + w * 0.17, h * 0.26, cx + w * 0.13, h * 0.17, cx - w * 0.13, h * 0.17], '#151515');
  rect(c, cx - w * 0.035, h * 0.015, w * 0.07, h * 0.07, '#151515');
  // kabuki make-up
  line(c, cx - w * 0.1, h * 0.25, cx - w * 0.03, h * 0.27, '#151515', Math.max(1.4, p.u * 0.02)); line(c, cx + w * 0.1, h * 0.25, cx + w * 0.03, h * 0.27, '#151515', Math.max(1.4, p.u * 0.02));
  line(c, cx - w * 0.11, h * 0.215, cx - w * 0.03, h * 0.2, '#c9302a', Math.max(1.2, p.u * 0.018)); line(c, cx + w * 0.11, h * 0.215, cx + w * 0.03, h * 0.2, '#c9302a', Math.max(1.2, p.u * 0.018));
  line(c, cx - w * 0.03, h * 0.355, cx + w * 0.03, h * 0.355, '#c9302a', Math.max(1.4, p.u * 0.02));
  line(c, cx, h * 0.27, cx - w * 0.012, h * 0.32, '#8a7a6a', 1);
  seal(p, w * 0.06, h * 0.06, p.u * 0.09);
  calligraphy(p, w * 0.11, h * 0.2, p.u * 0.03, 3);
}

/* ============================================================
   EGYPTIAN
   ============================================================ */
const EG = { blue: '#2f6fa8', green: '#4a8a5a', red: '#b5452a', gold: '#d9a82e', black: '#1c1814', white: '#f4eedc', skin: '#a8502a', skinF: '#d9a85a' };
function papyrus(p: P) {
  const { c, w, h } = p;
  rect(c, 0, 0, w, h, pk(p, ['#dcc488', '#d9bf7f', '#e3cc94']));
  for (let i = 0; i < 26; i++) rect(c, 0, rnd(p, 0, h), w, 1, 'rgba(150,115,50,0.16)');
  for (let i = 0; i < 20; i++) rect(c, rnd(p, 0, w), 0, 1, h, 'rgba(150,115,50,0.12)');
}
function blockBand(p: P, y: number, hh: number) {
  const { c, w } = p;
  rect(c, 0, y, w, hh, EG.black);
  const n = Math.round(w / (hh * 1.6));
  const cols = [EG.blue, EG.red, EG.green, EG.gold];
  for (let i = 0; i < n; i++) rect(c, (i / n) * w + 1, y + 1, w / n - 1.5, hh - 2, cols[i % cols.length]);
}
function glyphs(p: P, x: number, y: number, s: number, n: number, col = EG.black) {
  const { c } = p;
  for (let i = 0; i < n; i++) {
    const yy = y + i * s * 1.35, k = ri(p, 0, 6);
    c.fillStyle = col; c.strokeStyle = col; c.lineWidth = Math.max(1, s * 0.16);
    if (k === 0) rect(c, x - s * 0.4, yy + s * 0.15, s * 0.8, s * 0.3, col);
    else if (k === 1) ring(c, x, yy + s * 0.5, s * 0.32, col, Math.max(1, s * 0.16));
    else if (k === 2) curve(c, [x - s * 0.45, yy + s * 0.3, x - s * 0.15, yy + s * 0.7, x + s * 0.15, yy + s * 0.3, x + s * 0.45, yy + s * 0.7], col, Math.max(1, s * 0.16));
    else if (k === 3) { poly(c, [x - s * 0.4, yy + s * 0.8, x - s * 0.1, yy + s * 0.2, x + s * 0.4, yy + s * 0.45, x + s * 0.1, yy + s * 0.8], col); } // bird
    else if (k === 4) { ring(c, x, yy + s * 0.25, s * 0.2, col, Math.max(1, s * 0.15)); line(c, x, yy + s * 0.45, x, yy + s * 0.95, col, Math.max(1, s * 0.15), 'butt'); line(c, x - s * 0.3, yy + s * 0.6, x + s * 0.3, yy + s * 0.6, col, Math.max(1, s * 0.15), 'butt'); } // ankh
    else if (k === 5) { ell(c, x, yy + s * 0.5, s * 0.42, s * 0.2, col); circ(c, x, yy + s * 0.5, s * 0.09, '#dcc488'); } // eye
    else { rect(c, x - s * 0.3, yy + s * 0.1, s * 0.16, s * 0.75, col); rect(c, x + s * 0.12, yy + s * 0.1, s * 0.16, s * 0.75, col); }
  }
}
interface EgOpt { fem?: boolean; head?: 'human' | 'falcon' | 'jackal'; crown?: 'disc' | 'tall' | 'none'; staff?: boolean; offer?: boolean; seated?: boolean }
function egyptFigure(p: P, x: number, base: number, s: number, d: number, o: EgOpt) {
  const { c } = p;
  const skin = o.head === 'jackal' ? '#3a2a22' : o.fem ? EG.skinF : EG.skin;
  const sy = base - s * 0.78; // shoulder line
  let hip = base - s * 0.45;
  if (o.seated) {
    // block throne
    rect(c, x - d * s * 0.22 - s * 0.14, base - s * 0.34, s * 0.3, s * 0.34, EG.gold);
    rect(c, x - d * s * 0.3 - s * 0.05, base - s * 0.6, s * 0.1, s * 0.6, EG.blue);
    hip = base - s * 0.36;
    // thigh + shin
    rect(c, x - d * s * 0.04 - (d < 0 ? s * 0.26 : 0), hip - s * 0.02, s * 0.3, s * 0.1, EG.white);
    rect(c, x + d * s * 0.2 - s * 0.035, hip, s * 0.07, base - hip, skin);
    rect(c, x + d * s * 0.2 - (d < 0 ? s * 0.1 : 0), base - s * 0.03, s * 0.13, s * 0.03, skin);
  } else if (o.fem) {
    poly(c, [x - s * 0.08, hip - s * 0.06, x + s * 0.08, hip - s * 0.06, x + s * 0.1, base - s * 0.04, x - s * 0.09, base - s * 0.04], EG.white);
    rect(c, x - s * 0.08 + (d > 0 ? s * 0.04 : -s * 0.02), base - s * 0.04, s * 0.14, s * 0.04, skin);
  } else {
    for (const k of [-1, 1]) {
      const lx = x + k * d * s * 0.075;
      rect(c, lx - s * 0.03, hip, s * 0.06, base - hip, skin);
      rect(c, lx - (d < 0 ? s * 0.09 : 0.03 * s), base - s * 0.03, s * 0.12, s * 0.03, skin);
    }
    poly(c, [x - s * 0.09, hip - s * 0.05, x + s * 0.09, hip - s * 0.05, x + s * 0.12 + d * s * 0.05, hip + s * 0.15, x - s * 0.12 + d * s * 0.02, hip + s * 0.13], EG.white);
  }
  // frontal torso
  const sy2 = o.seated ? sy + s * 0.09 : sy, hy = o.seated ? hip - s * 0.02 : hip - s * 0.04;
  poly(c, [x - s * 0.15, sy2, x + s * 0.15, sy2, x + s * 0.075, hy, x - s * 0.075, hy], o.fem && !o.seated ? EG.white : skin);
  rect(c, x - s * 0.15, sy2, s * 0.3, s * 0.045, pk(p, [EG.blue, EG.green, EG.gold]));
  // arms
  const lw = Math.max(1.2, s * 0.045);
  line(c, x + d * s * 0.14, sy2 + s * 0.03, x + d * s * 0.3, sy2 + s * 0.16, skin, lw);
  if (o.offer) { line(c, x - d * s * 0.14, sy2 + s * 0.03, x + d * s * 0.26, sy2 + s * 0.06, skin, lw); ell(c, x + d * s * 0.32, sy2 + s * 0.05, s * 0.07, s * 0.035, EG.gold, 0, 0, Math.PI); }
  else line(c, x - d * s * 0.14, sy2 + s * 0.03, x - d * s * 0.16, hy + s * 0.04, skin, lw);
  if (o.staff) line(c, x + d * s * 0.3, base, x + d * s * 0.3, sy2 - s * 0.12, EG.gold, Math.max(1, s * 0.025), 'butt');
  // head in profile
  const hx = x + d * s * 0.01, hyy = sy2 - s * 0.1, hr = s * 0.075;
  rect(c, x - s * 0.025, sy2 - s * 0.04, s * 0.05, s * 0.05, skin);
  if (o.head === 'falcon') {
    circ(c, hx, hyy, hr, '#8fa8b8'); poly(c, [hx + d * hr * 0.6, hyy - hr * 0.2, hx + d * hr * 1.7, hyy + hr * 0.3, hx + d * hr * 0.6, hyy + hr * 0.5], EG.gold);
    rect(c, hx - d * hr * 1.1 - (d < 0 ? 0 : hr * 0.6), hyy - hr * 0.8, hr * 0.7, hr * 2.2, EG.blue);
  } else if (o.head === 'jackal') {
    circ(c, hx, hyy, hr, '#1c1814'); poly(c, [hx, hyy - hr * 0.5, hx + d * hr * 2.1, hyy + hr * 0.2, hx + d * hr * 1.9, hyy + hr * 0.6, hx, hyy + hr * 0.7], '#1c1814');
    poly(c, [hx - d * hr * 0.5, hyy - hr * 0.6, hx - d * hr * 0.3, hyy - hr * 2.2, hx + d * hr * 0.1, hyy - hr * 0.7], '#1c1814'); poly(c, [hx, hyy - hr * 0.7, hx + d * hr * 0.3, hyy - hr * 2.0, hx + d * hr * 0.6, hyy - hr * 0.6], '#1c1814');
    rect(c, hx - d * hr * 1.1 - (d < 0 ? 0 : hr * 0.6), hyy - hr * 0.2, hr * 0.7, hr * 1.8, EG.blue);
  } else {
    // wig behind, face in front
    circ(c, hx - d * hr * 0.25, hyy - hr * 0.15, hr * 1.12, EG.black);
    rect(c, hx - d * hr * 0.9 - hr * 0.45, hyy, hr * 0.9, hr * (o.fem ? 2.3 : 1.5), EG.black);
    circ(c, hx + d * hr * 0.15, hyy + hr * 0.1, hr * 0.82, skin);
    rect(c, hx + d * hr * 0.2 - hr * 0.2, hyy - hr * 0.1, hr * 0.5, hr * 0.2, EG.black);
  }
  if (o.crown === 'disc') { circ(c, hx, hyy - hr * 1.9, hr * 0.9, '#d4382a'); ring(c, hx, hyy - hr * 1.9, hr * 0.9, EG.gold, Math.max(1, hr * 0.25)); }
  else if (o.crown === 'tall') poly(c, [hx - hr * 0.8, hyy - hr * 0.7, hx - hr * 0.3 - d * hr * 0.3, hyy - hr * 3.0, hx + hr * 0.5 - d * hr * 0.3, hyy - hr * 3.0, hx + hr * 0.8, hyy - hr * 0.7], pk(p, [EG.white, EG.red]));
}
function wingedDisc(p: P, cx: number, cy: number, s: number) {
  const { c } = p;
  for (const d of [-1, 1]) {
    for (let i = 0; i < 3; i++) poly(c, [cx, cy - s * 0.15 + i * s * 0.14, cx + d * s * (1.5 - i * 0.25), cy - s * 0.25 + i * s * 0.2, cx + d * s * (1.45 - i * 0.25), cy + i * s * 0.2 + s * 0.02, cx, cy + i * s * 0.14], [EG.blue, EG.green, EG.gold][i]);
  }
  circ(c, cx, cy, s * 0.42, '#d4382a'); ring(c, cx, cy, s * 0.42, EG.gold, Math.max(1, s * 0.1));
}
function egyRegisters(p: P) {
  const { c, w, h } = p;
  papyrus(p);
  const bh = h * 0.07;
  blockBand(p, 0, bh); blockBand(p, h - bh, bh);
  const regs = h > w * 1.1 ? 3 : 2, rh = (h - bh * 2) / regs;
  for (let r0 = 0; r0 < regs; r0++) {
    const base = bh + rh * (r0 + 1) - rh * 0.08;
    rect(c, 0, base, w, Math.max(1.5, h * 0.015), EG.black);
    const d = r0 % 2 ? -1 : 1, n = Math.max(3, Math.round(w / (rh * 0.62)));
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n) * w, s = rh * 0.86;
      if (p.r() < 0.22) glyphs(p, x, base - s * 0.95, s * 0.16, 4);
      else egyptFigure(p, x, base, s, d, { fem: p.r() < 0.3, offer: p.r() < 0.4, staff: p.r() < 0.25, head: p.r() < 0.12 ? 'falcon' : 'human', crown: p.r() < 0.15 ? 'disc' : 'none' });
    }
  }
}
function egyGod(p: P) {
  const { c, w, h } = p;
  papyrus(p);
  const bh = h * 0.06;
  blockBand(p, h - bh, bh);
  wingedDisc(p, w * 0.5, h * 0.12, p.u * 0.16);
  const base = h - bh - h * 0.04;
  rect(c, 0, base, w, Math.max(1.5, h * 0.015), EG.black);
  const s = (base - h * 0.26) * 1.0;
  egyptFigure(p, w * 0.3, base, s, 1, { seated: p.r() < 0.6, head: pk(p, ['falcon', 'jackal', 'human'] as const), crown: pk(p, ['disc', 'tall'] as const), staff: true });
  egyptFigure(p, w * 0.76, base, s * 0.8, -1, { fem: p.r() < 0.5, offer: true });
  // offering table
  const tx = w * 0.55;
  rect(c, tx - w * 0.05, base - s * 0.3, w * 0.1, s * 0.03, EG.black); rect(c, tx - w * 0.008, base - s * 0.3, w * 0.016, s * 0.3, EG.black);
  circ(c, tx - w * 0.025, base - s * 0.34, s * 0.04, EG.red); circ(c, tx + w * 0.02, base - s * 0.34, s * 0.04, EG.green); circ(c, tx, base - s * 0.39, s * 0.035, EG.gold);
  glyphs(p, w * 0.9, h * 0.24, p.u * 0.07, 5);
  glyphs(p, w * 0.08, h * 0.24, p.u * 0.07, p.rich ? 6 : 3);
}
function egyScales(p: P) {
  const { c, w, h } = p;
  papyrus(p);
  const bh = h * 0.07;
  blockBand(p, 0, bh);
  // row of judges up top
  for (let i = 0; i < 7; i++) { const x = w * (0.1 + i * 0.133); rect(c, x - w * 0.03, bh + h * 0.07, w * 0.06, h * 0.09, [EG.white, EG.green, EG.red][i % 3]); circ(c, x, bh + h * 0.05, h * 0.025, EG.skin); rect(c, x - h * 0.03, bh + h * 0.02, h * 0.025, h * 0.06, EG.black); }
  rect(c, 0, bh + h * 0.17, w, Math.max(1.5, h * 0.012), EG.black);
  const base = h * 0.93;
  rect(c, 0, base, w, Math.max(1.5, h * 0.015), EG.black);
  const s = h * 0.62;
  // balance
  const bx = w * 0.5, top = base - s * 0.86;
  rect(c, bx - w * 0.012, top, w * 0.024, s * 0.86, EG.gold); rect(c, bx - w * 0.05, base - s * 0.04, w * 0.1, s * 0.04, EG.gold);
  line(c, bx - w * 0.17, top + s * 0.04, bx + w * 0.17, top + s * 0.02, EG.black, Math.max(1.5, p.u * 0.02), 'butt');
  for (const d of [-1, 1]) {
    const px = bx + d * w * 0.17, py = top + s * 0.44;
    line(c, px, top + s * 0.03, px - w * 0.05, py, EG.black, 1); line(c, px, top + s * 0.03, px + w * 0.05, py, EG.black, 1);
    ell(c, px, py, w * 0.06, s * 0.035, EG.gold, 0, 0, Math.PI);
    if (d < 0) circ(c, px, py - s * 0.035, s * 0.04, EG.red); else poly(c, [px - w * 0.008, py, px, py - s * 0.12, px + w * 0.012, py], EG.white);
  }
  egyptFigure(p, w * 0.2, base, s, 1, { head: 'jackal', staff: false });
  egyptFigure(p, w * 0.82, base, s, -1, { head: 'falcon', crown: 'disc', staff: true });
  glyphs(p, w * 0.06, bh + h * 0.24, p.u * 0.06, 4); glyphs(p, w * 0.95, bh + h * 0.24, p.u * 0.06, 4);
}

/* ============================================================
   CLASSICAL
   ============================================================ */
function meander(p: P, y: number, hh: number, col: string, bg: string) {
  const { c, w } = p;
  rect(c, 0, y, w, hh, bg);
  const u = hh / 5, n = Math.ceil(w / (u * 6));
  c.fillStyle = col;
  for (let i = 0; i < n; i++) {
    const x = i * u * 6;
    c.fillRect(x, y + u, u * 5, u); c.fillRect(x + u * 4, y + u, u, u * 3); c.fillRect(x + u * 2, y + u * 3, u * 3, u);
    c.fillRect(x, y + u, u, u * 3.5);
  }
}
function classicalFigure(p: P, x: number, base: number, H: number, d: number, col: string, o: { spear?: boolean; shield?: boolean; lyre?: boolean; detail: string }) {
  const { c } = p;
  const hr = H * 0.085, hy = base - H + hr;
  // legs striding
  poly(c, [x - H * 0.05, base - H * 0.45, x + H * 0.05, base - H * 0.45, x + d * H * 0.2, base, x + d * H * 0.11, base], col);
  poly(c, [x - H * 0.05, base - H * 0.45, x + H * 0.05, base - H * 0.45, x - d * H * 0.1, base, x - d * H * 0.19, base], col);
  // chiton
  poly(c, [x - H * 0.1, hy + hr * 1.2, x + H * 0.1, hy + hr * 1.2, x + H * 0.13, base - H * 0.3, x - H * 0.13, base - H * 0.3], col);
  for (let i = -1; i <= 1; i++) line(c, x + i * H * 0.05, hy + hr * 2.4, x + i * H * 0.07, base - H * 0.32, o.detail, Math.max(0.8, H * 0.012), 'butt');
  rect(c, x - H * 0.1, base - H * 0.55, H * 0.2, H * 0.025, o.detail);
  // arms
  line(c, x + d * H * 0.08, hy + hr * 1.6, x + d * H * 0.28, hy + hr * 2.6, col, Math.max(1.2, H * 0.045));
  line(c, x - d * H * 0.08, hy + hr * 1.6, x - d * H * 0.2, hy + hr * 3.6, col, Math.max(1.2, H * 0.045));
  // head in profile with a nose and a fillet
  circ(c, x, hy, hr, col);
  poly(c, [x + d * hr * 0.7, hy - hr * 0.3, x + d * hr * 1.4, hy + hr * 0.25, x + d * hr * 0.7, hy + hr * 0.5], col);
  line(c, x - hr, hy - hr * 0.35, x + hr, hy - hr * 0.45, o.detail, Math.max(0.8, H * 0.015), 'butt');
  circ(c, x + d * hr * 0.35, hy - hr * 0.05, Math.max(0.6, hr * 0.14), o.detail);
  if (o.spear) line(c, x + d * H * 0.28, base, x + d * H * 0.28, base - H * 1.05, col, Math.max(1, H * 0.025), 'butt');
  if (o.shield) { circ(c, x - d * H * 0.2, hy + hr * 4, H * 0.15, col); ring(c, x - d * H * 0.2, hy + hr * 4, H * 0.1, o.detail, Math.max(0.8, H * 0.015)); circ(c, x - d * H * 0.2, hy + hr * 4, H * 0.03, o.detail); }
  if (o.lyre) { ring(c, x + d * H * 0.3, hy + hr * 2.3, H * 0.07, col, Math.max(1, H * 0.025), Math.PI * 0.1, Math.PI * 0.9); line(c, x + d * H * 0.23, hy + hr * 2.3, x + d * H * 0.37, hy + hr * 2.3, col, 1); }
}
function claVase(p: P) {
  const { c, w, h } = p;
  const redFig = p.r() < 0.55;
  const bg = redFig ? '#17120f' : '#cf6a30', fg = redFig ? '#d9703a' : '#17120f';
  rect(c, 0, 0, w, h, bg);
  const mh = h * 0.1;
  meander(p, 0, mh, fg, bg); meander(p, h - mh, mh, fg, bg);
  rect(c, 0, mh, w, Math.max(1, h * 0.012), fg); rect(c, 0, h - mh - h * 0.012, w, Math.max(1, h * 0.012), fg);
  const base = h - mh - h * 0.05, H = (base - mh) * 0.86;
  const n = Math.max(2, Math.round(w / (H * 0.62)));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * w, d = n === 2 ? (i ? -1 : 1) : (i % 2 ? -1 : 1);
    classicalFigure(p, x, base, H * rnd(p, 0.92, 1), d, fg, { spear: p.r() < 0.5, shield: p.r() < 0.5, lyre: p.r() < 0.2, detail: bg });
  }
  rect(c, 0, base, w, Math.max(1, h * 0.012), fg);
}
function garland(c: Ctx, x0: number, x1: number, y: number, sag: number, col: string, lw: number) {
  c.strokeStyle = col; c.lineWidth = lw; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x0, y); c.quadraticCurveTo((x0 + x1) / 2, y + sag * 2, x1, y); c.stroke();
}
function claFresco(p: P) {
  const { c, w, h } = p;
  const red = pk(p, ['#a52a1e', '#b0321e', '#8f2418']), ochre = '#d9a441', black = '#1a1512';
  const main = p.r() < 0.75 ? red : ochre;
  rect(c, 0, 0, w, h, main);
  rect(c, 0, 0, w, h * 0.1, ochre); rect(c, 0, h * 0.1, w, h * 0.02, '#f0e6d0');
  rect(c, 0, h * 0.8, w, h * 0.2, black); rect(c, 0, h * 0.78, w, h * 0.025, '#f0e6d0');
  for (let i = 0; i < 5; i++) poly(c, starPts(w * (0.1 + i * 0.2), h * 0.9, p.u * 0.04, p.u * 0.018, 4, 0), ochre);
  // slender columns
  for (const cx of [w * 0.1, w * 0.9]) {
    rect(c, cx - w * 0.025, h * 0.16, w * 0.05, h * 0.62, '#f0e6d0');
    rect(c, cx - w * 0.01, h * 0.16, w * 0.012, h * 0.62, '#cfc2a0');
    rect(c, cx - w * 0.045, h * 0.13, w * 0.09, h * 0.035, '#f0e6d0'); rect(c, cx - w * 0.04, h * 0.765, w * 0.08, h * 0.03, '#f0e6d0');
  }
  // inset panel line
  c.strokeStyle = main === red ? ochre : red; c.lineWidth = Math.max(1, p.u * 0.012);
  c.strokeRect(w * 0.2, h * 0.2, w * 0.6, h * 0.5);
  garland(c, w * 0.125, w * 0.875, h * 0.16, h * 0.05, '#4a7a3a', Math.max(1.5, p.u * 0.025));
  for (let i = 1; i < 6; i++) circ(c, w * (0.125 + (0.75 * i) / 6), h * 0.16 + h * 0.1 * (1 - Math.pow((i - 3) / 3, 2)) * 0.98, p.u * 0.014, '#e8c04a');
  if (p.r() < 0.5) { // floating figure
    const cx = w * 0.5, cy = h * 0.47, s = h * 0.3;
    poly(c, [cx - s * 0.5, cy - s * 0.1, cx + s * 0.3, cy - s * 0.3, cx + s * 0.6, cy + s * 0.3, cx - s * 0.2, cy + s * 0.2], 'rgba(220,230,240,0.55)');
    robedFigure(p, cx, cy + s * 0.5, s, { robe: pk(p, ['#f0e6d0', '#7fa8c8', '#e8c04a']), skin: '#e8b88a', hair: '#5a3a1c', mantle: p.r() < 0.5 ? '#4a7a3a' : undefined });
  } else { // landscape vignette
    const x = w * 0.3, y = h * 0.3, ww = w * 0.4, hh = h * 0.3;
    vgrad(c, x, y, ww, hh, ['#9fc8d0', '#d8e6c8', '#7a9a6a']);
    rect(c, x + ww * 0.55, y + hh * 0.3, ww * 0.25, hh * 0.45, '#f0e6d0'); poly(c, [x + ww * 0.5, y + hh * 0.3, x + ww * 0.675, y + hh * 0.12, x + ww * 0.85, y + hh * 0.3], '#c9683a');
    cypress(c, x + ww * 0.25, y + hh * 0.85, hh * 0.6, '#2f4a2c');
    c.strokeStyle = '#f0e6d0'; c.lineWidth = Math.max(1, p.u * 0.015); c.strokeRect(x, y, ww, hh);
  }
}
function claMosaic(p: P) {
  const lw = p.w >= p.h ? 28 : 21, lh = Math.round(lw * (p.h / p.w));
  const seed = Math.floor(p.r() * 1e9);
  pixelate(p, lw, lh, 'rgba(60,50,40,0.45)', (c2, w2, h2) => {
    const r2 = mulberry32(seed);
    const sea = ['#3f8fa8', '#5fa8b8', '#2f7f9a', '#7fc0c8'];
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { c2.fillStyle = sea[Math.floor(r2() * sea.length)]; c2.fillRect(x, y, 1, 1); }
    // wave-scroll border
    for (let x = 0; x < w2; x++) for (const y of [0, 1, h2 - 2, h2 - 1]) { c2.fillStyle = (x + y) % 4 < 2 ? '#f0e6d0' : '#1a1512'; c2.fillRect(x, y, 1, 1); }
    for (let y = 0; y < h2; y++) for (const x of [0, 1, w2 - 2, w2 - 1]) { c2.fillStyle = (x + y) % 4 < 2 ? '#f0e6d0' : '#1a1512'; c2.fillRect(x, y, 1, 1); }
    const fish = (fx: number, fy: number, d: number, col: string) => {
      c2.fillStyle = col; c2.fillRect(fx - 2, fy - 1, 5, 3); c2.fillRect(fx - 1, fy - 2, 3, 5);
      c2.fillRect(fx - d * 4, fy - 2, 1, 5); c2.fillRect(fx - d * 3, fy - 1, 1, 3);
      c2.fillStyle = '#1a1512'; c2.fillRect(fx + d * 2, fy - 1, 1, 1);
      c2.fillStyle = '#f0e6d0'; c2.fillRect(fx - 1, fy, 3, 1);
    };
    const cols = ['#d9703a', '#e8c04a', '#c94a3a', '#f0e6d0', '#8a5a9a'];
    const n = 3 + Math.floor(r2() * 2);
    for (let i = 0; i < n; i++) fish(5 + Math.floor(r2() * (w2 - 10)), 5 + Math.floor(((i + 0.5) / n) * (h2 - 10)), r2() < 0.5 ? 1 : -1, cols[Math.floor(r2() * cols.length)]);
    // an octopus / medallion in the middle
    const cx = Math.floor(w2 / 2), cy = Math.floor(h2 / 2);
    c2.fillStyle = '#d9a441'; c2.fillRect(cx - 2, cy - 3, 5, 5); c2.fillRect(cx - 1, cy - 4, 3, 1);
    for (let k = -3; k <= 3; k += 2) { c2.fillRect(cx + k, cy + 2, 1, 3); c2.fillRect(cx + k + (k < 0 ? -1 : 1), cy + 4, 1, 1); }
    c2.fillStyle = '#1a1512'; c2.fillRect(cx - 1, cy - 2, 1, 1); c2.fillRect(cx + 1, cy - 2, 1, 1);
  });
}
function claLaurel(p: P) {
  // profile portrait in a laurel roundel on a fresco wall
  const { c, w, h } = p;
  const bg = pk(p, ['#a52a1e', '#d9a441', '#2f5a5a']);
  rect(c, 0, 0, w, h, bg);
  c.strokeStyle = '#f0e6d0'; c.lineWidth = Math.max(1.2, p.u * 0.018); c.strokeRect(w * 0.07, h * 0.07, w * 0.86, h * 0.86);
  const cx = w * 0.5, cy = h * 0.5, R = p.u * 0.36;
  circ(c, cx, cy, R, '#f0e6d0'); circ(c, cx, cy, R * 0.9, pk(p, ['#7fa8c8', '#1a1512', '#c9683a']));
  for (let i = 0; i < 22; i++) { const a = (i / 22) * TAU; ell(c, cx + Math.cos(a) * R * 1.08, cy + Math.sin(a) * R * 1.08, R * 0.13, R * 0.06, i % 2 ? '#4a7a3a' : '#3a6230', a + 0.9); }
  // profile bust
  const d = p.r() < 0.5 ? 1 : -1, skin = '#e8c8a0';
  c.save(); c.beginPath(); c.arc(cx, cy, R * 0.9, 0, TAU); c.clip();
  poly(c, [cx - R * 0.6, cy + R, cx - R * 0.25, cy + R * 0.3, cx + R * 0.25, cy + R * 0.3, cx + R * 0.6, cy + R], '#f0e6d0');
  rect(c, cx - R * 0.14, cy + R * 0.1, R * 0.28, R * 0.3, skin);
  ell(c, cx, cy - R * 0.15, R * 0.32, R * 0.4, skin);
  poly(c, [cx + d * R * 0.26, cy - R * 0.2, cx + d * R * 0.46, cy + R * 0.02, cx + d * R * 0.26, cy + R * 0.06], skin);
  ell(c, cx - d * R * 0.1, cy - R * 0.32, R * 0.32, R * 0.26, '#5a3a1c');
  for (let i = 0; i < 4; i++) ell(c, cx - d * R * 0.25 + d * i * R * 0.14, cy - R * (0.42 + i * 0.03), R * 0.1, R * 0.045, '#4a7a3a', -d * 0.6);
  circ(c, cx + d * R * 0.16, cy - R * 0.14, R * 0.035, '#1a1512');
  c.restore();
}

/* ============================================================
   MEDIEVAL
   ============================================================ */
function goldGround(p: P) {
  const { c, w, h } = p;
  vgrad(c, 0, 0, w, h, ['#e8c048', '#d9a82e', '#c9982a']);
  c.fillStyle = 'rgba(120,80,10,0.22)';
  const st = p.u * 0.07;
  for (let y = st / 2; y < h; y += st) for (let x = st / 2 + ((Math.round(y / st) % 2) * st) / 2; x < w; x += st) { c.beginPath(); c.arc(x, y, Math.max(0.6, p.u * 0.008), 0, TAU); c.fill(); }
  for (let i = 0; i < 10; i++) rect(c, rnd(p, 0, w), rnd(p, 0, h), p.u * 0.1, p.u * 0.1, 'rgba(255,240,170,0.14)');
}
function saint(p: P, cx: number, base: number, H: number, o: { robe: string; mantle: string; child?: boolean; book?: boolean; crown?: boolean }) {
  const { c } = p;
  const hr = H * 0.1, hy = base - H + hr * 1.9;
  circ(c, cx, hy, hr * 1.9, '#f2d67a'); ring(c, cx, hy, hr * 1.9, '#a8322a', Math.max(1, H * 0.014)); ring(c, cx, hy, hr * 1.55, 'rgba(160,100,20,0.6)', Math.max(0.8, H * 0.008));
  // mantle + robe
  poly(c, [cx - H * 0.16, hy + hr, cx + H * 0.16, hy + hr, cx + H * 0.3, base, cx - H * 0.3, base], o.mantle);
  poly(c, [cx - H * 0.06, hy + hr, cx + H * 0.06, hy + hr, cx + H * 0.12, base, cx - H * 0.12, base], o.robe);
  line(c, cx - H * 0.15, hy + hr * 1.2, cx - H * 0.26, base, '#e8c048', Math.max(1, H * 0.014), 'butt'); line(c, cx + H * 0.15, hy + hr * 1.2, cx + H * 0.26, base, '#e8c048', Math.max(1, H * 0.014), 'butt');
  // veil / hair, long face
  ell(c, cx, hy - hr * 0.1, hr * 1.15, hr * 1.25, o.mantle);
  ell(c, cx, hy + hr * 0.1, hr * 0.78, hr, '#f0d8b8');
  rect(c, cx - hr * 0.45, hy - hr * 0.05, hr * 0.25, hr * 0.12, '#2a1a12'); rect(c, cx + hr * 0.2, hy - hr * 0.05, hr * 0.25, hr * 0.12, '#2a1a12');
  rect(c, cx - hr * 0.06, hy, hr * 0.12, hr * 0.45, '#c9a888');
  if (o.crown) poly(c, [cx - hr, hy - hr * 0.9, cx - hr, hy - hr * 1.7, cx - hr * 0.5, hy - hr * 1.3, cx, hy - hr * 1.8, cx + hr * 0.5, hy - hr * 1.3, cx + hr, hy - hr * 1.7, cx + hr, hy - hr * 0.9], '#e8c048', '#8a5a1a', 0.8);
  if (o.child) {
    const x = cx + H * 0.1, y = hy + H * 0.3;
    circ(c, x, y - H * 0.02, hr * 1.15, '#f2d67a'); ring(c, x, y - H * 0.02, hr * 1.15, '#a8322a', Math.max(0.8, H * 0.01));
    poly(c, [x - H * 0.07, y + hr * 0.5, x + H * 0.07, y + hr * 0.5, x + H * 0.09, y + H * 0.24, x - H * 0.1, y + H * 0.24], '#d4502a');
    circ(c, x, y, hr * 0.65, '#f0d8b8');
    ell(c, cx - H * 0.02, y + H * 0.2, H * 0.1, H * 0.035, '#f0d8b8', -0.3);
  } else if (o.book) {
    rect(c, cx + H * 0.04, hy + H * 0.26, H * 0.12, H * 0.15, '#a8322a'); rect(c, cx + H * 0.06, hy + H * 0.28, H * 0.08, H * 0.11, '#e8c048');
    ell(c, cx - H * 0.08, hy + H * 0.26, H * 0.035, H * 0.07, '#f0d8b8');
  } else {
    ell(c, cx - H * 0.07, hy + H * 0.28, H * 0.035, H * 0.07, '#f0d8b8', 0.2); ell(c, cx + H * 0.07, hy + H * 0.28, H * 0.035, H * 0.07, '#f0d8b8', -0.2);
  }
}
const MED_ROBE = ['#274a9a', '#a8322a', '#2f6a4a', '#5a2a6a', '#1f3f7a'];
function medIcon(p: P) {
  const { c, w, h } = p;
  goldGround(p);
  const frame = pk(p, ['#7a1f1c', '#27356a', '#3a2414']);
  // pointed arch surround
  c.save(); c.fillStyle = frame; c.beginPath(); c.rect(0, 0, w, h);
  const ax = w * 0.1, aw = w * 0.8, ay = h * 0.14;
  c.moveTo(ax, h * 0.95); c.lineTo(ax + aw, h * 0.95); c.lineTo(ax + aw, ay + aw / 2);
  c.quadraticCurveTo(ax + aw * 0.95, ay + aw * 0.05, ax + aw / 2, ay - aw * 0.12);
  c.quadraticCurveTo(ax + aw * 0.05, ay + aw * 0.05, ax, ay + aw / 2); c.closePath();
  c.fill('evenodd'); c.restore();
  c.strokeStyle = '#f2d67a'; c.lineWidth = Math.max(1.2, p.u * 0.02); archPath(c, ax, ay, aw, h * 0.95 - ay, true); c.stroke();
  for (const x of [w * 0.05, w * 0.95]) for (let i = 0; i < 5; i++) circ(c, x, h * (0.3 + i * 0.14), p.u * 0.014, '#f2d67a');
  const madonna = /madonna|virgin|child|nativity/i.test(p.name) || p.r() < 0.45;
  const robe = pk(p, MED_ROBE);
  saint(p, w * 0.5, h * 0.95, h * 0.74, { robe: madonna ? '#a8322a' : pk(p, MED_ROBE.filter(x => x !== robe)), mantle: madonna ? '#274a9a' : robe, child: madonna, book: !madonna && p.r() < 0.6, crown: madonna && p.r() < 0.5 });
  if (p.rich) for (const d of [-1, 1]) { // little angels
    const x = w * (0.5 + d * 0.27), y = h * 0.3; poly(c, [x, y, x + d * w * 0.1, y - h * 0.06, x + d * w * 0.06, y + h * 0.04], '#f4f0e0'); circ(c, x, y, p.u * 0.03, '#f0d8b8'); poly(c, [x - w * 0.03, y + h * 0.02, x + w * 0.03, y + h * 0.02, x + w * 0.04, y + h * 0.1, x - w * 0.04, y + h * 0.1], '#d4502a');
  }
}
function medTriptych(p: P) {
  const { c, w, h } = p;
  goldGround(p);
  const frame = pk(p, ['#7a1f1c', '#3a2414', '#27356a']);
  const n = 3, gap = w * 0.035;
  c.save(); c.fillStyle = frame; c.beginPath(); c.rect(0, 0, w, h);
  const panels: number[][] = [];
  for (let i = 0; i < n; i++) {
    const big = i === 1, pw = (w - gap * 4) * (big ? 0.4 : 0.3);
    const x = gap + (i === 0 ? 0 : i === 1 ? (w - gap * 4) * 0.3 + gap : (w - gap * 4) * 0.7 + gap * 2);
    const top = big ? h * 0.1 : h * 0.2;
    panels.push([x, top, pw]);
    c.moveTo(x, h * 0.92); c.lineTo(x + pw, h * 0.92); c.lineTo(x + pw, top + pw / 2);
    c.quadraticCurveTo(x + pw * 0.95, top + pw * 0.05, x + pw / 2, top - pw * 0.12);
    c.quadraticCurveTo(x + pw * 0.05, top + pw * 0.05, x, top + pw / 2); c.closePath();
  }
  c.fill('evenodd'); c.restore();
  panels.forEach(([x, top, pw], i) => {
    c.strokeStyle = '#f2d67a'; c.lineWidth = Math.max(1, p.u * 0.014); archPath(c, x, top, pw, h * 0.92 - top, true); c.stroke();
    const robe = pk(p, MED_ROBE);
    saint(p, x + pw / 2, h * 0.92, (h * 0.92 - top) * 0.92, { robe: i === 1 ? '#a8322a' : pk(p, MED_ROBE), mantle: i === 1 ? '#274a9a' : robe, child: i === 1 && p.r() < 0.6, book: i !== 1 && p.r() < 0.5, crown: i === 1 });
  });
  rect(c, 0, h * 0.92, w, h * 0.08, frame);
  for (let i = 0; i < 9; i++) circ(c, w * (0.06 + i * 0.11), h * 0.96, p.u * 0.016, i % 2 ? '#f2d67a' : '#3a6fc0');
}
function medScene(p: P) {
  // tapestry-like hunting scene: flat millefleur ground, a knight and a castle
  const { c, w, h } = p;
  rect(c, 0, 0, w, h, pk(p, ['#1f3a5a', '#7a1f1c', '#2f4a3a']));
  for (let i = 0; i < 40; i++) { const x = rnd(p, 0, w), y = rnd(p, 0, h); circ(c, x, y, p.u * 0.014, pk(p, ['#f2d67a', '#f4f0e0', '#e88a8a', '#8fc0e0'])); line(c, x, y, x, y + p.u * 0.03, '#4a8a4a', 1); }
  // castle
  const kx = w * 0.72, ky = h * 0.5;
  rect(c, kx - w * 0.12, ky - h * 0.2, w * 0.24, h * 0.2, '#e8dcc0'); rect(c, kx - w * 0.16, ky - h * 0.3, w * 0.07, h * 0.3, '#d9cdb0'); rect(c, kx + w * 0.09, ky - h * 0.3, w * 0.07, h * 0.3, '#d9cdb0');
  poly(c, [kx - w * 0.17, ky - h * 0.3, kx - w * 0.125, ky - h * 0.4, kx - w * 0.08, ky - h * 0.3], '#a8322a'); poly(c, [kx + w * 0.08, ky - h * 0.3, kx + w * 0.125, ky - h * 0.4, kx + w * 0.17, ky - h * 0.3], '#a8322a');
  c.fillStyle = '#3a2414'; archPath(c, kx - w * 0.03, ky - h * 0.1, w * 0.06, h * 0.1); c.fill();
  // horse + rider
  const hx = w * 0.32, hy = h * 0.72, s = p.u * 0.3;
  ell(c, hx, hy - s * 0.5, s * 0.5, s * 0.22, '#f4f0e0');
  for (const k of [-0.36, -0.2, 0.2, 0.36]) rect(c, hx + k * s - s * 0.035, hy - s * 0.4, s * 0.07, s * 0.42, '#f4f0e0');
  poly(c, [hx + s * 0.3, hy - s * 0.6, hx + s * 0.55, hy - s * 1.0, hx + s * 0.72, hy - s * 0.85, hx + s * 0.5, hy - s * 0.45], '#f4f0e0');
  poly(c, [hx - s * 0.3, hy - s * 0.66, hx + s * 0.25, hy - s * 0.66, hx + s * 0.3, hy - s * 0.3, hx - s * 0.36, hy - s * 0.3], '#a8322a');
  robedFigure(p, hx - s * 0.02, hy - s * 0.5, s * 0.7, { robe: '#3a6fc0', skin: '#f0d8b8', hair: '#8fa0b0' });
  line(c, hx + s * 0.1, hy - s * 0.7, hx + s * 0.4, hy - s * 1.5, '#e8dcc0', Math.max(1, s * 0.03), 'butt');
  poly(c, [hx + s * 0.4, hy - s * 1.5, hx + s * 0.75, hy - s * 1.4, hx + s * 0.4, hy - s * 1.25], '#f2d67a');
  // border
  c.strokeStyle = '#f2d67a'; c.lineWidth = Math.max(2, p.u * 0.035); c.strokeRect(0, 0, w, h);
  c.strokeStyle = '#3a2414'; c.lineWidth = 1; c.strokeRect(p.u * 0.035, p.u * 0.035, w - p.u * 0.07, h - p.u * 0.07);
}

/* ============================================================
   ISLAMIC
   ============================================================ */
const ISL = { cobalt: '#1f3f9a', turq: '#2ab0b0', gold: '#e2b23a', white: '#f4f0e0', navy: '#141f4a', red: '#a8322a', green: '#2f7a5a' };
function islBorder(p: P, m: number, bg: string, fg: string) {
  const { c, w, h } = p;
  rect(c, 0, 0, w, m, bg); rect(c, 0, h - m, w, m, bg); rect(c, 0, 0, m, h, bg); rect(c, w - m, 0, m, h, bg);
  const st = m * 1.1;
  for (let x = m + st / 2; x < w - m; x += st) for (const y of [m / 2, h - m / 2]) poly(c, [x - m * 0.3, y, x, y - m * 0.3, x + m * 0.3, y, x, y + m * 0.3], fg);
  for (let y = m + st / 2; y < h - m; y += st) for (const x of [m / 2, w - m / 2]) poly(c, [x - m * 0.3, y, x, y - m * 0.3, x + m * 0.3, y, x, y + m * 0.3], fg);
  c.strokeStyle = fg; c.lineWidth = 1; c.strokeRect(m, m, w - m * 2, h - m * 2);
  for (const [x, y] of [[m / 2, m / 2], [w - m / 2, m / 2], [m / 2, h - m / 2], [w - m / 2, h - m / 2]]) circ(c, x, y, m * 0.28, ISL.white);
}
function star8(c: Ctx, x: number, y: number, r0: number, col: string, stroke?: string) {
  poly(c, starPts(x, y, r0, r0 * 0.74, 8, 0), col, stroke, 1);
}
function islStars(p: P) {
  const { c, w, h } = p;
  const pal = pk(p, [[ISL.cobalt, ISL.turq, ISL.gold], [ISL.turq, ISL.cobalt, ISL.white], [ISL.navy, ISL.gold, ISL.turq], [ISL.white, ISL.cobalt, ISL.turq]]);
  rect(c, 0, 0, w, h, pal[0]);
  const m = p.u * 0.09, n = ri(p, 3, 4), cell = (Math.min(w, h) - m * 2) / n;
  c.save(); c.beginPath(); c.rect(m, m, w - m * 2, h - m * 2); c.clip();
  const ox = m + ((w - m * 2) % cell) / 2 - cell, oy = m + ((h - m * 2) % cell) / 2 - cell;
  for (let j = 0; j * cell < h + cell; j++) for (let i = 0; i * cell < w + cell; i++) {
    const x = ox + i * cell + cell / 2, y = oy + j * cell + cell / 2;
    // cross between four stars
    const cx = x + cell / 2, cy = y + cell / 2, a = cell * 0.2;
    poly(c, [cx - a, cy - cell * 0.42, cx + a, cy - cell * 0.42, cx + a, cy - a, cx + cell * 0.42, cy - a, cx + cell * 0.42, cy + a, cx + a, cy + a, cx + a, cy + cell * 0.42, cx - a, cy + cell * 0.42, cx - a, cy + a, cx - cell * 0.42, cy + a, cx - cell * 0.42, cy - a, cx - a, cy - a], pal[2]);
    star8(c, x, y, cell * 0.46, pal[1], ISL.white);
    star8(c, x, y, cell * 0.24, (i + j) % 2 ? pal[0] : ISL.gold);
    circ(c, x, y, cell * 0.07, ISL.white);
  }
  c.restore();
  islBorder(p, m, pal[0] === ISL.white ? ISL.cobalt : ISL.navy, ISL.gold);
}
function islHex(p: P) {
  const { c, w, h } = p;
  const pal = pk(p, [[ISL.turq, ISL.cobalt, ISL.white], [ISL.cobalt, ISL.gold, ISL.turq], [ISL.white, ISL.turq, ISL.cobalt], [ISL.green, ISL.gold, ISL.white]]);
  rect(c, 0, 0, w, h, pal[0]);
  const m = p.u * 0.09, s = (Math.min(w, h) - m * 2) / ri(p, 3, 4) / 1.5;
  c.save(); c.beginPath(); c.rect(m, m, w - m * 2, h - m * 2); c.clip();
  const dy = s * Math.sqrt(3) / 2 * 2;
  let row = 0;
  for (let y = m; y < h + dy; y += dy / 2, row++) {
    for (let x = m + (row % 2 ? s * 1.5 : 0); x < w + s * 3; x += s * 3) {
      // six-point star = two triangles
      poly(c, starPts(x, y, s * 0.98, s * 0.98, 3, -Math.PI / 2).filter((_, i) => i % 4 < 2), pal[1]);
      poly(c, starPts(x, y, s * 0.98, s * 0.98, 3, Math.PI / 2).filter((_, i) => i % 4 < 2), pal[1]);
      poly(c, starPts(x, y, s * 0.5, s * 0.5, 3, 0), pal[2], pal[0], 1);
      circ(c, x, y, s * 0.16, ISL.gold);
    }
  }
  c.restore();
  islBorder(p, m, ISL.navy, pal[0] === ISL.white ? ISL.turq : ISL.white);
}
function arabesque(p: P, x0: number, y0: number, x1: number, y1: number, col: string, n: number) {
  const { c } = p;
  for (let i = 0; i < n; i++) {
    const x = rnd(p, x0, x1), y = rnd(p, y0, y1), s = p.u * rnd(p, 0.04, 0.07), d = p.r() < 0.5 ? 1 : -1;
    c.strokeStyle = col; c.lineWidth = Math.max(1, p.u * 0.012); c.lineCap = 'round';
    c.beginPath(); c.arc(x, y, s, 0, Math.PI * 1.5 * d, d < 0); c.stroke();
    circ(c, x + s, y, s * 0.3, col);
  }
}
function islMihrab(p: P) {
  const { c, w, h } = p;
  const field = pk(p, [ISL.cobalt, ISL.navy, ISL.turq]), niche = pk(p, [ISL.white, '#f0e2b8', ISL.turq === field ? ISL.navy : ISL.turq]);
  rect(c, 0, 0, w, h, field);
  const m = p.u * 0.09;
  arabesque(p, m, m, w - m, h - m, ISL.gold, 16);
  // calligraphy frieze
  rect(c, m, m, w - m * 2, h * 0.11, ISL.navy);
  for (let i = 0; i < 7; i++) { const x = m + (w - m * 2) * ((i + 0.5) / 7); curve(c, [x - w * 0.05, m + h * 0.08, x - w * 0.02, m + h * 0.02, x + w * 0.02, m + h * 0.1, x + w * 0.05, m + h * 0.04], ISL.white, Math.max(1.2, p.u * 0.018)); circ(c, x, m + h * 0.03, p.u * 0.01, ISL.gold); }
  // ogee niche
  const ax = w * 0.22, aw = w * 0.56, ay = h * 0.3, ah = h - m - ay;
  c.fillStyle = niche; c.beginPath(); c.moveTo(ax, ay + ah); c.lineTo(ax, ay + aw * 0.35);
  c.bezierCurveTo(ax, ay - aw * 0.05, ax + aw * 0.42, ay + aw * 0.08, ax + aw / 2, ay - aw * 0.22);
  c.bezierCurveTo(ax + aw * 0.58, ay + aw * 0.08, ax + aw, ay - aw * 0.05, ax + aw, ay + aw * 0.35);
  c.lineTo(ax + aw, ay + ah); c.closePath(); c.fill(); c.strokeStyle = ISL.gold; c.lineWidth = Math.max(1.5, p.u * 0.025); c.stroke();
  // hanging lamp
  const lx = w * 0.5, ly = ay + aw * 0.42;
  line(c, lx, ay + aw * 0.02, lx, ly - p.u * 0.07, ISL.gold, 1, 'butt');
  poly(c, [lx - p.u * 0.03, ly - p.u * 0.07, lx + p.u * 0.03, ly - p.u * 0.07, lx + p.u * 0.065, ly, lx + p.u * 0.03, ly + p.u * 0.06, lx - p.u * 0.03, ly + p.u * 0.06, lx - p.u * 0.065, ly], ISL.gold);
  rect(c, lx - p.u * 0.05, ly - p.u * 0.012, p.u * 0.1, p.u * 0.024, ISL.red);
  // vase of flowers or cypress
  const by = ay + ah;
  if (p.r() < 0.5) {
    cypress(c, lx, by, ah * 0.46, ISL.green);
    for (const d of [-1, 1]) { circ(c, lx + d * aw * 0.28, by - ah * 0.14, p.u * 0.035, ISL.red); line(c, lx + d * aw * 0.28, by, lx + d * aw * 0.28, by - ah * 0.12, ISL.green, 1.2); }
  } else {
    poly(c, [lx - aw * 0.1, by, lx - aw * 0.14, by - ah * 0.12, lx - aw * 0.05, by - ah * 0.2, lx + aw * 0.05, by - ah * 0.2, lx + aw * 0.14, by - ah * 0.12, lx + aw * 0.1, by], ISL.cobalt === niche ? ISL.gold : ISL.cobalt);
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * 0.42, L = ah * rnd(p, 0.2, 0.3); const x = lx + Math.cos(a) * L, y = by - ah * 0.2 + Math.sin(a) * L; line(c, lx, by - ah * 0.2, x, y, ISL.green, 1.2); circ(c, x, y, p.u * 0.03, pk(p, [ISL.red, ISL.gold, '#e87a9a'])); }
  }
  islBorder(p, m, ISL.navy, ISL.gold);
}
function islMiniature(p: P) {
  const { c, w, h } = p;
  const m = p.u * 0.09;
  rect(c, 0, 0, w, h, '#f0e2b8');
  // gold sky, pastel rocks
  rect(c, m, m, w - m * 2, h * 0.36, ISL.gold);
  for (let i = 0; i < 6; i++) circ(c, w * rnd(p, 0.1, 0.9), h * rnd(p, 0.38, 0.5), p.u * rnd(p, 0.1, 0.18), pk(p, ['#c8a8d0', '#f0b8a0', '#a8c8d8', '#d8c8e8']));
  rect(c, m, h * 0.5, w - m * 2, h * 0.5 - m, '#8fc09a');
  for (let i = 0; i < 16; i++) { const x = w * rnd(p, 0.12, 0.88), y = h * rnd(p, 0.54, 0.9); circ(c, x, y, p.u * 0.012, pk(p, [ISL.red, ISL.white, ISL.gold])); }
  cypress(c, w * rnd(p, 0.16, 0.26), h * 0.56, h * 0.3, ISL.green);
  // tiled pavilion
  const px = w * rnd(p, 0.56, 0.68), py = h * 0.6;
  rect(c, px - w * 0.14, py - h * 0.26, w * 0.28, h * 0.26, ISL.turq);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) if ((i + j) % 2) rect(c, px - w * 0.14 + i * w * 0.07, py - h * 0.26 + j * h * 0.087, w * 0.07, h * 0.087, ISL.cobalt);
  c.fillStyle = ISL.navy; archPath(c, px - w * 0.05, py - h * 0.16, w * 0.1, h * 0.16, true); c.fill();
  ell(c, px, py - h * 0.26, w * 0.1, h * 0.1, ISL.cobalt, 0, Math.PI, TAU); line(c, px, py - h * 0.36, px, py - h * 0.41, ISL.gold, 1.2, 'butt');
  // carpet with seated figures
  poly(c, [w * 0.2, h * 0.72, w * 0.62, h * 0.72, w * 0.7, h * 0.88, w * 0.14, h * 0.88], ISL.red);
  poly(c, [w * 0.24, h * 0.745, w * 0.6, h * 0.745, w * 0.65, h * 0.86, w * 0.19, h * 0.86], '#c9503a');
  for (let i = 0; i < 2; i++) {
    const fx = w * (0.3 + i * 0.22), fy = h * 0.8, s = h * 0.17;
    ell(c, fx, fy, s * 0.42, s * 0.24, pk(p, [ISL.cobalt, ISL.gold, '#e87a2a', ISL.green]));
    poly(c, [fx - s * 0.22, fy, fx + s * 0.22, fy, fx + s * 0.16, fy - s * 0.55, fx - s * 0.16, fy - s * 0.55], pk(p, [ISL.cobalt, '#e87a2a', ISL.green, '#7a3a8a']));
    circ(c, fx, fy - s * 0.68, s * 0.14, '#f0d8b8'); ell(c, fx, fy - s * 0.8, s * 0.2, s * 0.13, ISL.white);
  }
  islBorder(p, m, ISL.cobalt, ISL.gold);
}

/* ============================================================
   PRE-COLUMBIAN
   ============================================================ */
const PC = { terra: '#b5532e', ochre: '#d9a441', jade: '#3f8f6f', cream: '#ecdcb8', dark: '#2c1e1a', red: '#8f2f20', turq: '#3fb0a8' };
function fretUnit(c: Ctx, x: number, y: number, s: number, col: string, flip: boolean) {
  // stepped pyramid + hooked spiral, on a 6x6 grid
  const u = s / 6;
  c.save(); c.translate(x, y);
  if (flip) { c.translate(s, s); c.scale(-1, -1); }
  c.fillStyle = col;
  c.fillRect(0, u * 5, u * 6, u); c.fillRect(0, u * 4, u * 3, u); c.fillRect(0, u * 3, u * 2, u); c.fillRect(0, u * 2, u, u);
  c.fillRect(u * 4, u * 1, u, u * 4); c.fillRect(u * 2, u * 1, u * 3, u); c.fillRect(u * 2, u * 1, u, u * 2);
  c.restore();
}
function preFret(p: P) {
  const { c, w, h } = p;
  const cols = [PC.terra, PC.ochre, PC.jade, PC.cream, PC.dark, PC.red];
  const rows = ri(p, 3, 4), rh = h / rows;
  for (let j = 0; j < rows; j++) {
    const bg = cols[(j * 2 + ri(p, 0, 1)) % cols.length];
    let fg = pk(p, cols); if (fg === bg) fg = bg === PC.cream ? PC.dark : PC.cream;
    rect(c, 0, j * rh, w, rh, bg);
    const s = rh * 0.8, n = Math.ceil(w / s) + 1;
    for (let i = 0; i < n; i++) fretUnit(c, i * s, j * rh + rh * 0.1, s * 0.94, fg, (i + j) % 2 === 1);
    rect(c, 0, j * rh, w, Math.max(1.5, rh * 0.06), PC.dark);
  }
  rect(c, 0, h - Math.max(1.5, rh * 0.06), w, rh, PC.dark);
}
function preSun(p: P) {
  const { c, w, h } = p;
  const bg = pk(p, [PC.terra, PC.dark, PC.jade, PC.red]);
  rect(c, 0, 0, w, h, bg);
  const cx = w / 2, cy = h / 2, R = p.u * 0.47;
  // corner step motifs
  for (const [x, y, f] of [[0, 0, false], [w - p.u * 0.22, h - p.u * 0.22, true]] as const) fretUnit(c, x + p.u * 0.02, y + p.u * 0.02, p.u * 0.18, PC.ochre, f);
  poly(c, starPts(cx, cy, R, R * 0.74, 8, Math.PI / 8), PC.ochre, PC.dark, 1.2);
  circ(c, cx, cy, R * 0.8, PC.dark); circ(c, cx, cy, R * 0.76, PC.cream);
  const n = 16;
  for (let i = 0; i < n; i++) { // glyph ring
    const a = (i / n) * TAU;
    c.save(); c.translate(cx + Math.cos(a) * R * 0.63, cy + Math.sin(a) * R * 0.63); c.rotate(a);
    rect(c, -R * 0.08, -R * 0.07, R * 0.16, R * 0.14, [PC.terra, PC.jade, PC.red, PC.turq][i % 4]);
    rect(c, -R * 0.03, -R * 0.025, R * 0.06, R * 0.05, PC.cream);
    c.restore();
  }
  circ(c, cx, cy, R * 0.5, PC.dark); circ(c, cx, cy, R * 0.46, PC.ochre);
  // face
  const s = R * 0.46;
  rect(c, cx - s * 0.62, cy - s * 0.36, s * 0.42, s * 0.24, PC.cream); rect(c, cx + s * 0.2, cy - s * 0.36, s * 0.42, s * 0.24, PC.cream);
  rect(c, cx - s * 0.48, cy - s * 0.3, s * 0.16, s * 0.14, PC.dark); rect(c, cx + s * 0.32, cy - s * 0.3, s * 0.16, s * 0.14, PC.dark);
  rect(c, cx - s * 0.12, cy - s * 0.3, s * 0.24, s * 0.4, PC.terra);
  rect(c, cx - s * 0.46, cy + s * 0.22, s * 0.92, s * 0.34, PC.dark);
  for (let i = 0; i < 4; i++) rect(c, cx - s * 0.4 + i * s * 0.21, cy + s * 0.26, s * 0.16, s * 0.12, PC.cream);
  poly(c, [cx - s * 0.14, cy + s * 0.4, cx + s * 0.14, cy + s * 0.4, cx + s * 0.1, cy + s * 0.74, cx - s * 0.1, cy + s * 0.74], PC.red);
  for (const d of [-1, 1]) { circ(c, cx + d * s * 0.92, cy + s * 0.05, s * 0.16, PC.jade); circ(c, cx + d * s * 0.92, cy + s * 0.05, s * 0.06, PC.dark); }
}
function mayaGlyph(p: P, x: number, y: number, s: number) {
  const { c } = p;
  c.fillStyle = PC.dark; c.beginPath(); c.roundRect(x, y, s, s, s * 0.25); c.fill();
  c.fillStyle = pk(p, [PC.cream, PC.ochre, PC.turq]); c.beginPath(); c.roundRect(x + s * 0.12, y + s * 0.12, s * 0.76, s * 0.76, s * 0.18); c.fill();
  const k = ri(p, 0, 2);
  if (k === 0) { circ(c, x + s * 0.38, y + s * 0.42, s * 0.14, PC.dark); rect(c, x + s * 0.55, y + s * 0.25, s * 0.12, s * 0.5, PC.dark); }
  else if (k === 1) { rect(c, x + s * 0.25, y + s * 0.3, s * 0.5, s * 0.1, PC.dark); rect(c, x + s * 0.25, y + s * 0.5, s * 0.5, s * 0.1, PC.dark); circ(c, x + s * 0.5, y + s * 0.72, s * 0.06, PC.dark); }
  else { ring(c, x + s * 0.5, y + s * 0.5, s * 0.2, PC.dark, Math.max(1, s * 0.1)); circ(c, x + s * 0.5, y + s * 0.5, s * 0.07, PC.red); }
}
function preCodex(p: P) {
  const { c, w, h } = p;
  rect(c, 0, 0, w, h, pk(p, ['#e8d4a8', '#ecdcb8', '#e0c898']));
  c.strokeStyle = PC.red; c.lineWidth = Math.max(2, p.u * 0.03); c.strokeRect(p.u * 0.03, p.u * 0.03, w - p.u * 0.06, h - p.u * 0.06);
  const d = p.r() < 0.5 ? 1 : -1;
  const cx = w * (0.5 - d * 0.1), base = h * 0.88, H = h * 0.62;
  rect(c, p.u * 0.06, base, w - p.u * 0.12, Math.max(1.5, h * 0.015), PC.dark);
  // feather headdress
  const hx = cx + d * H * 0.04, hy = base - H * 0.82;
  const fc = [PC.jade, PC.turq, PC.ochre, PC.red, PC.jade, PC.turq];
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 - d * (0.1 + i * 0.3), L = H * rnd(p, 0.3, 0.42);
    c.save(); c.translate(hx - d * H * 0.05, hy - H * 0.08); c.rotate(a);
    poly(c, [0, -H * 0.035, L, -H * 0.05, L * 1.08, 0, L, H * 0.05, 0, H * 0.035], fc[i], PC.dark, 1);
    c.restore();
  }
  // body: blocky, jaguar kilt
  const skin = '#b5653a';
  for (const k of [-1, 1]) { rect(c, cx + k * H * 0.08 - H * 0.045, base - H * 0.3, H * 0.09, H * 0.3, skin); rect(c, cx + k * H * 0.08 - H * 0.045 + (d > 0 ? 0 : -H * 0.05), base - H * 0.04, H * 0.14, H * 0.04, PC.dark); rect(c, cx + k * H * 0.08 - H * 0.05, base - H * 0.14, H * 0.1, H * 0.04, PC.turq); }
  rect(c, cx - H * 0.16, base - H * 0.44, H * 0.32, H * 0.16, PC.ochre);
  for (let i = 0; i < 5; i++) circ(c, cx - H * 0.12 + i * H * 0.06, base - H * (0.4 - (i % 2) * 0.06), H * 0.016, PC.dark);
  poly(c, [cx - H * 0.03, base - H * 0.3, cx + H * 0.03, base - H * 0.3, cx + H * 0.05, base - H * 0.14, cx - H * 0.05, base - H * 0.14], PC.red);
  rect(c, cx - H * 0.15, base - H * 0.66, H * 0.3, H * 0.23, skin);
  rect(c, cx - H * 0.17, base - H * 0.68, H * 0.34, H * 0.07, PC.jade);
  for (let i = 0; i < 4; i++) circ(c, cx - H * 0.12 + i * H * 0.08, base - H * 0.6, H * 0.022, PC.turq);
  // arms
  line(c, cx + d * H * 0.13, base - H * 0.62, cx + d * H * 0.34, base - H * 0.52, skin, Math.max(1.5, H * 0.06));
  line(c, cx - d * H * 0.13, base - H * 0.62, cx - d * H * 0.2, base - H * 0.42, skin, Math.max(1.5, H * 0.06));
  line(c, cx + d * H * 0.36, base, cx + d * H * 0.36, base - H * 0.9, PC.dark, Math.max(1.5, H * 0.03), 'butt');
  circ(c, cx + d * H * 0.36, base - H * 0.9, H * 0.05, PC.red);
  // big-nosed head
  rect(c, hx - H * 0.09, hy - H * 0.08, H * 0.19, H * 0.2, skin);
  poly(c, [hx + d * H * 0.08, hy - H * 0.06, hx + d * H * 0.2, hy + H * 0.04, hx + d * H * 0.08, hy + H * 0.06], skin);
  rect(c, hx - H * 0.11, hy - H * 0.12, H * 0.23, H * 0.06, PC.red);
  circ(c, hx - d * H * 0.07, hy + H * 0.03, H * 0.045, PC.jade); circ(c, hx - d * H * 0.07, hy + H * 0.03, H * 0.018, PC.dark);
  rect(c, hx + d * H * 0.03 - H * 0.02, hy - H * 0.04, H * 0.05, H * 0.03, PC.dark);
  // glyph column + bar-and-dot numerals
  const gx = d > 0 ? w * 0.74 : w * 0.1, gs = p.u * 0.15;
  for (let i = 0; i < (h > w ? 4 : 3); i++) mayaGlyph(p, gx, h * 0.12 + i * gs * 1.12, gs);
  const nx = d > 0 ? w * 0.1 : w * 0.72;
  for (let i = 0; i < 2; i++) rect(c, nx, h * 0.14 + i * p.u * 0.05, p.u * 0.18, p.u * 0.03, PC.dark);
  for (let i = 0; i < 3; i++) circ(c, nx + p.u * 0.03 + i * p.u * 0.06, h * 0.1, p.u * 0.018, PC.dark);
}
function preTextile(p: P) {
  const lw = p.w >= p.h ? 24 : 18, lh = Math.round(lw * (p.h / p.w));
  const seed = Math.floor(p.r() * 1e9);
  pixelate(p, lw, lh, 'rgba(40,25,15,0.25)', (c2, w2, h2) => {
    const r2 = mulberry32(seed);
    const cols = [PC.terra, PC.ochre, PC.jade, PC.cream, PC.red, PC.turq];
    // llama / bird sprites, 6x6
    const sprites = [
      ['..#..#', '..####', '...##.', '.####.', '.####.', '.#..#.'],
      ['.##...', '####..', '.#####', '.####.', '..##..', '..#.#.'],
      ['#....#', '##..##', '.####.', '.####.', '##..##', '#....#'],
    ];
    const sp = sprites[Math.floor(r2() * sprites.length)];
    for (let j = 0; j * 6 < h2; j++) {
      const bg = cols[(j + Math.floor(r2() * 2)) % cols.length];
      c2.fillStyle = bg; c2.fillRect(0, j * 6, w2, 6);
      for (let i = 0; i * 6 < w2; i++) {
        let fg = cols[Math.floor(r2() * cols.length)]; if (fg === bg) fg = PC.dark;
        c2.fillStyle = fg;
        for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) if (sp[y][(i + j) % 2 ? 5 - x : x] === '#') c2.fillRect(i * 6 + x, j * 6 + y, 1, 1);
      }
    }
    // zig-zag selvedge
    for (let x = 0; x < w2; x++) { c2.fillStyle = x % 2 ? PC.dark : PC.cream; c2.fillRect(x, 0, 1, 1); c2.fillRect(x, h2 - 1, 1, 1); }
  });
}

/* ============================================================
   VARIANT TABLE
   ============================================================ */
const VARIANTS: Record<StyleId, Variant[]> = {
  renaissance: [
    { re: /supper|school|athens|procession|wedding|feast|adoration|battle/i, asp: ['w', 'l'], draw: renGroup, seeded: false },
    { re: /birth of venus|primavera|venus|spring/i, asp: ['l'], draw: renShell, seeded: false },
    { re: /annunciation|madonna|virgin|tempest|devotional|creation/i, asp: ['p', 's'], draw: renArch },
    { re: /portrait|lady|mona|man\b|ermine|girl/i, asp: ['p'], draw: renPortrait },
    { asp: ['p'], draw: renPortrait },
    { asp: ['l'], draw: renGroup },
  ],
  baroque: [
    { re: /still life|vanitas|lobster|fruit|flowers|banquet/i, asp: ['l', 's'], draw: baroqueStill },
    { re: /watch|meninas|calling|concert|judith|company|supper|skaters/i, asp: ['l'], draw: baroqueGroup },
    { re: /portrait|girl|self|milkmaid|merchant/i, asp: ['p'], draw: baroqueFigure },
    { asp: ['p'], draw: baroqueFigure },
  ],
  romanticism: [
    { re: /sea of fog|wanderer|mountain|alps|peak/i, asp: ['p'], draw: romWanderer },
    { re: /raft|ship|sea\b|coast|storm clouds|steam|wave/i, asp: ['l'], draw: romSea },
    { re: /abbey|moon|ruin|nightmare|night|grave/i, asp: ['p', 'l'], draw: romRuin },
    { re: /hay wain|valley|pastoral|cornfield|river|meadow/i, asp: ['l'], draw: romPastoral },
    { re: /liberty|revolution|barricade|people/i, asp: ['l', 's'], draw: romLiberty, seeded: false },
  ],
  impressionism: [
    { re: /lil(y|ies)|pond|lotus/i, asp: ['s', 'l'], draw: impLilies },
    { re: /haystack|harvest|wheat|field/i, asp: ['l'], draw: impHaystacks },
    { re: /sunrise|impression|harbou?r|sunset|boating/i, asp: ['l'], draw: impSunrise },
    { re: /poplar|riverbank|river|spring|trees/i, asp: ['p'], draw: impPoplars },
    { re: /parasol|garden|woman|luncheon|ballet|bal du|dancer/i, asp: ['p'], draw: impGarden },
    { re: /caf[eé]|boulevard|dusk|evening|street|terrace/i, asp: ['p', 's'], draw: impStreet },
  ],
  modernism: [
    { re: /starry|night|stars/i, asp: ['l'], draw: modStarry },
    { re: /guernica|demoiselles|weeping|cubist|woman|portrait|head|figure/i, asp: ['p', 'l'], draw: modCubist },
    { re: /composition (with|in) (red|blue|yellow)|grid|broadway|de stijl/i, asp: ['s'], draw: modMondrian },
    { re: /composition|improvisation|circles|suprematist|abstract/i, asp: ['l', 's'], draw: modKandinsky },
    { re: /sunflower|flowers|vase|irises/i, asp: ['p'], draw: modSunflowers },
    { re: /memory|dream|persistence|clock|surreal|elephants|son of man/i, asp: ['l'], draw: modSurreal },
    { re: /dance|cut-?out|snail|joy|harmony/i, asp: ['s', 'l'], draw: modCutouts },
  ],
  contemporary: [
    { re: /field|rothko|no\.|orange|maroon|untitled \(/i, asp: ['p'], draw: conField },
    { re: /drip|action|autumn|lavender|number|splatter/i, asp: ['l', 's'], draw: conDrips },
    { re: /gesture|brush|ink|black on|sweep/i, asp: ['l', 's'], draw: conGesture },
    { re: /slash|cut|concetto|monochrome|blue\b|void/i, asp: ['p', 's'], draw: conSlash },
    { re: /stripe|target|square|homage|op\b|hard-?edge|flag/i, asp: ['s'], draw: conStripes },
    { re: /graffiti|street|crown|skull|scrawl|tag/i, asp: ['s', 'p'], draw: conScrawl },
  ],
  popculture: [
    { re: /diptych|marilyn|soup|cans|repeat|multiple|flowers|banana/i, asp: ['s'], draw: popGrid },
    { re: /whaam|pow|bang|explosion|burst|comic strip/i, asp: ['s', 'l'], draw: popBurst },
    { re: /girl|drowning|kiss|crying|panel|comic/i, asp: ['p', 's'], draw: popComicFace },
    { re: /poster|film|movie|sci-fi|concert|album|cover/i, asp: ['p'], draw: popPoster },
  ],
  asian: [
    { re: /wave|kanagawa|sea|ocean/i, asp: ['l'], draw: asiaWave },
    { re: /river|qingming|scroll|journey/i, asp: ['w'], draw: asiaInk, seeded: false },
    { re: /mountain|mist|landscape|ink|pavilion/i, asp: ['t', 'p'], draw: asiaInk },
    { re: /screen|crane|pine|gold/i, asp: ['w', 'l'], draw: asiaScreen },
    { re: /actor|woodblock|courtesan|beauty|portrait|kabuki/i, asp: ['p'], draw: asiaActor },
    { re: /bamboo|blossom|plum|cherry|branch|sun|bird/i, asp: ['p', 's', 't'], draw: asiaBranch },
  ],
  egyptian: [
    { re: /dead|weigh|judg|heart|scales/i, asp: ['l'], draw: egyScales },
    { re: /procession|bearers|banquet|hunt|tomb|geese|registers/i, asp: ['l', 's'], draw: egyRegisters },
    { re: /god|pharaoh|osiris|horus|queen|portrait|throne/i, asp: ['p', 's'], draw: egyGod },
    { asp: ['p', 'l'], draw: egyRegisters },
  ],
  classical: [
    { re: /mosaic|sea|fish|floor/i, asp: ['s', 'l'], draw: claMosaic },
    { re: /vase|figure|warrior|athlete|dancer|hero|amphora/i, asp: ['l', 's'], draw: claVase },
    { re: /villa|fresco|pompei|garden|wall|panel|mysteries/i, asp: ['p', 's'], draw: claFresco },
    { re: /portrait|poet|sappho|emperor|laurel|fayum|woman|man\b/i, asp: ['s', 'p'], draw: claLaurel },
  ],
  medieval: [
    { re: /triptych|altarpiece|wing|polyptych|maest/i, asp: ['l', 's'], draw: medTriptych },
    { re: /hunt|unicorn|knight|tapestry|battle|castle|garden|months/i, asp: ['l', 's'], draw: medScene },
    { re: /madonna|virgin|icon|saint|christ|panel|nativity/i, asp: ['p', 't'], draw: medIcon },
    { asp: ['p'], draw: medIcon },
  ],
  islamic: [
    { re: /star|tile|geometric|zellij/i, asp: ['s', 'p'], draw: islStars },
    { re: /hex|lattice|girih|pattern/i, asp: ['s'], draw: islHex },
    { re: /mihrab|prayer|niche|arch|calligraph|lamp/i, asp: ['p', 't'], draw: islMihrab },
    { re: /miniature|court|garden|prince|shahnama|feast|hunt|lovers|portrait/i, asp: ['p'], draw: islMiniature },
  ],
  precolumbian: [
    { re: /fret|step|geometric|frieze|band/i, asp: ['l', 's'], draw: preFret },
    { re: /sun|calendar|face|deity|mask|stone/i, asp: ['s'], draw: preSun },
    { re: /codex|mural|lord|ruler|warrior|scribe|procession|figure/i, asp: ['p', 'l'], draw: preCodex },
    { re: /textile|woven|mantle|tunic|llama|bird/i, asp: ['s', 'l'], draw: preTextile },
  ],
};

/* ============================================================
   AGEING — commons look humbler
   ============================================================ */
function desaturate(c: Ctx, w: number, h: number, amount: number) {
  c.save(); c.globalCompositeOperation = 'saturation'; c.globalAlpha = amount;
  c.fillStyle = '#808080'; c.fillRect(0, 0, w, h); c.restore();
}
function ageCommon(p: P) {
  const { c, w, h } = p;
  const n = p.name;
  if (/sketch|study/i.test(n)) {
    // sepia drawing on paper
    desaturate(c, w, h, 1);
    c.save(); c.globalCompositeOperation = 'multiply'; c.fillStyle = '#e8d2a4'; c.fillRect(0, 0, w, h); c.restore();
    rect(c, 0, 0, w, h, 'rgba(236,222,190,0.5)');
    c.save(); c.globalAlpha = 0.25;
    for (let i = -h; i < w; i += Math.max(3, p.u * 0.05)) line(c, i, 0, i + h, h, '#6a4a2a', 0.8, 'butt');
    c.restore();
    c.strokeStyle = 'rgba(236,222,190,0.9)'; c.lineWidth = p.u * 0.09; c.strokeRect(0, 0, w, h);
    return;
  }
  desaturate(c, w, h, 0.55);
  rect(c, 0, 0, w, h, 'rgba(214,200,170,0.3)');
  // scuffs and cracks
  for (let i = 0; i < 5; i++) {
    const x = rnd(p, 0, w), y = rnd(p, 0, h);
    curve(c, [x, y, x + rnd(p, -0.2, 0.2) * w, y + rnd(p, 0.05, 0.25) * h, x + rnd(p, -0.25, 0.25) * w, y + rnd(p, 0.2, 0.45) * h], 'rgba(60,45,30,0.3)', 0.8);
  }
  for (let i = 0; i < 8; i++) circ(c, rnd(p, 0, w), rnd(p, 0, h), p.u * rnd(p, 0.01, 0.035), 'rgba(226,214,188,0.55)');
  if (/unfinished/i.test(n)) {
    // bare primed canvas creeping in from one corner
    const bare = '#e6dcc6';
    poly(c, [w, h * rnd(p, 0.45, 0.6), w * rnd(p, 0.78, 0.9), h * rnd(p, 0.62, 0.72), w * rnd(p, 0.6, 0.72), h * rnd(p, 0.74, 0.84), w * rnd(p, 0.45, 0.58), h * rnd(p, 0.86, 0.94), w * rnd(p, 0.3, 0.42), h, w, h], bare);
    dabs(p, w * 0.45, h * 0.6, w, h, 14, () => bare, p.u * 0.06, -0.6, p.u * 0.035, 0.3);
    for (let i = 0; i < 4; i++) line(c, w * rnd(p, 0.5, 0.95), h * rnd(p, 0.55, 0.95), w * rnd(p, 0.5, 0.95), h * rnd(p, 0.55, 0.95), 'rgba(90,70,50,0.45)', 1);
  } else if (/fragment|card/i.test(n)) {
    // losses at the corners
    const lost = '#cfc6b4';
    poly(c, [0, 0, w * rnd(p, 0.2, 0.45), 0, w * rnd(p, 0.1, 0.2), h * rnd(p, 0.08, 0.2), 0, h * rnd(p, 0.2, 0.4)], lost);
    poly(c, [w, h, w * rnd(p, 0.5, 0.75), h, w * rnd(p, 0.75, 0.9), h * rnd(p, 0.75, 0.9), w, h * rnd(p, 0.55, 0.8)], lost);
    if (p.r() < 0.5) poly(c, [w, 0, w * rnd(p, 0.7, 0.85), 0, w, h * rnd(p, 0.12, 0.28)], lost);
  }
}

/* ============================================================
   PUBLIC
   ============================================================ */
const cache = new Map<string, HTMLCanvasElement>();

/** Deterministic procedural painting. Returns a canvas whose aspect ratio
 *  (portrait, landscape or square, chosen from the seed/style) is part of the art.
 *  Longest side = `size` px (default 128). Cached by id+size. */
export function paintingCanvas(art: Artifact, size = 128): HTMLCanvasElement {
  const key = art.id + '@' + size;
  const hit = cache.get(key);
  if (hit) return hit;

  const r = mulberry32(hashStr('painting:' + art.id));
  const list = VARIANTS[art.style] ?? VARIANTS.renaissance;
  let v = list.find(x => x.re && x.re.test(art.name));
  if (!v) {
    const pool = list.filter(x => x.seeded !== false);
    v = pool[Math.floor(r() * pool.length)];
  }
  const asp = ASPECT[v.asp[Math.floor(r() * v.asp.length)]];
  const w = Math.max(8, Math.round(asp >= 1 ? size : size * asp));
  const h = Math.max(8, Math.round(asp >= 1 ? size / asp : size));

  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d')!;
  c.lineJoin = 'round';
  const p: P = { c, w, h, u: Math.min(w, h), r, rich: art.score >= 100, name: art.name };
  c.save();
  v.draw(p);
  c.restore();
  if (art.score < 10) { c.save(); ageCommon(p); c.restore(); }
  else if (art.score < 20) { desaturate(c, w, h, 0.12); }
  cache.set(key, canvas);
  return canvas;
}
