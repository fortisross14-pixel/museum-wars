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
import { GLASS, Heap, SURFACE, chamferBox, drum, lookOf, surfOf, turned } from './surface';
import type { Surf } from './surface';
import { Clay } from './sculpt';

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

/* the real, shared render materials: solids of every kind are one material, which reads what they are made of from the mesh */
const MAT_GLOW = new THREE.MeshBasicMaterial({ vertexColors: true });
const RENDER_MAT: Record<'solid' | 'glow' | 'glass', THREE.Material> = { solid: SURFACE, glow: MAT_GLOW, glass: GLASS };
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
  // very small parts keep plain edges; the rest are rounded a little, whatever their size
  const small = Math.min(w, h, d) < 0.02, k = (n: number) => Math.round(n * 200) / 200;
  const o = mesh(p, small ? G('box', () => new THREE.BoxGeometry(1, 1, 1)) : G(`bx${k(w)}_${k(h)}_${k(d)}`, () => chamferBox(k(w), k(h), k(d), 0.011)), m);
  if (small) o.scale.set(w, h, d); else o.scale.set(w / k(w), h / k(h), d / k(d));
  o.position.set(x, y + h / 2, z);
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
  const o = mesh(p, G(`cy${kt}_${kb}_${sides <= 4 ? sides : big < 0.03 ? 's' : 'r'}`, () => (sides <= 4 ? new THREE.CylinderGeometry(kt, kb, 1, sides, 1) : big < 0.03 ? drum(kt * 0.02, kb * 0.02, 1, 8).scale(50, 1, 50) : drum(kt, kb, 1, 8))), m);
  o.scale.set(big, h, big); o.position.set(x, y + h / 2, z);
  return o;
}
/** faceted ball, x/y/z = its centre */
function ball(p: O, r: number, m: Mat, x = 0, y = 0, z = 0, sy = 1, sz = 1, detail = 1): THREE.Mesh {
  const o = mesh(p, G('ico' + (detail === 0 ? 0 : r < 0.05 ? 1 : 3), () => new THREE.IcosahedronGeometry(1, detail === 0 ? 1 : r < 0.05 ? 1 : 3)), m);
  o.scale.set(r, r * sy, r * sz); o.position.set(x, y, z); o.userData.egg = true;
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
  o.userData.rod = [a, b, r0, r1];
  return o;
}
/** a turned profile whose gentle bends are smooth and whose real corners stay crisp */
function curved(v: [number, number][], sides: number): THREE.BufferGeometry {
  const fine: [number, number][] = [];
  v.forEach((p, i) => {
    const a = v[i - 1], b = v[i + 1];
    if (!a || !b) { fine.push(p); return; }
    const u = [p[0] - a[0], p[1] - a[1]], w = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(u[0], u[1]), lw = Math.hypot(w[0], w[1]);
    const bend = lu && lw ? (u[0] * w[0] + u[1] * w[1]) / (lu * lw) : 1;
    if (bend < 0.35 || Math.min(lu, lw) < 0.012) { fine.push(p); return; }
    // cut the corner twice: a round shoulder instead of a ridge
    const at = (q: [number, number], k: number): [number, number] => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
    const s = at(a, 0.33), e = at(b, 0.33);
    fine.push(s, [(s[0] + e[0]) / 4 + p[0] / 2, (s[1] + e[1]) / 4 + p[1] / 2], e);
  });
  return turned(fine, sides, 0.02);
}
/** lathe from a flat [r, y, r, y...] profile */
function lathe(p: O, pts: number[], m: Mat, x = 0, y = 0, z = 0, sides = 8): THREE.Mesh {
  const key = 'la' + sides + ':' + pts.map(q).join(',');
  const o = mesh(p, G(key, () => {
    const v: [number, number][] = [];
    for (let i = 0; i < pts.length; i += 2) v.push([Math.max(0, pts[i]), pts[i + 1]]);
    return sides <= 4 ? new THREE.LatheGeometry(v.map(p => new THREE.Vector2(...p)), sides) : curved(v, sides < 8 ? 14 : 24);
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
  const o = mesh(p, G(`to${k}_${a}_${tub}_${rad}`, () => new THREE.TorusGeometry(1, k, Math.max(rad, 8), Math.max(tub, Math.ceil(arc / TAU * 30)), a)), m);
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
interface Part { geo: THREE.BufferGeometry; kind: 'solid' | 'glow' | 'glass' }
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
const WOODEN = new Set([0x9a6a40, 0x5e3f26, 0xc49a6a, 0x6a4a34, 0x9a6a44, 0x855a38, 0x75523a, 0x643c40]);
const METALLIC = new Set([0xe8b830, 0xb8861e, 0xcfd6dc, 0x8f6a3c, 0x5f8f7c, 0xcfa64a, 0xaeb8c2, 0x4d5058]);
const VELVET = new Set([0x7a2238, 0x27356a, 0xf2e9d4]);
const STONY = new Set([0xf3e9d6, 0xf1ede5, 0xd2ab78, 0xddd0b0, 0xb5ad9c, 0x5c5f68, 0x45464d, 0xf2eee6, 0xe6d6b0, 0x8f8170, 0xe9e2d2, 0xdcc6a2]);
/** what a painted part of a model is made of */
function surfaceOf(m: Mat): Surf {
  if (m.k === 'shiny') return METALLIC.has(m.hex) ? 'metal' : 'gloss';
  if (WOODEN.has(m.hex)) return 'wood';
  if (STONY.has(m.hex)) return 'stone';
  if (VELVET.has(m.hex)) return 'cloth';
  const guess = surfOf(m.hex);
  return guess === 'leaf' ? 'leaf' : 'matte';
}
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3(), _ab = new THREE.Vector3(), _ac = new THREE.Vector3(), _t = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const GRAIN = 0.6;
/** merge every authored mesh under `src` into one geometry for solids, one for lights, one for glass */
function bakeParts(src: O, made: (m: Mat) => Surf = surfaceOf): Part[] {
  src.updateMatrixWorld(true);
  const heaps: Partial<Record<Part['kind'], Heap>> = {};
  let part = 0;
  src.traverse(o => {
    const m = o.userData.m as Mat | undefined;
    if (!m || !(o as THREE.Mesh).isMesh) return;
    const raw = rawOf((o as THREE.Mesh).geometry), kind = m.k === 'matte' || m.k === 'shiny' ? 'solid' : m.k;
    const b = (heaps[kind] ??= new Heap()), mw = o.matrixWorld, n = raw.pos.length / 3, look = kind === 'solid' ? lookOf(made(m)) : null;
    _nm.getNormalMatrix(mw);
    const flip = mw.determinant() < 0, off = (part++ * 0.37) % 1;
    for (let t = 0; t < n; t += 3) {
      for (let k = 0; k < 3; k++) {
        const i = (t + (flip ? 2 - k : k)) * 3;
        _t[k].set(raw.pos[i], raw.pos[i + 1], raw.pos[i + 2]).applyMatrix4(mw);
        _n.set(raw.nor[i], raw.nor[i + 1], raw.nor[i + 2]).applyMatrix3(_nm).normalize();
        b.pos.push(_t[k].x, _t[k].y, _t[k].z); b.nor.push(_n.x, _n.y, _n.z);
        if (kind !== 'glass') b.col.push(m.c.r, m.c.g, m.c.b);
      }
      if (!look) continue;
      // the grain is laid on from whichever side the face looks towards
      _v.crossVectors(_ab.subVectors(_t[1], _t[0]), _ac.subVectors(_t[2], _t[0]));
      const ax = Math.abs(_v.x), ay = Math.abs(_v.y), az = Math.abs(_v.z);
      for (const p of _t) {
        b.surf.push(look[0], look[1], look[2]);
        if (ay >= ax && ay >= az) b.uv.push(p.x / GRAIN + off, p.z / GRAIN); else if (ax > az) b.uv.push(p.y / GRAIN + off, p.z / GRAIN); else b.uv.push(p.y / GRAIN + off, p.x / GRAIN);
      }
    }
  });
  return (['solid', 'glow', 'glass'] as const).filter(k => heaps[k]).map(kind => ({ kind, geo: heaps[kind]!.geometry(kind === 'solid') }));
}
function instantiate(parts: Part[], into: THREE.Group = new THREE.Group()): THREE.Group {
  for (const p of parts) {
    const o = new THREE.Mesh(p.geo, RENDER_MAT[p.kind]);
    if (p.kind === 'solid') { o.castShadow = true; o.receiveShadow = true; }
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
  [/\(orange\)/, M(0xf2801e, 'shiny')], [/bird in space/, C.brass], [/thinker|spider/, C.bronze], [/^david$|^piet/, C.marble], [/tutankhamun/, C.gold], [/colossal/, C.basalt],
  [/gold|gilt|gilded|tumbaga/, C.gold], [/silver|denarii|chrome/, C.silver], [/brass|astrolabe/, C.brass],
  [/stainless|steel|mirror form/, C.steel], [/\biron\b/, C.iron], [/bronze/, C.bronze],
  [/turquoise/, C.turq], [/jade|green head/, C.jade], [/celadon/, C.celadon],
  [/lapis|faience|nile blue|blue-and-white|cobalt/, C.lapis],
  [/porcelain|moon jar|white/, C.porcelain], [/alabaster/, C.alabaster],
  [/marble|carrara/, C.marble], [/plaster|stucco|cast\b/, C.plaster],
  [/basalt|volcanic|granodiorite|rosetta|black-figure|black glaze|obsidian/, C.basalt], [/granite/, C.granite],
  [/sandstone/, C.sandstone], [/limestone|stel[ae]\b|ostracon/, C.limestone], [/stone|carved fragment|architectural/, C.stone],
  [/ivory|bone|walrus|whalebone|horn|shell|netsuke/, C.ivory],
  [/lacquer/, C.lacquer], [/sandalwood|oak|wood/, C.wood],
  [/terracotta|earthenware|clay|ceramic|pottery|stoneware|red-figure|lustreware|maiolica/, C.terra],
  [/crystal|glass/, C.glassy], [/coral/, C.coral],
];
const STYLE_MATS: Record<StyleId, Mat[]> = {
  egyptian: [C.sandstone, C.limestone, C.granite, C.sandstone, C.limestone],
  classical: [C.marble, C.marble, C.marble, C.limestone],
  medieval: [C.stone, C.wood, C.ivory, C.gold],
  renaissance: [C.marble, C.marble, C.marble, C.bronze],
  baroque: [C.marble, C.marble, C.bronze],
  asian: [C.bronze, C.jade, C.verdigris, C.wood, C.celadon],
  romanticism: [C.bronze, C.marble],
  impressionism: [C.bronze, C.plaster],
  modernism: [C.bronze, C.steel, C.marble, M(0xd4382a, 'shiny'), M(0x2f6fc0, 'shiny'), C.black],
  contemporary: [M(0xf06a9a, 'shiny'), M(0xf08a2a, 'shiny'), M(0x2ab0a0, 'shiny'), C.steel, M(0xf2c21e, 'shiny'), M(0x8a4ac0, 'shiny'), C.white],
  popculture: [M(0xf06a9a, 'shiny'), M(0xf2c21e, 'shiny'), M(0x2f8fe0, 'shiny'), M(0xd4382a, 'shiny'), M(0x3ac08a, 'shiny')],
  precolumbian: [C.stone, C.terra, C.stone, C.basalt, C.limestone],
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
  if (art.type !== 'Sculpture' && art.style === 'egyptian') return pick(r, [C.gold, C.lapis, C.turq, C.alabaster, C.sandstone]);
  if (art.type !== 'Sculpture' && art.style === 'precolumbian') return pick(r, [C.terra, C.jade, C.gold, C.stone]);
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
const GREY = M(0xb7b3aa), GREY_DK = M(0x9c988f), POST = M(0x55636e), LABEL = M(0xfbfaf4);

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
  box(g, w + 0.014, cap * 0.45, d + 0.014, trim, 0, h - cap - cap * 0.45);
  box(g, Math.min(0.84, w + 0.035), cap, Math.min(0.84, d + 0.035), body, 0, h - cap);
  if (h > 0.24) {
    // little label on the front
    box(g, Math.min(0.16, w * 0.4), 0.06, 0.012, LABEL, 0, sk + (h - sk - cap) * 0.55, d / 2);
    if (rar >= 3) box(g, w + 0.012, 0.025, d + 0.012, trim, 0, sk + (h - sk - cap) * 0.3);
    if (rar === 5) box(g, w + 0.014, 0.05, d + 0.014, M(TRIM[5]), 0, sk + (h - sk - cap) * 0.78);
  }
  if (rar === 5) glowHalo(g, Math.min(0.84, w + 0.05), Math.min(0.84, d + 0.05));
}
/** world icons: a soft golden frame of light on the floor, hugging the base */
function glowHalo(g: O, w: number, d: number) {
  const glow = M(0xffdf7a, 'glow'), glow2 = M(0xfff3c4, 'glow');
  const ow = Math.min(0.84, w + 0.12), od = Math.min(0.84, d + 0.12);
  const tw = Math.max(0.022, (ow - w) / 2), td = Math.max(0.022, (od - d) / 2);
  for (const k of [-1, 1]) {
    box(g, ow, 0.006, td, glow, 0, 0.002, k * (od / 2 - td / 2));
    box(g, tw, 0.006, od, glow, k * (ow / 2 - tw / 2), 0.002, 0);
    box(g, w + 0.006, 0.012, 0.012, glow2, 0, 0.004, k * (d / 2 + 0.004));
    box(g, 0.012, 0.012, d + 0.006, glow2, k * (w / 2 + 0.004), 0.004, 0);
  }
}
/** glass box sitting at `y`, with thin dark posts so it reads at a distance */
function glassCase(g: O, w: number, h: number, d: number, y: number, lid: Mat = POST) {
  box(g, w - 0.004, h - 0.002, d - 0.004, M(0xcfe8f0, 'glass'), 0, y);
  const t = 0.012;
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
  beard?: boolean;
}
function headGear(g: O, kind: number, f: Fig, hy: number, hr: number) {
  const { m2 } = f;
  if (kind === 2) { // nemes: striped cloth flaring to the shoulders
    const a = new Clay(), b = new Clay(), v = (x: number, y: number, z: number): V3 => [x * hr, hy + y * hr, z * hr];
    a.egg(v(0, 0.42, -0.2), [hr * 1.06, hr * 0.86, hr * 1.12], hr * 0.02).rod(v(0, -0.2, -0.75), v(0, -1.2, -0.7), hr * 0.5, hr * 0.42, hr * 0.3);
    for (const s of [-1, 1]) {
      a.chain([v(s * 0.8, 0.5, -0.3), v(s * 1.18, -0.45, -0.38), v(s * 0.95, -1.15, -0.1)], [hr * 0.26, hr * 0.32, hr * 0.26], hr * 0.25);
      a.chain([v(s * 0.92, -1.1, -0.05), v(s * 0.72, -1.95, 0.42)], [hr * 0.25, hr * 0.2], hr * 0.15);
      for (let i = 0; i < 5; i++) b.rod(v(s * (0.95 + Math.min(i, 2) * 0.13), 0.3 - i * 0.32, -0.06), v(s * (1.08 + Math.min(i, 2) * 0.13), 0.22 - i * 0.32, -0.6), hr * 0.07, hr * 0.07, 0);
    }
    a.carve(v(0, -0.22, 0.95), [hr * 0.78, hr * 0.86, hr * 0.95], hr * 0.05);
    b.chain([v(-0.86, 0.5, 0.35), v(0, 0.62, 0.86), v(0.86, 0.5, 0.35)], [hr * 0.09, hr * 0.12, hr * 0.09], hr * 0.05).rod(v(0, 0.7, 0.92), v(0, 1.0, 1.02), hr * 0.1, hr * 0.07, hr * 0.05);
    model(g, a, m2, hr * 0.13); model(g, b, tint(m2, m2 === f.m ? 0.18 : 0.35), hr * 0.1);
    box(g, hr * 0.35, hr * 0.9, hr * 0.3, m2, 0, hy - hr * 1.7, hr * 0.75); // beard
  } else if (kind === 3) { // tall crown
    frustum(g, hr * 1.5, hr * 1.9, hr * 1.5, 1.25, m2, 0, hy + hr * 0.45);
    box(g, hr * 2.0, hr * 0.25, hr * 2.0, tint(m2, 0.3), 0, hy + hr * 0.5);
  } else if (kind === 4) { // helmet + crest
    const c = new Clay().egg([0, hy + hr * 0.42, -hr * 0.2], [hr * 1.08, hr * 1.0, hr * 1.2], 0.01).carve([0, hy - hr * 0.5, hr * 0.9], [hr * 1.6, hr * 0.9, hr * 1.1], hr * 0.1);
    c.rod([0, hy + hr * 0.62, hr * 0.92], [0, hy + hr * 0.1, hr * 1.08], hr * 0.12, hr * 0.07, hr * 0.1);
    model(g, c, m2, hr * 0.13);
    const crest = new Clay(), pts: V3[] = [];
    for (let i = 0; i <= 9; i++) { const a = 0.75 - i * 0.29; pts.push([0, hy + hr * 0.42 + Math.cos(a) * hr * 1.22, -hr * 0.2 + Math.sin(a) * hr * 1.45]); }
    crest.chain(pts, pts.map((_, i) => hr * (0.3 - Math.abs(i - 4) * 0.02)), hr * 0.05);
    model(g, crest, f.m === m2 ? tint(m2, -0.12) : C.red, hr * 0.13);
  } else if (kind === 5) { // halo
    const o = cyl(g, hr * 1.9, hr * 1.9, hr * 0.12, C.gold, 0, 0, 0, 12);
    o.rotation.x = Math.PI / 2; o.position.set(0, hy + hr * 0.1, -hr * 0.9);
    ball(g, hr * 1.06, m2, 0, hy + hr * 0.15, -hr * 0.2);
  } else if (kind === 11) { // a thin halo behind hair that is already there
    const o = lathe(g, [0, 0, hr * 1.75, 0, hr * 1.9, hr * 0.06, hr * 1.75, hr * 0.14, hr * 1.5, hr * 0.06, 0, hr * 0.06], C.gold, 0, hy + hr * 0.25, -hr * 1.15, 24); o.rotation.x = Math.PI / 2;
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
}
/* --- working in clay --------------------------------------------------- */
function model(p: O, clay: Clay, m: Mat, cell: number): THREE.Mesh | null { return clay.empty ? null : mesh(p, clay.skin(cell), m); }
/** a head in clay, facing +Z: `hr` is about half its width. Hair, hats and haloes go on top. */
function headOf(g: O, m: Mat, x: number, y: number, z: number, hr: number, f: Fig, neck = 1.25, hairKind: 'curls' | 'waves' | 'none' = 'none') {
  const h = sub(g, x, y, z), c = new Clay(), s = (a: number, b: number, d: number): V3 => [a * hr, b * hr, d * hr];
  c.egg(s(0, 0.2, -0.1), s(0.84, 0.92, 0.98), 0.02 * hr).rod(s(0, -0.62, 0.42), s(0, -0.28, 0.12), 0.34 * hr, 0.62 * hr, 0.3 * hr);
  c.rod(s(0, -neck, -0.2), s(0, -0.4, -0.16), 0.47 * hr, 0.44 * hr, 0.2 * hr);
  for (const k of [-1, 1]) {
    c.ball(s(k * 0.36, -0.2, 0.5), 0.3 * hr, 0.25 * hr);
    c.rod(s(k * 0.14, 0.3, 0.86), s(k * 0.5, 0.3, 0.66), 0.09 * hr, 0.07 * hr, 0.14 * hr);
    c.ball(s(k * 0.32, 0.1, 0.72), 0.12 * hr, 0.03 * hr);
    c.egg(s(k * 0.84, 0.02, -0.08), s(0.09, 0.22, 0.14), 0.06 * hr);
  }
  c.rod(s(0, 0.24, 0.86), s(0, -0.2, 1.02), 0.085 * hr, 0.14 * hr, 0.12 * hr).rod(s(-0.17, -0.47, 0.78), s(0.17, -0.47, 0.78), 0.075 * hr, 0.075 * hr, 0.08 * hr);
  if (f.beard) for (let i = 0; i < 11; i++) { const a = (i / 10 - 0.5) * 2.7; c.ball(s(Math.sin(a) * 0.62, -0.58 - (i % 2) * 0.2, 0.12 + Math.cos(a) * 0.5), 0.23 * hr, 0.06 * hr); }
  model(h, c, m, hr * 0.135);
  if (hairKind === 'none') return;
  const hair = new Clay();
  if (hairKind === 'curls') {
    for (let i = 0; i < 58; i++) {
      const v = 1 - (i + 0.5) / 58 * 1.45, rad = Math.sqrt(Math.max(0, 1 - v * v)), a = i * 2.39996, px = Math.cos(a) * rad, pz = Math.sin(a) * rad;
      if (pz > 0.34 && v < 0.62) continue;
      hair.ball(s(px * 0.88, 0.2 + v * 0.95, -0.1 + pz * 0.98), 0.21 * hr, 0.07 * hr);
    }
  } else {
    hair.egg(s(0, 0.34, -0.24), s(0.93, 0.9, 0.96), 0.02 * hr).ball(s(0, 0.12, -1.2), 0.4 * hr, 0.16 * hr);
    for (const k of [-1, 1]) for (let i = 0; i < 4; i++) hair.rod(s(k * 0.06, 0.98 - i * 0.14, 0.5 - i * 0.24), s(k * 0.86, 0.12 - i * 0.05, 0.22 - i * 0.24), 0.15 * hr, 0.15 * hr, 0.05 * hr);
    if (f.robe) for (const k of [-1, 1]) hair.chain([s(k * 0.6, -0.1, -0.6), s(k * 0.62, -0.9, -0.42), s(k * 0.7, -1.5, 0.1)], [0.17 * hr, 0.17 * hr, 0.1 * hr], 0.06 * hr);
  }
  model(h, hair, f.m2 === m ? tint(m, -0.07) : f.m2, hr * 0.165);
}
/** which hair goes under a kind of headgear */
const hairFor = (f: Fig): 'curls' | 'waves' | 'none' => { const k = f.head ?? 1; return k === 9 || k === 5 ? (f.robe ? 'waves' : 'curls') : 'none'; };
const gearFor = (g: O, f: Fig, x: number, y: number, z: number, hr: number) => { const k = f.head ?? 1; if (k !== 9 && k !== 1) headGear(sub(g, x, 0, z), k === 5 ? 11 : k, f, y, hr); };
/** chest, ribs and waist: waist at y, shoulders at y + h */
function trunk(c: Clay, at: (p: V3) => V3, y: number, h: number, b: number, soft = false) {
  c.rod(at([-0.035 * b, y + h * 0.02, 0]), at([0.035 * b, y + h * 0.02, 0]), 0.078 * b, 0.078 * b, 0.04);
  c.rod(at([-0.03 * b, y + h * 0.36, 0.004]), at([0.03 * b, y + h * 0.36, 0.004]), 0.069 * b, 0.069 * b, 0.05);
  c.rod(at([-0.05 * b, y + h * 0.7, 0.002]), at([0.05 * b, y + h * 0.7, 0.002]), 0.08 * b, 0.08 * b, 0.05);
  c.rod(at([-0.085 * b, y + h * 0.9, -0.004]), at([0.085 * b, y + h * 0.9, -0.004]), 0.056 * b, 0.056 * b, 0.05);
  for (const s of [-1, 1]) {
    c.egg(at([s * 0.05 * b, y + h * (soft ? 0.74 : 0.8), 0.062 * b]), soft ? [0.042 * b, 0.042 * b, 0.036 * b] : [0.054 * b, 0.036 * b, 0.026 * b], 0.022);
    c.ball(at([s * 0.142 * b, y + h * 0.9, 0]), 0.05 * b, 0.035);
    if (!soft) for (let i = 0; i < 3; i++) c.egg(at([s * 0.022 * b, y + h * (0.24 + i * 0.14), 0.064 * b]), [0.02 * b, 0.02 * b, 0.014 * b], 0.012);
  }
  c.rod(at([0, y + h * 0.92, -0.008]), at([0, y + h + 0.05, 0]), 0.045, 0.036, 0.035);
}
function armOf(c: Clay, at: (p: V3) => V3, from: V3, elbow: V3, wrist: V3, b: number) {
  const mid = (a: V3, d: V3, t: number): V3 => [a[0] + (d[0] - a[0]) * t, a[1] + (d[1] - a[1]) * t, a[2] + (d[2] - a[2]) * t];
  c.chain([at(from), at(mid(from, elbow, 0.45)), at(elbow)], [0.044 * b, 0.042 * b, 0.032 * b], 0.022);
  c.chain([at(elbow), at(mid(elbow, wrist, 0.3)), at(wrist)], [0.032 * b, 0.035 * b, 0.023 * b], 0.016);
  c.rod(at(wrist), at(mid(elbow, wrist, 1.2)), 0.025 * b, 0.019 * b, 0.016);
}
function legOf(c: Clay, hip: V3, knee: V3, ankle: V3, b: number, toe: V3) {
  const m = (a: V3, d: V3, t: number, z = 0): V3 => [a[0] + (d[0] - a[0]) * t, a[1] + (d[1] - a[1]) * t, a[2] + (d[2] - a[2]) * t + z];
  c.chain([hip, m(hip, knee, 0.4), knee], [0.066 * b, 0.063 * b, 0.043 * b], 0.028);
  c.chain([knee, m(knee, ankle, 0.35, -0.008), ankle], [0.042 * b, 0.045 * b, 0.026 * b], 0.016);
  c.chain([ankle, toe], [0.028 * b, 0.021 * b], 0.018);
}
/** standing figure, feet at y = 0, about 1 unit tall, facing +Z */
function standingFigure(p: O, f: Fig, r: Rng): THREE.Group {
  const g = sub(p);
  const { m, m2 } = f, b = f.bulk ?? 1, st = f.stride ?? 0;
  const hip = 0.5, hr = 0.074, hy = 0.915;
  const dk = tint(m, -0.1);
  const sway = st > 0.6 ? 0 : (r() < 0.5 ? 1 : -1) * 0.018; // contrapposto
  const up = sub(g, sway, hip, 0); // the upper body can lean
  const lean = up.rotation.z = (f.lean ?? 0) - sway * 1.5, cl = Math.cos(lean), sl = Math.sin(lean);
  const U = (q: V3): V3 => [sway + q[0] * cl - q[1] * sl, hip + q[0] * sl + q[1] * cl, q[2]];
  const c = new Clay();
  const turn = r() * 6;
  if (f.robe) {
    c.cloth([sway * 0.5, 0], [0, 0.17 * b], [hip + 0.06, 0.1 * b], { folds: 13, deep: 0.13, turn });
    c.cloth([sway, 0.002], [hip - 0.09, 0.128 * b], [hip + 0.17, 0.082 * b], { folds: 11, deep: 0.1, turn: turn + 1, swirl: 0.4 });
    // one knee shows through the cloth, and a foot below the hem
    c.rod([0.05, hip - 0.04, 0.03], [0.06, 0.26, 0.085], 0.05 * b, 0.042 * b, 0.05).rod([0.062, 0.02, 0.09], [0.065, 0.018, 0.165], 0.024, 0.02, 0.01).rod([-0.055, 0.02, 0.09], [-0.06, 0.018, 0.145], 0.024, 0.02, 0.01);
  } else {
    for (const s of [-1, 1]) {
      const free = sway !== 0 && Math.sign(sway) !== s; // the relaxed leg bends
      const fz = s * st * 0.12, kz = free ? 0.055 : fz * 0.5 + 0.012, fx = s * 0.07 + (free ? s * 0.025 : 0), az = fz - 0.015 + (free ? -0.035 : 0);
      legOf(c, [s * 0.052 * b + sway, hip - 0.02, 0], [s * 0.064 + sway * 0.5, 0.275, kz], [fx, 0.05, az], b, [fx + s * 0.012, 0.022, az + 0.105]);
      c.rod([fx, 0.022, az - 0.012], [fx, 0.03, az + 0.02], 0.024, 0.026, 0.02);
      c.ball([s * 0.045 * b + sway, hip - 0.03, -0.042], 0.058 * b, 0.03);
    }
    if (f.tunic) {
      const t = m2 === m ? c : new Clay();
      t.cloth([sway, 0], [hip - 0.17, 0.15 * b], [hip + 0.08, 0.1 * b], { folds: 14, deep: 0.1, turn });
      if (t !== c) model(g, t, m2, 0.017);
    } else if (r() < 0.5) c.chain([[-0.09, hip - 0.02, 0.05], [0, hip - 0.05, 0.085], [0.09, hip - 0.01, 0.05], [0.12, hip - 0.14, -0.02], [0.13, hip - 0.3, -0.03]], [0.024, 0.032, 0.024, 0.03, 0.036], 0.014); // a cloth slipped round the hips
  }
  trunk(c, U, 0, 0.3, b, !!f.robe);
  if (f.robe) { // a mantle over one shoulder, in long folds
    const d = r() < 0.5 ? 1 : -1;
    for (let i = 0; i < 4; i++) c.chain([U([d * (0.13 - i * 0.022) * b, 0.27 + i * 0.008, -0.03]), U([d * (0.09 - i * 0.03) * b, 0.2 - i * 0.012, 0.075]), U([-d * 0.09 * b, 0.02 - i * 0.034, 0.075 - i * 0.004]), U([-d * 0.13 * b, 0.02 - i * 0.05, -0.02])], [0.022, 0.018, 0.02, 0.022], 0.01);
  }
  const E = 0.185 * b, S = (s: number): V3 => [s * 0.145 * b, 0.27, 0];
  let hand: V3 = [0.2, 0, 0.05];
  const arm = (s: number, e: V3, w: V3) => { armOf(c, U, S(s), e, w, b); return w; };
  switch (f.arms ?? 0) {
    case 0: arm(-1, [-E, 0.12, -0.015], [-E - 0.005, -0.03, 0.035]); hand = arm(1, [E, 0.12, -0.015], [E + 0.005, -0.03, 0.035]); break;
    case 1: arm(-1, [-E, 0.12, -0.02], [-E + 0.01, -0.03, 0.03]); hand = arm(1, [E + 0.045, 0.2, 0.05], [0.15, 0.36, 0.1]); break;
    case 2: arm(-1, [-E - 0.05, 0.36, 0.02], [-0.2, 0.53, 0.05]); hand = arm(1, [E + 0.05, 0.36, 0.02], [0.2, 0.53, 0.05]); break;
    case 4: arm(-1, [-E - 0.05, 0.13, -0.04], [-0.115, 0.02, 0.04]); hand = arm(1, [E, 0.13, 0.04], [E + 0.01, 0.15, 0.18]); break;
    case 5: arm(-1, [-0.18, 0.12, 0.05], [0.04, 0.2, 0.105]); arm(1, [0.18, 0.12, 0.05], [-0.04, 0.2, 0.105]); break;
    case 6: arm(-1, [-0.25, 0.22, 0], [-0.31, 0.35, 0.02]); hand = arm(1, [0.26, 0.31, 0], [0.33, 0.21, 0.05]); break;
    case 3: for (const s of [-1, 1]) c.rod(U(S(s)), U([s * 0.17 * b, 0.21, 0]), 0.044 * b, 0.04 * b, 0.02); break; // broken off above the elbow
  }
  model(g, c, m, 0.0205);
  if ((f.head ?? 1) !== 0) { headOf(up, m, 0, hy - hip, 0.008, hr, f, 1.3, hairFor(f)); gearFor(up, f, 0, hy - hip, 0.008, hr); }
  const hold = f.hold ?? 0;
  const acc = m2 === m ? dk : m2;
  if (hold === 1) { limb(up, [hand[0] + 0.01, -hip + 0.02, hand[2]], [hand[0] + 0.01, 0.56, hand[2]], 0.011, 0.011, acc); limb(up, [hand[0] + 0.01, 0.55, hand[2]], [hand[0] + 0.01, 0.65, hand[2]], 0.026, 0.002, acc); }
  else if (hold === 2) { const o = lathe(up, [0, 0, 0.09, 0.004, 0.11, 0.016, 0.09, 0.028, 0, 0.032], acc, 0, 0, 0, 12); o.rotation.x = Math.PI / 2; o.position.set(hand[0], hand[1] + 0.01, hand[2] + 0.03); }
  else if (hold === 3) { limb(up, [hand[0], -hip + 0.02, hand[2] + 0.02], [hand[0], hand[1] + 0.28, hand[2] + 0.02], 0.012, 0.012, acc); ball(up, 0.04, acc, hand[0], hand[1] + 0.31, hand[2] + 0.02); }
  else if (hold === 4) { box(up, 0.03, 0.42, 0.012, C.steel, hand[0], hand[1] - 0.02, hand[2] + 0.02); box(up, 0.12, 0.022, 0.03, acc, hand[0], hand[1] - 0.02, hand[2] + 0.02); }
  else if (hold === 5) { const o = cyl(up, 0.026, 0.026, 0.2, C.white, 0, 0, 0, 8); o.rotation.z = Math.PI / 2; o.position.set(hand[0] - 0.06, hand[1], hand[2] + 0.03); }
  if (f.wings) {
    const w = new Clay();
    for (const s of [-1, 1]) {
      // the arm of the wing rises from the shoulder; long feathers sweep off it and overlap, short ones cover their roots
      const arm = (t: number): V3 => [s * (0.05 + t * 0.2), 0.27 + Math.sin(t * 1.7) * 0.2, -0.08 - t * 0.05];
      w.chain([arm(0), arm(0.33), arm(0.66), arm(1)], [0.042, 0.044, 0.038, 0.028], 0.03);
      for (let i = 0; i < 13; i++) {
        const t = i / 12, a = arm(1 - t * 0.85), th = 1.15 - t * 2.35, l = 0.34 - t * 0.12;
        w.rod(a, [a[0] + s * Math.cos(th) * l, a[1] + Math.sin(th) * l, a[2] - 0.05 - t * 0.01], 0.034, 0.026, 0.014);
      }
      for (let i = 0; i < 8; i++) {
        const t = i / 7, a = arm(1 - t * 0.85), th = 0.9 - t * 2.1, l = 0.16 - t * 0.04;
        w.rod([a[0], a[1], a[2] + 0.018], [a[0] + s * Math.cos(th) * l, a[1] + Math.sin(th) * l, a[2] + 0.006], 0.032, 0.024, 0.01);
      }
    }
    model(up, w, m, 0.0205);
  }
  return g;
}
/** seated on a block throne or a rock; total height about 1 */
function seatedFigure(p: O, f: Fig, r: Rng, throne = true): THREE.Group {
  const g = sub(p);
  const { m, m2 } = f, hr = 0.086, seat = 0.36, c = new Clay();
  if (throne) {
    box(g, 0.44, seat, 0.4, m2, 0, 0, -0.08); box(g, 0.44, 0.78, 0.07, m2, 0, 0, -0.25); box(g, 0.5, 0.05, 0.56, m2, 0, 0, 0);
    for (const s of [-1, 1]) box(g, 0.05, 0.2, 0.34, tint(m2, 0.08), s * 0.215, seat, -0.08);
  } else {
    const rock = new Clay();
    for (let i = 0; i < 9; i++) { const a = i * 2.4; rock.egg([Math.cos(a) * 0.12, 0.1 + (i % 3) * 0.07, -0.06 + Math.sin(a) * 0.1], [0.13 + r() * 0.05, 0.11 + r() * 0.05, 0.13], 0.03); }
    model(g, rock, m2, 0.026);
  }
  const lean = f.lean ?? 0, cx = Math.cos(lean), sx = Math.sin(lean), base: V3 = [0, seat + 0.09, -0.06];
  const U = (q: V3): V3 => [base[0] + q[0], base[1] + q[1] * cx - q[2] * sx, base[2] + q[1] * sx + q[2] * cx];
  const knee = (s: number): V3 => [s * (f.arms === 1 ? 0.1 : 0.088), seat + 0.075, 0.2];
  for (const s of [-1, 1]) legOf(c, [s * 0.06, seat + 0.07, -0.05], knee(s), [s * 0.09, 0.09, 0.2], 1.12, [s * 0.1, 0.066, 0.31]);
  c.rod([-0.05, seat + 0.075, -0.07], [0.05, seat + 0.075, -0.07], 0.085, 0.085, 0.04);
  if (f.robe) { // the lap, and folds falling between the knees to the floor
    for (let i = 0; i < 9; i++) { const x = (i - 4) * 0.043; c.chain([[x, seat + 0.12 - Math.abs(i - 4) * 0.004, 0.02], [x * 1.12, seat + 0.09 - (i % 2) * 0.02, 0.24], [x * 1.35, 0.07, 0.285 - (i % 2) * 0.03]], [0.034, 0.036, 0.04], 0.012); }
  }
  trunk(c, U, 0, 0.32, 1.08, !!f.robe);
  if (f.robe) for (let i = 0; i < 3; i++) c.chain([U([0.13 - i * 0.03, 0.29, -0.02]), U([0.05 - i * 0.03, 0.17, 0.085]), U([-0.12, 0.04 - i * 0.03, 0.05])], [0.024, 0.02, 0.026], 0.01);
  if (f.arms === 1) { // thinker: elbow on the knee, hand under the chin
    armOf(c, U, [0.155, 0.28, 0], [0.09, 0.05, 0.19], [0.025, 0.24, 0.17], 1.1);
    armOf(c, U, [-0.155, 0.28, 0], [-0.16, 0.06, 0.1], [0.0, 0.03, 0.19], 1.1);
  } else for (const s of [-1, 1]) armOf(c, U, [s * 0.155, 0.28, 0], [s * 0.19, 0.09, 0.03], [s * 0.1, 0.045, 0.2], 1.08);
  model(g, c, m, 0.018);
  const up = sub(g, base[0], base[1], base[2]); up.rotation.x = lean;
  const bow = sub(up, 0, 0.44, 0.012); if (f.arms === 1) bow.rotation.x = 0.25;
  headOf(bow, m, 0, 0, 0, hr, f, 1.35, hairFor(f)); gearFor(bow, f, 0, 0, 0, hr);
  if (f.hold === 5) box(up, 0.2, 0.012, 0.14, C.white, 0, 0.08, 0.2);
  if (f.hold === 3) { limb(up, [0.14, -0.3, 0.24], [0.14, 0.5, 0.24], 0.013, 0.013, C.gold); ball(up, 0.036, C.gold, 0.14, 0.53, 0.24); }
  return g;
}
/** cross-legged (Buddha, scribe); total height about 0.9 */
function lotusFigure(p: O, f: Fig, halo: boolean): THREE.Group {
  const g = sub(p);
  const { m } = f, hr = 0.098, c = new Clay(), at = (q: V3): V3 => [q[0], q[1], q[2] - 0.03];
  for (const s of [-1, 1]) {
    c.chain([[s * 0.09, 0.1, -0.04], [s * 0.27, 0.075, 0.07], [s * 0.05, 0.075, 0.18], [-s * 0.08, 0.085, 0.16]], [0.09, 0.065, 0.05, 0.036], 0.04);
    armOf(c, at, [s * 0.165, 0.42, 0], [s * 0.22, 0.24, 0.03], [s * 0.05, 0.165, 0.17], 1.12);
    for (let i = 0; i < 3; i++) c.rod([s * (0.12 + i * 0.05), 0.14 - i * 0.012, 0.03], [s * (0.1 + i * 0.05), 0.09 - i * 0.012, 0.2 - i * 0.03], 0.014, 0.014, 0.01);
  }
  c.egg([0, 0.05, 0.04], [0.25, 0.055, 0.18], 0.03).egg([0, 0.17, 0.02], [0.105, 0.09, 0.09], 0.04);
  trunk(c, at, 0.13, 0.33, 1.14, true);
  // the monk's robe, over one shoulder
  for (let i = 0; i < 6; i++) c.chain([at([0.15 - i * 0.026, 0.44 + i * 0.002, -0.03]), at([0.1 - i * 0.034, 0.34 - i * 0.012, 0.088]), at([-0.11, 0.24 - i * 0.03, 0.07 - i * 0.002]), at([-0.13, 0.2 - i * 0.024, -0.02])], [0.015, 0.014, 0.014, 0.015], 0.006);
  model(g, c, m, 0.018);
  const h = sub(g, 0, 0.6, -0.02);
  headOf(h, m, 0, 0, 0, hr, f, 1.3, 'none');
  for (const s of [-1, 1]) limb(h, [s * hr * 0.92, 0.01, -0.008], [s * hr * 0.88, -0.07, 0], 0.014, 0.018, m); // long ears
  if ((f.head ?? 6) === 6) {
    const hair = new Clay(), q = f.m2 === m ? tint(m, -0.12) : f.m2;
    for (let i = 0; i < 70; i++) { const v = 1 - (i + 0.5) / 70 * 1.35, rad = Math.sqrt(1 - v * v), a = i * 2.39996, pz = Math.sin(a) * rad; if (pz > 0.4 && v < 0.55) continue; hair.ball([Math.cos(a) * rad * 0.88 * hr, (0.22 + v * 0.95) * hr, (-0.1 + pz) * hr], 0.15 * hr, 0.02 * hr); }
    hair.ball([0, 1.2 * hr, -0.12 * hr], 0.36 * hr, 0.05 * hr);
    model(h, hair, q, hr * 0.15);
  } else gearFor(h, f, 0, 0, 0, hr);
  if (halo) {
    const o = lathe(g, [0, 0, 0.24, 0, 0.26, 0.012, 0.24, 0.024, 0.2, 0.012, 0, 0.012], C.gold, 0, 0.62, -0.17, 24); o.rotation.x = Math.PI / 2;
    for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; limb(g, [Math.sin(a) * 0.255, 0.62 + Math.cos(a) * 0.255, -0.16], [Math.sin(a) * 0.31, 0.62 + Math.cos(a) * 0.31, -0.16], 0.015, 0.003, C.gold, 3); }
  }
  if (f.hold === 5) box(g, 0.24, 0.012, 0.12, C.white, 0, 0.21, 0.18);
  return g;
}
/** lying on one side, propped on an elbow; about 1 unit long along X */
function recliningFigure(p: O, f: Fig, slump = false): THREE.Group {
  const g = sub(p);
  const { m } = f, hr = 0.078, c = new Clay();
  const tx = slump ? 0.22 : 0.25, ty = slump ? 0.29 : 0.34;
  // hips at x = 0, legs to -X, trunk rising to +X
  legOf(c, [-0.01, 0.1, 0.045], [-0.26, 0.085, 0.09], [-0.47, 0.04, 0.03], 1, [-0.56, 0.035, 0.06]);
  legOf(c, [-0.01, 0.12, -0.04], [-0.2, 0.24, -0.01], [-0.4, 0.04, -0.06], 1, [-0.49, 0.026, -0.05]);
  c.rod([0, 0.105, 0.03], [0, 0.115, -0.03], 0.082, 0.082, 0.04).rod([tx * 0.45, 0.11 + (ty - 0.11) * 0.42, 0.02], [tx * 0.45, 0.11 + (ty - 0.11) * 0.42, -0.02], 0.07, 0.07, 0.06);
  c.rod([tx * 0.82, ty * 0.84, 0.045], [tx * 0.82, ty * 0.84, -0.045], 0.078, 0.078, 0.06).rod([tx, ty, 0.08], [tx, ty, -0.08], 0.052, 0.052, 0.05);
  const id = (q: V3): V3 => q;
  armOf(c, id, [tx, ty - 0.005, 0.12], [tx + 0.05, 0.14, 0.15], [tx + 0.19, 0.045, 0.1], 1); armOf(c, id, [tx, ty, -0.12], [tx - 0.12, 0.25, -0.14], [tx - 0.25, 0.2, -0.06], 1);
  for (let i = 0; i < 5; i++) c.chain([[0.06 - i * 0.01, 0.17 - i * 0.02, -0.07], [-0.06 - i * 0.045, 0.2 - i * 0.02, 0.04], [-0.1 - i * 0.055, 0.05, 0.14]], [0.018, 0.02, 0.022], 0.01); // a sheet over the hips
  const hx = tx + (slump ? 0.1 : 0.05), hy = ty + (slump ? 0.07 : 0.135);
  c.rod([tx + 0.01, ty + 0.02, 0], [hx, hy - 0.04, 0], 0.042, 0.036, 0.03);
  model(g, c, m, 0.0205);
  const h = sub(g, hx, hy, 0, slump ? 0.9 : 0.5); h.rotation.z = slump ? -0.7 : -0.1;
  headOf(h, m, 0, 0, 0, hr, f, 0.6, (f.head ?? 9) === 9 || f.head === 5 ? 'curls' : 'none');
  return g;
}
/** head-and-shoulders bust; about 1 unit tall including its socle */
function bust(p: O, f: Fig, r: Rng): THREE.Group {
  const g = sub(p);
  const { m, m2 } = f, hr = 0.165, hy = 0.735, kind = f.head ?? 9, c = new Clay();
  lathe(g, [0, 0, 0.16, 0, 0.16, 0.03, 0.13, 0.05, 0.08, 0.09, 0.075, 0.14, 0.11, 0.18, 0.11, 0.2, 0, 0.2], m2, 0, 0, 0, 12);
  // the chest, cut in a curve below
  c.egg([0, 0.33, 0.005], [0.2, 0.17, 0.115], 0.05).rod([-0.17, 0.375, -0.015], [0.17, 0.375, -0.015], 0.075, 0.075, 0.07).rod([0, 0.4, -0.02], [0, 0.6, -0.01], 0.09, 0.074, 0.06);
  if (kind !== 3) for (let i = 0; i < 6; i++) c.chain([[0.2 - i * 0.026, 0.42 + i * 0.004, -0.05], [0.12 - i * 0.034, 0.36 - i * 0.012, 0.1], [-0.08 - i * 0.012, 0.25 - i * 0.012, 0.1], [-0.18, 0.24 + i * 0.004, 0.04]], [0.018, 0.02, 0.018, 0.014], 0.012);
  else for (let i = 0; i < 3; i++) { const o = torus(g, 0.13 + i * 0.03, 0.013, i % 2 ? C.gold : m2, 0, 0.45 - i * 0.03, 0.01); o.rotation.x = Math.PI / 2 - 0.28; }
  model(g, c, m, 0.021);
  const h = sub(g, 0, hy, 0);
  headOf(h, m, 0, 0, 0, hr, f, 1.35, kind === 9 || kind === 5 ? 'curls' : kind === 10 ? 'curls' : 'none');
  if (kind === 3) { // a tall flat-topped crown
    const o = lathe(h, [0, 0, 0.88 * hr, 0, 1.22 * hr, 1.75 * hr, 1.18 * hr, 1.85 * hr, 0, 1.85 * hr], m2, 0, hr * 0.4, -hr * 0.12, 24); o.rotation.x = -0.3;
    const band = torus(h, hr * 1.06, hr * 0.1, C.gold, 0, hr * 1.12, -hr * 0.34); band.rotation.x = Math.PI / 2 - 0.3;
  } else if (kind === 10) { // laurel wreath
    for (let i = 0; i < 16; i++) { const a = -0.35 + (i / 15) * (Math.PI + 0.7), o = ball(h, hr * 0.2, m2, Math.cos(a) * hr * 1.02, hr * (0.62 + (i % 2) * 0.12), -Math.sin(a) * hr * 1.04 + hr * 0.12); o.scale.set(hr * 0.08, hr * 0.13, hr * 0.27); o.rotation.set(0.4 * (i % 2 ? 1 : -1), a, 0); }
  } else gearFor(h, f, 0, 0, 0, hr);
  g.rotation.y = rr(r, -0.3, 0.3); // each sitter looks a slightly different way
  return g;
}
/** press the rods and balls lying directly in a group into smooth clay, one lump for each colour */
function fuse(g: O, cell: number, k = 0.03) {
  const by = new Map<Mat, Clay>();
  for (const o of [...g.children] as THREE.Mesh[]) {
    const rod = o.userData.rod as [V3, V3, number, number] | undefined, m = o.userData.m as Mat;
    if (!rod && !o.userData.egg) continue;
    if (!by.has(m)) by.set(m, new Clay());
    const c = by.get(m)!, P: V3 = [o.position.x, o.position.y, o.position.z];
    if (rod) { if (Math.max(rod[2], rod[3]) < cell * 0.9) continue; c.rod(rod[0], rod[1], rod[2], rod[3], k); }
    else if (Math.max(o.scale.x, o.scale.y, o.scale.z) < cell * 1.2) continue;
    else if (o.quaternion.w > 0.9999) c.egg(P, [o.scale.x, o.scale.y, o.scale.z], k);
    else {
      const s = [o.scale.x, o.scale.y, o.scale.z], ax = s.indexOf(Math.max(...s)), w = Math.min(...s), v = new THREE.Vector3().setComponent(ax, s[ax] - w).applyQuaternion(o.quaternion);
      c.rod([P[0] - v.x, P[1] - v.y, P[2] - v.z], [P[0] + v.x, P[1] + v.y, P[2] + v.z], w, w, k);
    }
    g.remove(o);
  }
  for (const [m, c] of by) model(g, c, m, cell);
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
      limb(g, [chest[0], chest[1], s * gi * 0.5], [chest[0] + gi * 0.2, gi * 0.2, s * gi * 0.5], gi * 0.34, gi * 0.22, m); ball(g, gi * 0.28, m, chest[0] + gi * 0.36, gi * 0.2, s * gi * 0.5, 0.7);
      ball(g, gi * 0.6, m, rump[0] + gi * 0.4, gi * 0.5, s * gi * 0.7, 0.8);
      limb(g, [rump[0] + gi * 0.4, gi * 0.2, s * gi * 0.72], [rump[0] + gi * 1.25, gi * 0.17, s * gi * 0.72], gi * 0.24, gi * 0.2, m);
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
        limb(g, [rump[0] + gi * 0.4, gi * 0.22, s * gi * 0.88], [rump[0] + gi * 1.3, gi * 0.18, s * gi * 0.88], gi * 0.25, gi * 0.2, m);
      } else {
        // shoulder, knee, hoof; haunch, hock, hoof; one pair of legs a step ahead
        const w = s * gi * 0.5, step = s * gi * 0.28, y = by - gi * 0.35, foot = gi * 0.2;
        limb(g, [chest[0], y, w], [chest[0] + gi * 0.1 + step * 0.6, y * 0.5, w], gi * 0.46, gi * 0.26, m); limb(g, [chest[0] + gi * 0.1 + step * 0.6, y * 0.5, w], [chest[0] + step, foot, w], gi * 0.25, gi * 0.17, m); ball(g, gi * 0.25, m, chest[0] + step + gi * 0.1, foot * 0.8, w, 0.75);
        limb(g, [rump[0], y, w], [rump[0] + gi * 0.12 - step, y * 0.55, w], gi * 0.58, gi * 0.3, m); limb(g, [rump[0] + gi * 0.12 - step, y * 0.55, w], [rump[0] - gi * 0.3 - step, y * 0.36, w], gi * 0.27, gi * 0.19, m); limb(g, [rump[0] - gi * 0.3 - step, y * 0.36, w], [rump[0] - gi * 0.18 - step, foot, w], gi * 0.18, gi * 0.16, m); ball(g, gi * 0.25, m, rump[0] - gi * 0.08 - step, foot * 0.8, w, 0.75);
      }
    }
  }
  // neck + head
  const nx = chest[0] + Math.cos(a.neckAng) * a.neck, ny = chest[1] + gi * 0.3 + Math.sin(a.neckAng) * a.neck;
  limb(g, [chest[0], chest[1] + gi * 0.2, 0], [nx, ny, 0], gi * 0.75, a.head * 0.75, m, 6);
  if (a.humanHead) {
    const h = sub(g, nx, ny + a.head * 0.5, 0, Math.PI / 2), f: Fig = { m, m2 };
    headOf(h, m, 0, 0, 0, a.head, f, 1.2); headGear(h, 2, f, 0, a.head);
  } else {
    ball(g, a.head, m, nx, ny, 0, 0.95, 0.95);
    if (a.snout > 0) limb(g, [nx + a.head * 0.3, ny - a.head * 0.1, 0], [nx + a.head * 0.6 + a.snout * 0.7, ny - a.head * 0.42, 0], a.head * 0.66, a.head * 0.44, m);
    for (const s of [-1, 1]) ball(g, a.head * 0.14, tint(m, -0.5), nx + a.head * 0.62, ny + a.head * 0.3, s * a.head * 0.56); // eyes
    for (const s of [-1, 1]) {
      if (a.ears === 1) limb(g, [nx - a.head * 0.25, ny + a.head * 0.6, s * a.head * 0.45], [nx - a.head * 0.25, ny + a.head * 1.35, s * a.head * 0.6], a.head * 0.32, a.head * 0.1, m);
      else if (a.ears === 2) ball(g, a.head * 0.32, m, nx - a.head * 0.3, ny + a.head * 0.8, s * a.head * 0.6);
      else if (a.ears === 3) limb(g, [nx - a.head * 0.3, ny + a.head * 0.6, s * a.head * 0.45], [nx - a.head * 0.6, ny + a.head * 1.5, s * a.head * 0.6], a.head * 0.22, a.head * 0.14, m);
      if (a.horns) { limb(g, [nx - a.head * 0.1, ny + a.head * 0.6, s * a.head * 0.5], [nx + a.head * 0.2, ny + a.head * 1.5, s * a.head * 1.2], a.head * 0.2, a.head * 0.06, m2, 4); }
    }
  }
  if (a.mane) {
    // locks of mane in three rings round the neck
    for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 11; i++) {
      const t = i / 11 * TAU + ring * 0.3, R = gi * (1.0 + ring * 0.12), ox = nx - a.head * (0.25 + ring * 0.62), oy = ny - a.head * ring * 0.32;
      limb(g, [ox, oy + Math.cos(t) * R * 0.7, Math.sin(t) * R * 0.66], [ox - a.head * 0.5, oy + Math.cos(t) * R * 1.08 - a.head * 0.1, Math.sin(t) * R], a.head * 0.4, a.head * 0.16, m2);
    }
  }
  // tail
  const tx = rump[0] - gi * 0.8, ty = rump[1] + gi * 0.3;
  if (a.tail === 1) { limb(g, [tx, ty, 0], [tx - gi * 1.0, ty - gi * 0.2, 0], gi * 0.16, gi * 0.12, m, 4); limb(g, [tx - gi * 1.0, ty - gi * 0.2, 0], [tx - gi * 1.3, ty + gi * 0.9, 0], gi * 0.12, gi * 0.08, m, 4); }
  else if (a.tail === 2) ball(g, gi * 0.3, m, tx, ty, 0);
  else if (a.tail === 3) limb(g, [tx + gi * 0.2, ty, 0], [tx - gi * 0.6, ty - gi * 1.8, 0], gi * 0.3, gi * 0.4, m2, 5);
  else if (a.tail === 4) { limb(g, [tx, ty, 0], [tx - gi * 1.2, ty + gi * 0.5, 0], gi * 0.14, gi * 0.1, m, 4); ball(g, gi * 0.32, m2, tx - gi * 1.3, ty + gi * 0.6, 0); }
  fuse(g, Math.max(0.011, Math.min(0.018, a.head * 0.18)), gi * 0.3);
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
  fuse(g, 0.014, 0.05);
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
    limb(g, prev, cur, 0.05, 0.05, m, 6);
    ball(g, 0.058, m, x, y, 0, 1, 1, 0);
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
  fuse(g, 0.014, 0.012);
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
  if (kind === 'mosaic' || kind === 'flat') { s.position.set(0, 0.02, h * 0.22); limb(g, [0, 0, -h * 0.2], [0, h * 0.5, -h * 0.05], 0.014, 0.014, C.dark, 4); }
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
  meiping: [0, 0, .32, 0, .36, .2, .52, .5, .6, .72, .5, .88, .22, .94, .24, 1, .14, .99],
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
    torus(g, R * 0.3, R * 0.09, m, -R * 1.05, H * 0.55, 0, TAU, 8, 4);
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
    torus(g, R * 0.62, R * 0.06, body, 0, H * 0.84, 0, Math.PI, 8, 4);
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
  // blades: laid diagonally on a sloping velvet board
  const short = kind === 'dagger' || kind === 'tumi';
  const bw = Math.min(cx.w, short ? 0.44 : 0.66), bh = Math.min(cx.d * 1.15, short ? 0.36 : 0.42);
  const board = sub(g, 0, 0.01, bh * 0.28); board.rotation.x = -0.95;
  box(board, bw, bh, 0.02, cx.rar >= 3 ? C.velvet : C.navy, 0, 0, -0.012);
  box(board, bw + 0.02, 0.02, 0.03, C.dark, 0, -0.012, -0.012);
  limb(g, [0, 0, -bh * 0.2], [0, bh * 0.4, -bh * 0.06], 0.012, 0.012, C.dark, 4);
  const ang = Math.atan2(bh * 0.5, bw * 0.86);
  const L = Math.min(Math.hypot(bw * 0.86, bh * 0.5), short ? 0.4 : 0.72) * (kind === 'axe' ? 0.9 : 1);
  const s = sub(board, 0.02, bh * 0.5, 0.012); s.rotation.z = ang;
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
    const s = sub(g, 0, 0.0, L * 0.26); s.rotation.x = -0.62;
    // support board
    box(s, w + 0.05, L + 0.04, 0.02, C.dark, 0, -0.02, -0.014);
    limb(g, [0, 0, -L * 0.3], [0, L * 0.5, -L * 0.06], 0.014, 0.014, C.dark, 4);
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
    cyl(g, 0.03, 0.16, 0.06, C.ink, 0, 0, 0, 6);
    limb(g, [0, 0.05, 0], [0.04, hh * 0.84, 0], 0.018, 0.012, C.ink, 5);
    const arm = (x0: number, y0: number, len: number, depth: number, dir: number) => {
      const x1 = x0 + dir * len, y1 = y0 - len * 0.28;
      limb(g, [x0, y0, 0], [x1, y1, 0], 0.008, 0.008, C.ink, 4);
      const plate = disc(g, rr(r, 0.07, 0.1), 0.012, pick(r, bright), x1, y1 - 0.02, 0, 7); plate.rotation.set(Math.PI / 2 - rr(r, 0.1, 0.5), rr(r, -0.6, 0.6), 0);
      if (depth > 0) { const bx = x0 - dir * len * 0.7, by = y0 + len * 0.16; limb(g, [x0, y0, 0], [bx, by, 0], 0.008, 0.008, C.ink, 4); arm(bx, by, len * 0.82, depth - 1, -dir); }
    };
    arm(0.04, hh * 0.84, W * 0.44, 3, 1);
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
      limb(g, [x0, 0, z0], [x0 - Math.cos(a) * len * Math.sin(lean), len * Math.cos(lean), z0 - Math.sin(a) * len * Math.sin(lean)], 0.03, 0.03, i % 3 === 0 ? pick(r, bright) : m, 4);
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
    // a self-supporting zig-zag of plate
    const hh = Math.min(H, 1.05), w = W * 0.42, a = 0.7, n = 3;
    for (let i = 0; i < n; i++) {
      const o = box(g, w, hh * (1 - i * 0.14), 0.025, i % 2 ? tint(m, 0.14) : m, 0, 0, 0);
      o.position.set((i - (n - 1) / 2) * w * Math.cos(a), (hh * (1 - i * 0.14)) / 2, 0); o.rotation.y = i % 2 ? a : -a;
    }
    const cap = box(g, w * 0.9, 0.025, w * 0.8, pick(r, bright), 0, 0, 0); cap.position.set(-w * Math.cos(a), hh + 0.012, 0); cap.rotation.set(0.25, -a, 0.2);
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
    box(g, w - 0.02, hh - 0.03, d - 0.02, tankM, 0, 0.03);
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
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI; limb(g, [Math.cos(a) * 0.16 * Math.cos(0.5), 0.52 + Math.sin(a) * 0.16, -Math.cos(a) * 0.16 * Math.sin(0.5)], [-Math.cos(a) * 0.16 * Math.cos(0.5), 0.52 - Math.sin(a) * 0.16, Math.cos(a) * 0.16 * Math.sin(0.5)], 0.004, 0.004, C.steel, 3); }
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
      halfDisc(s, 0.25, 0.34, C.woodDk, 0, 0.62, 0);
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
    else { limb(g, [-0.13, 0.02, 0.03], [0.1, 0.02, -0.03], 0.012, 0.022, C.ivory, 5); ball(g, 0.026, C.ivory, 0.11, 0.024, -0.035); cyl(g, 0, 0.012, 0.05, C.ivory, -0.15, 0.008, 0.035, 4).rotation.z = Math.PI / 2 - 0.2; }
  } else if (/cast/.test(noun)) {
    const b = bust(g, { m: C.plaster, m2: C.plaster, head: 9 }, r); b.scale.setScalar(0.36);
  } else if (/relief/.test(noun)) {
    const s = sub(g); s.rotation.x = -0.25; s.position.z = -0.05;
    box(s, 0.3, 0.26, 0.05, m); reliefFig(s, -0.04, 0.03, 0.2, 0.03, tint(m, 0.15), 1, true);
    box(g, 0.08, 0.03, 0.06, m, 0.16, 0, 0.08).rotation.y = 0.5;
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

/* ============================================================
   FLOOR ART — choosing the model from the title
   ============================================================ */
type Stand = 'low' | 'plinth' | 'slim' | 'wide' | 'totem' | 'vitrine' | 'tower' | 'bare' | 'table';
interface Slot { g: THREE.Group; w: number; h: number; d: number; glass?: boolean; stand?: Stand }
let openSlots: Slot[] = [];
function place(root: O, art: Artifact, st: Stand): Slot {
  const s = placeRaw(root, art, st);
  s.glass = st === 'totem' || st === 'vitrine' || st === 'tower' || st === 'table';
  s.stand = st;
  openSlots.push(s);
  return s;
}
const _fit = new THREE.Box3();
/** safety net: shrink a slot's contents until they sit inside the glass / the 0.84 tile and under 2.1 */
function fitSlot(root: O, s: Slot) {
  if (s.stand === 'table' || !s.g.children.length) return;
  root.updateMatrixWorld(true);
  _fit.setFromObject(s.g, true);
  if (_fit.isEmpty()) return;
  const y0 = s.g.position.y;
  const hw = s.glass ? s.w / 2 + 0.02 : 0.415, hd = s.glass ? s.d / 2 + 0.02 : 0.415, top = s.glass ? s.h + 0.03 : 2.06 - y0;
  const ex = Math.max(Math.abs(_fit.min.x), Math.abs(_fit.max.x)), ez = Math.max(Math.abs(_fit.min.z), Math.abs(_fit.max.z)), ey = _fit.max.y - y0;
  const fill = Math.min(hw / ex, hd / ez, top / ey);
  // things under glass are also scaled UP so small treasures fill their case
  const k = s.stand === 'totem' || s.stand === 'vitrine' ? Math.min(fill * 0.94, 1.8) : Math.min(1, fill);
  if (Math.abs(k - 1) > 0.002) s.g.scale.multiplyScalar(k);
}
function placeRaw(root: O, art: Artifact, st: Stand): Slot {
  const at = (y: number) => sub(root, 0, y, 0);
  switch (st) {
    case 'low': plinth(root, 0.74, 0.14, 0.66, art); return { g: at(0.14), w: 0.68, h: 1.8, d: 0.6 };
    case 'plinth': plinth(root, 0.54, 0.44, 0.5, art); return { g: at(0.44), w: 0.5, h: 1.2, d: 0.46 };
    case 'slim': plinth(root, 0.38, 0.62, 0.38, art); return { g: at(0.62), w: 0.36, h: 0.7, d: 0.36 };
    case 'wide': plinth(root, 0.78, 0.32, 0.42, art); return { g: at(0.32), w: 0.74, h: 1.1, d: 0.38 };
    case 'totem': plinth(root, 0.46, 0.46, 0.46, art); glassCase(root, 0.48, 0.46, 0.48, 0.46); return { g: at(0.46), w: 0.4, h: 0.4, d: 0.4 };
    case 'vitrine': plinth(root, 0.8, 0.38, 0.5, art); glassCase(root, 0.76, 0.5, 0.46, 0.38); return { g: at(0.38), w: 0.68, h: 0.44, d: 0.38 };
    case 'tower': plinth(root, 0.62, 0.12, 0.62, art); glassCase(root, 0.58, 1.3, 0.58, 0.12); return { g: at(0.12), w: 0.5, h: 1.22, d: 0.5 };
    case 'table': {
      // low table case with a sloping glass top
      const rar = rarityOf(art.score), trim = rar >= 4 ? C.gold : M(TRIM[rar]);
      const leg = M(PLINTH_BODY[art.style] ?? 0x75523a), wood = art.style === 'modernism' || art.style === 'contemporary' || art.style === 'popculture' ? C.dark : C.woodDk;
      for (const kx of [-1, 1]) for (const kz of [-1, 1]) box(root, 0.045, 0.34, 0.045, wood, kx * 0.35, 0, kz * 0.22);
      box(root, 0.76, 0.03, 0.5, wood, 0, 0.2);
      const top = sub(root, 0, 0.36, 0); top.rotation.x = 0.16;
      box(top, 0.82, 0.06, 0.58, wood, 0, -0.03);
      box(top, 0.84, 0.02, 0.6, trim, 0, 0.02);
      box(top, 0.76, 0.012, 0.52, rar >= 3 ? C.velvet : leg === C.dark ? C.cream : M(0xe9e2d3), 0, 0.034);
      glassCase(top, 0.78, 0.085, 0.54, 0.04);
      if (rar === 5) glowHalo(root, 0.76, 0.52);
      const g = sub(top, 0, 0.046, 0);
      return { g, w: 0.7, h: 0.07, d: 0.46 };
    }
    default: plinth(root, 0.44, 0.3, 0.44, art); return { g: at(0.3), w: 0.4, h: 0.5, d: 0.4 };
  }
}
const ANIMALS: [RegExp, AnimalKind | 'bird' | 'serpent'][] = [
  [/sphinx/, 'sphinx'], [/lion/, 'lion'], [/horse/, 'horse'], [/\bcat\b/, 'cat'], [/bull|\box\b/, 'bull'], [/dog|hound/, 'dog'],
  [/jaguar|panther|tiger/, 'jaguar'], [/llama|camel/, 'llama'], [/hippo/, 'hippo'], [/\brat\b|mouse/, 'rat'], [/\bram\b|goat|beast|animal form|deer/, 'ram'],
  [/serpent|snake|dragon/, 'serpent'], [/bird|eagle|falcon|crane|ibis|owl/, 'bird'],
];
function animalOf(n: string): AnimalKind | 'bird' | 'serpent' | null {
  for (const [re, k] of ANIMALS) if (re.test(n)) return k;
  return null;
}
function vesselKindOf(n: string, art: Artifact, r: Rng): VesselKind | null {
  if (/amphora/.test(n)) return 'amphora';
  if (/krater/.test(n)) return 'krater';
  if (/canopic/.test(n)) return 'canopic';
  if (/moon jar/.test(n)) return 'moon';
  if (/portrait vessel|effigy/.test(n)) return 'effigy';
  if (/mosque lamp|glass .*lamp/.test(n)) return 'mosque';
  if (/oil lamp|\blamp\b/.test(n)) return 'oillamp';
  if (/tripod|censer|incense|ritual|inkstand/.test(n)) return 'tripod';
  if (/ewer|cruet/.test(n)) return 'ewer';
  if (/tankard/.test(n)) return 'tankard';
  if (/kettle/.test(n)) return 'kettle';
  if (/\bbell\b/.test(n)) return 'bell';
  if (/candlestick/.test(n)) return 'candlestick';
  if (/horn cup/.test(n)) return 'goblet';
  if (/\bcup\b|kylix/.test(n)) return 'cup';
  if (/bowl|baptist/.test(n)) return 'bowl';
  if (/\burn\b/.test(n)) return 'urn';
  if (/\bjar\b|stoneware/.test(n)) return /dragon/.test(n) ? 'meiping' : 'jar';
  if (/vase/.test(n)) return art.style === 'classical' ? 'amphora' : art.style === 'precolumbian' ? 'jar' : pick(r, ['baluster', 'meiping', 'baluster'] as const);
  if (/vessel/.test(n)) return 'jar';
  return null;
}
function figOpts(n: string, art: Artifact, m: Mat, m2: Mat, r: Rng): Fig {
  const st = art.style;
  const f: Fig = { m, m2: m, bulk: rr(r, 0.92, 1.12) };
  f.robe = /draped|goddess|virgin|saint|bodhisattva|angel|victory|caryatid|mourner|woman|queen|prophet|priest|cardinal|madonna|maiden|muse/.test(n);
  if (/warrior|general|guardian|soldier/.test(n)) f.tunic = true;
  f.beard = /hercules|zeus|poseidon|neptune|philosopher|moses|prophet|laoco|river god|king|homer/.test(n);
  // head
  if (st === 'egyptian') f.head = /queen|woman|singer/.test(n) ? 3 : 2;
  else if (/eagle warrior/.test(n)) { f.head = 8; f.m2 = m; }
  else if (/saint|virgin|angel|madonna/.test(n)) { f.head = 5; }
  else if (/bodhisattva|buddha|maitreya|general|warrior|guardian/.test(n) && st === 'asian') f.head = 6;
  else if (/warrior|augustus|pericles|charioteer|king|guardian/.test(n)) f.head = st === 'classical' ? 4 : 3;
  else f.head = 9;
  if (f.head === 2 || f.head === 3 || f.head === 4) f.m2 = m.k === 'matte' && art.score >= 50 && m2 !== m ? m2 : m;
  // pose
  if (/dancer|dancing|maenad/.test(n)) { f.arms = pick(r, [2, 6]); f.stride = 0.8; f.lean = 0.1; }
  else if (/discobolus|discus/.test(n)) { f.arms = 6; f.hold = 2; f.lean = 0.3; f.stride = 0.9; }
  else if (/warrior|guardian|hercules|charioteer/.test(n)) { f.arms = 4; f.hold = /hercules/.test(n) ? 3 : 1; f.stride = 0.4; }
  else if (/augustus|bacchus|apollo|liberty|victory/.test(n)) { f.arms = 1; }
  else if (/striding|official|vizier|pharaoh|king|general/.test(n)) { f.arms = 0; f.stride = st === 'egyptian' ? 0.9 : 0.2; }
  else if (/david/.test(n)) { f.arms = 1; f.lean = -0.05; f.stride = 0.3; }
  else if (/venus|aphrodite|torso/.test(n)) { f.arms = 3; }
  else if (/angel|saint|virgin|bodhisattva|priest|prophet/.test(n)) { f.arms = 4; f.hold = /scroll/.test(n) ? 5 : /saint|priest/.test(n) ? 3 : 0; }
  else f.arms = pick(r, [0, 0, 1, 4]);
  if (/victory|angel/.test(n)) f.wings = true;
  if (/winged victory of samothrace|torso/.test(n)) f.head = 0;
  if (/venus de milo/.test(n)) { f.robe = true; f.head = 9; }
  return f;
}
function buildFloorRaw(art: Artifact): THREE.Group {
  openSlots = [];
  const root = buildFloorInner(art);
  for (const sl of openSlots) fitSlot(root, sl);
  openSlots = [];
  return root;
}
function buildFloorInner(art: Artifact): THREE.Group {
  const root = new THREE.Group();
  const r = mulberry32(hashStr('floor:' + art.id));
  const n = art.name.toLowerCase().replace(/[’]/g, "'");
  const has = (re: RegExp) => re.test(n);
  const rar = rarityOf(art.score), st = art.style;
  const m = mainMat(art, n, r);
  const accs = (STYLE_ACCENT[st] ?? STYLE_ACCENT.classical).filter(x => x.hex !== m.hex);
  const m2 = /silver/.test(n) && m !== C.silver ? C.silver : /gold|gilt/.test(n) && m !== C.gold ? C.gold : /turquoise/.test(n) && m !== C.turq ? C.turq : /ivory/.test(n) && m !== C.ivory ? C.ivory : pick(r, accs);
  const go = (stand: Stand): [THREE.Group, Cx] => { const s = place(root, art, stand); return [s.g, { art, n, r, m, m2, rar, w: s.w, h: s.h, d: s.d }]; };
  const big = art.score >= 100 || has(/colossal|monument|laoco|pediment|tomb of|altarpiece|pulpit/);
  const small = has(/statuette|figurine|small bronze|small votive|netsuke|maquette|sketch for|shabti|chess/);
  const figStand = (): Stand => small ? (rar >= 2 ? 'totem' : 'slim') : big ? 'low' : 'plinth';
  const figH = (cx: Cx) => small ? Math.min(cx.h, 0.5) * rr(r, 0.86, 1) : big ? rr(r, 1.4, 1.6) : rr(r, 0.82, 0.95);

  /* ---------- manuscripts ---------- */
  if (art.type === 'Manuscript' && !has(/stela|stele/)) {
    const [g0, cx] = go(rar === 0 ? 'bare' : 'table');
    let g = g0;
    if (rar === 0) { cx.w = 0.38; cx.d = 0.36; g = sub(g0); g.scale.setScalar(1.05); }
    let k: MsKind = 'leaf';
    if (has(/ostracon/)) k = 'ostracon';
    else if (has(/comic/)) k = 'comic';
    else if (has(/storyboard/)) k = 'storyboard';
    else if (has(/script\b/)) k = 'script';
    else if (has(/\bmap\b/)) k = 'map';
    else if (has(/book of the dead|papyrus|scroll|pyramid text/)) k = 'scroll';
    else if (st === 'precolumbian' && has(/codex|bark/)) k = 'codex';
    else if (has(/antiphonary|choir|score/)) k = 'score';
    else if (has(/stud(y|ies)|sketch(?!book)|drawing|silverpoint|pastel|nudes|photogram|poster design|exercise/)) k = 'sketch';
    else if (has(/letter|charter|lyrics|account/)) k = 'letter';
    else if (has(/leaf|folio|page|frontispiece|panel|fragment/)) k = 'leaf';
    else if (has(/book|gospel|bible|qur|treatise|notebook|herbal|kells|hours|manuscript|codex/)) k = 'book';
    manuscript(g, cx, k);
    return root;
  }

  /* ---------- commons: humble, grey plinth, no glass ---------- */
  if (rar === 0) {
    const [g, cx] = go('bare');
    const dull = (x: Mat) => { const mix = (sh: number, to: number) => Math.round(((x.hex >> sh) & 255) * 0.6 + to * 0.4); return M((mix(16, 0xb4) << 16) | (mix(8, 0xac) << 8) | mix(0, 0x9c)); };
    const s = sub(g); s.scale.setScalar(1.45);
    commonPiece(s, { ...cx, m: dull(m), m2: dull(m2) }, n);
    return root;
  }

  /* ---------- one-off icons and installations ---------- */
  if (has(/balloon/)) { const [g, cx] = go('low'); abstractForm(g, cx, 'balloon'); return root; }
  if (has(/spider/)) { const [g, cx] = go('low'); abstractForm(g, cx, 'spider'); return root; }
  if (has(/shark|glass tank/)) { const [g, cx] = go('low'); abstractForm(g, { ...cx, w: 0.72 }, 'tank'); return root; }
  if (has(/neon/)) { const [g, cx] = go('wide'); abstractForm(g, cx, 'neon'); return root; }
  if (has(/sweets|pile of/)) { const [g, cx] = go('low'); abstractForm(g, cx, 'sweets'); return root; }
  if (has(/light box|photograph|light and space|light room|text panel|video still|conceptual/)) { const [g, cx] = go('wide'); abstractForm(g, cx, 'lightbox'); return root; }
  if (has(/suspended threads/)) { const [g, cx] = go('low'); textile(g, cx, 'threads'); return root; }
  if (has(/poster|photogram/) && art.type !== 'Manuscript') { const [g, cx] = go('tower'); popObject(g, cx, 'poster'); return root; }
  if (has(/assemblage|found-object/)) { const [g, cx] = go('plinth'); abstractForm(g, cx, 'assemblage'); return root; }
  if (has(/bird in space|bird in flight/)) { const [g, cx] = go(big ? 'low' : 'plinth'); abstractForm(g, cx, 'bird'); return root; }
  if (has(/unique forms|continuity/)) { const [g, cx] = go('low'); abstractForm(g, cx, 'stride'); return root; }
  if (has(/mirror form|mirror steel|smooth and eyeless/) && !has(/head/)) { const [g, cx] = go('plinth'); abstractForm(g, cx, 'bean'); return root; }
  if (has(/stacked boxes/)) { const [g, cx] = go('low'); abstractForm(g, cx, 'stack'); return root; }
  if (has(/cube arrangement/)) { const [g, cx] = go('wide'); abstractForm(g, cx, 'row'); return root; }
  if (has(/folded steel/)) { const [g, cx] = go('low'); abstractForm(g, cx, 'fold'); return root; }
  if (has(/welded/)) { const [g, cx] = go('plinth'); abstractForm(g, cx, 'beams'); return root; }
  if (has(/abstract totem|totem/)) { const [g, cx] = go('plinth'); abstractForm(g, cx, 'totem'); return root; }
  if (has(/soft sculpture/)) { const [g, cx] = go('plinth'); abstractForm(g, cx, 'soft'); return root; }
  if (has(/reclining figure in bronze/)) { const [g, cx] = go('plinth'); abstractForm(g, cx, 'form'); return root; }

  /* ---------- pop culture ---------- */
  if (st === 'popculture') {
    const P = (stand: Stand, k: PopKind) => { const [g, cx] = go(stand); popObject(g, cx, k); return root; };
    const T = (stand: Stand, k: TextileKind) => { const [g, cx] = go(stand); textile(g, cx, k); return root; };
    if (has(/guitar/)) return P('tower', 'guitar');
    if (has(/whip/)) { const [g, cx] = go('totem'); weapon(g, cx, 'whip'); return root; }
    if (has(/ray-gun|raygun/)) { const [g, cx] = go('totem'); weapon(g, cx, 'raygun'); return root; }
    if (has(/cape/)) return T('tower', 'cape');
    if (has(/gown|dress/)) return T('tower', 'gown');
    if (has(/jacket/)) return T('tower', 'jacket');
    if (has(/glove/)) return T('totem', 'gloves');
    if (has(/\bhat\b/)) return T('totem', 'hat');
    if (has(/spectacles|glasses/)) { const [g, cx] = go('totem'); trinket(g, cx, 'specs'); return root; }
    if (has(/vinyl|record|pressing/)) { const [g, cx] = go('totem'); discPiece(g, cx, 'record'); return root; }
    if (has(/comic/)) return P('totem', 'comic');
    if (has(/poster|lobby card|\bcel\b/)) return P('tower', 'poster');
    if (has(/arcade/)) return P('low', 'arcade');
    if (has(/jukebox/)) return P('low', 'jukebox');
    if (has(/console|game/)) return P('vitrine', 'console');
    if (has(/telephone|phone/)) return P('totem', 'phone');
    if (has(/robot/)) return P(has(/tin/) ? 'totem' : 'plinth', 'robot');
    if (has(/film|reel|movie/)) return P('vitrine', 'reel');
    if (has(/sneaker|shoe/)) return P('vitrine', 'sneaker');
    if (has(/soup|can\b/)) return P('plinth', 'can');
    return P('plinth', pick(r, POP_SEEDED));
  }

  /* ---------- keyworded archetypes ---------- */
  if (has(/equestrian/)) {
    const [g] = go('low');
    const s = sub(g); s.scale.setScalar(1.32);
    animal(s, 'horse', m, m, r);
    const rider = seatedFigure(s, { m, m2: m, head: 4, hold: 3 }, r, false); rider.scale.setScalar(0.42); rider.rotation.y = Math.PI / 2; rider.position.set(-0.02, 0.3, 0);
    return root;
  }
  if (has(/mask|knocker/)) {
    const [g, cx] = go(big || art.score >= 80 ? 'tower' : 'totem');
    const k: MaskKind = has(/knocker|lion/) ? 'lion' : has(/tutankhamun/) || (st === 'egyptian' && m === C.gold) ? 'tut' : st === 'egyptian' ? 'mummy' : has(/jade|mosaic/) ? 'jade' : m === C.gold ? 'gold' : has(/stone/) ? 'stone' : pick(r, ['gold', 'stone'] as const);
    if (cx.h > 0.6) { cyl(g, 0.1, 0.13, 0.3, C.dark, 0, 0, 0, 8); mask(sub(g, 0, 0.3, 0), { ...cx, h: 0.8, w: 0.5 }, k); } else mask(g, cx, k);
    return root;
  }
  if (has(/tapestry|carpet|embroider|kimono|\brobe\b|mantle|tunic|quilt|textile|chronicle band/)) {
    const k: TextileKind = has(/carpet/) ? 'carpet' : has(/robe|kimono/) ? 'robe' : has(/tunic/) ? 'tunic' : has(/quilt/) ? 'quilt' : has(/band|bayeux|chronicle|border/) ? 'band' : has(/fragment|textile/) && !has(/tapestry/) ? 'fragment' : 'tapestry';
    const [g, cx] = go(k === 'robe' ? 'tower' : k === 'fragment' ? 'vitrine' : k === 'carpet' ? 'low' : 'wide');
    textile(g, k === 'fragment' ? { ...cx, h: 0.4 } : k === 'carpet' ? { ...cx, h: 0.9 } : cx, k);
    return root;
  }
  if (has(/\bfan\b|headdress/)) { const hd = has(/headdress/); const [g, cx] = go(hd ? 'tower' : 'totem'); if (hd) { cyl(g, 0.09, 0.12, 0.34, C.dark, 0, 0, 0, 8); textile(sub(g, 0, 0.34, 0), { ...cx, h: 0.8 }, 'headdress'); } else textile(g, cx, 'fan'); return root; }
  if (has(/boat|ship model/)) { const [g, cx] = go('vitrine'); boat(g, cx); return root; }
  if (has(/reliquary arm/)) { const [g, cx] = go('tower'); cyl(g, 0.12, 0.14, 0.3, C.dark, 0, 0, 0, 8); reliquaryArm(sub(g, 0, 0.3, 0), { ...cx, h: 0.8 }); return root; }
  if (has(/cross|crucifix/)) { const [g, cx] = go(art.score >= 40 ? 'tower' : 'plinth'); crossPiece(g, { ...cx, h: Math.min(cx.h, 1.0) }, has(/crucifix/)); return root; }
  if (has(/yoke/)) { const [g, cx] = go('plinth'); yoke(g, cx); return root; }
  if (has(/sword|sabre|saber|dagger|knife|\baxe\b|helmet|armou?r/)) {
    const k: WeaponKind = has(/armou?r/) ? 'armour' : has(/helmet/) ? 'helmet' : has(/sabre|saber/) ? 'sabre' : has(/dagger/) ? 'dagger' : has(/knife/) ? 'tumi' : has(/axe/) ? 'axe' : 'sword';
    const [g, cx] = go(k === 'armour' ? 'tower' : k === 'helmet' ? 'totem' : 'vitrine');
    weapon(g, cx, k); return root;
  }
  if (has(/sarcophagus|coffin of|\bcasket|chest\b|\bbox\b|tomb of|reliquary casket|scribe's palette/)) {
    if (has(/sarcophagus|coffin/)) {
      if (st === 'egyptian') { const [g, cx] = go('tower'); casket(g, cx, 'mummy'); }
      else { const [g, cx] = go('low'); casket(g, { ...cx, w: 0.66, h: 0.8 }, 'sarcophagus'); }
    } else if (has(/tomb of/)) { const [g, cx] = go('low'); casket(g, { ...cx, w: 0.66, h: 0.8 }, 'tomb'); }
    else { const [g, cx] = go('vitrine'); casket(g, cx, has(/pen box|palette/) ? 'penbox' : has(/lacquer|sutra|writing/) ? 'lacquer' : has(/chest/) ? 'chest' : 'reliquary'); }
    return root;
  }
  if (has(/\bbust\b/)) {
    const [g, cx] = go(big ? 'plinth' : 'slim');
    const hk = has(/nefertiti|queen/) ? 3 : st === 'egyptian' ? 2 : has(/pericles/) ? 4 : has(/saint/) ? 5 : has(/senator|patrician|poet|philosopher/) ? 10 : pick(r, [9, 9, 10]);
    const acc = hk === 3 ? C.lapis : hk === 10 ? (m.k === 'shiny' ? m : C.leaf) : m === C.gold ? C.gold : m;
    const b = bust(g, { m: has(/nefertiti/) ? M(0xd9a273) : m, m2: has(/reliquary/) ? C.gold : acc, head: hk }, r);
    b.scale.setScalar(Math.min(cx.h, big ? 0.95 : 0.66)); return root;
  }
  if (has(/\bhead\b/) && !has(/jackal|crozier/)) {
    const colossal = has(/colossal/);
    const [g, cx] = go(colossal ? 'low' : big ? 'plinth' : 'slim');
    if (colossal) {
      // helmeted boulder of a head
      const S = 0.62;
      const c = new Clay(), v = (a: number, b: number, d: number): V3 => [a * S, b * S, d * S];
      c.egg(v(0, 0.46, 0), v(0.44, 0.47, 0.42), 0.02).rod(v(-0.16, 0.16, 0.18), v(0.16, 0.16, 0.18), 0.17 * S, 0.17 * S, 0.1);
      for (const k of [-1, 1]) c.ball(v(k * 0.22, 0.33, 0.27), 0.13 * S, 0.06).rod(v(k * 0.08, 0.6, 0.41), v(k * 0.3, 0.57, 0.31), 0.045 * S, 0.035 * S, 0.03).egg(v(k * 0.17, 0.5, 0.38), v(0.075, 0.04, 0.04), 0.008).egg(v(k * 0.075, 0.33, 0.45), v(0.06, 0.05, 0.05), 0.03).egg(v(k * 0.44, 0.42, 0.02), v(0.05, 0.2, 0.12), 0.02);
      c.rod(v(0, 0.52, 0.42), v(0, 0.36, 0.47), 0.045 * S, 0.07 * S, 0.03).rod(v(-0.14, 0.2, 0.36), v(0.14, 0.2, 0.36), 0.045 * S, 0.045 * S, 0.012).rod(v(-0.12, 0.12, 0.35), v(0.12, 0.12, 0.35), 0.045 * S, 0.045 * S, 0.012);
      model(g, c, m, 0.0155);
      const cap = new Clay().egg(v(0, 0.66, -0.02), v(0.47, 0.36, 0.46), 0.01).carve(v(0, 0.3, 0.2), v(0.9, 0.33, 0.9), 0.02);
      for (let i = 0; i < 22; i++) { const a = i / 22 * TAU; cap.ball(v(Math.sin(a) * 0.45, 0.67, -0.02 + Math.cos(a) * 0.44), 0.05 * S, 0.02); }
      model(g, cap, tint(m, 0.09), 0.0155);
    } else {
      const S = Math.min(cx.h, cx.w * 1.9, big ? 0.9 : 0.6);
      const hk = has(/buddha/) ? 6 : st === 'egyptian' ? (has(/princess|queen|goddess/) ? 3 : 2) : has(/goddess|youth/) ? 9 : has(/philosopher|ruler|priest/) ? (st === 'precolumbian' ? 3 : 9) : 9;
      const s = sub(g); s.scale.setScalar(S / 0.62);
      lathe(s, [0, 0, 0.13, 0, 0.13, 0.03, 0.1, 0.05, 0.085, 0.09, 0, 0.09], tint(m, -0.3));
      const hr = 0.18, hy = 0.36, f: Fig = { m, m2: m, head: hk, robe: has(/goddess|princess|queen|woman/), beard: has(/philosopher|zeus|poseidon/) };
      headOf(s, m, 0, hy, 0, hr, f, 1.3, hk === 9 ? hairFor(f) : 'none');
      if (hk === 6) for (const k of [-1, 1]) limb(s, [k * hr * 0.92, hy, 0], [k * hr * 0.9, hy - hr * 0.8, 0], hr * 0.15, hr * 0.19, m);
      if (hk !== 9) headGear(s, hk, { m, m2: hk === 3 && st === 'precolumbian' ? tint(m, -0.15) : m }, hy, hr);
    }
    return root;
  }
  // round things
  if (has(/rosetta/)) { const [g, cx] = go('tower'); box(g, 0.4, 0.2, 0.3, C.dark); slab(sub(g, 0, 0.2, 0), { ...cx, h: 0.9 }, 'rosetta'); return root; }
  if (has(/sun stone/)) { const [g, cx] = go('low'); discPiece(g, { ...cx, w: 0.78, h: 0.78 }, 'sun'); return root; }
  if (has(/\bdisc\b|mirror|astrolabe|\bdish\b|\bplate\b|medal|tondo|shield/) && !has(/discus/)) {
    const k: DiscKind = has(/astrolabe/) ? 'astrolabe' : has(/burial disc|jade/) ? 'bi' : has(/sun disc|medal/) ? 'gold' : has(/dish|plate/) ? 'plate' : has(/tondo|mirror case/) ? 'tondo' : has(/shield/) ? 'shield' : 'mirror';
    const [g, cx] = go(k === 'tondo' && !has(/case/) ? 'plinth' : 'totem');
    discPiece(g, k === 'tondo' && !has(/case/) ? { ...cx, w: 0.56, h: 0.56 } : cx, k); return root;
  }
  // slabs, reliefs, architecture
  if (has(/stained glass|lancet|mosaic|mihrab|\btile|spandrel|screen|jali|window|minbar|\bdoor\b|choir stall|misericord|pulpit|panel|footboard|lintel|frieze|pediment|tympanum|altarpiece|diptych|capital|stel[ae]\b|relief|plaque|tablet|palette|inlay|badge of/) && !has(/ornament|serpent/)) {
    const k: SlabKind = has(/stained glass|lancet/) ? 'stained' : has(/mosaic|mihrab/) ? 'mosaic' : has(/\btile|spandrel/) ? 'tile' : has(/screen|jali|window/) ? 'screen'
      : has(/lintel/) ? 'lintel' : has(/frieze|pediment/) ? 'frieze' : has(/tympanum/) ? 'tympanum' : has(/altarpiece|pulpit/) ? 'altar' : has(/diptych/) ? 'diptych' : has(/capital/) ? 'capital'
        : has(/minbar|door|choir stall|misericord|panel|footboard/) ? 'panel' : has(/stel[ae]\b|palette/) ? 'stele' : 'relief';
    const tiny = has(/plaque|badge|inlay|belt/) || (k === 'diptych');
    const stand: Stand = tiny ? 'totem' : k === 'capital' ? 'plinth' : k === 'stele' || k === 'stained' ? (art.type === 'Object' && rar >= 2 ? 'tower' : 'plinth') : big ? 'low' : 'wide';
    const [g, cx] = go(stand);
    const cx2 = stand === 'tower' ? { ...cx, h: 1.05 } : stand === 'low' ? { ...cx, h: 1.0, w: 0.7 } : stand === 'wide' ? { ...cx, h: 0.78 } : cx;
    slab(g, cx2, k); return root;
  }
  // animals as the subject
  const ak = animalOf(n);
  const vk0 = /\b(jar|vase|bowl|vessel|lamp|cup|dish|ewer|pectoral|ornament|pendant)\b/.test(n) && !has(/form of|animal form|bird form/);
  if (ak && !vk0 && !has(/netsuke|whistle|were-|warrior|hunting/)) {
    const [g, cx] = go(small ? (rar >= 2 ? 'totem' : 'slim') : big ? 'low' : ak === 'serpent' ? 'vitrine' : ak === 'cat' || ak === 'bird' ? 'plinth' : 'wide');
    const span = Math.min(cx.w, small ? 0.34 : 0.7);
    const s = sub(g);
    if (ak === 'serpent') { const o = serpent(s, m, m2 === m ? C.red : C.red, r, has(/mosaic|double|turquoise/)); o.scale.setScalar(span / 0.82); }
    else if (ak === 'bird') { const o = bird(s, m, m2, r, has(/eagle|falcon|owl/)); o.scale.setScalar(span / 0.42); }
    else { const o = animal(s, ak, m, ak === 'lion' ? tint(m, -0.18) : ak === 'sphinx' ? (m.k === 'matte' && rar >= 3 ? C.lapis : tint(m, -0.12)) : tint(m, -0.15), r, has(/crouching|recumbent|sleeping|couchant/)); o.scale.setScalar(span / 0.74); }
    return root;
  }
  // vessels
  const vk = vesselKindOf(n, art, r);
  if (vk) {
    const four = has(/set of four/);
    const tall = art.score >= 60 && !['bowl', 'cup', 'oillamp', 'tripod', 'kettle', 'tankard'].includes(vk);
    const [g, cx] = go(four ? 'vitrine' : tall ? 'tower' : 'totem');
    if (four) { for (let i = 0; i < 4; i++) vessel(sub(g, (i - 1.5) * 0.165, 0, 0), { ...cx, n: i % 2 ? n + ' jackal' : n.replace('jackal', ''), w: 0.15, h: 0.36 }, 'canopic'); }
    else if (tall) { cyl(g, 0.13, 0.16, 0.36, M(PLINTH_BODY[st]), 0, 0, 0, 8); cyl(g, 0.17, 0.17, 0.02, rar >= 4 ? C.gold : M(TRIM[rar]), 0, 0.36, 0, 8); vessel(sub(g, 0, 0.38, 0), { ...cx, w: 0.42, h: 0.74 }, vk); }
    else vessel(g, cx, vk);
    return root;
  }
  // small treasures
  if (has(/coin|hoard|denarii|scarab|amulet|bead|necklace|jewel|\bring\b|pectoral|brooch|ornament|pendant|wreath|netsuke|chess|spoon|whorl|shabti|crozier|whistle|rasp|badge|guard/)) {
    const k: TrinketKind = has(/hoard|coin|denarii/) ? 'coins' : has(/pectoral/) ? 'pectoral' : has(/scarab|amulet/) ? 'scarab' : has(/\bring\b/) ? 'ring' : has(/necklace|bead/) ? 'necklace'
      : has(/wreath/) ? 'wreath' : has(/netsuke/) ? 'netsuke' : has(/chess/) ? 'chess' : has(/spoon/) ? 'spoon' : has(/whorl/) ? 'whorl' : has(/shabti/) ? 'shabti' : has(/crozier/) ? 'crozier'
        : has(/whistle/) ? 'whistle' : has(/rasp|guard/) ? 'tool' : 'gemstone';
    const [g, cx] = go('totem'); trinket(g, cx, k); return root;
  }

  /* ---------- figures ---------- */
  if (art.type === 'Sculpture' || has(/statue|figure|figurine|statuette|terracotta votive/)) {
    if (st === 'modernism' || st === 'contemporary') {
      if (has(/thinker/)) { const [g] = go('low'); const f = seatedFigure(g, { m, m2: tint(m, -0.2), arms: 1, lean: 0.4, head: 9 }, r, false); f.scale.setScalar(1.25); return root; }
      if (!has(/figure|nude|head|dancer/)) { const [g, cx] = go(big ? 'low' : 'plinth'); abstractForm(g, cx, pick(r, ABSTRACT_SEEDED)); return root; }
    }
    if (has(/piet/)) {
      const [g] = go('low');
      const f = seatedFigure(g, { m, m2: m, robe: true, head: 5 }, r, false); f.scale.setScalar(1.25);
      frustum(g, 0.6, 0.46, 0.5, 0.5, m, 0, 0, 0.02);
      const body = recliningFigure(g, { m, m2: m, head: 9 }, true); body.scale.setScalar(0.74); body.position.set(-0.02, 0.5, 0.2);
      return root;
    }
    if (has(/laoco|group|couple|apollo and daphne|pediment|and his sons/)) {
      const [g] = go('low');
      const hs = has(/couple|apollo/) ? [1.2, 1.12] : [1.0, 1.35, 0.95];
      hs.forEach((hh, i) => {
        const f = standingFigure(g, { m, m2: m, arms: pick(r, [1, 2, 4]), head: 9, stride: 0.5, robe: has(/couple/) && i === 1, lean: (i - (hs.length - 1) / 2) * 0.12 }, r);
        f.scale.setScalar(hh); f.position.set((i - (hs.length - 1) / 2) * 0.24, 0, i % 2 ? 0.02 : -0.02);
      });
      if (has(/laoco/)) { let p0: V3 = [-0.34, 0.5, 0.1]; for (const p1 of [[-0.1, 0.72, 0.14], [0.12, 0.56, 0.12], [0.34, 0.8, 0.06]] as V3[]) { limb(g, p0, p1, 0.035, 0.035, tint(m, -0.1), 5); p0 = p1; } }
      if (has(/daphne/)) for (let i = 0; i < 6; i++) box(g, 0.1, 0.03, 0.05, C.leaf, 0.12 + rr(r, -0.12, 0.2), 1.0 + i * 0.07, rr(r, -0.1, 0.1)).rotation.z = rr(r, -1, 1);
      return root;
    }
    if (has(/reclining|dying|barberini|ecstasy|river god|sleeping/)) {
      const [g] = go(big ? 'low' : 'wide');
      box(g, 0.66, 0.06, 0.34, tint(m, -0.12));
      const f = recliningFigure(g, { m, m2: m, head: has(/ecstasy/) ? 5 : 9 }, has(/dying/)); f.scale.setScalar(0.66); f.position.set(0.03, 0.06, 0);
      if (has(/ecstasy/)) { for (let i = 0; i < 7; i++) limb(g, [-0.1 + i * 0.06, 1.0, -0.2], [-0.16 + i * 0.07, 0.5, -0.2], 0.01, 0.006, C.gold, 3); const a = standingFigure(g, { m, m2: m, wings: true, arms: 1, robe: true, head: 9 }, r); a.scale.setScalar(0.62); a.position.set(-0.22, 0.12, -0.08); }
      return root;
    }
    if (has(/seated|enthroned|scribe|boxer at rest|thinker|hatshepsut|khafre|maitreya|meditat|buddha|were-|crouching|wooden altar figure/)) {
      const [g, cx] = go(figStand());
      const H = small ? Math.min(cx.h, 0.42) : big ? 1.2 : 0.74;
      const f = figOpts(n, art, m, m2, r);
      if (has(/buddha|bodhisattva|maitreya|meditat|scribe|were-/)) {
        if (has(/scribe/)) { f.hold = 5; f.head = st === 'egyptian' ? 9 : f.head; f.m2 = tint(m, -0.3); }
        const dais = cyl(g, H * 0.36, H * 0.4, H * 0.1, tint(m, -0.15), 0, 0, 0, 10); dais.scale.z *= 0.8;
        const fig = lotusFigure(g, f, has(/gilt|bodhisattva|maitreya/)); fig.scale.setScalar(H); fig.position.y = H * 0.1;
      } else { const fig = seatedFigure(g, { ...f, m2: tint(m, -0.12), arms: 0, hold: has(/enthroned|khafre|hatshepsut|pharaoh/) ? 0 : f.hold }, r, !has(/boxer/)); fig.scale.setScalar(H * 1.05); }
      return root;
    }
    {
      const [g, cx] = go(figStand());
      const H = figH(cx);
      const f = figOpts(n, art, m, m2, r);
      if (has(/torso/)) {
        // a broken torso on a mounting rod
        const S = H * 0.95, t = sub(g, 0, S * 0.3, 0); t.scale.setScalar(S / 0.6); t.rotation.z = 0.08; t.rotation.y = -0.2;
        box(g, 0.26, 0.05, 0.22, C.dark); cyl(g, 0.014, 0.014, S * 0.36, C.dark, 0, 0.05, 0, 5);
        const c = new Clay();
        trunk(c, q => [q[0], q[1] + 0.06, q[2]], 0, 0.32, 1.14);
        for (const k of [-1, 1]) { c.rod([k * 0.06, 0.04, 0], [k * 0.08, -0.1 - (k > 0 ? 0.05 : 0), 0.02], 0.075, 0.064, 0.03).rod([k * 0.16, 0.345, 0], [k * 0.2, 0.26 + (k > 0 ? 0.04 : 0), 0], 0.05, 0.042, 0.03).ball([k * 0.05, 0.03, -0.045], 0.064, 0.03); }
        model(t, c, m, 0.0205);
      } else {
        const fig = standingFigure(g, f, r); fig.scale.setScalar(H);
        if (has(/caryatid/)) { cyl(g, H * 0.1, H * 0.085, H * 0.06, m, 0, H * 0.99, 0, 8); box(g, H * 0.26, H * 0.045, H * 0.24, tint(m, 0.1), 0, H * 1.05); }
      }
      return root;
    }
  }

  /* ---------- object fallbacks by style ---------- */
  if (st === 'modernism' || st === 'contemporary') { const [g, cx] = go('plinth'); abstractForm(g, cx, pick(r, ABSTRACT_SEEDED)); return root; }
  const roll = r();
  if (roll < 0.45) { const [g, cx] = go('totem'); vessel(g, cx, pick(r, ['jar', 'baluster', 'bowl', 'urn', 'goblet'] as const)); }
  else if (roll < 0.75) { const [g, cx] = go('totem'); trinket(g, cx, pick(r, ['gemstone', 'necklace', 'ring', 'coins'] as const)); }
  else { const [g, cx] = go('vitrine'); casket(g, cx, pick(r, ['reliquary', 'lacquer', 'chest'] as const)); }
  return root;
}

/** Sculpture / Object / Manuscript, including its display furniture. */
export function buildFloorArt(art: Artifact): THREE.Group {
  return instantiate(cached('floor:' + art.id, () => buildFloorRaw(art)));
}

/** The piece on its own, without plinth or case: standing at y = 0 and centred on the origin.
 *  Used when pieces are placed into separate display stands. */
export function buildArtObject(art: Artifact): THREE.Group {
  return instantiate(cached('bare:' + art.id, () => {
    openSlots = [];
    const root = buildFloorInner(art);
    for (const sl of openSlots) fitSlot(root, sl);
    const slots = openSlots;
    openSlots = [];
    root.updateMatrixWorld(true);
    const out = new THREE.Group();
    for (const sl of slots) if (sl.g.children.length) out.attach(sl.g);
    const body = out.children.length ? out : root;
    body.updateMatrixWorld(true);
    _fit.setFromObject(body, true);
    const wrap = new THREE.Group();
    if (!_fit.isEmpty()) body.position.set(-(_fit.min.x + _fit.max.x) / 2, -_fit.min.y, -(_fit.min.z + _fit.max.z) / 2);
    wrap.add(body);
    return wrap;
  }));
}

/* ============================================================
   WALL ART — framed paintings
   ============================================================ */
const texCache = new Map<string, THREE.Material>();
let planeGeo: THREE.BufferGeometry | null = null;
function paintingMaterial(art: Artifact): { mat: THREE.Material; aspect: number } {
  const canvas = paintingCanvas(art, 128);
  let mat = texCache.get(art.id);
  if (!mat) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
    tex.anisotropy = 4;
    mat = new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.28 });
    texCache.set(art.id, mat);
  }
  return { mat, aspect: canvas.width / canvas.height };
}
/** Framed painting. Origin = centre of the picture, back on the wall plane z = 0, facing +Z. */
export function buildWallArt(art: Artifact): THREE.Group {
  const { mat, aspect } = paintingMaterial(art);
  const rar = rarityOf(art.score);
  // physical size grows a little with rarity; always inside 0.86 x 1.3 x 0.08, ornaments included
  const fw = [0.028, 0.034, 0.04, 0.048, 0.054, 0.06][rar];
  const extra = rar >= 4 ? fw * 0.62 : rar === 3 ? 0.006 : 0;
  const long = [0.48, 0.54, 0.6, 0.66, 0.72, 0.78][rar];
  let w = aspect >= 1 ? long : long * aspect, h = aspect >= 1 ? long / aspect : long;
  const k = Math.min(1, (0.85 - fw * 2 - extra * 2) / w, (1.28 - fw * 2 - extra * 2 - (rar === 5 ? 0.07 : 0)) / h);
  w *= k; h *= k;
  const modern = art.style === 'modernism' || art.style === 'contemporary' || art.style === 'popculture';
  const parts = cached(`frame:${rar}:${modern ? 1 : 0}:${q(w)}:${q(h)}`, () => {
    const g = new THREE.Group();
    const wood = modern ? [C.dark, C.black, C.white, C.white, C.gold, C.gold][rar] : [M(0x4a3626), M(0x7a5433), M(0x5a3a24), C.gold, C.gold, C.gold][rar];
    const depth = [0.03, 0.034, 0.038, 0.046, 0.054, 0.06][rar];
    const W = w + fw * 2, H = h + fw * 2;
    box(g, W - 0.004, H - 0.004, 0.014, M(0x2a221c), 0, -H / 2 + 0.002, 0.007);
    for (const s of [-1, 1]) {
      box(g, W, fw, depth, wood, 0, s * (h / 2 + fw / 2) - fw / 2, depth / 2);
      box(g, fw, h, depth, wood, s * (w / 2 + fw / 2), -h / 2, depth / 2);
    }
    if (rar >= 2) { // inner fillet
      const fil = rar === 2 || (modern && rar === 3) ? C.gold : tint(C.gold, -0.22), t = 0.012;
      for (const s of [-1, 1]) { box(g, w + t * 2, t, depth * 0.7, fil, 0, s * (h / 2 + t / 2) - t / 2, depth * 0.35); box(g, t, h, depth * 0.7, fil, s * (w / 2 + t / 2), -h / 2, depth * 0.35); }
    }
    if (rar >= 3 && !modern) { // raised outer bead
      const t = 0.014, lt = tint(C.gold, 0.25);
      for (const s of [-1, 1]) { box(g, W + 0.008, t, depth + 0.006, lt, 0, s * (H / 2 - t / 2) - t / 2, (depth + 0.006) / 2); box(g, t, H, depth + 0.006, lt, s * (W / 2 - t / 2), -H / 2, (depth + 0.006) / 2); }
    }
    if (rar >= 4) { // corner bosses, then cartouches for the icons
      const lt = tint(C.gold, 0.25), cs = fw * 1.5;
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const o = box(g, cs, cs, depth + 0.008, modern ? C.gold : lt, 0, 0, 0); o.position.set(sx * (W / 2 - fw / 2), sy * (H / 2 - fw / 2), (depth + 0.008) / 2); if (!modern) o.rotation.z = Math.PI / 4; }
      if (rar === 5) {
        for (const s of [-1, 1]) { ball(g, fw * 0.7, lt, 0, s * (H / 2 - fw / 2), depth * 0.7, 0.8, 0.4, 0); ball(g, fw * 0.7, lt, s * (W / 2 - fw / 2), 0, depth * 0.7, 1.2, 0.4, 0); }
        gem(g, fw * 0.4, C.red, 0, H / 2 - fw / 2, depth + 0.004).scale.z = 0.008;
        box(g, Math.min(0.2, w * 0.5), 0.035, 0.012, lt, 0, -H / 2 - 0.045, 0.006); // name plate
      }
    }
    return g;
  });
  const g = instantiate(parts);
  planeGeo ??= new THREE.PlaneGeometry(1, 1);
  const pic = new THREE.Mesh(planeGeo, mat);
  pic.scale.set(w, h, 1); pic.position.z = 0.016;
  g.add(pic);
  return g;
}

