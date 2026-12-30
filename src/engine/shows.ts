/* ============================================================
   SHOWS — a brief, some days to prepare it, a week with the doors
   open, and a review.
   A brief asks for a way of hanging, never for a bigger number:
   later ones add conditions. Every evening the show is marked, and
   the review is the average, so a better hang on day three counts.
   Rules only: game.ts moves shows along and pays for them.
   ============================================================ */
import type { Artifact, Brief, GameState, Show, StyleId, Want } from '../data/types';
import { ARTIFACT_BY_ID } from '../data/artifacts/index';
import { STYLES, STYLE_IDS, placementKind } from '../data/styles';
import { roomGeo } from './layout';
import { CENTRE_NEEDS, linkOf, makerOf, opposed, yearOf } from './hang';
import { RIVALS } from '../data/world';
import type { LinkKind } from './hang';
import { centresOf, judgeRoom, routeSteps, strength } from './gallery';
import type { RoomHang, Try } from './gallery';

export const SHOW_LEVEL = 2;
/** pieces each room of a show must have before the doors can open */
export const ROOM_NEEDS = CENTRE_NEEDS;
export const PREPARE_DAYS = 5;
export const OPEN_DAYS = 7;
/** marks for one, two and three stars, out of 100 */
export const STARS_AT = [45, 65, 85] as const;
export const starsAt = (score: number) => STARS_AT.filter(v => score >= v - 1e-9).length;
/** the brief is worth 60 marks, the hanging 40 */
export const BRIEF_MARKS = 60, HANG_MARKS = 40;
/** a hang this strong has full marks; with few pieces the centrepiece weighs more, so more is asked */
const fullHang = (perRoom: number) => 1.5 + 3.5 / Math.max(ROOM_NEEDS, perRoom);

export type Door = Show['door'];
export const DOORS: Record<Door, { icon: string; name: string; line: string; crowd: number }> = {
  usual: { icon: '🚪', name: 'As usual', line: 'Your crowd, and the show’s.', crowd: 1 },
  all: { icon: '📣', name: 'Open to everyone', line: '+30% visitors. More dirt and wear, and 6 marks off: nobody can see past the crowd.', crowd: 1.3 },
  private: { icon: '🥂', name: 'By invitation', line: '20% fewer visitors. +1 Favour if it earns 2 stars, and a guest may offer a piece.', crowd: 0.8 },
};
export const CROWDED = 6;

/* --- marking ------------------------------------------------------------- */
export interface WantView { text: string; now: string; k: number; met: boolean }
export interface ShowView {
  wants: WantView[];
  /** 0..1 */
  hang: number;
  hangs: Record<string, RoomHang>;
  /** marks out of 100, before the doors have their say */
  score: number;
  stars: number;
  /** rooms that do not have enough in them to open */
  thin: string[];
  ready: boolean;
  pieces: number;
}
const LINKS: Record<LinkKind | 'any', [string, string]> = {
  maker: ['link by the same maker', 'links by the same maker'], era: ['link across traditions, same time', 'links across traditions, same time'],
  tradition: ['link in one tradition', 'links in one tradition'],
  opposites: ['pair of opposites', 'pairs of opposites'], any: ['link of any kind', 'links of any kind'],
};
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
const aOr = (w: string) => (/^[aeiou]/i.test(w) ? 'An ' : 'A ') + w;
const name = (id: StyleId) => STYLES[id].name;
export function wantText(w: Want): string {
  switch (w.type) {
    case 'link': return many(w.n, ...LINKS[w.kind ?? 'any']);
    case 'worlds': return `Art from ${w.n} traditions`;
    case 'only': return `Nothing but ${name(w.style)} art`;
    case 'centre': return w.style ? `${aOr(name(w.style))} centrepiece` : 'A centrepiece';
    case 'pieces': return `${w.n} ${name(w.style)} pieces`;
    case 'span': return `Everything made within ${w.years} years`;
    case 'ages': return `Oldest and newest ${w.years.toLocaleString('en-US')} years apart`;
    case 'few': return `No more than ${w.max} pieces${w.each ? ' in each room' : ''}`;
    case 'stands': return many(w.n, 'thing on a stand', 'things on stands');
    case 'walls': return many(w.n, 'picture', 'pictures');
    case 'fresh': return many(w.n, 'piece never in a show before', 'pieces never in a show before');
    case 'each': return 'Each room its own single tradition';
    case 'many': return `${w.n} pieces or more in one room`;
    case 'dark': return 'One piece alone in a darkened room';
    case 'route': return many(w.n, 'step of the route that leads on', 'steps of the route that lead on');
  }
}
const era = (n: number) => (n < 0 ? `${-n} BC` : String(n));
/** the longest run of dated pieces made within so many years */
function within(list: Artifact[], years: number): number {
  const y = list.map(yearOf).filter((v): v is number => v !== null).sort((a, b) => a - b);
  let best = 0;
  for (let i = 0, j = 0; j < y.length; j++) { while (y[j] - y[i] > years) i++; best = Math.max(best, j - i + 1); }
  return best;
}

