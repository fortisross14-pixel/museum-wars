/* ============================================================
   SHOWS — picking an idea, hanging it, opening the doors and
   reading the review.
   ============================================================ */
import { memo, useEffect, useState } from 'react';
import type { Brief, Placement, Show, Way } from '../data/types';
import { S, ui, setUi, fx } from '../engine/store';
import {
  ackReview, briefsIn, callOffShow, chooseBrief, clearShowRooms, delayShow, fmt, hasMoved, needsStand, openShow, otherBriefs,
  launchCost, setShowRoom, stats, setSpeed, spotsForArt, storePiece,
} from '../engine/game';
import { art, isHome } from '../engine/econ';
import { centresOf, judgeRoom } from '../engine/gallery';
import { CENTRE_NEEDS, linkIn, pull, yearOf } from '../engine/hang';
import { linkKey, NEW_LINK, PRICE, swapBrief } from '../engine/circuit';
import { WAYS, TECH_BY_ID } from '../data/techniques';
import type { TourDef } from '../data/techniques';
import type { Launch } from '../engine/game';
import { DOORS, OPEN_DAYS, ROOM_NEEDS, SHOW_LEVEL, STARS_AT, gripe, judgeShow, missing, showDue, rivalName, starsAt, wantText } from '../engine/shows';
import type { Door, ShowView } from '../engine/shows';
import { hallOf, roomGeo, roomName } from '../engine/layout';
import { STYLES, TYPE_ICON, placementKind } from '../data/styles';
import { getView } from '../three/view';
import { trying } from '../three/cords';
import { LINK_LOOK } from '../three/chain';
import { ArtThumb, Bar, Modal } from './common';
import { Lesson } from './lessons';
import { lessonSeen } from './calm';
import { Letters, Num } from './motion';
import { Borrow, OwnIdea, Purse, RivalCard, TourCard, TourChoice, WayPick } from './circuit';
import { startBuild } from './actions';

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
const signed = (n: number) => (n > 0 ? '+' + n : n < 0 ? '−' + -n : '±0');
const galleries = () => Object.values(S().rooms).filter(r => r.purpose === 'exhibit');
const Three = ({ n, big }: { n: number; big?: boolean }) => (
  <span className={'star-row' + (big ? ' big' : '')} role="img" aria-label={`${n} of 3 stars`}>
    {[0, 1, 2].map(i => <i key={i} className={i < n ? 'on' : ''} style={{ animationDelay: 0.4 + i * 0.45 + 's' }}>★</i>)}
  </span>
);

/** go and hang it: the pieces laid out below, the clock stopped */
function goHang(roomId?: string) {
  const s = S(), w = s.show;
  if (!w) return;
  const id = roomId ?? w.rooms[0], r = s.rooms[id];
  if (!r) return;
  setUi({ hang: true, links: false, panel: null, selected: null, placing: null, modal: null, build: null, sectionId: r.section, focusRoom: id });
  getView()?.focus(id);
}
const leaveHang = () => setUi({ hang: false, placing: null });

/* ------------------------------------------------------------
   what in the hand would do where it is
   ------------------------------------------------------------ */
export function HangChips({ id }: { id: string }) {
  const s = S(), at = ui.aim?.at;
  if (!at) return null;
  const change = trying(), h = judgeRoom(s, at.roomId, change), now = judgeRoom(s, at.roomId);
  const way = s.rooms[at.roomId]?.way;
  if (way === 'dark') return <span className="hang-chips" aria-live="polite">{h.n > 1 ? <i style={{ background: '#ffb4a8' }}>🔦 Only one piece may be in here</i> : <i style={{ background: '#ffe9a8' }}>🔦 Alone in the dark ×{h.times}</i>}</span>;
  const links = h.ties.filter(t => t.a === id || t.b === id), centre = centresOf(h).includes(id), glass = hallOf(s, at.roomId) === 'glass';
  const robs = !centre && centresOf(now).some(c => c !== id && !centresOf(h).includes(c));
  return (
    <span className="hang-chips" aria-live="polite">
      {centre && <i style={{ background: '#ffe9a8' }}>👑 Centrepiece ×{h.times}</i>}
      {links.map(t => <i key={t.a + t.b} style={{ background: LINK_LOOK[t.kind].color }}>{LINK_LOOK[t.kind].icon} {LINK_LOOK[t.kind].name} +{t.worth}{s.known.includes(linkKey(t.a, t.b, t.kind)) ? '' : <em>new +{NEW_LINK[t.kind]} 💡</em>}</i>)}
      {robs && <i style={{ background: '#ffb4a8' }}>👑 Crowds the centrepiece</i>}
      {!centre && !links.length && !robs && <small>{way !== 'salon' && h.n < CENTRE_NEEDS && h.n > 1 ? `Nothing in common nearby. ${CENTRE_NEEDS - h.n} more up and one can be the centrepiece.` : `Nothing in common with anything within ${glass ? 'two metres' : 'a metre'}.`}</small>}
    </span>
  );
}
/* ------------------------------------------------------------
   HANGING THE SHOW
   ------------------------------------------------------------ */
