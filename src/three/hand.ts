/* ============================================================
   HAND — the thing the player is holding.
   Pick a bench and it appears in the room. Tap or drag to move it
   about, turn it, and nothing is bought until Place is pressed.
   Where it cannot go it shows red, and `ui.aim` says why.
   ============================================================ */
import * as THREE from 'three';
import type { DecorDef, Placement, SectionDef, Side } from '../data/types';
import { DECOR_BY_ID, slotOffsets } from '../data/decor';
import { placementKind, wallSpan, floorSize } from '../data/styles';
import { S, ui, setUi } from '../engine/store';
import type { Placing } from '../engine/store';
import { canSwap, dims, floorSpots, footCenter, fmt, slotSpots, tryFloor, tryWall, wallSpots } from '../engine/game';
import type { Spot } from '../engine/game';
import { art, isHome } from '../engine/econ';
import { CELL, alongX, hangY, roomAt, roomGeo, roomsIn, wallAt } from '../engine/layout';
import { buildArtObject, buildWallArt } from './models';
import { STAND_TOP, buildFurniture } from './furniture';
import { PLACES, PLACE_W, placeAt, practice } from '../engine/practice';

type Point = { x: number; z: number };
export interface HandHost {
  section(): SectionDef | undefined;
  /** where the middle of a stretch of wall is, just proud of its face */
  wallPoint(x: number, z: number, side: Side, span: number, y: number, out: THREE.Vector3): THREE.Vector3;
  /** is that wall standing up, so that things can be seen on it? */
  wallUp(roomId: string, x: number, z: number, side: Side): boolean;
  /** the raised wall under the pointer, and where on it */
  wallHit(ray: THREE.Raycaster): { roomId: string; side: Side; at: THREE.Vector3 } | null;
  /** screen position of a point, in the same pixels as pointer events */
  screen(v: THREE.Vector3): { x: number; y: number };
  sideRot: Record<Side, number>;
  scaleFor(o: THREE.Object3D, artId: string, span: number, salon: boolean): void;
  /** the thing as it stands in the museum, while it is being moved */
  standing(uid: number): THREE.Object3D | undefined;
  hung(artId: string): THREE.Object3D | undefined;
}

const flat = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
const OK = flat(0x35d07f, 0.55), NO = flat(0xff4b3e, 0.55), EDGE_OK = flat(0xffffff, 0.95), EDGE_NO = flat(0xffd9d4, 0.95);
const RED = new THREE.MeshBasicMaterial({ color: 0xe5402f, transparent: true, opacity: 0.6, depthWrite: false });
const SLOT = flat(0xffc233, 0.8);
const LINES = new THREE.LineBasicMaterial({ color: 0x1d2430, transparent: true, opacity: 0.13, depthWrite: false });
const KEEP = flat(0xff6b4a, 0.2);
const PLANE = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const UPRIGHT = new THREE.PlaneGeometry(1, 1);
const SLOT_GEO = new THREE.BoxGeometry(0.5, 0.05, 0.5);
/** an arrow on the floor: which way the front faces */
const ARROW = (() => {
  const s = new THREE.Shape([[0, 0.17], [0.2, 0], [0.09, 0], [0.09, -0.12], [-0.09, -0.12], [-0.09, 0], [-0.2, 0]].map(([x, y]) => new THREE.Vector2(x, -y)));
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
})();
const NEAR: [number, number][] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
/** the side of the footprint a thing's back is on, for each quarter turn */
const BACK: Side[] = ['N', 'W', 'S', 'E'];
const salonIn = (roomId: string) => S().rooms[roomId]?.way === 'salon';
const snap = (v: number) => Math.round(v / CELL) * CELL;

/** things with a front that belong against a wall */
export const hasBack = (def: DecorDef) => def.kind === 'floor' && !def.island && (!!def.gear || !!def.slots || !!def.themed || def.id === 'sofa');
/** how much of the back of a thing would be against a wall, 0..1 */
function backing(roomId: string, x: number, z: number, w: number, d: number, rot: number): number {
  const side = BACK[rot % 4], ax = alongX(side), len = ax ? w : d;
  let n = 0;
  for (let i = 0; i < len; i += CELL) {
    const wall = wallAt(roomId, ax ? x + i : side === 'W' ? x : x + w - CELL, ax ? (side === 'N' ? z : z + d - CELL) : z + i, side);
    if (wall && !wall.door) n += CELL;
  }
  return n / len;
}