export function judgeShow(s: GameState, show: Pick<Show, 'brief' | 'rooms'>, change: Try = {}): ShowView {
  const rooms = show.rooms.filter(id => s.rooms[id]?.purpose === 'exhibit');
  const hangs: Record<string, RoomHang> = {}, inRoom: Record<string, Artifact[]> = {};
  for (const id of rooms) { hangs[id] = judgeRoom(s, id, change); inRoom[id] = Object.keys(hangs[id].each).map(a => ARTIFACT_BY_ID[a]); }
  /** a darkened room is full with one */
  const needs = (id: string) => (s.rooms[id].way === 'dark' ? 1 : ROOM_NEEDS), asked = rooms.reduce((v, id) => v + needs(id), 0) || ROOM_NEEDS;
  const all = Object.values(inRoom).flat(), n = all.length, ties = Object.values(hangs).flatMap(h => h.ties);
  const centres = Object.values(hangs).flatMap(h => centresOf(h).map(id => ARTIFACT_BY_ID[id]));
  const part = (have: number, need: number): [string, number] => [`${Math.min(have, need)} of ${need}`, Math.min(1, have / need)];
  const look = (w: Want): [string, number] => {
    switch (w.type) {
      case 'link': return part(ties.filter(t => !w.kind || t.kind === w.kind).length, w.n);
      case 'worlds': return part(new Set(all.map(a => a.style)).size, w.n);
      case 'only': { const k = all.filter(a => a.style === w.style).length, odd = n - k; return n ? [odd ? `${odd} other${odd > 1 ? 's' : ''}` : 'all of it', odd ? 0.7 * k / n : 1] : ['nothing up', 0]; }
      case 'centre': return centres.some(a => !w.style || a.style === w.style) ? ['in place', 1] : centres.length ? ['another tradition', 0.4] : n < asked ? [`needs ${CENTRE_NEEDS} pieces up`, 0] : ['none yet', 0];
      case 'pieces': return part(all.filter(a => a.style === w.style).length, w.n);
      case 'span': { const k = within(all, w.years), odd = n - k; return n ? [odd ? `${odd} outside it` : 'all of it', odd ? 0.7 * k / n : 1] : ['nothing up', 0]; }
      case 'ages': { const y = all.map(yearOf).filter((v): v is number => v !== null), lo = Math.min(...y), hi = Math.max(...y); return y.length > 1 ? [`${era(lo)} to ${era(hi)}`, Math.min(1, (hi - lo) / w.years)] : ['no dates yet', 0]; }
      case 'few': { const k = w.each ? Math.max(0, ...Object.values(inRoom).map(l => l.length)) : n; return [`${k} up`, k < Math.min(ROOM_NEEDS, asked) ? 0 : k <= w.max ? 1 : Math.max(0, 1 - 0.25 * (k - w.max))]; }
      case 'stands': return part(all.filter(a => placementKind(a) === 'slot').length, w.n);
      case 'walls': return part(all.filter(a => placementKind(a) === 'wall').length, w.n);
      case 'fresh': return part(all.filter(a => !s.shownIds.includes(a.id)).length, w.n);
      case 'many': return part(Math.max(0, ...Object.values(inRoom).map(l => l.length)), w.n);
      case 'dark': { const dark = rooms.filter(id => s.rooms[id].way === 'dark'); return dark.length ? [inRoom[dark[0]].length === 1 ? 'in place' : `${inRoom[dark[0]].length} in there`, inRoom[dark[0]].length === 1 ? 1 : 0.3] : ['no darkened room', 0]; }
      case 'route': return part(routeSteps(s, change).filter(q => q.kind && rooms.includes(q.from) && rooms.includes(q.to)).length, w.n);
      case 'each': {
        const lists = Object.values(inRoom), one = lists.map(l => (l.length && l.every(a => a.style === l[0].style) ? l[0].style : null));
        const k = new Set(one.filter(Boolean)).size;
        return part(k, show.brief.rooms);
      }
    }
  };
  const wants = show.brief.wants.map(w => { const [now, k] = look(w); return { text: wantText(w), now, k, met: k >= 1 }; });
  const plain = Object.values(hangs).reduce((v, h) => v + h.plain, 0), total = Object.values(hangs).reduce((v, h) => v + h.total, 0);
  const hang = plain ? Math.min(1, Math.max(0, (strength({ total, plain } as RoomHang) - 1) / (fullHang(n / Math.max(1, rooms.length)) - 1))) : 0;
  const thin = rooms.filter(id => inRoom[id].length < needs(id)), full = rooms.reduce((v, id) => v + Math.min(1, inRoom[id].length / needs(id)), 0) / show.brief.rooms;
  const score = full * (BRIEF_MARKS * wants.reduce((v, w) => v + w.k, 0) / Math.max(1, wants.length) + HANG_MARKS * hang);
  return { wants, hang, hangs, score, stars: starsAt(score), thin, ready: rooms.length === show.brief.rooms && !thin.length, pieces: n };
}