function Marks({ v, ghost }: { v: number; ghost?: number }) {
  const n = starsAt(v);
  return (
    <div className="hang-score">
      <b><Num value={Math.round(v)} format={q => String(q)} delta /></b>
      <span className="hang-bar" role="img" aria-label={`${Math.round(v)} marks out of 100, ${n} of 3 stars`}>
        {ghost !== undefined && ghost > v && <i className="ghost" style={{ width: ghost + '%' }} />}
        <i style={{ width: (ghost !== undefined ? Math.min(v, ghost) : v) + '%' }} />
        {STARS_AT.map((k, i) => <em key={k} className={i < n ? 'on' : ''} style={{ left: k + '%' }}>★</em>)}
      </span>
    </div>
  );
}
function Wants({ v, next }: { v: ShowView; next?: ShowView }) {
  return (
    <div className="want-list">
      {v.wants.map((w, i) => {
        const q = next?.wants[i] ?? w, turn = q.k > w.k + 0.001 ? ' up' : q.k < w.k - 0.001 ? ' down' : '';
        return <span key={i + (w.met ? 'y' : 'n')} className={'want' + (w.met ? ' met' : '') + turn}><i>{q.met ? '✓' : '○'}</i>{w.text}<small>{q.now}</small></span>;
      })}
    </div>
  );
}

export function HangScreen() {
  const s = S(), w = s.show!, pl = ui.placing, held = pl?.what === 'art' ? pl.artId : undefined;
  const [help, setHelp] = useState(() => !lessonSeen('gallery'));
  const v = judgeShow(s, w), next = held && ui.aim?.at ? judgeShow(s, w, trying()) : undefined;
  return (
    <div className="hang showing">
      <div className="hang-top topbar">
        <button className="hang-x" aria-label="Back to the museum" onClick={leaveHang}>✕</button>
        <Marks v={v.score} ghost={next?.score} />
        <button className="hang-x" aria-label="How it works" onClick={() => setHelp(true)}>?</button>
        <Wants v={v} next={next} />
        <span className="hang-crowd" title="A bare museum draws fewer people">👥 <b><Num value={Math.round(stats().visitors)} format={q => q.toLocaleString('en-US')} delta /></b> a day</span>
      </div>
      <div className="hang-bottom">
        {held ? <InHand id={held} by={next ? Math.round(next.score) - Math.round(v.score) : 0} /> : <Prompt v={v} />}
        <Tray held={held} v={v} />
      </div>
      {help && <Modal onClose={() => setHelp(false)}><Lesson id="gallery" done={() => setHelp(false)} label="Start hanging" /></Modal>}
    </div>
  );
}

