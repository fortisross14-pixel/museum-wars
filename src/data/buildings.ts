/* ============================================================
   BUILDINGS — the places a museum can rent.
   Each building has one or more sections (floors or wings) and
   each section is a set of empty spaces on a shared tile grid. The
   first space of the first section comes with the lease; the others
   are rented one by one. Rents are per week. The player puts up the
   walls inside. Where two spaces join, the way through is listed on
   BOTH of them.
   ============================================================ */
import type { BuildingDef, LotDef, Side, DoorDef } from './types';
import { WING } from './wing';

/** the nine plots of a wing of one's own, three by three, each ten metres square */
const PLOTS = [[0, 2, 'South-west'], [1, 2, 'Gate'], [2, 2, 'South-east'], [0, 1, 'West'], [1, 1, 'Heart'], [2, 1, 'East'], [0, 0, 'North-west'], [1, 0, 'North'], [2, 0, 'North-east']] as const;
const plotId = (c: number, r: number) => `${WING}${r * 3 + c + 1}`;

const OPP: Record<Side, Side> = { N: 'S', S: 'N', E: 'W', W: 'E' };
const DX: Record<Side, number> = { N: 0, S: 0, E: 1, W: -1 };
const DZ: Record<Side, number> = { N: -1, S: 1, E: 0, W: 0 };

type LotSeed = Omit<LotDef, 'doors'> & { entry?: [number, number, Side] };

/** Layouts below are drawn on a coarse grid and enlarged here, so there is
 *  space for furniture that covers several tiles. Shared walls stay shared. */
const GROW = 2;
const g = (v: number) => Math.round(v * GROW);
/** the enlarged tile that sits in the middle of a coarse tile */
const mid = (v: number) => Math.floor((v + 0.5) * GROW);
function growDoor(x: number, z: number, side: Side): [number, number] {
  if (side === 'N') return [mid(x), g(z)];
  if (side === 'S') return [mid(x), g(z + 1) - 1];
  if (side === 'W') return [g(x), mid(z)];
  return [g(x + 1) - 1, mid(z)];
}

/** Build a section's spaces, wiring each way through onto both sides. */
function lots(seeds: LotSeed[], links: [string, number, number, Side, string][]): LotDef[] {
  const out: LotDef[] = seeds.map(s => {
    const doors: DoorDef[] = [];
    if (s.entry) {
      const [x, z] = growDoor(s.entry[0], s.entry[1], s.entry[2]);
      doors.push({ x, z, side: s.entry[2], to: 'outside' });
    }
    const rects = s.rects.map(r => ({ x: g(r.x), z: g(r.z), w: g(r.x + r.w) - g(r.x), d: g(r.z + r.d) - g(r.z) }));
    return { id: s.id, name: s.name, rects, rent: s.rent, doors };
  });
  const byId = Object.fromEntries(out.map(r => [r.id, r]));
  for (const [a, x0, z0, side, b] of links) {
    const [x, z] = growDoor(x0, z0, side);
    byId[a].doors.push({ x, z, side, to: b });
    byId[b].doors.push({ x: x + DX[side], z: z + DZ[side], side: OPP[side], to: a });
  }
  return out;
}