export class Hand {
  readonly group = new THREE.Group();
  private host: HandHost;
  private model: THREE.Object3D | null = null;
  private worn = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private plate = new THREE.Group();
  private marks = new THREE.Group();
  private guide = new THREE.Group();
  private pl: Placing | null = null;
  private key = '';
  private def: DecorDef | null = null;
  private kind: 'floor' | 'wall' | 'slot' = 'floor';
  private span = 1;
  /** the middle of where it is, on the floor or along the wall */
  private at: THREE.Vector3 | null = null;
  private hidden: THREE.Object3D | null = null;
  /** pieces out of sight while it is shown how things would be */
  private veiled: THREE.Object3D[] = [];
  /** the piece it would change places with */
  swap: string | null = null;
  private pulse = 0;
  private grab: Point | null = null;
  /** taken hold of from beside it, not on it */
  near = false;
  spot: Spot | null = null;
  ok = false;

  constructor(host: HandHost) {
    this.host = host;
    this.group.add(this.plate, this.marks, this.guide);
  }
  get dragging() { return this.grab !== null; }

  private clear() {
    if (this.model) this.group.remove(this.model);
    this.model = null; this.worn.clear(); this.at = null; this.spot = null; this.ok = false; this.key = ''; this.grab = null;
    this.plate.clear(); this.marks.clear(); this.dropGuide();
    if (this.hidden) { this.hidden.visible = true; this.hidden = null; }
    this.unveil(); this.swap = null;
  }
  private unveil() { for (const o of this.veiled) o.visible = true; this.veiled = []; }
  private dropGuide() {
    this.guide.traverse(o => {
      if (o.userData.ownGeo) (o as THREE.Mesh).geometry.dispose();
      if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
    });
    this.guide.clear();
  }

  /** Something is picked up, turned or let go, or the room has changed under it. */
  take(pl: Placing | null) {
    this.pl = pl;
    if (!pl || pl.what === 'staff') { this.clear(); this.say(null); return; }
    const s = S(), moving = pl.what === 'decor-move' ? s.decor.find(d => d.uid === pl.uid) : undefined;
    const key = [pl.what, pl.artId, pl.decorId, pl.uid].join();
    if (key !== this.key) {
      this.clear();
      this.key = key;
      this.def = pl.what === 'art' ? null : DECOR_BY_ID[pl.decorId ?? moving?.decorId ?? ''] ?? null;
      if (pl.what === 'art' && pl.artId) {
        const a = art(pl.artId);
        this.kind = placementKind(a);
        this.span = this.kind !== 'wall' ? 1 : practice() ? PLACE_W : wallSpan(a);
        this.model = this.kind === 'wall' ? buildWallArt(a) : buildArtObject(a);
        this.host.scaleFor(this.model, pl.artId, this.span, false);
      } else if (this.def) {
        this.kind = this.def.kind; this.span = 1;
        this.model = buildFurniture(this.def);
      }
      if (this.model) {
        this.model.traverse(o => { o.castShadow = false; if ((o as THREE.Mesh).isMesh) this.worn.set(o as THREE.Mesh, (o as THREE.Mesh).material); });
        this.group.add(this.model);
      }
      if (moving && this.def?.kind === 'floor') { const c = footCenter(this.def, moving.placement); this.at = new THREE.Vector3(c.x, 0, c.z); }
    }
    if (moving) {
      this.hidden = this.host.standing(moving.uid) ?? null;
      if (this.hidden) this.hidden.visible = false;
    }
    this.drawGuide();
    this.settle();
  }

