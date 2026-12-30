/* ============================================================
   GET ART — one page that answers "how do I get a new piece?",
   and a page for each way of doing it.
   ============================================================ */
import { useEffect, useRef, useState } from 'react';
import { PRICE, firstRefusal, rivalWants } from '../engine/circuit';
import { S, ui, setUi } from '../engine/store';
import { building, fmt, openSale, owned, donorOdds, startExpedition, acceptLoanRequest, declineLoanRequest } from '../engine/game';
import { art, artValue, rentedIds } from '../engine/econ';
import { rulesOf } from '../engine/scenario';
import { roomName } from '../engine/layout';
import { STYLES, RARITY_BANDS } from '../data/styles';
import { HOUSES, HOUSE_BY_ID, SITES, SITE_BY_ID, DIG_TIERS, UNLOCK, DONOR_MOODS } from '../data/world';
import type { Artifact } from '../data/types';
import { ArtThumb, RarityTag, StyleTag } from './common';
import { Steps } from './lessons';
import { PrivateSale } from './wing';
import { hallsBuilt } from '../engine/wing';
import { WING } from '../data/wing';

type Way = 'auction' | 'donor' | 'dig' | 'loan' | 'private';
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** how likely each rarity is, as one bar */
function Odds({ weights }: { weights: number[] }) {
  const all = weights.reduce((a, b) => a + b, 0) || 1;
  const top = weights.reduce((best, w, i) => (w > 0 ? i : best), 0), most = weights.indexOf(Math.max(...weights));
  return (
    <div className="odds">
      <div className="odds-bar">{weights.map((w, i) => w > 0 && <i key={i} style={{ flexGrow: w / all, background: RARITY_BANDS[i].hex }} />)}</div>
      <small>Mostly <b style={{ color: RARITY_BANDS[most].hex }}>{RARITY_BANDS[most].name}</b>{top !== most && <>, up to <b style={{ color: RARITY_BANDS[top].hex }}>{RARITY_BANDS[top].name}</b></>}</small>
    </div>
  );
}
/** the room whose theme this piece would suit, if you have one */
function Fits({ a }: { a: Artifact }) {
  const s = S(), id = rentedIds(s).find(r => s.rooms[r].theme === a.style);
  return id ? <span className="fits">✓ Suits the {roomName(id)}</span> : null;
}

