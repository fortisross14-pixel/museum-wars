/* ============================================================
   SURFACES — what things are made of.
   A handful of shared materials (wood, metal, cloth, stone, ...)
   whose grain is painted in code, rounded building blocks whose
   texture runs in metres, and a baker that melts a model built
   from many blocks into one mesh for each surface.
   ============================================================ */
import * as THREE from 'three';

export type Surf = 'paint' | 'wood' | 'metal' | 'gloss' | 'cloth' | 'stone' | 'leaf' | 'matte' | 'skin';

/* --- grain, painted once ------------------------------------------------- */
const N = 256;
type Ctx = CanvasRenderingContext2D;
let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
function paper(fill: string): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = fill; g.fillRect(0, 0, N, N);
  return [c, g];
}
/** read a picture as a height map and work out which way every bump leans */
export function normalFrom(src: HTMLCanvasElement, strength: number, size = Math.min(512, src.width), aspect = src.height / src.width): THREE.CanvasTexture {
  const w = size, h = Math.max(1, Math.round(size * aspect));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0, w, h);
  const img = g.getImageData(0, 0, w, h), d = img.data, lum = new Float32Array(w * h);
  for (let i = 0; i < lum.length; i++) lum[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const at = (a: number, b: number) => lum[((b + h) % h) * w + ((a + w) % w)];
    const nx = (at(x - 1, y) - at(x + 1, y)) * strength, ny = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(nx, ny, 1), i = (y * w + x) * 4;
    d[i] = (nx / l * 0.5 + 0.5) * 255; d[i + 1] = (ny / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
function woodGrain(): HTMLCanvasElement {
  const [c, g] = paper('#f4f4f4');
  // broad bands, then fine fibres, all running along u
  for (let i = 0; i < 26; i++) {
    const y = rnd() * N, h = 4 + rnd() * 16;
    g.fillStyle = rnd() < 0.5 ? 'rgba(90,60,40,.09)' : 'rgba(255,255,255,.18)';
    for (const o of [-N, 0]) g.fillRect(0, y + o, N, h);
  }
  for (let i = 0; i < 170; i++) {
    const y = rnd() * N, a = 1 + rnd() * 2.5, ph = rnd() * 6;
    g.strokeStyle = `rgba(70,42,24,${0.07 + rnd() * 0.17})`; g.lineWidth = 0.6 + rnd() * 1.1;
    g.beginPath();
    for (let x = 0; x <= N; x += 8) g.lineTo(x, y + Math.sin(x / N * Math.PI * 2 + ph) * a);
    g.stroke();
  }
  for (let k = 0; k < 2; k++) {
    const x = 40 + rnd() * 170, y = 40 + rnd() * 170;
    for (let r = 9; r > 1; r -= 2) { g.strokeStyle = 'rgba(70,40,20,.22)'; g.lineWidth = 1; g.beginPath(); g.ellipse(x, y, r * 2.1, r * 0.75, 0, 0, 7); g.stroke(); }
  }
  return c;
}
function weave(): HTMLCanvasElement {
  const [c, g] = paper('#ececec'), t = 8;
  for (let i = 0; i < N / t; i++) for (let j = 0; j < N / t; j++) {
    const v = 214 + rnd() * 34, over = (i + j) % 2 === 0;
    const gr = over ? g.createLinearGradient(i * t, 0, i * t + t, 0) : g.createLinearGradient(0, j * t, 0, j * t + t);
    gr.addColorStop(0, `rgb(${v - 40},${v - 40},${v - 40})`); gr.addColorStop(0.5, `rgb(${v},${v},${v})`); gr.addColorStop(1, `rgb(${v - 40},${v - 40},${v - 40})`);
    g.fillStyle = gr; g.fillRect(i * t, j * t, t, t);
  }
  return c;
}
function veins(): HTMLCanvasElement {
  const [c, g] = paper('#fbfbfb');
  for (let i = 0; i < 18; i++) {
    const x = rnd() * N, y = rnd() * N, r = 24 + rnd() * 50;
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, 'rgba(120,116,112,.13)'); gr.addColorStop(1, 'rgba(120,116,112,0)');
      g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  for (let i = 0; i < 9; i++) {
    let x = rnd() * N, y = rnd() * N, a = 0.6 + rnd() * 0.5;
    g.strokeStyle = `rgba(100,96,96,${0.14 + rnd() * 0.22})`; g.lineWidth = 0.6 + rnd() * 1.3;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 16; k++) { a += (rnd() - 0.5) * 0.7; x += Math.cos(a) * 14; y += Math.sin(a) * 14; g.lineTo(x, y); }
    g.stroke();
  }
  return c;
}
function mottle(): HTMLCanvasElement {
  const [c, g] = paper('#f2f2f2');
  for (let i = 0; i < 1500; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,.045)' : 'rgba(255,255,255,.16)'; g.fillRect(rnd() * N, rnd() * N, 1 + rnd() * 3, 1 + rnd() * 3); }
  return c;
}

/* --- the material: one for everything, its surface carried by the corners --- */
/** [which grain (0 none), roughness, how metallic] */
const LOOK: Record<Surf, [number, number, number]> = {
  paint: [4, 0.5, 0], wood: [1, 0.46, 0], metal: [0, 0.32, 0.62], gloss: [0, 0.14, 0], cloth: [2, 0.96, 0],
  stone: [3, 0.3, 0], leaf: [4, 0.6, 0], matte: [4, 0.92, 0], skin: [0, 0.72, 0],
};
export const lookOf = (s: Surf) => LOOK[s];
let grain: THREE.DataArrayTexture | null = null;
/** every grain in one stack: which way it leans in red and green, how light it is in blue */
function grainStack(): THREE.DataArrayTexture {
  if (grain) return grain;
  const [blank] = paper('#ffffff');
  const layers: [HTMLCanvasElement, number][] = [[blank, 0], [woodGrain(), 2.6], [weave(), 3.4], [veins(), 0.8], [mottle(), 1]];
  const data = new Uint8Array(N * N * 4 * layers.length);
  layers.forEach(([c, bump], k) => {
    const px = c.getContext('2d')!.getImageData(0, 0, N, N).data, lum = new Float32Array(N * N), o = k * N * N * 4;
    for (let i = 0; i < lum.length; i++) lum[i] = (px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11) / 255;
    const at = (x: number, y: number) => lum[((y + N) % N) * N + ((x + N) % N)];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * bump, ny = (at(x, y - 1) - at(x, y + 1)) * bump, l = Math.hypot(nx, ny, 1), i = o + (y * N + x) * 4;
      data[i] = (nx / l * 0.5 + 0.5) * 255; data[i + 1] = (ny / l * 0.5 + 0.5) * 255; data[i + 2] = at(x, y) * 255; data[i + 3] = 255;
    }
  });
  grain = new THREE.DataArrayTexture(data, N, N, layers.length);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.minFilter = THREE.LinearMipmapLinearFilter; grain.magFilter = THREE.LinearFilter;
  grain.generateMipmaps = true; grain.anisotropy = 4; grain.needsUpdate = true;
  return grain;
}
const FOOT_V = 'vec4 footP = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nfootP = instanceMatrix * footP;\n#endif\nvFoot = (modelMatrix * footP).y;';
const FOOT_F = 'diffuseColor.rgb *= mix(0.7, 1.0, smoothstep(-0.02, 0.36, vFoot));';
/** a plain surface that is a touch darker where it meets the floor, as things are in life */
export class GroundedMaterial extends THREE.MeshStandardMaterial {
  onBeforeCompile = (sh: THREE.WebGLProgramParametersWithUniforms) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFoot;').replace('#include <project_vertex>', '#include <project_vertex>\n' + FOOT_V);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFoot;').replace('#include <color_fragment>', '#include <color_fragment>\n' + FOOT_F);
  };
  customProgramCacheKey() { return 'grounded'; }
}
/** the same, reading its grain, roughness and metal from the corners of the mesh */
export class SurfaceMaterial extends THREE.MeshStandardMaterial {
  onBeforeCompile = (sh: THREE.WebGLProgramParametersWithUniforms) => {
    sh.uniforms.grainStack = { value: grainStack() };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 surf;\nattribute vec2 guv;\nvarying vec3 vSurf;\nvarying vec2 vGuv;\nvarying float vFoot;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSurf = surf; vGuv = guv;\n' + FOOT_V);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform mediump sampler2DArray grainStack;\nvarying vec3 vSurf;\nvarying vec2 vGuv;\nvarying float vFoot;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 grainT = texture(grainStack, vec3(vGuv, floor(vSurf.x + 0.5))).rgb;\ndiffuseColor.rgb *= grainT.b * grainT.b;\n' + FOOT_F)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vSurf.y + (1.0 - grainT.b) * 0.5, 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.z;')
      .replace('#include <normal_fragment_maps>', `
        if (vSurf.x > 0.5) {
          vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
          vec2 s0 = dFdx(vGuv), s1 = dFdy(vGuv);
          vec3 q1p = cross(q1, normal), q0p = cross(normal, q0);
          vec3 T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
          float det = max(dot(T, T), dot(B, B));
          float sc = det == 0.0 ? 0.0 : inversesqrt(det);
          vec2 lean = grainT.rg * 2.0 - 1.0;
          normal = normalize(T * sc * lean.x + B * sc * lean.y + normal);
        }`);
  };
  customProgramCacheKey() { return 'surface'; }
}
/** the one material nearly everything in the museum is drawn with */
export const SURFACE = new SurfaceMaterial({ vertexColors: true });
const plain = new Map<string, THREE.MeshStandardMaterial>();
/** a surface in one colour: what blocks are given while a model is built, and what moving parts keep */
export function colourMat(hex: number, s: Surf = surfOf(hex)): THREE.MeshStandardMaterial {
  const k = s + hex;
  let m = plain.get(k);
  if (!m) { m = new GroundedMaterial({ color: hex, roughness: LOOK[s][1], metalness: LOOK[s][2] }); m.userData.surf = s; plain.set(k, m); }
  return m;
}
export const GLASS = new THREE.MeshStandardMaterial({ color: 0xd8f0f6, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, depthWrite: false });

