/* ============================================================
   CHAIN — what the pictures on the wall say to each other, drawn.
   Coloured cords run between neighbours that share something, with
   what they are worth; the centrepiece wears a crown. While a
   picture is in the hand it all shows how things would be.
   ============================================================ */
import * as THREE from 'three';
import { ui, fx } from '../engine/store';
import { judge, placeAt, practice, rowWith, shownRow, PLACES } from '../engine/practice';
import { CENTRE_TIMES } from '../engine/hang';
import type { LinkKind } from '../engine/hang';

export const LINK_LOOK: Record<LinkKind, { icon: string; color: string; name: string }> = {
  maker: { icon: '✍️', color: '#ffc233', name: 'Same maker' },
  era: { icon: '🕰️', color: '#b98cff', name: 'Same time' },
  tradition: { icon: '🎨', color: '#3fd0b6', name: 'Same tradition' },
  opposites: { icon: '🌗', color: '#ff8fb8', name: 'Opposites' },
};
export interface ChainHost {
  /** the middle of a place, just proud of the wall, at that height */
  at(place: number, y: number): THREE.Vector3;
  /** into the room, away from that wall */
  out(place: number): THREE.Vector3;
  turn(place: number): number;
  standing(artId: string): THREE.Object3D | undefined;
  /** how much of the room one pixel covers */
  pixel(): number;
  still(): boolean;
}

const RIM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false });
const FRAME = (() => {
  // the outline of an empty place
  const s = new THREE.Shape(), w = 0.52, h = 0.62, hole = new THREE.Path();
  s.moveTo(-w, -h); s.lineTo(w, -h); s.lineTo(w, h); s.lineTo(-w, h);
  hole.moveTo(-w + 0.035, -h + 0.035); hole.lineTo(-w + 0.035, h - 0.035); hole.lineTo(w - 0.035, h - 0.035); hole.lineTo(w - 0.035, -h + 0.035);
  s.holes.push(hole);
  return new THREE.ShapeGeometry(s);
})();
export const cords: Record<LinkKind, THREE.MeshBasicMaterial> = {
  maker: new THREE.MeshBasicMaterial({ color: LINK_LOOK.maker.color, toneMapped: false }),
  era: new THREE.MeshBasicMaterial({ color: LINK_LOOK.era.color, toneMapped: false }),
  tradition: new THREE.MeshBasicMaterial({ color: LINK_LOOK.tradition.color, toneMapped: false }),
  opposites: new THREE.MeshBasicMaterial({ color: LINK_LOOK.opposites.color, toneMapped: false }),
};

/** a coloured pill with a few characters in it, always facing the viewer */
export function pill(text: string, color: string, tall: number): THREE.Sprite {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, font = '800 60px system-ui, sans-serif';
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 56;
  c.width = w; c.height = 96;
  g.fillStyle = color; g.beginPath(); g.roundRect(4, 4, w - 8, 88, 44); g.fill();
  g.lineWidth = 6; g.strokeStyle = 'rgba(255,255,255,.95)'; g.stroke();
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#1f1b2a';
  g.fillText(text, w / 2, 51);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true, toneMapped: false }));
  s.scale.set(tall * w / 96, tall, 1); s.renderOrder = 12;
  return s;
}

interface Part { o: THREE.Object3D; size: THREE.Vector3; delay: number; age: number; note: number }

export class Chain {
  readonly group = new THREE.Group();
  private host: ChainHost;
  private key = '';
  private had = new Set<string>();
  private parts: Part[] = [];
  constructor(host: ChainHost) { this.host = host; }

