/* ============================================================
   APP SHELL — canvas, HUD, dock, selection card, modals.
   ============================================================ */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  S, hasState, ui, setUi, fx, dismissToast, expireToasts, setState, saveGame, toast, readProgress,
} from '../engine/store';
import {
  tick, setSpeed, stats, fmt, building, newGame, starterChoices, takeStarter, currentGoal,
  dismissEvent, rentRoom, canRent, moveBuilding, moveCost, sellPiece, storePiece, standContents, standFor,
  loanOut, sellDecor, rotateDecor, owned, autoPlace, checkProgress, loadGame, rentNow, roomRent, newScenario, ackWin,
} from '../engine/game';
import { art, artValue, pieceAppeal, isHome, loanFee, SELL_RATE, nice, THEME_MATCH, THEME_MISS, condFactor } from '../engine/econ';
import * as Game from '../engine/game';
import { ARTIFACTS } from '../data/artifacts';
import { roomGeo, roomInfo } from '../engine/layout';
import { MuseumView, setView, getView } from '../three/view';
import { BUILDING_BY_ID } from '../data/buildings';
import { SCENARIOS, SCENARIO_BY_ID, MAX_STARS } from '../data/scenarios';
import type { Reward } from '../data/scenarios';
import { scenarioOf, objectiveViews, objectiveText, currentStar, requestView } from '../engine/scenario';
import { DECOR_BY_ID } from '../data/decor';
import { STYLES, placementKind, TYPE_ICON, wallSpan, floorSize } from '../data/styles';
import { LEVELS, LEVEL_NAMES, WEEKDAYS, UNLOCK, INTRO } from '../data/world';
import type { Artifact } from '../data/types';
import { ArtThumb, RarityTag, StyleTag, Stars, Bar, Modal, DecorThumb } from './common';
import { useGame } from './useGame';
import { Panel } from './panels';
import { AuctionGame, CharmGame, DigGame } from './minigames';
import { sfx, unlockAudio, isMuted, setMuted } from './sfx';

