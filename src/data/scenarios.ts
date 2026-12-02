/* ============================================================
   SCENARIOS — the campaign. Each one is a fixed building with a
   starting collection and a set of objectives. Finish them all
   to win; fewer days earns a better medal.
   ============================================================ */
import type { StyleId } from './types';

export type Objective =
  /** `rooms` rooms that each hold only one style, with enough pieces and stars.
   *  With a `style`, every such room must be that style; without, each room needs its own theme set. */
  | { type: 'pureRooms'; rooms: number; style?: StyleId; minPieces: number; stars: number }
  | { type: 'roomStars'; stars: number }
  | { type: 'visitorsWeek'; count: number }
  /** money taken at the door on days when everything on show is one style */
  | { type: 'pureRevenue'; style: StyleId; amount: number }
  | { type: 'displayed'; count: number; style?: StyleId; minRarity?: number; source?: 'dig' }
  | { type: 'rooms'; count: number }
  | { type: 'prestige'; amount: number }
  | { type: 'buzz'; amount: number }
  | { type: 'beat'; rivalId: string }
  /** a whole floor or wing of at least `rooms` rooms sharing one theme */
  | { type: 'wingTheme'; rooms: number };

export interface StartPieces { count: number; weights: number[]; style?: StyleId; }

export interface ScenarioDef {
  id: string;
  name: string;
  icon: string;
  brief: string;            // one line on the scenario card
  story: string;            // the briefing card when it starts
  buildingId: string;
  money: number;
  level: number;            // starting museum level (what is unlocked)
  starterPick?: boolean;    // choose two starters instead of a preset collection
  pieces: StartPieces[];
  focus?: StyleId[];        // the market leans towards these traditions
  objectives: Objective[];
  gold: number;             // finish within this many days for gold
  silver: number;
}

const C = [1, 0, 0, 0, 0, 0], U = [0, 1, 0, 0, 0, 0], UR = [0, 3, 1, 0, 0, 0], R = [0, 1, 3, 1, 0, 0], RE = [0, 0, 3, 2, 0, 0];

