/* ============================================================
   DECORATION CATALOGUE — furniture, wall pieces and room finishes.
   Every decor item adds quality points to its room; three of them
   also earn money (donation box, gift stand, coffee cart).
   ============================================================ */
import type { DecorDef, FinishDef, StyleId } from './types';
import { STYLES, STYLE_IDS } from './styles';

export const DECOR: DecorDef[] = [
  /* --- display stands: these hold the pieces ------------------ */
  { id: 'pedestal', name: 'Pedestal', kind: 'floor', cat: 'display', cost: 80, points: 0, levelReq: 1,
    size: [1, 1], slots: 1, holds: 'small', blurb: 'Shows one small piece.' },
  { id: 'table_case', name: 'Table Case', kind: 'floor', cat: 'display', cost: 220, points: 0, levelReq: 1,
    size: [2, 1], slots: 2, holds: 'small', blurb: 'Two small pieces under glass.' },
  { id: 'plinth', name: 'Statue Plinth', kind: 'floor', cat: 'display', cost: 300, points: 0, levelReq: 1,
    size: [2, 2], slots: 1, holds: 'large', blurb: 'For one large statue.' },
  { id: 'vitrine', name: 'Long Vitrine', kind: 'floor', cat: 'display', cost: 420, points: 1, levelReq: 2,
    size: [3, 1], slots: 3, holds: 'small', blurb: 'Three small pieces in a row.' },
  { id: 'island_case', name: 'Island Case', kind: 'floor', cat: 'display', cost: 650, points: 2, levelReq: 3,
    size: [2, 2], slots: 4, holds: 'small', blurb: 'Four small pieces, seen from all sides.' },
  /* --- money makers ------------------------------------------- */
  { id: 'donation_box', name: 'Donation Box', kind: 'floor', cat: 'service', cost: 150, points: 0, levelReq: 1,
    perk: 'donations', blurb: 'Visitors drop coins on the way out.' },
  { id: 'gift_stand', name: 'Gift Stand', kind: 'floor', cat: 'service', cost: 900, points: 1, levelReq: 3,
    size: [2, 1], scale: [1.5, 1.25, 1.25], perk: 'gifts', blurb: 'Postcards and souvenirs. Earns per visitor.' },
  { id: 'cafe_cart', name: 'Coffee Cart', kind: 'floor', cat: 'service', cost: 2200, points: 1, levelReq: 4,
    size: [2, 1], scale: [1.5, 1.25, 1.25], perk: 'cafe', blurb: 'Espresso between galleries. Earns per visitor.' },
  /* --- comfort and hygiene: the amenities ---------------------- */
  { id: 'bench', name: 'Gallery Bench', kind: 'floor', cat: 'comfort', cost: 120, points: 3, levelReq: 1,
    size: [2, 1], scale: [1.9, 1, 1], blurb: 'A place to sit and look.' },
  { id: 'sofa', name: 'Velvet Sofa', kind: 'floor', cat: 'comfort', cost: 520, points: 6, levelReq: 3,
    size: [2, 1], scale: [1.8, 1.15, 1.1], blurb: 'Plush seating for long visits.' },
  { id: 'sanitizer', name: 'Hand Sanitiser', kind: 'floor', cat: 'hygiene', cost: 90, points: 2, levelReq: 1,
    blurb: 'Clean hands, cleaner cases.' },
  { id: 'bin', name: 'Litter Bin', kind: 'floor', cat: 'hygiene', cost: 50, points: 1, levelReq: 1,
    blurb: 'Keeps wrappers off the floor.' },
  /* --- decoration ---------------------------------------------- */
  { id: 'plant_small', name: 'Potted Fern', kind: 'floor', cat: 'decor', cost: 60, points: 2, levelReq: 1,
    blurb: 'A little green goes a long way.' },
  { id: 'stanchion', name: 'Velvet Rope', kind: 'floor', cat: 'decor', cost: 90, points: 2, levelReq: 1,
    blurb: 'Makes anything look important.' },
  { id: 'info_stand', name: 'Info Stand', kind: 'floor', cat: 'decor', cost: 140, points: 3, levelReq: 1,
    blurb: 'Tells the story behind the pieces.' },
  { id: 'floor_lamp', name: 'Floor Lamp', kind: 'floor', cat: 'decor', cost: 180, points: 3, levelReq: 1,
    blurb: 'Warm light for a dark corner.' },
  { id: 'plant_tall', name: 'Fiddle-leaf Fig', kind: 'floor', cat: 'decor', cost: 220, points: 4, levelReq: 2,
    blurb: 'Tall, leafy and elegant.' },
  { id: 'palm', name: 'Indoor Palm', kind: 'floor', cat: 'decor', cost: 380, points: 5, levelReq: 2,
    blurb: 'A touch of the conservatory.' },
  { id: 'globe', name: 'Antique Globe', kind: 'floor', cat: 'decor', cost: 650, points: 6, levelReq: 3,
    blurb: 'A scholar\u2019s showpiece.' },
  { id: 'column', name: 'Marble Column', kind: 'floor', cat: 'decor', cost: 1100, points: 8, levelReq: 4,
    blurb: 'Instant grandeur.' },
  { id: 'fountain', name: 'Marble Fountain', kind: 'floor', cat: 'decor', cost: 3200, points: 16, levelReq: 5,
    size: [2, 2], scale: [1.9, 1.5, 1.9], blurb: 'The centrepiece of a grand hall.' },
  /* --- facilities: big things a growing museum cannot do without --- */
  { id: 'restroom', name: 'Restrooms', kind: 'floor', cat: 'facility', cost: 1200, points: 6, levelReq: 2,
    size: [3, 2], blurb: 'Nobody stays long without them.' },
  { id: 'food_stand', name: 'Food Stand', kind: 'floor', cat: 'facility', cost: 2600, points: 2, levelReq: 5,
    size: [2, 2], perk: 'food', blurb: 'Sandwiches and cake. Earns per visitor.' },
  { id: 'learning_center', name: 'Learning Corner', kind: 'floor', cat: 'facility', cost: 4200, points: 4, levelReq: 6,
    size: [3, 2], blurb: 'Tables, worksheets and a patient guide. Schools love it.' },
  { id: 'kids_playground', name: 'Children\u2019s Corner', kind: 'floor', cat: 'facility', cost: 6500, points: 4, levelReq: 7,
    size: [3, 3], blurb: 'Families come, and stay, when the children have somewhere to play.' },
  /* --- workplaces ------------------------------------------------- */
  { id: 'security_desk', name: 'Security Office', kind: 'floor', cat: 'security', cost: 24000, points: 0, levelReq: 6, size: [2, 2],
    blurb: 'A bank of monitors. Every guard covers 30% more ground.' },
  { id: 'staff_room', name: 'Staff Room', kind: 'floor', cat: 'staff', cost: 1500, points: 0, levelReq: 3,
    size: [3, 2], blurb: 'Lockers, a table and a kettle. Keeps six staff happy.' },
  { id: 'curator_desk', name: 'Curator\u2019s Desk', kind: 'floor', cat: 'staff', cost: 1400, points: 1, levelReq: 4,
    size: [2, 1], blurb: 'A workplace for one curator.' },
  { id: 'research_desk', name: 'Research Lab', kind: 'floor', cat: 'staff', cost: 3200, points: 0, levelReq: 5,
    size: [3, 2], blurb: 'Books, a microscope and room to think. A workplace for two researchers.' },
  { id: 'restore_desk', name: 'Restoration Bench', kind: 'floor', cat: 'staff', cost: 1800, points: 0, levelReq: 4,
    size: [2, 1], blurb: 'A workplace for one restorer.' },
  /* --- wall ------------------------------------------------------ */
  { id: 'camera', name: 'Security Camera', kind: 'wall', cat: 'security', cost: 1500, points: 0, levelReq: 3, watch: 0.2,
    blurb: 'Watches its room and helps the police. Up to four in a room count.' },
  { id: 'alarm', name: 'Alarm System', kind: 'wall', cat: 'security', cost: 9000, points: 0, levelReq: 5, watch: 0.6,
    blurb: 'Sensors on every frame and case in its room. One to a room.' },
    { id: 'plaque', name: 'Brass Plaque', kind: 'wall', cat: 'decor', cost: 70, points: 1, levelReq: 1,
    blurb: 'A small, serious label.' },
  { id: 'sconce', name: 'Wall Sconce', kind: 'wall', cat: 'decor', cost: 110, points: 2, levelReq: 1,
    blurb: 'A soft pool of light.' },
  { id: 'clock', name: 'Wall Clock', kind: 'wall', cat: 'decor', cost: 130, points: 2, levelReq: 1,
    blurb: 'Ticks politely.' },
  { id: 'banner', name: 'Exhibition Banner', kind: 'wall', cat: 'decor', cost: 160, points: 3, levelReq: 1,
    blurb: 'Announces the show in colour.' },
  { id: 'picture_light', name: 'Spotlight Rail', kind: 'wall', cat: 'decor', cost: 260, points: 4, levelReq: 2,
    blurb: 'Proper gallery lighting.' },
  { id: 'window', name: 'Arched Window', kind: 'wall', cat: 'decor', cost: 520, points: 5, levelReq: 2,
    blurb: 'Daylight and a view.' },
  { id: 'mirror', name: 'Gilded Mirror', kind: 'wall', cat: 'decor', cost: 780, points: 6, levelReq: 4,
    blurb: 'Doubles the room, and the glamour.' },
];

