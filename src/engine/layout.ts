/* ============================================================
   LAYOUT — the floor plan.
   A building is empty floor, cut into spaces for rent. Inside the
   rented part the player puts up walls and doorways. Everything
   else follows from those: a room is whatever a wall closes off.
   The plan is worked out here from the saved walls whenever they
   change (`replan`), and read by everyone else.

   Lengths are in metres. The floor is ruled into half-metre cells:
   a cell is named by its lowest corner, so x and z go up by CELL.
   A doorway is two cells wide.
   ============================================================ */
import type { BuildingDef, DoorDef, GameState, LotDef, RoomState, SectionDef, Side } from '../data/types';
import { BUILDINGS, BUILDING_BY_ID, PRACTICE_ROOM } from '../data/buildings';
import { WING } from '../data/wing';
import type { HallId } from '../data/wing';

export const SIDES: Side[] = ['N', 'E', 'S', 'W'];
export const DX: Record<Side, number> = { N: 0, S: 0, E: 1, W: -1 };
export const DZ: Record<Side, number> = { N: -1, S: 1, E: 0, W: 0 };
export const OPP: Record<Side, Side> = { N: 'S', S: 'N', E: 'W', W: 'E' };

/** the side of a cell of the floor, in metres */
export const CELL = 0.5;
/** from a cell to the next one on that side */
export const SX: Record<Side, number> = { N: 0, S: 0, E: CELL, W: -CELL };
export const SZ: Record<Side, number> = { N: -CELL, S: CELL, E: 0, W: 0 };
/** the cell a point is in */
export const cellOf = (v: number) => Math.floor(v / CELL) * CELL;
/** does this side run along x? */
export const alongX = (side: Side) => side === 'N' || side === 'S';

export const tkey = (x: number, z: number) => x + ',' + z;
export const wkey = (x: number, z: number, side: Side) => x + ',' + z + ',' + side;
/** the one name of an edge, whichever of its two cells you come from: always the N or W side of a cell */
export const ekey = (x: number, z: number, side: Side) =>
  side === 'S' ? wkey(x, z + CELL, 'N') : side === 'E' ? wkey(x + CELL, z, 'W') : wkey(x, z, side);

export interface Tile { x: number; z: number; }
export interface Edge { x: number; z: number; side: Side; }
export interface WallEdge extends Edge {
  /** a way through: to another room, or outside */
  door: { to: string } | null;
  /** nothing of ours on the other side: the shell of the building, or a space not yet rented */
  outer: boolean;
}

export interface Geo {
  id: string;
  section: SectionDef;
  tiles: Tile[];
  tileSet: Set<string>;
  /** floor area in square metres */
  area: number;
  walls: WallEdge[];          // every wall as seen from inside, doorways included
  wallMap: Map<string, WallEdge>;
  doorFront: Set<string>;     // cells that must stay clear (a metre in front of doorways)
  cx: number; cz: number;     // centre, for the camera
  minX: number; maxX: number; minZ: number; maxZ: number;
}

/* --- what never changes: the empty building ------------------- */
interface Floor { lotOf: Map<string, string>; tiles: Tile[]; minX: number; maxX: number; minZ: number; maxZ: number; entry: { lot: LotDef; door: DoorDef; cells: Edge[] } | null; }
/** the two edges of a doorway given by the whole metre it stands in */
function doorCells(d: { x: number; z: number; side: Side }): Edge[] {
  const x = d.x + (d.side === 'E' ? 1 - CELL : 0), z = d.z + (d.side === 'S' ? 1 - CELL : 0);
  return [{ x, z, side: d.side }, alongX(d.side) ? { x: x + CELL, z, side: d.side } : { x, z: z + CELL, side: d.side }];
}
const floors = new Map<string, Floor>();
const lotIndex = new Map<string, { building: BuildingDef; section: SectionDef; lot: LotDef }>();
const lotTiles = new Map<string, Tile[]>();
const sectionIndex = new Map<string, SectionDef>();
for (const b of [...BUILDINGS, PRACTICE_ROOM]) for (const sec of b.sections) {
  const f: Floor = { lotOf: new Map(), tiles: [], minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, entry: null };
  sectionIndex.set(sec.id, sec);
  for (const l of sec.lots) {
    lotIndex.set(l.id, { building: b, section: sec, lot: l });
    const mine: Tile[] = [];
    for (const r of l.rects) for (let x = r.x; x < r.x + r.w; x += CELL) for (let z = r.z; z < r.z + r.d; z += CELL) {
      if (f.lotOf.has(tkey(x, z))) continue;
      f.lotOf.set(tkey(x, z), l.id); mine.push({ x, z }); f.tiles.push({ x, z });
      f.minX = Math.min(f.minX, x); f.maxX = Math.max(f.maxX, x + CELL);
      f.minZ = Math.min(f.minZ, z); f.maxZ = Math.max(f.maxZ, z + CELL);
    }
    lotTiles.set(l.id, mine);
    const d = l.doors.find(q => q.to === 'outside');
    if (d && !f.entry) f.entry = { lot: l, door: d, cells: doorCells(d) };
  }
  floors.set(sec.id, f);
}

