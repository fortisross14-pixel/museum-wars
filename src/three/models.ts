/* ============================================================
   MODELS — procedural low-poly meshes for the museum diorama.

   Everything is authored from a handful of shared unit geometries
   (box, frustum, cylinder, ball, lathe...) and then BAKED: all the
   parts of one piece are merged into at most four meshes that use
   four module-level materials (matte / shiny / glow share their
   material across the whole game and carry colour per vertex; glass
   is one translucent material). A 40-part statue-on-a-plinth is
   therefore 1-3 draw calls, and the baked geometry is cached per
   artifact id / decor id / visitor look, so rebuilding a room only
   creates new Mesh wrappers.

   Conventions: origin on the floor at the tile centre, +Y up,
   front faces +Z. 1 unit = 1 tile.
   ============================================================ */
import * as THREE from 'three';
import type { Artifact, DecorDef, StyleId } from '../data/types';
import { paintingCanvas } from './paintings';

/* ============================================================
   RNG
   ============================================================ */
type Rng = () => number;
function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function mulberry32(seed: number): Rng {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rr = (r: Rng, a: number, b: number) => a + (b - a) * r();
const ri = (r: Rng, a: number, b: number) => Math.floor(a + (b - a + 1) * r());
const pick = <T,>(r: Rng, arr: readonly T[]): T => arr[Math.floor(r() * arr.length)];
const TAU = Math.PI * 2;

/* ============================================================
   AUTHORING MATERIALS — just a colour + a surface kind
   ============================================================ */
type Kind = 'matte' | 'shiny' | 'glow' | 'glass';
interface Mat { c: THREE.Color; k: Kind; hex: number }
const matCache = new Map<string, Mat>();
function M(hex: number, k: Kind = 'matte'): Mat {
  const key = k + hex;
  let m = matCache.get(key);
  if (!m) { m = { c: new THREE.Color(hex), k, hex }; matCache.set(key, m); }
  return m;
}
/** same hue, lighter (>0) or darker (<0) */
function tint(m: Mat, amt: number, k: Kind = m.k): Mat {
  const t = amt >= 0 ? 255 : 0, a = Math.abs(amt);
  const ch = (sh: number) => Math.round(((m.hex >> sh) & 255) * (1 - a) + t * a);
  return M((ch(16) << 16) | (ch(8) << 8) | ch(0), k);
}

/* the real, shared render materials */
const MAT_MATTE = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const MAT_SHINY = new THREE.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 55, specular: 0x777777 });
const MAT_GLOW = new THREE.MeshBasicMaterial({ vertexColors: true });
const MAT_GLASS = new THREE.MeshLambertMaterial({ color: 0xcfe8f0, transparent: true, opacity: 0.22, depthWrite: false });
const MAT_RING = new THREE.MeshBasicMaterial({ color: 0xffd35a, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
const RENDER_MAT: Record<Kind, THREE.Material> = { matte: MAT_MATTE, shiny: MAT_SHINY, glow: MAT_GLOW, glass: MAT_GLASS };
const DUMMY = new THREE.MeshBasicMaterial();

/* ============================================================
   SHARED UNIT GEOMETRIES
   ============================================================ */
const geoCache = new Map<string, THREE.BufferGeometry>();
function G(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) { g = make(); geoCache.set(key, g); }
  return g;
}
const q = (n: number) => Math.round(n * 100) / 100;

type O = THREE.Object3D;
function mesh(p: O, g: THREE.BufferGeometry, m: Mat): THREE.Mesh {
  const o = new THREE.Mesh(g, DUMMY);
  o.userData.m = m;
  p.add(o);
  return o;
}
/** box, `y` = its underside */
function box(p: O, w: number, h: number, d: number, m: Mat, x = 0, y = 0, z = 0): THREE.Mesh {
  const o = mesh(p, G('box', () => new THREE.BoxGeometry(1, 1, 1)), m);
  o.scale.set(w, h, d); o.position.set(x, y + h / 2, z);
  return o;
}
/** rectangular frustum: base w x d at `y`, top = ratio x base */
function frustum(p: O, w: number, h: number, d: number, ratio: number, m: Mat, x = 0, y = 0, z = 0): THREE.Mesh {
  const k = q(ratio);
  const o = mesh(p, G('fr' + k, () => new THREE.CylinderGeometry(k * Math.SQRT1_2, Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4)), m);
  o.scale.set(w, h, d); o.position.set(x, y + h / 2, z);
  return o;
}
/** cylinder / cone, `y` = its underside */
function cyl(p: O, rt: number, rb: number, h: number, m: Mat, x = 0, y = 0, z = 0, sides = 8): THREE.Mesh {
  const big = Math.max(rt, rb, 1e-4);
  const kt = q(rt / big), kb = q(rb / big);
  const o = mesh(p, G(`cy${kt}_${kb}_${sides}`, () => new THREE.CylinderGeometry(kt, kb, 1, sides, 1)), m);
  o.scale.set(big, h, big); o.position.set(x, y + h / 2, z);
  return o;
}
/** faceted ball, x/y/z = its centre */
function ball(p: O, r: number, m: Mat, x = 0, y = 0, z = 0, sy = 1, sz = 1, detail = 1): THREE.Mesh {
  const o = mesh(p, G('ico' + detail, () => new THREE.IcosahedronGeometry(1, detail)), m);
  o.scale.set(r, r * sy, r * sz); o.position.set(x, y, z);
  return o;
}
function gem(p: O, r: number, m: Mat, x = 0, y = 0, z = 0, sy = 1): THREE.Mesh {
  const o = mesh(p, G('oct', () => new THREE.OctahedronGeometry(1, 0)), m);
  o.scale.set(r, r * sy, r); o.position.set(x, y, z);
  return o;
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
type V3 = readonly [number, number, number];
/** tapered rod from a to b */
function limb(p: O, a: V3, b: V3, r0: number, r1: number, m: Mat, sides = 5): THREE.Mesh {
  _a.set(a[0], a[1], a[2]); _b.set(b[0], b[1], b[2]);
  const len = Math.max(1e-4, _a.distanceTo(_b));
  const o = cyl(p, r1, r0, len, m, 0, 0, 0, sides);
  o.position.copy(_a).add(_b).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(_up, _b.sub(_a).normalize());
  return o;
}
/** lathe from a flat [r, y, r, y...] profile */
function lathe(p: O, pts: number[], m: Mat, x = 0, y = 0, z = 0, sides = 8): THREE.Mesh {
  const key = 'la' + sides + ':' + pts.map(q).join(',');
  const o = mesh(p, G(key, () => {
    const v: THREE.Vector2[] = [];
    for (let i = 0; i < pts.length; i += 2) v.push(new THREE.Vector2(Math.max(0, pts[i]), pts[i + 1]));
    return new THREE.LatheGeometry(v, sides);
  }), m);
  o.position.set(x, y, z);
  return o;
}
/** lathe whose segments can change colour (painted bands) */
function latheBands(p: O, pts: number[], mats: Mat[], x = 0, y = 0, z = 0, sides = 8) {
  let start = 0;
  const n = pts.length / 2 - 1;
  for (let i = 1; i <= n; i++) {
    if (i === n || mats[Math.min(i, mats.length - 1)] !== mats[Math.min(start, mats.length - 1)]) {
      lathe(p, pts.slice(start * 2, i * 2 + 2), mats[Math.min(start, mats.length - 1)], x, y, z, sides);
      start = i;
    }
  }
}
/** torus in the XY plane (axis = Z) */
function torus(p: O, R: number, r: number, m: Mat, x = 0, y = 0, z = 0, arc = TAU, tub = 10, rad = 5): THREE.Mesh {
  const k = q(r / R), a = q(arc);
  const o = mesh(p, G(`to${k}_${a}_${tub}_${rad}`, () => new THREE.TorusGeometry(1, k, rad, tub, a)), m);
  o.scale.setScalar(R); o.position.set(x, y, z);
  return o;
}
function sub(p: O, x = 0, y = 0, z = 0, ry = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z); g.rotation.y = ry;
  p.add(g);
  return g;
}

/* ============================================================
   BAKING
   ============================================================ */
interface Part { geo: THREE.BufferGeometry; kind: Kind }
interface Raw { pos: Float32Array; nor: Float32Array }
const rawCache = new WeakMap<THREE.BufferGeometry, Raw>();
function rawOf(g: THREE.BufferGeometry): Raw {
  let raw = rawCache.get(g);
  if (!raw) {
    const ni = g.index ? g.toNonIndexed() : g;
    raw = { pos: ni.getAttribute('position').array as Float32Array, nor: ni.getAttribute('normal').array as Float32Array };
    rawCache.set(g, raw);
  }
  return raw;
}
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();
/** merge every authored mesh under `src` into one geometry per surface kind */
function bakeParts(src: O): Part[] {
  src.updateMatrixWorld(true);
  const buckets: Partial<Record<Kind, { pos: number[]; nor: number[]; col: number[] }>> = {};
  src.traverse(o => {
    const m = o.userData.m as Mat | undefined;
    if (!m || !(o as THREE.Mesh).isMesh) return;
    const raw = rawOf((o as THREE.Mesh).geometry);
    const b = (buckets[m.k] ??= { pos: [], nor: [], col: [] });
    const mw = o.matrixWorld;
    _nm.getNormalMatrix(mw);
    const flip = mw.determinant() < 0;
    const n = raw.pos.length / 3;
    for (let t = 0; t < n; t += 3) {
      for (let k = 0; k < 3; k++) {
        const i = (t + (flip ? 2 - k : k)) * 3;
        _v.set(raw.pos[i], raw.pos[i + 1], raw.pos[i + 2]).applyMatrix4(mw);
        _n.set(raw.nor[i], raw.nor[i + 1], raw.nor[i + 2]).applyMatrix3(_nm).normalize();
        b.pos.push(_v.x, _v.y, _v.z); b.nor.push(_n.x, _n.y, _n.z);
        if (m.k !== 'glass') b.col.push(m.c.r, m.c.g, m.c.b);
      }
    }
  });
  const parts: Part[] = [];
  for (const kind of ['matte', 'shiny', 'glow', 'glass'] as const) {
    const b = buckets[kind];
    if (!b) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    if (kind !== 'glass') geo.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    parts.push({ geo, kind });
  }
  return parts;
}
function instantiate(parts: Part[], into: THREE.Group = new THREE.Group()): THREE.Group {
  for (const p of parts) {
    const o = new THREE.Mesh(p.geo, RENDER_MAT[p.kind]);
    if (p.kind === 'matte' || p.kind === 'shiny') { o.castShadow = true; o.receiveShadow = true; }
    if (p.kind === 'glass') o.renderOrder = 2;
    into.add(o);
  }
  return into;
}
const partCache = new Map<string, Part[]>();
function cached(key: string, build: () => O): Part[] {
  let parts = partCache.get(key);
  if (!parts) { parts = bakeParts(build()); partCache.set(key, parts); }
  return parts;
}

/* ============================================================
   PALETTE
   ============================================================ */
const C = {
  gold: M(0xe8b830, 'shiny'), goldDk: M(0xb8861e, 'shiny'), silver: M(0xcfd6dc, 'shiny'), bronze: M(0x8f6a3c, 'shiny'),
  verdigris: M(0x5f8f7c, 'shiny'), brass: M(0xcfa64a, 'shiny'), steel: M(0xaeb8c2, 'shiny'), iron: M(0x4d5058, 'shiny'),
  jade: M(0x6fbf8f, 'shiny'), turq: M(0x3fc1b8, 'shiny'), lapis: M(0x3a6fd0, 'shiny'), cobalt: M(0x2a4fb0, 'shiny'),
  terra: M(0xc4673f), ivory: M(0xefe5c8), alabaster: M(0xf3e9d6), marble: M(0xf1ede5), plaster: M(0xe6e2da),
  sandstone: M(0xd2ab78), limestone: M(0xddd0b0), stone: M(0xb5ad9c), granite: M(0x5c5f68), basalt: M(0x45464d),
  wood: M(0x9a6a40), woodDk: M(0x5e3f26), woodLt: M(0xc49a6a), lacquer: M(0xa52a22, 'shiny'), black: M(0x26262b, 'shiny'),
  glassy: M(0xa8dce8, 'shiny'), coral: M(0xe86a5a), porcelain: M(0xf4f6f8, 'shiny'), celadon: M(0xa9cdb5, 'shiny'),
  white: M(0xf6f4ee), paper: M(0xf1e4c0), papyrus: M(0xd9bf7f), ink: M(0x2c2622), dark: M(0x3a4048),
  red: M(0xd4382a), blue: M(0x2f6fc0), green: M(0x4a9a5a), yellow: M(0xf2c21e), pink: M(0xf06a9a), orange: M(0xf08a2a),
  purple: M(0x8a4ac0), teal: M(0x2ab0a0), cream: M(0xf2e9d4), velvet: M(0x7a2238), navy: M(0x27356a),
  leaf: M(0x4f9a52), leafDk: M(0x3a7a44), leafLt: M(0x7fc06a), pot: M(0xc9704a), water: M(0x6fc0e0, 'shiny'),
  skin: M(0xe8b88a),
};
const TRIM = [0x9a9488, 0x5fa35a, 0x3f8fd0, 0xa060d8, 0xe8b830, 0xe8504a];
function rarityOf(score: number): number {
  return score >= 200 ? 5 : score >= 100 ? 4 : score >= 50 ? 3 : score >= 20 ? 2 : score >= 10 ? 1 : 0;
}

const NAME_MATS: [RegExp, Mat][] = [
  [/gold|gilt|gilded|tumbaga/, C.gold], [/silver|denarii|chrome/, C.silver], [/brass|astrolabe/, C.brass],
  [/stainless|steel|mirror form/, C.steel], [/\biron\b/, C.iron], [/bronze/, C.bronze],
  [/turquoise/, C.turq], [/jade|green head/, C.jade], [/celadon/, C.celadon],
  [/lapis|faience|nile blue|blue-and-white|cobalt/, C.lapis],
  [/porcelain|moon jar|white/, C.porcelain], [/alabaster/, C.alabaster],
  [/marble|carrara/, C.marble], [/plaster|stucco|cast\b/, C.plaster],
  [/basalt|volcanic|granodiorite|rosetta|black-figure|black glaze|obsidian/, C.basalt], [/granite/, C.granite],
  [/sandstone/, C.sandstone], [/limestone/, C.limestone], [/stone|carved fragment|architectural/, C.stone],
  [/ivory|bone|walrus|whalebone|horn|shell|netsuke/, C.ivory],
  [/lacquer/, C.lacquer], [/sandalwood|oak|wood/, C.wood],
  [/terracotta|earthenware|clay|ceramic|pottery|stoneware|red-figure|lustreware|maiolica/, C.terra],
  [/crystal|glass/, C.glassy], [/coral/, C.coral],
];
const STYLE_MATS: Record<StyleId, Mat[]> = {
  egyptian: [C.sandstone, C.limestone, C.granite, C.gold, C.lapis],
  classical: [C.marble, C.marble, C.bronze, C.terra],
  medieval: [C.stone, C.wood, C.ivory, C.gold],
  renaissance: [C.marble, C.bronze, C.marble],
  baroque: [C.marble, C.bronze, C.gold],
  asian: [C.bronze, C.jade, C.verdigris, C.wood, C.celadon],
  romanticism: [C.bronze, C.marble],
  impressionism: [C.bronze, C.plaster],
  modernism: [C.bronze, C.steel, C.marble, M(0xd4382a, 'shiny'), M(0x2f6fc0, 'shiny'), C.black],
  contemporary: [M(0xf06a9a, 'shiny'), M(0xf08a2a, 'shiny'), M(0x2ab0a0, 'shiny'), C.steel, M(0xf2c21e, 'shiny'), M(0x8a4ac0, 'shiny'), C.white],
  popculture: [M(0xf06a9a, 'shiny'), M(0xf2c21e, 'shiny'), M(0x2f8fe0, 'shiny'), M(0xd4382a, 'shiny'), M(0x3ac08a, 'shiny')],
  precolumbian: [C.stone, C.terra, C.jade, C.basalt, C.gold],
  islamic: [C.brass, C.turq, C.cobalt, C.ivory],
};
/** accent colours for painted / inlaid detail, by style */
const STYLE_ACCENT: Record<StyleId, Mat[]> = {
  egyptian: [C.lapis, C.gold, C.turq, C.red], classical: [C.terra, C.black, C.gold], medieval: [C.red, C.blue, C.gold],
  renaissance: [C.gold, C.red, C.navy], baroque: [C.gold, C.velvet], asian: [C.red, C.gold, C.cobalt, C.jade],
  romanticism: [C.gold, C.navy], impressionism: [C.pink, C.blue, C.leafLt], modernism: [C.red, C.yellow, C.blue, C.black],
  contemporary: [C.pink, C.orange, C.teal, C.yellow], popculture: [C.pink, C.yellow, C.blue, C.red, C.teal],
  precolumbian: [C.turq, C.red, C.gold, C.jade], islamic: [C.turq, C.cobalt, C.gold, C.white],
};

/** everything a content builder needs */
interface Cx {
  art: Artifact; n: string; r: Rng;
  m: Mat; m2: Mat; rar: number;
  /** space available: width (x), height (y), depth (z) */
  w: number; h: number; d: number;
}
function mainMat(art: Artifact, n: string, r: Rng): Mat {
  for (const [re, m] of NAME_MATS) if (re.test(n)) return m === C.bronze && r() < 0.3 ? C.verdigris : m;
  return pick(r, STYLE_MATS[art.style] ?? STYLE_MATS.classical);
}

/* ============================================================
   DISPLAY FURNITURE
   ============================================================ */
const PLINTH_BODY: Record<StyleId, number> = {
  egyptian: 0xe6d6b0, classical: 0xf2eee6, medieval: 0x8f8170, renaissance: 0x75523a, baroque: 0x643c40,
  asian: 0x3a3a42, romanticism: 0x56627a, impressionism: 0xe6ecf0, modernism: 0xfafafa, contemporary: 0xfafafa,
  popculture: 0xffe070, precolumbian: 0xdcc6a2, islamic: 0xe9e2d2,
};
const GREY = M(0xb7b3aa), GREY_DK = M(0x9c988f), POST = M(0x3a4650), LABEL = M(0xfbfaf4);

/** a plinth / pedestal body whose trim colour shows the rarity. Top at y = h. */
function plinth(g: O, w: number, h: number, d: number, art: Artifact) {
  const rar = rarityOf(art.score);
  if (rar === 0) {
    box(g, w, h, d, GREY);
    box(g, w + 0.03, 0.035, d + 0.03, GREY_DK);
    return;
  }
  const trim = rar >= 4 ? C.gold : M(TRIM[rar]);
  const body = M(PLINTH_BODY[art.style] ?? 0xf2eee6);
  const sk = Math.min(0.05, h * 0.25), cap = Math.min(0.04, h * 0.2);
  box(g, Math.min(0.84, w + 0.05), sk, Math.min(0.84, d + 0.05), trim);
  box(g, w, h - sk - cap, d, body, 0, sk);
  box(g, Math.min(0.84, w + 0.035), cap, Math.min(0.84, d + 0.035), trim, 0, h - cap);
  if (h > 0.24) {
    // little label on the front
    box(g, Math.min(0.16, w * 0.4), 0.06, 0.012, LABEL, 0, sk + (h - sk - cap) * 0.55, d / 2);
    if (rar >= 3) box(g, w + 0.012, 0.025, d + 0.012, trim, 0, sk + (h - sk - cap) * 0.3);
    if (rar === 5) box(g, w + 0.014, 0.05, d + 0.014, M(TRIM[5]), 0, sk + (h - sk - cap) * 0.78);
  }
}
/** glass box sitting at `y`, with thin dark posts so it reads at a distance */
function glassCase(g: O, w: number, h: number, d: number, y: number, lid: Mat = POST) {
  const o = box(g, w, h, d, M(0xcfe8f0, 'glass'), 0, y);
  o.userData.glass = true;
  const t = 0.014;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, t, h, t, POST, sx * (w / 2 - t / 2), y, sz * (d / 2 - t / 2));
  for (const sz of [-1, 1]) box(g, w, t, t, lid, 0, y + h - t, sz * (d / 2 - t / 2));
  for (const sx of [-1, 1]) box(g, t, t, d, lid, sx * (w / 2 - t / 2), y + h - t, 0);
}
/** velvet cushion, top at about y + h */
function cushion(g: O, w: number, d: number, y: number, m: Mat): number {
  const h = 0.045;
  frustum(g, w, h, d, 0.86, m, 0, y);
  frustum(g, w * 0.86, 0.012, d * 0.86, 0.8, tint(m, 0.12), 0, y + h);
  return y + h + 0.012;
}
/** small T-shaped object mount */
function mount(g: O, y: number, h: number, m: Mat = C.dark) {
  cyl(g, 0.05, 0.065, 0.02, m, 0, y, 0, 8);
  cyl(g, 0.012, 0.012, h, m, 0, y, 0, 5);
}

/* ============================================================
   HUMAN FIGURES — authored at unit height, then scaled
   ============================================================ */