export const SCENARIOS: ScenarioDef[] = [
  {
    id: 'odile', name: 'Aunt Odile’s Shop', icon: '🗝️',
    brief: 'Turn a dusty shop into a little museum.',
    story: 'One room, two pieces and a rent book. Fill the walls, dress the room and get the street talking.',
    buildingId: 'shop', money: 2500, level: 1, starterPick: true, pieces: [],
    objectives: [
      { type: 'displayed', count: 6 },
      { type: 'roomStars', stars: 2.5 },
      { type: 'visitorsWeek', count: 120 },
    ],
    gold: 24, silver: 40,
  },
  {
    id: 'renaissance', name: 'The Renaissance Room', icon: '⚜',
    brief: 'One room, one era: nothing but Renaissance.',
    story: 'A collector will back you if you can show a proper Renaissance room. Nothing else on those walls, mind.',
    buildingId: 'shop', money: 4000, level: 2,
    pieces: [{ count: 2, weights: U, style: 'renaissance' }, { count: 2, weights: C }],
    focus: ['renaissance'],
    objectives: [
      { type: 'pureRooms', rooms: 1, style: 'renaissance', minPieces: 6, stars: 3 },
      { type: 'visitorsWeek', count: 350 },
    ],
    gold: 22, silver: 38,
  },
  {
    id: 'tworooms', name: 'Two Rooms, Two Stories', icon: '🚪',
    brief: 'Open the back room and give each room its own theme.',
    story: 'Egypt in one room, Impressionists in the other, or any two themes you like. Each room must keep to its subject.',
    buildingId: 'shop', money: 5000, level: 2,
    pieces: [{ count: 3, weights: U, style: 'egyptian' }, { count: 3, weights: U, style: 'impressionism' }],
    focus: ['egyptian', 'impressionism'],
    objectives: [
      { type: 'rooms', count: 2 },
      { type: 'pureRooms', rooms: 2, minPieces: 5, stars: 2.5 },
      { type: 'prestige', amount: 450 },
    ],
    gold: 22, silver: 38,
  },
  {
    id: 'classical', name: 'Marble and Money', icon: '🏛',
    brief: 'Make a living from Classical antiquity alone.',
    story: 'The Loft’s landlord wants proof you can pay. Earn it with a purely Classical show: one stray piece and the day does not count.',
    buildingId: 'loft', money: 12000, level: 4,
    pieces: [{ count: 6, weights: UR, style: 'classical' }, { count: 2, weights: U }],
    focus: ['classical'],
    objectives: [
      { type: 'displayed', count: 14, style: 'classical' },
      { type: 'pureRevenue', style: 'classical', amount: 45000 },
    ],
    gold: 30, silver: 48,
  },
  {
    id: 'crowds', name: 'The Crowd Pleaser', icon: '👥',
    brief: 'Pack the Loft and get the whole town talking.',
    story: 'The Courier will run a feature if the queue reaches the canal. Make it a place people want to be.',
    buildingId: 'loft', money: 15000, level: 4,
    pieces: [{ count: 10, weights: UR }],
    objectives: [
      { type: 'visitorsWeek', count: 1200 },
      { type: 'buzz', amount: 50 },
      { type: 'roomStars', stars: 3 },
    ],
    gold: 40, silver: 65,
  },
  {
    id: 'digs', name: 'Odile’s Notebooks', icon: '🗺️',
    brief: 'Follow your aunt’s maps and bring Egypt home.',
    story: 'Her notebooks mark a dozen dig sites. Go and find what she never could, and give it a room of its own.',
    buildingId: 'townhouse', money: 60000, level: 5,
    pieces: [{ count: 14, weights: R }],
    focus: ['egyptian'],
    objectives: [
      { type: 'displayed', count: 5, source: 'dig' },
      { type: 'pureRooms', rooms: 1, style: 'egyptian', minPieces: 6, stars: 3 },
      { type: 'prestige', amount: 2500 },
    ],
    gold: 40, silver: 62,
  },
  {
    id: 'floor', name: 'A Floor of One Mind', icon: '⛩',
    brief: 'Give a whole floor to a single tradition.',
    story: 'A touring show needs a venue with a complete floor in one theme, and a few real treasures to anchor it.',
    buildingId: 'townhouse', money: 60000, level: 5,
    pieces: [{ count: 8, weights: R, style: 'asian' }, { count: 8, weights: UR }],
    focus: ['asian'],
    objectives: [
      { type: 'wingTheme', rooms: 4 },
      { type: 'displayed', count: 5, minRarity: 3 },
      { type: 'visitorsWeek', count: 9000 },
    ],
    gold: 35, silver: 55,
  },
  {
    id: 'warehouse', name: 'Four Bays, Four Worlds', icon: '🚢',
    brief: 'Four vast bays, each its own museum.',
    story: 'The harbour board gives you the whole warehouse on one condition: four bays, four subjects, no muddle.',
    buildingId: 'warehouse', money: 120000, level: 6,
    pieces: [{ count: 22, weights: R }],
    objectives: [
      { type: 'pureRooms', rooms: 4, minPieces: 6, stars: 2.5 },
      { type: 'visitorsWeek', count: 8000 },
      { type: 'prestige', amount: 5000 },
    ],
    gold: 60, silver: 95,
  },
  {
    id: 'civic', name: 'The Imperial Question', icon: '🎩',
    brief: 'Overtake the grandest museum in the city.',
    story: 'The Imperial City Museum has ruled this town for a century. You have the Civic building and a point to prove.',
    buildingId: 'civic', money: 500000, level: 7,
    pieces: [{ count: 30, weights: RE }],
    objectives: [
      { type: 'beat', rivalId: 'c6' },
      { type: 'wingTheme', rooms: 3 },
      { type: 'displayed', count: 1, minRarity: 4 },
      { type: 'visitorsWeek', count: 15000 },
    ],
    gold: 50, silver: 80,
  },
  {
    id: 'palace', name: 'For Odile', icon: '👑',
    brief: 'Fill a palace and take your place among the nation\u2019s museums.',
    story: 'The Grand Palace is yours. Somewhere your aunt is saying she told you so.',
    buildingId: 'palace', money: 6000000, level: 9,
    pieces: [{ count: 30, weights: RE }, { count: 25, weights: [0, 0, 1, 3, 1, 0] }],
    objectives: [
      { type: 'roomStars', stars: 4.5 },
      { type: 'displayed', count: 3, minRarity: 4 },
      { type: 'visitorsWeek', count: 25000 },
      { type: 'beat', rivalId: 'n2' },
    ],
    gold: 70, silver: 110,
  },
];
export const SCENARIO_BY_ID: Record<string, ScenarioDef> = Object.fromEntries(SCENARIOS.map(s => [s.id, s]));
