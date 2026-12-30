/* ============================================================
   PLOTS — the lawn your own wing grows on: pegged-out grass, a
   building site with its crane, and what is laid into the floor
   and set along the walls of each kind of hall.
   ============================================================ */
import * as THREE from 'three';
import type { HallId } from '../data/wing';
/** as high as every other wall (view.ts) */
const WALL_H = 2.4;
import { Kit, PAINT, flat } from './surroundings';
import { grassTexture, pavingTexture } from './textures';

const SIZE = 10;
const mesh = (k: Kit) => { const m = new THREE.Mesh(k.geometry(), PAINT); m.castShadow = m.receiveShadow = true; m.userData.ownGeo = true; return m; };

/** a plot nobody has built on, centred on x,z. `open` ones are pegged out, ready to build. */
export function lawn(x: number, z: number, grass: string, open: boolean, seed: number): THREE.Group {
  const g = new THREE.Group(), k = new Kit(), e = SIZE / 2 - 0.35;
  g.add(flat(SIZE, SIZE, grassTexture(grass), x, 0.004, z));
  if (open) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.09, 0.62, 0.09, '#b98a55', x + sx * e, 0, z + sz * e).box(0.1, 0.12, 0.1, '#e0583f', x + sx * e, 0.6, z + sz * e);
    for (const s of [-1, 1]) k.box(e * 2, 0.025, 0.025, '#f6efdc', x, 0.5, z + s * e).box(0.025, 0.025, e * 2, '#f6efdc', x + s * e, 0.5, z);
  } else {
    const ball = new THREE.IcosahedronGeometry(1, 2);
    for (let i = 0; i < 5; i++) {
      const a = seed * 1.7 + i * 2.4, r = 1.4 + ((seed * 7 + i * 5) % 9) * 0.28, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      k.add(ball, i % 2 ? '#6aa35a' : '#5f9a5c', px, 0.2, pz, { s: [0.4, 0.3, 0.4], fade: 0.6 });
      for (let j = 0; j < 5; j++) k.add(ball, ['#f2f0e0', '#ef8a92', '#f3c94f'][(i + seed) % 3], px + Math.cos(j * 1.3) * 0.3, 0.38 + (j % 2) * 0.06, pz + Math.sin(j * 1.3) * 0.28, { s: [0.06, 0.06, 0.06] });
    }
  }
  g.add(mesh(k));
  return g;
}

/** builders at work: `k` runs from 0, the ground just broken, to 1. The arm of the crane is returned to be swung round. */
export function site(x: number, z: number, k: number): { group: THREE.Group; arm: THREE.Object3D } {
  const g = new THREE.Group(), b = new Kit(), e = SIZE / 2 - 0.5, h = 0.5 + k * (WALL_H - 0.5);
  g.add(flat(SIZE, SIZE, pavingTexture(), x, 0.004, z));
  b.box(SIZE - 0.6, 0.05, SIZE - 0.6, '#b59a74', x, 0, z);
  // walls going up course by course, each a little behind the last
  [[0, -e, 1], [-e, 0, 0], [e, 0, 0], [0, e, 1]].forEach(([dx, dz, along], i) => {
    const wh = Math.max(0.25, h - i * 0.35), w = SIZE - 1;
    if (along) b.box(i === 3 ? w * 0.36 : w, wh, 0.24, '#cf8a63', i === 3 ? x - w * 0.32 : x, 0.05, z + dz); else b.box(0.24, wh, w, '#c67f59', x + dx, 0.05, z);
    if (i === 3) b.box(w * 0.36, wh, 0.24, '#cf8a63', x + w * 0.32, 0.05, z + dz);
  });
  // scaffolding along the back
  for (let i = 0; i <= 4; i++) { const px = x - e + 0.4 + i * (e * 2 - 0.8) / 4; b.box(0.06, WALL_H + 0.7, 0.06, '#e9b23c', px, 0, z - e + 0.55).box(0.06, WALL_H + 0.7, 0.06, '#e9b23c', px, 0, z - e + 1.15); }
  for (const y of [1, 2]) b.box(e * 2 - 0.6, 0.06, 0.62, '#c79a63', x, y, z - e + 0.85);
  // bricks, planks, a heap of sand, a barrow
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3 - i; j++) b.box(0.5, 0.22, 0.3, i % 2 ? '#c4734f' : '#d58a64', x + 2.2 + j * 0.54 + i * 0.27, 0.05 + i * 0.23, z + 2.6);
  for (let i = 0; i < 4; i++) b.box(1.9, 0.07, 0.24, '#d9b27c', x - 2.6, 0.05 + i * 0.08, z + 2.4 + (i % 2) * 0.1, 0.1 * i);
  b.add(new THREE.CylinderGeometry(0.05, 0.9, 0.6, 16), '#e6cf94', x - 0.4, 0.35, z + 2.7);
  // the crane's mast
  const cx = x + 1.6, cz = z - 1.2, top = 5.4;
  b.box(1.2, 0.25, 1.2, '#8d98a4', cx, 0.05, cz).box(0.34, top, 0.34, '#f0b23c', cx, 0.2, cz);
  for (let y = 0.7; y < top; y += 0.7) b.box(0.4, 0.05, 0.4, '#c98d22', cx, y, cz);
  g.add(mesh(b));
  const a = new Kit().box(0.7, 0.6, 0.7, '#f7d06a', 0, 0, 0).box(5.2, 0.22, 0.26, '#f0b23c', 2.4, 0.6, 0).box(1.8, 0.22, 0.26, '#f0b23c', -1, 0.6, 0).box(0.7, 0.5, 0.5, '#6b7480', -1.6, 0.2, 0)
    .box(0.04, 2.2, 0.04, '#3c4048', 4.1, -1.6, 0).box(0.9, 0.3, 0.4, '#d58a64', 4.1, -1.9, 0);
  const arm = mesh(a); arm.position.set(cx, top + 0.2, cz); g.add(arm);
  return { group: g, arm };
}

