/* ============================================================
   SCENARIOS — the campaign.
   Each scenario is a museum with its own building, starting
   collection and house rules. It is played for up to three stars:
   every star is a chapter with its own objectives, a story beat
   and a reward. One star opens the next museum; you can come back
   to any museum later to earn the rest.
   ============================================================ */
import type { StyleId } from './types';

export type Objective =
  /** `rooms` rooms that each hold only one style, with enough pieces and stars.
   *  With a `style`, every such room must be that style; without, each room needs its own theme set. */
  | { type: 'pureRooms'; rooms: number; style?: StyleId; minPieces: number; stars: number }
  | { type: 'roomStars'; stars: number }
  | { type: 'visitorsWeek'; count: number }
  /** money taken at the door in the last seven days */
  | { type: 'revenueWeek'; amount: number }
  /** money taken at the door while everything on show is one style */
  | { type: 'pureRevenue'; style: StyleId; amount: number }
  | { type: 'displayed'; count: number; style?: StyleId; minRarity?: number; source?: 'dig' }
  /** pieces on show from this many different traditions */
  | { type: 'styles'; count: number }
  | { type: 'rooms'; count: number }
  | { type: 'decor'; count: number }
  | { type: 'prestige'; amount: number }
  | { type: 'buzz'; amount: number }
  | { type: 'money'; amount: number }
  | { type: 'beat'; rivalId: string }
  /** `wings` floors or wings, each of at least `rooms` rooms sharing one theme */
  | { type: 'wingTheme'; rooms: number; wings?: number }
  /** things done since the scenario began */
  | { type: 'tally'; what: 'auctionsWon' | 'donors' | 'relics' | 'loansOut' | 'outdone'; count: number }
  /** shows put on here that earned at least so many stars */
  | { type: 'shows'; count: number; stars: number }
  /** halls standing in a wing of your own */
  | { type: 'halls'; count: number };

export interface StartPieces { count: number; weights: number[]; style?: StyleId; }

export interface Reward { money?: number; buzz?: number; piece?: { weights: number[]; style?: StyleId }; }

export interface StarDef {
  title: string;
  /** read out when this chapter is finished */
  done: string;
  objectives: Objective[];
  reward: Reward;
}

/** house rules that make a museum play differently */
export interface Rules {
  /** entry is free: no ticket income, but visitors give far more generously */
  freeEntry?: boolean;
  /** a grant paid every rent day */
  grantWeekly?: number;
  /** the auction houses will not deal with you */
  noAuctions?: boolean;
  /** donors come calling this many times as often */
  donorRate?: number;
  /** only these traditions ever come up for sale or donation */
  onlyStyles?: StyleId[];
  /** rent is multiplied by this */
  rentMult?: number;
  /** one line shown on the scenario page */
  note: string;
}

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
  rules?: Rules;
  stars: [StarDef, StarDef, StarDef];
}

const C = [1, 0, 0, 0, 0, 0], U = [0, 1, 0, 0, 0, 0], CU = [2, 1, 0, 0, 0, 0], UR = [0, 3, 1, 0, 0, 0],
  R = [0, 1, 3, 1, 0, 0], RE = [0, 0, 3, 2, 0, 0], E = [0, 0, 1, 3, 1, 0], L = [0, 0, 0, 1, 3, 0];

