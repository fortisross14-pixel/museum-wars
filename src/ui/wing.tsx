/* ============================================================
   YOUR WING — the plan of the nine plots, choosing a hall for
   one, what a hall does to a room, and buying from owners.
   ============================================================ */
import { useState } from 'react';
import { S, setUi } from '../engine/store';
import { fmt } from '../engine/game';
import { art, artValue, rentedIds } from '../engine/econ';
import { hallOf, lotInfo, lotsOf, roomName } from '../engine/layout';
import { buildHall, buyPrivate, fades, greatWorks, hallBlock, hallOn, hallPrice, hallsBuilt, nameWing, plotOpen, privateBlock, privatePrice, refitHall, refitPrice, siteBusy } from '../engine/wing';
import { BUILD_DAYS, HALLS, HALL_BY_ID, PRIVATE_DAYS, WING } from '../data/wing';
import type { HallId } from '../data/wing';
import { STYLES, STYLE_IDS } from '../data/styles';
import type { StyleId } from '../data/types';
import { ArtThumb, Modal, RarityTag, StyleTag } from './common';

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** choose a hall for an empty plot, or another kind for one that stands */
export function HallModal({ lotId, close }: { lotId: string; close: () => void }) {
  const s = S(), here = hallOn(lotId), built = !!here && here.ready <= s.day, name = lotInfo(lotId).lot.name;
  const [kind, setKind] = useState<HallId>(HALLS.find(h => h.id !== here?.kind)!.id);
  if (here && !built) return (
    <Modal onClose={close}>
      <div className="event-ico">🏗️</div><h2>{HALL_BY_ID[here.kind].name}</h2>
      <p className="big-num">{days(here.ready - s.day)}<small> to go</small></p>
      <p className="muted">The builders are at work on the {name}.</p>
      <button className="btn big primary" onClick={close}>OK</button>
    </Modal>
  );
  if (!here && !plotOpen(lotId)) return (
    <Modal onClose={close}>
      <div className="event-ico">🌱</div><h2>{name}</h2>
      <p className="muted">{hallsBuilt(s).length ? 'Build on a plot beside one of your finished halls first.' : 'Your wing starts at the Gate Plot, by the street.'}</p>
      <div className="row gap8 center">
        {plotOpen(WING + '8') && <button className="btn big primary" onClick={() => setUi({ modal: { type: 'hall', lotId: WING + '8' } })}>Go to the Gate Plot</button>}
        <button className="btn big" onClick={close}>OK</button>
      </div>
    </Modal>
  );
  const def = HALL_BY_ID[kind], price = built ? refitPrice(def) : hallPrice(def), why = hallBlock(lotId, kind), down = built && kind === 'glass' ? fades(lotId) : 0;
  return (
    <Modal onClose={close}>
      <h2>{built ? `Change the ${HALL_BY_ID[here!.kind].name}` : `Build on the ${name}`}</h2>
      <p className="muted small">{built ? 'Done at once. Everything that may stay, stays.' : `Yours for good. ${days(BUILD_DAYS)} to build, then ${fmt(lotInfo(lotId).lot.rent)} a week to keep up.`}</p>
      <div className="halls">
        {HALLS.filter(h => !built || h.id !== here!.kind).map(h => (
          <button key={h.id} className={'hall' + (h.id === kind ? ' on' : '')} aria-pressed={h.id === kind} onClick={() => setKind(h.id)}>
            <span className="hall-ico">{h.icon}</span>
            <span className="grow"><b>{h.name}</b>{h.id === kind ? <><small className="good-text">+ {h.gives}</small><small className="bad-text">− {h.costs}</small></> : <small className="muted">{h.gives}</small>}</span>
            <b className="hall-price">{fmt(built ? refitPrice(h) : hallPrice(h))}</b>
          </button>
        ))}
      </div>
      {down > 0 && <p className="note">{down === 1 ? 'One picture here goes' : `${down} pictures here go`} to storage.</p>}
      {why && <p className="note">{why === 'Not enough money' ? `You need ${fmt(price - s.money)} more.` : why + '.'}</p>}
      <div className="row gap8 center wrap">
        <button className="btn big primary" disabled={!!why} onClick={() => { if (built ? refitHall(lotId, kind) : buildHall(lotId, kind)) close(); }}>{built ? 'Make it a' : 'Build the'} {def.name} · {fmt(price)}</button>
        <button className="btn big" onClick={close}>Not now</button>
      </div>
    </Modal>
  );
}