export const BUILDINGS: BuildingDef[] = [
  /* ---------------------------------------------------------- */
  {
    id: 'shop', name: 'The Corner Shop', district: 'Old Quarter',
    blurb: 'A tiny shopfront on a quiet street. Every great museum starts somewhere.',
    footfall: 1, levelReq: 1, deposit: 0, ground: '#a9c48f', wallCost: 20,
    sections: [{
      id: 'shop-g', name: 'Shop Floor', kind: 'floor',
      lots: lots([
        { id: 'shop-front', name: 'Front Room', rent: 220, rects: [{ x: 0, z: 3, w: 4, d: 4 }], entry: [1, 6, 'S'] },
        { id: 'shop-back', name: 'Back Room', rent: 200, rects: [{ x: 0, z: 0, w: 4, d: 3 }] },
      ], [['shop-front', 2, 3, 'N', 'shop-back']]),
    }],
  },
  /* ---------------------------------------------------------- */
  {
    id: 'loft', name: 'The Artists’ Loft', district: 'Canal Quarter',
    blurb: 'A converted workshop with tall walls and room to breathe.',
    footfall: 1.35, levelReq: 4, deposit: 6000, ground: '#b5c2a0', wallCost: 35,
    sections: [{
      id: 'loft-g', name: 'Loft Floor', kind: 'floor',
      lots: lots([
        { id: 'loft-main', name: 'Main Loft', rent: 3200,
          rects: [{ x: 0, z: 3, w: 7, d: 5 }, { x: 0, z: 0, w: 4, d: 3 }], entry: [3, 7, 'S'] },
        { id: 'loft-studio', name: 'Studio', rent: 900, rects: [{ x: 4, z: 0, w: 3, d: 3 }] },
        { id: 'loft-annex', name: 'Annex', rent: 1700, rects: [{ x: 7, z: 3, w: 4, d: 5 }] },
      ], [
        ['loft-main', 3, 1, 'E', 'loft-studio'],
        ['loft-main', 6, 5, 'E', 'loft-annex'],
      ]),
    }],
  },
  /* ---------------------------------------------------------- */
  {
    id: 'townhouse', name: 'Garden Square House', district: 'Garden Square',
    blurb: 'An elegant town house on two floors, a short walk from the park.',
    footfall: 1.9, levelReq: 5, deposit: 22000, ground: '#9fc48a', wallCost: 60,
    sections: [
      {
        id: 'th-g', name: 'Ground Floor', kind: 'floor',
        lots: lots([
          { id: 'th-hall', name: 'Entrance Hall', rent: 8500, rects: [{ x: 4, z: 3, w: 4, d: 6 }], entry: [5, 8, 'S'] },
          { id: 'th-west', name: 'West Salon', rent: 5200, rects: [{ x: 0, z: 3, w: 4, d: 6 }] },
          { id: 'th-east', name: 'East Parlour', rent: 5200, rects: [{ x: 8, z: 3, w: 4, d: 6 }] },
          { id: 'th-garden', name: 'Garden Room', rent: 5400, rects: [{ x: 2, z: 0, w: 8, d: 3 }] },
        ], [
          ['th-hall', 4, 6, 'W', 'th-west'],
          ['th-hall', 7, 6, 'E', 'th-east'],
          ['th-hall', 5, 3, 'N', 'th-garden'],
        ]),
      },
      {
        id: 'th-u', name: 'Upper Floor', kind: 'floor',
        lots: lots([
          { id: 'th-landing', name: 'Landing Gallery', rent: 6800, rects: [{ x: 3, z: 2, w: 6, d: 5 }], entry: [5, 6, 'S'] },
          { id: 'th-library', name: 'Library', rent: 3400, rects: [{ x: 0, z: 2, w: 3, d: 5 }] },
          { id: 'th-study', name: 'Study', rent: 3400, rects: [{ x: 9, z: 2, w: 3, d: 5 }] },
          { id: 'th-cabinet', name: 'Cabinet', rent: 2800, rects: [{ x: 3, z: 0, w: 6, d: 2 }] },
        ], [
          ['th-landing', 3, 4, 'W', 'th-library'],
          ['th-landing', 8, 4, 'E', 'th-study'],
          ['th-landing', 5, 2, 'N', 'th-cabinet'],
        ]),
      },
    ],
  },
  /* ---------------------------------------------------------- */
  {
    id: 'warehouse', name: 'Dockside Warehouse', district: 'The Harbour',
    blurb: 'Four cavernous bays on the water. Cheap space, and lots of it.',
    footfall: 1.7, levelReq: 6, deposit: 45000, ground: '#9db4b8', wallCost: 60,
    sections: [{
      id: 'wh-g', name: 'Warehouse Floor', kind: 'floor',
      lots: lots([
        { id: 'wh-1', name: 'Quay Bay', rent: 16000, rects: [{ x: 0, z: 7, w: 8, d: 7 }], entry: [4, 13, 'S'] },
        { id: 'wh-2', name: 'Crane Bay', rent: 12000, rects: [{ x: 8, z: 7, w: 8, d: 7 }] },
        { id: 'wh-3', name: 'Salt Bay', rent: 12000, rects: [{ x: 0, z: 0, w: 8, d: 7 }] },
        { id: 'wh-4', name: 'Rope Bay', rent: 12000, rects: [{ x: 8, z: 0, w: 8, d: 7 }] },
      ], [
        ['wh-1', 7, 10, 'E', 'wh-2'],
        ['wh-1', 4, 7, 'N', 'wh-3'],
        ['wh-3', 7, 3, 'E', 'wh-4'],
        ['wh-2', 12, 7, 'N', 'wh-4'],
      ]),
    }],
  },
  /* ---------------------------------------------------------- */
  {
    id: 'civic', name: 'The Civic Museum', district: 'Museum Mile',
    blurb: 'A proper museum building with a great atrium and two wings.',
    footfall: 2.8, levelReq: 7, deposit: 160000, ground: '#a8c796', wallCost: 250,
    sections: [
      {
        id: 'cv-c', name: 'Central Hall', kind: 'floor',
        lots: lots([
          { id: 'cv-atrium', name: 'Atrium', rent: 70000, rects: [{ x: 3, z: 3, w: 8, d: 8 }], entry: [7, 10, 'S'] },
          { id: 'cv-north', name: 'North Gallery', rent: 28000, rects: [{ x: 3, z: 0, w: 8, d: 3 }] },
          { id: 'cv-cabw', name: 'West Cabinet', rent: 20000, rects: [{ x: 0, z: 4, w: 3, d: 6 }] },
          { id: 'cv-cabe', name: 'East Cabinet', rent: 20000, rects: [{ x: 11, z: 4, w: 3, d: 6 }] },
        ], [
          ['cv-atrium', 7, 3, 'N', 'cv-north'],
          ['cv-atrium', 3, 7, 'W', 'cv-cabw'],
          ['cv-atrium', 10, 7, 'E', 'cv-cabe'],
        ]),
      },
      {
        id: 'cv-e', name: 'East Wing', kind: 'wing',
        lots: lots([
          { id: 'cv-e1', name: 'East Gallery I', rent: 38000, rects: [{ x: 0, z: 0, w: 6, d: 6 }], entry: [0, 3, 'W'] },
          { id: 'cv-e2', name: 'East Gallery II', rent: 36000, rects: [{ x: 6, z: 0, w: 6, d: 6 }] },
          { id: 'cv-e3', name: 'East Gallery III', rent: 36000, rects: [{ x: 12, z: 0, w: 6, d: 6 }] },
        ], [
          ['cv-e1', 5, 3, 'E', 'cv-e2'],
          ['cv-e2', 11, 3, 'E', 'cv-e3'],
        ]),
      },
      {
        id: 'cv-w', name: 'West Wing', kind: 'wing',
        lots: lots([
          { id: 'cv-w1', name: 'Long Gallery', rent: 46000, rects: [{ x: 0, z: 3, w: 12, d: 4 }], entry: [11, 5, 'E'] },
          { id: 'cv-w2', name: 'Print Room', rent: 19000, rects: [{ x: 0, z: 0, w: 6, d: 3 }] },
          { id: 'cv-w3', name: 'Treasury', rent: 19000, rects: [{ x: 6, z: 0, w: 6, d: 3 }] },
        ], [
          ['cv-w1', 3, 3, 'N', 'cv-w2'],
          ['cv-w1', 9, 3, 'N', 'cv-w3'],
        ]),
      },
    ],
  },
  /* ---------------------------------------------------------- */
  {
    id: 'palace', name: 'The Grand Palace', district: 'Royal Park',
    blurb: 'A palace of state rooms and endless galleries. The address of a world museum.',
    footfall: 4.2, levelReq: 9, deposit: 1500000, ground: '#96c285', wallCost: 1200,
    sections: [
      {
        id: 'pl-s', name: 'State Floor', kind: 'floor',
        lots: lots([
          { id: 'pl-hall', name: 'Grand Hall', rent: 480000, rects: [{ x: 4, z: 4, w: 10, d: 8 }], entry: [9, 11, 'S'] },
          { id: 'pl-ball', name: 'Ballroom', rent: 260000, rects: [{ x: 4, z: 0, w: 10, d: 4 }] },
          { id: 'pl-wg', name: 'West Gallery', rent: 220000, rects: [{ x: 0, z: 2, w: 4, d: 10 }] },
          { id: 'pl-eg', name: 'East Gallery', rent: 220000, rects: [{ x: 14, z: 2, w: 4, d: 10 }] },
        ], [
          ['pl-hall', 9, 4, 'N', 'pl-ball'],
          ['pl-hall', 4, 7, 'W', 'pl-wg'],
          ['pl-hall', 13, 7, 'E', 'pl-eg'],
        ]),
      },
      {
        id: 'pl-n', name: 'North Wing', kind: 'wing',
        lots: lots([
          { id: 'pl-n1', name: 'Mirror Room', rent: 210000, rects: [{ x: 0, z: 6, w: 6, d: 6 }], entry: [3, 11, 'S'] },
          { id: 'pl-n2', name: 'Blue Room', rent: 200000, rects: [{ x: 6, z: 6, w: 6, d: 6 }] },
          { id: 'pl-n3', name: 'Gold Room', rent: 200000, rects: [{ x: 0, z: 0, w: 6, d: 6 }] },
          { id: 'pl-n4', name: 'Jade Room', rent: 200000, rects: [{ x: 6, z: 0, w: 6, d: 6 }] },
        ], [
          ['pl-n1', 5, 9, 'E', 'pl-n2'],
          ['pl-n1', 3, 6, 'N', 'pl-n3'],
          ['pl-n3', 5, 3, 'E', 'pl-n4'],
        ]),
      },
      {
        id: 'pl-u', name: 'Upper Floor', kind: 'floor',
        lots: lots([
          { id: 'pl-u1', name: 'Long Gallery', rent: 320000, rects: [{ x: 0, z: 4, w: 16, d: 4 }], entry: [8, 7, 'S'] },
          { id: 'pl-u2', name: 'West Cabinet', rent: 110000, rects: [{ x: 0, z: 0, w: 5, d: 4 }] },
          { id: 'pl-u3', name: 'Royal Cabinet', rent: 130000, rects: [{ x: 5, z: 0, w: 6, d: 4 }] },
          { id: 'pl-u4', name: 'East Cabinet', rent: 110000, rects: [{ x: 11, z: 0, w: 5, d: 4 }] },
        ], [
          ['pl-u1', 2, 4, 'N', 'pl-u2'],
          ['pl-u1', 8, 4, 'N', 'pl-u3'],
          ['pl-u1', 13, 4, 'N', 'pl-u4'],
        ]),
      },
      {
        // bought and built, not rented: `rent` is what a hall costs to keep up
        id: WING, name: 'Your Wing', kind: 'wing',
        lots: lots(
          PLOTS.map(([c, r, name]) => ({ id: plotId(c, r), name: `${name} Plot`, rent: 180000, rects: [{ x: c * 5, z: r * 5, w: 5, d: 5 }], ...(c === 1 && r === 2 ? { entry: [7, 14, 'S'] as [number, number, Side] } : {}) })),
          PLOTS.flatMap(([c, r]) => [
            ...(c < 2 ? [[plotId(c, r), c * 5 + 4, r * 5 + 2, 'E', plotId(c + 1, r)] as [string, number, number, Side, string]] : []),
            ...(r > 0 ? [[plotId(c, r), c * 5 + 2, r * 5, 'N', plotId(c, r - 1)] as [string, number, number, Side, string]] : []),
          ])),
      },
    ],
  },
];

/** one square room to practise hanging in: not a place anyone can rent */
export const PRACTICE_ROOM: BuildingDef = {
  id: 'practice', name: 'Practice Room', district: 'Old Quarter', blurb: '',
  footfall: 1, levelReq: 1, deposit: 0, ground: '#a9c48f', wallCost: 0,
  sections: [{
    id: 'practice-g', name: 'Practice Room', kind: 'floor',
    lots: lots([{ id: 'practice-room', name: 'Practice Room', rent: 0, rects: [{ x: 0, z: 0, w: 3, d: 3 }], entry: [1, 2, 'S'] }], []),
  }],
};

export const BUILDING_BY_ID: Record<string, BuildingDef> =
  Object.fromEntries([...BUILDINGS, PRACTICE_ROOM].map(b => [b.id, b]));
