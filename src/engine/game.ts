/* ============================================================
   GAME — the clock, the daily rollover and every player action.
   ============================================================ */
import type {
  Artifact, GameState, OwnedPiece, Placement, PieceSource, RoomState, SectionDef, Side, StyleId, LedgerDay, DecorDef,
  GameEventCard, Staffer, Role, Brief, Review, Show, ShowResult } from '../data/types';
import { ARTIFACTS } from '../data/artifacts';
import { BUILDINGS, BUILDING_BY_ID } from '../data/buildings';
import { DECOR, DECOR_BY_ID, FLOOR_BY_ID, WALL_BY_ID, LIGHTING, fitsRoom } from '../data/decor';
import { PURPOSES } from '../data/rooms';
import { ARTIFACT_BY_ID } from '../data/artifacts';
import { RARITY_BANDS, rarityIndex, rarityOf, placementKind, STYLES, STYLE_IDS, wallSpan, floorSize } from '../data/styles';
import {
  HOUSES, HOUSE_BY_ID, DONOR_NAMES, DONOR_MOODS, MUSEUM_BORROWERS, DIG_TIERS, SITE_BY_ID, LEVEL_NAMES,
  LEVEL_UNLOCKS, LEVEL_REQS, LEVELS, UNLOCK, RIVALS, crewAt, STORY, OPENING, ROLES, STAFF_NAMES, STAFF_TRAITS, RESEARCH, ROOM_RESEARCH, SETTING_RESEARCH_COST,
} from '../data/world';
import type { ResearchDef } from '../data/world';
import {
  S, hasState, setState, notify, bumpLayout, toast, saveGame, getLayoutVersion, fx, readSave, backupSave, scheduleSave, writeProgress, cheer,
} from './store';
import type { Mode } from './store';
import { SCENARIO_BY_ID } from '../data/scenarios';
import { scenarioOf, judge, currentStar, rulesOf } from './scenario';
import {
  art, artValue, payOf, museumStats, isHome, SELL_RATE, loanFee, themeCost, rivalPrestige,
  playerRank, nice, beat, hasDesk, working, rentedIds, SMALL_TEAM, mess, canSell, galleries, safeIn,
} from './econ';
import { roomGeo, roomAt, allLots, tkey, wkey, wallAt, CELL, roomName, roomsIn, replan, openLot, lotInfo, planFor, hallOf, DX, DZ } from './layout';
import { HALL_BY_ID, WING, isPlot } from '../data/wing';
import { hallPrice, siteBusy, dealMorning, noRows, readWing, reopenWing, wingMorning } from './wing';
import { centresOf } from './gallery';
import { UPPER, dims, footprint, rowsOf, spanEdges, tidy } from './fit';
export { dims, footprint, spanEdges };
import { GOALS } from './goals';
import { CROWDED, DOORS, OPEN_DAYS, PREPARE_DAYS, ROOM_NEEDS, SHOW_LEVEL, briefOk, gripe, judgeShow, likelyRooms, makeBriefs, missing, sought, MOST_FOUND, showCrowd, showDue, rivalOpen, rivalPull, rivalName, starsAt, wantText } from './shows';
import { addFavour, addInsight, bringTechniques, darkRoom, dropLent, learnFrom, learnable, readCircuit, rivalMorning, sendTour, tourMorning, FAVOUR, SHOW_INSIGHT } from './circuit';
import { rememberShow } from './director';
import { TOURS, WAYS } from '../data/techniques';

export const DAY_SECONDS = 30;
export const START_MONEY = 2500;
/** bumped whenever room shapes or the placement model change, so old saves are re-housed */
export const LAYOUT_REV = 5;
const rnd = Math.random;
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)];
const randInt = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));

export const stats = () => museumStats(S(), getLayoutVersion());
export const building = () => BUILDING_BY_ID[S().buildingId];

/* ============================================================
   NEW GAME
   ============================================================ */
/** move into an empty building: the first space is rented, and is one gallery until the player decides otherwise */
function moveIn(s: GameState, buildingId: string) {
  s.buildingId = buildingId;
  s.leased = []; s.walls = {}; s.rooms = {};
  openLot(s, allLots(BUILDING_BY_ID[buildingId])[0].id);
  replan(s, true);
  for (const r of Object.values(s.rooms)) r.purpose = 'exhibit';
}
/** a tile by the front door, for the donation box */
function doorSpot(s: GameState): Placement {
  const geo = roomGeo(Object.keys(s.rooms)[0]);
  const spot = geo.tiles.find(t => !geo.doorFront.has(tkey(t.x, t.z)) && geo.walls.some(w => w.x === t.x && w.z === t.z && w.side === 'S'))
    ?? geo.tiles.find(t => !geo.doorFront.has(tkey(t.x, t.z)))!;
  return { roomId: geo.id, kind: 'floor', x: spot.x, z: spot.z, rot: 0 };
}
const emptyDay = (day: number): LedgerDay =>
  ({ day, visitors: 0, tickets: 0, donations: 0, shop: 0, loans: 0, rent: 0, wages: 0, other: 0 });

export function blankState(name: string, buildingId = 'shop'): GameState {
  const s: GameState = {
    version: 1,
    museumName: name.trim() || 'My Museum',
    started: false,
    money: START_MONEY,
    day: 1, clock: 0, speed: 0,
    buildingId,
    rooms: {}, leased: [], walls: {},
    pieces: [],
    decor: [],
    nextUid: 2,
    ticket: 3,
    autoTicket: false,
    buzz: 30,
    marketingDays: 0,
    rentStrikes: 0,
    gameOver: false,
    sales: [], donations: [], loanRequests: [], expeditions: [],
    eventCard: null,
    cardQueue: [],
    today: emptyDay(1),
    ledger: [],
    lifetimeVisitors: 0,
    bestRank: RIVALS.length + 1,
    news: [],
    level: 1,
    lastEventDay: 0,
    goalsDone: [],
    counters: {},
    mode: 'sandbox',
    scenarioId: null,
    sc: { star: 0, done: [], counters: {}, seen: true, starDays: [] },
    show: null, briefs: [], briefsDay: 0, shows: [], review: null, tired: [], shownIds: [],
    staffers: [],
    candidates: [],
    research: { points: 0, done: [] },
    favour: 0, known: [], techs: [], bring: 0, route: [], rival: null, rivalNext: 0, tour: null, wing: { name: '', halls: {} }, deal: null,
    layoutRev: LAYOUT_REV,
  };
  moveIn(s, buildingId);
  s.decor = [{ uid: 1, decorId: 'donation_box', placement: doorSpot(s) }];
  return s;
}

/** start a new museum. The old save is only replaced once the starters are chosen. */
export function newGame(name: string) {
  setState(blankState(name));
}

/** start a campaign scenario: a fixed building, a starting collection and a brief */
export function newScenario(id: string) {
  const sc = SCENARIO_BY_ID[id];
  if (!sc) return;
  const s = blankState(sc.name, sc.buildingId);
  s.mode = 'scenario';
  s.scenarioId = id;
  s.money = sc.money;
  s.level = sc.level;
  if (sc.rules?.freeEntry) { s.ticket = 0; s.autoTicket = false; }
  setState(s);
  for (const grp of sc.pieces) {
    for (let i = 0; i < grp.count; i++) {
      const a = pickArt(grp.weights, { style: grp.style, plain: true }) ?? pickArt(grp.weights, { plain: true });
      if (a) s.pieces.push({ artId: a.id, source: 'starter', acquiredDay: 1, placement: null });
    }
  }
  if (!sc.starterPick) beginPlay();
  bumpLayout();
}

/** the museum opens: first market, briefing card, first save */
function beginPlay() {
  const s = S();
  const sc = scenarioOf(s);
  s.started = true;
  bringTechniques(s);
  s.eventCard = sc
    ? { id: s.nextUid++, icon: sc.icon, title: sc.name, text: sc.story }
    : { id: s.nextUid++, ...OPENING };
  rollMarket(true);
  rollCandidates(s);
  backupSave(s.mode, s.scenarioId);     // keep the previous run's save, just in case
  saveGame();
}

/* ============================================================
   LOADING A SAVE — tolerate old, partial or damaged data
   ============================================================ */
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? v as T[] : []);

/** 'ok' with a usable state, 'none' when nothing is saved, 'bad' when a save exists but cannot be read */
export function loadGame(mode: Mode = 'sandbox', scenarioId?: string): { status: 'ok' | 'none' | 'bad'; state?: GameState } {
  const raw = readSave(mode, scenarioId);
  if (raw === null) return { status: 'none' };
  try {
    const parsed = JSON.parse(raw) as Partial<GameState> | null;
    if (!parsed || typeof parsed !== 'object' || num(parsed.version, 0) < 1 || num(parsed.version, 0) > 1) {
      return { status: 'bad' };
    }
    const state = sanitize(parsed);
    // reading a save must not disturb the floor plan of the museum being played
    if (hasState() && planFor() !== S()) replan(S(), true);
    return { status: 'ok', state };
  } catch {
    return { status: 'bad' };
  }
}

