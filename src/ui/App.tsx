/* ============================================================
   APP SHELL — canvas, HUD, dock, selection card, modals.
   ============================================================ */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  S, hasState, ui, setUi, fx, dismissToast, expireToasts, setState, saveGame, saveNow, saveOnLeave, toast, readProgress, endCheer,
} from '../engine/store';
import {
  tick, setSpeed, stats, fmt, building, newGame, starterChoices, takeStarter, currentGoal,
  dismissEvent, chooseEvent, moveBuilding, moveCost, sellPiece, storePiece, standContents, standFor,
  loanOut, sellDecor, rotateDecor, owned, loadGame, newScenario, ackWin, coachTip,
  staffer, staffTrouble, staffPlace, toggleStaffRoom, clearStaffRooms, fireStaff,
} from '../engine/game';
import type { Tip } from '../engine/game';
import { art, artValue, pieceAppeal, isHome, loanFee, SELL_RATE, nice, THEME_MATCH, THEME_MISS, condFactor, rentedIds, canSell, payOf } from '../engine/econ';
import * as Game from '../engine/game';
import { ARTIFACTS } from '../data/artifacts';
import { roomName, roomsIn } from '../engine/layout';
import { undoBuild } from '../engine/build';
import { PURPOSES } from '../data/rooms';
import { MuseumView, setView, getView } from '../three/view';
import { BUILDING_BY_ID } from '../data/buildings';
import { SCENARIOS, SCENARIO_BY_ID, MAX_STARS } from '../data/scenarios';
import type { Reward } from '../data/scenarios';
import { scenarioOf, objectiveViews, objectiveText, currentStar } from '../engine/scenario';
import { DECOR_BY_ID } from '../data/decor';
import { STYLES, placementKind, TYPE_ICON, wallSpan, floorSize } from '../data/styles';
import { LEVELS, LEVEL_NAMES, LEVEL_UNLOCKS, WEEKDAYS, UNLOCK, INTRO, ROLES } from '../data/world';
import type { Artifact, Purpose } from '../data/types';
import { ArtThumb, RarityTag, StyleTag, Stars, Bar, Modal, DecorThumb } from './common';
import { useGame } from './useGame';
import { Panel, SkillDots } from './panels';
import { AuctionGame, CharmGame, DigGame } from './minigames';
import { PracticeRoom } from './practice';
import { practice } from '../engine/practice';
import { showDue } from '../engine/shows';
import { HangChips, HangScreen, Opening, ReviewCard, ShowChip } from './shows';
import { openingWaits, pullChange } from './hanging';
import { SaveBox, VersionBox, VaultDoor, SaveTrouble } from './savebox';
import { vault, openVault } from '../engine/vault';
import { Reveal } from './reveal';
import { EventScene } from './eventscene';
import { Num, Letters, Words } from './motion';
import { putOnShow, furnish, toGallery, roomFor, placeFor, startBuild, enterPractice } from './actions';
import { BuildBar, PurposeModal, RentModal } from './builder';
import { HallModal } from './wing';
import { goToWing } from './actions';
import { sectionName } from '../engine/wing';
import { sfx, unlockAudio, isMuted, setMuted } from './sfx';
import { installState, onInstallChange, promptInstall } from './install';