interface Fig {
  m: Mat; m2: Mat;
  robe?: boolean; tunic?: boolean;
  /** 0 down, 1 one raised, 2 both raised, 3 none, 4 hand on hip + one forward, 5 crossed on the chest, 6 out wide */
  arms?: number;
  /** 0 none, 1 plain, 2 nemes, 3 tall crown, 4 crested helmet, 5 halo, 6 topknot, 7 wide hat, 8 beaked helm, 9 hair */
  head?: number;
  /** 0 none, 1 spear, 2 disc, 3 staff + orb, 4 sword, 5 scroll */
  hold?: number;
  wings?: boolean;
  stride?: number;
  bulk?: number;
  lean?: number;
}
function headGear(g: O, kind: number, f: Fig, hy: number, hr: number) {
  const { m, m2 } = f;
  if (kind === 2) { // nemes: striped cloth flaring to the shoulders
    frustum(g, hr * 2.5, hr * 1.5, hr * 2.1, 0.62, m2, 0, hy - hr * 0.2, -hr * 0.15);
    for (const s of [-1, 1]) frustum(g, hr * 0.8, hr * 1.7, hr * 0.5, 0.7, m2, s * hr * 0.95, hy - hr * 1.8, hr * 0.15).rotation.z = s * 0.12;
    box(g, hr * 2.0, hr * 0.22, hr * 0.3, tint(m2, 0.35), 0, hy + hr * 0.35, hr * 0.82);
    box(g, hr * 0.35, hr * 0.9, hr * 0.3, m2, 0, hy - hr * 1.7, hr * 0.75); // beard
  } else if (kind === 3) { // tall crown
    frustum(g, hr * 1.5, hr * 1.9, hr * 1.5, 1.25, m2, 0, hy + hr * 0.45);
    box(g, hr * 2.0, hr * 0.25, hr * 2.0, tint(m2, 0.3), 0, hy + hr * 0.5);
  } else if (kind === 4) { // helmet + crest
    ball(g, hr * 1.12, m2, 0, hy + hr * 0.12, 0, 0.95);
    box(g, hr * 0.28, hr * 1.0, hr * 2.4, C.red, 0, hy + hr * 0.75, -hr * 0.2);
    box(g, hr * 0.3, hr * 1.2, hr * 0.25, m2, 0, hy - hr * 0.7, hr * 0.95);
  } else if (kind === 5) { // halo
    const o = cyl(g, hr * 1.9, hr * 1.9, hr * 0.12, C.gold, 0, 0, 0, 12);
    o.rotation.x = Math.PI / 2; o.position.set(0, hy + hr * 0.1, -hr * 0.9);
    ball(g, hr * 1.06, m2, 0, hy + hr * 0.15, -hr * 0.2);
  } else if (kind === 6) { // topknot / ushnisha
    ball(g, hr * 1.05, m2, 0, hy + hr * 0.18, -hr * 0.12, 0.9);
    ball(g, hr * 0.45, m2, 0, hy + hr * 1.1, -hr * 0.1);
  } else if (kind === 7) { // wide hat
    cyl(g, hr * 1.9, hr * 1.9, hr * 0.14, m2, 0, hy + hr * 0.55, 0, 8);
    cyl(g, hr * 0.85, hr * 1.0, hr * 0.9, m2, 0, hy + hr * 0.65, 0, 8);
  } else if (kind === 8) { // eagle-beak helm
    ball(g, hr * 1.2, m2, 0, hy + hr * 0.15, -hr * 0.05);
    const b = cyl(g, 0, hr * 0.55, hr * 1.3, C.gold, 0, 0, 0, 4);
    b.rotation.x = Math.PI / 2.4; b.position.set(0, hy + hr * 0.5, hr * 1.2);
    for (let i = -2; i <= 2; i++) box(g, hr * 0.3, hr * 1.6, hr * 0.12, i % 2 ? C.red : C.green, i * hr * 0.42, hy + hr * 0.8, -hr * 1.0).rotation.x = -0.35;
  } else if (kind === 9) { // cap of hair
    ball(g, hr * 1.1, m2, 0, hy + hr * 0.2, -hr * 0.22, 0.95);
  }
  if (kind !== 0 && kind !== 1) return;
  if (kind === 1 && m !== m2) return;
}
/** standing figure, feet at y = 0, about 1 unit tall, facing +Z */
function standingFigure(p: O, f: Fig, r: Rng): THREE.Group {
  const g = sub(p);
  const { m, m2 } = f, bulk = f.bulk ?? 1, st = f.stride ?? 0;
  const hip = 0.47, sh = 0.79, hr = 0.095, hy = 0.905;
  const up = sub(g); // upper body can lean
  up.position.y = hip; up.rotation.z = f.lean ?? 0;
  if (f.robe) {
    frustum(g, 0.36 * bulk, hip + 0.02, 0.28 * bulk, 0.6, m);
    box(g, 0.3 * bulk, 0.03, 0.3 * bulk, m, 0, 0, 0.0);
    // a couple of drapery folds
    for (let i = 0; i < 3; i++) box(g, 0.03, hip * 0.8, 0.03, tint(m, -0.12), (i - 1) * 0.09 * bulk + rr(r, -0.015, 0.015), 0.02, 0.105 * bulk + 0.01).rotation.x = -0.1;
  } else {
    for (const s of [-1, 1]) {
      const fz = s * st * 0.13;
      limb(g, [s * 0.075, hip + 0.02, 0], [s * 0.085, 0.03, fz], 0.066 * bulk, 0.048 * bulk, m);
      box(g, 0.09, 0.035, 0.16, m, s * 0.085, 0, fz + 0.03);
    }
    if (f.tunic) frustum(g, 0.32 * bulk, 0.2, 0.24 * bulk, 0.7, m2, 0, hip - 0.16);
  }
  // torso widens to the shoulders
  frustum(up, 0.21 * bulk, sh - hip, 0.15 * bulk, 1.45, m, 0, 0);
  cyl(up, 0.042, 0.05, 0.05, m, 0, sh - hip, 0, 6);
  const head = f.head ?? 1;
  if (head !== 0) {
    ball(up, hr, m, 0, hy - hip, 0, 1.12);
    box(up, hr * 0.3, hr * 0.4, hr * 0.3, m, 0, hy - hip - hr * 0.25, hr * 0.85); // nose
    headGear(up, head, f, hy - hip, hr);
  }
  const arms = f.arms ?? 0;
  const S = (s: number): V3 => [s * 0.165 * bulk, sh - hip - 0.02, 0];
  const arm = (s: number, pts: V3[]) => {
    let a = S(s);
    pts.forEach((b, i) => { limb(up, a, b, 0.046 * bulk - i * 0.006, 0.04 * bulk - i * 0.006, m); a = b; });
    ball(up, 0.042 * bulk, m, a[0], a[1], a[2]);
    return a;
  };
  let hand: V3 = [0.22, 0, 0.05];
  if (arms === 0) { arm(-1, [[-0.21 * bulk, 0.0, 0.03]]); hand = arm(1, [[0.21 * bulk, 0.0, 0.03]]); }
  else if (arms === 1) { arm(-1, [[-0.21 * bulk, 0.0, 0.03]]); hand = arm(1, [[0.26, 0.38, 0.04], [0.24, 0.62, 0.06]]); }
  else if (arms === 2) { arm(-1, [[-0.3, 0.4, 0.02], [-0.26, 0.64, 0.04]]); hand = arm(1, [[0.3, 0.4, 0.02], [0.26, 0.64, 0.04]]); }
  else if (arms === 4) { arm(-1, [[-0.29, 0.12, -0.04], [-0.15, 0.02, 0.06]]); hand = arm(1, [[0.2, 0.12, 0.08], [0.2, 0.14, 0.26]]); }
  else if (arms === 5) { arm(-1, [[-0.19, 0.12, 0.06], [0.05, 0.2, 0.12]]); arm(1, [[0.19, 0.12, 0.06], [-0.05, 0.2, 0.12]]); }
  else if (arms === 6) { arm(-1, [[-0.4, 0.3, 0]]); hand = arm(1, [[0.4, 0.34, 0.02]]); }
  const hold = f.hold ?? 0;
  if (hold === 1) { limb(up, [hand[0] + 0.02, -hip + 0.02, hand[2]], [hand[0] + 0.02, 0.72, hand[2]], 0.014, 0.014, m2); cyl(up, 0, 0.03, 0.1, m2, hand[0] + 0.02, 0.72, hand[2], 4); }
  else if (hold === 2) { const o = cyl(up, 0.13, 0.13, 0.03, m2, 0, 0, 0, 10); o.rotation.x = Math.PI / 2; o.position.set(hand[0] + 0.02, hand[1] + 0.02, hand[2] + 0.05); }
  else if (hold === 3) { limb(up, [hand[0], -hip + 0.02, hand[2] + 0.02], [hand[0], hand[1] + 0.3, hand[2] + 0.02], 0.014, 0.014, m2); ball(up, 0.045, m2, hand[0], hand[1] + 0.33, hand[2] + 0.02); }
  else if (hold === 4) { box(up, 0.03, 0.42, 0.012, C.steel, hand[0], hand[1] - 0.02, hand[2] + 0.02); box(up, 0.12, 0.022, 0.03, m2, hand[0], hand[1] - 0.02, hand[2] + 0.02); }
  else if (hold === 5) { const o = cyl(up, 0.03, 0.03, 0.2, C.white, 0, 0, 0, 6); o.rotation.z = Math.PI / 2; o.position.set(hand[0] - 0.06, hand[1], hand[2] + 0.03); }
  if (f.wings) {
    for (const s of [-1, 1]) {
      const w = sub(up, s * 0.08, sh - hip - 0.06, -0.09);
      w.rotation.set(0, s * -0.5, s * -0.35);
      for (let i = 0; i < 3; i++) box(w, 0.2 - i * 0.04, 0.5 - i * 0.1, 0.03, i === 0 ? m : tint(m, -0.08 * i), s * (0.1 + i * 0.1), 0.05 - i * 0.02, -i * 0.012);
    }
  }
  return g;
}
/** seated on a block throne; total height about 1 */
function seatedFigure(p: O, f: Fig, r: Rng, throne = true): THREE.Group {
  const g = sub(p);
  const { m, m2 } = f, hr = 0.1;
  const seat = 0.36;
  if (throne) {
    box(g, 0.44, seat, 0.4, m2, 0, 0, -0.08);
    box(g, 0.44, 0.78, 0.07, m2, 0, 0, -0.25);
    box(g, 0.5, 0.05, 0.56, m2, 0, 0, 0);
  } else {
    ball(g, 0.27, m2, 0, seat * 0.5, -0.06, 0.72, 0.9, 0).rotation.y = rr(r, 0, 3);
    ball(g, 0.2, m2, 0.1, seat * 0.3, 0.02, 0.6, 1, 0);
  }
  for (const s of [-1, 1]) {
    limb(g, [s * 0.085, seat + 0.06, -0.06], [s * 0.095, seat + 0.05, 0.2], 0.07, 0.06, m);
    limb(g, [s * 0.095, seat + 0.05, 0.2], [s * 0.095, 0.05, 0.22], 0.058, 0.048, m);
    box(g, 0.09, 0.035, 0.15, m, s * 0.095, 0.05, 0.25);
  }
  const up = sub(g, 0, seat + 0.04, -0.06);
  up.rotation.x = f.lean ?? 0;
  frustum(up, 0.22, 0.34, 0.16, 1.4, m);
  cyl(up, 0.045, 0.05, 0.05, m, 0, 0.34, 0, 6);
  ball(up, hr, m, 0, 0.46, 0, 1.12);
  box(up, hr * 0.3, hr * 0.4, hr * 0.3, m, 0, 0.44, hr * 0.85);
  headGear(up, f.head ?? 1, f, 0.46, hr);
  if (f.arms === 1) { // thinker: elbow on the knee, hand under the chin
    limb(up, [0.17, 0.3, 0], [0.12, 0.1, 0.2], 0.048, 0.042, m); limb(up, [0.12, 0.1, 0.2], [0.04, 0.36, 0.14], 0.042, 0.036, m);
    limb(up, [-0.17, 0.3, 0], [-0.14, 0.06, 0.12], 0.048, 0.04, m); limb(up, [-0.14, 0.06, 0.12], [0.0, 0.04, 0.26], 0.04, 0.036, m);
  } else {
    for (const s of [-1, 1]) {
      limb(up, [s * 0.17, 0.3, 0], [s * 0.2, 0.1, 0.04], 0.048, 0.042, m);
      limb(up, [s * 0.2, 0.1, 0.04], [s * 0.1, 0.07, 0.24], 0.042, 0.036, m);
      ball(up, 0.042, m, s * 0.1, 0.07, 0.25);
    }
    if (f.hold === 5) box(up, 0.2, 0.012, 0.14, C.white, 0, 0.1, 0.22);
    if (f.hold === 3) { limb(up, [0.14, -0.3, 0.26], [0.14, 0.5, 0.26], 0.014, 0.014, C.gold); ball(up, 0.04, C.gold, 0.14, 0.53, 0.26); }
  }
  return g;
}
/** cross-legged (Buddha, scribe); total height about 0.9 */
function lotusFigure(p: O, f: Fig, halo: boolean): THREE.Group {
  const g = sub(p);
  const { m, m2 } = f, hr = 0.105;
  // crossed legs: a wide wedge with two knees
  const legs = cyl(g, 0.24, 0.32, 0.15, m, 0, 0, 0.03, 8); legs.scale.z *= 0.72;
  for (const s of [-1, 1]) ball(g, 0.11, m, s * 0.25, 0.09, 0.08, 0.8);
  frustum(g, 0.26, 0.36, 0.18, 1.3, m, 0, 0.13, -0.03);
  cyl(g, 0.048, 0.055, 0.05, m, 0, 0.49, -0.03, 6);
  ball(g, hr, m, 0, 0.62, -0.03, 1.12);
  box(g, hr * 0.3, hr * 0.4, hr * 0.3, m, 0, 0.6, -0.03 + hr * 0.85);
  for (const s of [-1, 1]) {
    limb(g, [s * 0.19, 0.45, -0.03], [s * 0.24, 0.25, 0.02], 0.05, 0.044, m);
    limb(g, [s * 0.24, 0.25, 0.02], [s * 0.05, 0.19, 0.16], 0.044, 0.038, m);
    box(g, 0.035, 0.11, 0.04, m, s * (hr + 0.012), 0.54, -0.03); // long ears
  }
  ball(g, 0.055, m, 0, 0.19, 0.17, 0.7);
  headGear(g, f.head ?? 6, f, 0.62, hr);
  if (halo) {
    const o = cyl(g, 0.26, 0.26, 0.025, C.gold, 0, 0, 0, 12); o.rotation.x = Math.PI / 2; o.position.set(0, 0.6, -0.15);
    const o2 = cyl(g, 0.34, 0.3, 0.02, tint(C.gold, -0.15), 0, 0, 0, 10); o2.rotation.x = Math.PI / 2; o2.position.set(0, 0.36, -0.17); o2.scale.z *= 1.25;
  }
  if (f.hold === 5) box(g, 0.24, 0.012, 0.12, C.white, 0, 0.2, 0.2);
  void m2;
  return g;
}
/** lying on one side, propped on an elbow; about 1 unit long along X */
function recliningFigure(p: O, f: Fig, slump = false): THREE.Group {
  const g = sub(p);
  const { m } = f, hr = 0.09;
  // hips at x=0, legs to -X, torso rising to +X
  limb(g, [0.02, 0.1, 0.03], [-0.26, 0.1, 0.08], 0.075, 0.06, m); limb(g, [-0.26, 0.1, 0.08], [-0.5, 0.05, 0.02], 0.058, 0.045, m);
  limb(g, [0.02, 0.12, -0.04], [-0.2, 0.22, -0.02], 0.075, 0.06, m); limb(g, [-0.2, 0.22, -0.02], [-0.42, 0.05, -0.06], 0.058, 0.045, m);
  const tx = slump ? 0.2 : 0.26, ty = slump ? 0.3 : 0.36;
  limb(g, [0.0, 0.11, 0], [tx, ty, 0], 0.085, 0.11, m, 6);
  ball(g, hr, m, tx + (slump ? 0.1 : 0.07), ty + (slump ? 0.04 : 0.13), 0, 1.1);
  headGear(g, f.head ?? 9, f, ty + (slump ? 0.04 : 0.13), hr);
  // propping arm + resting arm
  limb(g, [tx - 0.02, ty - 0.03, 0.1], [tx + 0.06, 0.12, 0.14], 0.045, 0.04, m); limb(g, [tx + 0.06, 0.12, 0.14], [tx + 0.2, 0.03, 0.1], 0.04, 0.035, m);
  limb(g, [tx - 0.02, ty - 0.02, -0.1], [0.0, 0.24, -0.1], 0.045, 0.036, m);
  return g;
}
/** head-and-shoulders bust; about 1 unit tall including its socle */
function bust(p: O, f: Fig, r: Rng): THREE.Group {
  const g = sub(p);
  const { m, m2 } = f, hr = 0.2;
  cyl(g, 0.12, 0.17, 0.07, m2, 0, 0, 0, 8);
  cyl(g, 0.08, 0.1, 0.12, m2, 0, 0.07, 0, 8);
  // shoulders: a broad wedge
  frustum(g, 0.34, 0.2, 0.2, 1.75, m, 0, 0.19).scale.z *= 1;
  box(g, 0.6, 0.06, 0.24, m, 0, 0.36);
  cyl(g, 0.085, 0.105, 0.16, m, 0, 0.4, 0, 6);
  const hy = 0.72;
  ball(g, hr, m, 0, hy, 0, 1.15);
  box(g, hr * 0.26, hr * 0.42, hr * 0.3, m, 0, hy - hr * 0.3, hr * 0.85);
  for (const s of [-1, 1]) box(g, hr * 0.26, hr * 0.1, hr * 0.1, tint(m, -0.35), s * hr * 0.42, hy + hr * 0.12, hr * 0.86);
  box(g, hr * 0.5, hr * 0.08, hr * 0.1, tint(m, -0.25), 0, hy - hr * 0.62, hr * 0.8);
  const kind = f.head ?? 9;
  if (kind === 3) { // Nefertiti's flat-topped crown
    frustum(g, hr * 1.7, hr * 1.9, hr * 1.8, 1.4, m2, 0, hy + hr * 0.35, -hr * 0.2).rotation.x = -0.18;
    box(g, hr * 2.0, hr * 0.26, hr * 0.2, C.gold, 0, hy + hr * 1.0, hr * 0.9);
    cyl(g, 0.07, 0.085, 0.24, m, 0, 0.4, 0, 6);
  } else if (kind === 10) { // laurel wreath
    ball(g, hr * 1.06, m, 0, hy + hr * 0.2, -hr * 0.15, 0.95);
    for (let i = 0; i < 7; i++) { const a = -0.3 + (i / 6) * (Math.PI + 0.6); box(g, hr * 0.3, hr * 0.14, hr * 0.5, m2, Math.cos(a) * hr * 1.08, hy + hr * 0.45, -Math.sin(a) * hr * 1.0 + hr * 0.1).rotation.y = a; }
  } else headGear(g, kind, f, hy, hr);
  void r;
  return g;
}

/* ============================================================
   ANIMALS — profile facing +Z, head towards +X
   ============================================================ */
interface Quad {
  m: Mat; m2: Mat;
  len: number; girth: number; leg: number;
  neck: number; neckAng: number; head: number; snout: number;
  /** 0 none, 1 pointed, 2 round, 3 long */
  ears: number;
  /** 0 none, 1 thin, 2 stub, 3 bushy, 4 tufted */
  tail: number;
  mane?: boolean; horns?: boolean; humanHead?: boolean;
  /** 0 standing, 1 sitting up, 2 lying */
  pose: number;
}
function quadruped(p: O, a: Quad): THREE.Group {
  const g = sub(p);
  const { m, m2, len, girth: gi, leg } = a;
  const hx = len / 2;
  let chest: V3, rump: V3;
  if (a.pose === 1) { // sitting up like a cat
    rump = [-hx * 0.5, gi * 0.95, 0]; chest = [hx * 0.45, leg + gi * 1.25, 0];
    limb(g, rump, chest, gi, gi * 0.85, m, 6);
    ball(g, gi * 1.05, m, rump[0], rump[1], 0, 0.95);
    for (const s of [-1, 1]) {
      limb(g, [chest[0], chest[1], s * gi * 0.5], [chest[0] + gi * 0.2, 0, s * gi * 0.5], gi * 0.3, gi * 0.24, m);
      ball(g, gi * 0.6, m, rump[0] + gi * 0.4, gi * 0.5, s * gi * 0.7, 0.8);
      box(g, gi * 0.8, gi * 0.22, gi * 0.4, m, rump[0] + gi * 0.9, 0, s * gi * 0.7);
    }
  } else {
    const by = a.pose === 2 ? gi * 0.95 : leg + gi * 0.9;
    rump = [-hx + gi, by, 0]; chest = [hx - gi, by + (a.pose === 2 ? gi * 0.15 : 0), 0];
    limb(g, rump, chest, gi, gi * 1.05, m, 6);
    ball(g, gi * 1.02, m, rump[0], rump[1], 0); ball(g, gi * 1.08, m, chest[0], chest[1], 0);
    for (const s of [-1, 1]) {
      if (a.pose === 2) {
        limb(g, [chest[0], gi * 0.3, s * gi * 0.6], [chest[0] + len * 0.42, gi * 0.22, s * gi * 0.6], gi * 0.3, gi * 0.26, m);
        ball(g, gi * 0.55, m, rump[0] + gi * 0.2, gi * 0.5, s * gi * 0.75, 0.85);
        box(g, gi * 0.8, gi * 0.25, gi * 0.4, m, rump[0] + gi * 0.9, 0, s * gi * 0.85);
      } else {
        limb(g, [chest[0], by - gi * 0.3, s * gi * 0.55], [chest[0] + gi * 0.05, 0, s * gi * 0.55], gi * 0.36, gi * 0.24, m);
        limb(g, [rump[0], by - gi * 0.3, s * gi * 0.55], [rump[0] - gi * 0.1, 0, s * gi * 0.55], gi * 0.4, gi * 0.24, m);
      }
    }
  }
  // neck + head
  const nx = chest[0] + Math.cos(a.neckAng) * a.neck, ny = chest[1] + gi * 0.3 + Math.sin(a.neckAng) * a.neck;
  limb(g, [chest[0], chest[1] + gi * 0.2, 0], [nx, ny, 0], gi * 0.75, a.head * 0.75, m, 6);
  if (a.humanHead) {
    ball(g, a.head, m, nx, ny + a.head * 0.3, 0, 1.1);
    frustum(g, a.head * 2.1, a.head * 1.7, a.head * 2.5, 0.6, m2, nx - a.head * 0.2, ny - a.head * 0.5, 0);
    box(g, a.head * 0.3, a.head * 0.9, a.head * 0.3, m2, nx + a.head * 0.75, ny - a.head * 1.4, 0);
  } else {
    ball(g, a.head, m, nx, ny, 0, 0.95, 0.95);
    if (a.snout > 0) box(g, a.snout, a.head * 0.8, a.head * 0.95, m, nx + a.head * 0.55 + a.snout / 2, ny - a.head * 0.6, 0).rotation.z = -0.15;
    box(g, a.head * 0.2, a.head * 0.2, a.head * 1.5, tint(m, -0.5), nx + a.head * 0.5, ny + a.head * 0.15, 0); // eyes
    for (const s of [-1, 1]) {
      if (a.ears === 1) cyl(g, 0, a.head * 0.36, a.head * 0.75, m, nx - a.head * 0.25, ny + a.head * 0.6, s * a.head * 0.5, 4);
      else if (a.ears === 2) ball(g, a.head * 0.32, m, nx - a.head * 0.3, ny + a.head * 0.8, s * a.head * 0.6);
      else if (a.ears === 3) box(g, a.head * 0.3, a.head * 1.1, a.head * 0.2, m, nx - a.head * 0.4, ny + a.head * 0.5, s * a.head * 0.5).rotation.z = 0.3;
      if (a.horns) { limb(g, [nx - a.head * 0.1, ny + a.head * 0.6, s * a.head * 0.5], [nx + a.head * 0.2, ny + a.head * 1.5, s * a.head * 1.2], a.head * 0.2, a.head * 0.06, m2, 4); }
    }
  }
  if (a.mane) {
    ball(g, gi * 1.5, m2, chest[0] + a.neck * 0.35, chest[1] + gi * 0.75, 0, 1.05, 1, 0);
    ball(g, a.head * 1.25, m2, nx - a.head * 0.5, ny + a.head * 0.15, 0, 1.1, 1.1, 0);
  }
  // tail
  const tx = rump[0] - gi * 0.8, ty = rump[1] + gi * 0.3;
  if (a.tail === 1) { limb(g, [tx, ty, 0], [tx - gi * 1.0, ty - gi * 0.2, 0], gi * 0.16, gi * 0.12, m, 4); limb(g, [tx - gi * 1.0, ty - gi * 0.2, 0], [tx - gi * 1.3, ty + gi * 0.9, 0], gi * 0.12, gi * 0.08, m, 4); }
  else if (a.tail === 2) ball(g, gi * 0.3, m, tx, ty, 0);
  else if (a.tail === 3) limb(g, [tx + gi * 0.2, ty, 0], [tx - gi * 0.6, ty - gi * 1.8, 0], gi * 0.3, gi * 0.4, m2, 5);
  else if (a.tail === 4) { limb(g, [tx, ty, 0], [tx - gi * 1.2, ty + gi * 0.5, 0], gi * 0.14, gi * 0.1, m, 4); ball(g, gi * 0.32, m2, tx - gi * 1.3, ty + gi * 0.6, 0); }
  return g;
}
type AnimalKind = 'lion' | 'horse' | 'cat' | 'bull' | 'dog' | 'jaguar' | 'llama' | 'hippo' | 'sphinx' | 'rat' | 'ram';
function animal(p: O, kind: AnimalKind, m: Mat, m2: Mat, r: Rng, lying = false): THREE.Group {
  const v = (x: number) => x * rr(r, 0.92, 1.08);
  const base = { m, m2, ears: 1, tail: 1, pose: 0 };
  let a: Quad;
  switch (kind) {
    case 'lion': a = { ...base, len: v(0.62), girth: v(0.1), leg: v(0.2), neck: 0.1, neckAng: 0.7, head: 0.085, snout: 0.05, ears: 2, tail: 4, mane: true, pose: lying ? 2 : 0 }; break;
    case 'horse': a = { ...base, len: v(0.6), girth: v(0.095), leg: v(0.28), neck: v(0.22), neckAng: 1.0, head: 0.062, snout: 0.1, tail: 3 }; break;
    case 'cat': a = { ...base, len: v(0.34), girth: v(0.075), leg: v(0.16), neck: 0.06, neckAng: 1.3, head: 0.075, snout: 0.02, pose: lying ? 2 : 1 }; break;
    case 'bull': a = { ...base, len: v(0.64), girth: v(0.125), leg: v(0.17), neck: 0.08, neckAng: 0.25, head: 0.09, snout: 0.07, ears: 0, horns: true, tail: 4 }; break;
    case 'dog': a = { ...base, len: v(0.5), girth: v(0.08), leg: v(0.2), neck: 0.1, neckAng: 0.9, head: 0.068, snout: 0.07, ears: 3, tail: 1 }; break;
    case 'jaguar': a = { ...base, len: v(0.64), girth: v(0.09), leg: v(0.15), neck: 0.07, neckAng: 0.4, head: 0.085, snout: 0.045, ears: 2, tail: 1, pose: lying ? 2 : 0 }; break;
    case 'llama': a = { ...base, len: v(0.44), girth: v(0.09), leg: v(0.24), neck: v(0.3), neckAng: 1.4, head: 0.06, snout: 0.06, ears: 3, tail: 2 }; break;
    case 'hippo': a = { ...base, len: v(0.62), girth: v(0.14), leg: v(0.07), neck: 0.04, neckAng: 0.1, head: 0.1, snout: 0.12, ears: 2, tail: 2 }; break;
    case 'sphinx': a = { ...base, len: v(0.66), girth: v(0.1), leg: 0.1, neck: 0.1, neckAng: 1.2, head: 0.085, snout: 0, ears: 0, tail: 1, humanHead: true, pose: 2 }; break;
    case 'rat': a = { ...base, len: v(0.4), girth: v(0.1), leg: 0.05, neck: 0.03, neckAng: 0.2, head: 0.075, snout: 0.06, ears: 2, tail: 1, pose: 2 }; break;
    default: a = { ...base, len: v(0.54), girth: v(0.1), leg: v(0.18), neck: 0.08, neckAng: 0.6, head: 0.075, snout: 0.06, ears: 0, horns: true, tail: 2 }; break;
  }
  return quadruped(p, a);
}
function bird(p: O, m: Mat, m2: Mat, r: Rng, upright = false): THREE.Group {
  const g = sub(p);
  const s = rr(r, 0.9, 1.1);
  const body = ball(g, 0.13 * s, m, 0, 0.26, 0, upright ? 1.5 : 0.85, 0.85);
  body.rotation.z = upright ? 0 : 0.35;
  const hx = upright ? 0.03 : 0.12 * s, hy = upright ? 0.5 : 0.4;
  ball(g, 0.075 * s, m, hx, hy, 0);
  const beak = cyl(g, 0, 0.03 * s, 0.1 * s, m2, 0, 0, 0, 4); beak.rotation.z = -Math.PI / 2 - (upright ? 0.5 : 0); beak.position.set(hx + 0.1 * s, hy - (upright ? 0.03 : 0), 0);
  box(g, 0.02, 0.02, 0.16 * s, tint(m, -0.6), hx + 0.035, hy + 0.02, 0);
  // tail + wings
  const tail = box(g, 0.2 * s, 0.03, 0.12 * s, m, 0, 0, 0); tail.position.set(upright ? -0.06 : -0.17 * s, upright ? 0.1 : 0.22, 0); tail.rotation.z = upright ? 1.2 : 0.5;
  for (const k of [-1, 1]) { const w = box(g, 0.18 * s, 0.1 * s, 0.03, tint(m, -0.12), 0, 0, 0); w.position.set(-0.02, upright ? 0.28 : 0.28, k * 0.105 * s); w.rotation.z = upright ? 1.3 : 0.4; }
  for (const k of [-1, 1]) limb(g, [0, 0.16, k * 0.04], [0.01, 0, k * 0.045], 0.015, 0.012, m2, 4);
  return g;
}
/** wavy double-headed serpent along X */
function serpent(p: O, m: Mat, m2: Mat, r: Rng, twoHeads: boolean): THREE.Group {
  const g = sub(p);
  const n = 8, L = 0.66, amp = rr(r, 0.07, 0.1);
  let prev: V3 = [-L / 2, 0.12, 0];
  for (let i = 1; i <= n; i++) {
    const t = i / n, x = -L / 2 + t * L, y = 0.12 + Math.sin(t * TAU * 1.5) * amp;
    const cur: V3 = [x, y, 0];
    limb(g, prev, cur, 0.05, 0.05, i % 2 ? m : tint(m, -0.12), 6);
    ball(g, 0.052, m, x, y, 0, 1, 1, 0);
    prev = cur;
  }
  const head = (x: number, y: number, d: number) => {
    box(g, 0.14, 0.09, 0.11, m, x + d * 0.06, y - 0.03, 0);
    box(g, 0.1, 0.03, 0.09, m2, x + d * 0.1, y - 0.055, 0);
    for (const k of [-1, 1]) box(g, 0.03, 0.03, 0.02, C.white, x + d * 0.07, y + 0.035, k * 0.05);
    for (const k of [-1, 0, 1]) box(g, 0.015, 0.03, 0.015, C.white, x + d * 0.13, y - 0.05, k * 0.03);
  };
  head(L / 2, prev[1], 1);
  if (twoHeads) head(-L / 2, 0.12, -1);
  else limb(g, [-L / 2, 0.12, 0], [-L / 2 - 0.08, 0.2, 0], 0.045, 0.01, m, 5);
  return g;
}

