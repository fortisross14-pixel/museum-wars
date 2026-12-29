/* ============================================================
   FURNITURE — display stands, the newer amenities and staff.
   Stands are built w x d tiles around the origin (before turning);
   pieces are placed on them by the view at `standTop`.
   ============================================================ */
import * as THREE from 'three';
import type { DecorDef } from '../data/types';
import { buildDecor, NECK_Y } from './models';
import type { Walker } from './models';
import { buildKit } from './roomkit';
import { GLASS, bake, chamferBox, colourMat, drum, pillow, pipe, plate, turned, unbake } from './surface';
import type { Slab, Surf } from './surface';

const geos = new Map<string, THREE.BufferGeometry>();
function geo(k: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geos.get(k);
  if (!g) { g = make(); geos.set(k, g); }
  return g;
}
const boxGeo = (w: number, h: number, d: number) => geo(`b${w}|${h}|${d}`, () => chamferBox(w, h, d));
const cylGeo = (rt: number, rb: number, h: number, seg = 8) => geo(`c${rt}|${rb}|${h}|${seg <= 5 ? seg : 'r'}`, () => drum(rt, rb, h, seg));
function put(g: THREE.Object3D, shape: THREE.BufferGeometry, color: number, surf: Surf | undefined, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(shape, colourMat(color, surf));
  m.position.set(x, y, z);
  m.castShadow = true; m.receiveShadow = true;
  g.add(m);
  return m;
}
/** say what something is made of, where its colour would guess wrong */
export function of<T extends THREE.Mesh>(m: T, surf: Surf): T {
  m.material = colourMat((m.material as THREE.MeshStandardMaterial).color.getHex(), surf);
  return m;
}
/** a soft cushion sitting on y */
export const cushion = (g: THREE.Object3D, w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, r = 0.06) =>
  put(g, geo(`p${w}|${h}|${d}|${r}`, () => pillow(w, h, d, r)), color, 'cloth', x, y + h / 2, z);
/** a round-cornered slab lying on y */
export const slab = (g: THREE.Object3D, w: number, h: number, d: number, r: number, color: number, x = 0, y = 0, z = 0, surf?: Surf) =>
  put(g, geo(`l${w}|${h}|${d}|${r}`, () => plate(w, h, d, r)), color, surf, x, y + h / 2, z);
/** turned on a lathe: [radius, height] from the bottom up */
export const lathe = (g: THREE.Object3D, profile: [number, number][], color: number, x = 0, y = 0, z = 0, surf?: Surf, sides = 24) =>
  put(g, geo(`t${sides}|${profile.join('/')}`, () => turned(profile, sides)), color, surf, x, y, z);
/** a bent pipe through these points */
export const tube = (g: THREE.Object3D, pts: [number, number, number][], r: number, color: number, surf?: Surf, closed = false) =>
  put(g, geo(`u${r}|${closed}|${pts.join('/')}`, () => pipe(pts, r, closed)), color, surf, 0, 0, 0);
/** a box sitting on y, centred on x,z */
export function box(g: THREE.Object3D, w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0): THREE.Mesh {
  return put(g, boxGeo(w, h, d), color, undefined, x, y + h / 2, z);
}
export function cyl(g: THREE.Object3D, rt: number, rb: number, h: number, color: number, x = 0, y = 0, z = 0, seg = 8): THREE.Mesh {
  return put(g, cylGeo(rt, rb, h, seg), color, undefined, x, y + h / 2, z);
}
export function glass(g: THREE.Object3D, w: number, h: number, d: number, y: number) {
  const m = new THREE.Mesh(boxGeo(w, h, d), GLASS);
  m.position.set(0, y + h / 2, 0);
  m.renderOrder = 2;
  g.add(m);
  const t = 0.03, post = 0x3a4650;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, t, h, t, post, sx * (w / 2 - t / 2), y, sz * (d / 2 - t / 2));
  for (const sz of [-1, 1]) box(g, w, t, t, post, 0, y + h - t, sz * (d / 2 - t / 2));
  for (const sx of [-1, 1]) box(g, t, t, d, post, sx * (w / 2 - t / 2), y + h - t, 0);
}

/* ---- a few more cached building blocks for the larger pieces ---- */
const glows = new Map<number, THREE.MeshBasicMaterial>();
/** an unlit material: neon tubes, lit lanterns */
function glow(color: number): THREE.MeshBasicMaterial {
  let m = glows.get(color);
  if (!m) { m = new THREE.MeshBasicMaterial({ color }); glows.set(color, m); }
  return m;
}
/** swap a mesh over to the unlit material of its colour */
export function lit<T extends THREE.Mesh>(m: T, color: number): T {
  m.material = glow(color); m.castShadow = false; m.receiveShadow = false;
  return m;
}
function ballGeo(r: number) {
  return geo(`i${r}`, () => new THREE.IcosahedronGeometry(r, r < 0.045 ? 1 : r < 0.13 ? 2 : 3));
}
/** a ball centred on x,y,z (sy squashes it) */
export function ball(g: THREE.Object3D, r: number, color: number, x = 0, y = 0, z = 0, sy = 1): THREE.Mesh {
  const m = put(g, ballGeo(r), color, undefined, x, y, z);
  m.scale.y = sy;
  return m;
}
/** a beam in the XY plane from one point to another: arches, swags, braces */
export function bar(g: THREE.Object3D, x1: number, y1: number, x2: number, y2: number, t: number, d: number, color: number, z = 0): THREE.Mesh {
  const len = Math.round(Math.hypot(x2 - x1, y2 - y1) * 1000) / 1000;
  const m = box(g, len, t, d, color, (x1 + x2) / 2, (y1 + y2) / 2 - t / 2, z);
  m.rotation.z = Math.atan2(y2 - y1, x2 - x1);
  return m;
}
/** a triangular prism sitting on y: w wide, h to the apex, d deep (point down when flipped) */
export function prism(g: THREE.Object3D, w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, flip = false): THREE.Mesh {
  const m = put(g, cylGeo(1, 1, 1, 3), color, undefined, 0, 0, 0);
  m.scale.set(w / 1.7320508, d, h / 1.5);
  m.rotation.x = flip ? Math.PI / 2 : -Math.PI / 2;
  m.position.set(x, y + (flip ? h * 2 / 3 : h / 3), z);
  return m;
}
/** a flat disc facing +Z (plaques, roundels, dots) */
export function disc(g: THREE.Object3D, r: number, t: number, color: number, x: number, y: number, z: number, seg = 10): THREE.Mesh {
  const m = cyl(g, r, r, t, color, x, y - t / 2, z, seg);
  m.rotation.x = Math.PI / 2;
  return m;
}
/** flat floor tiles as one mesh: cells are [x, z, w, d] */
export function tiles(g: THREE.Object3D, key: string, color: number, y: number, cells: [number, number, number, number][]): THREE.Mesh {
  const flat = geo(key, () => {
    const p: number[] = [], n: number[] = [], uv: number[] = [];
    for (const [x, z, w, d] of cells) {
      const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
      for (const [a, b] of [[x0, z0], [x0, z1], [x1, z1], [x0, z0], [x1, z1], [x1, z0]]) { p.push(a, 0, b); n.push(0, 1, 0); uv.push(a, b); }
    }
    const f = new THREE.BufferGeometry();
    f.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    f.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    f.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return f;
  });
  const m = new THREE.Mesh(flat, colourMat(color, 'gloss'));
  m.position.y = y; m.receiveShadow = true;
  g.add(m);
  return m;
}
/** an n-pointed star facing +Z, r across, centred on x,y */
export function star(g: THREE.Object3D, points: number, r: number, inner: number, t: number, color: number, x: number, y: number, z: number): THREE.Mesh {
  const shape = geo(`s${points}|${inner}`, () => {
    const sh = new THREE.Shape();
    for (let i = 0; i < points * 2; i++) {
      const a = i * Math.PI / points, rr = i % 2 ? inner : 1;
      if (i === 0) sh.moveTo(Math.sin(a) * rr, Math.cos(a) * rr); else sh.lineTo(Math.sin(a) * rr, Math.cos(a) * rr);
    }
    sh.closePath();
    return new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false });
  });
  const m = new THREE.Mesh(shape, colourMat(color));
  m.scale.set(r, r, t); m.position.set(x, y, z);
  g.add(m);
  return m;
}
/** a chair facing +Z (before turning): turned legs, a cushion and a curved back */
export function chair(g: THREE.Object3D, x: number, y: number, z: number, turn: number, seat: number, frame: number, h = 0.3) {
  const c = new THREE.Group();
  c.position.set(x, y, z); c.rotation.y = turn;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = cyl(c, 0.018, 0.013, h - 0.03, frame, sx * 0.105, 0, sz * 0.1, 8); l.rotation.set(sz * 0.07, 0, -sx * 0.07); }
  slab(c, 0.28, 0.03, 0.27, 0.05, frame, 0, h - 0.045);
  cushion(c, 0.27, 0.055, 0.26, seat, 0, h - 0.02, 0, 0.026);
  for (const sx of [-1, 1]) { const p = cyl(c, 0.012, 0.014, 0.3, frame, sx * 0.105, h - 0.02, -0.125, 8); p.rotation.x = -0.1; }
  const back = cushion(c, 0.27, 0.15, 0.045, seat, 0, h + 0.15, -0.14, 0.022); back.rotation.x = -0.1;
  g.add(c);
}
export function stool(g: THREE.Object3D, x: number, y: number, z: number, color: number, h = 0.26, post = 0x8d949c) {
  lathe(g, [[0, 0], [0.1, 0], [0.1, 0.012], [0.024, 0.04], [0.02, h - 0.06], [0.07, h - 0.045], [0, h - 0.045]], post, x, y, z);
  cushion(g, 0.25, 0.065, 0.25, color, x, y + h - 0.055, z, 0.032);
}
const BOOKS = [0xc8453b, 0xf0b23c, 0x3f8fd0, 0x5fa35a, 0x2f8f83, 0xe07b39, 0x8a63c9, 0xf2eee6, 0x3d4f6e];
/** an open-fronted bookcase against -Z: `rows` shelves of `per` blocks of books */
export function bookcase(g: THREE.Object3D, x: number, y: number, z: number, w: number, h: number, d: number, rows: number, per: number, wood: number, dark: number) {
  box(g, w, h, d, wood, x, y, z);
  box(g, w - 0.1, h - 0.1, 0.02, dark, x, y + 0.05, z + d / 2 - 0.006);
  const rh = (h - 0.1) / rows, bw = (w - 0.14) / per;
  for (let r = 0; r < rows; r++) {
    const ry = y + 0.05 + r * rh;
    if (r > 0) box(g, w - 0.08, 0.03, 0.05, wood, x, ry - 0.015, z + d / 2);
    for (let i = 0; i < per; i++) {
      const k = (r * 3 + i * 2 + rows) % 5, bh = rh * (0.62 + 0.07 * k) - 0.03;
      box(g, bw - 0.03 - 0.01 * k, bh, 0.06, BOOKS[(r * per + i * 2 + rows) % BOOKS.length], x - (w - 0.14) / 2 + bw * (i + 0.5), ry + 0.015, z + d / 2 + 0.012);
    }
  }
}

