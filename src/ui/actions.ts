/* what several screens need to do with a piece or a source of pieces */
import { S, ui, setUi } from '../engine/store';
import { hallsBuilt } from '../engine/wing';
import { WING } from '../data/wing';
import { building, needsStand, spotsForArt, stats } from '../engine/game';
import { lotTilesOf, roomAt, roomsIn } from '../engine/layout';
import { DECOR_BY_ID } from '../data/decor';
import type { DecorDef, Purpose } from '../data/types';
import { art } from '../engine/econ';
import { placementKind } from '../data/styles';
import { getView } from '../three/view';
import { openPractice } from '../engine/practice';

/** start putting a piece on show: straight into the player's hand, or to a stand first */
export function putOnShow(artId: string) {
  // look in the room on screen first, then along the rest of the museum
  const s = S(), here = ui.sectionId;
  const order = [here, ...building().sections.map(x => x.id).filter(id => id !== here)];
  const sec = order.find(id => spotsForArt(id, artId).length);
  if (!sec && needsStand(artId)) { setUi({ modal: { type: 'needStand', artId }, panel: null, selected: null }); return; }
  const spots = sec ? spotsForArt(sec, artId) : [];
  const room = spots.some(p => p.roomId === ui.focusRoom) ? ui.focusRoom : spots[0]?.roomId;
  setUi({
    modal: null, panel: null, selected: null,
    ...(sec && room && s.rooms[room] ? { sectionId: sec, focusRoom: room } : {}),
    placing: { what: 'art', kind: placementKind(art(artId)) === 'wall' ? 'wall' : 'floor', artId },
  });
  if (room) getView()?.focus(room);
}

/** take one in hand: it shows in the room, and is bought when Place is pressed */
export function pickUp(d: DecorDef) {
  setUi({ placing: { what: 'decor-new', kind: d.kind, decorId: d.id, rot: 0, back: true }, panel: null, selected: null, modal: null });
}
/** open the drawing board, with the room the museum needs next already picked */
export function startBuild(plan: Purpose | null = null) {
  const want = stats().nextReqs.find(q => !q.met && q.room)?.room ?? null;
  setUi({ build: 'room', plan: plan ?? want, panel: null, selected: null, placing: null, modal: null });
}
/** go to a room and open the things that belong in it */
export function furnish(roomId: string, tab: string | null = null) {
  const r = S().rooms[roomId];
  if (!r) return;
  setUi({ modal: null, build: null, draft: null, placing: null, selected: null, sectionId: r.section, focusRoom: roomId, panel: 'decor', tab });
}
/** a gallery to put things in: the one on screen, or the nearest there is */
export function toGallery(tab: string) {
  const s = S(), is = (id: string) => s.rooms[id]?.purpose === 'exhibit';
  const id = is(ui.focusRoom) ? ui.focusRoom : [...roomsIn(ui.sectionId), ...Object.keys(s.rooms)].find(is);
  if (id) furnish(id, tab);
}
/** a room of this kind: furnish the one there is, or go and build one */
export function roomFor(p: Purpose) {
  const r = Object.values(S().rooms).find(x => x.purpose === p);
  if (r) furnish(r.id);
  else setUi({ modal: null, panel: null, selected: null, placing: null, build: 'room', plan: p });
}
export const placeFor = (decorId: string) => roomFor(DECOR_BY_ID[decorId]?.rooms?.[0] ?? 'exhibit');

/** open the practice room */
export function enterPractice() {
  openPractice();
  const sec = building().sections[0].id;
  setUi({ sectionId: sec, focusRoom: roomsIn(sec)[0], panel: null, selected: null, placing: null, modal: null, build: null, draft: null, hang: false, links: false });
}

/** go and look at a hall that stands, or at the lawn */
export function goToWing() {
  const s = S(), sec = building().sections.find(x => x.id === WING);
  if (!sec) return;
  const first = hallsBuilt(s)[0], at = first ? lotTilesOf(first)[0] : null;
  setUi({ sectionId: WING, focusRoom: at ? roomAt(sec, at.x, at.z) ?? '' : '', panel: null, selected: null, modal: first ? null : { type: 'hall', lotId: WING + '8' } });
}