function sanitize(p: Partial<GameState>): GameState {
  const s: GameState = { ...blankState(typeof p.museumName === 'string' ? p.museumName : ''), ...p } as GameState;
  s.version = 1;
  s.speed = 0;                                   // always resume paused
  s.started = !!p.started;
  s.money = num(p.money, START_MONEY);
  s.day = Math.max(1, Math.floor(num(p.day, 1)));
  s.clock = Math.min(0.999, Math.max(0, num(p.clock, 0)));
  s.ticket = Math.max(0, Math.round(num(p.ticket, 3)));
  s.autoTicket = p.autoTicket === true && num(p.layoutRev, 1) >= 4;   // older saves priced themselves: now it is the player's call
  s.buzz = Math.min(100, Math.max(0, num(p.buzz, 30)));
  s.marketingDays = Math.max(0, num(p.marketingDays, 0));
  s.rentStrikes = Math.max(0, num(p.rentStrikes, 0));
  s.level = Math.min(10, Math.max(1, num(p.level, 1)));
  s.lifetimeVisitors = Math.max(0, num(p.lifetimeVisitors, 0));
  s.bestRank = num(p.bestRank, RIVALS.length + 1);
  s.lastEventDay = num(p.lastEventDay, 0);
  s.gameOver = !!p.gameOver;
  s.counters = p.counters && typeof p.counters === 'object' ? p.counters : {};
  s.scenarioId = typeof p.scenarioId === 'string' && SCENARIO_BY_ID[p.scenarioId] ? p.scenarioId : null;
  s.mode = p.mode === 'scenario' && s.scenarioId ? 'scenario' : 'sandbox';
  const sc0 = (p.sc && typeof p.sc === 'object' ? p.sc : {}) as Partial<GameState['sc']>;
  s.sc = {
    star: Math.min(3, Math.max(0, Math.floor(num(sc0.star, 0)))),
    done: arr<number>(sc0.done).filter(n => Number.isInteger(n)),
    counters: sc0.counters && typeof sc0.counters === 'object' ? sc0.counters : {},
    seen: sc0.seen !== false,
    starDays: arr<number>(sc0.starDays).filter(n => Number.isFinite(n)),
  };
  // side requests are gone: shows took their place
  const old = p as { request?: { accepted?: boolean } | null };
  if (old.request?.accepted) s.news = [...arr<GameState['news'][number]>(p.news), { day: s.day, kind: 'info', text: 'Challenges from town are now shows: someone brings an idea, and you hang it.' }];
  delete (s as unknown as Record<string, unknown>).request; delete (s as unknown as Record<string, unknown>).nextRequestDay;
  if (s.mode === 'scenario' && SCENARIO_BY_ID[s.scenarioId!]?.rules?.freeEntry) { s.ticket = 0; s.autoTicket = false; }
  s.goalsDone = arr<string>(p.goalsDone).filter(g => typeof g === 'string');
  s.news = arr<GameState['news'][number]>(s.news).filter(n => n && typeof n.text === 'string').slice(-40);
  s.ledger = arr<LedgerDay>(p.ledger).filter(d => d && Number.isFinite(d.day)).slice(-60);
  s.today = { ...emptyDay(s.day), ...(p.today && typeof p.today === 'object' ? p.today : {}) };

  // building, rented spaces and walls
  Object.assign(s, readWing(p));
  if (!BUILDING_BY_ID[s.buildingId]) s.buildingId = 'shop';
  const b = BUILDING_BY_ID[s.buildingId], lots = allLots(b);
  const rev = num(p.layoutRev, 1);
  const savedRooms = (p.rooms && typeof p.rooms === 'object' ? p.rooms : {}) as Record<string, Partial<RoomState> & { rented?: boolean }>;
  const finish = (r: Partial<RoomState>) => ({
    theme: r.theme && STYLES[r.theme] ? r.theme : null,
    floor: r.floor && FLOOR_BY_ID[r.floor] ? r.floor : 'concrete',
    wall: r.wall && WALL_BY_ID[r.wall] ? r.wall : 'plaster',
    lighting: Math.min(LIGHTING.length - 1, Math.max(0, Math.floor(num(r.lighting, 0)))),
    ...(r.way && WAYS.includes(r.way) ? { way: r.way } : {}),
    dirt: Math.min(1, Math.max(0, num(r.dirt, num((p as { dirt?: number }).dirt, 0)))),
  });
  s.rooms = {}; s.walls = {}; s.leased = [];
  if (rev < 4) {
    // rooms used to be ready-made: each one rented becomes a space with walls round it, and stays the gallery it was
    openLot(s, lots[0].id);
    for (const l of lots) if (savedRooms[l.id]?.rented) openLot(s, l.id);
    for (const id of s.leased) {
      const { lot, section } = lotInfo(id);
      s.rooms[id] = { id, section: section.id, name: lot.name, purpose: 'exhibit', at: { x: lot.rects[0].x, z: lot.rects[0].z }, ...finish(savedRooms[id] ?? {}) };
    }
  } else {
    const saved = arr<string>(p.leased);
    s.leased = lots.filter((l, i) => i === 0 || (saved.includes(l.id) && (!isPlot(l.id) || s.wing.halls[l.id]?.ready <= s.day))).map(l => l.id);
    for (const sec of b.sections) {
      const w = (p.walls && typeof p.walls === 'object' ? p.walls[sec.id] : null) ?? {};
      s.walls[sec.id] = Object.fromEntries(Object.entries(w).filter(([k, v]) => /^-?\d+(\.5)?,-?\d+(\.5)?,[NW]$/.test(k) && (v === 'w' || v === 'd'))
        // walls used to be built by the metre: each is now two half-metre pieces
        .flatMap(([k, v]) => { const [x, z, side] = k.split(','); return rev >= 5 ? [[k, v]] : [[k, v], [side === 'N' ? `${+x + CELL},${z},N` : `${x},${+z + CELL},W`, v]]; }));
    }
    for (const [id, r] of Object.entries(savedRooms)) {
      if (!r || !b.sections.some(x => x.id === r.section) || !r.at || !Number.isFinite(r.at.x) || !Number.isFinite(r.at.z)) continue;
      s.rooms[id] = { id, section: r.section!, name: typeof r.name === 'string' && r.name ? r.name.slice(0, 24) : 'Room', named: r.named === true || undefined,
        purpose: r.purpose && r.purpose in PURPOSES ? r.purpose : null, at: { x: r.at.x, z: r.at.z }, ...finish(r) };
    }
  }
  s.nextUid = Math.max(2, num(p.nextUid, 2));
  replan(s, true);

  // people, research and upkeep
  const person = (m: Staffer): Staffer => ({
    id: num(m.id, 0), role: m.role, name: typeof m.name === 'string' ? m.name : 'Sam',
    skill: Math.min(3, Math.max(1, Math.round(num(m.skill, 1)))),
    wage: Math.max(0, num(m.wage, ROLES[m.role].wages[0])),
    rooms: arr<string>(m.rooms).filter(id => !!s.rooms[id]),
    morale: Math.min(100, Math.max(0, num(m.morale, 70))),
    trait: typeof m.trait === 'string' ? m.trait : '', hiredDay: num(m.hiredDay, 1),
  });
  const people = (v: unknown) => arr<Staffer>(v).filter(m => m && typeof m === 'object' && m.role in ROLES).map(person);
  s.staffers = people(p.staffers);
  s.candidates = people(p.candidates);
  for (const m of [...s.staffers, ...s.candidates]) s.nextUid = Math.max(s.nextUid, m.id + 1);
  // older saves counted their staff instead of naming them
  const counted = (p as { staff?: Record<string, number> }).staff;
  if (counted && typeof counted === 'object' && !Array.isArray(p.staffers)) {
    for (const [k, role] of [['janitors', 'janitor'], ['guards', 'guard'], ['restorers', 'restorer']] as [string, Role][]) {
      for (let i = 0; i < Math.min(12, Math.max(0, Math.floor(num(counted[k], 0)))); i++) s.staffers.push(makeStaffer(s, role, 1));
    }
  }
  delete (s as unknown as Record<string, unknown>).staff;
  delete (s as unknown as Record<string, unknown>).dirt;
  const r0 = (p.research && typeof p.research === 'object' ? p.research : {}) as Partial<GameState['research']>;
  s.research = {
    points: Math.max(0, num(r0.points, 0)),
    done: arr<string>(r0.done).filter(id => !!researchDef(id)),
  };
  s.today.wages = num(s.today.wages, 0);
  for (const d of s.ledger) d.wages = num(d.wages, 0);

  // pieces: drop unknown ids and duplicates
  const seen = new Set<string>();
  s.pieces = arr<OwnedPiece>(p.pieces).filter(x => {
    if (!x || !ARTIFACT_BY_ID[x.artId] || seen.has(x.artId)) return false;
    seen.add(x.artId);
    return true;
  }).map(x => ({ ...x, cond: Math.min(100, Math.max(0, num(x.cond, 100))) }));
  s.decor = arr<GameState['decor'][number]>(p.decor).filter(d => d && DECOR_BY_ID[d.decorId] && d.placement);

  let rebuilt = false;
  let regrouped = false;
  if (rev < 3) {
    // an older save: the rooms have been rebuilt bigger, so everything is re-housed.
    // Pieces go to storage and furniture is refunded in full.
    let refund = 0;
    for (const d of s.decor) refund += DECOR_BY_ID[d.decorId].cost;
    s.money += refund;
    s.decor = [];
    for (const x of s.pieces) x.placement = null;
    if (s.started) {
      s.news.push({ day: s.day, kind: 'info', text: `The museum was rebuilt with bigger rooms. Your pieces are in storage and your furniture was refunded (${fmt(refund)}).` });
      rebuilt = true;
    }
  }

  if (rev < 4) {
    // rooms had no uses then: whatever stands among the art may stay there
    for (const d of s.decor) if (DECOR_BY_ID[d.decorId].rooms) d.old = true;
    regrouped = s.started && !rebuilt;
  }
  if (rev < 5) {
    // the floor is ruled finer now: things on the far walls hang from the last half metre, not the last metre
    for (const pl of [...s.decor.map(d => d.placement), ...s.pieces.map(x => x.placement)]) {
      if (pl?.kind !== 'wall') continue;
      if (pl.side === 'S') pl.z += CELL; else if (pl.side === 'E') pl.x += CELL;
    }
    // and slimmer furniture keeps its back to the wall it stood against
    for (const d of s.decor) {
      const def = DECOR_BY_ID[d.decorId], pl = d.placement, slack = 1 - (def.size?.[1] ?? 1);
      if (def.kind !== 'floor' || pl.kind !== 'floor' || slack <= 0) continue;
      if (pl.rot === 2) pl.z += slack; else if (pl.rot === 3) pl.x += slack;
    }
  }
  s.layoutRev = LAYOUT_REV;
  // furniture and placements that no longer fit are quietly undone
  s.money += tidy(s, id => s.rooms[id]?.section).refund;
  s.nextUid = Math.max(s.nextUid, ...s.decor.map(d => d.uid + 1), 2);

  // market
  s.sales = arr<GameState['sales'][number]>(p.sales).filter(x => x && HOUSES.some(h => h.id === x.houseId))
    .map(x => ({ ...x, lots: arr<string>(x.lots).filter(id => ARTIFACT_BY_ID[id] && !seen.has(id)) }))
    .filter(x => x.lots.length > 0);
  s.donations = arr<GameState['donations'][number]>(p.donations).filter(x => x && ARTIFACT_BY_ID[x.artId] && !seen.has(x.artId));
  s.loanRequests = arr<GameState['loanRequests'][number]>(p.loanRequests).filter(x => x && seen.has(x.artId));
  s.expeditions = arr<GameState['expeditions'][number]>(p.expeditions).filter(x => x && SITE_BY_ID[x.siteId] && DIG_TIERS[x.tier]);
  const cardOk = (c: GameEventCard | null | undefined): c is GameEventCard =>
    !!c && typeof c === 'object' && c.key !== 'request' && typeof c.title === 'string' && (!c.artId || !!ARTIFACT_BY_ID[c.artId]) && (!c.show || !!ARTIFACT_BY_ID[c.show]);
  // shows
  const known = (v: unknown) => arr<string>(v).filter(id => !!ARTIFACT_BY_ID[id]);
  s.briefs = arr<Brief>(p.briefs).filter(briefOk).slice(0, 3);
  s.briefsDay = num(p.briefsDay, 0);
  s.shows = arr<ShowResult>(p.shows).filter(x => x && typeof x.key === 'string' && typeof x.title === 'string' && Number.isFinite(x.stars)).slice(-60);
  s.tired = known(p.tired); s.shownIds = known(p.shownIds);
  const w = p.show;
  s.show = w && typeof w === 'object' && briefOk(w.brief) && ['prepare', 'open', 'held'].includes(w.phase) ? {
    brief: w.brief, rooms: arr<string>(w.rooms).filter(id => s.rooms[id]?.purpose === 'exhibit').slice(0, w.brief.rooms), phase: w.phase,
    opens: num(w.opens, s.day + 1), ends: num(w.ends, s.day + 1), late: w.late === true || undefined, door: w.door in DOORS ? w.door : 'usual',
    evenings: num(w.evenings, 0), marks: num(w.marks, 0), kept: w.brief.wants.map((_, i) => num(arr<number>(w.kept)[i], 0)), hung: num(w.hung, 0),
    visitors: num(w.visitors, 0), takings: num(w.takings, 0),
    ...(w.gala === true ? { gala: true as const } : {}), ...(Array.isArray(w.lend) ? { lend: known(w.lend) } : {}), ...(typeof w.lent === 'string' && ARTIFACT_BY_ID[w.lent] ? { lent: w.lent } : {}),
    ...(w.versus && typeof w.versus.id === 'string' && [w.versus.mark, w.versus.nights, w.versus.mine].every(Number.isFinite) ? { versus: w.versus } : {}),
    ...(w.ways && typeof w.ways === 'object' ? { ways: Object.fromEntries(Object.entries(w.ways).filter(([, v]) => WAYS.includes(v))) } : {}),
    before: Object.fromEntries(Object.entries(w.before && typeof w.before === 'object' ? w.before : {}).filter(([id, pl]) => ARTIFACT_BY_ID[id] && pl && typeof pl.roomId === 'string' && Number.isFinite(pl.x) && Number.isFinite(pl.z))),
  } : null;
  const v = p.review;
  s.review = v && typeof v === 'object' && typeof v.title === 'string' && Array.isArray(v.wants) && Number.isFinite(v.score) && Number.isFinite(v.stars) ? v : null;
  s.eventCard = cardOk(p.eventCard) ? p.eventCard : null;
  s.cardQueue = arr<GameEventCard>(p.cardQueue).filter(cardOk).slice(0, 8);
  if (rebuilt) {
    const card: GameEventCard = { id: s.nextUid++, icon: '🏗️', title: 'Bigger rooms, bigger plans', key: 'rebuilt',
      text: 'The builders have been in again. Every room is larger, so there is space to walk between the stands and the benches. Your collection is in storage and your old furniture was refunded.',
      list: ['Buy a display stand first, then put a piece in it', 'Staff are people now: hire them, pick them up, give them rooms', 'New: restrooms, staff room, research lab and more', 'The ticket price is yours to set'] };
    if (s.eventCard) s.cardQueue.unshift(s.eventCard);
    s.eventCard = card;
  }
  if (regrouped) {
    const card: GameEventCard = { id: s.nextUid++, icon: '🧱', title: 'Bathrooms, cafés, staff rooms', key: 'rebuilt',
      text: 'Your museum can have every kind of room now. It is just as you left it: the rooms you had are all galleries.',
      list: ['Tap Build and pick a room: a bathroom, a staff room, a café', 'Drag out where it goes', 'Then furnish it from its own catalogue', 'The all-in-one facilities you own still work where they are'] };
    if (s.eventCard) s.cardQueue.unshift(s.eventCard);
    s.eventCard = card;
  }
  readCircuit(s, p, c => { const card = { id: s.nextUid++, ...c }; if (s.eventCard) s.cardQueue.push(card); else s.eventCard = card; });
  if (!s.candidates.length && s.started) rollCandidates(s);
  return s;
}

/* --- starters, Pokémon style ---------------------------------- */
export function starterChoices(round: number): Artifact[] {
  const s = S();
  const owned = taken();
  const [lo, hi] = round === 0 ? [14, 19] : [10, 13];
  const types = round === 0 ? ['Painting', 'Sculpture', 'Object'] : ['Object', 'Painting', 'Manuscript'];
  const out: Artifact[] = [];
  const usedStyles = new Set<string>(s.pieces.map(p => art(p.artId).style));
  for (const t of types) {
    let pool = ARTIFACTS.filter(a => a.type === t && a.score >= lo && a.score <= hi
      && !owned.has(a.id) && !usedStyles.has(a.style));
    if (!pool.length) pool = ARTIFACTS.filter(a => a.score >= lo && a.score <= hi && !owned.has(a.id));
    const a = pick(pool);
    out.push(a); usedStyles.add(a.style); owned.add(a.id);
  }
  return out;
}
export function takeStarter(artId: string, last: boolean) {
  const s = S();
  s.pieces.push({ artId, source: 'starter', acquiredDay: 1, placement: null });
  if (last) beginPlay();
  bumpLayout();
}

/* ============================================================
   CATALOGUE PICKING
   ============================================================ */
export function taken(): Set<string> {
  const s = S();
  const t = new Set(s.pieces.map(p => p.artId));
  for (const sale of s.sales) for (const l of sale.lots) t.add(l);
  for (const d of s.donations) t.add(d.artId);
  if (s.deal) t.add(s.deal.artId);
  for (const c of [s.eventCard, ...s.cardQueue]) {
    if (c?.artId) t.add(c.artId);
    if (c?.show) t.add(c.show);
    if (typeof c?.data?.artId === 'string') t.add(c.data.artId);
  }
  return t;
}
export function pickArt(
  weights: number[], opts: { style?: StyleId; noPaintings?: boolean; plain?: boolean; ok?: (a: Artifact) => boolean } = {},
): Artifact | null {
  // in a scenario the market leans towards the traditions the objectives need
  const only = opts.plain || opts.style ? undefined : rulesOf(S())?.onlyStyles;
  if (only) return pickArt(weights, { ...opts, style: pick(only), plain: true });
  const focus = opts.plain || opts.style ? undefined : scenarioOf(S())?.focus;
  if (focus && rnd() < 0.55) {
    const a = pickArt(weights, { ...opts, style: pick(focus), plain: true });
    if (a) return a;
  }
  const used = taken();
  const top = weights.reduce((m, w, i) => (w > 0 ? i : m), 0);    // rarest band on offer
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rnd() * total, band = 0;
  for (let i = 0; i < weights.length; i++) { if (r < weights[i]) { band = i; break; } r -= weights[i]; }
  for (let spread = 0; spread < RARITY_BANDS.length; spread++) {
    for (const b of spread === 0 ? [band] : [band - spread, band + spread]) {
      if (b < 0 || b > top) continue;
      const pool = ARTIFACTS.filter(a => rarityIndex(a) === b && !used.has(a.id)
        && (!opts.style || a.style === opts.style) && (!opts.noPaintings || a.type !== 'Painting') && (!opts.ok || opts.ok(a)));
      if (pool.length) return pick(pool);
    }
  }
  return null;
}

/* ============================================================
   THE CLOCK
   ============================================================ */
let acc = 0;        // fractional visitors waiting at the door
let lastNotify = 0;

export function tick(dt: number) {
  const s = S();
  if (!s.started || s.practice || s.gameOver || s.speed === 0 || fx.hold || s.eventCard || !s.sc.seen || s.review || showDue(s)) return;
  const dClock = Math.min(dt, 0.25) * s.speed / DAY_SECONDS;
  const st = stats();
  const weekend = (s.day - 1) % 7 >= 5 ? 1.3 : 1;
  acc += st.visitors * weekend * dClock;
  if (acc >= 1) {
    const n = Math.floor(acc); acc -= n;
    const t = s.today;
    const tickets = n * s.ticket, don = n * st.donationPer, shop = n * st.shopPer;
    t.visitors += n; t.tickets += tickets; t.donations += don; t.shop += shop;
    s.money += tickets + don + shop;
    s.lifetimeVisitors += n;
    if (s.mode === 'scenario' && st.pureStyle) {
      const k = 'pure:' + st.pureStyle;
      s.sc.counters[k] = (s.sc.counters[k] ?? 0) + tickets + don + shop;
    }
  }
  s.clock += dClock;
  if (s.clock >= 1) endDay();
  const now = performance.now();
  if (now - lastNotify > 200) { lastNotify = now; notify(); }
}

export function setSpeed(v: number) { S().speed = v; notify(); }

export function news(kind: 'good' | 'bad' | 'info', text: string, alsoToast = true) {
  const s = S();
  s.news.push({ day: s.day, kind, text });
  if (s.news.length > 40) s.news.shift();
  if (alsoToast) toast(kind, text);
}

function endDay() {
  const s = S();
  s.ledger.push(s.today);
  if (s.ledger.length > 60) s.ledger.shift();
  const finished = s.day;
  showEvening(s.today);
  s.day++; s.clock = 0;
  s.today = emptyDay(s.day);

  // --- weekly rent ---
  if (finished % 7 === 0) {
    const rent = stats().rent;
    s.money -= rent;
    s.today.rent = rent;
    const grant = rulesOf(s)?.grantWeekly ?? 0;
    if (grant) { s.money += grant; s.today.other += grant; news('good', `The council grant arrived: ${fmt(grant)}.`, false); }
    if (s.money < 0) {
      s.rentStrikes++;
      if (s.rentStrikes >= 3) {
        s.gameOver = true; s.speed = 0;
      } else {
        news('bad', `Rent of ${fmt(rent)} left you overdrawn. Warning ${s.rentStrikes} of 3.`);
      }
    } else {
      s.rentStrikes = 0;
      news('info', `Weekly rent paid: ${fmt(rent)}.`);
    }
  }

  upkeep(finished);

  // --- loans coming and going ---
  let layoutChanged = false;
  for (let i = s.pieces.length - 1; i >= 0; i--) {
    const p = s.pieces[i];
    if (s.tour?.ids.includes(p.artId)) continue;                 // it comes home with the rest of the tour
    if (p.returnDay && p.returnDay <= s.day) {
      news('info', `${art(p.artId).name} went back to ${p.lender}.`);
      s.pieces.splice(i, 1); layoutChanged = true;
    } else if (p.awayUntil && p.awayUntil <= s.day) {
      news('good', `${art(p.artId).name} is back from ${p.awayTo}.`);
      p.awayUntil = undefined; p.awayTo = undefined; layoutChanged = true;
    }
  }
  if (layoutChanged) bumpLayout();
  for (const e of s.expeditions) {
    if (e.returnDay === s.day) news('good', `Your ${SITE_BY_ID[e.siteId].name} team is ready to dig!`);
  }

  // --- mood ---
  if (rulesOf(s)?.freeEntry) s.ticket = 0;
  else if (s.autoTicket) s.ticket = fairTicket();
  const st = stats();
  s.buzz += (st.buzzTarget - s.buzz) * 0.1;
  if (s.marketingDays > 0) s.marketingDays--;

  if (s.day % 4 === 0) rollCandidates(s);
  // the ticket is the player's to set: just say so when it has fallen well behind
  if (!s.autoTicket && !rulesOf(s)?.freeEntry && s.day % 7 === 3 && st.displayed >= 3 && s.ticket < fairTicket() * 0.6) {
    news('info', `Visitors say they would happily pay more. A fair ticket is now about ${fmt(fairTicket())}.`);
  }
  tourMorning();
  wingMorning();
  dealMorning();
  rollMarket(false);
  maybeEvent();
  showMorning();
  rivalMorning();
  checkProgress();
  saveGame();
  notify();
}

