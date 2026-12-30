/* ============================================================
   FIT — how things take up floor and wall, and putting right
   whatever no longer fits after the walls have moved.
   ============================================================ */
import type { DecorDef, GameState, Placement, Side } from '../data/types';
import { DECOR_BY_ID, fitsRoom } from '../data/decor';
import { placementKind, wallSpan, floorSize } from '../data/styles';
import { art } from './econ';
import { CELL, alongX, hallOf, roomAt, roomGeo, replan, sectionById, tkey, wkey, wallAt } from './layout';

/** footprint in metres once turned */
export function dims(def: DecorDef, rot = 0): [number, number] {
  const [w, d] = def.size ?? [1, 1];
  return rot % 2 ? [d, w] : [w, d];
}
/** the cells of floor it covers */
export function footprint(def: DecorDef, x: number, z: number, rot = 0): { x: number; z: number }[] {
  const [w, d] = dims(def, rot);
  const out: { x: number; z: number }[] = [];
  for (let i = 0; i < w; i += CELL) for (let j = 0; j < d; j += CELL) out.push({ x: x + i, z: z + j });
  return out;
}
/** the wall edges a painting `span` metres wide covers, starting at cell (x,z) and running along the wall */
export function spanEdges(x: number, z: number, side: Side, span = 1): { x: number; z: number }[] {
  const along = alongX(side);
  return Array.from({ length: span / CELL }, (_, i) => ({ x: along ? x + i * CELL : x, z: along ? z : z + i * CELL }));
}

/** the rows of a wall a thing takes up, as endings for a wall key: furniture takes the whole height */
export const rowsOf = (furniture: boolean, row?: 1): string[] => (furniture ? ['', UPPER] : [row ? UPPER : '']);
export const UPPER = '^';

/** what was put away because it had nowhere to be */
export interface Tidied { stored: string[]; packed: string[]; refund: number; }

/** Check every placement against the plan. Pieces with nowhere to hang or stand go to storage;
 *  furniture that is in the way, or in the wrong kind of room, is packed up and refunded in full.
 *  `sectionOf` says which section a room was in, for rooms that are no more. */
export function tidy(s: GameState, sectionOf: (roomId: string) => string | undefined): Tidied {
  const out: Tidied = { stored: [], packed: [], refund: 0 };
  const floorUsed = new Set<string>(), wallUsed = new Set<string>();
  const home = (pl: Placement): string | null => {
    const sec = sectionById(sectionOf(pl.roomId) ?? '');
    return sec ? roomAt(sec, pl.x, pl.z) : null;
  };
  /** `rows`: which rows of the wall it takes up. Only pictures in a salon hang share a wall, one row above the other. */
  const wallOk = (roomId: string, x: number, z: number, side: Side | undefined, span: number, rows: string[]) => {
    if (!side) return false;
    const edges = spanEdges(x, z, side, span);
    if (!edges.every(e => { const w = wallAt(roomId, e.x, e.z, side); return w && !w.door && !rows.some(r => wallUsed.has(roomId + '|' + wkey(e.x, e.z, side) + r)); })) return false;
    for (const e of edges) for (const r of rows) wallUsed.add(roomId + '|' + wkey(e.x, e.z, side) + r);
    return true;
  };
  s.decor = s.decor.filter(d => {
    const def = DECOR_BY_ID[d.decorId], pl = d.placement, room = home(pl);
    const ok = (() => {
      if (!room || !fitsRoom(def, s.rooms[room].purpose, d.old)) return false;
      if (def.kind === 'wall') return pl.kind === 'wall' && wallOk(room, pl.x, pl.z, pl.side, 1, rowsOf(true));
      if (pl.kind !== 'floor') return false;
      const geo = roomGeo(room);
      const tiles = footprint(def, pl.x, pl.z, pl.rot);
      if (!tiles.every(t => geo.tileSet.has(tkey(t.x, t.z)) && !geo.doorFront.has(tkey(t.x, t.z)) && !floorUsed.has(room + '|' + tkey(t.x, t.z)))) return false;
      for (const t of tiles) floorUsed.add(room + '|' + tkey(t.x, t.z));
      return true;
    })();
    if (ok) pl.roomId = room!;
    else { out.packed.push(def.name); out.refund += def.cost; }
    return ok;
  });
  const slotUsed = new Set<string>();
  const byUid = new Map(s.decor.map(d => [d.uid, d]));
  for (const x of s.pieces) {
    const pl = x.placement, a = art(x.artId);
    if (!pl) continue;
    let ok = false;
    if (pl.kind === 'wall' && placementKind(a) === 'wall') {
      const room = home(pl);
      ok = !!room && s.rooms[room].purpose === 'exhibit' && (!pl.row || s.rooms[room].way === 'salon') && hallOf(s, room) !== 'glass' && wallOk(room, pl.x, pl.z, pl.side, wallSpan(a), rowsOf(false, pl.row));
      if (ok) { pl.span = wallSpan(a); pl.roomId = room!; }
    } else if (pl.kind === 'slot' && placementKind(a) === 'slot') {
      const d = byUid.get(pl.uid!), def = d && DECOR_BY_ID[d.decorId], key = pl.uid + ':' + pl.slot;
      if (d && def?.holds === floorSize(a) && Number.isInteger(pl.slot) && pl.slot! >= 0 && pl.slot! < (def.slots ?? 0) && !slotUsed.has(key)) {
        slotUsed.add(key);
        pl.roomId = d.placement.roomId; pl.x = d.placement.x; pl.z = d.placement.z;
        ok = true;
      }
    }
    if (!ok) { x.placement = null; out.stored.push(x.artId); }
  }
  return out;
}