/* ============================================================
   RELIEFS, SLABS, DISCS
   ============================================================ */
function halfDisc(p: O, r: number, depth: number, m: Mat, x = 0, y = 0, z = 0): THREE.Mesh {
  const o = mesh(p, G('half', () => new THREE.CylinderGeometry(1, 1, 1, 12, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2)), m);
  o.scale.set(r, r, depth); o.position.set(x, y, z);
  return o;
}
/** disc facing +Z, centre at x/y/z */
function disc(p: O, r: number, depth: number, m: Mat, x = 0, y = 0, z = 0, sides = 12): THREE.Mesh {
  const o = cyl(p, r, r, depth, m, 0, 0, 0, sides);
  o.rotation.x = Math.PI / 2; o.position.set(x, y, z);
  return o;
}
/** tiny raised figure for reliefs, feet at y, facing dir (+1 = right) */
function reliefFig(g: O, x: number, y: number, s: number, z: number, m: Mat, dir = 1, robe = false) {
  if (robe) frustum(g, s * 0.34, s * 0.52, 0.03, 0.6, m, x, y, z);
  else for (const k of [-1, 1]) box(g, s * 0.1, s * 0.48, 0.03, m, x + k * s * 0.09 + (k > 0 ? dir * s * 0.06 : 0), y, z);
  frustum(g, s * 0.2, s * 0.32, 0.035, 1.5, m, x, y + s * 0.46, z);
  ball(g, s * 0.1, m, x, y + s * 0.89, z, 1.1, 0.4);
  const a = box(g, s * 0.3, s * 0.07, 0.03, m, 0, 0, 0); a.position.set(x + dir * s * 0.2, y + s * 0.68, z); a.rotation.z = dir * 0.5;
}
function textLines(g: O, w: number, y0: number, y1: number, z: number, m: Mat, r: Rng, step = 0.035, th = 0.012) {
  for (let y = y1 - step; y > y0; y -= step) {
    const lw = w * rr(r, 0.7, 1);
    box(g, lw, th, 0.008, m, -(w - lw) / 2, y, z);
  }
}
type SlabKind = 'relief' | 'stele' | 'rosetta' | 'tile' | 'mosaic' | 'stained' | 'screen' | 'panel' | 'lintel' | 'tympanum' | 'altar' | 'capital' | 'frieze' | 'diptych' | 'flat';
function slab(g: O, cx: Cx, kind: SlabKind) {
  const { m, m2, r } = cx;
  const dk = tint(m, -0.22), lt = tint(m, 0.18);
  const t = 0.09;
  if (kind === 'capital') {
    const s = Math.min(cx.w, 0.46);
    cyl(g, s * 0.3, s * 0.32, s * 0.25, m, 0, 0, 0, 8);
    frustum(g, s * 0.62, s * 0.4, s * 0.62, 1.5, m, 0, s * 0.25);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; const o = box(g, s * 0.16, s * 0.3, s * 0.06, i % 2 ? dk : lt, Math.cos(a) * s * 0.36, s * 0.26, Math.sin(a) * s * 0.36); o.rotation.set(0, -a + Math.PI / 2, 0); }
    box(g, s, s * 0.14, s, m, 0, s * 0.65);
    for (const k of [-1, 1]) for (const j of [-1, 1]) ball(g, s * 0.11, lt, k * s * 0.44, s * 0.62, j * s * 0.44);
    return;
  }
  if (kind === 'rosetta') {
    const w = Math.min(cx.w, 0.56), h = Math.min(cx.h, 0.8);
    const s = sub(g); s.rotation.x = -0.1;
    box(s, w, h * 0.72, t * 1.4, m, 0, 0, 0);
    box(s, w * 0.74, h * 0.2, t * 1.4, m, w * 0.13, h * 0.72);
    const br = box(s, w * 0.38, h * 0.22, t * 1.38, m, 0, 0, 0); br.position.set(-w * 0.2, h * 0.76, 0); br.rotation.z = 0.62;
    box(s, w * 0.4, h * 0.1, t * 1.36, m, w * 0.22, h * 0.9).rotation.z = -0.25;
    // three scripts, three densities
    const ink = M(0xd8d4c8);
    textLines(s, w * 0.6, h * 0.74, h * 0.92, t * 0.7, ink, r, 0.035, 0.012);
    textLines(s, w * 0.86, h * 0.42, h * 0.72, t * 0.7, ink, r, 0.028, 0.01);
    textLines(s, w * 0.86, h * 0.04, h * 0.4, t * 0.7, ink, r, 0.04, 0.016);
    return;
  }
  if (kind === 'lintel' || kind === 'frieze') {
    const w = Math.min(cx.w, 0.72), h = kind === 'frieze' ? 0.3 : 0.34, y0 = kind === 'frieze' ? 0.16 : 0.2;
    for (const k of [-1, 1]) box(g, 0.1, y0, t * 1.2, dk, k * (w / 2 - 0.08), 0, 0);
    box(g, w, h, t * 1.3, m, 0, y0);
    box(g, w, 0.03, t * 1.5, lt, 0, y0 + h - 0.03); box(g, w, 0.03, t * 1.5, lt, 0, y0);
    const n = kind === 'frieze' ? 5 : 2;
    for (let i = 0; i < n; i++) {
      const x = kind === 'frieze' ? (-0.5 + (i + 0.5) / n) * w * 0.9 : (i ? 0.2 : -0.2) * w;
      reliefFig(g, x, y0 + 0.04, h * 0.72, t * 0.68, lt, kind === 'frieze' ? 1 : i ? -1 : 1, r() < 0.5);
    }
    if (kind === 'lintel') for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) box(g, 0.05, 0.05, 0.02, cx.rar >= 3 ? m2 : lt, (j - 0.5) * 0.07, y0 + 0.06 + i * 0.075, t * 0.68);
    if (kind === 'frieze') { const br = box(g, 0.12, 0.14, t * 1.4, cx.rar ? m : dk, 0, 0, 0); br.position.set(w / 2 - 0.02, y0 + h - 0.02, 0); br.rotation.z = 0.7; }
    return;
  }
  if (kind === 'tympanum') {
    const R = Math.min(cx.w / 2, 0.36);
    box(g, R * 2.1, 0.09, t * 1.5, dk, 0, 0, 0);
    halfDisc(g, R, t * 1.2, m, 0, 0.09, 0);
    const o = mesh(g, G('halfring', () => new THREE.TorusGeometry(1, 0.07, 4, 10, Math.PI)), lt); o.scale.set(R * 0.96, R * 0.96, 1.2); o.position.set(0, 0.09, t * 0.5);
    reliefFig(g, 0, 0.11, R * 0.72, t * 0.66, lt, 1, true);
    disc(g, R * 0.2, 0.02, cx.rar >= 3 ? C.gold : lt, 0, 0.11 + R * 0.64, t * 0.6, 10);
    for (const k of [-1, 1]) { reliefFig(g, k * R * 0.42, 0.11, R * 0.42, t * 0.66, lt, -k, true); reliefFig(g, k * R * 0.7, 0.11, R * 0.26, t * 0.66, lt, -k, true); }
    return;
  }
  if (kind === 'altar') {
    const w = Math.min(cx.w, 0.68), h = Math.min(cx.h, 0.86);
    const gold = cx.rar >= 2 ? C.gold : m;
    box(g, w, 0.1, 0.14, dk, 0, 0, 0);
    const robes = [C.blue, C.red, C.green, C.purple];
    for (let i = -1; i <= 1; i++) {
      const pw = i === 0 ? w * 0.38 : w * 0.28, ph = i === 0 ? h * 0.66 : h * 0.52;
      const x = i * (w * 0.19 + w * 0.14);
      const pnl = sub(g, x, 0.1, i === 0 ? 0 : 0.03); pnl.rotation.y = -i * 0.3;
      box(pnl, pw, ph, 0.05, gold);
      frustum(pnl, pw, pw * 0.5, 0.05, 0.08, gold, 0, ph);
      box(pnl, pw + 0.02, 0.025, 0.07, dk, 0, 0, 0);
      // a saint
      const s = ph * 0.8;
      frustum(pnl, s * 0.3, s * 0.6, 0.03, 0.55, pick(r, robes), 0, 0.04, 0.028);
      ball(pnl, s * 0.1, C.skin, 0, 0.04 + s * 0.7, 0.03, 1.1, 0.4);
      disc(pnl, s * 0.16, 0.012, tint(C.gold, -0.2), 0, 0.04 + s * 0.7, 0.026, 10);
    }
    return;
  }
  // --- upright rectangular slabs ---
  let w = Math.min(cx.w, 0.6), h = Math.min(cx.h, 0.78);
  if (kind === 'tile') { w = h = Math.min(cx.w, cx.h, 0.42); }
  if (kind === 'stele' || kind === 'stained') w = Math.min(w, h * 0.6);
  if (kind === 'diptych') { w = Math.min(cx.w, 0.5); h = Math.min(cx.h, 0.4); }
  const s = sub(g); s.rotation.x = kind === 'mosaic' || kind === 'flat' ? -0.5 : -0.07;
  if (kind === 'mosaic' || kind === 'flat') s.position.set(0, 0.02, -h * 0.18);
  const z = t / 2 + 0.006;
  if (kind === 'stele') {
    box(s, w, h - w / 2, t, m);
    halfDisc(s, w / 2, t, m, 0, h - w / 2, 0);
    for (let i = 0; i < 2; i++) reliefFig(s, (i ? 0.13 : -0.13) * w / 0.36, h * 0.52, h * 0.32, z, lt, i ? -1 : 1, true);
    disc(s, w * 0.12, 0.02, cx.rar >= 2 ? m2 : lt, 0, h - w * 0.26, z, 10);
    box(s, w * 0.86, 0.015, 0.01, lt, 0, h * 0.5, z);
    textLines(s, w * 0.8, h * 0.06, h * 0.48, z, lt, r, 0.045, 0.014);
  } else if (kind === 'tile') {
    box(s, w, h, t * 0.6, C.white);
    const a = m, b = m2;
    box(s, w * 0.94, h * 0.94, t * 0.62, b, 0, h * 0.03);
    for (const rot of [0, Math.PI / 4]) { const o = box(s, w * 0.56, w * 0.56, 0.02, a, 0, 0, 0); o.position.set(0, h / 2, t * 0.32); o.rotation.z = rot; }
    for (const rot of [0, Math.PI / 4]) { const o = box(s, w * 0.28, w * 0.28, 0.03, C.white, 0, 0, 0); o.position.set(0, h / 2, t * 0.33); o.rotation.z = rot; }
    disc(s, w * 0.07, 0.04, C.gold, 0, h / 2, t * 0.33, 8);
    for (const kx of [-1, 1]) for (const ky of [-1, 1]) { const o = box(s, w * 0.2, w * 0.2, 0.02, a, 0, 0, 0); o.position.set(kx * w * 0.42, h / 2 + ky * h * 0.42, t * 0.31); o.rotation.z = Math.PI / 4; }
  } else if (kind === 'mosaic' || kind === 'flat') {
    box(s, w, h, 0.05, dk);
    if (kind === 'mosaic') {
      const nx = 8, ny = Math.max(5, Math.round((8 * h) / w));
      const seaP = [M(0x4f9ab0), M(0x6fb4c4), M(0x3f86a0), M(0x8fcad0)], fig = [M(0xd9703a), M(0xe8c04a), M(0xf0e6d0), M(0xc94a3a)];
      const cw = (w * 0.94) / nx, chh = (h * 0.94) / ny;
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const edge = i === 0 || j === 0 || i === nx - 1 || j === ny - 1;
        const dx = i - (nx - 1) / 2, dy = j - (ny - 1) / 2;
        const motif = Math.abs(dx) + Math.abs(dy) < 2.2 || (Math.abs(dy) < 0.6 && dx > 1 && dx < 3.2);
        const col = edge ? ((i + j) % 2 ? C.white : C.ink) : motif ? pick(r, fig) : pick(r, seaP);
        box(s, cw * 0.9, chh * 0.9, 0.02, col, dx * cw, h * 0.03 + j * chh + chh * 0.05, 0.02);
      }
    } else {
      box(s, w * 0.94, h * 0.94, 0.052, m, 0, h * 0.03);
      box(s, w * 0.5, h * 0.5, 0.056, m2, 0, h * 0.25);
    }
  } else if (kind === 'stained') {
    const lead = M(0x2c3038);
    box(s, w, h * 0.72, 0.05, lead);
    frustum(s, w, h * 0.28, 0.05, 0.06, lead, 0, h * 0.72);
    const cols = [0xe8443a, 0x3a7fe0, 0xf2c83a, 0x3ab070, 0x9a5ad0, 0x3ac0d0].map(c => M(c, 'glow'));
    const nx = 3, ny = 5, cw = (w * 0.86) / nx, chh = (h * 0.68) / ny;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) box(s, cw * 0.86, chh * 0.86, 0.056, pick(r, cols), (i - 1) * cw, h * 0.03 + j * chh + chh * 0.07, 0);
    frustum(s, w * 0.7, h * 0.2, 0.056, 0.06, pick(r, cols), 0, h * 0.73);
    // a robed prophet in the middle
    frustum(s, cw * 0.8, chh * 2.4, 0.062, 0.6, M(0xf4f0e0, 'glow'), 0, h * 0.1);
    disc(s, cw * 0.3, 0.064, M(0xf2c83a, 'glow'), 0, h * 0.1 + chh * 2.8, 0, 8);
  } else if (kind === 'screen') {
    box(s, w, 0.06, t, m); box(s, w, 0.06, t, m, 0, h - 0.06);
    for (const k of [-1, 1]) box(s, 0.06, h, t, m, k * (w / 2 - 0.03), 0);
    const n = 4;
    for (let i = 1; i < n; i++) { box(s, 0.025, h - 0.1, t * 0.5, lt, -w / 2 + (i / n) * w, 0.05); box(s, w - 0.1, 0.025, t * 0.5, lt, 0, (i / n) * h - 0.012); }
    for (let i = 1; i < n; i++) for (let j = 1; j < n; j++) { const o = box(s, 0.07, 0.07, t * 0.6, m, 0, 0, 0); o.position.set(-w / 2 + (i / n) * w, (j / n) * h, 0); o.rotation.z = Math.PI / 4; }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) disc(s, 0.028, t * 0.4, lt, -w / 2 + ((i + 0.5) / n) * w, ((j + 0.5) / n) * h, 0, 6);
  } else if (kind === 'panel') {
    box(s, w, h, t * 0.8, m);
    box(s, w, 0.05, t, dk); box(s, w, 0.05, t, dk, 0, h - 0.05);
    for (const k of [-1, 1]) box(s, 0.05, h, t, dk, k * (w / 2 - 0.025), 0);
    const rows = h > w * 1.2 ? 2 : 1;
    for (let j = 0; j < rows; j++) {
      const cy = h * (rows === 1 ? 0.5 : j ? 0.72 : 0.28), sz = Math.min(w * 0.5, (h / rows) * 0.56);
      for (const rot of [0, Math.PI / 4]) { const o = box(s, sz, sz, 0.02, m2, 0, 0, 0); o.position.set(0, cy, z - 0.01); o.rotation.z = rot; }
      disc(s, sz * 0.22, 0.03, lt, 0, cy, z - 0.008, 8);
      for (const kx of [-1, 1]) for (const ky of [-1, 1]) box(s, sz * 0.2, sz * 0.2, 0.02, lt, kx * w * 0.33, cy + ky * (h / rows) * 0.33 - sz * 0.1, z - 0.012);
    }
  } else if (kind === 'diptych') {
    for (const k of [-1, 1]) {
      const leaf = sub(s, k * w * 0.01, 0, 0); leaf.rotation.y = -k * 0.32;
      box(leaf, w / 2, h, 0.035, m, k * w / 4, 0);
      frustum(leaf, w / 2, w * 0.14, 0.035, 0.1, m, k * w / 4, h);
      box(leaf, w * 0.4, 0.018, 0.04, dk, k * w / 4, h * 0.5);
      reliefFig(leaf, k * w / 4 - 0.05, h * 0.54, h * 0.36, 0.024, lt, 1, true); reliefFig(leaf, k * w / 4 + 0.06, h * 0.54, h * 0.36, 0.024, lt, -1, true);
      reliefFig(leaf, k * w / 4, h * 0.06, h * 0.38, 0.024, lt, k, true);
    }
  } else { // relief
    box(s, w, h, t, m);
    box(s, w, 0.04, t * 1.3, dk); box(s, w, 0.035, t * 1.3, lt, 0, h - 0.035);
    const n = w > 0.5 ? 3 : 2;
    for (let i = 0; i < n; i++) reliefFig(s, (-0.5 + (i + 0.5) / n) * w * 0.86, 0.05, h * rr(r, 0.66, 0.8), z, lt, r() < 0.7 ? 1 : -1, r() < 0.4);
    if (cx.rar >= 2 && m2 !== m) for (let i = 0; i < n; i++) box(s, w * 0.12, 0.03, 0.012, m2, (-0.5 + (i + 0.5) / n) * w * 0.86, h * 0.86, z);
    if (cx.rar === 0 || /fragment|worn/.test(cx.n)) { const br = box(s, w * 0.4, h * 0.3, t * 1.4, GREY, 0, 0, 0); br.position.set(w * 0.42, h * 0.98, 0); br.rotation.z = 0.7; br.visible = false; }
  }
}
type DiscKind = 'sun' | 'bi' | 'mirror' | 'plate' | 'astrolabe' | 'gold' | 'tondo' | 'record' | 'shield';
/** round things shown upright on a small easel */
function discPiece(g: O, cx: Cx, kind: DiscKind) {
  const { m, m2, r } = cx;
  const R = Math.min(cx.w, cx.h) / 2 * (kind === 'sun' ? 0.98 : 0.9);
  const s = sub(g, 0, 0, -0.03); s.rotation.x = -0.14;
  const cy = R + 0.03;
  // easel feet
  for (const k of [-1, 1]) box(g, 0.03, 0.035, R * 1.0, C.dark, k * R * 0.5, 0, 0);
  limb(g, [0, 0.01, -R * 0.45], [0, cy + R * 0.2, -0.05], 0.012, 0.012, C.dark, 4);
  if (kind === 'sun') {
    const dk = tint(m, -0.2), lt = tint(m, 0.15);
    disc(s, R, 0.07, m, 0, cy, 0, 16);
    disc(s, R * 0.82, 0.085, dk, 0, cy, 0, 16); disc(s, R * 0.66, 0.1, m, 0, cy, 0, 12); disc(s, R * 0.4, 0.115, lt, 0, cy, 0, 10);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + TAU / 16; const o = cyl(s, 0, R * 0.12, R * 0.24, lt, 0, 0, 0, 3); o.position.set(Math.cos(a) * R * 0.76, cy + Math.sin(a) * R * 0.76, 0.045); o.rotation.z = a - Math.PI / 2; }
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; box(s, R * 0.09, R * 0.09, 0.02, cx.rar >= 4 ? (i % 2 ? C.terra : C.turq) : dk, Math.cos(a) * R * 0.53, cy + Math.sin(a) * R * 0.53 - R * 0.045, 0.05); }
    // the face
    for (const k of [-1, 1]) box(s, R * 0.11, R * 0.07, 0.02, C.ink, k * R * 0.14, cy + R * 0.06, 0.058);
    box(s, R * 0.26, R * 0.09, 0.02, C.ink, 0, cy - R * 0.2, 0.058); box(s, R * 0.08, R * 0.16, 0.02, C.red, 0, cy - R * 0.3, 0.06);
  } else if (kind === 'bi') {
    const o = torus(s, R * 0.68, R * 0.32, m, 0, cy, 0, TAU, 14, 4); o.scale.z = 0.05 / (R * 0.32);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; ball(s, R * 0.045, tint(m, 0.25), Math.cos(a) * R * 0.68, cy + Math.sin(a) * R * 0.68, 0.035, 1, 0.5, 0); }
  } else if (kind === 'astrolabe') {
    disc(s, R, 0.03, m, 0, cy, 0, 16);
    torus(s, R * 0.94, R * 0.07, tint(m, -0.2), 0, cy, 0.02, TAU, 16, 4);
    torus(s, R * 0.5, R * 0.05, C.silver, R * 0.12, cy - R * 0.1, 0.025, TAU, 12, 4);
    torus(s, R * 0.3, R * 0.04, C.silver, -R * 0.2, cy + R * 0.25, 0.025, TAU, 10, 4);
    const al = box(s, R * 1.8, R * 0.09, 0.015, tint(m, 0.25), 0, 0, 0); al.position.set(0, cy, 0.04); al.rotation.z = rr(r, 0.3, 1.2);
    disc(s, R * 0.08, 0.06, C.silver, 0, cy, 0.02, 8);
    torus(s, R * 0.16, R * 0.04, m, 0, cy + R * 1.12, 0, TAU, 8, 4);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; box(s, R * 0.04, R * 0.1, 0.01, C.ink, Math.cos(a) * R * 0.8, cy + Math.sin(a) * R * 0.8 - R * 0.05, 0.02).rotation.z = a + Math.PI / 2; }
  } else if (kind === 'record') {
    // sleeve behind, disc half out
    box(s, R * 1.9, R * 1.9, 0.02, m2, -R * 0.15, cy - R * 0.95, -0.02);
    box(s, R * 1.0, R * 0.5, 0.022, m, -R * 0.15, cy - R * 0.1, -0.02);
    disc(s, R * 0.9, 0.02, C.black, R * 0.3, cy, 0.005, 16);
    disc(s, R * 0.34, 0.024, C.red, R * 0.3, cy, 0.006, 10); disc(s, R * 0.05, 0.03, C.white, R * 0.3, cy, 0.006, 6);
  } else if (kind === 'tondo') {
    disc(s, R, 0.07, m, 0, cy, 0, 14);
    torus(s, R * 0.92, R * 0.09, tint(m, -0.15), 0, cy, 0.03, TAU, 14, 4);
    reliefFig(s, -R * 0.1, cy - R * 0.62, R * 1.15, 0.04, tint(m, 0.15), 1, true);
    ball(s, R * 0.13, tint(m, 0.15), R * 0.26, cy - R * 0.02, 0.045, 1, 0.5);
    frustum(s, R * 0.26, R * 0.34, 0.03, 0.6, tint(m, 0.15), R * 0.26, cy - R * 0.44, 0.04);
  } else if (kind === 'shield') {
    disc(s, R, 0.03, m, 0, cy, 0, 14);
    const b = ball(s, R * 0.5, m, 0, cy, 0.01, 1, 0.35); b.userData.m = m;
    torus(s, R * 0.9, R * 0.08, m2, 0, cy, 0.02, TAU, 14, 4);
    ball(s, R * 0.16, m2, 0, cy, R * 0.17, 1, 0.8);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; ball(s, R * 0.05, m2, Math.cos(a) * R * 0.68, cy + Math.sin(a) * R * 0.68, 0.025, 1, 0.6, 0); }
  } else {
    // plate / mirror / gold disc: rim, well, painted or chased centre
    const rim = kind === 'plate' ? C.white : tint(m, -0.18);
    disc(s, R, 0.03, kind === 'plate' ? rim : m, 0, cy, 0, 16);
    torus(s, R * 0.93, R * 0.07, kind === 'plate' ? m : rim, 0, cy, 0.012, TAU, 16, 4);
    disc(s, R * 0.62, 0.04, kind === 'plate' ? m2 : tint(m, 0.2), 0, cy, 0, 12);
    if (kind === 'plate') {
      disc(s, R * 0.4, 0.05, C.white, 0, cy, 0, 8);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ball(s, R * 0.09, m, Math.cos(a) * R * 0.76, cy + Math.sin(a) * R * 0.76, 0.02, 1, 0.4, 0); }
      gem(s, R * 0.2, m, 0, cy, 0.03, 1).scale.z = 0.02;
    } else if (kind === 'gold') {
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; const o = cyl(s, 0, R * 0.09, R * 0.2, tint(m, 0.2), 0, 0, 0, 3); o.position.set(Math.cos(a) * R * 0.78, cy + Math.sin(a) * R * 0.78, 0.02); o.rotation.z = a - Math.PI / 2; }
      for (const k of [-1, 1]) box(s, R * 0.14, R * 0.08, 0.02, tint(m, -0.4), k * R * 0.2, cy + R * 0.08, 0.025);
      box(s, R * 0.3, R * 0.07, 0.02, tint(m, -0.4), 0, cy - R * 0.26, 0.025);
    } else {
      // mirror back: boss and knobs
      ball(s, R * 0.16, tint(m, 0.25), 0, cy, 0.03, 1, 0.7);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; ball(s, R * 0.06, tint(m, 0.25), Math.cos(a) * R * 0.42, cy + Math.sin(a) * R * 0.42, 0.025, 1, 0.6, 0); }
    }
  }
}