/** the daily round: wages, dirt, wear on the collection, repairs, research and the odd incident */
function upkeep(finished: number) {
  const s = S();
  const st = stats();
  // wages
  if (st.wagesPerDay > 0) { s.money -= st.wagesPerDay; s.today.wages += st.wagesPerDay; }
  // each room gets its share of the crowd, and dirt builds where more come through than are cleaned up after
  const visitors = s.ledger[s.ledger.length - 1]?.visitors ?? 0;
  let worst: string | null = null;
  const packed = (id: string) => s.show?.phase === 'open' && s.show.door === 'all' && s.show.rooms.includes(id);
  for (const id of Object.keys(st.rooms)) {
    const rs = s.rooms[id];
    const load = mess(visitors) * st.share[id] / Math.max(1, st.cleanCap[id]) * (packed(id) ? 1.5 : 1);
    rs.dirt = load <= 1 ? Math.max(0, rs.dirt - 0.2 * (1.2 - load)) : Math.min(1, rs.dirt + Math.min(0.25, (load - 1) * 0.12));
    if (rs.dirt > 0.4 && (!worst || rs.dirt > s.rooms[worst].dirt)) worst = id;
  }
  if (finished % 3 === 0) {
    if (worst) {
      const name = roomName(worst);
      news('bad', s.staffers.some(m => m.role === 'janitor') ? `The ${name} is getting dirty. Send a janitor there, or add bins.`
        : s.level >= ROLES.janitor.level ? `The ${name} is getting dirty. A janitor or a few bins would help.`
          : `The ${name} is getting dirty. A few bins would help.`);
    } else if (st.security < 0.6 && st.displayed >= 4 && s.level >= ROLES.guard.level) news('info', 'The galleries are thinly watched. Consider hiring a guard.');
  }
  // pieces on show wear slowly, faster in a dirty room
  const care = s.research.done.includes('conservation') ? 0.6 : 1;
  for (const p of s.pieces) {
    if (!p.placement || !isHome(p, s.day) || safeIn(s, p.placement.roomId)) continue;
    p.cond = Math.max(15, (p.cond ?? 100) - 0.3 * (1 + (s.rooms[p.placement.roomId]?.dirt ?? 0)) * care * (packed(p.placement.roomId) ? 2 : 1));
  }
  // restorers work on the worst pieces first
  let work = st.restoreRate;
  if (work > 0) {
    for (const p of [...s.pieces].sort((a, b) => (a.cond ?? 100) - (b.cond ?? 100))) {
      const c = p.cond ?? 100;
      if (work <= 0 || c >= 100) break;
      const fix = Math.min(work, 100 - c);
      p.cond = c + fix; work -= fix;
    }
  }
  // researchers
  if (st.researchRate > 0) addInsight(st.researchRate);
  staffDay(finished);

  // an under-watched room invites trouble
  const shown = s.pieces.filter(p => p.placement && isHome(p, s.day) && !p.returnDay && !safeIn(s, p.placement.roomId));
  if (finished >= 8 && shown.length >= 4 && !s.eventCard) {
    const risk = (p: OwnedPiece) => 1 - (st.rooms[p.placement!.roomId]?.security ?? 1);
    const total = shown.reduce((n, p) => n + risk(p), 0);
    const top = Math.max(...shown.map(p => artValue(art(p.artId))));
    // word gets round about a valuable collection, watched or not
    const lure = Math.min(1, Math.max(0, Math.log10(top / 20_000) / 3.5));
    if (rnd() < 0.008 + 0.03 * lure + 0.03 * total / shown.length) {
      const target = robberyTarget(shown, st);
      const card = target && attemptRobbery(target, st);
      if (card) pushCard(card);
    } else if (total > 0 && rnd() < 0.05 * total / shown.length) {
      let r = rnd() * total;
      const p = shown.find(x => (r -= risk(x)) <= 0) ?? shown[0];
      const a = art(p.artId), where = roomName(p.placement!.roomId);
      p.cond = Math.max(15, (p.cond ?? 100) - 35);
      pushCard({ icon: '🖍️', title: 'Vandalism', show: a.id,
        text: `Someone took a crayon to ${a.name} in the ${where} while nobody was watching. It needs restoring. A guard on that room would help.` });
      news('bad', `Vandalism in the ${where}: ${a.name}.`, false);
    }
  }
  // something bought at the back door comes to light
  const shady = s.pieces.find(p => (p.hot || p.fake) && s.day - p.acquiredDay >= 4);
  if (shady && !s.eventCard && rnd() < 0.1) {
    const a = art(shady.artId);
    const curator = working(s, 'curator')[0];
    s.pieces.splice(s.pieces.indexOf(shady), 1);
    s.loanRequests = s.loanRequests.filter(q => q.artId !== shady.artId);
    if (shady.hot) {
      pushCard({ icon: '🚔', title: 'A knock at the door', show: a.id, buzz: -15, money: -nice(artValue(a) * 0.1),
        text: `Two detectives have come about ${a.name}. It was stolen years ago, and they are taking it with them. There is a fine, and the Courier has the story by lunchtime.` });
    } else if (curator) {
      pushCard({ icon: '🔍', title: 'A forgery', show: a.id,
        text: `${curator.name} has been looking hard at ${a.name}. "The paint is younger than I am." It comes quietly off display before anyone else notices.` });
    } else {
      pushCard({ icon: '🔍', title: 'A forgery', show: a.id, buzz: -10,
        text: `A visiting professor spent a long time in front of ${a.name}, then asked to see you. It is a forgery. It comes off display, and people are talking.` });
    }
    news('bad', `${a.name} was not what it seemed.`, false);
    bumpLayout();
  }
  for (const m of s.staffers) m.at = undefined;
}

/* --- staff ------------------------------------------------------------ */
export const ROLE_IDS = Object.keys(ROLES) as Role[];
const pickSkill = () => { const r = rnd(); return r < 0.5 ? 1 : r < 0.85 ? 2 : 3; };
function makeStaffer(s: GameState, role: Role, skill = pickSkill()): Staffer {
  const used = new Set([...s.staffers, ...s.candidates].map(m => m.name));
  const names = STAFF_NAMES.filter(n => !used.has(n));
  return {
    id: s.nextUid++, role, name: pick(names.length ? names : STAFF_NAMES), skill,
    wage: Math.round(ROLES[role].wages[skill - 1] * (0.9 + rnd() * 0.2) / 5) * 5,
    rooms: [], morale: 70, trait: pick(STAFF_TRAITS),
  };
}
/** who is looking for work this week: two for each job the museum can offer */
export function rollCandidates(s: GameState = S()) {
  s.candidates = [];
  for (const role of ROLE_IDS) {
    if (s.level < ROLES[role].level) continue;
    s.candidates.push(makeStaffer(s, role, rnd() < 0.7 ? 1 : 2));
    s.candidates.push(makeStaffer(s, role));
  }
}
export const staffer = (id: number) => S().staffers.find(m => m.id === id);
/** what someone is looking after, in a few words */
export function staffPlace(m: Staffer): string {
  const s = S();
  if (m.at) return `Sent to the ${roomName(m.at)} today`;
  const def = ROLES[m.role];
  if (m.role === 'restorer' || m.role === 'researcher') return def.desk && working(s, m.role).includes(m) ? `At the ${DECOR_BY_ID[def.desk].name}` : 'Nowhere to work';
  const own = m.rooms.filter(id => s.rooms[id]);
  if (own.length) return own.map(id => roomName(id)).join(', ');
  return m.role === 'curator' ? 'The best rooms' : 'The whole museum';
}
/** what is stopping someone from doing their job, if anything */
export function staffTrouble(m: Staffer): string | null {
  const s = S(), def = ROLES[m.role];
  if (def.desk && !hasDesk(s, m)) return `Needs a ${DECOR_BY_ID[def.desk].name}`;
  if (m.morale < 40) return 'Unhappy';
  return null;
}
export function hireStaff(id: number): boolean {
  const s = S();
  const i = s.candidates.findIndex(m => m.id === id);
  if (i < 0) return false;
  const m = s.candidates[i], def = ROLES[m.role];
  if (s.level < def.level) { toast('info', `${def.plural} can be hired from level ${def.level}.`); return false; }
  s.candidates.splice(i, 1);
  m.hiredDay = s.day; m.morale = 75;
  s.staffers.push(m);
  bump('hired');
  if (def.desk && !hasDesk(s, m)) toast('info', `${m.name} needs a ${DECOR_BY_ID[def.desk].name} to work at, in a ${PURPOSES[DECOR_BY_ID[def.desk].rooms![0]].name.toLowerCase()}.`);
  else toast('good', `${m.name} joins the museum as a ${def.name.toLowerCase()}.`);
  bumpLayout();
  checkProgress();
  return true;
}
export function fireStaff(id: number) {
  const s = S();
  const i = s.staffers.findIndex(m => m.id === id);
  if (i < 0) return;
  const [m] = s.staffers.splice(i, 1);
  toast('info', `${m.name} has left the museum.`);
  bumpLayout();
}
/** add a room to someone's rounds, or take it off. With no rooms listed they cover the whole museum. */
export function toggleStaffRoom(id: number, roomId: string) {
  const s = S();
  const m = staffer(id);
  if (!m || !s.rooms[roomId]) return;
  const i = m.rooms.indexOf(roomId);
  if (i >= 0) m.rooms.splice(i, 1); else m.rooms.push(roomId);
  bumpLayout();
}
export function clearStaffRooms(id: number) {
  const m = staffer(id);
  if (!m) return;
  m.rooms = [];
  bumpLayout();
}
/** pick someone up and put them down in a room, for today */
export function sendStaff(id: number, roomId: string): boolean {
  const s = S();
  const m = staffer(id);
  if (!m || !s.rooms[roomId]) return false;
  const room = roomName(roomId);
  if (m.role === 'janitor') {
    if (m.sentDay === s.day && m.at !== roomId) { toast('info', `${m.name} has already done an extra round today.`); return false; }
    if (m.sentDay === s.day) return false;
    const rs = s.rooms[roomId];
    const was = rs.dirt;
    rs.dirt = Math.max(0, rs.dirt - (0.3 + 0.12 * m.skill));
    toast('good', was > 0.05 ? `${m.name} gives the ${room} a good clean.` : `${m.name} checks the ${room}: already spotless.`);
  } else if (m.role === 'guard') {
    toast('good', `${m.name} will keep an eye on the ${room} today.`);
  } else if (m.role === 'curator') {
    if (!m.rooms.includes(roomId)) m.rooms.push(roomId);
    toast('good', `${m.name} will look after the ${room}.`);
  } else {
    toast('info', `${ROLES[m.role].plural} work at their bench, wherever you put it.`);
    return false;
  }
  m.at = roomId; m.sentDay = s.day;
  bumpLayout();
  checkProgress();
  return true;
}
/** morale drifts towards what working here is like; the miserable eventually walk out */
function staffDay(finished: number) {
  const s = S();
  const st = stats();
  const n = s.staffers.length;
  if (!n) return;
  const ids = rentedIds(s);
  s.staffers.forEach((m, i) => {
    let target = i < st.staffSeats ? 84 + 10 * (st.service.staff ?? 0) : n <= SMALL_TEAM ? 72 : 35;
    if (ROLES[m.role].desk && !hasDesk(s, m)) target -= 25;
    if (m.role === 'janitor' && Math.max(0, ...beat(s, m, ids).map(id => s.rooms[id].dirt)) > 0.5) target -= 10;
    m.morale = Math.min(100, Math.max(0, m.morale + (target - m.morale) * 0.2));
  });
  if (n > SMALL_TEAM && st.staffSeats < n && finished % 4 === 0) {
    news('info', s.level >= PURPOSES.staff.level ? 'Your staff have nowhere to take a break. A staff room would lift their spirits.'
      : 'Your staff are stretched. They will want a staff room before long.');
  }
  const leaver = s.staffers.find(m => m.morale < 40 && rnd() < 0.12);
  if (leaver) {
    s.staffers.splice(s.staffers.indexOf(leaver), 1);
    pushCard({ icon: '🚪', title: `${leaver.name} has quit`,
      text: `"I am sorry, but I cannot go on like this." ${leaver.name} the ${ROLES[leaver.role].name.toLowerCase()} hands in their notice. ${st.staffSeats < n ? 'A staff room keeps a bigger team happy.' : 'Everyone needs somewhere to work.'}` });
    news('bad', `${leaver.name} has quit.`, false);
    bumpLayout();
  }
}

/* --- what Insight pays for ------------------------------------------------ */
/** everything it can find out: general projects, then a period setting for each tradition */
export const RESEARCH_ALL: ResearchDef[] = [
  ...ROOM_RESEARCH.map(r => ({ ...r, blurb: `New for your ${PURPOSES[r.room!].name.toLowerCase()}: ${DECOR.filter(d => d.research === r.id).map(d => d.name).join(', ')}.` })),
  ...RESEARCH,
  ...STYLE_IDS.map(id => ({
    id: 'set_' + id, name: DECOR_BY_ID['set_' + id].name, icon: STYLES[id].icon, cost: SETTING_RESEARCH_COST,
    blurb: `A new decoration for ${STYLES[id].name} rooms, worth far more there than anything in the catalogue.`,
  })),
];
function researchDef(id: string) { return RESEARCH_ALL.find(r => r.id === id); }
export const researched = (id: string) => S().research.done.includes(id);
/** why a project cannot be started yet, whoever is at the bench */
export function researchBlock(r: ResearchDef): string | null {
  if (r.room && S().level < PURPOSES[r.room].level) return `Level ${PURPOSES[r.room].level}`;
  if (r.after && !researched(r.after)) return `After ${researchDef(r.after)?.name}`;
  return null;
}
/** paid for in Insight, and done at once */
export function startResearch(id: string): boolean {
  const s = S(), r = s.research, def = researchDef(id);
  if (!def || r.done.includes(id) || researchBlock(def) || r.points < def.cost) return false;
  r.points -= def.cost; r.done.push(id);
  cheer({ icon: def.icon, title: def.name, text: def.room ? `New in the catalogue for your ${PURPOSES[def.room].name.toLowerCase()}` : def.id.startsWith('set_') ? 'Find it under Decorate, in a gallery' : def.blurb });
  news('good', `Found out: ${def.name}.`, false);
  bump('researched');
  bumpLayout();
  return true;
}

/* --- cards: one on screen at a time, the rest wait their turn -------------- */
export type Card = Omit<GameEventCard, 'id'>;
export function pushCard(c: Card) {
  const s = S();
  const card = { id: s.nextUid++, ...c };
  if (s.eventCard) s.cardQueue.push(card); else s.eventCard = card;
}

/** level-ups, goals and rank changes — safe to call any time */
export function checkProgress() {
  const s = S();
  if (!s.started) return;
  const st = stats();
  if (st.level > s.level) {
    const unlocks: string[] = [];
    for (let l = s.level + 1; l <= st.level; l++) unlocks.push(...(LEVEL_UNLOCKS[l] ?? []));
    const grown = crewAt(st.level) / crewAt(s.level);
    if (grown > 1) unlocks.push(`Every member of staff now leads a team of ${crewAt(st.level)}: wages ×${+grown.toFixed(1)}`);
    s.level = st.level;
    const name = LEVEL_NAMES[s.level - 1];
    news('good', `Level ${s.level}: ${name}!`, false);
    const story = s.mode === 'sandbox' ? STORY[s.level] : undefined;
    const needs = (LEVEL_REQS[s.level + 1] ?? []).map(q => q.text.toLowerCase());
    const next = s.level < LEVELS.length
      ? `Next: level ${s.level + 1} at ${LEVELS[s.level].toLocaleString('en-US')} prestige${needs.length ? ', and the museum will need ' + needs.join(' and ') : ''}.`
      : '';
    pushCard({ key: 'level', fanfare: 'level', icon: story?.icon ?? '🏛️', title: `LEVEL ${s.level}!`, sub: name, list: unlocks,
      text: (story ? story.text + '\n\n' : '') + 'Levels come from prestige: the pull of everything on show, lifted by word of mouth. ' + next });
    rollCandidates(s);
    bumpLayout();
  } else if (st.prestigeLevel > s.level && st.nextReqs.some(q => !q.met) && !s.counters['held' + (s.level + 1)]) {
    // the reputation is there, the building is not
    s.counters['held' + (s.level + 1)] = 1;
    pushCard({ key: 'held', icon: '🚧', title: `Almost level ${s.level + 1}`,
      text: `Your reputation has outgrown the museum. Before it can be called a ${LEVEL_NAMES[s.level]}, it needs:`,
      list: st.nextReqs.map(q => (q.met ? '✓ ' : '○ ') + q.text) });
  }
  const rank = playerRank(s, st.prestige);
  if (rank < s.bestRank) {
    if (s.bestRank <= RIVALS.length) news('good', `You climbed to #${rank} in the rankings!`);
    s.bestRank = rank;
  }
  const sc = scenarioOf(s);
  if (sc) {
    const star = currentStar(s);
    if (!star || !s.sc.seen) return;
    star.objectives.forEach((o, i) => {
      if (s.sc.done.includes(i)) return;
      const j = judge(o, s, st);
      if (!j.met) return;
      s.sc.done.push(i);
      news('good', `Objective complete: ${j.text}`, false);
      if (s.sc.done.length < star.objectives.length) cheer({ icon: '✅', title: 'Objective complete!', text: j.text });
    });
    if (s.sc.done.length >= star.objectives.length) {
      // a star is earned: pay the reward, close the chapter, open the next
      const r = star.reward;
      if (r.money) { s.money += r.money; s.today.other += r.money; }
      if (r.buzz) s.buzz = Math.min(100, s.buzz + r.buzz);
      s.sc.counters.gift = 0;
      if (r.piece) {
        const a = pickArt(r.piece.weights, { style: r.piece.style, plain: true }) ?? pickArt(r.piece.weights, { plain: true });
        if (a) { s.pieces.push({ artId: a.id, source: 'event', acquiredDay: s.day, placement: null }); s.sc.counters.gift = +a.id; }
      }
      s.sc.star++; s.sc.done = []; s.sc.starDays.push(s.day); s.sc.seen = false; s.speed = 0;
      writeProgress(sc.id, { stars: s.sc.star, days: [...s.sc.starDays] });
      news('good', `Star ${s.sc.star} earned at ${sc.name}: ${star.title}`, false);
      bumpLayout();
      saveGame();
    }
    return;
  }
  for (const g of GOALS) {
    if (s.goalsDone.includes(g.id)) continue;
    if (!g.done(s, st)) break;          // goals are completed in order
    s.goalsDone.push(g.id);
    s.money += g.reward;
    s.today.other += g.reward;
    news('good', `Goal complete: ${g.text} +${fmt(g.reward)}`, false);
    cheer({ icon: '🎯', title: 'Goal complete!', text: g.text, reward: '+' + fmt(g.reward) });
  }
}
/** the player has read the star card: the next chapter begins */
export function ackWin() { S().sc.seen = true; saveGame(); checkProgress(); notify(); }