/* ============================================================
   DECOR
   ============================================================ */
const BRASS = C.brass, MARBLE = C.marble;
function leafBlade(p: O, len: number, wid: number, m: Mat, x: number, y: number, z: number, yaw: number, pitch: number): THREE.Mesh {
  const holder = sub(p, x, y, z, yaw);
  const o = ball(holder, 1, m, 0, 0, 0, 1, 1, 0);
  o.scale.set(len / 2, 0.012, wid / 2); o.position.set(Math.cos(pitch) * len / 2, Math.sin(pitch) * len / 2, 0); o.rotation.z = pitch;
  return o;
}
function awning(g: O, w: number, d: number, y: number, a: Mat, b: Mat) {
  const s = sub(g, 0, y, 0); s.rotation.x = 0.14;
  const n = 6;
  for (let i = 0; i < n; i++) { box(s, w / n, 0.03, d, i % 2 ? a : b, (-0.5 + (i + 0.5) / n) * w, 0, 0); box(s, w / n, 0.07, 0.02, i % 2 ? a : b, (-0.5 + (i + 0.5) / n) * w, -0.06, d / 2); }
}
const DECOR_BUILDERS: Record<string, (g: THREE.Group) => void> = {
  donation_box(g) {
    box(g, 0.3, 0.04, 0.3, C.woodDk); box(g, 0.24, 0.5, 0.24, C.wood, 0, 0.04); box(g, 0.28, 0.03, 0.28, C.woodDk, 0, 0.54);
    box(g, 0.14, 0.09, 0.012, C.white, 0, 0.34, 0.121); gem(g, 0.026, C.red, 0, 0.385, 0.13).scale.z = 0.008;
    glassCase(g, 0.24, 0.24, 0.24, 0.57, C.woodDk);
    for (let i = 0; i < 9; i++) { const o = cyl(g, 0.026, 0.026, 0.008, i % 3 ? C.gold : C.silver, ((i * 37) % 11 - 5) * 0.014, 0.572 + (i % 4) * 0.008, ((i * 53) % 9 - 4) * 0.014, 7); o.rotation.x = (i % 3) * 0.25; }
    box(g, 0.1, 0.012, 0.02, C.ink, 0, 0.805, 0);
  },
  plant_small(g) {
    cyl(g, 0.13, 0.09, 0.17, C.pot, 0, 0, 0, 8); cyl(g, 0.14, 0.135, 0.03, tint(C.pot, -0.12), 0, 0.15, 0, 8); cyl(g, 0.115, 0.115, 0.01, M(0x4a3626), 0, 0.172, 0, 8);
    const greens = [C.leaf, C.leafLt, C.leafDk];
    for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU + (i % 2) * 0.2; leafBlade(g, 0.26 + (i % 3) * 0.04, 0.09, greens[i % 3], 0, 0.18, 0, a, 0.5 + (i % 3) * 0.3); }
    leafBlade(g, 0.3, 0.08, C.leafLt, 0, 0.18, 0, 0.4, 1.4);
  },
  bench(g) {
    for (const k of [-1, 1]) { box(g, 0.05, 0.2, 0.26, C.dark, k * 0.31, 0); box(g, 0.09, 0.02, 0.3, C.dark, k * 0.31, 0); }
    box(g, 0.62, 0.03, 0.04, C.dark, 0, 0.1);
    box(g, 0.82, 0.045, 0.32, C.woodLt, 0, 0.2);
    for (let i = 0; i < 2; i++) box(g, 0.39, 0.035, 0.28, M(0x6a7f96), (i - 0.5) * 0.4, 0.245);
  },
  stanchion(g) {
    for (const k of [-1, 1]) { cyl(g, 0.07, 0.09, 0.025, BRASS, k * 0.3, 0, 0, 10); cyl(g, 0.016, 0.02, 0.5, BRASS, k * 0.3, 0.025, 0, 6); ball(g, 0.036, BRASS, k * 0.3, 0.54, 0); cyl(g, 0.03, 0.03, 0.02, tint(BRASS, -0.2), k * 0.3, 0.44, 0, 6); }
    let p0: V3 = [-0.3, 0.46, 0];
    for (let i = 1; i <= 6; i++) { const t = i / 6, p1: V3 = [-0.3 + t * 0.6, 0.46 - Math.sin(t * Math.PI) * 0.14, 0]; limb(g, p0, p1, 0.017, 0.017, M(0xb5283a), 5); p0 = p1; }
  },
  info_stand(g) {
    cyl(g, 0.13, 0.15, 0.025, C.dark, 0, 0, 0, 10); cyl(g, 0.02, 0.02, 0.5, C.dark, 0, 0.025, 0, 6);
    const s = sub(g, 0, 0.52, 0); s.rotation.x = 0.95;
    box(s, 0.44, 0.03, 0.34, C.dark, 0, -0.015, 0);
    box(s, 0.4, 0.012, 0.3, C.white, 0, 0.015, 0);
    box(s, 0.36, 0.008, 0.05, M(0x2f6fc0), 0, 0.027, -0.11);
    box(s, 0.13, 0.008, 0.13, M(0xe8a23a), -0.115, 0.027, 0.03);
    for (let i = 0; i < 4; i++) box(s, i === 3 ? 0.12 : 0.2, 0.006, 0.014, C.ink, 0.07 - (i === 3 ? 0.04 : 0), 0.027, -0.03 + i * 0.035);
  },
  floor_lamp(g) {
    cyl(g, 0.11, 0.14, 0.03, BRASS, 0, 0, 0, 10); cyl(g, 0.014, 0.018, 0.96, BRASS, 0, 0.03, 0, 6);
    cyl(g, 0.1, 0.17, 0.22, M(0xffe9b0, 'glow'), 0, 0.96, 0, 10);
    cyl(g, 0.103, 0.105, 0.015, BRASS, 0, 1.175, 0, 10); cyl(g, 0.173, 0.175, 0.015, BRASS, 0, 0.955, 0, 10);
    ball(g, 0.05, M(0xfff6d8, 'glow'), 0, 0.99, 0); ball(g, 0.02, BRASS, 0, 1.2, 0);
  },
  plant_tall(g) {
    cyl(g, 0.15, 0.11, 0.24, C.white, 0, 0, 0, 8); cyl(g, 0.155, 0.155, 0.03, M(0xdcd8cf), 0, 0.22, 0, 8); cyl(g, 0.13, 0.13, 0.01, M(0x4a3626), 0, 0.245, 0, 8);
    limb(g, [0, 0.24, 0], [0.03, 0.75, 0.01], 0.022, 0.016, M(0x6a4a30), 5); limb(g, [0.03, 0.75, 0.01], [-0.02, 1.05, 0], 0.016, 0.01, M(0x6a4a30), 5);
    const greens = [C.leafDk, C.leaf, M(0x2f6a3c)];
    for (let i = 0; i < 12; i++) { const a = i * 2.4, y = 0.48 + i * 0.055; leafBlade(g, 0.26 - i * 0.004, 0.16, greens[i % 3], 0.02, y, 0, a, 0.15 + (i % 3) * 0.2); }
    leafBlade(g, 0.2, 0.13, C.leaf, -0.02, 1.05, 0, 0.5, 1.2); leafBlade(g, 0.2, 0.13, C.leafDk, -0.02, 1.05, 0, 3.4, 1.0);
  },
  palm(g) {
    cyl(g, 0.19, 0.15, 0.26, M(0xc9a26a), 0, 0, 0, 10);
    for (let i = 0; i < 3; i++) cyl(g, 0.195 - i * 0.012, 0.195 - i * 0.012, 0.02, M(0xa8824e), 0, 0.05 + i * 0.08, 0, 10);
    cyl(g, 0.165, 0.165, 0.01, M(0x4a3626), 0, 0.262, 0, 10);
    let p0: V3 = [0, 0.26, 0];
    for (let i = 1; i <= 5; i++) { const p1: V3 = [Math.sin(i * 0.5) * 0.03, 0.26 + i * 0.17, 0]; limb(g, p0, p1, 0.05 - i * 0.004, 0.042 - i * 0.004, i % 2 ? M(0x8a6a44) : M(0x7a5c3a), 6); p0 = p1; }
    const greens = [C.leaf, C.leafDk, C.leafLt];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU, fr = sub(g, p0[0], p0[1], p0[2], a);
      // an arching frond in three drooping sections
      let x = 0, y = 0, pitch = 0.95 - (i % 3) * 0.2;
      for (let k = 0; k < 3; k++) {
        const len = 0.17 - k * 0.02;
        const o = box(fr, len, 0.012, 0.1 - k * 0.025, greens[(i + k) % 3], 0, 0, 0);
        o.position.set(x + Math.cos(pitch) * len / 2, y + Math.sin(pitch) * len / 2, 0); o.rotation.z = pitch;
        x += Math.cos(pitch) * len; y += Math.sin(pitch) * len; pitch -= 0.75;
      }
    }
    ball(g, 0.045, M(0x8a6a44), p0[0], p0[1], p0[2]);
  },
  gift_stand(g) {
    box(g, 0.74, 0.04, 0.4, C.dark); box(g, 0.7, 0.4, 0.36, M(0x2aa89a), 0, 0.04); box(g, 0.76, 0.035, 0.42, C.white, 0, 0.44);
    for (let i = 0; i < 5; i++) box(g, 0.012, 0.36, 0.01, M(0x1f8a7e), -0.28 + i * 0.14, 0.06, 0.181);
    box(g, 0.3, 0.14, 0.012, C.white, 0, 0.2, 0.184); gem(g, 0.04, C.red, 0, 0.27, 0.19).scale.z = 0.01;
    // postcard spinner
    cyl(g, 0.012, 0.012, 0.46, C.dark, -0.22, 0.475, 0.02, 5);
    const cards = [C.red, C.yellow, C.blue, C.pink, C.orange, C.green];
    for (let t = 0; t < 2; t++) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + t * 0.5; const o = box(g, 0.085, 0.11, 0.008, cards[(i + t * 2) % 6], -0.22 + Math.cos(a) * 0.075, 0.56 + t * 0.17, 0.02 + Math.sin(a) * 0.075); o.rotation.y = -a + Math.PI / 2; }
    ball(g, 0.025, C.gold, -0.22, 0.95, 0.02);
    // souvenirs
    for (let i = 0; i < 3; i++) { cyl(g, 0.03, 0.026, 0.06, [C.white, C.yellow, C.pink][i], 0.04 + i * 0.075, 0.475, 0.1, 8); }
    const mini = standingFigure(g, { m: C.marble, m2: C.marble, arms: 3, head: 1 }, mulberry32(7)); mini.scale.setScalar(0.2); mini.position.set(0.28, 0.475, -0.06);
    box(g, 0.1, 0.03, 0.1, C.gold, 0.28, 0.475, -0.06);
    for (let i = 0; i < 2; i++) box(g, 0.1, 0.02 + i * 0.02, 0.13, [C.blue, C.red][i], 0.06 + i * 0.01, 0.475 + i * 0.02, -0.08).rotation.y = i * 0.3;
    for (const k of [-1, 1]) cyl(g, 0.012, 0.012, 0.74, C.white, k * 0.36, 0.475, -0.18, 5);
    awning(g, 0.8, 0.44, 1.2, M(0xe8443a), C.white);
  },
  globe(g) {
    cyl(g, 0.16, 0.18, 0.03, C.woodDk, 0, 0, 0, 10);
    lathe(g, [0, 0, .1, 0, .06, .06, .03, .12, .05, .2, .025, .26, .03, .4, .08, .44, 0, .44], C.wood, 0, 0.03);
    const tilt = sub(g, 0, 0.72, 0); tilt.rotation.z = 0.41;
    ball(tilt, 0.21, M(0x3f86c8, 'shiny'), 0, 0, 0, 1, 1, 2);
    const land = [M(0x6aa85a), M(0x8ab860), M(0xc8b06a)];
    const spots: V3[] = [[0.6, 0.5, 0.6], [0.2, -0.3, 0.92], [-0.7, 0.4, 0.55], [-0.4, -0.6, 0.65], [0.85, -0.1, -0.4], [0.1, 0.75, -0.6], [-0.6, 0.1, -0.75], [0.5, -0.7, 0.3], [-0.1, 0.3, 0.95]];
    spots.forEach((s, i) => { const o = ball(tilt, 0.07 + (i % 3) * 0.02, land[i % 3], s[0] * 0.185, s[1] * 0.185, s[2] * 0.185, 1, 1, 0); o.scale.multiplyScalar(1); o.lookAt(0, 0, 0); o.scale.z = 0.045; });
    torus(tilt, 0.235, 0.012, BRASS, 0, 0, 0, TAU, 20, 4);
    cyl(tilt, 0.012, 0.012, 0.5, BRASS, 0, -0.25, 0, 5); ball(tilt, 0.02, BRASS, 0, 0.25, 0);
    const hz = torus(g, 0.25, 0.014, C.wood, 0, 0.72, 0, TAU, 20, 4); hz.rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; limb(g, [Math.cos(a) * 0.05, 0.47, Math.sin(a) * 0.05], [Math.cos(a) * 0.25, 0.72, Math.sin(a) * 0.25], 0.014, 0.012, C.wood, 5); }
  },
  sofa(g) {
    const v = M(0x8a2a4a), v2 = M(0xa23a5c), v3 = M(0x74203c);
    for (const kx of [-1, 1]) for (const kz of [-1, 1]) cyl(g, 0.02, 0.014, 0.06, C.gold, kx * 0.36, 0, kz * 0.16, 6);
    box(g, 0.82, 0.12, 0.42, v3, 0, 0.06);
    for (let i = 0; i < 2; i++) box(g, 0.32, 0.07, 0.32, v2, (i - 0.5) * 0.33, 0.18, 0.03);
    const back = box(g, 0.82, 0.34, 0.1, v, 0, 0.16, -0.17); back.rotation.x = -0.1;
    for (let i = 0; i < 2; i++) { const cu = box(g, 0.3, 0.22, 0.07, v2, (i - 0.5) * 0.33, 0.25, -0.1); cu.rotation.x = -0.18; }
    for (const k of [-1, 1]) { box(g, 0.09, 0.2, 0.42, v, k * 0.365, 0.16); const roll = cyl(g, 0.055, 0.055, 0.42, v2, 0, 0, 0, 8); roll.rotation.x = Math.PI / 2; roll.position.set(k * 0.365, 0.37, 0); }
    for (let i = 0; i < 3; i++) ball(g, 0.012, C.gold, -0.24 + i * 0.24, 0.4, -0.125);
  },
  column(g) {
    box(g, 0.46, 0.08, 0.46, MARBLE); cyl(g, 0.2, 0.22, 0.05, M(0xe4dfd4), 0, 0.08, 0, 12); cyl(g, 0.175, 0.2, 0.04, MARBLE, 0, 0.13, 0, 12);
    cyl(g, 0.14, 0.165, 1.58, MARBLE, 0, 0.17, 0, 12);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + TAU / 24; limb(g, [Math.cos(a) * 0.164, 0.2, Math.sin(a) * 0.164], [Math.cos(a) * 0.14, 1.72, Math.sin(a) * 0.14], 0.012, 0.01, M(0xd9d3c6), 3); }
    cyl(g, 0.16, 0.14, 0.03, M(0xe4dfd4), 0, 1.75, 0, 12);
    frustum(g, 0.3, 0.12, 0.3, 1.4, MARBLE, 0, 1.78);
    for (const kx of [-1, 1]) for (const kz of [-1, 1]) { const o = cyl(g, 0.055, 0.055, 0.05, M(0xe4dfd4), 0, 0, 0, 8); o.rotation.x = Math.PI / 2; o.position.set(kx * 0.2, 1.87, kz * 0.2); }
    box(g, 0.46, 0.08, 0.46, MARBLE, 0, 1.92);
  },
  cafe_cart(g) {
    const body = M(0x2f7a6a), cream = C.cream;
    for (const k of [-1, 1]) { const wh = cyl(g, 0.15, 0.15, 0.03, C.dark, 0, 0, 0, 12); wh.rotation.z = Math.PI / 2; wh.position.set(k * 0.37, 0.15, -0.05); const hub = cyl(g, 0.05, 0.05, 0.04, BRASS, 0, 0, 0, 8); hub.rotation.z = Math.PI / 2; hub.position.set(k * 0.375, 0.15, -0.05); }
    box(g, 0.05, 0.14, 0.05, C.dark, 0, 0, 0.16);
    box(g, 0.68, 0.36, 0.4, body, 0, 0.14); box(g, 0.72, 0.03, 0.44, C.woodLt, 0, 0.5);
    box(g, 0.5, 0.2, 0.012, cream, 0, 0.22, 0.201); disc(g, 0.07, 0.014, M(0x6a3a22), 0, 0.32, 0.203, 10); disc(g, 0.045, 0.018, cream, 0, 0.32, 0.203, 8);
    // espresso machine, cups, cake dome
    box(g, 0.26, 0.2, 0.2, C.silver, -0.18, 0.53, -0.06); box(g, 0.28, 0.03, 0.22, M(0xd4382a, 'shiny'), -0.18, 0.73, -0.06);
    for (const k of [-1, 1]) { cyl(g, 0.02, 0.02, 0.05, C.ink, -0.18 + k * 0.06, 0.58, 0.06, 6); cyl(g, 0.022, 0.018, 0.035, C.white, -0.18 + k * 0.06, 0.53, 0.06, 6); }
    for (let i = 0; i < 3; i++) cyl(g, 0.026, 0.022, 0.03, C.white, 0.04, 0.53 + i * 0.028, -0.1, 7);
    cyl(g, 0.09, 0.09, 0.012, C.white, 0.2, 0.53, 0.0, 10); ball(g, 0.05, M(0xe8a0b8), 0.2, 0.57, 0.0, 0.7); ball(g, 0.085, M(0xdff0f4, 'glass'), 0.2, 0.555, 0.0, 0.9);
    for (const kx of [-1, 1]) for (const kz of [-1, 1]) cyl(g, 0.012, 0.012, 0.72, BRASS, kx * 0.33, 0.53, kz * 0.19, 5);
    awning(g, 0.8, 0.5, 1.27, M(0x2f7a6a), cream);
    limb(g, [-0.34, 0.4, 0.2], [-0.34, 0.46, 0.32], 0.012, 0.012, BRASS, 4);
  },
  fountain(g) {
    const w = M(0x7fd0ee, 'shiny'), spray = M(0xe6f8ff, 'glow');
    lathe(g, [0, 0, .37, 0, .4, .03, .41, .2, .42, .26, .36, .26, .34, .15, 0, .15], MARBLE, 0, 0, 0, 10);
    cyl(g, 0.345, 0.345, 0.01, w, 0, 0.2, 0, 10);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; box(g, 0.1, 0.1, 0.02, M(0xe4dfd4), Math.cos(a) * 0.405, 0.08, Math.sin(a) * 0.405).rotation.y = -a + Math.PI / 2; }
    lathe(g, [0, 0, .11, 0, .09, .05, .05, .1, .07, .2, .04, .3, .05, .34, 0, .34], MARBLE, 0, 0.15, 0, 8);
    lathe(g, [0, 0, .06, 0, .15, .05, .22, .1, .2, .1, .14, .07, 0, .06], MARBLE, 0, 0.49, 0, 10);
    cyl(g, 0.19, 0.19, 0.008, w, 0, 0.575, 0, 10);
    lathe(g, [0, 0, .03, 0, .04, .1, .02, .14, 0, .14], MARBLE, 0, 0.55, 0, 6);
    limb(g, [0, 0.69, 0], [0, 0.9, 0], 0.014, 0.006, spray, 5);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ball(g, 0.016, spray, Math.cos(a) * 0.05, 0.86 - (i % 2) * 0.05, Math.sin(a) * 0.05); limb(g, [Math.cos(a) * 0.2, 0.585, Math.sin(a) * 0.2], [Math.cos(a) * 0.27, 0.21, Math.sin(a) * 0.27], 0.008, 0.014, spray, 4); }
  },
  /* --- wall pieces: centred, back on z = 0 --- */
  plaque(g) {
    box(g, 0.3, 0.2, 0.014, tint(BRASS, -0.25), 0, -0.1, 0.007); box(g, 0.27, 0.17, 0.02, BRASS, 0, -0.085, 0.01);
    box(g, 0.16, 0.022, 0.024, tint(BRASS, -0.5), 0, 0.035, 0.012);
    for (let i = 0; i < 3; i++) box(g, i === 2 ? 0.12 : 0.21, 0.012, 0.024, tint(BRASS, -0.45), 0, 0.0 - i * 0.03, 0.012);
    for (const kx of [-1, 1]) for (const ky of [-1, 1]) ball(g, 0.009, tint(BRASS, 0.3), kx * 0.12, ky * 0.07, 0.022);
  },
  sconce(g) {
    box(g, 0.1, 0.24, 0.02, BRASS, 0, -0.14, 0.01); ball(g, 0.03, BRASS, 0, -0.06, 0.03);
    limb(g, [0, -0.06, 0.02], [0, -0.1, 0.12], 0.012, 0.012, BRASS, 5); limb(g, [0, -0.1, 0.12], [0, 0.0, 0.14], 0.012, 0.012, BRASS, 5);
    cyl(g, 0.045, 0.02, 0.03, BRASS, 0, 0.0, 0.14, 8);
    cyl(g, 0.085, 0.055, 0.14, M(0xffe9b0, 'glow'), 0, 0.03, 0.14, 8);
    ball(g, 0.03, M(0xfff8e0, 'glow'), 0, 0.15, 0.14);
  },
  clock(g) {
    disc(g, 0.19, 0.045, C.woodDk, 0, 0, 0.0225, 16); disc(g, 0.165, 0.05, C.white, 0, 0, 0.025, 16);
    torus(g, 0.172, 0.012, BRASS, 0, 0, 0.05, TAU, 16, 4);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; const o = box(g, 0.012, i % 3 ? 0.022 : 0.04, 0.006, C.ink, 0, 0, 0); o.position.set(Math.sin(a) * 0.135, Math.cos(a) * 0.135, 0.052); o.rotation.z = -a; }
    const h1 = box(g, 0.016, 0.09, 0.006, C.ink, 0, 0, 0); h1.position.set(-0.026, 0.036, 0.055); h1.rotation.z = 0.62;
    const h2 = box(g, 0.011, 0.13, 0.006, C.ink, 0, 0, 0); h2.position.set(0.042, 0.045, 0.057); h2.rotation.z = -0.75;
    disc(g, 0.014, 0.065, BRASS, 0, 0, 0.0325, 8);
  },
  banner(g) {
    const cloth = M(0x2f5fa8), gold = M(0xe8b830);
    limb(g, [-0.31, 0.74, 0.03], [0.31, 0.74, 0.03], 0.016, 0.016, C.woodDk, 6);
    for (const k of [-1, 1]) { ball(g, 0.028, BRASS, k * 0.32, 0.74, 0.03); box(g, 0.02, 0.05, 0.03, BRASS, k * 0.27, 0.74, 0.015); }
    box(g, 0.5, 1.26, 0.014, cloth, 0, -0.52, 0.03);
    const tip = frustum(g, 0.5, 0.2, 0.014, 0.04, cloth, 0, 0, 0.03); tip.rotation.z = Math.PI; tip.position.set(0, -0.62, 0.03);
    box(g, 0.5, 0.05, 0.018, gold, 0, 0.62, 0.03); box(g, 0.5, 0.03, 0.018, gold, 0, -0.5, 0.03);
    // emblem: a little temple front
    disc(g, 0.17, 0.006, C.white, 0, 0.2, 0.04, 14);
    const tm = M(0x2f5fa8);
    box(g, 0.22, 0.025, 0.008, tm, 0, 0.1, 0.045); for (let i = 0; i < 4; i++) box(g, 0.026, 0.11, 0.008, tm, -0.084 + i * 0.056, 0.125, 0.045);
    box(g, 0.24, 0.02, 0.008, tm, 0, 0.235, 0.045); frustum(g, 0.24, 0.06, 0.008, 0.05, tm, 0, 0.255, 0.045);
    for (let i = 0; i < 3; i++) box(g, 0.3 - i * 0.07, 0.022, 0.018, C.white, 0, -0.1 - i * 0.06, 0.03);
  },
  picture_light(g) {
    for (const k of [-1, 1]) { box(g, 0.03, 0.06, 0.02, C.dark, k * 0.26, -0.03, 0.01); limb(g, [k * 0.26, 0, 0.02], [k * 0.26, 0.02, 0.12], 0.01, 0.01, C.dark, 4); }
    limb(g, [-0.36, 0.02, 0.12], [0.36, 0.02, 0.12], 0.016, 0.016, C.dark, 6);
    for (let i = -1; i <= 1; i++) {
      const head = sub(g, i * 0.24, 0.0, 0.13); head.rotation.x = 0.7;
      cyl(head, 0.03, 0.045, 0.09, C.dark, 0, -0.09, 0, 8); cyl(head, 0.04, 0.04, 0.008, M(0xfff2c0, 'glow'), 0, -0.096, 0, 8);
      cyl(head, 0.012, 0.012, 0.03, BRASS, 0, 0, 0, 5);
    }
  },
  window(g) {
    const stone = M(0xf4f1ea), sky = M(0xbfe4fb, 'glow'), sky2 = M(0xdff2ff, 'glow');
    const W = 0.7, H = 1.4, R = W / 2, y0 = -H / 2;
    box(g, W, H - R, 0.04, stone, 0, y0, 0.02); halfDisc(g, R, 0.04, stone, 0, y0 + H - R, 0.02);
    const iw = W - 0.12, ir = iw / 2;
    box(g, iw, H - R - 0.06, 0.044, sky, 0, y0 + 0.06, 0.022); halfDisc(g, ir, 0.044, sky, 0, y0 + H - R, 0.022);
    box(g, iw, (H - R) * 0.4, 0.046, sky2, 0, y0 + 0.06, 0.023);
    // a hill, a cloud, the sun
    halfDisc(g, 0.2, 0.048, M(0x9ad08a, 'glow'), -0.12, y0 + 0.06, 0.024); halfDisc(g, 0.26, 0.047, M(0x7fc07a, 'glow'), 0.16, y0 + 0.06, 0.0235);
    for (let i = 0; i < 3; i++) ball(g, 0.06 - i * 0.012, M(0xffffff, 'glow'), -0.1 + i * 0.07, y0 + H * 0.62 + (i % 2) * 0.02, 0.03, 0.7, 0.3);
    disc(g, 0.05, 0.05, M(0xfff0a0, 'glow'), 0.14, y0 + H * 0.78, 0.025, 10);
    // mullions + sill
    box(g, 0.03, H - 0.1, 0.06, stone, 0, y0 + 0.05, 0.03);
    for (const yy of [0.34, 0.68]) box(g, iw, 0.03, 0.06, stone, 0, y0 + H * yy, 0.03);
    const arch = mesh(g, G('halfring', () => new THREE.TorusGeometry(1, 0.07, 4, 10, Math.PI)), stone); arch.scale.set(R * 0.94, R * 0.94, 0.5); arch.position.set(0, y0 + H - R, 0.045);
    box(g, W + 0.1, 0.05, 0.12, stone, 0, y0 - 0.02, 0.06); box(g, W + 0.04, 0.03, 0.08, M(0xe2ddd2), 0, y0 - 0.05, 0.04);
    for (const k of [-1, 1]) box(g, 0.05, H - R, 0.07, stone, k * (W / 2 - 0.025), y0, 0.035);
    box(g, 0.1, 0.1, 0.08, stone, 0, y0 + H - 0.08, 0.04);
  },
  mirror(g) {
    const gold = C.gold, lt = tint(C.gold, 0.25), glass = M(0xd4e8f2, 'shiny');
    const W = 0.5, H = 0.84, y0 = -H / 2 - 0.04;
    box(g, W, H - W / 2, 0.05, gold, 0, y0, 0.025); halfDisc(g, W / 2, 0.05, gold, 0, y0 + H - W / 2, 0.025);
    const iw = W - 0.11;
    box(g, iw, H - W / 2 - 0.055, 0.056, glass, 0, y0 + 0.055, 0.028); halfDisc(g, iw / 2, 0.056, glass, 0, y0 + H - W / 2, 0.028);
    for (let i = 0; i < 2; i++) { const s = box(g, 0.035 - i * 0.014, 0.42, 0.058, M(0xffffff, 'shiny'), 0, 0, 0); s.position.set(-0.05 + i * 0.07, y0 + H * 0.5, 0.029); s.rotation.z = -0.5; }
    // crest, swags and feet
    ball(g, 0.07, lt, 0, y0 + H + 0.03, 0.04, 1, 0.5); for (const k of [-1, 1]) { ball(g, 0.045, lt, k * 0.1, y0 + H - 0.03, 0.04, 1, 0.5); ball(g, 0.04, lt, k * (W / 2), y0 + H - W / 2, 0.04, 1.3, 0.6); ball(g, 0.045, lt, k * (W / 2 - 0.01), y0 + 0.02, 0.04, 1, 0.6); }
    gem(g, 0.03, C.red, 0, y0 + H + 0.03, 0.075).scale.z = 0.012;
    ball(g, 0.06, lt, 0, y0 - 0.01, 0.04, 0.7, 0.5);
    for (let i = 0; i < 5; i++) for (const k of [-1, 1]) ball(g, 0.016, lt, k * (W / 2 - 0.028), y0 + 0.1 + i * 0.1, 0.052, 1, 1, 0);
  },
};
function crate(g: THREE.Group) {
  box(g, 0.5, 0.5, 0.5, C.woodLt);
  for (const y of [0, 0.44]) { box(g, 0.53, 0.06, 0.53, C.wood, 0, y); }
  for (const kx of [-1, 1]) for (const kz of [-1, 1]) box(g, 0.06, 0.5, 0.06, C.wood, kx * 0.235, 0, kz * 0.235);
  const d = box(g, 0.06, 0.6, 0.02, C.wood, 0, 0, 0); d.position.set(0, 0.25, 0.255); d.rotation.z = 0.78;
}
/** Decor by DecorDef.id; unknown ids get a simple crate. */
export function buildDecor(def: DecorDef): THREE.Group {
  const build = DECOR_BUILDERS[def.id] ?? crate;
  return instantiate(cached('decor:' + (DECOR_BUILDERS[def.id] ? def.id : '?'), () => { const g = new THREE.Group(); build(g); return g; }));
}

