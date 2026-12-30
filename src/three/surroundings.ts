/* ============================================================
   SURROUNDINGS — everything outside the walls: lawn, paving, the
   street with its terraces and traffic, trees, hedges and lamps.
   Upper floors look out over rooftops instead.
   Static scenery is merged by material, so the whole neighbourhood
   is a few dozen draw calls.
   ============================================================ */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SectionDef } from '../data/types';
import { sectionBounds, sectionEntry, DX, DZ } from '../engine/layout';
import { grassTexture, pavingTexture, stoneTexture, roadTexture, roofTexture, houseTexture, softBlob, shade } from './textures';
import type { Relief } from './textures';

export const PAINT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();

/** collects coloured shapes and merges them into one mesh */
export class Kit {
  private parts: THREE.BufferGeometry[] = [];
  add(geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number, o: { rx?: number; ry?: number; rz?: number; s?: [number, number, number]; fade?: number } = {}): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    if (geo instanceof THREE.CylinderGeometry && geo.parameters.radialSegments <= 4) g.computeVertexNormals(); // pitched roofs keep their edges
    m4.compose(v1.set(x, y, z), qt.setFromEuler(eu.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)), v2.set(...(o.s ?? [1, 1, 1])));
    g.applyMatrix4(m4);
    const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color(color), t = new THREE.Color();
    // foliage is lighter on top and darker underneath
    g.computeBoundingBox();
    const lo = g.boundingBox!.min.y, h = Math.max(0.001, g.boundingBox!.max.y - lo);
    for (let i = 0; i < p.count; i++) {
      t.copy(c).multiplyScalar(1 + (o.fade ?? 0) * ((p.getY(i) - lo) / h - 0.55));
      col[i * 3] = t.r; col[i * 3 + 1] = t.g; col[i * 3 + 2] = t.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.parts.push(g);
    return this;
  }
  box(w: number, h: number, d: number, color: string, x: number, y: number, z: number, ry = 0) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, { ry });
  }
  geometry(): THREE.BufferGeometry { const g = mergeGeometries(this.parts); for (const p of this.parts) p.dispose(); return g; }
  get empty() { return !this.parts.length; }
}
const ball = (d = 3) => new THREE.IcosahedronGeometry(1, d);
const cone = (r0: number, r1: number, h: number, n = 12) => new THREE.CylinderGeometry(r1, r0, h, n <= 4 ? n : Math.max(n, 12));

let trees: THREE.BufferGeometry[] | null = null;
/** four trees and two shrubs, shared by every museum */
function treeShapes(): THREE.BufferGeometry[] {
  if (trees) return trees;
  const T = '#7d5d41', out: THREE.BufferGeometry[] = [];
  const leafy = (a: string, b: string) => new Kit()
    .add(cone(0.15, 0.09, 0.9, 6), T, 0, 0.42, 0).add(cone(0.06, 0.03, 0.5, 5), T, 0.16, 0.8, 0, { rz: -0.7 })
    .add(ball(), a, 0, 1.32, 0, { s: [0.62, 0.56, 0.62], fade: 0.5 }).add(ball(), b, 0.42, 1.08, 0.12, { s: [0.4, 0.36, 0.4], fade: 0.5 })
    .add(ball(), b, -0.36, 1.14, -0.2, { s: [0.42, 0.38, 0.42], fade: 0.5 }).add(ball(), a, -0.08, 1.02, 0.4, { s: [0.38, 0.33, 0.38], fade: 0.5 })
    .add(ball(), b, 0.1, 1.74, -0.06, { s: [0.36, 0.32, 0.36], fade: 0.4 }).geometry();
  out.push(leafy('#6fa85a', '#86bb68'), leafy('#5c9660', '#74ab70'));
  // blossom
  out.push(leafy('#eaa8bd', '#f6c9d5'));
  const pine = new Kit().add(cone(0.12, 0.09, 0.5, 6), T, 0, 0.22, 0);
  [[0.62, 0.8, 0.72], [0.5, 0.72, 1.16], [0.36, 0.62, 1.56], [0.2, 0.5, 1.92]].forEach(([r, h, y], i) => pine.add(cone(r, 0, h, 8), i % 2 ? '#4f8a62' : '#437a57', 0, y, 0, { ry: i * 0.5, fade: 0.55 }));
  out.push(pine.geometry());
  const shrub = (a: string, dots: string | null) => {
    const k = new Kit().add(ball(), a, 0, 0.24, 0, { s: [0.42, 0.32, 0.42], fade: 0.6 }).add(ball(), a, 0.3, 0.17, 0.12, { s: [0.28, 0.22, 0.28], fade: 0.6 }).add(ball(), a, -0.26, 0.18, 0.1, { s: [0.3, 0.24, 0.3], fade: 0.6 });
    if (dots) for (let i = 0; i < 9; i++) k.add(ball(0), dots, Math.cos(i * 2.4) * 0.3, 0.36 + (i % 3) * 0.06, Math.sin(i * 2.4) * 0.28, { s: [0.05, 0.05, 0.05] });
    return k.geometry();
  };
  out.push(shrub('#6aa35a', '#f2f0e0'), shrub('#5f9a5c', '#ef8a92'));
  return (trees = out);
}
let cars: THREE.BufferGeometry[] | null = null;
function carShapes() {
  if (cars) return cars;
  cars = ['#d9574a', '#4a86c5', '#f0c24b', '#f3f0e8', '#5da27a'].map((c, i) => {
    const k = new Kit().box(2, 0.42, 0.92, c, 0, 0.2, 0).box(i === 3 ? 1.5 : 1.1, 0.4, 0.82, i === 3 ? c : '#34414f', i === 3 ? -0.2 : -0.08, 0.62, 0);
    if (i !== 3) k.box(1, 0.05, 0.84, c, -0.08, 1, 0);
    k.box(0.06, 0.12, 0.7, '#fff3c4', 1, 0.36, 0).box(0.06, 0.12, 0.7, '#b8322c', -1, 0.36, 0);
    for (const x of [-0.62, 0.62]) for (const z of [-0.44, 0.44]) k.add(new THREE.CylinderGeometry(0.21, 0.21, 0.14, 10), '#24262c', x, 0.21, z, { rx: Math.PI / 2 });
    return k.geometry();
  });
  return cars;
}

