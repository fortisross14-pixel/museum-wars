/* ============================================================
   THE CIRCUIT — what the museum has besides money, and the
   museums around it.
   Favour is earned by good reviews and spent on one exceptional
   thing. Insight comes from researchers and from links never made
   here before, and pays for techniques, furniture and briefs of
   your own. Rivals put on shows, and yours can go on tour.
   ============================================================ */
import type { GameEventCard, GameState, Placement, RivalShow, Tour, Want, Way } from '../data/types';
import { ARTIFACT_BY_ID } from '../data/artifacts';
import { STYLES, STYLE_IDS } from '../data/styles';
import { BRING, TECHNIQUES, TECH_BY_ID, TOURS, WAYS } from '../data/techniques';
import type { TechId, TourDef } from '../data/techniques';
import { crewAt } from '../data/world';
import { S, bumpLayout, cheer, fx, notify, scheduleSave, toast } from './store';
import { DARK_AREA, ROUTE_MOST, judgeRoom, starOf } from './gallery';
import { linkOf, makerOf, pull } from './hang';
import type { LinkKind } from './hang';
import { ownBrief, rivalName, sought } from './shows';
import { hallOf, roomGeo, roomName } from './layout';
import { noRows } from './wing';
import { art, artValue, isHome, nice, rankings } from './econ';
import { atLeastShows, director, rememberTechnique } from './director';
import { rulesOf } from './scenario';
import { acquire, bump, chooseBrief, earn, fmt, freshPool, incomeADay, news, owned, pick, pickArt, pushCard, putBack, randInt, spend, stats, winLot } from './game';

/* --- Favour --------------------------------------------------------------- */
export const FAVOUR_MOST = 6;
/** what a review brings, by stars; and more for two stars or better */
export const FAVOUR = { stars: [0, 0, 1, 2], guests: 1, gala: 1, rival: 1 };
export const PRICE = { borrow: 2, first: 2, swap: 1 };
/** returns how much of it there was room for */
export function addFavour(n: number): number {
  const s = S(), was = s.favour;
  s.favour = Math.min(FAVOUR_MOST, was + n);
  return s.favour - was;
}
function ask(n: number): boolean {
  const s = S();
  if (s.favour < n) { toast('info', `That takes ${n} Favour. Good reviews earn it.`); return false; }
  s.favour -= n;
  return true;
}
/** one or two bands above what the museum could hope to be given */
const treasure = (level: number) => (level <= 3 ? [0, 0, 3, 1, 0, 0] : level <= 5 ? [0, 0, 1, 3, 0, 0] : level <= 7 ? [0, 0, 0, 2, 2, 0] : [0, 0, 0, 0, 3, 1]);
export const borrowFee = (artId: string) => Math.max(150, nice(artValue(art(artId)) * 0.015));
/** three masterpieces that would suit the show being prepared: the same three until it opens */
export function askAround(): string[] {
  const s = S(), w = s.show;
  if (w?.phase !== 'prepare' || w.lent) return [];
  const list = (w.lend ?? []).filter(id => !owned(id));
  const styles = w.brief.wants.flatMap(q => ('style' in q && q.style ? [q.style] : [])), hope = sought(s, w.brief), mine = s.pieces.map(p => art(p.artId));
  for (let i = 0; list.length < 3 && i < 12; i++) {
    const fits = i < 6 ? (a: (typeof mine)[number]) => !list.includes(a.id) && (styles.length ? styles.includes(a.style) : hope ? hope(a) : mine.some(q => linkOf(q, a) !== null)) : (a: (typeof mine)[number]) => !list.includes(a.id);
    const a = pickArt(treasure(s.level), { plain: true, ok: fits });
    if (a) list.push(a.id);
  }
  w.lend = list;
  scheduleSave(); notify();
  return list;
}
export function borrow(artId: string): boolean {
  const s = S(), w = s.show, fee = borrowFee(artId);
  if (w?.phase !== 'prepare' || w.lent || !w.lend?.includes(artId) || owned(artId)) return false;
  if (s.money < fee) { toast('bad', 'Not enough money for the insurance.'); return false; }
  if (!ask(PRICE.borrow) || !spend(fee)) return false;
  const from = pick(rankings(s, stats().prestige).filter(r => !r.you)).name;
  w.lent = artId;
  acquire(artId, 'loan', { returnDay: w.opens + 14, lender: from });
  news('good', `${from} lends you ${art(artId).name} for the show.`, false);
  bump('borrowed');
  return true;
}
/** the borrowed masterpiece goes home with the show */
export function dropLent() {
  const s = S(), id = s.show?.lent, p = id ? owned(id) : undefined;
  if (s.show) delete s.show.lent;
  if (!p?.returnDay) return;
  s.pieces.splice(s.pieces.indexOf(p), 1);
  news('info', `${art(p.artId).name} went back to ${p.lender}.`);
}
/** buy a lot before the sale, at what it is worth: no bidding, no rivals */
export function firstRefusal(artId: string): boolean {
  const s = S(), price = artValue(art(artId));
  if (rulesOf(s)?.noAuctions || owned(artId) || !s.sales.some(x => !x.done && x.lots.includes(artId))) return false;
  if (s.money < price) { toast('bad', 'Not enough money.'); return false; }
  if (!ask(PRICE.first)) return false;
  return winLot(artId, price);
}
/** another idea in place of this one */
export function swapBrief(i: number): boolean {
  const s = S(), old = s.briefs[i];
  if (!old) return false;
  const others = freshPool().filter(b => !s.briefs.some(q => q.key === b.key || q.title === b.title));
  if (!others.length) { toast('info', 'Nobody has another idea today.'); return false; }
  if (!ask(PRICE.swap)) return false;
  s.briefs[i] = others[0];
  scheduleSave(); notify();
  return true;
}

