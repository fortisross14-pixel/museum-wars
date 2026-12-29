/* ============================================================
   SCULPT — clay for statues.
   Rounded lumps are pressed together into one smooth body (a
   distance field), which is then skinned with a mesh. Shoulders
   run into arms and cloth falls in folds, as if carved from one
   block, instead of looking like parts stuck together.
   ============================================================ */
import * as THREE from 'three';

export type P3 = readonly [number, number, number];
interface Lump {
  /** distance from a point to the surface of this lump, near enough */
  d: (x: number, y: number, z: number) => number;
  lo: P3; hi: P3;
  /** how softly it runs into its neighbours; below zero it is scooped out instead */
  k: number;
}

export class Clay {
  private lumps: Lump[] = [];
  get empty() { return !this.lumps.length; }

  /** a rounded rod from a to b */
  rod(a: P3, b: P3, ra: number, rb: number, k = 0.03): this {
    const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz || 1e-9, R = Math.max(ra, rb);
    this.lumps.push({
      k, lo: [Math.min(a[0], b[0]) - R, Math.min(a[1], b[1]) - R, Math.min(a[2], b[2]) - R], hi: [Math.max(a[0], b[0]) + R, Math.max(a[1], b[1]) + R, Math.max(a[2], b[2]) + R],
      d: (x, y, z) => {
        const px = x - a[0], py = y - a[1], pz = z - a[2], t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / l2));
        return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
      },
    });
    return this;
  }
  /** several rods end to end; one radius for each point */
  chain(pts: P3[], r: number[], k = 0.03): this {
    for (let i = 1; i < pts.length; i++) this.rod(pts[i - 1], pts[i], r[i - 1], r[i], k);
    return this;
  }
  /** an egg: its middle and its three half-widths */
  egg(c: P3, r: P3, k = 0.03): this {
    const m = Math.min(r[0], r[1], r[2]);
    this.lumps.push({
      k, lo: [c[0] - r[0], c[1] - r[1], c[2] - r[2]], hi: [c[0] + r[0], c[1] + r[1], c[2] + r[2]],
      d: (x, y, z) => (Math.hypot((x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]) - 1) * m,
    });
    return this;
  }
  ball(c: P3, r: number, k = 0.03): this { return this.egg(c, [r, r, r], k); }
  /** scoop a hollow */
  carve(c: P3, r: P3, k = 0.01): this { this.egg(c, r); this.lumps[this.lumps.length - 1].k = -k; return this; }
  /** cloth hanging in folds round an upright line: [height, radius] at the hem and at the top */
  cloth(at: readonly [number, number], hem: readonly [number, number], top: readonly [number, number], o: { flat?: number; folds?: number; deep?: number; turn?: number; swirl?: number; k?: number } = {}): this {
    const { flat = 0.78, folds = 12, deep = 0.12, turn = 0, swirl = 0.8, k = 0.02 } = o, R = Math.max(hem[1], top[1]) * (1 + deep), h = top[0] - hem[0];
    this.lumps.push({
      k, lo: [at[0] - R, hem[0], at[1] - R], hi: [at[0] + R, top[0], at[1] + R],
      d: (x, y, z) => {
        const px = x - at[0], pz = (z - at[1]) / flat, t = Math.max(0, Math.min(1, (y - hem[0]) / h)), a = Math.atan2(px, pz);
        const wave = Math.sin(a * folds + turn + t * swirl * 2) * 0.7 + Math.sin(a * (folds * 0.5 + 0.5 | 0) + turn * 2.3 - t * swirl) * 0.4;
        const r = (hem[1] + (top[1] - hem[1]) * (1 - (1 - t) ** 1.5)) * (1 + deep * wave * (1 - t * 0.75));
        return Math.max((Math.hypot(px, pz) - r) * 0.62, hem[0] - y, y - top[0]);
      },
    });
    return this;
  }

  private at(x: number, y: number, z: number): number {
    let v = 1;
    for (const l of this.lumps) {
      const s = Math.abs(l.k) + 0.03;
      if (x < l.lo[0] - s || x > l.hi[0] + s || y < l.lo[1] - s || y > l.hi[1] + s || z < l.lo[2] - s || z > l.hi[2] + s) continue;
      v = blend(v, l.d(x, y, z), l.k);
    }
    return v;
  }

  /** skin the clay; `cell` is the size of its smallest facets */
  skin(cell: number): THREE.BufferGeometry {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const l of this.lumps) if (l.k >= 0) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], l.lo[i]); hi[i] = Math.max(hi[i], l.hi[i]); }
    const pad = cell * 2.5, n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i] + pad * 2) / cell) + 1), o = lo.map(v => v - pad);
    const [nx, ny, nz] = n, f = new Float32Array(nx * ny * nz).fill(1), id = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
    for (const l of this.lumps) {
      const s = Math.abs(l.k) + cell * 2, a = [0, 1, 2].map(i => Math.max(0, Math.floor((l.lo[i] - s - o[i]) / cell))), b = [0, 1, 2].map(i => Math.min(n[i] - 1, Math.ceil((l.hi[i] + s - o[i]) / cell)));
      for (let k = a[2]; k <= b[2]; k++) for (let j = a[1]; j <= b[1]; j++) for (let i = a[0]; i <= b[0]; i++) {
        const q = id(i, j, k);
        f[q] = blend(f[q], l.d(o[0] + i * cell, o[1] + j * cell, o[2] + k * cell), l.k);
      }
    }
    // one point in every cell the surface passes through, then a face across every edge it cuts
    const where = new Int32Array(nx * ny * nz).fill(-1), pt: number[] = [], nor: number[] = [];
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let inside = 0, c = 0, x = 0, y = 0, z = 0;
      for (let q = 0; q < 8; q++) if (f[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))] < 0) inside++;
      if (inside === 0 || inside === 8) continue;
      for (let q = 0; q < 8; q++) for (const bit of [1, 2, 4]) {
        if (q & bit) continue;
        const a = f[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))], w = q | bit, b = f[id(i + (w & 1), j + (w >> 1 & 1), k + (w >> 2))];
        if (a < 0 === b < 0) continue;
        const t = a / (a - b);
        x += (q & 1) + (bit === 1 ? t : 0); y += (q >> 1 & 1) + (bit === 2 ? t : 0); z += (q >> 2) + (bit === 4 ? t : 0); c++;
      }
      x = o[0] + (i + x / c) * cell; y = o[1] + (j + y / c) * cell; z = o[2] + (k + z / c) * cell;
      where[id(i, j, k)] = pt.length / 3;
      pt.push(x, y, z);
      const e = cell * 0.5, gx = this.at(x + e, y, z) - this.at(x - e, y, z), gy = this.at(x, y + e, z) - this.at(x, y - e, z), gz = this.at(x, y, z + e) - this.at(x, y, z - e), l = Math.hypot(gx, gy, gz) || 1;
      nor.push(gx / l, gy / l, gz / l);
    }
    const idx: number[] = [], step = [1, nx, nx * ny];
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const q = id(i, j, k), s = f[q] < 0;
      for (let ax = 0; ax < 3; ax++) {
        if (f[q + step[ax]] < 0 === s) continue;
        const u = step[(ax + 1) % 3], v = step[(ax + 2) % 3], a = where[q - u - v], b = where[q - v], c = where[q], d = where[q - u];
        if (a < 0 || b < 0 || c < 0 || d < 0) continue;
        if (s) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pt, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    return g;
  }
}
/** two lumps pressed together, with a fillet k wide (or one scooped out of the other) */
function blend(a: number, b: number, k: number): number {
  if (k < 0) { const h = Math.max(-k - Math.abs(a + b), 0) / -k; return Math.max(a, -b) + h * h * -k * 0.25; }
  if (k === 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
