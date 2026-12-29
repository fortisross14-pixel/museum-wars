/* ============================================================
   PRACTICE ROOM — the screen round the hanging: what is in the
   hand, what it would do there, the pictures to choose from, and
   the verdict at the end.
   ============================================================ */
import { useEffect, useState } from 'react';
import { ui, setUi, setState, fx } from '../engine/store';
import { art } from '../engine/econ';
import { pull, yearOf, CENTRE_TIMES } from '../engine/hang';
import {
  PLACES, STAR_AT, clearWalls, judge, linkBetween, openPractice, practice, rowWith, setStage, shownRow, starsFor, takeDown, untilCentre,
} from '../engine/practice';
import { STYLES } from '../data/styles';
import { getView } from '../three/view';
import { LINK_LOOK } from '../three/chain';
import { ArtThumb, Modal } from './common';
import { Lesson } from './lessons';
import { calm, lessonSeen } from './calm';
import { Num } from './motion';

/** where a share of the best hang falls on the bar: the stars stand well apart, though the last steps are the small ones */
function along(k: number): number {
  const at = [0, ...STAR_AT], to = [0, 46, 73, 100];
  for (let i = 1; i < at.length; i++) if (k <= at[i]) return to[i - 1] + (k - at[i - 1]) / (at[i] - at[i - 1]) * (to[i] - to[i - 1]);
  return 100;
}
const again = () => { setUi({ placing: null }); openPractice(); };
const signed = (n: number) => (n > 0 ? '+' + n : n < 0 ? '−' + -n : '±0');
const hold = (artId: string) => { fx.sound?.('tick'); setUi({ placing: { what: 'art', kind: 'wall', artId } }); };

export function PracticeRoom() {
  const p = practice()!;
  const [help, setHelp] = useState(() => !lessonSeen('hang'));
  const { stage } = p, held = stage === 'hang' ? ui.placing?.artId : undefined;
  const score = judge(shownRow()).total, stars = starsFor(score, p.bestTotal);

  // the doors open: each picture in turn says what it brings in
  useEffect(() => {
    if (stage !== 'count') return;
    if (calm()) { setStage('done'); return; }
    const { each } = judge(practice()!.row), full = each.flatMap((v, i) => (v ? [[i, v]] : []));
    const timers = full.map(([i, v], n) => setTimeout(() => { getView()?.count(i, v); fx.sound?.('note', n); }, 350 + n * 190));
    timers.push(setTimeout(() => {
      const q = practice();
      if (!q) return;
      if (starsFor(judge(q.row).total, q.bestTotal)) { fx.sound?.('cheer'); getView()?.celebrate(24); }
      setStage('done');
    }, 700 + full.length * 190));
    return () => timers.forEach(clearTimeout);
  }, [stage]);

  return (
    <div className="hang">
      <div className="hang-top topbar">
        <button className="hang-x" aria-label="Leave the practice room" onClick={() => { setUi({ placing: null }); setState(null); }}>✕</button>
        <div className="hang-score">
          <b><Num value={score} format={n => String(n)} delta /></b>
          <span className="hang-bar" role="img" aria-label={`${Math.round(score / p.bestTotal * 100)}% of the best hang, ${stars} of 3 stars`}>
            <i style={{ width: along(score / p.bestTotal) + '%' }} />
            {STAR_AT.map((k, i) => <em key={i} className={i < stars ? 'on' : ''} style={{ left: along(k) + '%' }}>★</em>)}
          </span>
        </div>
        <button className="hang-x" aria-label="How it works" onClick={() => setHelp(true)}>?</button>
      </div>
      <div className="hang-bottom">
        {stage === 'done' ? <Verdict /> : <>
          {held ? <InHand id={held} /> : <Prompt />}
          <div className="hang-tray">
            {p.pieces.map(id => <Card key={id} id={id} held={held} hung={p.row.includes(id)} off={stage !== 'hang'} />)}
          </div>
        </>}
      </div>
      {help && <Modal onClose={() => setHelp(false)}><Lesson id="hang" done={() => setHelp(false)} label="Start hanging" /></Modal>}
    </div>
  );
}

function Prompt() {
  const p = practice()!, n = p.row.filter(Boolean).length;
  if (p.stage === 'best') return (
    <div className="hang-hand">
      <div className="hang-say"><b>The best hang there is: {p.bestTotal}</b><small>Yours came to {judge(p.row).total}.</small></div>
      <div className="held-keys"><button className="btn" onClick={() => setStage('hang')}>Back to mine</button><button className="btn place" onClick={again}>New pictures</button></div>
    </div>
  );
  if (p.stage === 'count') return <div className="hang-hand"><div className="hang-say"><b>The doors are open</b><small>Counting up what each picture brings in.</small></div></div>;
  return (
    <div className="hang-hand">
      <div className="hang-say"><b>{n ? `${n} of ${PLACES} places filled` : 'Pick a picture'}</b><small>{n ? 'Tap any picture to move it.' : 'Its number is how many people it draws.'}</small></div>
      <div className="held-keys">
        {n > 1 && <button className="btn" onClick={clearWalls}>Clear</button>}
        <button className="btn place" disabled={n < 4} onClick={() => { setUi({ placing: null }); setStage('count'); }}>Open the doors</button>
      </div>
    </div>
  );
}