/* --- Insight ------------------------------------------------------------------ */
export const INSIGHT_MOST = 400;
/** what a show teaches, by stars: even a bad one teaches something */
export const SHOW_INSIGHT = [10, 15, 25, 35];
export const NEW_LINK: Record<LinkKind, number> = { maker: 8, era: 6, opposites: 6, tradition: 4 };
export function addInsight(n: number) { const r = S().research; r.points = Math.max(r.points, Math.min(INSIGHT_MOST, r.points + n)); }
/** what is new about a link: who made both, which tradition, or which two met */
export function linkKey(a: string, b: string, kind: LinkKind): string {
  const p = art(a), q = art(b);
  return kind === 'maker' ? 'm:' + makerOf(p) : kind === 'tradition' ? 't:' + p.style : kind[0] + ':' + [p.style, q.style].sort().join('+');
}
/** the first time two such things hang together here, there is something to learn from it */
export function learnFrom(roomId: string) {
  const s = S();
  if (s.practice || !s.started) return;
  for (const t of judgeRoom(s, roomId).ties) {
    const key = linkKey(t.a, t.b, t.kind);
    if (s.known.includes(key)) continue;
    s.known.push(key);
    addInsight(NEW_LINK[t.kind]);
    toast('good', `New link: ${linkName(t.a, t.b, t.kind)}. +${NEW_LINK[t.kind]} Insight.`);
  }
}
export function linkName(a: string, b: string, kind: LinkKind): string {
  const p = art(a), q = art(b), pair = p.style === q.style ? STYLES[p.style].name : `${STYLES[p.style].name} and ${STYLES[q.style].name}`;
  return kind === 'maker' ? `two by ${makerOf(p)}` : kind === 'tradition' ? `${STYLES[p.style].name} side by side` : kind === 'era' ? `${pair}, one moment` : `${pair}, ages apart`;
}
/** a brief of your own costs more as the museum grows, and can always be had */
export const commissionCost = () => 30 + 10 * S().level;
export function commission(wants: Want[]): boolean {
  const s = S(), b = ownBrief(s, wants, incomeADay(s), nice), cost = commissionCost();
  if (!b || (s.show && s.show.phase !== 'held') || s.research.points < cost) return false;
  const was = s.briefs;
  s.briefs = [b, ...was];
  if (!chooseBrief(0)) { s.briefs = was; return false; }
  s.research.points -= cost;
  scheduleSave(); notify();
  return true;
}

