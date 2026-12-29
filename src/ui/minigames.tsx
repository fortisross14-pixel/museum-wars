/* ============================================================
   MINIGAME SCREENS — auction room, donor charm, expedition dig.
   ============================================================ */
import { rivalWants } from '../engine/circuit';
import { useEffect, useRef, useState } from 'react';
import { S, setUi, fx } from '../engine/store';
import {
  fmt, winLot, closeSale, spend, resolveDonation, digRelic, finishExpedition, digCashValue, owned,
} from '../engine/game';
import { art, artValue } from '../engine/econ';
import {
  makeLot, stepLot, playerBid, jumpAmount, bidderMood, makeCharm, charmScore, charmResult, CHARM_STEPS,
  makeDig, digAt, STAGE_TIME,
} from '../engine/minigames';
import type { Lot, DigBoard } from '../engine/minigames';
import { HOUSE_BY_ID, SITE_BY_ID, DIG_TIERS, DONOR_MOODS } from '../data/world';
import type { Artifact } from '../data/types';
import { ArtThumb, RarityTag, StyleTag, Modal, Bar } from './common';
import { Lesson } from './lessons';
import type { LessonId } from './lessons';
import { lessonSeen } from './calm';
import { Reveal } from './reveal';

/** the picture guide opens by itself the first time, and behind ? after that */
function useLesson(id: LessonId) {
  const [open, setOpen] = useState(() => !lessonSeen(id));
  return {
    open,
    card: <Modal><Lesson id={id} done={() => setOpen(false)} label="Got it, let me play" /></Modal>,
    help: <button className="help-btn" aria-label="How this works" onClick={() => setOpen(true)}>?</button>,
  };
}

/** where the bidding stands against what the piece is worth */
function PriceTrack({ bid, value }: { bid: number; value: number }) {
  const k = Math.min(1, bid / (value * 1.4));
  const word = !bid ? 'No bids yet' : bid < value * 0.7 ? 'A bargain' : bid <= value ? 'A fair price' : 'More than it is worth';
  const tone = !bid ? '' : bid < value * 0.7 ? 'good' : bid <= value ? 'warn' : 'bad';
  return (
    <div className="track">
      <div className="track-bar"><i className="t-good" style={{ width: '50%' }} /><i className="t-warn" style={{ width: '21.4%' }} /><i className="t-bad" style={{ width: '28.6%' }} />
        <b className="track-pin" style={{ left: k * 100 + '%' }} /><span className="track-worth" style={{ left: '71.4%' }}>worth {fmt(value)}</span></div>
      <div className={'track-word ' + tone}>{word}</div>
    </div>
  );
}

