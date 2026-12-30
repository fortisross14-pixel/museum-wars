/* ============================================================
   WING — building beside the palace, and buying from owners.
   Nine plots on the lawn: pay for a hall, wait for the builders,
   and it is yours. A museum with a hall of its own can also name
   any great work and buy it from whoever has it.
   ============================================================ */
import type { Deal, GameState, Hall } from '../data/types';
import { ARTIFACTS, ARTIFACT_BY_ID } from '../data/artifacts/index';
import { BUILD_DAYS, HALL_BY_ID, HALL_PRICE, HALL_STEP, PRIVATE_DAYS, PRIVATE_RARITY, PRIVATE_RATE, REFIT_PRICE, WING, isPlot } from '../data/wing';
import type { HallDef, HallId } from '../data/wing';
import { placementKind, rarityIndex } from '../data/styles';
import { S, bumpLayout, cheer, fx, notify, scheduleSave, toast } from './store';
import { art, artValue, nice } from './econ';
import { acquire, building, bump, checkProgress, earn, news, owned, pushCard, spend, taken } from './game';
import { hallOf, lotInfo, lotTilesOf, lotsOf, roomAt, roomsIn } from './layout';
import { freeName, reshape } from './fit';
import { takeOn } from './build';

/* --- halls ---------------------------------------------------------------- */
export const sectionName = (sec: { id: string; name: string }) => (sec.id === WING ? S().wing.name || sec.name : sec.name);
export const nameWing = (name: string) => { S().wing.name = name.trim().slice(0, 24); scheduleSave(); notify(); };
export const hallsBuilt = (s: GameState) => Object.entries(s.wing.halls).filter(([, h]) => h.ready <= s.day).map(([id]) => id);
export const hallOn = (lotId: string): Hall | undefined => S().wing.halls[lotId];
/** the plot can be built on: it has the gate, or a finished hall beside it */
export function plotOpen(lotId: string): boolean {
  const s = S();
  return isPlot(lotId) && building().sections.some(x => x.id === WING) && !s.wing.halls[lotId]
    && lotInfo(lotId).lot.doors.some(d => d.to === 'outside' || s.leased.includes(d.to));
}
/** the builders are at work somewhere: they take one hall at a time */
export const siteBusy = (): string | null => Object.entries(S().wing.halls).find(([, h]) => h.ready > S().day)?.[0] ?? null;
export const hallPrice = (def: HallDef) => nice((HALL_PRICE + HALL_STEP * Object.keys(S().wing.halls).length) * def.price);
export const refitPrice = (def: HallDef) => nice(REFIT_PRICE * def.price);
export function hallBlock(lotId: string, kind: HallId): string | null {
  const s = S(), busy = siteBusy(), here = s.wing.halls[lotId], def = HALL_BY_ID[kind];
  if (here && here.ready <= s.day) return here.kind === kind ? 'It is one already' : s.money < refitPrice(def) ? 'Not enough money' : null;
  if (busy) return `The builders finish in ${s.wing.halls[busy].ready - s.day} day${s.wing.halls[busy].ready - s.day === 1 ? '' : 's'}`;
  if (!plotOpen(lotId)) return 'Build next to a finished hall';
  return s.money < hallPrice(def) ? 'Not enough money' : null;
}
export function buildHall(lotId: string, kind: HallId): boolean {
  const s = S(), why = hallBlock(lotId, kind), def = HALL_BY_ID[kind];
  if (why || s.wing.halls[lotId]) { toast('bad', (why ?? 'There is a hall there already') + '.'); return false; }
  if (!spend(hallPrice(def))) return false;
  s.wing.halls[lotId] = { kind, ready: s.day + BUILD_DAYS };
  news('good', `Work begins on the ${def.name}. It opens in ${BUILD_DAYS} days.`);
  fx.sound?.('dig');
  bumpLayout();
  return true;
}
/** pictures hanging in a gallery that would have to come down if it stood under glass */
export const fades = (lotId: string) => {
  const s = S();
  return s.pieces.filter(p => p.placement?.kind === 'wall' && s.rooms[p.placement.roomId]?.section === WING && lotsOf(p.placement.roomId).includes(lotId)).length;
};
/** make a finished hall another kind of hall */
export function refitHall(lotId: string, kind: HallId): boolean {
  const s = S(), h = s.wing.halls[lotId], why = hallBlock(lotId, kind), def = HALL_BY_ID[kind];
  if (!h || h.ready > s.day) return false;
  if (why) { toast('bad', why + '.'); return false; }
  if (!spend(refitPrice(def))) return false;
  const was = HALL_BY_ID[h.kind].name;
  h.kind = kind;
  for (const id of roomsIn(WING)) if (lotsOf(id).includes(lotId)) {
    const r = s.rooms[id];
    r.floor = def.floor; r.wall = def.wall;
    if (r.way === 'salon' && noRows(s, id)) delete r.way;
    if (!r.named && r.name.startsWith(was)) r.name = freeName(s, def.name, id);
  }
  const { stored } = reshape(s);
  toast('good', `It is a ${def.name} now.${stored.length ? ` ${stored.length} piece${stored.length > 1 ? 's go' : ' goes'} to storage.` : ''}`);
  fx.sound?.('good');
  bumpLayout();
  checkProgress();
  return true;
}
/** a second row of pictures has no place under glass, nor in a round hall */
export const noRows = (s: GameState, roomId: string) => ['glass', 'round'].includes(hallOf(s, roomId) ?? '');

