/* ============================================================
   BUILD — renting spaces, putting up walls, cutting doorways and
   saying what each room is for.
   ============================================================ */
import type { GameState, OwnedPiece, PlacedDecor, Placement, Purpose, RoomState, SectionDef } from '../data/types';
import { PURPOSES } from '../data/rooms';
import { DECOR_BY_ID, fitsRoom } from '../data/decor';
import { isPlot } from '../data/wing';
import { S, bumpLayout, toast, getLayoutVersion, setUi, ui, fx } from './store';
import { building, spend, earn, bump, checkProgress, fmt } from './game';
import { rulesOf } from './scenario';
import { nice, art } from './econ';
import { reshape, freeName, footprint, spanEdges } from './fit';
import type { Tidied } from './fit';
import {
  CELL, SX, SZ, OPP, SIDES, alongX, cellOf, tkey, ekey, edgeKind, reachable, closedAreas, roomAt, roomGeo, allLots, lotInfo, lotTilesOf, openLot, shutLot, lotAt, replan,
} from './layout';
import type { Edge } from './layout';

/** what a stretch of wall costs: priced by the metre, built by the half */
export const wallCost = (edges: number) => Math.round(building().wallCost * edges * CELL);
export const doorCost = () => building().wallCost * 2;
/** the same edge from its other side */
const flip = (e: Edge): Edge => ({ x: e.x + SX[e.side], z: e.z + SZ[e.side], side: OPP[e.side] });
const both = (e: Edge): [Edge, Edge] => [e, flip(e)];
/** the edge `n` cells further along the same line */
const alongBy = (e: Edge, n: number): Edge => (alongX(e.side) ? { ...e, x: e.x + n * CELL } : { ...e, z: e.z + n * CELL });
/** the edges that meet the joint where `e` begins, square to it, one on each side */
const cross = (e: Edge) => both(e).map(q => ekey(q.x, q.z, alongX(e.side) ? 'W' : 'N'));

/* --- what is in the way ------------------------------------------- */
interface Busy { floor: Map<string, PlacedDecor>; wall: Map<string, string>; spans: { ends: string; name: string }[]; }
/** everything standing or hanging in a section, by cell and by wall face */
function busyIn(s: GameState, section: SectionDef): Busy {
  const out: Busy = { floor: new Map(), wall: new Map(), spans: [] };
  const here = (id: string) => s.rooms[id]?.section === section.id;
  const hang = (pl: Placement, name: string) => spanEdges(pl.x, pl.z, pl.side!, pl.span).forEach((e, i) => {
    out.wall.set(e.x + ',' + e.z + ',' + pl.side, name);
    // a new wall may not run into the middle of a picture
    if (i) out.spans.push({ ends: ekey(e.x, e.z, alongX(pl.side!) ? 'W' : 'N'), name: `${name} hangs` });
  });
  for (const d of s.decor) {
    if (!here(d.placement.roomId)) continue;
    const def = DECOR_BY_ID[d.decorId], pl = d.placement;
    if (pl.kind === 'wall') hang(pl, def.name);
    else for (const t of footprint(def, pl.x, pl.z, pl.rot)) out.floor.set(tkey(t.x, t.z), d);
  }
  for (const p of s.pieces) {
    const pl = p.placement;
    if (pl?.kind !== 'wall' || !here(pl.roomId)) continue;
    hang(pl, art(p.artId).name);
  }
  // nor into the middle of a doorway
  for (const [k, v] of Object.entries(s.walls[section.id] ?? {})) {
    if (v !== 'd') continue;
    const [x, z, side] = k.split(','), e: Edge = { x: +x, z: +z, side: side as Edge['side'] }, pair = doorPair(s, section, e);
    if (pair[0].x === e.x && pair[0].z === e.z) for (const ends of cross(pair[1] ?? pair[0])) out.spans.push({ ends, name: 'A doorway is' });
  }
  return out;
}
const hung = (b: Busy, e: Edge) => both(e).map(q => b.wall.get(q.x + ',' + q.z + ',' + q.side)).find(Boolean);
/** what stands within a metre of that edge, on either side of it */
const stood = (b: Busy, e: Edge) => both(e).flatMap(q => [b.floor.get(tkey(q.x, q.z)), b.floor.get(tkey(q.x - SX[q.side], q.z - SZ[q.side]))]).find(Boolean);
/** the two edges of the doorway this edge belongs to */
function doorPair(s: GameState, section: SectionDef, e: Edge): Edge[] {
  const isDoor = (q: Edge) => edgeKind(s, section, q.x, q.z, q.side) === 'door';
  let back = 0;
  while (isDoor(alongBy(e, -back - 1))) back++;
  const first = alongBy(e, -(back % 2));
  return [first, alongBy(first, 1)].filter(isDoor);
}
/** can a doorway go in these two edges: a straight piece of wall, with nothing joining it in the middle? */
const wallPair = (s: GameState, section: SectionDef, a: Edge, b: Edge) =>
  [a, b].every(q => edgeKind(s, section, q.x, q.z, q.side) === 'wall')
  && both(b).every(q => edgeKind(s, section, q.x, q.z, alongX(q.side) ? 'W' : 'N') === 'open');

