/* ============================================================
   BUILD — renting spaces, putting up walls, cutting doorways and
   saying what each room is for.
   ============================================================ */
import type { GameState, OwnedPiece, PlacedDecor, Purpose, RoomState, SectionDef } from '../data/types';
import { PURPOSES } from '../data/rooms';
import { DECOR_BY_ID, fitsRoom } from '../data/decor';
import { S, bumpLayout, toast, getLayoutVersion, setUi, ui, fx } from './store';
import { building, spend, earn, bump, checkProgress, fmt } from './game';
import { rulesOf } from './scenario';
import { nice, art } from './econ';
import { reshape, freeName, footprint, spanEdges } from './fit';
import type { Tidied } from './fit';
import {
  DX, DZ, OPP, SIDES, tkey, ekey, edgeKind, reachable, closedAreas, roomAt, roomGeo, allLots, lotInfo, lotTilesOf, openLot, shutLot, lotAt, replan,
} from './layout';
import type { Edge, Tile } from './layout';

export const wallCost = () => building().wallCost;
export const doorCost = () => building().wallCost * 2;
const both = (e: Edge): [Edge, Edge] => [e, { x: e.x + DX[e.side], z: e.z + DZ[e.side], side: OPP[e.side] }];

/* --- what is in the way ------------------------------------------- */
interface Busy { floor: Map<string, PlacedDecor>; wall: Map<string, string>; spans: { ends: string; name: string }[]; }
/** everything standing or hanging in a section, by tile and by wall face */
function busyIn(s: GameState, section: SectionDef): Busy {
  const out: Busy = { floor: new Map(), wall: new Map(), spans: [] };
  const here = (id: string) => s.rooms[id]?.section === section.id;
  for (const d of s.decor) {
    if (!here(d.placement.roomId)) continue;
    const def = DECOR_BY_ID[d.decorId], pl = d.placement;
    if (pl.kind === 'wall') out.wall.set(pl.x + ',' + pl.z + ',' + pl.side, def.name);
    else for (const t of footprint(def, pl.x, pl.z, pl.rot)) out.floor.set(tkey(t.x, t.z), d);
  }
  for (const p of s.pieces) {
    const pl = p.placement;
    if (pl?.kind !== 'wall' || !here(pl.roomId)) continue;
    const name = art(p.artId).name, run = spanEdges(pl.x, pl.z, pl.side!, pl.span);
    run.forEach((e, i) => {
      out.wall.set(e.x + ',' + e.z + ',' + pl.side, name);
      // a new wall may not run into the middle of a picture
      if (i) out.spans.push({ ends: ekey(e.x, e.z, pl.side === 'N' || pl.side === 'S' ? 'W' : 'N'), name });
    });
  }
  return out;
}
const hung = (b: Busy, e: Edge) => both(e).map(q => b.wall.get(q.x + ',' + q.z + ',' + q.side)).find(Boolean);
const stood = (b: Busy, e: Edge) => both(e).map(q => b.floor.get(tkey(q.x, q.z))).find(Boolean);

