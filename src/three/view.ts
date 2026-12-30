/* ============================================================
   MUSEUM VIEW — the isometric low-poly scene.
   Reads the game + ui state every frame and rebuilds the current
   section when the layout version changes. All game rules live in
   the engine; this file only draws and reports taps.
   ============================================================ */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Side, SectionDef, Placement, DecorDef, RoomState, Staffer } from '../data/types';
import { DECOR_BY_ID, FLOOR_BY_ID, WALL_BY_ID, slotOffsets } from '../data/decor';
import { PURPOSES } from '../data/rooms';
import { practice, judge, placeAt, shownRow, hangAt } from '../engine/practice';
import { Chain } from './chain';
import { Cords } from './cords';
import { STYLES, placementKind } from '../data/styles';
import { S, hasState, ui, setUi, getLayoutVersion, fx, toast } from '../engine/store';
import type { Placing, Selection } from '../engine/store';
import {
  building, occupancy, placePiece, buyDecor, moveDecor, stats, fmt, spotsForArt, footCenter, dims, sendStaff,
  swapPieces,
} from '../engine/game';
import { judgeRoom } from '../engine/gallery';
import { canLease, lotRent } from '../engine/build';
import { art, isHome, beat, rentedIds, working } from '../engine/econ';
import { ROLES } from '../data/world';
import { roomGeo, hallOf, hangY, roomAt, roomsIn, lotGeo, lotAt, lotTilesOf, edgeKind, passable, sectionBounds, sectionEntry, tkey, CELL, cellOf, SX, SZ, DX, DZ, OPP, SIDES, roomName } from '../engine/layout';
import type { Geo } from '../engine/layout';
import { Builder, signSprite } from './builder';
import { Hand } from './hand';
import { buildWallArt, buildArtObject, buildVisitor } from './models';
import type { Walker } from './models';
import { buildFurniture, buildStaff, STAND_TOP, STAND_FIT } from './furniture';
import { DAY, studio } from './light';
import { GroundedMaterial, chamferBox } from './surface';
import { floorTexture, wallTexture, lightPool, softBlob, WALL_SPAN, DADO } from './textures';
import { buildSurroundings, stepSurroundings, texMat, BLOB_PLANE } from './surroundings';
import { FRAME, PANE, STEEL, inlay, lawn, site, wallBars } from './plots';
import { hallOn, hallPrice, hallsBuilt, plotOpen, siteBusy } from '../engine/wing';
import { BUILD_DAYS, HALL_BY_ID, WING, isPlot } from '../data/wing';
import type { Surroundings } from './surroundings';
import { Particles } from './particles';

const WALL_H = 2.4;
const WALL_T = 0.14;
const STUB = 0.06;
const ELEV = THREE.MathUtils.degToRad(33);

const SIDE_ROT: Record<Side, number> = { N: 0, S: Math.PI, W: Math.PI / 2, E: -Math.PI / 2 };
/** inward normal of a wall on each side */
const SIDE_NX: Record<Side, number> = { N: 0, S: 0, W: 1, E: -1 };
const SIDE_NZ: Record<Side, number> = { N: 1, S: -1, W: 0, E: 0 };

interface WallObj {
  key: string; body: THREE.Group; attach: THREE.Group; detail: THREE.Group;
  roomId: string; side: Side; exterior: boolean; rented: boolean;
  cur: number; target: number;
}
interface Seat { x: number; y: number; z: number; face: number; key: string }
interface Agent extends Walker {
  path: THREE.Vector3[];          // remaining waypoints
  plan: { tile: string; face: number; wait: number; coin?: boolean; seat?: Seat; wall?: boolean; use?: boolean }[];
  wait: number;
  face: number;                   // goal heading while waiting
  leaving: boolean;
  phase: number;
  arriveFace: number | null;
  arriveEmote: string | null;
  /** a member of staff rather than a visitor */
  staffId?: number;
  role?: Staffer['role'];
  /** what the arms are doing while standing still */
  pose?: 'photo' | 'point' | 'chin' | null;
  seat?: Seat | null;
  /** where to step back to from a seat */
  from?: THREE.Vector3;
  /** ticket still to pay at the door */
  owes?: number;
  t: number;
  size: number;
  out?: boolean;
}
/** room signs step aside while you build or hold furniture, so they never cover the spot you are tapping */
const signsAway = () => !!ui.build || ui.panel === 'decor' || (!!ui.placing && ui.placing.what !== 'staff');
interface Pop { sprite: THREE.Sprite; life: number; age: number; w: number; h: number; }
/** something just put down: it drops in, squashes and settles */
interface Drop { o: THREE.Object3D; t: number; scale: THREE.Vector3; y: number; wall: boolean; dust: number }
const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
/** the player asked their device for less motion */
const still = () => !!calm?.matches;

/* --- small material / geometry caches -------------------------- */
const matCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string | number, opts: { transparent?: boolean; opacity?: number } = {}): THREE.MeshStandardMaterial {
  const key = String(color) + (opts.opacity ?? '');
  let m = matCache.get(key);
  if (!m) {
    m = new GroundedMaterial({ color, roughness: 0.62, ...opts });
    matCache.set(key, m);
  }
  return m;
}
const boxCache = new Map<string, THREE.BufferGeometry>();
function box(w: number, h: number, d: number): THREE.BufferGeometry {
  const key = w + '|' + h + '|' + d;
  let g = boxCache.get(key);
  if (!g) { g = chamferBox(w, h, d); boxCache.set(key, g); }
  return g;
}
const TRIM = '#f3efe6';
const _box = new THREE.Box3(), _size = new THREE.Vector3();
/** half a cell: from a cell's corner to its middle */
const H = CELL / 2;
const _probeV = new THREE.Vector3();
/** is a thing, and everything it hangs from, being drawn? */
function shown(o: THREE.Object3D | null): boolean { while (o) { if (!o.visible) return false; o = o.parent; } return true; }
/** the natural size of a built model, measured once */
function sizeOf(obj: THREE.Object3D): THREE.Vector3 {
  let v = obj.userData.size as THREE.Vector3 | undefined;
  if (!v) {
    const p = obj.parent, sc = obj.scale.clone(), pos = obj.position.clone(), rot = obj.rotation.y;
    if (p) p.remove(obj);
    obj.scale.setScalar(1); obj.position.set(0, 0, 0); obj.rotation.y = 0;
    obj.updateMatrixWorld(true);
    v = _box.setFromObject(obj).getSize(_size).clone();
    obj.scale.copy(sc); obj.position.copy(pos); obj.rotation.y = rot;
    if (p) p.add(obj);
    obj.userData.size = v;
  }
  return v;
}
/** a painting fills the wall spaces it covers, without touching the ceiling */
function paintingScale(obj: THREE.Object3D, span: number): number {
  const v = sizeOf(obj);
  return Math.min((span - 0.14) / Math.max(0.1, v.x), 1.8 / Math.max(0.1, v.y), 1.3 + 1.2 * Math.min(1.92, span - 1));
}
/** the same, but no taller than one row of a salon hang */
const rowScale = (obj: THREE.Object3D, span: number, salon: boolean) => { const k = paintingScale(obj, span); return salon ? Math.min(k, 0.84 / Math.max(0.1, sizeOf(obj).y)) : k; };
const salonIn = (roomId: string) => S().rooms[roomId]?.way === 'salon';
/** a piece is sized to suit the stand it is on */
function objectScale(obj: THREE.Object3D, standId: string): number {
  const v = sizeOf(obj);
  const [fw, fh] = STAND_FIT[standId] ?? [0.6, 0.8];
  return Math.min(fw / Math.max(0.05, v.x, v.z), fh / Math.max(0.05, v.y), 2.4);
}
const wallCache = new Map<string, THREE.BoxGeometry>();
/** a box whose +Z face is group 1 (paint) and every other face group 0 (trim): 2 draws, not 6 */
function wallBox(w: number, h: number, d: number): THREE.BoxGeometry {
  const key = w + '|' + h + '|' + d;
  let g = wallCache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    const i = Array.from(g.index!.array);
    g.setIndex([...i.slice(0, 24), ...i.slice(30, 36), ...i.slice(24, 30)]);
    g.clearGroups(); g.addGroup(0, 30, 0); g.addGroup(30, 6, 1);
    // the paper is laid at its true width: a long wall repeats it instead of stretching it
    const uv = g.attributes.uv;
    for (let v = 16; v < 20; v++) uv.setX(v, uv.getX(v) * w / WALL_SPAN);
    wallCache.set(key, g);
  }
  return g;
}
const mouldCache = new Map<string, THREE.BufferGeometry>();
/** several boxes [w, h, d, x, y (underside), z] as one cached shape */
function moulding(key: string, parts: () => number[][]): THREE.BufferGeometry {
  let g = mouldCache.get(key);
  if (!g) {
    g = mergeGeometries(parts().map(([w, h, d, x, y, z]) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z)));
    mouldCache.set(key, g);
  }
  return g;
}
/** crown moulding, and the rail that caps the panelling */
const crown = (n: number, dado: number) => moulding(`crown${n}|${dado}`, () => [
  [n, 0.07, 0.12, 0, WALL_H - 0.07, WALL_T + 0.06], [n, 0.05, 0.07, 0, WALL_H - 0.12, WALL_T + 0.035], [n, 0.025, 0.035, 0, WALL_H - 0.2, WALL_T + 0.017],
  ...(dado ? [[n, 0.045, 0.05, 0, dado - 0.02, WALL_T + 0.025], [n, 0.02, 0.07, 0, dado + 0.025, WALL_T + 0.03]] : []),
]);
const skirting = (n: number) => moulding('skirt' + n, () => [[n, 0.13, 0.035, 0, 0, WALL_T + 0.017], [n, 0.025, 0.05, 0, 0.13, WALL_T + 0.025]]);
const casing = () => moulding('casing', () => [
  [0.11, 2.06, WALL_T + 0.07, -0.47, 0, WALL_T / 2], [0.11, 2.06, WALL_T + 0.07, 0.47, 0, WALL_T / 2],
  [1.1, 0.13, WALL_T + 0.08, 0, 2.0, WALL_T / 2], [1.2, 0.05, WALL_T + 0.14, 0, 2.13, WALL_T / 2],
]);
/** shade gathered where the floor meets a wall: alpha fades with distance */
const AO_MAT = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
const POOL_MAT = [0, 0.34, 0.6].map(o => new THREE.MeshBasicMaterial({ map: lightPool(), transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending }));
const WALL_PLANE = new THREE.PlaneGeometry(1, 1);
/** what tapping an empty space brings up: a lease, or a plot to build on */
const offerFor = (lotId: string) => (isPlot(lotId) ? { type: 'hall' as const, lotId } : { type: 'rent' as const, lotId });
const BRASS_MAT = new THREE.MeshStandardMaterial({ color: 0xc79a3e, roughness: 0.35, metalness: 0.7 });
const BULB_MAT = new THREE.MeshBasicMaterial({ color: 0xfff0c4 });
/** daylight from a window, lying across the floor */
/** a darkened room: floor and walls take this tint */
const DIM = '#3b3a58';
const BEAM = new THREE.CylinderGeometry(0.16, 1.15, WALL_H + 0.5, 28, 1, true);
const BEAM_MAT = new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
const FLOOR_POOL = new THREE.MeshBasicMaterial({ map: softBlob(), color: 0xffdc9a, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending });
const SUN_PATCH = (() => {
  const p: number[] = [];
  for (const x0 of [-0.3, 0.03]) for (const [z0, z1] of [[0.35, 0.85], [0.92, 1.5]]) {
    const w = 0.27, sk = 0.34, a = [x0 + z0 * sk, z0], b = [x0 + w + z0 * sk, z0], c = [x0 + w + z1 * sk, z1], d = [x0 + z1 * sk, z1];
    for (const [x, z] of [a, c, b, a, d, c]) p.push(x, 0, z);
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
})();
const SUN_MAT = new THREE.MeshBasicMaterial({ color: 0xffe9b0, transparent: true, opacity: 0.26, depthWrite: false, blending: THREE.AdditiveBlending });
/** an unseen handle around each member of staff, so they are easy to tap */
const GRAB_GEO = new THREE.CylinderGeometry(0.3, 0.3, 0.95, 8);
const GRAB_MAT = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, opacity: 0 });
const RING_GEO = new THREE.RingGeometry(0.26, 0.36, 20);
const RING_MAT = new THREE.MeshBasicMaterial({ color: 0xffc233, transparent: true, opacity: 0.95, depthTest: false, side: THREE.DoubleSide });
const BLOB_GEO = new THREE.CircleGeometry(0.17, 10);
const BLOB_MAT = new THREE.MeshBasicMaterial({ color: 0x1c1a26, transparent: true, opacity: 0.2, depthWrite: false });

function textSprite(lines: string[], opts: { bg?: string; fg?: string; scale?: number } = {}): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d')!;
  if (opts.bg) {
    g.fillStyle = opts.bg;
    g.beginPath(); g.roundRect(8, 8, 240, 112, 22); g.fill();
    g.lineWidth = 6; g.strokeStyle = 'rgba(255,255,255,.9)'; g.stroke();
  }
  g.fillStyle = opts.fg ?? '#fff';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '800 40px system-ui, sans-serif';
  if (lines.length === 1) {
    g.font = '800 54px system-ui, sans-serif';
    if (!opts.bg) { g.lineWidth = 8; g.strokeStyle = 'rgba(40,30,20,.85)'; g.strokeText(lines[0], 128, 66); }
    g.fillText(lines[0], 128, 66, 226);
  } else {
    g.fillText(lines[0], 128, 46, 226);
    g.font = '700 30px system-ui, sans-serif';
    g.fillText(lines[1], 128, 90, 226);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  const sc = opts.scale ?? 1.6;
  sp.scale.set(sc, sc / 2, 1);
  sp.renderOrder = 10;
  sp.userData.own = true;
  return sp;
}