/* --- drafts: what a stroke of the pointer would build ------------------- */
export interface Draft {
  edges: Edge[];
  blocked: Edge[];
  cost: number;
  /** why it cannot be built, or null when it can */
  why: string | null;
  /** the size of a room being drawn, in metres */
  w?: number; d?: number;
}
function draft(section: SectionDef, want: Edge[]): Draft {
  const s = S(), b = busyIn(s, section), out: Draft = { edges: [], blocked: [], cost: 0, why: null };
  const seen = new Set<string>();
  for (const e of want) {
    const k = ekey(e.x, e.z, e.side);
    if (seen.has(k) || edgeKind(s, section, e.x, e.z, e.side) !== 'open') continue;
    seen.add(k);
    const [p, q] = both(e).map(t => b.floor.get(tkey(t.x, t.z)));
    const pic = b.spans.find(x => x.ends === k);
    if (p && p === q) { out.blocked.push(e); out.why = `The ${DECOR_BY_ID[p.decorId].name} is in the way.`; }
    else if (pic) { out.blocked.push(e); out.why = `${pic.name} in the way there.`; }
    else out.edges.push(e);
  }
  out.cost = wallCost(out.edges.length);
  return out;
}
/** a straight wall between two corners of the grid */
export function draftWall(section: SectionDef, ax: number, az: number, bx: number, bz: number): Draft {
  const want: Edge[] = [];
  if (Math.abs(bx - ax) >= Math.abs(bz - az)) for (let x = Math.min(ax, bx); x < Math.max(ax, bx); x += CELL) want.push({ x, z: az, side: 'N' });
  else for (let z = Math.min(az, bz); z < Math.max(az, bz); z += CELL) want.push({ x: ax, z, side: 'W' });
  return draft(section, want);
}
/** The box between two cells, eased out to a wall that runs half a metre outside it:
 *  nobody wants a gap too narrow to walk through. */
