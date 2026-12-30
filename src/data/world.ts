/* ============================================================
   WORLD DATA — levels, rivals, auction houses, dig sites, donors.
   ============================================================ */
import type { Purpose, StyleId } from './types';
import { PURPOSES, PURPOSE_IDS } from './rooms';

/* --- museum levels (by prestige) ----------------------------- */
export const LEVELS = [0, 60, 150, 350, 800, 1800, 4000, 9000, 20000, 45000];
export const LEVEL_NAMES = [
  'Curiosity Shop', 'Local Gallery', 'Town Collection', 'City Gallery', 'Regional Museum',
  'Noted Museum', 'Major Museum', 'National Treasure', 'World Museum', 'Wonder of the World',
];
export function levelFor(prestige: number): number {
  let lv = 1;
  for (let i = 0; i < LEVELS.length; i++) if (prestige >= LEVELS[i]) lv = i + 1;
  return lv;
}

/** what each level unlocks, shown on level-up */
export const LEVEL_UNLOCKS: Record<number, string[]> = {
  2: ['Shows: pick an idea, hang it, read the review', 'Themed rooms: matching pieces earn +50%', 'Rent pieces out to other museums', 'Hire janitors and guards', 'New room: bathroom'],
  3: ['Expeditions', 'The County Saleroom', 'Rival shows: other museums compete for your crowd', 'New rooms: gift shop, staff room and research room', 'Researchers, who find better furniture for every room', 'Island cases', 'Security cameras'],
  4: ['The Artists\u2019 Loft', 'New rooms: café and workshop', 'Curators and restorers', 'Whole-floor themes'],
  5: ['Garden Square House', 'Harringate & Cole auctioneers', 'Alarm systems'],
  6: ['Dockside Warehouse', 'New rooms: learning room and security office', 'Grand expeditions'],
  7: ['The Civic Museum', 'The Belvedere Rooms', 'New room: activity room'],
  8: ['Legendary expeditions'],
  9: ['The Grand Palace', 'Land beside it for a wing of your own'],
  10: ['You are a Wonder of the World'],
};

/** what a museum must have, besides prestige, before it can reach a level */
export interface LevelReq { text: string; room?: Purpose; role?: 'curator' | 'researcher' | 'restorer' | 'janitor' | 'guard'; }
export const LEVEL_REQS: Record<number, LevelReq[]> = {
  3: [{ text: 'A working bathroom', room: 'restroom' }],
  4: [{ text: 'A gift shop', room: 'shop' }, { text: 'A staff room', room: 'staff' }],
  5: [{ text: 'A curator at a desk', role: 'curator' }],
  6: [{ text: 'A researcher at a bench', role: 'researcher' }],
  7: [{ text: 'A café', room: 'cafe' }, { text: 'A learning room', room: 'learning' }],
  8: [{ text: 'An activity room', room: 'activities' }, { text: 'A restorer at a bench', role: 'restorer' }],
};

export const UNLOCK = { themes: 2, loans: 2, expeditions: 3, wingThemes: 4 };

