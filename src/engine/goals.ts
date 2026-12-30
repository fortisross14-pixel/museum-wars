/* ============================================================
   GOALS — a guided chain of small targets with cash rewards.
   Completed strictly in order; the first open one is shown.
   ============================================================ */
import type { GameState } from '../data/types';
import type { MuseumStats } from './econ';
import { rankings } from './econ';
import type { Purpose } from '../data/types';
import { DECOR_BY_ID } from '../data/decor';

export interface Goal {
  id: string;
  text: string;
  hint: string;
  reward: number;
  done: (s: GameState, st: MuseumStats) => boolean;
}

const count = (s: GameState, k: string) => s.counters[k] ?? 0;
/** a room of this kind up and running */
const runs = (st: MuseumStats, p: Purpose) => Object.values(st.rooms).some(r => r.purpose === p && r.works);
const beats = (s: GameState, st: MuseumStats, rivalId: string) => {
  const rows = rankings(s, st.prestige);
  return rows.findIndex(r => r.you) < rows.findIndex(r => r.id === rivalId);
};

const has = (s: GameState, decorId: string) => s.decor.some(d => d.decorId === decorId);
const cat = (s: GameState, c: string) => s.decor.some(d => DECOR_BY_ID[d.decorId]?.cat === c);
const starRoom = (st: MuseumStats, n: number) => Object.values(st.rooms).some(r => r.stars >= n);

export const GOALS: Goal[] = [
  { id: 'stand', text: 'Buy a display stand', hint: 'Open Decorate → Stands and put a Pedestal down. Paintings hang on walls; everything else needs a stand.',
    reward: 100, done: (s, st) => cat(s, 'display') || st.displayed >= 2 },
  { id: 'place', text: 'Put both starter pieces on display', hint: 'Open Collection, pick a piece, then tap where you want it and press Place.',
    reward: 100, done: (_s, st) => st.displayed >= 2 },
  { id: 'open', text: 'Open the doors: welcome 10 visitors', hint: 'Press ▶ at the top to start the day.',
    reward: 100, done: s => s.lifetimeVisitors >= 10 },
  { id: 'decor', text: 'Buy a decoration or a bench', hint: 'Open Decorate → Furniture. Nicer rooms draw more visitors.',
    reward: 100, done: s => cat(s, 'decor') || cat(s, 'comfort') || cat(s, 'hygiene') },
  { id: 'auction', text: 'Win a piece at auction', hint: 'Open Get art → Auctions. The flea market is cheap.',
    reward: 200, done: s => count(s, 'auctionsWon') >= 1 },
  { id: 'five', text: 'Have 5 pieces on display', hint: 'Auctions, donors and luck all help.',
    reward: 300, done: (_s, st) => st.displayed >= 5 },
  { id: 'stars', text: 'Get a room to 2 stars', hint: 'Fill the room with art first. Decoration, seating and a clean floor add the rest.',
    reward: 300, done: (_s, st) => starRoom(st, 2) },
  { id: 'lvl2', text: 'Reach level 2', hint: 'More and better pieces raise your prestige.',
    reward: 300, done: s => s.level >= 2 },
  { id: 'theme', text: 'Give a room a theme', hint: 'Tap the room name. Matching pieces get +50%.',
    reward: 400, done: s => count(s, 'themes') >= 1 },
  { id: 'hire', text: 'Hire your first member of staff', hint: 'Museum → Staff. A janitor keeps the floors clean.',
    reward: 300, done: s => s.staffers.length >= 1 || count(s, 'hired') >= 1 },
  { id: 'walls', text: 'Build a room of your own', hint: 'Tap Build and drag a box on the floor. The walls go up round it, with a doorway.',
    reward: 300, done: s => count(s, 'roomsBuilt') >= 1 || s.level >= 3 },
  { id: 'restroom', text: 'Open a bathroom', hint: 'Tap Build, pick Bathroom and drag its size. Then place a bath stall and a hand basin. The museum cannot reach level 3 without one.',
    reward: 600, done: (s, st) => runs(st, 'restroom') || s.level >= 3 },
  { id: 'lvl3', text: 'Reach level 3', hint: 'Keep collecting.',
    reward: 600, done: s => s.level >= 3 },
  { id: 'room2', text: 'Rent more space', hint: 'Tap the dark floor next door. What you build on it is up to you.',
    reward: 500, done: s => s.leased.length >= 2 || count(s, 'moves') >= 1 },
  { id: 'stars3', text: 'Get a room to 3 stars', hint: 'A room can only rate as high as its best piece deserves: it takes a Rare one to reach 3 stars.',
    reward: 800, done: (_s, st) => starRoom(st, 3) },
  { id: 'dig', text: 'Bring a relic home from an expedition', hint: 'Get art → Expeditions.',
    reward: 800, done: s => count(s, 'relics') >= 1 },
  { id: 'donor', text: 'Win over a donor', hint: 'Get art → Donors, when one comes calling.',
    reward: 800, done: s => count(s, 'donors') >= 1 },
  { id: 'loan', text: 'Rent a piece out to another museum', hint: 'Tap a piece, then Rent out.',
    reward: 800, done: s => count(s, 'loansOut') >= 1 },
  { id: 'lvl4', text: 'Reach level 4', hint: 'The museum will need a gift shop and a staff room.',
    reward: 1500, done: s => s.level >= 4 },
  { id: 'beat2', text: 'Overtake Maple Street Gallery', hint: 'Look under Museum, Rankings to see how far ahead they are.',
    reward: 1500, done: (s, st) => beats(s, st, 'c2') },
  { id: 'move', text: 'Move to a bigger building', hint: 'Museum → Locations. Mind the rent!',
    reward: 5000, done: s => count(s, 'moves') >= 1 },
  { id: 'curator', text: 'Hire a curator and give them a desk', hint: 'Museum → Staff, and a research room with a desk in it.',
    reward: 3000, done: s => s.level >= 5 || (s.staffers.some(m => m.role === 'curator') && has(s, 'curator_desk')) },
  { id: 'research', text: 'Finish a research project', hint: 'Hire a researcher, put a research bench in a research room, then choose a project under Museum → Insight.',
    reward: 6000, done: s => s.research.done.length >= 1 },
  { id: 'stars4', text: 'Get a room to 4 stars', hint: 'It takes an Epic piece, a full room and plenty of comfort.',
    reward: 8000, done: (_s, st) => starRoom(st, 4) },
  { id: 'beat4', text: 'Overtake Harborview Art Museum', hint: 'Bigger rooms, rarer pieces.',
    reward: 10000, done: (s, st) => beats(s, st, 'c4') },
  { id: 'lvl6', text: 'Reach level 6', hint: 'Themed wings give a further bonus.',
    reward: 25000, done: s => s.level >= 6 },
  { id: 'city', text: 'Become the top museum in your city', hint: 'The Imperial City Museum is the one to beat.',
    reward: 150000, done: (s, st) => beats(s, st, 'c6') },
  { id: 'hall', text: 'Open a hall in a wing of your own', hint: 'In the Grand Palace, pick Your Wing and tap the lawn by the gate.',
    reward: 2000000, done: s => count(s, 'halls') >= 1 },
  { id: 'nation', text: 'Become the top museum in the nation', hint: 'Five national museums stand in your way.',
    reward: 1000000, done: (s, st) => beats(s, st, 'n5') },
  { id: 'world', text: 'Overtake the Louvre', hint: 'The summit.',
    reward: 10000000, done: (s, st) => beats(s, st, 'w7') },
];