export function lotInfo(lotId: string) {
  const info = lotIndex.get(lotId);
  if (!info) throw new Error('unknown space ' + lotId);
  return info;
}
export const lotTilesOf = (lotId: string): Tile[] => lotTiles.get(lotId) ?? [];
export const lotArea = (lotId: string): number => lotTilesOf(lotId).length * CELL * CELL;
export const allLots = (b: BuildingDef): LotDef[] => b.sections.flatMap(s => s.lots);
export const lotAt = (section: SectionDef, x: number, z: number): string | null => floors.get(section.id)!.lotOf.get(tkey(x, z)) ?? null;
export function sectionBounds(section: SectionDef) {
  const { minX, maxX, minZ, maxZ } = floors.get(section.id)!;
  return { minX, maxX, minZ, maxZ };
}
/** the section's street door or stair head */
export const sectionEntry = (section: SectionDef) => floors.get(section.id)!.entry;

/* --- edges ----------------------------------------------------- */
export type EdgeKind = 'open' | 'wall' | 'door' | 'entry' | 'outer' | 'none';
/** what stands on one side of a cell. 'none' means the cell itself is not ours. */
export function edgeKind(s: GameState, section: SectionDef, x: number, z: number, side: Side): EdgeKind {
  const f = floors.get(section.id)!;
  const here = f.lotOf.get(tkey(x, z));
  if (!here || !s.leased.includes(here)) return 'none';
  const there = f.lotOf.get(tkey(x + SX[side], z + SZ[side]));
  if (!there) return f.entry?.cells.some(e => e.x === x && e.z === z && e.side === side) ? 'entry' : 'outer';
  if (!s.leased.includes(there)) return 'outer';
  const w = s.walls[section.id]?.[ekey(x, z, side)];
  return w === 'w' ? 'wall' : w === 'd' ? 'door' : 'open';
}
export const passable = (k: EdgeKind) => k === 'open' || k === 'door';

/** every cell you can walk to from the section's own entrance */
export function reachable(s: GameState, section: SectionDef): Set<string> {
  const e = floors.get(section.id)!.entry?.cells[0];
  const seen = new Set<string>();
  if (!e || edgeKind(s, section, e.x, e.z, e.side) !== 'entry') return seen;
  const q: Tile[] = [{ x: e.x, z: e.z }];
  seen.add(tkey(e.x, e.z));
  while (q.length) {
    const t = q.pop()!;
    for (const side of SIDES) {
      if (!passable(edgeKind(s, section, t.x, t.z, side))) continue;
      const n = { x: t.x + SX[side], z: t.z + SZ[side] }, k = tkey(n.x, n.z);
      if (!seen.has(k)) { seen.add(k); q.push(n); }
    }
  }
  return seen;
}
/** rented floor, cut up by its walls */
export function closedAreas(s: GameState, section: SectionDef): Tile[][] {
  const out: Tile[][] = [], seen = new Set<string>();
  for (const t0 of floors.get(section.id)!.tiles) {
    if (seen.has(tkey(t0.x, t0.z)) || !s.leased.includes(lotAt(section, t0.x, t0.z)!)) continue;
    const comp: Tile[] = [], q = [t0];
    seen.add(tkey(t0.x, t0.z));
    while (q.length) {
      const t = q.pop()!;
      comp.push(t);
      for (const side of SIDES) {
        if (edgeKind(s, section, t.x, t.z, side) !== 'open') continue;
        const n = { x: t.x + SX[side], z: t.z + SZ[side] }, k = tkey(n.x, n.z);
        if (!seen.has(k)) { seen.add(k); q.push(n); }
      }
    }
    comp.sort((a, b) => a.x - b.x || a.z - b.z);
    out.push(comp);
  }
  return out;
}