/** a flat textured rectangle, its texture laid out in world units so neighbours line up */
export function flat(w: number, d: number, tex: { map: THREE.Texture; span: number }, x: number, y: number, z: number): THREE.Mesh {
  const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + x) / tex.span, -(p.getZ(i) + z) / tex.span);
  const m = new THREE.Mesh(g, texMat(tex.map));
  m.position.set(x, y, z); m.receiveShadow = true; m.userData.ownGeo = true;
  return m;
}
const texMats = new Map<string, THREE.MeshStandardMaterial>();
export function texMat(map: THREE.Texture, color = '#ffffff'): THREE.MeshStandardMaterial {
  const k = map.uuid + color;
  let m = texMats.get(k);
  if (!m) {
    const r = map.userData as Relief;
    m = new THREE.MeshStandardMaterial({ map, color, normalMap: r.normal ?? null, roughness: r.rough ?? 0.9 });
    texMats.set(k, m);
  }
  return m;
}

export interface Surroundings {
  sway: { o: THREE.Object3D; phase: number; amp: number }[];
  cars: { o: THREE.Object3D; dir: number; speed: number; wait: number }[];
  clouds: THREE.Mesh[];
  /** 0 by day, 1 at dusk: lamps come on */
  setDusk: (k: number) => void;
}