export function snapBox(section: SectionDef, ax: number, az: number, bx: number, bz: number): [number, number, number, number] {
  const s = S();
  const box: [number, number, number, number] = [Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz)];
  const kind = (x: number, z: number, side: Edge['side']) => edgeKind(s, section, x, z, side);
  for (const side of SIDES) {
    const [x0, z0, x1, z1] = box, ax = alongX(side);
    let ok = true;
    for (let v = ax ? x0 : z0; ok && v <= (ax ? x1 : z1); v += CELL) {
      const x = ax ? v : side === 'W' ? x0 : x1, z = ax ? (side === 'N' ? z0 : z1) : v;
      const out = kind(x + SX[side], z + SZ[side], side);
      ok = kind(x, z, side) === 'open' && (out === 'wall' || out === 'outer');
    }
    if (ok) box[side === 'W' ? 0 : side === 'N' ? 1 : side === 'E' ? 2 : 3] += SX[side] + SZ[side];
  }
  return box;
}
const MIN_ROOM = 1.5;
const a = (thing: string) => (/^[aeiou]/i.test(thing) ? 'an ' : 'a ') + thing.toLowerCase();
/** is a box of this size enough for that kind of room? */
function tooSmall(p: Purpose, w: number, d: number): string | null {
  const def = PURPOSES[p], name = a(def.name);
  if (w * d < def.minArea) return `${name[0].toUpperCase() + name.slice(1)} needs ${def.minArea} m². This is ${w * d}.`;
  for (const n of def.needs) {
    const fits = n.decor.some(id => { const [x, y] = DECOR_BY_ID[id].size ?? [1, 1]; return DECOR_BY_ID[id].kind === 'wall' || (Math.min(w, d) >= Math.min(x, y) && Math.max(w, d) >= Math.max(x, y)); });
    if (!fits) return `Too narrow for ${a(DECOR_BY_ID[n.decor[0]].name)}.`;
  }
  return null;
}
/** four walls round a box of cells, leaving out those that stand already */
export function draftRoom(section: SectionDef, x0: number, z0: number, x1: number, z1: number, plan: Purpose | null = null): Draft {
  const s = S();
  const want: Edge[] = [];
  let mine = 0;
  for (let x = x0; x <= x1; x += CELL) for (let z = z0; z <= z1; z += CELL) if (s.leased.includes(lotAt(section, x, z) ?? '')) mine++;
  for (let x = x0; x <= x1; x += CELL) want.push({ x, z: z0, side: 'N' }, { x, z: z1, side: 'S' });
  for (let z = z0; z <= z1; z += CELL) want.push({ x: x0, z, side: 'W' }, { x: x1, z, side: 'E' });
  const d = draft(section, want);
  d.w = x1 - x0 + CELL; d.d = z1 - z0 + CELL;
  if (!mine) d.why ??= 'You can only build on floor you rent.';
  else if (d.w < MIN_ROOM || d.d < MIN_ROOM) d.why ??= 'Drag wider: a room is at least 1.5 m across.';
  else if (!d.edges.length) d.why ??= 'That is a room already. Tap it to change what it is.';
  if (plan && !d.why) d.why = tooSmall(plan, d.w, d.d);
  return d;
}

/* --- doing and undoing ---------------------------------------------------- */
interface Snap { of: GameState; after: number; paid: number; walls: string; rooms: string; decor: string; hung: string; staff: string; label: string; }
let undoStack: Snap[] = [];
function snap(label: string): Snap {
  const s = S();
  return {
    of: s, after: 0, paid: s.money, label, walls: JSON.stringify(s.walls), rooms: JSON.stringify(s.rooms), decor: JSON.stringify(s.decor),
    hung: JSON.stringify(s.pieces.map(p => [p.artId, p.placement])), staff: JSON.stringify(s.staffers.map(m => [m.id, m.rooms, m.at])),
  };
}
function restore(k: Snap) {
  const s = S();
  s.walls = JSON.parse(k.walls) as GameState['walls'];
  s.rooms = JSON.parse(k.rooms) as Record<string, RoomState>;
  s.decor = JSON.parse(k.decor) as PlacedDecor[];
  const pl = new Map(JSON.parse(k.hung) as [string, OwnedPiece['placement']][]);
  for (const p of s.pieces) p.placement = pl.get(p.artId) ?? null;
  for (const [id, rooms, at] of JSON.parse(k.staff) as [number, string[], string | undefined][]) {
    const m = s.staffers.find(x => x.id === id);
    if (m) { m.rooms = rooms; m.at = at ?? undefined; }
  }
  replan(s, true);
}
const last = () => { const k = undoStack[undoStack.length - 1]; return k && k.of === S() && k.after === getLayoutVersion() ? k : null; };
/** what Undo would take back, while nothing else has changed since */
export const canUndo = () => last()?.label ?? null;
export function undoBuild() {
  const k = last(), s = S();
  if (!k) return;
  undoStack.pop();
  restore(k);
  s.money += k.paid;
  keepFocus();
  bumpLayout();
  const before = undoStack[undoStack.length - 1];
  if (before) before.after = getLayoutVersion();
}
function done(k: Snap) {
  const s = S();
  if (!last()) undoStack = [];
  k.paid -= s.money;                           // what the step cost, for giving back
  bumpLayout();
  k.after = getLayoutVersion();
  undoStack.push(k);
  if (undoStack.length > 30) undoStack.shift();
}
/** the room on screen may have been walled away or swallowed */
function keepFocus() {
  const s = S();
  if (s.rooms[ui.focusRoom]) return;
  const id = Object.values(s.rooms).find(r => r.section === ui.sectionId)?.id;
  if (id) setUi({ focusRoom: id });
}
/** say what had to be put away, and give the money back */
function tellTidied(t: Tidied) {
  if (t.refund) earn(t.refund);
  const bits = [
    t.stored.length ? `${t.stored.length === 1 ? art(t.stored[0]).name : t.stored.length + ' pieces'} went to storage` : '',
    t.packed.length ? `${t.packed.length === 1 ? 'the ' + t.packed[0] : t.packed.length + ' things'} went back to the shop for ${fmt(t.refund)}` : '',
  ].filter(Boolean);
  if (bits.length) { const text = bits.join(', and ') + '.'; toast('info', text[0].toUpperCase() + text.slice(1)); }
}

