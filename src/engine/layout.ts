/* ============================================================
   LAYOUT — pure geometry helpers over building definitions.
   ============================================================ */
import type { BuildingDef, RoomDef, SectionDef, Side, DoorDef } from '../data/types';
import { BUILDINGS } from '../data/buildings';

export const SIDES: Side[] = ['N', 'E', 'S', 'W'];
export const DX: Record<Side, number> = { N: 0, S: 0, E: 1, W: -1 };
export const DZ: Record<Side, number> = { N: -1, S: 1, E: 0, W: 0 };
export const OPP: Record<Side, Side> = { N: 'S', S: 'N', E: 'W', W: 'E' };

export const tkey = (x: number, z: number) => x + ',' + z;
export const wkey = (x: number, z: number, side: Side) => x + ',' + z + ',' + side;

export interface Tile { x: number; z: number; }
export interface WallEdge { x: number; z: number; side: Side; door: DoorDef | null; }

export interface RoomGeo {
  def: RoomDef;
  section: SectionDef;
  tiles: Tile[];
  tileSet: Set<string>;
  walls: WallEdge[];          // every boundary edge, doors included
  doorFront: Set<string>;     // tiles that must stay clear (in front of doors)
  cx: number; cz: number;     // centre, for the camera
  minX: number; maxX: number; minZ: number; maxZ: number;
}

const geoCache = new Map<string, RoomGeo>();
const roomIndex = new Map<string, { building: BuildingDef; section: SectionDef; room: RoomDef }>();
for (const b of BUILDINGS) for (const s of b.sections) for (const r of s.rooms) {
  roomIndex.set(r.id, { building: b, section: s, room: r });
}

export function roomInfo(roomId: string) {
  const info = roomIndex.get(roomId);
  if (!info) throw new Error('unknown room ' + roomId);
  return info;
}

export function roomGeo(roomId: string): RoomGeo {
  const hit = geoCache.get(roomId);
  if (hit) return hit;
  const { room, section } = roomInfo(roomId);
  const tiles: Tile[] = [];
  const tileSet = new Set<string>();
  for (const r of room.rects) {
    for (let x = r.x; x < r.x + r.w; x++) for (let z = r.z; z < r.z + r.d; z++) {
      const k = tkey(x, z);
      if (!tileSet.has(k)) { tileSet.add(k); tiles.push({ x, z }); }
    }
  }
  const walls: WallEdge[] = [];
  const doorFront = new Set<string>();
  for (const t of tiles) for (const side of SIDES) {
    if (tileSet.has(tkey(t.x + DX[side], t.z + DZ[side]))) continue;
    const door = room.doors.find(d => d.x === t.x && d.z === t.z && d.side === side) ?? null;
    walls.push({ x: t.x, z: t.z, side, door });
    if (door) doorFront.add(tkey(t.x, t.z));
  }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const t of tiles) {
    minX = Math.min(minX, t.x); maxX = Math.max(maxX, t.x + 1);
    minZ = Math.min(minZ, t.z); maxZ = Math.max(maxZ, t.z + 1);
  }
  const geo: RoomGeo = {
    def: room, section, tiles, tileSet, walls, doorFront,
    cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, minX, maxX, minZ, maxZ,
  };
  geoCache.set(roomId, geo);
  return geo;
}

/** which room of a section owns the tile, if any */
export function roomAt(section: SectionDef, x: number, z: number): string | null {
  for (const r of section.rooms) if (roomGeo(r.id).tileSet.has(tkey(x, z))) return r.id;
  return null;
}

export function allRooms(b: BuildingDef): RoomDef[] {
  return b.sections.flatMap(s => s.rooms);
}

export function sectionBounds(section: SectionDef) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const r of section.rooms) {
    const g = roomGeo(r.id);
    minX = Math.min(minX, g.minX); maxX = Math.max(maxX, g.maxX);
    minZ = Math.min(minZ, g.minZ); maxZ = Math.max(maxZ, g.maxZ);
  }
  return { minX, maxX, minZ, maxZ };
}

/** the section's street / stair entry: the first door that leads outside */
export function sectionEntry(section: SectionDef): { room: RoomDef; door: DoorDef } | null {
  for (const r of section.rooms) {
    const d = r.doors.find(dd => dd.to === 'outside');
    if (d) return { room: r, door: d };
  }
  return null;
}
