/* ============================================================
   TECHNIQUES — new ways to hang, learned from putting on shows.
   Each one changes what the player can do, never a number that
   was already there, and each asks for something in return.
   Once learned they are known in every museum (engine/director).
   ============================================================ */
import type { Way } from './types';

export type TechId = Way | 'route' | 'tour';
export interface TechniqueDef {
  id: TechId; icon: string; name: string;
  /** what it lets you do, and what it asks in return */
  gives: string; costs: string;
  /** in Insight */
  price: number;
  /** shows put on, in any museum, before it can be learned */
  shows: number;
}
export const TECHNIQUES: TechniqueDef[] = [
  { id: 'opposites', icon: '🌗', name: 'Opposites', price: 50, shows: 1,
    gives: 'A picture and a thing on a stand link when 500 years lie between them.', costs: 'In that room, one tradition no longer links.' },
  { id: 'dark', icon: '🔦', name: 'Darkened room', price: 70, shows: 2,
    gives: 'One piece alone in the dark draws like four.', costs: 'A whole room for one piece, and one such room at a time.' },
  { id: 'salon', icon: '🪜', name: 'Salon hang', price: 90, shows: 3,
    gives: 'A second row of pictures above the first, and three links each.', costs: 'No centrepiece in that room.' },
  { id: 'route', icon: '🧭', name: 'Guided route', price: 120, shows: 4,
    gives: 'You choose the order of the rooms. Each star that leads to the next lifts both rooms.', costs: 'A step that leads nowhere sets both back.' },
  { id: 'tour', icon: '🚚', name: 'Touring', price: 120, shows: 5,
    gives: 'Send a finished show on the road. It earns, and comes home fresh.', costs: 'Your walls stay empty until it is back.' },
];
export const TECH_BY_ID = Object.fromEntries(TECHNIQUES.map(t => [t.id, t])) as Record<TechId, TechniqueDef>;
/** how a gallery is hung: these are picked room by room */
export const WAYS: Way[] = ['opposites', 'dark', 'salon'];
/** how many of the ways you know can be brought to a new museum */
export const BRING = 2;

/* --- where a show can go on tour -------------------------------- */
export interface TourDef { id: 'near' | 'nation' | 'world'; icon: string; name: string; days: number; pay: number; level: number; note: string }
export const TOURS: TourDef[] = [
  { id: 'near', icon: '🚐', name: 'The next towns', days: 7, pay: 1, level: 1, note: 'The quickest trip' },
  { id: 'nation', icon: '🚆', name: 'Round the country', days: 12, pay: 1.25, level: 4, note: 'Pays better by the day' },
  { id: 'world', icon: '🚢', name: 'Across the sea', days: 18, pay: 1.6, level: 7, note: 'Pays best, and wears the pieces' },
];
