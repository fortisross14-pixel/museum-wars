/* ============================================================
   THUMBNAILS — small pictures of pieces and decor for the UI.
   Paintings use their canvas directly; 3D pieces are rendered
   once with a tiny offscreen renderer and cached as data URLs.
   ============================================================ */
import * as THREE from 'three';
import type { Artifact, DecorDef } from '../data/types';
import { paintingCanvas } from './paintings';
import { buildFloorArt, buildDecor } from './models';

const cache = new Map<string, string>();
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene;
let camera: THREE.OrthographicCamera;
let holder: THREE.Group;
const SIZE = 128;

function ensure() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  renderer.setPixelRatio(1.5);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8cbb8, 1.9));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.0);
  sun.position.set(3, 6, 5);
  scene.add(sun);
  holder = new THREE.Group();
  scene.add(holder);
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -50, 100);
}

function shoot(obj: THREE.Object3D, front: boolean): string {
  ensure();
  holder.clear();
  holder.add(obj);
  const b = new THREE.Box3().setFromObject(obj);
  const c = b.getCenter(new THREE.Vector3());
  const sz = b.getSize(new THREE.Vector3());
  const half = Math.max(sz.y, Math.hypot(sz.x, sz.z) * 0.8, 0.3) * 0.6;
  camera.left = -half; camera.right = half; camera.top = half; camera.bottom = -half;
  const dir = front ? new THREE.Vector3(0.35, 0.25, 1) : new THREE.Vector3(0.75, 0.62, 1);
  camera.position.copy(c).addScaledVector(dir.normalize(), 20);
  camera.lookAt(c);
  camera.updateProjectionMatrix();
  renderer!.render(scene, camera);
  const url = renderer!.domElement.toDataURL('image/png');
  holder.clear();
  return url;
}

export function artThumb(a: Artifact): string {
  const key = 'a' + a.id;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let url = '';
  try {
    url = a.type === 'Painting' ? paintingCanvas(a, 128).toDataURL('image/png') : shoot(buildFloorArt(a), false);
  } catch { /* fall back to an icon */ }
  cache.set(key, url);
  return url;
}

export function decorThumb(def: DecorDef): string {
  const key = 'd' + def.id;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let url = '';
  try { url = shoot(buildDecor(def), def.kind === 'wall'); } catch { /* fall back to an icon */ }
  cache.set(key, url);
  return url;
}