/* ============================================================
   VISITORS
   ============================================================ */
const SKINS = [0xf6d3b3, 0xe9b98f, 0xd39a6a, 0xb57a4a, 0x8a5a36, 0x6a4228];
const SHIRTS = [0xe8504a, 0x3f8fd0, 0x5fa35a, 0xf2c21e, 0xa060d8, 0xf08a2a, 0x2ab0a0, 0xf06a9a, 0xf4f0e6, 0x4a5568, 0xd9a273, 0x8fc0e0];
const PANTS = [0x3a4a6a, 0x4a4a52, 0x7a5a3c, 0x2f4f4a, 0xb9b4aa, 0x5a3a52, 0x1f2a3a];
const HAIRS = [0x2a1c14, 0x5a3a1c, 0x8a5a26, 0xd9b45a, 0xc9502a, 0x9a9a9a, 0x151515];
const VISITOR_LOOKS = 211;
interface VisitorParts { body: Part[]; head: Part[]; arm: Part[]; leg: Part[]; scale: number; hipX: number; armX: number; kid: boolean }
/** where the head turns and the arms swing from */
export const NECK_Y = 0.42, SHOULDER_Y = 0.39;
export interface Walker {
  group: THREE.Group; body: THREE.Object3D; head: THREE.Object3D;
  legL: THREE.Object3D; legR: THREE.Object3D; armL: THREE.Object3D; armR: THREE.Object3D;
}
const visitorCache = new Map<number, VisitorParts>();
function visitorParts(look: number): VisitorParts {
  let v = visitorCache.get(look);
  if (v) return v;
  const r = mulberry32(look * 7919 + 13);
  const skin = M(pick(r, SKINS)), shirt = M(pick(r, SHIRTS)), pants = M(pick(r, PANTS)), hair = M(pick(r, HAIRS));
  const kid = r() < 0.14, wide = rr(r, 0.92, 1.12);
  const skirt = r() < 0.2;
  const worn = (m: Mat): Surf => (m === skin ? 'skin' : m.k === 'shiny' ? 'metal' : 'matte');
  const body = new THREE.Group(), w = wide;
  // a soft jacket over the hips and shoulders
  const top = new Clay().rod([-0.04 * w, 0.225, 0], [0.04 * w, 0.225, 0], 0.062, 0.062, 0.04).rod([-0.045 * w, 0.31, 0.002], [0.045 * w, 0.31, 0.002], 0.063, 0.063, 0.05).rod([-0.08 * w, 0.372, -0.002], [0.08 * w, 0.372, -0.002], 0.043, 0.043, 0.05);
  if (skirt) top.cloth([0, 0], [0.105, 0.14 * w], [0.24, 0.085 * w], { folds: 9, deep: 0.07, turn: look });
  model(body, top, shirt, 0.021);
  const band = (y: number, h: number, m: Mat) => { const o = lathe(body, [0.096, 0, 0.103, h * 0.2, 0.103, h * 0.8, 0.096, h], m, 0, y, 0, 24); o.scale.set(1.06 * w, 1, 0.71); return o; };
  if (!skirt) band(0.185, 0.028, tint(pants, -0.1));
  const style = ri(r, 0, 3);
  if (style === 1) { band(0.285, 0.018, tint(shirt, 0.45)); band(0.315, 0.012, tint(shirt, 0.45)); }                   // stripes
  else if (style === 2) { limb(body, [0, 0.2, 0.062], [0, 0.36, 0.052], 0.0035, 0.0035, tint(shirt, 0.6)); for (const k of [-1, 1]) limb(body, [0, 0.35, 0.056], [k * 0.034, 0.402, 0.026], 0.011, 0.008, tint(shirt, -0.2)); } // zip and collar
  else if (style === 3) for (const k of [-1, 1]) { limb(body, [k * 0.05 * w, 0.22, 0.064], [k * 0.056 * w, 0.4, 0.034], 0.009, 0.009, tint(pants, 0.1)); limb(body, [k * 0.056 * w, 0.4, 0.034], [k * 0.03 * w, 0.24, -0.066], 0.009, 0.009, tint(pants, 0.1)); } // braces
  const arm = new THREE.Group();
  model(arm, new Clay().chain([[0, 0, 0], [0, -0.07, -0.004], [0, -0.145, 0.012]], [0.034, 0.031, 0.026], 0.02), shirt, 0.019);
  model(arm, new Clay().rod([0, -0.158, 0.014], [0, -0.178, 0.018], 0.022, 0.019, 0.01), skin, 0.018);
  // head
  const head = new THREE.Group();
  const hy = 0.52 - NECK_Y, hr = 0.105;
  const face = new Clay().egg([0, hy, 0], [hr * 0.98, hr * 0.99, hr * 0.97], 0.01).ball([0, hy - 0.045, 0.028], 0.066, 0.04).rod([0, -0.035, 0], [0, 0.03, 0], 0.034, 0.034, 0.02).ball([0, hy - 0.02, hr * 0.99], 0.012, 0.012);
  for (const k of [-1, 1]) face.egg([k * hr * 0.98, hy - 0.008, 0], [0.012, 0.022, 0.016], 0.006);
  model(head, face, skin, 0.0195);
  for (const k of [-1, 1]) { ball(head, 0.0125, C.ink, k * 0.038, hy + 0.004, hr * 0.93, 1.25, 0.6); ball(head, 0.004, C.white, k * 0.038 + 0.004, hy + 0.011, hr * 0.99, 1, 0.6); limb(head, [k * 0.026, hy + 0.036, hr * 0.94], [k * 0.052, hy + 0.034, hr * 0.86], 0.0035, 0.003, hair); }
  limb(head, [-0.014, hy - 0.046, hr * 0.93], [0.014, hy - 0.046, hr * 0.93], 0.0035, 0.0035, tint(skin, -0.4));
  if (r() < 0.25) { for (const k of [-1, 1]) torus(head, 0.024, 0.004, C.ink, k * 0.04, hy + 0.004, hr * 1.0, TAU, 8, 3); box(head, 0.03, 0.005, 0.005, C.ink, 0, hy + 0.006, hr * 1.02); }
  const hs = ri(r, 0, 7), hc = new Clay(), hq = (x: number, y: number, z: number): V3 => [x * hr, hy + y * hr, z * hr];
  const cap = (up = 0.3, back = -0.16) => { hc.egg(hq(0, up, back), [hr * 1.04, hr * 0.88, hr * 1.0], 0.012); for (const k of [-1, 0, 1]) hc.rod(hq(k * 0.42, 0.92, 0.35), hq(k * 0.7 - 0.1, 0.52, 0.68), hr * 0.2, hr * 0.13, 0.014); };
  if (hs === 0) cap();                                                                                          // short
  else if (hs === 1) { cap(); for (const k of [-1, 1]) hc.chain([hq(k * 0.85, 0.3, -0.1), hq(k * 0.98, -0.5, -0.14), hq(k * 0.8, -1.15, -0.05)], [hr * 0.3, hr * 0.32, hr * 0.22], 0.02); hc.rod(hq(0, 0, -0.7), hq(0, -0.9, -0.62), hr * 0.5, hr * 0.42, 0.03); } // long
  else if (hs === 2) { cap(); hc.ball(hq(0, 1.28, -0.25), hr * 0.42, 0.01); }                                          // bun
  else if (hs === 3) { const m = M(pick(r, SHIRTS)), k = new Clay().egg(hq(0, 0.42, -0.06), [hr * 1.08, hr * 0.8, hr * 1.08], 0.01).carve(hq(0, -0.5, 0), [hr * 1.6, hr * 0.8, hr * 1.6], 0.008).egg(hq(0, 0.4, 1.0), [hr * 0.7, hr * 0.08, hr * 0.62], 0.014); model(head, k, m, 0.021); } // cap
  else if (hs === 4) { const hat = M(pick(r, [0xe8dcc0, 0x5a4a3a, 0xd9a273])); lathe(head, [0, 0, 0.17, -0.008, 0.178, 0.0, 0.17, 0.01, 0.1, 0.016, 0.094, 0.07, 0.078, 0.086, 0, 0.082], hat, 0, hy + 0.05, 0, 24); lathe(head, [0.101, 0, 0.1035, 0.004, 0.1005, 0.022, 0.097, 0.024], M(pick(r, SHIRTS)), 0, hy + 0.066, 0, 24); } // sun hat
  else if (hs === 5) { cap(); for (const k of [-1, 1]) hc.chain([hq(k * 0.95, 0.1, -0.3), hq(k * 1.22, -0.25, -0.35), hq(k * 1.18, -0.85, -0.2)], [hr * 0.18, hr * 0.36, hr * 0.14], 0.012); } // pigtails
  else if (hs === 6) for (let i = 0; i < 40; i++) { const v = 1 - (i + 0.5) / 40 * 1.3, q = Math.sqrt(1 - v * v), a = i * 2.39996, z = Math.sin(a) * q; if (z > 0.35 && v < 0.55) continue; hc.ball(hq(Math.cos(a) * q * 0.98, 0.16 + v * 0.95, -0.1 + z * 0.98), hr * 0.3, 0.008); } // curls
  /* hs 7: bald */
  if (hs !== 4 && hs !== 3) model(head, hc, hair, 0.021);
  const acc = ri(r, 0, 5);
  if (acc === 0) { const bag = M(pick(r, [0x7a5a3c, 0xd4382a, 0x2f6fc0])); box(body, 0.045, 0.1, 0.12, bag, 0.125 * w, 0.17, 0); limb(body, [0.112 * w, 0.27, 0], [0.02, 0.41, 0.03], 0.006, 0.006, bag, 3); limb(body, [0.02, 0.41, 0.03], [-0.05, 0.4, -0.04], 0.006, 0.006, bag, 3); }
  else if (acc === 1) { box(body, 0.07, 0.046, 0.034, C.ink, 0, 0.27, 0.083); cyl(body, 0.016, 0.018, 0.024, C.steel, 0, 0, 0, 8).position.set(0, 0.292, 0.11); body.children[body.children.length - 1].rotation.x = Math.PI / 2; for (const k of [-1, 1]) limb(body, [k * 0.034, 0.31, 0.08], [k * 0.04, 0.41, 0.02], 0.004, 0.004, C.ink, 3); }
  else if (acc === 2) { const m = M(pick(r, SHIRTS)); model(body, new Clay().rod([-0.035, 0.25, -0.095], [0.035, 0.25, -0.095], 0.05, 0.05, 0.03).rod([-0.03, 0.35, -0.09], [0.03, 0.35, -0.09], 0.042, 0.042, 0.03).rod([-0.03, 0.235, -0.135], [0.03, 0.235, -0.135], 0.024, 0.024, 0.012), m, 0.021); }   // backpack
  else if (acc === 3) { const m = M(pick(r, SHIRTS)); const o = torus(body, 0.056, 0.02, m, 0, 0.408, 0.004); o.rotation.x = Math.PI / 2; limb(body, [0.03, 0.4, 0.055], [0.036, 0.29, 0.072], 0.018, 0.02, m); }   // scarf
  // one leg (pivot at the hip, hangs down)
  const leg = new THREE.Group();
  model(leg, new Clay().chain([[0, 0, 0], [0, -0.09, 0.004], [0, -0.165, 0]], skirt ? [0.03, 0.028, 0.022] : [0.043, 0.039, 0.035], 0.02), skirt ? skin : pants, 0.019);
  model(leg, new Clay().rod([0, -0.178, -0.006], [0, -0.182, 0.042], 0.028, 0.024, 0.02).carve([0, -0.24, 0], [0.2, 0.04, 0.2], 0.004), M(pick(r, [0x2a2a30, 0xf4f0e6, 0x7a5a3c, 0xd4382a])), 0.0165);
  v = { body: bakeParts(body, worn), head: bakeParts(head, worn), arm: bakeParts(arm, worn), leg: bakeParts(leg, worn), scale: (kid ? 0.72 : 1) * rr(r, 0.94, 1.06), hipX: 0.052 * wide, armX: 0.125 * wide, kid };
  visitorCache.set(look, v);
  return v;
}
/** A little visitor (~0.62 tall, facing +Z). Legs pivot at the hip, arms at the shoulder, the head at the neck. */
export function buildVisitor(seed: number): Walker {
  const look = ((Math.floor(seed) % VISITOR_LOOKS) + VISITOR_LOOKS) % VISITOR_LOOKS;
  const v = visitorParts(look);
  const group = new THREE.Group();
  const body = instantiate(v.body), head = instantiate(v.head);
  const legL = instantiate(v.leg), legR = instantiate(v.leg), armL = instantiate(v.arm), armR = instantiate(v.arm);
  legL.position.set(-v.hipX, 0.2, 0); legR.position.set(v.hipX, 0.2, 0);
  armL.position.set(-v.armX, SHOULDER_Y, 0); armR.position.set(v.armX, SHOULDER_Y, 0);
  armL.rotation.z = -0.12; armR.rotation.z = 0.12;
  head.position.y = NECK_Y;
  // children have big heads and short legs
  if (v.kid) head.scale.setScalar(1.22);
  body.add(head, armL, armR);
  group.add(body, legL, legR);
  group.scale.setScalar(v.scale);
  return { group, legL, legR, body, head, armL, armR };
}

