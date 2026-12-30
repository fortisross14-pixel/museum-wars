/* ============================================================
   CORDS — what the pieces in a real gallery say to each other.
   The same picture language as the practice room: a coloured cord
   between two that have something in common, a crown over the
   centrepiece. While a piece is in the hand it shows how the room
   would be. (chain.ts draws it for the practice room's places.)
   ============================================================ */
import * as THREE from 'three';
import type { Placement } from '../data/types';
import { S, ui, fx, getLayoutVersion } from '../engine/store';
import { alongX, roomGeo, roomSection } from '../engine/layout';
import { TIRED_TIMES, centresOf, judgeRoom, routeSteps } from '../engine/gallery';
import { CENTRE_TIMES } from '../engine/hang';
import type { Try } from '../engine/gallery';
import { practice } from '../engine/practice';
import { LINK_LOOK, cords, pill } from './chain';

export interface CordHost {
  /** where a cord meets a piece placed there, and the way out from its wall (nothing for a stand) */
  at(pl: Placement): { p: THREE.Vector3; out: THREE.Vector3 | null };
  top(artId: string, pl: Placement): THREE.Vector3;
  /** is the wall it hangs on standing up? */
  seen(pl: Placement): boolean;
  pixel(): number;
  still(): boolean;
}
const BROKEN = new THREE.MeshBasicMaterial({ color: '#8b8794', transparent: true, opacity: 0.6, toneMapped: false });
interface Part { o: THREE.Object3D; size: THREE.Vector3; delay: number; age: number; note: number }

/** what is in the hand, as if it were already placed */
export function trying(): Try {
  const pl = ui.placing, at = ui.aim?.at;
  if (pl?.what !== 'art' || !pl.artId || !at) return {};
  const was = S().pieces.find(p => p.artId === pl.artId)?.placement ?? null;
  return { [pl.artId]: at, ...(ui.aim?.swap ? { [ui.aim.swap]: was } : {}) };
}
/** the rooms whose cords are on view: those of the show being hung, the one the piece in hand is over, or the one asked for */
function onView(): string[] {
  if (practice() || ui.build) return [];
  const s = S(), out = new Set<string>();
  if (ui.hang && s.show) for (const id of s.show.rooms) out.add(id);
  if (ui.placing?.what === 'art' && ui.aim?.at) out.add(ui.aim.at.roomId);
  if (ui.links && s.rooms[ui.focusRoom]?.purpose === 'exhibit') out.add(ui.focusRoom);
  return [...out].filter(id => s.rooms[id] && roomSection(id).id === ui.sectionId);
}

export class Cords {
  readonly group = new THREE.Group();
  private host: CordHost;
  private key = '';
  private had = new Set<string>();
  private parts: Part[] = [];
  constructor(host: CordHost) { this.host = host; }