const METALS = new Set([0xb9c0c8, 0xf0b23c, 0x8d949c, 0xe0aa3a, 0xf0c24c, 0xc8cfd6, 0xb8c4ca, 0xc39a4e, 0xd9a441, 0xaeb8c2]);
const STONES = new Set([0xf4f1ea, 0xd8d4c8, 0xe3cc96, 0xcdb47c, 0xb3aea2, 0x969184, 0xa39582, 0x857862, 0xf2eee6, 0xd9d2c2, 0xdcd8cc]);
const GLOSSY = new Set([0xfbfaf4, 0xffffff, 0xf4f8fa, 0x2a2f36, 0x22262b, 0xeef1f2, 0xe7edf0]);
const _hsl = { h: 0, s: 0, l: 0 }, _c = new THREE.Color();
/** what a colour is most likely made of: browns are wood, leaf greens are leaves */
export function surfOf(hex: number): Surf {
  if (METALS.has(hex)) return 'metal';
  if (STONES.has(hex)) return 'stone';
  if (GLOSSY.has(hex)) return 'gloss';
  _c.setHex(hex, THREE.LinearSRGBColorSpace).getHSL(_hsl, THREE.LinearSRGBColorSpace);
  const h = _hsl.h * 360;
  if (h > 14 && h < 40 && _hsl.s > 0.2 && _hsl.s < 0.66 && _hsl.l > 0.12 && _hsl.l < 0.62) return 'wood';
  if (h > 85 && h < 150 && _hsl.s > 0.16 && _hsl.l < 0.62) return 'leaf';
  return 'paint';
}

