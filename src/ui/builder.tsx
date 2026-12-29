/* ============================================================
   BUILDING — the bar of tools, choosing what a room is for, and
   the state of the rooms that are not galleries.
   ============================================================ */
import { useState } from 'react';
import { S, ui, setUi } from '../engine/store';
import type { BuildTool } from '../engine/store';
import { fmt, stats } from '../engine/game';
import { canUndo, doorCost, leaseLot, leaseNow, canLease, lotRent, purposeProblem, renameRoom, setPurpose, undoBuild, wallCost, wouldLeave } from '../engine/build';
import { lotInfo, lotTilesOf, roomGeo } from '../engine/layout';
import { PURPOSES, PURPOSE_IDS } from '../data/rooms';
import { DECOR_BY_ID } from '../data/decor';
import type { Purpose } from '../data/types';
import { Bar, Modal } from './common';
import { Lesson } from './lessons';
import { lessonSeen } from './calm';
import { furnish } from './actions';

const TOOLS: [BuildTool, string, string][] = [
  ['room', '🔲', 'Room'], ['wall', '🧱', 'Wall'], ['door', '🚪', 'Door'], ['erase', '🔨', 'Knock down'], ['move', '✋', 'Look'],
];
export function BuildBar() {
  const [lesson, setLesson] = useState(() => !lessonSeen('build'));
  const tool = ui.build!, d = ui.draft, undo = canUndo();
  const hint: Record<BuildTool, string> = {
    room: `Drag a box on the floor to wall in a room. Tap a room to change its use. ${fmt(wallCost())} a tile.`,
    wall: `Drag along the lines for a straight wall. ${fmt(wallCost())} a tile.`,
    door: `Tap a wall for a doorway, ${fmt(doorCost())}. Tap a doorway to brick it up.`,
    erase: 'Tap or rub out walls you put up. It is free.',
    move: 'Drag to look around.',
  };
  // the lesson sits beside the bar, not in it: the bar's own movement would trap it
  return (<>
    <div className="build-bar">
      <div className={'build-say' + (d ? (d.ok ? ' ok' : ' no') : '')} aria-live="polite">{d ? <b>{d.text}</b> : <span>{hint[tool]}</span>}</div>
      <div className="build-tools">
        {TOOLS.map(([id, ico, label]) => (
          <button key={id} className={tool === id ? 'on' : ''} onClick={() => setUi({ build: id })} aria-pressed={tool === id}>
            <span className="dock-ico">{ico}</span><span className="dock-label">{label}</span>
          </button>
        ))}
        <button className="build-help" onClick={() => setLesson(true)} aria-label="How building works"><span className="dock-ico">?</span></button>
      </div>
      <div className="build-end">
        <button className="btn" disabled={!undo} title={undo ? `Undo ${undo}` : undefined} onClick={undoBuild}>↶ Undo</button>
        <button className="btn primary" onClick={() => setUi({ build: null, draft: null })}>Done</button>
      </div>
    </div>
    {lesson && <Modal onClose={() => setLesson(false)}><Lesson id="build" done={() => setLesson(false)} /></Modal>}
  </>);
}