/** what the show running now does for the crowd */
export function showCrowd(s: GameState): number {
  const w = s.show;
  if (!w || w.phase === 'prepare') return 1;
  const lift = 0.08 + 0.32 * judgeShow(s, w).score / 100;
  return (1 + lift * (w.phase === 'held' ? 0.5 : 1)) * (w.phase === 'open' ? DOORS[w.door].crowd : 1);
}
/* --- a rival's show ----------------------------------------------------- */
export const rivalOpen = (s: GameState) => !!s.rival && s.day >= s.rival.from && s.day < s.rival.until;
export const rivalName = (id: string) => RIVALS.find(r => r.id === id)?.name ?? 'A rival';
/** While it is open it draws people away, unless yours is the better: then theirs come to you. */
export function rivalPull(s: GameState): number {
  if (!s.rival || !rivalOpen(s)) return 1;
  if (s.show?.phase !== 'open') return 0.9;
  return judgeShow(s, s.show).score - (s.show.door === 'all' ? CROWDED : 0) >= s.rival.mark ? 1.15 : 0.88;
}
/** the museum waits for an answer: the day has come */
export const showDue = (s: GameState) => s.show?.phase === 'prepare' && s.day >= s.show.opens;

/* --- briefs ---------------------------------------------------------------- */
const LIVE = (s: GameState) => s.pieces.filter(p => !(p.awayUntil && p.awayUntil > s.day)).map(p => ARTIFACT_BY_ID[p.artId]);
const tally = (list: Artifact[], key: (a: Artifact) => string | null) => {
  const n: Record<string, number> = {};
  for (const a of list) { const k = key(a); if (k) n[k] = (n[k] ?? 0) + 1; }
  return n;
};
const chains = (n: Record<string, number>) => Object.values(n).reduce((v, c) => v + c - 1, 0);
/** what the collection lacks for this: how many pieces, and in words; null when it has all it takes */
export function lacks(s: GameState, w: Want, rooms: number, list = LIVE(s)): [number, string] | null {
  const styles = tally(list, a => a.style), y = list.map(yearOf).filter((v): v is number => v !== null);
  const more = (n: number, one: string, many = one): [number, string] | null => (n > 0 ? [n, `${n} more ${n === 1 ? one : many}`] : null);
  const piece = (n: number, what: string) => more(n, `${what} piece`, `${what} pieces`);
  switch (w.type) {
    case 'link': {
      if (w.kind === 'maker') return more(w.n - chains(tally(list, makerOf)), 'piece by a maker you own', 'pieces by makers you own');
      if (w.kind === 'opposites') {
        const up = list.filter(a => placementKind(a) === 'wall'), low = list.filter(a => placementKind(a) === 'slot' && up.some(q => opposed(q, a)));
        return more(w.n - Math.min(low.length, up.filter(a => low.some(q => opposed(q, a))).length), 'piece 500 years from its neighbour', 'pieces 500 years from their neighbours');
      }
      if (w.kind === 'tradition') return more(w.n - chains(styles), 'piece of a tradition you own', 'pieces of traditions you own');
      let near = 0;
      const dated = list.filter(a => yearOf(a) !== null).sort((a, b) => yearOf(a)! - yearOf(b)!);
      for (let i = 1; i < dated.length; i++) if (linkOf(dated[i - 1], dated[i]) === 'era') near++;
      if (w.kind === 'era') return more(w.n - near, 'piece from the time of one you own', 'pieces from the time of ones you own');
      return more(w.n - near - chains(styles), 'piece with a link to another', 'pieces with links to others');
    }
    case 'worlds': return more(w.n - Object.keys(styles).length, 'tradition', 'traditions');
    case 'only': return piece(ROOM_NEEDS - (styles[w.style] ?? 0), name(w.style));
    case 'centre': return w.style && !styles[w.style] ? piece(1, name(w.style)) : null;
    case 'pieces': return piece(w.n - (styles[w.style] ?? 0), name(w.style));
    case 'span': { const n = ROOM_NEEDS - within(list, w.years); return more(n, `made in the same ${w.years} years`); }
    case 'ages': return y.length && Math.max(...y) - Math.min(...y) >= w.years ? null : [1, 'something much older or newer'];
    case 'few': case 'dark': case 'route': return null;
    case 'many': return more(w.n - list.length, 'piece', 'pieces');
    case 'stands': return more(w.n - list.filter(a => placementKind(a) === 'slot').length, 'thing for a stand', 'things for stands');
    case 'walls': return more(w.n - list.filter(a => placementKind(a) === 'wall').length, 'picture', 'pictures');
    case 'fresh': return piece(w.n - list.filter(a => !s.shownIds.includes(a.id)).length, 'new');
    case 'each': {
      const best = Object.values(styles).sort((a, b) => b - a).slice(0, rooms), n = Array.from({ length: rooms }, (_, i) => Math.max(0, ROOM_NEEDS - (best[i] ?? 0))).reduce((a, b) => a + b, 0);
      return n ? [n, `${n} more, to make ${rooms} sets of ${ROOM_NEEDS}`] : null;
    }
  }
}
/** everything a brief needs that the collection does not have */
export function missing(s: GameState, b: Brief): [number, string][] {
  const list = LIVE(s), out = b.wants.map(w => lacks(s, w, b.rooms, list)).filter((t): t is [number, string] => !!t), short = ROOM_NEEDS * b.rooms - list.length;
  if (short > 0 && !out.length) out.push([short, `${short} more piece${short > 1 ? 's' : ''}`]);
  return out;
}