export function Acquire() {
  const s = S();
  const [way, setWay] = useState<Way | null>(() => (['auction', 'donor', 'dig', 'loan', 'private'].includes(ui.tab ?? '') ? ui.tab as Way : null));
  const top = useRef<HTMLButtonElement>(null);
  useEffect(() => { top.current?.closest('.panel-body')?.scrollTo(0, 0); }, [way]);
  if (way) {
    return (
      <>
        <button ref={top} className="link back" onClick={() => setWay(null)}>‹ All ways to get art</button>
        {way === 'auction' && <Auctions />}
        {way === 'donor' && <Donors />}
        {way === 'dig' && <Digs />}
        {way === 'loan' && <Loans />}
        {way === 'private' && <PrivateSale />}
      </>
    );
  }
  const shut = !!rulesOf(s)?.noAuctions;
  const sale = openSale(s) ?? s.sales[s.sales.length - 1];
  const open = HOUSES.filter(h => s.level >= h.levelReq);
  const nextIn = Math.min(...open.map(h => h.every - (s.day % h.every)));
  const ready = s.expeditions.find(e => e.returnDay <= s.day), out = s.expeditions.find(e => e.returnDay > s.day);
  const digs = DIG_TIERS.filter(t => s.level >= t.levelReq);

  const ways: { id: Way; ico: string; name: string; line: string; status: string; tone: 'now' | 'wait' | 'lock'; odds?: number[] }[] = [
    { id: 'auction', ico: '🔨', name: 'Auctions', line: shut ? 'Closed to you in this museum.' : 'Pay for it: outbid the room.',
      status: shut ? 'Closed' : sale ? `${s.sales.length > 1 ? s.sales.length + ' open' : 'Open'} now` : `In ${plural(nextIn, 'day')}`, tone: shut ? 'lock' : sale ? 'now' : 'wait',
      odds: open[open.length - 1]?.weights },
    { id: 'donor', ico: '☕', name: 'Donors', line: 'Free: charm the owner over tea.',
      status: s.donations.length ? `${s.donations.length} waiting` : 'They come to you', tone: s.donations.length ? 'now' : 'wait', odds: donorOdds(s.level) },
    { id: 'dig', ico: '⛏️', name: 'Expeditions', line: 'Pick the style you want, then dig for it.',
      status: s.level < UNLOCK.expeditions ? `Level ${UNLOCK.expeditions}` : ready ? 'Ready to dig' : out ? `${plural(out.returnDay - s.day, 'day')} out` : 'Send a team',
      tone: s.level < UNLOCK.expeditions ? 'lock' : ready ? 'now' : 'wait', odds: (digs[digs.length - 1] ?? DIG_TIERS[0]).weights },
    ...(building().sections.some(x => x.id === WING) ? [{ id: 'private' as const, ico: '🖋️', name: 'Private sale', line: hallsBuilt(s).length ? 'Name any great work and pay its owner.' : 'Name any great work. Opens with the first hall of your own wing.',
      status: !hallsBuilt(s).length ? 'Build a hall' : s.deal ? `${plural(Math.max(1, s.deal.day - s.day), 'day')} away` : 'Any time', tone: !hallsBuilt(s).length ? 'lock' as const : s.deal ? 'wait' as const : 'now' as const }] : []),
  ];
  const lead = ready ? { ico: '⛏️', text: `The ${SITE_BY_ID[ready.siteId].name} team is ready`, act: 'Dig', go: () => setUi({ modal: { type: 'dig', expId: ready.id }, panel: null, selected: null }) }
    : s.donations[0] ? { ico: '☕', text: `${s.donations[0].donor} is at the door`, act: 'Meet', go: () => setUi({ modal: { type: 'charm', offerId: s.donations[0].id }, panel: null, selected: null }) }
      : sale && !shut ? { ico: '🔨', text: `${HOUSE_BY_ID[sale.houseId].name} is open`, act: 'See lots', go: () => setWay('auction') } : null;
  return (
    <>
      {lead ? (
        <div className="lead"><span className="lead-ico">{lead.ico}</span><span className="grow"><small>Best chance now</small><b>{lead.text}</b></span>
          <button className="btn primary glow" onClick={lead.go}>{lead.act}</button></div>
      ) : <div className="lead quiet"><span className="lead-ico">⏳</span><span className="grow"><small>Nothing on offer today</small>
        <b>{shut ? 'Donors call every few days' : `Next sale in ${plural(nextIn, 'day')}`}</b></span></div>}
      <div className="ways">
        {ways.map((w, i) => (
          <button key={w.id} className={'way ' + w.tone} style={{ animationDelay: i * 60 + 'ms' }} onClick={() => setWay(w.id)}>
            <span className={'way-ico way-' + w.id}>{w.ico}</span>
            <span className="grow"><b>{w.name}</b><span className="small">{w.line}</span>{w.odds && w.tone !== 'lock' && <Odds weights={w.odds} />}</span>
            <span className={'pill ' + w.tone}>{w.status}</span>
          </button>
        ))}
      </div>
      <p className="small muted">🎁 Now and then a visitor, a will or a stranger at the back door brings a piece too.</p>
      <h3>Earn from what you own</h3>
      <button className="way" onClick={() => setWay('loan')}>
        <span className="way-ico way-loan">🤝</span>
        <span className="grow"><b>Lend a piece</b><span className="small">Another museum pays to borrow it.</span></span>
        <span className={'pill ' + (s.level < UNLOCK.loans ? 'lock' : s.loanRequests.length ? 'now' : 'wait')}>{s.level < UNLOCK.loans ? `Level ${UNLOCK.loans}` : s.loanRequests.length ? plural(s.loanRequests.length, 'request') : 'Any time'}</span>
      </button>
    </>
  );
}