/* ============================================================
   BUILDING BLOCKS — rounded, and textured in metres
   ============================================================ */
const GRAIN = 0.9;                                             // one picture covers this many metres
class Maker {
  p: number[] = []; n: number[] = []; u: number[] = [];
  tri(a: V, b: V, c: V) { for (const v of [a, b, c]) { this.p.push(v[0], v[1], v[2]); this.n.push(v[3], v[4], v[5]); this.u.push(v[6] / GRAIN, v[7] / GRAIN); } }
  quad(a: V, b: V, c: V, d: V) { this.tri(a, b, c); this.tri(a, c, d); }
  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    return g;
  }
}
/** position, normal, texture place */
type V = [number, number, number, number, number, number, number, number];

/** a box with its edges taken off: the light catches them */
export function chamferBox(w: number, h: number, d: number, bevel = 0.014): THREE.BufferGeometry {
  const half = [w / 2, h / 2, d / 2], r = Math.min(bevel, w * 0.28, h * 0.28, d * 0.28), m = new Maker();
  const v = (at: number[], normal: number[], face: number): V => {
    // the grain runs along the longer side of each face
    const [a, b] = [0, 1, 2].filter(i => i !== face), long = half[a] >= half[b] ? a : b, other = long === a ? b : a;
    return [at[0], at[1], at[2], normal[0], normal[1], normal[2], at[long], at[other]];
  };
  const unit = (i: number, s: number) => [0, 1, 2].map(k => (k === i ? s : 0));
  // the corner of face `f` (sign s) at signs (sa, sb) of its other two axes
  const corner = (f: number, s: number, sa: number, sb: number) => {
    const [a, b] = [0, 1, 2].filter(i => i !== f), at = [0, 0, 0];
    at[f] = s * half[f]; at[a] = sa * (half[a] - r); at[b] = sb * (half[b] - r);
    return at;
  };
  const wind = (pts: V[], out: number[]) => {
    const [a, b, c] = pts, ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const x = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    return x[0] * out[0] + x[1] * out[1] + x[2] * out[2] >= 0 ? pts : [...pts].reverse();
  };
  const face = (pts: V[], out: number[]) => { const q = wind(pts, out); if (q.length === 4) m.quad(q[0], q[1], q[2], q[3]); else m.tri(q[0], q[1], q[2]); };
  for (let f = 0; f < 3; f++) for (const s of [-1, 1]) {
    const n = unit(f, s);
    face([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => v(corner(f, s, a, b), n, f)), n);
  }
  if (r > 0.0015) {
    for (let f = 0; f < 3; f++) for (let g = f + 1; g < 3; g++) for (const s of [-1, 1]) for (const t of [-1, 1]) {
      const c = 3 - f - g, nf = unit(f, s), ng = unit(g, t), pt = (on: number, k: number): number[] => {
        const at = [0, 0, 0]; at[f] = s * (half[f] - (on === f ? 0 : r)); at[g] = t * (half[g] - (on === g ? 0 : r)); at[c] = k * (half[c] - r); return at;
      };
      face([v(pt(f, -1), nf, f), v(pt(f, 1), nf, f), v(pt(g, 1), ng, f), v(pt(g, -1), ng, f)], nf.map((q, i) => q + ng[i]));
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
      const s = [x, y, z], pt = (on: number) => s.map((q, i) => q * (half[i] - (i === on ? 0 : r)));
      face([0, 1, 2].map(i => v(pt(i), unit(i, s[i]), i)), s);
    }
  }
  return m.done();
}
/** anything turned on a lathe: [radius, height] from the bottom up, corners eased by `soft` */
export function turned(profile: [number, number][], sides = 24, soft = 0.008): THREE.BufferGeometry {
  // each corner becomes two points a little apart, so that flats stay flat and corners shine
  const pts: [number, number][] = [];
  profile.forEach((p, i) => {
    const a = profile[i - 1], b = profile[i + 1];
    const toward = (q?: [number, number]): [number, number] => {
      if (!q) return p;
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]), k = Math.min(soft, l * 0.3) / (l || 1);
      return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
    };
    if (!a || !b) pts.push(p); else pts.push(toward(a), toward(b));
  });
  const m = new Maker(), segN = pts.slice(1).map((q, i) => { const dx = q[0] - pts[i][0], dy = q[1] - pts[i][1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; });
  // long stretches keep their own direction; the short ones across a corner borrow it from both ends
  const eased = (i: number) => i > 0 && i < segN.length - 1 && i % 2 === 1;
  const maxR = Math.max(...profile.map(p => p[0]));
  segN.forEach((n, i) => {
    const [r0, y0] = pts[i], [r1, y1] = pts[i + 1], n0 = eased(i) ? segN[i - 1] : n, n1 = eased(i) ? segN[i + 1] : n;
    if (Math.hypot(r1 - r0, y1 - y0) < 1e-5) return;
    const flat = Math.abs(n[1]) > 0.9;
    for (let k = 0; k < sides; k++) {
      const a0 = k / sides * Math.PI * 2, a1 = (k + 1) / sides * Math.PI * 2;
      const at = (r: number, y: number, q: number[], a: number): V => {
        const s = Math.sin(a), c = Math.cos(a);
        return [s * r, y, c * r, s * q[0], q[1], c * q[0], ...(flat ? [s * r, c * r] : [y, a * maxR]) as [number, number]];
      };
      const A = at(r0, y0, n0, a0), B = at(r0, y0, n0, a1), D = at(r1, y1, n1, a0), E = at(r1, y1, n1, a1);
      if (r0 > 1e-5) m.tri(A, B, E);
      if (r1 > 1e-5) m.tri(A, E, D);
    }
  });
  return m.done();
}
/** a closed cylinder or cone standing on y = -h/2; few sides stay sharp, many are round */
export function drum(rt: number, rb: number, h: number, sides: number): THREE.BufferGeometry {
  if (sides <= 5) return flatten(new THREE.CylinderGeometry(rt, rb, h, sides));
  const r = Math.max(rt, rb), n = r < 0.03 ? 8 : r < 0.09 ? 14 : r < 0.3 ? 22 : 32;
  return turned([[0, -h / 2], [rb, -h / 2], [rt, h / 2], [0, h / 2]], n, Math.min(0.012, h * 0.2, r * 0.25));
}
/** each face its own flat self */
export function flatten(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g;
  f.computeVertexNormals();
  return f;
}
/** a soft pillow of a box: seats, cushions, mattresses */
export function pillow(w: number, h: number, d: number, r = 0.06): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1, 6, 4, 6).toNonIndexed(), p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv');
  const q = Math.min(r, w * 0.49, h * 0.49, d * 0.49), v = new THREE.Vector3(), core = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    // the subdivisions are gathered towards the edges, where the curve is
    const ease = (t: number) => { const s = Math.sign(t), a = Math.abs(t) * 2; return s * (1 - (1 - a) ** 1.8) / 2; };
    v.set(ease(p.getX(i)) * w, ease(p.getY(i)) * h, ease(p.getZ(i)) * d);
    core.set(THREE.MathUtils.clamp(v.x, -w / 2 + q, w / 2 - q), THREE.MathUtils.clamp(v.y, -h / 2 + q, h / 2 - q), THREE.MathUtils.clamp(v.z, -d / 2 + q, d / 2 - q));
    const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
    v.sub(core);
    if (v.lengthSq() < 1e-10) v.set(nx, ny, nz); else v.normalize();
    uv.setXY(i, (Math.abs(nx) > 0.5 ? core.z : core.x) / GRAIN * 1.5, (Math.abs(ny) > 0.5 ? core.z : core.y) / GRAIN * 1.5);
    n.setXYZ(i, v.x, v.y, v.z);
    // a little fuller in the middle
    p.setXYZ(i, core.x + v.x * q, core.y + v.y * q, core.z + v.z * q);
  }
  return g;
}
/** a round-cornered plate lying flat, h thick */
export function plate(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  const s = new THREE.Shape(), x = w / 2, y = d / 2, q = Math.min(r, x, y), b = Math.min(0.01, h * 0.3);
  s.moveTo(-x + q, -y); s.lineTo(x - q, -y); s.absarc(x - q, -y + q, q, -Math.PI / 2, 0, false);
  s.lineTo(x, y - q); s.absarc(x - q, y - q, q, 0, Math.PI / 2, false);
  s.lineTo(-x + q, y); s.absarc(-x + q, y - q, q, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + q); s.absarc(-x + q, -y + q, q, Math.PI, Math.PI * 1.5, false);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 7 });
  g.translate(0, 0, -(h - b * 2) / 2).rotateX(-Math.PI / 2);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / GRAIN, uv.getY(i) / GRAIN);
  return g;
}
/** a pipe bent through these points */
export function pipe(pts: [number, number, number][], r: number, closed = false): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), closed, 'catmullrom', 0.25);
  return new THREE.TubeGeometry(curve, Math.min(48, pts.length * 7), r, 8, closed);
}