/* --- shows: a brief, days to prepare, a week open, a review ------------- */
export const incomeADay = (s: GameState) => { const st = stats(); return Math.max(60, st.visitors / (showCrowd(s) * rivalPull(s)) * (s.ticket + st.donationPer + st.shopPer)); };
export function freshPool(): Brief[] {
  const s = S(), used = taken(), top = donorOdds(s.level).reduce((m, w, i) => (w > 0 ? i : m), 0);
  return makeBriefs(s, incomeADay(s), nice, ARTIFACTS.filter(a => !used.has(a.id) && rarityIndex(a) <= top));
}
function freshBriefs() { const s = S(); s.briefs = freshPool(); s.briefsDay = s.day; }
/** the doors close on another day of the show: it is marked as it hangs tonight */
function showEvening(day: LedgerDay) {
  const s = S(), w = s.show;
  if (w?.phase !== 'open') return;
  const v = judgeShow(s, w);
  w.evenings++;
  w.marks += Math.max(0, v.score - (w.door === 'all' ? CROWDED : 0));
  v.wants.forEach((q, i) => { w.kept[i] = (w.kept[i] ?? 0) + q.k; });
  w.hung += v.hang;
  if (rivalOpen(s)) { const r = s.rival!, x = (w.versus ??= { id: r.id, title: r.title, mark: r.mark, nights: 0, mine: 0 }); x.nights++; x.mine += Math.max(0, v.score - (w.door === 'all' ? CROWDED : 0)); }
  w.visitors += day.visitors; w.takings += day.tickets + day.donations + day.shop;
  if (w.evenings === 2 && v.stars < 3) news('info', `Overheard at “${w.brief.title}”: ${gripe(v)}`);
}
function showMorning() {
  const s = S(), w = s.show;
  if (w && s.day >= w.ends && w.phase !== 'prepare') {
    if (w.phase === 'open') { finishShow(w); return; }
    news('info', `“${w.brief.title}” has come down.`);
    s.show = null;
  }
  if (!s.show && !s.review && !s.briefs.length && s.level >= SHOW_LEVEL && s.day >= 3 && stats().displayed >= ROOM_NEEDS) {
    const first = !s.shows.length;
    freshBriefs();
    if (first) pushCard({ key: 'shows', icon: '🎭', title: 'Put on a show', sub: 'The Courier', text: '"Everybody has things on the wall. Put on something worth writing about, and I will write about it."',
      list: ['Pick one of three ideas', `Hang it: ${PREPARE_DAYS} days`, `Open for ${OPEN_DAYS} days, then read the review`] });
  }
}
function finishShow(w: Show) {
  const s = S(), v = judgeShow(s, w), n = Math.max(1, w.evenings), score = Math.round(w.marks / n), stars = starsAt(score), b = w.brief;
  const centres = Object.values(v.hangs).flatMap(centresOf);
  const star = centres.sort((x, y) => art(y).score - art(x).score)[0] ?? null;
  const money = Math.round(b.money * [0, 0.4, 0.7, 1][stars]), buzz = [-4, 6, 12, 20][stars];
  if (money) { s.money += money; s.today.other += money; }
  s.buzz = Math.min(100, Math.max(0, s.buzz + buzz));
  let guest: Review['guest'];
  if (w.door === 'private' && stars && s.donations.length < 3 && rnd() < 0.3 * stars) {
    const a = pickArt(donorOdds(Math.min(9, s.level + 1)));
    if (a) { guest = { donor: pick(DONOR_NAMES), artId: a.id }; s.donations.push({ id: s.nextUid++, donor: guest.donor, mood: pick(DONOR_MOODS).id, artId: a.id, expiresDay: s.day + 6 }); }
  }
  // three evenings side by side make it a contest
  const x = w.versus && w.versus.nights >= 3 ? w.versus : null, mine = x ? Math.round(x.mine / x.nights) : 0, won = !!x && mine >= x.mark;
  if (won) { bump('outdone'); s.buzz = Math.min(100, s.buzz + 5); }
  const favour = addFavour(FAVOUR.stars[stars] + (stars >= 2 ? (w.door === 'private' ? FAVOUR.guests : 0) + (w.gala ? FAVOUR.gala : 0) + (won ? FAVOUR.rival : 0) : 0));
  const insight = SHOW_INSIGHT[stars];
  addInsight(insight);
  const result: ShowResult = { key: b.key, icon: b.icon, title: b.title, day: s.day, stars, score, visitors: w.visitors, ...(b.key === 'own' ? { asked: b.wants.map(wantText) } : {}) };
  s.review = { ...result, who: b.who, takings: w.takings, wants: v.wants.map((q, i) => ({ text: q.text, k: w.kept[i] / n })), hang: w.hung / n, door: w.door,
    star, line: gripe(v), money, buzz, guest, favour, insight, ...(x ? { versus: { id: x.id, mark: x.mark, mine, won } } : {}), best: stars === 3 && !s.shows.some(q => q.key === b.key && q.stars === 3) };
  s.shows.push(result); if (s.shows.length > 60) s.shows.shift();
  rememberShow(b.key, score); dropLent();
  bump('shows'); s.counters.showStars = (s.counters.showStars ?? 0) + stars;
  // people have seen these now, and the centrepieces need a rest
  s.tired = centres;
  s.shownIds = [...new Set([...s.shownIds, ...Object.values(v.hangs).flatMap(h => Object.keys(h.each))])];
  s.speed = 0;
  news(stars ? 'good' : 'info', `The review of “${b.title}”: ${stars} of 3 stars.`, false);
  freshBriefs();
  bumpLayout();
}
/** each gallery hangs the way it did before the show */
function waysBack(w: Show) {
  const s = S();
  if (w.ways) for (const r of Object.values(s.rooms)) { const was = w.ways[r.id]; if (was && !(was === 'salon' && noRows(s, r.id))) r.way = was; else if (r.way) { delete r.way; for (const p of s.pieces) if (p.placement?.roomId === r.id && p.placement.row) p.placement = null; } }
}
/** the review has been read: keep the show up another week, send it on tour, or clear the way for the next */
export function ackReview(then: 'hold' | 'back' | 'leave' | typeof TOURS[number]['id']) {
  const s = S(), w = s.show;
  if (then !== 'hold' && then !== 'back' && then !== 'leave') { if (!w || !sendTour(then)) return; }
  s.review = null;
  if (w) { if (then === 'hold') { w.phase = 'held'; w.ends = s.day + OPEN_DAYS; } else { s.show = null; if (then !== 'leave') { waysBack(w); putBack(w.before); } } }
  saveGame(); bumpLayout(); checkProgress();
}
export function chooseBrief(i: number): boolean {
  const s = S(), b = s.briefs[i];
  if (!b || (s.show && s.show.phase !== 'held')) return false;
  if (galleries(s).length < b.rooms) { toast('info', `This one needs ${b.rooms} galleries.`); return false; }
  const dark = b.wants.some(q => q.type === 'dark') ? darkRoom(s) : null, along = b.wants.some(q => q.type === 'route') ? s.route.filter(id => s.rooms[id]?.purpose === 'exhibit') : [];
  const rooms = [...new Set([...(dark ? [dark] : []), ...along, ...likelyRooms(s, b.rooms + 1)])].slice(0, b.rooms);
  s.show = { brief: b, rooms, phase: 'prepare', opens: s.day + PREPARE_DAYS, ends: 0, door: 'usual', evenings: 0, marks: 0, kept: b.wants.map(() => 0), hung: 0, visitors: 0, takings: 0,
    ways: Object.fromEntries(Object.values(s.rooms).flatMap(r => (r.way ? [[r.id, r.way]] : []))),
    before: Object.fromEntries(s.pieces.flatMap(p => (p.placement ? [[p.artId, { ...p.placement }]] : []))) };
  s.briefs = [];
  // word gets round about what is missing, and someone has just the thing
  const short = missing(s, b)[0]?.[0] ?? 0;
  for (let n = 0; n < Math.min(MOST_FOUND, short); n++) {
    const hope = sought(s, b), a = hope && pickArt(donorOdds(s.level), { plain: true, ok: hope });
    if (!a) break;
    const donor = pick(DONOR_NAMES);
    s.donations.push({ id: s.nextUid++, donor, mood: pick(DONOR_MOODS).id, artId: a.id, expiresDay: s.day + PREPARE_DAYS, forShow: true });
    news('good', `${donor} heard about the show and may bring ${a.name}.`);
  }
  bumpLayout();
  return true;
}
/** everything in the rooms of the show goes to storage, to start from bare walls */
export function clearShowRooms(): number {
  const s = S(), w = s.show;
  if (w?.phase !== 'prepare') return 0;
  let n = 0;
  for (const p of s.pieces) if (p.placement && w.rooms.includes(p.placement.roomId)) { p.placement = null; n++; }
  dropOcc(); bumpLayout();
  return n;
}
/** is anything not where it was when the idea was picked? */
export function hasMoved(): boolean {
  const s = S(), was = s.show?.before ?? {};
  return s.pieces.some(p => was[p.artId] && JSON.stringify(p.placement) !== JSON.stringify(was[p.artId]) && isHome(p, s.day));
}
/** put it all back where it was when the idea was picked. What has come since stays up if it is not in the way. */
export function putBack(was: Record<string, Placement>) {
  const s = S(), back = s.pieces.filter(p => was[p.artId] && isHome(p, s.day)), rest = s.pieces.filter(p => !was[p.artId] && p.placement).map(p => [p, p.placement!] as const);
  for (const p of back) p.placement = null;
  for (const [p] of rest) p.placement = null;
  dropOcc();
  const spot = (pl: Placement): Spot => (pl.kind === 'wall' ? { type: 'wall', roomId: pl.roomId, x: pl.x, z: pl.z, side: pl.side!, span: pl.span ?? 1, row: pl.row } : { type: 'slot', roomId: pl.roomId, uid: pl.uid ?? -1, slot: pl.slot ?? 0 });
  for (const p of back) if (s.rooms[was[p.artId].roomId]) setPiece(p.artId, spot(was[p.artId]));
  for (const [p, pl] of rest) setPiece(p.artId, spot(pl));
}
/** use this room for the show, or stop using it */
export function setShowRoom(roomId: string) {
  const s = S(), w = s.show;
  if (w?.phase !== 'prepare' || s.rooms[roomId]?.purpose !== 'exhibit') return;
  if (w.rooms.includes(roomId)) { if (w.brief.rooms > 1) w.rooms = w.rooms.filter(id => id !== roomId); }
  else w.rooms = [...w.rooms.slice(w.rooms.length >= w.brief.rooms ? 1 : 0), roomId];
  bumpLayout();
}
export const POSTER_DAYS = OPEN_DAYS;
export type Launch = 'quiet' | 'posters' | 'gala';
/** what opening night costs: posters a day and a half's takings, a gala four days' */
export const launchCost = (how: Launch) => (how === 'quiet' ? 0 : Math.max(how === 'gala' ? 800 : 200, nice(incomeADay(S()) * (how === 'gala' ? 4 : 1.5))));
export function openShow(door: Show['door'], launch: Launch = 'quiet'): boolean {
  const s = S(), w = s.show;
  if (w?.phase !== 'prepare' || !judgeShow(s, w).ready) return false;
  if (launch !== 'quiet') { if (!spend(launchCost(launch))) return false; s.marketingDays = Math.max(s.marketingDays, POSTER_DAYS); }
  if (launch === 'gala') w.gala = true;
  const guest = w.lent ? owned(w.lent) : undefined;
  if (guest?.returnDay) guest.returnDay = s.day + OPEN_DAYS + 1;
  w.phase = 'open'; w.door = door; w.opens = s.day; w.ends = s.day + OPEN_DAYS;
  news('good', `“${w.brief.title}” is open.`, false);
  cheer({ icon: w.brief.icon, title: 'The doors are open!', text: `“${w.brief.title}” runs for ${OPEN_DAYS} days` });
  bumpLayout();
  return true;
}
/** two more days, once: people grumble */
export function delayShow(): boolean {
  const s = S(), w = s.show;
  if (w?.phase !== 'prepare' || w.late) return false;
  w.late = true; w.opens = s.day + 2; s.buzz = Math.max(0, s.buzz - 2);
  bumpLayout();
  return true;
}
export function callOffShow() {
  const s = S();
  if (s.show?.phase !== 'prepare') return;
  news('info', `“${s.show.brief.title}” was called off.`);
  dropLent();
  s.show = null; s.buzz = Math.max(0, s.buzz - 3);
  freshBriefs();
  bumpLayout();
}
/** other ideas, for the asking, every three days */
export const briefsIn = () => Math.max(0, S().briefsDay + 3 - S().day);
export function otherBriefs(): boolean {
  if (briefsIn() || S().show?.phase === 'prepare' || S().show?.phase === 'open') return false;
  freshBriefs(); scheduleSave(); notify();
  return true;
}
export function currentGoal() {
  const s = S();
  return GOALS.find(g => !s.goalsDone.includes(g.id)) ?? null;
}