/* ============================================================
   MASKS
   ============================================================ */
type MaskKind = 'tut' | 'jade' | 'gold' | 'stone' | 'lion' | 'mummy' | 'plain';
function mask(g: O, cx: Cx, kind: MaskKind) {
  const { m, m2, r } = cx;
  const S = Math.min(cx.w / 0.42, cx.h / 0.5, 1.5);
  mount(g, 0, 0.12 * S);
  const s = sub(g, 0, 0.1 * S, 0); s.scale.setScalar(S); s.rotation.x = -0.1;
  const cy = 0.2, dk = tint(m, -0.55);
  if (kind === 'lion') {
    ball(s, 0.16, m, 0, cy, 0, 1, 0.5);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; ball(s, 0.07, tint(m, -0.15), Math.cos(a) * 0.16, cy + Math.sin(a) * 0.16, -0.02, 1, 0.6, 0); }
    box(s, 0.1, 0.08, 0.07, m, 0, cy - 0.08, 0.06);
    for (const k of [-1, 1]) { box(s, 0.035, 0.03, 0.02, dk, k * 0.06, cy + 0.03, 0.075); ball(s, 0.04, m, k * 0.11, cy + 0.14, 0.02); }
    torus(s, 0.085, 0.014, m2 === m ? tint(m, -0.25) : m2, 0, cy - 0.14, 0.1, TAU, 10, 4);
    return;
  }
  // face plate
  if (kind === 'stone') frustum(s, 0.3, 0.3, 0.08, 0.72, m, 0, cy - 0.15).rotation.x = Math.PI; // trapezoid, wide brow
  else ball(s, 0.15, m, 0, cy, 0, 1.25, 0.5, kind === 'jade' ? 0 : 1);
  if (kind === 'stone') { const f = s.children[s.children.length - 1]; f.position.y = cy; }
  const z = kind === 'stone' ? 0.045 : 0.07;
  // features
  for (const k of [-1, 1]) {
    box(s, 0.07, 0.03, 0.02, kind === 'gold' ? dk : C.white, k * 0.065, cy + 0.035, z - (kind === 'stone' ? 0 : 0.006));
    box(s, 0.03, 0.03, 0.024, C.ink, k * 0.065, cy + 0.035, z - (kind === 'stone' ? 0 : 0.006));
  }
  frustum(s, 0.045, 0.1, 0.05, 0.5, kind === 'jade' ? tint(m, 0.15) : m, 0, cy - 0.06, z + 0.005);
  box(s, 0.09, 0.022, 0.02, kind === 'jade' || kind === 'mummy' ? C.red : dk, 0, cy - 0.11, z - 0.012);
  if (kind === 'tut' || kind === 'mummy') {
    // nemes headcloth with stripes, collar and beard
    const st = kind === 'tut' ? C.lapis : m2, base = kind === 'tut' ? m : C.cream;
    frustum(s, 0.4, 0.2, 0.2, 0.62, base, 0, cy + 0.05, -0.07);
    for (const k of [-1, 1]) {
      const lap = sub(s, k * 0.17, cy - 0.22, -0.02); lap.rotation.z = k * 0.1;
      box(lap, 0.11, 0.32, 0.06, base);
      for (let i = 0; i < 5; i++) box(lap, 0.114, 0.022, 0.064, st, 0, 0.03 + i * 0.062);
    }
    for (let i = 0; i < 3; i++) box(s, 0.36 - i * 0.06, 0.02, 0.2 - i * 0.02, st, 0, cy + 0.1 + i * 0.045, -0.07);
    frustum(s, 0.05, 0.12, 0.04, 0.6, st, 0, cy - 0.3, 0.05).rotation.x = Math.PI;
    box(s, 0.05, 0.07, 0.03, kind === 'tut' ? C.gold : C.red, 0, cy + 0.17, 0.06); // uraeus
    box(s, 0.34, 0.07, 0.07, kind === 'tut' ? C.turq : C.blue, 0, cy - 0.33, -0.01); box(s, 0.3, 0.035, 0.074, C.red, 0, cy - 0.35, -0.008);
  } else if (kind === 'jade') {
    for (const k of [-1, 1]) { box(s, 0.06, 0.12, 0.04, m, k * 0.165, cy - 0.05, 0); disc(s, 0.045, 0.03, tint(m, 0.25), k * 0.175, cy - 0.06, 0.03, 8); }
    for (let i = 0; i < 9; i++) box(s, 0.045, 0.045, 0.02, tint(m, pick(r, [-0.2, 0.2, 0.1])), rr(r, -0.1, 0.1), cy + rr(r, -0.14, 0.15), 0.055);
    box(s, 0.24, 0.05, 0.06, tint(m, -0.2), 0, cy + 0.15, 0.01);
  } else if (kind === 'gold') {
    for (const k of [-1, 1]) { disc(s, 0.05, 0.015, m, k * 0.165, cy, 0, 8); ball(s, 0.014, tint(m, 0.3), k * 0.165, cy, 0.012); }
    box(s, 0.26, 0.022, 0.03, tint(m, -0.2), 0, cy + 0.12, 0.04);
    if (cx.rar >= 3) for (let i = -2; i <= 2; i++) box(s, 0.03, 0.1, 0.012, tint(m, 0.15), i * 0.06, cy + 0.17, 0).rotation.z = -i * 0.18;
  } else if (kind === 'stone') {
    for (const k of [-1, 1]) box(s, 0.05, 0.11, 0.04, m, k * 0.16, cy - 0.02, 0);
    if (m2 !== m) for (let i = 0; i < 6; i++) box(s, 0.04, 0.04, 0.012, i % 2 ? m2 : C.turq, -0.1 + i * 0.04, cy + 0.11, 0.04);
  }
}

/* ============================================================
   VESSELS
   ============================================================ */
type VesselKind = 'amphora' | 'krater' | 'baluster' | 'meiping' | 'moon' | 'jar' | 'canopic' | 'bowl' | 'cup' | 'urn' | 'ewer'
  | 'bell' | 'tripod' | 'oillamp' | 'mosque' | 'candlestick' | 'tankard' | 'kettle' | 'effigy' | 'goblet';
const PROFILE: Record<string, number[]> = {
  amphora: [0, 0, .26, 0, .28, .04, .15, .08, .5, .3, .62, .5, .56, .66, .3, .78, .2, .83, .2, .93, .32, 1, .22, .99],
  krater: [0, 0, .36, 0, .38, .05, .16, .1, .16, .16, .55, .34, .7, .6, .72, .88, .88, 1, .76, .99],
  baluster: [0, 0, .3, 0, .34, .03, .3, .1, .54, .38, .62, .58, .46, .76, .22, .85, .2, .93, .32, 1, .2, .99],
  meiping: [0, 0, .3, 0, .32, .2, .5, .55, .64, .78, .5, .9, .2, .94, .22, 1, .13, .99],
  moon: [0, 0, .3, 0, .62, .16, .82, .5, .62, .84, .34, .96, .38, 1, .28, .99],
  jar: [0, 0, .4, 0, .62, .25, .72, .55, .56, .82, .4, .9, .46, 1, .34, .99],
  canopic: [0, 0, .42, 0, .5, .08, .6, .44, .54, .62, .44, .68, 0, .68],
  goblet: [0, 0, .5, 0, .52, .05, .12, .12, .12, .46, .44, .6, .64, .82, .7, 1, .6, .99],
  urn: [0, 0, .36, 0, .4, .06, .2, .12, .2, .2, .6, .4, .68, .6, .5, .74, .32, .78, 0, .78],
  ewer: [0, 0, .34, 0, .36, .05, .3, .1, .56, .3, .58, .48, .32, .66, .17, .78, .2, .96, .28, 1, .15, .99],
  bell: [.86, 0, 1, 0, .98, .06, .8, .22, .68, .6, .62, .84, .42, .95, 0, 1],
  mosque: [0, 0, .4, 0, .44, .06, .26, .16, .62, .36, .68, .54, .38, .68, .74, 1, .64, .99],
  candlestick: [0, 0, .9, 0, 1, .05, .5, .14, .2, .2, .2, .46, .36, .52, .2, .58, .2, .8, .62, .88, .62, .92, 0, .92],
  kettle: [0, 0, .6, 0, .92, .3, .88, .58, .5, .8, .3, .84, 0, .84],
};
function scaleProfile(pts: number[], R: number, H: number): number[] {
  return pts.map((v, i) => (i % 2 ? v * H : v * R));
}
function handles(g: O, R: number, x: number, y: number, m: Mat, both = true) {
  for (const k of both ? [-1, 1] : [1]) {
    const o = torus(g, R, R * 0.2, m, k * x, y, 0, Math.PI, 6, 4);
    o.rotation.z = -k * Math.PI / 2;
  }
}
function vessel(g: O, cx: Cx, kind: VesselKind) {
  const { m, m2, r, n } = cx;
  const fit = (aspect: number) => { // aspect = width / height of the form
    const H = Math.min(cx.h, cx.w / aspect);
    return { H, R: (H * aspect) / 2 };
  };
  const dark = tint(m, -0.6);
  const bw = /blue-and-white|dragon jar/.test(n), redFig = /red-figure/.test(n), blackFig = /black-figure/.test(n);
  const body = bw ? C.porcelain : redFig ? C.black : blackFig ? C.terra : m;
  const band = bw ? C.cobalt : redFig ? C.terra : blackFig ? C.black : m2;
  const opening = (R: number, y: number) => cyl(g, R, R, 0.004, dark, 0, y - 0.012, 0, 8);
  if (kind === 'bowl' || kind === 'cup') {
    const H = Math.min(cx.h * 0.6, cx.w * (kind === 'cup' ? 0.42 : 0.5)), R = Math.min(cx.w / 2, H * (kind === 'cup' ? 1.25 : 1.05));
    const foot = kind === 'cup' ? H * 0.5 : H * 0.12;
    if (kind === 'cup') { cyl(g, R * 0.1, R * 0.36, H * 0.08, body, 0, 0, 0); cyl(g, R * 0.09, R * 0.1, foot, body, 0, 0, 0, 6); }
    else cyl(g, R * 0.42, R * 0.38, foot, body);
    const bh = H - foot;
    lathe(g, scaleProfile([0, 0, .36, 0, .74, .46, 1, 1, .9, 1, .66, .5, .3, .16, 0, .16], R, bh), body, 0, foot);
    lathe(g, scaleProfile([.3, .16, .66, .5, .9, .99], R, bh), band === body ? tint(body, 0.2) : band, 0, foot + 0.002);
    if (kind === 'cup') handles(g, R * 0.22, R * 0.98, foot + bh * 0.8, body);
    if (cx.rar >= 2) torus(g, R * 0.96, R * 0.035, band === body ? tint(body, -0.2) : band, 0, H, 0, TAU, 10, 4).rotation.x = Math.PI / 2;
    return;
  }
  if (kind === 'tripod') {
    const H = Math.min(cx.h, cx.w * 0.95), R = Math.min(cx.w * 0.42, H * 0.42);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + Math.PI / 6; limb(g, [Math.cos(a) * R * 0.75, H * 0.42, Math.sin(a) * R * 0.75], [Math.cos(a) * R * 0.85, 0, Math.sin(a) * R * 0.85], R * 0.16, R * 0.11, m, 5); }
    lathe(g, scaleProfile([0, 0, .5, .04, .92, .3, 1, .62, .9, 1, .8, 1, .8, .7, 0, .6], R, H * 0.46), m, 0, H * 0.34);
    box(g, R * 1.5, H * 0.07, 0.01, tint(m, 0.2), 0, H * 0.56, R * 0.97); // taotie band
    for (const k of [-1, 1]) { const o = torus(g, R * 0.24, R * 0.07, m, k * R * 0.86, H * 0.8, 0, Math.PI, 5, 4); o.rotation.y = Math.PI / 2; }
    opening(R * 0.78, H * 0.78);
    if (/censer|incense|burner/.test(n)) { lathe(g, scaleProfile([.82, 0, .6, .5, .16, .8, .18, 1, 0, 1], R, H * 0.22), tint(m, 0.1), 0, H * 0.8); }
    return;
  }
  if (kind === 'oillamp') {
    const R = Math.min(cx.w * 0.3, 0.14), H = R * 0.7;
    lathe(g, scaleProfile([0, 0, .6, 0, .98, .3, .86, .7, .34, 1, .3, .86, 0, .86], R, H), m);
    const nz = box(g, R * 0.9, H * 0.5, R * 0.5, m, 0, 0, 0); nz.position.set(R * 1.15, H * 0.5, 0);
    cyl(g, R * 0.14, R * 0.14, 0.006, dark, R * 1.4, H * 0.76, 0, 6);
    const o = torus(g, R * 0.3, R * 0.09, m, -R * 1.05, H * 0.55, 0, TAU, 8, 4); void o;
    if (cx.rar >= 1) disc(g, R * 0.3, 0.01, m2 === m ? tint(m, 0.25) : m2, 0, H, 0, 8).rotation.x = 0;
    return;
  }
  if (kind === 'tankard') {
    const H = Math.min(cx.h, cx.w * 1.0) * 0.9, R = H * 0.3;
    cyl(g, R, R * 1.08, H * 0.78, m, 0, 0, 0, 10);
    cyl(g, R * 1.1, R * 1.12, H * 0.06, tint(m, -0.15), 0, 0, 0, 10); cyl(g, R * 1.04, R * 1.04, H * 0.05, tint(m, -0.15), 0, H * 0.4, 0, 10);
    lathe(g, scaleProfile([1.05, 0, 1.0, .3, .5, .8, .16, .8, .2, 1, 0, 1], R, H * 0.22), m, 0, H * 0.78);
    handles(g, H * 0.24, R * 0.95, H * 0.42, m, false);
    for (let i = 0; i < 5; i++) { const a = -0.9 + i * 0.45; ball(g, R * 0.2, tint(m, 0.2), Math.sin(a) * R * 1.02, H * 0.2, Math.cos(a) * R * 1.02, 1, 1, 0); }
    return;
  }
  if (kind === 'effigy') {
    // stirrup-spout portrait vessel: a head with a looped spout
    const H = Math.min(cx.h, cx.w * 1.3), R = H * 0.3;
    ball(g, R, m, 0, R * 1.05, 0, 1.1);
    box(g, R * 0.34, R * 0.5, R * 0.34, m, 0, R * 0.75, R * 0.82);
    for (const k of [-1, 1]) { box(g, R * 0.36, R * 0.14, 0.02, C.white, k * R * 0.38, R * 1.2, R * 0.86); box(g, R * 0.12, R * 0.12, 0.024, C.ink, k * R * 0.38, R * 1.21, R * 0.87); box(g, R * 0.2, R * 0.5, R * 0.3, m, k * R * 0.98, R * 0.8, 0); }
    box(g, R * 0.6, R * 0.09, 0.02, m2 === m ? tint(m, -0.3) : m2, 0, R * 0.56, R * 0.84);
    box(g, R * 2.06, R * 0.36, R * 2.06, m2 === m ? tint(m, -0.25) : m2, 0, R * 1.62);
    torus(g, R * 0.5, R * 0.13, m, 0, R * 2.0, -R * 0.1, Math.PI, 6, 4);
    cyl(g, R * 0.14, R * 0.14, R * 0.5, m, 0, R * 2.45, -R * 0.1, 6);
    return;
  }
  // --- lathe-turned forms ---
  const ASPECT: Record<string, number> = { amphora: 0.6, krater: 0.9, baluster: 0.58, meiping: 0.56, moon: 0.9, jar: 0.76, canopic: 0.62, goblet: 0.56, urn: 0.7, ewer: 0.55, bell: 0.78, mosque: 0.72, candlestick: 0.42, kettle: 0.95 };
  const { H, R } = fit(ASPECT[kind] * (kind === 'canopic' ? 0.7 : 1));
  const prof = scaleProfile(PROFILE[kind], R / Math.max(...PROFILE[kind].filter((_, i) => i % 2 === 0)), H);
  const nseg = prof.length / 2 - 1;
  const mats: Mat[] = [];
  for (let i = 0; i < nseg; i++) mats.push(body);
  // painted bands: the widest zone, the neck, the foot
  let wide = 0;
  for (let i = 0; i < nseg; i++) if (prof[i * 2] + prof[i * 2 + 2] > prof[wide * 2] + prof[wide * 2 + 2]) wide = i;
  const decorated = band !== body && (cx.rar >= 1 || bw || redFig || blackFig);
  if (decorated && kind !== 'bell' && kind !== 'candlestick') {
    mats[wide] = band;
    if (cx.rar >= 2 && nseg > 6) mats[nseg - 2] = band;
    if (cx.rar >= 3) mats[1] = band;
  }
  latheBands(g, prof, mats);
  const topR = prof[prof.length - 2], topY = prof[prof.length - 1];
  const maxR = R;
  if (kind === 'amphora') { handles(g, H * 0.13, prof[18] + H * 0.02, H * 0.79, body); opening(topR, topY); }
  else if (kind === 'krater') { for (const k of [-1, 1]) { const o = torus(g, H * 0.09, H * 0.02, body, k * maxR * 0.72, H * 0.42, 0, Math.PI, 6, 4); o.rotation.z = -k * Math.PI / 2; } opening(topR, topY); }
  else if (kind === 'baluster' || kind === 'meiping' || kind === 'moon' || kind === 'jar' || kind === 'goblet' || kind === 'mosque') {
    opening(topR, topY);
    if (kind === 'mosque') { for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; torus(g, H * 0.04, H * 0.012, C.gold, Math.cos(a) * maxR * 0.9, H * 0.5, Math.sin(a) * maxR * 0.9, TAU, 6, 4).rotation.y = -a; } }
    if (bw) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ball(g, H * 0.035, C.cobalt, Math.cos(a) * maxR * 0.86, H * 0.3, Math.sin(a) * maxR * 0.86, 1, 1, 0); }
    if (/lotus|incised|crackle/.test(n)) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; box(g, 0.012, H * 0.3, 0.012, tint(body, -0.18), Math.cos(a) * maxR * 0.93, H * 0.35, Math.sin(a) * maxR * 0.93); }
  } else if (kind === 'canopic') {
    // lid in the shape of a head
    const hy = H * 0.68, hr = R * 0.62;
    const jackal = /jackal/.test(n) || r() < 0.4;
    ball(g, hr, jackal ? C.black : m, 0, hy + hr * 0.8, 0, 1.05);
    if (jackal) { box(g, hr * 0.6, hr * 0.5, hr * 1.1, C.black, 0, hy + hr * 0.4, hr * 0.9); for (const k of [-1, 1]) cyl(g, 0, hr * 0.3, hr * 1.1, C.black, k * hr * 0.5, hy + hr * 1.4, -hr * 0.1, 4); }
    else { frustum(g, hr * 2.3, hr * 1.4, hr * 2.2, 0.6, m2 === m ? tint(m, -0.2) : m2, 0, hy + hr * 0.4, -hr * 0.2); box(g, hr * 0.3, hr * 0.4, hr * 0.3, m, 0, hy + hr * 0.6, hr * 0.9); }
    textLines(g, R * 0.7, H * 0.2, H * 0.5, R * 0.99, tint(m, -0.4), r, 0.04, 0.012);
  } else if (kind === 'urn') {
    lathe(g, scaleProfile([.36, 0, .42, .2, .22, .7, .08, .76, .12, 1, 0, 1], R, H * 0.22), body, 0, H * 0.78);
    handles(g, H * 0.1, maxR * 0.86, H * 0.56, body);
    for (let i = 0; i < 5; i++) { const a = -1 + i * 0.5; ball(g, H * 0.035, band === body ? tint(body, -0.15) : band, Math.sin(a) * maxR * 0.94, H * (0.52 - Math.cos(a * 1.5) * 0.06), Math.cos(a) * maxR * 0.94, 1, 1, 0); }
  } else if (kind === 'ewer') {
    opening(topR, topY);
    handles(g, H * 0.2, maxR * 0.7, H * 0.62, body, false);
    limb(g, [-maxR * 0.7, H * 0.42, 0], [-maxR * 1.25, H * 0.86, 0], H * 0.035, H * 0.02, body, 5);
  } else if (kind === 'bell') {
    torus(g, H * 0.07, H * 0.02, body, 0, H * 1.02, 0, TAU, 8, 4);
    for (let j = 0; j < 2; j++) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, rr2 = maxR * (j ? 0.72 : 0.84); ball(g, H * 0.035, tint(body, 0.2), Math.cos(a) * rr2, H * (j ? 0.6 : 0.3), Math.sin(a) * rr2, 1, 1, 0); }
  } else if (kind === 'candlestick') {
    cyl(g, R * 0.14, R * 0.14, H * 0.14, C.cream, 0, H * 0.92, 0, 6);
    gem(g, R * 0.1, M(0xffc040, 'glow'), 0, H * 1.1, 0, 1.6);
  } else if (kind === 'kettle') {
    cyl(g, R * 0.1, R * 0.3, H * 0.08, body, 0, H * 0.84, 0, 6); ball(g, R * 0.1, body, 0, H * 0.96, 0);
    const o = torus(g, R * 0.62, R * 0.06, body, 0, H * 0.84, 0, Math.PI, 8, 4); void o;
    limb(g, [R * 0.7, H * 0.5, 0], [R * 1.2, H * 0.8, 0], R * 0.14, R * 0.08, body, 5);
  }
}

/* ============================================================
   SMALL TREASURES — on a cushion
   ============================================================ */