/* ============================================================
   DOOR
   ============================================================ */
/** Closed interior door + frame for a 1-wide, 2.0-high opening, in the wall plane z = 0. */
export function buildDoor(): THREE.Group {
  return instantiate(cached('door', () => {
    const g = new THREE.Group();
    const frame = M(0x6a4a34), leaf = M(0x9a6a44), panel = M(0x855a38);
    for (const k of [-1, 1]) box(g, 0.08, 2.0, 0.2, frame, k * 0.46, 0, 0);
    box(g, 1.0, 0.09, 0.2, frame, 0, 1.91, 0);
    box(g, 0.84, 1.91, 0.06, leaf, 0, 0, 0);
    box(g, 0.84, 0.03, 0.1, frame, 0, 0, 0);
    for (const sz of [-1, 1]) {
      for (const [y, h] of [[0.14, 0.62], [0.9, 0.86]] as const) for (const kx of [-1, 1]) {
        box(g, 0.3, h, 0.014, panel, kx * 0.19, y, sz * 0.034);
        box(g, 0.24, h - 0.06, 0.016, leaf, kx * 0.19, y + 0.03, sz * 0.04);
      }
      ball(g, 0.035, BRASS, 0.34, 0.98, sz * 0.06); cyl(g, 0.024, 0.024, 0.012, BRASS, 0.34, 0, 0, 8).position.set(0.34, 0.98, sz * 0.036);
      box(g, 0.05, 0.12, 0.012, BRASS, 0.34, 0.86, sz * 0.034);
    }
    return g;
  }));
}
