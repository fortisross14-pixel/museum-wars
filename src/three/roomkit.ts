/* ============================================================
   ROOM KIT — furniture for the rooms behind the galleries: rest
   rooms, staff rooms, shops, cafés, workshops, classrooms, play
   rooms. Built w x d tiles about the origin, front towards +Z;
   wall pieces are centred on their hook, back on z = 0.
   ============================================================ */
import * as THREE from 'three';
import { C, ball, bar, bookcase, box, chair, cushion, cyl, disc, glass, kidsPlayground, lathe, lit, of, prism, slab, star, stool, tiles, tube } from './furniture';
import { GLASS, turned } from './surface';

type G = THREE.Group;
const PAPER = 0xfbf7ee, TILE = 0xcfe3ee, OAK = 0xb98a5a;
/** legs at the corners and a top: any table */
function table(g: THREE.Object3D, w: number, d: number, h: number, top: number, leg: number, x = 0, z = 0) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.07, h - 0.05, 0.07, leg, x + sx * (w / 2 - 0.09), 0, z + sz * (d / 2 - 0.09));
  box(g, w, 0.06, d, top, x, h - 0.06, z);
}
const mug = (g: THREE.Object3D, c: number, x: number, y: number, z: number) => cyl(g, 0.045, 0.035, 0.08, c, x, y, z, 6);
/** small coloured cards on a board */
function cards(g: THREE.Object3D, list: [number, number, number, number, number][], z: number) {
  for (const [x, y, w, h, c] of list) box(g, w, h, 0.012, c, x, y, z).rotation.z = ((x * 37 + y * 11) % 1) * 0.12;
}

