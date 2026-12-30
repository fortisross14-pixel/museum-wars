/* ============================================================
   TYPES — shared by data, engine, 3D view and UI.
   ============================================================ */

import type { HallId } from './wing';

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
  to: string;                         // a lot (or, in a live museum, a room), or 'outside'
}

/** A space for rent: bare floor. What it is divided into is up to the player. */
export interface LotDef {
  id: string;
  name: string;
  rects: Rect[];          // union of rectangles, in section coordinates
  rent: number;           // weekly rent for this space
  /** where a way through is cut when this space and its neighbour are both rented */
  doors: DoorDef[];
}

/** what a room is for */
export type Purpose =
  | 'exhibit' | 'restroom' | 'staff' | 'shop' | 'cafe'
  | 'workshop' | 'research' | 'learning' | 'activities' | 'security';

export interface SectionDef {
  id: string;
  name: string;           // 'Ground Floor', 'East Wing', ...
  kind: 'floor' | 'wing';
  lots: LotDef[];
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
  wallCost: number;       // what one tile's length of new wall costs here
  sections: SectionDef[];
}

/* --- furniture: display stands, amenities, decoration ------------ */
export type DecorKind = 'floor' | 'wall';
/** display = holds pieces; comfort & hygiene = amenities; decor = looks; service = earns; staff = workplace */
export type DecorCat = 'display' | 'decor' | 'comfort' | 'hygiene' | 'service' | 'staff' | 'facility' | 'security';
export interface DecorDef {
  id: string;
  name: string;
  kind: DecorKind;
  cat: DecorCat;
  cost: number;
  points: number;         // decoration / comfort / hygiene points, by category
  levelReq: number;
  size?: [number, number];        // floor footprint in metres (width, depth) before turning; default 1 x 1
  scale?: [number, number, number];
  slots?: number;                 // display stands: how many pieces it holds
  holds?: 'small' | 'large';
  perk?: 'donations' | 'gifts' | 'cafe' | 'food';
  /** security kit: how much watching it adds to its room (a guard on a small room is about 1) */
  watch?: number;
  /** a period setting: worth its full points only in a room with this theme */
  themed?: StyleId;
  /** made to stand free: it has no back to put against a wall */
  island?: boolean;
  /** the kinds of room it may stand in; left out = any room */
  rooms?: Purpose[];
  /** how much it adds to the running of the room it belongs in */
  gear?: number;
  /** no longer sold, but still at work in museums that have one */
  retired?: boolean;
  /** needs this research project before it can be bought */
  research?: string;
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
  /** the upper row, in a room hung salon fashion */
  row?: 1;
}
/** a way of hanging a gallery, other than the usual one (data/techniques) */
export type Way = 'opposites' | 'dark' | 'salon';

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
  /** bought on the quiet, and not what it seemed: stolen goods, or a forgery. Hidden until it comes out. */
  hot?: boolean;
  fake?: boolean;
  /** rented OUT by us: away until this day */
  awayUntil?: number;
  awayTo?: string;
}

export interface PlacedDecor {
  uid: number;
  decorId: string;
  placement: Placement;
  /** bought before rooms had uses: it may stay in an exhibit room */
  old?: boolean;
}

/** A room is any stretch of rented floor closed off by walls. The walls are what is saved;
 *  which tiles belong to which room is worked out from them (see engine/layout). */
export interface RoomState {
  id: string;
  section: string;
  name: string;
  /** the player chose the name, so changing the use leaves it alone */
  named?: boolean;
  /** null until the player says what it is for */
  purpose: Purpose | null;
  /** any one of its tiles: enough to find it again on the plan */
  at: { x: number; z: number };
  theme: StyleId | null;
  floor: string;          // FinishDef id
  wall: string;           // FinishDef id
  lighting: number;       // 0..2
  /** how it is hung, when not in the usual way */
  way?: Way;
  dirt: number;           // 0 spotless .. 1 filthy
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
  /** they heard what the show was missing */
  forShow?: true;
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
  show?: string;          // a piece pictured, but not (yet) gained
  sub?: string;           // a line under the title
  money?: number;         // cash gained (or lost if negative)
  buzz?: number;
  /** a decision to make: the card stays until one is chosen */
  choices?: { id: string; label: string; note?: string; disabled?: string }[];
  /** which event and stage this is, for the engine */
  key?: string;
  data?: Record<string, string | number>;
  /** a big moment: drawn with fanfare */
  fanfare?: 'level' | 'goal';
  list?: string[];        // bullet points, e.g. what a level unlocks
}

export type Role = 'janitor' | 'guard' | 'restorer' | 'curator' | 'researcher';
export interface Staffer {
  id: number;
  role: Role;
  name: string;
  skill: number;          // 1..3
  wage: number;           // per day
  rooms: string[];        // rooms they keep to; empty = the whole museum
  morale: number;         // 0..100
  trait: string;
  hiredDay?: number;
  /** a room they were sent to today, on top of their usual rounds */
  at?: string;
  /** the day they last answered a call-out */
  sentDay?: number;
}

/** one thing a brief asks of a show */
export type Want =
  | { type: 'link'; kind?: 'maker' | 'era' | 'tradition' | 'opposites'; n: number }
  | { type: 'worlds' | 'stands' | 'walls' | 'fresh' | 'many' | 'route'; n: number }
  | { type: 'only'; style: StyleId }
  | { type: 'centre'; style?: StyleId }
  | { type: 'pieces'; style: StyleId; n: number }
  | { type: 'span' | 'ages'; years: number }
  | { type: 'few'; max: number; each?: boolean }
  | { type: 'each' | 'dark' };