function Prompt({ v }: { v: ShowView }) {
  const s = S(), w = s.show!, thin = v.thin[0], n = v.pieces, [ways, setWays] = useState(false);
  const short = thin ? (s.rooms[thin].way === 'dark' ? 1 : ROOM_NEEDS) - Object.keys(v.hangs[thin].each).length : 0;
  const here = s.rooms[ui.focusRoom], able = here?.purpose === 'exhibit' && WAYS.some(id => s.techs.includes(id));
  return (
    <div className="hang-hand">
      <div className="hang-say">
        <b className="one-line">{w.brief.icon} {w.brief.title}</b>
        <small>{short ? `${roomName(thin)} needs ${short} more piece${short > 1 ? 's' : ''}.` : v.stars === 3 ? 'Three stars as it hangs.' : gripe(v)}</small>
      </div>
      <div className="held-keys">
        {able && <button className="btn" aria-label="How this room hangs" onClick={() => setWays(true)}>{here.way ? `${TECH_BY_ID[here.way].icon} ${TECH_BY_ID[here.way].name}` : '🖼️ As usual'}</button>}
        {ways && <Modal onClose={() => setWays(false)}><h2>{roomName(ui.focusRoom)}</h2><WayPick roomId={ui.focusRoom} done={() => setWays(false)} /></Modal>}
        {w.rooms.length > 1 && <button className="btn" onClick={() => goHang(w.rooms[(w.rooms.indexOf(ui.focusRoom) + 1) % w.rooms.length])}>Next room</button>}
        {w.phase === 'prepare' && n > 0 && <button className="btn" onClick={() => { clearShowRooms(); fx.sound?.('tick'); }}>Bare walls</button>}
        {w.phase === 'prepare'
          ? <button className="btn place" disabled={!v.ready} onClick={() => setUi({ modal: { type: 'opening' } })}>Open the doors</button>
          : <button className="btn place" onClick={leaveHang}>Done</button>}
      </div>
    </div>
  );
}

const samePlace = (a: Placement | null | undefined, b: Placement | null | undefined) =>
  !!a && !!b && a.roomId === b.roomId && a.kind === b.kind && (a.kind === 'wall' ? a.x === b.x && a.z === b.z && a.side === b.side && a.row === b.row : a.uid === b.uid && a.slot === b.slot);

function InHand({ id, by }: { id: string; by: number }) {
  const a = art(id), was = S().pieces.find(p => p.artId === id)?.placement ?? null, aim = ui.aim, same = samePlace(was, aim?.at);
  return (
    <div className="hang-hand">
      <span className="held-thumb"><ArtThumb art={a} size={46} /></span>
      <div className="hang-say">
        <b className="one-line">{a.name}</b>
        {aim?.at ? <HangChips id={id} /> : <small className="why">{aim?.why ?? (placementKind(a) === 'slot' ? 'Tap the stand you want it on.' : 'Tap a wall.')}</small>}
      </div>
      <div className="held-keys">
        <button className="btn" onClick={() => setUi({ placing: null })}>Cancel</button>
        {was && <button className="btn" onClick={() => { storePiece(id); setUi({ placing: null }); }}>Take down</button>}
        <button className="btn place" disabled={!aim?.ok || same} onClick={() => getView()?.placeHeld()}>
          {aim?.swap ? 'Swap' : 'Place'}{aim?.at && !same ? ` ${signed(by)}` : ''}
        </button>
      </div>
    </div>
  );
}