type TrinketKind = 'coins' | 'scarab' | 'ring' | 'pectoral' | 'necklace' | 'gemstone' | 'wreath' | 'netsuke' | 'chess' | 'tool' | 'specs' | 'whorl' | 'shabti' | 'crozier' | 'spoon' | 'whistle';
function trinket(g: O, cx: Cx, kind: TrinketKind) {
  const { m, m2, r } = cx;
  const w = Math.min(cx.w, 0.36);
  const velvets = [C.velvet, C.navy, M(0x2f5a4a), M(0x4a2a6a), C.velvet];
  const y = cx.rar === 0 ? 0 : cushion(g, w, Math.min(cx.d, w), 0, velvets[Math.min(cx.rar, 4)]);
  const S = w / 0.36;
  const s = sub(g, 0, y, 0); s.scale.setScalar(S);
  if (kind === 'coins') {
    const n = cx.rar === 0 ? 1 : ri(r, 7, 12);
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, d = n === 1 ? 0 : rr(r, 0, 0.1);
      const o = cyl(s, 0.045, 0.045, 0.012, r() < 0.3 ? tint(m, 0.2) : m, Math.cos(a) * d, i * 0.006, Math.sin(a) * d, 8);
      o.rotation.set(rr(r, -0.3, 0.3), 0, rr(r, -0.3, 0.3));
    }
    if (n > 1) { const o = cyl(s, 0.05, 0.05, 0.012, m, 0.1, 0.05, 0.04, 8); o.rotation.z = 1.2; }
  } else if (kind === 'scarab') {
    ball(s, 0.1, m, 0, 0.05, 0, 0.55, 1.35);
    ball(s, 0.055, tint(m, -0.15), 0, 0.045, 0.14, 0.6);
    box(s, 0.006, 0.02, 0.2, tint(m, -0.4), 0, 0.09, -0.02); box(s, 0.19, 0.02, 0.006, tint(m, -0.4), 0, 0.085, 0.07);
    for (const k of [-1, 1]) for (let i = 0; i < 3; i++) box(s, 0.07, 0.012, 0.02, m2 === m ? C.gold : m2, k * 0.12, 0.01, -0.08 + i * 0.08).rotation.y = k * (i - 1) * 0.5;
    if (/wing|pectoral/.test(cx.n)) for (const k of [-1, 1]) for (let i = 0; i < 3; i++) box(s, 0.13, 0.012, 0.045, [C.lapis, C.turq, C.red][i], k * 0.17, 0.02, 0.06 - i * 0.05).rotation.y = -k * 0.2;
  } else if (kind === 'ring') {
    const o = torus(s, 0.07, 0.016, m, 0, 0.085, 0, TAU, 12, 5); o.rotation.y = 0.5;
    box(s, 0.06, 0.035, 0.05, m, 0, 0.14, 0).rotation.y = 0.5;
    gem(s, 0.028, m2 === m ? C.lapis : m2, 0, 0.19, 0);
  } else if (kind === 'pectoral') {
    // winged plate on a little stand
    mount(s, 0, 0.1);
    const pz = sub(s, 0, 0.09, 0); pz.rotation.x = -0.15;
    box(pz, 0.14, 0.13, 0.02, m, 0, 0.02);
    ball(pz, 0.045, m2 === m ? C.lapis : m2, 0, 0.09, 0.015, 1.25, 0.5);
    disc(pz, 0.03, 0.02, C.red, 0, 0.17, 0, 8);
    for (const k of [-1, 1]) for (let i = 0; i < 3; i++) {
      const o = box(pz, 0.13, 0.035, 0.014, [C.lapis, C.turq, C.red][i], 0, 0, 0);
      o.position.set(k * 0.125, 0.12 - i * 0.04, 0); o.rotation.z = k * (0.35 - i * 0.2);
    }
    for (let i = -2; i <= 2; i++) ball(pz, 0.014, m, i * 0.03, 0.005, 0.01);
  } else if (kind === 'necklace') {
    const cols = m2 === m ? [m, tint(m, 0.25), C.coral] : [m, m2, C.turq];
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; ball(s, i % 4 === 0 ? 0.028 : 0.02, cols[i % cols.length], Math.cos(a) * 0.12, 0.02, Math.sin(a) * 0.09, 1, 1, 0); }
    gem(s, 0.035, cols[1], 0, 0.03, 0.12);
  } else if (kind === 'wreath') {
    mount(s, 0, 0.06);
    const wz = sub(s, 0, 0.2, 0); wz.rotation.x = -0.2;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + 0.2;
      const o = box(wz, 0.07, 0.03, 0.012, i % 2 ? m : tint(m, 0.2), 0, 0, 0);
      o.position.set(Math.cos(a) * 0.13, Math.sin(a) * 0.13, (i % 2) * 0.012); o.rotation.z = a + 0.9 * (i % 2 ? 1 : -1);
    }
    torus(wz, 0.13, 0.008, tint(m, -0.2), 0, 0, 0, TAU, 12, 4);
  } else if (kind === 'netsuke') {
    // a small curled-up animal
    ball(s, 0.1, m, 0, 0.07, 0, 0.75, 0.9);
    ball(s, 0.058, m, 0.085, 0.085, 0.05, 0.9);
    for (const k of [-1, 1]) cyl(s, 0, 0.022, 0.05, m, 0.08 + k * 0.03, 0.125, 0.045 + k * 0.015, 4);
    const o = torus(s, 0.09, 0.016, tint(m, -0.12), 0, 0.03, 0.01, Math.PI * 1.2, 8, 4); o.rotation.x = Math.PI / 2; o.rotation.z = 2.2;
    box(s, 0.012, 0.012, 0.07, C.ink, 0.125, 0.09, 0.05);
  } else if (kind === 'chess') {
    lathe(s, [0, 0, .07, 0, .075, .02, .045, .04, .035, .12, .055, .15, .03, .17, .05, .22, .03, .25, 0, .25], m);
    box(s, 0.012, 0.05, 0.012, m, 0, 0.25); box(s, 0.04, 0.012, 0.012, m, 0, 0.27);
    lathe(s, [0, 0, .05, 0, .055, .02, .03, .04, .028, .08, .045, .12, 0, .16], tint(m, -0.4), 0.14, 0, 0.04);
  } else if (kind === 'specs') {
    mount(s, 0, 0.08);
    for (const k of [-1, 1]) { torus(s, 0.06, 0.012, m, k * 0.075, 0.13, 0.02, TAU, 10, 4); disc(s, 0.052, 0.006, M(0x9fd0e8, 'shiny'), k * 0.075, 0.13, 0.02, 10); limb(s, [k * 0.135, 0.135, 0.02], [k * 0.15, 0.12, -0.14], 0.008, 0.008, m, 4); }
    box(s, 0.04, 0.012, 0.012, m, 0, 0.14, 0.02);
  } else if (kind === 'whorl') {
    const o = torus(s, 0.05, 0.03, m, 0, 0.03, 0, TAU, 8, 5); o.rotation.x = Math.PI / 2;
    if (cx.rar > 0) limb(s, [0, 0.0, 0], [0.03, 0.2, 0], 0.008, 0.008, C.woodLt, 4);
  } else if (kind === 'shabti') {
    const f = sub(s, 0, 0.02, 0); f.rotation.x = -1.25; f.position.set(0, 0.07, 0.13);
    frustum(f, 0.1, 0.2, 0.07, 1.25, m, 0, 0); ball(f, 0.05, m, 0, 0.26, 0);
    frustum(f, 0.13, 0.09, 0.09, 0.7, m2 === m ? C.lapis : m2, 0, 0.2, -0.01);
    box(f, 0.11, 0.015, 0.02, C.gold, 0, 0.15, 0.03); textLines(f, 0.07, 0.02, 0.13, 0.036, tint(m, -0.5), r, 0.03, 0.01);
  } else if (kind === 'crozier') {
    mount(s, 0, 0.05);
    limb(s, [0, 0.03, 0], [0, 0.16, 0], 0.014, 0.014, m, 5);
    torus(s, 0.065, 0.014, m, 0.0, 0.225, 0, Math.PI * 1.6, 10, 4).rotation.z = -Math.PI / 2;
    ball(s, 0.024, m2 === m ? C.gold : m2, 0, 0.225, 0); ball(s, 0.022, m, 0, 0.16, 0);
  } else if (kind === 'spoon' || kind === 'tool') {
    const o = sub(s, 0, 0.03, 0); o.rotation.y = 0.5;
    limb(o, [-0.16, 0, 0], [0.06, 0, 0], 0.014, 0.018, m, 5);
    if (kind === 'spoon') { ball(o, 0.06, m, 0.11, 0, 0, 0.3, 0.8); ball(o, 0.03, m, -0.17, 0.005, 0); }
    else { cyl(o, 0, 0.02, 0.07, m, 0, 0, 0, 4).position.set(0.09, 0, 0); (o.children[o.children.length - 1] as THREE.Mesh).rotation.z = -Math.PI / 2; for (let i = 0; i < 4; i++) box(o, 0.008, 0.02, 0.03, tint(m, -0.3), -0.12 + i * 0.03, 0.01, 0); }
  } else if (kind === 'whistle') {
    bird(s, m, m2 === m ? tint(m, -0.3) : m2, r).scale.setScalar(0.62);
  } else { // gemstone / brooch / pendant / badge
    mount(s, 0, 0.07);
    const b = sub(s, 0, 0.14, 0); b.rotation.x = -0.2;
    disc(b, 0.085, 0.018, m, 0, 0, 0, 10);
    torus(b, 0.085, 0.012, tint(m, -0.2), 0, 0, 0.008, TAU, 10, 4);
    gem(b, 0.045, m2 === m ? pick(r, [C.lapis, C.red, C.turq, C.coral]) : m2, 0, 0, 0.02, 1).scale.z = 0.022;
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ball(b, 0.014, tint(m, 0.3), Math.cos(a) * 0.065, Math.sin(a) * 0.065, 0.014, 1, 1, 0); }
    if (/dangle|pendant|nose/.test(cx.n)) for (let i = -1; i <= 1; i++) { limb(b, [i * 0.04, -0.08, 0], [i * 0.04, -0.13, 0], 0.004, 0.004, m, 4); gem(b, 0.016, m, i * 0.04, -0.145, 0); }
  }
}

/* ============================================================
   ARMS & ARMOUR
   ============================================================ */
type WeaponKind = 'sword' | 'sabre' | 'dagger' | 'tumi' | 'axe' | 'helmet' | 'armour' | 'whip' | 'raygun';
function weapon(g: O, cx: Cx, kind: WeaponKind) {
  const { m, m2, r } = cx;
  const acc = m2 === m ? C.gold : m2;
  if (kind === 'helmet') {
    const S = Math.min(cx.w / 0.36, cx.h / 0.42, 1.6);
    const s = sub(g); s.scale.setScalar(S);
    cyl(s, 0.07, 0.09, 0.02, C.woodDk, 0, 0, 0); cyl(s, 0.02, 0.02, 0.16, C.woodDk, 0, 0, 0, 5);
    ball(s, 0.13, m, 0, 0.26, 0, 1.08);
    cyl(s, 0.132, 0.14, 0.12, m, 0, 0.14, 0, 8);
    // T-shaped face opening with a nose guard
    box(s, 0.15, 0.035, 0.03, C.ink, 0, 0.245, 0.115); box(s, 0.05, 0.12, 0.03, C.ink, 0, 0.14, 0.125);
    box(s, 0.022, 0.09, 0.035, m, 0, 0.2, 0.125);
    if (/corinthian|crest|lions|repousse/.test(cx.n) || r() < 0.6) for (let i = 0; i < 7; i++) { const a = -0.5 + i * 0.36; box(s, 0.035, 0.11, 0.045, i % 2 ? C.red : tint(C.red, -0.2), 0, 0, 0).position.set(0, 0.26 + Math.cos(a) * 0.17, -Math.sin(a) * 0.17 - 0.0); }
    if (cx.rar >= 2) for (const k of [-1, 1]) ball(s, 0.03, acc, k * 0.1, 0.3, 0.07, 1, 0.5);
    return;
  }
  if (kind === 'armour') {
    // samurai: kabuto, mask, cuirass, tassets, on a stand
    const S = Math.min(cx.w / 0.5, cx.h / 1.15, 1.2);
    const s = sub(g); s.scale.setScalar(S);
    const lace = acc, plate = m === C.lacquer ? C.black : m;
    box(s, 0.34, 0.2, 0.26, C.woodDk, 0, 0, 0); cyl(s, 0.02, 0.02, 0.7, C.woodDk, 0, 0.2, 0, 5);
    for (let i = 0; i < 4; i++) { frustum(s, 0.4 - i * 0.02, 0.07, 0.28, 0.94, i % 2 ? plate : tint(plate, 0.12), 0, 0.22 + i * 0.065); box(s, 0.4 - i * 0.02, 0.012, 0.29, lace, 0, 0.215 + i * 0.065); }
    frustum(s, 0.3, 0.3, 0.2, 1.25, plate, 0, 0.48);
    for (let i = 0; i < 4; i++) box(s, 0.31 + i * 0.02, 0.014, 0.21, lace, 0, 0.52 + i * 0.06);
    for (const k of [-1, 1]) { frustum(s, 0.14, 0.2, 0.2, 0.8, tint(plate, 0.1), k * 0.27, 0.56).rotation.z = k * 0.25; box(s, 0.15, 0.012, 0.21, lace, k * 0.27, 0.63).rotation.z = k * 0.25; }
    // mask + helmet
    ball(s, 0.1, C.iron, 0, 0.89, 0.01, 1.05, 0.9);
    box(s, 0.1, 0.02, 0.02, C.red, 0, 0.855, 0.092); for (const k of [-1, 1]) box(s, 0.04, 0.02, 0.02, C.ink, k * 0.045, 0.91, 0.088);
    ball(s, 0.125, plate, 0, 0.96, -0.01, 0.8);
    frustum(s, 0.34, 0.09, 0.3, 0.74, plate, 0, 0.9, -0.03); box(s, 0.34, 0.012, 0.3, lace, 0, 0.9, -0.03);
    for (const k of [-1, 1]) { const h1 = box(s, 0.03, 0.22, 0.012, C.gold, 0, 0, 0); h1.position.set(k * 0.08, 1.12, 0.09); h1.rotation.z = -k * 0.45; }
    disc(s, 0.035, 0.014, C.gold, 0, 1.02, 0.11, 8);
    return;
  }
  if (kind === 'whip') {
    const S = Math.min(cx.w / 0.36, 1.4);
    for (let i = 0; i < 4; i++) torus(g, (0.13 - i * 0.012) * S, 0.014 * S, i % 2 ? C.woodDk : C.wood, 0, 0.02 + i * 0.022 * S, 0, TAU, 12, 4).rotation.x = Math.PI / 2;
    limb(g, [0.1 * S, 0.1 * S, 0], [0.2 * S, 0.02, 0.1 * S], 0.02 * S, 0.026 * S, C.woodDk, 6);
    return;
  }
  if (kind === 'raygun') {
    const S = Math.min(cx.w / 0.4, cx.h / 0.34, 1.5);
    mount(g, 0, 0.1 * S);
    const s = sub(g, 0, 0.16 * S, 0); s.scale.setScalar(S);
    const o = cyl(s, 0.05, 0.06, 0.22, m, 0, 0, 0, 8); o.rotation.z = Math.PI / 2; o.position.set(0, 0.04, 0);
    for (let i = 0; i < 3; i++) { const rg = torus(s, 0.05 - i * 0.008, 0.012, acc, 0.13 + i * 0.03, 0.04, 0, TAU, 8, 4); rg.rotation.y = Math.PI / 2; }
    ball(s, 0.03, M(0xff5a3a, 'glow'), 0.24, 0.04, 0);
    box(s, 0.05, 0.13, 0.04, tint(m, -0.3), -0.07, -0.1, 0).rotation.z = 0.25;
    box(s, 0.02, 0.09, 0.1, acc, -0.1, 0.02, 0); ball(s, 0.05, M(0x7fe0ff, 'shiny'), -0.02, 0.1, 0);
    return;
  }
  // blades: displayed on two rests, tip up to the right
  const L = Math.min(cx.w * 1.05, kind === 'dagger' || kind === 'tumi' ? 0.36 : 0.72);
  const ang = Math.min(0.7, Math.asin(Math.min(0.95, (cx.h * 0.9) / L)));
  const rise = Math.sin(ang) * L;
  for (const k of [-1, 1]) { box(g, 0.03, rise * (k < 0 ? 0.3 : 0.62) + 0.03, 0.03, C.dark, k * L * 0.22, 0, -0.02); }
  const s = sub(g, 0, rise * 0.5 + 0.04, 0); s.rotation.z = ang;
  const steel = /bronze/.test(cx.n) ? C.bronze : /gold/.test(cx.n) && kind === 'tumi' ? C.gold : C.steel;
  if (kind === 'tumi') {
    const blade = halfDisc(s, L * 0.3, 0.014, steel, L * 0.2, 0, 0); blade.rotation.z = -Math.PI / 2;
    box(s, L * 0.36, L * 0.09, 0.02, steel, -L * 0.0, -L * 0.045);
    // little deity on the handle
    box(s, L * 0.22, L * 0.2, 0.03, steel, -L * 0.3, -L * 0.1); ball(s, L * 0.1, steel, -L * 0.3, 0, 0.012, 1, 0.5);
    halfDisc(s, L * 0.15, 0.02, steel, -L * 0.44, 0, 0).rotation.z = Math.PI / 2;
    for (const k of [-1, 1]) gem(s, L * 0.03, C.turq, -L * 0.3 + k * L * 0.04, L * 0.02, 0.03);
    return;
  }
  if (kind === 'axe') {
    limb(s, [-L / 2, 0, 0], [L / 2, 0, 0], 0.018, 0.016, C.wood, 6);
    const b = halfDisc(s, L * 0.2, 0.018, steel, L * 0.36, 0.01, 0); b.scale.y = L * 0.28;
    box(s, L * 0.1, L * 0.08, 0.03, steel, L * 0.36, -0.03);
    for (let i = 0; i < 3; i++) box(s, 0.012, 0.042, 0.042, acc, -L * 0.4 + i * 0.05, -0.021);
    return;
  }
  const bl = kind === 'dagger' ? L * 0.6 : L * 0.74;
  if (kind === 'sabre') {
    for (let i = 0; i < 4; i++) { const seg = sub(s, -L * 0.24 + i * bl * 0.25, i * i * 0.008, 0); seg.rotation.z = i * 0.09; box(seg, bl * 0.27, 0.04 - i * 0.006, 0.01, i % 2 ? steel : tint(steel, 0.12), bl * 0.12, -0.02); }
  } else {
    box(s, bl, 0.05, 0.01, steel, -L * 0.24 + bl / 2, -0.025);
    box(s, bl * 0.9, 0.012, 0.014, tint(steel, -0.2), -L * 0.24 + bl * 0.45, -0.006);
    const tip = cyl(s, 0, 0.036, 0.07, steel, 0, 0, 0, 4); tip.rotation.z = -Math.PI / 2; tip.scale.z = 0.006; tip.position.set(-L * 0.24 + bl + 0.03, 0, 0);
  }
  box(s, 0.03, kind === 'dagger' ? 0.1 : 0.18, 0.035, acc, -L * 0.24, kind === 'dagger' ? -0.05 : -0.09);
  limb(s, [-L * 0.25, 0, 0], [-L * 0.43, 0, 0], 0.016, 0.018, kind === 'sabre' ? C.ivory : C.woodDk, 6);
  ball(s, 0.032, acc, -L * 0.45, 0, 0);
  if (cx.rar >= 2) gem(s, 0.018, C.red, -L * 0.24, 0, 0.022);
}

/* ============================================================
   BOXES, CASKETS, COFFINS
   ============================================================ */
type CasketKind = 'reliquary' | 'chest' | 'lacquer' | 'sarcophagus' | 'mummy' | 'tomb' | 'penbox';
function casket(g: O, cx: Cx, kind: CasketKind) {
  const { m, m2, r } = cx;
  const acc = m2 === m ? C.gold : m2;
  const gems = [C.red, C.lapis, C.turq, C.green];
  if (kind === 'mummy') {
    // anthropoid coffin standing upright
    const H = Math.min(cx.h, 1.25), S = H / 1.0;
    const s = sub(g); s.scale.setScalar(S); s.rotation.x = -0.06;
    const base = m === C.gold ? m : C.sandstone, face = m === C.gold ? C.gold : M(0xe8c070, 'shiny');
    box(s, 0.3, 0.04, 0.24, C.woodDk, 0, 0, 0);
    frustum(s, 0.2, 0.62, 0.17, 1.5, base, 0, 0.04);
    frustum(s, 0.3, 0.16, 0.2, 0.9, base, 0, 0.66);
    // wig + face + collar
    frustum(s, 0.3, 0.26, 0.2, 0.7, C.lapis, 0, 0.74);
    ball(s, 0.085, face, 0, 0.86, 0.06, 1.15, 0.7);
    for (const k of [-1, 1]) box(s, 0.03, 0.014, 0.012, C.ink, k * 0.035, 0.875, 0.118);
    box(s, 0.03, 0.08, 0.03, C.lapis, 0, 0.75, 0.1);
    for (let i = 0; i < 3; i++) box(s, 0.24 - i * 0.03, 0.022, 0.012, [C.red, C.turq, C.gold][i], 0, 0.69 - i * 0.026, 0.1 + i * 0.0);
    // bands of inscription
    box(s, 0.05, 0.56, 0.012, C.gold, 0, 0.06, 0.1 - 0.012).rotation.x = 0.07;
    for (let i = 0; i < 4; i++) box(s, 0.2 + i * 0.022, 0.024, 0.012, i % 2 ? C.gold : acc, 0, 0.12 + i * 0.13, 0.085 + i * 0.008);
    for (const k of [-1, 1]) for (let i = 0; i < 3; i++) box(s, 0.06, 0.07, 0.012, pick(r, gems), k * 0.07, 0.16 + i * 0.13, 0.085 + i * 0.008);
    return;
  }
  const w = Math.min(cx.w, kind === 'penbox' ? 0.4 : 0.6), d = Math.min(cx.d, w * (kind === 'penbox' ? 0.3 : 0.58)), h = Math.min(cx.h * 0.6, w * (kind === 'sarcophagus' || kind === 'tomb' ? 0.5 : 0.42));
  const dk = tint(m, -0.22), lt = tint(m, 0.18);
  if (kind === 'sarcophagus' || kind === 'tomb') {
    box(g, w * 1.04, h * 0.1, d * 1.06, dk);
    box(g, w, h * 0.72, d, m, 0, h * 0.1);
    for (const k of [-1, 1]) box(g, 0.05, h * 0.72, d * 1.03, lt, k * (w / 2 - 0.025), h * 0.1);
    const n = 4;
    for (let i = 0; i < n; i++) reliefFig(g, (-0.5 + (i + 0.5) / n) * w * 0.8, h * 0.16, h * 0.6, d / 2 + 0.012, lt, i % 2 ? -1 : 1, kind === 'tomb');
    box(g, w * 1.06, h * 0.1, d * 1.08, lt, 0, h * 0.82);
    if (kind === 'tomb') {
      // recumbent effigy
      const e = sub(g, 0, h * 0.92, 0);
      box(e, w * 0.7, 0.07, d * 0.5, lt, 0, 0, 0); ball(e, 0.06, lt, w * 0.3, 0.09, 0); box(e, 0.12, 0.04, d * 0.6, m, w * 0.31, 0, 0);
      box(e, 0.1, 0.05, d * 0.2, lt, 0.02, 0.07, 0); box(e, 0.05, 0.09, d * 0.36, lt, -w * 0.34, 0.04, 0);
    } else {
      const lid = frustum(g, w * 1.02, h * 0.22, d * 1.02, 0.5, m, 0, h * 0.92); lid.scale.x = w * 1.02;
      for (const k of [-1, 1]) for (const j of [-1, 1]) ball(g, h * 0.09, lt, k * w * 0.5, h * 0.98, j * d * 0.5, 1, 1, 0);
    }
    return;
  }
  if (kind === 'chest') {
    box(g, w, h * 0.66, d, m);
    const lid = cyl(g, d / 2, d / 2, w, m, 0, 0, 0, 8); lid.rotation.z = Math.PI / 2; lid.position.set(0, h * 0.66, 0); lid.scale.set(d / 2, w, d * 0.36);
    for (const x of [-0.36, 0, 0.36]) { box(g, 0.035, h * 0.68, d + 0.012, C.iron, x * w, 0); const b = cyl(g, d / 2 + 0.006, d / 2 + 0.006, 0.035, C.iron, 0, 0, 0, 8); b.rotation.z = Math.PI / 2; b.position.set(x * w, h * 0.66, 0); b.scale.set(d / 2 + 0.006, 0.035, d * 0.36 + 0.006); }
    box(g, 0.07, 0.09, 0.02, acc, 0, h * 0.5, d / 2 + 0.006);
    return;
  }
  if (kind === 'lacquer' || kind === 'penbox') {
    const hh = kind === 'penbox' ? h * 0.5 : h * 0.7;
    const body = m === C.lacquer && r() < 0.5 ? C.black : m;
    box(g, w, hh * 0.62, d, body);
    box(g, w * 1.02, hh * 0.36, d * 1.03, body, 0, hh * 0.64);
    box(g, w * 1.025, 0.012, d * 1.035, acc, 0, hh * 0.62);
    // maki-e sprinkle / inlay on the lid
    const top = hh + 0.001;
    for (let i = 0; i < (kind === 'penbox' ? 5 : 9); i++) {
      const x = rr(r, -0.42, 0.42) * w, z = rr(r, -0.36, 0.36) * d;
      if (kind === 'penbox') { const o = box(g, 0.05, 0.006, 0.05, i % 2 ? C.silver : acc, (-0.4 + i * 0.2) * w, top, 0); o.rotation.y = Math.PI / 4; }
      else if (i < 3) cyl(g, 0.03, 0.03, 0.006, acc, x, top, z, 6);
      else box(g, rr(r, 0.03, 0.1), 0.006, 0.012, i % 2 ? acc : M(0xbfe8e0, 'shiny'), x, top, z).rotation.y = rr(r, 0, 3);
    }
    if (kind === 'lacquer') box(g, 0.07, 0.03, 0.02, acc, 0, hh * 0.5, d / 2 + 0.008);
    return;
  }
  // reliquary: gabled house-shrine with enamel plaques and gems
  for (const k of [-1, 1]) for (const j of [-1, 1]) box(g, 0.05, 0.04, 0.05, acc, k * (w / 2 - 0.035), 0, j * (d / 2 - 0.035));
  box(g, w, h * 0.6, d, m, 0, 0.04);
  const roof = cyl(g, 1, 1, 1, m, 0, 0, 0, 3); roof.rotation.set(0, 0, Math.PI / 2); roof.scale.set(d * 0.62, w, d * 0.62);
  roof.rotation.set(Math.PI / 2, 0, Math.PI / 2); roof.position.set(0, 0.04 + h * 0.6 + d * 0.3, 0);
  box(g, w * 1.04, 0.02, d * 1.06, acc, 0, 0.04 + h * 0.6); box(g, w * 1.02, 0.02, d * 1.04, acc, 0, 0.04);
  box(g, w * 1.02, 0.03, 0.03, acc, 0, 0.04 + h * 0.6 + d * 0.6 - 0.02);
  for (let i = -1; i <= 1; i++) ball(g, 0.026, acc, i * w * 0.42, 0.04 + h * 0.6 + d * 0.62, 0);
  const n = 4;
  for (let i = 0; i < n; i++) {
    const x = (-0.5 + (i + 0.5) / n) * w * 0.9;
    box(g, w * 0.16, h * 0.42, 0.012, i % 2 ? C.lapis : C.turq, x, 0.04 + h * 0.09, d / 2 + 0.004);
    ball(g, w * 0.035, C.ivory, x, 0.04 + h * 0.4, d / 2 + 0.012, 1, 0.5);
    frustum(g, w * 0.1, h * 0.26, 0.016, 0.6, C.ivory, x, 0.04 + h * 0.1, d / 2 + 0.008);
    gem(g, 0.022, pick(r, gems), x, 0.04 + h * 0.6 + d * 0.2, d * 0.36).rotation.x = 0.5;
  }
}

/* ============================================================
   TEXTILES & COSTUME
   ============================================================ */
