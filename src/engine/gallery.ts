/* ============================================================
   GALLERY — the hanging rule in a real room.
   In the practice room places are numbered; here things hang and
   stand anywhere, so what counts is the distance between them:
   within a metre they speak to each other, and a piece with more
   than a metre clear on every side can be the centrepiece.
   Pure rules: reads the state it is given, changes nothing.
   ============================================================ */
import type { Artifact, GameState, Placement, Side } from '../data/types';
import { ARTIFACT_BY_ID } from '../data/artifacts/index';
import { DECOR_BY_ID, slotOffsets } from '../data/decor';
import { GLASS_REACH } from '../data/wing';
import { CELL, alongX, hallOf, roomGeo } from './layout';
import { CENTRE_NEEDS, CENTRE_TIMES, LINK_BONUS, linkIn, linkOf, pull } from './hang';
import type { LinkKind } from './hang';

/** how near two pieces must be to speak to each other, and how much clear space a centrepiece wants */
export const REACH = 1;
/** a piece speaks to two others at most */
const MOST_LINKS = 2, SALON_LINKS = 3;
/** how much one piece draws, alone in a darkened room; and the least floor such a room needs */
export const DARK_TIMES = 4;
export const DARK_AREA = 12;
/** a centrepiece people have only just seen draws less */
export const TIRED_TIMES = 2;

/** a piece in place: the stretch of wall or the patch of floor it takes up */
interface Hung { id: string; a: Artifact; x0: number; x1: number; z0: number; z1: number; side?: Side; at: Placement }
export interface Tie { a: string; b: string; kind: LinkKind; worth: number }
export interface RoomHang {
  total: number;
  /** what the same pieces would draw with nothing in common */
  plain: number;
  n: number;
  ties: Tie[];
  centre: string | null;
  /** the second centrepiece of a round hall */
  also?: string;
  /** how many times over the centrepiece counts */
  times: number;
  each: Record<string, number>;
}
export const NO_HANG: RoomHang = { total: 0, plain: 0, n: 0, ties: [], centre: null, times: CENTRE_TIMES, each: {} };
/** trying something out: this piece there, and perhaps another in the place it left */
export type Try = Record<string, Placement | null>;

function spread(s: GameState, id: string, pl: Placement): Hung | null {
  const a = ARTIFACT_BY_ID[id];
  if (!a) return null;
  if (pl.kind === 'wall') {
    const ax = alongX(pl.side!), span = pl.span ?? 1, face = pl.side === 'S' || pl.side === 'E' ? CELL : 0;
    return ax ? { id, a, x0: pl.x, x1: pl.x + span, z0: pl.z + face, z1: pl.z + face, side: pl.side, at: pl }
      : { id, a, x0: pl.x + face, x1: pl.x + face, z0: pl.z, z1: pl.z + span, side: pl.side, at: pl };
  }
  const d = s.decor.find(q => q.uid === pl.uid), def = d && DECOR_BY_ID[d.decorId];
  if (!d || !def) return null;
  const rot = d.placement.rot ?? 0, [w, h] = def.size ?? [1, 1], turned = rot % 2 === 1;
  const cx = d.placement.x + (turned ? h : w) / 2, cz = d.placement.z + (turned ? w : h) / 2;
  const [ox, oz] = slotOffsets(def)[pl.slot ?? 0] ?? [0, 0], ang = rot * Math.PI / 2, c = Math.cos(ang), n = Math.sin(ang);
  const x = cx + ox * c + oz * n, z = cz - ox * n + oz * c;
  return { id, a, x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3, at: pl };
}
const between = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, a0 - b1, b0 - a1);
const gap = (p: Hung, q: Hung) => Math.hypot(between(p.x0, p.x1, q.x0, q.x1), between(p.z0, p.z1, q.z0, q.z1));
const sameWall = (p: Hung, q: Hung) => !!p.side && p.side === q.side && (alongX(p.side) ? p.z0 === q.z0 : p.x0 === q.x0);
const OTHER: Record<Side, Side> = { N: 'S', S: 'N', E: 'W', W: 'E' };

