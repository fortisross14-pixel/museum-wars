/* ============================================================
   BUILDER — what you see and draw with while building: tinted
   floors with their names, a grid to snap to, and a preview of
   the wall under your finger. The rules live in engine/build.ts.
   ============================================================ */
import * as THREE from 'three';
import type { SectionDef } from '../data/types';
import { PURPOSES } from '../data/rooms';
import { S, ui, setUi } from '../engine/store';
import { fmt } from '../engine/game';
import { buildWalls, doorCost, doorNear, draftRoom, draftWall, knockDown, purposeProblem, rubAt, setPurpose, snapBox, toggleDoor } from '../engine/build';
import type { DoorAt, Draft } from '../engine/build';
import { CELL, cellOf, edgeKind, ekey, roomAt, roomGeo, roomsIn, lotAt } from '../engine/layout';
import type { Edge } from '../engine/layout';

const flat = (color: string | number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
const OK = new THREE.MeshBasicMaterial({ color: 0x2f8fff, transparent: true, opacity: 0.8 });
const NO = new THREE.MeshBasicMaterial({ color: 0xff4b3e, transparent: true, opacity: 0.85 });
const DOOR = new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.85 });
const FILL_OK = flat(0x2f8fff, 0.28), FILL_NO = flat(0xff4b3e, 0.25);
const GRID = new THREE.LineBasicMaterial({ color: 0x1d2430, transparent: true, opacity: 0.24, depthWrite: false });
const FINE = new THREE.LineBasicMaterial({ color: 0x1d2430, transparent: true, opacity: 0.09, depthWrite: false });
const H = CELL / 2;
const BAR_X = new THREE.BoxGeometry(CELL, 0.5, 0.18), BAR_Z = new THREE.BoxGeometry(0.18, 0.5, CELL);
const KNOB = new THREE.CylinderGeometry(0.16, 0.16, 0.56, 12);
const PLANE = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const tints = new Map<string, THREE.MeshBasicMaterial>();
const tint = (c: string) => { let m = tints.get(c); if (!m) { m = flat(c, 0.4); tints.set(c, m); } return m; };