/** as many as are worth laying out at once */
const MOST_CARDS = 60;
/** how well a piece suits what is asked for */
function suits(id: string, b: Brief, shown: Set<string>): number {
  const a = art(id);
  let n = 0;
  for (const w of b.wants) {
    if (w.type === 'only' || w.type === 'pieces') n += a.style === w.style ? 2 : 0;
    else if (w.type === 'centre' && w.style) n += a.style === w.style ? 2 : 0;
    else if (w.type === 'fresh') n += shown.has(id) ? 0 : 1;
    else if (w.type === 'stands') n += placementKind(a) === 'slot' ? 1 : 0;
  }
  return n;
}
function Tray({ held, v }: { held?: string; v: ShowView }) {
  const s = S(), w = s.show!, shown = new Set(s.shownIds), up = new Set(Object.values(v.hangs).flatMap(h => Object.keys(h.each)));
  const all = s.pieces.filter(p => isHome(p, s.day)).map(p => ({ id: p.artId, room: p.placement?.roomId ?? null, fit: suits(p.artId, w.brief, shown) }));
  // the order must not jump about while hanging: what the idea asks for first, then what draws most
  all.sort((p, q) => q.fit - p.fit || pull(art(q.id)) - pull(art(p.id)) || (p.id < q.id ? -1 : 1));
  const near = all.filter((p, i) => i < MOST_CARDS || p.id === held);
  return (
    <div className="hang-tray">
      {near.map(p => <Card key={p.id} id={p.id} held={held} hung={up.has(p.id)} from={p.room && !up.has(p.id) ? p.room : null} fit={p.fit > 0} tired={s.tired.includes(p.id)} way={s.rooms[ui.focusRoom]?.way} />)}
      {!near.length && <span className="hang-none">Every piece you own is away.</span>}
    </div>
  );
}
function hold(id: string) {
  if (S().pieces.every(p => p.artId !== id || !p.placement) && needsStand(id) && !spotsForArt(ui.sectionId, id).length) { setUi({ modal: { type: 'needStand', artId: id } }); return; }
  fx.sound?.('tick');
  setUi({ placing: { what: 'art', kind: placementKind(art(id)) === 'wall' ? 'wall' : 'floor', artId: id } });
}
const Card = memo(function Card({ id, held, hung, from, fit, tired, way }: { id: string; way?: Way; held?: string; hung: boolean; from: string | null; fit: boolean; tired: boolean }) {
  const a = art(id), st = STYLES[a.style], kind = held && held !== id ? linkIn(way, art(held), a) : null, look = kind && LINK_LOOK[kind];
  const year = yearOf(a);
  return (
    <button className={'hang-card' + (hung ? ' hung' : '') + (held === id ? ' on' : '')} onClick={() => hold(id)}
      style={look ? { borderColor: look.color, boxShadow: `0 0 0 3px ${look.color}66` } : undefined}
      title={tired ? 'It was the centrepiece last time: only ×2 this time' : undefined}
      aria-label={`${a.name}, ${a.author}, ${a.year}, ${st.name}, draws ${pull(a)}${hung ? ', in the show' : from ? ', now in ' + roomName(from) : ''}${look ? ', ' + look.name.toLowerCase() : ''}${tired ? ', centrepiece last time' : ''}`}>
      <span className={'hang-pull' + (fit ? ' fit' : '')}>{pull(a)}</span>
      {look ? <span className="hang-tie" style={{ background: look.color }}>{look.icon}</span> : tired ? <span className="hang-tie tired">😴</span> : null}
      <ArtThumb art={a} size={58} />
      <b>{year === null ? TYPE_ICON[a.type] : year < 0 ? `${-year} BC` : year}</b>
      <small>{a.author || 'Unknown'}</small>
      <small className="hang-style">{from ? <>📍 {roomName(from)}</> : <><i style={{ background: st.color }} />{st.name}</>}</small>
    </button>
  );
});

/* ------------------------------------------------------------
   THE PANEL
   ------------------------------------------------------------ */
export function Shows() {
  const s = S(), w = s.show;
  const [old, setOld] = useState(false), [help, setHelp] = useState(false);
  if (s.level < SHOW_LEVEL && !w && !s.briefs.length) return <div className="empty">Shows open at level {SHOW_LEVEL}. Someone from the paper will come and see you.</div>;
  return (
    <>
      <Purse />
      {w && <Running w={w} />}
      <RivalCard /><TourCard />
      {(!w || w.phase === 'held') && (s.briefs.length ? <Ideas /> : <div className="empty">Hang {ROOM_NEEDS} pieces and the first ideas will come.</div>)}
      <div className="row gap8 wrap">
        <button className="link" onClick={() => setHelp(true)}>How shows work</button>
        {s.shows.length > 0 && <button className="link" onClick={() => setOld(!old)}>{old ? 'Hide past shows' : `Past shows (${s.shows.length})`}</button>}
      </div>
      {old && <div className="breakdown">{s.shows.slice(-12).reverse().map(q => <div key={q.day + q.key}><span>{q.icon} {q.title} <small className="muted">day {q.day}</small></span><Three n={q.stars} /></div>)}</div>}
      {help && <Modal onClose={() => setHelp(false)}><Lesson id="show" done={() => setHelp(false)} /></Modal>}
    </>
  );
}