/* --- what each kind of hall has in its floor ------------------------------- */
const inlays = new Map<HallId, THREE.Material>();
function inlayMat(kind: HallId) {
  const hit = inlays.get(kind);
  if (hit) return hit;
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d')!, m = N / 2, ring = (r: number, w: number, col: string) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(m, m, r, 0, 7); g.stroke(); };
  if (kind === 'round') {
    // a compass star in brass and dark stone
    ring(216, 16, '#7c2f35'); ring(200, 5, '#d8ab4d'); ring(232, 5, '#d8ab4d'); ring(76, 5, '#d8ab4d');
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8, long = i % 4 === 0 ? 192 : i % 2 === 0 ? 150 : 108;
      for (const s of [-1, 1]) { g.fillStyle = s > 0 ? '#7c2f35' : '#d8ab4d'; g.beginPath(); g.moveTo(m, m); g.lineTo(m + Math.cos(a + s * 0.17) * 54, m + Math.sin(a + s * 0.17) * 54); g.lineTo(m + Math.cos(a) * long, m + Math.sin(a) * long); g.fill(); }
    }
  } else if (kind === 'glass') {
    // the sun through the roof: the shadow of its bars, slanting across the floor
    g.fillStyle = 'rgba(70,92,120,.26)'; g.fillRect(16, 16, N - 32, N - 32); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
    for (let i = -1; i < 6; i++) for (let j = 0; j < 5; j++) { g.beginPath(); const x = 24 + i * 96 + j * 14, y = 26 + j * 93; g.moveTo(x + 14, y); g.lineTo(x + 100, y); g.lineTo(x + 86 + 28, y + 84); g.lineTo(x + 28, y + 84); g.fill(); }
    g.globalCompositeOperation = 'source-over';
  } else {
    // steel plates, bolted down, and a painted line
    g.strokeStyle = '#5b6672'; g.lineWidth = 34; g.strokeRect(20, 20, N - 40, N - 40);
    g.strokeStyle = '#e0b13f'; g.lineWidth = 5; g.strokeRect(46, 46, N - 92, N - 92);
    g.fillStyle = '#aab4be'; for (let i = 0; i <= 12; i++) for (const [x, y] of [[20 + i * 39.3, 20], [20 + i * 39.3, N - 20], [20, 20 + i * 39.3], [N - 20, 20 + i * 39.3]]) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
  inlays.set(kind, mat);
  return mat;
}
const SHEET = new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2);
export function inlay(kind: HallId, x: number, z: number): THREE.Mesh | null {
  if (kind === 'plain') return null;
  const m = new THREE.Mesh(SHEET, inlayMat(kind));
  m.position.set(x, 0.003, z); m.receiveShadow = true;
  return m;
}

/* --- and along its walls ---------------------------------------------------- */
export const PANE = new THREE.MeshStandardMaterial({ color: 0xbfe4ee, transparent: true, opacity: 0.3, roughness: 0.06, metalness: 0.15, depthWrite: false });
export const FRAME = new THREE.MeshStandardMaterial({ color: 0xf4f6f4, roughness: 0.45, metalness: 0.2 });
export const STEEL = new THREE.MeshStandardMaterial({ color: 0x707b87, roughness: 0.38, metalness: 0.65 });
const ribs = new Map<string, THREE.BufferGeometry>();
/** the bars of a glass wall, or the ribs of a vault's, for a stretch `n` metres long */
export function wallBars(kind: 'glass' | 'vault', n: number): THREE.BufferGeometry {
  const key = kind + n;
  let g = ribs.get(key);
  if (!g) {
    const k = new Kit(), step = kind === 'glass' ? 1 : 2, count = Math.max(1, Math.round(n / step)), w = kind === 'glass' ? 0.07 : 0.2, d = kind === 'glass' ? 0.18 : 0.165;
    for (let i = 0; i <= count; i++) k.box(w, WALL_H, d, '#ffffff', Math.max(-n / 2 + w / 2, Math.min(n / 2 - w / 2, -n / 2 + i * n / count)), 0, d / 2 - 0.02);
    for (const y of kind === 'glass' ? [0, 0.95, WALL_H - 0.09] : [0, WALL_H - 0.18]) k.box(n, kind === 'glass' ? 0.08 : 0.18, d, '#ffffff', 0, y, d / 2 - 0.02);
    ribs.set(key, g = k.geometry());
  }
  return g;
}