/** where people sit: how high, and each place as [x, z, way it faces] */
const CORNERS: [number, number, number][] = [[-0.5, 0.62, Math.PI], [0.5, 0.62, Math.PI], [-0.5, -0.62, 0], [0.5, -0.62, 0]];
const SEATS: Record<string, { y: number; at: [number, number, number][]; stay?: number }> = {
  bench: { y: 0.32, at: [[-0.42, 0, 0], [0.42, 0, 0], [-0.42, 0, Math.PI], [0.42, 0, Math.PI]] },
  sofa: { y: 0.33, at: [[-0.42, 0, 0], [0.42, 0, 0]] },
  ottoman: { y: 0.33, at: [[0.5, 0, Math.PI / 2], [-0.5, 0, -Math.PI / 2], [0, 0.5, 0], [0, -0.5, Math.PI]] },
  cafe_booth: { y: 0.33, at: [[-0.68, 0.1, Math.PI / 2], [0.68, 0.1, -Math.PI / 2]], stay: 6 },
  cafe_table: { y: 0.3, at: [[-0.64, 0, Math.PI / 2], [0.64, 0, -Math.PI / 2]], stay: 6 },
  learning_table: { y: 0.28, at: CORNERS, stay: 5 },
  craft_table: { y: 0.28, at: CORNERS, stay: 5 },
  staff_table: { y: 0.3, at: CORNERS, stay: 5 },
  story_rug: { y: 0.12, at: [[-0.45, 0.4, -0.4], [0.45, 0.4, 0.4], [0, 0.6, 0]], stay: 5 },
};
/** things in the other rooms that visitors walk up to */
const USES = new Set(['toilet', 'sink', 'large_stall', 'double_basin', 'marble_vanity', 'till', 'toy_shelf', 'jewel_counter', 'ice_cream', 'orrery', 'smart_wall', 'ball_pit', 'climb_wall', 'touch_guide', 'specimen_case', 'book_shelf', 'poster_rack', 'gift_stand', 'cafe_counter', 'cafe_cart', 'cake_case', 'fossil_model', 'whiteboard', 'map_board', 'play_frame', 'puppet_theatre', 'archive_shelf']);
/** what visitors have to say for themselves */
const SAYS = ['\u2665', '\u2665', '\u2665', '\u2605', 'Wow!', 'Ooh!', 'So old!', 'Lovely', 'Hmm\u2026', 'Look!'];

