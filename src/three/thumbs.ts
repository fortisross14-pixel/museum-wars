/* ============================================================
   THUMBNAILS — small pictures of pieces and decor for the UI.
   Paintings use their canvas directly; 3D pieces are rendered
   once with a tiny offscreen renderer and cached as data URLs.
   ============================================================ */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Artifact, DecorDef } from '../data/types';
import { paintingCanvas } from './paintings';
import { buildFloorArt } from './models';
import { buildFurniture } from './furniture';

const cache = new Map<string, string>();
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene;
let camera: THREE.OrthographicCamera;
let holder: THREE.Group;
const SIZE = 128;

let idleTimer: ReturnType<typeof setTimeout> | null = null;

function ensure() {
  if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  renderer.setPixelRatio(1.5);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.7;
  pm.dispose();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8cbb8, 1.9));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.0);
  sun.position.set(3, 6, 5);
  scene.add(sun);
  holder = new THREE.Group();
  scene.add(holder);
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -50, 100);
}
/** give the second GL context (and its copies of every mesh) back once the lists are quiet */
function releaseLater() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    idleTimer = null;
    if (!renderer) return;
    renderer.dispose();
    renderer.forceContextLoss();
    renderer = null;
  }, 2500);
}

function shoot(obj: THREE.Object3D, front: boolean): string {
  ensure();
  if (renderer!.getContext().isContextLost()) { renderer!.dispose(); renderer = null; throw new Error('context lost'); }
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

/* --- a queue, so opening a long list never freezes the game ----------- */
type Job = { key: string; make: () => string };
const queue: Job[] = [];
const queued = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;
let pumping = false;

export const subscribeThumbs = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const thumbsVersion = () => version;

function pump() {
  if (pumping) return;
  pumping = true;
  requestAnimationFrame(function step() {
    const until = performance.now() + 8;          // a few per frame, never a long stall
    let done = 0;
    while (queue.length && (done === 0 || performance.now() < until)) {
      const job = queue.shift()!;
      queued.delete(job.key);
      let url = '';
      try { url = job.make(); } catch { /* keep the icon; try again next time it is asked for */ }
      if (url) cache.set(job.key, url);
      done++;
    }
    if (done) { version++; for (const l of listeners) l(); }
    if (queue.length) requestAnimationFrame(step);
    else { pumping = false; releaseLater(); }
  });
}
function get(key: string, make: () => string): string {
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  if (!queued.has(key)) { queued.add(key); queue.push({ key, make }); pump(); }
  return '';
}

export function artThumb(a: Artifact): string {
  return get('a' + a.id, () =>
    a.type === 'Painting' ? paintingCanvas(a, 128).toDataURL('image/png') : shoot(buildFloorArt(a), false));
}

export function decorThumb(def: DecorDef): string {
  return get('d' + def.id, () => shoot(buildFurniture(def), def.kind === 'wall'));
}
