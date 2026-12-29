/* ============================================================
   DECORATION CATALOGUE — furniture, wall pieces and room finishes.
   Every decor item adds quality points to its room. `rooms` says
   which kinds of room a thing belongs in (none = anywhere), and
   `gear` how much it helps such a room do its job.
   ============================================================ */
import type { DecorDef, FinishDef, Purpose, StyleId } from './types';
import { STYLES, STYLE_IDS } from './styles';

export const DECOR: DecorDef[] = [
  /* --- display stands: these hold the pieces ------------------ */
  { id: 'pedestal', name: 'Pedestal', kind: 'floor', cat: 'display', cost: 80, points: 0, levelReq: 1,
    size: [1, 1], slots: 1, holds: 'small', rooms: ['exhibit'], island: true, blurb: 'Shows one small piece.' },
  { id: 'table_case', name: 'Table Case', kind: 'floor', cat: 'display', cost: 220, points: 0, levelReq: 1,
    size: [2, 1], slots: 2, holds: 'small', rooms: ['exhibit'], blurb: 'Two small pieces under glass.' },
  { id: 'plinth', name: 'Statue Plinth', kind: 'floor', cat: 'display', cost: 300, points: 0, levelReq: 1,
    size: [2, 2], slots: 1, holds: 'large', rooms: ['exhibit'], island: true, blurb: 'For one large statue.' },
  { id: 'vitrine', name: 'Long Vitrine', kind: 'floor', cat: 'display', cost: 420, points: 1, levelReq: 2,
    size: [3, 1], slots: 3, holds: 'small', rooms: ['exhibit'], blurb: 'Three small pieces in a row.' },
  { id: 'island_case', name: 'Island Case', kind: 'floor', cat: 'display', cost: 650, points: 2, levelReq: 3,
    size: [2, 2], slots: 4, holds: 'small', rooms: ['exhibit'], island: true, blurb: 'Four small pieces, seen from all sides.' },
  /* --- money makers ------------------------------------------- */
  { id: 'donation_box', name: 'Donation Box', kind: 'floor', cat: 'service', cost: 150, points: 0, levelReq: 1,
    size: [0.5, 0.5], perk: 'donations', rooms: ['exhibit', 'shop', 'cafe', 'learning', 'activities'], island: true, blurb: 'Visitors drop coins on the way out.' },
  { id: 'gift_stand', name: 'Gift Stand', kind: 'floor', cat: 'service', cost: 900, points: 1, levelReq: 3,
    size: [2, 1], scale: [1.5, 1.25, 1.25], perk: 'gifts', rooms: ['exhibit', 'shop'], gear: 1.5, blurb: 'Postcards and souvenirs. Earns per visitor.' },
  { id: 'cafe_cart', name: 'Coffee Cart', kind: 'floor', cat: 'service', cost: 2200, points: 1, levelReq: 4,
    size: [2, 1], scale: [1.5, 1.25, 1.25], perk: 'cafe', rooms: ['exhibit', 'cafe'], gear: 1.5, blurb: 'Espresso between galleries. Earns per visitor.' },
  /* --- comfort and hygiene: the amenities ---------------------- */
  { id: 'bench', name: 'Gallery Bench', kind: 'floor', cat: 'comfort', cost: 120, points: 3, levelReq: 1,
    size: [2, 0.5], scale: [1.9, 1, 1], island: true, blurb: 'A place to sit and look.' },
  { id: 'sofa', name: 'Velvet Sofa', kind: 'floor', cat: 'comfort', cost: 520, points: 6, levelReq: 3,
    size: [2, 1], scale: [1.8, 1.15, 1.1], blurb: 'Plush seating for long visits.' },
  { id: 'sanitizer', name: 'Hand Sanitiser', kind: 'floor', cat: 'hygiene', cost: 90, points: 2, levelReq: 1,
    size: [0.5, 0.5], gear: 0.4, blurb: 'Clean hands, cleaner cases.' },
  { id: 'bin', name: 'Litter Bin', kind: 'floor', cat: 'hygiene', cost: 50, points: 1, levelReq: 1,
    size: [0.5, 0.5], island: true, blurb: 'Keeps wrappers off the floor.' },
  /* --- decoration ---------------------------------------------- */
  { id: 'plant_small', name: 'Potted Fern', kind: 'floor', cat: 'decor', cost: 60, points: 2, levelReq: 1,
    size: [0.5, 0.5], island: true, blurb: 'A little green goes a long way.' },
  { id: 'stanchion', name: 'Velvet Rope', kind: 'floor', cat: 'decor', cost: 90, points: 2, levelReq: 1,
    size: [1, 0.5], island: true, blurb: 'Makes anything look important.' },
  { id: 'info_stand', name: 'Info Stand', kind: 'floor', cat: 'decor', cost: 140, points: 3, levelReq: 1,
    size: [0.5, 0.5], blurb: 'Tells the story behind the pieces.' },
  { id: 'floor_lamp', name: 'Floor Lamp', kind: 'floor', cat: 'decor', cost: 180, points: 3, levelReq: 1,
    size: [0.5, 0.5], blurb: 'Warm light for a dark corner.' },
  { id: 'plant_tall', name: 'Fiddle-leaf Fig', kind: 'floor', cat: 'decor', cost: 220, points: 4, levelReq: 2,
    size: [0.5, 0.5], island: true, blurb: 'Tall, leafy and elegant.' },
  { id: 'palm', name: 'Indoor Palm', kind: 'floor', cat: 'decor', cost: 380, points: 5, levelReq: 2,
    island: true, blurb: 'A touch of the conservatory.' },
  { id: 'globe', name: 'Antique Globe', kind: 'floor', cat: 'decor', cost: 650, points: 6, levelReq: 3,
    island: true, blurb: 'A scholar\u2019s showpiece.' },
  { id: 'column', name: 'Marble Column', kind: 'floor', cat: 'decor', cost: 1100, points: 8, levelReq: 4,
    size: [0.5, 0.5], island: true, blurb: 'Instant grandeur.' },
  { id: 'fountain', name: 'Marble Fountain', kind: 'floor', cat: 'decor', cost: 3200, points: 16, levelReq: 5,
    size: [2, 2], scale: [1.9, 1.5, 1.9], island: true, blurb: 'The centrepiece of a grand hall.' },
  /* --- all-in-one facilities from before rooms had uses (no longer sold) --- */
  { id: 'restroom', name: 'Restrooms', kind: 'floor', cat: 'facility', cost: 1200, points: 6, levelReq: 2,
    size: [3, 2], rooms: ['exhibit'], retired: true, blurb: 'Nobody stays long without them.' },
  { id: 'food_stand', name: 'Food Stand', kind: 'floor', cat: 'facility', cost: 2600, points: 2, levelReq: 5,
    size: [2, 2], perk: 'food', rooms: ['exhibit'], retired: true, blurb: 'Sandwiches and cake. Earns per visitor.' },
  { id: 'learning_center', name: 'Learning Corner', kind: 'floor', cat: 'facility', cost: 4200, points: 4, levelReq: 6,
    size: [3, 2], rooms: ['exhibit'], retired: true, blurb: 'Tables, worksheets and a patient guide. Schools love it.' },
  { id: 'kids_playground', name: 'Children\u2019s Corner', kind: 'floor', cat: 'facility', cost: 6500, points: 4, levelReq: 7,
    size: [3, 3], rooms: ['exhibit'], retired: true, blurb: 'Families come, and stay, when the children have somewhere to play.' },
  /* --- workplaces ------------------------------------------------- */
  { id: 'security_desk', name: 'Monitor Bank', kind: 'floor', cat: 'security', cost: 24000, points: 0, levelReq: 6, size: [2, 2],
    rooms: ['security'], gear: 2, blurb: 'A bank of monitors. Every guard covers 30% more ground.' },
  { id: 'staff_room', name: 'Staff Room', kind: 'floor', cat: 'staff', cost: 1500, points: 0, levelReq: 3,
    size: [3, 2], rooms: ['exhibit'], retired: true, blurb: 'Lockers, a table and a kettle. Keeps six staff happy.' },
  { id: 'curator_desk', name: 'Curator\u2019s Desk', kind: 'floor', cat: 'staff', cost: 1400, points: 1, levelReq: 4,
    size: [2, 1], rooms: ['research'], gear: 1, blurb: 'A workplace for one curator.' },
  { id: 'research_desk', name: 'Research Bench', kind: 'floor', cat: 'staff', cost: 1600, points: 0, levelReq: 3,
    size: [3, 2], rooms: ['research'], gear: 1.5, blurb: 'Books, a microscope and room to think. A workplace for two researchers.' },
  { id: 'restore_desk', name: 'Restoration Bench', kind: 'floor', cat: 'staff', cost: 1800, points: 0, levelReq: 4,
    size: [2, 1], rooms: ['workshop'], gear: 1.2, blurb: 'A workplace for one restorer.' },
  /* --- bathroom --------------------------------------------------- */
  { id: 'toilet', name: 'Bath Stall', kind: 'floor', cat: 'facility', cost: 350, points: 1, levelReq: 2,
    rooms: ['restroom'], gear: 1, blurb: 'A toilet and a door that locks. Needed in a bathroom.' },
  { id: 'sink', name: 'Hand Basin', kind: 'floor', cat: 'facility', cost: 220, points: 1, levelReq: 2,
    size: [1, 0.5], rooms: ['restroom'], gear: 0.6, blurb: 'Hot, cold and a mirror. Needed in a bathroom.' },
  { id: 'hand_dryer', name: 'Hand Dryer', kind: 'wall', cat: 'facility', cost: 160, points: 1, levelReq: 2,
    rooms: ['restroom'], gear: 0.4, blurb: 'Loud, but it works.' },
  /* --- staff room -------------------------------------------------- */
  { id: 'locker', name: 'Staff Lockers', kind: 'floor', cat: 'staff', cost: 320, points: 1, levelReq: 3,
    size: [1, 0.5], rooms: ['staff'], gear: 0.8, blurb: 'Room for the things of three people.' },
  { id: 'staff_table', name: 'Break Table', kind: 'floor', cat: 'staff', cost: 420, points: 2, levelReq: 3,
    size: [2, 2], rooms: ['staff'], gear: 1.2, island: true, blurb: 'Four chairs and a biscuit tin.' },
  { id: 'kitchenette', name: 'Kitchenette', kind: 'floor', cat: 'staff', cost: 780, points: 3, levelReq: 3,
    size: [2, 1], rooms: ['staff'], gear: 1.4, blurb: 'A kettle, a microwave and one good mug.' },
  { id: 'notice_board', name: 'Notice Board', kind: 'wall', cat: 'staff', cost: 90, points: 2, levelReq: 3,
    rooms: ['staff', 'workshop', 'research', 'security'], gear: 0.4, blurb: 'Rotas, postcards and a lost glove.' },
  /* --- gift shop --------------------------------------------------- */
  { id: 'till', name: 'Shop Till', kind: 'floor', cat: 'service', cost: 480, points: 1, levelReq: 3,
    size: [2, 1], rooms: ['shop'], gear: 1.2, blurb: 'A counter with a bell. Needed in a gift shop.' },
  { id: 'book_shelf', name: 'Book Display', kind: 'floor', cat: 'service', cost: 620, points: 3, levelReq: 3,
    size: [2, 1], rooms: ['shop'], gear: 1.3, blurb: 'Catalogues, art books and one thriller.' },
  { id: 'poster_rack', name: 'Poster Rack', kind: 'floor', cat: 'service', cost: 260, points: 2, levelReq: 3,
    rooms: ['shop'], gear: 0.7, island: true, blurb: 'Your best pieces, rolled in a tube.' },
  /* --- café -------------------------------------------------------- */
  { id: 'cafe_counter', name: 'Café Counter', kind: 'floor', cat: 'service', cost: 1600, points: 2, levelReq: 4,
    size: [3, 1], rooms: ['cafe'], gear: 2, blurb: 'Coffee machine, till and a glass of flapjacks.' },
  { id: 'cafe_table', name: 'Café Table', kind: 'floor', cat: 'service', cost: 340, points: 2, levelReq: 4,
    size: [2, 1], rooms: ['cafe'], gear: 0.8, island: true, blurb: 'A round table and two chairs.' },
  { id: 'cake_case', name: 'Cake Case', kind: 'floor', cat: 'service', cost: 720, points: 3, levelReq: 4,
    rooms: ['cafe'], gear: 1.1, blurb: 'The most looked-at display in the building.' },
  /* --- workshop ---------------------------------------------------- */
  { id: 'paint_rack', name: 'Drying Rack', kind: 'floor', cat: 'staff', cost: 640, points: 1, levelReq: 4,
    size: [2, 1], rooms: ['workshop'], gear: 1.2, blurb: 'Where wet canvases wait their turn.' },
  { id: 'inspect_easel', name: 'Inspection Easel', kind: 'floor', cat: 'staff', cost: 900, points: 2, levelReq: 4,
    rooms: ['workshop'], gear: 1.2, blurb: 'A bright lamp and a very large lens.' },
  /* --- research room ----------------------------------------------- */
  { id: 'archive_shelf', name: 'Archive Shelves', kind: 'floor', cat: 'staff', cost: 850, points: 3, levelReq: 4,
    size: [2, 1], rooms: ['research', 'learning'], gear: 1.2, blurb: 'Boxes, ledgers and a ladder.' },
  { id: 'map_board', name: 'Map Board', kind: 'wall', cat: 'staff', cost: 420, points: 3, levelReq: 4,
    rooms: ['research', 'learning'], gear: 0.8, blurb: 'Pins, string and a theory.' },
  /* --- learning room ----------------------------------------------- */
  { id: 'learning_table', name: 'Study Table', kind: 'floor', cat: 'facility', cost: 1300, points: 2, levelReq: 6,
    size: [2, 2], rooms: ['learning'], gear: 1.2, island: true, blurb: 'Worksheets, pencils and four stools.' },
  { id: 'whiteboard', name: 'Whiteboard', kind: 'wall', cat: 'facility', cost: 700, points: 2, levelReq: 6,
    rooms: ['learning'], gear: 0.8, blurb: 'Somebody has drawn a dinosaur on it.' },
  { id: 'fossil_model', name: 'Dinosaur Skeleton', kind: 'floor', cat: 'facility', cost: 3600, points: 8, levelReq: 6,
    size: [3, 2], rooms: ['learning', 'activities'], gear: 1.8, island: true, blurb: 'A plaster one. Nobody minds.' },
  /* --- activity room ----------------------------------------------- */
  { id: 'play_frame', name: 'Play Frame', kind: 'floor', cat: 'facility', cost: 4800, points: 4, levelReq: 7,
    size: [3, 3], rooms: ['activities'], gear: 2, island: true, blurb: 'A slide, a tower and a soft landing.' },
  { id: 'craft_table', name: 'Craft Table', kind: 'floor', cat: 'facility', cost: 1200, points: 2, levelReq: 7,
    size: [2, 2], rooms: ['activities'], gear: 1.2, island: true, blurb: 'Paint, paper and glue in the hair.' },
  { id: 'story_rug', name: 'Story Rug', kind: 'floor', cat: 'facility', cost: 900, points: 4, levelReq: 7,
    size: [2, 2], rooms: ['activities', 'learning'], gear: 1, island: true, blurb: 'Cushions and a very worn picture book.' },
  { id: 'puppet_theatre', name: 'Puppet Theatre', kind: 'floor', cat: 'facility', cost: 2200, points: 5, levelReq: 7,
    size: [2, 1], rooms: ['activities'], gear: 1.5, blurb: 'Two shows a day. The crocodile always loses.' },
  /* --- security office --------------------------------------------- */
  { id: 'key_cabinet', name: 'Key Cabinet', kind: 'wall', cat: 'security', cost: 1200, points: 1, levelReq: 6,
    rooms: ['security'], gear: 0.6, blurb: 'Every key, on its own hook, supposedly.' },
  /* ============================================================
     BETTER THINGS — found through research, room by room
     ============================================================ */
  { id: 'dome_case', name: 'Glass Column', kind: 'floor', cat: 'display', cost: 260, points: 2, levelReq: 1, research: 'room_exhibit1',
    size: [1, 1], slots: 1, holds: 'small', rooms: ['exhibit'], island: true, blurb: 'One small piece, lit from below, under a glass dome.' },
  { id: 'ottoman', name: 'Round Ottoman', kind: 'floor', cat: 'comfort', cost: 640, points: 9, levelReq: 1, research: 'room_exhibit1',
    size: [1.5, 1.5], island: true, blurb: 'Buttoned velvet, with a palm growing out of the middle.' },
  { id: 'lit_plinth', name: 'Spotlit Plinth', kind: 'floor', cat: 'display', cost: 1500, points: 7, levelReq: 1, research: 'room_exhibit2',
    size: [2, 2], slots: 1, holds: 'large', rooms: ['exhibit'], island: true, blurb: 'Marble steps and a ring of light for one large statue.' },
  { id: 'touch_guide', name: 'Touchscreen Guide', kind: 'floor', cat: 'decor', cost: 900, points: 9, levelReq: 1, research: 'room_exhibit2',
    size: [0.5, 0.5], blurb: 'Tap a piece, hear its story.' },
  { id: 'double_basin', name: 'Twin Basins', kind: 'floor', cat: 'facility', cost: 520, points: 3, levelReq: 2, research: 'room_restroom1',
    size: [2, 0.5], rooms: ['restroom'], gear: 1.4, blurb: 'Two basins, one long mirror.' },
  { id: 'large_stall', name: 'Roomy Stall', kind: 'floor', cat: 'facility', cost: 780, points: 2, levelReq: 2, research: 'room_restroom1',
    size: [1.5, 1.5], rooms: ['restroom'], gear: 1.8, blurb: 'Wide door, grab rails, room for a wheelchair.' },
  { id: 'towel_rack', name: 'Paper Towels', kind: 'wall', cat: 'facility', cost: 140, points: 1, levelReq: 2, research: 'room_restroom1',
    rooms: ['restroom'], gear: 0.5, blurb: 'Quieter than the dryer.' },
  { id: 'marble_vanity', name: 'Marble Vanity', kind: 'floor', cat: 'facility', cost: 1900, points: 7, levelReq: 2, research: 'room_restroom2',
    size: [2, 0.5], rooms: ['restroom'], gear: 2.2, blurb: 'Brass taps, folded towels, a mirror that flatters.' },
  { id: 'jet_dryer', name: 'Jet Dryer', kind: 'wall', cat: 'facility', cost: 620, points: 2, levelReq: 2, research: 'room_restroom2',
    rooms: ['restroom'], gear: 0.9, blurb: 'Dry in eight seconds.' },
  { id: 'baby_change', name: 'Baby Changing Table', kind: 'wall', cat: 'facility', cost: 480, points: 2, levelReq: 2, research: 'room_restroom2',
    rooms: ['restroom'], gear: 0.9, blurb: 'Folds down. Parents remember it.' },
  { id: 'coffee_station', name: 'Coffee Station', kind: 'floor', cat: 'staff', cost: 640, points: 3, levelReq: 3, research: 'room_staff1',
    size: [1, 0.5], rooms: ['staff'], gear: 1.3, blurb: 'Real beans. Morale rises by lunchtime.' },
  { id: 'staff_sofa', name: 'Break Sofa', kind: 'floor', cat: 'staff', cost: 760, points: 5, levelReq: 3, research: 'room_staff1',
    size: [2, 1], rooms: ['staff'], gear: 1.5, blurb: 'Five minutes with your shoes off.' },
  { id: 'vending', name: 'Vending Machine', kind: 'floor', cat: 'staff', cost: 1200, points: 3, levelReq: 3, research: 'room_staff2',
    size: [1, 1], rooms: ['staff', 'activities'], gear: 1.6, blurb: 'B4 always gets stuck.' },
  { id: 'table_tennis', name: 'Table Tennis', kind: 'floor', cat: 'staff', cost: 1900, points: 6, levelReq: 3, research: 'room_staff2',
    size: [2.5, 1.5], rooms: ['staff', 'activities'], gear: 2.4, island: true, blurb: 'Guards against curators, every Friday.' },
  { id: 'toy_shelf', name: 'Toy Shelves', kind: 'floor', cat: 'service', cost: 760, points: 4, levelReq: 3, research: 'room_shop1',
    size: [1.5, 0.5], rooms: ['shop'], gear: 1.6, blurb: 'Plush dinosaurs and wooden knights.' },
  { id: 'jewel_counter', name: 'Jewellery Counter', kind: 'floor', cat: 'service', cost: 3400, points: 7, levelReq: 3, research: 'room_shop2',
    size: [2, 1], rooms: ['shop'], gear: 2.8, blurb: 'Replicas under glass, lit like the real thing.' },
  { id: 'cafe_booth', name: 'Café Booth', kind: 'floor', cat: 'service', cost: 980, points: 5, levelReq: 4, research: 'room_cafe1',
    size: [2, 1.5], rooms: ['cafe'], gear: 1.9, blurb: 'Two padded benches and a table between them.' },
  { id: 'ice_cream', name: 'Ice Cream Counter', kind: 'floor', cat: 'service', cost: 3200, points: 6, levelReq: 4, research: 'room_cafe2',
    size: [1.5, 1], rooms: ['cafe', 'activities'], gear: 2.6, blurb: 'Eight flavours. One is always beetroot.' },
  { id: 'vac_table', name: 'Relining Table', kind: 'floor', cat: 'staff', cost: 2200, points: 2, levelReq: 4, research: 'room_workshop1',
    size: [2, 1], rooms: ['workshop'], gear: 1.8, blurb: 'Holds an old canvas flat while it heals.' },
  { id: 'xray', name: 'X-ray Scanner', kind: 'floor', cat: 'staff', cost: 7800, points: 3, levelReq: 4, research: 'room_workshop2',
    size: [1.5, 1], rooms: ['workshop', 'research'], gear: 2.6, blurb: 'Shows the painting under the painting.' },
  { id: 'specimen_case', name: 'Specimen Drawers', kind: 'floor', cat: 'staff', cost: 980, points: 4, levelReq: 3, research: 'room_research1',
    size: [1.5, 0.5], rooms: ['research', 'learning'], gear: 1.6, blurb: 'Forty drawers. Nobody has opened them all.' },
  { id: 'big_scope', name: 'Electron Microscope', kind: 'floor', cat: 'staff', cost: 9500, points: 3, levelReq: 3, research: 'room_research2',
    size: [1.5, 1], rooms: ['research'], gear: 2.6, blurb: 'A grain of pigment, as big as a house.' },
  { id: 'orrery', name: 'Brass Orrery', kind: 'floor', cat: 'facility', cost: 2400, points: 8, levelReq: 6, research: 'room_learning1',
    size: [1.5, 1.5], rooms: ['learning', 'research'], gear: 1.8, island: true, blurb: 'The planets, on arms, turning.' },
  { id: 'smart_wall', name: 'Smart Screen', kind: 'wall', cat: 'facility', cost: 5200, points: 5, levelReq: 6, research: 'room_learning2',
    rooms: ['learning', 'research', 'staff'], gear: 2, blurb: 'Touch a dynasty and watch it rise and fall.' },
  { id: 'ball_pit', name: 'Ball Pit', kind: 'floor', cat: 'facility', cost: 3600, points: 6, levelReq: 7, research: 'room_activities1',
    size: [2, 2], rooms: ['activities'], gear: 2.4, island: true, blurb: 'Four hundred balls and one lost shoe.' },
  { id: 'climb_wall', name: 'Climbing Wall', kind: 'floor', cat: 'facility', cost: 6200, points: 7, levelReq: 7, research: 'room_activities2',
    size: [2, 1], rooms: ['activities'], gear: 3, blurb: 'Up is easy.' },
  { id: 'radio_desk', name: 'Radio Desk', kind: 'floor', cat: 'security', cost: 5200, points: 1, levelReq: 6, research: 'room_security1',
    size: [1.5, 1], rooms: ['security'], gear: 1.6, blurb: 'One voice in every guard\u2019s ear.' },
  { id: 'motion_sensor', name: 'Motion Sensors', kind: 'wall', cat: 'security', cost: 14000, points: 0, levelReq: 6, watch: 0.4, research: 'room_security2',
    blurb: 'A web of light nobody can cross at night.' },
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
    size: [2, 1], themed: id, research: 'set_' + id, rooms: ['exhibit'],
    blurb: `A period setting. Worth far more in a ${STYLES[id].name} room.`,
  });
}

export const DECOR_BY_ID: Record<string, DecorDef> =
  Object.fromEntries(DECOR.map(d => [d.id, d]));

/** may this stand in a room with that use? `old` things from before rooms had uses may stay among the art */
export const fitsRoom = (def: DecorDef, purpose: Purpose | null, old = false) =>
  !def.rooms || (purpose !== null && def.rooms.includes(purpose)) || (old && purpose === 'exhibit');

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