function Ideas() {
  const s = S(), [own, setOwn] = useState(false), [pick, setPick] = useState<number | null>(null), wait = briefsIn(), rooms = galleries().length;
  return (
    <>
      <p className="lead"><b>Pick your next show</b></p>
      {s.briefs.map((b, i) => {
        const need = missing(s, b), on = pick === i, no = rooms < b.rooms;
        return (
          <div key={b.key} className={'card idea' + (on ? ' on' : '')}>
            <button className="idea-top" aria-expanded={on} onClick={() => setPick(on ? null : i)}>
              <span className="use-ico">{b.icon}</span>
              <span className="grow"><b>{b.title}</b><small>Up to {fmt(b.money)}{b.rooms > 1 ? ` · ${b.rooms} rooms` : ''}</small></span>
              <span className={'tag-need' + (need.length ? '' : ' ok')}>{need.length ? 'Something to find' : 'You own enough'}</span>
            </button>
            <ul className="idea-wants">{b.wants.map((w, k) => <li key={k}>{wantText(w)}</li>)}</ul>
            {on && <>
              <p className="say">“{b.say}” <small>{b.who}</small></p>
              {need.map(([, t]) => <div key={t} className="note">You need {t}. {b.stretch ? 'Someone may offer it once word gets round.' : ''}</div>)}
              {no ? <button className="btn big" onClick={() => startBuild('exhibit')}>Build another gallery first</button>
                : <button className="btn big primary" onClick={() => { if (chooseBrief(i)) { fx.sound?.('place'); setPick(null); } }}>Choose this show</button>}
              <button className="link" disabled={s.favour < PRICE.swap} onClick={() => { if (swapBrief(i)) setPick(null); }}>Swap this idea · {PRICE.swap} 🤝</button>
            </>}
          </div>
        );
      })}
      {s.shows.length > 0 && <button className="btn wide" onClick={() => setOwn(true)}>🖋️ An idea of your own</button>}
      {own && <OwnIdea close={() => setOwn(false)} />}
      <button className="link" disabled={wait > 0} onClick={otherBriefs}>{wait ? `Other ideas in ${days(wait)}` : 'Ask for other ideas'}</button>
    </>
  );
}

function Running({ w }: { w: Show }) {
  const s = S(), v = judgeShow(s, w), b = w.brief, left = Math.max(0, (w.phase === 'prepare' ? w.opens : w.ends) - s.day), [more, setMore] = useState(false), [ask, setAsk] = useState(false);
  const avg = w.evenings ? w.marks / w.evenings : v.score;
  if (w.phase === 'held') return <div className="card"><b>{b.icon} {b.title}</b><small className="muted">Kept up for {days(left)} more. It still draws half its crowd.</small></div>;
  const offers = s.donations.filter(d => d.forShow).length;
  return (
    <div className="card show-now">
      <div className="idea-top"><span className="use-ico">{b.icon}</span>
        <span className="grow"><b>{b.title}</b><small>{w.phase === 'prepare' ? (left ? `Opens in ${days(left)}` : 'Opening day') : `Open for ${days(left)} more`}</small></span></div>
      <Marks v={w.phase === 'open' ? avg : v.score} />
      <Wants v={v} />
      {w.phase === 'prepare' ? <>
        <div className="room-chips" role="group" aria-label="Rooms for this show">
          {galleries().sort((p, q) => roomGeo(p.id).area - roomGeo(q.id).area).map(r => (
            <button key={r.id} className={w.rooms.includes(r.id) ? 'on' : ''} aria-pressed={w.rooms.includes(r.id)} onClick={() => setShowRoom(r.id)}>{roomName(r.id)} <small>{roomGeo(r.id).area} m²</small></button>
          ))}
        </div>
        <small className="muted">{w.rooms.length < b.rooms ? `Pick ${b.rooms} rooms.` : 'Small rooms are easiest: every piece counts for more.'}</small>
        {offers > 0 && <button className="note linky" onClick={() => setUi({ panel: 'acquire', tab: 'donor' })}>🎁 {offers === 1 ? 'Someone has' : `${offers} people have`} just the thing. Win them over ›</button>}
        {w.lent ? <div className="note good">🤝 On loan for this show: <b>{art(w.lent).name}</b></div>
          : <button className="btn wide" onClick={() => setAsk(true)}>Borrow a masterpiece · {PRICE.borrow} 🤝</button>}
        {ask && <Borrow close={() => setAsk(false)} />}
        <button className="btn big primary" onClick={() => goHang()}>Hang it</button>
        <div className="row gap8">
          <button className="btn grow" disabled={!v.ready} onClick={() => setUi({ modal: { type: 'opening' } })}>Open the doors</button>
          <button className="btn" aria-expanded={more} onClick={() => setMore(!more)}>More…</button>
        </div>
        {more && <Later close={() => setMore(false)} />}
      </> : <>
        <small className="muted">{gripe(v)}</small>
        <button className="btn big primary" onClick={() => goHang()}>Hang it better</button>
        <small className="muted">Every evening is marked. The review is the average.</small>
      </>}
    </div>
  );
}
function Later({ close }: { close: () => void }) {
  const w = S().show;
  if (w?.phase !== 'prepare') return null;
  return (
    <div className="col gap8">
      <button className="btn choice" disabled={w.late} onClick={() => { delayShow(); close(); }}><span>Two more days</span><small>{w.late ? 'It has been put off once already' : 'Costs a little word of mouth'}</small></button>
      <button className="btn choice" onClick={() => { callOffShow(); close(); }}><span>Call it off</span><small>Everything stays where it hangs. People will talk.</small></button>
    </div>
  );
}