/** pick what a room is for: the ones open to you as cards, the rest in one line */
function Uses({ roomId, onPick }: { roomId: string; onPick: (p: Purpose) => void }) {
  const s = S(), r = s.rooms[roomId], needed = new Set(stats().nextReqs.filter(q => !q.met && q.room).map(q => q.room));
  const open = PURPOSE_IDS.filter(p => s.level >= PURPOSES[p].level), later = PURPOSE_IDS.filter(p => s.level < PURPOSES[p].level);
  return (
    <>
      <div className="uses">
        {open.map(p => {
          const def = PURPOSES[p], on = r.purpose === p, why = purposeProblem(roomId, p), out = on || why ? null : wouldLeave(roomId, p);
          const leaves = out && [out.pieces ? `${out.pieces} piece${out.pieces === 1 ? '' : 's'} to storage` : '', out.things ? `${out.things} thing${out.things === 1 ? '' : 's'} refunded` : ''].filter(Boolean).join(', ');
          return (
            <button key={p} className={'use' + (on ? ' on' : '') + (needed.has(p) ? ' wanted' : '')} disabled={!!why || on} onClick={() => onPick(p)}>
              <i style={{ background: def.color }}>{def.icon}</i>
              <span>
                <b>{def.name}</b>
                <small>{why ?? def.does}</small>
                {on ? <small>This is its use now</small> : needed.has(p) ? <small className="wanted-text">Needed for level {s.level + 1}</small> : null}
                {leaves ? <small className="bad-text">{leaves}</small> : null}
              </span>
            </button>
          );
        })}
      </div>
      {later.length > 0 && <p className="small muted">Later: {later.map(p => `${PURPOSES[p].icon} ${PURPOSES[p].name} (level ${PURPOSES[p].level})`).join(', ')}.</p>}
    </>
  );
}
export function PurposeModal({ roomId, close }: { roomId: string; close: () => void }) {
  const r = S().rooms[roomId];
  const [made, setMade] = useState<Purpose | null>(null);
  if (!r) return null;
  const building = ui.build !== null;
  if (made) {
    const def = PURPOSES[made];
    return (
      <Modal onClose={close}>
        <div className="event-ico">{def.icon}</div>
        <h2>{r.name}</h2>
        <p>Now it needs:</p>
        <div className="obj-list left">{def.needs.map(n => <span key={n.text} className="obj"><i>○</i><span>{n.text}</span></span>)}</div>
        <div className="row gap8 center wrap">
          <button className="btn big primary" onClick={() => furnish(roomId)}>Furnish it</button>
          <button className="btn big" onClick={close}>Keep building</button>
        </div>
      </Modal>
    );
  }
  const pick = (p: Purpose) => {
    if (!setPurpose(roomId, p)) return;
    if (p === 'exhibit') close();
    else if (building) setMade(p);
    else furnish(roomId);
  };
  return (
    <Modal onClose={close}>
      <h2>{r.purpose ? 'Change what this room is for' : 'What is this room for?'}</h2>
      <p className="muted small">{r.name} · {roomGeo(roomId).tiles.length} tiles</p>
      <Uses roomId={roomId} onPick={pick} />
      <div className="row gap8 center wrap">
        {!building && <button className="btn big" onClick={() => setUi({ modal: null, build: 'room', panel: null, selected: null, focusRoom: roomId })}>Build walls in it</button>}
        <button className="btn big ghost" onClick={close}>{r.purpose ? 'Leave it' : 'Decide later'}</button>
      </div>
    </Modal>
  );
}

/** the top of a room's page: its use, its name, and the way back to the drawing board */
export function RoomHead({ roomId }: { roomId: string }) {
  const r = S().rooms[roomId], [name, setName] = useState<string | null>(null);
  const def = r.purpose ? PURPOSES[r.purpose] : null;
  const save = () => { if (name) renameRoom(roomId, name); setName(null); };
  return (
    <div className="room-head">
      <span className="use-ico" style={{ background: def?.color ?? '#6b7480' }}>{def?.icon ?? '❓'}</span>
      <div className="grow">
        {name === null ? <b>{def?.name ?? 'No use yet'}</b>
          : <input className="input" autoFocus maxLength={24} value={name} aria-label="Room name" onChange={e => setName(e.target.value)} onBlur={save} onKeyDown={e => { if (e.key === 'Enter') save(); }} />}
        <div className="small muted">{roomGeo(roomId).tiles.length} tiles</div>
      </div>
      <button className="btn small" onClick={() => setUi({ modal: { type: 'purpose', roomId } })}>{def ? 'Change use' : 'Choose'}</button>
      <button className="btn small" onClick={() => setName(name === null ? r.name : null)}>Rename</button>
    </div>
  );
}