function InHand({ id }: { id: string }) {
  const p = practice()!, a = art(id), at = ui.aim?.place, from = p.row.indexOf(id);
  const row = at === undefined ? p.row : rowWith(id, at), hang = judge(row), by = hang.total - judge(p.row).total;
  const links = at === undefined ? [] : hang.links.filter(l => l.at === at || l.at === at - 1);
  const wait = at === undefined ? 0 : untilCentre(row, at), beside = at !== undefined && !!(row[at - 1] ?? row[at + 1]);
  const robs = judge(p.row).centre >= 0 && hang.centre < 0;
  const swap = at !== undefined && at !== from && !!p.row[at];
  return (
    <div className="hang-hand">
      <span className="held-thumb"><ArtThumb art={a} size={46} /></span>
      <div className="hang-say">
        <b className="one-line">{a.name}</b>
        <span className="hang-chips" aria-live="polite">
          {hang.centre === at && <i style={{ background: '#ffe9a8' }}>👑 Centrepiece ×{CENTRE_TIMES}</i>}
          {links.map(l => <i key={l.at} style={{ background: LINK_LOOK[l.kind].color }}>{LINK_LOOK[l.kind].icon} {LINK_LOOK[l.kind].name} +{l.worth}</i>)}
          {robs && <i style={{ background: '#ffb4a8' }}>👑 Takes the centrepiece’s space</i>}
          {!links.length && !robs && hang.centre !== at && <small>{wait ? `On its own: it could be the centrepiece once ${wait} more ${wait > 1 ? 'are' : 'is'} up.` : beside ? 'Nothing in common with its neighbours here.' : 'Nobody beside it yet.'}</small>}
        </span>
      </div>
      <div className="held-keys">
        <button className="btn" onClick={() => setUi({ placing: null })}>Cancel</button>
        {from >= 0 && <button className="btn" onClick={() => { takeDown(id); setUi({ placing: null }); }}>Take down</button>}
        <button className="btn place" disabled={at === undefined || at === from} onClick={() => getView()?.placeHeld()}>{swap ? 'Swap' : 'Place'} {at === from ? '' : signed(by)}</button>
      </div>
    </div>
  );
}

function Card({ id, held, hung, off }: { id: string; held?: string; hung: boolean; off: boolean }) {
  const a = art(id), st = STYLES[a.style], kind = held ? linkBetween(held, id) : null, look = kind && LINK_LOOK[kind];
  const year = yearOf(a);
  return (
    <button className={'hang-card' + (hung ? ' hung' : '') + (held === id ? ' on' : '')} disabled={off} onClick={() => hold(id)}
      style={look ? { borderColor: look.color, boxShadow: `0 0 0 3px ${look.color}66` } : undefined}
      aria-label={`${a.name}, ${a.author}, ${year}, ${st.name}, draws ${pull(a)}${hung ? ', on the wall' : ''}${look ? ', ' + look.name.toLowerCase() : ''}`}>
      <span className="hang-pull">{pull(a)}</span>
      {look && <span className="hang-tie" style={{ background: look.color }}>{look.icon}</span>}
      <ArtThumb art={a} size={58} />
      <b>{year}</b>
      <small>{a.author || 'Unknown'}</small>
      <small className="hang-style"><i style={{ background: st.color }} />{st.name}</small>
    </button>
  );
}

function Verdict() {
  const p = practice()!, mine = judge(p.row), best = judge(p.best), stars = starsFor(mine.total, p.bestTotal);
  const pct = Math.floor(mine.total / p.bestTotal * 100 + 1e-9), star = best.centre >= 0 ? art(p.best[best.centre]!).name : '';
  const tip = pct >= 100 ? 'These twelve cannot be hung any better.'
    : star && p.best[best.centre] !== p.row[mine.centre] ? `The best hang gives the space to “${star}”.`
      : !star && mine.centre >= 0 ? 'This time the best hang has no centrepiece at all.'
        : `You made ${mine.links.length} link${mine.links.length === 1 ? '' : 's'}. The best hang makes ${best.links.length}, in another order.`;
  return (
    <div className="hang-verdict">
      <span className="star-row big">{[0, 1, 2].map(i => <i key={i} className={i < stars ? 'on' : ''} style={{ animationDelay: i * 0.15 + 's' }}>★</i>)}</span>
      <b className="hang-pct">{pct}%</b>
      <span>of the best hang there is</span>
      <small className="muted">{tip}</small>
      <div className="row gap8 wrap center">
        <button className="btn" onClick={() => setStage('hang')}>Keep hanging</button>
        {pct < 100 && <button className="btn" onClick={() => setStage('best')}>Show me the best</button>}
        <button className="btn primary" onClick={again}>New pictures</button>
      </div>
    </div>
  );
}