/* --- walls and doorways ------------------------------------------------- */
/** Somewhere no longer has a way in: cut it a doorway, in the new walls if possible. False when there is no room for one. */
function giveDoors(section: SectionDef, fresh: Set<string>): number | null {
  const s = S(), b = busyIn(s, section), walls = (s.walls[section.id] ??= {});
  let made = 0;
  for (let guard = 0; guard < 40; guard++) {
    const way = reachable(s, section);
    const shut = closedAreas(s, section).filter(a => !way.has(tkey(a[0].x, a[0].z)));
    if (!shut.length) return made;
    let best: { e: Edge; score: number } | null = null;
    for (const area of shut) {
      const xs = area.map(t => t.x), zs = area.map(t => t.z), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
      // by a corner, on a long side: that leaves the most usable floor
      const corner = (e: Edge) => (alongX(e.side) ? Math.min(e.x - x0, x1 - CELL - e.x) - (x1 - x0) * 0.1 : Math.min(e.z - z0, z1 - CELL - e.z) - (z1 - z0) * 0.1);
      for (const t of area) for (const side of SIDES) {
        const e = { ...t, side }, e2 = alongBy(e, 1);
        if (edgeKind(s, section, t.x, t.z, side) !== 'wall' || !way.has(tkey(t.x + SX[side], t.z + SZ[side]))) continue;
        if (!wallPair(s, section, e, e2) || !way.has(tkey(e2.x + SX[side], e2.z + SZ[side]))) continue;
        if (hung(b, e) || stood(b, e) || hung(b, e2) || stood(b, e2)) continue;
        const next = roomAt(section, t.x + SX[side], t.z + SZ[side]);
        const use = next ? s.rooms[next]?.purpose : null;
        const score = corner(e) + (fresh.has(ekey(t.x, t.z, side)) ? 0 : 20) + (use && PURPOSES[use].staffOnly ? 10 : 0);
        if (!best || score < best.score) best = { e, score };
      }
    }
    if (!best) return null;
    for (const e of [best.e, alongBy(best.e, 1)]) walls[ekey(e.x, e.z, e.side)] = 'd';
    made++;
  }
  return null;
}
/** Put up a drafted wall. Returns the rooms it made. With `plan`, the room at that cell gets its use at once. */
export function buildWalls(section: SectionDef, d: Draft, plan?: { use: Purpose; x: number; z: number }): string[] | null {
  const s = S();
  if (d.why) { toast('info', d.why); return null; }
  if (!d.edges.length) return null;
  const k = snap(plan ? 'the ' + PURPOSES[plan.use].name.toLowerCase() : d.w ? 'the room' : 'the wall');
  if (!spend(d.cost)) return null;
  const walls = (s.walls[section.id] ??= {}), fresh = new Set<string>();
  for (const e of d.edges) { const q = ekey(e.x, e.z, e.side); walls[q] = 'w'; fresh.add(q); }
  if (giveDoors(section, fresh) === null) {
    restore(k); s.money = k.paid;
    toast('bad', 'That would shut a room in with no space for a doorway. Move something out of the way first.');
    return null;
  }
  const t = reshape(s);
  tellTidied(t);
  if (t.born.length) { bump('roomsBuilt'); }
  const drawn = plan && s.rooms[roomAt(section, plan.x, plan.z) ?? ''];
  if (plan && drawn && drawn.purpose === null && !purposeProblem(drawn.id, plan.use)) {
    drawn.purpose = plan.use; drawn.name = freeName(s, PURPOSES[plan.use].name, drawn.id);
    bump('roomUses');
  }
  keepFocus();
  done(k);
  fx.sound?.('place');
  checkProgress();
  return t.born;
}
/** Take down walls and doorways. What hung on them goes to storage. */
export function knockDown(section: SectionDef, edges: Edge[]): boolean {
  const s = S(), walls = s.walls[section.id] ?? {};
  const keys = [...new Set(edges.filter(e => { const q = edgeKind(s, section, e.x, e.z, e.side); return q === 'wall' || q === 'door'; }).map(e => ekey(e.x, e.z, e.side)))];
  if (!keys.length) {
    if (edges.some(e => edgeKind(s, section, e.x, e.z, e.side) === 'outer')) toast('info', 'That wall holds the building up. Only your own walls come down.');
    return false;
  }
  const k = snap('knocking down');
  for (const q of keys) delete walls[q];
  tellTidied(reshape(s));
  keepFocus();
  done(k);
  fx.sound?.('dig');
  checkProgress();
  return true;
}
/** Tap a wall: it gets a doorway. Tap a doorway: it is bricked up again, if there is another way round. */
export function toggleDoor(section: SectionDef, at: DoorAt): boolean {
  const s = S(), walls = (s.walls[section.id] ??= {}), set = (v: 'w' | 'd') => { for (const e of at.edges) walls[ekey(e.x, e.z, e.side)] = v; };
  if (at.why) { toast('info', at.why); return false; }
  const k = snap('the doorway');
  if (!at.is) {
    if (!spend(doorCost())) return false;
    set('d');
  } else {
    set('w');
    if (reachable(s, section).size < closedAreas(s, section).reduce((n, a) => n + a.length, 0)) {
      set('d');
      toast('info', 'That is the only way in. Cut another doorway first.');
      return false;
    }
  }
  tellTidied(reshape(s));
  done(k);
  fx.sound?.('place');
  return true;
}
/** a doorway, or the place for one */
export interface DoorAt { edges: Edge[]; is: boolean; why: string | null; }
/** the doorway nearest a point, or where one would be cut in the wall there */
export function doorNear(section: SectionDef, x: number, z: number, reach = 0.5): DoorAt | null {
  const s = S(), e = edgeNear(section, x, z, reach);
  if (!e) return null;
  const kind = edgeKind(s, section, e.x, e.z, e.side);
  if (kind === 'outer') return { edges: [e], is: false, why: 'That is the outside of the building.' };
  if (kind === 'entry') return { edges: [e], is: false, why: 'That is the front door. It stays.' };
  if (kind === 'door') return { edges: doorPair(s, section, e), is: true, why: null };
  // centred on the pointer where the wall allows it
  const p = alongX(e.side) ? x - e.x : z - e.z;
  const pairs = (p < CELL / 2 ? [[-1, 0], [0, 1]] : [[0, 1], [-1, 0]]).map(q => q.map(n => alongBy(e, n))).filter(([a, b]) => wallPair(s, section, a, b));
  if (!pairs.length) return { edges: [e], is: false, why: 'Too short a wall for a doorway.' };
  const b = busyIn(s, section);
  const block = (q: Edge[]) => { for (const y of q) { const h = hung(b, y), f = stood(b, y); if (h || f) return h ?? 'The ' + DECOR_BY_ID[f!.decorId].name; } return null; };
  const free = pairs.find(q => !block(q));
  return free ? { edges: free, is: false, why: null } : { edges: pairs[0], is: false, why: `${block(pairs[0])} is in the way of a doorway there.` };
}
/** the walls a rubber at that point takes away: a metre at a time, and doorways whole */
export function rubAt(section: SectionDef, x: number, z: number, reach = 0.5): Edge[] {
  const s = S(), e = edgeNear(section, x, z, reach);
  if (!e) return [];
  const kind = edgeKind(s, section, e.x, e.z, e.side);
  if (kind === 'door') return doorPair(s, section, e);
  if (kind !== 'wall') return [e];
  const next = alongBy(e, (alongX(e.side) ? x - e.x : z - e.z) < CELL / 2 ? -1 : 1);
  return edgeKind(s, section, next.x, next.z, next.side) === 'wall' ? [e, next] : [e];
}
/** the wall or doorway nearest a point on the floor, within reach of a finger */
export function edgeNear(section: SectionDef, x: number, z: number, reach = 0.5): Edge | null {
  const s = S(), n = Math.ceil(reach / CELL);
  let best: Edge | null = null, bestD = reach;
  const tx = cellOf(x), tz = cellOf(z);
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const side of SIDES) {
    const t = { x: tx + i * CELL, z: tz + j * CELL }, kind = edgeKind(s, section, t.x, t.z, side);
    if (kind === 'open' || kind === 'none') continue;
    const along = alongX(side);
    const line = along ? t.z + (side === 'S' ? CELL : 0) : t.x + (side === 'E' ? CELL : 0);
    const a = along ? t.x : t.z, p = along ? x : z, off = Math.abs((along ? z : x) - line);
    const d = Math.hypot(off, Math.max(0, a - p, p - a - CELL));
    if (d < bestD) { bestD = d; best = { ...t, side }; }
  }
  return best;
}

