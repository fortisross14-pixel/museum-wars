/* ============================================================
   ECONOMY — prices, appeal, room quality and museum-wide stats.
   Pure functions over the game state.
   ============================================================ */
import type { Artifact, GameState, OwnedPiece, StyleId } from '../data/types';
import { ARTIFACT_BY_ID } from '../data/artifacts';
import { BUILDING_BY_ID } from '../data/buildings';
import { DECOR_BY_ID, FLOOR_BY_ID, WALL_BY_ID } from '../data/decor';
import { levelFor, RIVALS, UNLOCK } from '../data/world';
import { floorSize } from '../data/styles';
import { SCENARIO_BY_ID } from '../data/scenarios';
import { roomGeo, allRooms } from './layout';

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

/** market value of a piece */
export function artValue(a: Artifact): number {
  const s = a.score;
  const base = 12 * Math.pow(s + 5, 1.75) * (1 + Math.pow(s / 120, 3));
  return Math.max(60, nice(base * (0.85 + hash(a.id) * 0.35)));
}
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
   see a painting in a room that is pleasant to be in.               */
export interface RoomStats {
  roomId: string;
  tiles: number;
  pieces: number;
  matching: number;         // pieces that match the room theme
  base: number;             // art points: appeal incl. theme and condition
  /** decoration 0..1, from furnishing (objects) and finish (floor, walls, light) */
  decor: number; furnishing: number; finish: number;
  /** amenities 0..1, from seating, hygiene, cleanliness and space to walk */
  amenity: number; comfort: number; hygiene: number; clean: number; space: number;
  wing: number;             // wing/floor theme bonus
  appeal: number;
  artStars: number;         // 0..3
  bonusStars: number;       // 0..2, never more than the art has earned
  quality: number;          // 0..1 how good the room is overall
  stars: number;            // 0..5 in halves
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
/** the most that decoration and amenities can add to a room's art */
export const DECOR_BONUS = 0.4;
export const AMENITY_BONUS = 0.3;
/** a worn piece draws less: full appeal at 100, a bit over half at 0 */
export const condFactor = (cond: number | undefined) => 0.55 + 0.45 * Math.min(100, Math.max(0, cond ?? 100)) / 100;

export function roomStats(s: GameState, roomId: string, wing = 1): RoomStats {
  const geo = roomGeo(roomId);
  const rs = s.rooms[roomId];
  const tiles = geo.tiles.length;
  let base = 0, pieces = 0, matching = 0, units = 0;
  for (const p of s.pieces) {
    if (!p.placement || p.placement.roomId !== roomId || !isHome(p, s.day)) continue;
    const a = art(p.artId);
    let f = 1;
    if (rs.theme) {
      if (a.style === rs.theme) { f = THEME_MATCH; matching++; } else f = THEME_MISS;
    }
    base += pieceAppeal(a) * f * condFactor(p.cond);
    pieces++;
    units += p.placement.kind === 'wall' ? (p.placement.span ?? 1) : floorSize(a) === 'large' ? 2 : 1;
  }
  let decorPts = 0, comfortPts = 0, hygienePts = 0, floorUsed = 0;
  const seen: Record<string, number> = {};
  for (const d of s.decor) {
    if (d.placement.roomId !== roomId) continue;
    const def = DECOR_BY_ID[d.decorId];
    if (!def) continue;
    if (def.kind === 'floor') { const [w, dd] = def.size ?? [1, 1]; floorUsed += w * dd; }
    if (def.cat === 'comfort') comfortPts += def.points;
    else if (def.cat === 'hygiene') hygienePts += def.points;
    else if (def.points > 0) {
      const n = seen[d.decorId] ?? 0;
      seen[d.decorId] = n + 1;
      decorPts += def.points * Math.pow(0.85, n);     // repeats count for a little less
    }
  }
  const furnishing = 1 - Math.exp(-decorPts / (tiles * 0.4));
  const finish = Math.min(1, ((FLOOR_BY_ID[rs.floor]?.tier ?? 0) + (WALL_BY_ID[rs.wall]?.tier ?? 0) + rs.lighting * 1.5) / 9);
  const decor = 0.6 * furnishing + 0.4 * finish;

  const comfort = Math.min(1, comfortPts / (tiles * 0.1));
  const hygiene = Math.min(1, hygienePts / (tiles * 0.06));
  const clean = 1 - Math.min(1, Math.max(0, s.dirt ?? 0));
  const free = 1 - floorUsed / tiles;
  const space = Math.min(1, Math.max(0, (free - 0.3) / 0.3));
  const amenity = 0.3 * comfort + 0.2 * hygiene + 0.3 * clean + 0.2 * space;

  const appeal = base * (1 + DECOR_BONUS * decor + AMENITY_BONUS * amenity) * wing;
  const artStars = 3 * Math.min(1, units / Math.max(4, tiles * 0.22));
  const bonusStars = Math.min(artStars, decor + amenity);
  const total = artStars + bonusStars;
  return {
    roomId, tiles, pieces, matching, base, decor, furnishing, finish, amenity, comfort, hygiene, clean, space, wing,
    appeal, artStars, bonusStars, quality: total / 5, stars: Math.round(total * 2) / 2,
  };
}

/* --- staff -------------------------------------------------------- */
export const WAGES = { janitors: 30, guards: 45, restorers: 110 } as const;
export const STAFF_LEVEL = { janitors: 2, guards: 2, restorers: 4 } as const;
/** visitors a day the museum can clean up after */
export const cleanCapacity = (janitors: number, bins: number) => 60 + janitors * 300 + bins * 40;
/** rented floor tiles one guard can watch */
export const TILES_PER_GUARD = 110;
/** condition points a restorer brings back each day */
export const RESTORE_PER_DAY = 14;

/* --- museum stats --------------------------------------------------- */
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
  level: number;
  rent: number;             // weekly
  buzzTarget: number;
  displayed: number;
  boxes: number;
  /** the one style everything on show shares, or null when mixed or empty */
  pureStyle: StyleId | null;
  tiles: number;            // rented floor tiles
  cleanCap: number;         // visitors a day that can be cleaned up after
  security: number;         // 0..1 how well the building is watched
  guardsNeeded: number;     // guards for full cover
  desks: number;            // restoration benches placed
  avgCond: number;          // average condition of the collection
  worn: number;             // pieces below 60 condition
  wagesPerDay: number;
}