/* --- staff ------------------------------------------------------ */
export interface RoleDef {
  name: string; plural: string; icon: string; level: number;
  wages: [number, number, number];        // by skill
  desk?: string;                          // furniture they need to work at
  perDesk?: number;
  does: string;
}
export const ROLES: Record<'janitor' | 'guard' | 'restorer' | 'curator' | 'researcher', RoleDef> = {
  janitor: { name: 'Janitor', plural: 'Janitors', icon: '🧹', level: 2, wages: [25, 35, 50], does: 'Keeps their rooms clean.' },
  guard: { name: 'Guard', plural: 'Guards', icon: '🛡', level: 2, wages: [40, 55, 75], does: 'Watches their rooms for thieves and vandals.' },
  curator: { name: 'Curator', plural: 'Curators', icon: '🎓', level: 4, wages: [120, 160, 220], desk: 'curator_desk', perDesk: 1,
    does: 'Lifts the appeal of their rooms and can check where a piece really came from.' },
  restorer: { name: 'Restorer', plural: 'Restorers', icon: '🎨', level: 4, wages: [90, 120, 160], desk: 'restore_desk', perDesk: 1,
    does: 'Repairs worn and damaged pieces.' },
  researcher: { name: 'Researcher', plural: 'Researchers', icon: '🔬', level: 3, wages: [80, 120, 170], desk: 'research_desk', perDesk: 2,
    does: 'Brings in Insight, which pays for techniques and better furniture.' },
};
/** Everyone on the staff leads a team, and the teams grow with the museum: this many people, each paid the same. */
export const CREW = [1, 1, 1, 1, 1, 2, 4, 9, 30, 75, 160];
export const crewAt = (level: number) => CREW[Math.min(CREW.length - 1, Math.max(0, level))];
export const STAFF_NAMES = [
  'Odette', 'Ines', 'Tobias', 'Wren', 'Mateo', 'Priya', 'Kofi', 'Elin', 'Hugo', 'Saoirse', 'Dmitri', 'Yuki', 'Amara', 'Lucien',
  'Greta', 'Nadia', 'Jonas', 'Marisol', 'Edgar', 'Zofia', 'Idris', 'Colette', 'Rafael', 'Hattie', 'Anselm', 'Beatrix', 'Cyrus', 'Leona', 'Osric',
];
export const STAFF_TRAITS = ['Early riser', 'Hums while working', 'Knows everyone', 'Never late', 'Tea drinker', 'Quiet and thorough',
  'Tells long stories', 'Fond of the cats', 'Former sailor', 'Reads on breaks', 'Crossword fiend', 'Good with children'];

/* --- research ---------------------------------------------------- */
export interface ResearchDef {
  id: string; name: string; icon: string; cost: number; blurb: string;
  /** better furniture for this kind of room */
  room?: Purpose;
  /** the project that has to be finished first */
  after?: string;
}
/** two steps of better furniture for every kind of room: [name, points, name, points] */
const BETTER: Record<Purpose, [string, number, string, number]> = {
  exhibit: ['Modern Showcases', 60, 'Grand Galleries', 130],
  restroom: ['Better Bathrooms', 40, 'Luxury Bathrooms', 100],
  staff: ['Proper Breaks', 40, 'Games Corner', 90],
  shop: ['Better Browsing', 50, 'Fine Gifts', 120],
  cafe: ['Sit-down Café', 50, 'Ice Cream Parlour', 120],
  workshop: ['Modern Conservation', 60, 'X-ray Studio', 140],
  research: ['Specimen Room', 50, 'Electron Microscopy', 140],
  learning: ['Hands-on Learning', 70, 'Digital Classroom', 140],
  activities: ['Soft Play', 80, 'Big Adventures', 150],
  security: ['Radio Network', 80, 'Motion Sensing', 150],
};
export const RESEARCH: ResearchDef[] = [
  { id: 'conservation', name: 'Conservation Science', icon: '🧪', cost: 120, blurb: 'Pieces on show wear 40% more slowly.' },
  { id: 'crowds', name: 'Visitor Studies', icon: '🧭', cost: 100, blurb: 'Better signage and routes: 6% more visitors.' },
  { id: 'marketing', name: 'Audience Research', icon: '📣', cost: 100, blurb: 'Word of mouth settles 8 points higher.' },
  { id: 'fieldwork', name: 'Field Methods', icon: '⛏️', cost: 110, blurb: 'Two extra digs on every expedition.' },
  { id: 'provenance', name: 'Provenance Archive', icon: '📚', cost: 150, blurb: 'Donors call more often, and trust you more.' },
];
/** the furniture projects; what each one opens up is worked out from the catalogue */
export const ROOM_RESEARCH: ResearchDef[] = PURPOSE_IDS.flatMap(p => {
  const [a, ca, b, cb] = BETTER[p], thing = PURPOSES[p].name.toLowerCase(), id = 'room_' + p;
  return [
    { id: id + '1', name: a, icon: PURPOSES[p].icon, cost: ca, room: p, blurb: `Better furniture for your ${thing}.` },
    { id: id + '2', name: b, icon: PURPOSES[p].icon, cost: cb, room: p, after: id + '1', blurb: `The best furniture there is for your ${thing}.` },
  ];
});
/** period settings for each tradition are added by the decor catalogue */
export const SETTING_RESEARCH_COST = 60;

