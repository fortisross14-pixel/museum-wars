/* ============================================================
   THE PRACTICE ROOM — hanging pictures, and nothing else.
   Twelve pictures, eight places along two walls, no money and no
   clock. It borrows a throwaway museum for the 3D view to draw,
   which is never saved.
   ============================================================ */
import type { Artifact, Placement } from '../data/types';
import { ARTIFACTS } from '../data/artifacts';
import { PRACTICE_ROOM } from '../data/buildings';
import { art } from './econ';
import { CENTRE_NEEDS, alone, bestRow, judgeRow, linkOf, makerOf, pull, yearOf, ERA_YEARS } from './hang';
import type { Row } from './hang';
import { blankState } from './game';
import { S, hasState, bumpLayout, setState, notify } from './store';

export const PLACES = 8, HAND = 12;
/** how wide one place is, in metres */
export const PLACE_W = 1.5;
/** how near the best hang earns one, two and three stars */
export const STAR_AT = [0.75, 0.88, 0.97];

export interface Practice {
  pieces: string[];
  /** what hangs in each place: up the left wall, round the corner, along the right one */
  row: (string | null)[];
  best: (string | null)[];
  bestTotal: number;
  /** hanging, counting it up, the verdict, or looking at the best hang */
  stage: 'hang' | 'count' | 'done' | 'best';
}
let now: Practice | null = null;
/** the round being played, when the practice room is open */
export const practice = (): Practice | null => (now && hasState() && S().practice ? now : null);

const pictures = (row: (string | null)[]): Row => row.map(id => (id ? art(id) : null));
export const judge = (row: (string | null)[]) => judgeRow(pictures(row));
export const starsFor = (total: number, best: number) => STAR_AT.filter(k => total >= best * k - 1e-9).length;

const mix = <T,>(l: T[]): T[] => {
  const out = [...l];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
};
/** Twelve pictures with something to find in them: two by one hand, others of the same time, a second tradition. */
function draw(pool: Artifact[]): Artifact[] {
  const by = new Map<string, Artifact[]>();
  for (const a of pool) { const m = makerOf(a); if (m) by.set(m, [...(by.get(m) ?? []), a]); }
  const out = mix(mix([...by.values()].filter(l => l.length > 1))[0]).slice(0, 2), { style } = out[0], year = yearOf(out[0])!;
  const add = (from: Artifact[], n: number) => out.push(...mix(from.filter(a => !out.includes(a))).slice(0, n));
  add(pool.filter(a => a.style !== style && Math.abs(yearOf(a)! - year) <= ERA_YEARS), 3);
  add(pool.filter(a => a.style === style), 1);
  const other = mix(pool.filter(a => !out.some(o => o.style === a.style)))[0]?.style;
  add(pool.filter(a => a.style === other), 2);
  add(pool, HAND - out.length);
  return out;
}
/** the plan anyone would try first: the best piece alone, the rest grouped by tradition */
function obvious(pieces: Artifact[]): Row {
  const [top, ...rest] = [...pieces].sort((a, b) => pull(b) - pull(a));
  const g = rest.sort((a, b) => a.style.localeCompare(b.style));
  return [g[0], g[1], null, top, null, g[2], g[3], g[4]];
}
export function deal(): Practice {
  const pool = ARTIFACTS.filter(a => a.type === 'Painting' && yearOf(a) !== null);
  let pieces = draw(pool), best = bestRow(pieces, PLACES);
  // deal again when the first idea would already be nearly as good as it gets
  for (let i = 0; i < 12 && judgeRow(obvious(pieces)).total > judgeRow(best).total * 0.8; i++) { pieces = draw(pool); best = bestRow(pieces, PLACES); }
  return { pieces: mix(pieces).map(a => a.id), row: Array<null>(PLACES).fill(null), best: best.map(a => a?.id ?? null), bestTotal: judgeRow(best).total, stage: 'hang' };
}

/** where on the walls each place is */
export function placeAt(i: number): Placement & { kind: 'wall' } {
  const roomId = Object.keys(S().rooms)[0], half = PLACES / 2;
  return i < half ? { roomId, kind: 'wall', side: 'W', x: 0, z: (half - 1 - i) * PLACE_W, span: PLACE_W }
    : { roomId, kind: 'wall', side: 'N', x: (i - half) * PLACE_W, z: 0, span: PLACE_W };
}
/** put on the walls what the row says */
function show(row: (string | null)[]) {
  for (const p of S().pieces) { const i = row.indexOf(p.artId); p.placement = i < 0 ? null : placeAt(i); }
  bumpLayout();
}

/** open the practice room, or deal it again */
export function openPractice() {
  if (!practice()) {
    const s = blankState('Practice room', PRACTICE_ROOM.id);
    s.practice = true; s.started = true;
    const [room] = Object.values(s.rooms);
    room.floor = 'planks'; room.wall = 'navy'; room.lighting = 2;
    s.decor = [{ uid: 1, decorId: 'bench', placement: { roomId: room.id, kind: 'floor', x: 2, z: 3, rot: 0 } }];
    setState(s);
  }
  now = deal();
  S().speed = 0; S().clock = 0.35;
  S().pieces = now.pieces.map(artId => ({ artId, source: 'starter', acquiredDay: 1, placement: null }));
  bumpLayout();
}

/** the row as it would be with this picture in that place: whatever hangs there changes places with it */
export function rowWith(artId: string, at: number): (string | null)[] {
  const row = [...now!.row], from = row.indexOf(artId);
  if (from >= 0) row[from] = row[at];
  row[at] = artId;
  return row;
}
export function hangAt(artId: string, at: number) { now!.row = rowWith(artId, at); show(now!.row); }
export function takeDown(artId: string) { now!.row = now!.row.map(id => (id === artId ? null : id)); show(now!.row); }
export function clearWalls() { now!.row = now!.row.map(() => null); show(now!.row); }
/** the doors open once it is hung, and close again when the hanging goes on */
export function setStage(stage: Practice['stage']) {
  const p = now!, was = p.stage;
  p.stage = stage;
  S().speed = stage === 'hang' ? 0 : 2;
  if ((stage === 'best') !== (was === 'best')) show(stage === 'best' ? p.best : p.row);
  notify();
}
/** how many more must go up before a picture on its own there would be the centrepiece; 0 when it is not on its own */
export const untilCentre = (row: (string | null)[], at: number) => (alone(pictures(row), at) ? Math.max(0, CENTRE_NEEDS - row.filter(Boolean).length) : 0);
/** the row on the walls just now */
export const shownRow = () => (now!.stage === 'best' ? now!.best : now!.row);
/** what two pictures have in common */
export const linkBetween = (a: string, b: string) => (a === b ? null : linkOf(art(a), art(b)));