let cache: { key: string; stats: MuseumStats } | null = null;

export function museumStats(s: GameState, layoutVersion: number): MuseumStats {
  const key = [layoutVersion, s.day, s.ticket, Math.round(s.buzz * 4), s.marketingDays > 0 ? 1 : 0, s.buildingId,
    Math.round((s.dirt ?? 0) * 40), s.staff.janitors, s.staff.guards, s.staff.restorers].join('|');
  if (cache && cache.key === key) return cache.stats;
  const stats = computeStats(s);
  cache = { key, stats };
  return stats;
}

export function computeStats(s: GameState): MuseumStats {
  const b = BUILDING_BY_ID[s.buildingId];
  const rules = s.mode === 'scenario' && s.scenarioId ? SCENARIO_BY_ID[s.scenarioId]?.rules : undefined;
  const rentMult = rules?.rentMult ?? 1;
  const rooms: Record<string, RoomStats> = {};
  const wingThemes: Record<string, StyleId | null> = {};
  let rent = 0;
  for (const sec of b.sections) {
    const rented = sec.rooms.filter(r => s.rooms[r.id]?.rented);
    let shared: StyleId | null = null;
    if (rented.length >= 2 && s.level >= UNLOCK.wingThemes) {
      const t = s.rooms[rented[0].id].theme;
      if (t && rented.every(r => s.rooms[r.id].theme === t)) shared = t;
    }
    wingThemes[sec.id] = shared;
    for (const r of rented) {
      rooms[r.id] = roomStats(s, r.id, shared ? WING_BONUS : 1);
      rent += r.rent * rentMult;
    }
  }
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
  const marketing = s.marketingDays > 0 ? 1.3 : 1;
  // a couple of objects is a curiosity; it takes a handful before people make the trip
  const sizeFactor = Math.min(1, 0.3 + 0.7 * displayed / FULL_SHOW);
  const visitors = appeal <= 0 ? 0
    : VISITOR_K * Math.pow(appeal, 0.7) * b.footfall * buzzMult * priceFactor * marketing * sizeFactor;

  let boxes = 0, gifts = 0, cafes = 0, bins = 0, desks = 0;
  for (const d of s.decor) {
    const perk = DECOR_BY_ID[d.decorId]?.perk;
    if (perk === 'donations') boxes++;
    else if (perk === 'gifts') gifts++;
    else if (perk === 'cafe') cafes++;
    if (d.decorId === 'bin') bins++;
    else if (d.decorId === 'restore_desk') desks++;
  }
  let tiles = 0;
  for (const rs of Object.values(rooms)) tiles += rs.tiles;
  const need = Math.max(0.6, tiles / TILES_PER_GUARD);
  const security = Math.min(1, (0.6 + s.staff.guards) / need);
  let condSum = 0, worn = 0;
  for (const p of s.pieces) { const c = p.cond ?? 100; condSum += c; if (c < 60) worn++; }
  // a free museum is paid for at the donation box
  const generosity = (r <= 1 ? 1.5 - 0.5 * r : Math.max(0.3, 1 / (r * r))) * (rules?.freeEntry ? FREE_ENTRY_GIVING : 1);
  const donationPer = boxes > 0 ? fair * 0.22 * (0.4 + 0.9 * satisfaction) * generosity : 0;
  const shopPer = fair * (0.10 * Math.min(gifts, 3) + 0.16 * Math.min(cafes, 2));

  const priceMood = r <= 1 ? 1 + 0.1 * (1 - r) : Math.max(0.5, 1 - 0.4 * (r - 1));
  const buzzTarget = Math.min(100, 100 * (0.15 + 0.85 * satisfaction) * priceMood);
  const prestige = appeal * (0.8 + s.buzz / 250);
  return {
    rooms, wingThemes, appeal, satisfaction, fair, priceRatio: r, priceFactor, visitors,
    donationPer, shopPer, prestige, level: levelFor(prestige), rent, buzzTarget, displayed, boxes,
    pureStyle: pureStyleOf(s),
    tiles, cleanCap: cleanCapacity(s.staff.janitors, bins), security, guardsNeeded: Math.max(0, Math.ceil(need - 0.6)),
    desks, avgCond: s.pieces.length ? condSum / s.pieces.length : 100, worn,
    wagesPerDay: s.staff.janitors * WAGES.janitors + s.staff.guards * WAGES.guards + s.staff.restorers * WAGES.restorers,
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
export const themeCost = (roomId: string) => roomGeo(roomId).tiles.length * 20;
export const loanFee = (a: Artifact, days: number) => nice(artValue(a) * LOAN_RATE * days);
export const marketingCost = (st: MuseumStats) => Math.max(200, nice(st.visitors * st.fair * 1.2));
export const canWingTheme = (level: number) => level >= UNLOCK.wingThemes;
export const totalTiles = (s: GameState) =>
  allRooms(BUILDING_BY_ID[s.buildingId]).filter(r => s.rooms[r.id]?.rented)
    .reduce((n, r) => n + roomGeo(r.id).tiles.length, 0);
export { nice };
