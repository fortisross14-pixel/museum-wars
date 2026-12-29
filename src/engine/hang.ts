/* ============================================================
   HANGING — how pictures in a row speak to each other.
   Neighbours lift one another when they share a maker, a tradition
   or a time. One piece in the room may be the centrepiece: it counts
   for far more, but only with an empty place on either side of it.
   Pure rules: no state, no screen.
   ============================================================ */
import type { Artifact, Way } from '../data/types';
import { placementKind } from '../data/styles';

export type LinkKind = 'maker' | 'era' | 'tradition' | 'opposites';
export type Row = (Artifact | null)[];
/** what a link adds to both of its pictures, as a share of their own pull */
export const LINK_BONUS: Record<LinkKind, number> = { maker: 0.75, era: 0.5, tradition: 0.25, opposites: 0.75 };
export const CENTRE_TIMES = 4;
/** a centrepiece needs a room round it: this many pictures up, itself included */
export const CENTRE_NEEDS = 5;
/** years apart that still count as the same time */
export const ERA_YEARS = 25;
/** and how far apart opposites must be */
export const APART_YEARS = 500;

/** the year a piece was made; before Christ is negative; null when nobody knows */
export function yearOf(a: Artifact): number | null {
  const m = /\d{2,4}/.exec(a.year);
  return m && !/century|dynasty/i.test(a.year) ? (/BC/i.test(a.year) ? -m[0] : +m[0]) : null;
}
/** the year as near as anyone knows it: centuries and dynasties count too */
export function roughYear(a: Artifact): number | null {
  const y = yearOf(a);
  if (y !== null) return y;
  const m = /(\d{1,4})/.exec(a.year);
  if (!m) return null;
  const n = /century/i.test(a.year) ? +m[1] * 100 - 50 : /millennium/i.test(a.year) ? +m[1] * 1000 - 500 : +m[1];
  return /BC/i.test(a.year) ? -n : n;
}
/** the maker, when it is a person we can name */
export function makerOf(a: Artifact): string | null {
  return !a.author || /unknown|anonym|school|studio|workshop|circle|follower|culture|artist/i.test(a.author) ? null : a.author.replace(' de ', ' ');
}
/** how many people a piece draws by itself */
export const pull = (a: Artifact) => Math.round(6 + 2 * Math.sqrt(Math.max(0, a.score)));

/** the strongest thing two pieces have in common */
export function linkOf(a: Artifact, b: Artifact): LinkKind | null {
  const m = makerOf(a);
  if (m && m === makerOf(b)) return 'maker';
  if (a.style === b.style) return 'tradition';
  const ya = yearOf(a), yb = yearOf(b);
  return ya !== null && yb !== null && Math.abs(ya - yb) <= ERA_YEARS ? 'era' : null;
}

/** nothing in common: a picture beside a thing on a stand, with centuries between them */
export function opposed(a: Artifact, b: Artifact): boolean {
  if (a.style === b.style || placementKind(a) === placementKind(b)) return false;
  const x = roughYear(a), y = roughYear(b);
  return x !== null && y !== null && Math.abs(x - y) >= APART_YEARS;
}
/** the link between two pieces in a room hung that way */
export function linkIn(way: Way | undefined, a: Artifact, b: Artifact): LinkKind | null {
  if (way === 'dark') return null;
  const k = linkOf(a, b);
  if (way !== 'opposites') return k;
  return k === 'maker' || k === 'era' ? k : opposed(a, b) ? 'opposites' : null;
}

export interface Hang {
  total: number;
  /** what each place brings in, its links and the centrepiece included */
  each: number[];
  /** links between place `at` and the next one */
  links: { at: number; kind: LinkKind; worth: number }[];
  /** the place that holds the centrepiece, or -1 */
  centre: number;
}
const gain = (a: Artifact, kind: LinkKind) => Math.round(pull(a) * LINK_BONUS[kind]);

/** has it an empty place on both sides? The end of a wall is not one. */
export const alone = (row: Row, i: number) => i > 0 && i < row.length - 1 && !row[i - 1] && !row[i + 1];

export function judgeRow(row: Row): Hang {
  const each = row.map(a => (a ? pull(a) : 0)), links: Hang['links'] = [], enough = row.filter(Boolean).length >= CENTRE_NEEDS;
  let centre = -1;
  row.forEach((a, i) => {
    if (!a) return;
    const next = row[i + 1], kind = next ? linkOf(a, next) : null;
    if (next && kind) {
      const p = gain(a, kind), q = gain(next, kind);
      each[i] += p; each[i + 1] += q;
      links.push({ at: i, kind, worth: p + q });
    }
    if (enough && alone(row, i) && (centre < 0 || pull(a) > pull(row[centre]!))) centre = i;
  });
  if (centre >= 0) each[centre] *= CENTRE_TIMES;
  return { total: each.reduce((n, v) => n + v, 0), each, links, centre };
}

/** The strongest hang there is of these pieces in that many places: every order is considered.
 *  An empty place only ever pays beside a centrepiece, so it is one unbroken row, or two with the centrepiece between. */
export function bestRow(pieces: Artifact[], places: number): Row {
  const n = pieces.length, full = 1 << n;
  const pair = pieces.map(a => pieces.map(b => { const k = a === b ? null : linkOf(a, b); return k ? gain(a, k) + gain(b, k) : 0; }));
  // score[mask * n + last]: the best row that uses exactly these pieces and ends with `last`
  const score = new Int32Array(full * n).fill(-1), from = new Int8Array(full * n).fill(-1);
  const top = new Int32Array(full), end = new Int8Array(full).fill(-1), size = new Uint8Array(full);
  for (let i = 0; i < n; i++) score[(1 << i) * n + i] = pull(pieces[i]);
  for (let mask = 1; mask < full; mask++) {
    size[mask] = size[mask >> 1] + (mask & 1);
    for (let last = 0; last < n; last++) {
      const v = score[mask * n + last];
      if (v < 0) continue;
      if (v > top[mask]) { top[mask] = v; end[mask] = last; }
      if (size[mask] >= places) continue;
      for (let next = 0; next < n; next++) {
        if (mask & (1 << next)) continue;
        const at = (mask | (1 << next)) * n + next, w = v + pull(pieces[next]) + pair[last][next];
        if (w > score[at]) { score[at] = w; from[at] = last; }
      }
    }
  }
  const read = (mask: number): Artifact[] => {
    const out: Artifact[] = [];
    for (let last = end[mask]; mask && last >= 0;) { out.unshift(pieces[last]); const p = from[mask * n + last]; mask &= ~(1 << last); last = p; }
    return out;
  };
  let most = -1, best: Row = [];
  const take = (v: number, row: () => Row) => { if (v > most) { most = v; best = row(); } };
  for (let mask = 1; mask < full; mask++) if (size[mask] === Math.min(places, n)) take(top[mask], () => read(mask));
  // with a centrepiece: the places left over are split between its two sides
  const rest = Math.min(places - 3, n - 1);
  for (let c = 0; c < n && rest + 1 >= CENTRE_NEEDS; c++) {
    const own = pull(pieces[c]) * CENTRE_TIMES;
    for (let mask = 0; mask < full; mask++) {
      if (mask & (1 << c) || size[mask] !== rest) continue;
      for (let left = mask; ; left = (left - 1) & mask) {
        const right = mask & ~left, v = own + top[left] + top[right];
        if (v > most) take(v, () => [...read(left), null, pieces[c], null, ...read(right)]);
        if (!left) break;
      }
    }
  }
  while (best.length < places) best.push(null);
  return best;
}
