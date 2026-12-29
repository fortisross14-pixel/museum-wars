/* ============================================================
   BUILDING — the bar of tools, choosing what a room is for, and
   the state of the rooms that are not galleries.
   ============================================================ */
import { useState } from 'react';
import { S, ui, setUi } from '../engine/store';
import type { BuildTool } from '../engine/store';
import { fmt, stats } from '../engine/game';
import { canUndo, doorCost, leaseLot, leaseNow, canLease, lotRent, purposeProblem, renameRoom, setPurpose, undoBuild, wallCost, wouldLeave } from '../engine/build';
import { CELL, lotArea, lotInfo, roomGeo } from '../engine/layout';
import { PURPOSES, PURPOSE_IDS } from '../data/rooms';
import { DECOR_BY_ID } from '../data/decor';
import type { Purpose } from '../data/types';
import { Bar, Modal } from './common';
import { Lesson } from './lessons';
import { lessonSeen } from './calm';
import { furnish, pickUp, startBuild } from './actions';

const TOOLS: [BuildTool, string, string][] = [
  ['wall', '🧱', 'Wall'], ['door', '🚪', 'Door'], ['erase', '🔨', 'Knock down'], ['move', '✋', 'Look'],
];
const PER_METRE = () => fmt(wallCost(1 / CELL));
export function BuildBar() {
  const s = S(), [lesson, setLesson] = useState(() => !lessonSeen('build'));
  const tool = ui.build!, d = ui.draft, undo = canUndo(), plan = tool === 'room' ? ui.plan : null, def = plan && PURPOSES[plan];
  const needed = new Set(stats().nextReqs.filter(q => !q.met && q.room).map(q => q.room));
  const hint: Record<BuildTool, string> = {
    room: def ? `${def.name}: drag its size on the floor, ${def.minArea} m² or more. Or tap an empty room.` : 'Which room do you want to make?',
    wall: `Drag along the lines for a straight wall. ${PER_METRE()} a metre.`,
    door: `Tap a wall for a doorway, ${fmt(doorCost())}. Tap a doorway to brick it up.`,
    erase: 'Tap or rub out walls you put up. It is free.',
    move: 'Drag to look around.',
  };
  // the lesson sits beside the bar, not in it: the bar's own movement would trap it
  return (<>
    <div className="build-bar">
      <div className={'build-say' + (d ? (d.ok ? ' ok' : ' no') : '')} aria-live="polite">{d ? <b>{d.text}</b> : <span>{hint[tool]}</span>}</div>
      <div className="build-rooms" role="group" aria-label="Kinds of room">
        {PURPOSE_IDS.map(p => {
          const r = PURPOSES[p], locked = s.level < r.level;
          return (
            <button key={p} disabled={locked} className={(plan === p ? 'on' : '') + (needed.has(p) ? ' wanted' : '')} aria-pressed={plan === p}
              onClick={() => setUi({ build: 'room', plan: p, draft: null })}>
              <i style={{ background: r.color }}>{r.icon}</i><b>{r.name}</b>
              <small>{locked ? `Level ${r.level}` : needed.has(p) ? 'Needed' : `${r.minArea} m²+`}</small>
            </button>
          );
        })}
      </div>
      <div className="build-tools">
        {TOOLS.map(([id, ico, label]) => (
          <button key={id} className={tool === id ? 'on' : ''} onClick={() => setUi({ build: id, plan: null })} aria-pressed={tool === id}>
            <span className="dock-ico">{ico}</span><span className="dock-label">{label}</span>
          </button>
        ))}
        <button className="build-help" onClick={() => setLesson(true)} aria-label="How making a room works"><span className="dock-ico">?</span></button>
      </div>
      <div className="build-end">
        <button className="btn" disabled={!undo} title={undo ? `Undo ${undo}` : undefined} onClick={undoBuild}>↶ Undo</button>
        <button className="btn primary" onClick={() => setUi({ build: null, plan: null, draft: null })}>Done</button>
      </div>
    </div>
    {lesson && <Modal onClose={() => setLesson(false)}><Lesson id="build" done={() => setLesson(false)} /></Modal>}
  </>);
}