/** the height of the surface pieces stand on */
export const STAND_TOP: Record<string, number> = {
  pedestal: 0.9, dome_case: 0.86, lit_plinth: 0.36, table_case: 0.74, vitrine: 0.72, island_case: 0.66, plinth: 0.3,
};
/** how big a piece may be in each stand: [footprint, height] */
export const STAND_FIT: Record<string, [number, number]> = {
  pedestal: [0.6, 0.85], dome_case: [0.5, 0.62], lit_plinth: [1.45, 1.95], table_case: [0.62, 0.36], vitrine: [0.66, 0.74], island_case: [0.6, 0.7], plinth: [1.45, 1.95],
};

/* ============================================================
   FACILITIES AND STAFF ROOMS — w x d tiles, front towards +Z.
   Open-topped and open-fronted so the camera sees inside.
   ============================================================ */
export const C = {
  cream: 0xf2eee6, trim: 0xd9d2c2, white: 0xfbfaf4, wood: 0x7a5433, woodDk: 0x5a3a24, navy: 0x3d4f6e, teal: 0x2f8f83, brass: 0xf0b23c,
  ink: 0x2a2f36, steel: 0xb9c0c8, red: 0xd9534f, blue: 0x4aa3df, yellow: 0xf4c84a, green: 0x6cc36b, pink: 0xf29bb0, coral: 0xe0604f,
};

/** approximate overall height of the larger pieces (`set` is shared by every period setting) */
export const FURNITURE_HEIGHT: Record<string, number> = {
  restroom: 1.7, food_stand: 1.7, learning_center: 1.25, kids_playground: 1.35, staff_room: 1.6, curator_desk: 1.0, research_desk: 1.5, security_desk: 1.5, set: 1.75,
};

function restroom(g: THREE.Group): THREE.Group {
  const tileB = 0xcfe3ee, wall = C.cream, H = 1.5, T = 0.08, FL = 0.04;
  box(g, 2.8, FL, 1.8, 0xf4f8fa);
  const cells: [number, number, number, number][] = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2 === 0) cells.push([-1.125 + i * 0.45, -0.675 + j * 0.45, 0.45, 0.45]);
  tiles(g, 'restroom-floor', tileB, FL + 0.002, cells);
  // back, sides and the wall between the two halves
  box(g, 2.8, H, T, wall, 0, 0, -0.86);
  for (const sx of [-1, 1]) box(g, T, H, 1.7, wall, sx * 1.36, 0, 0.03);
  box(g, T, 1.3, 1.3, wall, 0, 0, -0.17);
  box(g, 2.64, 0.72, 0.02, tileB, 0, FL, -0.812);
  box(g, 2.8, 0.05, 0.12, C.trim, 0, H, -0.84);
  // the front: two door frames with their signs, low walls between
  const fz = 0.84;
  for (const [x, w] of [[-1.19, 0.26], [0, 0.72], [1.19, 0.26]] as [number, number][]) box(g, w, 0.62, T, wall, x, 0, fz);
  for (const [sx, sign] of [[-1, C.blue], [1, 0xf07fa8]] as [number, number][]) {
    const dx = sx * 0.7;
    for (const k of [-1, 1]) box(g, 0.07, 1.28, 0.1, C.trim, dx + k * 0.325, 0, fz);
    box(g, 0.78, 0.1, 0.1, C.trim, dx, 1.28, fz);
    box(g, 0.34, 0.28, 0.05, sign, dx, 1.38, fz);
    disc(g, 0.07, 0.06, C.white, dx, 1.53, fz, 8);
    // a cubicle, and a basin under a mirror
    const tx = sx * 1.0, tz = -0.5;
    box(g, 0.24, 0.24, 0.3, C.white, tx, FL, tz + 0.04);
    cyl(g, 0.15, 0.12, 0.07, 0xdfe9ee, tx, FL + 0.24, tz + 0.06, 10);
    box(g, 0.32, 0.36, 0.12, C.white, tx, FL + 0.24, tz - 0.22);
    box(g, 0.04, 1.0, 0.72, 0x9fc3d6, sx * 0.72, FL, -0.46);
    const bx = sx * 0.36;
    box(g, 0.5, 0.52, 0.3, 0x7fb0c8, bx, FL, -0.66);
    box(g, 0.56, 0.06, 0.36, C.white, bx, FL + 0.52, -0.64);
    cyl(g, 0.12, 0.1, 0.02, 0x8fc7de, bx, FL + 0.575, -0.62, 10);
    box(g, 0.42, 0.42, 0.02, 0xbfe6f2, bx, 0.84, -0.81);
  }
  return g;
}

function foodStand(g: THREE.Group): THREE.Group {
  const stripeA = C.coral, stripeB = 0xfbf7ee;
  // back wall with the menu board, a back counter with the coffee machine
  box(g, 1.76, 1.5, 0.1, C.cream, 0, 0, -0.84);
  box(g, 1.8, 0.06, 0.12, C.trim, 0, 1.5, -0.84);
  box(g, 1.24, 0.5, 0.03, 0x2f3b3a, 0, 0.92, -0.78);
  box(g, 1.3, 0.04, 0.05, C.wood, 0, 1.42, -0.78);
  for (const [w, x, y, c] of [[0.5, -0.3, 1.28, 0xf4f0e6], [0.74, -0.18, 1.16, 0xf4f0e6], [0.4, -0.35, 1.04, C.yellow]] as [number, number, number, number][]) box(g, w, 0.035, 0.01, c, x, y, -0.762);
  box(g, 1.6, 0.66, 0.3, C.cream, 0, 0, -0.64);
  box(g, 1.64, 0.04, 0.34, C.wood, 0, 0.66, -0.63);
  box(g, 0.32, 0.26, 0.22, C.steel, 0.5, 0.7, -0.64);
  for (const [x, c] of [[-0.5, C.teal], [-0.36, C.white]] as [number, number][]) cyl(g, 0.045, 0.035, 0.08, c, x, 0.7, -0.62, 6);
  // the serving counter
  box(g, 1.72, 0.66, 0.4, C.cream, 0, 0, 0.6);
  box(g, 1.74, 0.16, 0.42, C.teal, 0, 0.28, 0.6);
  box(g, 1.8, 0.05, 0.5, C.wood, 0, 0.66, 0.6);
  // cakes and sandwiches under glass, the till
  box(g, 0.86, 0.025, 0.34, C.white, -0.36, 0.71, 0.6);
  box(g, 0.15, 0.11, 0.15, C.pink, -0.66, 0.735, 0.6);
  box(g, 0.15, 0.11, 0.15, 0x6b3f2a, -0.46, 0.735, 0.6);
  box(g, 0.18, 0.07, 0.13, 0xf0d28a, -0.25, 0.735, 0.6);
  box(g, 0.19, 0.02, 0.14, C.green, -0.25, 0.76, 0.6);
  cyl(g, 0.07, 0.05, 0.09, 0xc98a4a, -0.05, 0.735, 0.6, 7);
  const cover = new THREE.Mesh(boxGeo(0.88, 0.2, 0.36), GLASS);
  cover.position.set(-0.36, 0.835, 0.6); cover.renderOrder = 2;
  g.add(cover);
  box(g, 0.26, 0.14, 0.24, C.navy, 0.5, 0.71, 0.6);
  box(g, 0.2, 0.14, 0.03, 0xcfe8f0, 0.5, 0.85, 0.54).rotation.x = -0.3;
  // striped awning on four posts
  for (const sx of [-1, 1]) { box(g, 0.06, 1.34, 0.06, stripeB, sx * 0.85, 0, 0.84); box(g, 0.06, 1.62, 0.06, stripeB, sx * 0.85, 0, -0.12); }
  for (let i = 0; i < 6; i++) {
    const x = -0.75 + i * 0.3;
    box(g, 0.3, 0.04, 1.08, i % 2 ? stripeB : stripeA, x, 1.47, 0.36).rotation.x = 0.265;
    box(g, 0.3, 0.13, 0.03, i % 2 ? stripeA : stripeB, x, 1.22, 0.875);
  }
  return g;
}