  /** `walls`: anything that changes when a wall goes up or down */
  sync(walls: string) {
    const rooms = onView(), route = practice() || ui.build || !(ui.hang || ui.links || ui.route) ? [] : S().route.filter(id => S().rooms[id] && roomSection(id).id === ui.sectionId);
    if (!rooms.length && !route.length) { if (this.key) { this.clear(); this.key = ''; this.had.clear(); } return; }
    const held = ui.placing?.artId, change = trying();
    const key = [getLayoutVersion(), walls, rooms.join(), route.join(), held ?? '', JSON.stringify(change)].join('|');
    if (key === this.key) return;
    const first = !this.key;
    this.key = key;
    this.clear();
    const s = S(), now = new Set<string>();
    let news = 0;
    for (const id of rooms) {
      const h = judgeRoom(s, id, change), place = (a: string) => (a in change ? change[a] : s.pieces.find(p => p.artId === a)?.placement) ?? null;
      const many = h.ties.length > 12;
      for (const t of h.ties) {
        const pa = place(t.a), pb = place(t.b), name = t.a < t.b ? t.a + t.b : t.b + t.a, look = LINK_LOOK[t.kind];
        now.add(name);
        if (!pa || !pb || !this.host.seen(pa) || !this.host.seen(pb)) continue;
        const isNew = !held && !first && !this.had.has(name), delay = isNew ? 0.18 + news * 0.13 : 0;
        const a = this.host.at(pa), b = this.host.at(pb), mid = a.p.clone().add(b.p).multiplyScalar(0.5);
        mid.y = Math.min(a.p.y, b.p.y) - 0.24;
        // round a corner the cord follows the walls
        if (a.out && b.out && alongX(pa.side!) !== alongX(pb.side!)) {
          const [x, z] = alongX(pa.side!) ? [b, a] : [a, b];
          mid.x = x.p.x + x.out!.x * 0.12; mid.z = z.p.z + z.out!.z * 0.12;
        }
        const cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a.p, mid, b.p), 14, 0.028, 6), cords[t.kind]);
        cord.userData.ownGeo = true;
        this.add(cord, delay, -1);
        const mine = held === t.a || held === t.b;
        if (!many || mine || isNew) {
          const tag = pill(`${look.icon} +${t.worth}`, look.color, 0.32);
          tag.position.copy(mid).add(a.p).add(mid).add(b.p).multiplyScalar(0.25);
          if (a.out) tag.position.addScaledVector(a.out, 0.14); if (b.out) tag.position.addScaledVector(b.out, 0.14);
          this.add(tag, delay, isNew ? news : -1);
        }
        if (isNew) news++;
      }
      for (const c of centresOf(h)) {
        const pc = place(c);
        if (!pc) continue;
        const name = 'crown' + c, isNew = !held && !first && !this.had.has(name);
        now.add(name);
        {
          // on a wall that is folded away it stands where the picture would be
          const crown = pill(`👑 ×${c === h.centre ? h.times : S().tired.includes(c) ? TIRED_TIMES : CENTRE_TIMES}`, '#ffe9a8', 0.4);
          crown.position.copy(this.host.top(c, pc));
          if (!this.host.seen(pc)) crown.position.y = 0.75;
          this.add(crown, isNew ? 0.18 + news * 0.13 : 0, isNew ? news + 2 : -1);
        }
      }
    }
    if (!held) this.had = now;
    this.path(route, change);
  }
  /** the guided route: a number over each room, and a path between them, coloured where one leads to the next */
  private path(route: string[], change: Try) {
    const s = S(), steps = routeSteps(s, change);
    for (const id of route) {
      const g = roomGeo(id), tag = pill(`${s.route.indexOf(id) + 1}`, '#ffffff', 0.5);
      tag.position.set(g.cx, 0.6, g.cz);
      this.add(tag, 0, -1);
      const step = steps.find(q => q.from === id);
      if (!step || !route.includes(step.to)) continue;
      const h = roomGeo(step.to), a = new THREE.Vector3(g.cx, 0.06, g.cz), b = new THREE.Vector3(h.cx, 0.06, h.cz);
      const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, 0.05, 6), step.kind ? cords[step.kind] : BROKEN);
      line.userData.ownGeo = true; line.renderOrder = 3;
      this.add(line, 0, -1);
    }
  }
  private add(o: THREE.Object3D, delay: number, note: number) {
    this.group.add(o);
    this.parts.push({ o, size: o.scale.clone(), delay, age: 0, note });
    if (delay > 0 && !this.host.still()) o.visible = false;
  }
  step(dt: number) {
    if (!this.parts.length) return;
    const big = THREE.MathUtils.clamp(20 * this.host.pixel() / 0.32, 0.8, 2.2);
    for (const p of this.parts) {
      const was = p.age, tag = (p.o as THREE.Sprite).isSprite;
      p.age += dt;
      if (p.note >= 0 && was <= p.delay && p.age > p.delay) fx.sound?.('note', Math.min(9, p.note));
      if (!p.delay || this.host.still() || was > p.delay + 0.4) { if (tag) p.o.scale.copy(p.size).multiplyScalar(big); continue; }
      const k = Math.min(1, Math.max(0, (p.age - p.delay) / 0.3));
      p.o.visible = k > 0;
      if (tag) p.o.scale.copy(p.size).multiplyScalar(big * Math.max(0.01, 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2)));
    }
  }
  private clear() {
    for (const o of this.group.children) {
      if (o.userData.ownGeo) (o as THREE.Mesh).geometry.dispose();
      if (o instanceof THREE.Sprite) { o.material.map?.dispose(); o.material.dispose(); }
    }
    this.group.clear(); this.parts = [];
  }
}