function Auctions() {
  const s = S();
  if (rulesOf(s)?.noAuctions) return <div className="empty">The auction houses will not deal with you here. Try donors and expeditions.</div>;
  return (
    <>
      <Steps id="auction" />
      <div className="list">
        {s.sales.map(sale => {
          const h = HOUSE_BY_ID[sale.houseId];
          return (
            <div key={sale.id} className="card open-sale">
              <div className="row gap8">
                <div className="grow">
                  <b>{h.name}</b>
                  <div className="small muted">{sale.day + 1 - s.day > 0 ? 'Open today and tomorrow' : 'Last day'} · {h.fee ? `entry ${fmt(h.fee)}` : 'free entry'}</div>
                  {s.money < h.fee && <div className="small bad-text">You need {fmt(h.fee - s.money)} more for the entry fee.</div>}
                </div>
                <button className="btn primary" disabled={s.money < h.fee}
                  onClick={() => setUi({ modal: { type: 'auction', saleId: sale.id }, panel: null, selected: null })}>Go in</button>
              </div>
              <div className="lots">
                {sale.lots.filter(id => !owned(id)).map(id => {
                  const a = art(id);
                  return (
                    <div key={id} className="lot-row">
                      <ArtThumb art={a} size={56} />
                      <span className="grow"><b>{a.name}</b><span className="row gap4 wrap"><RarityTag art={a} /><StyleTag art={a} /></span><Fits a={a} />{rivalWants(id) && <small className="bad-text">⚔️ {rivalWants(id)} wants it for their show</small>}</span>
                      <span className="lot-price"><b>{fmt(artValue(a))}</b><small>worth</small>{s.shows.length > 0 && <button className="btn" disabled={s.favour < PRICE.first || s.money < artValue(a)} title="Buy it at its value, before anyone can bid" onClick={() => { if (firstRefusal(id)) setUi({ modal: { type: 'reveal', artId: id, how: 'auction' } }); }}>Buy now · {PRICE.first} 🤝</button>}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <h3>Coming up</h3>
      <div className="list">
        {HOUSES.filter(h => !s.sales.some(x => x.houseId === h.id)).map(h => {
          const locked = s.level < h.levelReq, next = h.every - (s.day % h.every);
          return (
            <div key={h.id} className={'card quiet' + (locked ? ' locked' : '')}>
              <div className="row gap8"><b className="grow">{h.name}</b><span className={'pill ' + (locked ? 'lock' : 'wait')}>{locked ? `Level ${h.levelReq}` : `In ${plural(next, 'day')}`}</span></div>
              <Odds weights={h.weights} />
            </div>
          );
        })}
      </div>
    </>
  );
}

function Donors() {
  const s = S();
  return (
    <>
      <Steps id="charm" />
      {!s.donations.length && <div className="empty"><span className="big-ico sway">🚪</span><br />Nobody at the door today. Donors call every few days and bring better pieces as you level up.</div>}
      <div className="list">
        {s.donations.map(o => {
          const a = art(o.artId);
          return (
            <div key={o.id} className="card open-sale">
              <div className="row gap8">
                <ArtThumb art={a} />
                <div className="grow">
                  <b>{o.donor}</b>
                  <div className="small">{a.name}</div>
                  <div className="row gap4 wrap"><RarityTag art={a} /><StyleTag art={a} /></div>
                  <Fits a={a} />
                </div>
                <button className="btn primary" onClick={() => setUi({ modal: { type: 'charm', offerId: o.id }, panel: null, selected: null })}>Meet</button>
              </div>
              <div className="small muted">“{DONOR_MOODS.find(m => m.id === o.mood)?.line}” · {plural(o.expiresDay - s.day + 1, 'day')} left</div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function Digs() {
  const s = S();
  const [site, setSite] = useState(() => SITES.find(x => rentedIds(s).some(r => s.rooms[r].theme === x.style))?.id ?? SITES[0].id);
  if (s.level < UNLOCK.expeditions) {
    return <><Steps id="dig" /><div className="empty">Expeditions unlock at level {UNLOCK.expeditions}. You are level {s.level}.</div></>;
  }
  const full = s.expeditions.length >= 2;
  return (
    <>
      {s.expeditions.length > 0 && (
        <div className="list">
          {s.expeditions.map(e => {
            const sd = SITE_BY_ID[e.siteId], t = DIG_TIERS[e.tier], left = e.returnDay - s.day;
            return (
              <div key={e.id} className={'card' + (left <= 0 ? ' open-sale' : '')}>
                <div className="row gap8">
                  <span className="big-ico">{sd.icon}</span>
                  <div className="grow"><b>{sd.name}</b><div className="small muted">{t.name}{left > 0 && ` · digs in ${plural(left, 'day')}`}</div>
                    {left > 0 && <div className="trek"><i style={{ left: Math.min(94, (1 - left / t.days) * 100) + '%' }}>🚙</i></div>}</div>
                  {left <= 0 && <button className="btn primary glow" onClick={() => setUi({ modal: { type: 'dig', expId: e.id }, panel: null, selected: null })}>Dig!</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <Steps id="dig" />
      <h3>1. Where? It decides the style</h3>
      <div className="grid sites">
        {SITES.map(sd => (
          <button key={sd.id} className={'tile' + (site === sd.id ? ' on' : '')} onClick={() => setSite(sd.id)}>
            <span className="theme-ico">{sd.icon}</span><b>{sd.name}</b>
            <span className="small" style={{ color: STYLES[sd.style].color }}>{STYLES[sd.style].name}</span>
          </button>
        ))}
      </div>
      <h3>2. How big? It decides the rarity</h3>
      {full && <div className="note">Both teams are out. Wait for one to come back.</div>}
      <div className="list">
        {DIG_TIERS.map((t, i) => {
          const locked = s.level < t.levelReq;
          return (
            <div key={i} className={'card' + (locked ? ' locked' : '')}>
              <div className="row gap8">
                <div className="grow">
                  <b>{t.name}</b>
                  <div className="small muted">{locked ? `Unlocks at level ${t.levelReq}` : `Back in ${plural(t.days, 'day')}`}
                    {!locked && s.money < t.cost && <span className="bad-text"> · need {fmt(t.cost - s.money)} more</span>}</div>
                  <Odds weights={t.weights} />
                </div>
                <button className="btn primary" disabled={locked || s.money < t.cost || full} onClick={() => startExpedition(site, i)}>{fmt(t.cost)}</button>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function Loans() {
  const s = S();
  if (s.level < UNLOCK.loans) return <div className="empty">Lending pieces to other museums unlocks at level {UNLOCK.loans}.</div>;
  return (
    <>
      {!s.loanRequests.length && <div className="empty">No requests right now. You can also tap any piece and choose “Rent out”.</div>}
      <div className="list">
        {s.loanRequests.map(r => {
          const a = art(r.artId);
          return (
            <div key={r.id} className="card">
              <div className="row gap8">
                <ArtThumb art={a} />
                <div className="grow">
                  <b>{r.museum}</b>
                  <div className="small">wants {a.name}</div>
                  <div className="small muted">{r.days} days · pays <b className="good-text">{fmt(r.fee)}</b></div>
                </div>
              </div>
              <div className="row gap6">
                <button className="btn primary" onClick={() => acceptLoanRequest(r.id)}>Lend it</button>
                <button className="btn ghost" onClick={() => declineLoanRequest(r.id)}>Decline</button>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