function learningCenter(g: THREE.Group): THREE.Group {
  box(g, 2.7, 0.025, 1.7, 0x6fb7aa);
  box(g, 2.4, 0.03, 1.4, 0xf3e6c4);
  const fy = 0.03;
  // low bookshelf with a globe and building blocks on top
  const bx = -0.8, bz = -0.7;
  bookcase(g, bx, 0, bz, 1.04, 0.72, 0.28, 2, 3, C.wood, C.woodDk);
  cyl(g, 0.08, 0.1, 0.03, C.woodDk, bx + 0.26, 0.72, bz, 8);
  cyl(g, 0.012, 0.012, 0.07, C.brass, bx + 0.26, 0.75, bz, 5);
  ball(g, 0.14, C.blue, bx + 0.26, 0.95, bz);
  box(g, 0.13, 0.1, 0.06, C.green, bx + 0.24, 0.92, bz + 0.1).rotation.y = 0.3;
  box(g, 0.16, 0.16, 0.16, C.red, bx - 0.3, 0.72, bz).rotation.y = 0.4;
  // whiteboard on an easel
  const ex = 0.42, ez = -0.6;
  for (const k of [-1, 1]) box(g, 0.045, 1.22, 0.045, C.wood, ex + k * 0.34, 0, ez);
  box(g, 0.045, 1.16, 0.045, C.wood, ex, 0, ez - 0.14).rotation.x = 0.16;
  box(g, 0.8, 0.56, 0.04, C.white, ex, 0.62, ez + 0.03);
  box(g, 0.84, 0.035, 0.1, C.wood, ex, 0.59, ez + 0.06);
  box(g, 0.34, 0.035, 0.01, C.red, ex - 0.14, 1.04, ez + 0.052);
  box(g, 0.46, 0.035, 0.01, C.blue, ex - 0.08, 0.93, ez + 0.052);
  disc(g, 0.08, 0.012, C.yellow, ex + 0.24, 0.8, ez + 0.055, 8);
  // a bean bag in the corner
  ball(g, 0.22, C.coral, 1.08, 0.15, -0.62, 0.62);
  // two small tables with stools
  for (const [tx, tz, top, s1, s2] of [[-0.56, 0.26, C.yellow, C.red, C.blue], [0.76, 0.26, C.green, C.coral, C.teal]] as [number, number, number, number, number][]) {
    cyl(g, 0.06, 0.1, 0.36, C.trim, tx, fy, tz, 8);
    cyl(g, 0.34, 0.34, 0.05, top, tx, fy + 0.36, tz, 12);
    box(g, 0.18, 0.012, 0.13, C.white, tx - 0.08, fy + 0.41, tz + 0.06).rotation.y = 0.35;
    stool(g, tx - 0.44, fy, tz + 0.22, s1, 0.26, C.trim);
    stool(g, tx + 0.3, fy, tz + 0.42, s2, 0.26, C.trim);
  }
  return g;
}

export function kidsPlayground(g: THREE.Group): THREE.Group {
  const FL = 0.03, cols = [C.red, C.yellow, C.blue, C.green];
  box(g, 2.76, FL, 2.76, 0xf4f0e6);
  for (let c = 0; c < 4; c++) {
    const cells: [number, number, number, number][] = [];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if ((i + j * 3) % 4 === c) cells.push([-1.125 + i * 0.45, -1.125 + j * 0.45, 0.43, 0.43]);
    tiles(g, 'kids-mat' + c, [0xf08a80, 0xf7d877, 0x8cc8ee, 0x9bd89a][c], FL + 0.002, cells);
  }
  // low fence along the back and one side, open to the front
  const fw = C.white;
  box(g, 2.76, 0.1, 0.04, fw, 0, 0.24, -1.36);
  box(g, 0.04, 0.1, 2.76, fw, -1.36, 0.24, 0);
  for (let i = 0; i < 5; i++) box(g, 0.08, 0.44, 0.08, cols[i % 4], -1.36 + i * 0.68, FL, -1.36);
  for (let i = 1; i < 5; i++) box(g, 0.08, 0.44, 0.08, cols[(i + 1) % 4], -1.36, FL, -1.36 + i * 0.68);
  // the slide: a tower with a roof, steps up one side, the chute down the front
  const sx = -0.82, sz = -0.84;
  box(g, 0.56, 0.6, 0.56, C.blue, sx, FL, sz);
  box(g, 0.62, 0.05, 0.62, C.yellow, sx, FL + 0.6, sz);
  box(g, 0.56, 0.44, 0.05, C.white, sx, FL + 0.65, sz - 0.27);
  box(g, 0.05, 0.44, 0.5, C.white, sx - 0.27, FL + 0.65, sz);
  prism(g, 0.72, 0.2, 0.64, C.red, sx, FL + 1.09, sz);
  box(g, 0.22, 0.4, 0.5, C.green, sx + 0.39, FL, sz);
  box(g, 0.22, 0.2, 0.5, C.green, sx + 0.61, FL, sz);
  const y0 = FL + 0.65, z0 = sz + 0.28, z1 = 0.5, len = Math.round(Math.hypot(z1 - z0, y0 - 0.06) * 100) / 100, ang = Math.atan2(y0 - 0.06, z1 - z0);
  box(g, 0.4, 0.05, len, C.yellow, sx, (y0 + 0.06) / 2 - 0.025, (z0 + z1) / 2).rotation.x = ang;
  for (const k of [-1, 1]) box(g, 0.05, 0.13, len, C.red, sx + k * 0.22, (y0 + 0.06) / 2 - 0.02, (z0 + z1) / 2).rotation.x = ang;
  // ball pit
  const px = 0.68, pz = -0.62;
  cyl(g, 0.56, 0.58, 0.26, C.blue, px, FL, pz, 12);
  cyl(g, 0.48, 0.48, 0.02, 0x2f6fb0, px, FL + 0.25, pz, 12);
  const bc = [C.red, C.yellow, C.green, C.pink, C.white, 0xe07b39];
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4, r = i === 0 ? 0 : 0.2 + (i % 3) * 0.07;
    ball(g, 0.09, bc[i], px + Math.cos(a) * r, FL + 0.28 + (i % 2) * 0.025, pz + Math.sin(a) * r);
  }
  // building blocks, a crawl tunnel and a stray ball
  box(g, 0.26, 0.26, 0.26, C.red, 0.62, FL, 0.72);
  box(g, 0.26, 0.26, 0.26, C.blue, 0.94, FL, 0.8).rotation.y = 0.3;
  box(g, 0.24, 0.24, 0.24, C.yellow, 0.76, FL + 0.26, 0.74).rotation.y = 0.5;
  prism(g, 0.26, 0.18, 0.22, C.green, 0.76, FL + 0.5, 0.74);
  for (const [r, len, c] of [[0.3, 0.64, C.green], [0.22, 0.65, 0x2f5645]] as [number, number, number][]) {
    const m = new THREE.Mesh(geo(`h${r}|${len}`, () => new THREE.CylinderGeometry(r, r, len, 24, 1, false, 0, Math.PI)), colourMat(c, 'paint'));
    m.rotation.z = Math.PI / 2; m.position.set(-0.05, FL, 0.98); m.castShadow = true;
    g.add(m);
  }
  ball(g, 0.12, C.pink, 0.2, FL + 0.12, 0.3);
  return g;
}

function staffRoom(g: THREE.Group): THREE.Group {
  const H = 1.3, T = 0.08, FL = 0.03;
  box(g, 2.8, FL, 1.8, 0xcdb48e);
  box(g, 2.8, H, T, C.cream, 0, 0, -0.86);
  for (const sx of [-1, 1]) box(g, T, H, 1.72, C.cream, sx * 1.36, 0, 0.04);
  box(g, 2.8, 0.05, 0.12, C.trim, 0, H, -0.84);
  // the sign over the back wall
  box(g, 0.56, 0.24, 0.06, C.navy, 0, H + 0.05, -0.86);
  box(g, 0.4, 0.06, 0.08, C.brass, 0, H + 0.14, -0.86);
  // lockers
  const lx = -0.68, lz = -0.64;
  box(g, 1.24, 1.12, 0.34, 0x4f6a8f, lx, FL, lz);
  for (let i = 0; i < 4; i++) {
    const x = lx + (i - 1.5) * 0.3;
    box(g, 0.26, 1.0, 0.02, i % 2 ? 0x5fa89e : 0x7d9cc4, x, FL + 0.06, lz + 0.172);
    box(g, 0.035, 0.1, 0.02, C.brass, x + 0.08, FL + 0.56, lz + 0.185);
  }
  // counter with kettle, mugs and a microwave, a pinboard above
  const cx = 0.72, cz = -0.62;
  box(g, 1.2, 0.66, 0.4, C.cream, cx, FL, cz);
  box(g, 1.24, 0.05, 0.44, C.wood, cx, FL + 0.66, cz);
  const top = FL + 0.71;
  cyl(g, 0.07, 0.09, 0.16, C.steel, cx - 0.36, top, cz, 8);
  cyl(g, 0.03, 0.05, 0.03, C.ink, cx - 0.36, top + 0.16, cz, 6);
  box(g, 0.03, 0.12, 0.03, C.ink, cx - 0.25, top + 0.03, cz);
  cyl(g, 0.045, 0.035, 0.08, C.red, cx - 0.12, top, cz + 0.08, 6);
  cyl(g, 0.045, 0.035, 0.08, C.teal, cx + 0.02, top, cz - 0.04, 6);
  box(g, 0.34, 0.2, 0.28, 0xdfe6ea, cx + 0.38, top, cz);
  box(g, 0.2, 0.13, 0.01, C.ink, cx + 0.34, top + 0.035, cz + 0.142);
  box(g, 0.5, 0.26, 0.02, 0xc9a06a, cx - 0.2, 1.0, -0.81);
  // table, chairs, a mug
  const tx = 0.3, tz = 0.32;
  cyl(g, 0.2, 0.22, 0.03, C.woodDk, tx, FL, tz, 10);
  cyl(g, 0.045, 0.045, 0.44, C.woodDk, tx, FL + 0.03, tz, 6);
  cyl(g, 0.4, 0.4, 0.05, C.wood, tx, FL + 0.47, tz, 12);
  cyl(g, 0.045, 0.035, 0.08, C.white, tx + 0.1, FL + 0.52, tz - 0.08, 6);
  chair(g, tx - 0.56, FL, tz, Math.PI / 2, C.teal, C.ink);
  chair(g, tx + 0.56, FL, tz, -Math.PI / 2, C.teal, C.ink);
  // a small sofa by the side wall
  box(g, 0.4, 0.24, 0.9, 0x6f8fb5, -1.06, FL, 0.34);
  box(g, 0.12, 0.5, 0.9, 0x5b7fa6, -1.24, FL, 0.34);
  for (const k of [-1, 1]) box(g, 0.4, 0.36, 0.1, 0x5b7fa6, -1.06, FL, 0.34 + k * 0.48);
  return g;
}