type TextileKind = 'tapestry' | 'carpet' | 'robe' | 'cape' | 'gown' | 'jacket' | 'fragment' | 'quilt' | 'band' | 'threads' | 'fan' | 'headdress' | 'hat' | 'gloves' | 'tunic';
function clothPalette(cx: Cx): Mat[] {
  const byStyle: Partial<Record<StyleId, Mat[]>> = {
    medieval: [M(0x27407a), M(0xa8322a), M(0xe8d8a8), M(0x3f7a4a), M(0xd9a82e)],
    islamic: [M(0xa8222a), M(0x1f3f8a), M(0xe8d8a8), M(0x2a9a9a), M(0xd9a82e)],
    asian: [M(0xc9302a), M(0xf0e2c0), M(0x1f3a66), M(0xd9a82e), M(0x3f8a6a)],
    precolumbian: [M(0xb5532e), M(0xd9a441), M(0x3f8f6f), M(0xecdcb8), M(0x2c1e1a)],
    popculture: [M(0xd4202a), M(0x1f5fe0), M(0xf2c21e), M(0x151515), M(0xf06a9a)],
    contemporary: [M(0xf06a9a), M(0x2ab0a0), M(0xf2c21e), M(0x5b5fd6), M(0xf4f0e0)],
    egyptian: [M(0xf0e6d0), M(0x2f6fa8), M(0xd9a82e), M(0xb5452a), M(0x4a8a5a)],
  };
  return byStyle[cx.art.style] ?? [M(0x8a2a3a), M(0x27407a), M(0xe8d8a8), M(0xd9a82e), M(0x3f7a4a)];
}
function rail(g: O, w: number, h: number, m: Mat = C.woodDk) {
  for (const k of [-1, 1]) { cyl(g, 0.014, 0.014, h, m, k * w / 2, 0, 0, 5); cyl(g, 0.04, 0.05, 0.02, m, k * w / 2, 0, 0, 6); ball(g, 0.022, C.gold, k * w / 2, h + 0.01, 0); }
  limb(g, [-w / 2 - 0.02, h - 0.02, 0], [w / 2 + 0.02, h - 0.02, 0], 0.012, 0.012, m, 5);
}
function textile(g: O, cx: Cx, kind: TextileKind) {
  const { r } = cx;
  const pal = clothPalette(cx);
  const a = pal[Math.floor(r() * 2)], b = pal[2], c = pal[3], d2 = pal[4];
  if (kind === 'tapestry' || kind === 'quilt' || kind === 'band' || kind === 'tunic') {
    const w = Math.min(cx.w, kind === 'tunic' ? 0.5 : 0.72), h = Math.min(cx.h, kind === 'band' ? 0.42 : 0.85);
    rail(g, w + 0.04, h + 0.06);
    const ch = h * (kind === 'band' ? 0.6 : 0.92), y0 = h + 0.02 - ch;
    if (kind === 'tunic') {
      box(g, w * 0.56, ch, 0.02, a, 0, y0); box(g, w, ch * 0.4, 0.02, a, 0, y0 + ch * 0.6);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) frustum(g, w * 0.1, ch * 0.09, 0.024, 0.3, (i + j) % 2 ? c : d2, (-0.5 + (i + 0.5) / 4) * w * 0.5, y0 + ch * (0.06 + j * 0.17));
      box(g, w * 0.57, ch * 0.06, 0.024, b, 0, y0); box(g, w * 0.2, ch * 0.1, 0.026, d2, 0, y0 + ch * 0.9);
      return;
    }
    // strips of cloth at slightly different depths = soft folds
    const n = 6;
    for (let i = 0; i < n; i++) box(g, w / n + 0.002, ch, 0.016, i % 2 ? a : tint(a, -0.06), (-0.5 + (i + 0.5) / n) * w, y0, (i % 2) * 0.006);
    if (kind === 'quilt') {
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) box(g, w * 0.17, ch * 0.17, 0.02, pick(r, pal), (-0.5 + (i + 0.5) / 5) * w * 0.92, y0 + ch * 0.03 + j * ch * 0.19, 0.006);
      return;
    }
    box(g, w, ch * 0.08, 0.022, b, 0, y0 + ch * 0.92, 0.004); box(g, w, ch * 0.08, 0.022, b, 0, y0, 0.004);
    for (const k of [-1, 1]) box(g, w * 0.05, ch, 0.022, b, k * w * 0.475, y0, 0.004);
    const z = 0.016;
    if (kind === 'band') {
      // a marching frieze of tiny riders
      for (let i = 0; i < 6; i++) {
        const x = (-0.5 + (i + 0.5) / 6) * w * 0.86, col = pick(r, [c, d2, pal[1]]);
        box(g, w * 0.08, ch * 0.2, 0.02, col, x, y0 + ch * 0.3, z); box(g, w * 0.03, ch * 0.24, 0.02, pick(r, pal), x, y0 + ch * 0.48, z);
        for (const k of [-1, 1]) box(g, w * 0.015, ch * 0.16, 0.02, col, x + k * w * 0.03, y0 + ch * 0.14, z);
        box(g, w * 0.03, ch * 0.12, 0.02, col, x + w * 0.05, y0 + ch * 0.44, z);
      }
    } else if (/unicorn/.test(cx.n)) {
      // white unicorn in a round fence
      torus(g, w * 0.26, w * 0.02, d2, 0, y0 + ch * 0.42, z, TAU, 12, 4);
      box(g, w * 0.26, ch * 0.14, 0.022, C.white, 0, y0 + ch * 0.34, z); box(g, w * 0.07, ch * 0.16, 0.022, C.white, w * 0.12, y0 + ch * 0.46, z);
      const hn = box(g, w * 0.02, ch * 0.14, 0.022, C.gold, 0, 0, 0); hn.position.set(w * 0.17, y0 + ch * 0.68, z); hn.rotation.z = -0.4;
      for (const k of [-1, 1]) box(g, w * 0.03, ch * 0.1, 0.022, C.white, k * w * 0.09, y0 + ch * 0.24, z);
      for (let i = 0; i < 12; i++) gem(g, w * 0.018, pick(r, [C.red, C.white, C.yellow]), rr(r, -0.4, 0.4) * w, y0 + rr(r, 0.12, 0.88) * ch, z + 0.004);
    } else {
      // figures under a castle
      box(g, w * 0.3, ch * 0.24, 0.02, C.cream, w * 0.2, y0 + ch * 0.5, z); for (const k of [-1, 1]) box(g, w * 0.07, ch * 0.34, 0.02, C.cream, w * 0.2 + k * w * 0.14, y0 + ch * 0.5, z);
      for (let i = 0; i < 3; i++) reliefFig(g, -w * 0.3 + i * w * 0.14, y0 + ch * 0.14, ch * 0.42, z, pick(r, [c, d2, C.cream]), 1, true);
      for (let i = 0; i < 8; i++) gem(g, w * 0.016, pick(r, [C.red, C.white, C.yellow]), rr(r, -0.42, 0.42) * w, y0 + rr(r, 0.12, 0.88) * ch, z + 0.004);
    }
    return;
  }
  if (kind === 'carpet' || kind === 'fragment') {
    const w = Math.min(cx.w, kind === 'fragment' ? 0.4 : 0.6), L = Math.min(cx.h * 1.05, kind === 'fragment' ? 0.34 : 0.92);
    const s = sub(g, 0, 0.0, -L * 0.2); s.rotation.x = -0.62;
    // support board
    box(s, w + 0.05, L + 0.04, 0.02, C.dark, 0, -0.02, -0.014);
    limb(g, [0, 0, -L * 0.55], [0, L * 0.5, -L * 0.3], 0.014, 0.014, C.dark, 4);
    box(s, w, L, 0.012, a);
    box(s, w * 0.84, L * 0.88, 0.016, b, 0, L * 0.06);
    box(s, w * 0.74, L * 0.82, 0.02, kind === 'fragment' ? pal[1] : a, 0, L * 0.09);
    if (kind === 'carpet') {
      const o = box(s, w * 0.34, w * 0.34, 0.024, c, 0, 0, 0); o.position.set(0, L * 0.5, 0); o.rotation.z = Math.PI / 4;
      const o2 = box(s, w * 0.18, w * 0.18, 0.028, d2, 0, 0, 0); o2.position.set(0, L * 0.5, 0); o2.rotation.z = Math.PI / 4;
      for (const ky of [0.2, 0.8]) for (const kx of [-1, 1]) { const q2 = box(s, w * 0.14, w * 0.14, 0.024, c, 0, 0, 0); q2.position.set(kx * w * 0.26, L * ky, 0); q2.rotation.z = Math.PI / 4; }
      for (let i = 0; i < 8; i++) gem(s, w * 0.022, pick(r, [d2, b, c]), rr(r, -0.3, 0.3) * w, L * rr(r, 0.14, 0.86), 0.014);
      for (let i = 0; i < 9; i++) for (const e of [0, 1]) box(s, 0.008, 0.035, 0.008, b, (-0.5 + (i + 0.5) / 9) * w, e ? L : -0.035, 0);
    } else {
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) frustum(s, w * 0.2, L * 0.2, 0.024, 0.3, (i + j) % 2 ? c : d2, (i - 1) * w * 0.23, L * (0.16 + j * 0.25));
      if (/feather/.test(cx.n)) for (let i = 0; i < 7; i++) box(s, w * 0.09, L * 0.3, 0.012, pick(r, [C.turq, C.green, C.red, C.yellow]), (-0.5 + (i + 0.5) / 7) * w * 0.9, L * 0.78, 0.02).rotation.z = rr(r, -0.2, 0.2);
    }
    return;
  }
  if (kind === 'threads') {
    const w = Math.min(cx.w, 0.6), h = Math.min(cx.h, 0.9);
    box(g, w, 0.03, w * 0.6, C.white); box(g, w, 0.02, w * 0.6, C.dark, 0, h - 0.02);
    for (const k of [-1, 1]) cyl(g, 0.012, 0.012, h, C.dark, k * (w / 2 - 0.012), 0, -w * 0.28, 4);
    const cols = [C.red, C.pink, C.orange, C.white, C.red];
    for (let i = 0; i < 26; i++) { const x = rr(r, -0.45, 0.45) * w, z = rr(r, -0.24, 0.24) * w; limb(g, [x, 0.03, z], [x + rr(r, -0.12, 0.12) * w, h - 0.02, z + rr(r, -0.08, 0.08) * w], 0.005, 0.005, pick(r, cols), 3); }
    return;
  }
  if (kind === 'fan' || kind === 'headdress') {
    const R = Math.min(cx.w * 0.5, cx.h * 0.8, kind === 'headdress' ? 0.4 : 0.3);
    mount(g, 0, R * 0.3);
    const s = sub(g, 0, R * 0.26, 0); s.rotation.x = -0.12;
    const n = kind === 'headdress' ? 13 : 9, spread = kind === 'headdress' ? 2.5 : 2.3;
    for (let i = 0; i < n; i++) {
      const ang = (i / (n - 1) - 0.5) * spread;
      const blade = sub(s); blade.rotation.z = -ang;
      if (kind === 'headdress') {
        box(blade, R * 0.15, R * 0.95, 0.012, i % 2 ? C.jade : C.turq, 0, R * 0.12, (i % 2) * 0.006);
        box(blade, R * 0.1, R * 0.2, 0.016, i % 3 ? C.red : C.gold, 0, R * 0.14, 0.01);
      } else {
        box(blade, R * 0.26, R * 0.78, 0.008, i % 2 ? a : tint(a, 0.1), 0, R * 0.22, (i % 2) * 0.004);
        box(blade, R * 0.04, R * 1.0, 0.012, C.woodDk, 0, 0, -0.004);
        if (i % 2) gem(blade, R * 0.06, pick(r, [c, d2, C.pink]), 0, R * 0.7, 0.008);
      }
    }
    if (kind === 'headdress') { halfDisc(s, R * 0.3, 0.03, C.gold, 0, 0.02, 0.012); for (let i = -2; i <= 2; i++) gem(s, R * 0.04, i % 2 ? C.turq : C.red, i * R * 0.1, R * 0.12, 0.03); }
    else ball(s, R * 0.06, C.gold, 0, 0.01, 0.008);
    return;
  }
  if (kind === 'hat' || kind === 'gloves') {
    const S = Math.min(cx.w / 0.36, cx.h / 0.4, 1.5);
    const s = sub(g); s.scale.setScalar(S);
    if (kind === 'hat') {
      cyl(s, 0.05, 0.07, 0.02, C.dark); cyl(s, 0.015, 0.015, 0.1, C.dark, 0, 0, 0, 5); ball(s, 0.085, C.cream, 0, 0.17, 0, 1.1, 1, 0);
      const brim = cyl(s, 0.19, 0.19, 0.016, a, 0, 0.23, 0, 10); brim.rotation.z = 0.08;
      cyl(s, 0.095, 0.11, 0.1, a, 0, 0.24, 0, 8); cyl(s, 0.112, 0.112, 0.03, C.ink, 0, 0.245, 0, 8);
      box(s, 0.12, 0.012, 0.06, tint(a, -0.2), 0, 0.336, 0);
    } else {
      rail(s, 0.26, 0.34);
      for (const k of [-1, 1]) {
        limb(s, [k * 0.07, 0.32, 0], [k * 0.08, 0.22, 0.02], 0.004, 0.004, C.white, 3);
        const mitt = sub(s, k * 0.08, 0.12, 0.03); mitt.rotation.z = k * 0.15;
        ball(mitt, 0.075, a, 0, 0.02, 0, 1.25, 0.85); ball(mitt, 0.035, a, k * 0.065, 0.03, 0.02, 1.2);
        cyl(mitt, 0.055, 0.05, 0.06, C.white, 0, 0.08, 0, 8);
      }
    }
    return;
  }
  // garments on a T-stand
  const H = Math.min(cx.h, 1.15), S = H / 1.1;
  const s = sub(g); s.scale.setScalar(S);
  cyl(s, 0.1, 0.13, 0.025, C.dark); cyl(s, 0.014, 0.014, 1.0, C.dark, 0, 0, 0, 5);
  if (kind === 'robe') {
    limb(s, [-0.24, 0.94, 0], [0.24, 0.94, 0], 0.012, 0.012, C.woodDk, 5);
    frustum(s, 0.34, 0.74, 0.06, 0.78, a, 0, 0.2);
    for (const k of [-1, 1]) { box(s, 0.17, 0.4, 0.05, a, k * 0.2, 0.54); box(s, 0.17, 0.04, 0.054, b, k * 0.2, 0.54); }
    for (const k of [-1, 1]) { const col = box(s, 0.04, 0.5, 0.012, b, 0, 0, 0); col.position.set(k * 0.03, 0.7, 0.034); col.rotation.z = k * 0.1; }
    box(s, 0.28, 0.07, 0.066, c, 0, 0.5); // obi
    for (let i = 0; i < 9; i++) gem(s, 0.022, pick(r, [c, d2, b]), rr(r, -0.14, 0.14), rr(r, 0.24, 0.48), 0.034).scale.z = 0.006;
    box(s, 0.35, 0.03, 0.064, b, 0, 0.2);
  } else if (kind === 'cape') {
    ball(s, 0.07, C.cream, 0, 0.98, 0, 1.1, 1, 0);
    frustum(s, 0.5, 0.74, 0.16, 0.42, a, 0, 0.2, -0.04);
    frustum(s, 0.2, 0.3, 0.12, 1.4, C.cream, 0, 0.6, 0.02);
    box(s, 0.2, 0.05, 0.1, b, 0, 0.88, 0.02); gem(s, 0.03, C.gold, 0, 0.88, 0.08);
    box(s, 0.51, 0.03, 0.165, b, 0, 0.2, -0.04);
  } else if (kind === 'gown') {
    frustum(s, 0.44, 0.6, 0.36, 0.34, a, 0, 0.03);
    frustum(s, 0.15, 0.3, 0.11, 1.5, a, 0, 0.63);
    for (const k of [-1, 1]) box(s, 0.03, 0.1, 0.03, a, k * 0.08, 0.92);
    for (let i = 0; i < 16; i++) gem(s, 0.016, i % 2 ? C.silver : b, rr(r, -0.16, 0.16), rr(r, 0.1, 0.9), 0.09 + rr(r, 0, 0.08));
    box(s, 0.16, 0.03, 0.12, b, 0, 0.62);
  } else { // jacket
    frustum(s, 0.3, 0.42, 0.16, 1.2, a, 0, 0.5);
    for (const k of [-1, 1]) { limb(s, [k * 0.17, 0.9, 0], [k * 0.27, 0.52, 0.02], 0.055, 0.045, a, 5); const lp = box(s, 0.06, 0.2, 0.012, tint(a, -0.25), 0, 0, 0); lp.position.set(k * 0.045, 0.8, 0.09); lp.rotation.z = k * 0.2; }
    box(s, 0.012, 0.34, 0.012, C.silver, 0, 0.5, 0.082);
    box(s, 0.2, 0.05, 0.14, tint(a, -0.25), 0, 0.92);
    if (cx.rar >= 2) { const sg = box(s, 0.12, 0.012, 0.01, C.white, 0, 0, 0); sg.position.set(-0.08, 0.66, 0.086); sg.rotation.z = 0.3; }
  }
}

/* ============================================================
   MODERN & CONTEMPORARY FORMS
   ============================================================ */
type AbstractKind = 'cubes' | 'knot' | 'twist' | 'orb' | 'mobile' | 'form' | 'bird' | 'spider' | 'balloon' | 'beams' | 'row' | 'stack'
  | 'bean' | 'fold' | 'totem' | 'arch' | 'stride' | 'soft' | 'neon' | 'tank' | 'sweets' | 'lightbox' | 'assemblage';
const ABSTRACT_SEEDED: AbstractKind[] = ['cubes', 'knot', 'twist', 'orb', 'mobile', 'form', 'beams', 'totem', 'arch', 'fold'];
function abstractForm(g: O, cx: Cx, kind: AbstractKind) {
  const { m, r } = cx;
  const bright = [C.red, C.yellow, C.blue, C.pink, C.orange, C.teal, C.purple].map(x => M(x.hex, 'shiny'));
  const H = Math.min(cx.h, 1.3), W = Math.min(cx.w, cx.d, 0.62);
  if (kind === 'cubes') {
    let y = 0, s = W * 0.62;
    const n = ri(r, 3, 4);
    for (let i = 0; i < n; i++) {
      const o = box(g, s, s, s, i % 2 ? tint(m, 0.15) : m, rr(r, -0.04, 0.04), y, rr(r, -0.04, 0.04)); o.rotation.y = rr(r, 0, 1.5);
      y += s; s *= rr(r, 0.66, 0.82);
      if (y + s > H) break;
    }
  } else if (kind === 'knot') {
    const R = Math.min(W * 0.36, H * 0.3);
    const o = mesh(g, G('knot', () => new THREE.TorusKnotGeometry(1, 0.3, 48, 6, 2, 3)), m);
    o.scale.setScalar(R); o.position.set(0, R * 1.75, 0); o.rotation.y = rr(r, 0, 3);
    cyl(g, R * 0.2, R * 0.3, R * 0.3, tint(m, -0.3), 0, 0, 0, 6);
  } else if (kind === 'twist') {
    const n = 12, hh = Math.min(H, 1.1) / n, w = W * 0.5, tw = rr(r, 0.12, 0.22) * (r() < 0.5 ? 1 : -1);
    for (let i = 0; i < n; i++) { const k = 1 - (i / n) * 0.45; const o = box(g, w * k, hh * 1.02, w * k * 0.7, i % 2 ? m : tint(m, 0.1), 0, i * hh, 0); o.rotation.y = i * tw; }
  } else if (kind === 'orb') {
    const R = Math.min(W * 0.34, H * 0.3);
    cyl(g, R * 0.25, R * 0.5, R * 0.5, tint(m, -0.3), 0, 0, 0, 6);
    ball(g, R, m, 0, R * 1.5, 0, 1, 1, 1);
    const ringM = pick(r, bright);
    const o = torus(g, R * 1.4, R * 0.09, ringM, 0, R * 1.5, 0, TAU, 16, 4); o.rotation.set(Math.PI / 2 + rr(r, -0.5, 0.5), 0, rr(r, -0.4, 0.4));
    if (r() < 0.5) { const o2 = torus(g, R * 1.2, R * 0.06, pick(r, bright), 0, R * 1.5, 0, TAU, 16, 4); o2.rotation.set(rr(r, 0, 1), rr(r, 0, 2), 0); }
  } else if (kind === 'mobile') {
    const hh = Math.min(H, 1.1);
    cyl(g, 0.02, 0.14, 0.05, C.ink, 0, 0, 0, 6);
    limb(g, [0, 0.04, 0], [0.03, hh * 0.86, 0], 0.014, 0.01, C.ink, 5);
    const arm = (x0: number, y0: number, len: number, depth: number, dir: number) => {
      const x1 = x0 + dir * len, y1 = y0 - len * 0.22;
      limb(g, [x0, y0, 0], [x1, y1, 0], 0.006, 0.006, C.ink, 4);
      const plate = disc(g, rr(r, 0.05, 0.085), 0.008, pick(r, bright), x1, y1 - 0.03, 0, 7); plate.rotation.y = rr(r, -0.6, 0.6); plate.rotation.z = rr(r, 0, 3);
      if (depth > 0) arm(x0 - dir * len * 0.5, y0 + len * 0.12, len * 0.8, depth - 1, -dir), limb(g, [x0, y0, 0], [x0 - dir * len * 0.5, y0 + len * 0.12, 0], 0.006, 0.006, C.ink, 4);
    };
    arm(0.03, hh * 0.86, W * 0.42, 3, 1);
  } else if (kind === 'form') {
    // pierced, pebble-smooth reclining form
    const s = W / 0.62;
    const o = torus(g, 0.16 * s, 0.085 * s, m, -0.06 * s, 0.24 * s, 0, TAU, 10, 6); o.rotation.y = 0.3; o.scale.y *= 1.25;
    ball(g, 0.15 * s, m, 0.17 * s, 0.15 * s, 0.02, 0.85, 0.9);
    ball(g, 0.09 * s, m, 0.24 * s, 0.33 * s, 0, 1.1);
    ball(g, 0.11 * s, m, -0.22 * s, 0.1 * s, 0.03, 0.8);
  } else if (kind === 'bird') {
    // a single soaring blade
    const hh = Math.min(H, 1.35);
    cyl(g, 0.07, 0.09, 0.07, C.stone, 0, 0, 0, 8); cyl(g, 0.035, 0.05, 0.06, C.stone, 0, 0.07, 0, 6);
    const o = lathe(g, scaleProfile([.3, 0, .46, .1, .9, .42, 1, .6, .7, .86, .3, .97, 0, 1], 0.075, hh - 0.13), m, 0, 0.13, 0, 8);
    o.rotation.z = -0.07; o.scale.z = 0.75;
  } else if (kind === 'spider') {
    const hh = Math.min(H, 1.0), s = W / 0.62;
    ball(g, 0.1 * s, m, 0, hh * 0.72, 0, 0.9, 1.2, 1); ball(g, 0.06 * s, m, 0, hh * 0.7, 0.13 * s);
    ball(g, 0.07 * s, C.ivory, 0, hh * 0.6, -0.02, 0.9, 1, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.39, kx = Math.cos(a), kz = Math.sin(a);
      limb(g, [kx * 0.07 * s, hh * 0.72, kz * 0.07 * s], [kx * 0.24 * s, hh * 0.98, kz * 0.24 * s], 0.016 * s, 0.014 * s, m, 4);
      limb(g, [kx * 0.24 * s, hh * 0.98, kz * 0.24 * s], [kx * 0.4 * s, 0, kz * 0.4 * s], 0.014 * s, 0.006 * s, m, 4);
    }
  } else if (kind === 'balloon') {
    // the balloon dog
    const s = Math.min(W / 0.6, H / 0.7), mm = M(m.hex, 'shiny');
    const seg = (a: V3, b: V3, rad: number) => { limb(g, [a[0] * s, a[1] * s, a[2] * s], [b[0] * s, b[1] * s, b[2] * s], rad * s, rad * s, mm, 8); ball(g, rad * s, mm, a[0] * s, a[1] * s, a[2] * s); ball(g, rad * s, mm, b[0] * s, b[1] * s, b[2] * s); };
    seg([-0.16, 0.36, 0], [0.14, 0.36, 0], 0.075);
    for (const k of [-1, 1]) { seg([-0.2, 0.3, k * 0.07], [-0.22, 0.07, k * 0.08], 0.062); seg([0.18, 0.3, k * 0.07], [0.2, 0.07, k * 0.08], 0.062); seg([0.2, 0.62, k * 0.06], [0.14, 0.8, k * 0.1], 0.055); }
    seg([0.18, 0.42, 0], [0.22, 0.56, 0], 0.062);
    seg([0.26, 0.62, 0], [0.42, 0.58, 0], 0.062); ball(g, 0.025 * s, mm, 0.5 * s, 0.57 * s, 0);
    seg([-0.24, 0.42, 0], [-0.34, 0.62, 0], 0.045); ball(g, 0.02 * s, mm, -0.37 * s, 0.69 * s, 0);
  } else if (kind === 'beams') {
    const hh = Math.min(H, 1.1);
    for (let i = 0; i < 6; i++) {
      const a = r() * TAU, len = hh * rr(r, 0.55, 0.95), lean = rr(r, 0.15, 0.6);
      const x0 = Math.cos(a) * W * 0.25, z0 = Math.sin(a) * W * 0.25;
      const o = limb(g, [x0, 0, z0], [x0 - Math.cos(a) * len * Math.sin(lean), len * Math.cos(lean), z0 - Math.sin(a) * len * Math.sin(lean)], 0.03, 0.03, i % 3 === 0 ? pick(r, bright) : m, 4);
      void o;
    }
    box(g, W * 0.7, 0.03, W * 0.7, tint(m, -0.3));
  } else if (kind === 'row') {
    const n = 4, s = Math.min(cx.w / (n * 1.5), 0.16);
    for (let i = 0; i < n; i++) box(g, s, s, s, m, (i - (n - 1) / 2) * s * 1.5, 0, 0);
  } else if (kind === 'stack') {
    // wall-less stack of identical boxes with gaps
    const hh = Math.min(H, 1.2), n = 5, bh = hh / (n * 1.9);
    cyl(g, 0.012, 0.012, hh, C.steel, 0, 0, -0.1, 4);
    for (let i = 0; i < n; i++) { box(g, 0.34, bh, 0.26, m, 0, bh * 0.6 + i * bh * 1.9, 0); box(g, 0.342, bh * 0.2, 0.262, M(0xf2a23a, 'glow'), 0, bh * 0.6 + i * bh * 1.9, 0); }
  } else if (kind === 'bean') {
    const s = W / 0.62;
    ball(g, 0.26 * s, M(0xc8d4de, 'shiny'), 0, 0.2 * s, 0, 0.72, 0.66, 2);
    ball(g, 0.12 * s, M(0xaebcc8, 'shiny'), 0, 0.06 * s, 0, 0.4, 0.8, 1);
  } else if (kind === 'fold') {
    const hh = Math.min(H, 0.9), w = W * 0.5;
    const p1 = box(g, w, hh, 0.02, m, 0, 0, 0); p1.position.set(-w * 0.42, hh / 2, 0); p1.rotation.y = 0.75;
    const p2 = box(g, w, hh * 0.8, 0.02, tint(m, 0.12), 0, 0, 0); p2.position.set(w * 0.42, hh * 0.4, 0); p2.rotation.y = -0.75;
    const p3 = box(g, w * 0.8, hh * 0.5, 0.02, tint(m, -0.1), 0, 0, 0); p3.position.set(w * 0.2, hh * 0.76, 0.04); p3.rotation.set(0.5, -0.4, 0.5);
  } else if (kind === 'totem') {
    const hh = Math.min(H, 1.25);
    let y = 0, i = 0;
    while (y < hh - 0.1) {
      const s = rr(r, 0.12, 0.2), k = i % 4, mm = i % 2 ? tint(m, 0.12) : m;
      if (k === 0) box(g, s * 1.3, s, s * 1.3, mm, 0, y, 0);
      else if (k === 1) ball(g, s * 0.7, mm, 0, y + s * 0.6, 0, 0.85);
      else if (k === 2) cyl(g, s * 0.3, s * 0.75, s, mm, 0, y, 0, 6);
      else cyl(g, s * 0.75, s * 0.3, s, mm, 0, y, 0, 6);
      y += s * (k === 1 ? 1.15 : 1); i++;
    }
  } else if (kind === 'arch') {
    const hh = Math.min(H, 0.9), w = W * 0.9;
    const o = torus(g, w * 0.36, w * 0.09, m, 0, 0, 0, Math.PI, 10, 4); o.scale.y = hh / (w * 0.45);
    ball(g, w * 0.1, pick(r, bright), 0, hh * 0.3, 0);
  } else if (kind === 'stride') {
    // striding figure streaming with fins of motion
    const hh = Math.min(H, 1.35);
    const f = standingFigure(g, { m, m2: m, stride: 1.6, arms: 3, head: 1 }, r); f.scale.setScalar(hh); f.rotation.y = Math.PI / 2;
    for (const [x, y, w2, h2] of [[-0.1, 0.5, 0.2, 0.26], [-0.12, 0.2, 0.22, 0.16], [-0.06, 0.8, 0.14, 0.14], [0.08, 0.12, 0.16, 0.1]] as const) {
      const fin = box(g, w2 * hh, h2 * hh, 0.05 * hh, tint(m, 0.1), 0, 0, 0); fin.position.set(x * hh, y * hh, 0); fin.rotation.z = 0.5;
    }
  } else if (kind === 'soft') {
    // a giant floppy burger
    const s = W / 0.6;
    ball(g, 0.25 * s, M(0xd9a05a), 0, 0.09 * s, 0, 0.4, 1, 1);
    cyl(g, 0.27 * s, 0.27 * s, 0.05 * s, M(0x6a3a22), 0, 0.12 * s, 0, 10);
    cyl(g, 0.29 * s, 0.29 * s, 0.02 * s, C.yellow, 0, 0.17 * s, 0, 4);
    cyl(g, 0.28 * s, 0.28 * s, 0.025 * s, C.leafLt, 0, 0.19 * s, 0, 9);
    ball(g, 0.26 * s, M(0xe0aa60), 0, 0.22 * s, 0, 0.6, 1, 1);
    for (let i = 0; i < 8; i++) { const a = r() * TAU, d = rr(r, 0, 0.16) * s; ball(g, 0.014 * s, C.cream, Math.cos(a) * d, 0.37 * s - d * 0.35, Math.sin(a) * d); }
  } else if (kind === 'neon') {
    const w = Math.min(cx.w, 0.62), hh = Math.min(cx.h, 0.6);
    box(g, w, hh, 0.03, M(0x1c1c24), 0, 0.02, -0.03); box(g, w * 0.5, 0.02, 0.16, C.dark);
    const col = M(/blue/.test(cx.n) ? 0x5ac8ff : pick(r, [0xff4a9a, 0x5ac8ff, 0xfff05a, 0x7aff9a]), 'glow');
    // a line of cursive squiggle
    for (let row = 0; row < 2; row++) {
      let x = -w * 0.4; const y = 0.02 + hh * (0.62 - row * 0.34);
      while (x < w * 0.36) {
        const len = rr(r, 0.05, 0.1);
        if (r() < 0.5) torus(g, len * 0.45, 0.009, col, x + len * 0.45, y, 0, Math.PI * 1.6, 8, 4).rotation.z = rr(r, 0, 3);
        else { limb(g, [x, y - 0.05, 0], [x + len * 0.3, y + 0.07, 0], 0.009, 0.009, col, 4); limb(g, [x + len * 0.3, y + 0.07, 0], [x + len * 0.8, y - 0.04, 0], 0.009, 0.009, col, 4); }
        x += len + 0.02;
      }
    }
  } else if (kind === 'tank') {
    // the shark in its tank
    const w = Math.min(cx.w, 0.8), hh = Math.min(cx.h, 0.56), d = Math.min(cx.d, 0.4);
    box(g, w, 0.03, d, C.white);
    const tankM = M(0x9fd8d0, 'glass');
    box(g, w - 0.02, hh - 0.03, d - 0.02, tankM, 0, 0.03).userData.glass = true;
    for (const kx of [-1, 0, 1]) for (const kz of [-1, 1]) box(g, 0.024, hh, 0.024, C.white, kx * (w / 2 - 0.012), 0, kz * (d / 2 - 0.012));
    for (const kz of [-1, 1]) box(g, w, 0.024, 0.024, C.white, 0, hh - 0.024, kz * (d / 2 - 0.012));
    for (const kx of [-1, 0, 1]) box(g, 0.024, 0.024, d, C.white, kx * (w / 2 - 0.012), hh - 0.024, 0);
    const s = sub(g, 0, hh * 0.52, 0); const sm = M(0x7f8f9a), k = w / 0.8;
    limb(s, [-0.22 * k, 0, 0], [0.24 * k, 0, 0], 0.045 * k, 0.085 * k, sm, 6); limb(s, [0.24 * k, 0, 0], [0.36 * k, -0.01, 0], 0.085 * k, 0.02 * k, sm, 6);
    limb(s, [-0.22 * k, 0, 0], [-0.3 * k, 0, 0], 0.045 * k, 0.02 * k, sm, 6);
    const fin = cyl(s, 0, 0.06 * k, 0.12 * k, sm, 0.04 * k, 0.06 * k, 0, 4); fin.scale.z = 0.012; fin.rotation.z = 0.5;
    const t1 = cyl(s, 0, 0.05 * k, 0.14 * k, sm, 0, 0, 0, 4); t1.scale.z = 0.012; t1.position.set(-0.33 * k, 0.06 * k, 0); t1.rotation.z = 0.6;
    const t2 = cyl(s, 0, 0.04 * k, 0.09 * k, sm, 0, 0, 0, 4); t2.scale.z = 0.012; t2.position.set(-0.32 * k, -0.04 * k, 0); t2.rotation.z = 2.4;
    for (const kz of [-1, 1]) { const pf = box(s, 0.1 * k, 0.012, 0.07 * k, sm, 0.12 * k, -0.06 * k, kz * 0.08 * k); pf.rotation.x = kz * 0.5; ball(s, 0.012 * k, C.ink, 0.29 * k, 0.02 * k, kz * 0.05 * k); }
    box(s, 0.07 * k, 0.012, 0.07 * k, C.white, 0.31 * k, -0.035 * k, 0);
  } else if (kind === 'sweets') {
    const cols = [C.red, C.yellow, C.blue, C.green, C.pink, C.orange, M(0xe8e8f0, 'shiny')].map(x => M(x.hex, 'shiny'));
    for (let i = 0; i < 70; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * W * 0.5, y = Math.max(0, (W * 0.5 - d) * 0.75) * r();
      const o = box(g, 0.05, 0.022, 0.03, pick(r, cols), Math.cos(a) * d, y, Math.sin(a) * d); o.rotation.set(r() * 0.6, r() * 3, r() * 0.6);
    }
  } else if (kind === 'lightbox') {
    const w = Math.min(cx.w, 0.7), hh = Math.min(cx.h, 0.62);
    box(g, 0.3, 0.02, 0.2, C.dark); for (const k of [-1, 1]) cyl(g, 0.012, 0.012, 0.3, C.dark, k * 0.12, 0, 0, 4);
    box(g, w, hh, 0.05, M(0x22242c), 0, 0.24, 0);
    const room = /room|space|light and space|shifting/.test(cx.n);
    const sky = M(pick(r, [0x8fd0ff, 0xffd08f, 0xc8a0ff, 0xff9ab0]), 'glow'), sea = M(pick(r, [0x3f7fd0, 0x3fb0a0, 0x6a5ad0, 0xe86a8a]), 'glow');
    if (room) { box(g, w * 0.92, hh * 0.9, 0.054, sky, 0, 0.24 + hh * 0.05, 0); box(g, w * 0.5, hh * 0.5, 0.058, sea, 0, 0.24 + hh * 0.25, 0); }
    else { box(g, w * 0.92, hh * 0.5, 0.054, sky, 0, 0.24 + hh * 0.45, 0); box(g, w * 0.92, hh * 0.4, 0.054, sea, 0, 0.24 + hh * 0.05, 0); if (/text|conceptual/.test(cx.n)) textLines(g, w * 0.6, 0.24 + hh * 0.3, 0.24 + hh * 0.8, 0.03, M(0xffffff, 'glow'), r, 0.06, 0.02); else disc(g, hh * 0.09, 0.06, M(0xfff4c0, 'glow'), w * 0.2, 0.24 + hh * 0.66, 0, 8); }
  } else { // assemblage
    box(g, 0.3, 0.3, 0.3, C.wood, 0, 0, 0).rotation.y = 0.3;
    const wheel = torus(g, 0.16, 0.016, C.ink, 0, 0.52, 0, TAU, 12, 4); wheel.rotation.y = 0.5;
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI; const sp = limb(g, [Math.cos(a) * 0.16 * Math.cos(0.5), 0.52 + Math.sin(a) * 0.16, -Math.cos(a) * 0.16 * Math.sin(0.5)], [-Math.cos(a) * 0.16 * Math.cos(0.5), 0.52 - Math.sin(a) * 0.16, Math.cos(a) * 0.16 * Math.sin(0.5)], 0.004, 0.004, C.steel, 3); void sp; }
    limb(g, [0, 0.3, 0], [0, 0.52, 0], 0.012, 0.012, C.steel, 4);
    ball(g, 0.06, pick(r, bright), 0.14, 0.34, 0.1); box(g, 0.1, 0.14, 0.02, pick(r, bright), -0.12, 0.3, 0.12).rotation.y = -0.4;
  }
}