/* --- what a room is for --------------------------------------------------- */
/** what would have to leave a room if its use changed */
export function wouldLeave(roomId: string, p: Purpose): { pieces: number; things: number } {
  const s = S();
  return {
    pieces: p === 'exhibit' ? 0 : s.pieces.filter(x => x.placement?.roomId === roomId).length,
    things: s.decor.filter(d => d.placement.roomId === roomId && !fitsRoom(DECOR_BY_ID[d.decorId], p, d.old)).length,
  };
}
/** the first thing this use needs that has no place to stand in a room of this shape, even with the floor clear */
function tooTight(roomId: string, p: Purpose): string | null {
  const g = roomGeo(roomId), free = (x: number, z: number) => g.tileSet.has(tkey(x, z)) && !g.doorFront.has(tkey(x, z));
  const goes = (w: number, d: number) => g.tiles.some(t => {
    for (let i = 0; i < w; i += CELL) for (let j = 0; j < d; j += CELL) if (!free(t.x + i, t.z + j)) return false;
    return true;
  });
  for (const n of PURPOSES[p].needs) {
    const any = n.decor.some(id => { const size = DECOR_BY_ID[id].size; return DECOR_BY_ID[id].kind === 'wall' || !size || goes(size[0], size[1]) || goes(size[1], size[0]); });
    if (!any) return a(DECOR_BY_ID[n.decor[0]].name);
  }
  return null;
}
export const purposeProblem = (roomId: string, p: Purpose): string | null => {
  const def = PURPOSES[p], area = roomGeo(roomId).area;
  if (S().level < def.level) return `Level ${def.level}`;
  if (area < def.minArea) return `Needs ${def.minArea} m², this has ${area}`;
  const tight = tooTight(roomId, p);
  if (tight) return `Too narrow for ${tight}`;
  return null;
};
export function setPurpose(roomId: string, p: Purpose): boolean {
  const s = S(), r = s.rooms[roomId], why = r ? purposeProblem(roomId, p) : 'Gone';
  if (!r || r.purpose === p) return false;
  if (why) { toast('info', why + '.'); return false; }
  const k = snap('the change of use');
  const first = r.purpose === null;
  r.purpose = p;
  if (p !== 'exhibit') { r.theme = null; delete r.way; }
  // a space keeps the name it came with when it becomes a gallery; anything else is named for what it is
  if (!r.named && !(p === 'exhibit' && first && r.name !== 'New room')) r.name = freeName(s, PURPOSES[p].name, roomId);
  tellTidied(reshape(s));
  if (!first || p !== 'exhibit') bump('roomUses');
  done(k);
  fx.sound?.('good');
  checkProgress();
  return true;
}
export function renameRoom(roomId: string, name: string) {
  const r = S().rooms[roomId], n = name.trim().slice(0, 24);
  if (!r || !n || n === r.name) return;
  r.name = n; r.named = true;
  bumpLayout();
}