/* ============================================================
   BAKING — many blocks in, one mesh for each surface out
   ============================================================ */
export interface Slab { geo: THREE.BufferGeometry; mat: THREE.Material; cast: boolean; glass: boolean }
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();
/** the arrays one merged mesh is gathered in */
export class Heap {
  pos: number[] = []; nor: number[] = []; col: number[] = []; surf: number[] = []; uv: number[] = [];
  geometry(shaded: boolean): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    if (this.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (shaded) { g.setAttribute('surf', new THREE.Float32BufferAttribute(this.surf, 3)); g.setAttribute('guv', new THREE.Float32BufferAttribute(this.uv, 2)); }
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}
export function bake(src: THREE.Object3D): Slab[] {
  src.updateMatrixWorld(true);
  const heaps = new Map<string, { mat: THREE.Material; cast: boolean; heap: Heap }>();
  let k = 0;
  src.traverse(o => {
    const me = o as THREE.Mesh;
    if (!me.isMesh || !me.visible) return;
    const from = me.material as THREE.MeshStandardMaterial, surf = from.userData.surf as Surf | undefined;
    const glow = (from as unknown as THREE.MeshBasicMaterial).isMeshBasicMaterial, cast = me.castShadow;
    const key = (surf ? 'surface' : glow ? 'glow' : from.uuid) + (cast ? 1 : 0);
    let h = heaps.get(key);
    if (!h) { h = { mat: surf ? SURFACE : glow ? GLOW : from, cast, heap: new Heap() }; heaps.set(key, h); }
    const g = me.geometry.index ? me.geometry.toNonIndexed() : me.geometry, a = h.heap;
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv'), mw = me.matrixWorld, flip = mw.determinant() < 0;
    _nm.getNormalMatrix(mw);
    // no two planks alike: each block takes its grain from another part of the picture, and is a shade apart
    k++;
    const ou = (k * 0.37) % 1, ov = (k * 0.61) % 1, vary = surf === 'wood' || surf === 'leaf' ? 0.93 + ((k * 0.283) % 1) * 0.14 : 1, c = from.color, look = surf ? LOOK[surf] : null, fine = surf === 'cloth' ? 1.8 : 1;
    for (let t = 0; t < p.count; t += 3) for (let j = 0; j < 3; j++) {
      const i = t + (flip ? 2 - j : j);
      _v.fromBufferAttribute(p, i).applyMatrix4(mw); _n.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize();
      a.pos.push(_v.x, _v.y, _v.z); a.nor.push(_n.x, _n.y, _n.z);
      if (surf || glow) a.col.push(c.r * vary, c.g * vary, c.b * vary);
      if (look) { a.surf.push(look[0], look[1], look[2]); a.uv.push((uv ? uv.getX(i) : 0) * fine + ou, (uv ? uv.getY(i) : 0) * fine + ov); }
    }
  });
  return [...heaps.values()].map(h => ({ geo: h.heap.geometry(h.mat === SURFACE), mat: h.mat, cast: h.cast, glass: h.mat === GLASS }));
}
const GLOW = new THREE.MeshBasicMaterial({ vertexColors: true });
export function unbake(slabs: Slab[]): THREE.Group {
  const g = new THREE.Group();
  for (const s of slabs) {
    const m = new THREE.Mesh(s.geo, s.mat);
    m.castShadow = s.cast; m.receiveShadow = !s.glass && s.mat !== GLOW;
    if (s.glass) m.renderOrder = 2;
    g.add(m);
  }
  return g;
}