/* --- rival museums ------------------------------------------- */
export type League = 'city' | 'nation' | 'world';
export interface RivalDef {
  id: string; name: string; city: string; league: League;
  prestige: number;
  growth: number;        // prestige gained per day
}
export const RIVALS: RivalDef[] = [
  { id: 'c1', name: 'Rosewood Curios', city: 'Your City', league: 'city', prestige: 45, growth: 0.25 },
  { id: 'c2', name: 'Maple Street Gallery', city: 'Your City', league: 'city', prestige: 120, growth: 0.5 },
  { id: 'c3', name: 'The Old Mill Collection', city: 'Your City', league: 'city', prestige: 280, growth: 0.9 },
  { id: 'c4', name: 'Harborview Art Museum', city: 'Your City', league: 'city', prestige: 650, growth: 1.6 },
  { id: 'c5', name: 'The Beaumont Museum', city: 'Your City', league: 'city', prestige: 1500, growth: 2.5 },
  { id: 'c6', name: 'The Imperial City Museum', city: 'Your City', league: 'city', prestige: 3400, growth: 4 },
  { id: 'n1', name: 'Kunsthalle Aldermoor', city: 'Aldermoor', league: 'nation', prestige: 6000, growth: 5 },
  { id: 'n2', name: 'The Pemberton Institute', city: 'Pemberton', league: 'nation', prestige: 9000, growth: 6 },
  { id: 'n3', name: 'National Museum of Antiquities', city: 'Castleton', league: 'nation', prestige: 13000, growth: 7 },
  { id: 'n4', name: 'The Whitlock National Gallery', city: 'Fairhaven', league: 'nation', prestige: 19000, growth: 8 },
  { id: 'n5', name: 'The Royal Academy Museum', city: 'Brightwater', league: 'nation', prestige: 27000, growth: 9 },
  { id: 'w1', name: 'Museo del Prado', city: 'Madrid', league: 'world', prestige: 40000, growth: 5 },
  { id: 'w2', name: 'The Uffizi', city: 'Florence', league: 'world', prestige: 55000, growth: 5 },
  { id: 'w3', name: 'The Hermitage', city: 'St Petersburg', league: 'world', prestige: 75000, growth: 5 },
  { id: 'w4', name: 'The Vatican Museums', city: 'Vatican City', league: 'world', prestige: 100000, growth: 5 },
  { id: 'w5', name: 'The Metropolitan', city: 'New York', league: 'world', prestige: 135000, growth: 5 },
  { id: 'w6', name: 'The British Museum', city: 'London', league: 'world', prestige: 175000, growth: 5 },
  { id: 'w7', name: 'The Louvre', city: 'Paris', league: 'world', prestige: 230000, growth: 5 },
];
export const LEAGUE_NAME: Record<League, string> = { city: 'City', nation: 'National', world: 'World' };