interface Idea { key: string; icon: string; title: string; who: string; say: string; rooms: number; wants: Want[] }
/** every brief that could be asked of this museum now, each made to fit what it owns */
function ideas(s: GameState, rnd: () => number): Idea[] {
  const styles = tally(LIVE(s), a => a.style), order = STYLE_IDS.filter(id => styles[id]).sort((a, b) => styles[b] - styles[a]);
  const halls = Object.values(s.rooms).filter(r => r.purpose === 'exhibit').length;
  const main = order[0] ?? STYLE_IDS[0], second = order[1] ?? STYLE_IDS.find(id => id !== main)!;
  const guest = order[Math.min(order.length - 1, 2)] ?? second, centre: Want = { type: 'centre' };
  const out: Idea[] = [
    { key: 'century', icon: '🕰️', title: 'Two worlds, one century', who: 'The Courier', say: 'Show us what was being made at the same moment, oceans apart.', rooms: 1,
      wants: [{ type: 'link', kind: 'era', n: 2 }, centre, { type: 'worlds', n: 3 }] },
    { key: 'maker', icon: '✍️', title: 'One hand at work', who: 'The art college', say: 'Put a maker beside themselves. Our students will stand there all day.', rooms: 1,
      wants: [{ type: 'link', kind: 'maker', n: 1 }, centre, { type: 'link', n: 3 }] },
    { key: 'house', icon: STYLES[main].icon, title: `All ${name(main)}`, who: 'A collector', say: 'One tradition, done properly. No distractions.', rooms: 1,
      wants: [{ type: 'only', style: main }, centre, { type: 'link', kind: 'tradition', n: 3 }] },
    { key: 'house2', icon: STYLES[second].icon, title: `All ${name(second)}`, who: 'The embassy', say: 'We would be so pleased to see it given a room of its own.', rooms: 1,
      wants: [{ type: 'only', style: second }, { type: 'link', kind: 'tradition', n: 3 }, centre] },
    { key: 'less', icon: '🤍', title: 'Less is more', who: 'The critic', say: 'I cannot see for all the pictures. Give me a few, and give one of them air.', rooms: 1,
      wants: [{ type: 'few', max: 7 }, centre, { type: 'link', n: 3 }] },
    { key: 'ages', icon: '⏳', title: 'The long view', who: 'The history society', say: 'From the first fires to the day before yesterday, in one room.', rooms: 1,
      wants: [{ type: 'ages', years: 1000 }, { type: 'link', n: 3 }, centre] },
    { key: 'fresh', icon: '🆕', title: 'Straight from the crate', who: 'The regulars', say: 'We have seen it all before, love. What is new?', rooms: 1,
      wants: [{ type: 'fresh', n: 3 }, { type: 'link', n: 2 }, centre] },
    { key: 'round', icon: '🏺', title: 'In the round', who: 'The sculptors’ guild', say: 'Pictures are all very well. Let people walk around something.', rooms: 1,
      wants: [{ type: 'stands', n: 3 }, { type: 'walls', n: 3 }, { type: 'link', n: 3 }] },
    { key: 'life', icon: '🕯️', title: 'A single lifetime', who: 'The Courier', say: 'Everything one person might have lived to see made.', rooms: 1,
      wants: [{ type: 'span', years: 70 }, { type: 'link', n: 3 }, centre] },
  ];
  if (guest !== main) out.push({ key: 'guest', icon: '🎩', title: 'The guest of honour', who: 'The embassy', say: `Let one ${name(guest)} piece hold the floor, among ${name(main)} company.`, rooms: 1,
    wants: [{ type: 'centre', style: guest }, { type: 'pieces', style: main, n: 4 }, { type: 'link', kind: 'tradition', n: 2 }] });
  const away = STYLE_IDS.filter(id => !styles[id]), far = away[Math.floor(rnd() * away.length)];
  if (far) out.push({ key: 'stranger', icon: '🧳', title: 'A stranger in town', who: 'The travellers’ club', say: `Not one ${name(far)} piece in this city! Give the first one the best place in the room.`, rooms: 1,
    wants: [{ type: 'centre', style: far }, { type: 'link', n: 3 }, { type: 'worlds', n: 3 }] });
  // the ways of hanging you know bring ideas of their own
  const knows = (id: string) => s.techs.includes(id);
  if (knows('opposites')) out.push({ key: 'chalk', icon: '🌗', title: 'Chalk and cheese', who: 'The debating society', say: 'Stand two things together that have no business meeting. Then let us argue.', rooms: 1,
    wants: [{ type: 'link', kind: 'opposites', n: 2 }, centre, { type: 'worlds', n: 3 }] });
  if (knows('dark') && halls >= 2) out.push({ key: 'dark', icon: '🔦', title: 'One thing, in the dark', who: 'The poet', say: 'Turn off everything else. I want to be alone with it.', rooms: 2,
    wants: [{ type: 'dark' }, { type: 'link', n: 3 }, { type: 'worlds', n: 3 }] });
  if (knows('salon')) out.push({ key: 'salon', icon: '🪜', title: 'Floor to ceiling', who: 'The old academy', say: 'In my day you could not see the wallpaper. That was rather the point.', rooms: 1,
    wants: [{ type: 'many', n: 12 }, { type: 'link', n: 6 }, { type: 'worlds', n: 3 }] });
  if (knows('route') && halls >= 3) out.push({ key: 'route', icon: '🧭', title: 'A story in three rooms', who: 'The novelist', say: 'A beginning, a middle and an end. In that order, please.', rooms: 3,
    wants: [{ type: 'route', n: 2 }, { type: 'link', n: 6 }, { type: 'worlds', n: 3 }] });
  if (s.rival) { const r = s.rival; out.push({ key: 'answer', icon: '⚔️', title: `Answer ${rivalName(r.id).replace(/^The /, 'the ')}`, who: 'The Courier', say: `They think nobody else in town can do ${name(r.style)}. Go on, prove them wrong.`, rooms: 1,
    wants: [{ type: 'pieces', style: r.style, n: 4 }, { type: 'centre', style: r.style }, { type: 'link', n: 3 }] }); }
  if (halls >= 2 && s.level >= 3) out.push({ key: 'two', icon: '🚪', title: 'Side by side', who: 'The school board', say: 'Two rooms, two worlds. Let the children walk from one into the other.', rooms: 2,
    wants: [{ type: 'each' }, { type: 'link', kind: 'tradition', n: 5 }, centre] });
  if (halls >= 3 && s.level >= 6) out.push({ key: 'three', icon: '🗺️', title: 'Three journeys', who: 'The ministry', say: 'Three rooms, three journeys, and a reason to walk through every door.', rooms: 3,
    wants: [{ type: 'each' }, { type: 'link', n: 8 }, { type: 'link', kind: 'maker', n: 1 }] });
  return out;
}
/** later briefs do not ask for more of the same: they add a twist */
/** A museum with one full gallery would empty itself for a show of six pieces. Only ask that where there is somewhere else to see. */
function roomToSpare(s: GameState): boolean {
  const up: Record<string, number> = {};
  for (const p of s.pieces) if (p.placement) up[p.placement.roomId] = (up[p.placement.roomId] ?? 0) + 1;
  const n = Object.values(up);
  return n.filter(k => k >= ROOM_NEEDS).length >= 2 || n.reduce((a, b) => a + b, 0) <= 12;
}
const TWISTS: Want[] = [{ type: 'few', max: 8 }, { type: 'fresh', n: 2 }, { type: 'stands', n: 2 }, { type: 'link', kind: 'era', n: 1 }, { type: 'link', kind: 'maker', n: 1 }, { type: 'worlds', n: 4 }];
function clash(w: Want, wants: Want[]): boolean {
  if ((w.type === 'few' && wants.some(q => q.type === 'many')) || (w.type === 'many' && wants.some(q => q.type === 'few'))) return true;
  const one = wants.some(q => q.type === 'only' || q.type === 'each');
  return wants.some(q => q.type === w.type && (q.type !== 'link' || w.type !== 'link' || q.kind === w.kind)) || (one && (w.type === 'worlds' || (w.type === 'link' && (w.kind === 'era' || w.kind === 'opposites'))));
}
const NEW_WAYS = ['chalk', 'dark', 'salon', 'route'];
const worth = (income: number, wants: number, stretch: boolean, rooms: number) => income * (1.6 + 0.5 * wants) * (stretch ? 1.4 : 1) * (1 + 0.35 * (rooms - 1));

