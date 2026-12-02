/* ============================================================
   GOALS — a guided chain of small targets with cash rewards.
   Completed strictly in order; the first open one is shown.
   ============================================================ */
import type { GameState } from '../data/types';
import type { MuseumStats } from './econ';
import { rankings } from './econ';
import { BUILDING_BY_ID } from '../data/buildings';
import { allRooms } from './layout';

export interface Goal {
  id: string;
  text: string;
  hint: string;
  reward: number;
  done: (s: GameState, st: MuseumStats) => boolean;
}

const count = (s: GameState, k: string) => s.counters[k] ?? 0;
const rentedRooms = (s: GameState) =>
  allRooms(BUILDING_BY_ID[s.buildingId]).filter(r => s.rooms[r.id]?.rented).length;
const beats = (s: GameState, st: MuseumStats, rivalId: string) => {
  const rows = rankings(s, st.prestige);
  return rows.findIndex(r => r.you) < rows.findIndex(r => r.id === rivalId);
};

export const GOALS: Goal[] = [
  { id: 'place', text: 'Put both starter pieces on display', hint: 'Open Collection, pick a piece, then tap a glowing spot.',
    reward: 100, done: (_s, st) => st.displayed >= 2 },
  { id: 'open', text: 'Open the doors: welcome 10 visitors', hint: 'Press ▶ at the top to start the day.',
    reward: 100, done: s => s.lifetimeVisitors >= 10 },
  { id: 'decor', text: 'Buy a decoration', hint: 'Open Decorate. Nicer rooms draw more visitors.',
    reward: 100, done: s => count(s, 'decorBought') >= 1 || s.decor.length >= 2 },
  { id: 'auction', text: 'Win a piece at auction', hint: 'Open Acquire. The flea market is cheap.',
    reward: 200, done: s => count(s, 'auctionsWon') >= 1 },
  { id: 'five', text: 'Have 5 pieces on display', hint: 'Auctions, donors and luck all help.',
    reward: 300, done: (_s, st) => st.displayed >= 5 },
  { id: 'lvl2', text: 'Reach level 2', hint: 'More and better pieces raise your prestige.',
    reward: 300, done: s => s.level >= 2 },
  { id: 'stars', text: 'Get a room to 3 stars', hint: 'More pieces, decor, flooring, paint and lighting all count.',
    reward: 400, done: (_s, st) => Object.values(st.rooms).some(r => r.stars >= 3) },
  { id: 'theme', text: 'Give a room a theme', hint: 'Tap the room name. Matching pieces get +50%.',
    reward: 400, done: s => count(s, 'themes') >= 1 },
  { id: 'room2', text: 'Rent a second room', hint: 'Tap the dark room next door.',
    reward: 500, done: s => rentedRooms(s) >= 2 || count(s, 'moves') >= 1 },
  { id: 'lvl3', text: 'Reach level 3', hint: 'Keep collecting.',
    reward: 600, done: s => s.level >= 3 },
  { id: 'dig', text: 'Bring a relic home from an expedition', hint: 'Acquire → Expeditions.',
    reward: 800, done: s => count(s, 'relics') >= 1 },
  { id: 'donor', text: 'Win over a donor', hint: 'Acquire → Donors, when one comes calling.',
    reward: 800, done: s => count(s, 'donors') >= 1 },
  { id: 'loan', text: 'Rent a piece out to another museum', hint: 'Tap a piece, then Rent out.',
    reward: 800, done: s => count(s, 'loansOut') >= 1 },
  { id: 'beat2', text: 'Overtake Maple Street Gallery', hint: 'Check Rankings to see how far ahead they are.',
    reward: 1500, done: (s, st) => beats(s, st, 'c2') },
  { id: 'move', text: 'Move to a bigger building', hint: 'Museum → Locations. Mind the rent!',
    reward: 5000, done: s => count(s, 'moves') >= 1 },
  { id: 'beat4', text: 'Overtake Harborview Art Museum', hint: 'Bigger rooms, rarer pieces.',
    reward: 10000, done: (s, st) => beats(s, st, 'c4') },
  { id: 'lvl6', text: 'Reach level 6', hint: 'Themed wings give a further bonus.',
    reward: 25000, done: s => s.level >= 6 },
  { id: 'city', text: 'Become the top museum in your city', hint: 'The Imperial City Museum is the one to beat.',
    reward: 150000, done: (s, st) => beats(s, st, 'c6') },
  { id: 'nation', text: 'Become the top museum in the nation', hint: 'Five national museums stand in your way.',
    reward: 1000000, done: (s, st) => beats(s, st, 'n5') },
  { id: 'world', text: 'Overtake the Louvre', hint: 'The summit.',
    reward: 10000000, done: (s, st) => beats(s, st, 'w7') },
];