/* --- auction houses ------------------------------------------ */
export interface HouseDef {
  id: string; name: string; blurb: string;
  levelReq: number;
  every: number;                 // days between sales
  lots: number;
  /** rarity weights: common, uncommon, rare, epic, legend, worldicon */
  weights: number[];
  fee: number;                   // paddle fee to attend
}
export const HOUSES: HouseDef[] = [
  { id: 'flea', name: 'Sunday Flea Market', blurb: 'Odds, ends and the occasional gem.',
    levelReq: 1, every: 2, lots: 3, weights: [80, 20, 0, 0, 0, 0], fee: 0 },
  { id: 'county', name: 'County Saleroom', blurb: 'Estate clearances and regional collections.',
    levelReq: 3, every: 3, lots: 3, weights: [20, 50, 28, 2, 0, 0], fee: 100 },
  { id: 'harringate', name: 'Harringate & Cole', blurb: 'An established house for serious collectors.',
    levelReq: 5, every: 4, lots: 3, weights: [0, 18, 50, 30, 2, 0], fee: 800 },
  { id: 'belvedere', name: 'The Belvedere Rooms', blurb: 'Where legends change hands.',
    levelReq: 7, every: 5, lots: 3, weights: [0, 0, 15, 50, 31, 4], fee: 8000 },
];
export const HOUSE_BY_ID: Record<string, HouseDef> = Object.fromEntries(HOUSES.map(h => [h.id, h]));

export const BIDDER_NAMES = [
  'Lady Ashcombe', 'Mr. Okafor', 'The Baroness', 'Dr. Lindqvist', 'Señor Vidal', 'Mme. Fontaine',
  'A phone bidder', 'Mr. Tanaka', 'The Colonel', 'Ms. Petrova', 'Old Mr. Finch', 'Count Orsini',
  'Mrs. Abernathy', 'Herr Vogel', 'Miss Chaudhry', 'The Maple Street buyer',
];

/* --- expeditions --------------------------------------------- */
export interface SiteDef {
  id: string; name: string; style: StyleId; icon: string; blurb: string;
}
export const SITES: SiteDef[] = [
  { id: 'nile', name: 'Nile Valley', style: 'egyptian', icon: '🏜️', blurb: 'Tombs under the sand.' },
  { id: 'aegean', name: 'Aegean Coast', style: 'classical', icon: '🏛️', blurb: 'Sunken temples and villas.' },
  { id: 'abbey', name: 'Northern Abbeys', style: 'medieval', icon: '🏰', blurb: 'Ruined cloisters and crypts.' },
  { id: 'silk', name: 'Silk Road', style: 'asian', icon: '⛰️', blurb: 'Caravan towns and cave shrines.' },
  { id: 'yucatan', name: 'Yucatán Jungle', style: 'precolumbian', icon: '🌴', blurb: 'Pyramids under the canopy.' },
  { id: 'persia', name: 'Persian Plateau', style: 'islamic', icon: '🕌', blurb: 'Lost palaces and bazaars.' },
];
export const SITE_BY_ID: Record<string, SiteDef> = Object.fromEntries(SITES.map(s => [s.id, s]));

export interface DigTierDef {
  name: string; cost: number; days: number; levelReq: number;
  size: number; digs: number; caches: number; rocks: number;
  /** rarity weights for the main relic */
  weights: number[];
}
export const DIG_TIERS: DigTierDef[] = [
  { name: 'Weekend Survey', cost: 450, days: 2, levelReq: 3, size: 5, digs: 8, caches: 2, rocks: 2,
    weights: [55, 45, 0, 0, 0, 0] },
  { name: 'Field Season', cost: 3200, days: 3, levelReq: 4, size: 6, digs: 9, caches: 3, rocks: 4,
    weights: [0, 55, 42, 3, 0, 0] },
  { name: 'Grand Expedition', cost: 45000, days: 4, levelReq: 6, size: 6, digs: 9, caches: 3, rocks: 5,
    weights: [0, 0, 55, 42, 3, 0] },
  { name: 'Legendary Quest', cost: 350000, days: 5, levelReq: 8, size: 7, digs: 10, caches: 4, rocks: 7,
    weights: [0, 0, 0, 60, 37, 3] },
];