/** the show, in the corner of the screen */
export function ShowChip() {
  const s = S(), w = s.show;
  if (!w || w.phase === 'held') return null;
  const v = judgeShow(s, w), left = (w.phase === 'prepare' ? w.opens : w.ends) - s.day, due = showDue(s), bad = v.wants.find(q => !q.met);
  const marks = w.phase === 'open' && w.evenings ? w.marks / w.evenings : v.score;
  return (
    <button className={'chip show' + (due ? ' nudge' : '')} onClick={() => setUi(due ? { modal: { type: 'opening' }, panel: null } : { panel: ui.panel === 'show' ? null : 'show', selected: null })}>
      <span className="chip-ico">{w.brief.icon}</span>
      <span className="chip-body">
        <b>{due ? 'Opening day' : w.phase === 'prepare' ? `Opens in ${days(left)}` : `Show: ${days(left)} left`} <Three n={starsAt(marks)} /></b>
        <small className="one-line">{due ? w.brief.title : bad ? `${bad.text} · ${bad.now}` : 'Everything asked for is there'}</small>
      </span>
    </button>
  );
}

/* ------------------------------------------------------------
   OPENING DAY AND THE REVIEW
   ------------------------------------------------------------ */
const LAUNCH: Record<Launch, [string, string, string]> = {
  quiet: ['🌙', 'Quiet', 'The doors open, and that is that.'],
  posters: ['📌', 'Posters', `+30% visitors for ${OPEN_DAYS} days.`],
  gala: ['🥂', 'Gala', `+30% visitors for ${OPEN_DAYS} days, and +1 Favour if it earns 2 stars.`],
};
export function Opening({ close }: { close: () => void }) {
  const s = S(), w = s.show;
  const [door, setDoor] = useState<Door>('usual'), [launch, setLaunch] = useState<Launch>('quiet');
  if (w?.phase !== 'prepare') return null;
  const v = judgeShow(s, w), up = s.marketingDays > 0, thin = v.thin[0];
  if (!v.ready) return (
    <Modal onClose={close}>
      <div className="event-ico">{w.brief.icon}</div>
      <h2>Not ready to open</h2>
      <p>{thin ? s.rooms[thin].way === 'dark' ? `${roomName(thin)} is dark and empty. It needs its one piece.` : `${roomName(thin)} needs at least ${ROOM_NEEDS} pieces.` : `Pick ${w.brief.rooms} room${w.brief.rooms > 1 ? 's' : ''} for it first.`}</p>
      <div className="col gap8">
        {thin ? <button className="btn big primary" onClick={() => goHang(thin)}>Hang it now</button> : <button className="btn big primary" onClick={() => { close(); setUi({ panel: 'show' }); }}>Pick the rooms</button>}
        <Later close={close} />
      </div>
    </Modal>
  );
  return (
    <Modal onClose={close}>
      <div className="event-ico">{w.brief.icon}</div>
      <h2><Letters text={w.brief.title} /></h2>
      <div className="show-foresee"><Three n={v.stars} big /><small className="muted">as it hangs now</small></div>
      <div className="doors" role="radiogroup" aria-label="Who may come in">
        {(Object.keys(DOORS) as Door[]).map(d => (
          <button key={d} role="radio" aria-checked={door === d} className={door === d ? 'on' : ''} onClick={() => setDoor(d)}>
            <span>{DOORS[d].icon}</span><b>{DOORS[d].name}</b>
          </button>
        ))}
      </div>
      <p className="muted small door-line">{DOORS[door].line}</p>
      <div className="doors" role="radiogroup" aria-label="Opening night">
        {(['quiet', 'posters', 'gala'] as Launch[]).map(l => (
          <button key={l} role="radio" aria-checked={launch === l} className={launch === l ? 'on' : ''} disabled={(l === 'posters' && up) || s.money < launchCost(l)} onClick={() => setLaunch(l)}>
            <span>{LAUNCH[l][0]}</span><b>{LAUNCH[l][1]}</b><small>{l === 'posters' && up ? 'Already up' : l === 'quiet' ? 'Free' : fmt(launchCost(l))}</small>
          </button>
        ))}
      </div>
      <p className="muted small door-line">{LAUNCH[launch][2]}</p>
      <div className="col gap8">
        <button className="btn big primary" onClick={() => {
          if (!openShow(door, launch)) return;
          setUi({ modal: null, hang: false, panel: null, placing: null, selected: null, sectionId: s.rooms[w.rooms[0]].section, focusRoom: w.rooms[0] });
          if (S().speed === 0) setSpeed(1);
          getView()?.focus(w.rooms[0]);
        }}>Open for {days(OPEN_DAYS)}</button>
        <button className="btn big" onClick={() => goHang()}>Keep hanging</button>
      </div>
    </Modal>
  );
}

