/* what the screens ask about hanging and shows */
import { S, ui } from '../engine/store';
import { judgeRoom } from '../engine/gallery';
import { showDue } from '../engine/shows';
import { trying } from '../three/cords';

/** how many more people a room draws with it there: the same numbers as the cords */
export function pullChange(id: string): number | null {
  const s = S(), at = ui.aim?.at;
  if (!at) return null;
  const change = trying(), was = s.pieces.find(p => p.artId === id)?.placement ?? null, rooms = new Set([at.roomId, ...(was ? [was.roomId] : [])]);
  let d = 0;
  for (const r of rooms) d += judgeRoom(s, r, change).total - judgeRoom(s, r).total;
  return d;
}
/** is opening day waiting for an answer the player has not put off? */
export function openingWaits(): boolean {
  const s = S();
  return showDue(s) && !ui.hang && !ui.build && !ui.placing && ui.dueSeen !== s.show!.opens;
}