  /** `fresh`: the walls have been built anew, so the pictures are back where the row says */
  sync(fresh: boolean) {
    const p = practice();
    if (!p) { if (this.key) { this.clear(); this.key = ''; this.had.clear(); } return; }
    const held = ui.placing?.artId, at = held ? ui.aim?.place : undefined;
    const row = held && at !== undefined ? rowWith(held, at) : shownRow();
    const key = [held ?? '', at ?? '', p.stage, ...row].join('|');
    if (key === this.key && !fresh) return;
    this.key = key;
    this.clear();
    this.arrange(row, held);
    row.forEach((id, i) => {
      if (id) return;
      const rim = new THREE.Mesh(FRAME, RIM);
      rim.position.copy(this.host.at(i, 1.4)); rim.rotation.y = this.host.turn(i); rim.renderOrder = 1;
      this.group.add(rim);
    });
    const hang = judge(row), now = new Set<string>();
    let news = 0;
    for (const l of hang.links) {
      const name = [row[l.at], row[l.at + 1]].sort().join('+'), look = LINK_LOOK[l.kind];
      now.add(name);
      const isNew = !this.had.has(name), delay = isNew && !held ? 0.18 + news * 0.13 : 0;
      const a = this.host.at(l.at, 0.6), b = this.host.at(l.at + 1, 0.6);
      const mid = a.clone().add(b).multiplyScalar(0.5), corner = l.at === PLACES / 2 - 1;
      // round the corner the cord follows the wall; along a wall it hangs a little
      if (corner) mid.set(Math.min(a.x, b.x) + 0.12, 0, Math.min(a.z, b.z) + 0.12);
      mid.y = 0.36;
      a.addScaledVector(this.host.out(l.at), 0.07); b.addScaledVector(this.host.out(l.at + 1), 0.07);
      if (!corner) mid.addScaledVector(this.host.out(l.at), 0.07);
      const cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 16, 0.03, 6), cords[l.kind]);
      cord.userData.ownGeo = true;
      const tag = pill(`${look.icon} +${l.worth}`, look.color, 0.34);
      tag.position.copy(mid).setY(0.36).addScaledVector(this.host.out(l.at), 0.15).addScaledVector(this.host.out(l.at + 1), 0.15);
      this.add(cord, delay, -1); this.add(tag, delay, isNew && !held ? news : -1);
      if (isNew && !held) news++;
    }
    if (hang.centre >= 0) {
      const crown = pill(`👑 ×${CENTRE_TIMES}`, '#ffe9a8', 0.42), name = 'crown' + row[hang.centre];
      now.add(name);
      crown.position.copy(this.host.at(hang.centre, 2.42)).addScaledVector(this.host.out(hang.centre), 0.2);
      const isNew = !this.had.has(name) && !held;
      this.add(crown, isNew ? 0.18 + news * 0.13 : 0, isNew ? news + 2 : -1);
    }
    if (!held) this.had = now;
  }
  private add(o: THREE.Object3D, delay: number, note: number) {
    this.group.add(o);
    this.parts.push({ o, size: o.scale.clone(), delay, age: 0, note });
    if (delay > 0 && !this.host.still()) o.visible = false;
  }
  /** put every hung picture where this row has it; the one in the hand is drawn by the hand */
  private arrange(row: (string | null)[], held?: string) {
    for (const { artId, placement } of this.hung()) {
      const o = this.host.standing(artId);
      if (!o || !placement) continue;
      const i = row.indexOf(artId);
      o.visible = i >= 0 && artId !== held;
      if (i >= 0) { o.position.copy(this.host.at(i, 1.4)); o.rotation.y = this.host.turn(i); }
    }
  }
  private hung() { return shownRow().flatMap((artId, i) => (artId ? [{ artId, placement: placeAt(i) }] : [])); }
  step(dt: number) {
    // the figures stay readable on a small screen
    const big = THREE.MathUtils.clamp(21 * this.host.pixel() / 0.34, 1, 1.75);
    for (const p of this.parts) {
      const was = p.age, tag = (p.o as THREE.Sprite).isSprite;
      p.age += dt;
      if (p.note >= 0 && was <= p.delay && p.age > p.delay) fx.sound?.('note', p.note);
      if (!p.delay || this.host.still() || was > p.delay + 0.4) { if (tag) p.o.scale.copy(p.size).multiplyScalar(big); continue; }
      const k = Math.min(1, Math.max(0, (p.age - p.delay) / 0.3));
      p.o.visible = k > 0;
      // pops past its size and settles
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