/** a guard post with a wall of monitors: 2x2 tiles, open to the front */
function securityOffice(g: THREE.Group): THREE.Group {
  const dark = 0x2c3a52, top = 0.72;
  box(g, 1.7, 0.7, 0.4, dark, 0, 0, -0.6);
  box(g, 1.74, 0.04, 0.46, C.ink, 0, 0.7, -0.6);
  for (const sx of [-1, 1]) {
    box(g, 0.4, 0.7, 0.95, dark, sx * 0.65, 0, 0.05);
    box(g, 0.44, 0.04, 0.99, C.ink, sx * 0.65, 0.7, 0.05);
    box(g, 0.3, 0.4, 0.012, C.teal, sx * 0.65, 0.14, 0.531);
  }
  // six screens, each showing a different room
  const screens = [0x7fd4ff, 0x9be7a8, 0xffe08a];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    const x = (i - 1) * 0.54, y = top + 0.08 + j * 0.35;
    box(g, 0.48, 0.31, 0.05, C.ink, x, y, -0.72);
    lit(box(g, 0.42, 0.25, 0.012, screens[(i + j) % 3], x, y + 0.03, -0.69), screens[(i + j) % 3]);
  }
  box(g, 0.08, 0.1, 0.08, C.steel, 0, top, -0.72);
  // keyboard, logbook, a mug, and the big red button
  box(g, 0.34, 0.02, 0.13, C.steel, 0, top + 0.02, -0.5);
  box(g, 0.24, 0.03, 0.3, C.cream, -0.65, top + 0.02, 0.05).rotation.y = 0.2;
  cyl(g, 0.04, 0.035, 0.08, C.white, -0.62, top + 0.02, -0.25, 8);
  cyl(g, 0.07, 0.08, 0.03, C.ink, 0.65, top + 0.02, 0.15, 8);
  lit(cyl(g, 0.05, 0.05, 0.04, 0xff3b30, 0.65, top + 0.05, 0.15, 8), 0xff3b30);
  box(g, 0.2, 0.16, 0.02, C.ink, 0.65, top + 0.02, -0.2).rotation.x = -0.4;
  // the swivel chair, facing the screens
  cyl(g, 0.2, 0.22, 0.03, C.ink, 0, 0, 0.12, 5);
  cyl(g, 0.03, 0.03, 0.34, C.steel, 0, 0.03, 0.12, 6);
  box(g, 0.36, 0.07, 0.34, C.navy, 0, 0.37, 0.12);
  box(g, 0.36, 0.44, 0.06, C.navy, 0, 0.44, 0.29);
  return g;
}

function curatorDesk(g: THREE.Group): THREE.Group {
  const green = 0x2f6b4f, dz = 0.1, top = 0.69;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, 0.05, 0.03, 0.52, C.woodDk, sx * 0.76, 0, dz + sz * 0.2, 6);
  box(g, 1.62, 0.14, 0.5, C.woodDk, 0, 0.5, dz);
  box(g, 1.74, 0.05, 0.58, C.wood, 0, 0.64, dz);
  box(g, 1.42, 0.012, 0.4, green, 0, top - 0.004, dz);
  box(g, 0.6, 0.05, 0.012, C.brass, 0, 0.545, dz + 0.252);
  for (const sx of [-1, 1]) box(g, 0.1, 0.03, 0.02, C.brass, sx * 0.45, 0.555, dz - 0.255);
  // the curator's chair, behind
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.04, 0.34, 0.04, C.woodDk, sx * 0.13, 0, -0.25 + sz * 0.11);
  box(g, 0.34, 0.07, 0.3, 0x8c2f3a, 0, 0.34, -0.25);
  box(g, 0.34, 0.46, 0.05, C.woodDk, 0, 0.41, -0.375);
  box(g, 0.26, 0.3, 0.02, 0x8c2f3a, 0, 0.5, -0.345);
  // banker's lamp
  const lx = -0.6;
  cyl(g, 0.08, 0.09, 0.025, C.brass, lx, top, dz, 8);
  cyl(g, 0.014, 0.014, 0.2, C.brass, lx, top + 0.02, dz, 5);
  const shade = cyl(g, 0.065, 0.065, 0.26, 0x2f9a5f, lx, 0, dz, 8);
  shade.rotation.z = Math.PI / 2; shade.position.y = top + 0.24;
  lit(box(g, 0.2, 0.012, 0.07, 0xfff2c0, lx, top + 0.168, dz), 0xfff2c0);
  // books, an open folio and pen, a magnifying glass, a framed picture
  box(g, 0.28, 0.05, 0.2, 0x9c3b3b, 0.6, top, dz);
  box(g, 0.25, 0.045, 0.18, C.navy, 0.6, top + 0.05, dz).rotation.y = 0.25;
  box(g, 0.2, 0.04, 0.15, 0xe3cc96, 0.59, top + 0.095, dz).rotation.y = -0.2;
  box(g, 0.34, 0.014, 0.24, C.white, -0.02, top, dz - 0.02);
  box(g, 0.014, 0.014, 0.14, C.ink, 0.1, top + 0.014, dz - 0.02).rotation.y = 0.5;
  cyl(g, 0.06, 0.06, 0.016, C.brass, 0.3, top, dz + 0.14, 8);
  cyl(g, 0.045, 0.045, 0.02, 0xcfe8f0, 0.3, top, dz + 0.14, 8);
  box(g, 0.12, 0.016, 0.025, C.woodDk, 0.38, top, dz + 0.07).rotation.y = 0.75;
  box(g, 0.15, 0.18, 0.02, C.brass, -0.3, top, dz + 0.17).rotation.x = 0.2;
  box(g, 0.11, 0.14, 0.022, 0x7fb3a6, -0.3, top + 0.02, dz + 0.168).rotation.x = 0.2;
  return g;
}

function researchDesk(g: THREE.Group): THREE.Group {
  const body = 0xeef1f2, slab = 0x3a4650, top = 0.71;
  // L-shaped bench: the long arm across, a short arm coming forward on the right
  box(g, 2.76, 0.66, 0.5, body, 0, 0, -0.05);
  box(g, 2.8, 0.05, 0.54, slab, 0, 0.66, -0.05);
  box(g, 0.5, 0.66, 0.66, body, 1.13, 0, 0.55);
  box(g, 0.54, 0.05, 0.7, slab, 1.13, 0.66, 0.55);
  for (const x of [-1.0, -0.35, 0.3]) box(g, 0.54, 0.42, 0.012, C.teal, x, 0.12, 0.202);
  // microscope
  const mx = -0.8, mz = -0.05;
  box(g, 0.18, 0.035, 0.22, C.ink, mx, top, mz);
  box(g, 0.05, 0.26, 0.06, 0xdfe6ea, mx, top + 0.03, mz - 0.08);
  cyl(g, 0.032, 0.026, 0.2, C.ink, mx, top + 0.17, mz - 0.01, 6).rotation.x = 0.45;
  // flasks and a rack of tubes
  cyl(g, 0.018, 0.065, 0.12, C.blue, -0.2, top, 0.02, 8);
  cyl(g, 0.018, 0.055, 0.1, C.coral, -0.04, top, -0.12, 8);
  cyl(g, 0.035, 0.035, 0.17, C.yellow, 0.1, top, 0.04, 8);
  ball(g, 0.06, C.green, 0.26, top + 0.055, -0.1);
  cyl(g, 0.018, 0.018, 0.06, C.green, 0.26, top + 0.1, -0.1, 6);
  box(g, 0.24, 0.05, 0.08, C.wood, 0.62, top, -0.08);
  for (const [i, c] of [[-1, C.pink], [1, C.blue]] as [number, number][]) cyl(g, 0.018, 0.018, 0.11, c, 0.62 + i * 0.06, top + 0.03, -0.08, 6);
  // a laptop on the short arm
  box(g, 0.24, 0.02, 0.3, C.steel, 1.13, top, 0.55);
  box(g, 0.02, 0.2, 0.3, C.ink, 1.26, top + 0.01, 0.55).rotation.z = -0.25;
  // bookshelf and blackboard at the back
  bookcase(g, -0.76, 0, -0.74, 1.1, 1.4, 0.3, 3, 2, C.wood, C.woodDk);
  const kx = 0.72, kz = -0.8;
  for (const k of [-1, 1]) box(g, 0.05, 1.46, 0.05, C.wood, kx + k * 0.54, 0, kz);
  box(g, 1.04, 0.62, 0.04, 0x2f4a3f, kx, 0.82, kz);
  box(g, 1.1, 0.04, 0.1, C.wood, kx, 0.8, kz + 0.02);
  box(g, 0.5, 0.03, 0.01, C.white, kx - 0.16, 1.28, kz + 0.022);
  box(g, 0.16, 0.18, 0.01, C.yellow, kx + 0.32, 1.12, kz + 0.022);
  stool(g, -0.72, 0, 0.56, C.teal, 0.44);
  stool(g, 0.12, 0, 0.56, C.teal, 0.44);
  return g;
}