/* --- renting space ---------------------------------------------------------- */
/** can this space be rented: it must join on to what is rented already, or have a door of its own */
export function canLease(lotId: string): boolean {
  const s = S();
  if (s.leased.includes(lotId) || !allLots(building()).some(l => l.id === lotId)) return false;
  return lotInfo(lotId).lot.doors.some(d => d.to === 'outside' || s.leased.includes(d.to));
}
/** a space's weekly rent under this museum's house rules */
export const lotRent = (lotId: string) => Math.round(lotInfo(lotId).lot.rent * (rulesOf(S())?.rentMult ?? 1));
/** days left until the weekly rent falls due (1..7) */
export const daysToRent = () => 7 - ((S().day - 1) % 7);
/** what a new space costs today: only the rest of this week, the full rent comes on rent night */
export const leaseNow = (lotId: string) => nice(lotInfo(lotId).lot.rent * (rulesOf(S())?.rentMult ?? 1) * daysToRent() / 7);
/** a space becomes part of the museum, with a way through to its neighbours */
export function takeOn(lotId: string) {
  const s = S(), b = busyIn(s, lotInfo(lotId).section);
  openLot(s, lotId, e => !hung(b, e) && !stood(b, e));
  return reshape(s);
}
export function leaseLot(lotId: string): string | null {
  if (!canLease(lotId) || isPlot(lotId)) { toast('bad', 'Rent the space next to it first.'); return null; }
  if (!spend(leaseNow(lotId), 'rent')) return null;
  tellTidied(takeOn(lotId));
  bumpLayout();
  checkProgress();
  const { section } = lotInfo(lotId), at = lotTilesOf(lotId)[0];
  return roomAt(section, at.x, at.z);
}
/** why a space cannot be given back to the landlord, or null when it can */
export function canGiveUp(lotId: string): string | null {
  const s = S(), { section } = lotInfo(lotId);
  if (allLots(building())[0].id === lotId) return 'This space comes with the lease.';
  if (isPlot(lotId)) return 'You built it: it is yours.';
  const b = busyIn(s, section);
  if (lotTilesOf(lotId).some(t => b.floor.has(tkey(t.x, t.z)) || SIDES.some(q => b.wall.has(t.x + ',' + t.z + ',' + q)))) return 'Empty it first.';
  const trial = { ...s, leased: s.leased.filter(id => id !== lotId) };
  const left = closedAreas(trial, section).reduce((n, a) => n + a.length, 0);
  return reachable(trial, section).size < left ? 'Other rooms are reached through it.' : null;
}
export function giveUpLot(lotId: string) {
  const why = canGiveUp(lotId), s = S();
  if (why) { toast('bad', why); return; }
  shutLot(s, lotId);
  tellTidied(reshape(s));
  keepFocus();
  toast('info', `You gave up the ${lotInfo(lotId).lot.name}.`);
  bumpLayout();
}
/** the spaces a room stands on */
export { lotsOf as lotsUnder } from './layout';