  /* --- where it could go ------------------------------------------------ */
  private lift() { return { uid: this.pl?.what === 'decor-move' ? this.pl.uid : undefined, artId: this.pl?.what === 'art' ? this.pl.artId : undefined }; }
  /** free places for it, those in the room on screen if there are any */
  private free(): Spot[] {
    const p = practice();
    // the practice room has its own places; a taken one can be had by changing over
    if (p) return Array.from({ length: PLACES }, (_, i) => ({ type: 'wall' as const, ...placeAt(i), side: placeAt(i).side!, span: PLACE_W }));
    const sec = ui.sectionId, l = this.lift();
    let all: Spot[] = [];
    if (this.kind === 'slot') all = this.pl?.artId ? slotSpots(sec, floorSize(art(this.pl.artId))) : [];
    else if (this.kind === 'wall') all = wallSpots(sec, this.span, this.def ?? undefined, l).filter(p => p.type === 'wall' && this.host.wallUp(p.roomId, p.x, p.z, p.side));
    else if (this.def) {
      const rot = this.pl?.rot ?? 0;
      all = floorSpots(sec, this.def, rot, l.uid);
      if (!this.pl?.turned && hasBack(this.def)) all = all.concat(floorSpots(sec, this.def, rot + 1, l.uid));
    }
    const here = all.filter(p => p.roomId === ui.focusRoom);
    return here.length ? here : all;
  }
  /** places taken by a piece of just this size: it can change places with that one */
  private swaps(): { sp: Spot; id: string }[] {
    const held = this.pl?.artId, s = S();
    if (!held || practice()) return [];
    return s.pieces.flatMap(p => {
      const pl = p.placement;
      if (!pl || s.rooms[pl.roomId]?.section !== ui.sectionId || !isHome(p, s.day) || !canSwap(held, p.artId)) return [];
      if (pl.kind === 'wall') return this.host.wallUp(pl.roomId, pl.x, pl.z, pl.side!) ? [{ id: p.artId, sp: { type: 'wall', roomId: pl.roomId, x: pl.x, z: pl.z, side: pl.side!, span: pl.span ?? 1, row: pl.row } as Spot }] : [];
      return [{ id: p.artId, sp: { type: 'slot', roomId: pl.roomId, uid: pl.uid!, slot: pl.slot! } as Spot }];
    });
  }
  private middle(sp: Spot): Point {
    if (sp.type === 'floor') return { x: sp.x + sp.w / 2, z: sp.z + sp.d / 2 };
    const v = this.posed(sp).position;
    return { x: v.x, z: v.z };
  }
  /** find it a place: where it is, or the nearest that will do, or somewhere sensible in the room */
  private settle() {
    const p = practice();
    if (p) {
      const own = p.row.indexOf(this.pl?.artId ?? ''), gap = p.row.indexOf(null);
      this.put(this.free()[own >= 0 ? own : Math.max(0, gap)], null);
      return;
    }
    // a piece already on show starts from where it is
    const own = this.pl?.what === 'art' ? S().pieces.find(p => p.artId === this.pl!.artId)?.placement : null;
    if (own && !this.at && S().rooms[own.roomId]?.section === ui.sectionId && (own.kind !== 'wall' || this.host.wallUp(own.roomId, own.x, own.z, own.side!))) {
      this.put(own.kind === 'wall' ? { type: 'wall', roomId: own.roomId, x: own.x, z: own.z, side: own.side!, span: own.span ?? 1, row: own.row } : { type: 'slot', roomId: own.roomId, uid: own.uid!, slot: own.slot! }, null);
      return;
    }
    const from = this.at;
    if (from && this.kind === 'floor') { this.floorTo(from, false); if (this.ok || this.pl?.turned) return; }
    const g = roomGeo(ui.focusRoom), aim: Point = from ?? { x: g.cx, z: g.cz };
    let best: Spot | null = null, bestD = Infinity;
    for (let sp of this.free()) {
      let back = 0;
      if (sp.type === 'floor' && this.def && hasBack(this.def)) {
        const rots = this.pl?.turned ? [sp.rot] : [sp.rot % 4, (sp.rot + 2) % 4];
        for (const r of rots) { const n = backing(sp.roomId, sp.x, sp.z, sp.w, sp.d, r); if (n > back) { back = n; sp = { ...sp, rot: r }; } }
      }
      const m = this.middle(sp), d = Math.hypot(m.x - aim.x, m.z - aim.z) - back * (from ? 2 : 100);
      if (d < bestD) { bestD = d; best = sp; }
    }
    if (best) { this.put(best, null); return; }
    this.spot = null; this.ok = false;
    if (this.model) this.model.visible = false;
    this.plate.clear();
    this.say(this.kind === 'slot' ? 'No free stand here. Buy one first.' : this.kind === 'wall' ? 'No free wall in view. Turn the view, or try another room.' : 'No room for it here. Turn it, or try another room.');
  }