/* --- techniques --------------------------------------------------------------- */
export const knows = (id: TechId) => S().techs.includes(id);
/** a way learned in another museum costs half to take up here */
export const learnCost = (id: TechId) => (director().techniques.includes(id) ? Math.round(TECH_BY_ID[id].price / 2) : TECH_BY_ID[id].price);
export const showsDone = () => Math.max(director().showsDone, S().shows.length);
/** can it be brought along for nothing? */
export const canBring = (id: TechId) => S().bring > 0 && director().techniques.includes(id) && !knows(id);
export function learnBlock(id: TechId): string | null {
  const t = TECH_BY_ID[id], left = t.shows - showsDone();
  if (director().techniques.includes(id)) return null;
  return left > 0 ? `After ${left} more show${left > 1 ? 's' : ''}` : null;
}
export function learn(id: TechId): boolean {
  const s = S(), t = TECH_BY_ID[id], free = canBring(id), cost = free ? 0 : learnCost(id);
  if (!t || knows(id) || learnBlock(id) || s.research.points < cost) return false;
  s.research.points -= cost;
  if (free) s.bring--;
  s.techs.push(id); rememberTechnique(id);
  if (free) toast('good', `${t.name} comes with you.`);
  else { cheer({ icon: t.icon, title: t.name, text: t.gives }); news('good', `A new way to hang: ${t.name}.`, false); bump('techniques'); }
  bumpLayout();
  return true;
}
/** a new museum: two of the ways you know come with you */
export function bringTechniques(s: GameState) {
  const all = director().techniques;
  if (all.length <= BRING) { s.techs = [...all]; s.bring = 0; } else { s.techs = []; s.bring = BRING; }
}
/** something new to learn, and enough Insight for it */
export const learnable = () => TECHNIQUES.find(t => !knows(t.id) && !learnBlock(t.id) && (canBring(t.id) || S().research.points >= learnCost(t.id)));

export const darkRoom = (s: GameState) => Object.values(s.rooms).find(r => r.way === 'dark')?.id ?? null;
/** why a room cannot be hung that way, or null */
export function wayBlock(roomId: string, way: Way): string | null {
  const r = S().rooms[roomId];
  if (r?.purpose !== 'exhibit') return 'Only a gallery can be hung';
  if (!knows(way)) return `Learn ${TECH_BY_ID[way].name} first`;
  if (way === 'salon' && noRows(S(), roomId)) return hallOf(S(), roomId) === 'glass' ? 'No pictures under glass' : 'Not in a round hall';
  if (way !== 'dark') return null;
  if (roomGeo(roomId).area < DARK_AREA) return `Needs ${DARK_AREA} m² of floor`;
  return Object.values(S().rooms).some(q => q.purpose === 'exhibit' && q.id !== roomId) ? null : 'Needs a second gallery, for everything else';
}
/** hang a gallery another way. What the new way has no place for goes to storage. */
export function setWay(roomId: string, way: Way | null): boolean {
  const s = S(), r = s.rooms[roomId];
  if (!r || (r.way ?? null) === way) return false;
  const why = way && wayBlock(roomId, way);
  if (why) { toast('info', why + '.'); return false; }
  const star = starOf(judgeRoom(s, roomId));
  if (way === 'dark') { const old = darkRoom(s); if (old) { delete s.rooms[old].way; toast('info', `The lights go up in the ${roomName(old)}.`); } }
  let put = 0;
  for (const p of s.pieces) if (p.placement?.roomId === roomId && (way === 'dark' ? p.artId !== star : p.placement.row && way !== 'salon')) { p.placement = null; put++; }
  // alone in the dark, a picture comes down to eye level
  if (way === 'dark') for (const p of s.pieces) if (p.placement?.roomId === roomId) delete p.placement.row;
  if (way) r.way = way; else delete r.way;
  if (put) toast('info', `${put} piece${put > 1 ? 's go' : ' goes'} to storage.`);
  fx.sound?.('place');
  bumpLayout();
  learnFrom(roomId);
  return true;
}
/** add a room to the end of the route, or take it off */
export function toggleRoute(roomId: string): boolean {
  const s = S();
  if (!knows('route')) return false;
  s.route = s.route.filter(id => s.rooms[id]?.purpose === 'exhibit');
  if (s.route.includes(roomId)) s.route = s.route.filter(id => id !== roomId);
  else if (s.rooms[roomId]?.purpose !== 'exhibit' || s.route.length >= ROUTE_MOST) { toast('info', `A route has ${ROUTE_MOST} rooms at most.`); return false; }
  else s.route.push(roomId);
  bumpLayout();
  return true;
}

