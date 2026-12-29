/* ============================================================
   THE DIRECTOR — what you carry from one museum to the next.
   Its own small file, shared by the sandbox and every campaign
   museum: the techniques you know and the shows you have put on.
   ============================================================ */
import { mergeWith, readFile, writeFile } from './vault';
import { TECH_BY_ID } from '../data/techniques';
import type { TechId } from '../data/techniques';

export const DIRECTOR_KEY = 'museum-tycoon-director-v1';
export interface Director { techniques: TechId[]; showsDone: number; bestReviews: Record<string, number> }

function parse(raw: string | null): Director {
  let p: Partial<Director> = {};
  try { p = (JSON.parse(raw ?? '{}') as Partial<Director> | null) ?? {}; } catch { /* a damaged file counts as an empty one */ }
  const best = p.bestReviews && typeof p.bestReviews === 'object' ? p.bestReviews : {};
  return {
    techniques: Array.isArray(p.techniques) ? [...new Set(p.techniques)].filter(id => typeof id === 'string' && id in TECH_BY_ID) : [],
    showsDone: Number.isFinite(p.showsDone) ? Math.max(0, Math.floor(p.showsDone!)) : 0,
    bestReviews: Object.fromEntries(Object.entries(best).filter(([, v]) => Number.isFinite(v))),
  };
}
/** two devices, or two windows: keep all that either has learned */
export function mergeDirector(a: string, b: string): string {
  const x = parse(a), y = parse(b), best = { ...x.bestReviews };
  for (const [k, v] of Object.entries(y.bestReviews)) best[k] = Math.max(best[k] ?? 0, v);
  return JSON.stringify({ techniques: [...new Set([...x.techniques, ...y.techniques])], showsDone: Math.max(x.showsDone, y.showsDone), bestReviews: best } satisfies Director);
}
mergeWith(DIRECTOR_KEY, mergeDirector);

let seen: { raw: string | null; d: Director } | null = null;
export function director(): Director {
  const raw = readFile(DIRECTOR_KEY);
  if (!seen || seen.raw !== raw) seen = { raw, d: parse(raw) };
  return seen.d;
}
const keep = (d: Director) => writeFile(DIRECTOR_KEY, JSON.stringify(d));
export function rememberTechnique(id: TechId) {
  const d = director();
  if (!d.techniques.includes(id)) keep({ ...d, techniques: [...d.techniques, id] });
}
export function rememberShow(key: string, score: number) {
  const d = director();
  keep({ ...d, showsDone: d.showsDone + 1, bestReviews: { ...d.bestReviews, [key]: Math.max(d.bestReviews[key] ?? 0, score) } });
}
/** a museum from before this file was kept: its shows count too */
export function atLeastShows(n: number) { const d = director(); if (n > d.showsDone) keep({ ...d, showsDone: n }); }