/* --- drafts: what a stroke of the pointer would build ------------------- */
export interface Draft {
  edges: Edge[];
  blocked: Edge[];
  cost: number;
  /** why it cannot be built, or null when it can */
  why: string | null;
  /** the size of a room being drawn, in tiles */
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
    else if (pic) { out.blocked.push(e); out.why = `${pic.name} hangs across there.`; }
    else out.edges.push(e);
  }
  out.cost = out.edges.length * wallCost();
  return out;
}
/** a straight wall between two corners of the grid */
export function draftWall(section: SectionDef, ax: number, az: number, bx: number, bz: number): Draft {
  const want: Edge[] = [];
  if (Math.abs(bx - ax) >= Math.abs(bz - az)) for (let x = Math.min(ax, bx); x < Math.max(ax, bx); x++) want.push({ x, z: az, side: 'N' });
  else for (let z = Math.min(az, bz); z < Math.max(az, bz); z++) want.push({ x: ax, z, side: 'W' });
  return draft(section, want);
}
/** four walls round a box of tiles, leaving out those that stand already */
export function draftRoom(section: SectionDef, ax: number, az: number, bx: number, bz: number): Draft {
  const s = S();
  const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
  const want: Edge[] = [];
  let mine = 0;
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (s.leased.includes(lotAt(section, x, z) ?? '')) mine++;
  for (let x = x0; x <= x1; x++) want.push({ x, z: z0, side: 'N' }, { x, z: z1, side: 'S' });
  for (let z = z0; z <= z1; z++) want.push({ x: x0, z, side: 'W' }, { x: x1, z, side: 'E' });
  const d = draft(section, want);
  d.w = x1 - x0 + 1; d.d = z1 - z0 + 1;
  if (!mine) d.why ??= 'You can only build on floor you rent.';
  else if (d.w < 2 || d.d < 2) d.why ??= 'Drag wider: a room is at least 2 × 2.';
  else if (!d.edges.length) d.why ??= 'That is a room already.';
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
      const cx = area.reduce((n, t) => n + t.x, 0) / area.length, cz = area.reduce((n, t) => n + t.z, 0) / area.length;
      for (const t of area) for (const side of SIDES) {
        const e = { ...t, side };
        if (edgeKind(s, section, t.x, t.z, side) !== 'wall' || !way.has(tkey(t.x + DX[side], t.z + DZ[side]))) continue;
        if (hung(b, e) || stood(b, e)) continue;
        const next = roomAt(section, t.x + DX[side], t.z + DZ[side]);
        const use = next ? s.rooms[next]?.purpose : null;
        const score = Math.abs(t.x - cx) + Math.abs(t.z - cz) + (fresh.has(ekey(t.x, t.z, side)) ? 0 : 20) + (use && PURPOSES[use].staffOnly ? 10 : 0);
        if (!best || score < best.score) best = { e, score };
      }
    }
    if (!best) return null;
    walls[ekey(best.e.x, best.e.z, best.e.side)] = 'd';
    made++;
  }
  return null;
}
/** Put up a drafted wall. Returns the rooms it made. */
export function buildWalls(section: SectionDef, d: Draft): string[] | null {
  const s = S();
  if (d.why) { toast('info', d.why); return null; }
  if (!d.edges.length) return null;
  const k = snap(d.w ? 'the room' : 'the wall');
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
export function toggleDoor(section: SectionDef, e: Edge): boolean {
  const s = S(), kind = edgeKind(s, section, e.x, e.z, e.side), walls = (s.walls[section.id] ??= {}), q = ekey(e.x, e.z, e.side);
  if (kind === 'outer') { toast('info', 'That is the outside of the building.'); return false; }
  if (kind === 'entry') { toast('info', 'That is the front door. It stays.'); return false; }
  if (kind !== 'wall' && kind !== 'door') return false;
  const k = snap('the doorway'), b = busyIn(s, section);
  if (kind === 'wall') {
    const what = hung(b, e), item = stood(b, e);
    if (what || item) { toast('info', `${what ?? 'The ' + DECOR_BY_ID[item!.decorId].name} is in the way of a doorway there.`); return false; }
    if (!spend(doorCost())) return false;
    walls[q] = 'd';
  } else {
    walls[q] = 'w';
    if (reachable(s, section).size < closedAreas(s, section).reduce((n, a) => n + a.length, 0)) {
      walls[q] = 'd';
      toast('info', 'That is the only way in. Cut another doorway first.');
      return false;
    }
  }
  tellTidied(reshape(s));
  done(k);
  fx.sound?.('place');
  return true;
}
/** the wall or doorway nearest a point on the floor, within reach of a finger */
export function edgeNear(section: SectionDef, x: number, z: number, reach = 0.5): Edge | null {
  const s = S();
  let best: Edge | null = null, bestD = reach;
  const tx = Math.floor(x), tz = Math.floor(z);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const side of SIDES) {
    const t = { x: tx + i, z: tz + j }, kind = edgeKind(s, section, t.x, t.z, side);
    if (kind === 'open' || kind === 'none') continue;
    const along = side === 'N' || side === 'S';
    const line = along ? t.z + (side === 'S' ? 1 : 0) : t.x + (side === 'E' ? 1 : 0);
    const a = along ? t.x : t.z, p = along ? x : z, off = Math.abs((along ? z : x) - line);
    const d = Math.hypot(off, Math.max(0, a - p, p - a - 1));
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
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) if (!free(t.x + i, t.z + j)) return false;
    return true;
  });
  for (const n of PURPOSES[p].needs) {
    const any = n.decor.some(id => { const size = DECOR_BY_ID[id].size; return DECOR_BY_ID[id].kind === 'wall' || !size || goes(size[0], size[1]) || goes(size[1], size[0]); });
    if (!any) return `${/^[aeiou]/i.test(DECOR_BY_ID[n.decor[0]].name) ? 'an' : 'a'} ${DECOR_BY_ID[n.decor[0]].name.toLowerCase()}`;
  }
  return null;
}
export const purposeProblem = (roomId: string, p: Purpose): string | null => {
  const def = PURPOSES[p], tiles = roomGeo(roomId).tiles.length;
  if (S().level < def.level) return `Level ${def.level}`;
  if (tiles < def.minTiles) return `Needs ${def.minTiles} tiles, this has ${tiles}`;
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
  if (p !== 'exhibit') r.theme = null;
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
export function leaseLot(lotId: string): string | null {
  const s = S();
  if (!canLease(lotId)) { toast('bad', 'Rent the space next to it first.'); return null; }
  if (!spend(leaseNow(lotId), 'rent')) return null;
  const { section } = lotInfo(lotId), b = busyIn(s, section);
  openLot(s, lotId, e => !hung(b, e) && !stood(b, e));
  const t = reshape(s);
  tellTidied(t);
  bumpLayout();
  checkProgress();
  const at = lotTilesOf(lotId)[0];
  return roomAt(section, at.x, at.z);
}
/** why a space cannot be given back to the landlord, or null when it can */
export function canGiveUp(lotId: string): string | null {
  const s = S(), { section } = lotInfo(lotId);
  if (allLots(building())[0].id === lotId) return 'This space comes with the lease.';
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
export const lotsUnder = (roomId: string): string[] => {
  const g = roomGeo(roomId);
  return [...new Set(g.tiles.map((t: Tile) => lotAt(g.section, t.x, t.z)!))];
};