/** The walls have moved: find the rooms again, and see everything in them right. */
export function reshape(s: GameState): Tidied & { born: string[] } {
  const was = new Map(Object.values(s.rooms).map(r => [r.id, r.section]));
  const { born, gone } = replan(s);
  // a room that swallowed one in use, and had no use itself, takes the use over
  for (const g of gone) {
    const into = g.into ? s.rooms[g.into] : null;
    if (into && !into.purpose && g.room.purpose) {
      Object.assign(into, { name: g.room.name, named: g.room.named, purpose: g.room.purpose, theme: g.room.theme, floor: g.room.floor, wall: g.room.wall, lighting: g.room.lighting, way: g.room.way });
    }
  }
  // a wall may have left a gallery wholly in a round or a glass hall, where there is no second row
  for (const r of Object.values(s.rooms)) if (r.way === 'salon' && ['glass', 'round'].includes(hallOf(s, r.id) ?? '')) delete r.way;
  // a room cut out of another starts empty and undecided, unless there is something in it already
  for (const b of born) {
    const from = b.from ? s.rooms[b.from] : null, room = s.rooms[b.id];
    if (!from) continue;
    const g = roomGeo(b.id), here = (pl: Placement | null) => !!pl && was.get(pl.roomId) === room.section && g.tileSet.has(tkey(pl.x, pl.z));
    if (s.pieces.some(p => here(p.placement)) || s.decor.some(d => DECOR_BY_ID[d.decorId].rooms && here(d.placement))) {
      room.purpose = from.purpose; room.theme = from.theme;
      if (from.way && from.way !== 'dark') room.way = from.way;
      room.name = freeName(s, from.purpose === 'exhibit' ? 'Gallery' : from.name.replace(/ \d+$/, ''), b.id);
    }
  }
  s.route = (s.route ?? []).filter(id => s.rooms[id]?.purpose === 'exhibit');
  const t = tidy(s, id => s.rooms[id]?.section ?? was.get(id));
  const now = (id: string) => (s.rooms[id] ? id : gone.find(g => g.room.id === id)?.into ?? null);
  for (const m of s.staffers) {
    m.rooms = [...new Set(m.rooms.map(now).filter((id): id is string => !!id && !!s.rooms[id]))];
    if (m.at) { const at = now(m.at); m.at = at && s.rooms[at] ? at : undefined; }
  }
  return { ...t, born: born.map(b => b.id) };
}

/** a name nobody else has: Gallery, Gallery 2, Gallery 3 ... */
export function freeName(s: GameState, base: string, but?: string): string {
  const used = new Set(Object.values(s.rooms).filter(r => r.id !== but).map(r => r.name));
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}
