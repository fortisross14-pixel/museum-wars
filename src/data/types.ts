/* ============================================================
   TYPES — shared by data, engine, 3D view and UI.
   ============================================================ */

import type { Objective } from './scenarios';

/* --- art catalogue ------------------------------------------ */
export type ArtType = 'Painting' | 'Sculpture' | 'Manuscript' | 'Object';

export type StyleId =
  | 'egyptian' | 'classical' | 'medieval' | 'renaissance' | 'baroque'
  | 'asian' | 'romanticism' | 'impressionism' | 'modernism'
  | 'contemporary' | 'popculture' | 'precolumbian' | 'islamic';

export type RarityId =
  | 'common' | 'uncommon' | 'rare' | 'epic' | 'legend' | 'worldicon';

export interface StyleDef { id: StyleId; name: string; color: string; icon: string; }

export interface RarityBand {
  id: RarityId; name: string;
  min: number;      // inclusive score floor
  hex: string;      // UI colour
}

/** One catalogue entry. `score` drives rarity and appeal, `value`
 *  is the raw catalogue price (scaled by the engine). */
export interface Artifact {
  id: string;
  name: string;
  type: ArtType;
  style: StyleId;
  author: string;
  year: string;
  description: string;
  score: number;
  value: number;
  image: string;    // unused legacy field
}

/* --- geometry ------------------------------------------------ */
/** N = -z, S = +z, W = -x, E = +x. A tile (x,z) covers
 *  [x,x+1] x [z,z+1] on the ground plane. */
export type Side = 'N' | 'E' | 'S' | 'W';

export interface Rect { x: number; z: number; w: number; d: number; }

export interface DoorDef {
  x: number; z: number; side: Side;   // the edge of tile (x,z) on `side`
  to: string;                         // room id, or 'outside'
}

export interface RoomDef {
  id: string;
  name: string;
  rects: Rect[];          // union of rectangles, in section coordinates
  rent: number;           // weekly rent for this room
  doors: DoorDef[];
}

export interface SectionDef {
  id: string;
  name: string;           // 'Ground Floor', 'East Wing', ...
  kind: 'floor' | 'wing';
  rooms: RoomDef[];
}

export interface BuildingDef {
  id: string;
  name: string;
  district: string;
  blurb: string;
  footfall: number;       // street traffic multiplier
  levelReq: number;       // museum level needed to sign the lease
  deposit: number;        // one-off moving cost
  ground: string;         // outdoor ground colour
  sections: SectionDef[];
}

/* --- furniture: display stands, amenities, decoration ------------ */
export type DecorKind = 'floor' | 'wall';
/** display = holds pieces; comfort & hygiene = amenities; decor = looks; service = earns; staff = workplace */
export type DecorCat = 'display' | 'decor' | 'comfort' | 'hygiene' | 'service' | 'staff';
export interface DecorDef {
  id: string;
  name: string;
  kind: DecorKind;
  cat: DecorCat;
  cost: number;
  points: number;         // decoration / comfort / hygiene points, by category
  levelReq: number;
  size?: [number, number];        // floor footprint in tiles (width, depth) before turning; default 1x1
  scale?: [number, number, number];
  slots?: number;                 // display stands: how many pieces it holds
  holds?: 'small' | 'large';
  perk?: 'donations' | 'gifts' | 'cafe';
  blurb: string;
}

export interface FinishDef {
  id: string; name: string;
  tier: number;           // quality tier 0..3
  costPerTile: number;
  levelReq: number;
  color: string;          // main colour
  color2?: string;        // secondary colour (pattern)
}

/* --- live state ------------------------------------------------ */
/** Where something is.
 *  - floor: furniture, anchored at the lowest-x, lowest-z tile of its footprint, turned `rot` quarter turns
 *  - wall:  a painting or wall piece on the `side` edge of tile (x,z), covering `span` edges along the wall
 *  - slot:  a piece standing in slot `slot` of display stand `uid` */
export interface Placement {
  roomId: string;
  kind: 'floor' | 'wall' | 'slot';
  x: number; z: number;
  side?: Side;
  rot?: number;
  span?: number;
  uid?: number;
  slot?: number;
}