export function judgeRoom(s: GameState, roomId: string, change: Try = {}): RoomHang {
  const list: Hung[] = [];
  for (const p of s.pieces) {
    if (p.awayUntil && p.awayUntil > s.day) continue;
    const pl = p.artId in change ? change[p.artId] : p.placement;
    if (pl?.roomId !== roomId) continue;
    const h = spread(s, p.artId, pl);
    if (h) list.push(h);
  }
  if (!list.length) return NO_HANG;
  const way = s.rooms[roomId]?.way;
  if (way === 'dark') {
    // one lamp, one piece: a second one spoils it, and nothing speaks to anything
    const each = Object.fromEntries(list.map(h => [h.id, pull(h.a)])), plain = Object.values(each).reduce((n, v) => n + v, 0);
    if (list.length > 1) return { total: plain, plain, n: list.length, ties: [], centre: null, times: DARK_TIMES, each };
    const id = list[0].id, times = s.tired?.includes(id) ? TIRED_TIMES : DARK_TIMES;
    return { total: plain * times, plain, n: 1, ties: [], centre: id, times, each: { [id]: plain * times } };
  }
  const hall = hallOf(s, roomId), most = hall === 'round' ? 1 : way === 'salon' ? SALON_LINKS : MOST_LINKS;
  const each: Record<string, number> = {}, near: Record<string, number> = {};
  let plain = 0;
  for (const h of list) { each[h.id] = pull(h.a); plain += each[h.id]; near[h.id] = Infinity; }
  const pairs: (Tie & { gap: number })[] = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const p = list[i], q = list[j];
    if (p.side && q.side === OTHER[p.side]) continue;              // back to back, or across the room
    const g = gap(p, q);
    near[p.id] = Math.min(near[p.id], g); near[q.id] = Math.min(near[q.id], g);
    if (g > (hall === 'glass' && !p.side && !q.side ? GLASS_REACH : REACH) + 1e-6) continue;
    // on one wall, only the next one along: nobody speaks past a third
    if (sameWall(p, q) && p.at.row !== q.at.row) {
      // one above the other: they must overlap to speak
      const ax = alongX(p.side!);
      if (ax ? Math.min(p.x1, q.x1) - Math.max(p.x0, q.x0) < CELL : Math.min(p.z1, q.z1) - Math.max(p.z0, q.z0) < CELL) continue;
    } else if (sameWall(p, q)) {
      const ax = alongX(p.side!), at = (h: Hung) => (ax ? h.x0 + h.x1 : h.z0 + h.z1) / 2, lo = Math.min(at(p), at(q)), hi = Math.max(at(p), at(q));
      if (list.some(r => r !== p && r !== q && sameWall(r, p) && r.at.row === p.at.row && at(r) > lo && at(r) < hi)) continue;
    }
    const kind = linkIn(way, p.a, q.a);
    if (kind) pairs.push({ a: p.id, b: q.id, kind, gap: g, worth: Math.round(pull(p.a) * LINK_BONUS[kind]) + Math.round(pull(q.a) * LINK_BONUS[kind]) });
  }
  pairs.sort((x, y) => y.worth - x.worth || x.gap - y.gap || (x.a + x.b < y.a + y.b ? -1 : 1));
  const used: Record<string, number> = {}, ties: Tie[] = [];
  for (const { a, b, kind, worth } of pairs) {
    if ((used[a] ?? 0) >= most || (used[b] ?? 0) >= most) continue;
    used[a] = (used[a] ?? 0) + 1; used[b] = (used[b] ?? 0) + 1;
    each[a] += Math.round(pull(ARTIFACT_BY_ID[a]) * LINK_BONUS[kind]); each[b] += Math.round(pull(ARTIFACT_BY_ID[b]) * LINK_BONUS[kind]);
    ties.push({ a, b, kind, worth });
  }
  // the centrepiece: whichever draws most of those standing clear
  let centre: string | null = null, also: string | undefined, times = CENTRE_TIMES;
  if (list.length >= CENTRE_NEEDS && way !== 'salon') {
    const clear = list.filter(h => near[h.id] > REACH + 1e-6 && roomBeside(roomId, h))
      .map(h => ({ id: h.id, t: s.tired?.includes(h.id) ? TIRED_TIMES : CENTRE_TIMES, v: pull(h.a) })).sort((a, b) => b.v * b.t - a.v * a.t);
    if (clear[0]) { centre = clear[0].id; times = clear[0].t; each[centre] *= times; }
    if (clear[1] && hall === 'round') { also = clear[1].id; each[also] *= clear[1].t; }
  }
  return { total: Object.values(each).reduce((n, v) => n + v, 0), plain, n: list.length, ties, centre, ...(also ? { also } : {}), times, each };
}
/** a picture jammed into a corner cannot be the centre of anything: a metre of wall must run on either side of it */
function roomBeside(roomId: string, h: Hung): boolean {
  if (!h.side) return true;
  const { wallMap } = roomGeo(roomId), ax = alongX(h.side), { x, z, span = 1 } = h.at;
  for (const v of [-CELL, -REACH, span, span + CELL]) if (!wallMap.has(ax ? `${x + v},${z},${h.side}` : `${x},${z + v},${h.side}`)) return false;
  return true;
}

/** the centrepieces of a room: none, one, or two in a round hall */
export const centresOf = (h: RoomHang): string[] => [h.centre, h.also].filter((x): x is string => !!x);

/** how well hung a room is: 1 when nothing speaks to anything, about 2 for a fine hang */
export const strength = (h: RoomHang) => (h.plain ? h.total / h.plain : 1);
/** what that does to the pull of the room. An ordinary hang changes nothing. */
export const ORDINARY = 1.14;
export const hangFactor = (h: RoomHang) => (h.n < 2 ? 1 : Math.min(1.3, Math.max(0.96, 1 + 0.35 * (strength(h) - ORDINARY))));

/* --- the guided route: how one room leads to the next -------------------- */
export const ROUTE_MOST = 5;
/** what a step that leads on does for the rooms at both ends of it, and one that does not */
export const STEP_UP = 0.1, STEP_DOWN = -0.05;
/** what people remember a room for: its centrepiece, or the piece that draws most */
export function starOf(h: RoomHang): string | null {
  if (h.centre) return h.centre;
  let best: string | null = null;
  for (const id of Object.keys(h.each)) if (!best || ARTIFACT_BY_ID[id].score > ARTIFACT_BY_ID[best].score) best = id;
  return best;
}
export interface Step { from: string; to: string; kind: LinkKind | null }
/** the steps of the route, as the rooms hang now; empty rooms are walked past */
export function routeSteps(s: GameState, change: Try = {}): Step[] {
  const stops = (s.route ?? []).filter(id => s.rooms[id]?.purpose === 'exhibit').map(id => ({ id, star: starOf(judgeRoom(s, id, change)) })).filter(q => q.star);
  return stops.slice(1).map((q, i) => ({ from: stops[i].id, to: q.id, kind: linkOf(ARTIFACT_BY_ID[stops[i].star!], ARTIFACT_BY_ID[q.star!]) }));
}
/** what the route does for each room on it */
export function routeLift(s: GameState): Record<string, number> {
  const out: Record<string, number> = {};
  if (!s.route?.length) return out;
  for (const q of routeSteps(s)) for (const id of [q.from, q.to]) out[id] = (out[id] ?? 1) + (q.kind ? STEP_UP : STEP_DOWN);
  return out;
}