/* --- a brief of your own -------------------------------------------------- */
export const OWN_WANTS = 3;
export interface Option { want: Want; pay: number; why: string | null }
/** What you could ask of yourself, and what each is worth. The harder it is, the more it pays. */
export function ownOptions(s: GameState, chosen: Want[]): Option[] {
  const styles = tally(LIVE(s), a => a.style), order = STYLE_IDS.filter(id => styles[id]).sort((a, b) => styles[b] - styles[a]);
  const halls = Object.values(s.rooms).filter(r => r.purpose === 'exhibit').length, last = s.shows[s.shows.length - 1];
  const list: [Want, number][] = [
    ...order.slice(0, 3).map((style): [Want, number] => [{ type: 'only', style }, 0.8]),
    [{ type: 'centre' }, 0.7], [{ type: 'link', kind: 'maker', n: 2 }, 1.3], [{ type: 'link', kind: 'era', n: 3 }, 1.2], [{ type: 'link', kind: 'tradition', n: 4 }, 0.9],
    [{ type: 'worlds', n: 4 }, 0.9], [{ type: 'ages', years: 2000 }, 1], [{ type: 'span', years: 60 }, 1.2], ...(roomToSpare(s) ? [[{ type: 'few', max: 6 }, 0.9] as [Want, number]] : []), [{ type: 'fresh', n: 4 }, 1.3], [{ type: 'stands', n: 4 }, 0.9],
  ];
  if (s.techs.includes('opposites')) list.push([{ type: 'link', kind: 'opposites', n: 3 }, 1.4]);
  if (s.techs.includes('dark') && halls >= 2) list.push([{ type: 'dark' }, 1.3]);
  if (s.techs.includes('salon')) list.push([{ type: 'many', n: 14 }, 1.2]);
  if (s.techs.includes('route') && halls >= 3) list.push([{ type: 'route', n: 2 }, 1.4]);
  const same = (a: Want, b: Want) => JSON.stringify(a) === JSON.stringify(b), solo = (w: Want) => w.type === 'dark', packs = (w: Want) => w.type === 'many' || (w.type === 'link' && w.n > 1) || w.type === 'stands' || w.type === 'fresh' || w.type === 'worlds';
  return list.map(([want, pay]) => {
    const rest = chosen.filter(q => !same(q, want)), short = lacks(s, want, roomsFor([...rest, want]));
    const why = rest.some(q => clash(want, [q]) || clash(q, [want]) || (q.type === 'many' && (want.type === 'few' || want.type === 'centre')) || (want.type === 'many' && (q.type === 'few' || q.type === 'centre'))
      || (roomsFor([...rest, want]) === 1 && ((solo(q) && packs(want)) || (solo(want) && packs(q))))) ? 'Does not go with the others'
      : last?.key === 'own' && last.asked?.includes(wantText(want)) ? 'You asked for this last time' : short ? `You need ${short[1]}` : null;
    return { want, pay, why };
  });
}
const roomsFor = (wants: Want[]) => (wants.some(w => w.type === 'route') ? 3 : 1);
export function ownBrief(s: GameState, wants: Want[], dayIncome: number, nice: (v: number) => number): Brief | null {
  const options = ownOptions(s, wants), picked = wants.map(w => options.find(o => JSON.stringify(o.want) === JSON.stringify(w)));
  if (wants.length !== OWN_WANTS || picked.some(o => !o || o.why)) return null;
  const rooms = roomsFor(wants), pay = picked.reduce((n, o) => n + o!.pay, 0) / wants.length;
  return { key: 'own', icon: '🖋️', title: 'The director’s cut', who: 'The Courier', say: 'You asked for this yourself. We shall see whether you deserve it.', rooms, wants, money: Math.max(150, nice(worth(dayIncome, wants.length, false, rooms) * pay)), stretch: false };
}
/** a brief may fall this many pieces short: that many donors will come forward */
export const MOST_FOUND = 2;
/** Three to choose from: one you own enough for, one that wants something found, and one for luck. */
export function makeBriefs(s: GameState, dayIncome: number, nice: (v: number) => number, toBeHad: Artifact[], rnd: () => number = Math.random): Brief[] {
  const done = s.shows.length, last = s.shows[s.shows.length - 1]?.key, size = done < 2 ? 2 : 3;
  const spare = roomToSpare(s);
  const made = ideas(s, rnd).filter(d => d.key !== last && (spare || !d.wants.some(w => w.type === 'few'))).map(d => {
    const wants = d.wants.slice(0, size);
    if (done >= 5 && !(d.rooms === 1 && wants.some(w => w.type === 'dark'))) {
      const fit = TWISTS.filter(w => (spare || w.type !== 'few') && !clash(w, wants) && !lacks(s, w, d.rooms));
      const t = fit[Math.floor(rnd() * fit.length)];
      if (t) wants.push(t.type === 'few' && d.rooms > 1 ? { ...t, each: true } : t);
    }
    const b: Brief = { key: d.key, icon: d.icon, title: d.title, who: d.who, say: d.say, rooms: d.rooms, wants, money: 0, stretch: false };
    const gaps = missing(s, b), need = gaps.reduce((n, g) => n + g[0], 0), hope = sought(s, b);
    b.stretch = need > 0;
    b.money = Math.max(150, nice(worth(dayIncome, wants.length, b.stretch, d.rooms)));
    // no use asking for what nobody in town could bring
    return { b, need: need && (gaps.length > 1 || !hope || !toBeHad.some(hope)) ? 99 : need, luck: rnd() + (d.key === 'maker' && need ? 0.5 : 0) - (d.key === 'answer' || (NEW_WAYS.includes(d.key) && !s.shows.some(q => q.key === d.key)) ? 1 : 0) };
  }).sort((x, y) => x.luck - y.luck);
  const out: typeof made = [], take = (ok: (m: typeof made[number]) => boolean) => {
    const m = made.find(q => !out.includes(q) && !out.some(o => o.b.key.slice(0, 5) === q.b.key.slice(0, 5)) && ok(q));
    if (m) out.push(m);
  };
  take(m => m.need === 0); take(m => m.need > 0 && m.need <= MOST_FOUND); take(m => m.need === 0); take(m => m.need <= MOST_FOUND); take(m => m.need < 99);
  while (out.length < 3 && made.some(q => !out.includes(q))) { const k = out.length; take(() => true); if (out.length === k) break; }
  return out.slice(0, 3).map(m => m.b);
}
/** the galleries a brief would most naturally use: small ones, where every piece counts, but not a cupboard */
export const likelyRooms = (s: GameState, n: number): string[] => {
  const up: Record<string, number> = {};
  for (const p of s.pieces) if (p.placement) up[p.placement.roomId] = (up[p.placement.roomId] ?? 0) + 1;
  const size = (id: string) => { const m = roomGeo(id).area; return (m < 14 ? 1000 - m : m) + ((up[id] ?? 0) < ROOM_NEEDS ? 40 : 0); };
  return Object.values(s.rooms).filter(r => r.purpose === 'exhibit').map(r => r.id).sort((a, b) => size(a) - size(b)).slice(0, n);
};
/** What to look for when the collection falls short: the first want it cannot meet, as a test for a new piece. */
export function sought(s: GameState, b: Brief): ((a: Artifact) => boolean) | null {
  const list = LIVE(s), w = b.wants.find(q => lacks(s, q, b.rooms, list)), makers = new Set(list.map(makerOf).filter(Boolean)), styles = tally(list, a => a.style);
  if (!w) return null;
  switch (w.type) {
    case 'link': return w.kind === 'maker' ? a => makers.has(makerOf(a)) : w.kind === 'opposites' ? a => list.some(q => opposed(q, a)) : w.kind === 'era' ? a => list.some(q => linkOf(q, a) === 'era') : a => !!styles[a.style];
    case 'worlds': return a => !styles[a.style];
    case 'only': case 'pieces': case 'centre': return a => a.style === w.style;
    case 'each': { const near = Object.keys(styles).sort((x, y) => styles[y] - styles[x]).filter(k => styles[k] < ROOM_NEEDS)[0]; return near ? a => a.style === near : null; }
    case 'ages': { const y = list.map(yearOf).filter((v): v is number => v !== null), lo = Math.min(...y), hi = Math.max(...y); return a => { const v = yearOf(a); return v !== null && (hi - v >= w.years || v - lo >= w.years); }; }
    case 'span': { const y = list.map(yearOf).filter((v): v is number => v !== null); return a => { const v = yearOf(a); return v !== null && y.filter(q => Math.abs(q - v) <= w.years / 2).length >= 2; }; }
    case 'stands': return a => placementKind(a) === 'slot';
    case 'walls': return a => placementKind(a) === 'wall';
    default: return () => true;
  }
}
/** the one thing visitors would change about it */
export function gripe(v: ShowView): string {
  const w = v.wants.filter(q => !q.met).sort((a, b) => a.k - b.k)[0];
  if (w && w.k < 0.99 && (v.hang > 0.5 || w.k < v.hang)) return `They came for “${w.text.toLowerCase()}”, and found ${w.now === 'none yet' ? 'none' : w.now}.`;
  if (!Object.values(v.hangs).some(h => h.centre)) return 'Nothing in the room is the star. Give one piece a metre of space all round.';
  if (v.hang < 0.7) return 'Too many neighbours have nothing to say to each other.';
  return 'They would not move a single piece.';
}
/** a want as it is stored: anything else is dropped when a save is read */
export function wantOk(w: unknown): w is Want {
  const q = w as Record<string, unknown> | null, num = (k: string) => Number.isFinite(q?.[k]), sty = (k: string) => typeof q?.[k] === 'string' && (q[k] as string) in STYLES;
  switch (q?.type) {
    case 'link': return num('n') && (q.kind === undefined || ['maker', 'era', 'tradition', 'opposites'].includes(q.kind as string));
    case 'worlds': case 'stands': case 'walls': case 'fresh': case 'many': case 'route': return num('n');
    case 'only': return sty('style');
    case 'centre': return q.style === undefined || sty('style');
    case 'pieces': return sty('style') && num('n');
    case 'span': case 'ages': return num('years');
    case 'few': return num('max');
    case 'each': case 'dark': return true;
    default: return false;
  }
}
export function briefOk(b: unknown): b is Brief {
  const q = b as Brief | null;
  return !!q && typeof q === 'object' && typeof q.key === 'string' && typeof q.title === 'string' && typeof q.who === 'string' && typeof q.say === 'string' && typeof q.icon === 'string'
    && Number.isFinite(q.money) && q.rooms >= 1 && q.rooms <= 3 && Array.isArray(q.wants) && q.wants.length > 0 && q.wants.every(wantOk);
}