export function ReviewCard() {
  const r = S().review!, moved = hasMoved();
  useEffect(() => {
    const t = [0, 1, 2].slice(0, r.stars).map(i => setTimeout(() => fx.sound?.('note', i * 2), 400 + i * 450));
    if (r.stars >= 2) t.push(setTimeout(() => { fx.sound?.('cheer'); getView()?.celebrate(r.stars * 14); }, 500 + r.stars * 450));
    return () => t.forEach(clearTimeout);
  }, [r.stars, r.day]);
  const next = (how: 'hold' | 'back' | 'leave' | TourDef['id']) => { ackReview(how); setUi({ panel: 'show', hang: false, selected: null, placing: null, modal: null }); };
  return (
    <Modal>
      <div className="review-head"><small>The review · {r.who}</small></div>
      <h2><Letters text={r.title} /></h2>
      <Three n={r.stars} big />
      <p className="say">“{r.line}”</p>
      <div className="obj-list left">
        {r.wants.map((w, i) => <span key={i} className={'obj' + (w.k >= 0.995 ? ' done' : '')}><i>{w.k >= 0.995 ? '✓' : w.k > 0.3 ? '◐' : '○'}</i><span>{w.text}</span></span>)}
        <span className="obj"><i>🖼</i><span>How it hung<Bar value={r.hang} color="#f0b23c" /></span></span>
      </div>
      <div className="stat-hero">
        <div><b className="big">{r.score}</b><div className="small muted">marks of 100</div></div>
        <div><b className="big">{r.visitors.toLocaleString('en-US')}</b><div className="small muted">visitors</div></div>
        <div><b className="big">{fmt(r.takings)}</b><div className="small muted">at the door</div></div>
      </div>
      <div className={'event-money ' + (r.stars ? 'good' : 'bad')}>{r.money ? `+${fmt(r.money)} · ` : ''}{r.buzz > 0 ? '+' : '−'}{Math.abs(r.buzz)} word of mouth</div>
      {(!!r.favour || !!r.insight) && <div className="note good earned">{!!r.favour && <span>🤝 <b>+{r.favour} Favour</b></span>}{!!r.insight && <span>💡 <b>+{r.insight} Insight</b></span>}</div>}
      {r.versus && <div className={'note' + (r.versus.won ? ' good' : '')}>⚔️ {rivalName(r.versus.id)} had {r.versus.mark} marks, you had {r.versus.mine}. {r.versus.won ? 'Their crowd was yours.' : 'They kept the crowd this time.'}</div>}
      {r.guest && <div className="note good">🎁 {r.guest.donor} loved it, and offers you {art(r.guest.artId).name}.</div>}
      {r.star && <small className="muted">“{art(r.star).name}” was the centrepiece. It needs a rest: next time it counts ×2, not ×4.</small>}
      <div className="col gap8">
        {moved && <button className="btn big primary choice" onClick={() => next('back')}><span>Put the old hang back</span><small>Everything returns to where it was</small></button>}
        <button className={'btn big choice' + (moved ? '' : ' primary')} onClick={() => next('leave')}><span>Leave it as it hangs</span><small>And pick the next show</small></button>
        <TourChoice go={next} />
        <button className="btn big choice" onClick={() => next('hold')}><span>Keep it up another week</span><small>It still draws half its crowd</small></button>
      </div>
    </Modal>
  );
}
