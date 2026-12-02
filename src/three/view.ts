/* ============================================================
   MUSEUM VIEW — the isometric low-poly scene.
   Reads the game + ui state every frame and rebuilds the current
   section when the layout version changes. All game rules live in
   the engine; this file only draws and reports taps.
   ============================================================ */
import * as THREE from 'three';
import type { Side, SectionDef, Placement } from '../data/types';
import { DECOR_BY_ID, FLOOR_BY_ID, WALL_BY_ID } from '../data/decor';
import { STYLES } from '../data/styles';
import { S, hasState, ui, setUi, getLayoutVersion, fx, toast } from '../engine/store';
import type { Placing, Selection } from '../engine/store';
import {
  building, freeSlots, occupancy, placePiece, buyDecor, moveDecor, stats, fmt, canRent,
} from '../engine/game';
import type { Slot } from '../engine/game';
import { art, isHome } from '../engine/econ';
import { roomGeo, roomAt, sectionBounds, sectionEntry, tkey, DX, DZ, OPP } from '../engine/layout';
import { buildFloorArt, buildWallArt, buildDecor, buildVisitor, buildDoor } from './models';

const WALL_H = 2.4;
const WALL_T = 0.14;
const STUB = 0.06;
const ELEV = THREE.MathUtils.degToRad(33);

const SIDE_ROT: Record<Side, number> = { N: 0, S: Math.PI, W: Math.PI / 2, E: -Math.PI / 2 };
/** inward normal of a wall on each side */
const SIDE_NX: Record<Side, number> = { N: 0, S: 0, W: 1, E: -1 };
const SIDE_NZ: Record<Side, number> = { N: 1, S: -1, W: 0, E: 0 };

interface WallObj {
  root: THREE.Group; body: THREE.Group; attach: THREE.Group;
  roomId: string; side: Side; exterior: boolean; rented: boolean;
  cur: number; target: number;
}
interface Agent {
  group: THREE.Group; legL: THREE.Object3D; legR: THREE.Object3D; body: THREE.Object3D;
  path: THREE.Vector3[];          // remaining waypoints
  plan: { tile: string; face: number; wait: number; coin?: boolean }[];
  wait: number;
  face: number;                   // goal heading while waiting
  leaving: boolean;
  phase: number;
  arriveFace: number | null;
  arriveEmote: string | null;
}
interface Pop { sprite: THREE.Sprite; life: number; }

