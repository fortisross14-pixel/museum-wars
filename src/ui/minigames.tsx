/* ============================================================
   MINIGAME SCREENS — auction room, donor charm, expedition dig.
   ============================================================ */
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

  useFrame(live && !!lot && !lot.over, dt => {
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
  const house = HOUSE_BY_ID[sale.houseId];
  const leave = () => { closeSale(saleId); setUi({ modal: null, panel: bought.length ? 'collection' : null }); };

  if (!paid) {
    return (
      <Modal>
        <div className="event-ico">🔨</div>
        <h2>{house.name}</h2>
        <p className="muted">{house.blurb}</p>
        <div className="row gap8 center">{lots.map(id => <ArtThumb key={id} art={art(id)} size={72} />)}</div>
        <p className="small muted">Bid against the room. Watch their faces: 😎 has money left, 😰 is near the limit.</p>
        <div className="row gap8 center">
          <button className="btn big primary" onClick={() => {
            if (house.fee && !spend(house.fee)) return;
            setPaid(true); setLot(makeLot(lots[0]));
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
    setIndex(index + 1); setLot(makeLot(lots[index + 1])); setLive(false);
  };
  return (
    <Modal wide>
      <div className="mg-top"><b>{house.name}</b><span>Lot {index + 1} of {lots.length}</span><span>💰 {fmt(s.money)}</span></div>
      <PieceHeader a={a} note={`Estimate ${fmt(artValue(a))}`} />
      <div className="bidders">
        {lot.bidders.map((b, i) => (
          <div key={i} className={'bidder' + (lot.leader === i ? ' lead' : '') + (b.out ? ' out' : '')}>
            <span className="mood">{bidderMood(lot, i)}</span><small>{b.name}</small>
          </div>
        ))}
        <div className={'bidder you' + (youLead ? ' lead' : '')}><span className="mood">🙋</span><small>You</small></div>
      </div>
      <div className="gavel">
        <div className="gavel-line">{live ? lot.line : 'Ready when you are.'}</div>
        <div className="gavel-bid">{lot.bid ? fmt(lot.bid) : '—'}</div>
        {live && !lot.over && <Bar value={(lot.stage * STAGE_TIME + (STAGE_TIME - Math.max(0, Math.min(STAGE_TIME, lot.stageLeft)))) / (STAGE_TIME * 3)} color={lot.stage === 2 ? '#e8504a' : lot.stage === 1 ? '#f0b23c' : '#5aa9e6'} />}
      </div>
      {!live ? (
        <div className="row gap8 center">
          <button className="btn big primary" onClick={() => setLive(true)}>Start bidding</button>
          <button className="btn big" onClick={next}>Skip this lot</button>
        </div>
      ) : lot.over ? (
        <div className="col gap8 center">
          <div className={'verdict ' + (bought.includes(lot.artId) ? 'good' : 'warn')}>
            {bought.includes(lot.artId) ? `Yours for ${fmt(lot.bid)}!` : lot.won ? 'The sale fell through.' : lot.line}
          </div>
          <button className="btn big primary" onClick={next}>{index + 1 >= lots.length ? 'Leave the saleroom' : 'Next lot'}</button>
        </div>
      ) : (
        <div className="row gap8 center wrap">
          <button className="btn big primary" disabled={youLead || s.money < lot.ask}
            onClick={() => { if (playerBid(lot, false, s.money)) fx.sound?.('bid'); force(n => n + 1); }}>
            {youLead ? 'You lead' : `Bid ${fmt(lot.ask)}`}
          </button>
          <button className="btn big" disabled={youLead || s.money < jump}
            onClick={() => { if (playerBid(lot, true, s.money)) fx.sound?.('bid'); force(n => n + 1); }}>
            Jump to {fmt(jump)}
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
export function CharmGame({ offerId }: { offerId: number }) {
  const s = S();
  const offer = s.donations.find(x => x.id === offerId);
  const [rounds] = useState(() => offer ? makeCharm(offer.artId, s.level) : []);
  const [round, setRound] = useState(-1);          // -1 intro, 0..2 playing, 3 done
  const [scores, setScores] = useState<number[]>([]);
  const [pos, setPos] = useState(0);
  const [flash, setFlash] = useState<number | null>(null);
  const t = useRef(0);

  const playing = round >= 0 && round < 3 && flash === null;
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

  if (round === -1) {
    return (
      <Modal>
        <h2>{offer.donor}</h2>
        <p className="muted">“{mood}”</p>
        <PieceHeader a={a} />
        <p className="small muted">Charm them in three moments. Stop the needle in the green; the gold centre is perfect. Do well and it is yours to keep; do fairly and they lend it for 20 days.</p>
        <div className="row gap8 center">
          <button className="btn big primary" onClick={() => setRound(0)}>Put the kettle on</button>
          <button className="btn big" onClick={() => setUi({ modal: null })}>Later</button>
        </div>
      </Modal>
    );
  }
  if (round >= 3) {
    const result = charmResult(total);
    return (
      <Modal>
        <div className="event-ico">{result === 'permanent' ? '🎁' : result === 'temporary' ? '🤝' : '🚪'}</div>
        <h2>{result === 'permanent' ? 'A gift for good!' : result === 'temporary' ? 'A 20-day loan' : 'Not today'}</h2>
        <p className="muted">{result === 'permanent' ? `${offer.donor} signs it over to the museum.`
          : result === 'temporary' ? `${offer.donor} will lend it and see how it goes.`
            : `${offer.donor} thanks you for the tea and takes it home.`}</p>
        {result !== 'fail' && <PieceHeader a={a} />}
        <button className="btn big primary" onClick={() => {
          resolveDonation(offerId, result);
          setUi({ modal: null, panel: result === 'fail' ? null : 'collection' });
        }}>{result === 'fail' ? 'Oh well' : 'Wonderful'}</button>
      </Modal>
    );
  }
  const r = rounds[round];
  return (
    <Modal>
      <div className="mg-top"><b>{offer.donor}</b><span>{CHARM_STEPS[round]}</span></div>
      <div className="pips">
        {[0, 1, 2].map(i => (
          <span key={i} className={'pip' + (scores[i] === 2 ? ' gold' : scores[i] === 1 ? ' green' : scores[i] === 0 ? ' miss' : i === round ? ' now' : '')}>
            {scores[i] === 2 ? '★' : scores[i] === 1 ? '✓' : scores[i] === 0 ? '✕' : i + 1}
          </span>
        ))}
      </div>
      <div className="meter" onPointerDown={stop}>
        <div className="meter-zone" style={{ left: (r.center - r.half) * 100 + '%', width: r.half * 200 + '%' }} />
        <div className="meter-gold" style={{ left: (r.center - r.half * 0.36) * 100 + '%', width: r.half * 72 + '%' }} />
        <div className="meter-needle" style={{ left: pos * 100 + '%' }} />
      </div>
      <div className={'verdict ' + (flash === 2 ? 'good' : flash === 1 ? 'good' : flash === 0 ? 'bad' : '')}>
        {flash === 2 ? 'Perfect!' : flash === 1 ? 'Nicely done' : flash === 0 ? 'Awkward silence…' : ' '}
      </div>
      <button className="btn big primary wide" onPointerDown={e => { e.stopPropagation(); stop(); }}>Now!</button>
    </Modal>
  );
}

/* ------------------------------------------------------------
   EXPEDITION DIG
   ------------------------------------------------------------ */
const HINT_COLORS = ['#e8504a', '#e8504a', '#f08a3c', '#f0b23c', '#7fb36a', '#5aa9e6', '#7f8fb8', '#8a8fa0'];

export function DigGame({ expId }: { expId: number }) {
  const s = S();
  const exp = s.expeditions.find(x => x.id === expId);
  const [relic] = useState<Artifact | null>(() => digRelic(expId));
  const [board] = useState<DigBoard | null>(() => exp ? makeDig(exp.tier, S().research.done.includes('fieldwork') ? 2 : 0) : null);
  const [cash, setCash] = useState(0);
  const [, force] = useState(0);
  const [packed, setPacked] = useState(false);
  const [lootBonus] = useState(() => (exp ? digCashValue(exp.tier) * 4 : 0));
  if (!exp || !board) return null;
  const site = SITE_BY_ID[exp.siteId];
  const tier = DIG_TIERS[exp.tier];
  const done = board.done || packed;

  const dig = (i: number) => {
    const kind = digAt(board, i);
    fx.sound?.(kind === 'relic' ? 'good' : kind === 'cache' ? 'coin' : 'dig');
    if (kind === 'cache') setCash(c => c + digCashValue(exp.tier));
    force(n => n + 1);
  };
  const finish = () => {
    const got = board.relicFound && relic ? relic.id : null;
    finishExpedition(expId, got, cash + (board.relicFound && !relic ? lootBonus : 0));
    setUi({ modal: null, panel: got ? 'collection' : null });
  };
  return (
    <Modal wide>
      <div className="mg-top"><b>{site.icon} {site.name}</b><span>{tier.name}</span><span>⛏ {board.digsLeft} digs</span></div>
      {!done && <p className="small muted center-text">Each number is how many steps to the nearest buried find. Follow them down.</p>}
      <div className="dig" style={{ gridTemplateColumns: `repeat(${board.size}, 1fr)` }}>
        {board.cells.map((c, i) => {
          const show = c.dug || (done && c.kind !== 'empty');
          let cls = 'dig-cell', label = '';
          if (c.kind === 'rock') { cls += ' rock'; label = '🪨'; }
          else if (show && c.kind === 'relic') { cls += c.dug ? ' relic' : ' missed'; label = '🏺'; }
          else if (show && c.kind === 'cache') { cls += c.dug ? ' cache' : ' missed'; label = '💰'; }
          else if (c.dug) { cls += ' dug'; label = String(c.hint); }
          return (
            <button key={i} className={cls} disabled={done || c.dug || c.kind === 'rock'}
              style={c.dug && c.kind === 'empty' ? { color: HINT_COLORS[Math.min(c.hint, 7)] } : undefined}
              onClick={() => dig(i)}>{label}</button>
          );
        })}
      </div>
      {done ? (
        <div className="col gap8 center">
          {board.relicFound && relic ? <PieceHeader a={relic} note="Found it!" />
            : board.relicFound
              ? <div className="verdict good">The tomb was robbed long ago, but its offerings remain.</div>
              : <div className="verdict warn">The relic stays buried.</div>}
          {cash + (board.relicFound && !relic ? lootBonus : 0) > 0 && (
            <div className="event-money good">+{fmt(cash + (board.relicFound && !relic ? lootBonus : 0))} in finds</div>
          )}
          <button className="btn big primary" onClick={finish}>Head home</button>
        </div>
      ) : (
        <div className="row gap8 center">
          <span className="small muted">{board.relicFound ? 'Relic found! Keep digging for coins, or go.' : `Small finds: ${fmt(cash)}`}</span>
          <button className="btn" onClick={() => setPacked(true)}>Pack up</button>
        </div>
      )}
    </Modal>
  );
}