export class MuseumView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 400);
  private sun = new THREE.DirectionalLight(0xfff1dc, 2.0);
  private hemi = new THREE.HemisphereLight(0xffffff, 0xd8cbb8, 1.9);
  private env = new THREE.Group();          // ground, street, trees
  private around: Surroundings | null = null;
  private builder = new Builder();
  private builtBuild: typeof ui.build | undefined;
  private bits = new Particles();
  private drops: Drop[] = [];
  /** where each thing stood at the last rebuild, to tell what is new */
  private stood = new Map<string, string>();
  private sparkly: { o: THREE.Object3D; n: number }[] = [];
  private fountains: THREE.Object3D[] = [];
  private cranes: THREE.Object3D[] = [];
  private leafy: { o: THREE.Object3D; phase: number }[] = [];
  private time = 0;
  private glintIn = 1;
  private doorStep: { x: number; z: number; nx: number; nz: number } | null = null;
  private intro = 0;
  private shakeT = 0;
  private sec = new THREE.Group();          // floors, walls, items of the current section
  private markers = new THREE.Group();
  private agentsG = new THREE.Group();
  private popsG = new THREE.Group();
  private selBox: THREE.Box3Helper | null = null;

  /** built meshes are kept per piece so a rebuild never regenerates them */
  private itemCache = new Map<string, THREE.Object3D>();
  private walls: WallObj[] = [];
  /** which wall run each wall edge belongs to: roomId|x,z,side */
  private wallOfEdge = new Map<string, WallObj>();
  /** the object drawn for each piece ('a'+id) and each bit of furniture ('d'+uid) */
  private selIndex = new Map<string, THREE.Object3D>();
  private litterG = new THREE.Group();
  private builtDirt = '';
  private staffSyncIn = 0;
  private ring: THREE.Mesh | null = null;
  private pickables: THREE.Object3D[] = [];
  private agents: Agent[] = [];
  private pops: Pop[] = [];
  private spawnIn = 1;

  // camera state
  private target = new THREE.Vector3();
  private targetGoal = new THREE.Vector3();
  private zoom = 12; private zoomGoal = 12;
  private az = Math.PI / 4; private rotIndex = 0;

  // change tracking
  private builtLayout = -1;
  private builtSection = '';
  private builtBuilding = '';
  private builtFocus = '';
  private userMoved = false;
  private insetGoal = { top: 0, right: 0, bottom: 0, left: 0 };
  private inset = { top: 0, right: 0, bottom: 0, left: 0 };
  private camRoom = '';
  private builtPlacing: Placing | null = null;
  private builtSel: Selection = null;
  private markerPulse = 0;
  private markersDirty = true;
  private markerMat: THREE.Material | null = null;
  private shadowDirty = true;
  private selDirty = true;

  // pointer state
  private pointers = new Map<number, { x: number; y: number }>();
  private downAt: { x: number; y: number; t: number } | null = null;
  private dragging = false;
  private pinchDist = 0;
  private pinchAngle = 0;
  private twist = 0;
  /** right-button drag turns the view */
  private turnDrag: { id: number; acc: number; x: number } | null = null;
  /** someone picked up and being carried to another room */
  private carry: { agent: Agent; id: number; from: THREE.Vector3; moved: boolean } | null = null;
  private keys = new Set<string>();
  private raycaster = new THREE.Raycaster();
  private raf = 0;
  private last = 0;
  private disposed = false;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.sharpness));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.setClearColor(0x000000, 0);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.hemi, this.sun, this.sun.target, this.env, this.sec, this.litterG, this.markers, this.agentsG, this.popsG, this.bits.mesh, this.builder.group, this.hand.group, this.cords.group, this.chain.group);
    studio(this.renderer, this.scene, this.hemi, this.sun);

    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
    canvas.addEventListener('lostpointercapture', this.onUp);
    canvas.addEventListener('contextmenu', this.onContext);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('resize', this.resize);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    window.addEventListener('blur', this.onBlur);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
    this.resize();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onUp);
    this.canvas.removeEventListener('lostpointercapture', this.onUp);
    this.canvas.removeEventListener('contextmenu', this.onContext);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.renderer.dispose();
  }

  /* ---------------- public controls ---------------- */
  rotate(dir: number) {
    if (practice()) return;         // both walls stay in sight there
    this.rotIndex += dir;
    this.updateWallTargets();
    this.markersDirty = true;       // markers depend on which walls are up
  }
  zoomBy(f: number) {
    this.zoomGoal = THREE.MathUtils.clamp(this.zoomGoal * f, 4, 60);
    this.userMoved = true;
  }
  /** how much of each canvas edge the HUD covers, in CSS pixels */
  setInsets(top: number, right: number, bottom: number, left: number) {
    const g = this.insetGoal;
    if (g.top === top && g.right === right && g.bottom === bottom && g.left === left) return;
    g.top = top; g.right = right; g.bottom = bottom; g.left = left;
    // keep the room framed in what is left of the screen, unless the player has taken the camera
    if (!this.userMoved && this.camRoom) this.focus(this.camRoom);
  }
  /** zoom (world units across the full canvas height) that fits a w x d footprint in the visible area */
  private fitZoom(sum: number, pad: number): number {
    const cw = this.canvas.clientWidth, ch = Math.max(1, this.canvas.clientHeight);
    const g = this.insetGoal;
    const visW = Math.max(120, cw - g.left - g.right), visH = Math.max(120, ch - g.top - g.bottom);
    const horiz = sum * 0.707 + 1.4 + pad;
    const vert = sum * 0.707 * Math.sin(ELEV) + WALL_H * Math.cos(ELEV) + 1 + pad;
    // vertical world units per visible pixel, scaled up to the whole canvas
    const perPx = Math.max(vert * 1.12 / visH, horiz * 1.08 / visW);
    return THREE.MathUtils.clamp(perPx * ch, 4, 60);
  }
  /** pull back to see the whole floor */
  fitAll() {
    const section = building().sections.find(x => x.id === ui.sectionId);
    if (!section) return;
    const bd = sectionBounds(section);
    this.targetGoal.set((bd.minX + bd.maxX) / 2, 0.6, (bd.minZ + bd.maxZ) / 2);
    this.zoomGoal = this.fitZoom((bd.maxX - bd.minX) + (bd.maxZ - bd.minZ), 0.6);
    this.userMoved = false;
  }
  /** see all the rented floor, but never so small that a finger cannot hit a tile */
  private fitRented(section: SectionDef) {
    const t = section.lots.filter(l => S().leased.includes(l.id)).flatMap(l => lotTilesOf(l.id));
    if (!t.length) { this.fitAll(); return; }
    const x0 = Math.min(...t.map(q => q.x)), x1 = Math.max(...t.map(q => q.x)) + CELL, z0 = Math.min(...t.map(q => q.z)), z1 = Math.max(...t.map(q => q.z)) + CELL;
    const fit = this.fitZoom(x1 - x0 + z1 - z0, 1), most = this.canvas.clientHeight / 22;
    if (fit <= most) this.targetGoal.set((x0 + x1) / 2, 0.3, (z0 + z1) / 2);
    this.zoomGoal = Math.min(fit, Math.max(most, 8));
    this.userMoved = true;
  }
  /** frame a room (and make it the focused one) */
  focus(roomId: string, snap = false) {
    const g = roomGeo(roomId);
    this.targetGoal.set(g.cx, 0.6, g.cz);
    this.zoomGoal = this.fitZoom((g.maxX - g.minX) + (g.maxZ - g.minZ), practice() ? -1.2 : 0);
    this.userMoved = false;
    if (snap) {
      this.target.copy(this.targetGoal); this.zoom = this.zoomGoal;
      if (!still()) this.intro = 1;       // sweep in from above the street
    }
  }

  /** where a point of the floor is on screen (used by automated tests) */
  pointOnScreen(x: number, z: number, y = 0): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect(), v = new THREE.Vector3(x, y, z).project(this.camera);
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
  }

  /* ---------------- frame loop ---------------- */
  private resize = () => {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.sharpness));
    this.renderer.setSize(w, h, false);
    this.shadowDirty = true;
    // a rotated phone should still show the whole room, unless the player has moved the camera
    if (!this.userMoved && this.camRoom && hasState()) this.focus(this.camRoom);
  };
  private sharpness = 2;
  private gaps: number[] = [];
  private slowRuns = 0;
  private onRestored = () => { this.shadowDirty = true; };

  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.keepSmooth(now - this.last);
    this.last = now;
    if (!hasState()) { this.renderer.clear(); return; }
    this.sync();
    this.animate(dt);
    this.updateCamera(dt);
    if (this.shadowDirty) { this.renderer.shadowMap.needsUpdate = true; this.shadowDirty = false; }
    this.renderer.render(this.scene, this.camera);
  };

  /** a device that cannot keep up gets a slightly softer picture instead of a jerky one */
  private keepSmooth(gap: number) {
    if (document.hidden || gap > 1500) { this.gaps.length = 0; return; }
    if (this.gaps.push(gap) < 45) return;
    const typical = this.gaps.sort((a, b) => a - b)[22];
    this.gaps.length = 0;
    this.slowRuns = typical > 34 ? this.slowRuns + 1 : 0;
    const now = Math.min(window.devicePixelRatio || 1, this.sharpness);
    if (this.slowRuns < 2 || now <= 1) return;
    this.slowRuns = 0; this.sharpness = Math.max(1, now - 0.35);
    this.renderer.setPixelRatio(this.sharpness);
  }

  private signsHidden = false;
  /** rebuild whatever the state says is stale */
  private sync() {
    const away = signsAway();
    if (this.signsHidden !== away) { this.signsHidden = away; for (const o of this.sec.children) if (o.userData.sign) o.visible = !away; }
    const s = S();
    const b = building();
    if (!b.sections.some(x => x.id === ui.sectionId)) {
      ui.sectionId = b.sections[0].id;
      ui.focusRoom = '';
    }
    const section = b.sections.find(x => x.id === ui.sectionId)!;
    if (s.rooms[ui.focusRoom]?.section !== section.id) ui.focusRoom = roomsIn(section.id)[0] ?? '';
    const lv = getLayoutVersion();
    const sectionChanged = this.builtSection !== section.id || this.builtBuilding !== b.id;
    const rebuilt = sectionChanged || this.builtLayout !== lv;
    if (rebuilt) {
      this.buildSection(section, sectionChanged);
      this.builtLayout = lv; this.builtSection = section.id; this.builtBuilding = b.id;
      this.builtFocus = ''; this.markersDirty = true; this.selDirty = true;
      if (sectionChanged) { this.clearAgents(); this.camRoom = ''; if (practice()) this.rotIndex = 0; }
      else for (const a of this.agents) a.path.length = Math.min(a.path.length, 1);
    }
    if (this.builtFocus !== ui.focusRoom) {
      this.builtFocus = ui.focusRoom;
      this.updateWallTargets();
      this.markersDirty = true;
    }
    if (this.camRoom !== ui.focusRoom || sectionChanged) {
      const snap = this.camRoom === '' || sectionChanged;
      // while building, the view stays where the player put it
      if (snap || !ui.build) { if (ui.focusRoom) this.focus(ui.focusRoom, snap); else this.fitAll(); }
      this.camRoom = ui.focusRoom;
    }
    if (this.builtBuild !== ui.build || rebuilt) {
      const was = !!this.builtBuild, on = ui.build !== null;
      this.builtBuild = ui.build;
      if (was !== on || rebuilt) { this.builder.show(section, on); this.updateWallTargets(); }
      if (on && !was) this.fitRented(section);
      else if (was && !on && ui.focusRoom) this.focus(ui.focusRoom);
      this.builder.cancel();
    }
    if (this.builtDirt !== this.dirtKey(section)) this.buildLitter(section);
    if (this.markersDirty || this.builtPlacing !== ui.placing) {
      this.builtPlacing = ui.placing; this.markersDirty = false; this.refreshHeld();
    }
    this.chain.sync(rebuilt);
    this.cords.sync(ui.sectionId + this.rotIndex + ui.focusRoom);
    if (this.selDirty || this.builtSel !== ui.selected) {
      this.builtSel = ui.selected; this.selDirty = false; this.refreshSelection();
    }
  }

  /* ---------------- building the section ---------------- */
  private disposeGroup(g: THREE.Group) {
    g.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.userData.ownGeo && m.geometry) m.geometry.dispose();
      if (o instanceof THREE.Sprite && o.userData.own) { o.material.map?.dispose(); o.material.dispose(); }
      if ((o as THREE.InstancedMesh).isInstancedMesh) {
        (o as THREE.InstancedMesh).dispose();
        ((o as THREE.Mesh).material as THREE.Material).dispose();
      }
    });
    g.clear();
  }

  private buildEnv(section: SectionDef) {
    this.disposeGroup(this.env);
    const b = building();
    const e = sectionEntry(section)?.door;
    this.doorStep = e ? { x: e.x + 0.5 + DX[e.side] * 0.5, z: e.z + 0.5 + DZ[e.side] * 0.5, nx: DX[e.side], nz: DZ[e.side] } : null;
    this.around = buildSurroundings(this.env, section, b.sections[0].id === section.id || section.id === WING, b.ground, b.id);
  }

  private buildSection(section: SectionDef, fresh: boolean) {
    const s = S();
    if (fresh) this.buildEnv(section);
    const prevWall = new Map<string, number>();
    if (!fresh) for (const w of this.walls) prevWall.set(w.key, w.cur);
    this.disposeGroup(this.sec);
    this.walls = [];
    this.wallOfEdge.clear();
    this.pickables = [];
    this.selIndex.clear();

    this.sparkly = []; this.fountains = []; this.leafy = []; this.cranes = [];
    this.drops = [];
    // ---- floors: one textured sheet for each room ----
    const ao = { p: [] as number[], c: [] as number[] };
    const st = stats();
    const areas: { geo: Geo; rs: RoomState | null }[] = [
      ...roomsIn(section.id).map(id => ({ geo: roomGeo(id), rs: s.rooms[id] })),
      ...section.lots.filter(l => !s.leased.includes(l.id)).map(l => ({ geo: lotGeo(l.id), rs: null })),
    ];
    for (const { geo, rs } of areas) {
      if (!rs && isPlot(geo.id)) { this.buildPlot(geo); continue; }
      const fin = FLOOR_BY_ID[rs?.floor ?? ''] ?? FLOOR_BY_ID.concrete;
      const tex = rs ? floorTexture(fin.id, fin.color, fin.color2 ?? fin.color) : floorTexture('dusty', '#6b7480', '#5d6672');
      const pos: number[] = [], uv: number[] = [], nor: number[] = [];
      for (const t of geo.tiles) for (const [i, j] of [[0, 0], [0, CELL], [CELL, CELL], [0, 0], [CELL, CELL], [CELL, 0]]) {
        pos.push(t.x + i, 0, t.z + j); uv.push((t.x + i) / tex.span, -(t.z + j) / tex.span); nor.push(0, 1, 0);
      }
      const fg = new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      fg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const sheet = new THREE.Mesh(fg, texMat(tex.map, rs?.way === 'dark' ? DIM : ['#ececec', '#f7f7f5', '#ffffff'][rs?.lighting ?? 0] ?? '#ffffff'));
      sheet.receiveShadow = true; sheet.userData.ownGeo = true;
      this.sec.add(sheet);
      for (const w of geo.walls) {
        if (w.door) continue;
        // a strip along the wall, dark at its foot and clear half a tile in
        const nx = -DX[w.side], nz = -DZ[w.side], tx = Math.abs(SZ[w.side]), tz = Math.abs(SX[w.side]);
        const x0 = w.x + (w.side === 'E' ? CELL : 0), z0 = w.z + (w.side === 'S' ? CELL : 0), k = 0.62;
        const q = [[x0, z0, 0.3], [x0 + tx, z0 + tz, 0.3], [x0 + tx + nx * k, z0 + tz + nz * k, 0], [x0 + nx * k, z0 + nz * k, 0]];
        const flip = (w.side === 'N' || w.side === 'E');
        for (const i of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) { ao.p.push(q[i][0], 0.004, q[i][1]); ao.c.push(0.09, 0.05, 0.1, q[i][2]); }
      }
      this.buildWalls(section, geo, rs, prevWall);
      if (!rs) {
        // ---- "to let" sign ----
        const sign = textSprite(['TO LET', fmt(lotRent(geo.id)) + '/wk'], { bg: canLease(geo.id) ? '#2f7d5b' : '#6b7480', scale: 1.9 });
        sign.position.set(geo.cx, 1.1, geo.cz);
        sign.userData.rentLot = geo.id;
        this.sec.add(sign);
      } else if (rs.purpose !== 'exhibit') {
        // ---- what the room is for, and whether it is ready ----
        const def = rs.purpose ? PURPOSES[rs.purpose] : null, ready = !!st.rooms[rs.id]?.works;
        const sign = def ? signSprite(ready ? def.icon : '⚠️', ready ? '' : def.name, ready ? def.color : '#b3541e', ready ? 0.62 : 0.56) : signSprite('❓', 'Choose a use', '#4a5568', 0.6);
        sign.position.set(geo.cx, def ? 1.95 : 1.3, geo.cz);
        sign.userData.sign = true; sign.userData.askRoom = rs.id; sign.visible = !signsAway();
        this.sec.add(sign);
      }
    }
    if (section.id === WING) for (const id of hallsBuilt(s)) { const g = lotGeo(id), m = inlay(s.wing.halls[id].kind, g.cx, g.cz); if (m) this.sec.add(m); }
    const ag = new THREE.BufferGeometry();
    ag.setAttribute('position', new THREE.Float32BufferAttribute(ao.p, 3));
    ag.setAttribute('color', new THREE.Float32BufferAttribute(ao.c, 4));
    const shadeStrip = new THREE.Mesh(ag, AO_MAT);
    shadeStrip.userData.ownGeo = true; shadeStrip.renderOrder = 1;
    this.sec.add(shadeStrip);

    // ---- furniture, and the pieces standing in it ----
    const inSection = new Set(roomsIn(section.id));
    const used = new Set<string>();
    const cached = (key: string, make: () => THREE.Object3D) => {
      used.add(key);
      let o = this.itemCache.get(key);
      if (!o) { o = make(); this.itemCache.set(key, o); }
      return o;
    };
    const stands = new Map<number, { group: THREE.Group; def: DecorDef }>();
    const stood = new Map<string, string>();
    /** remember where a thing is; if it was not there before, let it drop in */
    const settle = (key: string, o: THREE.Object3D, pl: Placement, dust: number) => {
      const at = [pl.roomId, pl.x, pl.z, pl.side, pl.rot, pl.uid, pl.slot, pl.row].join();
      stood.set(key, at);
      if (fresh || still() || this.stood.get(key) === at) return;
      this.drops.push({ o, t: 0, scale: o.scale.clone(), y: o.position.y, wall: pl.kind === 'wall', dust });
    };
    const shadows: { x: number; z: number; w: number; d: number; r: number }[] = [];
    for (const d of s.decor) {
      if (!inSection.has(d.placement.roomId)) continue;
      const def = DECOR_BY_ID[d.decorId];
      if (!def) continue;
      const base = cached('d' + d.uid + d.decorId, () => buildFurniture(def));
      const sel: Selection = { type: 'decor', uid: d.uid };
      if (def.kind === 'wall') {
        base.userData.sel = sel;
        this.hang(base, d.placement, 1, 1.35, 1);
        this.selIndex.set('d' + d.uid, base);
        settle('d' + d.uid, base, d.placement, 0);
        if (def.id === 'window') {
          const wall = this.wallOfEdge.get(d.placement.roomId + '|' + d.placement.x + ',' + d.placement.z + ',' + d.placement.side);
          const patch = new THREE.Mesh(SUN_PATCH, SUN_MAT);
          this.wallPoint(d.placement.x, d.placement.z, d.placement.side!, 1, 0.007, patch.position);
          patch.rotation.y = SIDE_ROT[d.placement.side!]; patch.renderOrder = 2;
          wall?.attach.add(patch);
        }
        continue;
      }
      // a fresh wrapper each build: the stand is reused, what stands in it may have changed
      const g = new THREE.Group();
      g.add(base);
      const c = footCenter(def, d.placement);
      g.position.set(c.x, 0, c.z);
      g.rotation.y = (d.placement.rot ?? 0) * Math.PI / 2;
      g.userData.sel = sel;
      this.sec.add(g);
      this.pickables.push(g);
      this.selIndex.set('d' + d.uid, g);
      const [fw, fd] = def.size ?? [1, 1];
      settle('d' + d.uid, g, d.placement, 4 + fw * fd * 3);
      shadows.push({ x: c.x, z: c.z, w: fw, d: fd, r: g.rotation.y });
      if (def.id === 'fountain') this.fountains.push(g);
      if (def.id.startsWith('plant') || def.id === 'palm') this.leafy.push({ o: g, phase: d.uid });
      if (def.slots) stands.set(d.uid, { group: g, def });
    }
    // ---- art ----
    for (const p of s.pieces) {
      const pl = p.placement;
      if (!pl || !inSection.has(pl.roomId) || !isHome(p, s.day)) continue;
      const a = art(p.artId);
      const sel: Selection = { type: 'art', artId: p.artId };
      if (pl.kind === 'wall') {
        const obj = cached('w' + p.artId, () => buildWallArt(a));
        obj.userData.sel = sel;
        this.hang(obj, pl, pl.span ?? 1, hangY(salonIn(pl.roomId), pl.row), rowScale(obj, pl.span ?? 1, salonIn(pl.roomId)));
        this.selIndex.set('a' + p.artId, obj);
        settle('a' + p.artId, obj, pl, 0);
        if (s.rooms[pl.roomId].way === 'dark') this.spotlight(pl, obj); else if (!pl.row) this.lightPicture(pl, obj, salonIn(pl.roomId) ? Math.min(1, s.rooms[pl.roomId].lighting) : s.rooms[pl.roomId].lighting);
        if (a.score >= 100) this.sparkly.push({ o: obj, n: a.score >= 200 ? 2 : 1 });
      } else if (pl.kind === 'slot') {
        const st = stands.get(pl.uid!);
        if (!st) continue;
        const obj = cached('o' + p.artId, () => buildArtObject(a));
        const off = slotOffsets(st.def)[pl.slot ?? 0] ?? [0, 0];
        obj.position.set(off[0], STAND_TOP[st.def.id] ?? 0.8, off[1]);
        obj.rotation.y = 0;
        obj.scale.setScalar(objectScale(obj, st.def.id));
        obj.userData.sel = sel;
        st.group.add(obj);
        this.selIndex.set('a' + p.artId, obj);
        settle('a' + p.artId, obj, pl, 3);
        if (s.rooms[pl.roomId].way === 'dark') this.spotlight(pl, st.group);
        if (a.score >= 100) this.sparkly.push({ o: obj, n: a.score >= 200 ? 2 : 1 });
      }
    }
    for (const key of this.itemCache.keys()) if (!used.has(key)) this.itemCache.delete(key);
    this.stood = stood;
    if (shadows.length) {
      const im = new THREE.InstancedMesh(BLOB_PLANE, new THREE.MeshBasicMaterial({ map: softBlob(), color: 0x1a1018, transparent: true, opacity: 0.42, depthWrite: false }), shadows.length);
      const mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      shadows.forEach((h, i) => im.setMatrixAt(i, mm.compose(new THREE.Vector3(h.x, 0.006, h.z), qq.setFromAxisAngle(up, h.r), new THREE.Vector3(h.w * 1.35, 1, h.d * 1.35))));
      im.renderOrder = 1;
      this.sec.add(im);
    }
    this.buildLitter(section);
    this.updateWallTargets();
    for (const w of this.walls) this.applyWall(w);
    this.fitShadow(section);
    this.shadowDirty = true;
  }

  /** a plot of your own wing that is still lawn, or a building site */
  private buildPlot(geo: Geo) {
    const s = S(), h = hallOn(geo.id), open = plotOpen(geo.id);
    let sign: THREE.Sprite;
    if (h) {
      const left = h.ready - s.day, { group, arm } = site(geo.cx, geo.cz, 1 - left / BUILD_DAYS);
      this.sec.add(group); this.cranes.push(arm);
      sign = textSprite([HALL_BY_ID[h.kind].name.toUpperCase(), `opens in ${left} day${left === 1 ? '' : 's'}`], { bg: '#b8781e', scale: 4 });
      sign.position.set(geo.cx, 2.6, geo.cz + 2.4);
    } else {
      this.sec.add(lawn(geo.cx, geo.cz, building().ground, open, +geo.id.slice(-1)));
      if (!open) return;
      sign = textSprite(['BUILD HERE', `from ${fmt(hallPrice(HALL_BY_ID.plain))}`], { bg: siteBusy() ? '#6b7480' : '#2f7d5b', scale: 3.6 });
      sign.position.set(geo.cx, 1.1, geo.cz);
    }
    sign.userData.rentLot = geo.id;
    this.sec.add(sign);
  }

  /** one room's walls, merged into straight runs so a long wall is a single mesh */
  private buildWalls(section: SectionDef, geo: Geo, rs: RoomState | null, prevWall: Map<string, number>) {
    const roomId = geo.id;
    const wallColor = rs ? (WALL_BY_ID[rs.wall]?.color ?? '#e9e2d3') : '#737c88';
    const hall = rs ? hallOf(S(), roomId) : null, clear = hall === 'glass', bars = hall === 'glass' || hall === 'vault' ? hall : null;
    const outside = (x: number, z: number) => { const l = lotAt(section, x, z); return l === null || (isPlot(l) && !S().leased.includes(l)); };
    const inner = clear ? PANE : rs ? texMat(wallTexture(rs.wall in WALL_BY_ID ? rs.wall : 'plaster', wallColor), rs.way === 'dark' ? DIM : undefined) : mat(wallColor), trim = clear ? PANE : mat(rs ? TRIM : '#858e9a');
    const dado = rs ? DADO[rs.wall] ?? 0 : 0;
    const rail = !rs ? trim : rs.wall === 'burgundy' || rs.wall === 'emerald' ? BRASS_MAT : trim;
    const own = new Set(geo.walls.map(w => w.x + ',' + w.z + ',' + w.side));
    const mats = [trim, inner];
    const skirtMat = mat(!rs ? '#6a727e' : rs.theme ? STYLES[rs.theme].color : '#d9d2c2');
    for (const side of ['N', 'E', 'S', 'W'] as Side[]) {
      const along = side === 'N' || side === 'S';
      // sort edges along the wall, then cut into runs
      const edges = geo.walls.filter(w => w.side === side)
        .map(w => ({ w, line: along ? w.z : w.x, pos: along ? w.x : w.z, ext: outside(w.x + SX[side], w.z + SZ[side]) }))
        .sort((a, b) => a.line - b.line || a.pos - b.pos);
      let k = 0;
      while (k < edges.length) {
        const first = edges[k];
        let count = 1;
        while (k + count < edges.length && (!first.w.door || count < 2)) {
          const e = edges[k + count];
          if (e.line !== first.line || e.pos !== first.pos + count * CELL || !!e.w.door !== !!first.w.door || e.ext !== first.ext) break;
          count++;
        }
        const n = count * CELL;                      // how long it is, in metres
        // the middle of the run, on the wall line
        const mid = first.pos + n / 2;
        const root = new THREE.Group();
        root.position.set(
          along ? mid : first.w.x + (side === 'E' ? CELL : 0), 0,
          along ? first.w.z + (side === 'S' ? CELL : 0) : mid);
        root.rotation.y = SIDE_ROT[side];
        const body = new THREE.Group();
        root.add(body);
        // mouldings are only drawn on walls that stand up
        const detail = new THREE.Group();
        body.add(detail);
        if (!first.w.door) {
          // where a wall runs on past a corner, or simply stops, it is a touch longer to close the notch
          let lo = 0, hi = 0;
          if (along) {
            const { x, z } = first.w, on = (tx: number, edge: Side) => own.has(tx + ',' + z + ',' + edge);
            if (geo.tileSet.has(tkey(x - CELL, z)) && !on(x, 'W') && !on(x - CELL, side)) lo = WALL_T;
            if (geo.tileSet.has(tkey(x + n, z)) && !on(x + n - CELL, 'E') && !on(x + n, side)) hi = WALL_T;
          }
          const mesh = new THREE.Mesh(wallBox(n + lo + hi, WALL_H, WALL_T), mats);
          mesh.position.set((hi - lo) / 2 * (side === 'S' ? -1 : 1), WALL_H / 2, WALL_T / 2);
          mesh.castShadow = !clear; mesh.receiveShadow = true;
          body.add(mesh);
          if (bars) { const b = new THREE.Mesh(wallBars(bars, n), clear ? FRAME : STEEL); b.castShadow = true; body.add(b); }
          if (!clear) detail.add(new THREE.Mesh(crown(n, dado), rail), new THREE.Mesh(skirting(n), skirtMat));
        } else {
          const door = first.w.door;
          body.scale.x = n;
          for (const sx of [-0.46, 0.46]) {
            const jamb = new THREE.Mesh(wallBox(0.08, WALL_H, WALL_T), mats);
            jamb.position.set(sx, WALL_H / 2, WALL_T / 2); jamb.castShadow = true;
            body.add(jamb);
          }
          const lintel = new THREE.Mesh(wallBox(1, 0.36, WALL_T), mats);
          lintel.position.set(0, WALL_H - 0.18, WALL_T / 2); lintel.castShadow = true;
          body.add(lintel);
          detail.add(new THREE.Mesh(casing(), mat('#8a5f3f')), new THREE.Mesh(crown(1, 0), rail));
          if (door.to === 'outside') {
            const matG = new THREE.Mesh(box(0.8, 0.03, 0.5), mat('#9c3d36'));
            matG.position.set(0, 0.015, 0.4);
            root.add(matG);
          }
        }
        const attach = new THREE.Group();           // world-space: paintings are positioned absolutely
        this.sec.add(root, attach);
        const key = roomId + '|' + side + '|' + first.line + ',' + first.pos;
        const wall: WallObj = {
          key, body, attach, detail, roomId, side, exterior: first.ext, rented: !!rs, cur: prevWall.get(key) ?? 0, target: 0,
        };
        this.walls.push(wall);
        for (let j = 0; j < count; j++) this.wallOfEdge.set(roomId + '|' + edges[k + j].w.x + ',' + edges[k + j].w.z + ',' + side, wall);
        k += count;
      }
    }
  }

  /** where the middle of a wall span is, just proud of the wall face */
  private wallPoint(x: number, z: number, side: Side, span: number, y: number, out = new THREE.Vector3()): THREE.Vector3 {
    const along = side === 'N' || side === 'S';
    const inset = WALL_T + 0.006;
    return out.set(
      along ? x + span / 2 : x + (side === 'E' ? CELL - inset : inset), y,
      along ? z + (side === 'S' ? CELL - inset : inset) : z + span / 2);
  }
  /** hang something on the wall run that owns its first edge */
  private hang(obj: THREE.Object3D, pl: Placement, span: number, y: number, scale: number) {
    const wall = this.wallOfEdge.get(pl.roomId + '|' + pl.x + ',' + pl.z + ',' + pl.side);
    if (!wall || !pl.side) return;
    this.wallPoint(pl.x, pl.z, pl.side, span, y, obj.position);
    obj.rotation.y = SIDE_ROT[pl.side];
    obj.scale.setScalar(scale);
    wall.attach.add(obj);
    this.pickables.push(obj);
  }

  /** the one lamp of a darkened room: a cone of light on the piece, and its pool on the floor */
  private spotlight(pl: Placement, at: THREE.Object3D) {
    const c = new THREE.Vector3(at.position.x, 0, at.position.z);
    if (pl.kind === 'wall') { c.x -= DX[pl.side!] * 0.35; c.z -= DZ[pl.side!] * 0.35; }
    const beam = new THREE.Mesh(BEAM, BEAM_MAT); beam.position.set(c.x, WALL_H / 2 + 0.25, c.z); beam.renderOrder = 6;
    const pool = new THREE.Mesh(BLOB_PLANE, FLOOR_POOL); pool.position.set(c.x, 0.012, c.z); pool.scale.set(3.4, 1, 3.4); pool.renderOrder = 2;
    this.sec.add(pool, beam);
  }
  /** a lamp over a picture and the pool of light it throws, once the room has proper lighting */
  private lightPicture(pl: Placement, obj: THREE.Object3D, lighting: number) {
    const wall = this.wallOfEdge.get(pl.roomId + '|' + pl.x + ',' + pl.z + ',' + pl.side);
    if (!wall || !pl.side || lighting < 1) return;
    const span = pl.span ?? 1, g = new THREE.Group();
    this.wallPoint(pl.x, pl.z, pl.side, span, 0, g.position);
    g.rotation.y = SIDE_ROT[pl.side];
    const pool = new THREE.Mesh(WALL_PLANE, POOL_MAT[Math.min(2, lighting)]);
    pool.scale.set(span + 0.9, 2.3, 1); pool.position.set(0, 1.3, 0.002); pool.renderOrder = 1;
    g.add(pool);
    if (lighting === 1) {
      const rail = new THREE.Mesh(box(Math.min(span, 2) * 0.7, 0.04, 0.04), mat('#2e3138')); rail.position.set(0, WALL_H - 0.1, 0.34);
      g.add(rail);
      for (const k of span > 1 ? [-0.45, 0.45] : [0]) { const can = new THREE.Mesh(box(0.09, 0.13, 0.09), mat('#2e3138')); can.position.set(k, WALL_H - 0.18, 0.33); can.rotation.x = 0.6; g.add(can); }
    } else {
      const top = Math.min(WALL_H - 0.16, 1.4 + sizeOf(obj).y * obj.scale.y / 2 + 0.1), w = Math.min(0.9, span * 0.4);
      const arm = new THREE.Mesh(box(0.03, 0.03, 0.2), BRASS_MAT); arm.position.set(0, top, 0.1);
      const tube = new THREE.Mesh(box(w, 0.05, 0.06), BRASS_MAT); tube.position.set(0, top, 0.21);
      const lamp = new THREE.Mesh(box(w - 0.04, 0.014, 0.045), BULB_MAT); lamp.position.set(0, top - 0.03, 0.21);
      g.add(arm, tube, lamp);
    }
    wall.attach.add(g);
  }

  private dirtKey(section: SectionDef): string {
    const s = S();
    return roomsIn(section.id).map(id => Math.round(s.rooms[id].dirt * 8)).join(',');
  }
  /** scraps on the floor of each room, as many as it is dirty */
  private buildLitter(section: SectionDef) {
    const s = S();
    this.disposeGroup(this.litterG);
    this.builtDirt = this.dirtKey(section);
    let seed = 99;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const at: { x: number; z: number }[] = [];
    for (const id of roomsIn(section.id)) {
      const rs = s.rooms[id];
      if (rs.dirt < 0.08) continue;
      const tiles = roomGeo(id).tiles;
      const n = Math.min(160, Math.floor(roomGeo(id).area * rs.dirt * 0.4));
      for (let i = 0; i < n; i++) {
        const t = tiles[Math.floor(rand() * tiles.length)];
        at.push({ x: t.x + 0.08 + rand() * 0.34, z: t.z + 0.08 + rand() * 0.34 });
      }
    }
    if (!at.length) return;
    const mesh = new THREE.InstancedMesh(box(0.13, 0.012, 0.09), new THREE.MeshLambertMaterial({ color: 0xffffff }), at.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    const col = new THREE.Color();
    const colours = ['#e8e2d0', '#cfc7b0', '#b9a98a', '#d9b98a', '#9aa7b0'];
    at.forEach((p, i) => {
      q.setFromAxisAngle(up, rand() * Math.PI);
      m4.compose(new THREE.Vector3(p.x, 0.008, p.z), q, one);
      mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, col.set(colours[Math.floor(rand() * colours.length)]));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.litterG.add(mesh);
  }

  private fitShadow(section: SectionDef) {
    const bd = sectionBounds(section);
    const r = Math.max(bd.maxX - bd.minX, bd.maxZ - bd.minZ) * 0.75 + 5;
    const c = this.sun.shadow.camera;
    c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.near = 1; c.far = 160;
    c.updateProjectionMatrix();
    // coarser shadow texels on a big building need more slack, or wall tops come out speckled
    this.sun.shadow.normalBias = 0.03 + r * 0.0022;
    this.sun.target.position.set((bd.minX + bd.maxX) / 2, 0, (bd.minZ + bd.maxZ) / 2);
  }

  /* ---------------- walls up / down ---------------- */
  private backSides(): Set<Side> {
    const a = Math.PI / 4 + this.rotIndex * Math.PI / 2;
    const cx = Math.sin(a), cz = Math.cos(a);
    const out = new Set<Side>();
    for (const side of ['N', 'E', 'S', 'W'] as Side[]) {
      if (SIDE_NX[side] * cx + SIDE_NZ[side] * cz > 0.01) out.add(side);
    }
    return out;
  }
  private updateWallTargets() {
    const back = this.backSides();
    for (const w of this.walls) {
      w.target = !ui.build && w.rented && back.has(w.side) && (w.exterior || w.roomId === ui.focusRoom) ? 1 : 0;
    }
  }
  private applyWall(w: WallObj) {
    const e = w.cur * w.cur * (3 - 2 * w.cur);
    w.body.scale.y = STUB + (1 - STUB) * e;
    w.attach.visible = w.cur > 0.8;
    w.detail.visible = w.cur > 0.12;
  }

  /* ---------------- the thing in hand ---------------- */
  private hand = new Hand({
    section: () => building().sections.find(x => x.id === ui.sectionId),
    wallPoint: (...a) => this.wallPoint(...a),
    wallUp: (roomId, x, z, side) => this.wallOfEdge.get(roomId + '|' + x + ',' + z + ',' + side)?.target === 1,
    wallHit: ray => {
      const up = this.walls.filter(w => w.target === 1), hit = ray.intersectObjects(up.map(w => w.body), true)[0];
      if (!hit) return null;
      const w = up.find(q => { let o: THREE.Object3D | null = hit.object; while (o && o !== q.body) o = o.parent; return !!o; });
      return w ? { roomId: w.roomId, side: w.side, at: hit.point } : null;
    },
    screen: v => {
      const r = this.canvas.getBoundingClientRect(), p = v.clone().project(this.camera);
      return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height };
    },
    sideRot: SIDE_ROT,
    scaleFor: (o, artId, span, salon) => { if (placementKind(art(artId)) === 'wall') o.scale.setScalar(rowScale(o, span, salon)); else o.scale.setScalar(objectScale(o, 'pedestal')); },
    standing: uid => this.selIndex.get('d' + uid),
    hung: id => this.selIndex.get('a' + id),
  });
  /** the cords between the pictures, in the practice room */
  private chain = new Chain({
    at: (i, y) => { const p = placeAt(i); return this.wallPoint(p.x, p.z, p.side!, p.span!, y); },
    out: i => { const { side } = placeAt(i); return new THREE.Vector3(-DX[side!], 0, -DZ[side!]); },
    turn: i => SIDE_ROT[placeAt(i).side!],
    standing: id => this.selIndex.get('a' + id),
    pixel: () => this.zoom / Math.max(1, this.canvas.clientHeight),
    still,
  });
  /** the cords in a real gallery */
  private cords = new Cords({
    at: pl => {
      if (pl.kind === 'wall') {
        const out = new THREE.Vector3(-DX[pl.side!], 0, -DZ[pl.side!]);
        return { p: this.wallPoint(pl.x, pl.z, pl.side!, pl.span ?? 1, !salonIn(pl.roomId) ? 0.62 : pl.row ? 1.34 : 0.4).addScaledVector(out, 0.07), out };
      }
      const p = this.hand.posed({ type: 'slot', roomId: pl.roomId, uid: pl.uid!, slot: pl.slot ?? 0 }, new THREE.Object3D()).position;
      return { p: p.setY(p.y + 0.05), out: null };
    },
    top: (id, pl) => {
      if (pl.kind === 'wall') return this.wallPoint(pl.x, pl.z, pl.side!, pl.span ?? 1, 2.46).add(new THREE.Vector3(-DX[pl.side!] * 0.2, 0, -DZ[pl.side!] * 0.2));
      const p = this.hand.posed({ type: 'slot', roomId: pl.roomId, uid: pl.uid!, slot: pl.slot ?? 0 }, new THREE.Object3D()).position, o = this.selIndex.get('a' + id);
      return p.setY(o ? new THREE.Box3().setFromObject(o).max.y + 0.35 : p.y + 1.3);
    },
    seen: pl => pl.kind !== 'wall' || this.wallOfEdge.get(pl.roomId + '|' + pl.x + ',' + pl.z + ',' + pl.side)?.target === 1,
    pixel: () => this.zoom / Math.max(1, this.canvas.clientHeight),
    still,
  });
  /** the hung picture nearest to a tap in the practice room */
  private hungUnder(e: PointerEvent): string | null {
    const r = this.canvas.getBoundingClientRect();
    let best: string | null = null, near = 58;
    shownRow().forEach((id, i) => {
      if (!id) return;
      const p = placeAt(i), v = this.wallPoint(p.x, p.z, p.side!, p.span!, 1.4).project(this.camera);
      const d = Math.hypot(r.left + (v.x + 1) / 2 * r.width - e.clientX, r.top + (1 - v.y) / 2 * r.height - e.clientY);
      if (d < near) { near = d; best = id; }
    });
    return best;
  }
  /** one place is counted: its picture jumps and says what it brought in */
  count(place: number, worth: number) {
    const id = shownRow()[place], o = id && this.selIndex.get('a' + id), at = placeAt(place);
    if (!o) return;
    const v = this.wallPoint(at.x, at.z, at.side!, at.span!, 1.4);
    this.pop(String(worth), v.x - DX[at.side!] * 0.3, v.z - DZ[at.side!] * 0.3, '#fff3c4', 1.9);
    if (!still()) this.drops.push({ o, t: 0.1, scale: o.scale.clone(), y: o.position.y, wall: true, dust: 0 });
  }

  private refreshHeld() {
    this.disposeGroup(this.markers);
    const pl = ui.placing;
    this.hand.take(pl);
    if (pl?.what !== 'staff') return;
    // sending someone somewhere: every room you rent is a place to put them down
    const m = new THREE.MeshBasicMaterial({ color: 0x4aa3ff, transparent: true, opacity: 0.5, depthWrite: false });
    this.markerMat?.dispose();
    this.markerMat = m;
    for (const id of roomsIn(ui.sectionId)) {
      const g = roomGeo(id);
      const mesh = new THREE.Mesh(box(1.5, 0.03, 1.5), m);
      mesh.position.set(g.cx, 0.04, g.cz);
      mesh.userData.room = id;
      this.markers.add(mesh);
    }
  }
  /** turn what is held a quarter turn */
  turnHeld() { const pl = this.hand.turned(); if (pl) { setUi({ placing: pl }); fx.sound?.('tick'); } }

  /** a needed thing has just gone in: hold the next one, or say that the room is open */
  private nextNeed(roomId: string) {
    const q = stats().rooms[roomId], next = DECOR_BY_ID[q.missing.find(m => m.decor)?.decor ?? ''];
    if (q.works) { setUi({ placing: null }); toast('good', `The ${roomName(roomId)} is open!`); fx.sound?.('good'); }
    else if (next && S().money >= next.cost) setUi({ placing: { what: 'decor-new', kind: next.kind, decorId: next.id, rot: 0, back: true } });
    else setUi({ placing: null });
  }

  private refreshSelection() {
    if (this.selBox) { this.scene.remove(this.selBox); this.selBox.dispose(); this.selBox = null; }
    if (this.ring) { this.ring.parent?.remove(this.ring); this.ring = null; }
    const sel = ui.selected;
    if (!sel) return;
    if (sel.type === 'staff') {
      const a = this.agents.find(x => x.staffId === sel.id);
      if (!a) return;
      this.ring = new THREE.Mesh(RING_GEO, RING_MAT);
      this.ring.rotation.x = -Math.PI / 2; this.ring.position.y = 0.03; this.ring.renderOrder = 9;
      a.group.add(this.ring);
      return;
    }
    const obj = this.selIndex.get(sel.type === 'art' ? 'a' + sel.artId : 'd' + sel.uid);
    if (!obj) return;
    this.scene.updateMatrixWorld(true);
    const b3 = new THREE.Box3().setFromObject(obj).expandByScalar(0.04);
    this.selBox = new THREE.Box3Helper(b3, 0xffc233);
    (this.selBox.material as THREE.LineBasicMaterial).depthTest = false;
    this.selBox.renderOrder = 9;
    this.scene.add(this.selBox);
  }

  /* ---------------- animation ---------------- */
  private animate(dt: number) {
    for (const w of this.walls) {
      if (w.cur !== w.target) {
        w.cur += Math.sign(w.target - w.cur) * Math.min(Math.abs(w.target - w.cur), dt * 4);
        this.applyWall(w);
        this.shadowDirty = true;
      }
    }
    this.markerPulse += dt;
    if (this.markers.children.length) {
      const m = (this.markers.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
      m.opacity = 0.42 + Math.sin(this.markerPulse * 5) * 0.16;
    }
    this.hand.step(dt);
    this.chain.step(dt); this.cords.step(dt);
    // sunlight drifts through the day: pale at opening, golden towards closing time
    const s = S();
    const t = s.clock;
    const morning = Math.max(0, 1 - t / 0.16), evening = THREE.MathUtils.smoothstep(t, 0.68, 1);
    this.sun.color.setRGB(1, 0.93 - evening * 0.22 - morning * 0.04, 0.8 - evening * 0.36 + morning * 0.06);
    this.sun.intensity = DAY.sun - evening * 0.95 - morning * 0.5;
    this.hemi.color.setRGB(1 - evening * 0.12, 0.98 - evening * 0.13, 0.96 + evening * 0.04);
    this.hemi.intensity = DAY.sky - evening * 0.14 - morning * 0.05;
    this.around?.setDusk(evening);
    POOL_MAT[1].opacity = 0.32 + evening * 0.22; POOL_MAT[2].opacity = 0.52 + evening * 0.3;
    SUN_MAT.opacity = 0.28 * (1 - evening * 0.75);
    this.time += dt;
    this.shakeT = Math.max(0, this.shakeT - dt);
    if (this.around && !still()) stepSurroundings(this.around, fx.hold ? 0 : dt, this.time);
    if (!still()) this.stepLife(dt);
    this.stepDrops(dt);
    this.bits.step(dt);

    const scale = practice() ? 1.6 : fx.hold || s.gameOver ? 0 : s.speed === 0 ? 0 : Math.min(2.2, 0.8 + s.speed * 0.35);
    this.staffSyncIn -= dt;
    if (this.staffSyncIn <= 0) { this.staffSyncIn = 0.4; this.syncStaff(); }
    if (this.ring) this.ring.scale.setScalar(1 + Math.sin(this.markerPulse * 5) * 0.08);
    this.stepAgents(dt * scale);
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i];
      p.life -= dt; p.age += dt;
      // springs up past its full size, settles, then drifts off
      const g = still() ? 1 : p.age < 0.16 ? 1.25 * (p.age / 0.16) : 1 + 0.25 * Math.max(0, 1 - (p.age - 0.16) / 0.14);
      p.sprite.scale.set(p.w * g, p.h * g, 1);
      p.sprite.position.y += dt * (p.age < 0.3 ? 1.5 : 0.55);
      p.sprite.material.opacity = Math.min(1, p.life * 2.4);
      if (p.life <= 0) {
        this.popsG.remove(p.sprite);
        p.sprite.material.map?.dispose(); p.sprite.material.dispose();
        this.pops.splice(i, 1);
      }
    }
  }

  private pop(text: string, x: number, z: number, color = '#ffe27a', y = 1.5, bubble = false) {
    if (this.pops.length > 14) return;
    if (text[0] === '+') { fx.sound?.('coin'); this.bits.burst('gold', x, y * 0.6, z, 4, 0.15); }
    const w = bubble ? 1.15 : 1.35;
    const sp = textSprite([text], bubble ? { fg: '#2c2a33', bg: '#fffdf8', scale: w } : { fg: color, scale: w });
    sp.position.set(x, y, z);
    this.popsG.add(sp);
    this.pops.push({ sprite: sp, life: bubble ? 1.9 : 1.35, age: 0, w, h: w / 2 });
  }

  /** plants stir, fountains play, masterpieces catch the light */
  private stepLife(dt: number) {
    for (const c of this.cranes) { c.rotation.y = 0.5 + Math.sin(this.time * 0.35) * 0.9; this.shadowDirty = true; }
    for (const p of this.leafy) p.o.rotation.z = Math.sin(this.time * 1.3 + p.phase) * 0.022;
    this.glintIn -= dt;
    if (this.glintIn > 0) return;
    this.glintIn = 0.16;
    const v = _probeV;
    for (const f of this.fountains) this.bits.burst('drop', f.position.x, 1.1, f.position.z, 2, 0.06);
    for (const m of this.sparkly) {
      if (Math.random() > 0.05 * m.n || !shown(m.o)) continue;
      _box.setFromObject(m.o);
      v.set(THREE.MathUtils.lerp(_box.min.x, _box.max.x, Math.random()), THREE.MathUtils.lerp(_box.min.y, _box.max.y, 0.3 + Math.random() * 0.7), THREE.MathUtils.lerp(_box.min.z, _box.max.z, Math.random()));
      this.bits.burst('glint', v.x, v.y, v.z, 2, 0.12);
    }
  }
  /** things just put down fall the last half metre, squash and settle */
  private stepDrops(dt: number) {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      const before = d.t;
      d.t += dt;
      this.shadowDirty = true;
      const fall = 0.17, end = 0.55;
      if (d.wall) {
        const k = Math.min(1, d.t / 0.32), e = 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2);
        d.o.scale.copy(d.scale).multiplyScalar(Math.max(0.01, e));
        if (k < 1) continue;
      } else if (d.t < fall) {
        const k = d.t / fall;
        d.o.position.y = d.y + 0.75 * (1 - k * k);
        d.o.scale.set(d.scale.x * 0.94, d.scale.y * 1.1, d.scale.z * 0.94);
        continue;
      } else if (d.t < end) {
        if (before < fall) {
          const w = d.o.getWorldPosition(_probeV);
          this.bits.burst('dust', w.x, Math.max(0.05, w.y), w.z, d.dust, 0.2 + d.dust * 0.03);
        }
        const k = (d.t - fall) / (end - fall), q = Math.exp(-4.5 * k) * Math.cos(k * 11) * 0.2;
        d.o.position.y = d.y;
        d.o.scale.set(d.scale.x * (1 + q * 0.6), d.scale.y * (1 - q), d.scale.z * (1 + q * 0.6));
        continue;
      }
      d.o.scale.copy(d.scale); d.o.position.y = d.y;
      if (d.wall) { const w = d.o.getWorldPosition(_probeV); this.bits.burst('spark', w.x, w.y + 0.3, w.z, 8, 0.4); }
      this.drops.splice(i, 1);
    }
  }
  /** a room gets something to celebrate: confetti thrown up from its middle */
  celebrate(n = 40) {
    if (still() || !this.camRoom) return;
    const g = roomGeo(this.camRoom);
    this.bits.burst('confetti', g.cx, 0.8, g.cz, n, 1.4);
  }
  /** a small jolt for bad news */
  jolt() { if (!still()) this.shakeT = 0.45; }

  /* ---------------- visitors ---------------- */
  private clearAgents() {
    for (const a of this.agents) this.agentsG.remove(a.group);
    this.agents = [];
  }

  /** the floor people can walk on in this section, cell by cell; worked out again only when the museum changes */
  private graph: { v: number; id: string; g: ReturnType<MuseumView['makeGraph']> } | null = null;
  private walkGraph() {
    const v = getLayoutVersion();
    if (this.graph?.v !== v || this.graph.id !== ui.sectionId) this.graph = { v, id: ui.sectionId, g: this.makeGraph() };
    return this.graph.g;
  }
  private makeGraph() {
    const s = S();
    const section = building().sections.find(x => x.id === ui.sectionId)!;
    const tiles = new Map<string, { x: number; z: number; room: string }>();
    for (const id of roomsIn(section.id)) {
      const geo = roomGeo(id), occ = occupancy(id);
      for (const t of geo.tiles) {
        const k = tkey(t.x, t.z);
        if (!occ.floor.has(k)) tiles.set(k, { x: t.x, z: t.z, room: id });
      }
    }
    const front = sectionEntry(section)?.cells[0], hall = front ? roomAt(section, front.x, front.z) : null;
    /** visitors stay out of the staff's rooms (unless that is where the front door is) */
    const open = (room: string) => { const p = s.rooms[room]?.purpose; return room === hall || !p || !PURPOSES[p].staffOnly; };
    const links = new Map<string, string[]>();
    for (const [k, t] of tiles) {
      const out: string[] = [];
      for (const side of SIDES) {
        const nk = tkey(t.x + SX[side], t.z + SZ[side]);
        if (tiles.has(nk) && passable(edgeKind(s, section, t.x, t.z, side))) out.push(nk);
      }
      links.set(k, out);
    }
    const next = (k: string) => links.get(k) ?? [];
    return { tiles, section, open, next, visit: (k: string) => next(k).filter(n => open(tiles.get(n)!.room)) };
  }
  private bfs(next: (k: string) => string[], from: string, to: string): string[] | null {
    if (from === to) return [];
    const prev = new Map<string, string>([[from, '']]);
    const q = [from];
    for (let i = 0; i < q.length; i++) {
      const k = q[i];
      for (const n of next(k)) {
        if (prev.has(n)) continue;
        prev.set(n, k);
        if (n === to) {
          const path = [n];
          let c = k;
          while (c !== from) { path.push(c); c = prev.get(c)!; }
          return path.reverse();
        }
        q.push(n);
      }
    }
    return null;
  }
  /** people cut corners: leave out the steps of a route that can be walked straight past */
  private straighten(route: string[], from: string, next: (k: string) => string[]): string[] {
    const xy = (k: string) => k.split(',').map(Number);
    /** can you walk in a line from one cell to another without leaving open floor? */
    const clear = (a: string, b: string) => {
      const [ax, az] = xy(a), [bx, bz] = xy(b), n = Math.ceil(Math.hypot(bx - ax, bz - az) / (CELL * 0.4));
      let at = a;
      for (let i = 1; i <= n; i++) {
        const x = cellOf(ax + (bx - ax) * i / n + H), z = cellOf(az + (bz - az) * i / n + H), k = tkey(x, z);
        if (k === at) continue;
        const [cx, cz] = xy(at);
        // across a corner, both ways round have to be open
        const ok = cx !== x && cz !== z ? [tkey(cx, z), tkey(x, cz)].every(m => next(at).includes(m) && next(m).includes(k)) : next(at).includes(k);
        if (!ok) return false;
        at = k;
      }
      return true;
    };
    const out: string[] = [];
    let at = from, i = 0;
    while (i < route.length) {
      let j = Math.min(route.length - 1, i + 14);
      while (j > i && !clear(at, route[j])) j--;
      out.push(route[j]); at = route[j]; i = j + 1;
    }
    return out;
  }

  private spawnAgent() {
    const s = S();
    const g = this.walkGraph();
    const entry = sectionEntry(g.section);
    if (!entry || !s.leased.includes(entry.lot.id)) return;
    const { door, cells } = entry;
    const startTile = tkey(cells[0].x, cells[0].z);
    if (!g.tiles.has(startTile)) return;
    // things worth looking at in this section
    const inSection = new Set(roomsIn(g.section.id).filter(g.open));
    // people drift to whatever draws them most
    const pulls = new Map([...inSection].map(id => [id, judgeRoom(s, id).each]));
    const drill = practice(), worth = drill && judge(shownRow()).each;
    const spots: { tile: string; face: number; wall?: boolean; draw?: number }[] = [];
    const standsSeen = new Set<number>();
    for (const p of s.pieces) {
      const pl = p.placement;
      if (!pl || !inSection.has(pl.roomId) || !isHome(p, s.day)) continue;
      if (pl.kind === 'wall') {
        // stand in front of the middle of the picture
        const along = pl.side === 'N' || pl.side === 'S', half = cellOf((pl.span ?? 1) / 2);
        // a step back from the wall, to take it in
        const x = pl.x + (along ? half : 0), z = pl.z + (along ? 0 : half), back = tkey(x - SX[pl.side!], z - SZ[pl.side!]);
        const k = g.tiles.get(back)?.room === pl.roomId ? back : tkey(x, z);
        if (g.tiles.has(k)) spots.push({ tile: k, face: Math.atan2(DX[pl.side!], DZ[pl.side!]), wall: true, draw: worth ? worth[shownRow().indexOf(p.artId)] ** 2 : pulls.get(pl.roomId)?.[p.artId] ?? 1 });
      } else if (pl.kind === 'slot' && !standsSeen.has(pl.uid!)) {
        standsSeen.add(pl.uid!);
        const d = s.decor.find(x => x.uid === pl.uid);
        const def = d && DECOR_BY_ID[d.decorId];
        if (!d || !def) continue;
        spots.push(...this.around1(d.placement, def, g.tiles).map((q, _, l) => ({ ...q, draw: (pulls.get(pl.roomId)?.[p.artId] ?? 1) / l.length })));
      }
    }
    const plan: Agent['plan'] = [];
    const want = spots.length ? 2 + Math.floor(Math.random() * 3) : 2;
    for (let i = 0; i < want; i++) {
      if (spots.length) {
        let r = Math.random() * spots.reduce((n, q) => n + (q.draw ?? 1), 0);
        const sp = spots.find(q => (r -= q.draw ?? 1) <= 0) ?? spots[0];
        plan.push({ ...sp, wait: 1.6 + Math.random() * 2.4 });
      } else {
        const keys = [...g.tiles].filter(([, q]) => g.open(q.room)).map(([k]) => k);
        plan.push({ tile: keys[Math.floor(Math.random() * keys.length)], face: Math.random() * 6, wait: 1 });
      }
    }
    // and something from the other rooms: a wash, a cake, a go on the slide
    const extras = s.decor.filter(d => USES.has(d.decorId) && inSection.has(d.placement.roomId) && (s.rooms[d.placement.roomId].purpose !== 'exhibit'));
    if (extras.length && Math.random() < 0.6) {
      const d = extras[Math.floor(Math.random() * extras.length)], pl = d.placement;
      const at = pl.kind === 'wall' ? (g.tiles.has(tkey(pl.x, pl.z)) ? [{ tile: tkey(pl.x, pl.z), face: Math.atan2(DX[pl.side!], DZ[pl.side!]) }] : []) : this.around1(pl, DECOR_BY_ID[d.decorId], g.tiles);
      if (at.length) plan.splice(1 + Math.floor(Math.random() * plan.length), 0, { ...at[Math.floor(Math.random() * at.length)], wait: 2 + Math.random() * 3, use: true });
    }
    // a sit down half way round
    if (Math.random() < 0.45) {
      const seat = this.freeSeat(inSection, g.tiles);
      if (seat) plan.splice(Math.floor(plan.length / 2), 0, seat);
    }
    // the donation box on the way out
    const boxD = s.decor.find(d => DECOR_BY_ID[d.decorId]?.perk === 'donations' && inSection.has(d.placement.roomId));
    if (boxD && stats().donationPer > 0 && Math.random() < 0.6) {
      for (const side of ['S', 'E', 'N', 'W'] as Side[]) {
        const k = tkey(boxD.placement.x + SX[side], boxD.placement.z + SZ[side]);
        if (g.tiles.has(k)) {
          plan.push({ tile: k, face: Math.atan2(DX[OPP[side]], DZ[OPP[side]]), wait: 0.8, coin: true });
          break;
        }
      }
    }
    const v = buildVisitor(Math.floor(Math.random() * 1e9));
    // they come up the path from the street
    const far = 6.2, sway = (Math.random() - 0.5) * 0.8;
    const ox = door.x + 0.5 + DX[door.side] * far + DZ[door.side] * sway, oz = door.z + 0.5 + DZ[door.side] * far + DX[door.side] * sway;
    v.group.position.set(ox, -0.36, oz);
    v.group.traverse((o: THREE.Object3D) => { o.castShadow = false; });
    const blob = new THREE.Mesh(BLOB_GEO, BLOB_MAT);
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.012;
    v.group.add(blob);
    this.agentsG.add(v.group);
    const a: Agent = {
      ...v, path: [new THREE.Vector3(door.x + 0.5, 0, door.z + 0.5)], plan, wait: 0, face: Math.atan2(-DX[door.side], -DZ[door.side]),
      leaving: false, phase: Math.random() * 6, arriveFace: null, arriveEmote: null,
      owes: drill ? 0 : s.ticket, t: Math.random() * 9, size: v.group.scale.x,
    };
    v.group.rotation.y = a.face;
    this.agents.push(a);
  }

  /** the free tiles round a thing on the floor, each looking at its middle */
  private around1(pl: Placement, def: DecorDef, tiles: Map<string, { x: number; z: number; room: string }>): { tile: string; face: number }[] {
    const [w, dd] = dims(def, pl.rot), c = footCenter(def, pl), ring: string[] = [];
    for (let i = 0; i < w; i += CELL) ring.push(tkey(pl.x + i, pl.z - CELL), tkey(pl.x + i, pl.z + dd));
    for (let j = 0; j < dd; j += CELL) ring.push(tkey(pl.x - CELL, pl.z + j), tkey(pl.x + w, pl.z + j));
    return ring.flatMap(k => { const t = tiles.get(k); return t && t.room === pl.roomId ? [{ tile: k, face: Math.atan2(c.x - (t.x + H), c.z - (t.z + H)) }] : []; });
  }
  /** an empty place on a bench or a chair, and the tile to reach it from */
  private freeSeat(inSection: Set<string>, tiles: Map<string, { x: number; z: number; room: string }>): Agent['plan'][number] | null {
    const taken = new Set(this.agents.flatMap(a => [a.seat?.key, ...a.plan.map(p => p.seat?.key)]).filter(Boolean));
    const out: Agent['plan'] = [];
    for (const d of S().decor) {
      const seat = SEATS[d.decorId];
      if (!seat || d.decorId === 'staff_table' || !inSection.has(d.placement.roomId)) continue;
      const def = DECOR_BY_ID[d.decorId], c = footCenter(def, d.placement), rot = (d.placement.rot ?? 0) * Math.PI / 2, cs = Math.cos(rot), sn = Math.sin(rot);
      seat.at.forEach(([lx, lz, turn], i) => {
        const key = d.uid + ':' + (d.decorId === 'bench' ? lx : i);
        if (taken.has(key)) return;
        const x = c.x + cs * lx + sn * lz, z = c.z - sn * lx + cs * lz, face = rot + turn;
        const ways = [face, face + Math.PI, face + Math.PI / 2, face - Math.PI / 2];
        // people get up from a bench forwards; from a chair, whichever way is free
        const tile = (seat.stay ? ways : ways.slice(0, 1)).map(q => tkey(cellOf(x + Math.sin(q) * 0.62), cellOf(z + Math.cos(q) * 0.62)))
          .find(k => tiles.get(k)?.room === d.placement.roomId);
        if (tile) out.push({ tile, face, wait: (seat.stay ?? 5) + Math.random() * 6, seat: { x: x + (seat.stay ? 0 : Math.sin(face) * 0.06), y: seat.y, z: z + (seat.stay ? 0 : Math.cos(face) * 0.06), face, key } });
      });
    }
    return out.length ? out[Math.floor(Math.random() * out.length)] : null;
  }

  /** the rooms of this section where someone is to be found today */
  private staffRooms(m: Staffer, inSection: Set<string>): string[] {
    const s = S();
    if (m.at && inSection.has(m.at)) return [m.at];
    const desk = this.deskOf(m);
    if (desk && !(m.role === 'curator' && m.rooms.length)) return inSection.has(desk.placement.roomId) ? [desk.placement.roomId] : [];
    return beat(s, m, rentedIds(s)).filter(id => inSection.has(id));
  }
  /** the workplace someone sits at, if their job has one and it has been built */
  private deskOf(m: Staffer) {
    const s = S(), def = ROLES[m.role];
    if (!def.desk) return null;
    const i = working(s, m.role).indexOf(m);
    if (i < 0) return null;
    return s.decor.filter(d => d.decorId === def.desk)[Math.floor(i / (def.perDesk ?? 1))] ?? null;
  }
  /** one walker for each member of staff who works on this floor */
  private syncStaff() {
    const s = S();
    const section = building().sections.find(x => x.id === ui.sectionId);
    if (!section) return;
    const inSection = new Set(roomsIn(section.id));
    const want = new Map<number, Staffer>();
    for (const m of s.staffers) if (want.size < 16 && this.staffRooms(m, inSection).length) want.set(m.id, m);
    let changed = false;
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      if (a.staffId == null || want.has(a.staffId) || this.carry?.agent === a) continue;
      this.agentsG.remove(a.group);
      this.agents.splice(i, 1);
      changed = true;
    }
    const missing = [...want.values()].filter(m => !this.agents.some(a => a.staffId === m.id));
    if (missing.length) {
      const g = this.walkGraph();
      for (const m of missing) {
        const rooms = new Set(this.staffRooms(m, inSection));
        const tiles = [...g.tiles.values()].filter(t => rooms.has(t.room));
        if (!tiles.length) continue;
        const t = tiles[Math.floor(Math.random() * tiles.length)];
        const v = buildStaff(m.role, m.id);
        v.group.position.set(t.x + H, 0, t.z + H);
        v.group.traverse((o: THREE.Object3D) => { o.castShadow = false; });
        const blob = new THREE.Mesh(BLOB_GEO, BLOB_MAT);
        blob.rotation.x = -Math.PI / 2; blob.position.y = 0.012;
        const grab = new THREE.Mesh(GRAB_GEO, GRAB_MAT);
        grab.position.y = 0.48; grab.userData.staffId = m.id;
        v.group.add(blob, grab);
        this.agentsG.add(v.group);
        this.agents.push({ ...v, path: [], plan: [], wait: Math.random() * 2, face: 0, leaving: false, phase: 0, arriveFace: null, arriveEmote: null, staffId: m.id, role: m.role, t: Math.random() * 9, size: v.group.scale.x });
        changed = true;
      }
    }
    if (changed) this.selDirty = true;
  }
  /** where a member of staff heads next: round their rooms, or back to their desk */
  private staffStep(a: Agent, graph: ReturnType<MuseumView['walkGraph']>): Agent['plan'][number] | null {
    const s = S();
    const m = s.staffers.find(x => x.id === a.staffId);
    if (!m) return null;
    const inSection = new Set(roomsIn(graph.section.id));
    const rooms = new Set(this.staffRooms(m, inSection));
    const desk = this.deskOf(m);
    if (desk && !m.at && rooms.has(desk.placement.roomId) && Math.random() < 0.8) {
      const def = DECOR_BY_ID[desk.decorId], pl = desk.placement;
      const free = this.around1(pl, def, graph.tiles);
      if (free.length) return { ...free[Math.floor(Math.random() * free.length)], wait: 4 + Math.random() * 6 };
    }
    // now and then, a break in the staff room
    const mess = !m.at && Math.random() < 0.12 ? s.decor.filter(d => d.decorId === 'staff_table' && inSection.has(d.placement.roomId))[0] : undefined;
    if (mess) {
      const free = this.around1(mess.placement, DECOR_BY_ID.staff_table, graph.tiles);
      if (free.length) return { ...free[Math.floor(Math.random() * free.length)], wait: 4 + Math.random() * 4 };
    }
    const tiles = [...graph.tiles.entries()].filter(([, t]) => rooms.has(t.room));
    if (!tiles.length) return null;
    const [k] = tiles[Math.floor(Math.random() * tiles.length)];
    return { tile: k, face: Math.random() * 6, wait: (m.role === 'guard' ? 2 : 1) + Math.random() * 3 };
  }

  private stepAgents(dt: number) {
    if (dt <= 0) return;
    const st = stats();
    const drill = practice(), shut = drill?.stage === 'hang', want = drill ? (shut ? 0 : 12) : st.visitors <= 0 ? 0 : Math.min(26, Math.round(0.6 + Math.sqrt(st.visitors) * 0.5));
    this.spawnIn -= dt;
    if (this.spawnIn <= 0 && this.agents.filter(a => a.staffId == null).length < want) {
      this.spawnAgent();
      this.spawnIn = 13 / Math.max(1, want) * (0.6 + Math.random() * 0.8);
    }
    let graph: ReturnType<MuseumView['walkGraph']> | null = null;
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      const pos = a.group.position;
      if (this.carry?.agent === a) continue;
      if (shut) { a.plan.length = 0; a.wait = Math.min(a.wait, 0.3); }      // closing for a re-hang: everyone out
      a.t += dt;
      if (a.path.length) {
        const wp = a.path[0];
        const dx = wp.x - pos.x, dz = wp.z - pos.z;
        const dist = Math.hypot(dx, dz);
        const stepLen = 1.5 * dt;
        if (dist <= stepLen) {
          pos.x = wp.x; pos.z = wp.z; a.path.shift();
          // the ticket is paid on the doorstep
          if (a.owes) { this.pop('+' + fmt(a.owes), pos.x, pos.z); a.owes = 0; }
        }
        else { pos.x += dx / dist * stepLen; pos.z += dz / dist * stepLen; a.face = Math.atan2(dx, dz); }
        a.phase += dt * 10;
      } else if (a.wait > 0) {
        a.wait -= dt;
        if (a.seat) {
          const k = Math.min(1, dt * 6);
          pos.x += (a.seat.x - pos.x) * k; pos.z += (a.seat.z - pos.z) * k; a.face = a.seat.face;
        }
        if (a.wait <= 0) {
          a.pose = null;
          if (a.seat && a.from) { a.seat = null; a.path.push(a.from); a.from = undefined; }
        }
      } else if (a.leaving) {
        // off down the street
        const k = a.group.scale.x - dt * 2 * a.size;
        if (k > 0.05) { a.group.scale.setScalar(k); this.moveLimbs(a, dt, false); continue; }
        this.agentsG.remove(a.group);
        this.agents.splice(i, 1);
        continue;
      } else {
        graph ??= this.walkGraph();
        const here = tkey(cellOf(pos.x), cellOf(pos.z));
        if (a.staffId != null && !a.plan.length) {
          // staff never leave: they do their rounds
          const next = this.staffStep(a, graph);
          if (next) a.plan.push(next);
          else { a.wait = 2; continue; }
        }
        const step = a.plan.shift();
        const entry = sectionEntry(graph.section);
        const goal = step ? step.tile : entry ? tkey(entry.cells[0].x, entry.cells[0].z) : here;
        const go = a.staffId != null ? graph.next : graph.visit;
        const way = graph.tiles.has(here) ? this.bfs(go, here, goal) : null, route = way && this.straighten(way, here, go);
        if (route) {
          for (const k of route) {
            const t = graph.tiles.get(k)!;
            a.path.push(new THREE.Vector3(t.x + H + (Math.random() - 0.5) * 0.14, 0, t.z + H + (Math.random() - 0.5) * 0.14));
          }
        }
        if (step) {
          if (route) {
            a.wait = step.wait;
            a.arriveFace = step.face;
            const looking = a.staffId == null && !step.coin && !step.seat && !step.use;
            a.arriveEmote = looking && Math.random() < 0.42 ? SAYS[Math.floor(Math.random() * SAYS.length)] : null;
            a.pose = looking ? ([null, null, 'photo', 'point', 'chin', 'chin'] as const)[Math.floor(Math.random() * 6)] : null;
            if (step.seat) { a.seat = step.seat; a.arriveFace = null; const st = graph.tiles.get(step.tile)!; a.from = new THREE.Vector3(st.x + H, 0, st.z + H); }
            if (step.coin) {
              const t = graph.tiles.get(step.tile)!;
              const amount = Math.max(1, Math.round(st.donationPer * (1 + Math.random() * 3)));
              this.pop('+' + fmt(amount), t.x + H, t.z + H, '#9af0a8');
            }
          }
        } else {
          a.leaving = true;
          if (entry) {
            const d = entry.door;
            const turn = Math.random() < 0.5 ? 2.4 : -2.4;
            a.out = true;
            a.path.push(new THREE.Vector3(d.x + 0.5 + DX[d.side] * 5.6, 0, d.z + 0.5 + DZ[d.side] * 5.6),
              new THREE.Vector3(d.x + 0.5 + DX[d.side] * 6.3 + DZ[d.side] * turn, 0, d.z + 0.5 + DZ[d.side] * 6.3 + DX[d.side] * turn));
          }
          if (!route && !entry) a.path.length = 0;
        }
      }
      // arrived at a viewing spot: turn to face the piece
      if (!a.path.length && a.arriveFace !== null) {
        a.face = a.arriveFace; a.arriveFace = null;
        if (a.arriveEmote) {
          this.pop(a.arriveEmote, pos.x, pos.z, a.arriveEmote === '\u2665' ? '#ff8fb0' : '#ffd866', 0.95, a.arriveEmote.length > 1);
          a.arriveEmote = null;
        }
      }
      let d = a.face - a.group.rotation.y;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      a.group.rotation.y += d * Math.min(1, dt * 10);
      this.moveLimbs(a, dt, a.path.length > 0);
    }
  }
  /** arms, legs, head and height: everything about a person but where they are */
  private moveLimbs(a: Agent, dt: number, walking: boolean) {
    const k = Math.min(1, dt * 10), t = a.t, pos = a.group.position;
    const seated = !!a.seat && !walking;
    let leg = 0, armL = Math.sin(t * 1.7) * 0.05, armR = -armL, nod = Math.sin(t * 0.9) * 0.07, turn = Math.sin(t * 0.7) * 0.22, bob = Math.sin(t * 2.1) * 0.004, lean = 0;
    if (walking) {
      leg = Math.sin(a.phase) * 0.7; armL = -leg * 0.8; armR = leg * 0.8; nod = 0; turn = 0; bob = Math.abs(Math.sin(a.phase)) * 0.022; lean = Math.cos(a.phase) * 0.03;
    } else if (a.staffId != null && a.wait > 0) {
      if (a.role === 'janitor') { const w = Math.sin(t * 4); armL = armR = -0.7 + w * 0.35; turn = 0; nod = 0.3; lean = w * 0.05; }
      else if (a.role === 'guard') { turn = Math.sin(t * 0.8) * 0.75; armL = armR = 0.1; }
      else { armL = -0.9 + Math.sin(t * 7) * 0.09; armR = -0.9 + Math.cos(t * 6) * 0.09; nod = 0.22; turn *= 0.4; }
    } else if (a.pose && a.wait > 0) {
      nod = -0.16; turn *= 0.4;
      if (a.pose === 'photo') { armL = armR = -1.75; if (a.wait > 0.5 && a.wait - dt <= 0.5) this.bits.burst('glint', pos.x + Math.sin(a.face) * 0.2, 0.62, pos.z + Math.cos(a.face) * 0.2, 5, 0.05); }
      else if (a.pose === 'point') armR = -1.45 + Math.sin(t * 5) * 0.08;
      else { armR = -2.1; nod = -0.08; }
    }
    // on a seat the knees come up and the whole figure sits at its height
    const goalL = seated ? -1.45 : leg, goalR = seated ? -1.45 : -leg;
    a.legL.rotation.x += (goalL - a.legL.rotation.x) * (walking ? 1 : k); a.legR.rotation.x += (goalR - a.legR.rotation.x) * (walking ? 1 : k);
    if (seated) { armL = armR = -0.5; }
    a.armL.rotation.x += (armL - a.armL.rotation.x) * k; a.armR.rotation.x += (armR - a.armR.rotation.x) * k;
    a.head.rotation.x += (nod - a.head.rotation.x) * k; a.head.rotation.y += (turn - a.head.rotation.y) * k;
    a.body.position.y = bob; a.body.rotation.z = lean;
    // outside, the path lies a step below the floor
    let y = seated ? a.seat!.y - 0.2 * a.group.scale.y : 0;
    if (!seated && this.doorStep) { const d = this.doorStep, out = (pos.x - d.x) * d.nx + (pos.z - d.z) * d.nz; if (out > 0) y = -Math.min(0.38, out * 0.55); }
    pos.y += (y - pos.y) * Math.min(1, dt * 12);
  }

  /* ---------------- camera ---------------- */
  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) { this.keys.clear(); return; }
    if (e.type === 'keydown') this.keys.add(e.code); else this.keys.delete(e.code);
  };
  private onBlur = () => { this.keys.clear(); };
  /** W A S D or the arrow keys slide the view; + and - zoom */
  private keyMove(dt: number) {
    if (!this.keys.size || ui.modal) return;
    const k = this.keys;
    const x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const y = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    if (x || y) {
      const px = Math.max(500, this.canvas.clientHeight * 0.9) * dt * (k.has('ShiftLeft') || k.has('ShiftRight') ? 2 : 1);
      this.panBy(-x * px, -y * px * 0.7);
    }
    const z = (k.has('Minus') || k.has('NumpadSubtract') ? 1 : 0) - (k.has('Equal') || k.has('NumpadAdd') ? 1 : 0);
    if (z) this.zoomBy(Math.exp(z * dt * 1.4));
  }

  private updateCamera(dt: number) {
    this.keyMove(dt);
    const k = Math.min(1, dt * 7);
    this.target.lerp(this.targetGoal, k);
    this.zoom += (this.zoomGoal - this.zoom) * k;
    const azGoal = Math.PI / 4 + this.rotIndex * Math.PI / 2;
    if (Math.abs(azGoal - this.az) > 0.0005) this.shadowDirty = true;
    this.az += (azGoal - this.az) * k;
    const w = this.canvas.clientWidth, h = Math.max(1, this.canvas.clientHeight);
    const aspect = w / h;
    this.intro = Math.max(0, this.intro - dt / 1.5);
    const swoop = this.intro * this.intro * (3 - 2 * this.intro);
    const half = this.zoom * (1 + swoop * 0.9) / 2;
    const c = this.camera;
    const ins = this.inset, ig = this.insetGoal;
    ins.top += (ig.top - ins.top) * k; ins.bottom += (ig.bottom - ins.bottom) * k;
    ins.left += (ig.left - ins.left) * k; ins.right += (ig.right - ins.right) * k;
    const perPx = this.zoom / h;
    const ox = (ins.left - ins.right) / 2 * perPx, oy = (ins.top - ins.bottom) / 2 * perPx;
    c.left = -half * aspect - ox; c.right = half * aspect - ox; c.top = half + oy; c.bottom = -half + oy;
    const az = this.az - swoop * 0.5;
    const dir = new THREE.Vector3(Math.cos(ELEV) * Math.sin(az), Math.sin(ELEV), Math.cos(ELEV) * Math.cos(az));
    const j = this.shakeT > 0 ? Math.pow(this.shakeT / 0.45, 2) * 0.07 : 0;
    const at = _probeV.copy(this.target);
    at.x += j * Math.sin(this.time * 51); at.y += j * Math.sin(this.time * 69);
    c.position.copy(at).addScaledVector(dir, 80);
    c.lookAt(at);
    c.updateProjectionMatrix();
    // the sun follows the camera so the walls you can see are always lit
    const la = this.az + 0.55;
    const tp = this.sun.target.position;
    this.sun.position.set(tp.x + Math.sin(la) * 30, 46, tp.z + Math.cos(la) * 30);
  }

  /* ---------------- pointer input ---------------- */
  private ndc(e: { clientX: number; clientY: number }) {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }
  private onContext = (e: Event) => { e.preventDefault(); };
  private onDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button === 2) {
      // right-button drag turns the view a quarter at a time
      try { this.canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      this.turnDrag = { id: e.pointerId, acc: 0, x: e.clientX };
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.drawing() && this.pointers.size === 1) {
      const at = this.groundAt(e);
      this.builder.reach = this.fingerReach(e);
      if (at) this.builder.down(at);
      return;
    }
    if (this.builder.busy) this.builder.cancel();       // a second finger: they meant to move the view
    if (this.pointers.size === 1) {
      this.downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.dragging = false;
      // a finger on the thing in hand carries it about
      if (hasState() && ui.placing && ui.placing.what !== 'staff') {
        this.raycaster.setFromCamera(this.ndc(e), this.camera);
        if (this.hand.hold(e, this.raycaster, this.groundAt(e), e.pointerType !== 'mouse')) return;
      }
      // a finger on a member of staff picks them up
      const a = hasState() && !ui.placing && !ui.build ? this.staffUnder(e) : null;
      this.carry = a ? { agent: a, id: a.staffId!, from: a.group.position.clone(), moved: false } : null;
    } else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      this.pinchAngle = Math.atan2(b.y - a.y, b.x - a.x);
      this.twist = 0;
      this.dragging = true;
      this.dropCarry(false);
      this.hand.letGo();
    }
  };
  /** is the pointer holding a building tool? */
  private drawing = () => hasState() && ui.build !== null && ui.build !== 'move' && !ui.modal;
  private fingerReach = (e: PointerEvent) => THREE.MathUtils.clamp((e.pointerType === 'mouse' ? 14 : 26) * this.zoom / Math.max(1, this.canvas.clientHeight), 0.4, 0.95);
  /** the member of staff under (or very near) the pointer */
  private staffUnder(e: PointerEvent): Agent | null {
    const staff = this.agents.filter(a => a.staffId != null);
    if (!staff.length) return null;
    this.raycaster.setFromCamera(this.ndc(e), this.camera);
    const hit = this.raycaster.intersectObjects(staff.map(a => a.group), true)[0];
    if (hit) {
      let o: THREE.Object3D | null = hit.object;
      while (o) { const a = staff.find(x => x.group === o); if (a) return a; o = o.parent; }
    }
    if (e.pointerType === 'mouse') return null;
    // fingers are blunt: the nearest one within a thumb's width
    const r = this.canvas.getBoundingClientRect();
    const v = new THREE.Vector3();
    let best: Agent | null = null, bestD = 26;
    for (const a of staff) {
      v.copy(a.group.position); v.y += 0.4; v.project(this.camera);
      const d = Math.hypot(r.left + (v.x + 1) / 2 * r.width - e.clientX, r.top + (1 - v.y) / 2 * r.height - e.clientY);
      if (d < bestD) { bestD = d; best = a; }
    }
    return best;
  }
  /** where the pointer's ray meets the floor */
  private groundAt(e: { clientX: number; clientY: number }): THREE.Vector3 | null {
    this.raycaster.setFromCamera(this.ndc(e), this.camera);
    const ray = this.raycaster.ray;
    if (ray.direction.y >= 0) return null;
    return ray.origin.clone().addScaledVector(ray.direction, -ray.origin.y / ray.direction.y);
  }
  /** put a carried member of staff down: in the room under them, or back where they were */
  private dropCarry(place: boolean) {
    const c = this.carry;
    if (!c) return;
    this.carry = null;
    const g = c.agent.group;
    g.position.y = 0;
    c.agent.path.length = 0; c.agent.plan.length = 0; c.agent.wait = 0.6;
    if (!c.moved) return;
    const room = place ? this.roomUnder() : null;
    const tile = tkey(cellOf(g.position.x), cellOf(g.position.z));
    const ok = !!room && !!S().rooms[room] && sendStaff(c.id, room);
    if (ok) {
      fx.sound?.('place');
      this.pop('\u2728', g.position.x, g.position.z, '#bfe8ff', 0.9);
      // stand on a free tile of that room, not inside a display case
      if (!this.walkGraph().tiles.has(tile)) { const geo = roomGeo(room!); g.position.set(geo.cx, 0, geo.cz); }
    } else g.position.copy(c.from);
    setUi({ selected: { type: 'staff', id: c.id }, panel: null });
  }
  /** move the camera target by a screen-space drag, keeping the building within reach */
  private panBy(dx: number, dy: number) {
    const perPx = this.zoom / Math.max(1, this.canvas.clientHeight);
    const sa = Math.sin(this.az), ca = Math.cos(this.az);
    const t = this.targetGoal;
    t.x += -dx * perPx * ca - dy * perPx / Math.sin(ELEV) * sa;
    t.z += dx * perPx * sa - dy * perPx / Math.sin(ELEV) * ca;
    const section = building().sections.find(x => x.id === ui.sectionId);
    if (section) {
      const bd = sectionBounds(section);
      t.x = THREE.MathUtils.clamp(t.x, bd.minX - 4, bd.maxX + 4);
      t.z = THREE.MathUtils.clamp(t.z, bd.minZ - 4, bd.maxZ + 4);
    }
    this.target.copy(t);
    this.userMoved = true;
  }
  private onMove = (e: PointerEvent) => {
    if (this.turnDrag && this.turnDrag.id === e.pointerId) {
      const t = this.turnDrag;
      t.acc += e.clientX - t.x; t.x = e.clientX;
      if (Math.abs(t.acc) > 140) { this.rotate(t.acc > 0 ? -1 : 1); t.acc = 0; }
      return;
    }
    const p = this.pointers.get(e.pointerId);
    if (!p) { if (e.pointerType === 'mouse') this.hover(e); return; }
    // a mouse drag whose button-up was swallowed (context menu, lost focus): let go
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      this.pointers.delete(e.pointerId);
      this.builder.cancel(); this.hand.letGo();
      this.downAt = null; this.dragging = false;
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinchDist > 0 && d > 0) this.zoomBy(this.pinchDist / d);
      if (d > 0) this.pinchDist = d;
      this.zoom = this.zoomGoal;
      this.panBy(dx / 2, dy / 2);          // two fingers also drag the view
      // and twisting them turns it, a quarter at a time
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      let da = ang - this.pinchAngle;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      this.pinchAngle = ang;
      this.twist += da;
      if (Math.abs(this.twist) > 0.5) { this.rotate(this.twist > 0 ? -1 : 1); this.twist = 0; }
      return;
    }
    if (this.builder.busy) { const at = this.groundAt(e); if (at) this.builder.move(at); return; }
    if (this.drawing()) return;
    if (this.hand.dragging) {
      // a finger never lies quite still: it only carries the thing once it has really moved
      if (!this.dragging && this.downAt && Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) <= (e.pointerType === 'mouse' ? 4 : 10)) return;
      this.dragging = true;
      this.raycaster.setFromCamera(this.ndc(e), this.camera);
      this.hand.aim(e, this.raycaster, this.groundAt(e));
      return;
    }
    const slop = e.pointerType === 'mouse' ? 6 : 12;
    if (this.downAt && !this.dragging && Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) > slop) this.dragging = true;
    if (this.dragging && this.carry) {
      // carrying someone: they follow the pointer, a little off the ground
      const at = this.groundAt(e);
      if (at) { this.carry.agent.group.position.set(at.x, 0.45, at.z); this.carry.moved = true; }
      return;
    }
    if (this.dragging) this.panBy(dx, dy);
  };
  private onUp = (e: PointerEvent) => {
    if (this.turnDrag && this.turnDrag.id === e.pointerId) { this.turnDrag = null; return; }
    const had = this.pointers.delete(e.pointerId);
    if (!had) return;
    if (this.builder.busy) { if (e.type === 'pointerup') this.builder.up(this.groundAt(e)); else this.builder.cancel(); return; }
    if (this.pointers.size === 0) {
      // a tap beside the thing in hand is a tap on the floor there, not a hold
      const beside = this.hand.dragging && this.hand.near && !this.dragging && e.type === 'pointerup';
      const held = this.hand.dragging && !beside;
      this.hand.letGo();
      if (held) { /* it stays where it was carried to */ }
      else if (this.carry?.moved) {
        this.raycaster.setFromCamera(this.ndc(e), this.camera);
        this.dropCarry(e.type === 'pointerup');
      } else {
        this.carry = null;
        if (!this.dragging && this.downAt && e.type === 'pointerup' && e.button === 0) this.tap(e);
      }
      this.downAt = null; this.dragging = false; this.pinchDist = 0;
    }
  };
  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (!e.deltaY) return;
    // scale with the size of the scroll so a trackpad glides and a mouse notch is ~12%
    const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    this.zoomBy(Math.exp(THREE.MathUtils.clamp(d, -120, 120) * 0.0012));
  };

  private hover(e: PointerEvent) {
    if (this.drawing()) { this.builder.reach = this.fingerReach(e); this.builder.hover(this.groundAt(e)); return; }
  }

  private tap(e: PointerEvent) {
    if (!hasState()) return;
    const s = S();
    this.raycaster.setFromCamera(this.ndc(e), this.camera);
    // 0. sending someone to a room: any rented room will do
    if (ui.placing?.what === 'staff') {
      const hit = this.raycaster.intersectObjects(this.markers.children, false)[0];
      const room = (hit?.object.userData.room as string | undefined) ?? this.roomUnder();
      const id = ui.placing.staffId!;
      if (room && s.rooms[room]) {
        if (sendStaff(id, room)) {
          fx.sound?.('place');
          const g = roomGeo(room);
          this.pop('\u2728', g.cx, g.cz, '#bfe8ff', 0.9);
          const a = this.agents.find(x => x.staffId === id);
          if (a) { a.path.length = 0; a.plan.length = 0; a.wait = 0; }
        }
        setUi({ placing: null, selected: { type: 'staff', id } });
      }
      return;
    }
    // 1. holding something: it goes to where the tap was; a tap on another room looks there instead
    if (ui.placing) {
      const room = this.hand.aim(e, this.raycaster, this.groundAt(e));
      if (room) setUi({ focusRoom: room }); else fx.sound?.('tick');
      return;
    }
    const drill = practice();
    if (drill) {
      const id = drill.stage === 'hang' ? this.hungUnder(e) : null;
      if (id) { fx.sound?.('tick'); setUi({ placing: { what: 'art', kind: 'wall', artId: id } }); }
      return;
    }
    // while building, moving about: a tap picks out a room and nothing more
    if (ui.build) { const id = this.roomUnder(); if (id && id !== ui.focusRoom) setUi({ focusRoom: id }); return; }
    // 2. a "to let" sign, or a room asking what it is for
    const signs = this.sec.children.filter(o => o.visible && (o.userData.rentLot || o.userData.askRoom));
    const sign = this.raycaster.intersectObjects(signs, false)[0]?.object.userData;
    if (sign?.rentLot) { setUi({ modal: offerFor(sign.rentLot as string) }); return; }
    if (sign?.askRoom) {
      const id = sign.askRoom as string;
      setUi(s.rooms[id]?.purpose ? { focusRoom: id, panel: 'room', selected: null } : { focusRoom: id, modal: { type: 'purpose', roomId: id } });
      return;
    }
    // 3. a member of staff
    const who = this.staffUnder(e);
    if (who) { setUi({ selected: { type: 'staff', id: who.staffId! }, panel: null }); return; }
    this.raycaster.setFromCamera(this.ndc(e), this.camera);
    // 4. a piece or decoration
    const hits = this.raycaster.intersectObjects(this.pickables, true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      let visible = true, sel: Selection = null;
      while (o) {
        if (!o.visible) visible = false;
        if (o.userData.sel && !sel) sel = o.userData.sel as Selection;
        o = o.parent;
      }
      if (visible && sel) {
        // hanging a show: a tap picks the piece straight up
        if (ui.hang && sel.type === 'art') { fx.sound?.('tick'); setUi({ placing: { what: 'art', kind: placementKind(art(sel.artId)) === 'wall' ? 'wall' : 'floor', artId: sel.artId } }); return; }
        if (ui.hang && sel.type === 'decor') continue;
        setUi({ selected: sel, panel: null }); return;
      }
    }
    // 5. the floor: focus (or offer to rent) the room under the pointer
    const roomId = this.roomUnder();
    if (roomId && roomId !== ui.focusRoom) { setUi({ focusRoom: roomId, selected: null }); return; }
    if (!roomId && !ui.hang) { const lotId = this.lotUnder(); if (lotId) { setUi({ modal: offerFor(lotId), selected: null }); return; } }
    if (ui.selected) setUi({ selected: null });
  }

  /** the room whose floor is under the raycaster's current ray */
  private roomUnder = () => this.under(roomAt);
  /** the space for rent under it */
  private lotUnder = () => this.under(lotAt);
  private under(what: (section: SectionDef, x: number, z: number) => string | null): string | null {
    const ray = this.raycaster.ray;
    if (ray.direction.y >= 0) return null;
    const t = -ray.origin.y / ray.direction.y;
    const x = cellOf(ray.origin.x + ray.direction.x * t), z = cellOf(ray.origin.z + ray.direction.z * t);
    const section = building().sections.find(sec => sec.id === ui.sectionId);
    return section ? what(section, x, z) : null;
  }

  /** Place: what is held goes down where it stands */
  placeHeld() {
    const pl = ui.placing, sp = this.hand.spot;
    if (!pl || !sp || !this.hand.ok) return;
    if (practice()) {
      if (pl.artId && ui.aim?.place !== undefined) { hangAt(pl.artId, ui.aim.place); fx.sound?.('place'); setUi({ placing: null }); }
      return;
    }
    if (pl.what === 'art' && pl.artId) {
      if (this.hand.swap ? swapPieces(pl.artId, this.hand.swap) : placePiece(pl.artId, sp)) {
        fx.sound?.('place');
        // while a show is being hung the next piece matters more than the details of this one
        setUi({ placing: null, selected: ui.hang ? null : { type: 'art', artId: pl.artId } });
      }
    } else if (pl.what === 'decor-move' && pl.uid != null) {
      if (moveDecor(pl.uid, sp)) {
        fx.sound?.('place');
        setUi({ placing: null, selected: { type: 'decor', uid: pl.uid } });
      }
    } else if (pl.what === 'decor-new' && pl.decorId) {
      // stay in placing mode so several can be bought in a row
      const lacked = !!stats().rooms[sp.roomId]?.missing.some(m => m.decor === pl.decorId);
      if (buyDecor(pl.decorId, sp)) {
        const def = DECOR_BY_ID[pl.decorId];
        fx.sound?.('place');
        const at = this.hand.posed(sp).position;
        this.pop('-' + fmt(def.cost), at.x, at.z, '#ff9a8a');
        const uid = S().decor[S().decor.length - 1]?.uid;
        const slot = pl.thenArt ? spotsForArt(ui.sectionId, pl.thenArt).find(q => q.type === 'slot' && q.uid === uid) : undefined;
        // bought for a particular piece: it goes straight in
        if (pl.thenArt) {
          const ok = !!slot && placePiece(pl.thenArt, slot);
          setUi({ placing: null, selected: ok ? { type: 'art', artId: pl.thenArt } : null });
        }
        else if (lacked && !stats().rooms[sp.roomId]?.missing.some(m => m.decor === pl.decorId)) this.nextNeed(sp.roomId);
        else if (S().money < def.cost) { setUi({ placing: null, panel: pl.back ? 'decor' : null }); toast('info', 'That was the last one you can afford.'); }
        else this.markersDirty = true;
      }
    }
  }
}

let current: MuseumView | null = null;
export const setView = (v: MuseumView | null) => { current = v; };
export const getView = () => current;