/* --- the coach: one plain next step, when there is an obvious one -------- */
export interface Tip {
  icon: string; text: string;
  /** where tapping it should take the player */
  go: 'auction' | 'donor' | 'dig' | 'stands' | 'collection' | 'level' | 'room' | 'money' | 'staff' | 'desk' | 'build' | 'purpose' | 'furnish' | 'show' | 'learn' | 'wing';
  roomId?: string; staffId?: number; decorId?: string;
}
/** is there free wall or a free stand for any of these? */
const spotsSomewhere = (list: OwnedPiece[]) => list.slice(0, 12).some(p => building().sections.some(sec => suggested(sec.id, p.artId).length > 0));
let tipKey = '', tipNow: Tip | null = null;
export function coachTip(): Tip | null {
  const s = S();
  const key = `${getLayoutVersion()}:${s.day}:${s.ticket}:${s.level}:${s.pieces.length}:${s.sales.length}:${s.donations.length}:${s.expeditions.length}:${s.briefs.length}:${s.show?.phase ?? ''}:${s.techs.length}:${s.bring}:${learnable()?.id ?? ''}:${s.rival?.id ?? ''}`;
  if (key === tipKey) return tipNow;
  tipKey = key;
  return (tipNow = findTip());
}
function findTip(): Tip | null {
  const s = S();
  const st = stats();
  const stored = s.pieces.filter(p => !p.placement && isHome(p, s.day));
  const stuck = stored.find(p => needsStand(p.artId));
  if (stuck) {
    const a = art(stuck.artId);
    return { icon: '🧱', go: 'stands', text: `${a.name} needs a ${standFor(a).name.toLowerCase()} to stand on. Buy one first, then place the piece in it.` };
  }
  const blank = rentedIds(s).find(id => !s.rooms[id].purpose);
  if (blank) return { icon: '🚪', go: 'purpose', roomId: blank, text: `Decide what the ${roomName(blank)} is for, or build inside it first.` };
  const bare = rentedIds(s).find(id => st.rooms[id]?.missing.length);
  if (bare) {
    const need = st.rooms[bare].missing.map(q => q.text.toLowerCase());
    return { icon: PURPOSES[s.rooms[bare].purpose!].icon, go: 'furnish', roomId: bare, text: `The ${roomName(bare)} still needs: ${need.join(', ')}.` };
  }
  if (stored.length && spotsSomewhere(stored)) {
    return { icon: '📦', go: 'collection', text: stored.length === 1 ? `${art(stored[0].artId).name} is still in storage. Put it on show.` : `${stored.length} pieces are still in storage. Put them on show.` };
  }
  if (s.bring) return { icon: '🎒', go: 'learn', text: `Pick ${s.bring === 1 ? 'one more way' : 'two ways'} of hanging to bring with you, for nothing.` };
  if (s.rival && !rivalOpen(s) && !s.show && s.briefs.length) return { icon: '⚔️', go: 'show', text: `${rivalName(s.rival.id)} opens a show in ${s.rival.from - s.day} day${s.rival.from - s.day === 1 ? '' : 's'}. Answer with a better one.` };
  if (s.briefs.length && !s.show && !s.review) return { icon: '🎭', go: 'show', text: 'Three ideas for a show are waiting. Pick one.' };
  // new art waiting to be had, the kind that will not wait first
  const back = s.expeditions.find(e => e.returnDay <= s.day);
  if (back) return { icon: '⛏️', go: 'dig', text: `The ${SITE_BY_ID[back.siteId].name} team is in place. Dig for the relic.` };
  const donor = s.donations[0];
  if (donor) return { icon: '☕', go: 'donor', text: `${donor.donor} may give you ${art(donor.artId).name}. Ask them in for tea.` };
  const sale = openSale(s);
  if (sale && s.pieces.length < 6) return { icon: '🔨', go: 'auction', text: `${HOUSE_BY_ID[sale.houseId].name} is open. Bid for a new piece.` };
  const lesson = learnable();
  if (lesson) return { icon: lesson.icon, go: 'learn', text: `You have the Insight for a new way to hang: ${lesson.name}.` };
  if (building().sections.some(x => x.id === WING) && Object.keys(s.wing.halls).length < 9 && !siteBusy() && s.money > hallPrice(HALL_BY_ID.glass) * 1.3) {
    return Object.keys(s.wing.halls).length ? { icon: '🏗️', go: 'wing', text: 'There is money for another hall in your wing.' } : { icon: '🏗️', go: 'wing', text: 'The lawn beside the palace is yours to build on. Start a wing of your own.' };
  }
  const idle = s.staffers.find(m => ROLES[m.role].desk && !hasDesk(s, m));
  if (idle) {
    const desk = DECOR_BY_ID[ROLES[idle.role].desk!];
    return { icon: ROLES[idle.role].icon, go: 'desk', decorId: desk.id, text: `${idle.name} the ${ROLES[idle.role].name.toLowerCase()} has nowhere to work. They need a ${desk.name}, in a ${PURPOSES[desk.rooms![0]].name.toLowerCase()}.` };
  }
  // a room the next level asks for, once that level is in sight
  if (st.prestige >= 0.7 * (LEVELS[st.level] ?? Infinity)) {
    const want = st.nextReqs.find(q => !q.met && q.room);
    if (want?.room) {
      const def = PURPOSES[want.room];
      return { icon: def.icon, go: 'build', text: `Level ${st.level + 1} needs ${want.text.toLowerCase()}. Tap Build, pick ${def.name} and drag its size on the floor.` };
    }
  }
  if (st.prestigeLevel > st.level) {
    const miss = st.nextReqs.filter(q => !q.met).map(q => q.text.toLowerCase());
    if (miss.length) return { icon: '🚧', go: 'level', text: `Level ${st.level + 1} is waiting on: ${miss.join(', ')}.` };
  }
  if (s.level >= UNLOCK.themes) {
    for (const id of rentedIds(s)) {
      const rs = st.rooms[id];
      if (rs && rs.oneStyle && !s.rooms[id].theme && rs.units >= 3) {
        return { icon: STYLES[rs.oneStyle].icon, go: 'room', roomId: id,
          text: `Everything in the ${roomName(id)} is ${STYLES[rs.oneStyle].name}. Give the room that theme for +50%.` };
      }
    }
  }
  const exposed = rentedIds(s).filter(id => st.rooms[id] && st.rooms[id].security < 0.6 && st.rooms[id].value >= 100_000)
    .sort((a, b) => st.rooms[b].value - st.rooms[a].value)[0];
  if (exposed) {
    return { icon: '🛡', go: 'room', roomId: exposed,
      text: `The ${roomName(exposed)} holds ${fmt(st.rooms[exposed].value)} of art and is thinly watched. Give it a guard, cameras or an alarm.` };
  }
  const dirty = rentedIds(s).filter(id => s.rooms[id].dirt > 0.5).sort((a, b) => s.rooms[b].dirt - s.rooms[a].dirt)[0];
  if (dirty) {
    const j = s.staffers.find(m => m.role === 'janitor' && m.sentDay !== s.day);
    if (j) return { icon: '🧹', go: 'staff', staffId: j.id, roomId: dirty, text: `The ${roomName(dirty)} is dirty. Pick up ${j.name} and drop them there.` };
    if (!s.staffers.some(m => m.role === 'janitor') && s.level >= ROLES.janitor.level) {
      return { icon: '🧹', go: 'staff', text: `The ${roomName(dirty)} is dirty. Hire a janitor.` };
    }
  }
  if (s.day > 3 && st.displayed > 0 && !rulesOf(s)?.freeEntry && s.ticket < fairTicket() * 0.6) {
    return { icon: '🎟', go: 'money', text: `Tickets are ${fmt(s.ticket)}, but visitors would happily pay about ${fmt(fairTicket())}. You set the price.` };
  }
  if (sale) return { icon: '🔨', go: 'auction', text: `${HOUSE_BY_ID[sale.houseId].name} is open. Bid for a new piece.` };
  return null;
}
/** what donors tend to bring, by museum level (one weight for each rarity) */
export function donorOdds(level: number) {
  const lv = Math.min(level, 9);
  return [Math.max(0, 70 - lv * 14), 30, Math.max(0, lv * 9 - 10), Math.max(0, lv * 5 - 14), Math.max(0, lv * 2 - 10), 0];
}
/** the best sale open now that the museum can afford to walk into and bid at */
export function openSale(s = S()) {
  return [...s.sales].reverse().find(x => x.lots.some(id => !owned(id) && artValue(art(id)) * 0.45 + HOUSE_BY_ID[x.houseId].fee <= s.money));
}

/* ============================================================
   MARKET — sales, donors, loan requests
   ============================================================ */
function rollMarket(first: boolean) {
  const s = S();
  const level = s.level;
  // sales stay open on their day and the next
  s.sales = s.sales.filter(x => !x.done && x.day + 1 >= s.day);
  const rules = rulesOf(s);
  for (const h of HOUSES) {
    if (level < h.levelReq || rules?.noAuctions) continue;
    const due = first ? h.id === 'flea' : (s.day % h.every === 0);
    if (!due || s.sales.some(x => x.houseId === h.id)) continue;
    const lots: string[] = [];
    const sale = { id: s.nextUid++, houseId: h.id, day: s.day, lots, done: false };
    s.sales.push(sale);
    for (let i = 0; i < h.lots; i++) {
      const a = pickArt(h.weights);
      if (a) lots.push(a.id);
    }
    if (!lots.length) { s.sales.pop(); continue; }
    if (!first) news('info', `${h.name} is holding a sale today.`);
  }
  // donors
  s.donations = s.donations.filter(d => d.expiresDay >= s.day);
  if (!first && s.day >= 3 && s.donations.length < 2 && rnd() < 0.2 * (rules?.donorRate ?? 1) * (s.research.done.includes('provenance') ? 1.5 : 1)) {
    const lv = Math.min(level, 9);
    // donors offer pieces around your level
    const w = donorOdds(lv);
    const a = pickArt(w);
    if (a) {
      const donor = pick(DONOR_NAMES);
      s.donations.push({ id: s.nextUid++, donor, mood: pick(DONOR_MOODS).id, artId: a.id, expiresDay: s.day + 3 });
      news('info', `${donor} is thinking of donating a piece.`);
    }
  }
  // museums asking to borrow
  s.loanRequests = s.loanRequests.filter(d => d.expiresDay >= s.day);
  if (!first && level >= UNLOCK.loans && s.loanRequests.length < 2 && rnd() < 0.16) {
    const mine = s.pieces.filter(p => !p.returnDay && isHome(p, s.day)
      && !s.loanRequests.some(l => l.artId === p.artId));
    if (mine.length) {
      const p = pick(mine);
      const days = pick([5, 8, 12]);
      const fee = nice(loanFee(art(p.artId), days) * 1.6);
      const museum = pick(MUSEUM_BORROWERS);
      s.loanRequests.push({ id: s.nextUid++, museum, artId: p.artId, days, fee, expiresDay: s.day + 2 });
      news('info', `${museum} wants to borrow ${art(p.artId).name}.`);
    }
  }
}

/* --- events: things that happen, most of them with a decision to make ---- */
const dayIncome = () => { const st = stats(); return Math.max(80, st.visitors * st.fair); };
const shownPieces = () => { const s = S(); return s.pieces.filter(p => p.placement && isHome(p, s.day)); };
const cashOk = (n: number) => (S().money >= n ? undefined : 'Not enough money');
function dirtyAll(amount: number) {
  const s = S();
  for (const id of rentedIds(s)) s.rooms[id].dirt = Math.min(1, s.rooms[id].dirt + amount);
}
/** knock a piece on show about a bit; returns it, or null when nothing is up */
function damageOne(amount: number, roomId?: string): OwnedPiece | null {
  const pool = shownPieces().filter(p => !roomId || p.placement!.roomId === roomId);
  if (!pool.length) return null;
  const p = pick(pool);
  p.cond = Math.max(15, (p.cond ?? 100) - amount);
  return p;
}

/* --- robbery ------------------------------------------------------------ */
/** thieves go for what is worth most and watched least */
function robberyTarget(all: OwnedPiece[], st = stats()): OwnedPiece | null {
  const shown = all.filter(p => !p.placement || !safeIn(S(), p.placement.roomId));
  if (!shown.length) return null;
  const w = (p: OwnedPiece) => Math.pow(artValue(art(p.artId)), 0.35) * (0.15 + 1 - (st.rooms[p.placement!.roomId]?.security ?? 1));
  const total = shown.reduce((n, p) => n + w(p), 0);
  let r = rnd() * total;
  return shown.find(x => (r -= w(x)) <= 0) ?? shown[0];
}
const camerasIn = (roomId: string) => S().decor.filter(d => d.decorId === 'camera' && d.placement.roomId === roomId).length;
const alarmIn = (roomId: string) => S().decor.some(d => d.decorId === 'alarm' && d.placement.roomId === roomId);
const guardFor = (roomId: string) => { const s = S(); return s.staffers.find(m => m.role === 'guard' && beat(s, m, rentedIds(s)).includes(roomId)); };
/** someone tries for a piece tonight: the room's security decides whether they get away with it */
function attemptRobbery(p: OwnedPiece, st = stats(), edge = 0): Card {
  const a = art(p.artId), roomId = p.placement!.roomId, where = roomName(roomId);
  const sec = st.rooms[roomId]?.security ?? 1;
  if (rnd() >= Math.min(0.95, 1 - sec + edge)) {
    // foiled, and the card says by whom, so the player sees what their security bought
    const g = guardFor(roomId);
    const how = alarmIn(roomId) ? 'The alarm went off the moment a hand touched the frame, and they ran.'
      : g ? `${g.name} heard glass break and was there before they reached it.`
        : camerasIn(roomId) ? 'They saw the cameras, thought better of it, and left a crowbar behind.'
          : 'A passer-by saw torchlight and shouted. They ran.';
    news('good', `A break-in was foiled in the ${where}.`, false);
    return { icon: '🚨', title: 'Break-in foiled', show: a.id, buzz: 4,
      text: `Someone came for ${a.name} in the ${where} last night. ${how} Nothing is missing, and the Courier is calling you "the museum they could not rob".` };
  }
  return stealPiece(p);
}
/** take a piece off the wall and into the night, and ask what to do about it */
function stealPiece(p: OwnedPiece): Card {
  const s = S();
  const a = art(p.artId), roomId = p.placement?.roomId ?? '', where = roomId ? roomName(roomId) : 'museum';
  const value = artValue(a), ransom = nice(value * 0.12), reward = Math.max(200, nice(value * 0.03));
  s.pieces.splice(s.pieces.indexOf(p), 1);
  s.loanRequests = s.loanRequests.filter(q => q.artId !== p.artId);
  bump('robbed');
  news('bad', `${a.name} was stolen from the ${where}.`, false);
  bumpLayout();
  const cams = roomId ? camerasIn(roomId) : 0;
  const odds = Math.round(Math.min(0.85, 0.25 + 0.15 * Math.min(cams, 3) + (s.staffers.some(m => m.role === 'guard') ? 0.1 : 0)) * 100);
  const choices: NonNullable<Card['choices']> = [
    { id: 'police', label: 'Call the police', note: cams ? `Your cameras caught them: about ${odds}% they get it back` : `No cameras in that room: about ${odds}% they get it back` },
    { id: 'reward', label: `Police, and a reward: ${fmt(reward)}`, note: `Tongues loosen: about ${Math.min(92, odds + 25)}% it comes back`, disabled: cashOk(reward) },
    { id: 'ransom', label: `Pay the ransom: ${fmt(ransom)}`, note: 'Quiet and quick, but thieves are thieves, and insurers will not pay after', disabled: cashOk(ransom) },
  ];
  return { key: 'robbery', icon: '🕵️', title: 'Stolen in the night', sub: `${a.name} · worth ${fmt(value)}`, show: a.id,
    data: { artId: a.id, source: p.source, cond: Math.round(p.cond ?? 100), acquired: p.acquiredDay, odds, ransom, reward, bought: canSell(p) ? 1 : 0 },
    text: `A cut pane, an empty space in the ${where}, and ${a.name} is gone. By breakfast a note has come under the door: "${fmt(ransom)}, and you will have it back."`
      + (s.staffers.some(m => m.role === 'guard') ? '' : ' There was no guard in the building.')
      + (canSell(p) ? ' You bought it, so it is insured for about a third of its worth if it never comes back.' : ' It was a gift, held in trust, so nobody insured it.'),
    choices };
}
/** a stolen piece comes home, to storage, a little the worse for wear */
function returnStolen(e: GameEventCard) {
  const s = S();
  const id = String(e.data?.artId);
  if (owned(id)) return;
  s.pieces.push({ artId: id, source: String(e.data?.source ?? 'event') as PieceSource, acquiredDay: Number(e.data?.acquired ?? s.day),
    placement: null, cond: Math.max(15, Number(e.data?.cond ?? 100) - 10) });
  bumpLayout();
}

interface EventDef {
  w: number;
  make: () => Card | null;
  /** what a choice leads to: another card, or nothing */
  choose?: (choice: string, e: GameEventCard) => Card | null;
}

function dealerOffer(a: Artifact, truth: number, text: string, checked: boolean): Card {
  const price = nice(artValue(a) * 0.3);
  const curator = working(S(), 'curator')[0];
  const choices: NonNullable<Card['choices']> = [];
  if (!(checked && truth === 2)) {
    choices.push({ id: 'buy', label: `Buy it for ${fmt(price)}`, disabled: cashOk(price),
      note: checked ? (truth === 1 ? 'You know it is stolen' : 'A bargain') : 'No questions asked' });
  }
  if (!checked) choices.push({ id: 'check', label: 'Have your curator look at it first', disabled: curator ? undefined : 'You have no curator at a desk' });
  if (checked && truth > 0) choices.push({ id: 'police', label: 'Call the police' });
  choices.push({ id: 'pass', label: checked && truth === 2 ? 'Send him away' : 'Not today' });
  return { key: 'dealer', icon: '🕴️', title: a.name, sub: `${rarityOf(a).name} · worth about ${fmt(artValue(a))}`, show: a.id,
    data: { artId: a.id, truth, stage: checked ? 2 : 1 }, text, choices };
}