/** a rounded sign: an icon, and a line of text if there is one */
export function signSprite(icon: string, text: string, bg: string, height: number): THREE.Sprite {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  const font = '800 46px system-ui, sans-serif';
  g.font = font;
  const tw = text ? Math.min(420, g.measureText(text).width) : 0;
  c.width = Math.ceil(text ? 104 + tw + 34 : 112); c.height = 112;
  g.fillStyle = bg;
  g.beginPath(); g.roundRect(6, 6, c.width - 12, 100, 50); g.fill();
  g.lineWidth = 6; g.strokeStyle = 'rgba(255,255,255,.95)'; g.stroke();
  g.textBaseline = 'middle'; g.textAlign = 'center';
  g.font = '54px system-ui, sans-serif';
  g.fillStyle = '#fff';
  g.fillText(icon, 56, 60);
  if (text) { g.font = font; g.textAlign = 'left'; g.fillText(text, 98, 58, 420); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(height * c.width / c.height, height, 1);
  sp.renderOrder = 10;
  sp.userData.own = true;
  return sp;
}

type Point = { x: number; z: number };
export class Builder {
  readonly group = new THREE.Group();
  private base = new THREE.Group();
  private preview = new THREE.Group();
  private from: Point | null = null;
  private moved = false;
  private rubbed = new Map<string, Edge>();
  private door: DoorAt | null = null;
  private section: SectionDef | null = null;
  private key = '';
  /** how near a wall the pointer must be, in metres */
  reach = 0.5;

  constructor() { this.group.add(this.base, this.preview); this.group.visible = false; }
  get busy() { return this.from !== null; }

  private drop(g: THREE.Group) {
    g.traverse(o => {
      if (o.userData.ownGeo) (o as THREE.Mesh).geometry.dispose();
      if (o instanceof THREE.Sprite) { o.material.map?.dispose(); o.material.dispose(); }
    });
    g.clear();
  }

  /** floors, names and grid for the section on screen (nothing when not building) */
  show(section: SectionDef, on: boolean) {
    this.section = section;
    this.group.visible = on;
    this.drop(this.base);
    this.cancel();
    if (!on) return;
    const s = S(), line: number[] = [], fine: number[] = [];
    for (const id of roomsIn(section.id)) {
      const r = s.rooms[id], def = r.purpose ? PURPOSES[r.purpose] : null, geo = roomGeo(id);
      const im = new THREE.InstancedMesh(PLANE, tint(def?.color ?? '#8d98a6'), geo.tiles.length), m4 = new THREE.Matrix4().makeScale(CELL, 1, CELL);
      geo.tiles.forEach((t, i) => im.setMatrixAt(i, m4.setPosition(t.x + H, 0.02, t.z + H)));
      im.renderOrder = 2;
      this.base.add(im);
      // a heavier line every metre
      for (const t of geo.tiles) {
        (t.z % 1 ? fine : line).push(t.x, 0.03, t.z, t.x + CELL, 0.03, t.z);
        (t.x % 1 ? fine : line).push(t.x, 0.03, t.z, t.x, 0.03, t.z + CELL);
      }
      const sign = signSprite(def?.icon ?? '❓', r.name, def?.color ?? '#6b7480', 0.62);
      // a narrow room gets its icon only
      const room = Math.max(geo.maxX - geo.minX, geo.maxZ - geo.minZ);
      if (sign.scale.x > room * 1.3 + 0.6) { sign.material.map?.dispose(); sign.material.dispose(); this.label(def?.icon ?? '❓', def?.color ?? '#6b7480', geo.cx, geo.cz); }
      else { sign.position.set(geo.cx, 0.6, geo.cz); this.base.add(sign); }
    }
    for (const [pts, m] of [[line, GRID], [fine, FINE]] as const) {
      const grid = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), m);
      grid.userData.ownGeo = true; grid.renderOrder = 3;
      this.base.add(grid);
    }
  }
  private label(icon: string, color: string, x: number, z: number) {
    const sign = signSprite(icon, '', color, 0.62);
    sign.position.set(x, 0.6, z);
    this.base.add(sign);
  }

  private bar(e: Edge, m: THREE.Material) {
    const along = e.side === 'N' || e.side === 'S';
    const mesh = new THREE.Mesh(along ? BAR_X : BAR_Z, m);
    mesh.position.set(along ? e.x + H : e.x + (e.side === 'E' ? CELL : 0), 0.27, along ? e.z + (e.side === 'S' ? CELL : 0) : e.z + H);
    this.preview.add(mesh);
  }
  private knob(x: number, z: number) {
    const k = new THREE.Mesh(KNOB, OK);
    k.position.set(x, 0.29, z);
    this.preview.add(k);
  }
  private say(text: string | null, ok = true) {
    const d = ui.draft;
    if (d?.text === (text ?? undefined) && d?.ok === ok) return;
    if (!text && !d) return;
    setUi({ draft: text ? { text, ok } : null });
  }
  private draw(d: Draft, a: Point) {
    const poor = d.cost > S().money, bad = !!d.why || poor;
    this.preview.clear();
    for (const e of d.edges) this.bar(e, bad ? NO : OK);
    for (const e of d.blocked) this.bar(e, NO);
    if (d.w && d.d) {
      const fill = new THREE.Mesh(PLANE, bad ? FILL_NO : FILL_OK);
      fill.scale.set(d.w, 1, d.d);
      fill.position.set(a.x + d.w / 2, 0.05, a.z + d.d / 2);
      fill.renderOrder = 4;
      this.preview.add(fill);
    }
    const size = d.w ? `${d.w} × ${d.d} m · ` : `${d.edges.length * CELL} m · `;
    this.say(d.why ?? (poor ? `${size}${fmt(d.cost)}: too dear` : size + fmt(d.cost)), !bad);
  }
  private tile = (p: Point): Point => ({ x: cellOf(p.x), z: cellOf(p.z) });
  private corner = (p: Point): Point => ({ x: Math.round(p.x / CELL) * CELL, z: Math.round(p.z / CELL) * CELL });
  /** the box being dragged out, eased against walls that are nearly touching */
  private boxed = (a: Point, b: Point) => { const t = this.tile(a), q = this.tile(b); return snapBox(this.section!, t.x, t.z, q.x, q.z); };

  /** the pointer passes over without pressing: show what it would touch */
  hover(p: Point | null) {
    if (this.from || !this.section) return;
    const tool = ui.build;
    const at = p && tool === 'door' ? doorNear(this.section, p.x, p.z, this.reach) : null;
    const rub = p && tool === 'erase' ? rubAt(this.section, p.x, p.z, this.reach) : at?.edges ?? [];
    const c = p && tool === 'wall' ? this.corner(p) : null;
    const key = rub.length ? rub.map(e => ekey(e.x, e.z, e.side)).join() : c ? `${c.x},${c.z}` : '';
    if (key === this.key) return;
    this.key = key;
    this.preview.clear();
    for (const e of rub) this.bar(e, tool === 'erase' || at?.why ? NO : DOOR);
    if (c && this.near(c)) this.knob(c.x, c.z);
  }
  private near(c: Point) {
    const mine = (x: number, z: number) => S().leased.includes(lotAt(this.section!, x, z) ?? '');
    return mine(c.x, c.z) || mine(c.x - CELL, c.z) || mine(c.x, c.z - CELL) || mine(c.x - CELL, c.z - CELL);
  }

  down(p: Point) {
    this.cancel();
    this.from = p; this.moved = false;
    this.move(p);
  }
  move(p: Point) {
    const a = this.from, sec = this.section;
    if (!a || !sec) return;
    if (Math.hypot(p.x - a.x, p.z - a.z) > 0.35) this.moved = true;
    if (ui.build === 'room') {
      const b = this.boxed(a, p), key = b.join();
      if (!this.moved || key === this.key) return;
      this.key = key;
      this.draw(draftRoom(sec, ...b, ui.plan), { x: b[0], z: b[1] });
    } else if (ui.build === 'wall') {
      const c0 = this.corner(a), c1 = this.corner(p), key = `${c0.x},${c0.z},${c1.x},${c1.z}`;
      if (key === this.key) return;
      this.key = key;
      this.draw(draftWall(sec, c0.x, c0.z, c1.x, c1.z), c0);
      if (this.near(c0)) this.knob(c0.x, c0.z);
      if (c0.x === c1.x && c0.z === c1.z) this.say('Drag to where the wall should end');
    } else {
      if (ui.build === 'door') {
        const at = doorNear(sec, p.x, p.z, this.reach), key = at ? at.edges.map(e => ekey(e.x, e.z, e.side)).join() : '';
        if (key === this.key) return;
        this.key = key;
        this.preview.clear();
        this.door = at;
        for (const e of at?.edges ?? []) this.bar(e, at!.why ? NO : DOOR);
        this.say(at ? at.why ?? (at.is ? 'Brick up this doorway' : `Doorway here · ${fmt(doorCost())}`) : null, !at?.why);
      } else {
        for (const e of rubAt(sec, p.x, p.z, this.reach)) {
          const key = ekey(e.x, e.z, e.side), k = edgeKind(S(), sec, e.x, e.z, e.side);
          if (this.rubbed.has(key) || (this.rubbed.size && k !== 'wall' && k !== 'door')) continue;
          this.rubbed.set(key, e); this.bar(e, NO);
        }
        if (this.rubbed.size) this.say(`Knock down ${this.rubbed.size * CELL} m`);
      }
    }
  }
  up(p: Point | null) {
    const a = this.from, sec = this.section;
    if (p) this.move(p);
    if (!a || !sec) return;
    const tool = ui.build, moved = this.moved, edges = [...this.rubbed.values()], door = this.door;
    this.cancel();
    const end = p ?? a;
    if (tool === 'room') {
      const t0 = this.tile(a), t1 = this.tile(end), use = ui.plan;
      if (!moved || (t0.x === t1.x && t0.z === t1.z)) {
        // a tap is about the room under it: make it the kind of room picked, or ask
        const id = roomAt(sec, t0.x, t0.z), lot = lotAt(sec, t0.x, t0.z);
        if (id && use && S().rooms[id].purpose === null && !purposeProblem(id, use)) { if (setPurpose(id, use)) this.fitOut(id); }
        else if (id) setUi({ modal: { type: 'purpose', roomId: id, ...(use && S().rooms[id].purpose !== use ? { plan: use } : {}) } });
        else if (lot) setUi({ modal: { type: 'rent', lotId: lot } });
        return;
      }
      const b = this.boxed(a, end);
      const born = buildWalls(sec, draftRoom(sec, ...b, use), use ? { use, x: b[0], z: b[1] } : undefined);
      if (!born) return;
      const drawn = roomAt(sec, b[0], b[1]);
      if (use && drawn && S().rooms[drawn].purpose === use) this.fitOut(drawn);
      else this.ask(born, drawn);
    } else if (tool === 'wall') {
      const c0 = this.corner(a), c1 = this.corner(end);
      if (c0.x === c1.x && c0.z === c1.z) return;
      const born = buildWalls(sec, draftWall(sec, c0.x, c0.z, c1.x, c1.z));
      if (born) this.ask(born, null);
    } else if (tool === 'door') { if (door) toggleDoor(sec, door); }
    else if (tool === 'erase') { if (edges.length) knockDown(sec, edges); }
  }
  /** the room is up: put the tools down and open its catalogue */
  private fitOut(id: string) { setUi({ build: null, plan: null, draft: null, focusRoom: id, panel: 'decor', tab: null, selected: null }); }
  /** a new room wants a use: ask about the one just drawn */
  private ask(born: string[], drawn: string | null) {
    const s = S(), id = drawn && s.rooms[drawn]?.purpose === null ? drawn : born.find(x => s.rooms[x]?.purpose === null);
    if (id) setUi({ modal: { type: 'purpose', roomId: id, ...(ui.plan ? { plan: ui.plan } : {}) } });
  }
  cancel() {
    this.from = null; this.key = ''; this.moved = false; this.door = null;
    this.rubbed.clear();
    this.preview.clear();
    this.say(null);
  }
}
