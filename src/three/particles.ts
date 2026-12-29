/* ============================================================
   PARTICLES — dust, sparkles, water drops and leaves. One
   instanced mesh with a fixed pool: a single draw call.
   ============================================================ */
import * as THREE from 'three';

const MAX = 220;
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; g: number; life: number; max: number; size: number; spin: number; drag: number }
export type Burst = 'dust' | 'spark' | 'gold' | 'drop' | 'confetti' | 'glint';
const COLORS: Record<Burst, string[]> = {
  dust: ['#efe6d4', '#d9ccb4', '#fffaf0'], spark: ['#fff3c0', '#ffd866', '#ffffff'], gold: ['#ffcf4a', '#f0b23c', '#fff0b8'],
  drop: ['#d8f2ff', '#aee0f7'], confetti: ['#f0b23c', '#c8491f', '#2f9e63', '#5aa9e6', '#b07cd8', '#ff8fa3'], glint: ['#fffbe2', '#ffe08a'],
};

export class Particles {
  readonly mesh: THREE.InstancedMesh;
  private bits: (Bit | null)[] = Array.from({ length: MAX }, () => null);
  private next = 0;
  private live = 0;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler();
  private p = new THREE.Vector3(); private s = new THREE.Vector3(); private c = new THREE.Color();
  constructor() {
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.92 }), MAX);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.visible = false;
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) { this.mesh.setMatrixAt(i, this.m); this.mesh.setColorAt(i, this.c); }
  }
  burst(kind: Burst, x: number, y: number, z: number, n: number, spread = 0.4) {
    const cols = COLORS[kind], R = Math.random;
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, k = this.next;
      this.next = (this.next + 1) % MAX;
      const out = kind === 'dust' ? 1.1 + R() * 0.8 : kind === 'drop' ? 0.25 + R() * 0.25 : 0.5 + R() * 1.1;
      const up = kind === 'dust' ? 0.3 + R() * 0.5 : kind === 'drop' ? 1.5 + R() * 0.5 : kind === 'glint' ? 0.25 + R() * 0.3 : 1.6 + R() * 1.6;
      const life = kind === 'glint' ? 0.7 + R() * 0.5 : kind === 'drop' ? 0.75 : kind === 'confetti' ? 1.5 + R() * 0.7 : 0.6 + R() * 0.5;
      if (!this.bits[k]) this.live++;
      this.bits[k] = {
        x: x + Math.cos(a) * spread * (kind === 'dust' ? 1 : R()), y, z: z + Math.sin(a) * spread * (kind === 'dust' ? 1 : R()),
        vx: Math.cos(a) * out * (kind === 'glint' ? 0.1 : 1), vz: Math.sin(a) * out * (kind === 'glint' ? 0.1 : 1), vy: up,
        g: kind === 'glint' ? 0 : kind === 'dust' ? 0.5 : 4.6, drag: kind === 'dust' ? 3.4 : kind === 'confetti' ? 1.6 : 0.3,
        life, max: life, size: (kind === 'dust' ? 0.075 : kind === 'drop' ? 0.028 : kind === 'glint' ? 0.04 : 0.05) * (0.6 + R() * 0.8), spin: (R() - 0.5) * 12,
      };
      this.mesh.setColorAt(k, this.c.set(cols[Math.floor(R() * cols.length)]));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  step(dt: number) {
    this.mesh.visible = this.live > 0;
    if (!this.live) return;
    for (let i = 0; i < MAX; i++) {
      const b = this.bits[i];
      if (!b) continue;
      b.life -= dt;
      if (b.life <= 0) { this.bits[i] = null; this.live--; this.m.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, this.m); continue; }
      const k = Math.exp(-b.drag * dt);
      b.vx *= k; b.vz *= k; b.vy = b.vy * k - b.g * dt;
      b.x += b.vx * dt; b.y = Math.max(0.02, b.y + b.vy * dt); b.z += b.vz * dt;
      const t = b.life / b.max, sz = b.size * Math.sin(Math.min(1, (1 - t) * 6 + 0.2) * Math.PI / 2) * Math.min(1, t * 2.2);
      this.q.setFromEuler(this.e.set(b.spin * t, b.spin * t * 0.7, 0));
      this.mesh.setMatrixAt(i, this.m.compose(this.p.set(b.x, b.y, b.z), this.q, this.s.setScalar(sz)));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