export const SCENARIOS: ScenarioDef[] = [
  /* 1 ---------------------------------------------------------- */
  {
    id: 'odile', name: 'Aunt Odile’s Shop', icon: '🗝️',
    brief: 'Turn a dusty shop into a little museum.',
    story: 'One room, two pieces and a rent book. Bram the caretaker will show you the ropes.',
    buildingId: 'shop', money: 2500, level: 1, starterPick: true, pieces: [],
    stars: [
      { title: 'Open for business',
        objectives: [{ type: 'displayed', count: 6 }, { type: 'decor', count: 4 }, { type: 'visitorsWeek', count: 100 }],
        done: '"People came. Actual people," says Bram. An old friend of your aunt’s drops off a parcel and a cheque.',
        reward: { money: 600, piece: { weights: CU } } },
      { title: 'A proper little museum',
        objectives: [{ type: 'roomStars', stars: 2.5 }, { type: 'tally', what: 'auctionsWon', count: 4 }, { type: 'visitorsWeek', count: 400 }, { type: 'shows', count: 1, stars: 2 }],
        done: 'The Courier prints three paragraphs and a photograph. Bram buys six copies.',
        reward: { money: 1500, buzz: 10 } },
      { title: 'The talk of Larkin Street',
        objectives: [{ type: 'rooms', count: 2 }, { type: 'prestige', amount: 600 }, { type: 'beat', rivalId: 'c3' }],
        done: 'You have passed Maple Street and the Old Mill both. Maple Street sends flowers. The card reads, through gritted teeth, "Well done."',
        reward: { money: 4000, piece: { weights: UR } } },
    ],
  },
  /* 2 ---------------------------------------------------------- */
  {
    id: 'renaissance', name: 'The Renaissance Room', icon: '⚜',
    brief: 'One patron, one era: nothing but Renaissance.',
    story: 'Signora Bellini will back you, on one condition: a proper Renaissance room. "Nothing modern near my Madonnas."',
    buildingId: 'shop', money: 4000, level: 2,
    pieces: [{ count: 2, weights: U, style: 'renaissance' }, { count: 2, weights: C }],
    focus: ['renaissance'],
    stars: [
      { title: 'The Signora’s condition',
        objectives: [{ type: 'pureRooms', rooms: 1, style: 'renaissance', minPieces: 6, stars: 2.5 }, { type: 'visitorsWeek', count: 300 }],
        done: 'The Signora walks the room twice, says nothing, and leaves an envelope on the till.',
        reward: { money: 2500, piece: { weights: R, style: 'renaissance' } } },
      { title: 'Paying its way',
        objectives: [{ type: 'pureRooms', rooms: 1, style: 'renaissance', minPieces: 10, stars: 3 }, { type: 'pureRevenue', style: 'renaissance', amount: 15000 }],
        done: '"It earns its keep. Good." She lends you something from her own drawing room.',
        reward: { money: 4000, piece: { weights: R, style: 'renaissance' } } },
      { title: 'A little Florence',
        objectives: [
          { type: 'pureRooms', rooms: 2, style: 'renaissance', minPieces: 8, stars: 3 },
          { type: 'displayed', count: 4, style: 'renaissance', minRarity: 2 },
          { type: 'prestige', amount: 1500 },
        ],
        done: 'The Signora has a brass plate made: "The Bellini Rooms". You did not ask for one. It stays.',
        reward: { money: 10000 } },
    ],
  },
  /* 3 ---------------------------------------------------------- */
  {
    id: 'tworooms', name: 'Two Rooms, Two Stories', icon: '🚪',
    brief: 'Open the back room and give each room its own subject.',
    story: 'Two donors, two passions, and neither will share a wall with the other. Each room must keep to one subject.',
    buildingId: 'shop', money: 5000, level: 2,
    pieces: [{ count: 3, weights: U, style: 'egyptian' }, { count: 3, weights: U, style: 'impressionism' }],
    focus: ['egyptian', 'impressionism'],
    stars: [
      { title: 'A wall between them',
        objectives: [{ type: 'rooms', count: 2 }, { type: 'pureRooms', rooms: 2, minPieces: 5, stars: 2 }],
        done: 'Both donors come to the opening. They stand in separate rooms and are perfectly happy.',
        reward: { money: 2500 } },
      { title: 'Two shows worth seeing',
        objectives: [{ type: 'pureRooms', rooms: 2, minPieces: 8, stars: 2.5 }, { type: 'visitorsWeek', count: 800 }, { type: 'shows', count: 2, stars: 2 }],
        done: 'Visitors have started arguing about which room is better. Bram is taking bets.',
        reward: { money: 5000, buzz: 10 } },
      { title: 'On tour',
        objectives: [
          { type: 'pureRooms', rooms: 2, minPieces: 12, stars: 3 },
          { type: 'tally', what: 'loansOut', count: 3 },
          { type: 'prestige', amount: 1600 },
        ],
        done: 'Other museums are asking to borrow your spares. You are a lender now. Odile would be unbearable.',
        reward: { money: 12000, piece: { weights: R } } },
    ],
  },
  /* 4 ---------------------------------------------------------- */
  {
    id: 'people', name: 'The People’s Gallery', icon: '🎈',
    brief: 'A free museum: no tickets, only goodwill.',
    story: 'The council offers the Loft and a small grant if entry is free for everyone, for ever. You live on the donation box.',
    buildingId: 'loft', money: 9000, level: 3,
    pieces: [{ count: 9, weights: UR }],
    rules: { freeEntry: true, grantWeekly: 1500, note: 'Free entry. No ticket income, but visitors give generously and the council pays a weekly grant.' },
    stars: [
      { title: 'Doors wide open',
        objectives: [{ type: 'visitorsWeek', count: 1200 }, { type: 'buzz', amount: 45 }, { type: 'revenueWeek', amount: 6000 }],
        done: 'The councillor counts heads at the door and looks relieved. The grant is renewed.',
        reward: { money: 4000 } },
      { title: 'Somewhere to linger',
        objectives: [{ type: 'visitorsWeek', count: 3000 }, { type: 'roomStars', stars: 3 }, { type: 'decor', count: 20 }],
        done: 'People bring sandwiches. People bring their mothers. The donation box needs emptying twice a day.',
        reward: { money: 9000, buzz: 10 } },
      { title: 'The whole town’s museum',
        objectives: [{ type: 'visitorsWeek', count: 6000 }, { type: 'buzz', amount: 75 }, { type: 'rooms', count: 3 }, { type: 'revenueWeek', amount: 45000 }],
        done: 'The council votes to make the arrangement permanent. Nobody votes against.',
        reward: { money: 25000, piece: { weights: RE } } },
    ],
  },
  /* 5 ---------------------------------------------------------- */
  {
    id: 'classical', name: 'Marble and Money', icon: '🏛',
    brief: 'Make a living from Classical antiquity alone.',
    story: 'The Loft’s landlord wants proof you can pay. Earn it with a purely Classical show: one stray piece and the day does not count.',
    buildingId: 'loft', money: 12000, level: 4,
    pieces: [{ count: 6, weights: UR, style: 'classical' }, { count: 2, weights: U }],
    focus: ['classical'],
    stars: [
      { title: 'Proof of income',
        objectives: [{ type: 'displayed', count: 12, style: 'classical' }, { type: 'pureRevenue', style: 'classical', amount: 20000 }],
        done: 'The landlord reads the ledger, grunts, and signs a longer lease.',
        reward: { money: 6000 } },
      { title: 'A temple of its own',
        objectives: [
          { type: 'pureRooms', rooms: 1, style: 'classical', minPieces: 14, stars: 3 },
          { type: 'pureRevenue', style: 'classical', amount: 100000 },
        ],
        done: 'A professor of archaeology asks, very politely, where you have been all her career.',
        reward: { money: 15000, piece: { weights: RE, style: 'classical' } } },
      { title: 'The marble standard',
        objectives: [
          { type: 'displayed', count: 8, style: 'classical', minRarity: 2 },
          { type: 'pureRevenue', style: 'classical', amount: 300000 },
          { type: 'rooms', count: 3 },
        ],
        done: 'The landlord now tells people he discovered you.',
        reward: { money: 40000 } },
    ],
  },
  /* 6 ---------------------------------------------------------- */
  {
    id: 'digs', name: 'Odile’s Notebooks', icon: '🗺️',
    brief: 'No auctions. Dig it up or charm it out of someone.',
    story: 'A row at Harringate & Cole has you barred from every saleroom in the country. Your aunt’s notebooks mark a dozen dig sites. Start packing.',
    buildingId: 'townhouse', money: 60000, level: 5,
    pieces: [{ count: 14, weights: R }],
    rules: { noAuctions: true, donorRate: 2.2, note: 'The auction houses are closed to you. Pieces come from expeditions and donors, who call more often.' },
    stars: [
      { title: 'Boots on the ground',
        objectives: [{ type: 'tally', what: 'relics', count: 4 }, { type: 'tally', what: 'donors', count: 2 }, { type: 'prestige', amount: 2000 }],
        done: 'Three crates, two gifts and a sunburn. The notebooks were right about everything.',
        reward: { money: 15000 } },
      { title: 'A room for the Nile',
        objectives: [
          { type: 'displayed', count: 8, source: 'dig' },
          { type: 'pureRooms', rooms: 1, style: 'egyptian', minPieces: 8, stars: 3 },
          { type: 'visitorsWeek', count: 4000 },
        ],
        done: 'Children press their noses to the cases. One asks if the mummy is "allowed out at night".',
        reward: { money: 30000, piece: { weights: RE, style: 'egyptian' } } },
      { title: 'What Odile never found',
        objectives: [
          { type: 'displayed', count: 14, source: 'dig' },
          { type: 'displayed', count: 1, source: 'dig', minRarity: 3 },
          { type: 'styles', count: 6 },
          { type: 'prestige', amount: 8000 },
        ],
        done: 'On the last page of the last notebook, in her handwriting: "Someone will finish this." Someone has.',
        reward: { money: 80000 } },
    ],
  },
  /* 7 ---------------------------------------------------------- */
  {
    id: 'floor', name: 'A Floor of One Mind', icon: '⛩',
    brief: 'Give whole floors to a single tradition.',
    story: 'A touring show needs a venue with a complete floor in one theme, and real treasures to anchor it.',
    buildingId: 'townhouse', money: 60000, level: 5,
    pieces: [{ count: 8, weights: R, style: 'asian' }, { count: 8, weights: UR }],
    focus: ['asian'],
    stars: [
      { title: 'Three rooms in tune',
        objectives: [{ type: 'wingTheme', rooms: 3 }, { type: 'roomStars', stars: 3 }, { type: 'visitorsWeek', count: 6000 }],
        done: 'The touring company measures the doorways, nods, and books the autumn.',
        reward: { money: 20000 } },
      { title: 'The full floor',
        objectives: [{ type: 'wingTheme', rooms: 4 }, { type: 'displayed', count: 5, minRarity: 3 }, { type: 'revenueWeek', amount: 150000 }, { type: 'shows', count: 1, stars: 3 }],
        done: 'The show sells out. So does the catalogue. So, briefly, does Bram’s patience.',
        reward: { money: 50000, piece: { weights: E } } },
      { title: 'Upstairs, another world',
        objectives: [{ type: 'wingTheme', rooms: 4, wings: 2 }, { type: 'displayed', count: 10, minRarity: 3 }, { type: 'prestige', amount: 14000 }],
        done: 'Two floors, two worlds, one staircase. Visitors come down looking as if they have travelled.',
        reward: { money: 120000 } },
    ],
  },
  /* 8 ---------------------------------------------------------- */
  {
    id: 'warehouse', name: 'Four Bays, Four Worlds', icon: '🚢',
    brief: 'Four vast bays, each its own museum.',
    story: 'The harbour board gives you the whole warehouse on one condition: four bays, four subjects, no muddle. And the rent is by the tide.',
    buildingId: 'warehouse', money: 120000, level: 6,
    pieces: [{ count: 22, weights: R }],
    stars: [
      { title: 'Two bays afloat',
        objectives: [{ type: 'pureRooms', rooms: 2, minPieces: 6, stars: 2.5 }, { type: 'visitorsWeek', count: 2500 }],
        done: 'The harbour master brings his whole family, twice.',
        reward: { money: 40000 } },
      { title: 'Four subjects, no muddle',
        objectives: [{ type: 'pureRooms', rooms: 4, minPieces: 6, stars: 3 }, { type: 'styles', count: 4 }, { type: 'prestige', amount: 6000 }],
        done: 'The board inspects all four bays and can find nothing to complain about. They look disappointed.',
        reward: { money: 90000, piece: { weights: E } } },
      { title: 'The harbour’s pride',
        objectives: [{ type: 'pureRooms', rooms: 4, minPieces: 10, stars: 3.5 }, { type: 'visitorsWeek', count: 20000 }, { type: 'revenueWeek', amount: 400000 }],
        done: 'Ships now sound their horns as they pass. It is very moving and extremely loud.',
        reward: { money: 250000 } },
    ],
  },
  /* 9 ---------------------------------------------------------- */
  {
    id: 'civic', name: 'The Imperial Question', icon: '🎩',
    brief: 'Overtake the grandest museum in the city, then keep going.',
    story: 'The Imperial City Museum has ruled this town for a century. You have the Civic building and a point to prove.',
    buildingId: 'civic', money: 500000, level: 7,
    pieces: [{ count: 30, weights: RE }],
    stars: [
      { title: 'Second to none in town',
        objectives: [{ type: 'beat', rivalId: 'c6' }, { type: 'rooms', count: 4 }, { type: 'visitorsWeek', count: 15000 }, { type: 'tally', what: 'outdone', count: 1 }],
        done: 'The Imperial’s director sends a note: "Enjoy it while it lasts." It will last.',
        reward: { money: 300000 } },
      { title: 'A wing with a name',
        objectives: [{ type: 'wingTheme', rooms: 3 }, { type: 'displayed', count: 2, minRarity: 4 }, { type: 'beat', rivalId: 'n1' }],
        done: 'A national paper calls you "the museum the capital should worry about".',
        reward: { money: 1000000, piece: { weights: L } } },
      { title: 'A national museum',
        objectives: [{ type: 'wingTheme', rooms: 3, wings: 2 }, { type: 'displayed', count: 4, minRarity: 4 }, { type: 'beat', rivalId: 'n3' }],
        done: 'The Imperial asks, stiffly, whether you would consider lending them something.',
        reward: { money: 1000000 } },
    ],
  },
  /* 10 --------------------------------------------------------- */
  {
    id: 'palace', name: 'For Odile', icon: '👑',
    brief: 'Fill a palace and take your place among the great museums.',
    story: 'The Grand Palace is yours. Somewhere your aunt is saying she told you so.',
    buildingId: 'palace', money: 15000000, level: 9,
    pieces: [{ count: 30, weights: RE }, { count: 25, weights: E }],
    rules: { rentMult: 0.5, note: 'The Crown wants its palace used: you pay half the usual rent.' },
    stars: [
      { title: 'Lights on in the palace',
        objectives: [{ type: 'rooms', count: 4 }, { type: 'roomStars', stars: 4 }, { type: 'visitorsWeek', count: 25000 }, { type: 'beat', rivalId: 'n1' }],
        done: 'The palace has not seen a queue like this since the coronation.',
        reward: { money: 3000000 } },
      { title: 'Treasures of state',
        objectives: [{ type: 'displayed', count: 4, minRarity: 4 }, { type: 'pureRooms', rooms: 2, minPieces: 8, stars: 4 }, { type: 'beat', rivalId: 'n2' }],
        done: 'Ambassadors ask for private tours. Bram gives them, in his own time, in his own way.',
        reward: { money: 8000000, piece: { weights: L } } },
      { title: 'A wonder of the world',
        objectives: [
          { type: 'displayed', count: 8, minRarity: 4 },
          { type: 'wingTheme', rooms: 4 },
          { type: 'beat', rivalId: 'n4' },
          { type: 'shows', count: 3, stars: 3 },
          { type: 'halls', count: 1 },
        ],
        done: 'On the wall of the Grand Hall hangs a small brass plate: "For Odile, who always said so."',
        reward: { money: 25000000 } },
    ],
  },
];
export const SCENARIO_BY_ID: Record<string, ScenarioDef> = Object.fromEntries(SCENARIOS.map(s => [s.id, s]));
export const MAX_STARS = SCENARIOS.length * 3;