const EVENTS: Record<string, EventDef> = {
  /** the outcome of a theft: never rolled at random (weight 0), only reached from a break-in */
  robbery: {
    w: 0,
    make() {
      const s = S();
      const p = robberyTarget(s.pieces.filter(x => x.placement && isHome(x, s.day) && !x.returnDay));
      return p ? stealPiece(p) : null;
    },
    choose(choice, e) {
      const s = S();
      const a = art(String(e.data?.artId));
      const bought = Number(e.data?.bought) === 1;
      const payout = nice(artValue(a) * 0.35);
      if (choice === 'police' || choice === 'reward') {
        let odds = Number(e.data?.odds ?? 25);
        if (choice === 'reward') {
          const reward = Number(e.data?.reward ?? 0);
          if (s.money < reward) return null;
          s.money -= reward; s.today.other -= reward;
          odds = Math.min(92, odds + 25);
        }
        if (rnd() * 100 < odds) {
          returnStolen(e);
          return { icon: '🚔', title: 'Recovered!', show: a.id, buzz: 5, fanfare: 'goal',
            text: `Eleven days later the police find ${a.name} in a lock-up across town, wrapped in a blanket. It is back in your storage, a little scuffed, waiting to be hung again.` };
        }
        return bought
          ? { icon: '🚔', title: 'The trail goes cold', show: a.id, buzz: -4, money: payout,
            text: `The police are sorry. ${a.name} has left the country, they think. You bought it, so it was insured: a cheque for ${fmt(payout)} arrives, about a third of its worth. The space on the wall stays empty.` }
          : { icon: '🚔', title: 'The trail goes cold', show: a.id, buzz: -4,
            text: `The police are sorry. ${a.name} has left the country, they think. It was a gift, held in trust, so there is no insurance to claim.` };
      }
      if (choice === 'ransom') {
        const ransom = Number(e.data?.ransom ?? 0);
        if (s.money < ransom) return null;
        s.money -= ransom; s.today.other -= ransom;
        if (rnd() < 0.85) {
          returnStolen(e);
          return { icon: '📦', title: 'Left on the step', show: a.id,
            text: `You leave the money where the note said. Next morning a parcel is on the back step: ${a.name}, a little scuffed. It is in your storage. Nobody need ever know.` };
        }
        return { icon: '💸', title: 'Double-crossed', show: a.id, buzz: -3,
          text: `You leave the money where the note said. Nothing comes back. ${a.name} is gone, and so is ${fmt(ransom)}.` };
      }
      return null;
    },
  },
  /** a warning: someone is planning something */
  casing: {
    w: 3,
    make() {
      const s = S();
      const st = stats();
      const shown = s.pieces.filter(p => p.placement && isHome(p, s.day) && !p.returnDay && artValue(art(p.artId)) >= 4000);
      const p = robberyTarget(shown, st);
      if (!p || s.level < 2) return null;
      const a = art(p.artId), roomId = p.placement!.roomId, where = roomName(roomId);
      const g = s.staffers.find(m => m.role === 'guard');
      const night = Math.max(250, nice(artValue(a) * 0.004));
      return { key: 'casing', icon: '🧥', title: 'Somebody is watching', show: a.id, data: { artId: a.id, night },
        text: `${g ? g.name : 'The woman from the café opposite'} has noticed the same man three days running in the ${where}. He does not look at the art. He looks at the windows, the door, and ${a.name}.`,
        choices: [
          { id: 'guard', label: g ? `Have ${g.name} stay the night` : 'Post a guard overnight', disabled: g ? undefined : 'You have no guard' },
          { id: 'hire', label: `Hire night security for a week: ${fmt(night)}`, disabled: cashOk(night) },
          { id: 'store', label: 'Take it off display for now', note: 'Visitors will miss it' },
          { id: 'ignore', label: 'It is probably nothing' },
        ] };
    },
    choose(choice, e) {
      const s = S();
      const id = String(e.data?.artId), a = art(id), p = owned(id);
      if (!p) return null;
      const where = p.placement ? roomName(p.placement.roomId) : 'museum';
      if (choice === 'guard') {
        const g = s.staffers.find(m => m.role === 'guard');
        if (g && p.placement) g.at = p.placement.roomId;
        bumpLayout();
        return { icon: '🚨', title: 'Caught in the act', show: id, buzz: 6,
          text: `At two in the morning a window lifts in the ${where}. ${g?.name ?? 'Your guard'} is sitting in the dark with a torch and a flask of tea. "Evening," ${g ? 'they say' : 'says the guard'}. The police take it from there, and the Courier loves it.` };
      }
      if (choice === 'hire') {
        const night = Number(e.data?.night ?? 0);
        if (s.money < night) return null;
        s.money -= night; s.today.other -= night;
        return { icon: '🔦', title: 'A quiet week', show: id,
          text: `Two large men in a van sit outside all week. Nothing happens, which is what you paid for. The man in the ${where} does not come back.` };
      }
      if (choice === 'store') {
        storePiece(id);
        s.buzz = Math.max(0, s.buzz - 2);
        return { icon: '📦', title: 'Safe in the back', show: id,
          text: `${a.name} goes into storage, and a few visitors ask where it went. Put it back when you are ready: a guard or a camera on the ${where} would make that safer.` };
      }
      // looked the other way: whether it ends badly is down to how well the room is watched
      if (!p.placement || rnd() < 0.3) return { icon: '🧥', title: 'Nothing happened', text: 'The man never came back. Perhaps he just liked the windows.' };
      return attemptRobbery(p, stats(), 0.25);
    },
  },
  dealer: {
    w: 3,
    make() {
      const lv = Math.min(S().level, 9);
      const a = pickArt([0, Math.max(0, 40 - lv * 8), 40, 10 + lv * 6, Math.max(0, lv * 3 - 6), 0]);
      if (!a) return null;
      const r = rnd();
      return { key: 'dealer', icon: '🕴️', title: 'A man at the back door', data: { artId: a.id, truth: r < 0.35 ? 0 : r < 0.75 ? 1 : 2, stage: 0 },
        text: 'A thin man in a borrowed coat asks for a word in private. "I will be straight with you," he says. "I got out of prison on Tuesday. But I have something you will want to see."',
        choices: [{ id: 'hear', label: 'Hear him out' }, { id: 'refuse', label: 'Show him the door' }] };
    },
    choose(choice, e) {
      const s = S();
      const a = art(String(e.data?.artId)), truth = Number(e.data?.truth), stage = Number(e.data?.stage);
      const price = nice(artValue(a) * 0.3);
      if (choice === 'hear') {
        return dealerOffer(a, truth, `From under the coat he unwraps ${a.name}. "Worth ${fmt(artValue(a))} in any saleroom. Yours for ${fmt(price)}. Cash, and no questions."`, false);
      }
      if (choice === 'check') {
        const who = working(s, 'curator')[0]?.name ?? 'Your curator';
        const said = truth === 0 ? `${who} goes over it with a lens, then reads his papers twice. "It is right, and it is his to sell: an aunt left it to him. At that price it is a gift."`
          : truth === 1 ? `${who} goes over it with a lens. "It is genuine," comes the whisper, "and it was stolen from a private house years ago. It is on every register going."`
            : `${who} goes over it with a lens and sighs. "The paint is younger than I am. A good forgery, but a forgery."`;
        return dealerOffer(a, truth, said, true);
      }
      if (choice === 'buy') {
        if (!spend(price)) return null;
        bump('shady');
        acquire(a.id, 'event', truth === 1 ? { hot: true } : truth === 2 ? { fake: true } : {});
        return { icon: '🤝', title: 'A quiet deal', show: a.id,
          text: stage === 2 && truth === 0 ? 'He counts the notes twice, shakes your hand and leaves by the front door, for once.'
            : 'He counts the notes twice and is gone through the back gate. The piece is in your storage.' };
      }
      if (choice === 'police') {
        return truth === 1
          ? { icon: '🚔', title: 'The right thing', buzz: 8, money: nice(artValue(a) * 0.05),
            text: 'The police collect the man and the piece. The owners send a reward, and the Courier runs a kind paragraph about honest museums.' }
          : { icon: '🚔', title: 'The right thing', buzz: 5, text: 'The police have wanted a word with him about forgeries for some time. The Courier runs a kind paragraph.' };
      }
      return null;
    },
  },
  buyer: {
    w: 3,
    make() {
      const s = S();
      const mine = s.pieces.filter(p => !p.returnDay && isHome(p, s.day) && canSell(p));
      if (mine.length < 2) return null;
      const a = art(pick(mine).artId);
      const offer = nice(artValue(a) * (1.1 + rnd() * 0.25));
      return { key: 'buyer', icon: '🎩', title: 'An offer', show: a.id, data: { artId: a.id, offer, stage: 0 },
        text: `${pick(DONOR_NAMES)} has stood in front of ${a.name} for an hour. "It is the image of one my grandmother had. I will give you ${fmt(offer)} for it." It is worth about ${fmt(artValue(a))}.`,
        choices: [{ id: 'sell', label: `Sell for ${fmt(offer)}` }, { id: 'haggle', label: 'Ask for more', note: 'They may walk away' }, { id: 'keep', label: 'It is not for sale' }] };
    },
    choose(choice, e) {
      const s = S();
      const id = String(e.data?.artId), offer = Number(e.data?.offer);
      const a = art(id), p = owned(id);
      if (!p) return null;
      if (choice === 'sell') {
        s.pieces.splice(s.pieces.indexOf(p), 1);
        s.loanRequests = s.loanRequests.filter(q => q.artId !== id);
        bumpLayout();
        return { icon: '💰', title: 'Sold', money: offer, text: `${a.name} leaves in the back of a very long car.` };
      }
      if (choice === 'haggle') {
        if (rnd() < 0.55) {
          const more = nice(offer * 1.3);
          return { key: 'buyer', icon: '🎩', title: 'A better offer', show: id, data: { artId: id, offer: more, stage: 1 },
            text: `A long silence. "Very well. ${fmt(more)}, and not a penny more."`,
            choices: [{ id: 'sell', label: `Sell for ${fmt(more)}` }, { id: 'keep', label: 'Keep it after all' }] };
        }
        return { icon: '🎩', title: 'No sale', text: 'The purse snaps shut. "Then I shall bid you good day."' };
      }
      return null;
    },
  },
  walkin: {
    w: 3,
    make() {
      const lv = Math.min(S().level, 9);
      const a = pickArt([60, 35, lv * 3, 0, 0, 0]);
      if (!a) return null;
      const half = nice(artValue(a) * 0.5);
      return { key: 'walkin', icon: '👵', title: 'A carrier bag', show: a.id, data: { artId: a.id, half },
        text: `An old lady puts a carrier bag on the front desk. "It was my late husband's. The children do not want it. Would the museum have it?" Inside is ${a.name}.`,
        choices: [{ id: 'accept', label: 'Accept with thanks' },
          { id: 'pay', label: `Insist on paying her ${fmt(half)}`, note: 'The town will hear of it', disabled: cashOk(half) },
          { id: 'decline', label: 'Decline politely' }] };
    },
    choose(choice, e) {
      const id = String(e.data?.artId);
      if (choice === 'accept') return { icon: '👵', title: 'A gift', artId: id, text: 'She pats your hand and goes home lighter by one carrier bag.' };
      if (choice === 'pay') {
        if (!spend(Number(e.data?.half))) return null;
        return { icon: '👵', title: 'A fair price', artId: id, buzz: 6, text: 'She tells everyone at the bus stop, and they tell everyone else.' };
      }
      return null;
    },
  },
  film: {
    w: 2,
    make() {
      if (shownPieces().length < 3) return null;
      const m = nice(dayIncome() * 2.5);
      return { key: 'film', icon: '🎬', title: 'Film crew', data: { m },
        text: `A film crew wants the museum for a night shoot: a chase through the galleries. They will pay ${fmt(m)}.`,
        choices: [{ id: 'yes', label: `Let them film (${fmt(m)})`, note: 'Crews are clumsy' }, { id: 'no', label: 'Not in my museum' }] };
    },
    choose(choice, e) {
      if (choice !== 'yes') return null;
      const m = Number(e.data?.m);
      dirtyAll(0.2);
      const hit = rnd() < 0.3 ? damageOne(30) : null;
      return hit
        ? { icon: '🎬', title: 'Cut!', money: m, show: hit.artId, text: `The cheque is good, but a camera dolly caught ${art(hit.artId).name}. It will need restoring, and the floors need a clean.` }
        : { icon: '🎬', title: 'That is a wrap', money: m, text: 'They were gone by dawn, leaving a cheque, some gaffer tape and floors in need of a clean.' };
    },
  },
  pipe: {
    w: 2,
    make() {
      const s = S();
      const rooms = rentedIds(s);
      const roomId = pick(rooms);
      const cost = nice(dayIncome() * 1.5);
      return { key: 'pipe', icon: '🚿', title: 'Burst pipe', data: { roomId, cost },
        text: `A pipe has burst above the ${roomName(roomId)}, and water is coming through the ceiling.`,
        choices: [{ id: 'plumber', label: `Emergency plumber (${fmt(cost)})`, disabled: cashOk(cost) },
          { id: 'bucket', label: 'A bucket and a mop', note: 'Free, but risky' }] };
    },
    choose(choice, e) {
      const s = S();
      const roomId = String(e.data?.roomId);
      if (choice === 'plumber') return { icon: '🔧', title: 'Fixed', money: -Number(e.data?.cost), text: 'The plumber was not cheap, but nothing was harmed.' };
      if (rnd() < 0.5) return { icon: '🪣', title: 'It held', text: 'Three buckets, one mop and a long night. By morning it had stopped.' };
      if (s.rooms[roomId]) s.rooms[roomId].dirt = Math.min(1, s.rooms[roomId].dirt + 0.4);
      const hit = damageOne(35, roomId);
      bumpLayout();
      return hit
        ? { icon: '💧', title: 'Water damage', show: hit.artId, text: `The ceiling gave way in the night. ${art(hit.artId).name} was soaked and needs restoring, and the room is a mess.` }
        : { icon: '💧', title: 'A flood', text: 'The ceiling gave way in the night. Nothing on show was hurt, but the room is a mess.' };
    },
  },
  school: {
    w: 2,
    make() {
      if (shownPieces().length < 3) return null;
      const m = nice(dayIncome() * 1.2);
      return { key: 'school', icon: '🚌', title: 'School trip', data: { m },
        text: 'Three coachloads of children are at the door, with one very tired teacher. Loud, sticky, and keen.',
        choices: [{ id: 'paid', label: `Welcome them (${fmt(m)})` }, { id: 'free', label: 'Let them in free', note: 'Parents will talk' }, { id: 'no', label: 'Not today' }] };
    },
    choose(choice, e) {
      if (choice === 'no') return null;
      dirtyAll(0.15);
      return choice === 'paid'
        ? { icon: '🚌', title: 'Sticky fingers', money: Number(e.data?.m), text: 'Paid in advance, gone by three, and the floors will need a going-over.' }
        : { icon: '🚌', title: 'The best day ever', buzz: 10, text: '"The best day ever," said forty children to forty families. The floors will need a going-over.' };
    },
  },
  influencer: {
    w: 2,
    make() {
      if (shownPieces().length < 4) return null;
      const m = nice(dayIncome() * 0.6);
      return { key: 'influencer', icon: '🤳', title: 'A private tour', data: { m },
        text: 'Someone with two phones and a ring light would like the galleries to themselves for an hour before opening.',
        choices: [{ id: 'yes', label: 'Of course', note: 'Good publicity, with luck' }, { id: 'charge', label: `Charge them ${fmt(m)}` }, { id: 'no', label: 'We open at ten' }] };
    },
    choose(choice, e) {
      if (choice === 'charge') return { icon: '🤳', title: 'Paid in full', money: Number(e.data?.m), buzz: 4, text: 'A short video, a small fee, a few new faces at the door.' };
      if (choice !== 'yes') return null;
      const hit = rnd() < 0.2 ? damageOne(25) : null;
      return hit
        ? { icon: '🤳', title: 'Viral, for the wrong reason', buzz: 12, show: hit.artId, text: `Walking backwards while filming, they met ${art(hit.artId).name}. The clip has a million views. The piece needs restoring.` }
        : { icon: '📱', title: 'Gone viral', buzz: 14, text: 'The video is everywhere, and so, suddenly, is your museum.' };
    },
  },
  wedding: {
    w: 2,
    make() {
      if (S().level < 2) return null;
      const m = nice(dayIncome() * 3);
      return { key: 'wedding', icon: '💒', title: 'A wedding', data: { m },
        text: `A couple who met in front of one of your pieces want to hold their reception here on Saturday night. They offer ${fmt(m)}.`,
        choices: [{ id: 'yes', label: `Host it (${fmt(m)})`, note: 'Confetti gets everywhere' }, { id: 'no', label: 'Send your best wishes' }] };
    },
    choose(choice, e) {
      if (choice !== 'yes') return null;
      dirtyAll(0.3);
      return { icon: '💒', title: 'A lovely evening', money: Number(e.data?.m), buzz: 3, text: 'Speeches, dancing and one aunt asleep on a bench. Every room needs a thorough clean.' };
    },
  },
  raise: {
    w: 2,
    make() {
      const s = S();
      const pool = s.staffers.filter(m => s.day - (m.hiredDay ?? 0) >= 6);
      if (!pool.length) return null;
      const m = pick(pool);
      const wage = Math.round(m.wage * 1.15 / 5) * 5;
      return { key: 'raise', icon: ROLES[m.role].icon, title: `${m.name} asks for a raise`, data: { id: m.id, wage },
        text: `"I have been here a while now, and I think I have earned it." ${m.name} the ${ROLES[m.role].name.toLowerCase()} would like ${fmt(wage * crewAt(s.level))} a day instead of ${fmt(payOf(s, m))}${crewAt(s.level) > 1 ? ', for the whole team' : ''}.`,
        choices: [{ id: 'yes', label: `Agree to ${fmt(wage * crewAt(s.level))} a day` }, { id: 'no', label: 'Not this year', note: 'They will not be pleased' }] };
    },
    choose(choice, e) {
      const m = staffer(Number(e.data?.id));
      if (!m) return null;
      if (choice === 'yes') { m.wage = Number(e.data?.wage); m.morale = Math.min(100, m.morale + 25); toast('good', `${m.name} is delighted.`); }
      else { m.morale = Math.max(0, m.morale - 20); toast('info', `${m.name} takes it badly.`); }
      return null;
    },
  },
  cat: {
    w: 1,
    make() {
      const s = S();
      if (s.counters.cat) return null;
      return { key: 'cat', icon: '🐈', title: 'A visitor who will not leave',
        text: 'A grey cat has moved into the gallery and sleeps on the warmest bench. The visitors have named it Chairman.',
        choices: [{ id: 'keep', label: 'Chairman stays' }, { id: 'shoo', label: 'Shoo it out' }] };
    },
    choose(choice) {
      const s = S();
      s.counters.cat = 1;
      if (choice !== 'keep') return null;
      for (const m of s.staffers) m.morale = Math.min(100, m.morale + 8);
      return { icon: '🐈', title: 'Chairman', buzz: 5, text: 'The museum has a cat. Children ask for it by name, and the staff are fonder of the place.' };
    },
  },
  critic: {
    w: 2,
    make() {
      return stats().satisfaction >= 0.45
        ? { icon: '📰', title: 'Glowing review', text: 'The critic loved your rooms. Word is spreading.', buzz: 15 }
        : { icon: '📰', title: 'Sniffy review', text: '"Too little to see, and nowhere to sit while not seeing it," wrote the critic.', buzz: -12 };
    },
  },
  inspector: {
    w: 1.5,
    make() {
      const st = stats();
      if (st.dirt > 0.35) return { icon: '📋', title: 'The council inspector', money: -nice(dayIncome() * 1.2), buzz: -6,
        text: 'The inspector ran a finger along a display case, looked at it, and wrote for a long time. There is a fine.' };
      if (st.dirt < 0.1 && S().day > 12) return { icon: '📋', title: 'The council inspector', buzz: 6,
        text: '"Spotless," said the inspector, and seemed almost disappointed. A certificate arrives for the wall.' };
      return null;
    },
  },
  bequest: {
    w: 1.5,
    make() {
      const lv = Math.min(S().level, 9);
      const a = pickArt([Math.max(0, 60 - lv * 12), 40, lv * 8, Math.max(0, lv * 4 - 8), Math.max(0, lv * 2 - 10), 0]);
      return a ? { icon: '🎁', title: 'A surprise bequest', text: `A late admirer left ${a.name} to the museum in their will.`, artId: a.id } : null;
    },
  },
  gift: {
    w: 1,
    make() {
      return { icon: '💌', title: 'Anonymous gift', text: 'An envelope of cash arrived with a note: "Keep going."', money: nice(dayIncome() * 1.8) };
    },
  },
};