export default function App() {
  useGame();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [noGL, setNoGL] = useState(false);

  useEffect(() => {
    let view: MuseumView;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off fallback when WebGL is missing
    try { view = new MuseumView(canvasRef.current!); } catch { setNoGL(true); return; }
    setView(view);
    if (import.meta.env.DEV) (window as unknown as { __game: unknown }).__game = { view, S, ui, setUi, stats, G: Game, ARTIFACTS };
    let raf = 0, last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = (now - last) / 1000; last = now;
      if (hasState()) tick(dt);
    };
    raf = requestAnimationFrame(loop);
    const onKey = (e: KeyboardEvent) => {
      if (!hasState() || !S().started || (e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.key === 'Escape') {
        const m = ui.modal;
        if (m && (m.type === 'rent' || m.type === 'move' || m.type === 'settings')) setUi({ modal: null });
        else if (!m) setUi({ placing: null, selected: null, panel: null });
        return;
      }
      if (ui.modal || S().eventCard || S().gameOver) return;      // minigames handle their own keys
      if (e.key === ' ') {
        // a focused button already reacts to Space; do not toggle the clock as well
        if ((e.target as HTMLElement).tagName === 'BUTTON') return;
        e.preventDefault(); setSpeed(S().speed === 0 ? 1 : 0);
      }
      else if (e.key === 'q' || e.key === 'Q') view.rotate(-1);
      else if (e.key === 'e' || e.key === 'E') view.rotate(1);
      else if (e.key >= '1' && e.key <= '3') setSpeed([1, 2, 4][+e.key - 1]);
    };
    window.addEventListener('keydown', onKey);
    fx.sound = sfx;
    const UNLOCK_EVENTS = ['pointerup', 'touchend', 'click', 'keydown'] as const;
    for (const ev of UNLOCK_EVENTS) window.addEventListener(ev, unlockAudio);
    const onHide = () => { if (document.visibilityState === 'hidden' && hasState()) saveGame(); };
    const onLeave = () => { if (hasState()) saveGame(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onLeave);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      for (const ev of UNLOCK_EVENTS) window.removeEventListener(ev, unlockAudio);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onLeave);
      view.dispose(); setView(null);
    };
  }, []);

  const live = hasState();
  const started = live && S().started;
  const panelId = ui.placing ? null : ui.panel, hasSel = !!ui.selected, placing = !!ui.placing;
  const [vw, setVw] = useState(0);
  useEffect(() => {
    const onResize = () => setVw(window.innerWidth * 10000 + window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  useLayoutEffect(() => {
    const view = getView();
    if (!view) return;
    const narrow = window.innerWidth <= 900;
    const top = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
    const panel = document.querySelector('.panel')?.getBoundingClientRect();
    const card = document.querySelector('.sel-card')?.getBoundingClientRect();
    let bottom = 84, right = 0;
    if (panel) { if (narrow) bottom = window.innerHeight - panel.top; else right = window.innerWidth - panel.left; }
    if (card) bottom = Math.max(bottom, window.innerHeight - card.top);
    view.setInsets(top, right, bottom, 0);
  }, [panelId, hasSel, placing, started, vw]);
  if (noGL) {
    return (
      <div className="title-screen"><div className="title-card">
        <h2>3D graphics are switched off</h2>
        <p className="muted">This game needs WebGL. Try another browser, or turn on hardware acceleration.</p>
      </div></div>
    );
  }
  return (
    <div className="app">
      <canvas ref={canvasRef} className="view" />
      {!live && <Title />}
      {live && !started && <StarterPick />}
      {started && <>
        <TopBar />
        <SideInfo />
        <ViewControls />
        {ui.placing ? <PlacingBar /> : <Dock />}
        {ui.panel && !ui.placing && <Panel />}
        {ui.selected && !ui.placing && (
          <SelectionCard key={ui.selected.type === 'art' ? ui.selected.artId : 'd' + ui.selected.uid} />
        )}
        <Modals />
      </>}
      <Toasts />
    </div>
  );
}

/* ------------------------------------------------------------ */
/** drop into a freshly started (or loaded) museum with a clean interface */
function enter(panel: string | null) {
  const b = building();
  setUi({ sectionId: b.sections[0].id, focusRoom: b.sections[0].rooms[0].id, panel, selected: null, placing: null, modal: null });
}

function Title() {
  const [view, setView] = useState<'home' | 'sandbox' | 'campaign'>('home');
  const progress = readProgress();
  const won = SCENARIOS.reduce((n, sc) => n + (progress[sc.id]?.stars ?? 0), 0);
  if (view === 'sandbox') return <SandboxMenu back={() => setView('home')} />;
  if (view === 'campaign') return <CampaignMenu back={() => setView('home')} />;
  return (
    <div className="title-screen">
      <div className="title-card">
        <div className="title-logo">🏛</div>
        <h1>Museum Wars</h1>
        <p className="muted">Start with a tiny shop and two objects. End with a palace.</p>
        <button className="mode-card" onClick={() => setView('campaign')}>
          <span className="mode-ico">🎯</span>
          <span><b>Campaign</b><small>Ten museums, three stars each. {won} of {MAX_STARS} ★ earned.</small></span>
        </button>
        <button className="mode-card" onClick={() => setView('sandbox')}>
          <span className="mode-ico">🧱</span>
          <span><b>Sandbox</b><small>Free play, from the corner shop to the palace.</small></span>
        </button>
      </div>
    </div>
  );
}

function SandboxMenu({ back }: { back: () => void }) {
  const [loaded] = useState(() => loadGame('sandbox'));
  const saved = loaded.status === 'ok' && loaded.state?.started ? loaded.state : null;
  const [name, setName] = useState('');
  const [sure, setSure] = useState(false);
  return (
    <div className="title-screen">
      <div className="title-card">
        <button className="link back" onClick={back}>‹ Back</button>
        <h2>Sandbox</h2>
        <p className="muted">No set goals. Grow at your own pace and climb the rankings.</p>
        {saved && (
          <button className="btn big primary" onClick={() => { setState(saved); enter(null); }}>
            Continue · {saved.museumName} · Day {saved.day}
          </button>
        )}
        {loaded.status === 'bad' && <p className="note">A saved museum was found but could not be read.</p>}
        <input className="input" placeholder="Name your museum" maxLength={28} value={name}
          onChange={e => setName(e.target.value)} />
        {saved && sure ? (
          <button className="btn big danger" onClick={() => newGame(name)}>Replace {saved.museumName}?</button>
        ) : (
          <button className={'btn big' + (saved ? '' : ' primary')}
            onClick={() => (saved ? setSure(true) : newGame(name))}>New museum</button>
        )}
      </div>
    </div>
  );
}

const StarRow = ({ n, big }: { n: number; big?: boolean }) => (
  <span className={'star-row' + (big ? ' big' : '')}>
    {[0, 1, 2].map(i => <i key={i} className={i < n ? 'on' : ''}>★</i>)}
  </span>
);
const rewardText = (r: Reward) => [
  r.money ? fmt(r.money) : '', r.buzz ? `+${r.buzz} word of mouth` : '', r.piece ? 'a gift for the collection' : '',
].filter(Boolean).join(' · ');

function CampaignMenu({ back }: { back: () => void }) {
  const [pick, setPick] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const progress = readProgress();
  const start = (id: string) => {
    newScenario(id);
    if (S().started) enter('collection');
  };
  if (pick) {
    const sc = SCENARIO_BY_ID[pick];
    const b = BUILDING_BY_ID[sc.buildingId];
    const earned = progress[sc.id]?.stars ?? 0;
    const loaded = loadGame('scenario', sc.id);
    const saved = loaded.status === 'ok' && loaded.state?.started && !loaded.state.gameOver ? loaded.state : null;
    return (
      <div className="title-screen">
        <div className="title-card story">
          <button className="link back" onClick={() => { setPick(null); setSure(false); }}>‹ Museums</button>
          <div className="title-logo">{sc.icon}</div>
          <h2>{sc.name}</h2>
          <StarRow n={earned} big />
          <p className="muted">{b.name} · start with {fmt(sc.money)}</p>
          {sc.rules && <p className="note">{sc.rules.note}</p>}
          <div className="chapters">
            {sc.stars.map((st, i) => (
              <div key={i} className={'chapter' + (i < earned ? ' done' : '')}>
                <b><i>{i < earned ? '★' : '☆'}</i> {st.title}</b>
                {st.objectives.map((o, j) => <span key={j}>{objectiveText(o)}</span>)}
                <small>Reward: {rewardText(st.reward)}</small>
              </div>
            ))}
          </div>
          {saved && (
            <button className="btn big primary" onClick={() => { setState(saved); enter(null); }}>
              Continue · day {saved.day}
            </button>
          )}
          {saved && !sure && <button className="btn big" onClick={() => setSure(true)}>Start over</button>}
          {saved && sure && <button className="btn big danger" onClick={() => start(sc.id)}>Replace the saved museum?</button>}
          {!saved && <button className="btn big primary" onClick={() => start(sc.id)}>{earned ? 'Play again' : 'Start'}</button>}
          <p className="small muted">One star opens the next museum. Stars you have earned are kept.</p>
        </div>
      </div>
    );
  }
  return (
    <div className="title-screen">
      <div className="title-card wide">
        <button className="link back" onClick={back}>‹ Back</button>
        <h2>Campaign</h2>
        <p className="muted">Each museum has three chapters. Earn a star to open the next one; come back any time for the rest.</p>
        <div className="scen-grid">
          {SCENARIOS.map((sc, i) => {
            const earned = progress[sc.id]?.stars ?? 0;
            const open = i === 0 || (progress[SCENARIOS[i - 1].id]?.stars ?? 0) >= 1 || earned > 0;
            return (
              <button key={sc.id} className={'scen' + (open ? '' : ' locked')} disabled={!open} onClick={() => setPick(sc.id)}>
                <span className="scen-ico">{open ? sc.icon : '🔒'}</span>
                <span className="grow">
                  <b>{i + 1}. {sc.name}</b>
                  <small>{open ? sc.brief : 'Earn a star in the museum before it.'}</small>
                </span>
                {open && <StarRow n={earned} />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function StarterPick() {
  const [page, setPage] = useState(0);
  const [round, setRound] = useState(0);
  const [choices, setChoices] = useState<Artifact[]>(() => starterChoices(0));
  const choose = (a: Artifact) => {
    if (round === 0) {
      takeStarter(a.id, false);
      setRound(1);
      setChoices(starterChoices(1));
    } else {
      takeStarter(a.id, true);
      enter('collection');
    }
  };
  if (page < INTRO.length) {
    const c = INTRO[page];
    return (
      <div className="title-screen">
        <div className="title-card story">
          <div className="title-logo">{c.icon}</div>
          <h2>{c.title}</h2>
          <p className="story-text">{c.text}</p>
          <div className="dots">{INTRO.map((_, i) => <i key={i} className={i === page ? 'on' : ''} />)}</div>
          <button className="btn big primary" onClick={() => setPage(page + 1)}>
            {page === INTRO.length - 1 ? 'Open the trunk' : 'Next'}
          </button>
          <button className="link center-text" onClick={() => setPage(INTRO.length)}>Skip</button>
        </div>
      </div>
    );
  }
  return (
    <div className="title-screen">
      <div className="title-card wide">
        <h2>{round === 0 ? 'Aunt Odile\u2019s trunk' : 'One more, from the attic'}</h2>
        <p className="muted">{round === 0
          ? 'Three things survived. Bram says you may keep one; the rest are promised elsewhere.'
          : 'Under a dust sheet, three more. Choose a companion piece.'}</p>
        <div className="starter-row">
          {choices.map(a => (
            <button key={a.id} className="starter" onClick={() => choose(a)}>
              <ArtThumb art={a} size={112} />
              <span className="starter-text">
                <b>{a.name}</b>
                <span className="muted small">{a.author === 'Unknown' ? a.year : a.author}</span>
                <span className="row gap4 wrap starter-tags"><RarityTag art={a} /><StyleTag art={a} /></span>
                <span className="small starter-how">{a.type === 'Painting' ? 'Hangs on a wall' : 'Stands on a pedestal'}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ */
function TopBar() {
  const s = S();
  const st = stats();
  const level = Math.max(s.level, st.level);
  const lvFloor = LEVELS[level - 1], lvNext = LEVELS[level];
  const prog = lvNext ? (st.prestige - lvFloor) / (lvNext - lvFloor) : 1;
  const daysToRent = 7 - ((s.day - 1) % 7);
  const rentWarn = s.money < st.rent && daysToRent <= 2;
  return (
    <div className="topbar">
      <button className="tb-block tb-name" onClick={() => { if (!ui.placing) setUi({ panel: ui.panel === 'museum' ? null : 'museum', selected: null }); }}>
        <span className="tb-title">{s.museumName}</span>
        <span className="tb-sub">Lv {level}<span className="lvname"> · {LEVEL_NAMES[level - 1]}</span></span>
        <Bar value={prog} color="#f0b23c" />
      </button>
      <div className="tb-stats">
        <div className={'tb-stat' + (s.money < 0 ? ' bad' : '')} title="Money"><i>💰</i><b>{fmt(s.money)}</b></div>
        <div className="tb-stat" title="Visitors today"><i>👥</i><b>{s.today.visitors.toLocaleString('en-US')}</b></div>
        <div className="tb-stat" title="Prestige"><i>⭐</i><b>{Math.round(st.prestige).toLocaleString('en-US')}</b></div>
        <div className={'tb-stat tb-rent' + (rentWarn || s.rentStrikes > 0 ? ' bad' : '')} title="Weekly rent">
          <i>🏠</i><b>{fmt(st.rent)}</b><small>in {daysToRent}d</small>
          {s.rentStrikes > 0 && <em className="strikes">⚠ {s.rentStrikes}/3</em>}
        </div>
      </div>
      <div className="tb-time">
        <div className="tb-day">
          <b>Day {s.day}</b> <span>{WEEKDAYS[(s.day - 1) % 7]}</span>
          <Bar value={s.clock} color="#5aa9e6" />
        </div>
        <div className="speed">
          {[0, 1, 2, 4].map(v => (
            <button key={v} className={s.speed === v ? 'on' : ''} onClick={() => setSpeed(v)}
              aria-label={v === 0 ? 'Pause' : 'Speed ' + v}>
              {v === 0 ? <span className="pause-ico" /> : '▶'.repeat(v === 4 ? 3 : v)}
            </button>
          ))}
        </div>
        <button className="icon-btn" onClick={() => setUi({ modal: { type: 'settings' } })} aria-label="Menu">☰</button>
      </div>
    </div>
  );
}

/** left column: the current goal, the focused room, floors / wings */
function SideInfo() {
  const s = S();
  const st = stats();
  const goal = currentGoal();
  const b = building();
  const rs = st.rooms[ui.focusRoom];
  const room = s.rooms[ui.focusRoom];
  const [open, setOpen] = useState(false);
  const [reqOpen, setReqOpen] = useState(false);
  const sc = scenarioOf(s);
  const star = currentStar(s);
  const objs = sc ? objectiveViews(s, st) : [];
  const req = requestView(s, st);
  return (
    <div className="side-info">
      {sc && (
        <button className="chip goal objectives" onClick={() => setOpen(!open)}>
          <span className="chip-ico">{star ? '🎯' : '🏆'}</span>
          <span className="chip-body">
            <b>{star ? star.title : 'All three stars earned'} <StarRow n={s.sc.star} /></b>
            {(open ? objs : objs.filter(o => !o.done).slice(0, 1)).map((o, i) => (
              <span key={i} className={'obj' + (o.done ? ' done' : '')}>
                <i>{o.done ? '✓' : '○'}</i>
                <span>{o.text}{!o.done && <small> · {o.now}</small>}
                  {!o.done && <Bar value={o.progress} color="#f0b23c" />}</span>
              </span>
            ))}
            {star && !open && objs.length > 1 && <small>{objs.filter(o => o.done).length} of {objs.length} done · tap to see all</small>}
            {star && open && <small>Reward: {rewardText(star.reward)}</small>}
          </span>
        </button>
      )}
      {req && s.request && (
        <button className="chip request" onClick={() => setReqOpen(!reqOpen)}>
          <span className="chip-ico">{s.request.icon}</span>
          <span className="chip-body">
            <b>{s.request.who} <em>· {req.daysLeft} day{req.daysLeft === 1 ? '' : 's'} left</em></b>
            {reqOpen && <small>{s.request.text}</small>}
            <span className="obj"><span>{req.text}<small> · {req.now}</small><Bar value={req.progress} color="#5aa9e6" /></span></span>
            {reqOpen && <small>Reward: {[s.request.reward.money ? fmt(s.request.reward.money) : '', s.request.reward.buzz ? `+${s.request.reward.buzz} word of mouth` : ''].filter(Boolean).join(' · ')}</small>}
          </span>
        </button>
      )}
      {!sc && goal && (
        <button className="chip goal" onClick={() => setOpen(!open)}>
          <span className="chip-ico">🎯</span>
          <span className="chip-body">
            <b>{goal.text}</b>
            {open && <small>{goal.hint} Reward {fmt(goal.reward)}.</small>}
          </span>
        </button>
      )}
      {s.speed === 0 && s.day === 1 && s.clock === 0 && st.displayed >= 1 && (
        <button className="chip nudge" onClick={() => setSpeed(1)}>
          <span className="chip-ico">▶</span><span className="chip-body"><b>Open the doors</b></span>
        </button>
      )}
      {rs && room && (
        <button className="chip room" onClick={() => { if (!ui.placing) setUi({ panel: ui.panel === 'room' ? null : 'room', selected: null }); }}>
          <span className="chip-ico">{room.theme ? STYLES[room.theme].icon : '🚪'}</span>
          <span className="chip-body">
            <b>{roomInfo(ui.focusRoom).room.name}</b>
            <small>{room.theme ? STYLES[room.theme].name : 'Mixed'} · <Stars value={rs.stars} /></small>
          </span>
        </button>
      )}
      {b.sections.length > 1 && (
        <div className="sections">
          {b.sections.map(sec => (
            <button key={sec.id} className={ui.sectionId === sec.id ? 'on' : ''}
              onClick={() => setUi({ sectionId: sec.id, focusRoom: sec.rooms[0].id, selected: null })}>
              {sec.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const Ico = ({ d, flip }: { d: string; flip?: boolean }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4"
    strokeLinecap="round" strokeLinejoin="round" style={flip ? { transform: 'scaleX(-1)' } : undefined}><path d={d} /></svg>
);
const ROTATE = 'M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5';

function ViewControls() {
  return (
    <div className="view-controls">
      <button onClick={() => getView()?.rotate(-1)} aria-label="Rotate left"><Ico d={ROTATE} flip /></button>
      <button onClick={() => getView()?.rotate(1)} aria-label="Rotate right"><Ico d={ROTATE} /></button>
      <button onClick={() => getView()?.zoomBy(0.8)} aria-label="Zoom in"><Ico d="M12 5v14M5 12h14" /></button>
      <button onClick={() => getView()?.zoomBy(1.25)} aria-label="Zoom out"><Ico d="M5 12h14" /></button>
      <button onClick={() => getView()?.fitAll()} aria-label="See everything"><Ico d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></button>
    </div>
  );
}

function Dock() {
  const s = S();
  const stored = s.pieces.filter(p => !p.placement && isHome(p, s.day)).length;
  const market = s.sales.length + s.donations.length + s.loanRequests.length
    + s.expeditions.filter(e => e.returnDay <= s.day).length;
  const items: [string, string, string, number][] = [
    ['collection', '🖼', 'Collection', stored],
    ['decor', '🪴', 'Decorate', 0],
    ['acquire', '🔨', 'Acquire', market],
    ['museum', '🏛', 'Museum', 0],
    ['rank', '🏆', 'Rankings', 0],
  ];
  return (
    <div className="dock">
      {items.map(([id, ico, label, badge]) => (
        <button key={id} className={ui.panel === id ? 'on' : ''}
          onClick={() => setUi({ panel: ui.panel === id ? null : id, selected: null })}>
          <span className="dock-ico">{ico}</span>
          <span className="dock-label">{label}</span>
          {badge > 0 && <span className="badge">{badge}</span>}
        </button>
      ))}
    </div>
  );
}

function PlacingBar() {
  const pl = ui.placing!;
  const s = S();
  const def = pl.what === 'art' ? null : DECOR_BY_ID[pl.decorId ?? s.decor.find(d => d.uid === pl.uid)?.decorId ?? ''];
  const a = pl.what === 'art' ? art(pl.artId!) : null;
  const name = a ? a.name : def?.name ?? '';
  const stand = a && placementKind(a) === 'slot' ? standFor(a) : null;
  // furniture that is not square can be turned before it is put down
  const turnable = (def && def.kind === 'floor' && def.size && def.size[0] !== def.size[1]);
  const hint = a
    ? (stand ? `Tap a glowing slot in a ${floorSize(a) === 'large' ? 'plinth' : 'stand or case'}, or a floor spot to add a ${stand.name.toLowerCase()} (${fmt(stand.cost)}).`
      : `Tap a glowing wall spot${wallSpan(a) > 1 ? ` (needs ${wallSpan(a)} spaces)` : ''}. Rotate the view for other walls.`)
    : pl.kind === 'wall' ? 'Tap a glowing wall spot. Rotate the view for other walls.'
      : `Tap a glowing floor spot${def?.size ? ` (${def.size[0]}×${def.size[1]} tiles)` : ''}.`;
  return (
    <div className="placing-bar">
      <div>
        <b>{pl.what === 'decor-new' ? 'Buying' : 'Placing'}: {name}</b>
        <small>{hint}</small>
      </div>
      <div className="row gap6">
        {turnable && <button className="btn" onClick={() => setUi({ placing: { ...pl, rot: ((pl.rot ?? 0) + 1) % 4 } })}>Turn</button>}
        <button className="btn" onClick={() => setUi({ placing: null })}>{pl.what === 'decor-new' ? 'Done' : 'Cancel'}</button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ */
function SelectionCard() {
  const sel = ui.selected!;
  const s = S();
  const [mode, setMode] = useState<'main' | 'loan' | 'sell'>('main');
  const [more, setMore] = useState(false);
  const close = () => setUi({ selected: null });

  if (sel.type === 'decor') {
    const d = s.decor.find(x => x.uid === sel.uid);
    const def = d && DECOR_BY_ID[d.decorId];
    if (!d || !def) return null;
    const held = def.slots ? standContents(d.uid) : [];
    const what = def.cat === 'display' ? `Holds ${def.slots} ${def.holds} piece${def.slots === 1 ? '' : 's'}`
      : def.cat === 'comfort' ? `+${def.points} seating` : def.cat === 'hygiene' ? `+${def.points} hygiene`
        : def.points ? `+${def.points} decoration` : '';
    return (
      <div className="sel-card">
        <button className="x" aria-label="Close" onClick={close}>✕</button>
        <div className="row gap8">
          <DecorThumb def={def} />
          <div className="grow">
            <b>{def.name}</b>
            <div className="muted small">{def.blurb}</div>
            {what && <div className="small">{what}</div>}
          </div>
        </div>
        {def.slots ? (
          <div className="slots">
            {held.map((hp, i) => hp
              ? <button key={i} className="slot" onClick={() => setUi({ selected: { type: 'art', artId: hp.artId } })}><ArtThumb art={art(hp.artId)} size={44} /></button>
              : <span key={i} className="slot empty">empty</span>)}
          </div>
        ) : null}
        <div className="row gap6 wrap">
          <button className="btn primary" onClick={() => setUi({ placing: { what: 'decor-move', kind: def.kind, uid: d.uid, rot: d.placement.rot ?? 0 }, panel: null })}>Move</button>
          {def.kind === 'floor' && <button className="btn" onClick={() => rotateDecor(d.uid)}>Turn</button>}
          <button className="btn" onClick={() => { sellDecor(d.uid); close(); }}>Sell {fmt(Math.round(def.cost / 2))}</button>
        </div>
      </div>
    );
  }

  const p = owned(sel.artId);
  if (!p) return null;
  const a = art(sel.artId);
  const home = isHome(p, s.day);
  const room = p.placement ? s.rooms[p.placement.roomId] : null;
  const factor = room?.theme ? (a.style === room.theme ? THEME_MATCH : THEME_MISS) : 1;
  const value = artValue(a);
  const startPlace = () => setUi({ placing: { what: 'art', kind: placementKind(a) === 'wall' ? 'wall' : 'floor', artId: a.id }, panel: null });
  const cond = Math.round(p.cond ?? 100);
  const needs = placementKind(a) === 'wall' ? (wallSpan(a) > 1 ? `${wallSpan(a)} wall spaces` : '1 wall space')
    : floorSize(a) === 'large' ? 'needs a plinth' : 'pedestal or case';
  return (
    <div className="sel-card">
      <button className="x" aria-label="Close" onClick={close}>✕</button>
      <div className="row gap8">
        <ArtThumb art={a} size={84} />
        <div className="grow">
          <b className="sel-name">{a.name}</b>
          <div className="muted small">{a.author === 'Unknown' ? '' : a.author + ' · '}{a.year}</div>
          <div className="row gap4 wrap"><RarityTag art={a} /><StyleTag art={a} /></div>
          <div className="small sel-nums">
            <span>⭐ {Math.round(pieceAppeal(a) * factor * condFactor(p.cond))}{factor > 1 ? ' ▲' : factor < 1 ? ' ▼' : ''}</span>
            <span>💰 {fmt(value)}</span>
            <span>{TYPE_ICON[a.type]} {needs}</span>
          </div>
          <div className={'cond' + (cond < 60 ? ' low' : '')}><span>Condition {cond}%</span><Bar value={cond / 100} color={cond < 60 ? '#d8453f' : '#2f9e63'} /></div>
        </div>
      </div>
      {mode === 'main' && (more
        ? <div className="small muted">{a.description}</div>
        : <button className="link" onClick={() => setMore(true)}>About this piece</button>)}
      {p.returnDay && <div className="note">On loan from {p.lender} · goes back in {p.returnDay - s.day} days</div>}
      {!home && <div className="note">Away at {p.awayTo} · back in {p.awayUntil! - s.day} days</div>}
      {mode === 'main' && home && (
        <div className="row gap6 wrap">
          <button className="btn primary" onClick={startPlace}>{p.placement ? 'Move' : 'Place'}</button>
          {p.placement && <button className="btn" onClick={() => storePiece(a.id)}>Store</button>}
          {!p.returnDay && <button className="btn" onClick={() => {
            if (s.level < UNLOCK.loans) toast('info', `Renting out pieces unlocks at level ${UNLOCK.loans}.`);
            else setMode('loan');
          }}>Rent out</button>}
          {!p.returnDay && <button className="btn" onClick={() => setMode('sell')}>Sell</button>}
        </div>
      )}
      {mode === 'loan' && (
        <div className="col gap6">
          <div className="small muted">Another museum borrows it and pays up front. It earns nothing here meanwhile.</div>
          <div className="row gap6 wrap">
            {[5, 10, 20].map(d => (
              <button key={d} className="btn" onClick={() => { loanOut(a.id, d); close(); }}>
                {d} days · {fmt(loanFee(a, d))}
              </button>
            ))}
            <button className="btn ghost" onClick={() => setMode('main')}>Back</button>
          </div>
        </div>
      )}
      {mode === 'sell' && (
        <div className="row gap6 wrap center">
          <span className="small">Sell for good?</span>
          <button className="btn danger" onClick={() => { sellPiece(a.id); close(); }}>Sell {fmt(nice(value * SELL_RATE))}</button>
          <button className="btn ghost" onClick={() => setMode('main')}>Keep</button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ */
function Modals() {
  const s = S();
  const m = ui.modal;
  const close = () => setUi({ modal: null });
  if (s.gameOver) {
    return (
      <Modal>
        <div className="event-ico">📦</div>
        <h2>Evicted</h2>
        <p>Three weeks of unpaid rent. The landlord changed the locks on day {s.day}.</p>
        <p className="muted">You welcomed {s.lifetimeVisitors.toLocaleString('en-US')} visitors.</p>
        <button className="btn big primary" onClick={() => {
          setUi({ panel: null, selected: null, placing: null, modal: null });
          if (s.mode === 'scenario' && s.scenarioId) { newScenario(s.scenarioId); if (S().started) enter('collection'); }
          else newGame(s.museumName);
        }}>{s.mode === 'scenario' ? 'Try again' : 'Start again'}</button>
        <button className="btn big" onClick={() => { setUi({ panel: null, selected: null, placing: null, modal: null }); setState(null); }}>Main menu</button>
      </Modal>
    );
  }
  const scn = scenarioOf(s);
  if (scn && !s.sc.seen && s.sc.star > 0) {
    const got = scn.stars[s.sc.star - 1];
    const upcoming = scn.stars[s.sc.star];
    const nextScn = SCENARIOS[SCENARIOS.findIndex(x => x.id === scn.id) + 1];
    const giftId = s.sc.counters.gift ? String(s.sc.counters.gift).padStart(4, '0') : '';
    const gift = giftId && owned(giftId) ? art(giftId) : null;
    const leave = (then: () => void) => { ackWin(); setUi({ panel: null, selected: null, placing: null, modal: null }); then(); };
    return (
      <Modal>
        <StarRow n={s.sc.star} big />
        <h2>{got.title}</h2>
        <p>{got.done}</p>
        {(got.reward.money || got.reward.buzz) && (
          <div className="event-money good">
            {[got.reward.money ? '+' + fmt(got.reward.money) : '', got.reward.buzz ? `+${got.reward.buzz} word of mouth` : ''].filter(Boolean).join(' · ')}
          </div>
        )}
        {gift && <div className="row center gap8"><ArtThumb art={gift} size={84} /><div className="col gap4"><b>{gift.name}</b><RarityTag art={gift} /></div></div>}
        <p className="muted small">Day {s.day}. {s.sc.star === 1 && nextScn ? `${nextScn.name} is now open. ` : ''}
          {upcoming ? `Next chapter here: ${upcoming.title}.` : 'This museum is complete.'}</p>
        <div className="col gap8">
          <button className="btn big primary" onClick={ackWin}>{upcoming ? 'Keep going here' : 'Keep playing here'}</button>
          {nextScn && <button className="btn big" onClick={() => leave(() => {
            const l = loadGame('scenario', nextScn.id);
            if (l.status === 'ok' && l.state?.started && !l.state.gameOver) { setState(l.state); enter(null); }
            else { newScenario(nextScn.id); if (S().started) enter('collection'); }
          })}>Go to {nextScn.name}</button>}
          <button className="btn big" onClick={() => leave(() => setState(null))}>Main menu</button>
        </div>
      </Modal>
    );
  }
  if (s.eventCard) {
    const e = s.eventCard;
    return (
      <Modal>
        <div className="event-ico">{e.icon}</div>
        <h2>{e.title}</h2>
        <p>{e.text}</p>
        {e.artId && <div className="row center gap8"><ArtThumb art={art(e.artId)} size={96} /><div className="col gap4"><b>{art(e.artId).name}</b><RarityTag art={art(e.artId)} /></div></div>}
        {e.money != null && <div className={'event-money ' + (e.money >= 0 ? 'good' : 'bad')}>{e.money >= 0 ? '+' : ''}{fmt(e.money)}</div>}
        {e.buzz != null && <div className={'event-money ' + (e.buzz >= 0 ? 'good' : 'bad')}>{e.buzz >= 0 ? '+' : ''}{e.buzz} buzz</div>}
        <button className="btn big primary" onClick={dismissEvent}>OK</button>
      </Modal>
    );
  }
  if (!m) return null;
  if (m.type === 'rent') {
    const { room } = roomInfo(m.roomId);
    const ok = canRent(m.roomId);
    return (
      <Modal onClose={close}>
        <h2>{room.name}</h2>
        <p className="big-num">{fmt(roomRent(m.roomId))}<small> / week</small></p>
        <p className="muted">{roomGeo(m.roomId).tiles.length} floor tiles. You pay {fmt(rentNow(m.roomId))} today for the rest of this week.</p>
        {!ok && <p className="note">Rent a room next to it first.</p>}
        {ok && s.money < rentNow(m.roomId) && <p className="note">You need {fmt(rentNow(m.roomId) - s.money)} more.</p>}
        <div className="row gap8 center">
          <button className="btn big primary" disabled={!ok || s.money < rentNow(m.roomId)}
            onClick={() => { if (rentRoom(m.roomId)) setUi({ modal: null, focusRoom: m.roomId }); }}>
            Rent it
          </button>
          <button className="btn big" onClick={close}>Not now</button>
        </div>
      </Modal>
    );
  }
  if (m.type === 'move') {
    const b = BUILDING_BY_ID[m.buildingId];
    const cost = moveCost(b.id);
    return (
      <Modal onClose={close}>
        <h2>Move to {b.name}?</h2>
        <p className="big-num">{fmt(cost)}<small> to move in</small></p>
        <p className="muted">Then {fmt(b.sections[0].rooms[0].rent)} a week for the first room. Your pieces go into storage, decorations are sold at half price, and floors, paint and themes stay behind.</p>
        {s.money < cost && <p className="note">You need {fmt(cost - s.money)} more.</p>}
        <div className="row gap8 center">
          <button className="btn big primary" disabled={s.money < cost}
            onClick={() => {
              if (moveBuilding(b.id)) {
                setUi({ modal: null, panel: 'collection', selected: null, sectionId: b.sections[0].id, focusRoom: b.sections[0].rooms[0].id });
              }
            }}>
            Sign the lease
          </button>
          <button className="btn big" onClick={close}>Stay put</button>
        </div>
      </Modal>
    );
  }
  if (m.type === 'settings') {
    return (
      <Modal onClose={close}>
        <h2>{s.museumName}</h2>
        <p className="muted">Day {s.day} · {s.lifetimeVisitors.toLocaleString('en-US')} visitors so far. The game saves itself every day.</p>
        <div className="col gap8">
          <button className="btn big" onClick={() => { const n = autoPlace(ui.sectionId); checkProgress(); toast('info', n ? `Placed ${n} pieces.` : 'Nothing to place, or no room.'); close(); }}>
            Auto-place stored pieces
          </button>
          <button className="btn big" onClick={() => {
            if (saveGame()) toast('good', 'Saved.'); else toast('bad', 'Could not save. Your browser storage may be full or blocked.');
            close();
          }}>Save now</button>
          <MuteButton />
          <ResetButton />
          <button className="btn big primary" onClick={close}>Back to the museum</button>
        </div>
        <HowTo />
      </Modal>
    );
  }
  if (m.type === 'auction') return <AuctionGame saleId={m.saleId} />;
  if (m.type === 'charm') return <CharmGame offerId={m.offerId} />;
  if (m.type === 'dig') return <DigGame expId={m.expId} />;
  return null;
}

function HowTo() {
  const [open, setOpen] = useState(false);
  if (!open) return <button className="link center-text" onClick={() => setOpen(true)}>How to play</button>;
  return (
    <div className="howto">
      <p><b>Show pieces.</b> Paintings hang on walls, everything else stands on the floor.</p>
      <p><b>Make rooms nice.</b> Decor, floors, paint and light raise room quality and word of mouth.</p>
      <p><b>Theme a room.</b> Matching pieces earn +50%, others lose a quarter.</p>
      <p><b>Pay the rent.</b> Due every 7th night. Bigger places cost more but bring bigger crowds.</p>
      <p><b>Grow.</b> Auctions, donors and expeditions bring new pieces.</p>
      <p className="muted small">Drag to pan · pinch or scroll to zoom · Space pause · 1 2 3 speed · Q E rotate</p>
    </div>
  );
}

function MuteButton() {
  const [m, setM] = useState(isMuted());
  return <button className="btn big" onClick={() => { setMuted(!m); setM(!m); }}>Sound: {m ? 'off' : 'on'}</button>;
}

function ResetButton() {
  return (
    <button className="btn big" onClick={() => {
      saveGame();
      setUi({ panel: null, selected: null, placing: null, modal: null });
      setState(null);
    }}>Save and go to the main menu</button>
  );
}

function Toasts() {
  const list = fx.toasts;
  const any = list.length > 0;
  useEffect(() => {
    if (!any) return;
    const t = setInterval(() => expireToasts(3800), 400);
    return () => clearInterval(t);
  }, [any]);
  return (
    <div className="toasts">
      {list.map(t => (
        <button key={t.id} className={'toast ' + t.kind} onClick={() => dismissToast(t.id)}>{t.text}</button>
      ))}
    </div>
  );
}