  /** put a floor thing with its middle as near that point as the grid allows */
  private floorTo(p: Point, ease = true) {
    const def = this.def, sec = this.host.section(), pl = this.pl;
    if (!def || !sec || !pl) return;
    const base = (pl.rot ?? 0) % 4, { uid } = this.lift();
    const rots = pl.turned || !hasBack(def) ? [base] : [base, 0, 1, 2, 3].filter((r, i, a) => a.indexOf(r) === i);
    let first: { sp: Spot; why: string | null } | null = null;
    for (const [ox, oz] of ease ? NEAR : NEAR.slice(0, 1)) {
      let best: Spot | null = null, most = -1;
      for (const rot of rots) {
        const [w, d] = dims(def, rot), x = snap(p.x - w / 2) + ox * CELL, z = snap(p.z - d / 2) + oz * CELL;
        const { roomId, why } = tryFloor(sec, def, x, z, rot, uid);
        const sp: Spot = { type: 'floor', roomId: roomId ?? '', x, z, rot, w, d };
        first ??= { sp, why };
        if (why || !roomId) continue;
        const n = hasBack(def) ? backing(roomId, x, z, w, d, rot) : 0;
        if (n > most + 0.01) { most = n; best = sp; }
      }
      if (best) { this.put(best, null); return; }
    }
    // a tap close to a wall, a door or other furniture: slide in beside it, but stay in the room that was tapped
    if (ease && !this.grab) {
      const [w, d] = dims(def, base), tapped = roomAt(sec, Math.floor(p.x / CELL) * CELL, Math.floor(p.z / CELL) * CELL);
      let best: Spot | null = null, near = Math.max(w, d) * 0.75 + CELL;
      for (const sp of floorSpots(sec.id, def, base, uid)) {
        if (sp.type !== 'floor') continue;
        const o = Math.hypot(sp.x + sp.w / 2 - p.x, sp.z + sp.d / 2 - p.z);
        if (sp.roomId === tapped && o < near) { near = o; best = sp; }
      }
      if (best) { this.put(best, null); return; }
    }
    if (first) this.put(first.sp, first.why);
  }
  /** hang a wall thing with its middle as near that point as the wall allows */
  private wallTo(roomId: string, side: Side, p: THREE.Vector3) {
    // in a salon hang the height of the tap says which row
    const ax = alongX(side), l = this.lift(), row = !this.def && salonIn(roomId) && p.y > 1.24 ? 1 as const : undefined;
    // the cell on the room's side of the wall
    const line = ax ? snap(p.z) - (side === 'S' ? CELL : 0) : snap(p.x) - (side === 'E' ? CELL : 0);
    const start = snap((ax ? p.x : p.z) - this.span / 2);
    // right on a picture of the same width: the two change places
    const on = this.swaps().find(q => q.sp.type === 'wall' && q.sp.roomId === roomId && q.sp.side === side && q.sp.row === row && (ax ? q.sp.z : q.sp.x) === line
      && (ax ? p.x : p.z) > (ax ? q.sp.x : q.sp.z) + 0.12 && (ax ? p.x : p.z) < (ax ? q.sp.x : q.sp.z) + q.sp.span - 0.12);
    if (on) { this.put(on.sp, null, on.id); return; }
    let first: { sp: Spot; why: string | null } | null = null;
    for (const n of [0, 1, -1, 2, -2]) {
      const v = start + n * CELL, x = ax ? v : line, z = ax ? line : v;
      const why = tryWall(roomId, x, z, side, this.span, this.def, l, row);
      const sp: Spot = { type: 'wall', roomId, x, z, side, span: this.span, row };
      first ??= { sp, why };
      if (!why) { this.put(sp, null); return; }
    }
    if (first) this.put(first.sp, first.why);
  }