/* --- the live plan --------------------------------------------- */
interface Plan { for: GameState | null; rooms: Map<string, Geo>; roomOf: Map<string, Map<string, string>>; }
let plan: Plan = { for: null, rooms: new Map(), roomOf: new Map() };

export interface Replanned {
  /** new rooms, and the room each was cut out of (null for newly rented floor) */
  born: { id: string; from: string | null }[];
  /** rooms that are no more, and the one that swallowed them */
  gone: { room: RoomState; into: string | null }[];
}
/** how high the middle of a picture hangs: a salon hang has two rows */
export const hangY = (salon: boolean, row?: 1) => (!salon ? 1.4 : row ? 1.72 : 0.78);
const nobody = (): RoomState => ({ id: '', section: '', name: 'New room', purpose: null, at: { x: 0, z: 0 }, theme: null, floor: 'concrete', wall: 'plaster', lighting: 0, dirt: 0 });

/** Work the rooms out afresh from the walls. A room keeps its identity (use, theme, paint) on the
 *  piece of floor that holds most of it; anything left over is a new room. */
/** `afresh`: go by what the rooms themselves say, not by the last plan (after loading or undoing). */
export function replan(s: GameState, afresh = false): Replanned {
  const old = plan.for === s && !afresh ? plan : null;
  const next: Plan = { for: s, rooms: new Map(), roomOf: new Map() };
  const born: Replanned['born'] = [], gone: Replanned['gone'] = [];
  const known = Object.values(s.rooms);
  s.rooms = {};
  for (const section of BUILDING_BY_ID[s.buildingId].sections) {
    const areas = closedAreas(s, section);
    const was = new Map<string, string>();               // cell -> the room it used to be in
    const mine = known.filter(r => r.section === section.id);
    if (old?.roomOf.has(section.id)) for (const [k, id] of old.roomOf.get(section.id)!) was.set(k, id);
    else for (const r of mine) was.set(tkey(r.at.x, r.at.z), r.id);
    const claims: { area: number; id: string; n: number }[] = [];
    const parent: (string | null)[] = [];
    areas.forEach((tiles, i) => {
      const n = new Map<string, number>();
      for (const t of tiles) { const id = was.get(tkey(t.x, t.z)); if (id) n.set(id, (n.get(id) ?? 0) + 1); }
      parent[i] = null;
      let top = 0;
      for (const [id, k] of n) { claims.push({ area: i, id, n: k }); if (k > top) { top = k; parent[i] = id; } }
    });
    claims.sort((a, b) => b.n - a.n);
    const taken = new Set<string>(), idOf: (string | undefined)[] = [];
    for (const c of claims) if (idOf[c.area] === undefined && !taken.has(c.id) && mine.some(r => r.id === c.id)) { idOf[c.area] = c.id; taken.add(c.id); }
    const roomOf = new Map<string, string>();
    areas.forEach((tiles, i) => {
      let id = idOf[i];
      const before = mine.find(r => r.id === id);
      let room: RoomState;
      if (before) room = before;
      else {
        const lot = lotAt(section, tiles[0].x, tiles[0].z)!;
        id = parent[i] === null && !known.some(r => r.id === lot) && !s.rooms[lot] ? lot : 'r' + s.nextUid++;
        const from = mine.find(r => r.id === parent[i]);
        room = { ...nobody(), ...(from ? { floor: from.floor, wall: from.wall, lighting: from.lighting, dirt: from.dirt } : { name: lotInfo(lot).lot.name }) };
        born.push({ id, from: from?.id ?? null });
      }
      room.id = id!; room.section = section.id;
      if (!before || !tiles.some(t => t.x === room.at.x && t.z === room.at.z)) room.at = { ...tiles[0] };
      s.rooms[id!] = room;
      for (const t of tiles) roomOf.set(tkey(t.x, t.z), id!);
    });
    next.roomOf.set(section.id, roomOf);
    for (const r of mine) if (!taken.has(r.id)) {
      const into = claims.find(c => c.id === r.id);
      gone.push({ room: r, into: into ? roomOf.get(tkey(areas[into.area][0].x, areas[into.area][0].z))! : null });
    }
    areas.forEach(tiles => {
      const id = roomOf.get(tkey(tiles[0].x, tiles[0].z))!;
      next.rooms.set(id, geometry(id, section, tiles, (x, z, side) => {
        const kind = edgeKind(s, section, x, z, side);
        if (kind === 'open') return null;
        return { x, z, side, outer: kind === 'outer' || kind === 'entry',
          door: kind === 'entry' ? { to: 'outside' } : kind === 'door' ? { to: roomOf.get(tkey(x + SX[side], z + SZ[side]))! } : null };
      }));
    });
  }
  plan = next;
  return { born, gone };
}