/** run a callback every animation frame while `active` */
function useFrame(active: boolean, cb: (dt: number) => void) {
  const ref = useRef(cb);
  useEffect(() => { ref.current = cb; });
  useEffect(() => {
    if (!active) return;
    let raf = 0, last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      ref.current(dt);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
}

function PieceHeader({ a, note }: { a: Artifact; note?: string }) {
  return (
    <div className="row gap12 mg-piece">
      <ArtThumb art={a} size={104} />
      <div className="grow col gap4">
        <b className="mg-name">{a.name}</b>
        <span className="small muted">{a.author === 'Unknown' ? '' : a.author + ' · '}{a.year}</span>
        <span className="row gap4 wrap"><RarityTag art={a} /><StyleTag art={a} /></span>
        {note && <span className="small">{note}</span>}
      </div>
    </div>
  );
}

const MOOD_WORD: Record<string, string> = { '😎': 'Plenty left', '🤔': 'Thinking', '😰': 'Nearly out', '🏳️': 'Out' };

/* ------------------------------------------------------------
   AUCTION
   ------------------------------------------------------------ */
export function AuctionGame({ saleId }: { saleId: number }) {
  const s = S();
  const sale = s.sales.find(x => x.id === saleId);
  const [paid, setPaid] = useState(false);
  const [index, setIndex] = useState(0);
  const [lot, setLot] = useState<Lot | null>(null);
  const [live, setLive] = useState(false);
  const [, force] = useState(0);
  const [bought, setBought] = useState<string[]>([]);
  // fix the list of lots on entry: anything already owned is skipped, and wins do not shift it
  const [lots] = useState<string[]>(() => (sale ? sale.lots.filter(id => !owned(id)) : []));
  const settled = useRef(false);
  const lesson = useLesson('auction');

  useFrame(live && !!lot && !lot.over && !lesson.open, dt => {
    if (!lot) return;
    stepLot(lot, dt);
    if (lot.over && !settled.current) {
      settled.current = true;
      if (lot.won && winLot(lot.artId, lot.bid)) { setBought(b => [...b, lot.artId]); fx.sound?.('good'); }
      else if (lot.leader >= 0) fx.sound?.('bad');
    }
    force(n => n + 1);
  });

  if (!sale || !lots.length) return null;
  if (lesson.open) return lesson.card;
  const house = HOUSE_BY_ID[sale.houseId];
  const leave = () => { closeSale(saleId); setUi({ modal: null, panel: bought.length ? 'collection' : null }); };

  if (!paid) {
    return (
      <Modal>
        {lesson.help}
        <div className="event-ico bounce">🔨</div>
        <h2>{house.name}</h2>
        <p className="muted">{lots.length === 1 ? 'One lot today.' : `${lots.length} lots today, one after another. Skip any you like.`}</p>
        <div className="lots">
          {lots.map((id, i) => { const l = art(id); return (
            <div key={id} className="lot-row" style={{ animationDelay: 0.1 + i * 0.1 + 's' }}>
              <ArtThumb art={l} size={60} />
              <span className="grow"><b>{l.name}</b><span className="row gap4 wrap"><RarityTag art={l} /><StyleTag art={l} /></span></span>
              <span className="lot-price"><b>{fmt(artValue(l))}</b><small>worth</small></span>
            </div>); })}
        </div>
        <div className="row gap8 center">
          <button className="btn big primary" onClick={() => {
            if (house.fee && !spend(house.fee)) return;
            setPaid(true); setLot(makeLot(lots[0], rivalWants(lots[0])));
          }}>{house.fee ? `Take a paddle · ${fmt(house.fee)}` : 'Take a paddle'}</button>
          <button className="btn big" onClick={() => setUi({ modal: null })}>Leave</button>
        </div>
      </Modal>
    );
  }
  if (!lot) return null;
  const a = art(lot.artId);
  const youLead = lot.leader === -2;
  const jump = jumpAmount(lot);
  const next = () => {
    if (index + 1 >= lots.length) { leave(); return; }
    settled.current = false;
    setIndex(index + 1); setLot(makeLot(lots[index + 1], rivalWants(lots[index + 1]))); setLive(false);
  };
  if (lot.over && bought.includes(lot.artId)) {
    return <Modal key={lot.artId}><Reveal artId={lot.artId} how="auction" next={next} more={index + 1 < lots.length} leaving={() => closeSale(saleId)} nextLabel={index + 1 >= lots.length ? 'Leave the saleroom' : 'On to the next lot'} /></Modal>;
  }
  const count = live && !lot.over ? ['', 'Going once…', 'Going twice…'][lot.stage] : '';
  return (
    <Modal wide>
      {lesson.help}
      <div className="mg-top"><b>{house.name}</b><span>Lot {index + 1} of {lots.length}</span><span>💰 {fmt(s.money)}</span></div>
      <PieceHeader a={a} />
      <div className="bidders">
        {lot.bidders.map((b, i) => (
          <div key={i} className={'bidder' + (lot.leader === i ? ' lead' : '') + (b.out ? ' out' : '')}>
            <span key={bidderMood(lot, i)} className="mood bump">{bidderMood(lot, i)}</span><small>{b.name}</small>
            <em>{MOOD_WORD[bidderMood(lot, i)]}</em>
          </div>
        ))}
        <div className={'bidder you' + (youLead ? ' lead' : '')}><span className="mood">🙋</span><small>You</small><em>{youLead ? 'Leading' : live ? 'Your call' : ''}</em></div>
      </div>
      <div className={'gavel stage-' + (live ? lot.stage : 0)}>
        <span key={lot.stage + ':' + lot.over} className={'gavel-ico' + (live && (lot.stage > 0 || lot.over) ? ' hit' : '')} aria-hidden="true">🔨</span>
        <div key={count || lot.line} className="gavel-line say">{live ? count || lot.line : 'Ready when you are.'}</div>
        <div key={lot.bid} className={'gavel-bid' + (lot.bid ? ' bump' : '')}>{lot.bid ? fmt(lot.bid) : `Opens at ${fmt(lot.ask)}`}</div>
        {live && !lot.over && <Bar value={(lot.stage * STAGE_TIME + (STAGE_TIME - Math.max(0, Math.min(STAGE_TIME, lot.stageLeft)))) / (STAGE_TIME * 3)} color={lot.stage === 2 ? '#e8504a' : lot.stage === 1 ? '#f0b23c' : '#5aa9e6'} />}
      </div>
      <PriceTrack bid={lot.bid} value={artValue(a)} />
      {!live ? (
        <div className="row gap8 center">
          <button className="btn big primary" onClick={() => setLive(true)}>Start bidding</button>
          <button className="btn big" onClick={next}>Skip this lot</button>
        </div>
      ) : lot.over ? (
        <div className="col gap8 center">
          <div className="verdict warn bump">{lot.won ? 'The sale fell through.' : lot.line}</div>
          <button className="btn big primary" onClick={next}>{index + 1 >= lots.length ? 'Leave the saleroom' : 'Next lot'}</button>
        </div>
      ) : (
        <div className="row gap8 center wrap">
          <button className={'btn big primary' + (youLead || s.money < lot.ask ? '' : ' glow')} disabled={youLead || s.money < lot.ask}
            onClick={() => { if (playerBid(lot, false, s.money)) fx.sound?.('bid'); force(n => n + 1); }}>
            {youLead ? 'You lead: hold on' : `Bid ${fmt(lot.ask)}`}
          </button>
          <button className="btn big" disabled={youLead || s.money < jump}
            onClick={() => { if (playerBid(lot, true, s.money)) fx.sound?.('bid'); force(n => n + 1); }}>
            <span className="two-line">Jump to {fmt(jump)}<small>may scare rivals off</small></span>
          </button>
          <button className="btn big ghost" onClick={next}>Walk away</button>
        </div>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------
   DONOR CHARM
   ------------------------------------------------------------ */
/** six points to win, and what three and five of them buy */
function CharmGoal({ total }: { total: number }) {
  return (
    <div className="goal-track" aria-label={`${total} points of 6. 3 points: lent for 20 days. 5 points: yours to keep.`}>
      {[1, 2, 3, 4, 5, 6].map(i => <i key={i} className={(i <= total ? 'on' : '') + (i === 3 ? ' lend' : i === 5 ? ' keep' : '')} />)}
      <span className="g-lend">🤝 lent</span><span className="g-keep">🎁 yours</span>
    </div>
  );
}
export function CharmGame({ offerId }: { offerId: number }) {
  const s = S();
  const offer = s.donations.find(x => x.id === offerId);
  const [rounds] = useState(() => offer ? makeCharm(offer.artId, s.level) : []);
  const [round, setRound] = useState(-1);          // -1 intro, 0..2 playing, 3 done
  const [scores, setScores] = useState<number[]>([]);
  const [pos, setPos] = useState(0);
  const [flash, setFlash] = useState<number | null>(null);
  const t = useRef(0);
  const lesson = useLesson('charm');

  const playing = round >= 0 && round < 3 && flash === null && !lesson.open;
  useFrame(playing, dt => {
    t.current += dt * rounds[round].speed;
    const tri = t.current % 2;
    setPos(tri < 1 ? tri : 2 - tri);
  });
  const stop = () => {
    if (!playing) return;
    const sc = charmScore(rounds[round], pos);
    fx.sound?.(sc === 2 ? 'good' : sc === 1 ? 'bid' : 'bad');
    setFlash(sc);
    setTimeout(() => {
      setScores(x => [...x, sc]);
      setFlash(null);
      t.current = Math.random() * 2;
      setRound(r => r + 1);
    }, 800);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (playing && !e.repeat && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); stop(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!offer) return null;
  const a = art(offer.artId);
  const total = scores.reduce((n, x) => n + x, 0);
  const mood = DONOR_MOODS.find(m => m.id === offer.mood)?.line;

  if (lesson.open) return lesson.card;
  if (round === -1) {
    return (
      <Modal>
        {lesson.help}
        <div className="event-ico bounce">☕</div>
        <h2>{offer.donor}</h2>
        <p className="muted">“{mood}”</p>
        <PieceHeader a={a} />
        <CharmGoal total={0} />
        <div className="row gap8 center">
          <button className="btn big primary" onClick={() => setRound(0)}>Put the kettle on</button>
          <button className="btn big" onClick={() => setUi({ modal: null })}>Later</button>
        </div>
      </Modal>
    );
  }
  if (round >= 3) {
    const result = charmResult(total);
    if (result === 'fail') {
      return (
        <Modal>
          <div className="event-ico bounce">🚪</div>
          <h2>Not today</h2>
          <p className="muted">{offer.donor} thanks you for the tea and takes it home.</p>
          <CharmGoal total={total} />
          <button className="btn big primary" onClick={() => { resolveDonation(offerId, result); setUi({ modal: null }); }}>Oh well</button>
        </Modal>
      );
    }
    return (
      <Modal>
        <div className="event-ico bounce">{result === 'permanent' ? '🎁' : '🤝'}</div>
        <h2>{result === 'permanent' ? 'They are delighted!' : 'They will think about it'}</h2>
        <p className="muted">{result === 'permanent' ? `${offer.donor} signs it over to the museum.` : `${offer.donor} will lend it for 20 days and see how it goes.`}</p>
        <CharmGoal total={total} />
        <button className="btn big primary glow" onClick={() => {
          resolveDonation(offerId, result);
          setUi({ modal: { type: 'reveal', artId: a.id, how: result === 'permanent' ? 'gift' : 'loan' } });
        }}>Unwrap it</button>
      </Modal>
    );
  }
  const r = rounds[round];
  const face = flash === 2 ? '😍' : flash === 1 ? '😊' : flash === 0 ? '😐' : total >= 3 ? '😊' : '🙂';
  return (
    <Modal>
      {lesson.help}
      <div className="mg-top"><b>{offer.donor}</b><span>{CHARM_STEPS[round]}</span></div>
      <div key={'f' + flash + round} className="charm-face bump">{face}</div>
      <div className="pips">
        {[0, 1, 2].map(i => (
          <span key={i} className={'pip' + (scores[i] === 2 ? ' gold' : scores[i] === 1 ? ' green' : scores[i] === 0 ? ' miss' : i === round ? ' now' : '')}>
            {scores[i] === 2 ? '★' : scores[i] === 1 ? '✓' : scores[i] === 0 ? '✕' : i + 1}
          </span>
        ))}
      </div>
      <div className={'meter' + (flash === null ? '' : ' frozen s' + flash)} onPointerDown={stop}>
        <div className="meter-zone" style={{ left: (r.center - r.half) * 100 + '%', width: r.half * 200 + '%' }} />
        <div className="meter-gold" style={{ left: (r.center - r.half * 0.36) * 100 + '%', width: r.half * 72 + '%' }} />
        <div className="meter-needle" style={{ left: pos * 100 + '%' }} />
      </div>
      <div key={'v' + flash} className={'verdict ' + (flash === null ? '' : flash > 0 ? 'good bump' : 'bad bump')}>
        {flash === 2 ? 'Perfect! +2' : flash === 1 ? 'Nicely done +1' : flash === 0 ? 'Awkward silence…' : 'Tap when the needle is in the green'}
      </div>
      <CharmGoal total={total + (flash ?? 0)} />
      <button className="btn big primary wide" onPointerDown={e => { e.stopPropagation(); stop(); }}>Now!</button>
    </Modal>
  );
}

/* ------------------------------------------------------------
   EXPEDITION DIG
   ------------------------------------------------------------ */
const HINT_COLORS = ['#ff9d94', '#ff9d94', '#ffb778', '#ffd66e', '#b9e3a4', '#a5d5fb', '#c9d3f2', '#d9d9e2'];

export function DigGame({ expId }: { expId: number }) {
  const s = S();
  const exp = s.expeditions.find(x => x.id === expId);
  const [relic] = useState<Artifact | null>(() => digRelic(expId));
  const [board] = useState<DigBoard | null>(() => exp ? makeDig(exp.tier, S().research.done.includes('fieldwork') ? 2 : 0) : null);
  const [cash, setCash] = useState(0);
  const [, force] = useState(0);
  const [packed, setPacked] = useState(false);
  const lesson = useLesson('dig');
  /** the squares that the last number could mean, lit for a moment */
  const [ping, setPing] = useState<{ i: number; d: number; n: number } | null>(null);
  const [lootBonus] = useState(() => (exp ? digCashValue(exp.tier) * 4 : 0));
  if (!exp || !board) return null;
  if (lesson.open) return lesson.card;
  const site = SITE_BY_ID[exp.siteId];
  const tier = DIG_TIERS[exp.tier];
  const done = board.done || packed;

  const dig = (i: number) => {
    const kind = digAt(board, i);
    fx.sound?.(kind === 'relic' ? 'good' : kind === 'cache' ? 'coin' : 'dig');
    if (kind === 'cache') setCash(c => c + digCashValue(exp.tier));
    const c = board.cells[i];
    setPing(p => (kind === 'empty' ? { i, d: c.hint, n: (p?.n ?? 0) + 1 } : null));
    force(n => n + 1);
  };
  const near = (j: number) => !!ping && Math.abs(j % board.size - ping.i % board.size) + Math.abs(Math.floor(j / board.size) - Math.floor(ping.i / board.size)) === ping.d;
  const finish = () => {
    const got = board.relicFound && relic ? relic.id : null;
    finishExpedition(expId, got, cash + (board.relicFound && !relic ? lootBonus : 0));
    setUi({ modal: got ? { type: 'reveal', artId: got, how: 'dig' } : null });
  };
  const loot = cash + (board.relicFound && !relic ? lootBonus : 0);
  return (
    <Modal wide>
      {lesson.help}
      <div className="mg-top"><b>{site.icon} {site.name}</b><span>{tier.name}</span></div>
      <div className="dig-status">
        <span key={'d' + board.digsLeft} className={'dig-left bump' + (board.digsLeft <= 2 ? ' low' : '')}>⛏️ {board.digsLeft} <small>digs left</small></span>
        <span className={'dig-left' + (board.relicFound ? ' got' : '')}>🏺 <small>{board.relicFound ? 'found!' : 'still buried'}</small></span>
        <span key={'c' + cash} className={'dig-left' + (cash ? ' bump' : '')}>💰 {fmt(cash)}</span>
      </div>
      {!done && <p className="small muted center-text">{ping ? `${ping.d} step${ping.d === 1 ? '' : 's'} away: it is under one of the lit squares.` : 'A number tells you how many steps to the nearest find.'}</p>}
      <div className={'dig site-' + site.id} style={{ gridTemplateColumns: `repeat(${board.size}, 1fr)` }}>
        {board.cells.map((c, i) => {
          const show = c.dug || (done && c.kind !== 'empty');
          let cls = 'dig-cell', label = '';
          if (c.kind === 'rock') { cls += ' rock'; label = '🪨'; }
          else if (show && c.kind === 'relic') { cls += c.dug ? ' relic' : ' missed'; label = '🏺'; }
          else if (show && c.kind === 'cache') { cls += c.dug ? ' cache' : ' missed'; label = '💰'; }
          else if (c.dug) { cls += ' dug'; label = String(c.hint); }
          else if (!done && near(i)) cls += ' near';
          if (c.dug) cls += ' turned';
          return (
            <button key={i + ':' + (cls.includes('near') ? ping?.n : '')} className={cls} aria-label={label ? undefined : `Square ${i + 1}`} disabled={done || c.dug || c.kind === 'rock'}
              style={c.dug && c.kind === 'empty' ? { color: HINT_COLORS[Math.min(c.hint, 7)] } : undefined}
              onClick={() => dig(i)}>{label}</button>
          );
        })}
      </div>
      {done ? (
        <div className="col gap8 center">
          <div className={'verdict bump ' + (board.relicFound ? 'good' : 'warn')}>
            {board.relicFound && relic ? 'You found the relic!' : board.relicFound ? 'The tomb was robbed long ago, but its offerings remain.' : 'Out of digs. The relic stays buried.'}
          </div>
          {loot > 0 && <div className="event-money good bump">+{fmt(loot)} in finds</div>}
          <button className={'btn big primary' + (board.relicFound && relic ? ' glow' : '')} onClick={finish}>{board.relicFound && relic ? 'See what it is' : 'Head home'}</button>
        </div>
      ) : (
        <div className="row gap8 center">
          <span className="small muted">{board.relicFound ? 'Relic found! Dig on for coins, or stop here.' : ''}</span>
          <button className="btn" onClick={() => setPacked(true)}>{board.relicFound ? 'Stop here' : 'Give up and go home'}</button>
        </div>
      )}
    </Modal>
  );
}