export default function App() {
  useGame();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [noGL, setNoGL] = useState(false);

  useEffect(() => {
    let view: MuseumView;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off fallback when WebGL is missing
    try { view = new MuseumView(canvasRef.current!); } catch { setNoGL(true); return; }
    setView(view);
    if (import.meta.env.DEV) (window as unknown as { __game: unknown }).__game = { view, S, ui, setUi, stats, G: Game, ARTIFACTS, saveNow };
    let raf = 0, last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = (now - last) / 1000; last = now;
      if (hasState()) tick(dt);
    };
    raf = requestAnimationFrame(loop);
    const onKey = (e: KeyboardEvent) => {
      if (!hasState() || !S().started || (e.target as HTMLElement).tagName === 'INPUT') return;
      if (ui.build && !ui.modal && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undoBuild(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.key === 'Escape') {
        const m = ui.modal;
        if (m && (m.type === 'rent' || m.type === 'hall' || m.type === 'purpose' || m.type === 'move' || m.type === 'settings' || m.type === 'level' || m.type === 'needStand')) setUi({ modal: null });
        else if (m?.type === 'opening' || (!m && openingWaits())) putOff();
        else if (!m && ui.hang) setUi(ui.placing ? { placing: null } : { hang: false });
        else if (!m && ui.build) setUi({ build: null, plan: null, draft: null });
        else if (!m && ui.placing) dropIt();
        else if (!m) setUi({ placing: null, selected: null, panel: null });
        return;
      }
      if (practice() && e.key !== 'Enter') return;                // no clock to run there, and nothing to turn
      if (ui.modal || S().eventCard || S().review || S().gameOver) return;      // minigames handle their own keys
      if ((ui.build || ui.hang) && (e.key === ' ' || /^[0-9]$/.test(e.key))) return;      // the clock is stopped while building
      if (ui.placing && ui.placing.what !== 'staff') {
        if (e.key === 'r' || e.key === 'R') { view.turnHeld(); return; }
        // the card just picked keeps the focus: Enter there means Place, not pick it again
        if (e.key === 'Enter' && (e.target as HTMLElement).matches('.hang-card.on')) { e.preventDefault(); view.placeHeld(); return; }
        if (e.key === 'Enter') { if ((e.target as HTMLElement).tagName !== 'BUTTON') view.placeHeld(); return; }
      }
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
    const onHide = () => { if (document.visibilityState === 'hidden' && hasState()) saveOnLeave(); };
    const onLeave = () => { if (hasState()) saveOnLeave(); };
    void openVault();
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
  const panelId = ui.placing ? null : ui.panel, hasSel = !!ui.selected, placing = !!ui.placing, constructing = !!ui.build;
  const hanging = started && ui.hang && !!S().show;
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
    const card = document.querySelector('.sel-card, .build-bar, .hang-bottom')?.getBoundingClientRect();
    let bottom = 84, right = 0;
    if (panel) { if (narrow) bottom = window.innerHeight - panel.top; else right = window.innerWidth - panel.left; }
    if (card) bottom = Math.max(bottom, window.innerHeight - card.top);
    view.setInsets(top, right, bottom, 0);
  }, [panelId, hasSel, placing, constructing, hanging, started, vw]);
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
      {started && practice() && <PracticeRoom />}
      {started && !practice() && <>
        {hanging ? <HangScreen /> : <><TopBar /><SideInfo /></>}
        <ViewControls />
        {hanging ? ui.placing && ui.placing.what !== 'art' && <PlacingBar /> : ui.build ? <BuildBar /> : ui.placing ? <PlacingBar /> : <Dock />}
        {ui.panel && !ui.placing && !ui.build && <Panel />}
        {ui.selected && !ui.placing && !ui.build && (
          <SelectionCard key={ui.selected.type === 'art' ? ui.selected.artId : ui.selected.type === 'staff' ? 's' + ui.selected.id : 'd' + ui.selected.uid} />
        )}
        <DayRibbon />
        <SaveTrouble />
        <Cheers />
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
  setUi({ sectionId: b.sections[0].id, focusRoom: roomsIn(b.sections[0].id)[0] ?? '', panel, selected: null, placing: null, modal: null, build: null, draft: null, hang: false, links: false, dueSeen: 0 });
}
/** opening day can wait while you look round: the clock stands still until it is answered */
function putOff() { setUi({ modal: null, dueSeen: S().show?.opens ?? 0 }); }

function Title() {
  return vault.state === 'ready' ? <TitleMenu /> : <VaultDoor />;
}
function TitleMenu() {
  const [more, setMore] = useState(false);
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
        <button className="mode-card" onClick={enterPractice}>
          <span className="mode-ico">🖼️</span>
          <span><b>Practice room <em className="new-tag">New</em></b><small>Twelve pictures, eight places. Hang them so they speak to each other.</small></span>
        </button>
        <InstallButton quiet />
        {more ? <><SaveBox /><VersionBox /></> : <button className="link center-text" onClick={() => setMore(true)}>Saves and version</button>}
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
  const isOpen = (i: number) => i === 0 || (progress[SCENARIOS[i - 1].id]?.stars ?? 0) >= 1 || (progress[SCENARIOS[i].id]?.stars ?? 0) > 0;
  // museums you have reached, and the one that comes next; the rest stay a surprise
  const firstShut = SCENARIOS.findIndex((_, i) => !isOpen(i));
  const hidden = firstShut < 0 ? 0 : SCENARIOS.filter((_, i) => i > firstShut && !isOpen(i)).length;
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
            {sc.stars.map((st, i) => i > earned ? (
              <div key={i} className="chapter locked">
                <b><i>🔒</i> Chapter {i + 1}</b>
                <span>Revealed when you finish the chapter before it.</span>
              </div>
            ) : (
              <div key={i} className={'chapter' + (i < earned ? ' done' : ' now')}>
                <b><i>{i < earned ? '★' : '☆'}</i> {st.title}</b>
                {i < earned ? <span>Done.</span> : st.objectives.map((o, j) => <span key={j}>{objectiveText(o)}</span>)}
                {i === earned && <small>Reward: {rewardText(st.reward)}</small>}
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
        <p className="muted">Each museum has three chapters, one at a time. Earn a star to open the next museum; come back any time for the rest.</p>
        <div className="scen-grid">
          {SCENARIOS.map((sc, i) => {
            const earned = progress[sc.id]?.stars ?? 0;
            const open = isOpen(i);
            if (!open && i !== firstShut) return null;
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
        {hidden > 0 && <p className="small muted">…and {hidden} more museum{hidden === 1 ? '' : 's'} further down the road.</p>}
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
                <span className="small starter-how">{a.type === 'Painting' ? 'Hangs on a wall' : 'Needs a display stand'}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ */
const count = (n: number) => n.toLocaleString('en-US');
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
      <button className="tb-block tb-name" aria-label="Your level and how to raise it" onClick={() => { if (!ui.placing) setUi({ modal: { type: 'level' } }); }}>
        <span className="tb-title">{s.museumName}</span>
        <span className="tb-sub">Lv {level}<span className="lvname"> · {LEVEL_NAMES[level - 1]}</span>{st.prestigeLevel > level && <em className="held"> · 🚧</em>}</span>
        <Bar value={prog} color="#f0b23c" />
      </button>
      <div className="tb-stats">
        <div className={'tb-stat' + (s.money < 0 ? ' bad' : '')} title="Money"><i>💰</i><b><Num value={s.money} format={fmt} delta /></b></div>
        <div className="tb-stat" title="Visitors today"><i>👥</i><b><Num value={s.today.visitors} format={count} /></b></div>
        <div className="tb-stat" title="Prestige"><i>⭐</i><b><Num value={Math.round(st.prestige)} format={count} /></b></div>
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
            <button key={v} className={s.speed === v ? 'on' : ''} onClick={() => { setSpeed(v); if (v && showDue(s)) setUi({ modal: { type: 'opening' } }); }}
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
  const sc = scenarioOf(s);
  const star = currentStar(s);
  const objs = sc ? objectiveViews(s, st) : [];
  const tip = coachTip();
  const floors = b.sections.length > 1 && (
    <div className="sections">
      {b.sections.map(sec => (
        <button key={sec.id} className={ui.sectionId === sec.id ? 'on' : ''}
          onClick={() => setUi({ sectionId: sec.id, focusRoom: roomsIn(sec.id)[0] ?? '', selected: null })}>
          {sectionName(sec)}
        </button>
      ))}
    </div>
  );
  if (ui.build) return <div className="side-info">{floors}</div>;
  const use = room?.purpose ? PURPOSES[room.purpose] : null;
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
      <ShowChip />
      {!sc && goal && (
        <button className="chip goal" onClick={() => setOpen(!open)}>
          <span className="chip-ico">🎯</span>
          <span className="chip-body">
            <b>{goal.text}</b>
            {open && <small>{goal.hint} Reward {fmt(goal.reward)}.</small>}
          </span>
        </button>
      )}
      {tip && !ui.placing && (
        <button key={tip.text} className="chip tip" onClick={() => followTip(tip)}>
          <span className="chip-ico">{tip.icon}</span>
          <span className="chip-body"><small>Next step</small><b>{tip.text}</b></span>
        </button>
      )}
      {s.speed === 0 && s.day === 1 && s.clock === 0 && st.displayed >= 1 && (
        <button className="chip nudge" onClick={() => setSpeed(1)}>
          <span className="chip-ico">▶</span><span className="chip-body"><b>Open the doors</b></span>
        </button>
      )}
      {rs && room && (
        <button className="chip room" onClick={() => { if (!ui.placing) setUi({ panel: ui.panel === 'room' ? null : 'room', selected: null }); }}>
          <span className="chip-ico">{room.theme ? STYLES[room.theme].icon : use?.icon ?? '❓'}</span>
          <span className="chip-body">
            <b>{roomName(ui.focusRoom)}</b>
            <small>{!use ? 'Choose a use' : use.id !== 'exhibit' ? (rs.works ? 'Open' : 'Not open yet') : <>{room.theme ? STYLES[room.theme].name : 'Mixed'} · <Stars value={rs.stars} /></>}</small>
          </span>
        </button>
      )}
      {floors}
    </div>
  );
}

/** take the player to wherever the tip is about */
function followTip(tip: Tip) {
  const base = { selected: null, placing: null } as const;
  if (tip.go === 'stands') toGallery('display');
  else if (tip.go === 'build') startBuild();
  else if (tip.go === 'purpose' && tip.roomId) setUi({ ...base, focusRoom: tip.roomId, sectionId: S().rooms[tip.roomId].section, modal: { type: 'purpose', roomId: tip.roomId } });
  else if (tip.go === 'furnish' && tip.roomId) furnish(tip.roomId);
  else if (tip.go === 'auction' || tip.go === 'donor' || tip.go === 'dig') setUi({ ...base, panel: 'acquire', tab: tip.go });
  else if (tip.go === 'wing') goToWing();
  else if (tip.go === 'learn') setUi({ ...base, panel: 'museum', tab: 'research' });
  else if (tip.go === 'show') setUi({ ...base, panel: 'show' });
  else if (tip.go === 'collection') setUi({ ...base, panel: 'collection' });
  else if (tip.go === 'desk') placeFor(tip.decorId ?? 'curator_desk');
  else if (tip.go === 'level') setUi({ ...base, modal: { type: 'level' } });
  else if (tip.go === 'money') setUi({ ...base, panel: 'museum', tab: 'money' });
  else if (tip.go === 'room' && tip.roomId) {
    const sec = S().rooms[tip.roomId].section;
    setUi({ ...base, sectionId: sec, focusRoom: tip.roomId, panel: 'room' });
    getView()?.focus(tip.roomId);
  } else if (tip.go === 'staff') {
    if (tip.staffId != null) setUi({ ...base, panel: null, selected: { type: 'staff', id: tip.staffId } });
    else setUi({ ...base, panel: 'museum', tab: 'staff' });
  }
}

const Ico = ({ d, flip }: { d: string; flip?: boolean }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4"
    strokeLinecap="round" strokeLinejoin="round" style={flip ? { transform: 'scaleX(-1)' } : undefined}><path d={d} /></svg>
);
const ROTATE = 'M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5';

const HELP_KEY = 'museum-wars-controls-seen';
const seenHelp = () => { try { return localStorage.getItem(HELP_KEY) === '1'; } catch { return true; } };
function ViewControls() {
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  // keyboard players get the keys up front; on a phone the hint waits behind the ? button
  const [help, setHelp] = useState(() => !touch && !seenHelp());
  const shut = () => { setHelp(false); try { localStorage.setItem(HELP_KEY, '1'); } catch { /* ignore */ } };
  return (
    <div className="view-controls">
      {help && !ui.panel && !ui.placing && !ui.selected && !ui.build && (
        <div className="keys-help" role="note">
          <b>Getting around</b>
          {touch ? <>
            <span><i>☝</i> Drag to move</span>
            <span><i>🤏</i> Pinch to zoom</span>
            <span><i>🔄</i> Twist two fingers to turn</span>
            <span><i>🧑</i> Drag a staff member to a room</span>
          </> : <>
            <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows: move</span>
            <span><kbd>Q</kbd><kbd>E</kbd> or right-drag: turn</span>
            <span><kbd>+</kbd><kbd>−</kbd> or wheel: zoom</span>
            <span><kbd>Space</kbd> pause · <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> speed</span>
            <span>Drag a staff member to a room</span>
          </>}
          <button className="btn small" onClick={shut}>Got it</button>
        </div>
      )}
      <button className="keys-ask" onClick={() => (help ? shut() : setHelp(true))} aria-label="How to move around"><b>?</b></button>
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
    ['build', '🧱', 'Build', 0],
    ['collection', '🖼', 'Collection', stored],
    ['decor', '🪴', 'Decorate', 0],
    ['acquire', '🔨', 'Get art', market],
    ['show', '🎭', 'Shows', !s.show ? s.briefs.length : 0],
    ['museum', '🏛', 'Museum', 0],
  ];
  return (
    <div className="dock">
      {items.map(([id, ico, label, badge]) => (
        <button key={id} className={ui.panel === id ? 'on' : ''}
          onClick={() => id === 'build' ? startBuild() : setUi({ panel: ui.panel === id ? null : id, tab: null, selected: null })}>
          <span className="dock-ico">{ico}</span>
          <span className="dock-label">{label}</span>
          {badge > 0 && <span key={badge} className="badge">{badge}</span>}
        </button>
      ))}
    </div>
  );
}

/** put down what is in hand, and go back to where it was picked up */
function dropIt() { setUi({ placing: null, ...(ui.placing?.back ? { panel: 'decor' as const } : {}) }); }
function PlacingBar() {
  const pl = ui.placing!;
  const s = S();
  if (pl.what === 'staff') {
    const m = staffer(pl.staffId ?? -1);
    return (
      <div className="placing-bar">
        <div>
          <b>Sending: {m?.name ?? 'someone'}</b>
          <small>Tap a room with a blue marker. {m?.role === 'janitor' ? 'They will clean it straight away.' : m?.role === 'guard' ? 'They will watch it today.' : 'They will look after it.'}</small>
        </div>
        <button className="btn" onClick={() => setUi({ placing: null, selected: m ? { type: 'staff', id: m.id } : null })}>Cancel</button>
      </div>
    );
  }
  const def = pl.what === 'art' ? null : DECOR_BY_ID[pl.decorId ?? s.decor.find(d => d.uid === pl.uid)?.decorId ?? ''];
  const a = pl.what === 'art' ? art(pl.artId!) : null;
  const name = a ? a.name : def?.name ?? '';
  const stand = a && placementKind(a) === 'slot' ? standFor(a) : null;
  const aim = ui.aim, onFloor = a ? placementKind(a) === 'slot' : def?.kind === 'floor';
  const by = a ? pullChange(a.id) : null;
  const buying = pl.what === 'decor-new', short = buying && s.money < (def?.cost ?? 0);
  const hint = stand ? 'Tap the stand you want it on.' : onFloor ? 'Tap where you want it, or drag it.' : 'Tap a wall, or drag it along.';
  const why = short ? 'You cannot afford another.' : aim && !aim.ok ? aim.why : null;
  return (
    <div className="placing-bar holding">
      <span className="held-thumb">{a ? <ArtThumb art={a} size={46} /> : def && <DecorThumb def={def} size={46} />}</span>
      <div className="held-text">
        <b>{name}</b>
        {a && aim?.at && !why ? <HangChips id={a.id} /> : <small className={why ? 'why' : ''} aria-live="polite">{why ?? hint}</small>}
      </div>
      <div className="held-keys">
        <button className="btn" onClick={dropIt}>{buying && pl.back ? 'Done' : 'Cancel'}</button>
        {!a && onFloor && <button className="btn" onClick={() => getView()?.turnHeld()}>↻ Turn</button>}
        <button className="btn place" disabled={!aim?.ok || short} onClick={() => getView()?.placeHeld()}>{aim?.swap ? 'Swap' : 'Place'}{by ? ` ${by > 0 ? '+' : '−'}${Math.abs(by)}` : ''}{buying && def ? ` · ${fmt(def.cost)}` : ''}</button>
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
      : def.watch ? `+${Math.round(def.watch * 100)}% watching in this room` : def.id === 'security_desk' ? 'Every guard covers 30% more'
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

  if (sel.type === 'staff') return <StaffCard id={sel.id} close={close} />;

  const p = owned(sel.artId);
  if (!p) return null;
  const a = art(sel.artId);
  const home = isHome(p, s.day);
  const room = p.placement ? s.rooms[p.placement.roomId] : null;
  const factor = room?.theme ? (a.style === room.theme ? THEME_MATCH : THEME_MISS) : 1;
  const value = artValue(a);
  const startPlace = () => (p.placement
    ? setUi({ placing: { what: 'art', kind: placementKind(a) === 'wall' ? 'wall' : 'floor', artId: a.id }, panel: null }) : putOnShow(a.id));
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
          {!p.returnDay && <button className="btn" onClick={() => setMode('sell')}>{canSell(p) ? 'Sell' : 'Give away'}</button>}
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
          <span className="small">{canSell(p) ? 'Sell for good?' : 'A gift or a find is held in trust: it cannot be sold, only given to a good home.'}</span>
          <button className="btn danger" onClick={() => { sellPiece(a.id); close(); }}>{canSell(p) ? `Sell ${fmt(nice(value * SELL_RATE))}` : 'Give it to a school'}</button>
          <button className="btn ghost" onClick={() => setMode('main')}>Keep</button>
        </div>
      )}
    </div>
  );
}

/** someone who works here: who they are, where they are, and what to do with them */
function StaffCard({ id, close }: { id: number; close: () => void }) {
  const s = S();
  const m = staffer(id);
  const [mode, setMode] = useState<'main' | 'rooms' | 'fire'>('main');
  if (!m) return null;
  const def = ROLES[m.role];
  const trouble = staffTrouble(m);
  const mobile = m.role === 'janitor' || m.role === 'guard' || m.role === 'curator';
  const rooms = rentedIds(s);
  const mood = m.morale >= 75 ? 'Happy' : m.morale >= 55 ? 'Content' : m.morale >= 40 ? 'Restless' : 'Unhappy';
  const sentToday = m.sentDay === s.day;
  return (
    <div className="sel-card staff-card">
      <button className="x" aria-label="Close" onClick={close}>✕</button>
      <div className="row gap8">
        <span className="staff-face">{def.icon}</span>
        <div className="grow">
          <b className="sel-name">{m.name}</b>
          <div className="small row gap6 wrap"><span>{def.name}</span><SkillDots n={m.skill} /><span className="muted">{fmt(payOf(s, m))} a day</span></div>
          <div className="muted small">{m.trait} · {def.does}</div>
          <div className={'cond' + (m.morale < 40 ? ' low' : '')}><span>Mood: {mood}</span><Bar value={m.morale / 100} color={m.morale < 40 ? '#d8453f' : m.morale < 55 ? '#f0b23c' : '#2f9e63'} /></div>
        </div>
      </div>
      <div className="small"><b>Where:</b> {staffPlace(m)}</div>
      {trouble && <div className="note">{trouble}{trouble.startsWith('Needs') ? '.' : '. A staff room, and a place to work, cheer people up.'}</div>}
      {mode === 'main' && (
        <div className="row gap6 wrap">
          {mobile && (
            <button className="btn primary" disabled={m.role === 'janitor' && sentToday}
              onClick={() => setUi({ placing: { what: 'staff', kind: 'room', staffId: m.id }, panel: null })}>
              {m.role === 'janitor' && sentToday ? 'Extra round done today' : 'Send to a room'}
            </button>
          )}
          {mobile && rooms.length > 1 && <button className="btn" onClick={() => setMode('rooms')}>Usual rooms</button>}
          {def.desk && trouble?.startsWith('Needs') && (
            <button className="btn primary" onClick={() => placeFor(def.desk!)}>Set up their workplace</button>
          )}
          <button className="btn" onClick={() => setMode('fire')}>Let go</button>
        </div>
      )}
      {mode === 'main' && mobile && <div className="small muted">Tip: you can also drag {m.name} across the floor and drop them in a room.</div>}
      {mode === 'rooms' && (
        <div className="col gap6">
          <div className="small muted">Tick the rooms {m.name} should keep to. With none ticked they cover {m.role === 'curator' ? 'the best rooms' : 'the whole museum'}, spread thinner.</div>
          <div className="row gap6 wrap">
            {rooms.map(rid => (
              <button key={rid} className={'btn small toggle' + (m.rooms.includes(rid) ? ' on' : '')} onClick={() => toggleStaffRoom(m.id, rid)}>
                {m.rooms.includes(rid) ? '✓ ' : ''}{roomName(rid)}
              </button>
            ))}
          </div>
          <div className="row gap6 wrap">
            {m.rooms.length > 0 && <button className="btn ghost" onClick={() => clearStaffRooms(m.id)}>Clear</button>}
            <button className="btn" onClick={() => setMode('main')}>Done</button>
          </div>
        </div>
      )}
      {mode === 'fire' && (
        <div className="row gap6 wrap center">
          <span className="small">Let {m.name} go for good?</span>
          <button className="btn danger" onClick={() => { fireStaff(m.id); close(); }}>Yes, let go</button>
          <button className="btn ghost" onClick={() => setMode('main')}>Keep</button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ */
const CONFETTI = ['#f0b23c', '#c8491f', '#2f9e63', '#5aa9e6', '#b07cd8', '#ff8fa3'];
/** a burst of paper for the big moments */
function Confetti({ n = 36 }: { n?: number }) {
  const [bits] = useState(() => Array.from({ length: n }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.5, dur: 1.6 + Math.random() * 1.4,
    turn: (Math.random() * 720 - 360) | 0, color: CONFETTI[i % CONFETTI.length], w: 6 + Math.random() * 6,
  })));
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i key={i} style={{ left: b.left + '%', width: b.w, height: b.w * 1.6, background: b.color,
          animationDelay: b.delay + 's', animationDuration: b.dur + 's', ['--turn' as string]: b.turn + 'deg' }} />
      ))}
    </div>
  );
}
/** confetti and a fanfare, once per moment */
function Fanfare() {
  useEffect(() => { fx.sound?.('cheer'); }, []);
  return <Confetti n={48} />;
}

/** a banner for goals, objectives and challenges met */
function Cheers() {
  const c = fx.cheers[0];
  const id = c?.id;
  useEffect(() => {
    if (id == null) return;
    fx.sound?.('cheer');
    getView()?.celebrate();
    const t = setTimeout(() => endCheer(id), 3600);
    return () => clearTimeout(t);
  }, [id]);
  if (!c) return null;
  return (
    <div className="cheer-wrap" key={c.id}>
      <Confetti />
      <button className="cheer" onClick={() => endCheer(c.id)}>
        <span className="cheer-ico">{c.icon}</span>
        <span className="cheer-body">
          <b><Letters text={c.title} /></b>
          <span>{c.text}</span>
          {c.reward && <em>{c.reward}</em>}
        </span>
      </button>
    </div>
  );
}

/** bad news gives the room a small shake */
function EventJolt({ bad }: { bad: boolean }) {
  useEffect(() => { if (bad) { getView()?.jolt(); fx.sound?.('bad'); } }, [bad]);
  return null;
}

/** the date slides past at the start of each day, unless time is racing */
function DayRibbon() {
  const s = S();
  if (s.day < 2 || s.clock > 0.12 || s.speed === 0 || s.speed > 2 || s.eventCard || ui.modal) return null;
  const rent = (s.day - 1) % 7 === 6;
  return <div key={s.day} className="day-ribbon"><b><Letters text={`Day ${s.day}`} /></b><span>{WEEKDAYS[(s.day - 1) % 7]}{rent ? ' · rent due tonight' : ''}</span></div>;
}

function LevelModal({ close }: { close: () => void }) {
  const s = S();
  const st = stats();
  const level = Math.max(s.level, st.level);
  const next = LEVELS[level];
  const floor = LEVELS[level - 1];
  const prestige = Math.round(st.prestige);
  const go = (q: { room?: Purpose; role?: string }) => {
    if (q.room) roomFor(q.room);
    else setUi({ modal: null, selected: null, panel: 'museum', tab: 'staff' });
  };
  return (
    <Modal onClose={close}>
      <div className="event-ico">🏛️</div>
      <h2>Level {level} · {LEVEL_NAMES[level - 1]}</h2>
      {next ? <>
        <div className="level-bar">
          <Bar value={Math.max(0, Math.min(1, (st.prestige - floor) / (next - floor)))} color="#f0b23c" />
          <small>⭐ {prestige.toLocaleString('en-US')} of {next.toLocaleString('en-US')} prestige</small>
        </div>
        <div className="obj-list left">
          <b>To reach level {level + 1}</b>
          <span className={'obj' + (st.prestige >= next ? ' done' : '')}><i>{st.prestige >= next ? '✓' : '○'}</i><span>{next.toLocaleString('en-US')} prestige</span></span>
          {st.nextReqs.map((q, i) => (
            <span key={i} className={'obj' + (q.met ? ' done' : '')}>
              <i>{q.met ? '✓' : '○'}</i><span>{q.text}</span>
              {!q.met && <button className="link" onClick={() => go(q)}>{q.room ? 'Build' : 'Hire'}</button>}
            </span>
          ))}
        </div>
        {(LEVEL_UNLOCKS[level + 1] ?? []).length > 0 && (
          <div className="obj-list left">
            <b>Level {level + 1} unlocks</b>
            {LEVEL_UNLOCKS[level + 1].map((u, i) => <span key={i} className="obj"><i>🔓</i><span>{u}</span></span>)}
          </div>
        )}
      </> : <p>The top of the ladder. There is nowhere higher to climb.</p>}
      <div className="howto">
        <p><b>How prestige grows.</b> Every piece on show adds its appeal (⭐ on its card). Rarer pieces add far more.</p>
        <p><b>Rooms multiply it.</b> A room with more stars makes its pieces count for more. Themes add +50% to matching pieces.</p>
        <p><b>Word of mouth lifts it.</b> Happy visitors, fair tickets and clean rooms spread the word.</p>
        <p><b>Bigger levels need more than art.</b> A bathroom, a shop, staff and somewhere for them to work. Give each its own room. They take space, which is why museums move.</p>
      </div>
      <button className="btn big primary" onClick={close}>OK</button>
    </Modal>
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
        <Fanfare key={'star' + s.sc.star} />
        <div className="fanfare-title"><Letters text="Chapter complete!" /></div>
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
          {upcoming ? `A new chapter opens: ${upcoming.title}.` : 'This museum is complete.'}</p>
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
  if (s.review) return <ReviewCard key={s.review.day} />;
  if (s.eventCard) {
    const e = s.eventCard;
    const pic = e.artId ?? e.show;
    const level = e.fanfare === 'level';
    return (
      <Modal key={e.id}>
        {e.fanfare && <Fanfare />}
        <EventScene icon={e.icon} level={level} />
        <EventJolt bad={(e.key === 'robbery' || (e.money ?? 0) < 0 || (e.buzz ?? 0) < 0) && !e.fanfare} />
        <h2 className={level ? 'level-up' : ''}><Letters text={e.title} /></h2>
        {e.sub && <div className="event-sub">{e.sub}</div>}
        {e.text.split('\n\n').map((para, i) => <p key={i}><Words text={para} delay={250 + i * 400} /></p>)}
        {pic && (
          <div className="row center gap8">
            <ArtThumb art={art(pic)} size={96} />
            <div className="col gap4 left-text"><b>{art(pic).name}</b><span className="row gap4 wrap"><RarityTag art={art(pic)} /><StyleTag art={art(pic)} /></span>
              {!e.artId && <small className="muted">Catalogue value {fmt(artValue(art(pic)))}</small>}</div>
          </div>
        )}
        {e.list && e.list.length > 0 && (
          <div className="obj-list left">
            {level && <b>Unlocks</b>}
            {e.list.map((line, i) => <span key={i} className="obj"><i>{level ? '🔓' : '·'}</i><span>{line}</span></span>)}
          </div>
        )}
        {e.money != null && <div className={'event-money bump ' + (e.money >= 0 ? 'good' : 'bad')}>{e.money >= 0 ? '+' : ''}{fmt(e.money)}</div>}
        {e.buzz != null && <div className={'event-money ' + (e.buzz >= 0 ? 'good' : 'bad')}>{e.buzz >= 0 ? '+' : ''}{e.buzz} word of mouth</div>}
        {e.choices?.length ? (
          <div className="col gap8">
            {e.choices.map((c, i) => (
              <button key={c.id} className={'btn big choice' + (i === 0 ? ' primary' : '')} disabled={!!c.disabled} onClick={() => chooseEvent(c.id)}>
                <span>{c.label}</span>
                {(c.disabled || c.note) && <small>{c.disabled || c.note}</small>}
              </button>
            ))}
          </div>
        ) : <button className="btn big primary" onClick={() => {
          dismissEvent();
          if (e.key === 'shows') setUi({ panel: 'show', selected: null });
          if (e.artId && owned(e.artId)) setUi({ modal: { type: 'reveal', artId: e.artId, how: 'event' } });
        }}>{level ? 'Onwards!' : e.artId ? 'Unwrap it' : 'OK'}</button>}
        {s.cardQueue.length > 0 && <small className="muted">{s.cardQueue.length} more to read</small>}
      </Modal>
    );
  }
  if (m?.type === 'opening' || (!m && openingWaits())) return <Opening close={putOff} />;
  if (!m) return null;
  if (m.type === 'rent') return <RentModal lotId={m.lotId} close={close} />;
  if (m.type === 'hall') return <HallModal key={m.lotId} lotId={m.lotId} close={close} />;
  if (m.type === 'purpose') return <PurposeModal key={m.roomId} roomId={m.roomId} plan={m.plan} close={close} />;
  if (m.type === 'move') {
    const b = BUILDING_BY_ID[m.buildingId];
    const cost = moveCost(b.id);
    return (
      <Modal onClose={close}>
        <h2>Move to {b.name}?</h2>
        <p className="big-num">{fmt(cost)}<small> to move in</small></p>
        <p className="muted">Then {fmt(b.sections[0].lots[0].rent)} a week for the first space, empty and yours to build in. Your pieces go into storage, furniture is sold at half price, and walls, floors and themes stay behind.</p>
        {s.money < cost && <p className="note">You need {fmt(cost - s.money)} more.</p>}
        <div className="row gap8 center">
          <button className="btn big primary" disabled={s.money < cost}
            onClick={() => {
              if (moveBuilding(b.id)) {
                setUi({ modal: null, panel: 'collection', selected: null, sectionId: b.sections[0].id, focusRoom: roomsIn(b.sections[0].id)[0] ?? '' });
              }
            }}>
            Sign the lease
          </button>
          <button className="btn big" onClick={close}>Stay put</button>
        </div>
      </Modal>
    );
  }
  if (m.type === 'reveal') return <Modal key={m.artId}><Reveal artId={m.artId} how={m.how} next={close} /></Modal>;
  if (m.type === 'level') return <LevelModal close={close} />;
  if (m.type === 'needStand') {
    const a = art(m.artId);
    const stand = standFor(a);
    const large = floorSize(a) === 'large';
    return (
      <Modal onClose={close}>
        <div className="row center"><ArtThumb art={a} size={84} /><span className="arrow-then">→</span><DecorThumb def={stand} size={84} /></div>
        <h2>First, a display stand</h2>
        <p><b>{a.name}</b> cannot sit on the bare floor. {large
          ? 'A statue this size needs a plinth.'
          : 'Small pieces go on a pedestal, or share a display case.'}</p>
        {s.money < stand.cost && <p className="note">You need {fmt(stand.cost - s.money)} more for one.</p>}
        <div className="col gap8">
          <button className="btn big primary" disabled={s.money < stand.cost} onClick={() => setUi({
            modal: null, selected: null, panel: null,
            placing: { what: 'decor-new', kind: 'floor', decorId: stand.id, rot: 0, thenArt: a.id },
          })}>Buy a {stand.name.toLowerCase()} for {fmt(stand.cost)}</button>
          <button className="btn big" onClick={() => setUi({ modal: null, hang: false, selected: null, panel: 'decor', tab: 'display' })}>See all stands</button>
          <button className="btn big" onClick={close}>Later</button>
        </div>
      </Modal>
    );
  }
  if (m.type === 'settings') {
    return (
      <Modal onClose={close}>
        <h2>{s.museumName}</h2>
        <p className="muted">Day {s.day} · {s.lifetimeVisitors.toLocaleString('en-US')} visitors so far.</p>
        <SaveBox />
        <div className="col gap8">
          <MuteButton />
          <InstallButton />
          <ResetButton />
          <button className="btn big primary" onClick={close}>Back to the museum</button>
        </div>
        <HowTo />
        <VersionBox />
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
      <p><b>Show pieces.</b> Paintings hang on walls. Everything else needs a display stand first: buy one under Decorate, then place the piece in it.</p>
      <p><b>Stars.</b> Art fills a room up to 3 stars. The fourth needs an Epic piece in the room, the fifth a Legend. Decoration and comfort add to what the art has earned.</p>
      <p><b>Theme a room.</b> Matching pieces earn +50%, others lose a quarter.</p>
      <p><b>Shows.</b> Pick an idea, hang it in five days, open for a week, read the review. Your museum runs on without one, but shows bring crowds, money and offers.</p>
      <p><b>Hanging.</b> Within a metre, pieces that share a maker, a time or a tradition lift each other. With five up, one with over a metre clear all round is the centrepiece.</p>
      <p><b>Favour.</b> Good reviews earn it. It borrows a masterpiece for one show, buys a lot before the sale, or swaps an idea.</p>
      <p><b>Insight.</b> Shows and researchers bring it in, and so does every kind of link you make for the first time. It pays for new ways to hang, better furniture and ideas of your own.</p>
      <p><b>Rivals.</b> Their shows draw your crowd away, unless yours is the better one.</p>
      <p><b>Staff are people.</b> Tap one to see them. Drag a janitor to a dirty room, or give each their usual rooms.</p>
      <p><b>Security.</b> The more a room's art is worth, the more watching it needs: guards, cameras, an alarm. Thieves try the valuable and the unwatched.</p>
      <p><b>Selling.</b> Only pieces bought at auction can be sold. Gifts and finds are held in trust.</p>
      <p><b>Levels.</b> Tap your museum's name (top left) to see what the next level needs.</p>
      <p><b>Pay the rent.</b> Due every 7th night. Bigger places cost more but bring bigger crowds and room for facilities.</p>
      <p className="muted small">Move: drag, or W A S D / arrows · Zoom: pinch, wheel, + − · Turn: Q E, right-drag, or twist two fingers · Space pause · 1 2 3 speed</p>
    </div>
  );
}

/** put the game on the home screen: one tap where the browser offers it, a short how-to where it does not */
function InstallButton({ quiet }: { quiet?: boolean }) {
  const state = useSyncExternalStore(onInstallChange, installState);
  const [help, setHelp] = useState(false);
  if (state === 'installed') return null;
  const how = state === 'ios'
    ? <>In Safari, tap <b>Share</b> (the square with an arrow), then <b>Add to Home Screen</b>.</>
    : <>Open your browser's menu (<b>⋮</b>) and choose <b>Install app</b> or <b>Add to Home screen</b>. On a computer, look for the install icon in the address bar.</>;
  return (
    <div className="install">
      <button className={quiet ? 'link center-text' : 'btn big'} onClick={async () => {
        if (state !== 'ready') { setHelp(h => !h); return; }
        if (await promptInstall()) toast('good', 'Installed. Look for Museum Wars on your home screen.');
      }}>📲 Install as an app</button>
      {help && <p className="muted small install-how">{how} It then opens full screen and works offline.</p>}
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
        <button key={t.id} className={'toast ' + t.kind} onClick={() => dismissToast(t.id)}><i>{t.kind === 'good' ? '✓' : t.kind === 'bad' ? '!' : 'i'}</i><span>{t.text}</span></button>
      ))}
    </div>
  );
}