function geometry(id: string, section: SectionDef, tiles: Tile[], wallAt: (x: number, z: number, side: Side) => WallEdge | null): Geo {
  const g: Geo = { id, section, tiles, tileSet: new Set(tiles.map(t => tkey(t.x, t.z))), area: tiles.length * CELL * CELL, walls: [], wallMap: new Map(), doorFront: new Set(), cx: 0, cz: 0, minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const t of tiles) {
    g.minX = Math.min(g.minX, t.x); g.maxX = Math.max(g.maxX, t.x + CELL);
    g.minZ = Math.min(g.minZ, t.z); g.maxZ = Math.max(g.maxZ, t.z + CELL);
    for (const side of SIDES) {
      const w = wallAt(t.x, t.z, side);
      if (!w) continue;
      g.walls.push(w); g.wallMap.set(wkey(t.x, t.z, side), w);
      if (w.door) g.doorFront.add(tkey(t.x, t.z)).add(tkey(t.x - SX[side], t.z - SZ[side]));
    }
  }
  g.cx = (g.minX + g.maxX) / 2; g.cz = (g.minZ + g.maxZ) / 2;
  // an L or a ring has its middle somewhere else: use the nearest cell that is really in it
  if (tiles.length && !g.tileSet.has(tkey(cellOf(g.cx), cellOf(g.cz)))) {
    const h = CELL / 2, off = (t: Tile) => Math.hypot(t.x + h - g.cx, t.z + h - g.cz);
    const near = tiles.reduce((a, b) => (off(b) < off(a) ? b : a));
    g.cx = near.x + h; g.cz = near.z + h;
  }
  return g;
}

/** a room that has just been walled away can still be asked about for a moment by the screen */
const nowhere = (id: string): Geo => ({ id, section: BUILDINGS[0].sections[0], tiles: [], tileSet: new Set(), area: 0, walls: [], wallMap: new Map(), doorFront: new Set(), cx: 0, cz: 0, minX: 0, maxX: 0, minZ: 0, maxZ: 0 });
export const planFor = () => plan.for;
export const roomGeo = (roomId: string): Geo => plan.rooms.get(roomId) ?? nowhere(roomId);
export const roomName = (roomId: string): string => plan.for?.rooms[roomId]?.name ?? 'museum';
export const roomSection = (roomId: string): SectionDef => roomGeo(roomId).section;
export const roomsIn = (sectionId: string): string[] =>
  plan.for ? Object.keys(plan.for.rooms).filter(id => plan.for!.rooms[id].section === sectionId) : [];