/* --- rivals ---------------------------------------------------------------------- */
export const RIVAL_LEVEL = 3;
const TITLES = ['Masters of the {} World', '{}: The Blockbuster', '{} Nights', 'Hidden {}', 'The {} Hundred'];
/** is a rival's buyer after this piece? */
export const rivalWants = (artId: string): string | null => { const s = S(); return s.rival && art(artId).style === s.rival.style ? rivalName(s.rival.id) : null; };
export function rivalMorning() {
  const s = S(), r = s.rival;
  if (r) {
    if (s.day === r.from) news('info', `${rivalName(r.id)} opened “${r.title}” today.`);
    if (s.day >= r.until) { news('info', `“${r.title}” at ${rivalName(r.id)} has closed.`, false); s.rival = null; s.rivalNext = s.day + randInt(6, 12); }
    return;
  }
  if (s.level < RIVAL_LEVEL || !s.shows.length) return;
  if (!s.rivalNext) s.rivalNext = s.day + 3;
  if (s.day < s.rivalNext) return;
  // someone near you in the rankings, with something you have made a name for, or want to
  const rows = rankings(s, stats().prestige), me = rows.findIndex(q => q.you), near = rows.slice(Math.max(0, me - 2), me + 2).filter(q => !q.you);
  const mine = [...new Set(s.pieces.map(p => art(p.artId).style))], style = pick(mine.length && Math.random() < 0.7 ? mine : STYLE_IDS), who = pick(near), from = s.day + randInt(4, 6);
  s.rival = { id: who.id, style, icon: STYLES[style].icon, title: pick(TITLES).replace('{}', STYLES[style].name), from, until: from + 7, mark: randInt(55, 86) };
  if (!s.counters.rivals) pushCard({ key: 'rival', icon: '⚔️', title: 'A rival show', sub: `${who.name}: “${s.rival.title}”`,
    text: `It opens in ${from - s.day} days, and the critics expect ${s.rival.mark} marks. While it runs, part of your crowd will go and look.`,
    list: ['Have a better show open and their crowd comes to you', `Their buyers bid harder for ${STYLES[style].name} pieces until it closes`, 'Beat their mark over three evenings: +1 Favour'] });
  else news('info', `${who.name} announces “${s.rival.title}”, in ${from - s.day} days.`);
  bump('rivals');
}

/* --- on tour ---------------------------------------------------------------------- */
const TOUR_LEAST = 3, TOUR_MOST = 12, WEAR = { near: 4, nation: 6, world: 14 };
/** what of the show travels: the dozen that draw most, and nothing that was only lent */
export function tourPieces(): string[] {
  const s = S(), w = s.show;
  return w ? s.pieces.filter(p => p.placement && w.rooms.includes(p.placement.roomId) && isHome(p, s.day) && !p.returnDay).map(p => p.artId).sort((a, b) => pull(art(b)) - pull(art(a))).slice(0, TOUR_MOST) : [];
}
export function tourPay(t: TourDef): number {
  const s = S(), stars = s.review?.stars ?? 0;
  // a fifth of what the museum itself would take in that time, more for a better show and a longer road
  return nice(incomeADay(s) * t.days * 0.2 * t.pay * (0.5 + 0.3 * stars) * Math.min(1, tourPieces().length / 8));
}
export function tourBlock(): string | null {
  const s = S();
  return !knows('tour') ? 'Learn Touring first' : s.tour ? `“${s.tour.title}” is still on the road` : !s.review?.stars ? 'Nobody asks for a show without a star'
    : tourPieces().length < TOUR_LEAST ? 'Too little of it is yours to send' : null;
}
export function sendTour(id: TourDef['id']): boolean {
  const s = S(), t = TOURS.find(q => q.id === id), w = s.show;
  if (!t || !w || tourBlock() || s.level < t.level) return false;
  const ids = tourPieces(), money = tourPay(t), was: Record<string, Placement> = {};
  s.tour = { title: w.brief.title, icon: w.brief.icon, to: t.name, ids, back: s.day + t.days, money, wear: WEAR[t.id], was };
  for (const p of s.pieces) if (ids.includes(p.artId)) {
    const pl = w.before[p.artId] ?? p.placement;
    if (pl) was[p.artId] = { ...pl };
    p.placement = null; p.awayUntil = s.day + t.days; p.awayTo = 'on tour';
  }
  s.loanRequests = s.loanRequests.filter(q => !ids.includes(q.artId));
  s.counters.loansOut = (s.counters.loansOut ?? 0) + ids.length;
  bump('tours');
  news('good', `“${w.brief.title}” sets off: ${t.name.toLowerCase()}, home in ${t.days} days.`);
  return true;
}
export function tourMorning() {
  const s = S(), t = s.tour;
  if (!t || s.day < t.back) return;
  s.tour = null;
  for (const p of s.pieces) if (t.ids.includes(p.artId)) { p.awayUntil = undefined; p.awayTo = undefined; p.cond = Math.max(15, (p.cond ?? 100) - t.wear); }
  earn(t.money, 'loans');
  // people have missed them: they count as new again
  s.shownIds = s.shownIds.filter(id => !t.ids.includes(id)); s.tired = s.tired.filter(id => !t.ids.includes(id));
  const free = Object.fromEntries(Object.entries(t.was).filter(([id, pl]) => t.ids.includes(id) && s.rooms[pl.roomId]));
  putBack(free);
  pushCard({ key: 'tour', icon: '🚚', title: 'Home from the road', sub: `“${t.title}”`,
    text: `${t.ids.length} pieces are back where they hung, a little worn, and the tour paid ${fmt(t.money)}. People have missed them: each counts as new to your next show.` });
  bumpLayout();
}

