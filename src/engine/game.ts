/* ============================================================
   GAME — the clock, the daily rollover and every player action.
   ============================================================ */
import type {
  Artifact, GameState, OwnedPiece, Placement, PieceSource, RoomState, Side, StyleId, LedgerDay, DecorDef,
} from '../data/types';
import { ARTIFACTS } from '../data/artifacts';
import { BUILDINGS, BUILDING_BY_ID } from '../data/buildings';
import { DECOR_BY_ID, FLOOR_BY_ID, WALL_BY_ID, LIGHTING } from '../data/decor';
import { ARTIFACT_BY_ID } from '../data/artifacts';
import { RARITY_BANDS, rarityIndex, placementKind, STYLES, wallSpan, floorSize } from '../data/styles';
import {
  HOUSES, DONOR_NAMES, DONOR_MOODS, MUSEUM_BORROWERS, DIG_TIERS, SITE_BY_ID, LEVEL_NAMES,
  LEVEL_UNLOCKS, UNLOCK, RIVALS, STORY, OPENING,
} from '../data/world';
import {
  S, setState, notify, bumpLayout, toast, saveGame, getLayoutVersion, fx, readSave, backupSave, scheduleSave, writeProgress,
} from './store';
import type { Mode } from './store';
import { SCENARIO_BY_ID } from '../data/scenarios';
import { scenarioOf, judge, currentStar, rulesOf, makeRequest } from './scenario';
import {
  art, artValue, museumStats, isHome, SELL_RATE, loanFee, themeCost, marketingCost, rivalPrestige,
  playerRank, nice, STAFF_LEVEL, RESTORE_PER_DAY,
} from './econ';
import { roomGeo, allRooms, tkey, wkey, roomInfo, DX, DZ } from './layout';
import { GOALS } from './goals';

export const DAY_SECONDS = 30;
export const START_MONEY = 2500;
/** bumped whenever room shapes or the placement model change, so old saves are re-housed */
export const LAYOUT_REV = 2;
const rnd = Math.random;
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)];
const randInt = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));

export const stats = () => museumStats(S(), getLayoutVersion());
export const building = () => BUILDING_BY_ID[S().buildingId];

/* ============================================================
   NEW GAME
   ============================================================ */
function freshRooms(buildingId: string): Record<string, RoomState> {
  const b = BUILDING_BY_ID[buildingId];
  const out: Record<string, RoomState> = {};
  allRooms(b).forEach((r, i) => {
    out[r.id] = { id: r.id, rented: i === 0, theme: null, floor: 'concrete', wall: 'plaster', lighting: 0 };
  });
  return out;
}
const emptyDay = (day: number): LedgerDay =>
  ({ day, visitors: 0, tickets: 0, donations: 0, shop: 0, loans: 0, rent: 0, wages: 0, other: 0 });

function blankState(name: string): GameState {
  return {
    version: 1,
    museumName: name.trim() || 'My Museum',
    started: false,
    money: START_MONEY,
    day: 1, clock: 0, speed: 0,
    buildingId: 'shop',
    rooms: freshRooms('shop'),
    pieces: [],
    decor: [{ uid: 1, decorId: 'donation_box', placement: { roomId: 'shop-front', kind: 'floor', x: 5, z: 10, rot: 0 } }],
    nextUid: 2,
    ticket: 3,
    autoTicket: true,
    buzz: 30,
    marketingDays: 0,
    rentStrikes: 0,
    gameOver: false,
    sales: [], donations: [], loanRequests: [], expeditions: [],
    eventCard: null,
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
    request: null,
    nextRequestDay: 5,
    staff: { janitors: 0, guards: 0, restorers: 0 },
    dirt: 0,
    layoutRev: LAYOUT_REV,
  };
}

/** start a new museum. The old save is only replaced once the starters are chosen. */
export function newGame(name: string) {
  setState(blankState(name));
}