export function buildSurroundings(env: THREE.Group, section: SectionDef, groundFloor: boolean, grass: string, seedText: string): Surroundings {
  const out: Surroundings = { sway: [], cars: [], clouds: [], setDusk: () => {} };
  const bd = sectionBounds(section);
  const w = bd.maxX - bd.minX, d = bd.maxZ - bd.minZ, cx = (bd.minX + bd.maxX) / 2, cz = (bd.minZ + bd.maxZ) / 2;
  let seed = 7;
  for (const ch of seedText) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const own = (m: THREE.Mesh) => { m.userData.ownGeo = true; env.add(m); return m; };
  const paint = (k: Kit, cast = true) => { if (k.empty) return; const m = own(new THREE.Mesh(k.geometry(), PAINT)); m.castShadow = cast; m.receiveShadow = true; };

  own(flat(260, 260, groundFloor ? grassTexture(grass) : roofTexture(), cx, -0.42, cz));
  // the plinth the building stands on: dressed stone, flush with the floor
  const slab = own(new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 0.41, d + 0.7), texMat(stoneTexture().map)));
  const uv = slab.geometry.attributes.uv, nr = slab.geometry.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(nr.getY(i)) > 0.5) uv.setXY(i, 0.1, 0.8);
    else uv.setXY(i, uv.getX(i) * Math.round((Math.abs(nr.getX(i)) > 0.5 ? d : w) / 2), uv.getY(i));
  }
  slab.position.set(cx, -0.215, cz); slab.receiveShadow = true; slab.castShadow = true;
  env.add(flat(w + 3, d + 3, pavingTexture(), cx, -0.4, cz));
  // rooms rarely fill the whole plot: the rest of the plinth is a paved terrace
  env.add(flat(w + 0.7, d + 0.7, pavingTexture(), cx, -0.007, cz));

  if (!groundFloor) {
    // plant and skylights on the roofs next door
    const k = new Kit();
    for (let i = 0; i < 14; i++) {
      const a = rand() * Math.PI * 2, x = cx + Math.cos(a) * (w / 2 + 4 + rand() * 7), z = cz + Math.sin(a) * (d / 2 + 4 + rand() * 7);
      if (rand() < 0.5) k.box(1.4, 0.7, 1, '#cfd6dc', x, -0.42, z).box(1.1, 0.06, 0.7, '#8d98a4', x, 0.28, z);
      else k.box(1.8, 0.24, 1.3, '#e9edf0', x, -0.42, z).box(1.5, 0.06, 1, '#9cc7dc', x, -0.18, z);
    }
    paint(k);
    return out;
  }

  const entry = sectionEntry(section);
  const lampSpots: THREE.Vector3[] = [];
  let away = (x: number, z: number) => { void x; void z; return true; };
  let inFront = false;                                 // of the last spot asked about: only low shrubs there, so the rooms stay in view
  if (entry) {
    const { door } = entry, ox = DX[door.side], oz = DZ[door.side];
    // a frame that looks out of the front door: +z is towards the street
    const f = new THREE.Group();
    f.position.set(door.x + 0.5 + ox * 0.5, 0, door.z + 0.5 + oz * 0.5);
    f.rotation.y = Math.atan2(ox, oz);
    f.updateMatrixWorld(true);
    env.add(f);
    const inv = f.matrixWorld.clone().invert(), p = new THREE.Vector3();
    away = (x, z) => { p.set(x, 0, z).applyMatrix4(inv); inFront = p.z > 0; return p.z < 4.4 && !(p.z > 0 && Math.abs(p.x) < 4.2); };
    const add = <T extends THREE.Object3D>(o: T) => { f.add(o); return o; };
    const k = new Kit();
    add(flat(1.7, 7, pavingTexture(), 0, -0.392, 3.4));
    k.box(0.1, 0.1, 5.2, '#b9b09f', -0.9, -0.42, 3.4).box(0.1, 0.1, 5.2, '#b9b09f', 0.9, -0.42, 3.4);
    add(flat(150, 1.7, pavingTexture(), 0, -0.394, 6.6)); add(flat(150, 1.7, pavingTexture(), 0, -0.394, 13));
    add(flat(150, 4.8, roadTexture(), 0, -0.405, 9.8));
    k.box(150, 0.07, 0.14, '#cbc3b2', 0, -0.42, 7.45).box(150, 0.07, 0.14, '#cbc3b2', 0, -0.42, 12.15);
    for (let x = -72; x < 74; x += 2.4) k.box(1.2, 0.012, 0.12, '#f1ead6', x, -0.405, 9.8);
    for (let i = -4; i < 5; i++) k.box(0.3, 0.012, 4, '#f1ead6', i * 0.55, -0.405, 9.8);   // a crossing opposite the door
    // steps, planters and a canopy at the door
    k.box(1.7, 0.14, 0.5, '#d9d1c1', 0, -0.42, 0.62).box(1.5, 0.28, 0.34, '#e4ddce', 0, -0.42, 0.4);
    for (const s of [-1, 1]) {
      k.box(0.46, 0.42, 0.46, '#c9714b', s * 1.18, -0.4, 0.95).box(0.52, 0.07, 0.52, '#d98a63', s * 1.18, -0.01, 0.95);
      k.add(ball(), '#5f9a5c', s * 1.18, 0.26, 0.95, { s: [0.27, 0.27, 0.27], fade: 0.6 }).add(ball(), '#6fae66', s * 1.18, 0.58, 0.95, { s: [0.19, 0.19, 0.19], fade: 0.6 });
    }
    // hedges and flower beds either side of the path
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) k.add(new THREE.BoxGeometry(1.1, 0.5, 0.5), i % 2 ? '#5f9857' : '#69a35f', s * (2.2 + i * 1.12), -0.18, 5.1, { fade: 0.5 });
      k.box(0.5, 0.08, 3, '#7a5a42', s * 1.35, -0.42, 3);
      for (let i = 0; i < 12; i++) k.add(ball(0), ['#ef6f7f', '#ffd65c', '#f7f3e6', '#b58be0'][i % 4], s * (1.35 + (rand() - 0.5) * 0.36), -0.24, 1.65 + i * 0.24, { s: [0.08, 0.08, 0.08] })
        .add(cone(0.02, 0.02, 0.16, 4), '#4f8a4a', s * 1.35, -0.32, 1.65 + i * 0.24);
    }
    // lamps along the pavement
    for (const x of [-14, -7, -1.9, 1.9, 7, 14]) {
      const z = Math.abs(x) < 3 ? 5.1 : 6.15;
      k.add(cone(0.12, 0.07, 0.2, 8), '#2e3a44', x, -0.32, z).add(cone(0.045, 0.035, 1.9, 6), '#2e3a44', x, 0.6, z).box(0.34, 0.04, 0.34, '#2e3a44', x, 1.83, z).add(cone(0.24, 0.02, 0.16, 4), '#2e3a44', x, 1.95, z, { ry: Math.PI / 4 });
      lampSpots.push(new THREE.Vector3(x, 1.68, z));
    }
    // benches to watch the traffic from
    for (const x of [-4.4, 4.4]) k.box(1.4, 0.06, 0.4, '#b98452', x, -0.08, 6.1).box(1.4, 0.3, 0.05, '#b98452', x, 0.06, 5.9).box(0.08, 0.32, 0.36, '#2e3a44', x - 0.55, -0.4, 6.1).box(0.08, 0.32, 0.36, '#2e3a44', x + 0.55, -0.4, 6.1);
    const km = add(new THREE.Mesh(k.geometry(), PAINT));
    km.userData.ownGeo = true; km.castShadow = true; km.receiveShadow = true;

    // the terrace across the road
    const fronts = new Map<number, THREE.BufferGeometry[]>(), roofs = new Kit();
    let x = -34;
    for (let i = 0; x < 34; i++) {
      const hw = 3.4 + rand() * 1.6, h = 3.1 + Math.floor(rand() * 3) * 0.7, dep = 3.6, tone = Math.floor(rand() * 6);
      const g = new THREE.BoxGeometry(hw, h, dep);
      g.translate(x + hw / 2, h / 2 - 0.42, 16.2);
      fronts.set(tone, [...(fronts.get(tone) ?? []), g]);
      const rc = ['#a8553f', '#6f7682', '#8a5a44', '#59697a'][Math.floor(rand() * 4)];
      const rx = x + hw / 2;
      if (rand() < 0.6) roofs.add(new THREE.CylinderGeometry(1, 1, hw + 0.2, 3), rc, rx, h - 0.42 + 0.44, 16.2, { rz: Math.PI / 2, rx: Math.PI / 2, s: [0.9, 1, 2.3] });
      else roofs.box(hw + 0.16, 0.2, dep + 0.2, '#e8e0cf', rx, h - 0.42, 16.2).box(hw - 0.3, 0.1, dep - 0.4, rc, rx, h - 0.28, 16.2);
      roofs.box(0.42, 0.9, 0.42, '#a5624c', rx + hw * 0.28, h - 0.1, 15.6);
      // a front door, and an awning on the shops
      roofs.box(0.8, 1.3, 0.1, ['#3f6b58', '#8c3a3a', '#3b4f73'][i % 3], rx - hw * 0.26, -0.42, 14.36);
      if (i % 2) for (let j = 0; j < 6; j++) roofs.add(new THREE.BoxGeometry(hw * 0.1, 0.05, 0.9), j % 2 ? '#fbf6ea' : '#c9574a', rx + (j - 1.2) * hw * 0.1, 1.05, 14, { rx: 0.35 });
      x += hw + (rand() < 0.2 ? 1.6 : 0.02);
    }
    for (const [tone, gs] of fronts) {
      const m = add(new THREE.Mesh(mergeGeometries(gs), texMat(houseTexture(tone))));
      m.userData.ownGeo = true; m.castShadow = false; m.receiveShadow = false;
    }
    const rm = add(new THREE.Mesh(roofs.geometry(), PAINT)); rm.userData.ownGeo = true;

    // traffic
    const shapes = carShapes();
    for (let i = 0; i < 4; i++) {
      const dir = i % 2 ? 1 : -1;
      const c = new THREE.Group();
      c.add(new THREE.Mesh(shapes[(i * 2 + Math.floor(rand() * 5)) % shapes.length], PAINT));
      const sh = new THREE.Mesh(BLOB_PLANE, SHADE); sh.scale.set(2.6, 1, 1.5); sh.position.y = 0.012; c.add(sh);
      c.rotation.y = dir > 0 ? 0 : Math.PI;
      c.position.set(-40 + rand() * 80, -0.4, dir > 0 ? 11 : 8.6);
      f.add(c);
      out.cars.push({ o: c, dir, speed: 3.4 + rand() * 2, wait: 0 });
    }
    // lamp glow
    const bulb = new THREE.MeshBasicMaterial({ color: 0xfff2cf });
    const halo = new THREE.MeshBasicMaterial({ map: softBlob(), color: 0xffc970, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const s of lampSpots) {
      const b = add(new THREE.Mesh(BULB, bulb)); b.position.copy(s);
      const h = add(new THREE.Mesh(BLOB_PLANE, halo)); h.scale.set(4.4, 1, 4.4); h.position.set(s.x, -0.375, s.z);
    }
    const day = new THREE.Color(0xe9e4d6), night = new THREE.Color(0xffd98a);
    out.setDusk = v => { bulb.color.lerpColors(day, night, v); halo.opacity = v * 0.6; };
  }

  // greenery scattered round the lot
  const shapes = treeShapes();
  const n = 16 + Math.floor((w + d) / 2);
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2;
    const x = cx + Math.cos(a) * (w / 2 + 4 + rand() * 9), z = cz + Math.sin(a) * (d / 2 + 4 + rand() * 9);
    const kind = rand(), sc = 0.85 + rand() * 0.75, turn = rand() * 6;
    if (!away(x, z)) continue;
    const which = inFront ? (kind < 0.5 ? 4 : 5) : kind < 0.3 ? 0 : kind < 0.5 ? 1 : kind < 0.58 ? 2 : kind < 0.74 ? 3 : kind < 0.88 ? 4 : 5;
    const t = new THREE.Mesh(shapes[which], PAINT);
    t.position.set(x, -0.42, z); t.scale.setScalar(sc); t.rotation.y = turn;
    t.castShadow = true; t.receiveShadow = true;
    env.add(t);
    if (which < 4) out.sway.push({ o: t, phase: rand() * 6, amp: 0.018 });
  }
  // the shade of clouds sliding over the lawn
  for (let i = 0; i < 3; i++) {
    const c = new THREE.Mesh(BLOB_PLANE, SHADE);
    c.scale.set(14 + rand() * 8, 1, 9 + rand() * 6);
    c.position.set(cx + (rand() - 0.5) * 50, -0.36, cz + (rand() - 0.5) * 34);
    env.add(c); out.clouds.push(c);
  }
  return out;
}
const BLOB_PLANE = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const BULB = new THREE.BoxGeometry(0.2, 0.24, 0.2);
const SHADE = new THREE.MeshBasicMaterial({ map: softBlob(), color: 0x1d2440, transparent: true, opacity: 0.16, depthWrite: false });
export { BLOB_PLANE, SHADE, shade };

export function stepSurroundings(s: Surroundings, dt: number, time: number) {
  for (const t of s.sway) { t.o.rotation.z = Math.sin(time * 1.1 + t.phase) * t.amp; t.o.rotation.x = Math.sin(time * 0.8 + t.phase * 2) * t.amp * 0.7; }
  for (const c of s.cars) {
    if (c.wait > 0) { c.wait -= dt; c.o.visible = c.wait <= 0; continue; }
    c.o.position.x += c.dir * c.speed * dt;
    c.o.children[0].position.y = Math.abs(Math.sin(time * 9 + c.speed)) * 0.012;
    if (Math.abs(c.o.position.x) > 46) { c.o.position.x = -c.dir * 45; c.wait = 1 + Math.random() * 7; c.speed = 3.4 + Math.random() * 2; }
  }
  for (const c of s.clouds) { c.position.x += dt * 0.55; c.position.z += dt * 0.2; if (c.position.x > 48) { c.position.x = -40; c.position.z -= 22; } }
}