export type PieceSource = 'starter' | 'auction' | 'donation' | 'loan' | 'dig' | 'event';

export interface OwnedPiece {
  artId: string;
  source: PieceSource;
  acquiredDay: number;
  placement: Placement | null;      // null = in storage
  /** condition 0..100; it wears while on show and restorers bring it back */
  cond?: number;
  /** on loan TO us: the day it must go back to its lender */
  returnDay?: number;
  lender?: string;
  /** rented OUT by us: away until this day */
  awayUntil?: number;
  awayTo?: string;
}

export interface PlacedDecor {
  uid: number;
  decorId: string;
  placement: Placement;
}

export interface RoomState {
  id: string;
  rented: boolean;
  theme: StyleId | null;
  floor: string;          // FinishDef id
  wall: string;           // FinishDef id
  lighting: number;       // 0..2
}

/* --- market ----------------------------------------------------- */
export interface AuctionSale {
  id: number;
  houseId: string;
  day: number;            // the day the sale is held (open that day + next)
  lots: string[];         // artifact ids
  done: boolean;
}

export interface DonationOffer {
  id: number;
  donor: string;
  mood: string;           // flavour archetype id
  artId: string;
  expiresDay: number;
}

export interface LoanRequest {
  id: number;
  museum: string;
  artId: string;
  days: number;
  fee: number;
  expiresDay: number;
}

export interface Expedition {
  id: number;
  siteId: string;
  tier: number;           // 0..3
  returnDay: number;
}

export interface LedgerDay {
  day: number;
  visitors: number;
  tickets: number;
  donations: number;
  shop: number;
  loans: number;
  rent: number;
  wages: number;
  other: number;          // net of one-off income and spending
}

export interface Toast { id: number; kind: 'good' | 'bad' | 'info'; text: string; at: number; }

export interface NewsItem { day: number; kind: 'good' | 'bad' | 'info'; text: string; }

export interface GameEventCard {
  id: number;
  title: string;
  text: string;
  icon: string;
  artId?: string;         // a piece gained
  money?: number;         // cash gained (or lost if negative)
  buzz?: number;
}

export interface SideRequest {
  who: string;
  icon: string;
  text: string;
  objective: Objective;
  deadline: number;               // last day it can be met
  reward: { money?: number; buzz?: number };
}

export interface GameState {
  version: number;
  museumName: string;
  started: boolean;               // false until the starter pick is done
  money: number;
  day: number;                    // 1-based
  clock: number;                  // 0..1 through the current day
  speed: number;                  // 0 pause, 1, 2, 4
  buildingId: string;
  rooms: Record<string, RoomState>;
  pieces: OwnedPiece[];
  decor: PlacedDecor[];
  nextUid: number;
  ticket: number;
  autoTicket: boolean;            // keep the ticket at a fair price automatically
  buzz: number;                   // 0..100 word of mouth
  marketingDays: number;          // days of ad campaign left
  rentStrikes: number;            // consecutive weeks rent went unpaid
  gameOver: boolean;
  // market
  sales: AuctionSale[];
  donations: DonationOffer[];
  loanRequests: LoanRequest[];
  expeditions: Expedition[];
  eventCard: GameEventCard | null;
  // stats
  today: LedgerDay;
  ledger: LedgerDay[];            // finished days, newest last (capped)
  lifetimeVisitors: number;
  bestRank: number;
  news: NewsItem[];
  /** people on the payroll */
  staff: { janitors: number; guards: number; restorers: number };
  /** how dirty the museum is, 0 (spotless) to 1 */
  dirt: number;
  /** which generation of building layouts this save was made with */
  layoutRev: number;
  /** sandbox (free play) or a campaign scenario */
  mode: 'sandbox' | 'scenario';
  scenarioId: string | null;
  /** scenario bookkeeping: stars earned, ticked objectives of the current star, running counters */
  sc: { star: number; done: number[]; counters: Record<string, number>; seen: boolean; starDays: number[] };
  /** a timed side request from someone in town (both modes) */
  request: SideRequest | null;
  nextRequestDay: number;
  level: number;                  // last level announced
  lastEventDay: number;
  goalsDone: string[];
  counters: Record<string, number>;   // auctionsWon, relics, donors, loansOut, moves ...
}
