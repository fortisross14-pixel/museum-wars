/* ============================================================
   FURNITURE — display stands, the newer amenities and staff.
   Stands are built w x d tiles around the origin (before turning);
   pieces are placed on them by the view at `standTop`.
   ============================================================ */
import * as THREE from 'three';
import type { DecorDef } from '../data/types';
import { buildDecor } from './models';

const mats = new Map<number, THREE.MeshLambertMaterial>();
function mat(color: number): THREE.MeshLambertMaterial {
  let m = mats.get(color);
  if (!m) { m = new THREE.MeshLambertMaterial({ color, flatShading: true }); mats.set(color, m); }
  return m;
}
const GLASS = new THREE.MeshLambertMaterial({ color: 0xcfe8f0, transparent: true, opacity: 0.2, depthWrite: false });
const geos = new Map<string, THREE.BufferGeometry>();
function boxGeo(w: number, h: number, d: number) {
  const k = `b${w}|${h}|${d}`;
  let g = geos.get(k);
  if (!g) { g = new THREE.BoxGeometry(w, h, d); geos.set(k, g); }
  return g;
}
function cylGeo(rt: number, rb: number, h: number, seg = 8) {
  const k = `c${rt}|${rb}|${h}|${seg}`;
  let g = geos.get(k);
  if (!g) { g = new THREE.CylinderGeometry(rt, rb, h, seg); geos.set(k, g); }
  return g;
}
/** a box sitting on y, centred on x,z */
function box(g: THREE.Object3D, w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(boxGeo(w, h, d), mat(color));
  m.position.set(x, y + h / 2, z);
  m.castShadow = true; m.receiveShadow = true;
  g.add(m);
  return m;
}
function cyl(g: THREE.Object3D, rt: number, rb: number, h: number, color: number, x = 0, y = 0, z = 0, seg = 8): THREE.Mesh {
  const m = new THREE.Mesh(cylGeo(rt, rb, h, seg), mat(color));
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  g.add(m);
  return m;
}
function glass(g: THREE.Object3D, w: number, h: number, d: number, y: number) {
  const m = new THREE.Mesh(boxGeo(w, h, d), GLASS);
  m.position.set(0, y + h / 2, 0);
  m.renderOrder = 2;
  g.add(m);
  const t = 0.03, post = 0x3a4650;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, t, h, t, post, sx * (w / 2 - t / 2), y, sz * (d / 2 - t / 2));
  for (const sz of [-1, 1]) box(g, w, t, t, post, 0, y + h - t, sz * (d / 2 - t / 2));
  for (const sx of [-1, 1]) box(g, t, t, d, post, sx * (w / 2 - t / 2), y + h - t, 0);
}

/** the height of the surface pieces stand on */
export const STAND_TOP: Record<string, number> = {
  pedestal: 0.9, table_case: 0.74, vitrine: 0.72, island_case: 0.66, plinth: 0.3,
};
/** how big a piece may be in each stand: [footprint, height] */
export const STAND_FIT: Record<string, [number, number]> = {
  pedestal: [0.6, 0.85], table_case: [0.62, 0.36], vitrine: [0.66, 0.74], island_case: [0.6, 0.7], plinth: [1.45, 1.95],
};

function stand(id: string): THREE.Group | null {
  const g = new THREE.Group();
  const stone = 0xf2eee6, trim = 0xd9d2c2, wood = 0x7a5433, woodDk = 0x5a3a24, navy = 0x3d4f6e, felt = 0x6f8f7d;
  switch (id) {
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

/** any piece of furniture: display stands and the newer items are built here, the rest by the model library */
export function buildFurniture(def: DecorDef): THREE.Group {
  const own = stand(def.id);
  if (own) return own;
  const g = buildDecor(def);
  if (!def.scale) return g;
  const wrap = new THREE.Group();
  g.scale.set(def.scale[0], def.scale[1], def.scale[2]);
  wrap.add(g);
  return wrap;
}

/** a member of staff: uniformed, with hip-pivoted legs for walking */
export function buildStaff(role: 'guards' | 'janitors'): { group: THREE.Group; legL: THREE.Object3D; legR: THREE.Object3D; body: THREE.Object3D } {
  const group = new THREE.Group();
  const uniform = role === 'guards' ? 0x26365c : 0x2f8f83, dark = role === 'guards' ? 0x1a2540 : 0x1f5f58;
  const body = new THREE.Group();
  box(body, 0.24, 0.26, 0.16, uniform, 0, 0.24);
  box(body, 0.25, 0.04, 0.17, role === 'guards' ? 0x111827 : 0xf2eee6, 0, 0.24);       // belt / apron tie
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 1), mat(0xe8b88f));
  head.position.y = 0.6; head.castShadow = true;
  body.add(head);
  if (role === 'guards') {
    cyl(body, 0.105, 0.11, 0.05, dark, 0, 0.66, 0, 8);
    box(body, 0.14, 0.015, 0.08, dark, 0, 0.655, 0.1);
    box(body, 0.05, 0.05, 0.01, 0xf0b23c, 0.06, 0.4, 0.085);                             // badge
  } else {
    cyl(body, 0.105, 0.105, 0.035, 0xf2eee6, 0, 0.67, 0, 8);
    cyl(body, 0.012, 0.012, 0.62, 0x8a6a4a, 0.17, 0.02, 0.06, 5);                        // mop handle
    box(body, 0.14, 0.04, 0.08, 0xdfe6ea, 0.17, 0, 0.06);
  }
  group.add(body);
  const legs: THREE.Group[] = [];
  for (const x of [-0.06, 0.06]) {
    const hip = new THREE.Group();
    hip.position.set(x, 0.24, 0);
    box(hip, 0.09, 0.24, 0.1, dark, 0, -0.24);
    group.add(hip);
    legs.push(hip);
  }
  return { group, legL: legs[0], legR: legs[1], body };
}