/** how a working room is doing, or what it still lacks */
export function ServiceState({ roomId, brief }: { roomId: string; brief?: boolean }) {
  const s = S(), q = stats().rooms[roomId], p = s.rooms[roomId]?.purpose;
  if (!q || !p || p === 'exhibit') return null;
  const def = PURPOSES[p];
  const word = q.service > 0.8 ? 'Excellent' : q.service > 0.55 ? 'Good' : q.service > 0.3 ? 'Decent' : 'Basic';
  return (
    <div className="col gap8">
      <div className={'note' + (q.works ? ' good' : '')}><b>{q.works ? `Open · ${word}` : 'Not open yet'}</b> {def.does}</div>
      {!q.works && (
        <div className="obj-list left needs">
          {def.needs.map(n => {
            const m = q.missing.find(x => x.text.startsWith(n.text)), d = DECOR_BY_ID[n.decor[0]];
            return (
              <span key={n.text} className={'obj' + (m ? '' : ' done')}>
                <i>{m ? '○' : '✓'}</i><span>{m?.text ?? n.text}</span>
                {m && d && <button className="btn small primary" disabled={s.money < d.cost || s.level < d.levelReq}
                  onClick={() => setUi({ placing: { what: 'decor-new', kind: d.kind, decorId: d.id, rot: 0 }, panel: null, selected: null })}>Buy · {fmt(d.cost)}</button>}
              </span>
            );
          })}
          {q.missing.filter(m => !m.decor).map(m => <span key={m.text} className="obj"><i>○</i><span>{m.text}</span></span>)}
        </div>
      )}
      {q.works && !brief && (
        <div className="score">
          {([['🧰', 'Equipment', q.gear, '#3f8fd0', q.gear >= 1 ? 'Everything a museum this size needs.' : 'More of its own furniture helps. Bigger museums need more.'],
            ['🪴', 'Decoration', q.furnishing, '#5f9a55', 'Plants, lamps and rugs.'],
            ['💡', 'Floor, walls and light', q.finish, '#f0b23c', 'See Floors in Decorate.'],
            ['🧹', 'Cleanliness', q.clean, '#2f9e63', q.dirt > 0.4 ? 'It needs a janitor.' : 'Clean enough.']] as [string, string, number, string, string][]).map(([ico, n, v, c, note]) => (
            <div key={n} className="score-row"><span className="score-ico">{ico}</span><div className="grow">
              <div className="row"><b className="grow">{n}</b><span className="small">{Math.round(v * 100)}%</span></div>
              <Bar value={v} color={c} /><div className="small muted">{note}</div></div></div>
          ))}
        </div>
      )}
    </div>
  );
}

export function RentModal({ lotId, close }: { lotId: string; close: () => void }) {
  const s = S(), { lot, section } = lotInfo(lotId), ok = canLease(lotId), now = leaseNow(lotId);
  return (
    <Modal onClose={close}>
      <div className="event-ico">🔑</div>
      <h2>{lot.name}</h2>
      <p className="big-num">{fmt(lotRent(lotId))}<small> / week</small></p>
      <p className="muted">{lotTilesOf(lotId).length} tiles of empty floor, to build on as you like. {fmt(now)} today for the rest of this week.</p>
      {!ok && <p className="note">Rent the space next to it first.</p>}
      {ok && s.money < now && <p className="note">You need {fmt(now - s.money)} more.</p>}
      <div className="row gap8 center">
        <button className="btn big primary" disabled={!ok || s.money < now} onClick={() => {
          const id = leaseLot(lotId);
          if (id) setUi({ sectionId: section.id, focusRoom: id, panel: null, selected: null, modal: S().rooms[id]?.purpose ? null : { type: 'purpose', roomId: id } });
        }}>Rent it</button>
        <button className="btn big" onClick={close}>Not now</button>
      </div>
    </Modal>
  );
}