/* ============================================================
   POP CULTURE — giant bright everyday objects
   ============================================================ */
type PopKind = 'can' | 'robot' | 'guitar' | 'poster' | 'reel' | 'console' | 'arcade' | 'sneaker' | 'jukebox' | 'comic' | 'phone' | 'toy';
const POP_SEEDED: PopKind[] = ['can', 'robot', 'guitar', 'reel', 'console', 'sneaker', 'toy'];
function popObject(g: O, cx: Cx, kind: PopKind) {
  const { r } = cx;
  const bright = [0xf23a6a, 0xf2c21e, 0x2f8fe0, 0x3ac08a, 0xf2801e, 0x8a4ad0].map(h => M(h, 'shiny'));
  const a = pick(r, bright), b = pick(r, bright.filter(x => x !== a));
  if (kind === 'can') {
    const H = Math.min(cx.h, 0.7), R = Math.min(cx.w * 0.4, H * 0.34);
    cyl(g, R, R, H * 0.04, C.silver, 0, 0, 0, 12);
    cyl(g, R * 0.98, R * 0.98, H * 0.46, C.white, 0, H * 0.04, 0, 12);
    cyl(g, R * 0.98, R * 0.98, H * 0.44, M(0xd4202a, 'shiny'), 0, H * 0.5, 0, 12);
    cyl(g, R, R, H * 0.05, C.silver, 0, H * 0.94, 0, 12);
    cyl(g, R * 0.3, R * 0.3, 0.01, C.gold, 0, 0, 0, 10).position.set(0, H * 0.5, R * 0.96); (g.children[g.children.length - 1] as THREE.Mesh).rotation.x = Math.PI / 2;
    box(g, R * 1.0, H * 0.07, 0.012, C.white, 0, H * 0.7, R * 0.93); box(g, R * 0.9, H * 0.05, 0.012, C.ink, 0, H * 0.22, R * 0.93);
  } else if (kind === 'robot' || kind === 'toy') {
    const S = Math.min(cx.w / 0.5, cx.h / 0.8, 1.5);
    const s = sub(g); s.scale.setScalar(S);
    const body = kind === 'robot' ? (/tin/.test(cx.n) ? M(0xd43a2a, 'shiny') : C.silver) : a;
    for (const k of [-1, 1]) { box(s, 0.1, 0.2, 0.14, tint(body, -0.2), k * 0.09, 0, 0.01); limb(s, [k * 0.19, 0.5, 0], [k * 0.25, 0.28, 0.04], 0.035, 0.035, tint(body, -0.2), 6); box(s, 0.07, 0.07, 0.07, b, k * 0.25, 0.2, 0.04); }
    box(s, 0.32, 0.34, 0.2, body, 0, 0.2);
    box(s, 0.2, 0.14, 0.02, C.ink, 0, 0.34, 0.1); for (let i = 0; i < 3; i++) ball(s, 0.022, M([0xff4a3a, 0xffe04a, 0x4aff8a][i], 'glow'), -0.06 + i * 0.06, 0.41, 0.11);
    box(s, 0.14, 0.02, 0.02, b, 0, 0.26, 0.105);
    box(s, 0.06, 0.04, 0.06, tint(body, -0.2), 0, 0.54);
    box(s, 0.24, 0.18, 0.18, body, 0, 0.58);
    for (const k of [-1, 1]) { ball(s, 0.035, M(0xfff06a, 'glow'), k * 0.06, 0.68, 0.09); cyl(s, 0.02, 0.02, 0.05, b, k * 0.14, 0.64, 0, 6).rotation.z = Math.PI / 2; }
    box(s, 0.12, 0.02, 0.02, C.ink, 0, 0.61, 0.092);
    limb(s, [0, 0.76, 0], [0, 0.86, 0], 0.008, 0.008, C.ink, 4); ball(s, 0.025, M(0xff4a3a, 'glow'), 0, 0.88, 0);
    if (kind === 'robot') { const key = sub(s, 0, 0.36, -0.12); cyl(key, 0.012, 0.012, 0.06, C.gold, 0, 0, 0, 5).rotation.x = Math.PI / 2; torus(key, 0.04, 0.012, C.gold, 0, 0.0, -0.07, TAU, 8, 4); }
  } else if (kind === 'guitar') {
    const H = Math.min(cx.h, 1.05), S = H / 1.0;
    const s = sub(g, 0, 0, 0); s.scale.setScalar(S);
    cyl(s, 0.1, 0.13, 0.025, C.ink); cyl(s, 0.012, 0.012, 0.5, C.ink, 0, 0, -0.05, 4);
    const gz = sub(s, 0, 0.06, 0); gz.rotation.z = -0.12; gz.rotation.x = -0.08;
    disc(gz, 0.17, 0.05, a, 0, 0.17, 0, 12); disc(gz, 0.13, 0.05, a, 0, 0.38, 0, 12);
    disc(gz, 0.1, 0.054, C.white, 0.02, 0.2, 0, 10);
    box(gz, 0.055, 0.5, 0.03, C.woodDk, 0, 0.42, 0.01); box(gz, 0.08, 0.13, 0.03, a, 0, 0.9, 0.005);
    for (const k of [-1, 1]) for (let i = 0; i < 3; i++) ball(gz, 0.014, C.silver, k * 0.05, 0.92 + i * 0.035, 0.01);
    box(gz, 0.09, 0.025, 0.04, C.silver, 0, 0.12, 0.02); for (let i = 0; i < 2; i++) box(gz, 0.08, 0.03, 0.035, C.ink, 0, 0.24 + i * 0.1, 0.02);
    box(gz, 0.03, 0.74, 0.008, C.silver, 0, 0.14, 0.03);
  } else if (kind === 'poster' || kind === 'comic') {
    const comic = kind === 'comic';
    const w = Math.min(cx.w, comic ? 0.34 : 0.56), h = Math.min(cx.h, w * 1.42);
    const base = comic ? 0.02 : 0.1;
    if (!comic) { for (const k of [-1, 1]) limb(g, [k * w * 0.4, 0, 0.06], [k * w * 0.3, base + h, -0.04], 0.014, 0.014, C.woodDk, 4); limb(g, [0, 0, -0.2], [0, base + h * 0.9, -0.05], 0.014, 0.014, C.woodDk, 4); }
    else mount(g, 0, 0.03);
    const s = sub(g, 0, base, 0); s.rotation.x = -0.14;
    box(s, w, h, 0.016, C.white);
    box(s, w * 0.92, h * 0.94, 0.02, a, 0, h * 0.03);
    // sunburst + hero block + title bars
    for (let i = 0; i < 6; i++) { const ray = box(s, w * 0.06, h * 0.5, 0.022, tint(a, 0.25), 0, 0, 0); ray.position.set(0, h * 0.56, 0); ray.rotation.z = (i / 6) * Math.PI; }
    disc(s, w * 0.2, 0.026, b, 0, h * 0.56, 0, 10);
    frustum(s, w * 0.22, h * 0.24, 0.03, 0.5, C.ink, 0, h * 0.4); ball(s, w * 0.07, C.ink, 0, h * 0.7, 0.012, 1, 0.3);
    box(s, w * 0.8, h * 0.1, 0.024, C.yellow, 0, h * (comic ? 0.84 : 0.1)); box(s, w * 0.5, h * 0.04, 0.026, C.ink, 0, h * (comic ? 0.87 : 0.13));
    if (comic) { box(s, w * 0.16, h * 0.1, 0.026, C.white, -w * 0.34, h * 0.05); for (let i = 0; i < 3; i++) box(s, w * 1.0, 0.004, 0.018, C.cream, 0, h * 0.02, -0.004 - i * 0.004); }
  } else if (kind === 'reel') {
    const R = Math.min(cx.w * 0.3, cx.h * 0.4, 0.2);
    for (const k of [-1, 1]) {
      const z = k * R * 0.22;
      disc(g, R, 0.014, C.silver, 0, R, z, 14);
      for (let i = 0; i < 5; i++) { const an = (i / 5) * TAU; disc(g, R * 0.24, 0.018, C.ink, Math.cos(an) * R * 0.56, R + Math.sin(an) * R * 0.56, z, 7); }
    }
    disc(g, R * 0.86, R * 0.4, C.black, 0, R, 0, 12); disc(g, R * 0.2, R * 0.5, C.red, 0, R, 0, 8);
    // trailing strip of film
    const strip = box(g, R * 1.3, 0.008, R * 0.3, C.black, R * 1.2, 0.004, 0); strip.rotation.y = 0.3;
    for (let i = 0; i < 4; i++) box(g, R * 0.2, 0.01, R * 0.2, M(0xbfe0ff, 'shiny'), R * (0.75 + i * 0.3), 0.005, -i * R * 0.09).rotation.y = 0.3;
    // clapper board behind
    const cb = sub(g, -R * 1.5, 0, -R * 0.3); cb.rotation.y = 0.4;
    box(cb, R * 1.2, R * 0.9, 0.03, C.ink); const top = box(cb, R * 1.2, R * 0.2, 0.03, C.white, 0, 0, 0); top.position.set(R * 0.05, R * 1.06, 0); top.rotation.z = 0.25;
    for (let i = 0; i < 3; i++) box(cb, R * 0.2, R * 0.17, 0.034, C.ink, -R * 0.4 + i * R * 0.4, R * 0.94 + i * R * 0.1, 0).rotation.z = 0.25;
    textLines(cb, R * 0.9, R * 0.15, R * 0.75, 0.018, C.white, r, R * 0.22, 0.012);
  } else if (kind === 'console') {
    const S = Math.min(cx.w / 0.5, 1.4);
    const s = sub(g); s.scale.setScalar(S);
    box(s, 0.4, 0.07, 0.28, C.cream); box(s, 0.4, 0.02, 0.28, a, 0, 0.07);
    box(s, 0.2, 0.014, 0.1, C.ink, -0.06, 0.09, -0.04); // cartridge slot
    box(s, 0.18, 0.12, 0.03, C.dark, -0.06, 0.09, -0.04); box(s, 0.14, 0.05, 0.034, b, -0.06, 0.15, -0.04);
    for (let i = 0; i < 2; i++) ball(s, 0.022, i ? C.red : C.yellow, 0.12 + i * 0.05, 0.095, 0.08);
    // a controller on a curly lead
    box(s, 0.16, 0.03, 0.09, C.ink, 0.1, 0, 0.24).rotation.y = 0.3;
    limb(s, [0.1, 0.03, 0.24], [0.1, 0.09, 0.24], 0.012, 0.012, C.red, 5); ball(s, 0.024, C.red, 0.1, 0.1, 0.24);
    limb(s, [0.05, 0.02, 0.2], [0.0, 0.04, 0.14], 0.006, 0.006, C.ink, 3);
  } else if (kind === 'arcade' || kind === 'jukebox') {
    const H = Math.min(cx.h, 1.25), S = H / 1.2;
    const s = sub(g); s.scale.setScalar(S);
    if (kind === 'arcade') {
      box(s, 0.44, 0.6, 0.42, a, 0, 0, -0.02);
      const panel = box(s, 0.44, 0.05, 0.3, C.ink, 0, 0, 0); panel.position.set(0, 0.63, 0.1); panel.rotation.x = 0.25;
      limb(s, [-0.1, 0.65, 0.1], [-0.1, 0.74, 0.1], 0.01, 0.01, C.silver, 4); ball(s, 0.03, C.red, -0.1, 0.76, 0.1);
      for (let i = 0; i < 3; i++) ball(s, 0.022, [C.yellow, C.blue, C.green][i], 0.04 + i * 0.055, 0.665, 0.12 + (i % 2) * 0.03, 0.5);
      box(s, 0.44, 0.44, 0.3, a, 0, 0.66, -0.08);
      const scr = box(s, 0.36, 0.3, 0.02, M(0x1a2a4a, 'glow'), 0, 0, 0); scr.position.set(0, 0.86, 0.075); scr.rotation.x = -0.12;
      for (let i = 0; i < 5; i++) box(s, 0.04, 0.03, 0.024, M(pick(r, [0x7aff7a, 0xff5a8a, 0xfff06a, 0x6ad0ff]), 'glow'), -0.12 + i * 0.06, 0.8 + (i % 3) * 0.05, 0.085 - (i % 3) * 0.006);
      box(s, 0.46, 0.12, 0.4, b, 0, 1.08, -0.03); box(s, 0.4, 0.08, 0.02, M(0xfff06a, 'glow'), 0, 1.1, 0.17);
      for (const k of [-1, 1]) box(s, 0.012, 1.2, 0.44, C.ink, k * 0.226, 0, -0.02);
    } else {
      box(s, 0.5, 0.62, 0.34, C.woodDk, 0, 0, 0);
      const top = halfDisc(s, 0.25, 0.34, C.woodDk, 0, 0.62, 0); void top;
      const arc = mesh(s, G('halfring', () => new THREE.TorusGeometry(1, 0.07, 4, 10, Math.PI)), M(0xff8a3a, 'glow')); arc.scale.set(0.21, 0.21, 0.5); arc.position.set(0, 0.62, 0.17);
      for (const k of [-1, 1]) box(s, 0.035, 0.6, 0.02, M(k < 0 ? 0xfff06a : 0xff5a8a, 'glow'), k * 0.2, 0.02, 0.172);
      halfDisc(s, 0.16, 0.02, M(0x9fe0ff, 'glow'), 0, 0.62, 0.172);
      disc(s, 0.1, 0.03, C.black, 0, 0.7, 0.18, 10); disc(s, 0.035, 0.034, C.red, 0, 0.7, 0.18, 6);
      box(s, 0.3, 0.2, 0.02, C.gold, 0, 0.14, 0.172); for (let i = 0; i < 4; i++) box(s, 0.26, 0.012, 0.024, C.woodDk, 0, 0.17 + i * 0.045, 0.172);
      box(s, 0.34, 0.1, 0.03, C.silver, 0, 0.44, 0.175); for (let i = 0; i < 6; i++) box(s, 0.03, 0.04, 0.036, i % 2 ? C.red : C.white, -0.125 + i * 0.05, 0.47, 0.176);
    }
  } else if (kind === 'sneaker') {
    const S = Math.min(cx.w / 0.56, cx.h / 0.4, 1.4);
    const s = sub(g); s.scale.setScalar(S); s.rotation.y = -0.3;
    box(s, 0.5, 0.05, 0.2, C.white, 0, 0, 0);
    box(s, 0.26, 0.2, 0.19, a, -0.11, 0.05); frustum(s, 0.28, 0.12, 0.19, 0.6, a, 0.13, 0.05);
    box(s, 0.12, 0.06, 0.2, C.white, 0.2, 0.05);
    box(s, 0.2, 0.07, 0.12, C.ink, -0.12, 0.25); for (let i = 0; i < 3; i++) box(s, 0.03, 0.02, 0.15, C.white, 0.0 + i * 0.06, 0.2 - i * 0.03, 0).rotation.z = -0.5;
    const sw = box(s, 0.22, 0.04, 0.012, b, -0.06, 0.12, 0.098); sw.rotation.z = 0.35;
    box(s, 0.5, 0.02, 0.2, b, 0, 0.05);
  } else { // phone: the red-lips telephone
    const S = Math.min(cx.w / 0.5, 1.4);
    const s = sub(g); s.scale.setScalar(S);
    const lip = M(0xd4202a, 'shiny');
    ball(s, 0.2, lip, 0, 0.07, 0.02, 0.36, 0.5, 1); for (const k of [-1, 1]) ball(s, 0.11, lip, k * 0.09, 0.12, 0, 0.5, 0.9);
    box(s, 0.3, 0.012, 0.012, tint(lip, -0.4), 0, 0.105, 0.105);
    disc(s, 0.06, 0.02, C.white, 0, 0.1, 0.12, 8).rotation.x = Math.PI / 2 - 0.5;
    limb(s, [-0.2, 0.05, 0], [-0.26, 0.02, 0.16], 0.008, 0.008, C.ink, 3);
  }
}

/* ============================================================
   MANUSCRIPTS — lie flat (origin = top of the display surface)
   ============================================================ */