/* ============================================================
   PERIOD SETTINGS — 2 x 1 backdrops, thin in depth, front +Z.
   ============================================================ */
function periodSet(g: THREE.Group, kind: string): THREE.Group | null {
  const gold = 0xe0aa3a, goldLt = 0xf0c24c;
  switch (kind) {
    case 'egyptian': {
      const sand = 0xe3cc96, sandDk = 0xcdb47c, blue = 0x2f6fb0, red = 0xc8453b, grn = 0x2f8f83;
      box(g, 1.8, 0.08, 0.62, sandDk);
      for (const x of [-0.6, 0.6]) {
        cyl(g, 0.18, 0.2, 0.08, sandDk, x, 0.08, 0, 10);
        cyl(g, 0.13, 0.16, 1.0, sand, x, 0.16, 0, 10);
        cyl(g, 0.168, 0.168, 0.07, blue, x, 0.3, 0, 10);
        cyl(g, 0.152, 0.152, 0.06, red, x, 0.9, 0, 10);
        cyl(g, 0.148, 0.148, 0.05, goldLt, x, 1.02, 0, 10);
        cyl(g, 0.27, 0.13, 0.24, grn, x, 1.16, 0, 10);
        cyl(g, 0.285, 0.285, 0.04, goldLt, x, 1.4, 0, 10);
        box(g, 0.3, 0.05, 0.3, sand, x, 1.44);
      }
      box(g, 1.8, 0.17, 0.48, sand, 0, 1.49);
      box(g, 1.8, 0.07, 0.6, sandDk, 0, 1.66);
      box(g, 1.72, 0.035, 0.5, red, 0, 1.5);
      disc(g, 0.065, 0.5, goldLt, 0, 1.59, 0, 10);
      for (const k of [-1, 1]) box(g, 0.3, 0.05, 0.5, blue, k * 0.23, 1.57);
      return g;
    }
    case 'classical': {
      const marble = 0xf4f1ea, shade = 0xd8d4c8;
      box(g, 1.8, 0.07, 0.7, shade);
      box(g, 1.68, 0.07, 0.58, marble, 0, 0.07);
      for (const x of [-0.64, 0, 0.64]) {
        cyl(g, 0.14, 0.155, 0.05, shade, x, 0.14, 0, 12);
        cyl(g, 0.095, 0.118, 0.92, marble, x, 0.19, 0, 12);
        cyl(g, 0.15, 0.095, 0.05, shade, x, 1.11, 0, 12);
        box(g, 0.32, 0.04, 0.32, marble, x, 1.16);
      }
      box(g, 1.72, 0.09, 0.34, marble, 0, 1.2);
      box(g, 1.72, 0.1, 0.3, shade, 0, 1.29);
      for (let i = 0; i < 5; i++) box(g, 0.09, 0.1, 0.34, marble, -0.64 + i * 0.32, 1.29);
      box(g, 1.8, 0.05, 0.44, marble, 0, 1.39);
      prism(g, 1.8, 0.26, 0.36, marble, 0, 1.44);
      prism(g, 1.3, 0.17, 0.38, 0xc9d6e2, 0, 1.455);
      return g;
    }
    case 'medieval': {
      const oak = 0x6b4a2e, dk = 0x4a3020, deep = 0x33200f, red = 0xb23a3a;
      box(g, 1.8, 0.12, 0.3, dk);
      for (const x of [-0.84, -0.28, 0.28, 0.84]) {
        box(g, 0.12, 1.38, 0.16, oak, x, 0.12);
        cyl(g, 0.005, 0.08, 0.16, dk, x, 1.6, 0, 4).rotation.y = Math.PI / 4;
      }
      box(g, 1.8, 0.1, 0.2, dk, 0, 1.5);
      box(g, 1.8, 0.07, 0.18, dk, 0, 0.66);
      box(g, 1.62, 1.3, 0.03, deep, 0, 0.16, -0.03);
      for (const x of [-0.56, 0, 0.56]) {
        box(g, 0.34, 0.4, 0.06, oak, x, 0.19, 0.02);
        box(g, 0.14, 0.14, 0.08, 0x8a6338, x, 0.32, 0.02).rotation.z = Math.PI / 4;
        bar(g, x - 0.22, 1.0, x, 1.46, 0.07, 0.1, 0x8a6338, 0.02);
        bar(g, x + 0.22, 1.0, x, 1.46, 0.07, 0.1, 0x8a6338, 0.02);
      }
      box(g, 0.24, 0.16, 0.05, red, 0, 0.98, 0.05);
      prism(g, 0.24, 0.14, 0.05, red, 0, 0.84, 0.05, true);
      box(g, 0.24, 0.045, 0.06, goldLt, 0, 1.03, 0.05);
      box(g, 0.05, 0.26, 0.06, goldLt, 0, 0.87, 0.05);
      return g;
    }
    case 'renaissance': {
      const terra = 0xc9694a, crm = 0xf2e8d5, crmDk = 0xdccfb6;
      box(g, 1.8, 0.1, 0.6, crmDk);
      for (const x of [-0.56, 0.56]) {
        box(g, 0.26, 0.2, 0.26, terra, x, 0.1);
        cyl(g, 0.06, 0.078, 0.62, crm, x, 0.3, 0, 10);
        box(g, 0.24, 0.06, 0.24, crmDk, x, 0.92);
        box(g, 0.13, 1.5, 0.2, crm, Math.sign(x) * 0.835, 0.1);
      }
      for (let i = 0; i < 9; i++) {
        const a = Math.PI * (i + 0.5) / 9, key = i === 4;
        const m = box(g, 0.215, key ? 0.2 : 0.14, key ? 0.32 : 0.26, key ? crm : terra, Math.cos(a) * 0.56, 0.98 + Math.sin(a) * 0.56 - (key ? 0.1 : 0.07), 0);
        m.rotation.z = a + Math.PI / 2;
      }
      box(g, 1.8, 0.08, 0.36, crm, 0, 1.6);
      box(g, 1.72, 0.04, 0.3, terra, 0, 1.68);
      box(g, 1.0, 0.025, 0.025, 0x3a3f48, 0, 1.0);
      // a low balustrade between the columns
      box(g, 0.9, 0.05, 0.12, crm, 0, 0.42);
      for (let i = 0; i < 5; i++) cyl(g, 0.03, 0.045, 0.32, crm, -0.36 + i * 0.18, 0.1, 0, 6);
      return g;
    }
    case 'baroque': {
      const red = 0x7d1b2a, redLt = 0xa82a3a;
      box(g, 1.8, 0.08, 0.5, 0x5a3a24);
      for (const sx of [-1, 1]) {
        box(g, 0.1, 1.38, 0.1, gold, sx * 0.83, 0.08);
        ball(g, 0.07, goldLt, sx * 0.83, 1.66, 0);
        // a drape gathered half way down, with its tie and tassel
        bar(g, sx * 0.5, 1.46, sx * 0.7, 0.76, 0.34, 0.12, redLt, 0.04);
        box(g, 0.3, 0.68, 0.12, redLt, sx * 0.68, 0.08, 0.04).rotation.z = sx * 0.08;
        box(g, 0.24, 0.06, 0.15, goldLt, sx * 0.68, 0.73, 0.04);
        cyl(g, 0.02, 0.045, 0.14, goldLt, sx * 0.54, 0.56, 0.12, 6);
        // swags under the pelmet
        bar(g, sx * 0.74, 1.42, sx * 0.37, 1.24, 0.17, 0.1, redLt, 0.08);
        bar(g, sx * 0.37, 1.24, 0, 1.42, 0.17, 0.1, redLt, 0.08);
        cyl(g, 0.02, 0.045, 0.12, goldLt, sx * 0.37, 1.04, 0.08, 6);
      }
      box(g, 1.56, 1.38, 0.04, red, 0, 0.08, -0.1);
      box(g, 1.8, 0.14, 0.2, gold, 0, 1.46);
      box(g, 0.44, 0.08, 0.14, goldLt, 0, 1.6);
      ball(g, 0.07, goldLt, 0, 1.7, 0);
      return g;
    }
    case 'asian': {
      const lac = 0xb5282e, lacDk = 0x741820, ink = 0x2a2422, pw = 0.36, a = 0.6;
      const dx = pw * Math.cos(a);
      for (let i = 0; i < 4; i++) {
        const p = new THREE.Group();
        p.position.set(-0.87 + dx * (i + 0.5), 0, 0); p.rotation.y = i % 2 ? a : -a;
        box(p, pw, 1.5, 0.04, lac);
        box(p, pw + 0.004, 0.1, 0.05, ink);
        box(p, pw - 0.1, 0.56, 0.05, gold, 0, 0.74);
        box(p, pw - 0.1, 0.34, 0.05, lacDk, 0, 0.24);
        if (i % 2 === 0) { box(p, 0.035, 0.34, 0.056, ink, 0.03, 0.78).rotation.z = 0.35; box(p, 0.07, 0.07, 0.058, 0xf7c9d2, -0.05, 1.08); box(p, 0.06, 0.06, 0.058, 0xf7c9d2, 0.07, 0.96); }
        g.add(p);
      }
      // a paper lantern hanging from a stand
      const lx = 0.6;
      box(g, 0.34, 0.04, 0.3, ink, 0.72, 0, 0);
      box(g, 0.045, 1.6, 0.045, ink, 0.85, 0.04, 0);
      box(g, 0.34, 0.045, 0.045, ink, 0.72, 1.56, 0);
      box(g, 0.012, 0.1, 0.012, ink, lx, 1.46, 0);
      cyl(g, 0.06, 0.06, 0.03, lacDk, lx, 1.43, 0, 8);
      lit(cyl(g, 0.07, 0.125, 0.09, 0xffe7ad, lx, 1.34, 0, 8), 0xffe7ad);
      lit(cyl(g, 0.125, 0.125, 0.1, 0xffdc8f, lx, 1.24, 0, 8), 0xffdc8f);
      lit(cyl(g, 0.125, 0.07, 0.09, 0xffe7ad, lx, 1.15, 0, 8), 0xffe7ad);
      cyl(g, 0.06, 0.06, 0.03, lacDk, lx, 1.12, 0, 8);
      box(g, 0.025, 0.14, 0.025, lac, lx, 0.98, 0);
      return g;
    }
    case 'romanticism': {
      const st = 0xb3aea2, stDk = 0x969184, ivy = 0x4f8a4a, ivyDk = 0x3d7340;
      box(g, 1.8, 0.05, 0.7, 0x86a468);
      // one pier whole, carrying what is left of the arch; the other broken off
      box(g, 0.36, 0.36, 0.42, st, -0.62, 0.05);
      box(g, 0.33, 0.36, 0.4, stDk, -0.61, 0.41).rotation.y = 0.07;
      box(g, 0.35, 0.3, 0.42, st, -0.62, 0.77);
      for (let i = 0; i < 4; i++) {
        const a = Math.PI * (165 - i * 30) / 180;
        const m = box(g, 0.29, 0.17, i % 2 ? 0.36 : 0.4, i % 2 ? stDk : st, -0.14 + Math.cos(a) * 0.48, 1.07 + Math.sin(a) * 0.48 - 0.085, 0);
        m.rotation.z = a + Math.PI / 2;
      }
      box(g, 0.36, 0.4, 0.42, stDk, 0.34, 0.05);
      box(g, 0.33, 0.34, 0.4, st, 0.35, 0.45).rotation.y = -0.08;
      box(g, 0.3, 0.16, 0.36, stDk, 0.33, 0.8).rotation.z = 0.16;
      box(g, 0.26, 0.17, 0.22, st, 0.02, 0.05, 0.2).rotation.y = 0.5;
      // a broken column and a fallen drum
      box(g, 0.28, 0.06, 0.28, stDk, 0.72, 0.05, -0.08);
      cyl(g, 0.095, 0.105, 0.46, st, 0.72, 0.11, -0.08, 8);
      cyl(g, 0.1, 0.095, 0.07, stDk, 0.72, 0.56, -0.08, 8).rotation.z = 0.25;
      const drum = cyl(g, 0.095, 0.095, 0.28, st, 0.7, 0, 0.22, 8);
      drum.rotation.set(Math.PI / 2, 0, 1.2); drum.position.y = 0.145;
      // ivy
      box(g, 0.22, 0.34, 0.05, ivy, -0.68, 0.1, 0.21);
      box(g, 0.18, 0.36, 0.05, ivyDk, -0.55, 0.44, 0.21);
      box(g, 0.24, 0.24, 0.05, ivy, -0.66, 0.82, 0.21);
      box(g, 0.05, 0.6, 0.24, ivyDk, -0.81, 0.3, 0.02);
      box(g, 0.26, 0.1, 0.44, ivy, -0.42, 1.5, 0).rotation.z = 0.5;
      box(g, 0.14, 0.3, 0.05, ivyDk, -0.36, 1.2, 0.2);
      box(g, 0.2, 0.24, 0.05, ivy, 0.3, 0.12, 0.21);
      return g;
    }
    case 'impressionism': {
      const wh = 0xfbfaf4, leaf = 0x6fae6a, leafDk = 0x4f8f55, tz = -0.1;
      box(g, 1.72, 0.3, 0.42, wh);
      box(g, 1.8, 0.05, 0.5, 0xe2ded2, 0, 0.3);
      box(g, 1.62, 0.07, 0.32, leaf, 0, 0.34);
      for (const sx of [-1, 1]) box(g, 0.06, 1.3, 0.06, wh, sx * 0.74, 0.35, tz);
      box(g, 1.6, 0.06, 0.07, wh, 0, 1.62, tz);
      // diagonal lattice, clipped to the frame
      const W = 0.7, H = 1.24, y0 = 0.38;
      for (const c of [-0.5, 0, 0.5, 1.0]) for (const dir of [-1, 1]) {
        const u0 = Math.max(-W, -c), u1 = Math.min(W, H - c);
        bar(g, dir * u0, y0 + u0 + c, dir * u1, y0 + u1 + c, 0.035, 0.03, wh, tz + dir * 0.012);
      }
      const fl = [0xf4a6c0, 0xb9a0e0, 0xf7e08a, 0xffffff, 0x9cc7ea];
      const spots: [number, number][] = [[-0.5, 0.62], [-0.28, 1.02], [-0.56, 1.36], [-0.04, 0.7], [0.12, 1.3], [0.36, 0.92], [0.56, 1.42], [0.5, 0.58], [-0.12, 1.5]];
      spots.forEach(([x, y], i) => box(g, 0.13, 0.13, 0.09, fl[i % 5], x, y, tz + 0.06).rotation.z = i * 0.5);
      const leaves: [number, number][] = [[-0.4, 0.82], [-0.42, 1.2], [0.1, 1.02], [0.44, 1.18], [0.24, 0.56]];
      leaves.forEach(([x, y], i) => box(g, 0.2, 0.14, 0.05, i % 2 ? leaf : leafDk, x, y, tz + 0.035).rotation.z = 0.4 + i);
      for (const [x, c] of [[-0.6, 0], [-0.2, 2], [0.2, 1], [0.62, 4]] as [number, number][]) box(g, 0.12, 0.1, 0.12, fl[c], x, 0.4, 0.06);
      return g;
    }
    case 'modernism': {
      const chrome = 0xc8cfd6, black = 0x22262b;
      box(g, 1.8, 0.06, 0.5, black);
      for (const x of [-0.84, -0.26, 0.38, 0.84]) box(g, 0.045, 1.58, 0.045, chrome, x, 0.06);
      for (const y of [0.6, 1.1, 1.6]) box(g, 1.72, 0.045, 0.045, chrome, 0, y);
      box(g, 0.54, 0.46, 0.035, 0xd93a2b, -0.55, 1.14);
      box(g, 0.54, 0.46, 0.035, 0xf5f5f0, -0.55, 0.645);
      box(g, 0.42, 0.52, 0.035, 0x1f4fa3, 0.61, 0.08);
      box(g, 0.42, 0.46, 0.035, 0xf2c81e, 0.61, 1.14);
      const pane = new THREE.Mesh(boxGeo(0.6, 1.02, 0.02), GLASS);
      pane.position.set(0.06, 0.59, 0); pane.renderOrder = 2;
      g.add(pane);
      box(g, 0.74, 0.035, 0.42, black, 0.06, 1.33);
      box(g, 0.2, 0.2, 0.2, black, -0.55, 0.06, 0.1);
      ball(g, 0.1, chrome, -0.55, 0.36, 0.1);
      return g;
    }
    case 'contemporary': {
      const mag = 0xff3fa4, cyan = 0x35e0ff, yel = 0xffe23a, z = -0.13, t = 0.045;
      box(g, 1.72, 0.28, 0.5, 0x23262c);
      box(g, 1.76, 0.03, 0.54, 0x3a3f48, 0, 0.28);
      box(g, 1.62, 1.32, 0.05, 0x2b2f37, 0, 0.31, -0.2);
      const tube = (x1: number, y1: number, x2: number, y2: number, c: number) => lit(bar(g, x1, y1, x2, y2, t, t, c, z), c);
      tube(-0.72, 0.56, -0.22, 0.56, mag); tube(-0.22, 0.56, -0.47, 1.06, mag); tube(-0.47, 1.06, -0.72, 0.56, mag);
      tube(0.52, 1.5, 0.34, 1.04, yel); tube(0.34, 1.04, 0.64, 1.04, yel); tube(0.64, 1.04, 0.46, 0.5, yel);
      const r = new THREE.Mesh(geo('ring', () => new THREE.TorusGeometry(0.24, 0.024, 10, 40)), glow(cyan));
      r.position.set(-0.08, 1.2, z);
      g.add(r);
      lit(box(g, 0.62, t, t, cyan, -0.3, 0.31, 0.14), cyan).rotation.y = 0.25;
      lit(cyl(g, 0.026, 0.026, 0.86, 0xffffff, 0.74, 0.31, 0.1, 6), 0xffffff).rotation.z = -0.12;
      return g;
    }
    case 'popculture': {
      const black = 0x22262b, fz = 0.045;
      for (const sx of [-1, 1]) { box(g, 0.08, 0.5, 0.08, black, sx * 0.6, 0, 0); box(g, 0.14, 0.05, 0.56, black, sx * 0.6, 0, 0); }
      box(g, 1.8, 1.16, 0.08, black, 0, 0.46);
      box(g, 0.6, 1.02, 0.02, 0x2ec4f0, -0.53, 0.53, fz);
      box(g, 1.0, 0.48, 0.02, 0xf0468a, 0.32, 1.07, fz);
      box(g, 1.0, 0.48, 0.02, 0xffd23f, 0.32, 0.53, fz);
      for (const [x, y] of [[-0.68, 0.72], [-0.48, 0.72], [-0.58, 0.9]] as [number, number][]) disc(g, 0.07, 0.03, 0xffffff, x, y, fz + 0.005, 8);
      star(g, 10, 0.42, 0.66, 0.02, 0xffffff, -0.06, 1.1, fz + 0.012);
      star(g, 5, 0.27, 0.45, 0.02, 0xe8343a, -0.06, 1.09, fz + 0.034);
      box(g, 0.5, 0.24, 0.025, 0xffffff, 0.46, 0.66, fz + 0.005);
      prism(g, 0.12, 0.1, 0.025, 0xffffff, 0.3, 0.57, fz + 0.005, true);
      for (const x of [-0.6, 0, 0.6]) box(g, 0.12, 0.07, 0.18, black, x, 1.62, 0.07);
      return g;
    }
    case 'precolumbian': {
      const st = 0xa39582, stDk = 0x857862, turq = 0x2fb5a8;
      box(g, 1.8, 0.1, 0.72, stDk);
      for (const sx of [-1, 1]) {
        box(g, 0.6, 0.38, 0.64, st, sx * 0.58, 0.1);
        box(g, 0.64, 0.06, 0.68, stDk, sx * 0.58, 0.46);
        box(g, 0.44, 0.34, 0.54, st, sx * 0.5, 0.52);
        box(g, 0.48, 0.06, 0.58, stDk, sx * 0.5, 0.84);
        box(g, 0.1, 0.1, 0.03, turq, sx * 0.44, 0.98, 0.25);
      }
      box(g, 1.3, 0.22, 0.5, st, 0, 0.9);
      box(g, 1.36, 0.06, 0.54, stDk, 0, 1.12);
      box(g, 0.9, 0.2, 0.42, st, 0, 1.18);
      box(g, 0.96, 0.05, 0.46, stDk, 0, 1.38);
      box(g, 0.5, 0.18, 0.34, st, 0, 1.43);
      box(g, 0.56, 0.05, 0.38, stDk, 0, 1.61);
      box(g, 0.18, 0.16, 0.03, turq, 0, 0.93, 0.25);
      disc(g, 0.07, 0.03, 0xe0aa3a, 0, 1.28, 0.21, 8);
      box(g, 0.54, 0.09, 0.2, st, 0, 0.1, 0.24);
      return g;
    }
    case 'islamic': {
      const wh = 0xf4f1ea, blue = 0x1f5fa8, turq = 0x2fb5a8, pale = 0xbfe3ea, brass = 0xe0aa3a;
      box(g, 1.8, 0.08, 0.5, 0xdcd8cc);
      box(g, 0.82, 1.5, 0.06, blue, 0, 0.08, -0.14);
      box(g, 0.8, 0.22, 0.36, wh, 0, 1.36);
      for (const sx of [-1, 1]) {
        box(g, 0.46, 1.5, 0.36, wh, sx * 0.62, 0.08);
        bar(g, sx * 0.4, 0.72, sx * 0.3, 1.12, 0.1, 0.3, turq, 0.02);
        bar(g, sx * 0.3, 1.12, 0, 1.415, 0.1, 0.3, turq, 0.02);
        box(g, 0.11, 0.26, 0.28, wh, sx * 0.345, 1.1);
        box(g, 0.14, 0.1, 0.28, wh, sx * 0.22, 1.26);
        [blue, turq, pale, blue].forEach((c, i) => { const m = box(g, 0.2, 0.2, 0.02, c, sx * 0.62, 0.2 + i * 0.31, 0.184); if (i % 2) m.rotation.z = Math.PI / 4; });
      }
      box(g, 1.8, 0.07, 0.42, turq, 0, 1.58);
      for (let i = 0; i < 5; i++) box(g, 0.18, 0.1, 0.12, wh, -0.72 + i * 0.36, 1.65);
      box(g, 0.24, 0.24, 0.02, brass, 0, 0.5, -0.1);
      box(g, 0.24, 0.24, 0.022, brass, 0, 0.5, -0.1).rotation.z = Math.PI / 4;
      box(g, 0.014, 0.22, 0.014, brass, 0, 1.12, 0.02);
      cyl(g, 0.03, 0.075, 0.08, brass, 0, 1.04, 0.02, 8);
      lit(cyl(g, 0.075, 0.045, 0.1, 0xffd27a, 0, 0.94, 0.02, 8), 0xffd27a);
      cyl(g, 0.03, 0.02, 0.03, brass, 0, 0.91, 0.02, 6);
      return g;
    }
  }
  return null;
}

