/* ============================================================
   ROOM KIT — furniture for the rooms behind the galleries: rest
   rooms, staff rooms, shops, cafés, workshops, classrooms, play
   rooms. Built w x d tiles about the origin, front towards +Z;
   wall pieces are centred on their hook, back on z = 0.
   ============================================================ */
import * as THREE from 'three';
import { C, ball, bar, bookcase, box, chair, cyl, disc, glass, kidsPlayground, lit, prism, star, stool, tiles } from './furniture';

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
};
export function buildKit(id: string): THREE.Group | null {
  const make = KIT[id];
  if (!make) return null;
  const g = new THREE.Group();
  make(g);
  return g;
}
