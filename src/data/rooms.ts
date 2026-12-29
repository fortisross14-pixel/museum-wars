/* ============================================================
   ROOM USES — what a room can be, what it takes to run one and
   what it does for the museum.
   ============================================================ */
import type { Purpose } from './types';

export interface Need {
  /** any one of these counts */
  decor: string[];
  n: number;
  text: string;
}
export interface PurposeDef {
  id: Purpose;
  /** the name a new room of this kind is given */
  name: string;
  icon: string;
  color: string;
  level: number;
  /** the least floor it needs, in square metres */
  minArea: number;
  /** one line: what it does for the museum */
  does: string;
  /** what must be in it before it works */
  needs: Need[];
  /** equipment points that make it a fine one in a small museum; big museums ask for more */
  gear: number;
  /** visitors keep out */
  staffOnly?: boolean;
  /** the all-in-one item that did this job before rooms had uses */
  retired?: string;
}

export const PURPOSES: Record<Purpose, PurposeDef> = {
  exhibit: { id: 'exhibit', name: 'Gallery', icon: '🖼', color: '#e8643c', level: 1, minArea: 6, gear: 0, needs: [],
    does: 'Shows your art. The only rooms people pay to see.' },
  restroom: { id: 'restroom', name: 'Bathroom', icon: '🚻', color: '#3fa7d6', level: 2, minArea: 4, gear: 3, retired: 'restroom',
    needs: [{ decor: ['toilet', 'large_stall'], n: 1, text: 'A bath stall' }, { decor: ['sink', 'double_basin', 'marble_vanity'], n: 1, text: 'A hand basin' }],
    does: 'Visitors stay longer: up to 5% more of them.' },
  staff: { id: 'staff', name: 'Staff room', icon: '☕', color: '#8a6fd1', level: 3, minArea: 8, gear: 4, staffOnly: true, retired: 'staff_room',
    needs: [{ decor: ['locker'], n: 1, text: 'Lockers' }, { decor: ['staff_table'], n: 1, text: 'A table to sit at' }],
    does: 'Keeps your employees happy. Each row of lockers is for 3 people.' },
  shop: { id: 'shop', name: 'Gift shop', icon: '🛍', color: '#e0a020', level: 3, minArea: 8, gear: 5,
    needs: [{ decor: ['till', 'jewel_counter'], n: 1, text: 'A till' }, { decor: ['gift_stand', 'book_shelf', 'poster_rack', 'toy_shelf'], n: 1, text: 'Something to sell' }],
    does: 'Earns from every visitor.' },
  cafe: { id: 'cafe', name: 'Café', icon: '🍰', color: '#c9713f', level: 4, minArea: 9, gear: 6, retired: 'food_stand',
    needs: [{ decor: ['cafe_counter', 'cafe_cart'], n: 1, text: 'A counter' }, { decor: ['cafe_table', 'cafe_booth'], n: 1, text: 'A table and chairs' }],
    does: 'Earns from every visitor, and brings a few more.' },
  workshop: { id: 'workshop', name: 'Workshop', icon: '🎨', color: '#5f9a55', level: 4, minArea: 6, gear: 4, staffOnly: true,
    needs: [{ decor: ['restore_desk'], n: 1, text: 'A restoration bench' }],
    does: 'Where restorers repair worn pieces. A good one works up to 25% faster.' },
  research: { id: 'research', name: 'Research room', icon: '🔬', color: '#2f8f83', level: 3, minArea: 6, gear: 4, staffOnly: true,
    needs: [{ decor: ['curator_desk', 'research_desk'], n: 1, text: 'A curator’s desk or a research bench' }],
    does: 'Where curators and researchers work. A good one makes discoveries up to 25% faster.' },
  learning: { id: 'learning', name: 'Learning room', icon: '🎒', color: '#4f7fd9', level: 6, minArea: 12, gear: 5, retired: 'learning_center',
    needs: [{ decor: ['learning_table'], n: 2, text: 'Two study tables' }, { decor: ['whiteboard'], n: 1, text: 'A whiteboard' }],
    does: 'Schools come: up to 6% more visitors.' },
  activities: { id: 'activities', name: 'Activity room', icon: '🧸', color: '#e26a9f', level: 7, minArea: 18, gear: 6, retired: 'kids_playground',
    needs: [{ decor: ['play_frame'], n: 1, text: 'A play frame' }, { decor: ['craft_table'], n: 1, text: 'A craft table' }],
    does: 'Families come and stay: up to 8% more visitors.' },
  security: { id: 'security', name: 'Security office', icon: '🛡', color: '#56657a', level: 6, minArea: 8, gear: 3, staffOnly: true,
    needs: [{ decor: ['security_desk'], n: 1, text: 'A bank of monitors' }],
    does: 'Every guard covers 30% more ground.' },
};
export const PURPOSE_IDS = Object.keys(PURPOSES) as Purpose[];
