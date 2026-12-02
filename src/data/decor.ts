/* ============================================================
   DECORATION CATALOGUE — furniture, wall pieces and room finishes.
   Every decor item adds quality points to its room; three of them
   also earn money (donation box, gift stand, coffee cart).
   ============================================================ */
import type { DecorDef, FinishDef } from './types';

export const DECOR: DecorDef[] = [
  /* --- floor ------------------------------------------------ */
  { id: 'donation_box', name: 'Donation Box', kind: 'floor', cost: 150, points: 1, levelReq: 1,
    perk: 'donations', blurb: 'Visitors drop coins on the way out.' },
  { id: 'plant_small', name: 'Potted Fern', kind: 'floor', cost: 60, points: 2, levelReq: 1,
    blurb: 'A little green goes a long way.' },
  { id: 'bench', name: 'Gallery Bench', kind: 'floor', cost: 120, points: 3, levelReq: 1,
    blurb: 'A place to sit and look.' },
  { id: 'stanchion', name: 'Velvet Rope', kind: 'floor', cost: 90, points: 2, levelReq: 1,
    blurb: 'Makes anything look important.' },
  { id: 'info_stand', name: 'Info Stand', kind: 'floor', cost: 140, points: 3, levelReq: 1,
    blurb: 'Tells the story behind the pieces.' },
  { id: 'floor_lamp', name: 'Floor Lamp', kind: 'floor', cost: 180, points: 3, levelReq: 1,
    blurb: 'Warm light for a dark corner.' },
  { id: 'plant_tall', name: 'Fiddle-leaf Fig', kind: 'floor', cost: 220, points: 4, levelReq: 2,
    blurb: 'Tall, leafy and elegant.' },
  { id: 'palm', name: 'Indoor Palm', kind: 'floor', cost: 380, points: 5, levelReq: 2,
    blurb: 'A touch of the conservatory.' },
  { id: 'gift_stand', name: 'Gift Stand', kind: 'floor', cost: 900, points: 2, levelReq: 3,
    perk: 'gifts', blurb: 'Postcards and souvenirs. Earns per visitor.' },
  { id: 'globe', name: 'Antique Globe', kind: 'floor', cost: 650, points: 6, levelReq: 3,
    blurb: 'A scholar’s showpiece.' },
  { id: 'sofa', name: 'Velvet Sofa', kind: 'floor', cost: 520, points: 6, levelReq: 3,
    blurb: 'Plush seating for long visits.' },
  { id: 'column', name: 'Marble Column', kind: 'floor', cost: 1100, points: 8, levelReq: 4,
    blurb: 'Instant grandeur.' },
  { id: 'cafe_cart', name: 'Coffee Cart', kind: 'floor', cost: 2200, points: 3, levelReq: 4,
    perk: 'cafe', blurb: 'Espresso between galleries. Earns per visitor.' },
  { id: 'fountain', name: 'Marble Fountain', kind: 'floor', cost: 3200, points: 14, levelReq: 5,
    blurb: 'The centrepiece of a grand hall.' },
  /* --- wall ------------------------------------------------- */
  { id: 'plaque', name: 'Brass Plaque', kind: 'wall', cost: 70, points: 1, levelReq: 1,
    blurb: 'A small, serious label.' },
  { id: 'sconce', name: 'Wall Sconce', kind: 'wall', cost: 110, points: 2, levelReq: 1,
    blurb: 'A soft pool of light.' },
  { id: 'clock', name: 'Wall Clock', kind: 'wall', cost: 130, points: 2, levelReq: 1,
    blurb: 'Ticks politely.' },
  { id: 'banner', name: 'Exhibition Banner', kind: 'wall', cost: 160, points: 3, levelReq: 1,
    blurb: 'Announces the show in colour.' },
  { id: 'picture_light', name: 'Spotlight Rail', kind: 'wall', cost: 260, points: 4, levelReq: 2,
    blurb: 'Proper gallery lighting.' },
  { id: 'window', name: 'Arched Window', kind: 'wall', cost: 520, points: 5, levelReq: 2,
    blurb: 'Daylight and a view.' },
  { id: 'mirror', name: 'Gilded Mirror', kind: 'wall', cost: 780, points: 6, levelReq: 4,
    blurb: 'Doubles the room, and the glamour.' },
];

export const DECOR_BY_ID: Record<string, DecorDef> =
  Object.fromEntries(DECOR.map(d => [d.id, d]));

/* --- room finishes ------------------------------------------ */
export const FLOORS: FinishDef[] = [
  { id: 'concrete', name: 'Bare Concrete', tier: 0, costPerTile: 0, levelReq: 1, color: '#b9b4aa', color2: '#b1aca2' },
  { id: 'planks', name: 'Oak Planks', tier: 1, costPerTile: 30, levelReq: 1, color: '#c89b6a', color2: '#bb8d5c' },
  { id: 'checker', name: 'Checker Tile', tier: 2, costPerTile: 80, levelReq: 3, color: '#ece6da', color2: '#57606b' },
  { id: 'parquet', name: 'Walnut Parquet', tier: 2, costPerTile: 90, levelReq: 3, color: '#8a5a3c', color2: '#7a4d32' },
  { id: 'marble', name: 'Polished Marble', tier: 3, costPerTile: 220, levelReq: 5, color: '#f1eee8', color2: '#dcd6cb' },
];

export const WALLS: FinishDef[] = [
  { id: 'plaster', name: 'Old Plaster', tier: 0, costPerTile: 0, levelReq: 1, color: '#e9e2d3' },
  { id: 'white', name: 'Gallery White', tier: 1, costPerTile: 20, levelReq: 1, color: '#fbfaf6' },
  { id: 'sage', name: 'Sage Green', tier: 1, costPerTile: 20, levelReq: 1, color: '#a9bfa3' },
  { id: 'navy', name: 'Deep Navy', tier: 1, costPerTile: 20, levelReq: 1, color: '#3d4f6e' },
  { id: 'terracotta', name: 'Terracotta', tier: 1, costPerTile: 20, levelReq: 1, color: '#c9785a' },
  { id: 'charcoal', name: 'Charcoal', tier: 2, costPerTile: 60, levelReq: 3, color: '#4a4a52' },
  { id: 'burgundy', name: 'Burgundy Silk', tier: 3, costPerTile: 160, levelReq: 5, color: '#7d2f3d' },
  { id: 'emerald', name: 'Emerald Damask', tier: 3, costPerTile: 160, levelReq: 5, color: '#2f6b55' },
];

export const LIGHTING = [
  { name: 'Bare Bulbs', costPerTile: 0, levelReq: 1 },
  { name: 'Track Lights', costPerTile: 45, levelReq: 2 },
  { name: 'Gallery Spots', costPerTile: 140, levelReq: 4 },
];

export const FLOOR_BY_ID: Record<string, FinishDef> = Object.fromEntries(FLOORS.map(f => [f.id, f]));
export const WALL_BY_ID: Record<string, FinishDef> = Object.fromEntries(WALLS.map(f => [f.id, f]));