function stand(id: string): THREE.Group | null {
  const g = new THREE.Group();
  const stone = 0xf2eee6, trim = 0xd9d2c2, wood = 0x7a5433, woodDk = 0x5a3a24, navy = 0x3d4f6e, felt = 0x6f8f7d;
  if (id.startsWith('set_')) return periodSet(g, id.slice(4));
  switch (id) {
    case 'restroom': return restroom(g);
    case 'food_stand': return foodStand(g);
    case 'learning_center': return learningCenter(g);
    case 'kids_playground': return kidsPlayground(g);
    case 'staff_room': return staffRoom(g);
    case 'curator_desk': return curatorDesk(g);
    case 'research_desk': return researchDesk(g);
    case 'security_desk': return securityOffice(g);
    case 'camera': {
      // wall pieces are centred on their hanging point, back on z = 0: this one sits high and looks down
      const y = 0.5;
      box(g, 0.14, 0.18, 0.03, C.steel, 0, y - 0.09, 0.015);
      box(g, 0.04, 0.04, 0.2, C.ink, 0, y - 0.02, 0.12);
      const head = new THREE.Group();
      head.position.set(0, y - 0.03, 0.24); head.rotation.set(0.5, 0.4, 0);
      box(head, 0.14, 0.12, 0.28, C.white, 0, -0.06, 0.02);
      box(head, 0.17, 0.02, 0.34, C.steel, 0, 0.06, 0.04);
      cyl(head, 0.045, 0.045, 0.05, C.ink, 0, -0.025, 0.17, 10).rotation.x = Math.PI / 2;
      lit(box(head, 0.022, 0.022, 0.01, 0xff3b30, 0.045, 0.025, 0.162), 0xff3b30);
      g.add(head);
      return g;
    }
    case 'alarm': {
      box(g, 0.32, 0.42, 0.05, C.white, 0, -0.26, 0.025);
      box(g, 0.24, 0.12, 0.012, 0x1c2a24, 0, 0, 0.056);
      lit(box(g, 0.18, 0.03, 0.006, 0x4ade80, 0, 0.045, 0.064), 0x4ade80);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) box(g, 0.045, 0.032, 0.012, C.steel, (i - 1) * 0.07, -0.21 + j * 0.055, 0.056);
      // the siren above it
      box(g, 0.24, 0.06, 0.14, C.ink, 0, 0.24, 0.07);
      cyl(g, 0.06, 0.085, 0.1, C.red, 0, 0.3, 0.07, 8);
      lit(ball(g, 0.055, 0xff5a4f, 0, 0.42, 0.07), 0xff5a4f);
      return g;
    }
    case 'pedestal':
      box(g, 0.56, 0.06, 0.56, trim);
      box(g, 0.46, 0.8, 0.46, stone, 0, 0.06);
      box(g, 0.54, 0.04, 0.54, trim, 0, 0.86);
      box(g, 0.16, 0.07, 0.012, 0xfbfaf4, 0, 0.5, 0.236);
      return g;
    case 'plinth':
      box(g, 1.72, 0.08, 1.72, trim);
      box(g, 1.6, 0.18, 1.6, stone, 0, 0.08);
      box(g, 1.68, 0.04, 1.68, trim, 0, 0.26);
      box(g, 0.34, 0.1, 0.012, 0xfbfaf4, 0, 0.11, 0.806);
      return g;
    case 'table_case':
      for (const sx of [-0.8, 0.8]) for (const sz of [-0.3, 0.3]) box(g, 0.07, 0.64, 0.07, woodDk, sx, 0, sz);
      box(g, 1.78, 0.1, 0.78, wood, 0, 0.6);
      box(g, 1.66, 0.04, 0.66, felt, 0, 0.7);
      glass(g, 1.72, 0.42, 0.72, 0.74);
      return g;
    case 'vitrine':
      box(g, 2.8, 0.08, 0.82, 0x2c3a52);
      box(g, 2.74, 0.6, 0.76, navy, 0, 0.08);
      box(g, 2.8, 0.04, 0.82, 0x2c3a52, 0, 0.68);
      glass(g, 2.74, 0.84, 0.76, 0.72);
      return g;
    case 'island_case':
      box(g, 1.74, 0.08, 1.74, woodDk);
      box(g, 1.66, 0.54, 1.66, wood, 0, 0.08);
      box(g, 1.72, 0.04, 1.72, woodDk, 0, 0.62);
      glass(g, 1.66, 0.8, 1.66, 0.66);
      return g;
    case 'sanitizer':
      cyl(g, 0.16, 0.18, 0.04, 0x8d949c, 0, 0, 0, 10);
      cyl(g, 0.03, 0.03, 0.86, 0xb9c0c8, 0, 0.04, 0, 6);
      box(g, 0.18, 0.26, 0.12, 0xffffff, 0, 0.84, 0.04);
      box(g, 0.1, 0.08, 0.02, 0x4aa3df, 0, 0.94, 0.105);
      box(g, 0.05, 0.04, 0.06, 0x8d949c, 0, 0.82, 0.12);
      return g;
    case 'bin':
      cyl(g, 0.2, 0.17, 0.5, 0x3f6f58, 0, 0, 0, 10);
      cyl(g, 0.22, 0.22, 0.05, 0x2f5645, 0, 0.5, 0, 10);
      cyl(g, 0.12, 0.12, 0.02, 0x1c2a24, 0, 0.55, 0, 8);
      return g;
    case 'restore_desk': {
      for (const sx of [-0.82, 0.82]) for (const sz of [-0.3, 0.3]) box(g, 0.07, 0.7, 0.07, woodDk, sx, 0, sz);
      box(g, 1.8, 0.07, 0.8, wood, 0, 0.7);
      // a canvas on a small easel, jars, and a work lamp
      const easel = box(g, 0.5, 0.6, 0.04, 0xf6efe0, -0.4, 0.8, -0.12);
      easel.rotation.x = -0.25;
      box(g, 0.34, 0.4, 0.01, 0x7fb3a6, -0.4, 0.9, -0.09).rotation.x = -0.25;
      for (const [x, c] of [[0.1, 0xc8453b], [0.24, 0x3f8fd0], [0.38, 0xe0b030]] as [number, number][]) cyl(g, 0.045, 0.045, 0.1, c, x, 0.77, 0.2, 6);
      cyl(g, 0.02, 0.02, 0.5, 0x3a4650, 0.7, 0.77, -0.2, 5);
      const shade = cyl(g, 0.05, 0.14, 0.14, 0xf0b23c, 0.62, 1.2, -0.14, 8);
      shade.rotation.z = -0.5;
      box(g, 0.34, 0.03, 0.26, 0xdfe6ea, 0.3, 0.77, -0.1);
      return g;
    }
  }
  return null;
}