const KIT: Record<string, (g: G) => void> = {
  toilet(g) {
    const H = 1.42, panel = 0x8fb8cc;
    box(g, 0.94, 0.03, 0.94, 0xf4f8fa);
    tiles(g, 'loo-floor', TILE, 0.034, [[-0.22, -0.22, 0.42, 0.42], [0.22, 0.22, 0.42, 0.42]]);
    box(g, 0.94, H, 0.05, panel, 0, 0, -0.445);
    for (const s of [-1, 1]) box(g, 0.05, H, 0.92, panel, s * 0.445, 0, 0);
    box(g, 0.98, 0.05, 0.08, C.trim, 0, H, 0.42);
    // the door stands ajar
    const door = new THREE.Group();
    door.position.set(-0.4, 0, 0.44); door.rotation.y = 0.75;
    box(door, 0.76, 1.2, 0.035, 0x4d88a6, 0.38, 0.14);
    cyl(door, 0.03, 0.03, 0.04, C.steel, 0.66, 0.7, 0.03, 6).rotation.x = Math.PI / 2;
    g.add(door);
    box(g, 0.24, 0.22, 0.3, C.white, 0, 0.03, 0);
    cyl(g, 0.17, 0.13, 0.08, C.white, 0, 0.24, 0.04, 12);
    cyl(g, 0.12, 0.12, 0.012, 0x9fd4e8, 0, 0.32, 0.04, 12);
    box(g, 0.36, 0.34, 0.14, C.white, 0, 0.28, -0.33);
    cyl(g, 0.035, 0.035, 0.02, C.steel, 0, 0.62, -0.33, 8);
    cyl(g, 0.055, 0.055, 0.1, PAPER, 0.38, 0.5, 0.05, 8).rotation.z = Math.PI / 2;
  },
  sink(g) {
    box(g, 0.84, 0.6, 0.44, 0x7fb0c8, 0, 0, -0.2);
    box(g, 0.38, 0.44, 0.012, 0x6b9db6, -0.2, 0.08, 0.026); box(g, 0.38, 0.44, 0.012, 0x6b9db6, 0.2, 0.08, 0.026);
    box(g, 0.92, 0.07, 0.54, C.white, 0, 0.6, -0.18);
    cyl(g, 0.19, 0.14, 0.03, 0xdce9ee, 0, 0.66, -0.14, 14);
    cyl(g, 0.15, 0.15, 0.012, 0x8fd0e6, 0, 0.684, -0.14, 14);
    cyl(g, 0.022, 0.022, 0.14, C.steel, 0, 0.67, -0.34, 6); box(g, 0.035, 0.03, 0.14, C.steel, 0, 0.79, -0.29);
    box(g, 0.78, 0.6, 0.04, C.trim, 0, 0.92, -0.44); box(g, 0.68, 0.5, 0.012, 0xd3f0fa, 0, 0.97, -0.415);
    bar(g, -0.2, 1.05, 0.02, 1.4, 0.05, 0.004, 0xf4fcff, -0.406);
    cyl(g, 0.035, 0.04, 0.11, C.pink, 0.32, 0.67, -0.2, 8); box(g, 0.05, 0.02, 0.02, C.white, 0.32, 0.79, -0.18);
  },
  hand_dryer(g) {
    box(g, 0.34, 0.3, 0.2, C.white, 0, -0.42, 0.1); box(g, 0.26, 0.05, 0.03, C.ink, 0, -0.36, 0.2);
    cyl(g, 0.05, 0.06, 0.08, C.steel, 0, -0.5, 0.12, 8); lit(box(g, 0.05, 0.02, 0.01, 0x4ade80, 0.1, -0.2, 0.203), 0x4ade80);
    box(g, 0.3, 0.22, 0.02, C.blue, 0, 0.12, 0.012); for (const x of [-0.07, 0, 0.07]) box(g, 0.022, 0.11, 0.01, C.white, x, 0.17, 0.026);
  },
  locker(g) {
    box(g, 0.92, 1.32, 0.46, 0x4f6a8f, 0, 0, -0.2); box(g, 0.96, 0.05, 0.5, 0x3d5474, 0, 1.32, -0.2);
    [0x7d9cc4, 0x5fa89e, 0xe0a24a].forEach((c, i) => {
      const x = (i - 1) * 0.295;
      box(g, 0.265, 1.2, 0.025, c, x, 0.06, 0.035);
      for (const y of [1.08, 1.13, 1.18]) box(g, 0.14, 0.02, 0.01, 0x35475f, x, y, 0.05);
      box(g, 0.03, 0.12, 0.03, C.brass, x + 0.08, 0.6, 0.05);
    });
    box(g, 0.3, 0.16, 0.24, 0xc9a06a, -0.2, 1.37, -0.2); ball(g, 0.12, C.red, 0.22, 1.46, -0.18, 0.8);
    box(g, 0.16, 0.24, 0.02, C.coral, 0.295, 0.4, 0.056);
  },
  staff_table(g) {
    cyl(g, 0.3, 0.34, 0.04, C.woodDk, 0, 0, 0, 12); cyl(g, 0.07, 0.07, 0.46, C.woodDk, 0, 0.04, 0, 8);
    cyl(g, 0.62, 0.62, 0.06, OAK, 0, 0.5, 0, 16);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) chair(g, sx * 0.5, 0, sz * 0.62, sz > 0 ? Math.PI : 0, sx * sz > 0 ? C.teal : C.brass, C.ink);
    mug(g, C.red, 0.2, 0.56, 0.2); mug(g, C.white, -0.28, 0.56, -0.12);
    cyl(g, 0.13, 0.13, 0.12, 0x3f8fd0, 0.02, 0.56, -0.05, 12); cyl(g, 0.135, 0.135, 0.03, C.trim, 0.02, 0.68, -0.05, 12);
    box(g, 0.3, 0.014, 0.22, PAPER, -0.18, 0.56, 0.25).rotation.y = 0.4;
  },
  kitchenette(g) {
    box(g, 1.84, 0.68, 0.6, C.cream, 0, 0, -0.16); box(g, 1.9, 0.06, 0.66, OAK, 0, 0.68, -0.15);
    for (const x of [-0.66, -0.2, 0.26]) { box(g, 0.42, 0.52, 0.015, 0xe0d6bf, x, 0.08, 0.145); box(g, 0.03, 0.12, 0.03, C.brass, x + 0.14, 0.36, 0.16); }
    // a small fridge at the end, taller than the counter
    box(g, 0.44, 1.16, 0.6, 0xe7edf0, 0.7, 0, -0.14); box(g, 0.4, 0.02, 0.01, 0xb8c4ca, 0.7, 0.74, 0.165); box(g, 0.03, 0.22, 0.03, C.steel, 0.56, 0.82, 0.17); box(g, 0.03, 0.3, 0.03, C.steel, 0.56, 0.36, 0.17);
    cards(g, [[0.74, 0.92, 0.09, 0.09, C.yellow], [0.84, 0.5, 0.08, 0.1, C.pink]], 0.166);
    const t = 0.74;
    box(g, 0.44, 0.27, 0.34, C.ink, -0.6, t, -0.2); box(g, 0.26, 0.17, 0.01, 0x55707f, -0.66, t + 0.05, -0.028); lit(box(g, 0.06, 0.03, 0.01, 0x7bffb0, -0.46, t + 0.18, -0.026), 0x7bffb0);
    cyl(g, 0.07, 0.1, 0.17, C.steel, -0.16, t, -0.2, 10); cyl(g, 0.03, 0.05, 0.04, C.ink, -0.16, t + 0.17, -0.2, 8); box(g, 0.03, 0.13, 0.03, C.ink, -0.04, t + 0.03, -0.2);
    mug(g, C.teal, 0.08, t, -0.02); mug(g, C.coral, 0.2, t, -0.12); mug(g, C.brass, 0.32, t, -0.02);
    box(g, 1.3, 0.05, 0.22, OAK, -0.24, 1.3, -0.36); for (const [x, c] of [[-0.7, C.red], [-0.5, C.green], [-0.3, C.yellow]]) cyl(g, 0.055, 0.055, 0.15, c, x, 1.35, -0.36, 8);
    for (const x of [0, 0.16, 0.32]) cyl(g, 0.07, 0.045, 0.06, C.white, x, 1.35, -0.36, 10);
  },
  notice_board(g) {
    box(g, 0.88, 0.66, 0.035, C.wood, 0, -0.3, 0.018); box(g, 0.8, 0.58, 0.012, 0xd2a873, 0, -0.26, 0.04);
    cards(g, [[-0.25, 0.02, 0.2, 0.24, PAPER], [0, 0.08, 0.18, 0.16, C.yellow], [0.24, 0, 0.22, 0.26, 0xcfe8ff], [-0.22, -0.2, 0.18, 0.14, C.pink], [0.04, -0.2, 0.2, 0.2, PAPER], [0.28, -0.18, 0.14, 0.12, C.green]], 0.052);
    for (const [x, y, c] of [[-0.25, 0.23, C.red], [0, 0.22, C.blue], [0.24, 0.23, C.red], [0.04, -0.03, C.green]]) ball(g, 0.018, c, x, y, 0.065);
    ball(g, 0.05, 0x3f5f9e, -0.38, -0.36, 0.06, 1.2); box(g, 0.05, 0.12, 0.04, 0x3f5f9e, -0.38, -0.46, 0.05);
  },
  till(g) {
    box(g, 1.8, 0.74, 0.54, C.teal, 0, 0, 0); box(g, 1.9, 0.07, 0.64, OAK, 0, 0.74, 0);
    for (const x of [-0.58, 0, 0.58]) box(g, 0.5, 0.5, 0.012, 0x3aa396, x, 0.12, 0.275);
    disc(g, 0.17, 0.014, C.brass, 0, 0.38, 0.288, 14); star(g, 5, 0.12, 0.45, 0.012, C.white, 0, 0.38, 0.296);
    const t = 0.81;
    box(g, 0.4, 0.14, 0.34, C.ink, -0.4, t, -0.04); const scr = box(g, 0.32, 0.2, 0.03, 0x3a4650, -0.4, t + 0.15, -0.1); scr.rotation.x = -0.25;
    lit(box(g, 0.26, 0.13, 0.01, 0x9be7a8, -0.4, t + 0.19, -0.075), 0x9be7a8).rotation.x = -0.25;
    cyl(g, 0.07, 0.09, 0.05, C.brass, 0.02, t, 0.12, 10); ball(g, 0.055, C.brass, 0.02, t + 0.06, 0.12, 0.8);
    [C.coral, C.yellow, 0x7fb3e0].forEach((c, i) => { const x = 0.38 + i * 0.2; box(g, 0.16, 0.2 + i * 0.03, 0.12, c, x, t, -0.06 + (i % 2) * 0.08); box(g, 0.08, 0.05, 0.02, C.white, x, t + 0.2 + i * 0.03, -0.06 + (i % 2) * 0.08); });
  },
  book_shelf(g) {
    bookcase(g, 0, 0, -0.2, 1.84, 1.36, 0.42, 3, 9, OAK, C.woodDk); box(g, 1.9, 0.05, 0.48, C.wood, 0, 1.36, -0.2);
    // the best sellers, face out on a low step
    box(g, 1.7, 0.2, 0.3, OAK, 0, 0, 0.24);
    [C.coral, C.navy, C.yellow, C.teal].forEach((c, i) => { const x = -0.6 + i * 0.4; box(g, 0.24, 0.32, 0.05, c, x, 0.2, 0.22).rotation.x = -0.25; box(g, 0.14, 0.1, 0.01, C.white, x, 0.34, 0.232).rotation.x = -0.25; });
  },
  poster_rack(g) {
    cyl(g, 0.34, 0.37, 0.08, C.wood, 0, 0, 0, 12); cyl(g, 0.03, 0.03, 1.28, C.steel, 0, 0.08, 0, 6);
    [0, 1, 2].forEach(i => {
      const p = new THREE.Group(); p.rotation.y = i * Math.PI * 2 / 3 + 0.3;
      box(p, 0.5, 0.68, 0.025, C.ink, 0, 0.55, 0.17); box(p, 0.44, 0.62, 0.012, [0xf4b860, 0x7fb3e0, 0xe58a9b][i], 0, 0.58, 0.186);
      if (i === 0) disc(p, 0.13, 0.01, C.coral, 0, 0.92, 0.196, 12); else if (i === 1) prism(p, 0.3, 0.26, 0.01, C.white, 0, 0.72, 0.196); else box(p, 0.16, 0.34, 0.01, C.navy, 0, 0.72, 0.196);
      g.add(p);
    });
    [C.yellow, C.coral, C.teal, C.white].forEach((c, i) => cyl(g, 0.045, 0.045, 0.42, c, Math.cos(i * 1.57) * 0.18, 0.08, Math.sin(i * 1.57) * 0.18, 8));
    ball(g, 0.06, C.brass, 0, 1.4, 0);
  },
  cafe_counter(g) {
    box(g, 2.8, 0.78, 0.6, 0x6b4a34, 0, 0, -0.05); box(g, 2.9, 0.07, 0.72, 0xeee3cf, 0, 0.78, -0.05);
    for (let i = 0; i < 9; i++) box(g, 0.26, 0.6, 0.012, i % 2 ? 0x8a6146 : 0x7a543b, -1.24 + i * 0.31, 0.09, 0.256);
    const t = 0.85;
    // the espresso machine
    box(g, 0.74, 0.42, 0.42, C.coral, -0.9, t, -0.12); box(g, 0.78, 0.05, 0.46, C.steel, -0.9, t + 0.42, -0.12); box(g, 0.6, 0.16, 0.02, C.ink, -0.9, t + 0.06, 0.095);
    for (const x of [-1.05, -0.75]) { cyl(g, 0.045, 0.045, 0.06, C.steel, x, t + 0.24, 0.13, 8); box(g, 0.03, 0.03, 0.16, C.ink, x, t + 0.25, 0.22); cyl(g, 0.04, 0.03, 0.06, C.white, x, t + 0.02, 0.13, 8); }
    for (const x of [-1.1, -0.96, -0.82, -0.68]) cyl(g, 0.045, 0.035, 0.06, C.white, x, t + 0.47, -0.12, 8);
    // flapjacks under a dome, the till, jars
    cyl(g, 0.2, 0.2, 0.03, C.wood, -0.12, t, 0.02, 12); for (const [x, z] of [[-0.18, 0], [-0.06, 0.06], [-0.1, -0.08]]) box(g, 0.1, 0.06, 0.1, 0xd99a4a, x, t + 0.03, z);
    const dome = new THREE.Group(); dome.position.set(-0.12, 0, 0.02); g.add(dome); glass(dome, 0.32, 0.18, 0.32, t + 0.03);
    box(g, 0.32, 0.14, 0.28, C.ink, 0.42, t, -0.05); lit(box(g, 0.2, 0.08, 0.01, 0x9be7a8, 0.42, t + 0.05, -0.204), 0x9be7a8);
    for (const [x, c] of [[0.86, 0x8a5a34], [1.04, 0xe9c46a], [1.22, C.pink]]) { cyl(g, 0.07, 0.07, 0.2, c, x, t, 0.02, 10); cyl(g, 0.075, 0.075, 0.04, C.wood, x, t + 0.2, 0.02, 10); }
    // the menu, held up behind
    for (const x of [-0.62, 0.62]) box(g, 0.05, 1.72, 0.05, C.woodDk, x, 0, -0.42);
    box(g, 1.5, 0.52, 0.04, 0x2b3a36, 0, 1.24, -0.42); box(g, 1.56, 0.04, 0.08, C.wood, 0, 1.74, -0.42);
    [0, 1, 2, 3].forEach(i => { box(g, 0.5 - (i % 2) * 0.12, 0.03, 0.01, PAPER, -0.38, 1.6 - i * 0.09, -0.395); box(g, 0.12, 0.03, 0.01, C.yellow, 0.05, 1.6 - i * 0.09, -0.395); });
    cyl(g, 0.09, 0.07, 0.12, C.white, 0.46, 1.36, -0.39, 10).rotation.x = 0.3;
  },
  cafe_table(g) {
    cyl(g, 0.24, 0.27, 0.03, C.ink, 0, 0, 0, 12); cyl(g, 0.035, 0.035, 0.47, C.ink, 0, 0.03, 0, 6); cyl(g, 0.36, 0.36, 0.05, 0xf3ead9, 0, 0.5, 0, 16);
    chair(g, -0.64, 0, 0, Math.PI / 2, C.coral, C.wood); chair(g, 0.64, 0, 0, -Math.PI / 2, C.coral, C.wood);
    mug(g, C.white, -0.16, 0.55, 0.08); mug(g, C.white, 0.18, 0.55, -0.06); cyl(g, 0.035, 0.05, 0.1, C.teal, 0, 0.55, -0.12, 8);
    ball(g, 0.05, C.pink, 0, 0.7, -0.12); ball(g, 0.035, C.yellow, 0.05, 0.67, -0.1);
  },
  cake_case(g) {
    box(g, 0.84, 0.5, 0.62, C.coral, 0, 0, 0); box(g, 0.9, 0.05, 0.68, PAPER, 0, 0.5, 0); glass(g, 0.82, 0.72, 0.58, 0.55);
    box(g, 0.76, 0.02, 0.5, 0xe8f4f8, 0, 0.9, 0);
    const cake = (x: number, y: number, r: number, a: number, b: number) => { cyl(g, r, r, 0.1, a, x, y, 0, 12); cyl(g, r + 0.008, r, 0.035, b, x, y + 0.1, 0, 12); ball(g, 0.03, C.red, x, y + 0.155, 0); };
    cake(-0.18, 0.57, 0.15, 0xc98a56, PAPER); cake(0.2, 0.57, 0.13, 0x6b3f2a, C.pink); cake(0.02, 0.92, 0.17, 0xf0cf8a, C.white);
    for (let i = 0; i < 4; i++) box(g, 0.19, 0.12, 0.012, i % 2 ? C.white : 0xf0a08f, -0.29 + i * 0.193, 0.3, 0.316);
  },
  paint_rack(g) {
    for (const x of [-0.88, 0, 0.88]) for (const z of [-0.36, 0.3]) box(g, 0.05, 1.3, 0.05, C.wood, x, 0, z);
    for (const y of [0.1, 0.72, 1.28]) box(g, 1.84, 0.04, 0.72, OAK, 0, y, -0.03);
    const cols = [0x7fb3a6, 0xc9744f, 0x5f7fb5, 0xd9b45a, 0x8a5b7a, 0x6f9a5a, 0xb54a4a, 0x4a6f78];
    for (let i = 0; i < 8; i++) { const x = -0.76 + i * 0.217, lo = i % 3 === 0 ? 0.4 : 0.48; for (const [y, k] of [[0.14, i], [0.76, i + 3]]) { box(g, 0.04, lo, 0.6, C.brass, x, y, -0.03); box(g, 0.045, lo - 0.08, 0.5, cols[k % 8], x, y + 0.04, -0.03); } }
    for (const [x, c] of [[-0.6, C.red], [-0.42, C.blue], [-0.24, C.yellow]]) cyl(g, 0.06, 0.06, 0.12, c, x, 1.32, 0, 8);
    cyl(g, 0.07, 0.07, 0.16, C.white, 0.5, 1.32, 0, 8); for (const k of [-1, 0, 1]) cyl(g, 0.01, 0.01, 0.2, C.wood, 0.5 + k * 0.03, 1.4, 0, 5).rotation.z = -k * 0.25;
  },
  inspect_easel(g) {
    for (const s of [-1, 1]) bar(g, s * 0.36, 0, s * 0.07, 1.36, 0.05, 0.05, C.wood, 0.1); const back = box(g, 0.05, 1.3, 0.05, C.wood, 0, 0, -0.2); back.rotation.x = 0.26;
    box(g, 0.66, 0.05, 0.14, C.wood, 0, 0.5, 0.14);
    box(g, 0.6, 0.5, 0.04, C.brass, 0, 0.56, 0.13); box(g, 0.5, 0.4, 0.015, 0x6f9fb5, 0, 0.61, 0.15); box(g, 0.5, 0.14, 0.018, 0x5f8a56, 0, 0.61, 0.151); disc(g, 0.05, 0.012, C.yellow, 0.13, 0.9, 0.16, 10);
    // the lamp and the lens on their arm
    bar(g, 0.38, 0.2, 0.42, 1.3, 0.035, 0.035, C.steel, -0.1); box(g, 0.035, 0.035, 0.5, C.steel, 0.4, 1.28, 0.12);
    const ring = disc(g, 0.17, 0.03, C.ink, 0.24, 0.92, 0.36, 14); ring.rotation.z = 0; disc(g, 0.14, 0.036, 0xd3f0fa, 0.24, 0.92, 0.36, 14);
    lit(cyl(g, 0.05, 0.11, 0.09, 0xffe9a8, 0.36, 1.2, 0.34, 10), 0xffe9a8);
  },
  archive_shelf(g) {
    box(g, 1.86, 1.5, 0.05, C.woodDk, 0, 0, -0.42); for (const x of [-0.92, 0, 0.92]) box(g, 0.05, 1.54, 0.5, C.wood, x, 0, -0.18);
    for (const y of [0.04, 0.42, 0.8, 1.18, 1.5]) box(g, 1.86, 0.04, 0.5, C.wood, 0, y, -0.18);
    const col = [0xb98a5a, 0x7d8b99, 0x9b5a4a, 0xd3c09a, 0x5a7a6a];
    for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) { if ((r * 5 + i) % 7 === 3) continue; const x = -0.77 + i * 0.275 + (i > 2 ? 0.165 : 0); box(g, 0.24, 0.22 + ((r + i) % 3) * 0.03, 0.36, col[(r * 2 + i) % 5], x, 0.08 + r * 0.38, -0.16); box(g, 0.12, 0.06, 0.01, PAPER, x, 0.16 + r * 0.38, 0.026); }
    // the ladder
    for (const s of [-1, 1]) { const rail = box(g, 0.04, 1.5, 0.04, C.brass, 0.5 + s * 0.14, 0, 0.2); rail.rotation.x = -0.2; }
    for (let i = 0; i < 5; i++) box(g, 0.28, 0.03, 0.04, C.brass, 0.5, 0.22 + i * 0.27, 0.305 - i * 0.054);
  },
  map_board(g) {
    box(g, 0.94, 0.7, 0.04, C.woodDk, 0, -0.32, 0.02); box(g, 0.86, 0.62, 0.012, 0xbcd9e3, 0, -0.28, 0.046);
    for (const [x, y, w, h] of [[-0.24, 0.06, 0.26, 0.2], [-0.16, -0.18, 0.13, 0.22], [0.06, 0.1, 0.16, 0.14], [0.08, -0.12, 0.17, 0.22], [0.28, 0.04, 0.22, 0.2], [0.33, -0.2, 0.12, 0.1]]) { box(g, w, h * 0.7, 0.012, 0x9cb872, x, y, 0.056); box(g, w * 0.65, h, 0.012, 0x9cb872, x + 0.01, y - h * 0.15, 0.056); }
    bar(g, -0.24, 0.12, 0.08, -0.02, 0.012, 0.01, C.red, 0.072); bar(g, 0.08, -0.02, 0.28, 0.12, 0.012, 0.01, C.red, 0.072);
    for (const [x, y] of [[-0.24, 0.12], [0.08, -0.02], [0.28, 0.12]]) ball(g, 0.028, C.red, x, y, 0.08);
  },
  learning_table(g) {
    table(g, 1.3, 0.72, 0.5, C.yellow, C.white);
    for (const sx of [-0.5, 0.5]) for (const sz of [-0.62, 0.62]) stool(g, sx, 0, sz, [C.blue, C.coral, C.green, C.teal][(sx > 0 ? 1 : 0) + (sz > 0 ? 2 : 0)], 0.28);
    for (const [x, z, r] of [[-0.36, 0.16, 0.2], [0.34, -0.14, -0.3], [-0.3, -0.18, 0.1], [0.38, 0.18, 0.35]]) box(g, 0.24, 0.012, 0.18, PAPER, x, 0.5, z).rotation.y = r;
    cyl(g, 0.06, 0.06, 0.12, C.teal, 0, 0.5, 0, 8); [C.red, C.green, C.navy].forEach((c, i) => { cyl(g, 0.012, 0.012, 0.16, c, (i - 1) * 0.03, 0.56, 0, 5).rotation.z = (1 - i) * 0.3; });
    box(g, 0.05, 0.02, 0.16, C.coral, 0.16, 0.5, 0.2).rotation.y = 0.8;
  },
  whiteboard(g) {
    box(g, 0.96, 0.72, 0.03, C.steel, 0, -0.32, 0.016); box(g, 0.9, 0.66, 0.012, C.white, 0, -0.29, 0.036); box(g, 0.8, 0.03, 0.08, C.steel, 0, -0.35, 0.06);
    [C.red, C.blue, C.green].forEach((c, i) => box(g, 0.1, 0.022, 0.022, c, -0.2 + i * 0.14, -0.32, 0.08));
    // a dinosaur, more or less
    const d = 0x3f8f5a, z = 0.046;
    ball(g, 0.12, d, 0.02, -0.06, z - 0.01, 0.7).scale.z = 0.1; bar(g, 0.1, -0.02, 0.2, 0.14, 0.05, 0.008, d, z); box(g, 0.13, 0.06, 0.008, d, 0.24, 0.13, z); bar(g, -0.08, -0.05, -0.3, 0.02, 0.035, 0.008, d, z);
    for (const x of [-0.05, 0.08]) box(g, 0.035, 0.1, 0.008, d, x, -0.21, z); for (const x of [-0.08, 0, 0.08]) prism(g, 0.06, 0.05, 0.008, C.coral, x, 0.02, z);
    box(g, 0.3, 0.02, 0.008, C.navy, -0.22, 0.24, z); box(g, 0.2, 0.02, 0.008, C.navy, -0.27, 0.19, z);
  },
  fossil_model(g) {
    const bone = 0xeadfc4, z = 0;
    box(g, 2.7, 0.14, 1.5, C.wood); box(g, 2.6, 0.04, 1.4, 0xcbb68c, 0, 0.14); box(g, 0.5, 0.18, 0.03, C.brass, 0.7, 0.0, 0.755);
    bar(g, -0.55, 0.86, 0.5, 0.98, 0.09, 0.09, bone, z); bar(g, 0.5, 0.98, 0.86, 1.44, 0.075, 0.08, bone, z);
    bar(g, -0.55, 0.86, -1.25, 0.42, 0.07, 0.07, bone, z);
    for (let i = 0; i < 7; i++) { const x = -0.46 + i * 0.15, h = 0.34 - Math.abs(i - 3) * 0.045; for (const s of [-1, 1]) { const r = box(g, 0.035, h, 0.035, bone, x, 0.9 - h + i * 0.012, s * 0.13); r.rotation.x = s * 0.35; } prism(g, 0.09, 0.09, 0.03, bone, x, 0.94 + i * 0.016, z); }
    for (const [x, s] of [[-0.42, 1], [-0.34, -1]]) { bar(g, x, 0.86, x + 0.12, 0.52, 0.075, 0.08, bone, s * 0.16); bar(g, x + 0.12, 0.54, x + 0.02, 0.2, 0.06, 0.07, bone, s * 0.16); box(g, 0.24, 0.05, 0.12, bone, x + 0.08, 0.18, s * 0.16); }
    for (const s of [-1, 1]) bar(g, 0.42, 0.88, 0.56, 0.66, 0.04, 0.04, bone, s * 0.14);
    box(g, 0.4, 0.13, 0.18, bone, 1.0, 1.43, z); box(g, 0.32, 0.06, 0.16, bone, 1.02, 1.32, z).rotation.z = -0.14; for (const s of [-1, 1]) ball(g, 0.032, C.ink, 0.96, 1.5, s * 0.09);
    for (let i = 0; i < 4; i++) prism(g, 0.045, 0.05, 0.14, C.white, 0.9 + i * 0.075, 1.385, z, true);
    for (const x of [-0.2, 0.42]) cyl(g, 0.02, 0.02, 0.74, C.ink, x, 0.18, z, 5);
  },
  play_frame(g) { kidsPlayground(g); },
  craft_table(g) {
    table(g, 1.3, 0.72, 0.5, C.white, C.pink);
    for (const sx of [-0.5, 0.5]) for (const sz of [-0.62, 0.62]) stool(g, sx, 0, sz, [C.yellow, C.green, C.blue, C.red][(sx > 0 ? 1 : 0) + (sz > 0 ? 2 : 0)], 0.28);
    [C.red, C.yellow, C.blue, C.green, C.pink].forEach((c, i) => { cyl(g, 0.055, 0.05, 0.08, C.white, -0.24 + i * 0.12, 0.5, 0, 8); cyl(g, 0.046, 0.046, 0.012, c, -0.24 + i * 0.12, 0.574, 0, 8); });
    box(g, 0.3, 0.012, 0.22, PAPER, -0.42, 0.5, 0.2).rotation.y = 0.2; disc(g, 0.05, 0.004, C.yellow, 0, 0, 0).position.set(-0.45, 0.516, 0.2);
    box(g, 0.3, 0.012, 0.22, 0xcfe8ff, 0.42, 0.5, -0.2).rotation.y = -0.3; ball(g, 0.06, C.coral, 0.4, 0.55, 0.2, 0.8); ball(g, 0.045, C.green, 0.5, 0.54, 0.13);
    for (const [x, z, c] of [[-0.1, 0.3, C.blue], [0.14, -0.28, C.red], [-0.55, -0.24, C.green]]) box(g, 0.08, 0.006, 0.07, c, x, 0.5, z).rotation.y = x * 5;
  },
  story_rug(g) {
    [[0.96, C.coral], [0.76, C.yellow], [0.54, C.teal], [0.3, PAPER]].forEach(([r, c], i) => { const m = cyl(g, r, r, 0.012 + i * 0.004, c, 0, 0.002, 0, 20); m.castShadow = false; m.receiveShadow = true; });
    [[-0.5, 0.42, C.blue], [0.5, 0.42, C.pink], [0, 0.68, C.green]].forEach(([x, z, c]) => { const m = cyl(g, 0.2, 0.22, 0.09, c, x, 0.02, z, 10); m.rotation.y = 0.2; });
    // the reader's armchair and the book
    box(g, 0.56, 0.24, 0.46, 0x6f8f5f, 0, 0.02, -0.55); box(g, 0.56, 0.62, 0.12, 0x5f7f50, 0, 0.02, -0.8); for (const s of [-1, 1]) box(g, 0.12, 0.4, 0.46, 0x5f7f50, s * 0.32, 0.02, -0.55);
    for (const s of [-1, 1]) box(g, 0.17, 0.02, 0.24, PAPER, s * 0.085, 0.3, -0.5).rotation.z = s * 0.22; box(g, 0.36, 0.015, 0.26, C.red, 0, 0.27, -0.5);
    ball(g, 0.11, 0xa8734a, -0.72, 0.14, -0.4); ball(g, 0.085, 0xa8734a, -0.72, 0.3, -0.37); for (const s of [-1, 1]) ball(g, 0.032, 0xa8734a, -0.72 + s * 0.06, 0.375, -0.37);
  },
  puppet_theatre(g) {
    const red = 0xc23b3b;
    box(g, 1.7, 0.62, 0.5, 0x4a4fa0, 0, 0, -0.08); box(g, 1.78, 0.05, 0.58, C.brass, 0, 0.62, -0.08);
    for (const s of [-1, 1]) box(g, 0.22, 0.88, 0.5, 0x4a4fa0, s * 0.74, 0.67, -0.08);
    box(g, 1.7, 0.2, 0.5, 0x4a4fa0, 0, 1.36, -0.08); prism(g, 1.8, 0.3, 0.54, red, 0, 1.56, -0.08); star(g, 5, 0.11, 0.45, 0.03, C.yellow, 0, 1.66, 0.2);
    box(g, 1.26, 0.7, 0.02, 0x8fd0e6, 0, 0.67, -0.3); ball(g, 0.09, C.yellow, 0.36, 1.2, -0.28).scale.z = 0.2;
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) box(g, 0.1, 0.7 - i * 0.05, 0.06, i % 2 ? 0xa52f2f : red, s * (0.58 - i * 0.09), 0.67 + i * 0.05, 0.1 + (i % 2) * 0.02);
    for (let i = 0; i < 7; i++) prism(g, 0.18, 0.14, 0.03, i % 2 ? C.yellow : red, -0.54 + i * 0.18, 1.24, 0.17, true);
    // the crocodile, about to lose
    box(g, 0.32, 0.09, 0.12, C.green, -0.14, 0.86, 0.02); box(g, 0.3, 0.05, 0.12, C.green, -0.13, 0.97, 0.02).rotation.z = 0.25; for (let i = 0; i < 4; i++) prism(g, 0.045, 0.04, 0.1, C.white, -0.05 + i * -0.06, 0.95, 0.02); box(g, 0.12, 0.24, 0.12, C.green, -0.32, 0.67, 0.02);
    box(g, 0.13, 0.26, 0.1, C.blue, 0.24, 0.67, 0.02); ball(g, 0.085, 0xf0c39a, 0.24, 1.0, 0.02); prism(g, 0.15, 0.16, 0.12, red, 0.24, 1.06, 0.02);
    for (let i = 0; i < 4; i++) star(g, 5, 0.06, 0.45, 0.012, C.yellow, -0.6 + i * 0.4, 0.3 + (i % 2) * 0.1, 0.176);
  },
  key_cabinet(g) {
    box(g, 0.6, 0.6, 0.1, 0x5b6b80, 0, -0.28, 0.05); box(g, 0.5, 0.5, 0.012, 0x8796a8, 0, -0.23, 0.106);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) { const x = -0.17 + i * 0.115, y = 0.17 - r * 0.16; box(g, 0.02, 0.02, 0.03, C.ink, x, y, 0.12); if (r === 1 && i === 2) continue; disc(g, 0.026, 0.012, C.brass, x, y - 0.03, 0.13, 8); box(g, 0.014, 0.07, 0.01, C.brass, x, y - 0.12, 0.13); box(g, 0.03, 0.03, 0.01, [C.red, C.green, C.yellow, C.blue][(r + i) % 4], x, y - 0.075, 0.137); }
    const door = box(g, 0.03, 0.58, 0.5, 0x5b6b80, 0, 0, 0); door.position.set(-0.34, 0.02, 0.32); door.rotation.y = -0.25;
  },
  /* ---------- found by research ---------- */
  dome_case(g) {
    lathe(g, [[0, 0], [0.34, 0], [0.34, 0.05], [0.25, 0.09], [0.21, 0.16], [0.2, 0.66], [0.25, 0.74], [0.35, 0.78], [0.35, 0.83], [0, 0.83]], C.woodDk);
    lathe(g, [[0, 0], [0.3, 0], [0.3, 0.03], [0, 0.03]], 0x7a2f45, 0, 0.83, 0, 'cloth');
    for (const y of [0.17, 0.64]) lathe(g, [[0.2, 0], [0.216, 0.006], [0.216, 0.02], [0.2, 0.026]], C.brass, 0, y, 0);
    const pts: [number, number][] = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI / 2; pts.push([Math.cos(a) * 0.31, 0.42 + Math.sin(a) * 0.31]); }
    const dome = new THREE.Mesh(turned([[0.31, 0], ...pts], 32, 0.001), GLASS); dome.position.y = 0.84; dome.renderOrder = 2; g.add(dome);
    lathe(g, [[0.3, 0], [0.33, 0], [0.33, 0.03], [0.3, 0.03]], C.brass, 0, 0.83, 0); ball(g, 0.03, C.brass, 0, 1.6, 0);
  },
  lit_plinth(g) {
    slab(g, 1.84, 0.1, 1.84, 0.1, 0x2a2f36, 0, 0); lit(slab(g, 1.76, 0.03, 1.76, 0.08, 0xffe2a0, 0, 0.1), 0xffe2a0);
    slab(g, 1.8, 0.2, 1.8, 0.09, 0xf4f1ea, 0, 0.13); slab(g, 1.68, 0.03, 1.68, 0.06, 0xe9e4d8, 0, 0.33, 0, 'stone');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { cyl(g, 0.045, 0.05, 0.05, C.ink, sx * 0.78, 0.33, sz * 0.78); lit(cyl(g, 0.034, 0.034, 0.008, 0xfff3c4, sx * 0.78, 0.38, sz * 0.78), 0xfff3c4); }
    box(g, 0.34, 0.1, 0.014, C.brass, 0.5, 0.18, 0.903);
  },
  ottoman(g) {
    lathe(g, [[0, 0], [0.56, 0], [0.56, 0.05], [0, 0.05]], C.woodDk);
    lathe(g, [[0, 0], [0.64, 0], [0.7, 0.05], [0.7, 0.2], [0.65, 0.27], [0.4, 0.29], [0, 0.29]], 0x3f7f78, 0, 0.05, 0, 'cloth', 40);
    lathe(g, [[0.7, 0], [0.712, 0.008], [0.7, 0.016]], C.brass, 0, 0.1, 0); 
    lathe(g, [[0, 0], [0.27, 0], [0.24, 0.24], [0.2, 0.3], [0, 0.31]], 0x3a746e, 0, 0.33, 0, 'cloth', 32);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; ball(g, 0.017, C.brass, Math.sin(a) * 0.46, 0.342, Math.cos(a) * 0.46, 0.5); }
    lathe(g, [[0, 0], [0.1, 0], [0.13, 0.1], [0.11, 0.12], [0, 0.12]], 0xf4f1ea, 0, 0.64, 0);
    for (let i = 0; i < 9; i++) { const a = i * 2.4, l = 0.2 + (i % 3) * 0.05; const leaf = of(ball(g, 0.1, i % 2 ? 0x4f9a52 : 0x3a7a44, Math.sin(a) * l * 0.5, 0.86 + (i % 3) * 0.03, Math.cos(a) * l * 0.5), 'leaf'); leaf.scale.set(0.3, 1.25, 0.12); leaf.rotation.set(Math.cos(a) * 0.7, a, 0, 'YXZ'); leaf.rotation.x = 0.7; }
  },
  touch_guide(g) {
    lathe(g, [[0, 0], [0.2, 0], [0.2, 0.02], [0.05, 0.05], [0, 0.05]], C.ink); cyl(g, 0.032, 0.036, 0.66, C.steel, 0, 0.04, 0);
    const s = new THREE.Group(); s.position.set(0, 0.76, 0.02); s.rotation.x = 0.6; g.add(s);
    slab(s, 0.44, 0.04, 0.32, 0.04, C.ink); lit(slab(s, 0.4, 0.006, 0.28, 0.025, 0x2d6fb8, 0, 0.038), 0x2d6fb8);
    for (const [x, z, w, h, c] of [[-0.12, -0.07, 0.12, 0.1, 0xffd166], [0.04, -0.07, 0.12, 0.1, 0x7fd0ff], [-0.12, 0.05, 0.12, 0.08, 0x9be7a8], [0.08, 0.04, 0.2, 0.018, 0xffffff], [0.05, 0.07, 0.14, 0.014, 0xcfe3f6]]) lit(box(s, w, 0.004, h, c, x, 0.045, z), c);
    tube(g, [[0.03, 0.66, 0.02], [0.15, 0.56, 0.05], [0.1, 0.42, 0.08], [0.16, 0.6, 0.11]], 0.008, C.ink); lathe(g, [[0, 0], [0.03, 0], [0.035, 0.06], [0, 0.07]], C.red, 0.16, 0.6, 0.11);
  },
  double_basin(g) {
    box(g, 1.84, 0.14, 0.4, 0x7fa8a0, 0, 0.42, -0.02); for (const x of [-0.8, 0.8]) box(g, 0.05, 0.44, 0.34, C.steel, x, 0, -0.02);
    slab(g, 1.9, 0.07, 0.47, 0.05, 0xf4f1ea, 0, 0.58, 0);
    tube(g, [[-0.78, 0.24, 0.12], [0.78, 0.24, 0.12]], 0.012, C.steel); for (const [x, c] of [[-0.3, 0xf2c9cf], [0.28, 0xcfe3ee]]) for (const [h, d, y, z] of [[0.02, 0.05, 0.24, 0.12], [0.2, 0.012, 0.06, 0.142]]) of(box(g, 0.24, h, d, c, x, y, z), 'cloth');
    for (const x of [-0.46, 0.46]) {
      lathe(g, [[0, 0.01], [0.13, 0.012], [0.19, 0.07], [0.205, 0.08], [0.2, 0.05], [0.12, 0], [0, 0]], 0xffffff, x, 0.65, 0.03); cyl(g, 0.15, 0.15, 0.006, 0x9fdcec, x, 0.69, 0.03);
      tube(g, [[x, 0.65, -0.17], [x, 0.86, -0.17], [x, 0.9, -0.1], [x, 0.84, -0.04]], 0.014, C.steel); for (const k of [-1, 1]) lathe(g, [[0, 0], [0.022, 0], [0.016, 0.04], [0, 0.045]], C.steel, x + k * 0.09, 0.65, -0.17);
      slab(g, 0.62, 0.02, 0.6, 0.12, C.steel, 0, 0, 0).rotation.x = Math.PI / 2; const m = g.children[g.children.length - 1]; m.position.set(x, 1.3, -0.235);
      const q = slab(g, 0.56, 0.012, 0.54, 0.1, 0xd3f0fa, 0, 0, 0, 'gloss'); q.rotation.x = Math.PI / 2; q.position.set(x, 1.3, -0.222); lit(box(g, 0.44, 0.03, 0.04, 0xfff3d0, x, 1.65, -0.21), 0xfff3d0);
    }
    lathe(g, [[0, 0], [0.035, 0], [0.035, 0.08], [0.012, 0.1], [0.012, 0.13], [0, 0.13]], 0xd98a9a, 0, 0.65, 0.05);
  },
  large_stall(g) {
    const H = 1.42, P = 0x9ab8a4, W = 0.72;
    box(g, 1.44, 0.03, 1.44, 0xf4f8fa); const cells: [number, number, number, number][] = []; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if ((i + j) % 2) cells.push([-0.58 + i * 0.232, -0.58 + j * 0.232, 0.232, 0.232]); tiles(g, 'stall-floor', 0xbcd8cc, 0.034, cells);
    box(g, 1.44, H, 0.05, P, 0, 0, -W + 0.025); for (const s of [-1, 1]) box(g, 0.05, H, 1.4, P, s * (W - 0.025), 0, 0); box(g, 1.46, 0.05, 0.07, C.steel, 0, H, W - 0.04);
    const door = new THREE.Group(); door.position.set(-0.64, 0, 0.67); door.rotation.y = 0.95; box(door, 1.0, 1.2, 0.035, 0x5a8a72, 0.5, 0.14); disc(door, 0.12, 0.012, C.white, 0.5, 0.92, 0.024); box(door, 0.03, 0.14, 0.02, C.navy, 0.49, 0.85, 0.034); tube(door, [[0.46, 0.83, 0.036], [0.44, 0.88, 0.036], [0.47, 0.93, 0.036]], 0.01, C.navy); g.add(door);
    lathe(g, [[0, 0], [0.12, 0], [0.1, 0.14], [0.18, 0.26], [0.19, 0.3], [0.12, 0.3], [0.1, 0.22], [0, 0.2]], 0xffffff, 0.12, 0.03, -0.26); cyl(g, 0.12, 0.12, 0.01, 0x9fdcec, 0.12, 0.28, -0.26); const lid = slab(g, 0.34, 0.03, 0.4, 0.15, 0xffffff, 0.12, 0.5, -0.5); lid.rotation.x = Math.PI / 2 - 0.12; slab(g, 0.4, 0.36, 0.16, 0.05, 0xffffff, 0.12, 0.3, -0.6);
    tube(g, [[0.66, 0.52, -0.5], [0.56, 0.52, -0.5], [0.56, 0.52, 0.1], [0.66, 0.52, 0.1]], 0.016, C.steel); tube(g, [[-0.14, 0.4, -0.66], [-0.14, 0.56, -0.6], [-0.14, 0.56, -0.2], [-0.14, 0.42, -0.14]], 0.016, C.steel);
    slab(g, 0.3, 0.05, 0.26, 0.06, 0xffffff, -0.5, 0.56, -0.54); cyl(g, 0.08, 0.08, 0.006, 0x9fdcec, -0.5, 0.606, -0.52); tube(g, [[-0.5, 0.6, -0.66], [-0.5, 0.74, -0.66], [-0.5, 0.74, -0.58]], 0.011, C.steel); cyl(g, 0.055, 0.055, 0.1, PAPER, 0.64, 0.7, -0.1).rotation.z = Math.PI / 2;
  },
  towel_rack(g) {
    for (const x of [-0.36, 0.36]) { lathe(g, [[0, 0], [0.035, 0], [0.03, 0.012], [0, 0.014]], C.brass, x, 0.1, 0.0).rotation.x = Math.PI / 2; tube(g, [[x, 0.1, 0.01], [x, 0.1, 0.12]], 0.012, C.brass); }
    tube(g, [[-0.4, 0.1, 0.12], [0.4, 0.1, 0.12]], 0.014, C.brass);
    for (const [x, c, h] of [[-0.18, 0xf4efe4, 0.42], [0.18, 0x5b9aa0, 0.34]]) { cushion(g, 0.28, h, 0.045, c, x, 0.12 - h, 0.14, 0.02); cushion(g, 0.28, 0.06, 0.09, c, x, 0.08, 0.12, 0.028); of(box(g, 0.282, 0.022, 0.048, c === 0x5b9aa0 ? 0xf4efe4 : 0x5b9aa0, x, 0.2 - h, 0.141), 'cloth'); }
    box(g, 0.8, 0.02, 0.18, C.wood, 0, 0.24, 0.09); for (let i = 0; i < 3; i++) { const r = cyl(g, 0.055, 0.055, 0.16, [0xf4efe4, 0xe7b9a5, 0x5b9aa0][i], -0.24 + i * 0.13, 0.24, 0.09); of(r, 'cloth'); r.rotation.x = Math.PI / 2; r.position.y = 0.317; }
  },
  marble_vanity(g) {
    for (const x of [-0.88, 0, 0.88]) lathe(g, [[0, 0], [0.035, 0], [0.02, 0.05], [0.03, 0.3], [0.04, 0.36], [0, 0.36]], C.brass, x, 0, 0.12);
    box(g, 1.86, 0.28, 0.4, 0x27454a, 0, 0.3, -0.03); for (let i = 0; i < 4; i++) { box(g, 0.42, 0.2, 0.012, 0x31565c, -0.69 + i * 0.46, 0.34, 0.176); ball(g, 0.02, C.brass, -0.69 + i * 0.46, 0.44, 0.19); }
    slab(g, 1.92, 0.07, 0.48, 0.03, 0xf4f1ea, 0, 0.58, 0); box(g, 1.92, 0.12, 0.025, 0xf4f1ea, 0, 0.65, -0.225);
    for (const x of [-0.5, 0.5]) { lathe(g, [[0, 0], [0.1, 0], [0.2, 0.1], [0.21, 0.12], [0.19, 0.11], [0.1, 0.025], [0, 0.02]], 0xf2eee6, x, 0.65, 0.01); cyl(g, 0.16, 0.16, 0.005, 0x9fdcec, x, 0.72, 0.01); tube(g, [[x, 0.65, -0.19], [x, 0.94, -0.19], [x, 0.98, -0.11], [x, 0.9, -0.05]], 0.015, C.brass); }
    const fr = slab(g, 1.7, 0.03, 0.72, 0.34, C.brass, 0, 0, 0); fr.rotation.x = Math.PI / 2; fr.position.set(0, 1.4, -0.232); const gl = slab(g, 1.62, 0.012, 0.64, 0.31, 0xd3f0fa, 0, 0, 0, 'gloss'); gl.rotation.x = Math.PI / 2; gl.position.set(0, 1.4, -0.212);
    lathe(g, [[0, 0], [0.05, 0], [0.07, 0.08], [0.03, 0.14], [0.04, 0.17], [0, 0.16]], 0x27454a, 0, 0.65, -0.05, 'gloss'); for (let i = 0; i < 7; i++) { const a = i * 2.4; tube(g, [[0, 0.8, -0.05], [Math.sin(a) * 0.04, 0.9, -0.05 + Math.cos(a) * 0.03], [Math.sin(a) * 0.1, 0.98, -0.05 + Math.cos(a) * 0.06]], 0.004, C.green); ball(g, 0.028, i % 2 ? 0xf4a7b5 : 0xffffff, Math.sin(a) * 0.1, 0.99, -0.05 + Math.cos(a) * 0.06); }
  },
  jet_dryer(g) {
    slab(g, 0.42, 0.24, 0.62, 0.09, 0x2a2f36, 0, 0, 0).rotation.x = Math.PI / 2; g.children[0].position.set(0, -0.12, 0.125);
    slab(g, 0.3, 0.02, 0.44, 0.06, 0xc8cfd6, 0, 0, 0).rotation.x = Math.PI / 2; g.children[1].position.set(0, -0.1, 0.25);
    box(g, 0.32, 0.05, 0.12, 0x12151a, 0, 0.16, 0.15); lit(box(g, 0.28, 0.012, 0.012, 0x59d0ff, 0, 0.12, 0.262), 0x59d0ff); for (let i = 0; i < 3; i++) lit(tube(g, [[-0.07 + i * 0.07, -0.2, 0.264], [-0.05 + i * 0.07, -0.14, 0.264], [-0.09 + i * 0.07, -0.08, 0.264], [-0.07 + i * 0.07, -0.02, 0.264]], 0.006, 0x59d0ff), 0x59d0ff);
  },
  baby_change(g) {
    slab(g, 0.86, 0.1, 0.52, 0.06, 0xf4f8fa, 0, 0, 0).rotation.x = Math.PI / 2; g.children[0].position.set(0, 0.08, 0.05);
    slab(g, 0.86, 0.07, 0.42, 0.06, 0xf4f8fa, 0, -0.24, 0.27); cushion(g, 0.74, 0.05, 0.32, 0x8fc7d8, 0, -0.18, 0.27, 0.024); for (const s of [-1, 1]) cushion(g, 0.07, 0.09, 0.32, 0x7ab8cc, s * 0.34, -0.17, 0.27, 0.03);
    of(box(g, 0.05, 0.012, 0.36, C.navy, 0.06, -0.128, 0.27), 'cloth');
    ball(g, 0.055, 0x4aa3c0, 0, 0.22, 0.105).scale.z = 0.25; ball(g, 0.09, 0x4aa3c0, 0, 0.1, 0.105).scale.z = 0.2; tube(g, [[-0.14, 0.17, 0.106], [0, 0.12, 0.112], [0.14, 0.17, 0.106]], 0.016, 0x4aa3c0);
    cushion(g, 0.12, 0.1, 0.08, 0xf2c14e, -0.28, -0.13, 0.36, 0.036); ball(g, 0.04, 0xf2c14e, -0.28, 0.0, 0.37);
  },
  coffee_station(g) {
    box(g, 0.94, 0.66, 0.4, 0x3d5a55, 0, 0, -0.02); for (const x of [-0.23, 0.23]) { box(g, 0.42, 0.54, 0.012, 0x48695f, x, 0.06, 0.185); tube(g, [[x - 0.06, 0.48, 0.19], [x - 0.06, 0.48, 0.21], [x + 0.06, 0.48, 0.21], [x + 0.06, 0.48, 0.19]], 0.007, C.brass); } slab(g, 0.98, 0.05, 0.47, 0.03, OAK, 0, 0.66, 0);
    const t = 0.71;
    slab(g, 0.42, 0.36, 0.3, 0.06, 0xc23b3b, -0.2, t, -0.05, 'gloss'); slab(g, 0.44, 0.03, 0.32, 0.05, C.steel, -0.2, t + 0.36, -0.05); box(g, 0.34, 0.15, 0.02, C.ink, -0.2, t + 0.06, 0.1); box(g, 0.36, 0.02, 0.1, C.steel, -0.2, t + 0.02, 0.13);
    for (const x of [-0.28, -0.12]) { cyl(g, 0.03, 0.03, 0.05, C.steel, x, t + 0.2, 0.14); tube(g, [[x, t + 0.215, 0.15], [x, t + 0.21, 0.24]], 0.012, C.woodDk); lathe(g, [[0, 0], [0.024, 0], [0.034, 0.05], [0.028, 0.05], [0, 0.04]], 0xffffff, x, t + 0.04, 0.13); }
    for (const x of [-0.32, -0.24, -0.16, -0.08]) lathe(g, [[0, 0], [0.028, 0], [0.036, 0.055], [0.03, 0.055], [0, 0.04]], x < -0.2 ? C.teal : C.brass, x, t + 0.39, -0.05, 'gloss');
    for (const [x, c] of [[0.14, 0x6b3f22], [0.26, 0xe9c46a], [0.38, 0xb7c98a]]) { lathe(g, [[0, 0], [0.045, 0], [0.045, 0.1], [0, 0.1]], c, x, t, -0.12); lathe(g, [[0, 0], [0.05, 0], [0.05, 0.02], [0.015, 0.03], [0, 0.05]], C.wood, x, t + 0.1, -0.12); }
    lathe(g, [[0, 0], [0.12, 0], [0.14, 0.02], [0, 0.02]], 0xffffff, 0.27, t, 0.09); for (let i = 0; i < 5; i++) { const a = i * 1.26, o = ball(g, 0.035, 0xc98a45, 0.27 + Math.cos(a) * 0.065, t + 0.045, 0.09 + Math.sin(a) * 0.065, 0.6); of(o, 'matte'); }
    box(g, 0.94, 0.03, 0.14, C.wood, 0, 1.36, -0.16); for (let i = 0; i < 6; i++) lathe(g, [[0, 0], [0.03, 0], [0.04, 0.07], [0.034, 0.07], [0, 0.05]], [C.red, C.white, C.teal, C.yellow, C.white, C.blue][i], -0.36 + i * 0.145, 1.39, -0.15, 'gloss'); for (const x of [-0.42, 0.42]) box(g, 0.02, 0.6, 0.02, C.brass, x, 0.76, -0.21);
  },
  staff_sofa(g) {
    const c = 0xd98a4a, d = 0xc67a3c;
    for (const x of [-0.82, 0.82]) for (const z of [-0.3, 0.3]) lathe(g, [[0, 0], [0.018, 0], [0.03, 0.12], [0, 0.12]], C.woodDk, x, 0, z);
    slab(g, 1.8, 0.14, 0.76, 0.1, d, 0, 0.11, 0, 'cloth'); for (const s of [-1, 1]) { cushion(g, 0.76, 0.17, 0.6, c, s * 0.385, 0.23, 0.07, 0.065); const b = cushion(g, 0.76, 0.36, 0.2, c, s * 0.385, 0.36, -0.24, 0.085); b.rotation.x = -0.14; cushion(g, 0.17, 0.34, 0.74, d, s * 0.85, 0.2, 0, 0.075); }
    cushion(g, 1.72, 0.44, 0.13, d, 0, 0.2, -0.34, 0.06); const p = cushion(g, 0.3, 0.3, 0.12, 0x3f7f78, -0.56, 0.38, -0.05, 0.055); p.rotation.set(-0.35, 0.4, 0.2); const q = cushion(g, 0.28, 0.28, 0.12, 0xf0e2c4, 0.6, 0.38, -0.05, 0.055); q.rotation.set(-0.35, -0.4, -0.1);
    const th = cushion(g, 0.4, 0.03, 0.5, 0x7a9a8a, 0.24, 0.395, 0.1, 0.014); th.rotation.y = 0.05; cushion(g, 0.4, 0.24, 0.03, 0x7a9a8a, 0.24, 0.17, 0.37, 0.014);
  },
  vending(g) {
    slab(g, 0.86, 1.62, 0.74, 0.05, 0xc23b3b, 0, 0.04, -0.02); box(g, 0.8, 0.05, 0.68, C.ink, 0, 0, -0.02); box(g, 0.56, 1.14, 0.02, 0x20262e, -0.1, 0.44, 0.35);
    const pack = [C.yellow, C.green, C.blue, 0xf28a3c, C.pink, C.teal];
    for (let r = 0; r < 5; r++) { box(g, 0.52, 0.014, 0.05, C.steel, -0.1, 0.5 + r * 0.21, 0.37); for (let i = 0; i < 5; i++) { const x = -0.31 + i * 0.105, y = 0.514 + r * 0.21, c = pack[(r * 2 + i) % 6]; if (r < 2) lathe(g, [[0, 0], [0.032, 0], [0.032, 0.1], [0.024, 0.115], [0, 0.115]], c, x, y, 0.375); else cushion(g, 0.075, 0.13, 0.04, c, x, y, 0.375, 0.018); } }
    lit(box(g, 0.56, 0.02, 0.02, 0xfff3d0, -0.1, 1.57, 0.37), 0xfff3d0);
    box(g, 0.17, 0.5, 0.02, 0x2a2f36, 0.3, 0.92, 0.355); lit(box(g, 0.12, 0.07, 0.01, 0x9be7a8, 0.3, 1.3, 0.368), 0x9be7a8); for (let i = 0; i < 9; i++) box(g, 0.028, 0.028, 0.012, C.steel, 0.262 + (i % 3) * 0.038, 1.2 - Math.floor(i / 3) * 0.04, 0.368); box(g, 0.05, 0.012, 0.014, C.ink, 0.3, 1.02, 0.368); disc(g, 0.02, 0.014, C.brass, 0.3, 0.97, 0.37);
    box(g, 0.5, 0.17, 0.03, 0x20262e, -0.1, 0.18, 0.345); box(g, 0.46, 0.13, 0.01, 0x3a4650, -0.1, 0.2, 0.364);
  },
  table_tennis(g) {
    for (const x of [-0.72, 0.72]) for (const z of [-0.42, 0.42]) { tube(g, [[x - 0.12, 0.02, z], [x, 0.5, z]], 0.018, C.steel); lathe(g, [[0, 0], [0.03, 0], [0.03, 0.04], [0, 0.04]], C.ink, x - 0.12, 0, z); } for (const x of [-0.72, 0.72]) tube(g, [[x - 0.06, 0.26, -0.42], [x - 0.06, 0.26, 0.42]], 0.014, C.steel);
    box(g, 2.3, 0.05, 1.24, 0x20549a, 0, 0.5, 0); box(g, 2.3, 0.004, 0.022, C.white, 0, 0.551, 0); for (const s of [-1, 1]) { box(g, 2.3, 0.004, 0.028, C.white, 0, 0.551, s * 0.6); box(g, 0.028, 0.004, 1.24, C.white, s * 1.13, 0.551, 0); }
    for (const z of [-0.66, 0.66]) box(g, 0.03, 0.16, 0.03, C.ink, 0, 0.52, z); box(g, 0.012, 0.012, 1.32, C.white, 0, 0.67, 0); for (let i = 0; i < 14; i++) box(g, 0.004, 0.11, 0.004, 0x35404a, 0, 0.56, -0.6 + i * 0.092); for (let i = 0; i < 3; i++) box(g, 0.004, 0.004, 1.3, 0x35404a, 0, 0.58 + i * 0.03, 0);
    for (const [x, z, c, a] of [[-0.8, 0.22, C.red, 0.6], [0.72, -0.28, C.ink, -2.2]]) { const b = new THREE.Group(); b.position.set(x, 0.556, z); b.rotation.y = a; lathe(b, [[0, 0], [0.085, 0], [0.085, 0.016], [0, 0.016]], c); box(b, 0.035, 0.022, 0.12, OAK, 0, 0, 0.13); g.add(b); } ball(g, 0.024, 0xffa53c, -0.5, 0.575, 0.02);
  },
  toy_shelf(g) {
    const F = 0xe8c48e; box(g, 1.44, 1.1, 0.03, 0x8fc7b5, 0, 0.04, -0.21); for (const x of [-0.71, -0.24, 0.24, 0.71]) box(g, 0.035, 1.16, 0.42, F, x, 0, -0.01); for (const y of [0.04, 0.42, 0.78, 1.14]) slab(g, 1.46, 0.035, 0.44, 0.03, F, 0, y, -0.01);
    // bear, robot, ball
    const bear = (x: number, y: number, c: number) => { ball(g, 0.085, c, x, y + 0.085, 0.02); ball(g, 0.062, c, x, y + 0.2, 0.03); for (const s of [-1, 1]) { ball(g, 0.024, c, x + s * 0.045, y + 0.25, 0.03); ball(g, 0.035, c, x + s * 0.07, y + 0.035, 0.085); ball(g, 0.03, c, x + s * 0.09, y + 0.12, 0.05); ball(g, 0.008, C.ink, x + s * 0.022, y + 0.21, 0.09); } ball(g, 0.024, PAPER, x, y + 0.185, 0.085); };
    bear(-0.5, 0.455, 0xa8734a); bear(0.36, 0.815, 0xf2a7b5); bear(0.56, 0.815, 0xe9dcc0);
    slab(g, 0.14, 0.15, 0.1, 0.02, C.steel, -0.05, 0.5, 0.03); slab(g, 0.11, 0.09, 0.09, 0.02, C.red, -0.05, 0.66, 0.03); for (const s of [-1, 1]) { lit(ball(g, 0.014, 0xfff3a0, -0.05 + s * 0.025, 0.71, 0.08), 0xfff3a0); box(g, 0.045, 0.045, 0.07, C.ink, -0.05 + s * 0.04, 0.455, 0.04); } cyl(g, 0.006, 0.006, 0.05, C.brass, -0.05, 0.75, 0.03);
    ball(g, 0.1, C.yellow, 0.1, 0.18, 0.04); for (const [x, y, c] of [[0.36, 0.455, C.blue], [0.49, 0.455, C.red], [0.6, 0.455, C.green], [0.42, 0.565, C.yellow], [0.55, 0.565, C.pink]]) box(g, 0.1, 0.1, 0.1, c, x, y, 0.04);
    for (let i = 0; i < 5; i++) lathe(g, [[0, 0], [0.095 - i * 0.014, 0], [0.1 - i * 0.014, 0.02], [0.095 - i * 0.014, 0.04], [0, 0.04]], [C.red, 0xf28a3c, C.yellow, C.green, C.blue][i], -0.5, 0.815 + i * 0.04, 0.02);
    box(g, 0.2, 0.07, 0.08, C.blue, -0.02, 0.85, 0.03); box(g, 0.09, 0.07, 0.07, C.blue, 0.03, 0.92, 0.03); cyl(g, 0.02, 0.024, 0.06, C.ink, -0.08, 0.92, 0.03); for (const x of [-0.09, -0.02, 0.05]) disc(g, 0.032, 0.09, C.red, x, 0.847, 0.03); for (const [x, c] of [[-0.58, C.teal], [-0.42, C.coral], [0.38, C.navy], [0.56, C.green]]) box(g, 0.13, 0.22, 0.2, c, x, 0.075, 0);
    ball(g, 0.09, 0x9ad0e8, 0.5, 1.265, 0); bear(-0.45, 1.175, 0x7a5a8a);
  },
  jewel_counter(g) {
    box(g, 1.86, 0.5, 0.8, 0x2b2f4a, 0, 0.04, 0); box(g, 1.8, 0.04, 0.74, C.ink); for (let i = 0; i < 4; i++) box(g, 0.38, 0.36, 0.012, 0x363c5e, -0.69 + i * 0.46, 0.11, 0.405); slab(g, 1.92, 0.04, 0.86, 0.03, C.brass, 0, 0.54);
    of(box(g, 1.8, 0.05, 0.74, 0x7a2f45, 0, 0.58, 0), 'cloth');
    const gl = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.3, 0.8), GLASS); gl.position.set(0, 0.73, 0); gl.renderOrder = 2; g.add(gl); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.022, 0.3, 0.022, C.brass, sx * 0.925, 0.58, sz * 0.395); for (const sz of [-1, 1]) box(g, 1.87, 0.022, 0.022, C.brass, 0, 0.87, sz * 0.395); for (const sx of [-1, 1]) box(g, 0.022, 0.022, 0.8, C.brass, sx * 0.925, 0.87, 0);
    const neck = (x: number, c: number) => { lathe(g, [[0, 0], [0.09, 0], [0.1, 0.05], [0.045, 0.13], [0.04, 0.2], [0, 0.2]], 0xf0e6d2, x, 0.63, -0.05, 'cloth'); for (let i = 0; i < 11; i++) { const a = -1.2 + i * 0.24; ball(g, i === 5 ? 0.02 : 0.011, i === 5 ? c : C.brass, x + Math.sin(a) * 0.085, 0.71 - Math.cos(a) * 0.03, -0.05 + Math.cos(a) * 0.092); } };
    neck(-0.66, 0xd8324a); neck(-0.34, 0x2f7fd0);
    for (let i = 0; i < 4; i++) { const x = 0.02 + i * 0.16; cushion(g, 0.13, 0.05, 0.13, PAPER, x, 0.63, 0.12, 0.022); const r = tube(g, Array.from({ length: 8 }, (_, k) => [x + Math.cos(k * 0.785) * 0.026, 0.71 + Math.sin(k * 0.785) * 0.026, 0.12] as [number, number, number]), 0.006, C.brass, 'metal', true); r.castShadow = false; of(ball(g, 0.015, [0x3fc87a, 0xd8324a, 0x59b8ff, 0xf4f8ff][i], x, 0.742, 0.12), 'gloss'); }
    lathe(g, [[0, 0], [0.05, 0], [0.05, 0.02], [0, 0.02]], C.brass, 0.2, 0.63, -0.16); star(g, 5, 0.07, 0.45, 0.02, C.brass, 0.2, 0.72, -0.16); star(g, 6, 0.06, 0.5, 0.02, C.steel, 0.44, 0.7, -0.16);
    const mir = lathe(g, [[0, 0], [0.13, 0], [0.13, 0.02], [0, 0.02]], C.brass, 0.68, 1.1, 0.0); mir.rotation.x = Math.PI / 2 - 0.2; const mg = lathe(g, [[0, 0], [0.115, 0], [0.115, 0.006], [0, 0.006]], 0xd3f0fa, 0.68, 1.1, 0.02, 'gloss'); mg.rotation.x = Math.PI / 2 - 0.2; lathe(g, [[0, 0], [0.07, 0], [0.015, 0.03], [0.012, 0.1], [0, 0.1]], C.brass, 0.68, 0.88, 0);
  },
  cafe_booth(g) {
    const c = 0xb83f45, d = 0x9a3239;
    for (const s of [-1, 1]) {
      box(g, 0.46, 0.18, 1.26, C.woodDk, s * 0.7, 0, 0); cushion(g, 0.48, 0.15, 1.26, c, s * 0.68, 0.17, 0, 0.055);
      box(g, 0.1, 0.72, 1.32, C.woodDk, s * 0.92, 0, 0); for (let i = 0; i < 5; i++) cushion(g, 0.11, 0.42, 0.245, i % 2 ? c : d, s * 0.84, 0.3, -0.49 + i * 0.245, 0.05); slab(g, 0.13, 0.035, 1.36, 0.03, C.brass, s * 0.92, 0.72, 0);
    }
    lathe(g, [[0, 0], [0.2, 0], [0.2, 0.015], [0.04, 0.05], [0.032, 0.46], [0.1, 0.5], [0, 0.5]], C.steel); slab(g, 0.72, 0.05, 1.18, 0.09, 0xf4f1ea, 0, 0.5, 0); slab(g, 0.74, 0.022, 1.2, 0.1, C.steel, 0, 0.514, 0);
    for (const z of [-0.3, 0.3]) { const pl = z > 0 ? 0.14 : -0.14; lathe(g, [[0, 0], [0.07, 0], [0.1, 0.014], [0, 0.01]], 0xffffff, pl, 0.55, z); lathe(g, [[0, 0], [0.022, 0], [0.036, 0.1], [0.03, 0.1], [0, 0.08]], z > 0 ? 0xf2a7b5 : 0x7a4a30, -pl, 0.55, z, 'gloss'); ball(g, 0.03, 0xffffff, -pl, 0.65, z, 0.7); ball(g, 0.01, C.red, -pl, 0.68, z); }
    prism(g, 0.12, 0.05, 0.1, 0xf0cf8a, 0.14, 0.562, 0.3); lathe(g, [[0, 0], [0.018, 0], [0.018, 0.07], [0.006, 0.1], [0, 0.1]], C.red, 0.03, 0.55, 0); lathe(g, [[0, 0], [0.018, 0], [0.018, 0.07], [0.006, 0.1], [0, 0.1]], C.yellow, -0.03, 0.55, 0.02); box(g, 0.012, 0.13, 0.09, PAPER, 0, 0.55, -0.07);
    tube(g, [[0, 1.75, 0], [0, 1.36, 0]], 0.008, C.ink); lathe(g, [[0.03, 0.18], [0.05, 0.16], [0.16, 0.0], [0.15, 0.0], [0.04, 0.15]], d, 0, 1.2, 0, 'gloss'); lit(ball(g, 0.05, 0xfff0c0, 0, 1.24, 0), 0xfff0c0);
  },
  ice_cream(g) {
    box(g, 1.36, 0.62, 0.72, 0xf6b6c4, 0, 0.06, 0); box(g, 1.3, 0.06, 0.66, C.ink); for (let i = 0; i < 7; i++) box(g, 0.1, 0.6, 0.012, C.white, -0.58 + i * 0.193, 0.07, 0.365); slab(g, 1.42, 0.05, 0.78, 0.04, 0xffffff, 0, 0.68);
    const tubs = [0xf6d7a0, 0x7a4a30, 0xf28aa5, 0xa8dba0, 0xfff3d8, 0x9a6fc0, 0xf2a34a, 0x8fd0e8];
    box(g, 1.2, 0.04, 0.5, C.steel, 0, 0.73, 0.06); tubs.forEach((c, i) => { const x = -0.45 + (i % 4) * 0.3, z = i < 4 ? -0.06 : 0.19; box(g, 0.27, 0.04, 0.22, 0xe7edf0, x, 0.75, z); for (let k = 0; k < 3; k++) of(ball(g, 0.075, c, x + (k - 1) * 0.07, 0.795, z + (k % 2) * 0.03, 0.7), 'matte'); });
    const gl = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.34, 0.02), GLASS); gl.position.set(0, 0.95, 0.31); gl.rotation.x = -0.35; gl.renderOrder = 2; g.add(gl); for (const s of [-1, 1]) tube(g, [[s * 0.66, 0.73, 0.37], [s * 0.66, 1.1, 0.24], [s * 0.66, 1.12, -0.1]], 0.012, C.steel); box(g, 1.32, 0.02, 0.36, 0xffffff, 0, 1.11, 0.06);
    lathe(g, [[0, 0], [0.012, 0], [0.09, 0.26], [0.08, 0.26], [0, 0.06]], 0xd99a4a, 0.5, 1.13, 0.04, 'wood'); for (const [x, y, c] of [[0.46, 1.42, 0xf28aa5], [0.55, 1.42, 0xfff3d8], [0.5, 1.51, 0x7a4a30]]) of(ball(g, 0.075, c, x, y, 0.04), 'matte'); ball(g, 0.026, C.red, 0.5, 1.6, 0.04);
    for (let i = 0; i < 4; i++) lathe(g, [[0, 0], [0.02, 0], [0.042, 0.09], [0.036, 0.09], [0, 0.03]], 0xd99a4a, -0.5 + i * 0.09, 1.13 + (i % 2) * 0.02, 0.04, 'wood');
  },
  vac_table(g) {
    for (const x of [-0.82, 0.82]) for (const z of [-0.34, 0.34]) box(g, 0.06, 0.56, 0.06, C.steel, x, 0, z); box(g, 1.7, 0.03, 0.74, C.steel, 0, 0.18, 0); box(g, 1.86, 0.08, 0.86, 0x2a2f36, 0, 0.56); box(g, 1.78, 0.02, 0.78, 0xe7edf0, 0, 0.64);
    for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) disc(g, 0.01, 0.004, C.ink, 0, 0, 0).position.set(-0.8 + i * 0.2, 0.662, -0.3 + j * 0.2); for (const o of g.children.slice(-36)) o.rotation.x = 0;
    of(box(g, 1.0, 0.014, 0.6, 0xe3d3ae, -0.24, 0.66, 0), 'cloth'); box(g, 0.44, 0.008, 0.36, 0x6f9fb5, -0.42, 0.674, -0.04); box(g, 0.4, 0.008, 0.36, 0xc9744f, 0.02, 0.674, -0.04); disc(g, 0.07, 0.01, C.yellow, 0, 0, 0).position.set(-0.5, 0.68, -0.1);
    slab(g, 0.4, 0.26, 0.34, 0.05, 0x3f7f78, 0.5, 0.21, 0); disc(g, 0.07, 0.014, C.white, 0.42, 0.36, 0.178); bar(g, 0.42, 0.36, 0.45, 0.4, 0.008, 0.01, C.red, 0.188); tube(g, [[0.6, 0.45, 0.0], [0.78, 0.52, 0.1], [0.94, 0.4, 0.2], [0.93, 0.62, 0.3], [0.78, 0.68, 0.22]], 0.026, C.ink);
    lathe(g, [[0, 0], [0.09, 0], [0.09, 0.02], [0.02, 0.03], [0, 0.03]], C.ink, 0.7, 0.66, -0.26); tube(g, [[0.7, 0.68, -0.26], [0.7, 1.06, -0.3], [0.5, 1.22, -0.16], [0.3, 1.14, -0.02]], 0.012, C.steel); const l = lathe(g, [[0.03, 0.08], [0.1, 0], [0.09, 0], [0.02, 0.07]], C.teal, 0.28, 1.06, 0, 'gloss'); l.rotation.z = -0.3; lit(cyl(g, 0.07, 0.07, 0.01, 0xfff3c4, 0.28, 1.066, 0), 0xfff3c4);
    for (const [x, c] of [[0.5, C.red], [0.58, C.brass], [0.66, C.blue]]) { const t = cyl(g, 0.012, 0.012, 0.16, c, x, 0.66, 0.24); t.rotation.x = Math.PI / 2; t.position.y = 0.675; }
  },
  xray(g) {
    slab(g, 1.36, 0.46, 0.7, 0.08, 0xf4f8fa, 0, 0.04); box(g, 1.24, 0.04, 0.58, C.ink); slab(g, 1.4, 0.04, 0.74, 0.08, 0x9fb3bf, 0, 0.5); box(g, 1.1, 0.012, 0.5, 0x2a2f36, -0.06, 0.54);
    box(g, 0.5, 0.02, 0.4, C.brass, -0.18, 0.552); box(g, 0.42, 0.02, 0.32, 0x7a5a3a, -0.18, 0.556);
    for (const s of [-1, 1]) box(g, 0.07, 0.86, 0.09, 0xdfe8ec, -0.18 + s * 0.42, 0.54, -0.22); box(g, 0.98, 0.1, 0.16, 0xdfe8ec, -0.18, 1.36, -0.2); lathe(g, [[0, 0], [0.05, 0], [0.09, 0.1], [0.1, 0.26], [0.06, 0.32], [0, 0.32]], C.teal, -0.18, 1.04, -0.06, 'gloss'); lit(cyl(g, 0.045, 0.045, 0.012, 0x7fe3ff, -0.18, 1.03, -0.06), 0x7fe3ff);
    tube(g, [[0.52, 0.54, -0.2], [0.52, 0.95, -0.2], [0.5, 1.02, -0.12]], 0.018, C.steel); box(g, 0.42, 0.34, 0.04, C.ink, 0.46, 0.96, -0.08); lit(box(g, 0.38, 0.3, 0.008, 0x0f3a52, 0.46, 0.98, -0.056), 0x0f3a52); lit(ball(g, 0.05, 0xbdefff, 0.46, 1.17, -0.05), 0xbdefff).scale.z = 0.1; for (const s of [-1, 1]) lit(bar(g, 0.46, 1.08, 0.46 + s * 0.07, 1.02, 0.02, 0.006, 0xbdefff, -0.05), 0xbdefff); lit(box(g, 0.1, 0.1, 0.006, 0xbdefff, 0.46, 1.03, -0.05), 0xbdefff);
    prism(g, 0.2, 0.18, 0.012, C.yellow, 0.46, 0.18, 0.356); disc(g, 0.022, 0.012, C.ink, 0.46, 0.24, 0.366); for (const [x, c] of [[-0.5, 0x4ade80], [-0.42, C.red], [-0.34, C.yellow]]) lit(disc(g, 0.022, 0.014, c, x, 0.36, 0.356), c);
  },
  specimen_case(g) {
    box(g, 1.42, 0.44, 0.44, C.wood); for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) { box(g, 0.32, 0.17, 0.014, OAK, -0.51 + i * 0.34, 0.05 + r * 0.19, 0.222); ball(g, 0.013, C.brass, -0.51 + i * 0.34, 0.135 + r * 0.19, 0.238); box(g, 0.08, 0.03, 0.006, PAPER, -0.51 + i * 0.34, 0.17 + r * 0.19, 0.231); }
    box(g, 1.46, 0.04, 0.48, C.woodDk, 0, 0.44); box(g, 1.38, 1.0, 0.02, 0x2f4a44, 0, 0.48, -0.21); for (const x of [-0.7, 0.7]) box(g, 0.04, 1.02, 0.44, C.woodDk, x, 0.48, 0); box(g, 1.48, 0.06, 0.48, C.woodDk, 0, 1.5); for (const y of [0.82, 1.16]) box(g, 1.36, 0.02, 0.36, OAK, 0, y, -0.02);
    // crystals, shells, jars, a skull, butterflies
    for (const [x, c] of [[-0.52, 0xa77be0], [-0.2, 0x59c8b8]]) for (let i = 0; i < 6; i++) { const a = i * 1.05, q = of(cyl(g, 0.0, 0.03, 0.12 + (i % 3) * 0.05, c, x + Math.cos(a) * 0.04, 0.48, Math.sin(a) * 0.04, 5), 'gloss'); q.rotation.set(Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4); }
    ball(g, 0.075, 0xeee4cb, 0.18, 0.57, 0.02); box(g, 0.08, 0.05, 0.08, 0xeee4cb, 0.18, 0.48, 0.05); for (const s of [-1, 1]) ball(g, 0.02, C.ink, 0.18 + s * 0.03, 0.57, 0.085); for (let i = 0; i < 6; i++) lathe(g, [[0, 0], [0.05 - i * 0.007, 0], [0.055 - i * 0.007, 0.02], [0, 0.04]], i % 2 ? 0xe9b9a0 : 0xf6e0c8, 0.5, 0.48 + i * 0.028, 0.02);
    for (let i = 0; i < 5; i++) { const x = -0.52 + i * 0.26; cyl(g, 0.045, 0.045, 0.16, [0xc7e3a8, 0xf2d58a, 0xa8d8e8, 0xf0b0a0, 0xd0c0e8][i], x, 0.84, 0); cyl(g, 0.05, 0.05, 0.025, C.ink, x, 1.0, 0); ball(g, 0.025, [0x5a8a3a, 0x8a5a26, 0x3a6fa8, 0xa03a3a, 0x6a4a9a][i], x, 0.91, 0.03); }
    for (let i = 0; i < 4; i++) { const x = -0.48 + i * 0.32, c = [0x3f8fe0, 0xf2a13c, 0xe05a7a, 0x59b86a][i]; box(g, 0.25, 0.24, 0.02, PAPER, x, 1.2, -0.17); for (const s of [-1, 1]) { const w = ball(g, 0.045, c, x + s * 0.045, 1.34, -0.15); w.scale.set(1, 1.1, 0.12); w.rotation.z = s * -0.5; const v = ball(g, 0.032, c, x + s * 0.035, 1.28, -0.15); v.scale.z = 0.12; } box(g, 0.012, 0.1, 0.012, C.ink, x, 1.265, -0.145); }
    const gl = new THREE.Mesh(new THREE.BoxGeometry(1.36, 1.0, 0.012), GLASS); gl.position.set(0, 0.99, 0.2); gl.renderOrder = 2; g.add(gl); box(g, 0.025, 1.0, 0.02, C.woodDk, 0, 0.49, 0.205);
  },
  big_scope(g) {
    box(g, 1.36, 0.05, 0.8, 0xe7edf0, 0, 0.5); for (const x of [-0.62, 0.62]) for (const z of [-0.33, 0.33]) box(g, 0.05, 0.5, 0.05, C.steel, x, 0, z); box(g, 0.4, 0.42, 0.7, 0x3d5a78, 0.42, 0.06, 0); for (let i = 0; i < 3; i++) { box(g, 0.36, 0.11, 0.012, 0x4a6b8c, 0.42, 0.1 + i * 0.125, 0.356); box(g, 0.1, 0.014, 0.016, C.steel, 0.42, 0.17 + i * 0.125, 0.366); }
    slab(g, 0.42, 0.07, 0.42, 0.06, 0x2a2f36, -0.2, 0.55, 0); lathe(g, [[0, 0], [0.17, 0], [0.17, 0.05], [0.12, 0.09], [0.12, 0.48], [0.15, 0.52], [0.15, 0.62], [0.1, 0.68], [0.1, 0.82], [0.13, 0.86], [0.13, 0.92], [0.05, 0.98], [0, 0.98]], 0xf4f8fa, -0.2, 0.62, -0.04); for (const y of [0.74, 1.05, 1.28]) lathe(g, [[0.12, 0], [0.165, 0.005], [0.165, 0.03], [0.12, 0.035]], C.steel, -0.2, y, -0.04);
    const e = tube(g, [[-0.2, 0.92, 0.06], [-0.2, 0.98, 0.18], [-0.2, 1.06, 0.26]], 0.03, C.ink); e.castShadow = true; for (const s of [-1, 1]) { const k = ball(g, 0.045, C.brass, -0.2 + s * 0.14, 0.76, 0.02); k.scale.x = 0.5; }
    lit(cyl(g, 0.09, 0.09, 0.01, 0xa8f0ff, -0.2, 0.7, 0.1), 0xa8f0ff);
    for (const [x, z, a, c] of [[0.28, -0.14, 0.2, 0x7fd8a0], [0.55, -0.02, -0.25, 0xf2a7d0]]) { const m = new THREE.Group(); m.position.set(x, 0.55, z); m.rotation.y = a; lathe(m, [[0, 0], [0.07, 0], [0.012, 0.02], [0.012, 0.08], [0, 0.08]], C.ink); box(m, 0.32, 0.24, 0.025, C.ink, 0, 0.08); lit(box(m, 0.29, 0.2, 0.006, 0x12303c, 0, 0.1, 0.016), 0x12303c); for (let i = 0; i < 7; i++) lit(ball(m, 0.016 + (i % 3) * 0.008, c, Math.cos(i * 2.4) * (0.03 + i * 0.012), 0.2 + Math.sin(i * 2.4) * 0.055, 0.018), c).scale.z = 0.15; g.add(m); }
    box(g, 0.26, 0.012, 0.1, 0xdfe5e8, 0.4, 0.55, 0.22); mug(g, C.teal, 0.6, 0.55, 0.26);
  },
  orrery(g) {
    lathe(g, [[0, 0], [0.4, 0], [0.4, 0.04], [0.3, 0.08], [0.1, 0.13], [0.07, 0.3], [0.09, 0.42], [0.05, 0.48], [0, 0.48]], C.woodDk); lathe(g, [[0, 0], [0.32, 0], [0.34, 0.02], [0.32, 0.05], [0, 0.06]], C.brass, 0, 0.48, 0); cyl(g, 0.016, 0.02, 0.34, C.brass, 0, 0.54, 0); lit(ball(g, 0.12, 0xffd25a, 0, 0.98, 0), 0xffd25a);
    const ring = (r: number, y: number, tx: number, tz: number) => { const o = tube(g, Array.from({ length: 24 }, (_, k) => [Math.cos(k / 24 * Math.PI * 2) * r, 0, Math.sin(k / 24 * Math.PI * 2) * r] as [number, number, number]), 0.007, C.brass, 'metal', true); o.position.y = y; o.rotation.set(tx, 0, tz); };
    ring(0.24, 0.94, 0, 0); ring(0.38, 0.92, 0.05, 0); ring(0.52, 0.94, -0.04, 0.05); ring(0.66, 0.92, 0.03, -0.04); ring(0.66, 0.92, Math.PI / 2 - 0.4, 0);
    for (const [r, a, s, c] of [[0.24, 0.6, 0.032, 0xb8a48a], [0.38, 2.4, 0.05, 0xe9a45a], [0.52, 4.4, 0.056, 0x3f8fd0], [0.66, 5.7, 0.085, 0xd8a878], [0.58, 1.5, 0.07, 0xe9d29a]]) { const x = Math.cos(a) * r, z = Math.sin(a) * r; tube(g, [[0, 0.6, 0], [x * 0.6, 0.62, z * 0.6], [x, 0.7, z], [x, 0.92, z]], 0.007, C.brass); of(ball(g, s, c, x, 0.94, z), 'gloss'); }
    const sx = Math.cos(1.5) * 0.58, sz = Math.sin(1.5) * 0.58; const o = lathe(g, [[0.085, 0], [0.125, 0], [0.125, 0.004], [0.085, 0.004]], 0xe0c48a, sx, 0.94, sz); o.rotation.x = 0.4; ball(g, 0.018, 0xe7edf0, Math.cos(4.4) * 0.52 + 0.08, 0.98, Math.sin(4.4) * 0.52);
  },
  smart_wall(g) {
    slab(g, 0.94, 0.05, 0.78, 0.03, C.ink, 0, 0, 0).rotation.x = Math.PI / 2; g.children[0].position.set(0, 0.06, 0.025); lit(box(g, 0.88, 0.7, 0.006, 0x14406b, 0, -0.29, 0.054), 0x14406b);
    lit(disc(g, 0.14, 0.004, 0x3fa0e8, -0.2, 0.12, 0.06), 0x3fa0e8); for (const [x, y, w, h] of [[-0.25, 0.15, 0.09, 0.07], [-0.17, 0.07, 0.08, 0.1], [-0.12, 0.19, 0.05, 0.04]]) lit(box(g, w, h, 0.004, 0x7fd88a, x, y - h / 2, 0.063), 0x7fd88a);
    [0.12, 0.2, 0.15, 0.28].forEach((h, i) => lit(box(g, 0.05, h, 0.004, [0xffd166, 0xff8a5a, 0x9be7a8, 0x7fd0ff][i], 0.12 + i * 0.075, -0.02, 0.06), [0xffd166, 0xff8a5a, 0x9be7a8, 0x7fd0ff][i])); for (let i = 0; i < 3; i++) lit(box(g, 0.34 - i * 0.07, 0.022, 0.004, 0xffffff, -0.2 - i * 0.035, -0.12 - i * 0.05, 0.06), 0xffffff);
    lit(box(g, 0.24, 0.09, 0.004, 0xff6f91, 0.24, -0.2, 0.06), 0xff6f91); box(g, 0.5, 0.03, 0.08, C.steel, 0, -0.38, 0.05); for (const [x, c] of [[-0.12, C.red], [0.02, C.blue]]) { const p = cyl(g, 0.01, 0.01, 0.12, c, x, -0.35, 0.06); p.rotation.z = Math.PI / 2; p.position.y = -0.34; }
  },
  ball_pit(g) {
    const c = [C.red, C.yellow, C.blue, C.green, C.pink, 0xf28a3c], n = 40;
    lathe(g, [[0, 0], [0.9, 0], [0.9, 0.05], [0, 0.05]], 0x3f8fd0); for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * Math.PI * 2, p = cushion(g, 0.46, 0.36, 0.16, c[i % 3 === 0 ? 1 : i % 3 === 1 ? 2 : 0], Math.sin(a) * 0.82, 0.03, Math.cos(a) * 0.82, 0.07); p.rotation.y = a; }
    lathe(g, [[0, 0], [0.74, 0], [0.74, 0.18], [0, 0.18]], 0x2f6fb0, 0, 0.05);
    for (let i = 0; i < n; i++) { const a = i * 2.4, r = Math.sqrt((i + 0.5) / n) * 0.67; of(ball(g, 0.078, c[i % 6], Math.sin(a) * r, 0.25 + (i * 7 % 5) * 0.012, Math.cos(a) * r), 'gloss'); }
    for (const a of [2.5, 4.2]) { cyl(g, 0.02, 0.02, 1.1, C.steel, Math.sin(a) * 0.9, 0, Math.cos(a) * 0.9); } tube(g, [[Math.sin(2.5) * 0.9, 1.1, Math.cos(2.5) * 0.9], [-0.15, 1.02, -0.82], [Math.sin(4.2) * 0.9, 1.1, Math.cos(4.2) * 0.9]], 0.008, C.ink); for (let i = 0; i < 6; i++) { const t = (i + 0.5) / 6, x = Math.sin(2.5) * 0.9 * (1 - t) + Math.sin(4.2) * 0.9 * t, z = Math.cos(2.5) * 0.9 * (1 - t) + Math.cos(4.2) * 0.9 * t; prism(g, 0.13, 0.13, 0.01, c[i], x, 0.93 + Math.abs(t - 0.5) * 0.1, z - 0.03, true).rotation.z = 0; }
  },
  climb_wall(g) {
    box(g, 1.9, 0.1, 0.92, 0x3f8fd0); cushion(g, 1.86, 0.12, 0.62, 0x2f6fb0, 0, 0.08, 0.14, 0.05); cushion(g, 0.6, 0.02, 0.6, C.yellow, 0, 0.19, 0.14, 0.009);
    const wall = new THREE.Group(); wall.position.set(0, 0.06, -0.26); wall.rotation.x = 0.05; g.add(wall); for (let i = 0; i < 4; i++) box(wall, 0.46, 1.62 + (i % 2) * 0.12, 0.12, [0xe9dcc4, 0xd9c6a4, 0xe9dcc4, 0xd9c6a4][i], -0.69 + i * 0.46, 0, i % 2 ? 0.03 : 0);
    const cs = [C.red, C.green, C.yellow, C.blue, C.pink, 0xf28a3c]; for (let i = 0; i < 26; i++) { const x = -0.82 + ((i * 0.618) % 1) * 1.64, y = 0.22 + (i / 26) * 1.35, k = Math.floor((x + 0.92) / 0.46) % 2, h = of(ball(wall, 0.045 + (i % 3) * 0.012, cs[i % 6], x, y, 0.07 + (k ? 0.03 : 0)), 'gloss'); h.scale.set(1.2, 0.8, 0.8); h.rotation.z = i; }
    for (const x of [-0.46, 0.46]) { tube(wall, [[x, 1.72, 0.08], [x + 0.02, 1.0, 0.2], [x - 0.02, 0.4, 0.26], [x + 0.1, 0.16, 0.3]], 0.012, 0xf2c14e, 'cloth'); lathe(wall, [[0, 0], [0.04, 0], [0.04, 0.03], [0, 0.03]], C.steel, x, 1.7, 0.09); } prism(wall, 0.24, 0.2, 0.02, C.red, 0.69, 1.8, 0.02); cyl(wall, 0.01, 0.01, 0.3, C.steel, 0.58, 1.72, 0.02);
  },
  radio_desk(g) {
    slab(g, 1.4, 0.05, 0.74, 0.12, C.woodDk, 0, 0.54, 0); for (const x of [-0.56, 0.56]) box(g, 0.16, 0.54, 0.6, 0x39424e, x, 0, 0); box(g, 1.0, 0.34, 0.03, 0x39424e, 0, 0.18, 0.26);
    const t = 0.59; box(g, 0.62, 0.34, 0.28, 0x2f6b5a, -0.28, t, -0.16); box(g, 0.56, 0.28, 0.012, 0x24483e, -0.28, t + 0.03, -0.014); lit(box(g, 0.26, 0.07, 0.006, 0xffc36a, -0.38, t + 0.21, -0.006), 0xffc36a); bar(g, -0.36, t + 0.215, -0.34, t + 0.275, 0.006, 0.006, C.red, 0); for (const [x, y, r] of [[-0.46, 0.1, 0.04], [-0.34, 0.1, 0.04], [-0.14, 0.2, 0.05], [-0.14, 0.09, 0.03]]) { disc(g, r, 0.03, C.steel, x, t + y, 0.0); bar(g, x, t + y, x, t + y + r * 0.8, 0.007, 0.006, C.red, 0.018); }
    tube(g, [[-0.52, t + 0.34, -0.2], [-0.54, t + 0.8, -0.24]], 0.006, C.steel); ball(g, 0.014, C.red, -0.54, t + 0.81, -0.24);
    lathe(g, [[0, 0], [0.08, 0], [0.08, 0.02], [0.012, 0.03], [0, 0.03]], C.ink, 0.12, t, 0.08); tube(g, [[0.12, t + 0.02, 0.08], [0.12, t + 0.16, 0.06], [0.1, t + 0.25, 0.12]], 0.008, C.steel); const mic = lathe(g, [[0, 0], [0.032, 0.01], [0.036, 0.06], [0.025, 0.09], [0, 0.095]], C.steel, 0.1, t + 0.23, 0.12); mic.rotation.x = 0.7;
    box(g, 0.34, 0.03, 0.24, C.ink, 0.42, t, -0.06); for (let i = 0; i < 4; i++) { lathe(g, [[0, 0], [0.03, 0], [0.034, 0.02], [0.03, 0.08], [0.012, 0.1], [0.01, 0.2], [0, 0.2]], [C.ink, C.yellow, C.ink, C.ink][i], 0.3 + i * 0.08, t + 0.03, -0.06); lit(ball(g, 0.008, 0x4ade80, 0.3 + i * 0.08, t + 0.07, -0.022), 0x4ade80); }
    box(g, 0.24, 0.012, 0.3, PAPER, -0.2, t, 0.2).rotation.y = 0.2; box(g, 0.02, 0.014, 0.14, C.red, -0.04, t, 0.22).rotation.y = 0.5; mug(g, C.brass, 0.52, t, 0.2);
  },
  motion_sensor(g) {
    slab(g, 0.24, 0.04, 0.3, 0.05, 0xf4f8fa, 0, 0, 0).rotation.x = Math.PI / 2; g.children[0].position.set(0, 0.45, 0.02); const h = ball(g, 0.11, 0xf4f8fa, 0, 0.44, 0.06); h.scale.set(1, 1.05, 0.9); const e = ball(g, 0.075, 0x22262b, 0, 0.415, 0.11); e.scale.set(1, 0.8, 0.7); lit(ball(g, 0.016, 0xff4b3e, 0, 0.52, 0.145), 0xff4b3e);
    for (let i = 0; i < 3; i++) lit(tube(g, [[-0.07 - i * 0.045, 0.33 - i * 0.05, 0.1 + i * 0.02], [0, 0.29 - i * 0.055, 0.13 + i * 0.03], [0.07 + i * 0.045, 0.33 - i * 0.05, 0.1 + i * 0.02]], 0.005, 0xff8a7a), 0xff8a7a);
  },
};
/** pieces that stand on half a tile: how much thinner they are drawn, and how far they move forward */
const SHALLOW: Record<string, [number, number]> = { sink: [0.88, 0.163], locker: [0.92, 0.175] };
export function buildKit(id: string): THREE.Group | null {
  const make = KIT[id];
  if (!make) return null;
  const g = new THREE.Group();
  make(g);
  const fit = SHALLOW[id];
  if (!fit) return g;
  const wrap = new THREE.Group();
  g.scale.z = fit[0]; g.position.z = fit[1];
  wrap.add(g);
  return wrap;
}