/** pick what a room is for: the ones open to you as cards, the rest in one line */
function Uses({ roomId, plan, onPick }: { roomId: string; plan?: Purpose; onPick: (p: Purpose) => void }) {
  const s = S(), r = s.rooms[roomId], needed = new Set(stats().nextReqs.filter(q => !q.met && q.room).map(q => q.room));
  const open = PURPOSE_IDS.filter(p => s.level >= PURPOSES[p].level).sort((a, b) => Number(b === plan) - Number(a === plan)), later = PURPOSE_IDS.filter(p => s.level < PURPOSES[p].level);
  return (
    <>
      <div className="uses">
        {open.map(p => {
          const def = PURPOSES[p], on = r.purpose === p, why = purposeProblem(roomId, p), out = on || why ? null : wouldLeave(roomId, p);
          const leaves = out && [out.pieces ? `${out.pieces} piece${out.pieces === 1 ? '' : 's'} to storage` : '', out.things ? `${out.things} thing${out.things === 1 ? '' : 's'} refunded` : ''].filter(Boolean).join(', ');
          return (
            <button key={p} className={'use' + (on ? ' on' : '') + (needed.has(p) || p === plan ? ' wanted' : '')} disabled={!!why || on} onClick={() => onPick(p)}>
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
export function PurposeModal({ roomId, plan, close }: { roomId: string; plan?: Purpose; close: () => void }) {
  const r = S().rooms[roomId];
  if (!r) return null;
  const pick = (p: Purpose) => {
    if (!setPurpose(roomId, p)) return;
    if (p === 'exhibit' && ui.build) close(); else furnish(roomId);
  };
  return (
    <Modal onClose={close}>
      <h2>{r.purpose ? 'Change what this room is' : 'What will this room be?'}</h2>
      <p className="muted small">{r.name} · {roomGeo(roomId).area} m². You then get the furniture for it.</p>
      <Uses roomId={roomId} plan={plan} onPick={pick} />
      <div className="row gap8 center wrap">
        {!ui.build && <button className="btn big" onClick={() => startBuild()}>Split it into several rooms</button>}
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
        {name === null ? <b>{def?.name ?? 'Empty room'}</b>
          : <input className="input" autoFocus maxLength={24} value={name} aria-label="Room name" onChange={e => setName(e.target.value)} onBlur={save} onKeyDown={e => { if (e.key === 'Enter') save(); }} />}
        <div className="small muted">{roomGeo(roomId).area} m²</div>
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
      <div className={'note' + (q.works ? ' good' : '')}><b>{q.works ? `Open · ${word}` : brief ? 'Still needs' : 'Not open yet'}</b>{!(brief && !q.works) && <> {def.does}</>}
        {brief && !q.works && <span className="chips">{q.missing.map(m => <em key={m.text}>{m.text}</em>)}</span>}</div>
      {!q.works && !brief && (
        <div className="obj-list left needs">
          {def.needs.map(n => {
            const m = q.missing.find(x => x.text.startsWith(n.text)), d = DECOR_BY_ID[n.decor[0]];
            return (
              <span key={n.text} className={'obj' + (m ? '' : ' done')}>
                <i>{m ? '○' : '✓'}</i><span>{m?.text ?? n.text}</span>
                {m && d && <button className="btn small primary" disabled={s.money < d.cost || s.level < d.levelReq}
                  onClick={() => pickUp(d)}>Get one · {fmt(d.cost)}</button>}
              </span>
            );
          })}
          {q.missing.filter(m => !m.decor).map(m => <span key={m.text} className="obj"><i>○</i><span>{m.text}</span></span>)}
        </div>
      )}
      {q.works && !brief && (
        <div className="score">
          {([['🧰', 'Equipment', q.gear, '#3f8fd0', q.gear >= 1 ? 'Everything a museum this size needs.' : 'More of its own furniture helps, and research finds better.'],
            ['🪴', 'Decoration', q.furnishing, '#5f9a55', 'Plants, lamps and rugs.'],
            ['💡', 'Floor, walls and light', q.finish, '#f0b23c', 'See Floors & paint in Decorate.'],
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
      <p className="muted">{lotArea(lotId)} m² of empty floor, to turn into the rooms you want. {fmt(now)} today for the rest of this week.</p>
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