function maybeEvent() {
  const s = S();
  if (s.day < 5 || s.day - s.lastEventDay < 4 || s.eventCard || rnd() > 0.25) return;
  const keys = Object.keys(EVENTS).filter(k => EVENTS[k].w > 0 && s.counters.lastEvent !== hashKey(k));
  for (let tries = 0; tries < 6; tries++) {
    const total = keys.reduce((n, k) => n + EVENTS[k].w, 0);
    let r = rnd() * total;
    const k = keys.find(x => (r -= EVENTS[x].w) <= 0) ?? keys[0];
    const card = EVENTS[k].make();
    if (!card) { keys.splice(keys.indexOf(k), 1); continue; }
    s.lastEventDay = s.day;
    s.counters.lastEvent = hashKey(k);
    pushCard(card);
    news('info', card.title, false);
    return;
  }
}
const hashKey = (k: string) => Object.keys(EVENTS).indexOf(k) + 1;
/** development and tests: raise a named event now */
export function forceEvent(key: string): boolean {
  const card = EVENTS[key]?.make();
  if (!card) return false;
  pushCard(card);
  notify();
  return true;
}

/** answer the card on screen */
export function chooseEvent(choice: string) {
  const s = S();
  const e = s.eventCard;
  const c = e?.choices?.find(x => x.id === choice);
  if (!e || !c || c.disabled) return;
  s.eventCard = null;
  const next = EVENTS[e.key ?? '']?.choose?.(choice, e) ?? null;
  if (next) {
    // the outcome takes the stage before anything else that is waiting
    const card = { id: s.nextUid++, ...next };
    if (s.eventCard) s.cardQueue.unshift(s.eventCard);
    s.eventCard = card;
  } else if (!s.eventCard) s.eventCard = s.cardQueue.shift() ?? null;
  checkProgress();
  scheduleSave();
  notify();
}
export function dismissEvent() {
  const s = S();
  const e = s.eventCard;
  if (!e || e.choices?.length) return;
  if (e.money) { s.money += e.money; s.today.other += e.money; }
  if (e.buzz) s.buzz = Math.max(0, Math.min(100, s.buzz + e.buzz));
  s.eventCard = s.cardQueue.shift() ?? null;
  if (e.artId) { acquire(e.artId, 'event'); return; }
  checkProgress();
  scheduleSave();
  notify();
}

/* ============================================================
   COLLECTION
   ============================================================ */
export function owned(artId: string): OwnedPiece | undefined {
  return S().pieces.find(p => p.artId === artId);
}
export function acquire(artId: string, source: PieceSource, extra: Partial<OwnedPiece> = {}) {
  const s = S();
  if (owned(artId)) return;
  s.pieces.push({ artId, source, acquiredDay: s.day, placement: null, ...extra });
  bumpLayout();
  checkProgress();
}
export function spend(amount: number, bucket: 'other' | 'rent' = 'other'): boolean {
  const s = S();
  if (s.money < amount) { toast('bad', 'Not enough money.'); return false; }
  s.money -= amount;
  if (bucket === 'rent') s.today.rent += amount; else s.today.other -= amount;
  scheduleSave();
  return true;
}
export function earn(amount: number, bucket: 'other' | 'loans' = 'other') {
  const s = S();
  s.money += amount;
  s.today[bucket] += amount;
  scheduleSave();
}
export const bump = (k: string) => { const c = S().counters; c[k] = (c[k] ?? 0) + 1; };

export function sellPiece(artId: string) {
  const s = S();
  const p = owned(artId);
  if (!p || p.returnDay || !isHome(p, s.day)) return;
  s.pieces.splice(s.pieces.indexOf(p), 1);
  s.loanRequests = s.loanRequests.filter(r => r.artId !== artId);
  if (canSell(p)) {
    const v = nice(artValue(art(artId)) * SELL_RATE);
    earn(v);
    fx.sound?.('coin');
    toast('info', `Sold ${art(artId).name} for ${fmt(v)}.`);
  } else {
    // a gift or a find is held in trust: it can go to a good home, but not to the saleroom
    s.buzz = Math.min(100, s.buzz + 1);
    toast('info', `${art(artId).name} goes to a school that will treasure it.`);
  }
  bumpLayout();
}

/* --- placement ------------------------------------------------------
   Furniture covers a footprint of tiles; paintings cover a run of wall
   edges; every other piece stands in a slot of a display stand.        */
export interface Occupancy { floor: Set<string>; wall: Set<string>; }
let occCache: { v: number; map: Record<string, Occupancy> } | null = null;

export function occupancy(roomId: string): Occupancy {
  const v = getLayoutVersion();
  if (!occCache || occCache.v !== v) {
    const map: Record<string, Occupancy> = {};
    const s = S();
    const of = (roomId: string) => map[roomId] ?? (map[roomId] = { floor: new Set(), wall: new Set() });
    for (const p of s.pieces) {
      const pl = p.placement;
      if (pl?.kind === 'wall') for (const e of spanEdges(pl.x, pl.z, pl.side!, pl.span)) of(pl.roomId).wall.add(wkey(e.x, e.z, pl.side!) + (pl.row ? UPPER : ''));
    }
    for (const d of s.decor) {
      const def = DECOR_BY_ID[d.decorId], pl = d.placement;
      if (!def) continue;
      if (pl.kind === 'wall') for (const e of spanEdges(pl.x, pl.z, pl.side!)) for (const r of rowsOf(true)) of(pl.roomId).wall.add(wkey(e.x, e.z, pl.side!) + r);
      else for (const t of footprint(def, pl.x, pl.z, pl.rot)) of(pl.roomId).floor.add(tkey(t.x, t.z));
    }
    occCache = { v, map };
  }
  return occCache.map[roomId] ?? { floor: new Set(), wall: new Set() };
}
const dropOcc = () => { occCache = null; };

/** a place something can go, as offered to the player */
export type Spot =
  | { type: 'floor'; roomId: string; x: number; z: number; rot: number; w: number; d: number }
  | { type: 'wall'; roomId: string; x: number; z: number; side: Side; span: number; row?: 1 }
  | { type: 'slot'; roomId: string; uid: number; slot: number };

/** is this the right kind of room for it? Things from before rooms had uses may still stand among the art. */
const suits = (roomId: string, def: DecorDef, old = false) => fitsRoom(def, S().rooms[roomId]?.purpose ?? null, old);
function floorFits(roomId: string, def: DecorDef, x: number, z: number, rot: number, old = false): boolean {
  if (!S().rooms[roomId] || !suits(roomId, def, old)) return false;
  const geo = roomGeo(roomId), occ = occupancy(roomId);
  return footprint(def, x, z, rot).every(t => {
    const k = tkey(t.x, t.z);
    return geo.tileSet.has(k) && !occ.floor.has(k) && !geo.doorFront.has(k);
  });
}
function wallFits(roomId: string, x: number, z: number, side: Side, span: number, rows: string[]): boolean {
  if (!S().rooms[roomId]) return false;
  const occ = occupancy(roomId);
  return spanEdges(x, z, side, span).every(e => {
    const w = wallAt(roomId, e.x, e.z, side);
    return w && !w.door && !rows.some(r => occ.wall.has(wkey(e.x, e.z, side) + r));
  });
}
/** why furniture cannot stand with its corner there, or null when it can */
function floorProblem(section: SectionDef, def: DecorDef, x: number, z: number, rot: number, old = false): { roomId: string | null; why: string | null } {
  const s = S(), tiles = footprint(def, x, z, rot), ids = tiles.map(t => roomAt(section, t.x, t.z)), roomId = ids.find(Boolean) ?? null;
  if (!roomId) return { roomId, why: 'That floor is not yours' };
  if (ids.some(id => id !== roomId)) return { roomId, why: 'A wall is in the way' };
  if (!suits(roomId, def, old)) return { roomId, why: `It does not belong in ${s.rooms[roomId].purpose ? 'the ' + roomName(roomId) : 'a room with no use yet'}` };
  const geo = roomGeo(roomId), occ = occupancy(roomId);
  if (tiles.some(t => occ.floor.has(tkey(t.x, t.z)))) return { roomId, why: 'Something stands there' };
  if (tiles.some(t => geo.doorFront.has(tkey(t.x, t.z)))) return { roomId, why: 'Keep the doorway clear' };
  return { roomId, why: null };
}
/** the same for something `span` metres wide on a wall; pictures (no `def`) hang in galleries only */
function wallProblem(roomId: string, x: number, z: number, side: Side, span: number, def: DecorDef | null, old = false, row?: 1): string | null {
  const s = S(), room = s.rooms[roomId];
  if (!room) return 'That wall is not yours';
  if (def ? !suits(roomId, def, old) : room.purpose !== 'exhibit') return def ? `It does not belong in the ${roomName(roomId)}` : 'Art hangs in galleries';
  const occ = occupancy(roomId), edges = spanEdges(x, z, side, span), walls = edges.map(e => wallAt(roomId, e.x, e.z, side));
  if (walls.some(w => !w)) return 'The wall ends there';
  if (walls.some(w => w!.door)) return 'A doorway is there';
  if (!def && hallOf(s, roomId) === 'glass') return 'Under glass, a picture would fade';
  if (row && room.way !== 'salon') return 'Only a salon hang has a second row';
  if (edges.some(e => rowsOf(!!def, row).some(r => occ.wall.has(wkey(e.x, e.z, side) + r)))) return 'Something hangs there';
  return null;
}
/** Look at a place for something held in the hand, whether or not it fits there. */
export function tryFloor(section: SectionDef, def: DecorDef, x: number, z: number, rot: number, uid?: number) {
  return lifted({ uid }, old => floorProblem(section, def, x, z, rot, old));
}
export function tryWall(roomId: string, x: number, z: number, side: Side, span: number, def: DecorDef | null, up: Lifted = {}, row?: 1): string | null {
  return lifted(up, old => wallProblem(roomId, x, z, side, span, def, old, row));
}
interface Lifted { uid?: number; artId?: string }
/** do something as if this furniture or this piece had been picked up */
function lifted<T>(up: Lifted, f: (old?: boolean) => T): T {
  const s = S(), i = up.uid == null ? -1 : s.decor.findIndex(x => x.uid === up.uid), p = up.artId ? owned(up.artId) : undefined;
  if (i < 0 && !p?.placement) return f();
  const held = i >= 0 ? s.decor.splice(i, 1)[0] : null, was = p?.placement ?? null;
  if (p) p.placement = null;
  dropOcc();
  try { return f(held?.old); } finally { if (held) s.decor.splice(i, 0, held); if (p) p.placement = was; dropOcc(); }
}
/** the middle of a piece of furniture's footprint */
export function footCenter(def: DecorDef, pl: Placement): { x: number; z: number } {
  const [w, d] = dims(def, pl.rot);
  return { x: pl.x + w / 2, z: pl.z + d / 2 };
}
/** floor positions furniture can take. `ignoreUid` leaves out a piece being moved, so it may overlap itself. */
export function floorSpots(sectionId: string, def: DecorDef, rot = 0, ignoreUid?: number): Spot[] {
  return lifted({ uid: ignoreUid }, old => floorSpotsRaw(sectionId, def, rot, old));
}
function floorSpotsRaw(sectionId: string, def: DecorDef, rot: number, old = false): Spot[] {
  const out: Spot[] = [];
  const [w, d] = dims(def, rot);
  for (const id of roomsIn(sectionId)) {
    if (!suits(id, def, old)) continue;
    for (const t of roomGeo(id).tiles) {
      if (floorFits(id, def, t.x, t.z, rot, old)) out.push({ type: 'floor', roomId: id, x: t.x, z: t.z, rot, w, d });
    }
  }
  return out;
}
/** free wall: for a picture (no `def`: galleries only), or for something that hangs in the rooms it suits */
export function wallSpots(sectionId: string, span = 1, def?: DecorDef, up: Lifted = {}): Spot[] {
  return lifted(up, old => wallSpotsRaw(sectionId, span, def, old));
}
function wallSpotsRaw(sectionId: string, span: number, def?: DecorDef, old = false): Spot[] {
  const out: Spot[] = [];
  for (const id of roomsIn(sectionId)) {
    if (def ? !suits(id, def, old) : S().rooms[id].purpose !== 'exhibit' || hallOf(S(), id) === 'glass') continue;
    for (const w of roomGeo(id).walls) {
      if (w.door) continue;
      for (const row of def || S().rooms[id].way !== 'salon' ? [undefined] : [undefined, 1 as const])
        if (wallFits(id, w.x, w.z, w.side, span, rowsOf(!!def, row))) out.push({ type: 'wall', roomId: id, x: w.x, z: w.z, side: w.side, span, ...(row ? { row } : {}) });
    }
  }
  return out;
}
/** who is standing in which slot of a display stand */
export function standContents(uid: number): (OwnedPiece | null)[] {
  const s = S();
  const d = s.decor.find(x => x.uid === uid);
  const n = d ? DECOR_BY_ID[d.decorId]?.slots ?? 0 : 0;
  const out: (OwnedPiece | null)[] = Array.from({ length: n }, () => null);
  for (const p of s.pieces) if (p.placement?.kind === 'slot' && p.placement.uid === uid && p.placement.slot! < n) out[p.placement.slot!] = p;
  return out;
}
export function slotSpots(sectionId: string, size: 'small' | 'large'): Spot[] {
  const s = S();
  const inSection = new Set(roomsIn(sectionId));
  const out: Spot[] = [];
  for (const d of s.decor) {
    const def = DECOR_BY_ID[d.decorId];
    if (!def?.slots || def.holds !== size || !inSection.has(d.placement.roomId)) continue;
    standContents(d.uid).forEach((p, i) => { if (!p) out.push({ type: 'slot', roomId: d.placement.roomId, uid: d.uid, slot: i }); });
  }
  return out;
}
/** the plain stand a piece of this size stands in */
export const standFor = (a: Artifact): DecorDef => DECOR_BY_ID[floorSize(a) === 'large' ? 'plinth' : 'pedestal'];