/* --- donors --------------------------------------------------- */
export const DONOR_NAMES = [
  'Mrs. Pennyworth', 'Professor Achterberg', 'The Dowager Countess', 'Mr. Bellweather',
  'Aunt Clementine', 'Sir Reginald Fox', 'Mme. Delacroix', 'Dr. Nakamura', 'The Okonkwo family',
  'Captain Sørensen', 'Mrs. Iyer', 'Old Mr. Castellano', 'Lady Marchmont', 'Mr. Ferreira',
];
export const DONOR_MOODS = [
  { id: 'vain', line: 'I should like my name on a little brass plate.' },
  { id: 'fond', line: 'It hung in my mother’s hall. It deserves to be seen.' },
  { id: 'tidy', line: 'Frankly, I need the space in the attic.' },
  { id: 'wary', line: 'I will need to see how you look after things.' },
  { id: 'keen', line: 'I have been following your little museum with interest!' },
];

export const MUSEUM_BORROWERS = [
  'Maple Street Gallery', 'Harborview Art Museum', 'The Beaumont Museum', 'Kunsthalle Aldermoor',
  'The Pemberton Institute', 'The Whitlock National Gallery', 'a touring exhibition', 'a film production',
];

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/* --- the story ------------------------------------------------ */
export const INTRO = [
  { icon: '✉️', title: 'A letter from Aunt Odile',
    text: '"My dear, by the time you read this I shall be gone. I leave you my shop on Larkin Street, and what is left of my collection. It is not much. It was everything to me."' },
  { icon: '🗝️', title: 'The shop on Larkin Street',
    text: 'One dusty room, a donation box, and a rent book stamped PAID until Sunday. Bram, the caretaker, hands you the key. "She always said this place would be a museum one day."' },
  { icon: '🏛️', title: 'The neighbours',
    text: 'Across town the Imperial City Museum has never heard of you. Maple Street Gallery has, and sent a card: "Good luck. You will need it." Time to prove them wrong.' },
];
export const OPENING = { icon: '🧹', title: 'Opening day',
  text: 'Bram props the door open. "Two pieces is a curiosity, not a museum. Hang them up, let people in, and spend what comes through the door on more. A handful of pieces and they will start to talk about us."' };

/** a short story beat when the museum reaches a level */
export const STORY: Record<number, { icon: string; title: string; text: string }> = {
  2: { icon: '📮', title: 'Word gets round', text: 'A note under the door: "Lovely little place. My sister is coming Thursday." Bram has started calling it "the gallery".' },
  3: { icon: '🗺️', title: 'Odile\u2019s notebooks', text: 'In the back of a drawer Bram finds your aunt\u2019s field notebooks: maps, dig sites, half-finished plans. "She never had the money to go. You might."' },
  4: { icon: '💌', title: 'A card from Maple Street', text: '"We hear you are looking at the Loft. Ambitious." No signature. Bram pins it to the wall behind the till.' },
  5: { icon: '📰', title: 'In the papers', text: 'The Courier runs a column: "The shop that became a museum." Harringate & Cole send a catalogue, addressed to The Director.' },
  6: { icon: '🚢', title: 'Bigger things', text: 'A crate arrives too large for the door. "We are going to need a bigger building," says Bram, not for the first time.' },
  7: { icon: '🎩', title: 'The Imperial takes notice', text: 'The director of the Imperial City Museum visits, alone, and stays two hours. On the way out: "Your aunt would be insufferable about this."' },
  8: { icon: '🏅', title: 'A national name', text: 'School trips arrive by the coachload. Bram has a uniform now, and a staff of his own. He still locks up himself.' },
  9: { icon: '👑', title: 'An invitation', text: 'The Grand Palace stands empty and the city wants a tenant worthy of it. They ask for you by name.' },
  10: { icon: '🌍', title: 'A wonder of the world', text: 'On the wall of the Grand Hall hangs a small brass plate: "For Odile, who always said so."' },
};