type MsKind = 'book' | 'scroll' | 'leaf' | 'codex' | 'map' | 'score' | 'letter' | 'comic' | 'script' | 'storyboard' | 'sketch' | 'ostracon';
function manuscript(g: O, cx: Cx, kind: MsKind) {
  const { r, art } = cx;
  const st = art.style;
  const blueQ = /blue qur|blue quran/.test(cx.n);
  const page = blueQ ? M(0x1f2f6a) : st === 'egyptian' || /papyrus/.test(cx.n) ? C.papyrus : st === 'precolumbian' ? M(0xe0c898) : st === 'popculture' || st === 'modernism' ? C.white : C.paper;
  const ink = blueQ ? C.gold : st === 'popculture' ? M(0x3a3a44) : C.ink;
  const accs = STYLE_ACCENT[st] ?? [C.red, C.blue, C.gold];
  const w = Math.min(cx.w, 0.62), d = Math.min(cx.d, 0.4);
  const lines = (p: O, x: number, z0: number, z1: number, lw: number, y: number, step = 0.03) => {
    for (let z = z0 + step / 2; z < z1; z += step) { const l = lw * rr(r, 0.7, 1); box(p, l, 0.004, 0.009, ink, x - (lw - l) / 2, y, z); }
  };
  const worn = cx.rar === 0;
  if (kind === 'book') {
    box(g, w * 0.96, 0.02, d * 0.92, pick(r, [C.velvet, C.woodDk, C.navy, M(0x3f5a3a)]));
    for (const k of [-1, 1]) {
      const pg = sub(g, k * w * 0.235, 0.02, 0); pg.rotation.z = -k * 0.14;
      box(pg, w * 0.46, 0.035, d * 0.86, page);
      const y = 0.036;
      lines(pg, k * w * 0.02, -d * 0.36, d * 0.36, w * 0.36, y, 0.034);
      if (k < 0) { // illuminated initial + border
        box(pg, w * 0.12, 0.006, w * 0.12, accs[0], -w * 0.13, y, -d * 0.3);
        box(pg, w * 0.07, 0.008, w * 0.07, C.gold, -w * 0.13, y, -d * 0.3);
        if (cx.rar >= 2) box(pg, w * 0.03, 0.006, d * 0.78, accs[1 % accs.length], -w * 0.21, y, 0);
      } else if (cx.rar >= 3) { // full-page miniature
        box(pg, w * 0.34, 0.007, d * 0.42, accs[1 % accs.length], w * 0.01, y, -d * 0.18);
        box(pg, w * 0.26, 0.009, d * 0.3, C.gold, w * 0.01, y, -d * 0.18); ball(pg, w * 0.04, accs[0], w * 0.01, y + 0.004, -d * 0.18, 0.3);
      }
    }
    box(g, 0.016, 0.03, d * 0.86, tint(page, -0.2), 0, 0.02);
    if (cx.rar >= 2) { const rb = box(g, 0.02, 0.004, d * 0.5, C.red, 0, 0, 0); rb.position.set(w * 0.03, 0.045, d * 0.3); rb.rotation.y = 0.2; }
  } else if (kind === 'scroll') {
    const L = Math.min(cx.w, 0.7), dd = d * 0.72;
    box(g, L * 0.8, 0.008, dd, page, 0, 0.006);
    for (const k of [-1, 1]) {
      const roll = cyl(g, 0.03, 0.03, dd * 1.02, page, 0, 0, 0, 8); roll.rotation.x = Math.PI / 2; roll.position.set(k * L * 0.42, 0.032, 0);
      const rod = cyl(g, 0.012, 0.012, dd * 1.2, st === 'asian' ? C.woodDk : C.wood, 0, 0, 0, 5); rod.rotation.x = Math.PI / 2; rod.position.set(k * L * 0.42, 0.032, 0);
    }
    if (st === 'asian') {
      // painted landscape handscroll + columns of calligraphy + seal
      for (let i = 0; i < 4; i++) cyl(g, 0, rr(r, 0.04, 0.07), 0.006, M(0x6a7a7a), -L * 0.3 + i * L * 0.13, 0.014, rr(r, -0.08, 0.02), 4).scale.z *= 1.2;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) box(g, 0.012, 0.004, 0.022, ink, L * 0.14 + i * 0.045, 0.014, -dd * 0.3 + j * dd * 0.17);
      box(g, 0.03, 0.005, 0.03, C.red, L * 0.3, 0.014, dd * 0.3);
    } else if (st === 'egyptian') {
      // registers of little figures, a red sun, hieroglyph columns
      for (let i = 0; i < 6; i++) { const x = -L * 0.3 + i * L * 0.11; box(g, 0.025, 0.006, 0.07, i % 2 ? C.terra : C.white, x, 0.014, -dd * 0.12); box(g, 0.022, 0.006, 0.022, C.ink, x, 0.014, -dd * 0.2); }
      box(g, L * 0.74, 0.005, 0.01, C.ink, 0, 0.014, -dd * 0.02);
      for (let i = 0; i < 9; i++) lines(g, -L * 0.33 + i * L * 0.08, dd * 0.06, dd * 0.42, 0.03, 0.014, 0.035);
      cyl(g, 0.03, 0.03, 0.006, C.red, L * 0.26, 0.014, -dd * 0.3, 8);
    } else {
      lines(g, 0, -dd * 0.4, dd * 0.4, L * 0.6, 0.014, 0.03);
      box(g, 0.05, 0.006, 0.05, accs[0], -L * 0.26, 0.014, -dd * 0.3);
    }
  } else if (kind === 'codex') {
    // screen-fold book standing in a zig-zag
    const n = 6, pw = Math.min(cx.w / (n * 0.8), 0.13), ph = Math.min(cx.h * 0.6, 0.2);
    for (let i = 0; i < n; i++) {
      const pnl = sub(g, (i - (n - 1) / 2) * pw * 0.86, 0, 0); pnl.rotation.y = i % 2 ? 0.5 : -0.5;
      box(pnl, pw, ph, 0.01, page);
      box(pnl, pw * 0.8, ph * 0.05, 0.014, C.red, 0, ph * 0.9); box(pnl, pw * 0.8, ph * 0.05, 0.014, C.red, 0, ph * 0.06);
      box(pnl, pw * 0.4, ph * 0.4, 0.014, pick(r, accs), pw * 0.1, ph * 0.3); ball(pnl, pw * 0.14, C.terra, pw * 0.1, ph * 0.76, 0.006, 1, 0.3);
      for (let j = 0; j < 3; j++) box(pnl, pw * 0.16, ph * 0.14, 0.014, C.ink, -pw * 0.3, ph * (0.2 + j * 0.22));
    }
  } else if (kind === 'comic') {
    const pw = Math.min(w * 0.5, 0.26), pd = pw * 1.4;
    const s = sub(g); s.rotation.y = rr(r, -0.2, 0.2);
    const col = pick(r, [C.red, C.blue, C.yellow]);
    box(s, pw, 0.012, pd, C.white);
    box(s, pw * 0.92, 0.014, pd * 0.94, col);
    box(s, pw * 0.8, 0.016, pd * 0.16, C.yellow, 0, 0, -pd * 0.36); box(s, pw * 0.5, 0.018, pd * 0.07, C.ink, 0, 0, -pd * 0.36);
    cyl(s, pw * 0.26, pw * 0.26, 0.016, C.white, 0, 0, pd * 0.06, 9);
    frustum(s, pw * 0.2, 0.018, pd * 0.26, 0.5, C.ink, 0, 0, pd * 0.12); ball(s, pw * 0.07, C.ink, 0, 0.012, -pd * 0.06, 0.3);
    box(s, pw * 0.2, 0.016, pd * 0.1, C.white, -pw * 0.3, 0, pd * 0.4);
    if (cx.rar >= 2) { box(s, pw * 1.16, 0.006, pd * 1.12, M(0xdfeef4, 'shiny'), 0, -0.004); box(s, pw * 1.16, 0.02, pd * 0.12, C.blue, 0, 0, -pd * 0.56); }
  } else if (kind === 'ostracon') {
    const o = ball(g, 0.14, M(0xd9c9a8), 0, 0.012, 0, 0.12, 0.8, 0); o.rotation.y = rr(r, 0, 3);
    box(g, 0.08, 0.02, 0.05, C.terra, 0, 0.022, 0); ball(g, 0.025, C.terra, 0.05, 0.036, -0.01); for (const k of [-1, 1]) cyl(g, 0, 0.01, 0.025, C.terra, 0.05 + k * 0.012, 0.05, -0.01, 3);
    limb(g, [-0.04, 0.03, 0], [-0.09, 0.03, 0.04], 0.006, 0.006, C.terra, 3);
  } else {
    // a single sheet: leaf, map, score, letter, script, storyboard, sketch
    const pw = Math.min(w * (kind === 'map' || kind === 'storyboard' ? 0.9 : 0.6), d * (kind === 'map' || kind === 'storyboard' ? 1.5 : 0.78)), pd = kind === 'map' || kind === 'storyboard' ? pw * 0.68 : pw * 1.3;
    const s = sub(g); s.rotation.y = rr(r, -0.12, 0.12);
    const y = 0.011;
    if (kind === 'script') for (let i = 3; i > 0; i--) box(s, pw, 0.008, pd, i % 2 ? C.white : C.cream, i * 0.01, (3 - i) * 0.008 - 0.016, i * 0.006).rotation.y = i * 0.04;
    if (worn) {
      // torn sheet: two offset scraps
      box(s, pw * 0.7, 0.008, pd * 0.8, page, -pw * 0.1, 0, 0); const sc = box(s, pw * 0.4, 0.008, pd * 0.5, tint(page, -0.08), pw * 0.3, 0, pd * 0.2); sc.rotation.y = 0.5;
      lines(s, -pw * 0.1, -pd * 0.34, pd * 0.34, pw * 0.5, y, 0.04);
      return;
    }
    box(s, pw, 0.008, pd, page);
    if (kind === 'map') {
      const sea = M(0x9fc8d8), land = [M(0xc8b878), M(0x9ab87a), M(0xd8c898)];
      box(s, pw * 0.92, 0.01, pd * 0.9, sea);
      for (let i = 0; i < 6; i++) { const o = ball(s, pw * rr(r, 0.08, 0.17), pick(r, land), rr(r, -0.32, 0.32) * pw, 0.008, rr(r, -0.3, 0.3) * pd, 0.06, rr(r, 0.6, 1.3), 0); o.rotation.y = r() * 3; }
      const cr = sub(s, pw * 0.34, 0.014, -pd * 0.3); for (let i = 0; i < 4; i++) box(cr, pw * 0.1, 0.004, 0.008, C.red, 0, 0, 0).rotation.y = (i / 4) * Math.PI;
      for (const k of [-1, 1]) box(s, pw * 0.94, 0.012, 0.012, C.red, 0, 0, k * pd * 0.46);
    } else if (kind === 'score') {
      for (let j = 0; j < 4; j++) {
        const z = -pd * 0.36 + j * pd * 0.24;
        for (let l = 0; l < 4; l++) box(s, pw * 0.84, 0.003, 0.004, st === 'medieval' ? C.red : ink, 0, y, z + l * 0.013);
        for (let i = 0; i < 6; i++) box(s, 0.014, 0.005, 0.014, ink, -pw * 0.36 + i * pw * 0.14 + rr(r, -0.01, 0.01), y, z + ri(r, 0, 3) * 0.013).rotation.y = st === 'medieval' ? Math.PI / 4 : 0;
      }
      box(s, pw * 0.14, 0.006, pw * 0.14, accs[0], -pw * 0.36, y, -pd * 0.4);
    } else if (kind === 'storyboard') {
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const x = (-0.5 + (i + 0.5) / 4) * pw * 0.92, z = (j - 0.5) * pd * 0.44; box(s, pw * 0.19, 0.004, pd * 0.26, M(0xd8dce4), x, y, z - pd * 0.04); box(s, pw * 0.07, 0.006, pd * 0.12, ink, x + rr(r, -0.02, 0.02), y, z - pd * 0.02); box(s, pw * 0.16, 0.004, 0.008, ink, x, y, z + pd * 0.14); }
    } else if (kind === 'sketch') {
      const sep = M(0x9a6a48);
      // red-chalk study: an oval, a few strokes
      const o = torus(s, pw * 0.2, 0.006, sep, 0, y + 0.002, -pd * 0.1, TAU, 10, 3); o.rotation.x = Math.PI / 2; o.scale.y *= 1.3;
      for (let i = 0; i < 7; i++) { const x = rr(r, -0.36, 0.36) * pw, z = rr(r, -0.1, 0.42) * pd; limb(s, [x, y + 0.002, z], [x + rr(r, -0.14, 0.14) * pw, y + 0.002, z + rr(r, -0.08, 0.14) * pd], 0.004, 0.004, sep, 3); }
      for (let i = 0; i < 5; i++) box(s, pw * 0.2, 0.004, 0.006, sep, -pw * 0.2 + i * 0.012, y, -pd * 0.02 + i * 0.012).rotation.y = 0.6;
    } else {
      // leaf / letter / script: text block + coloured initial + border
      const border = cx.rar >= 2 && kind === 'leaf';
      if (border) { box(s, pw * 0.94, 0.01, pd * 0.95, pick(r, accs)); box(s, pw * 0.8, 0.012, pd * 0.84, page); }
      lines(s, pw * 0.04, -pd * 0.36, pd * 0.38, pw * 0.62, y + (border ? 0.004 : 0), blueQ ? 0.05 : 0.032);
      if (kind === 'leaf') {
        box(s, pw * 0.22, 0.006, pw * 0.22, accs[0], -pw * 0.26, y + 0.004, -pd * 0.3); box(s, pw * 0.12, 0.008, pw * 0.12, C.gold, -pw * 0.26, y + 0.004, -pd * 0.3);
        if (cx.rar >= 3) { box(s, pw * 0.5, 0.007, pd * 0.26, accs[1 % accs.length], pw * 0.06, y + 0.004, -pd * 0.26); ball(s, pw * 0.07, C.gold, pw * 0.06, y + 0.008, -pd * 0.26, 0.3); }
        if (blueQ || st === 'islamic') for (let i = 0; i < 3; i++) cyl(s, 0.014, 0.014, 0.006, C.gold, pw * 0.4, y + 0.004, -pd * 0.3 + i * pd * 0.3, 8);
      } else if (kind === 'letter') {
        cyl(s, 0.028, 0.028, 0.01, C.red, pw * 0.26, y, pd * 0.36, 8);
        box(s, pw * 0.3, 0.004, 0.008, ink, pw * 0.1, y, pd * 0.34).rotation.y = 0.2;
      } else {
        box(s, 0.03, 0.012, 0.012, C.silver, -pw * 0.36, y, -pd * 0.44);
        for (let i = 0; i < 3; i++) box(s, pw * 0.12, 0.005, 0.01, C.red, pw * 0.3, y, -pd * 0.2 + i * pd * 0.2).rotation.y = 0.3;
      }
    }
  }
}

/* ============================================================
   ODDS AND ENDS
   ============================================================ */
function boat(g: O, cx: Cx) {
  const { r } = cx;
  const L = Math.min(cx.w, 0.64), s = L / 0.64;
  const hull = C.wood;
  for (const k of [-1, 1]) cyl(g, 0.012 * s, 0.012 * s, 0.07 * s, C.dark, k * 0.14 * s, 0, 0, 4);
  const h = sub(g, 0, 0.07 * s, 0);
  box(h, 0.4 * s, 0.05 * s, 0.11 * s, hull);
  for (const k of [-1, 1]) { const end = box(h, 0.16 * s, 0.045 * s, 0.09 * s, hull, 0, 0, 0); end.position.set(k * 0.25 * s, 0.05 * s, 0); end.rotation.z = k * 0.5; const tip = cyl(h, 0.012 * s, 0.03 * s, 0.1 * s, hull, k * 0.31 * s, 0.07 * s, 0, 5); tip.rotation.z = -k * 0.3; }
  box(h, 0.38 * s, 0.01 * s, 0.1 * s, C.woodLt, 0, 0.05 * s);
  limb(h, [0, 0.05 * s, 0], [0, 0.34 * s, 0], 0.008 * s, 0.006 * s, C.woodDk, 4);
  box(h, 0.012 * s, 0.16 * s, 0.14 * s, C.cream, 0, 0.17 * s, 0); limb(h, [0, 0.33 * s, -0.08 * s], [0, 0.33 * s, 0.08 * s], 0.005 * s, 0.005 * s, C.woodDk, 3);
  for (let i = 0; i < 5; i++) {
    const x = (-0.15 + i * 0.065) * s + (i > 2 ? 0.04 * s : 0);
    box(h, 0.025 * s, 0.05 * s, 0.03 * s, C.white, x, 0.06 * s, 0); ball(h, 0.016 * s, C.terra, x, 0.125 * s, 0);
    if (i % 2 === 0) for (const k of [-1, 1]) limb(h, [x, 0.09 * s, k * 0.02 * s], [x - 0.02 * s, 0.0, k * 0.1 * s], 0.004 * s, 0.006 * s, C.woodLt, 3);
  }
  void r;
}
function crossPiece(g: O, cx: Cx, crucifix: boolean) {
  const { m, m2, r } = cx;
  const H = Math.min(cx.h, 0.9), S = H / 0.8;
  const s = sub(g); s.scale.setScalar(S);
  const acc = m2 === m ? C.gold : m2;
  frustum(s, 0.2, 0.06, 0.16, 0.6, m); ball(s, 0.04, acc, 0, 0.09, 0);
  box(s, 0.055, 0.66, 0.035, m, 0, 0.1); box(s, 0.4, 0.055, 0.035, m, 0, 0.5);
  for (const [x, y] of [[0, 0.76], [-0.2, 0.527], [0.2, 0.527]] as const) { const o = box(s, 0.085, 0.085, 0.04, m, 0, 0, 0); o.position.set(x, y, 0); o.rotation.z = Math.PI / 4; }
  if (crucifix) {
    const fig = cx.m === C.ivory ? C.ivory : C.ivory;
    box(s, 0.05, 0.24, 0.03, fig, 0, 0.26, 0.03); ball(s, 0.03, fig, 0, 0.535, 0.035);
    for (const k of [-1, 1]) limb(s, [k * 0.02, 0.49, 0.035], [k * 0.17, 0.53, 0.03], 0.012, 0.01, fig, 4);
    box(s, 0.06, 0.05, 0.034, C.white, 0, 0.34, 0.03);
  } else {
    const gems = [C.red, C.lapis, C.green, C.turq];
    for (let i = 0; i < 5; i++) gem(s, 0.02, pick(r, gems), 0, 0.2 + i * 0.12, 0.024);
    for (const k of [-1, 1]) for (let i = 1; i <= 2; i++) gem(s, 0.02, pick(r, gems), k * i * 0.075, 0.527, 0.024);
    disc(s, 0.045, 0.05, acc, 0, 0.527, 0, 8);
  }
}
function reliquaryArm(g: O, cx: Cx) {
  const { m, r } = cx;
  const H = Math.min(cx.h, 0.7), s = H / 0.7;
  const gems = [C.red, C.lapis, C.green];
  frustum(g, 0.2 * s, 0.05 * s, 0.16 * s, 0.8, m);
  cyl(g, 0.055 * s, 0.075 * s, 0.42 * s, m, 0, 0.05 * s, 0, 8);
  for (let i = 0; i < 3; i++) { cyl(g, 0.08 * s - i * 0.006 * s, 0.08 * s - i * 0.006 * s, 0.025 * s, tint(m, -0.2), 0, (0.08 + i * 0.16) * s, 0, 8); gem(g, 0.018 * s, pick(r, gems), 0, (0.16 + i * 0.16) * s, 0.07 * s - i * 0.006 * s); }
  box(g, 0.02 * s, 0.14 * s, 0.01 * s, M(0x9fd0e8, 'shiny'), 0, 0.2 * s, 0.066 * s);
  box(g, 0.1 * s, 0.1 * s, 0.04 * s, m, 0, 0.47 * s);
  for (let i = 0; i < 4; i++) box(g, 0.02 * s, (i < 2 ? 0.13 : 0.07) * s, 0.025 * s, m, (-0.037 + i * 0.025) * s, 0.57 * s);
  box(g, 0.02 * s, 0.06 * s, 0.025 * s, m, 0.06 * s, 0.5 * s).rotation.z = -0.5;
}
function yoke(g: O, cx: Cx) {
  const R = Math.min(cx.w * 0.4, 0.22);
  const o = torus(g, R, R * 0.36, cx.m, 0, R * 0.36, 0, Math.PI, 8, 5); o.rotation.x = -Math.PI / 2; o.position.z = -R * 0.4;
  for (const k of [-1, 1]) { box(g, R * 0.2, R * 0.2, 0.02, tint(cx.m, 0.2), k * R, R * 0.3, -R * 0.38); }
  for (let i = 0; i < 5; i++) { const a = (i / 4) * Math.PI; ball(g, R * 0.1, tint(cx.m, 0.2), Math.cos(a) * R, R * 0.72, Math.sin(a) * R - R * 0.4, 1, 1, 0); }
}
/** humble commons: fragments, shards, worn things */
function commonPiece(g: O, cx: Cx, noun: string) {
  const { m, r } = cx;
  const dk = tint(m, -0.18);
  if (/shard|glass fragment|tile/.test(noun)) {
    const tile = /tile/.test(noun), glass = /glass/.test(noun);
    const mm = glass ? M(0x9fd0d8, 'shiny') : tile ? pick(r, [M(0x6f9ab0), M(0xb08a6a), M(0x8aa88a)]) : m;
    for (let i = 0; i < (tile ? 2 : 3); i++) {
      const o = tile ? box(g, 0.13, 0.016, 0.16, mm, i ? 0.085 : -0.06, 0, i ? 0.03 : 0) : cyl(g, 0, rr(r, 0.05, 0.085), 0.012, mm, rr(r, -0.1, 0.1), 0, rr(r, -0.08, 0.08), 3);
      o.rotation.y = tile ? (i ? 0.25 : -0.1) : r() * 3; if (!tile) o.rotation.z = rr(r, -0.25, 0.25);
    }
    if (tile) box(g, 0.05, 0.02, 0.05, tint(mm, 0.3), -0.06, 0, 0).rotation.y = Math.PI / 4;
  } else if (/coin/.test(noun)) {
    const o = cyl(g, 0.05, 0.05, 0.012, pick(r, [M(0x8a7a5a, 'shiny'), M(0x7a8a80, 'shiny'), M(0xa89a6a, 'shiny')]), 0, 0, 0, 8); o.position.y = 0.04; o.rotation.x = 1.1;
    box(g, 0.05, 0.012, 0.03, GREY_DK, 0, 0, -0.02);
  } else if (/lamp|vessel/.test(noun)) {
    if (/lamp/.test(noun)) vessel(g, { ...cx, w: 0.3, h: 0.16 }, 'oillamp');
    else { const o = sub(g); vessel(o, { ...cx, w: 0.22, h: 0.22 }, 'jar'); cyl(g, 0, 0.05, 0.012, m, 0.14, 0, 0.05, 3); }
  } else if (/bead/.test(noun)) {
    const cols = [M(0x6f9ab0), M(0xb0704a), M(0xd8c898), M(0x7a9a6a)];
    for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI * 1.6; ball(g, 0.017, cols[i % cols.length], Math.cos(a) * 0.1, 0.017, Math.sin(a) * 0.07, 1, 1, 0); }
  } else if (/bone|tool|whorl/.test(noun)) {
    if (/whorl/.test(noun)) { const o = torus(g, 0.045, 0.028, m, 0, 0.028, 0, TAU, 8, 5); o.rotation.x = Math.PI / 2; }
    else { const o = limb(g, [-0.13, 0.02, 0.03], [0.1, 0.02, -0.03], 0.012, 0.022, C.ivory, 5); void o; ball(g, 0.026, C.ivory, 0.11, 0.024, -0.035); cyl(g, 0, 0.012, 0.05, C.ivory, -0.15, 0.008, 0.035, 4).rotation.z = Math.PI / 2 - 0.2; }
  } else if (/cast/.test(noun)) {
    const b = bust(g, { m: C.plaster, m2: C.plaster, head: 9 }, r); b.scale.setScalar(0.36);
  } else if (/relief/.test(noun)) {
    const s = sub(g); s.rotation.x = -0.25; s.position.z = -0.05;
    box(s, 0.3, 0.26, 0.05, m); reliefFig(s, -0.04, 0.03, 0.2, 0.03, tint(m, 0.15), 1, true);
    const br = box(s, 0.14, 0.12, 0.06, GREY, 0, 0, 0); br.position.set(0.16, 0.26, 0); br.rotation.z = 0.7; br.visible = false;
  } else if (/figurine|statuette/.test(noun)) {
    const broken = /broken/.test(noun);
    const f = standingFigure(g, { m, m2: m, robe: r() < 0.5, arms: broken ? 3 : 0, head: broken ? 0 : 1 }, r); f.scale.setScalar(0.34);
    if (broken) { ball(g, 0.03, m, 0.12, 0.03, 0.05, 1, 1, 0); box(g, 0.03, 0.02, 0.08, m, -0.12, 0, 0.06).rotation.y = 0.6; }
  } else if (/architectural/.test(noun)) {
    cyl(g, 0.1, 0.1, 0.12, m, -0.03, 0, 0, 8); cyl(g, 0.115, 0.115, 0.025, dk, -0.03, 0.05, 0, 8);
    box(g, 0.14, 0.06, 0.1, m, 0.1, 0, 0.06).rotation.y = 0.5;
  } else { // carved fragment / practice carving
    const o = ball(g, 0.12, m, 0, 0.08, 0, 0.75, 0.8, 0); o.rotation.set(r(), r() * 3, r());
    box(g, 0.1, 0.1, 0.09, dk, 0.05, 0.02, 0.03).rotation.y = r() * 2;
    box(g, 0.05, 0.02, 0.04, m, -0.13, 0, 0.06).rotation.y = r() * 3;
  }
}