export const sectionById = (id: string): SectionDef | undefined => sectionIndex.get(id);
/** the rented spaces a room stands on */
const under = new WeakMap<Geo, string[]>();
export function lotsOf(roomId: string): string[] {
  const g = roomGeo(roomId);
  let out = under.get(g);
  if (!out) under.set(g, out = [...new Set(g.tiles.map(t => lotAt(g.section, t.x, t.z)!))]);
  return out;
}
/** the kind of hall a gallery is, if it lies wholly in halls of one kind in your own wing */
export function hallOf(s: GameState, roomId: string): HallId | null {
  if (s.rooms[roomId]?.section !== WING) return null;
  const kinds = lotsOf(roomId).map(id => s.wing.halls[id]?.kind);
  return kinds.length && kinds.every(k => k === kinds[0]) ? kinds[0] ?? null : null;
}
/** which room owns the cell, if any */
export const roomAt = (section: SectionDef, x: number, z: number): string | null => plan.roomOf.get(section.id)?.get(tkey(x, z)) ?? null;
/** the edge of a rented room at that cell and side, if something stands there */
export const wallAt = (roomId: string, x: number, z: number, side: Side): WallEdge | undefined =>
  roomGeo(roomId).wallMap.get(wkey(x, z, side));

/** the shape of a space for rent, for drawing it while it stands empty */
const lotGeos = new Map<string, Geo>();
export function lotGeo(lotId: string): Geo {
  let g = lotGeos.get(lotId);
  if (!g) {
    const { section } = lotInfo(lotId), tiles = lotTilesOf(lotId), set = new Set(tiles.map(t => tkey(t.x, t.z)));
    g = geometry(lotId, section, tiles, (x, z, side) => (set.has(tkey(x + SX[side], z + SZ[side])) ? null : { x, z, side, door: null, outer: true }));
    lotGeos.set(lotId, g);
  }
  return g;
}

/* --- renting ----------------------------------------------------- */
/** the edges two spaces share, as seen from the first */
export function sharedEdges(a: string, b: string): Edge[] {
  const { section } = lotInfo(a), out: Edge[] = [];
  for (const t of lotTilesOf(a)) for (const side of SIDES) if (lotAt(section, t.x + SX[side], t.z + SZ[side]) === b) out.push({ ...t, side });
  return out;
}
/** Take on a space: the party wall to the floor already rented becomes an ordinary wall, with a way through. */
export function openLot(s: GameState, lotId: string, clear: (e: Edge) => boolean = () => true) {
  if (s.leased.includes(lotId)) return;
  const { section, lot } = lotInfo(lotId);
  const walls = (s.walls[section.id] ??= {});
  for (const d of lot.doors) {
    if (d.to === 'outside' || !s.leased.includes(d.to)) continue;
    const edges = sharedEdges(lotId, d.to);
    // as near as can be to where the way through was planned, clear of anything already standing there
    const goal = doorCells(d)[0], by = (e: Edge) => Math.abs(e.x - goal.x) + Math.abs(e.z - goal.z);
    const next = (e: Edge) => edges.find(q => q.side === e.side && q.x === e.x + (alongX(e.side) ? CELL : 0) && q.z === e.z + (alongX(e.side) ? 0 : CELL));
    const ways = edges.filter(next).sort((p, q) => by(p) - by(q));
    const way = ways.find(e => clear(e) && clear(next(e)!)) ?? ways[0];
    for (const e of edges) walls[ekey(e.x, e.z, e.side)] = 'w';
    for (const e of [way, next(way)!]) walls[ekey(e.x, e.z, e.side)] = 'd';
  }
  for (const other of section.lots) {
    if (other.id === lotId || !s.leased.includes(other.id) || lot.doors.some(d => d.to === other.id)) continue;
    for (const e of sharedEdges(lotId, other.id)) walls[ekey(e.x, e.z, e.side)] = 'w';
  }
  s.leased.push(lotId);
}
/** Give a space up: whatever was built in it goes with it. */
export function shutLot(s: GameState, lotId: string) {
  const { section } = lotInfo(lotId), walls = s.walls[section.id] ?? {};
  s.leased = s.leased.filter(id => id !== lotId);
  for (const t of lotTilesOf(lotId)) for (const side of SIDES) delete walls[ekey(t.x, t.z, side)];
}