const shelf = new Map<string, Slab[]>();
/** any piece of furniture: display stands and the newer items are built here, the rest by the model library */
export function buildFurniture(def: DecorDef): THREE.Group {
  let ready = shelf.get(def.id);
  if (!ready) {
    const own = stand(def.id) ?? buildKit(def.id);
    if (own) { ready = bake(own); shelf.set(def.id, ready); }
  }
  if (ready) return unbake(ready);
  const g = buildDecor(def);
  if (!def.scale) return g;
  const wrap = new THREE.Group();
  g.scale.set(def.scale[0], def.scale[1], def.scale[2]);
  wrap.add(g);
  return wrap;
}

export type StaffRole = 'janitor' | 'guard' | 'restorer' | 'curator' | 'researcher';
const STAFF_SKIN = [0xf3cfae, 0xe8b88f, 0xd39a6a, 0xa9744f, 0x7a4f35];
const STAFF_HAIR = [0x2a1c14, 0x5a3a1c, 0x8a5a26, 0xd9b45a, 0x9a9a9a];
const STAFF_LOOK: Record<StaffRole, { coat: number; legs: number; sleeve?: number }> = {
  guard: { coat: 0x26365c, legs: 0x1a2540 },
  janitor: { coat: 0x2f8f83, legs: 0x1f5f58 },
  restorer: { coat: 0xf2eee6, legs: 0x5b6470, sleeve: 0x8fb4c9 },
  curator: { coat: 0x2f5a44, legs: 0x2e3338 },
  researcher: { coat: 0xf7f9fa, legs: 0x3d4f6e },
};