/** a hall takes its place on the plan, finished and lit */
function openHall(s: GameState, lotId: string) {
  takeOn(lotId);
  const { section } = lotInfo(lotId), at = lotTilesOf(lotId)[0], id = roomAt(section, at.x, at.z), def = HALL_BY_ID[s.wing.halls[lotId].kind];
  if (!id) return;
  Object.assign(s.rooms[id], { purpose: 'exhibit', name: freeName(s, def.name, id), floor: def.floor, wall: def.wall, lighting: 2 });
}
/** after coming back to the palace, the wing is as big as it was */
export function reopenWing(s: GameState) {
  for (const id of Object.keys(s.wing.halls)) if (s.wing.halls[id].ready <= s.day && !s.leased.includes(id)) openHall(s, id);
}
export function wingMorning() {
  const s = S();
  if (!building().sections.some(x => x.id === WING)) return;
  for (const [id, h] of Object.entries(s.wing.halls)) {
    if (h.ready > s.day) bumpLayout();                                          // the walls are a little higher today
    if (h.ready > s.day || s.leased.includes(id)) continue;
    openHall(s, id);
    const def = HALL_BY_ID[h.kind], n = hallsBuilt(s).length;
    bump('halls');
    cheer({ icon: def.icon, title: `The ${def.name} is open!`, text: n === 9 ? 'All nine halls stand. The wing is complete.' : `Hall ${n} of nine` });
    pushCard({ key: 'hall', icon: def.icon, title: `The ${def.name} is finished`, sub: n === 9 ? 'Your wing is complete' : `Hall ${n} of nine`, buzz: 6,
      text: n === 1 ? 'You cut the ribbon on the first hall that is truly yours. Nobody can raise the rent on it.' : n === 9 ? 'Nine halls where there was a lawn. Architects come just to walk round it.' : 'The scaffolding comes down and the first visitors are already at the door.',
      list: [def.gives, def.costs, ...(n === 1 ? ['Owners of great works will now sell to you: Get art → Private sale'] : [])] });
    news('good', `The ${def.name} is open.`, false);
    bumpLayout();
    checkProgress();
  }
}

/* --- private sales ----------------------------------------------------------- */
export const privatePrice = (artId: string) => nice(artValue(art(artId)) * PRIVATE_RATE);
/** every great work there is that nobody is already selling, giving or bringing */
export function greatWorks(s: GameState = S()) {
  const t = taken();
  return ARTIFACTS.filter(a => rarityIndex(a) >= PRIVATE_RARITY && !t.has(a.id) && !s.show?.lend?.includes(a.id)).sort((a, b) => artValue(b) - artValue(a));
}
export function privateBlock(): string | null {
  const s = S();
  if (!hallsBuilt(s).length) return 'Build a hall of your own first';
  if (!building().sections.some(x => x.id === WING)) return 'Owners sell to the palace';
  return s.deal ? 'One at a time: the last one is still on its way' : null;
}
export function buyPrivate(artId: string): boolean {
  const s = S(), why = privateBlock();
  if (why) { toast('bad', why + '.'); return false; }
  if (!greatWorks().some(a => a.id === artId)) return false;
  if (!spend(privatePrice(artId))) return false;
  s.deal = { artId, day: s.day + PRIVATE_DAYS };
  bump('private');
  news('good', `${art(artId).name} is yours. It arrives in ${PRIVATE_DAYS} days.`);
  fx.sound?.('coin');
  notify();
  return true;
}
export function dealMorning() {
  const s = S(), d = s.deal;
  if (!d || d.day > s.day) return;
  s.deal = null;
  if (owned(d.artId)) { earn(privatePrice(d.artId)); return; }          // it came some other way: money back
  const a = art(d.artId);
  acquire(d.artId, 'auction');
  pushCard({ key: 'deal', icon: '🖋️', title: 'It has arrived', sub: a.name, artId: a.id, buzz: 5,
    text: `Two vans, four guards and a very long signature. ${a.name} is yours${placementKind(a) === 'wall' ? '. Where will it hang?' : '. Where will it stand?'}` });
}

/* --- reading a save ------------------------------------------------------------ */
export function readWing(p: Partial<GameState>): { wing: GameState['wing']; deal: Deal | null } {
  const w = p.wing && typeof p.wing === 'object' ? p.wing : null, halls: Record<string, Hall> = {};
  for (const [id, h] of Object.entries(w?.halls && typeof w.halls === 'object' ? w.halls : {})) {
    if (/^pl-x[1-9]$/.test(id) && h && h.kind in HALL_BY_ID && Number.isFinite(h.ready)) halls[id] = { kind: h.kind, ready: h.ready };
  }
  const d = p.deal;
  return {
    wing: { name: typeof w?.name === 'string' ? w.name.slice(0, 24) : '', halls },
    deal: d && typeof d === 'object' && ARTIFACT_BY_ID[d.artId] && Number.isFinite(d.day) ? { artId: d.artId, day: d.day } : null,
  };
}