/** the wing from above: tap a plot to build, a hall to go there */
export function WingPlan() {
  const s = S(), n = hallsBuilt(s).length, busy = siteBusy();
  return (
    <div className="card col gap8">
      <input className="wing-name" defaultValue={s.wing.name} maxLength={24} placeholder="Name your wing" aria-label="The name of your wing" onBlur={e => nameWing(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      <div className="wing-plan">
        {Array.from({ length: 9 }, (_, i) => WING + (i + 1)).map(id => {
          const h = hallOn(id), done = !!h && h.ready <= s.day, open = plotOpen(id) && !busy;
          return (
            <button key={id} className={'plot' + (done ? ' built' : h ? ' busy' : open ? ' open' : '')} aria-label={lotInfo(id).lot.name + (h ? ', ' + HALL_BY_ID[h.kind].name : '')} onClick={() => setUi({ modal: { type: 'hall', lotId: id } })}>
              <span>{done ? HALL_BY_ID[h!.kind].icon : h ? '🏗️' : open ? '＋' : ''}</span>
              <small>{done ? HALL_BY_ID[h!.kind].name.replace(' Hall', '') : h ? days(h.ready - s.day) : open ? 'Build' : ''}</small>
            </button>
          );
        })}
      </div>
      <div className="small muted">{n ? `${n} of 9 halls` : 'Nine plots, and each hall costs more than the last'}{n < 9 && !busy ? ` · next from ${fmt(hallPrice(HALL_BY_ID.plain))}` : ''}. The street is at the bottom.</div>
    </div>
  );
}

/** on a room's page: the rule of the hall it stands in */
export function HallNote({ roomId }: { roomId: string }) {
  const s = S(), kind = hallOf(s, roomId), lots = lotsOf(roomId);
  if (s.rooms[roomId].section !== WING) return null;
  const def = kind ? HALL_BY_ID[kind] : null;
  return (
    <div className="card"><div className="row gap8">
      <span className="hall-ico">{def?.icon ?? '🧩'}</span>
      <div className="grow"><b>{def?.name ?? 'Halls of different kinds'}</b>
        <div className="small">{def ? def.gives : 'No special rule: put a wall between them, or make them all one kind.'}</div>
        {def && <div className="small muted">{def.costs}</div>}</div>
      <button className="btn" onClick={() => setUi({ modal: { type: 'hall', lotId: lots[0] } })}>Change</button>
    </div></div>
  );
}

/** any great work there is, from whoever owns it */
export function PrivateSale() {
  const s = S(), [style, setStyle] = useState<StyleId | ''>(''), [all, setAll] = useState(false), [most, setMost] = useState(12), [sure, setSure] = useState('');
  const why = privateBlock(), d = s.deal;
  const works = greatWorks().filter(a => !style || a.style === style), near = works.filter(a => privatePrice(a.id) <= s.money), list = all ? works : near;
  return (
    <>
      <p className="small muted">Name a great work. Its owner wants half as much again as it is worth, and it takes {days(PRIVATE_DAYS)} to arrive.</p>
      {d ? <div className="lead quiet"><ArtThumb art={art(d.artId)} size={56} /><span className="grow"><small>On its way: {days(Math.max(1, d.day - s.day))}</small><b>{art(d.artId).name}</b></span></div>
        : why && <div className="lead quiet"><span className="lead-ico">🔒</span><span className="grow"><b>{why}</b></span></div>}
      <div className="row gap8 wrap">
        <div className="tabs grow"><button className={all ? '' : 'on'} onClick={() => setAll(false)}>You can afford ({near.length})</button><button className={all ? 'on' : ''} onClick={() => setAll(true)}>All ({works.length})</button></div>
        <select className="pick" aria-label="Style" value={style} onChange={e => { setStyle(e.target.value as StyleId | ''); setMost(12); }}>
          <option value="">Any style</option>{STYLE_IDS.map(id => <option key={id} value={id}>{STYLES[id].name}</option>)}
        </select>
      </div>
      {!list.length && <div className="empty">{works.length ? `The least of these costs ${fmt(privatePrice(works[works.length - 1].id))}.` : 'None left to buy in this style.'}</div>}
      <div className="list">
        {list.slice(0, most).map(a => {
          const price = privatePrice(a.id), room = rentedIds(s).find(r => s.rooms[r].theme === a.style);
          return (
            <div key={a.id} className="lot-row">
              <ArtThumb art={a} size={56} />
              <span className="grow"><b>{a.name}</b><span className="row gap4 wrap"><RarityTag art={a} /><StyleTag art={a} /></span>{room && <span className="fits">✓ Suits the {roomName(room)}</span>}</span>
              <span className="lot-price"><b>{fmt(price)}</b><small className="worth">worth {fmt(artValue(a))}</small>
                {!why && <button className={'btn' + (sure === a.id ? ' primary glow' : '')} disabled={s.money < price} onClick={() => { if (sure !== a.id) setSure(a.id); else { buyPrivate(a.id); setSure(''); } }}>{sure === a.id ? 'Sign for it' : 'Buy'}</button>}</span>
            </div>
          );
        })}
      </div>
      {list.length > most && <button className="btn wide" onClick={() => setMost(most + 12)}>Show more</button>}
    </>
  );
}