/* --- small material / geometry caches -------------------------- */
const matCache = new Map<string, THREE.MeshLambertMaterial>();
function mat(color: string | number, opts: { transparent?: boolean; opacity?: number } = {}): THREE.MeshLambertMaterial {
  const key = String(color) + (opts.opacity ?? '');
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color, flatShading: true, ...opts });
    matCache.set(key, m);
  }
  return m;
}
const boxCache = new Map<string, THREE.BoxGeometry>();
function box(w: number, h: number, d: number): THREE.BoxGeometry {
  const key = w + '|' + h + '|' + d;
  let g = boxCache.get(key);
  if (!g) { g = new THREE.BoxGeometry(w, h, d); boxCache.set(key, g); }
  return g;
}
const TRIM = '#f3efe6';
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
    wallCache.set(key, g);
  }
  return g;
}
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
    g.fillText(lines[0], 128, 66);
  } else {
    g.fillText(lines[0], 128, 46);
    g.font = '700 30px system-ui, sans-serif';
    g.fillText(lines[1], 128, 90);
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

export class MuseumView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 400);
  private sun = new THREE.DirectionalLight(0xfff1dc, 2.0);
  private hemi = new THREE.HemisphereLight(0xffffff, 0xd8cbb8, 1.9);
  private env = new THREE.Group();          // ground, trees
  private sec = new THREE.Group();          // floors, walls, items of the current section
  private markers = new THREE.Group();
  private agentsG = new THREE.Group();
  private popsG = new THREE.Group();
  private ghost: THREE.Object3D | null = null;
  private selBox: THREE.Box3Helper | null = null;

  /** built meshes are kept per piece so a rebuild never regenerates them */
  private itemCache = new Map<string, THREE.Object3D>();
  private walls: WallObj[] = [];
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
  private warnedFor: Placing | null = null;
  private selDirty = true;

  // pointer state
  private pointers = new Map<number, { x: number; y: number }>();
  private downAt: { x: number; y: number; t: number } | null = null;
  private dragging = false;
  private pinchDist = 0;
  private raycaster = new THREE.Raycaster();
  private raf = 0;
  private last = 0;
  private disposed = false;
  private canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x000000, 0);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.hemi, this.sun, this.sun.target, this.env, this.sec, this.markers, this.agentsG, this.popsG);

    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
    canvas.addEventListener('lostpointercapture', this.onUp);
    canvas.addEventListener('contextmenu', this.onContext);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('resize', this.resize);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
    this.resize();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resize);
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
  /** frame a room (and make it the focused one) */
  focus(roomId: string, snap = false) {
    const g = roomGeo(roomId);
    this.targetGoal.set(g.cx, 0.6, g.cz);
    this.zoomGoal = this.fitZoom((g.maxX - g.minX) + (g.maxZ - g.minZ), 0);
    this.userMoved = false;
    if (snap) { this.target.copy(this.targetGoal); this.zoom = this.zoomGoal; }
  }

  /** screen positions of the current placement markers (used by automated tests) */
  markerPoints(): { x: number; y: number }[] {
    const r = this.canvas.getBoundingClientRect();
    return this.markers.children.map(m => {
      const v = m.getWorldPosition(new THREE.Vector3()).project(this.camera);
      return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
    });
  }

  /* ---------------- frame loop ---------------- */
  private resize = () => {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.shadowDirty = true;
    // a rotated phone should still show the whole room, unless the player has moved the camera
    if (!this.userMoved && this.camRoom && hasState()) this.focus(this.camRoom);
  };
  private onRestored = () => { this.shadowDirty = true; };

  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (!hasState()) { this.renderer.clear(); return; }
    this.sync();
    this.animate(dt);
    this.updateCamera(dt);
    if (this.shadowDirty) { this.renderer.shadowMap.needsUpdate = true; this.shadowDirty = false; }
    this.renderer.render(this.scene, this.camera);
  };

  /** rebuild whatever the state says is stale */
  private sync() {
    const s = S();
    const b = building();
    if (!b.sections.some(x => x.id === ui.sectionId)) {
      ui.sectionId = b.sections[0].id;
      ui.focusRoom = b.sections[0].rooms[0].id;
    }
    const section = b.sections.find(x => x.id === ui.sectionId)!;
    if (!section.rooms.some(r => r.id === ui.focusRoom && s.rooms[r.id]?.rented)) {
      ui.focusRoom = (section.rooms.find(r => s.rooms[r.id]?.rented) ?? section.rooms[0]).id;
    }
    const lv = getLayoutVersion();
    const sectionChanged = this.builtSection !== section.id || this.builtBuilding !== b.id;
    if (sectionChanged || this.builtLayout !== lv) {
      this.buildSection(section, sectionChanged);
      this.builtLayout = lv; this.builtSection = section.id; this.builtBuilding = b.id;
      this.builtFocus = ''; this.markersDirty = true; this.selDirty = true;
      if (sectionChanged) { this.clearAgents(); this.camRoom = ''; }
      else for (const a of this.agents) a.path.length = Math.min(a.path.length, 1);
    }
    if (this.builtFocus !== ui.focusRoom) {
      this.builtFocus = ui.focusRoom;
      this.updateWallTargets();
      this.markersDirty = true;
    }
    if (this.camRoom !== ui.focusRoom) {
      this.focus(ui.focusRoom, this.camRoom === '' || sectionChanged);
      this.camRoom = ui.focusRoom;
    }
    if (this.markersDirty || this.builtPlacing !== ui.placing) {
      this.builtPlacing = ui.placing; this.markersDirty = false; this.refreshMarkers();
    }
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
    const bd = sectionBounds(section);
    const groundFloor = b.sections[0].id === section.id;
    const w = bd.maxX - bd.minX, d = bd.maxZ - bd.minZ;
    const cx = (bd.minX + bd.maxX) / 2, cz = (bd.minZ + bd.maxZ) / 2;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat(groundFloor ? b.ground : '#93a3b5'));
    ground.userData.ownGeo = true;
    ground.rotation.x = -Math.PI / 2; ground.position.set(cx, -0.42, cz); ground.receiveShadow = true;
    this.env.add(ground);
    const slab = new THREE.Mesh(box(w + 0.7, 0.3, d + 0.7), mat('#8f887c'));
    slab.position.set(cx, -0.27, cz); slab.receiveShadow = true; slab.castShadow = true;
    this.env.add(slab);
    // a path from the entry door, and a ring of pavement
    const pave = new THREE.Mesh(box(w + 2.6, 0.08, d + 2.6), mat(groundFloor ? '#d6cfc0' : '#aab6c4'));
    pave.position.set(cx, -0.4, cz); pave.receiveShadow = true;
    this.env.add(pave);
    const entry = sectionEntry(section);
    if (entry) {
      const { door } = entry;
      const len = 7;
      const path = new THREE.Mesh(box(DX[door.side] ? len : 1.3, 0.09, DZ[door.side] ? len : 1.3), mat(groundFloor ? '#e3dccd' : '#c2ccd8'));
      path.position.set(door.x + 0.5 + DX[door.side] * (len / 2 + 0.5), -0.39, door.z + 0.5 + DZ[door.side] * (len / 2 + 0.5));
      path.receiveShadow = true;
      this.env.add(path);
    }
    if (!groundFloor) return;
    // street furniture and greenery, scattered deterministically
    let seed = 7;
    for (const ch of b.id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const trunk = mat('#8a6a4a'), leaf = [mat('#6fa35c'), mat('#82b56a'), mat('#5d9460')];
    const n = 14 + Math.floor((w + d) / 2);
    for (let i = 0; i < n; i++) {
      const ang = rand() * Math.PI * 2;
      const rx = w / 2 + 2.6 + rand() * 7, rz = d / 2 + 2.6 + rand() * 7;
      const x = cx + Math.cos(ang) * rx, z = cz + Math.sin(ang) * rz;
      if (entry) {
        const { door } = entry;
        const px = door.x + 0.5, pz = door.z + 0.5;
        const along = DX[door.side] ? (x - px) * DX[door.side] : (z - pz) * DZ[door.side];
        const across = DX[door.side] ? Math.abs(z - pz) : Math.abs(x - px);
        if (along > 0 && across < 1.6) continue;
      }
      const tree = new THREE.Group();
      const sc = 0.8 + rand() * 0.9;
      if (rand() < 0.75) {
        const t = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.7, 5), trunk);
        t.position.y = 0.35; t.castShadow = true; t.userData.ownGeo = true;
        const c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 0), leaf[Math.floor(rand() * 3)]);
        c1.position.y = 1.15; c1.castShadow = true; c1.userData.ownGeo = true;
        c1.rotation.set(rand() * 3, rand() * 3, 0);
        tree.add(t, c1);
      } else {
        const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 0), leaf[Math.floor(rand() * 3)]);
        bush.position.y = 0.25; bush.castShadow = true; bush.userData.ownGeo = true;
        bush.scale.y = 0.75;
        tree.add(bush);
      }
      tree.scale.setScalar(sc);
      tree.position.set(x, -0.42, z);
      this.env.add(tree);
    }
  }

  private buildSection(section: SectionDef, fresh: boolean) {
    const s = S();
    if (fresh) this.buildEnv(section);
    const prevWall = new Map<string, number>();
    if (!fresh) for (const w of this.walls) prevWall.set(w.root.name, w.cur);
    this.disposeGroup(this.sec);
    this.walls = [];
    this.pickables = [];

    // ---- floors (one instanced mesh for the section) ----
    let count = 0;
    for (const r of section.rooms) count += roomGeo(r.id).tiles.length;
    const tileMesh = new THREE.InstancedMesh(box(0.985, 0.12, 0.985), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), count);
    tileMesh.receiveShadow = true;
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    let i = 0;
    for (const r of section.rooms) {
      const rs = s.rooms[r.id];
      const geo = roomGeo(r.id);
      const fin = FLOOR_BY_ID[rs.floor] ?? FLOOR_BY_ID.concrete;
      const light = 0.94 + rs.lighting * 0.05;
      for (const t of geo.tiles) {
        m4.makeTranslation(t.x + 0.5, -0.06, t.z + 0.5);
        tileMesh.setMatrixAt(i, m4);
        if (!rs.rented) col.set((t.x + t.z) % 2 ? '#5d6672' : '#646d7a');
        else {
          const alt = fin.id === 'planks' ? t.x % 2 : (t.x + t.z) % 2;
          col.set(alt ? (fin.color2 ?? fin.color) : fin.color).multiplyScalar(light);
        }
        tileMesh.setColorAt(i, col);
        i++;
      }
      // ---- walls ----
      const wallColor = rs.rented ? (WALL_BY_ID[rs.wall]?.color ?? '#e9e2d3') : '#737c88';
      for (const w of geo.walls) {
        const root = new THREE.Group();
        root.name = r.id + '|' + w.x + ',' + w.z + ',' + w.side;
        root.position.set(
          w.x + 0.5 + DX[w.side] * 0.5, 0, w.z + 0.5 + DZ[w.side] * 0.5);
        root.rotation.y = SIDE_ROT[w.side];
        const body = new THREE.Group();
        const attach = new THREE.Group();
        root.add(body, attach);
        const inner = mat(wallColor), trim = mat(rs.rented ? TRIM : '#858e9a');
        const mats = [trim, inner];
        const across = roomAt(section, w.x + DX[w.side], w.z + DZ[w.side]);
        if (!w.door) {
          const mesh = new THREE.Mesh(wallBox(1, WALL_H, WALL_T), mats);
          mesh.position.set(0, WALL_H / 2, WALL_T / 2);
          mesh.castShadow = true; mesh.receiveShadow = true;
          body.add(mesh);
          // skirting board
          const skirt = new THREE.Mesh(box(1, 0.12, 0.03),
            mat(!rs.rented ? '#6a727e' : rs.theme ? STYLES[rs.theme].color : '#d9d2c2'));
          skirt.position.set(0, 0.06, WALL_T + 0.015);
          body.add(skirt);
        } else {
          for (const sx of [-0.46, 0.46]) {
            const jamb = new THREE.Mesh(wallBox(0.08, WALL_H, WALL_T), mats);
            jamb.position.set(sx, WALL_H / 2, WALL_T / 2); jamb.castShadow = true;
            body.add(jamb);
          }
          const lintel = new THREE.Mesh(wallBox(1, 0.36, WALL_T), mats);
          lintel.position.set(0, WALL_H - 0.18, WALL_T / 2); lintel.castShadow = true;
          body.add(lintel);
          const open = w.door.to === 'outside' ? rs.rented : (rs.rented && s.rooms[w.door.to]?.rented);
          if (!open) {
            const door = buildDoor();
            door.position.set(0, 0, WALL_T / 2);
            body.add(door);
          }
          if (w.door.to === 'outside' && rs.rented) {
            const matG = new THREE.Mesh(box(0.8, 0.03, 0.5), mat('#9c3d36'));
            matG.position.set(0, 0.015, 0.4);
            root.add(matG);
          }
        }
        this.sec.add(root);
        this.walls.push({
          root, body, attach, roomId: r.id, side: w.side, exterior: across === null, rented: rs.rented,
          cur: prevWall.get(root.name) ?? 0, target: 0,
        });
      }
      // ---- "to let" sign ----
      if (!rs.rented) {
        const sign = textSprite(['TO LET', fmt(r.rent) + '/wk'], { bg: canRent(r.id) ? '#2f7d5b' : '#6b7480', scale: 1.7 });
        sign.position.set(geo.cx, 1.1, geo.cz);
        sign.userData.rentRoom = r.id;
        this.sec.add(sign);
      }
    }
    tileMesh.instanceMatrix.needsUpdate = true;
    if (tileMesh.instanceColor) tileMesh.instanceColor.needsUpdate = true;
    this.sec.add(tileMesh);

    // ---- items ----
    const wallByName = new Map(this.walls.map(w => [w.root.name, w]));
    const putItem = (obj: THREE.Object3D, pl: Placement, sel: Selection, wallY: number) => {
      obj.userData.sel = sel;
      if (pl.kind === 'floor') {
        obj.position.set(pl.x + 0.5, 0, pl.z + 0.5);
        obj.rotation.y = (pl.rot ?? 0) * Math.PI / 2;
        this.sec.add(obj);
      } else {
        const w = wallByName.get(pl.roomId + '|' + pl.x + ',' + pl.z + ',' + pl.side);
        if (!w) return;
        obj.position.set(0, wallY, WALL_T + 0.004);
        if (sel?.type === 'art') obj.scale.setScalar(1.15);
        w.attach.add(obj);
      }
      this.pickables.push(obj);
    };
    const inSection = new Set(section.rooms.map(r => r.id));
    const used = new Set<string>();
    const cached = (key: string, make: () => THREE.Object3D) => {
      used.add(key);
      let o = this.itemCache.get(key);
      if (!o) { o = make(); this.itemCache.set(key, o); }
      return o;
    };
    for (const p of s.pieces) {
      if (!p.placement || !inSection.has(p.placement.roomId) || !isHome(p, s.day)) continue;
      const a = art(p.artId);
      const wall = p.placement.kind === 'wall';
      const obj = cached('a' + p.artId, () => wall ? buildWallArt(a) : buildFloorArt(a));
      putItem(obj, p.placement, { type: 'art', artId: p.artId }, 1.4);
    }
    for (const d of s.decor) {
      if (!inSection.has(d.placement.roomId)) continue;
      const def = DECOR_BY_ID[d.decorId];
      if (!def) continue;
      putItem(cached('d' + d.uid, () => buildDecor(def)), d.placement, { type: 'decor', uid: d.uid }, 1.35);
    }
    for (const key of this.itemCache.keys()) if (!used.has(key)) this.itemCache.delete(key);
    this.updateWallTargets();
    for (const w of this.walls) this.applyWall(w);
    this.fitShadow(section);
    this.shadowDirty = true;
  }

  private fitShadow(section: SectionDef) {
    const bd = sectionBounds(section);
    const r = Math.max(bd.maxX - bd.minX, bd.maxZ - bd.minZ) * 0.75 + 5;
    const c = this.sun.shadow.camera;
    c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.near = 1; c.far = 120;
    c.updateProjectionMatrix();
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
      w.target = w.rented && back.has(w.side) && (w.exterior || w.roomId === ui.focusRoom) ? 1 : 0;
    }
  }
  private applyWall(w: WallObj) {
    const e = w.cur * w.cur * (3 - 2 * w.cur);
    w.body.scale.y = STUB + (1 - STUB) * e;
    w.attach.visible = w.cur > 0.8;
  }

  /* ---------------- placement markers ---------------- */
  private refreshMarkers() {
    this.disposeGroup(this.markers);
    if (this.ghost) { this.scene.remove(this.ghost); this.ghost = null; }
    const pl = ui.placing;
    if (!pl || !hasState()) return;
    const slots = freeSlots(ui.sectionId, pl.kind);
    const up = new Set(this.walls.filter(w => w.target === 1).map(w => w.root.name));
    this.markerMat?.dispose();
    const m = new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, opacity: 0.5, depthWrite: false });
    this.markerMat = m;
    for (const sl of slots) {
      let mesh: THREE.Mesh;
      if (sl.kind === 'floor') {
        mesh = new THREE.Mesh(box(0.78, 0.03, 0.78), m);
        mesh.position.set(sl.x + 0.5, 0.03, sl.z + 0.5);
      } else {
        if (!up.has(sl.roomId + '|' + sl.x + ',' + sl.z + ',' + sl.side)) continue;
        mesh = new THREE.Mesh(box(0.7, 0.9, 0.03), m);
        const side = sl.side!;
        mesh.position.set(
          sl.x + 0.5 + DX[side] * (0.5 - WALL_T - 0.03), 1.4, sl.z + 0.5 + DZ[side] * (0.5 - WALL_T - 0.03));
        mesh.rotation.y = SIDE_ROT[side];
      }
      mesh.userData.slot = sl;
      this.markers.add(mesh);
    }
    if (!this.markers.children.length && this.warnedFor !== pl) {
      this.warnedFor = pl;
      toast('info', pl.kind === 'wall' ? 'No free wall in view. Rotate, or try another room.' : 'No free floor here. Try another room.');
    }
    // the thing being placed follows the pointer as a ghost
    if (pl.what === 'art' && pl.artId) {
      const a = art(pl.artId);
      this.ghost = pl.kind === 'wall' ? buildWallArt(a) : buildFloorArt(a);
    } else {
      const s = S();
      const id = pl.decorId ?? s.decor.find(d => d.uid === pl.uid)?.decorId;
      const def = id ? DECOR_BY_ID[id] : null;
      if (def) this.ghost = buildDecor(def);
    }
    if (this.ghost) {
      this.ghost.visible = false;
      this.ghost.traverse((o: THREE.Object3D) => { o.castShadow = false; });
      this.scene.add(this.ghost);
    }
  }

  private refreshSelection() {
    if (this.selBox) { this.scene.remove(this.selBox); this.selBox.dispose(); this.selBox = null; }
    const sel = ui.selected;
    if (!sel) return;
    const obj = this.pickables.find(o => {
      const u = o.userData.sel as Selection;
      return u && u.type === sel.type && (u.type === 'art' ? u.artId === (sel as { artId: string }).artId
        : u.uid === (sel as { uid: number }).uid);
    });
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
    // sunlight drifts through the day
    const s = S();
    const t = s.clock;
    const warm = Math.pow(Math.abs(t - 0.5) * 2, 2);
    this.sun.color.setRGB(1, 0.95 - warm * 0.16, 0.86 - warm * 0.3);
    this.sun.intensity = 2.05 - warm * 0.4;

    const scale = fx.hold || s.gameOver ? 0 : s.speed === 0 ? 0 : Math.min(2.2, 0.8 + s.speed * 0.35);
    this.stepAgents(dt * scale);
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i];
      p.life -= dt;
      p.sprite.position.y += dt * 0.9;
      p.sprite.material.opacity = Math.min(1, p.life * 2);
      if (p.life <= 0) {
        this.popsG.remove(p.sprite);
        p.sprite.material.map?.dispose(); p.sprite.material.dispose();
        this.pops.splice(i, 1);
      }
    }
  }

  private pop(text: string, x: number, z: number, color = '#ffe27a', y = 1.5) {
    if (this.pops.length > 14) return;
    if (text[0] === '+') fx.sound?.('coin');
    const sp = textSprite([text], { fg: color, scale: 1.3 });
    sp.position.set(x, y, z);
    this.popsG.add(sp);
    this.pops.push({ sprite: sp, life: 1.3 });
  }

  /* ---------------- visitors ---------------- */
  private clearAgents() {
    for (const a of this.agents) this.agentsG.remove(a.group);
    this.agents = [];
  }

  /** walkable graph of the current section: tile key -> neighbours */
  private walkGraph() {
    const s = S();
    const section = building().sections.find(x => x.id === ui.sectionId)!;
    const tiles = new Map<string, { x: number; z: number; room: string }>();
    for (const r of section.rooms) {
      if (!s.rooms[r.id]?.rented) continue;
      const geo = roomGeo(r.id), occ = occupancy(r.id);
      for (const t of geo.tiles) {
        const k = tkey(t.x, t.z);
        if (!occ.floor.has(k)) tiles.set(k, { x: t.x, z: t.z, room: r.id });
      }
    }
    const doors = new Set<string>();
    for (const r of section.rooms) {
      if (!s.rooms[r.id]?.rented) continue;
      for (const d of r.doors) if (d.to !== 'outside' && s.rooms[d.to]?.rented) doors.add(d.x + ',' + d.z + ',' + d.side);
    }
    const next = (k: string): string[] => {
      const t = tiles.get(k);
      if (!t) return [];
      const out: string[] = [];
      for (const side of ['N', 'E', 'S', 'W'] as Side[]) {
        const nk = tkey(t.x + DX[side], t.z + DZ[side]);
        const n = tiles.get(nk);
        if (!n) continue;
        if (n.room === t.room || doors.has(t.x + ',' + t.z + ',' + side)) out.push(nk);
      }
      return out;
    };
    return { tiles, next, section };
  }
  private bfs(next: (k: string) => string[], from: string, to: string): string[] | null {
    if (from === to) return [];
    const prev = new Map<string, string>([[from, '']]);
    const q = [from];
    while (q.length) {
      const k = q.shift()!;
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

  private spawnAgent() {
    const s = S();
    const g = this.walkGraph();
    const entry = sectionEntry(g.section);
    if (!entry || !s.rooms[entry.room.id]?.rented) return;
    const { door } = entry;
    const startTile = tkey(door.x, door.z);
    if (!g.tiles.has(startTile)) return;
    // things worth looking at in this section
    const inSection = new Set(g.section.rooms.map(r => r.id));
    const spots: { tile: string; face: number }[] = [];
    for (const p of s.pieces) {
      const pl = p.placement;
      if (!pl || !inSection.has(pl.roomId) || !isHome(p, s.day)) continue;
      if (pl.kind === 'wall') {
        const k = tkey(pl.x, pl.z);
        if (g.tiles.has(k)) spots.push({ tile: k, face: Math.atan2(DX[pl.side!], DZ[pl.side!]) });
      } else {
        for (const side of ['N', 'E', 'S', 'W'] as Side[]) {
          const k = tkey(pl.x + DX[side], pl.z + DZ[side]);
          const t = g.tiles.get(k);
          if (t && t.room === pl.roomId) { spots.push({ tile: k, face: Math.atan2(DX[OPP[side]], DZ[OPP[side]]) }); break; }
        }
      }
    }
    const plan: Agent['plan'] = [];
    const want = spots.length ? 2 + Math.floor(Math.random() * 3) : 2;
    for (let i = 0; i < want; i++) {
      if (spots.length) {
        const sp = spots[Math.floor(Math.random() * spots.length)];
        plan.push({ ...sp, wait: 1.6 + Math.random() * 2.4 });
      } else {
        const keys = [...g.tiles.keys()];
        plan.push({ tile: keys[Math.floor(Math.random() * keys.length)], face: Math.random() * 6, wait: 1 });
      }
    }
    // the donation box on the way out
    const boxD = s.decor.find(d => DECOR_BY_ID[d.decorId]?.perk === 'donations' && inSection.has(d.placement.roomId));
    if (boxD && stats().donationPer > 0 && Math.random() < 0.6) {
      for (const side of ['S', 'E', 'N', 'W'] as Side[]) {
        const k = tkey(boxD.placement.x + DX[side], boxD.placement.z + DZ[side]);
        if (g.tiles.has(k)) {
          plan.push({ tile: k, face: Math.atan2(DX[OPP[side]], DZ[OPP[side]]), wait: 0.8, coin: true });
          break;
        }
      }
    }
    const v = buildVisitor(Math.floor(Math.random() * 1e9));
    const ox = door.x + 0.5 + DX[door.side] * 1.6, oz = door.z + 0.5 + DZ[door.side] * 1.6;
    v.group.position.set(ox, 0, oz);
    v.group.traverse((o: THREE.Object3D) => { o.castShadow = false; });
    const blob = new THREE.Mesh(BLOB_GEO, BLOB_MAT);
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.012;
    v.group.add(blob);
    this.agentsG.add(v.group);
    const a: Agent = {
      ...v, path: [new THREE.Vector3(door.x + 0.5, 0, door.z + 0.5)], plan, wait: 0, face: 0,
      leaving: false, phase: Math.random() * 6, arriveFace: null, arriveEmote: null,
    };
    this.agents.push(a);
    if (s.ticket > 0) this.pop('+' + fmt(s.ticket), door.x + 0.5, door.z + 0.5);
  }

  private stepAgents(dt: number) {
    if (dt <= 0) return;
    const st = stats();
    const want = st.visitors <= 0 ? 0 : Math.min(26, Math.round(1.5 + Math.sqrt(st.visitors) * 0.85));
    this.spawnIn -= dt;
    if (this.spawnIn <= 0 && this.agents.length < want) {
      this.spawnAgent();
      this.spawnIn = 13 / Math.max(1, want) * (0.6 + Math.random() * 0.8);
    }
    let graph: ReturnType<MuseumView['walkGraph']> | null = null;
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      const pos = a.group.position;
      if (a.path.length) {
        const wp = a.path[0];
        const dx = wp.x - pos.x, dz = wp.z - pos.z;
        const dist = Math.hypot(dx, dz);
        const stepLen = 1.5 * dt;
        if (dist <= stepLen) { pos.x = wp.x; pos.z = wp.z; a.path.shift(); }
        else { pos.x += dx / dist * stepLen; pos.z += dz / dist * stepLen; a.face = Math.atan2(dx, dz); }
        a.phase += dt * 10;
        a.legL.rotation.x = Math.sin(a.phase) * 0.7;
        a.legR.rotation.x = -Math.sin(a.phase) * 0.7;
        a.body.position.y = Math.abs(Math.sin(a.phase)) * 0.02;
      } else if (a.wait > 0) {
        a.wait -= dt;
        a.legL.rotation.x *= 0.8; a.legR.rotation.x *= 0.8;
      } else if (a.leaving) {
        this.agentsG.remove(a.group);
        this.agents.splice(i, 1);
        continue;
      } else {
        graph ??= this.walkGraph();
        const here = tkey(Math.floor(pos.x), Math.floor(pos.z));
        const step = a.plan.shift();
        const entry = sectionEntry(graph.section);
        const goal = step ? step.tile : entry ? tkey(entry.door.x, entry.door.z) : here;
        const route = graph.tiles.has(here) ? this.bfs(graph.next, here, goal) : null;
        if (route) {
          for (const k of route) {
            const t = graph.tiles.get(k)!;
            a.path.push(new THREE.Vector3(t.x + 0.5 + (Math.random() - 0.5) * 0.3, 0, t.z + 0.5 + (Math.random() - 0.5) * 0.3));
          }
        }
        if (step) {
          if (route) {
            a.wait = step.wait;
            a.arriveFace = step.face;
            a.arriveEmote = !step.coin && Math.random() < 0.3 ? (Math.random() < 0.7 ? '\u2665' : '\u2605') : null;
            if (step.coin) {
              const t = graph.tiles.get(step.tile)!;
              const amount = Math.max(1, Math.round(st.donationPer * (1 + Math.random() * 3)));
              this.pop('+' + fmt(amount), t.x + 0.5, t.z + 0.5, '#9af0a8');
            }
          }
        } else {
          a.leaving = true;
          if (entry) {
            const d = entry.door;
            a.path.push(new THREE.Vector3(d.x + 0.5 + DX[d.side] * 1.8, 0, d.z + 0.5 + DZ[d.side] * 1.8));
          }
          if (!route && !entry) a.path.length = 0;
        }
      }
      // arrived at a viewing spot: turn to face the piece
      if (!a.path.length && a.arriveFace !== null) {
        a.face = a.arriveFace; a.arriveFace = null;
        if (a.arriveEmote) {
          this.pop(a.arriveEmote, pos.x, pos.z, a.arriveEmote === '\u2665' ? '#ff8fb0' : '#ffd866', 0.7);
          a.arriveEmote = null;
        }
      }
      let d = a.face - a.group.rotation.y;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      a.group.rotation.y += d * Math.min(1, dt * 10);
    }
  }

  /* ---------------- camera ---------------- */
  private updateCamera(dt: number) {
    const k = Math.min(1, dt * 7);
    this.target.lerp(this.targetGoal, k);
    this.zoom += (this.zoomGoal - this.zoom) * k;
    const azGoal = Math.PI / 4 + this.rotIndex * Math.PI / 2;
    if (Math.abs(azGoal - this.az) > 0.0005) this.shadowDirty = true;
    this.az += (azGoal - this.az) * k;
    const w = this.canvas.clientWidth, h = Math.max(1, this.canvas.clientHeight);
    const aspect = w / h;
    const half = this.zoom / 2;
    const c = this.camera;
    const ins = this.inset, ig = this.insetGoal;
    ins.top += (ig.top - ins.top) * k; ins.bottom += (ig.bottom - ins.bottom) * k;
    ins.left += (ig.left - ins.left) * k; ins.right += (ig.right - ins.right) * k;
    const perPx = this.zoom / h;
    const ox = (ins.left - ins.right) / 2 * perPx, oy = (ins.top - ins.bottom) / 2 * perPx;
    c.left = -half * aspect - ox; c.right = half * aspect - ox; c.top = half + oy; c.bottom = -half + oy;
    const dir = new THREE.Vector3(Math.cos(ELEV) * Math.sin(this.az), Math.sin(ELEV), Math.cos(ELEV) * Math.cos(this.az));
    c.position.copy(this.target).addScaledVector(dir, 80);
    c.lookAt(this.target);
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
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 1) {
      this.downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.dragging = false;
    } else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      this.dragging = true;
    }
  };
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
    const p = this.pointers.get(e.pointerId);
    if (!p) { if (e.pointerType === 'mouse') this.hover(e); return; }
    // a mouse drag whose button-up was swallowed (context menu, lost focus): let go
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      this.pointers.delete(e.pointerId);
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
      return;
    }
    const slop = e.pointerType === 'mouse' ? 6 : 12;
    if (this.downAt && !this.dragging && Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) > slop) this.dragging = true;
    if (this.dragging) this.panBy(dx, dy);
  };
  private onUp = (e: PointerEvent) => {
    const had = this.pointers.delete(e.pointerId);
    if (!had) return;
    if (this.pointers.size === 0) {
      if (!this.dragging && this.downAt && e.type === 'pointerup' && e.button === 0) this.tap(e);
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
    if (!this.ghost || !ui.placing) return;
    this.raycaster.setFromCamera(this.ndc(e), this.camera);
    const hit = this.raycaster.intersectObjects(this.markers.children, false)[0];
    if (!hit) { this.ghost.visible = false; return; }
    const sl = hit.object.userData.slot as Slot;
    this.ghost.visible = true;
    if (sl.kind === 'floor') {
      this.ghost.position.set(sl.x + 0.5, 0, sl.z + 0.5);
      this.ghost.rotation.y = 0;
    } else {
      const side = sl.side!;
      this.ghost.position.set(
        sl.x + 0.5 + DX[side] * (0.5 - WALL_T - 0.01), 1.4, sl.z + 0.5 + DZ[side] * (0.5 - WALL_T - 0.01));
      this.ghost.rotation.y = SIDE_ROT[side];
    }
  }

  private tap(e: PointerEvent) {
    if (!hasState()) return;
    const s = S();
    this.raycaster.setFromCamera(this.ndc(e), this.camera);
    // 1. placing something: a glowing marker places it; a tap on another room looks there instead
    if (ui.placing) {
      const hit = this.raycaster.intersectObjects(this.markers.children, false)[0];
      if (hit) { this.placeAt(hit.object.userData.slot as Slot); return; }
      // fingers are blunt: accept the nearest marker within a small radius
      const r = this.canvas.getBoundingClientRect();
      let best: THREE.Object3D | null = null, bestD = e.pointerType === 'mouse' ? 10 : 26;
      const v = new THREE.Vector3();
      for (const m of this.markers.children) {
        m.getWorldPosition(v).project(this.camera);
        const d = Math.hypot(r.left + (v.x + 1) / 2 * r.width - e.clientX, r.top + (1 - v.y) / 2 * r.height - e.clientY);
        if (d < bestD) { bestD = d; best = m; }
      }
      if (best) { this.placeAt(best.userData.slot as Slot); return; }
      const room = this.roomUnder();
      if (room && s.rooms[room]?.rented && room !== ui.focusRoom) setUi({ focusRoom: room });
      return;
    }
    // 2. a "to let" sign
    const signs = this.sec.children.filter(o => o.userData.rentRoom);
    const signHit = this.raycaster.intersectObjects(signs, false)[0];
    if (signHit) { setUi({ modal: { type: 'rent', roomId: signHit.object.userData.rentRoom as string } }); return; }
    // 3. a piece or decoration
    const hits = this.raycaster.intersectObjects(this.pickables, true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      let visible = true, sel: Selection = null;
      while (o) {
        if (!o.visible) visible = false;
        if (o.userData.sel && !sel) sel = o.userData.sel as Selection;
        o = o.parent;
      }
      if (visible && sel) { setUi({ selected: sel, panel: null }); return; }
    }
    // 4. the floor: focus (or offer to rent) the room under the pointer
    const roomId = this.roomUnder();
    if (roomId) {
      if (!s.rooms[roomId].rented) { setUi({ modal: { type: 'rent', roomId }, selected: null }); return; }
      if (roomId !== ui.focusRoom) { setUi({ focusRoom: roomId, selected: null }); return; }
    }
    if (ui.selected) setUi({ selected: null });
  }

  /** the room whose floor is under the raycaster's current ray */
  private roomUnder(): string | null {
    const ray = this.raycaster.ray;
    if (ray.direction.y >= 0) return null;
    const t = -ray.origin.y / ray.direction.y;
    const x = Math.floor(ray.origin.x + ray.direction.x * t), z = Math.floor(ray.origin.z + ray.direction.z * t);
    const section = building().sections.find(sec => sec.id === ui.sectionId);
    return section ? roomAt(section, x, z) : null;
  }

  private placeAt(sl: Slot) {
    const pl = ui.placing;
    if (!pl) return;
    const placement: Placement = { roomId: sl.roomId, kind: sl.kind, x: sl.x, z: sl.z, side: sl.side };
    if (sl.kind === 'floor') placement.rot = this.rotIndex & 3;      // face the camera
    if (pl.what === 'art' && pl.artId) {
      if (placePiece(pl.artId, placement)) {
        fx.sound?.('place');
        setUi({ placing: null, selected: { type: 'art', artId: pl.artId } });
      }
    } else if (pl.what === 'decor-move' && pl.uid != null) {
      if (moveDecor(pl.uid, placement)) {
        fx.sound?.('place');
        setUi({ placing: null, selected: { type: 'decor', uid: pl.uid } });
      }
    } else if (pl.what === 'decor-new' && pl.decorId) {
      // stay in placing mode so several can be bought in a row
      if (buyDecor(pl.decorId, placement)) {
        const def = DECOR_BY_ID[pl.decorId];
        fx.sound?.('place');
        this.pop('-' + fmt(def.cost), sl.x + 0.5, sl.z + 0.5, '#ff9a8a');
        if (S().money < def.cost) { setUi({ placing: null }); toast('info', 'That was the last one you can afford.'); }
        else this.markersDirty = true;
      }
    }
  }
}

let current: MuseumView | null = null;
export const setView = (v: MuseumView | null) => { current = v; };
export const getView = () => current;
