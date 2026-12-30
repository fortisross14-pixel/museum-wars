/* ============================================================
   ECONOMY — prices, appeal, room quality and museum-wide stats.
   Pure functions over the game state.
   ============================================================ */
import type { Artifact, GameState, OwnedPiece, Purpose, StyleId, Staffer, Role } from '../data/types';
import { ARTIFACT_BY_ID } from '../data/artifacts';
import { BUILDING_BY_ID } from '../data/buildings';
import { DECOR_BY_ID, FLOOR_BY_ID, WALL_BY_ID, PERIOD_POINTS } from '../data/decor';
import { PURPOSES } from '../data/rooms';
import { crewAt, levelFor, RIVALS, UNLOCK, LEVEL_REQS, ROLES } from '../data/world';
import type { LevelReq } from '../data/world';
import { floorSize, rarityIndex } from '../data/styles';
import { SCENARIO_BY_ID } from '../data/scenarios';
import { hallOf, roomGeo, roomsIn, lotInfo } from './layout';
import { VAULT_DRAW } from '../data/wing';
import { hangFactor, judgeRoom, routeLift } from './gallery';
import type { RoomHang } from './gallery';
import { rivalOpen, rivalPull, showCrowd } from './shows';

/* --- per-piece numbers ----------------------------------------- */
function hash(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

const nice = (n: number) => {
  if (n < 1000) return Math.round(n / 10) * 10;
  if (n < 20000) return Math.round(n / 50) * 50;
  if (n < 200000) return Math.round(n / 500) * 500;
  return Math.round(n / 5000) * 5000;
};

/** what fame does to a price: nothing for everyday pieces, a steady climb through the Epics,
 *  and then the art market proper, where a Legendary canvas runs to tens of millions
 *  and a World Icon to a hundred million or more */
function fame(s: number): number {
  if (s <= 50) return 1;
  if (s <= 100) return Math.pow(3, (s - 50) / 50);
  if (s <= 200) return 3 * Math.pow(25, (s - 100) / 100);
  return 75 * Math.pow(95 / 75, (s - 200) / 50);
}
/** market value of a piece */
export function artValue(a: Artifact): number {
  const s = a.score;
  const base = 12 * Math.pow(s + 5, 1.75) * (1 + Math.pow(s / 120, 3)) * fame(s);
  return Math.max(60, nice(base * (0.85 + hash(a.id) * 0.35)));
}
/** only what was bought in the saleroom is the museum's to sell; gifts and finds are held in trust */
export const canSell = (p: OwnedPiece) => p.source === 'auction';
/** how much watching a room needs: a room of everyday pieces looks after itself,
 *  but every ten-fold rise in what hangs there asks for half as much watching again */
export const WATCH_VALUE = 250_000;
export const watchNeed = (value: number) => 1 + 0.5 * Math.max(0, Math.log10(Math.max(1, value) / WATCH_VALUE));
/** how much a piece draws visitors, before room bonuses */
export function pieceAppeal(a: Artifact): number {
  return 3 + 0.9 * Math.pow(a.score, 1.12);
}

export const art = (id: string): Artifact => ARTIFACT_BY_ID[id];

/** is the piece physically in the museum today (not rented out)? */
export const isHome = (p: OwnedPiece, day: number) => !(p.awayUntil && p.awayUntil > day);

/* --- room stats --------------------------------------------------
   A room is rated on its art first. Decoration and amenities are
   bonuses on top: nobody pays to see a bench, but they pay more to
   see a painting in a room that is pleasant to be in. However full
   and pretty a room is, its rating can never rise above what its
   best piece deserves.                                             */
export interface RoomStats {
  roomId: string;
  purpose: Purpose | null;
  /** rooms that are not galleries: do they have what they need, what is missing, and how well do they run (0..1) */
  works: boolean;
  missing: { text: string; decor: string | null }[];
  service: number;
  /** how well equipped it is, for a museum this size */
  gear: number;
  tiles: number;
  pieces: number;
  matching: number;         // pieces that match the room theme
  base: number;             // art points: appeal incl. theme and condition
  /** decoration 0..1, from furnishing (objects) and finish (floor, walls, light) */
  decor: number; furnishing: number; finish: number;
  /** amenities 0..1, from seating, hygiene, cleanliness and space to walk */
  amenity: number; comfort: number; hygiene: number; clean: number; space: number;
  wing: number;             // wing/floor theme bonus
  curated: boolean;         // a curator looks after this room
  /** how the pieces hang together, and what that does to the appeal */
  hang: RoomHang; hung: number;
  /** what the guided route does for it: 1 when it is not on one */
  led: number;
  appeal: number;
  units: number;            // how much art is up, in wall and floor units
  unitsWanted: number;      // how much it takes to fill the room
  artStars: number;         // 0..3
  bonusStars: number;       // 0..2, never more than the art has earned
  /** the most stars this room can show, set by its best piece */
  cap: number;
  best: number;             // rarity index of the best piece, -1 when empty
  /** when every piece shares a style: that style (a hint to set the theme) */
  oneStyle: StyleId | null;
  quality: number;          // 0..1 how good the room is overall
  stars: number;            // 0..5 in halves
  dirt: number;             // 0..1
  security: number;         // 0..1 how well it is watched, for what is in it
  /** what the pieces on show here are worth, and how much watching that calls for (1 = an ordinary room) */
  value: number;
  watchNeed: number;
  /** cameras, alarms and the like in this room */
  devices: number;
}

/** visitors per day = VISITOR_K x appeal^0.7 x footfall x buzz x price */
export const VISITOR_K = 1.7;
/** pieces on show before a museum stops feeling thin */
export const FULL_SHOW = 8;
/** how much more people give when entry is free by rule */
export const FREE_ENTRY_GIVING = 2.4;
export const THEME_MATCH = 1.5;
export const THEME_MISS = 0.75;
export const WING_BONUS = 1.15;
export const CURATOR_BONUS = 1.12;
/** the most that decoration and amenities can add to a room's art */
export const DECOR_BONUS = 0.4;
export const AMENITY_BONUS = 0.3;
/** the most stars a room can earn, by the rarity of its best piece */
export const STAR_CAP = [2, 2.5, 3, 4, 5, 5];
/** a worn piece draws less: full appeal at 100, a bit over half at 0 */
export const condFactor = (cond: number | undefined) => 0.55 + 0.45 * Math.min(100, Math.max(0, cond ?? 100)) / 100;
/** art units a room of this size wants before it feels full */
export const unitsWanted = (tiles: number) => Math.max(7, 1.25 * Math.sqrt(tiles));
/** a bigger museum asks more of its rest rooms, shops and staff rooms */
export const gearScale = (leasedTiles: number) => Math.min(4, Math.max(1, Math.sqrt(leasedTiles / 64)));

export function roomStats(s: GameState, roomId: string, wing = 1, leasedTiles = 64): RoomStats {
  const geo = roomGeo(roomId);
  const rs = s.rooms[roomId];
  const tiles = Math.max(1, geo.area);
  const root = Math.sqrt(tiles);
  let base = 0, pieces = 0, matching = 0, units = 0, best = -1;
  let oneStyle: StyleId | null = null, mixed = false, value = 0;
  for (const p of s.pieces) {
    if (!p.placement || p.placement.roomId !== roomId || !isHome(p, s.day)) continue;
    const a = art(p.artId);
    let f = 1;
    if (rs.theme) {
      if (a.style === rs.theme) { f = THEME_MATCH; matching++; } else f = THEME_MISS;
    }
    base += pieceAppeal(a) * f * condFactor(p.cond);
    pieces++;
    value += artValue(a);
    best = Math.max(best, rarityIndex(a));
    if (oneStyle === null) oneStyle = a.style; else if (oneStyle !== a.style) mixed = true;
    units += p.placement.kind === 'wall' ? (p.placement.span ?? 1) : floorSize(a) === 'large' ? 2 : 1;
  }
  let decorPts = 0, comfortPts = 0, hygienePts = 0, floorUsed = 0, devices = 0, gearPts = 0;
  const seen: Record<string, number> = {};
  for (const d of s.decor) {
    if (d.placement.roomId !== roomId) continue;
    const def = DECOR_BY_ID[d.decorId];
    if (!def) continue;
    if (def.gear && rs.purpose && def.rooms?.includes(rs.purpose)) gearPts += def.gear;
    if (def.kind === 'floor') { const [w, dd] = def.size ?? [1, 1]; floorUsed += w * dd; }
    if (def.watch) {
      // a second alarm adds nothing, and cameras past the fourth see nothing new
      const n = seen[d.decorId] ?? 0;
      seen[d.decorId] = n + 1;
      if (n < (def.id === 'camera' ? 4 : 1)) devices += def.watch;
      continue;
    }
    // a period setting comes into its own in a room of its tradition
    const pts = def.themed && def.themed === rs.theme ? PERIOD_POINTS : def.points;
    if (def.cat === 'comfort' || def.perk === 'food') comfortPts += pts;
    else if (def.cat === 'hygiene' || def.id === 'restroom') hygienePts += pts;
    else if (pts > 0) {
      const n = seen[d.decorId] ?? 0;
      seen[d.decorId] = n + 1;
      decorPts += pts * Math.pow(0.85, n);     // repeats count for a little less
    }
  }
  const furnishing = 1 - Math.exp(-decorPts / (root * 3.2));
  const finish = Math.min(1, ((FLOOR_BY_ID[rs.floor]?.tier ?? 0) + (WALL_BY_ID[rs.wall]?.tier ?? 0) + rs.lighting * 1.5) / 9);
  const decor = 0.6 * furnishing + 0.4 * finish;

  const comfort = Math.min(1, comfortPts / (root * 0.8));
  const hygiene = Math.min(1, hygienePts / (root * 0.5));
  const dirt = Math.min(1, Math.max(0, rs.dirt ?? 0));
  const clean = 1 - dirt;
  const free = 1 - floorUsed / tiles;
  const space = Math.min(1, Math.max(0, (free - 0.45) / 0.3));
  const amenity = 0.3 * comfort + 0.2 * hygiene + 0.3 * clean + 0.2 * space;

  // one piece alone in the dark fills the room by itself
  const vault = rs.purpose === 'exhibit' && hallOf(s, roomId) === 'vault';
  const hang = judgeRoom(s, roomId), alone = rs.way === 'dark' && pieces === 1, hung = alone ? hang.times : hangFactor(hang);
  const appeal = base * (1 + DECOR_BONUS * decor + AMENITY_BONUS * amenity) * wing * hung * (vault ? VAULT_DRAW : 1);
  const wanted = unitsWanted(tiles);
  const artStars = alone ? 3 : 3 * Math.min(1, units / wanted);
  const bonusStars = Math.min(artStars, decor + amenity);
  const cap = best < 0 ? 0 : STAR_CAP[best];
  const total = Math.min(cap, artStars + bonusStars);
  // rooms that are not galleries are judged on whether they do their job
  const use = rs.purpose ? PURPOSES[rs.purpose] : null;
  const missing: RoomStats['missing'] = [];
  if (use && use.id !== 'exhibit') {
    if (tiles < use.minArea) missing.push({ text: `More floor: ${use.minArea} m² at least`, decor: null });
    for (const n of use.needs) {
      const have = s.decor.filter(d => d.placement.roomId === roomId && n.decor.includes(d.decorId)).length;
      if (have < n.n) missing.push({ text: n.n > 1 ? `${n.text} (${have} of ${n.n})` : n.text, decor: n.decor[0] });
    }
  }
  const works = !!use && !missing.length;
  const gear = use?.gear ? Math.min(1, gearPts / (use.gear * gearScale(leasedTiles))) : 0;
  const service = works && use.id !== 'exhibit' ? (0.55 * gear + 0.25 * furnishing + 0.2 * finish) * (1 - 0.4 * dirt) : 0;
  return {
    roomId, purpose: rs.purpose, works, missing, service, gear, tiles, pieces, matching, base, decor, furnishing, finish, amenity, comfort, hygiene, clean, space, wing,
    curated: false, hang, hung, led: 1, appeal, units, unitsWanted: wanted, artStars, bonusStars, cap, best,
    oneStyle: pieces > 0 && !mixed ? oneStyle : null,
    quality: total / 5, stars: Math.floor(total * 2 + 1e-9) / 2, dirt, security: 1,
    value, watchNeed: watchNeed(value), devices,
  };
}

/* --- staff -------------------------------------------------------- */
/** how much work someone gets done: skill, tempered by morale */
export const staffPower = (m: Staffer) => (0.7 + 0.3 * m.skill) * (0.6 + 0.4 * Math.min(100, Math.max(0, m.morale)) / 100);
/** what someone costs a day, with the team they lead */
export const payOf = (s: GameState, m: Staffer) => m.wage * crewAt(s.level);
/** visitors a day one janitor of ordinary skill cleans up after */
export const JANITOR_CAP = 300;
/** how much cleaning a day's crowd makes: one for one in a small museum, easing off as crowds grow
 *  (a palace needs a cleaning team, not an army) */
export const mess = (visitors: number) => visitors <= JANITOR_CAP ? visitors : JANITOR_CAP * Math.pow(visitors / JANITOR_CAP, 0.45);
/** visitors a day a museum copes with before anyone is hired */
export const BASE_CLEAN = 60;
export const BIN_CLEAN = 40;
/** square metres one guard watches; a small museum watches itself */
export const TILES_PER_GUARD = 300;
export const BASE_WATCH = 0.6;
/** how much more ground each guard covers once there is a security office */
export const OFFICE_BOOST = 1.3;
/** condition points a restorer brings back each day */
export const RESTORE_PER_DAY = 14;
/** Insight a researcher brings in each day */
export const RESEARCH_PER_DAY = 6;
/** staff each row of lockers is for (an old all-in-one staff room serves six); a small team manages without */
export const LOCKER_SEATS = 3;
export const STAFF_ROOM_SEATS = 6;
export const SMALL_TEAM = 3;
/** rooms a curator can look after */
export const curatorReach = (m: Staffer) => 1 + m.skill;

export const rentedIds = (s: GameState) => Object.keys(s.rooms);
export const galleries = (s: GameState) => rentedIds(s).filter(id => s.rooms[id].purpose === 'exhibit');
/** the rooms someone keeps to: their own list, or the whole museum */
export function beat(s: GameState, m: Staffer, rented: string[]): string[] {
  const own = m.rooms.filter(id => s.rooms[id]);
  const list = own.length ? own : rented;
  return m.at && s.rooms[m.at] && !list.includes(m.at) ? [...list, m.at] : list;
}
/** how many workplaces of each kind are in the building */
export function deskCount(s: GameState, deskId: string): number {
  let n = 0;
  for (const d of s.decor) if (d.decorId === deskId) n++;
  return n;
}
/** the people of a role who have somewhere to work (the longest-serving first) */
export function working(s: GameState, role: Role): Staffer[] {
  const def = ROLES[role];
  const all = s.staffers.filter(m => m.role === role);
  if (!def.desk) return all;
  return all.slice(0, deskCount(s, def.desk) * (def.perDesk ?? 1));
}
export const hasDesk = (s: GameState, m: Staffer) => working(s, m.role).includes(m);

/* --- museum stats --------------------------------------------------- */
export interface ReqView { text: string; met: boolean; room?: Purpose; role?: Role; }
export interface MuseumStats {
  rooms: Record<string, RoomStats>;
  wingThemes: Record<string, StyleId | null>;   // section id -> shared theme
  appeal: number;
  satisfaction: number;     // 0..1
  fair: number;             // fair ticket price
  priceRatio: number;       // ticket / fair
  priceFactor: number;      // demand multiplier from the ticket price
  visitors: number;         // expected visitors per (week)day
  donationPer: number;      // $ per visitor
  shopPer: number;          // $ per visitor
  prestige: number;
  /** the level the museum has earned and is equipped for */
  level: number;
  /** the level its prestige alone would give */
  prestigeLevel: number;
  /** what the next level asks for besides prestige */
  nextReqs: ReqView[];
  rent: number;             // weekly
  buzzTarget: number;
  displayed: number;
  boxes: number;
  /** the one style everything on show shares, or null when mixed or empty */
  pureStyle: StyleId | null;
  tiles: number;            // rented floor, in square metres
  /** visitors a day each room can be cleaned up after, and its share of the crowd */
  cleanCap: Record<string, number>;
  share: Record<string, number>;
  dirt: number;             // average, by floor area
  security: number;         // 0..1 how well the building is watched
  avgCond: number;          // average condition of the collection
  worn: number;             // pieces below 60 condition
  wagesPerDay: number;
  /** extra draw from rest rooms, food, learning and play */
  services: number;
  /** how well each kind of room serves the museum, 0..1 (all rooms of a kind together) */
  service: Partial<Record<Purpose, number>>;
  researchRate: number;     // points a day
  restoreRate: number;      // condition points a day
  staffSeats: number;
}

let cache: { key: string; stats: MuseumStats } | null = null;

export function museumStats(s: GameState, layoutVersion: number): MuseumStats {
  let dirt = 0;
  for (const r of Object.values(s.rooms)) dirt += Math.round((r.dirt ?? 0) * 40);
  const key = [layoutVersion, s.day, s.ticket, Math.round(s.buzz * 4), s.marketingDays > 0 ? 1 : 0, s.show ? s.show.brief.key + s.show.phase + s.show.door + s.show.rooms.join() + s.show.opens : '', rivalOpen(s) ? 1 : 0, s.buildingId, s.level, dirt,
    s.research.done.length,
    s.staffers.map(m => `${m.id}:${m.rooms.join(',')}:${m.at ?? ''}:${Math.round(m.morale / 4)}`).join(';')].join('|');
  if (cache && cache.key === key) return cache.stats;
  const stats = computeStats(s);
  cache = { key, stats };
  return stats;
}

/** is there a room of this kind at work (or one of the old all-in-one pieces that did the job)? */
export const hasRoom = (s: GameState, rooms: Record<string, RoomStats>, p: Purpose) =>
  Object.values(rooms).some(r => r.purpose === p && r.works) || s.decor.some(d => d.decorId === PURPOSES[p].retired)
  || (p === 'shop' && s.decor.some(d => d.decorId === 'gift_stand' && d.old));
/** is one of the things a level asks for in place? */
export function reqMet(s: GameState, r: LevelReq, rooms: Record<string, RoomStats>): boolean {
  if (r.room) return hasRoom(s, rooms, r.room);
  if (r.role) return working(s, r.role).length > 0;
  return true;
}

/** nothing in a vault is ever stolen, spoiled or worn */
export const safeIn = (s: GameState, roomId: string) => hallOf(s, roomId) === 'vault';

export function computeStats(s: GameState): MuseumStats {
  const b = BUILDING_BY_ID[s.buildingId];
  const sc = s.mode === 'scenario' && s.scenarioId ? SCENARIO_BY_ID[s.scenarioId] : undefined;
  const rules = sc?.rules;
  const rentMult = rules?.rentMult ?? 1;
  const rooms: Record<string, RoomStats> = {};
  const wingThemes: Record<string, StyleId | null> = {};
  let rent = 0;
  let tiles = 0;
  for (const id of rentedIds(s)) tiles += roomGeo(id).area;
  for (const id of s.leased) rent += lotInfo(id).lot.rent * rentMult;
  for (const sec of b.sections) {
    const here = roomsIn(sec.id), shows = here.filter(id => s.rooms[id].purpose === 'exhibit');
    let shared: StyleId | null = null;
    if (shows.length >= 2 && s.level >= UNLOCK.wingThemes) {
      const t = s.rooms[shows[0]].theme;
      // every gallery on the floor, each with something in it
      if (t && shows.every(id => s.rooms[id].theme === t && s.pieces.some(p => p.placement?.roomId === id))) shared = t;
    }
    wingThemes[sec.id] = shared;
    for (const id of here) rooms[id] = roomStats(s, id, shared ? WING_BONUS : 1, tiles);
  }
  const ids = Object.keys(rooms);
  // what the working rooms do for the museum: merely open is worth something, a fine one much more
  const service: Partial<Record<Purpose, number>> = {};
  for (const r of Object.values(rooms)) if (r.purpose && r.purpose !== 'exhibit' && r.works) service[r.purpose] = Math.min(1, (service[r.purpose] ?? 0) + 0.4 + 0.6 * r.service);

  // curators lift the rooms they look after: their own list, or the best rooms going
  const curated = new Set<string>();
  for (const m of working(s, 'curator')) {
    const own = m.rooms.filter(id => rooms[id]);
    const pool = own.length ? own : ids.filter(id => rooms[id].purpose === 'exhibit').sort((x, y) => rooms[y].base - rooms[x].base);
    let n = curatorReach(m);
    for (const id of pool) { if (n <= 0) break; if (curated.has(id)) continue; curated.add(id); n--; }
  }
  for (const id of curated) { rooms[id].curated = true; rooms[id].appeal *= CURATOR_BONUS; }

  // a guided route: each room gains or loses by what it leads to
  for (const [id, k] of Object.entries(routeLift(s))) if (rooms[id]) { rooms[id].led = k; rooms[id].appeal *= k; }

  // cleaning and watching, room by room
  const cleanCap: Record<string, number> = {}, share: Record<string, number> = {};
  const watch: Record<string, number> = {};
  for (const id of ids) {
    share[id] = tiles ? rooms[id].tiles / tiles : 0;
    cleanCap[id] = BASE_CLEAN * share[id];
    // your own eyes are enough for an ordinary small room, never for a fortune
    watch[id] = Math.min(1, tiles ? BASE_WATCH * TILES_PER_GUARD / tiles : 1) + rooms[id].devices;
  }
  // a security office ties the guards together
  const office = service.security || s.decor.some(d => d.decorId === 'security_desk' && d.old) ? OFFICE_BOOST : 1;
  for (const d of s.decor) if (d.decorId === 'bin' && cleanCap[d.placement.roomId] != null) cleanCap[d.placement.roomId] += BIN_CLEAN;
  for (const m of s.staffers) {
    if (m.role !== 'janitor' && m.role !== 'guard') continue;
    const list = beat(s, m, ids).filter(id => rooms[id]);
    let covered = 0;
    for (const id of list) covered += rooms[id].tiles;
    if (!covered) continue;
    const power = staffPower(m);
    for (const id of list) {
      if (m.role === 'janitor') cleanCap[id] += JANITOR_CAP * power * rooms[id].tiles / covered;
      else watch[id] += TILES_PER_GUARD * power * office / covered;
    }
  }
  let security = 0, dirt = 0;
  for (const id of ids) {
    rooms[id].security = safeIn(s, id) ? 1 : Math.min(1, watch[id] / rooms[id].watchNeed);
    security += rooms[id].security * share[id];
    dirt += rooms[id].dirt * share[id];
  }
  if (!ids.length) security = 1;

  let appeal = 0, wq = 0, wb = 0, displayed = 0;
  for (const rs of Object.values(rooms)) {
    appeal += rs.appeal;
    wq += rs.quality * rs.base; wb += rs.base;
    displayed += rs.pieces;
  }
  const satisfaction = wb > 0 ? wq / wb : 0;
  const fair = Math.max(1, Math.pow(appeal, 0.3));
  const r = s.ticket / fair;
  const priceFactor = Math.max(0, 1.5 - 0.5 * Math.pow(r, 1.5));
  const buzzMult = 0.75 + 0.0075 * s.buzz;
  const marketing = s.marketingDays > 0 ? 1.3 : 1, showing = showCrowd(s) * rivalPull(s);
  // a couple of objects is a curiosity; it takes a handful before people make the trip
  const sizeFactor = Math.min(1, 0.3 + 0.7 * displayed / FULL_SHOW);

  let boxes = 0, gifts = 0, cafes = 0, food = 0, seats = 0;
  const has: Record<string, boolean> = {};
  for (const d of s.decor) {
    const perk = DECOR_BY_ID[d.decorId]?.perk;
    if (perk === 'donations') boxes++;
    // a stand in the galleries earns a little; in a proper shop or café it counts towards the room instead
    else if (perk === 'gifts') { if (s.rooms[d.placement.roomId]?.purpose === 'exhibit') gifts++; }
    else if (perk === 'cafe') { if (s.rooms[d.placement.roomId]?.purpose === 'exhibit') cafes++; }
    else if (perk === 'food') food++;
    if (d.decorId === 'staff_room') seats += STAFF_ROOM_SEATS;
    if (d.decorId === 'locker' && rooms[d.placement.roomId]?.works) seats += LOCKER_SEATS;
    has[d.decorId] = true;
  }
  const done = (id: string) => s.research.done.includes(id);
  const draw = (p: Purpose, most: number) => most * Math.max(service[p] ?? 0, has[PURPOSES[p].retired ?? ''] ? 0.75 : 0);
  const services = 1 + draw('restroom', 0.05) + draw('cafe', 0.05) + draw('learning', 0.06) + draw('activities', 0.08) + (done('crowds') ? 0.06 : 0);
  const visitors = appeal <= 0 ? 0
    : VISITOR_K * Math.pow(appeal, 0.7) * b.footfall * buzzMult * priceFactor * marketing * showing * sizeFactor * services;

  let condSum = 0, worn = 0;
  for (const p of s.pieces) { const c = p.cond ?? 100; condSum += c; if (c < 60) worn++; }
  // a free museum is paid for at the donation box
  const generosity = (r <= 1 ? 1.5 - 0.5 * r : Math.max(0.3, 1 / (r * r))) * (rules?.freeEntry ? FREE_ENTRY_GIVING : 1);
  const donationPer = boxes > 0 ? fair * 0.22 * (0.4 + 0.9 * satisfaction) * generosity : 0;
  const shopPer = fair * (Math.min(0.45, 0.10 * Math.min(gifts, 3) + 0.4 * (service.shop ?? 0))
    + Math.min(0.76, 0.16 * Math.min(cafes, 2) + 0.22 * Math.min(food, 2) + 0.6 * (service.cafe ?? 0)));

  const priceMood = r <= 1 ? 1 + 0.1 * (1 - r) : Math.max(0.5, 1 - 0.4 * (r - 1));
  const buzzTarget = Math.min(100, 100 * (0.15 + 0.85 * satisfaction) * priceMood + (done('marketing') ? 8 : 0));
  const prestige = appeal * (0.8 + s.buzz / 250);

  // levels: prestige earns them, but a museum must also be equipped for each
  const prestigeLevel = levelFor(prestige);
  const waived = Math.max(sc?.level ?? 1, s.level);        // never lose a level, never re-earn a head start
  let level = Math.min(prestigeLevel, waived);
  for (let l = level + 1; l <= prestigeLevel; l++) {
    if ((LEVEL_REQS[l] ?? []).some(q => !reqMet(s, q, rooms))) break;
    level = l;
  }
  const upTo = Math.max(level, s.level) + 1;
  const nextReqs: ReqView[] = (LEVEL_REQS[upTo] ?? []).map(q => ({ text: q.text, met: reqMet(s, q, rooms), room: q.room, role: q.role }));

  let wagesPerDay = 0, researchRate = 0, restoreRate = 0;
  for (const m of s.staffers) wagesPerDay += payOf(s, m);
  for (const m of working(s, 'researcher')) researchRate += RESEARCH_PER_DAY * staffPower(m);
  for (const m of working(s, 'restorer')) restoreRate += RESTORE_PER_DAY * staffPower(m);
  // a well-kept workroom makes the work go faster
  researchRate *= 1 + 0.25 * (service.research ?? 0);
  restoreRate *= 1 + 0.25 * (service.workshop ?? 0);
  return {
    rooms, wingThemes, appeal, satisfaction, fair, priceRatio: r, priceFactor, visitors,
    donationPer, shopPer, prestige, level, prestigeLevel, nextReqs, rent, buzzTarget, displayed, boxes,
    pureStyle: pureStyleOf(s),
    tiles, cleanCap, share, dirt, security,
    avgCond: s.pieces.length ? condSum / s.pieces.length : 100, worn,
    wagesPerDay, services, service, researchRate, restoreRate, staffSeats: seats,
  };
}

function pureStyleOf(s: GameState): StyleId | null {
  let style: StyleId | null = null;
  for (const p of s.pieces) {
    if (!p.placement || !isHome(p, s.day)) continue;
    const st = art(p.artId).style;
    if (style === null) style = st;
    else if (style !== st) return null;
  }
  return style;
}

/* --- rankings ---------------------------------------------------------- */
export interface RankRow { id: string; name: string; city: string; league: string; prestige: number; you: boolean; }

export function rivalPrestige(id: string, day: number): number {
  const r = RIVALS.find(x => x.id === id)!;
  return Math.round(r.prestige + r.growth * day);
}
export function rankings(s: GameState, prestige: number): RankRow[] {
  const rows: RankRow[] = RIVALS.map(r => ({
    id: r.id, name: r.name, city: r.city, league: r.league,
    prestige: rivalPrestige(r.id, s.day), you: false,
  }));
  rows.push({ id: 'you', name: s.museumName, city: 'Your City', league: 'you', prestige: Math.round(prestige), you: true });
  rows.sort((a, b) => b.prestige - a.prestige);
  return rows;
}
export function playerRank(s: GameState, prestige: number): number {
  return rankings(s, prestige).findIndex(r => r.you) + 1;
}

/* --- fees ---------------------------------------------------------------- */
export const SELL_RATE = 0.55;
export const LOAN_RATE = 0.007;          // of value, per day
export const themeCost = (roomId: string) => Math.round(roomGeo(roomId).area * 20);
/** what a borrower will pay on: the full value of ordinary pieces, but only a slice of a masterpiece's */
const LOAN_CEILING = 200_000;
const loanBase = (v: number) => v <= LOAN_CEILING ? v : LOAN_CEILING * Math.pow(v / LOAN_CEILING, 0.45);
export const loanFee = (a: Artifact, days: number) => nice(loanBase(artValue(a)) * LOAN_RATE * days);
export const canWingTheme = (level: number) => level >= UNLOCK.wingThemes;
export { nice };
