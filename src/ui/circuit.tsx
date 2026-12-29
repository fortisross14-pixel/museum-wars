/* ============================================================
   CIRCUIT — Favour and Insight, and what they buy: a borrowed
   masterpiece, an idea of your own, new ways to hang, a guided
   route. Also a rival's show, and a show on the road.
   ============================================================ */
import { useEffect, useState } from 'react';
import type { Want, Way } from '../data/types';
import { S, ui, setUi, fx } from '../engine/store';
import { fmt, incomeADay } from '../engine/game';
import {
  FAVOUR_MOST, INSIGHT_MOST, PRICE, askAround, borrow, borrowFee, canBring, commission, commissionCost, knows, learn, learnBlock, learnCost,
  setWay, toggleRoute, tourBlock, tourPay, tourPieces, wayBlock,
} from '../engine/circuit';
import { art, nice } from '../engine/econ';
import { ROUTE_MOST, STEP_DOWN, STEP_UP, judgeRoom, routeSteps, starOf } from '../engine/gallery';
import { pull } from '../engine/hang';
import { OWN_WANTS, judgeShow, ownBrief, ownOptions, rivalName, rivalOpen, wantText } from '../engine/shows';
import { roomName } from '../engine/layout';
import { TECHNIQUES, TECH_BY_ID, TOURS, WAYS } from '../data/techniques';
import type { TourDef } from '../data/techniques';
import { LINK_LOOK } from '../three/chain';
import { ArtThumb, Modal, RarityTag, StyleTag } from './common';

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
const pct = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(Math.round(n * 100))}%`;

/** what the museum has besides money */
export function Purse() {
  const s = S(), [open, setOpen] = useState(false);
  return (
    <>
      <button className="purse" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span><b>🤝 Favour</b><span className="pips" role="img" aria-label={`${s.favour} of ${FAVOUR_MOST}`}>{Array.from({ length: FAVOUR_MOST }, (_, i) => <i key={i} className={i < s.favour ? 'on' : ''} />)}</span></span>
        <span><b>💡 Insight</b><em>{Math.floor(s.research.points)}</em></span>
      </button>
      {open && <div className="breakdown purse-more">
        <div><span>🤝 From reviews: 2 stars or more</span><b>keeps to {FAVOUR_MOST}</b></div>
        <div><span>Borrow a masterpiece, or buy a lot before the sale</span><b>{PRICE.borrow}</b></div>
        <div><span>Swap an idea</span><b>{PRICE.swap}</b></div>
        <div><span>💡 From shows, researchers, and links new to you</span><b>keeps to {INSIGHT_MOST}</b></div>
        <div><span>Ways to hang, furniture, an idea of your own</span><button className="link" onClick={() => setUi({ panel: 'museum', tab: 'research' })}>See ›</button></div>
      </div>}
    </>
  );
}

/* --- a rival's show, and a show on the road ----------------------------- */
export function RivalCard() {
  const s = S(), r = s.rival;
  if (!r) return null;
  const on = rivalOpen(s), w = s.show?.phase === 'open' ? s.show : null, mine = w ? Math.round(judgeShow(s, w).score) : null, x = w?.versus;
  return (
    <div className={'card rival' + (on ? ' on' : '')}>
      <div className="idea-top"><span className="use-ico">{r.icon}</span>
        <span className="grow"><b>{rivalName(r.id)}</b><small>“{r.title}” · {on ? `${days(r.until - s.day)} left` : `opens in ${days(r.from - s.day)}`}</small></span>
        <span className="rival-mark"><b>{r.mark}</b><small>marks</small></span></div>
      <small className="muted">{!on ? 'Have a better show open then, and their crowd comes to you.'
        : mine === null ? 'It draws a tenth of your visitors away.' : mine >= r.mark ? 'Yours is better: +15% visitors.' : `You need ${r.mark - mine} more marks to win their crowd.`}
        {x ? ` ${x.nights} evening${x.nights === 1 ? '' : 's'} side by side${x.nights < 3 ? ', 3 make a contest' : ''}.` : ''}</small>
    </div>
  );
}
export function TourCard() {
  const s = S(), t = s.tour;
  if (!t) return null;
  return <div className="card row gap8"><span className="use-ico">🚚</span><div className="grow"><b>“{t.title}” is on the road</b><div className="small muted">{t.ids.length} pieces home in {days(Math.max(1, t.back - s.day))} with {fmt(t.money)}</div></div></div>;
}
export function TourChoice({ go }: { go: (id: TourDef['id']) => void }) {
  const s = S(), [open, setOpen] = useState(false), why = tourBlock();
  if (!knows('tour')) return null;
  if (why) return <button className="btn big choice" disabled><span>Send it on tour</span><small>{why}</small></button>;
  if (!open) return <button className="btn big choice" onClick={() => setOpen(true)}><span>🚚 Send it on tour</span><small>It earns, and your walls stay empty until it is back</small></button>;
  return (
    <div className="tour-list">
      <small className="muted">The {tourPieces().length} pieces that draw most will travel.</small>
      {TOURS.map(t => (
        <button key={t.id} className="btn choice" disabled={s.level < t.level} onClick={() => go(t.id)}>
          <span>{t.icon} {t.name} · {fmt(tourPay(t))}</span><small>{s.level < t.level ? `Level ${t.level}` : `Home in ${days(t.days)}. ${t.note}`}</small>
        </button>
      ))}
    </div>
  );
}

/* --- borrowing a masterpiece --------------------------------------------- */
export function Borrow({ close }: { close: () => void }) {
  const s = S(), w = s.show;
  useEffect(() => { askAround(); }, []);
  if (w?.phase !== 'prepare' || w.lent) return null;
  const list = w.lend ?? [];
  return (
    <Modal onClose={close}>
      <h2>Borrow a masterpiece</h2>
      <p className="muted">Another museum lends it until your show closes. One for each show. It counts for the show, not towards your collection.</p>
      <div className="lots">
        {list.map(id => { const a = art(id), fee = borrowFee(id); return (
          <div key={id} className="lot-row">
            <ArtThumb art={a} size={60} />
            <span className="grow"><b>{a.name}</b><span className="row gap4 wrap"><RarityTag art={a} /><StyleTag art={a} /></span><small className="muted">Draws {pull(a)}</small></span>
            <button className="btn primary" disabled={s.favour < PRICE.borrow || s.money < fee} onClick={() => { if (borrow(id)) { fx.sound?.('good'); close(); } }}>
              {PRICE.borrow} 🤝<small className="btn-sub">+ {fmt(fee)}</small></button>
          </div>); })}
      </div>
      {s.favour < PRICE.borrow && <p className="small bad-text">You have {s.favour} Favour. Reviews of two stars or more bring it.</p>}
      <button className="btn big" onClick={close}>Not now</button>
    </Modal>
  );
}

/* --- an idea of your own ---------------------------------------------------- */
export function OwnIdea({ close }: { close: () => void }) {
  const s = S(), [wants, setWants] = useState<Want[]>([]), cost = commissionCost(), poor = s.research.points < cost;
  const has = (w: Want) => wants.some(q => wantText(q) === wantText(w)), brief = ownBrief(s, wants, incomeADay(s), nice);
  return (
    <Modal onClose={close}>
      <h2>An idea of your own</h2>
      <p className="muted">Pick {OWN_WANTS} things to be judged on. The harder they are, the more it pays.</p>
      <div className="own-list" role="group" aria-label="What to be judged on">
        {ownOptions(s, wants).map(o => {
          const on = has(o.want), no = !on && (o.why !== null || wants.length >= OWN_WANTS);
          return <button key={wantText(o.want)} className={on ? 'on' : ''} aria-pressed={on} disabled={no}
            onClick={() => setWants(on ? wants.filter(q => wantText(q) !== wantText(o.want)) : [...wants, o.want])}>
            <span>{wantText(o.want)}</span><small>{on ? 'Chosen' : o.why ?? '●'.repeat(o.pay >= 1.3 ? 3 : o.pay >= 1 ? 2 : 1)}</small></button>;
        })}
      </div>
      <div className="col gap8">
        <button className="btn big primary" disabled={!brief || poor} onClick={() => { if (commission(wants)) { fx.sound?.('place'); close(); } }}>
          {brief ? `Choose this show · ${cost} 💡` : `Pick ${OWN_WANTS - wants.length || OWN_WANTS} more`}</button>
        <small className="muted center-text">{poor ? `You have ${Math.floor(s.research.points)} Insight of the ${cost} it takes.` : brief ? `Up to ${fmt(brief.money)}${brief.rooms > 1 ? `, across ${brief.rooms} rooms` : ''}` : '\u00a0'}</small>
        <button className="btn big" onClick={close}>Not now</button>
      </div>
    </Modal>
  );
}

/* --- how a room is hung ------------------------------------------------------- */
export function WayPick({ roomId, done }: { roomId: string; done?: () => void }) {
  const s = S(), now = s.rooms[roomId]?.way ?? null;
  const pick = (w: Way | null) => { if (setWay(roomId, w)) done?.(); };
  return (
    <div className="ways" role="radiogroup" aria-label="How this room hangs">
      <button role="radio" aria-checked={now === null} className={now === null ? 'on' : ''} onClick={() => pick(null)}>
        <span>🖼️</span><b>As usual</b><small>Two links each, and a centrepiece ×4.</small></button>
      {WAYS.map(id => {
        const t = TECH_BY_ID[id], why = wayBlock(roomId, id), known = knows(id);
        return <button key={id} role="radio" aria-checked={now === id} className={now === id ? 'on' : ''} disabled={known && why !== null}
          onClick={() => (known ? pick(id) : setUi({ panel: 'museum', tab: 'research', hang: false, placing: null, modal: null }))}>
          <span>{t.icon}</span><b>{t.name}{known ? '' : ' 🔒'}</b><small>{known ? why ?? `${t.gives} ${t.costs}` : 'Learn it with Insight ›'}</small></button>;
      })}
    </div>
  );
}

/* --- the guided route ----------------------------------------------------------- */
export function Route() {
  const s = S(), able = knows('route');
  useEffect(() => { if (!able) return; setUi({ route: true }); return () => setUi({ route: false }); }, [able]);
  if (!able) return null;
  const rooms = Object.values(s.rooms).filter(r => r.purpose === 'exhibit'), steps = routeSteps(s), star = (id: string) => art(starOf(judgeRoom(s, id))!).name;
  return (
    <div className="card">
      <b>🧭 Guided route</b>
      <div className="small muted">Tap rooms in the order to see them, {ROUTE_MOST} at most. The star of each should share something with the next.</div>
      <div className="room-chips" role="group" aria-label="Rooms on the route">
        {rooms.map(r => { const i = s.route.indexOf(r.id); return <button key={r.id} className={i >= 0 ? 'on' : ''} aria-pressed={i >= 0} onClick={() => toggleRoute(r.id)}>{i >= 0 ? `${i + 1} · ` : ''}{roomName(r.id)}</button>; })}
      </div>
      {steps.map(q => <div key={q.from + q.to} className="route-step"><span>{roomName(q.from)} → {roomName(q.to)}<small>{star(q.from)} → {star(q.to)}</small></span>
        <b className={q.kind ? 'good-text' : 'bad-text'}>{q.kind ? `${LINK_LOOK[q.kind].icon} ${LINK_LOOK[q.kind].name} ${pct(STEP_UP)}` : `Nothing in common ${pct(STEP_DOWN)}`}</b></div>)}
    </div>
  );
}

/* --- learning ---------------------------------------------------------------------- */
export function Techniques() {
  const s = S();
  return (
    <>
      <h3>Ways to hang</h3>
      <p className="small muted">{s.bring ? `Bring ${s.bring} you already know, for nothing.` : 'Once learned, they come with you to every museum.'}</p>
      <div className="list">
        {TECHNIQUES.map(t => {
          const have = knows(t.id), why = learnBlock(t.id), free = canBring(t.id), cost = learnCost(t.id);
          return (
            <div key={t.id} className={'card tech' + (have ? ' on' : why ? ' quiet' : '')}>
              <div className="row gap8">
                <span className="big-ico">{t.icon}</span>
                <div className="grow"><b>{t.name}</b><div className="small">{t.gives}</div><div className="small muted">{t.costs}</div></div>
                {have ? <span className="tag">Known</span> : why ? <span className="pill lock">{why}</span>
                  : <button className="btn primary" disabled={!free && s.research.points < cost} onClick={() => learn(t.id)}>{free ? 'Bring it' : `${cost} 💡`}</button>}
              </div>
              {have && <button className="link" onClick={() => setUi(t.id === 'route' ? { panel: 'museum', tab: 'rooms' } : t.id === 'tour' ? { panel: 'show' } : { panel: 'room' })}>
                {t.id === 'route' ? 'Draw up a route ›' : t.id === 'tour' ? 'Offered after a review ›' : `Try it in the ${roomName(ui.focusRoom)} ›`}</button>}
            </div>
          );
        })}
      </div>
    </>
  );
}