/* --- reading a save --------------------------------------------------------------- */
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const n = (v: unknown, or: number) => (typeof v === 'number' && Number.isFinite(v) ? v : or);
export function readCircuit(s: GameState, p: Partial<GameState>, tell: (c: Omit<GameEventCard, 'id'>) => void) {
  s.research.points = Math.min(INSIGHT_MOST, s.research.points);
  s.favour = Math.min(FAVOUR_MOST, Math.max(0, Math.floor(n(p.favour, 0))));
  s.known = [...new Set(ids(p.known))];
  s.techs = [...new Set(ids(p.techs))].filter(id => id in TECH_BY_ID);
  s.bring = Math.min(BRING, Math.max(0, Math.floor(n(p.bring, 0))));
  s.route = [...new Set(ids(p.route))].filter(id => s.rooms[id]?.purpose === 'exhibit').slice(0, ROUTE_MOST);
  const r = p.rival as RivalShow | null | undefined, t = p.tour as Tour | null | undefined;
  s.rival = r && typeof r === 'object' && typeof r.id === 'string' && r.style in STYLES && typeof r.title === 'string' && [r.from, r.until, r.mark].every(Number.isFinite) ? r : null;
  s.rivalNext = Math.max(0, n(p.rivalNext, 0));
  const away = (id: string) => s.pieces.some(x => x.artId === id && !!x.awayUntil);
  s.tour = t && typeof t === 'object' && typeof t.title === 'string' && [t.back, t.money, t.wear].every(Number.isFinite) && ids(t.ids).some(away)
    ? { ...t, ids: ids(t.ids).filter(away), was: Object.fromEntries(Object.entries(t.was && typeof t.was === 'object' ? t.was : {}).filter(([id, pl]) => ARTIFACT_BY_ID[id] && pl && typeof pl.roomId === 'string')) } : null;
  // ways of hanging nobody here knows, and a second darkened room, go back to the usual
  let dark = false;
  for (const room of Object.values(s.rooms)) {
    if (room.way && (!WAYS.includes(room.way) || !s.techs.includes(room.way) || room.purpose !== 'exhibit' || (room.way === 'dark' && dark))) delete room.way;
    if (room.way === 'dark') dark = true;
  }
  if (!s.started) return;
  if (s.shows.length) atLeastShows(s.shows.length);
  if (p.favour !== undefined) return;
  // a museum from before there was Insight: its walls have taught it something already
  let taught = 0;
  for (const room of Object.values(s.rooms)) if (room.purpose === 'exhibit') for (const q of judgeRoom(s, room.id).ties) {
    const key = linkKey(q.a, q.b, q.kind);
    if (!s.known.includes(key)) { s.known.push(key); taught += NEW_LINK[q.kind]; }
  }
  taught = Math.min(80, taught);
  s.research.points = Math.min(INSIGHT_MOST, s.research.points + taught);
  s.favour = Math.min(3, s.shows.filter(q => q.stars >= 2).length);
  tell({ key: 'circuit', icon: '🤝', title: 'Favour and Insight', text: 'Your museum is as you left it. Two new things to earn, and somewhere to spend them.',
    list: ['Favour: good reviews earn it. Borrow a masterpiece for a show', `Insight${taught ? ` (+${taught} for what already hangs)` : ''}: learn new ways to hang`,
      ...(crewAt(s.level) > 1 ? [`Your staff lead teams of ${crewAt(s.level)} now, so wages are higher`] : []), 'Rival museums put on shows of their own'] });
}