/** what someone in town would like to see */
export interface Brief {
  key: string; icon: string; title: string;
  who: string; say: string;
  rooms: number;
  wants: Want[];
  /** paid in full for three stars */
  money: number;
  /** it asked for something the collection did not have */
  stretch: boolean;
}
export interface Show {
  brief: Brief;
  rooms: string[];
  phase: 'prepare' | 'open' | 'held';
  /** the day the doors open, and the day it comes down */
  opens: number; ends: number;
  /** the opening has been put off once */
  late?: boolean;
  door: 'usual' | 'all' | 'private';
  /** sums over the evenings so far: marks, each want, the hanging */
  evenings: number; marks: number; kept: number[]; hung: number;
  visitors: number; takings: number;
  /** a gala on opening night */
  gala?: true;
  /** masterpieces other museums would lend for it, and the one that came */
  lend?: string[]; lent?: string;
  /** evenings a rival's show was open too: how many, whose, their mark and the sum of yours */
  versus?: { id: string; title: string; mark: number; nights: number; mine: number };
  /** where everything hung when the idea was picked, to put it back afterwards */
  before: Record<string, Placement>;
  /** and how each gallery was hung, where not as usual */
  ways?: Record<string, Way>;
}
export interface ShowResult {
  key: string; icon: string; title: string; day: number;
  stars: number; score: number; visitors: number;
  /** what you asked of yourself, for a brief of your own */
  asked?: string[];
}
/** the review waiting to be read */
export interface Review extends ShowResult {
  who: string; takings: number;
  wants: { text: string; k: number }[];
  hang: number;
  door: Show['door'];
  star: string | null;            // the centrepiece
  line: string;
  money: number; buzz: number;
  guest?: { donor: string; artId: string };
  best: boolean;
  /** goodwill earned, and what it taught */
  favour?: number; insight?: number;
  versus?: { id: string; mark: number; mine: number; won: boolean };
}
/** another museum's show: it draws people away, and its buyers want the same pieces */
export interface RivalShow { id: string; style: StyleId; icon: string; title: string; from: number; until: number; mark: number }
/** a finished show on the road */
export interface Tour {
  title: string; icon: string; to: string;
  ids: string[]; back: number; money: number; wear: number;
  /** where each piece hung before, to put it back */
  was: Record<string, Placement>;
}

/** a hall on one of the plots of your own wing: open from the morning of `ready` */
export interface Hall { kind: HallId; ready: number }
/** a masterpiece bought from its owner, on its way */
export interface Deal { artId: string; day: number }

export interface GameState {
  version: number;
  museumName: string;
  started: boolean;               // false until the starter pick is done
  /** the practice room's throwaway museum: no clock, and never saved */
  practice?: true;
  money: number;
  day: number;                    // 1-based
  clock: number;                  // 0..1 through the current day
  speed: number;                  // 0 pause, 1, 2, 4
  buildingId: string;
  rooms: Record<string, RoomState>;
  /** the spaces under rent */
  leased: string[];
  /** walls ('w') and doorways ('d') the player has put up, by section and tile edge */
  walls: Record<string, Record<string, 'w' | 'd'>>;
  pieces: OwnedPiece[];
  decor: PlacedDecor[];
  nextUid: number;
  ticket: number;
  autoTicket: boolean;            // off unless the player asks: keep the ticket at a fair price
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
  /** cards waiting their turn behind the one on screen */
  cardQueue: GameEventCard[];
  // stats
  today: LedgerDay;
  ledger: LedgerDay[];            // finished days, newest last (capped)
  lifetimeVisitors: number;
  bestRank: number;
  news: NewsItem[];
  /** the people who work here, and those available to hire */
  staffers: Staffer[];
  candidates: Staffer[];
  /** Insight in hand (`points`) and the projects it has paid for */
  research: { points: number; done: string[] };
  /** goodwill among museums, 0..6: earned by good reviews only */
  favour: number;
  /** kinds of link seen here before: each new one brings Insight */
  known: string[];
  /** techniques in use here, and how many more may be brought from other museums for nothing */
  techs: string[];
  bring: number;
  /** the order in which rooms are visited, once there is a guided route */
  route: string[];
  rival: RivalShow | null;
  /** the day the next rival show is announced */
  rivalNext: number;
  tour: Tour | null;
  /** the wing beside the palace, and what has been built on it. It is yours, even after moving away. */
  wing: { name: string; halls: Record<string, Hall> };
  deal: Deal | null;
  /** which generation of building layouts this save was made with */
  layoutRev: number;
  /** sandbox (free play) or a campaign scenario */
  mode: 'sandbox' | 'scenario';
  scenarioId: string | null;
  /** scenario bookkeeping: stars earned, ticked objectives of the current star, running counters */
  sc: { star: number; done: number[]; counters: Record<string, number>; seen: boolean; starDays: number[] };
  /** the show being prepared, open, or held over; the ideas for the next one; the ones there have been */
  show: Show | null;
  briefs: Brief[];
  briefsDay: number;
  shows: ShowResult[];
  review: Review | null;
  /** last show's centrepieces, and every piece that has been in a show */
  tired: string[];
  shownIds: string[];
  level: number;                  // last level announced
  lastEventDay: number;
  goalsDone: string[];
  counters: Record<string, number>;   // auctionsWon, relics, donors, loansOut, moves ...
}