/** everywhere a piece could go in a section: wall runs for paintings, free slots in display stands for the rest */
export function spotsForArt(sectionId: string, artId: string): Spot[] {
  const a = art(artId);
  return placementKind(a) === 'wall' ? wallSpots(sectionId, wallSpan(a)) : slotSpots(sectionId, floorSize(a));
}
/** does this piece need a display stand that the museum does not have free anywhere? */
export function needsStand(artId: string): boolean {
  const a = art(artId);
  if (placementKind(a) === 'wall') return false;
  return !building().sections.some(sec => slotSpots(sec.id, floorSize(a)).length > 0);
}

/** put a piece on a spot: a run of wall, or a free place in a display stand */
export function placePiece(artId: string, spot: Spot): boolean {
  if (!setPiece(artId, spot)) return false;
  learnFrom(spot.roomId);
  bumpLayout();
  checkProgress();
  return true;
}
function setPiece(artId: string, spot: Spot): boolean {
  const s = S();
  const p = owned(artId);
  if (!p || !isHome(p, s.day)) return false;
  const a = art(artId);
  const prev = p.placement;
  p.placement = null; dropOcc();
  let ok = false;
  if (spot.type === 'wall' && placementKind(a) === 'wall') {
    const span = wallSpan(a);
    const room = s.rooms[spot.roomId], row = spot.row && room?.way === 'salon' ? 1 : undefined;
    if (room?.purpose === 'exhibit' && hallOf(s, spot.roomId) !== 'glass' && (!spot.row || row) && wallFits(spot.roomId, spot.x, spot.z, spot.side, span, rowsOf(false, row))) {
      p.placement = { roomId: spot.roomId, kind: 'wall', x: spot.x, z: spot.z, side: spot.side, span, ...(row ? { row } : {}) };
      ok = true;
    }
  } else if (spot.type === 'slot' && placementKind(a) === 'slot') {
    const d = s.decor.find(x => x.uid === spot.uid);
    const def = d && DECOR_BY_ID[d.decorId];
    if (d && def?.holds === floorSize(a) && spot.slot < (def.slots ?? 0) && !standContents(spot.uid)[spot.slot]) {
      p.placement = { roomId: d.placement.roomId, kind: 'slot', x: d.placement.x, z: d.placement.z, uid: d.uid, slot: spot.slot };
      ok = true;
    }
  }
  if (!ok) p.placement = prev;
  dropOcc();
  return ok;
}
/** two pieces of the same size change places; if one comes from storage, the other goes there */
export function swapPieces(artId: string, other: string): boolean {
  const p = owned(artId), q = owned(other);
  if (!p || !q?.placement || !isHome(p, S().day) || !canSwap(artId, other)) return false;
  [p.placement, q.placement] = [q.placement, p.placement];
  dropOcc();
  for (const pl of [p.placement, q.placement]) if (pl) learnFrom(pl.roomId);
  bumpLayout(); checkProgress();
  return true;
}
/** is one exactly as wide, or as big, as the other? */
export function canSwap(artId: string, other: string): boolean {
  const a = art(artId), b = art(other);
  return artId !== other && placementKind(a) === placementKind(b) && (placementKind(a) === 'wall' ? wallSpan(a) === wallSpan(b) : floorSize(a) === floorSize(b));
}
export function storePiece(artId: string) {
  const p = owned(artId);
  if (!p) return;
  p.placement = null;
  bumpLayout();
}

/** put stored pieces up wherever they fit. With `buy`, plain stands are bought as needed (for tests and bots). */
/** a darkened room has its one piece: nothing is hung there unasked */
const suggested = (sectionId: string, artId: string) => spotsForArt(sectionId, artId).filter(q => S().rooms[q.roomId]?.way !== 'dark');
export function autoPlace(sectionId: string, buy = false): number {
  const s = S();
  let n = 0;
  const stored = s.pieces.filter(p => !p.placement && isHome(p, s.day))
    .sort((a, b) => art(b.artId).score - art(a.artId).score);
  for (const p of stored) {
    const a = art(p.artId);
    let spots = suggested(sectionId, p.artId);
    const stand = standFor(a);
    if (!spots.length && buy && placementKind(a) === 'slot' && s.money >= stand.cost * 2) {
      // keep rooms walkable: stands go against a wall, and never past a quarter of the floor
      const where = floorSpots(sectionId, stand, 0).filter(sp => {
        if (sp.type !== 'floor') return false;
        const g = roomGeo(sp.roomId);
        return occupancy(sp.roomId).floor.size + sp.w * sp.d * 4 <= g.area
          && g.walls.some(w => !w.door && w.x >= sp.x && w.x < sp.x + sp.w && w.z >= sp.z && w.z < sp.z + sp.d);
      });
      if (where.length && buyDecor(stand.id, where[Math.floor(rnd() * Math.min(where.length, 8))])) spots = suggested(sectionId, p.artId);
    }
    if (!spots.length) continue;
    if (placePiece(p.artId, spots[Math.floor(rnd() * Math.min(spots.length, 8))])) n++;
  }
  return n;
}

/* --- furniture ---------------------------------------------------------- */
export function buyDecor(decorId: string, spot: Spot): boolean {
  const s = S();
  const def = DECOR_BY_ID[decorId];
  if (!def || def.retired || s.level < def.levelReq) return false;
  if (def.research && !s.research.done.includes(def.research)) return false;
  let pl: Placement;
  if (spot.type === 'floor' && def.kind === 'floor' && floorFits(spot.roomId, def, spot.x, spot.z, spot.rot)) {
    pl = { roomId: spot.roomId, kind: 'floor', x: spot.x, z: spot.z, rot: spot.rot };
  } else if (spot.type === 'wall' && def.kind === 'wall' && suits(spot.roomId, def) && wallFits(spot.roomId, spot.x, spot.z, spot.side, 1, rowsOf(true))) {
    pl = { roomId: spot.roomId, kind: 'wall', x: spot.x, z: spot.z, side: spot.side };
  } else return false;
  if (!spend(def.cost)) return false;
  s.decor.push({ uid: s.nextUid++, decorId, placement: pl });
  bump('decorBought');
  bumpLayout();
  checkProgress();
  return true;
}
/** move furniture; anything standing in it comes along */
export function moveDecor(uid: number, spot: Spot): boolean {
  const s = S();
  const i = s.decor.findIndex(x => x.uid === uid);
  if (i < 0) return false;
  const d = s.decor[i], def = DECOR_BY_ID[d.decorId];
  s.decor.splice(i, 1); dropOcc();
  let ok = false;
  if (spot.type === 'floor' && def.kind === 'floor' && floorFits(spot.roomId, def, spot.x, spot.z, spot.rot, d.old)) {
    d.placement = { roomId: spot.roomId, kind: 'floor', x: spot.x, z: spot.z, rot: spot.rot };
    ok = true;
  } else if (spot.type === 'wall' && def.kind === 'wall' && suits(spot.roomId, def, d.old) && wallFits(spot.roomId, spot.x, spot.z, spot.side, 1, rowsOf(true))) {
    d.placement = { roomId: spot.roomId, kind: 'wall', x: spot.x, z: spot.z, side: spot.side };
    ok = true;
  }
  s.decor.splice(i, 0, d); dropOcc();
  if (ok) {
    for (const p of s.pieces) if (p.placement?.kind === 'slot' && p.placement.uid === uid) {
      p.placement.roomId = d.placement.roomId; p.placement.x = d.placement.x; p.placement.z = d.placement.z;
    }
    bumpLayout(); checkProgress();
  }
  return ok;
}
export function sellDecor(uid: number) {
  const s = S();
  const i = s.decor.findIndex(x => x.uid === uid);
  if (i < 0) return;
  const def = DECOR_BY_ID[s.decor[i].decorId];
  for (const p of s.pieces) if (p.placement?.kind === 'slot' && p.placement.uid === uid) p.placement = null;
  s.decor.splice(i, 1);
  if (def) {
    earn(Math.round(def.cost / 2));
    fx.sound?.('coin');
    toast('info', `Sold the ${def.name} for ${fmt(Math.round(def.cost / 2))}.`);
  }
  bumpLayout();
}
/** turn furniture a quarter turn where it stands, if there is room */
export function rotateDecor(uid: number): boolean {
  const s = S();
  const d = s.decor.find(x => x.uid === uid);
  if (!d || d.placement.kind !== 'floor') return false;
  const pl = d.placement, rot = ((pl.rot ?? 0) + 1) % 4;
  if (moveDecor(uid, { type: 'floor', roomId: pl.roomId, x: pl.x, z: pl.z, rot, w: 0, d: 0 })) return true;
  toast('info', 'No room to turn it here.');
  return false;
}

/* ============================================================
   ROOMS & BUILDINGS
   ============================================================ */
export function setTheme(roomId: string, theme: StyleId | null): boolean {
  const s = S();
  const rs = s.rooms[roomId];
  if (!rs || rs.theme === theme) return false;
  if (theme) {
    if (rs.purpose !== 'exhibit') { toast('info', 'Only a gallery can have a theme.'); return false; }
    if (s.level < UNLOCK.themes) { toast('bad', `Themed rooms unlock at level ${UNLOCK.themes}.`); return false; }
    if (!spend(themeCost(roomId))) return false;
    toast('good', `${roomName(roomId)} is now the ${STYLES[theme].name} room.`);
  }
  rs.theme = theme;
  bump('themes');
  bumpLayout();
  checkProgress();
  return true;
}
export function setFinish(roomId: string, what: 'floor' | 'wall', id: string): boolean {
  const s = S();
  const rs = s.rooms[roomId];
  const def = (what === 'floor' ? FLOOR_BY_ID : WALL_BY_ID)[id];
  if (what === 'wall' && hallOf(s, roomId) === 'glass') return false;          // its walls are windows
  if (!rs || !def || rs[what] === id || s.level < def.levelReq) return false;
  if (!spend(Math.round(def.costPerTile * roomGeo(roomId).area))) return false;
  rs[what] = id;
  bumpLayout();
  checkProgress();
  return true;
}
export function setLighting(roomId: string, lv: number): boolean {
  const s = S();
  const rs = s.rooms[roomId];
  const def = LIGHTING[lv];
  if (!rs || !def || rs.lighting === lv || s.level < def.levelReq) return false;
  if (lv > rs.lighting && !spend(Math.round(def.costPerTile * roomGeo(roomId).area))) return false;
  rs.lighting = lv;
  bumpLayout();
  checkProgress();
  return true;
}

export function moveCost(buildingId: string): number {
  const b = BUILDING_BY_ID[buildingId];
  return b.deposit + allLots(b)[0].rent;
}
export function moveBuilding(buildingId: string): boolean {
  const s = S();
  const b = BUILDING_BY_ID[buildingId];
  if (!b || b.id === s.buildingId) return false;
  if (s.mode === 'scenario') { toast('info', 'This scenario is played in one building.'); return false; }
  if (s.level < b.levelReq) { toast('bad', `Needs museum level ${b.levelReq}.`); return false; }
  if (!spend(moveCost(buildingId), 'rent')) return false;
  let refund = 0;
  for (const d of s.decor) refund += Math.round((DECOR_BY_ID[d.decorId]?.cost ?? 0) / 2);
  s.decor = [];
  if (s.show) { dropLent(); s.show = null; news('info', 'The show came down with the move.', false); }
  s.route = []; if (s.tour) s.tour.was = {};
  earn(refund);
  for (const p of s.pieces) p.placement = null;
  moveIn(s, buildingId);
  if (building().sections.some(x => x.id === WING)) reopenWing(s);
  for (const m of s.staffers) { m.rooms = []; m.at = undefined; }
  bump('moves');
  news('good', `Welcome to ${b.name}! Your pieces are in storage, ready to hang.`);
  bumpLayout();
  checkProgress();
  saveGame();
  return true;
}
export const nextBuildings = () => BUILDINGS;

/** the price that earns the most without annoying anyone */
export function fairTicket(): number {
  const f = stats().fair * 1.1;
  return Math.max(1, f > 40 ? Math.round(f / 5) * 5 : Math.round(f));
}
export function setTicket(v: number) {
  const s = S();
  if (rulesOf(s)?.freeEntry) { toast('info', 'Entry here is free by agreement with the council.'); return; }
  s.ticket = Math.max(0, Math.round(v));
  s.autoTicket = false;
  scheduleSave();
  notify();
}
export function setAutoTicket(on: boolean) {
  const s = S();
  if (rulesOf(s)?.freeEntry) return;
  s.autoTicket = on;
  if (on) s.ticket = fairTicket();
  notify();
}

/* ============================================================
   LOANS OUT
   ============================================================ */
export function loanOut(artId: string, days: number, fee?: number, to?: string): boolean {
  const s = S();
  const p = owned(artId);
  if (!p || p.returnDay || !isHome(p, s.day)) return false;
  if (s.level < UNLOCK.loans) { toast('bad', `Renting out pieces unlocks at level ${UNLOCK.loans}.`); return false; }
  const a = art(artId);
  const f = fee ?? loanFee(a, days);
  p.placement = null;
  s.loanRequests = s.loanRequests.filter(r => r.artId !== artId);
  p.awayUntil = s.day + days;
  p.awayTo = to ?? pick(MUSEUM_BORROWERS);
  earn(f, 'loans');
  bump('loansOut');
  toast('good', `${a.name} is off to ${p.awayTo} for ${days} days. +${fmt(f)}`);
  bumpLayout();
  checkProgress();
  return true;
}
export function acceptLoanRequest(id: number) {
  const s = S();
  const r = s.loanRequests.find(x => x.id === id);
  if (!r) return;
  if (!loanOut(r.artId, r.days, r.fee, r.museum)) toast('info', 'That piece is no longer available to lend.');
  declineLoanRequest(id);
}
export function declineLoanRequest(id: number) {
  const s = S();
  s.loanRequests = s.loanRequests.filter(x => x.id !== id);
  notify();
}

/* ============================================================
   AUCTIONS / DONORS / EXPEDITIONS — bookkeeping around the minigames
   ============================================================ */
export function winLot(artId: string, price: number): boolean {
  if (owned(artId)) return false;
  if (!spend(price)) return false;
  for (const sale of S().sales) sale.lots = sale.lots.filter(id => id !== artId);
  bump('auctionsWon');
  acquire(artId, 'auction');
  return true;
}
export function closeSale(saleId: number) {
  const s = S();
  const sale = s.sales.find(x => x.id === saleId);
  if (sale) sale.done = true;
  s.sales = s.sales.filter(x => !x.done);
  notify();
}
export function resolveDonation(offerId: number, result: 'permanent' | 'temporary' | 'fail') {
  const s = S();
  const o = s.donations.find(x => x.id === offerId);
  if (!o) return;
  s.donations = s.donations.filter(x => x.id !== offerId);
  if (result === 'permanent') { bump('donors'); acquire(o.artId, 'donation'); }
  else if (result === 'temporary') {
    bump('donors');
    acquire(o.artId, 'loan', { returnDay: s.day + 20, lender: o.donor });
  }
  notify();
}

export function startExpedition(siteId: string, tier: number): boolean {
  const s = S();
  const t = DIG_TIERS[tier];
  if (!t || s.level < t.levelReq) return false;
  if (s.expeditions.length >= 2) { toast('bad', 'Two teams are already in the field.'); return false; }
  if (!spend(t.cost)) return false;
  s.expeditions.push({ id: s.nextUid++, siteId, tier, returnDay: s.day + t.days });
  toast('info', `Team sent to the ${SITE_BY_ID[siteId].name}. Back in ${t.days} days.`);
  notify();
  return true;
}
/** the relic waiting at a dig site (decided when the dig begins) */
export function digRelic(expId: number): Artifact | null {
  const e = S().expeditions.find(x => x.id === expId);
  if (!e) return null;
  const site = SITE_BY_ID[e.siteId];
  const w = DIG_TIERS[e.tier].weights;
  return pickArt(w, { style: site.style, noPaintings: true }) ?? pickArt(w, { noPaintings: true });
}
export function finishExpedition(expId: number, relicId: string | null, cash: number) {
  const s = S();
  s.expeditions = s.expeditions.filter(x => x.id !== expId);
  if (cash > 0) earn(cash);
  if (relicId) { bump('relics'); acquire(relicId, 'dig'); }
  notify();
}
export const digCashValue = (tier: number) => nice(DIG_TIERS[tier].cost * (0.12 + rnd() * 0.12));

/* ============================================================
   MISC
   ============================================================ */
export function fmt(n: number): string {
  const neg = n < 0; n = Math.abs(n);
  let out: string;
  if (n >= 1e9) out = (n / 1e9).toFixed(2) + 'B';
  else if (n >= 1e7) out = (n / 1e6).toFixed(1) + 'M';
  else if (n >= 1e6) out = (n / 1e6).toFixed(2) + 'M';
  else if (n >= 1e5) out = Math.round(n / 1e3) + 'k';
  else out = Math.floor(n).toLocaleString('en-US');
  return (neg ? '-$' : '$') + out;
}
export const rivalNow = (id: string) => rivalPrestige(id, S().day);
export { randInt, pick };
export { DX, DZ };