/** a member of staff: dressed for the job, with hip-pivoted legs for walking; `seed` varies skin and hair */
export function buildStaff(role: StaffRole, seed = 0): Walker {
  const plain = String(role).replace(/s$/, '');                                          // the old plural ids still work
  const r: StaffRole = plain in STAFF_LOOK ? plain as StaffRole : 'guard';
  const h = Math.imul(Math.floor(Math.abs(seed) * 9973) + 1, 0x9e3779b1) >>> 0;
  const skin = STAFF_SKIN[(h >>> 4) % STAFF_SKIN.length], hair = STAFF_HAIR[(h >>> 12) % STAFF_HAIR.length], bun = ((h >>> 20) & 1) === 1;
  const { coat, legs: dark, sleeve = coat } = STAFF_LOOK[r];
  const ink = 0x1c2026, cream = 0xf2eee6, brass = 0xf0b23c;
  const group = new THREE.Group();
  const body = new THREE.Group();
  // built in body space, then hung from the neck so it can turn
  const head = new THREE.Group(), face = new THREE.Group();
  head.position.y = NECK_Y; face.position.y = -NECK_Y; head.add(face); body.add(head);
  box(body, 0.24, 0.26, 0.16, coat, 0, 0.24);
  const arms: THREE.Group[] = [];
  for (const k of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(k * 0.15, 0.48, 0);
    box(arm, 0.06, 0.2, 0.09, sleeve, 0, -0.19);
    box(arm, 0.05, 0.05, 0.07, skin, 0, -0.24);
    body.add(arm); arms.push(arm);
    box(face, 0.02, 0.026, 0.012, ink, k * 0.04, 0.585, 0.093);                          // eyes
  }
  ball(face, 0.1, skin, 0, 0.6, 0);
  if (r === 'guard' || r === 'janitor') ball(face, 0.102, hair, 0, 0.6, -0.03, 0.8);
  else ball(face, 0.104, hair, 0, 0.628, -0.018, 0.86);
  switch (r) {
    case 'guard':
      box(body, 0.25, 0.04, 0.17, 0x111827, 0, 0.24);                                    // belt
      cyl(face, 0.105, 0.11, 0.05, dark, 0, 0.66, 0, 8);
      box(face, 0.14, 0.015, 0.08, dark, 0, 0.655, 0.1);
      box(body, 0.05, 0.05, 0.01, brass, 0.06, 0.4, 0.085);                              // badge
      break;
    case 'janitor':
      box(body, 0.25, 0.04, 0.17, cream, 0, 0.24);                                       // apron tie
      cyl(face, 0.105, 0.105, 0.035, cream, 0, 0.67, 0, 8);
      cyl(body, 0.012, 0.012, 0.62, 0x8a6a4a, 0.2, 0.02, 0.07, 5);                       // mop
      box(body, 0.14, 0.04, 0.08, 0xdfe6ea, 0.2, 0, 0.07);
      break;
    case 'restorer':
      box(body, 0.2, 0.3, 0.014, 0xd9c7a3, 0, 0.2, 0.082);                               // apron, with smudges
      box(body, 0.21, 0.03, 0.17, 0xd9c7a3, 0, 0.3);
      box(body, 0.05, 0.04, 0.016, 0xc8453b, -0.04, 0.38, 0.083);
      box(body, 0.04, 0.05, 0.016, 0x3f8fd0, 0.05, 0.31, 0.083);
      box(body, 0.045, 0.035, 0.016, 0xe0b030, -0.02, 0.25, 0.083);
      cyl(body, 0.01, 0.01, 0.17, 0x8a6a4a, 0.15, 0.25, 0.06, 5).rotation.x = 0.35;      // brush
      box(body, 0.026, 0.045, 0.026, 0xc8453b, 0.15, 0.41, 0.092).rotation.x = 0.35;
      break;
    case 'curator':
      box(body, 0.08, 0.14, 0.012, cream, 0, 0.36, 0.08);                                // shirt and tie
      box(body, 0.028, 0.11, 0.016, 0xb23a3a, 0, 0.37, 0.08);
      box(face, 0.19, 0.022, 0.02, ink, 0, 0.59, 0.092);                                 // glasses
      box(body, 0.14, 0.18, 0.02, 0x8a6a4a, -0.1, 0.25, 0.1).rotation.x = -0.3;          // clipboard
      box(body, 0.11, 0.14, 0.022, 0xfbfaf4, -0.1, 0.262, 0.103).rotation.x = -0.3;
      break;
    case 'researcher':
      box(body, 0.25, 0.07, 0.17, coat, 0, 0.17);                                        // the coat hangs lower
      box(body, 0.08, 0.1, 0.012, 0x2f8f83, 0, 0.4, 0.08);
      box(body, 0.012, 0.3, 0.012, 0xcfd6dc, 0, 0.18, 0.083);
      box(body, 0.05, 0.014, 0.014, 0x3f8fd0, 0.075, 0.4, 0.082);                        // pens in the pocket
      box(body, 0.14, 0.17, 0.028, 0x3f8fd0, -0.1, 0.25, 0.1).rotation.x = -0.25;        // folder
      if (bun) ball(face, 0.048, hair, 0, 0.71, -0.06);
      break;
  }
  if (bun && r === 'restorer') ball(face, 0.048, hair, 0, 0.71, -0.06);
  group.add(body);
  const legs: THREE.Group[] = [];
  for (const x of [-0.06, 0.06]) {
    const hip = new THREE.Group();
    hip.position.set(x, 0.24, 0);
    box(hip, 0.09, 0.24, 0.1, dark, 0, -0.24);
    group.add(hip);
    legs.push(hip);
  }
  return { group, legL: legs[0], legR: legs[1], body, head, armL: arms[0], armR: arms[1] };
}