/** where each slot of a display stand sits, in tiles from its centre (before turning) */
export function slotOffsets(def: DecorDef): [number, number][] {
  const [w, d] = def.size ?? [1, 1];
  const n = def.slots ?? 0;
  if (n <= 1) return n ? [[0, 0]] : [];
  if (w === 2 && d === 2) return [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].slice(0, n) as [number, number][];
  return Array.from({ length: n }, (_, i) => [i - (n - 1) / 2, 0] as [number, number]);
}

/* --- period settings: one per tradition, unlocked by research -------- */
const SETTING: Record<StyleId, string> = {
  egyptian: 'Painted Papyrus Columns', classical: 'Marble Colonnade', medieval: 'Carved Oak Screen',
  renaissance: 'Loggia Arch', baroque: 'Gilded Draperies', asian: 'Lacquer Screen and Lantern',
  romanticism: 'Ruined Arch', impressionism: 'Garden Trellis', modernism: 'Chrome and Glass Frame',
  contemporary: 'Neon Installation', popculture: 'Billboard Stand', precolumbian: 'Stepped Stone Gate', islamic: 'Tiled Niche',
};
export const PERIOD_POINTS = 11;
for (const id of STYLE_IDS) {
  DECOR.push({
    id: 'set_' + id, name: SETTING[id], kind: 'floor', cat: 'decor', cost: 900, points: 2, levelReq: 1,
    size: [2, 1], themed: id, research: 'set_' + id,
    blurb: `A period setting. Worth far more in a ${STYLES[id].name} room.`,
  });
}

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