/** start a campaign scenario: a fixed building, a starting collection and a brief */
export function newScenario(id: string) {
  const sc = SCENARIO_BY_ID[id];
  if (!sc) return;
  const s = blankState(sc.name);
  s.mode = 'scenario';
  s.scenarioId = id;
  s.money = sc.money;
  s.level = sc.level;
  s.buildingId = sc.buildingId;
  s.rooms = freshRooms(sc.buildingId);
  if (sc.rules?.freeEntry) { s.ticket = 0; s.autoTicket = false; }
  // the donation box goes by the front door of whatever building this is
  const first = allRooms(BUILDING_BY_ID[sc.buildingId])[0];
  const geo = roomGeo(first.id);
  const spot = geo.tiles.find(t => !geo.doorFront.has(tkey(t.x, t.z)) && geo.walls.some(w => w.x === t.x && w.z === t.z && w.side === 'S'))
    ?? geo.tiles.find(t => !geo.doorFront.has(tkey(t.x, t.z)))!;
  s.decor = [{ uid: 1, decorId: 'donation_box', placement: { roomId: first.id, kind: 'floor', x: spot.x, z: spot.z, rot: 0 } }];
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
  s.eventCard = sc
    ? { id: s.nextUid++, icon: sc.icon, title: sc.name, text: sc.story }
    : { id: s.nextUid++, ...OPENING };
  rollMarket(true);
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
    return { status: 'ok', state: sanitize(parsed) };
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
  s.autoTicket = p.autoTicket !== false;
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
  s.request = p.request && typeof p.request === 'object' && p.request.objective ? p.request : null;
  s.nextRequestDay = num(p.nextRequestDay, s.day + 4);
  if (s.mode === 'scenario' && SCENARIO_BY_ID[s.scenarioId!]?.rules?.freeEntry) { s.ticket = 0; s.autoTicket = false; }
  s.goalsDone = arr<string>(p.goalsDone).filter(g => typeof g === 'string');
  s.news = arr<GameState['news'][number]>(p.news).filter(n => n && typeof n.text === 'string').slice(-40);
  s.ledger = arr<LedgerDay>(p.ledger).filter(d => d && Number.isFinite(d.day)).slice(-60);
  s.today = { ...emptyDay(s.day), ...(p.today && typeof p.today === 'object' ? p.today : {}) };

  // building and rooms
  if (!BUILDING_BY_ID[s.buildingId]) s.buildingId = 'shop';
  const fresh = freshRooms(s.buildingId);
  const savedRooms = (p.rooms && typeof p.rooms === 'object' ? p.rooms : {}) as Record<string, Partial<RoomState>>;
  for (const id of Object.keys(fresh)) {
    const r = savedRooms[id];
    if (!r) continue;
    fresh[id] = {
      id,
      rented: fresh[id].rented || !!r.rented,
      theme: r.theme && STYLES[r.theme] ? r.theme : null,
      floor: r.floor && FLOOR_BY_ID[r.floor] ? r.floor : 'concrete',
      wall: r.wall && WALL_BY_ID[r.wall] ? r.wall : 'plaster',
      lighting: Math.min(LIGHTING.length - 1, Math.max(0, Math.floor(num(r.lighting, 0)))),
    };
  }
  s.rooms = fresh;

  // people and upkeep
  const st0 = (p.staff && typeof p.staff === 'object' ? p.staff : {}) as Partial<GameState['staff']>;
  const whole = (v: unknown) => Math.max(0, Math.floor(num(v, 0)));
  s.staff = { janitors: whole(st0.janitors), guards: whole(st0.guards), restorers: whole(st0.restorers) };
  s.dirt = Math.min(1, Math.max(0, num(p.dirt, 0)));
  s.today.wages = num(s.today.wages, 0);
  for (const d of s.ledger) d.wages = num(d.wages, 0);

  // pieces: drop unknown ids and duplicates
  const seen = new Set<string>();
  s.pieces = arr<OwnedPiece>(p.pieces).filter(x => {
    if (!x || !ARTIFACT_BY_ID[x.artId] || seen.has(x.artId)) return false;
    seen.add(x.artId);
    return true;
  }).map(x => ({ ...x, cond: Math.min(100, Math.max(0, num(x.cond, 100))) }));
  let decor = arr<GameState['decor'][number]>(p.decor).filter(d => d && DECOR_BY_ID[d.decorId] && d.placement);

  if (num(p.layoutRev, 1) !== LAYOUT_REV) {
    // an older save: the rooms have been rebuilt bigger, so everything is re-housed.
    // Pieces go to storage and furniture is refunded in full.
    let refund = 0;
    for (const d of decor) refund += DECOR_BY_ID[d.decorId].cost;
    s.money += refund;
    decor = [];
    for (const x of s.pieces) x.placement = null;
    s.layoutRev = LAYOUT_REV;
    if (s.started) {
      s.news.push({ day: s.day, kind: 'info', text: `The museum was rebuilt with bigger rooms. Your pieces are in storage and your furniture was refunded (${fmt(refund)}).` });
      s.eventCard = { id: Math.max(num(p.nextUid, 2), 2), icon: '🏗️', title: 'Bigger rooms',
        text: 'The builders have been in: every room is larger, pieces now stand in display stands, and you can hire staff. Your collection is in storage and your old furniture was refunded.',
        money: 0 };
    }
  }

  // furniture and placements that no longer fit are quietly undone
  const floorUsed = new Set<string>(), wallUsed = new Set<string>();
  const wallOk = (roomId: string, x: number, z: number, side: Side | undefined, span: number) => {
    if (!side || !s.rooms[roomId]?.rented) return false;
    const geo = roomGeo(roomId);
    const edges = spanEdges(x, z, side, span);
    if (!edges.every(e => geo.walls.some(w => w.x === e.x && w.z === e.z && w.side === side && !w.door)
      && !wallUsed.has(roomId + '|' + wkey(e.x, e.z, side)))) return false;
    for (const e of edges) wallUsed.add(roomId + '|' + wkey(e.x, e.z, side));
    return true;
  };
  s.decor = decor.filter(d => {
    const def = DECOR_BY_ID[d.decorId], pl = d.placement;
    if (def.kind === 'wall') return pl.kind === 'wall' && wallOk(pl.roomId, pl.x, pl.z, pl.side, 1);
    if (pl.kind !== 'floor' || !s.rooms[pl.roomId]?.rented) return false;
    const geo = roomGeo(pl.roomId);
    const tiles = footprint(def, pl.x, pl.z, pl.rot);
    if (!tiles.every(t => geo.tileSet.has(tkey(t.x, t.z)) && !geo.doorFront.has(tkey(t.x, t.z))
      && !floorUsed.has(pl.roomId + '|' + tkey(t.x, t.z)))) return false;
    for (const t of tiles) floorUsed.add(pl.roomId + '|' + tkey(t.x, t.z));
    return true;
  });
  const slotUsed = new Set<string>();
  for (const x of s.pieces) {
    const pl = x.placement, a = art(x.artId);
    let ok = false;
    if (pl?.kind === 'wall' && placementKind(a) === 'wall') {
      ok = wallOk(pl.roomId, pl.x, pl.z, pl.side, wallSpan(a));
      if (ok) pl.span = wallSpan(a);
    } else if (pl?.kind === 'slot' && placementKind(a) === 'slot') {
      const d = s.decor.find(q => q.uid === pl.uid);
      const def = d && DECOR_BY_ID[d.decorId];
      const key = pl.uid + ':' + pl.slot;
      if (d && def?.holds === floorSize(a) && Number.isInteger(pl.slot) && pl.slot! >= 0 && pl.slot! < (def.slots ?? 0) && !slotUsed.has(key)) {
        slotUsed.add(key);
        pl.roomId = d.placement.roomId; pl.x = d.placement.x; pl.z = d.placement.z;
        ok = true;
      }
    }
    if (!ok) x.placement = null;
  }
  s.nextUid = Math.max(num(p.nextUid, 2), ...s.decor.map(d => d.uid + 1), 2);
  if (s.eventCard && s.eventCard.title === 'Bigger rooms') s.eventCard.id = s.nextUid++;

  // market
  s.sales = arr<GameState['sales'][number]>(p.sales).filter(x => x && HOUSES.some(h => h.id === x.houseId))
    .map(x => ({ ...x, lots: arr<string>(x.lots).filter(id => ARTIFACT_BY_ID[id] && !seen.has(id)) }))
    .filter(x => x.lots.length > 0);
  s.donations = arr<GameState['donations'][number]>(p.donations).filter(x => x && ARTIFACT_BY_ID[x.artId] && !seen.has(x.artId));
  s.loanRequests = arr<GameState['loanRequests'][number]>(p.loanRequests).filter(x => x && seen.has(x.artId));
  s.expeditions = arr<GameState['expeditions'][number]>(p.expeditions).filter(x => x && SITE_BY_ID[x.siteId] && DIG_TIERS[x.tier]);
  if (s.eventCard?.title !== 'Bigger rooms') {
    s.eventCard = p.eventCard && (!p.eventCard.artId || ARTIFACT_BY_ID[p.eventCard.artId]) ? p.eventCard : null;
  }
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
function taken(): Set<string> {
  const s = S();
  const t = new Set(s.pieces.map(p => p.artId));
  for (const sale of s.sales) for (const l of sale.lots) t.add(l);
  for (const d of s.donations) t.add(d.artId);
  if (s.eventCard?.artId) t.add(s.eventCard.artId);
  return t;
}
export function pickArt(
  weights: number[], opts: { style?: StyleId; noPaintings?: boolean; plain?: boolean } = {},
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
        && (!opts.style || a.style === opts.style) && (!opts.noPaintings || a.type !== 'Painting'));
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
  if (!s.started || s.gameOver || s.speed === 0 || fx.hold || s.eventCard || !s.sc.seen) return;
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

function news(kind: 'good' | 'bad' | 'info', text: string, alsoToast = true) {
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

  rollMarket(false);
  maybeEvent();
  rollRequest();
  checkProgress();
  saveGame();
  notify();
}

/** the daily round: wages, dirt, wear on the collection, repairs and the odd incident */
function upkeep(finished: number) {
  const s = S();
  const st = stats();
  // wages
  if (st.wagesPerDay > 0) { s.money -= st.wagesPerDay; s.today.wages += st.wagesPerDay; }
  // dirt builds when more people come through than can be cleaned up after
  const visitors = s.ledger[s.ledger.length - 1]?.visitors ?? 0;
  const load = visitors / st.cleanCap;
  s.dirt = load <= 1 ? Math.max(0, s.dirt - 0.2 * (1.2 - load)) : Math.min(1, s.dirt + Math.min(0.25, (load - 1) * 0.12));
  if (finished % 3 === 0) {
    if (s.dirt > 0.4) news('bad', s.level >= STAFF_LEVEL.janitors ? 'The museum is getting dirty. A janitor or a few bins would help.' : 'The museum is getting dirty. A few bins would help.');
    else if (st.security < 0.6 && st.displayed >= 4 && s.level >= STAFF_LEVEL.guards) news('info', 'The galleries are thinly watched. Consider hiring a guard.');
  }
  // pieces on show wear slowly, faster in a dirty museum
  const wear = 0.3 * (1 + s.dirt);
  for (const p of s.pieces) if (p.placement && isHome(p, s.day)) p.cond = Math.max(15, (p.cond ?? 100) - wear);
  // restorers work on the worst pieces first
  let work = Math.min(s.staff.restorers, st.desks) * RESTORE_PER_DAY;
  if (work > 0) {
    for (const p of [...s.pieces].sort((a, b) => (a.cond ?? 100) - (b.cond ?? 100))) {
      const c = p.cond ?? 100;
      if (work <= 0 || c >= 100) break;
      const fix = Math.min(work, 100 - c);
      p.cond = c + fix; work -= fix;
    }
  }
  // an under-watched museum invites trouble
  const shown = s.pieces.filter(p => p.placement && isHome(p, s.day) && !p.returnDay);
  if (finished >= 8 && shown.length >= 4 && !s.eventCard && rnd() < 0.08 * (1 - st.security)) {
    const p = pick(shown);
    const a = art(p.artId);
    if (rnd() < 0.65) {
      p.cond = Math.max(15, (p.cond ?? 100) - 35);
      s.eventCard = { id: s.nextUid++, icon: '🖍️', title: 'Vandalism',
        text: `Someone took a crayon to ${a.name} while nobody was watching. It needs restoring. More guards would help.` };
    } else {
      const pay = nice(artValue(a) * 0.4);
      s.pieces.splice(s.pieces.indexOf(p), 1);
      s.loanRequests = s.loanRequests.filter(r => r.artId !== p.artId);
      s.eventCard = { id: s.nextUid++, icon: '🕵️', title: 'A theft in the night',
        text: `${a.name} is gone. The insurers pay out part of its value. More guards would help.`, money: pay };
      bumpLayout();
    }
    news('bad', s.eventCard.title + ': ' + a.name, false);
  }
}

/* --- staff ------------------------------------------------------------ */
export type StaffRole = 'janitors' | 'guards' | 'restorers';
export function hire(role: StaffRole): boolean {
  const s = S();
  if (s.level < STAFF_LEVEL[role]) { toast('info', `Unlocks at level ${STAFF_LEVEL[role]}.`); return false; }
  if (role === 'restorers' && s.staff.restorers >= stats().desks) {
    toast('info', 'Each restorer needs a Restoration Bench. Buy one under Decorate.');
    return false;
  }
  s.staff[role]++;
  scheduleSave();
  notify();
  return true;
}
export function fire(role: StaffRole) {
  const s = S();
  if (s.staff[role] <= 0) return;
  s.staff[role]--;
  scheduleSave();
  notify();
}

/** level-ups, goals and rank changes — safe to call any time */
export function checkProgress() {
  const s = S();
  if (!s.started) return;
  checkRequest();                 // a request's reward can lift prestige, so settle it first
  const st = stats();
  if (st.level > s.level) {
    s.level = st.level;
    news('good', `Level ${st.level}: ${LEVEL_NAMES[st.level - 1]}! ${LEVEL_UNLOCKS[st.level] ?? ''}`);
    const beat = STORY[st.level];
    if (beat && !s.eventCard && s.mode === 'sandbox') s.eventCard = { id: s.nextUid++, ...beat };
    bumpLayout();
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
      news('good', `Objective complete: ${j.text}`);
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
    news('good', `Goal complete: ${g.text} +${fmt(g.reward)}`);
  }
}
/** the player has read the star card: the next chapter begins */
export function ackWin() { S().sc.seen = true; saveGame(); checkProgress(); notify(); }

/* --- side requests ------------------------------------------------- */
function checkRequest() {
  const s = S();
  const r = s.request;
  if (!r) return;
  if (!judge(r.objective, s, stats()).met) return;
  if (r.reward.money) { s.money += r.reward.money; s.today.other += r.reward.money; }
  if (r.reward.buzz) s.buzz = Math.min(100, s.buzz + r.reward.buzz);
  s.request = null;
  s.nextRequestDay = s.day + randInt(5, 9);
  news('good', `${r.who} is impressed.${r.reward.money ? ' +' + fmt(r.reward.money) : ''}${r.reward.buzz ? ` +${r.reward.buzz} buzz` : ''}`);
}
/** at day's end: let an old request lapse, or have someone new come calling */
function rollRequest() {
  const s = S();
  if (s.request) {
    if (s.day > s.request.deadline) {
      news('info', `${s.request.who} gave up waiting.`);
      s.buzz = Math.max(0, s.buzz - 2);
      s.request = null;
      s.nextRequestDay = s.day + randInt(4, 8);
    }
    return;
  }
  if (s.day < s.nextRequestDay) return;
  const r = makeRequest(s, stats());
  if (!r) { s.nextRequestDay = s.day + 3; return; }
  s.request = r;
  news('info', `${r.who} has a request for you.`);
}
export function currentGoal() {
  const s = S();
  return GOALS.find(g => !s.goalsDone.includes(g.id)) ?? null;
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
  if (!first && s.day >= 3 && s.donations.length < 2 && rnd() < 0.2 * (rules?.donorRate ?? 1)) {
    const lv = Math.min(level, 9);
    // donors offer pieces around your level
    const w = [Math.max(0, 70 - lv * 14), 30, Math.max(0, lv * 9 - 10), Math.max(0, lv * 5 - 14), Math.max(0, lv * 2 - 10), 0];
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

/* --- random events (rare) ---------------------------------------- */
function maybeEvent() {
  const s = S();
  if (s.day < 6 || s.day - s.lastEventDay < 6 || rnd() > 0.12) return;
  s.lastEventDay = s.day;
  const st = stats();
  const dayIncome = Math.max(80, st.visitors * st.fair);
  const id = s.nextUid++;
  const roll = rnd();
  if (roll < 0.2) {
    const lv = Math.min(s.level, 9);
    const a = pickArt([Math.max(0, 60 - lv * 12), 40, lv * 8, Math.max(0, lv * 4 - 8), Math.max(0, lv * 2 - 10), 0]);
    if (a) {
      s.eventCard = { id, icon: '🎁', title: 'A surprise bequest',
        text: `A late admirer left ${a.name} to the museum in their will.`, artId: a.id };
      return;
    }
  }
  if (roll < 0.35) {
    const m = nice(dayIncome * 2.5);
    s.eventCard = { id, icon: '🎬', title: 'Film crew', text: 'A film crew rents the museum for a night shoot.', money: m };
  } else if (roll < 0.5) {
    const m = -nice(dayIncome * 1.5);
    s.eventCard = { id, icon: '🚿', title: 'Burst pipe', text: 'A pipe burst in the night. The plumber was not cheap.', money: m };
  } else if (roll < 0.65) {
    s.eventCard = { id, icon: '📱', title: 'Gone viral', text: 'A visitor’s photo of your museum is everywhere.', buzz: 20 };
  } else if (roll < 0.8) {
    const good = st.satisfaction >= 0.45;
    s.eventCard = good
      ? { id, icon: '📰', title: 'Glowing review', text: 'The critic loved your rooms. Word is spreading.', buzz: 15 }
      : { id, icon: '📰', title: 'Sniffy review', text: '"Bare walls and nowhere to sit," wrote the critic.', buzz: -12 };
  } else if (roll < 0.9) {
    const m = nice(dayIncome * 1.8);
    s.eventCard = { id, icon: '💌', title: 'Anonymous gift', text: 'An envelope of cash arrived with a note: "Keep going."', money: m };
  } else {
    const m = nice(dayIncome * 1.2);
    s.eventCard = { id, icon: '🚌', title: 'School trip', text: 'Three coachloads of children. Loud, sticky, and paid in advance.', money: m };
  }
}
export function dismissEvent() {
  const s = S();
  const e = s.eventCard;
  if (!e) return;
  if (e.money) { s.money += e.money; s.today.other += e.money; }
  if (e.buzz) s.buzz = Math.max(0, Math.min(100, s.buzz + e.buzz));
  s.eventCard = null;
  if (e.artId) { acquire(e.artId, 'event'); return; }
  checkProgress();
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
const bump = (k: string) => { const c = S().counters; c[k] = (c[k] ?? 0) + 1; };

export function sellPiece(artId: string) {
  const s = S();
  const p = owned(artId);
  if (!p || p.returnDay || !isHome(p, s.day)) return;
  const v = nice(artValue(art(artId)) * SELL_RATE);
  s.pieces.splice(s.pieces.indexOf(p), 1);
  s.loanRequests = s.loanRequests.filter(r => r.artId !== artId);
  earn(v);
  fx.sound?.('coin');
  toast('info', `Sold ${art(artId).name} for ${fmt(v)}.`);
  bumpLayout();
}

/* --- placement ------------------------------------------------------
   Furniture covers a footprint of tiles; paintings cover a run of wall
   edges; every other piece stands in a slot of a display stand.        */
export interface Occupancy { floor: Set<string>; wall: Set<string>; }
let occCache: { v: number; map: Record<string, Occupancy> } | null = null;

/** footprint size once turned */
export function dims(def: DecorDef, rot = 0): [number, number] {
  const [w, d] = def.size ?? [1, 1];
  return rot % 2 ? [d, w] : [w, d];
}
export function footprint(def: DecorDef, x: number, z: number, rot = 0): { x: number; z: number }[] {
  const [w, d] = dims(def, rot);
  const out: { x: number; z: number }[] = [];
  for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) out.push({ x: x + i, z: z + j });
  return out;
}
/** the wall edges a painting of `span` covers, starting at tile (x,z) and running along the wall */
export function spanEdges(x: number, z: number, side: Side, span = 1): { x: number; z: number }[] {
  const along = side === 'N' || side === 'S';
  return Array.from({ length: span }, (_, i) => ({ x: along ? x + i : x, z: along ? z : z + i }));
}

export function occupancy(roomId: string): Occupancy {
  const v = getLayoutVersion();
  if (!occCache || occCache.v !== v) {
    const map: Record<string, Occupancy> = {};
    const s = S();
    const of = (roomId: string) => map[roomId] ?? (map[roomId] = { floor: new Set(), wall: new Set() });
    for (const p of s.pieces) {
      const pl = p.placement;
      if (pl?.kind === 'wall') for (const e of spanEdges(pl.x, pl.z, pl.side!, pl.span)) of(pl.roomId).wall.add(wkey(e.x, e.z, pl.side!));
    }
    for (const d of s.decor) {
      const def = DECOR_BY_ID[d.decorId], pl = d.placement;
      if (!def) continue;
      if (pl.kind === 'wall') of(pl.roomId).wall.add(wkey(pl.x, pl.z, pl.side!));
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
  | { type: 'wall'; roomId: string; x: number; z: number; side: Side; span: number }
  | { type: 'slot'; roomId: string; uid: number; slot: number };

function floorFits(roomId: string, def: DecorDef, x: number, z: number, rot: number): boolean {
  if (!S().rooms[roomId]?.rented) return false;
  const geo = roomGeo(roomId), occ = occupancy(roomId);
  return footprint(def, x, z, rot).every(t => {
    const k = tkey(t.x, t.z);
    return geo.tileSet.has(k) && !occ.floor.has(k) && !geo.doorFront.has(k);
  });
}
function wallFits(roomId: string, x: number, z: number, side: Side, span: number): boolean {
  if (!S().rooms[roomId]?.rented) return false;
  const geo = roomGeo(roomId), occ = occupancy(roomId);
  return spanEdges(x, z, side, span).every(e =>
    geo.walls.some(w => w.x === e.x && w.z === e.z && w.side === side && !w.door) && !occ.wall.has(wkey(e.x, e.z, side)));
}
const rentedRoomsOf = (sectionId: string) =>
  (building().sections.find(x => x.id === sectionId)?.rooms ?? []).filter(r => S().rooms[r.id]?.rented);

/** the middle of a piece of furniture's footprint */
export function footCenter(def: DecorDef, pl: Placement): { x: number; z: number } {
  const [w, d] = dims(def, pl.rot);
  return { x: pl.x + w / 2, z: pl.z + d / 2 };
}
/** floor positions furniture can take. `ignoreUid` leaves out a piece being moved, so it may overlap itself. */
export function floorSpots(sectionId: string, def: DecorDef, rot = 0, ignoreUid?: number): Spot[] {
  const s = S();
  const i = ignoreUid == null ? -1 : s.decor.findIndex(x => x.uid === ignoreUid);
  const held = i >= 0 ? s.decor.splice(i, 1)[0] : null;
  if (held) dropOcc();
  try {
    return floorSpotsRaw(sectionId, def, rot);
  } finally {
    if (held) { s.decor.splice(i, 0, held); dropOcc(); }
  }
}
function floorSpotsRaw(sectionId: string, def: DecorDef, rot: number): Spot[] {
  const out: Spot[] = [];
  const [w, d] = dims(def, rot);
  for (const r of rentedRoomsOf(sectionId)) {
    for (const t of roomGeo(r.id).tiles) {
      if (floorFits(r.id, def, t.x, t.z, rot)) out.push({ type: 'floor', roomId: r.id, x: t.x, z: t.z, rot, w, d });
    }
  }
  return out;
}
export function wallSpots(sectionId: string, span = 1): Spot[] {
  const out: Spot[] = [];
  for (const r of rentedRoomsOf(sectionId)) {
    for (const w of roomGeo(r.id).walls) {
      if (!w.door && wallFits(r.id, w.x, w.z, w.side, span)) out.push({ type: 'wall', roomId: r.id, x: w.x, z: w.z, side: w.side, span });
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
  const inSection = new Set(rentedRoomsOf(sectionId).map(r => r.id));
  const out: Spot[] = [];
  for (const d of s.decor) {
    const def = DECOR_BY_ID[d.decorId];
    if (!def?.slots || def.holds !== size || !inSection.has(d.placement.roomId)) continue;
    standContents(d.uid).forEach((p, i) => { if (!p) out.push({ type: 'slot', roomId: d.placement.roomId, uid: d.uid, slot: i }); });
  }
  return out;
}
/** the plain stand a piece gets when it is put straight on the floor */
export const standFor = (a: Artifact): DecorDef => DECOR_BY_ID[floorSize(a) === 'large' ? 'plinth' : 'pedestal'];

/** everywhere a piece could go in a section: wall runs, free slots, or floor for a new stand */
export function spotsForArt(sectionId: string, artId: string, rot = 0): Spot[] {
  const a = art(artId);
  if (placementKind(a) === 'wall') return wallSpots(sectionId, wallSpan(a));
  const stand = standFor(a);
  const out = slotSpots(sectionId, floorSize(a));
  if (S().money >= stand.cost) out.push(...floorSpots(sectionId, stand, rot));
  return out;
}

/** put a piece on a spot. A floor spot buys the matching stand first. */
export function placePiece(artId: string, spot: Spot): boolean {
  const s = S();
  const p = owned(artId);
  if (!p || !isHome(p, s.day)) return false;
  const a = art(artId);
  const prev = p.placement;
  p.placement = null; dropOcc();
  let ok = false;
  if (spot.type === 'wall' && placementKind(a) === 'wall') {
    const span = wallSpan(a);
    if (wallFits(spot.roomId, spot.x, spot.z, spot.side, span)) {
      p.placement = { roomId: spot.roomId, kind: 'wall', x: spot.x, z: spot.z, side: spot.side, span };
      ok = true;
    }
  } else if (spot.type === 'slot' && placementKind(a) === 'slot') {
    const d = s.decor.find(x => x.uid === spot.uid);
    const def = d && DECOR_BY_ID[d.decorId];
    if (d && def?.holds === floorSize(a) && spot.slot < (def.slots ?? 0) && !standContents(spot.uid)[spot.slot]) {
      p.placement = { roomId: d.placement.roomId, kind: 'slot', x: d.placement.x, z: d.placement.z, uid: d.uid, slot: spot.slot };
      ok = true;
    }
  } else if (spot.type === 'floor' && placementKind(a) === 'slot') {
    const stand = standFor(a);
    if (floorFits(spot.roomId, stand, spot.x, spot.z, spot.rot) && spend(stand.cost)) {
      const uid = s.nextUid++;
      s.decor.push({ uid, decorId: stand.id, placement: { roomId: spot.roomId, kind: 'floor', x: spot.x, z: spot.z, rot: spot.rot } });
      p.placement = { roomId: spot.roomId, kind: 'slot', x: spot.x, z: spot.z, uid, slot: 0 };
      ok = true;
    }
  }
  if (!ok) { p.placement = prev; dropOcc(); return false; }
  dropOcc();
  bumpLayout();
  checkProgress();
  return true;
}
export function storePiece(artId: string) {
  const p = owned(artId);
  if (!p) return;
  p.placement = null;
  bumpLayout();
}

/** put stored pieces up wherever they fit; buys plain stands when `buy` is set */
export function autoPlace(sectionId: string, buy = true): number {
  const s = S();
  let n = 0;
  const stored = s.pieces.filter(p => !p.placement && isHome(p, s.day))
    .sort((a, b) => art(b.artId).score - art(a.artId).score);
  for (const p of stored) {
    const a = art(p.artId);
    let spots: Spot[];
    if (placementKind(a) === 'wall') spots = wallSpots(sectionId, wallSpan(a));
    else {
      spots = slotSpots(sectionId, floorSize(a));
      const stand = standFor(a);
      if (!spots.length && buy && s.money >= stand.cost * 2) {
        // keep rooms walkable: stands go against a wall, and never past a third of the floor
        spots = floorSpots(sectionId, stand, 0).filter(sp => {
          if (sp.type !== 'floor') return false;
          const g = roomGeo(sp.roomId);
          return occupancy(sp.roomId).floor.size + sp.w * sp.d <= g.tiles.length * 0.34
            && g.walls.some(w => !w.door && w.x >= sp.x && w.x < sp.x + sp.w && w.z >= sp.z && w.z < sp.z + sp.d);
        });
      }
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
  if (!def || s.level < def.levelReq) return false;
  let pl: Placement;
  if (spot.type === 'floor' && def.kind === 'floor' && floorFits(spot.roomId, def, spot.x, spot.z, spot.rot)) {
    pl = { roomId: spot.roomId, kind: 'floor', x: spot.x, z: spot.z, rot: spot.rot };
  } else if (spot.type === 'wall' && def.kind === 'wall' && wallFits(spot.roomId, spot.x, spot.z, spot.side, 1)) {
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
  if (spot.type === 'floor' && def.kind === 'floor' && floorFits(spot.roomId, def, spot.x, spot.z, spot.rot)) {
    d.placement = { roomId: spot.roomId, kind: 'floor', x: spot.x, z: spot.z, rot: spot.rot };
    ok = true;
  } else if (spot.type === 'wall' && def.kind === 'wall' && wallFits(spot.roomId, spot.x, spot.z, spot.side, 1)) {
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
export function canRent(roomId: string): boolean {
  const s = S();
  const { room } = roomInfo(roomId);
  if (!s.rooms[roomId] || s.rooms[roomId].rented) return false;     // not in this building, or already ours
  return room.doors.some(d => d.to === 'outside' || s.rooms[d.to]?.rented);
}
/** a room's weekly rent under this museum's house rules */
export const roomRent = (roomId: string) => Math.round(roomInfo(roomId).room.rent * (rulesOf(S())?.rentMult ?? 1));
/** days left until the weekly rent falls due (1..7) */
export const daysToRent = () => 7 - ((S().day - 1) % 7);
/** what a new room costs today: only the rest of this week, the full rent comes on rent night */
export const rentNow = (roomId: string) =>
  nice(roomInfo(roomId).room.rent * (rulesOf(S())?.rentMult ?? 1) * daysToRent() / 7);
export function rentRoom(roomId: string): boolean {
  const s = S();
  const { room } = roomInfo(roomId);
  if (!canRent(roomId)) { toast('bad', 'Rent a room next to it first.'); return false; }
  if (!spend(rentNow(roomId), 'rent')) return false;
  s.rooms[roomId].rented = true;
  toast('good', `You now rent the ${room.name}.`);
  bumpLayout();
  checkProgress();
  return true;
}
/** give a room back to the landlord (must be empty, and not cut others off) */
export function canClose(roomId: string): string | null {
  const s = S();
  const b = building();
  if (allRooms(b)[0].id === roomId) return 'This room comes with the lease.';
  if (s.pieces.some(p => p.placement?.roomId === roomId) || s.decor.some(d => d.placement.roomId === roomId)) {
    return 'Empty the room first.';
  }
  // every other rented room must still reach an outside door
  const sec = roomInfo(roomId).section;
  const rented = sec.rooms.filter(r => r.id !== roomId && s.rooms[r.id].rented);
  const seen = new Set<string>();
  const queue = rented.filter(r => r.doors.some(d => d.to === 'outside')).map(r => r.id);
  while (queue.length) {
    const id = queue.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const d of roomInfo(id).room.doors) {
      if (d.to !== 'outside' && d.to !== roomId && s.rooms[d.to]?.rented) queue.push(d.to);
    }
  }
  return rented.every(r => seen.has(r.id)) ? null : 'Other rooms are reached through this one.';
}
export function closeRoom(roomId: string) {
  const why = canClose(roomId);
  if (why) { toast('bad', why); return; }
  const rs = S().rooms[roomId];
  rs.rented = false; rs.theme = null;
  toast('info', `You gave up the ${roomInfo(roomId).room.name}.`);
  bumpLayout();
}

export function setTheme(roomId: string, theme: StyleId | null): boolean {
  const s = S();
  const rs = s.rooms[roomId];
  if (!rs?.rented || rs.theme === theme) return false;
  if (theme) {
    if (s.level < UNLOCK.themes) { toast('bad', `Themed rooms unlock at level ${UNLOCK.themes}.`); return false; }
    if (!spend(themeCost(roomId))) return false;
    toast('good', `${roomInfo(roomId).room.name} is now the ${STYLES[theme].name} room.`);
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
  if (!rs?.rented || !def || rs[what] === id || s.level < def.levelReq) return false;
  if (!spend(def.costPerTile * roomGeo(roomId).tiles.length)) return false;
  rs[what] = id;
  bumpLayout();
  checkProgress();
  return true;
}
export function setLighting(roomId: string, lv: number): boolean {
  const s = S();
  const rs = s.rooms[roomId];
  const def = LIGHTING[lv];
  if (!rs?.rented || !def || rs.lighting === lv || s.level < def.levelReq) return false;
  if (lv > rs.lighting && !spend(def.costPerTile * roomGeo(roomId).tiles.length)) return false;
  rs.lighting = lv;
  bumpLayout();
  checkProgress();
  return true;
}

export function moveCost(buildingId: string): number {
  const b = BUILDING_BY_ID[buildingId];
  return b.deposit + allRooms(b)[0].rent;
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
  earn(refund);
  for (const p of s.pieces) p.placement = null;
  s.buildingId = buildingId;
  s.rooms = freshRooms(buildingId);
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
  notify();
}
export function setAutoTicket(on: boolean) {
  const s = S();
  if (rulesOf(s)?.freeEntry) return;
  s.autoTicket = on;
  if (on) s.ticket = fairTicket();
  notify();
}
export function startMarketing(): boolean {
  const s = S();
  if (s.marketingDays > 0) return false;
  if (!spend(marketingCost(stats()))) return false;
  s.marketingDays = 7;
  toast('good', 'Posters are up all over town for a week.');
  notify();
  return true;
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