  /** The pointer taps somewhere, or drags the thing along. Returns the room to look at instead, if it was another one. */
  aim(e: { clientX: number; clientY: number }, ray: THREE.Raycaster, ground: Point | null): string | null {
    const g = ground && this.grab ? { x: ground.x + this.grab.x, z: ground.z + this.grab.z } : ground;
    if (this.kind === 'floor') { if (g) this.floorTo(g); return null; }
    if (this.kind === 'wall' && !practice()) {
      const hit = this.host.wallHit(ray);
      if (hit) { this.wallTo(hit.roomId, hit.side, hit.at); return null; }
      if (this.grab) return null;
    }
    let best: Spot | null = null, bestD = this.kind === 'slot' ? 60 : 90, other: string | undefined;
    for (const { sp, id } of [...this.free().map(q => ({ sp: q, id: undefined })), ...(this.kind === 'slot' ? this.swaps() : [])]) {
      const q = this.host.screen(this.posed(sp).position), d = Math.hypot(q.x - e.clientX, q.y - e.clientY);
      if (d < bestD) { bestD = d; best = sp; other = id; }
    }
    if (best) { this.put(best, null, other); return null; }
    if (practice()) return null;
    const sec = this.host.section(), room = ground && sec ? roomAt(sec, Math.floor(ground.x / CELL) * CELL, Math.floor(ground.z / CELL) * CELL) : null;
    return room && room !== ui.focusRoom ? room : null;
  }
  /** is the pointer on the thing itself? Then dragging carries it. */
  hold(e: { clientX: number; clientY: number }, ray: THREE.Raycaster, ground: Point | null, blunt: boolean): boolean {
    if (!this.model?.visible || !this.spot) return false;
    let on = ray.intersectObject(this.model, true).length > 0;
    this.near = !on;
    if (!on) {
      const q = this.host.screen(this.model.getWorldPosition(new THREE.Vector3()));
      on = Math.hypot(q.x - e.clientX, q.y - e.clientY) < (blunt ? 34 : 14);
    }
    if (!on) return false;
    const m = this.middle(this.spot);
    this.grab = ground && this.kind === 'floor' ? { x: m.x - ground.x, z: m.z - ground.z } : { x: 0, z: 0 };
    return true;
  }
  letGo() { this.grab = null; }
  /** a quarter turn, about its middle */
  turned(): Placing | null {
    return this.pl && this.kind === 'floor' && this.spot?.type === 'floor' ? { ...this.pl, rot: (this.spot.rot + 1) % 4, turned: true } : null;
  }

