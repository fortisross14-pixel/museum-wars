/* what several screens need to do with a piece or a source of pieces */
import { S, ui, setUi } from '../engine/store';
import { building, needsStand, spotsForArt } from '../engine/game';
import { art } from '../engine/econ';
import { placementKind } from '../data/styles';
import { getView } from '../three/view';

/** start putting a piece on show: straight to the glowing spots, or to a stand first */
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
    ...(sec && room && s.rooms[room]?.rented ? { sectionId: sec, focusRoom: room } : {}),
    placing: { what: 'art', kind: placementKind(art(artId)) === 'wall' ? 'wall' : 'floor', artId },
  });
  if (room) getView()?.focus(room);
}