  /* --- how it looks ------------------------------------------------------ */
  private probe = new THREE.Object3D();
  /** where a spot puts the thing, and which way it faces */
  posed(sp: Spot, out: THREE.Object3D = this.probe, y = 0): THREE.Object3D {
    if (sp.type === 'floor') {
      out.position.set(sp.x + sp.w / 2, y, sp.z + sp.d / 2);
      out.rotation.y = sp.rot * Math.PI / 2;
    } else if (sp.type === 'wall') {
      this.host.wallPoint(sp.x, sp.z, sp.side, sp.span, this.def ? 1.35 : hangY(!practice() && salonIn(sp.roomId), sp.row), out.position);
      out.rotation.y = this.host.sideRot[sp.side];
    } else {
      const d = S().decor.find(x => x.uid === sp.uid), def = d && DECOR_BY_ID[d.decorId];
      if (!d || !def) return out;
      const c = footCenter(def, d.placement), off = slotOffsets(def)[sp.slot] ?? [0, 0];
      const a = (d.placement.rot ?? 0) * Math.PI / 2, cs = Math.cos(a), sn = Math.sin(a);
      out.position.set(c.x + off[0] * cs + off[1] * sn, STAND_TOP[def.id] ?? 0.8, c.z - off[0] * sn + off[1] * cs);
      out.rotation.y = a;
    }
    return out;
  }
  private put(sp: Spot, why: string | null, swap: string | null = null) {
    this.spot = sp; this.ok = !why; this.swap = swap;
    this.unveil();
    if (this.pl?.artId && !practice()) for (const id of [this.pl.artId, swap]) { const o = id && this.host.hung(id); if (o && o.visible) { o.visible = false; this.veiled.push(o); } }
    const m = this.model;
    if (!m) return;
    m.visible = true;
    if (sp.type === 'wall' && this.pl?.artId && !practice()) this.host.scaleFor(m, this.pl.artId, this.span, salonIn(sp.roomId));
    this.posed(sp, m);
    this.at = m.position.clone();
    for (const [mesh, own] of this.worn) mesh.material = why ? RED : own;
    this.plate.clear();
    if (sp.type === 'floor') {
      const pad = new THREE.Mesh(PLANE, why ? NO : OK), rim = new THREE.Mesh(PLANE, why ? EDGE_NO : EDGE_OK);
      rim.scale.set(sp.w + 0.1, 1, sp.d + 0.1); rim.position.set(sp.x + sp.w / 2, 0.016, sp.z + sp.d / 2); rim.renderOrder = 3;
      pad.scale.set(sp.w, 1, sp.d); pad.position.set(sp.x + sp.w / 2, 0.022, sp.z + sp.d / 2); pad.renderOrder = 4;
      this.plate.add(rim, pad);
      if (this.def && hasBack(this.def)) {
        const a = new THREE.Mesh(ARROW, why ? EDGE_NO : EDGE_OK), r = sp.rot * Math.PI / 2, out = (sp.rot % 2 ? sp.w : sp.d) / 2 + 0.24;
        a.position.set(pad.position.x + Math.sin(r) * out, 0.024, pad.position.z + Math.cos(r) * out); a.rotation.y = r; a.renderOrder = 4;
        this.plate.add(a);
      }
    } else if (sp.type === 'wall') {
      const pad = new THREE.Mesh(UPRIGHT, why ? NO : OK);
      const size = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3());
      pad.scale.set(Math.max(sp.span - 0.06, 0.5), size.y + 0.22, 1);
      this.host.wallPoint(sp.x, sp.z, sp.side, sp.span, 0, pad.position);
      pad.position.y = m.position.y; pad.rotation.y = m.rotation.y; pad.renderOrder = 2;
      this.plate.add(pad);
    }
    this.say(why);
  }
  /** which place of the practice room it is at */
  private place(): number | undefined {
    const sp = this.spot;
    if (!practice() || sp?.type !== 'wall') return undefined;
    return this.free().findIndex(q => q.type === 'wall' && q.side === sp.side && q.x === sp.x && q.z === sp.z);
  }
  /** the place it is at, as the museum would write it down */
  private placed(): Placement | undefined {
    const sp = this.spot;
    if (this.pl?.what !== 'art' || !sp || practice()) return undefined;
    if (sp.type === 'wall') return { roomId: sp.roomId, kind: 'wall', x: sp.x, z: sp.z, side: sp.side, span: sp.span, ...(sp.row ? { row: sp.row } : {}) };
    const d = sp.type === 'slot' ? S().decor.find(q => q.uid === sp.uid) : undefined;
    return d && sp.type === 'slot' ? { roomId: sp.roomId, kind: 'slot', x: d.placement.x, z: d.placement.z, uid: sp.uid, slot: sp.slot } : undefined;
  }
  private say(why: string | null) {
    const now = this.pl && this.pl.what !== 'staff' ? { ok: this.ok, why, room: this.spot?.roomId ?? null, place: this.place(), at: this.ok ? this.placed() : undefined, swap: this.swap ?? undefined } : null, was = ui.aim;
    if (was?.ok === now?.ok && was?.why === now?.why && was?.room === now?.room && was?.place === now?.place && was?.swap === now?.swap && JSON.stringify(was?.at) === JSON.stringify(now?.at)) return;
    setUi({ aim: now });
  }
  /** the grid on the floor and the clear ground in front of doorways, or the free places on stands */
  private drawGuide() {
    this.dropGuide(); this.marks.clear();
    if (this.kind === 'slot') {
      for (const sp of this.free()) { const b = new THREE.Mesh(SLOT_GEO, SLOT); this.posed(sp, b); b.position.y += 0.03; this.marks.add(b); }
      return;
    }
    if (this.kind !== 'floor') return;
    const line: number[] = [], keep: Point[] = [];
    for (const id of roomsIn(ui.sectionId)) {
      const g = roomGeo(id);
      for (const t of g.tiles) {
        line.push(t.x, 0.012, t.z, t.x + CELL, 0.012, t.z, t.x, 0.012, t.z, t.x, 0.012, t.z + CELL);
        if (g.doorFront.has(t.x + ',' + t.z)) keep.push(t);
      }
    }
    const grid = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(line, 3)), LINES);
    grid.userData.ownGeo = true; grid.renderOrder = 2;
    this.guide.add(grid);
    if (keep.length) {
      const im = new THREE.InstancedMesh(PLANE, KEEP, keep.length), m4 = new THREE.Matrix4().makeScale(CELL, 1, CELL);
      keep.forEach((t, i) => im.setMatrixAt(i, m4.setPosition(t.x + CELL / 2, 0.01, t.z + CELL / 2)));
      im.renderOrder = 2;
      this.guide.add(im);
    }
  }
  step(dt: number) {
    if (!this.model) return;
    this.pulse += dt;
    const k = Math.sin(this.pulse * 5);
    OK.opacity = 0.5 + k * 0.14; NO.opacity = 0.5 + k * 0.14; SLOT.opacity = 0.7 + k * 0.2;
  }
  /** what Place would cost, in words */
  price() { return this.pl?.what === 'decor-new' && this.def ? fmt(this.def.cost) : ''; }
}
