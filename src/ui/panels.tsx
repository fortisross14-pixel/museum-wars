/* ============================================================
   PANELS — collection, decorate, acquire, museum, rankings, room.
   Each block: a headline and one short line; detail is a tap away.
   ============================================================ */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { S, ui, setUi, toast } from '../engine/store';
import {
  stats, fmt, building, setTicket, startMarketing, setTheme, setFinish, setLighting, canClose, closeRoom,
  canRent, moveCost, startExpedition, acceptLoanRequest, declineLoanRequest, autoPlace, checkProgress, setAutoTicket, hire, fire, roomRent,
} from '../engine/game';
import {
  art, artValue, pieceAppeal, isHome, rankings, themeCost, marketingCost, THEME_MATCH, WING_BONUS, DECOR_BONUS, AMENITY_BONUS,
  WAGES, STAFF_LEVEL, TILES_PER_GUARD,
} from '../engine/econ';
import { roomGeo, roomInfo, allRooms } from '../engine/layout';
import { rulesOf } from '../engine/scenario';
import { BUILDINGS } from '../data/buildings';
import { DECOR, FLOORS, WALLS, LIGHTING } from '../data/decor';
import { STYLES, STYLE_IDS, placementKind, RARITY_BANDS } from '../data/styles';
import { HOUSES, HOUSE_BY_ID, SITES, SITE_BY_ID, DIG_TIERS, UNLOCK, LEAGUE_NAME, DONOR_MOODS } from '../data/world';
import type { League } from '../data/world';
import type { Artifact, OwnedPiece, StyleId } from '../data/types';
import { ArtThumb, DecorThumb, RarityTag, StyleTag, Stars, Bar } from './common';

const TITLES: Record<string, string> = {
  collection: 'Collection', decor: 'Decorate', acquire: 'Acquire', museum: 'Museum', rank: 'Rankings', room: 'Room',
};

export function Panel() {
  const id = ui.panel!;
  return (
    <div className="panel">
      <div className="panel-head">
        <h2>{id === 'room' ? roomInfo(ui.focusRoom).room.name : TITLES[id]}</h2>
        <button className="x" aria-label="Close" onClick={() => setUi({ panel: null })}>✕</button>
      </div>
      <div className="panel-body">
        {id === 'collection' && <Collection />}
        {id === 'decor' && <Decorate />}
        {id === 'acquire' && <Acquire />}
        {id === 'museum' && <Museum />}
        {id === 'rank' && <Rankings />}
        {id === 'room' && <RoomSettings />}
      </div>
    </div>
  );
}

function Tabs<T extends string>({ tabs, value, onChange }: { tabs: [T, string, number?][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="tabs">
      {tabs.map(([id, label, n]) => (
        <button key={id} className={value === id ? 'on' : ''} onClick={() => onChange(id)}>
          {label}{n ? <span className="badge inline">{n}</span> : null}
        </button>
      ))}
    </div>
  );
}
const Empty = ({ children }: { children: ReactNode }) => <div className="empty">{children}</div>;

/* ------------------------------------------------------------
   COLLECTION
   ------------------------------------------------------------ */
function Collection() {
  const s = S();
  const stored = s.pieces.filter(p => !p.placement && isHome(p, s.day));
  const shown = s.pieces.filter(p => p.placement && isHome(p, s.day));
  const away = s.pieces.filter(p => !isHome(p, s.day));
  const [tab, setTab] = useState<'stored' | 'shown' | 'away'>(stored.length ? 'stored' : 'shown');
  const list = (tab === 'stored' ? stored : tab === 'shown' ? shown : away)
    .slice().sort((a, b) => art(b.artId).score - art(a.artId).score);
  const place = (a: Artifact) => setUi({ placing: { what: 'art', kind: placementKind(a) === 'wall' ? 'wall' : 'floor', artId: a.id }, panel: null, selected: null });
  return (
    <>
      <Tabs tabs={[['stored', 'In storage', stored.length], ['shown', 'On display', shown.length], ['away', 'Away', away.length]]}
        value={tab} onChange={setTab} />
      {tab === 'stored' && stored.length > 1 && (
        <button className="btn wide" onClick={() => {
          const n = autoPlace(ui.sectionId); checkProgress();
          toast('info', n ? `Placed ${n} pieces.` : 'No free spots on this floor.');
        }}>Auto-place everything</button>
      )}
      {!list.length && <Empty>{tab === 'stored' ? 'Nothing in storage. Everything is on show.'
        : tab === 'shown' ? 'Nothing on display yet.' : 'No pieces are away.'}</Empty>}
      <div className="list">
        {list.map(p => <PieceRow key={p.artId} p={p} onPlace={tab === 'stored' ? place : undefined} />)}
      </div>
    </>
  );
}

function PieceRow({ p, onPlace }: { p: OwnedPiece; onPlace?: (a: Artifact) => void }) {
  const s = S();
  const a = art(p.artId);
  return (
    <div className="item" onClick={() => {
      const patch: Partial<typeof ui> = { selected: { type: 'art', artId: a.id } };
      if (p.placement) {
        const info = roomInfo(p.placement.roomId);
        patch.sectionId = info.section.id; patch.focusRoom = p.placement.roomId;
      }
      if (window.innerWidth < 900) patch.panel = null;
      setUi(patch);
    }}>
      <ArtThumb art={a} />
      <div className="grow">
        <b>{a.name}</b>
        <div className="row gap4 wrap"><RarityTag art={a} /><StyleTag art={a} /></div>
        <div className="small muted">
          ⭐ {Math.round(pieceAppeal(a))} · {fmt(artValue(a))}
          {p.returnDay ? ` · on loan, ${p.returnDay - s.day}d left` : ''}
          {p.awayUntil ? ` · back in ${p.awayUntil - s.day}d` : ''}
          {(p.cond ?? 100) < 60 ? <span className="bad-text"> · worn {Math.round(p.cond ?? 100)}%</span> : null}
        </div>
      </div>
      {onPlace && <button className="btn primary" onClick={e => { e.stopPropagation(); onPlace(a); }}>Place</button>}
    </div>
  );
}

/* ------------------------------------------------------------
   DECORATE
   ------------------------------------------------------------ */
const CAT_NOTE: Record<string, string> = {
  display: 'holds', comfort: 'seating', hygiene: 'hygiene', decor: 'decoration', service: '', staff: '',
};
function Decorate() {
  const s = S();
  const [tab, setTab] = useState<'display' | 'floor' | 'wall' | 'room'>('display');
  const rs = stats().rooms[ui.focusRoom];
  const list = DECOR.filter(d => tab === 'display' ? d.cat === 'display' : tab === 'wall' ? d.kind === 'wall' : d.kind === 'floor' && d.cat !== 'display');
  return (
    <>
      <Tabs tabs={[['display', 'Stands'], ['floor', 'Furniture'], ['wall', 'Walls'], ['room', 'Floors & paint']]} value={tab} onChange={setTab} />
      {rs && (
        <button className="hint-row" onClick={() => setUi({ panel: 'room' })}>
          <span>{roomInfo(ui.focusRoom).room.name}</span><Stars value={rs.stars} />
          <span className="muted small">decor {Math.round(rs.decor * 100)}% · amenities {Math.round(rs.amenity * 100)}%</span>
        </button>
      )}
      {tab === 'room' ? <Finishes /> : (
        <div className="grid">
          {list.map(d => {
            const locked = s.level < d.levelReq;
            const size = d.kind === 'floor' ? `${d.size?.[0] ?? 1}×${d.size?.[1] ?? 1}` : '';
            const gives = d.cat === 'display' ? `holds ${d.slots} ${d.holds}` : d.perk ? 'earns 💵' : d.points ? `+${d.points} ${CAT_NOTE[d.cat]}` : d.blurb;
            return (
              <button key={d.id} className={'tile' + (locked ? ' locked' : '')} disabled={locked || s.money < d.cost}
                onClick={() => setUi({ placing: { what: 'decor-new', kind: d.kind, decorId: d.id, rot: 0 }, panel: null, selected: null })}>
                <DecorThumb def={d} size={64} />
                <b>{d.name}</b>
                {locked ? <span className="small muted">Level {d.levelReq}</span> : <>
                  <span className="small"><span className={s.money < d.cost ? 'bad-text' : ''}>{fmt(d.cost)}</span>{size ? ` · ${size}` : ''}</span>
                  <span className="small muted">{gives}</span>
                </>}
              </button>
            );
          })}
        </div>
      )}
      {tab === 'display' && <p className="muted small">Small pieces go on pedestals or in cases; large statues need a plinth. Paintings hang straight on the wall.</p>}
      {tab === 'floor' && <p className="muted small">Seating and hygiene are amenities; plants, lamps and the like are decoration. Both lift a room that already has art in it.</p>}
    </>
  );
}

function Finishes() {
  const s = S();
  const roomId = ui.focusRoom;
  const rs = s.rooms[roomId];
  const tiles = roomGeo(roomId).tiles.length;
  if (!rs) return null;
  return (
    <div className="col gap12">
      <div>
        <h3>Floor</h3>
        <div className="swatches">
          {FLOORS.map(f => {
            const locked = s.level < f.levelReq, on = rs.floor === f.id;
            return (
              <button key={f.id} className={'swatch' + (on ? ' on' : '')} disabled={locked || on}
                onClick={() => setFinish(roomId, 'floor', f.id)}>
                <i style={{ background: `linear-gradient(135deg, ${f.color} 50%, ${f.color2 ?? f.color} 50%)` }} />
                <b>{f.name}</b>
                <span className="small muted">{locked ? `Level ${f.levelReq}` : on ? 'In use' : f.costPerTile ? fmt(f.costPerTile * tiles) : 'Free'}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <h3>Walls</h3>
        <div className="swatches">
          {WALLS.map(f => {
            const locked = s.level < f.levelReq, on = rs.wall === f.id;
            return (
              <button key={f.id} className={'swatch' + (on ? ' on' : '')} disabled={locked || on}
                onClick={() => setFinish(roomId, 'wall', f.id)}>
                <i style={{ background: f.color }} />
                <b>{f.name}</b>
                <span className="small muted">{locked ? `Level ${f.levelReq}` : on ? 'In use' : f.costPerTile ? fmt(f.costPerTile * tiles) : 'Free'}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <h3>Lighting</h3>
        <div className="swatches">
          {LIGHTING.map((l, i) => {
            const locked = s.level < l.levelReq, on = rs.lighting === i;
            return (
              <button key={i} className={'swatch' + (on ? ' on' : '')} disabled={locked || on || i < rs.lighting}
                onClick={() => setLighting(roomId, i)}>
                <i className="light">{'💡'.repeat(i + 1)}</i>
                <b>{l.name}</b>
                <span className="small muted">{locked ? `Level ${l.levelReq}` : on ? 'In use' : i < rs.lighting ? '—' : fmt(l.costPerTile * tiles)}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const pct = (v: number) => Math.round(v * 100) + '%';
function ScoreRow({ icon, name, stars, of, color, note }: { icon: string; name: string; stars: number; of: number; color: string; note: string }) {
  return (
    <div className="score-row">
      <span className="score-ico">{icon}</span>
      <div className="grow">
        <div className="row"><b className="grow">{name}</b><span className="small">{stars.toFixed(1)} of {of}★</span></div>
        <Bar value={stars / of} color={color} />
        <div className="small muted">{note}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------
   ROOM SETTINGS (theme, quality breakdown)
   ------------------------------------------------------------ */
function RoomSettings() {
  const s = S();
  const st = stats();
  const roomId = ui.focusRoom;
  const rs = s.rooms[roomId], q = st.rooms[roomId];
  const [more, setMore] = useState(false);
  const [tab, setTab] = useState<'theme' | 'finish'>('theme');
  if (!rs || !q) return null;
  const info = roomInfo(roomId);
  const cost = themeCost(roomId);
  const counts: Partial<Record<StyleId, number>> = {};
  for (const p of s.pieces) if (p.placement?.roomId === roomId) counts[art(p.artId).style] = (counts[art(p.artId).style] ?? 0) + 1;
  const wingTheme = st.wingThemes[info.section.id];
  const closable = canClose(roomId);
  return (
    <>
      <div className="stat-hero">
        <div><Stars value={q.stars} /><div className="small muted">room rating</div></div>
        <div><b className="big">{Math.round(q.appeal)}</b><div className="small muted">appeal</div></div>
        <div><b className="big">{q.pieces}</b><div className="small muted">pieces</div></div>
      </div>
      <div className="score">
        <ScoreRow icon="🖼" name="Art" stars={q.artStars} of={3} color="#e8643c"
          note={q.artStars >= 3 ? 'The room is well filled.' : `More pieces fill the room: about ${Math.ceil(Math.max(4, q.tiles * 0.22))} for full marks here.`} />
        <ScoreRow icon="🪴" name="Decoration" stars={q.decor} of={1} color="#5f9a55"
          note={`Furnishing ${pct(q.furnishing)} · floor, walls and light ${pct(q.finish)}`} />
        <ScoreRow icon="🛋" name="Amenities" stars={q.amenity} of={1} color="#3f8fd0"
          note={`Seating ${pct(q.comfort)} · hygiene ${pct(q.hygiene)} · clean ${pct(q.clean)} · space ${pct(q.space)}`} />
        {q.bonusStars < q.decor + q.amenity - 0.01 && (
          <div className="note">Decoration and amenities can only add as many stars as the art has earned. Show more art.</div>
        )}
      </div>
      <button className="link" onClick={() => setMore(!more)}>{more ? 'Hide the sums' : 'How does this earn?'}</button>
      {more && (
        <div className="breakdown">
          <div><span>Art on show (rarity, theme, condition)</span><b>{Math.round(q.base)}</b></div>
          <div><span>Decoration bonus</span><b>+{Math.round(q.decor * DECOR_BONUS * 100)}%</b></div>
          <div><span>Amenities bonus</span><b>+{Math.round(q.amenity * AMENITY_BONUS * 100)}%</b></div>
          {q.wing > 1 && <div><span>Themed {info.section.kind}</span><b>×{WING_BONUS}</b></div>}
          <div><span>Appeal</span><b>{Math.round(q.appeal)}</b></div>
          <p className="small muted">Art is what people come for. A pleasant room adds up to {Math.round((DECOR_BONUS + AMENITY_BONUS) * 100)}% on top; an empty one earns nothing however pretty it is.</p>
        </div>
      )}
      <Tabs tabs={[['theme', 'Theme'], ['finish', 'Floors & paint']]} value={tab} onChange={setTab} />
      {tab === 'finish' ? <Finishes /> : (
        <>
          <p className="small muted">
            {s.level < UNLOCK.themes ? `Themes unlock at level ${UNLOCK.themes}.`
              : `A themed room gives matching pieces +${Math.round((THEME_MATCH - 1) * 100)}%, others −25%. Changing costs ${fmt(cost)}.`}
          </p>
          {wingTheme
            ? <div className="note good">Whole {info.section.kind} themed {STYLES[wingTheme].name}: +15% everywhere here.</div>
            : info.section.rooms.length > 1 && (
              <div className="note">{s.level >= UNLOCK.wingThemes
                ? `Give every room on this ${info.section.kind} the same theme for a further +15%.`
                : `From level ${UNLOCK.wingThemes}, a whole ${info.section.kind} in one theme earns a further +15%.`}</div>
            )}
          <div className="grid themes">
            <button className={'tile' + (rs.theme === null ? ' on' : '')} disabled={rs.theme === null} onClick={() => setTheme(roomId, null)}>
              <span className="theme-ico">🚪</span><b>Mixed</b><span className="small muted">no bonus</span>
            </button>
            {STYLE_IDS.map(id => {
              const st2 = STYLES[id], n = counts[id] ?? 0;
              return (
                <button key={id} className={'tile' + (rs.theme === id ? ' on' : '')}
                  disabled={rs.theme === id || s.level < UNLOCK.themes || s.money < cost}
                  onClick={() => setTheme(roomId, id)}>
                  <span className="theme-ico" style={{ color: st2.color }}>{st2.icon}</span>
                  <b>{st2.name}</b>
                  <span className="small muted">{n} here</span>
                </button>
              );
            })}
          </div>
        </>
      )}
      <button className="btn wide ghost" disabled={!!closable} onClick={() => { closeRoom(roomId); setUi({ panel: null }); }}>
        {closable ?? `Give up this room (saves ${fmt(roomRent(roomId))}/wk)`}
      </button>
    </>
  );
}

/* ------------------------------------------------------------
   ACQUIRE
   ------------------------------------------------------------ */
function Acquire() {
  const s = S();
  const ready = s.expeditions.filter(e => e.returnDay <= s.day).length;
  const [tab, setTab] = useState<'auction' | 'donor' | 'dig' | 'loan'>(
    s.sales.length ? 'auction' : s.donations.length ? 'donor' : ready ? 'dig' : s.loanRequests.length ? 'loan' : 'auction');
  return (
    <>
      <Tabs value={tab} onChange={setTab} tabs={[
        ['auction', 'Auctions', s.sales.length], ['donor', 'Donors', s.donations.length],
        ['dig', 'Digs', ready], ['loan', 'Lend', s.loanRequests.length]]} />
      {tab === 'auction' && <Auctions />}
      {tab === 'donor' && <Donors />}
      {tab === 'dig' && <Digs />}
      {tab === 'loan' && <Loans />}
    </>
  );
}

function Auctions() {
  const s = S();
  if (rulesOf(s)?.noAuctions) return <Empty>The auction houses will not deal with you here. Try donors and expeditions.</Empty>;
  return (
    <div className="list">
      {s.sales.map(sale => {
        const h = HOUSE_BY_ID[sale.houseId];
        return (
          <div key={sale.id} className="card">
            <div className="row gap8">
              <div className="grow">
                <b>{h.name}</b>
                <div className="small muted">{sale.day + 1 - s.day > 0 ? 'Open today and tomorrow' : 'Last day'}{h.fee ? ` · entry ${fmt(h.fee)}` : ' · free entry'}</div>
                {s.money < h.fee && <div className="small bad-text">You need {fmt(h.fee - s.money)} more for the entry fee.</div>}
              </div>
              <button className="btn primary" disabled={s.money < h.fee}
                onClick={() => setUi({ modal: { type: 'auction', saleId: sale.id }, panel: null, selected: null })}>Attend</button>
            </div>
            <div className="row gap6">
              {sale.lots.map(id => <ArtThumb key={id} art={art(id)} size={56} />)}
            </div>
          </div>
        );
      })}
      {HOUSES.filter(h => !s.sales.some(x => x.houseId === h.id)).map(h => {
        const locked = s.level < h.levelReq;
        const next = h.every - (s.day % h.every);
        return (
          <div key={h.id} className={'card quiet' + (locked ? ' locked' : '')}>
            <b>{h.name}</b>
            <div className="small muted">{locked ? `Opens to you at level ${h.levelReq}` : `Next sale in ${next} day${next > 1 ? 's' : ''}`}</div>
          </div>
        );
      })}
    </div>
  );
}

function Donors() {
  const s = S();
  if (!s.donations.length) return <Empty>No donors at the door. They turn up every few days, more often as your name grows.</Empty>;
  return (
    <div className="list">
      {s.donations.map(o => {
        const a = art(o.artId);
        return (
          <div key={o.id} className="card">
            <div className="row gap8">
              <ArtThumb art={a} />
              <div className="grow">
                <b>{o.donor}</b>
                <div className="small">{a.name}</div>
                <div className="row gap4 wrap"><RarityTag art={a} /><StyleTag art={a} /></div>
              </div>
              <button className="btn primary" onClick={() => setUi({ modal: { type: 'charm', offerId: o.id }, panel: null, selected: null })}>Meet</button>
            </div>
            <div className="small muted">“{DONOR_MOODS.find(m => m.id === o.mood)?.line}” · {o.expiresDay - s.day + 1} days left</div>
          </div>
        );
      })}
    </div>
  );
}

function Digs() {
  const s = S();
  const [site, setSite] = useState(SITES[0].id);
  if (s.level < UNLOCK.expeditions) return <Empty>Expeditions unlock at level {UNLOCK.expeditions}.</Empty>;
  return (
    <>
      <div className="list">
        {s.expeditions.map(e => {
          const sd = SITE_BY_ID[e.siteId], left = e.returnDay - s.day;
          return (
            <div key={e.id} className="card">
              <div className="row gap8">
                <span className="big-ico">{sd.icon}</span>
                <div className="grow"><b>{sd.name}</b><div className="small muted">{DIG_TIERS[e.tier].name}</div></div>
                {left <= 0
                  ? <button className="btn primary" onClick={() => setUi({ modal: { type: 'dig', expId: e.id }, panel: null, selected: null })}>Dig!</button>
                  : <span className="small muted">{left} day{left > 1 ? 's' : ''} out</span>}
              </div>
            </div>
          );
        })}
      </div>
      <h3>Send a team</h3>
      {s.expeditions.length >= 2 && <div className="note">Both teams are out. Wait for one to come back.</div>}
      <div className="grid sites">
        {SITES.map(sd => (
          <button key={sd.id} className={'tile' + (site === sd.id ? ' on' : '')} onClick={() => setSite(sd.id)}>
            <span className="theme-ico">{sd.icon}</span><b>{sd.name}</b>
            <span className="small" style={{ color: STYLES[sd.style].color }}>{STYLES[sd.style].name}</span>
          </button>
        ))}
      </div>
      <div className="list">
        {DIG_TIERS.map((t, i) => {
          const locked = s.level < t.levelReq;
          const top = RARITY_BANDS[t.weights.reduce((best, w, j) => (w > 0 ? j : best), 0)];
          return (
            <div key={i} className={'card' + (locked ? ' locked' : '')}>
              <div className="row gap8">
                <div className="grow">
                  <b>{t.name}</b>
                  <div className="small muted">{locked ? `Level ${t.levelReq}` : `${t.days} days · up to `}
                    {!locked && <b style={{ display: 'inline', color: 'var(--ink)' }}>{top.name}</b>}
                    {!locked && s.money < t.cost && <span className="bad-text"> · need {fmt(t.cost - s.money)} more</span>}</div>
                </div>
                <button className="btn primary" disabled={locked || s.money < t.cost || s.expeditions.length >= 2}
                  onClick={() => startExpedition(site, i)}>{fmt(t.cost)}</button>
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
  if (s.level < UNLOCK.loans) return <Empty>Lending pieces to other museums unlocks at level {UNLOCK.loans}.</Empty>;
  return (
    <>
      {!s.loanRequests.length && <Empty>No requests right now. You can also tap any piece and choose “Rent out”.</Empty>}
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

/* ------------------------------------------------------------
   MUSEUM
   ------------------------------------------------------------ */
function Museum() {
  const [tab, setTab] = useState<'money' | 'staff' | 'rooms' | 'move' | 'news'>('money');
  const scenario = S().mode === 'scenario';
  return (
    <>
      <Tabs tabs={scenario
        ? [['money', 'Money'], ['staff', 'Staff'], ['rooms', 'Rooms'], ['news', 'News']]
        : [['money', 'Money'], ['staff', 'Staff'], ['rooms', 'Rooms'], ['move', 'Move'], ['news', 'News']]} value={tab} onChange={setTab} />
      {tab === 'money' && <Money />}
      {tab === 'staff' && <Staff />}
      {tab === 'rooms' && <Rooms />}
      {tab === 'move' && <Locations />}
      {tab === 'news' && <News />}
    </>
  );
}

function Staff() {
  const s = S();
  const st = stats();
  const yesterday = s.ledger[s.ledger.length - 1]?.visitors ?? 0;
  const load = Math.max(yesterday, st.visitors) / st.cleanCap;
  const rows: { role: 'janitors' | 'guards' | 'restorers'; icon: string; name: string; meter: number; head: string; line: string }[] = [
    { role: 'janitors', icon: '🧹', name: 'Janitors', meter: 1 - s.dirt,
      head: s.dirt < 0.15 ? 'Spotless' : s.dirt < 0.45 ? 'Getting grubby' : 'Dirty',
      line: load > 1 ? `Too many visitors to clean up after (${Math.round(load * 100)}% of capacity).` : 'Keeping up with the crowds. Bins help too.' },
    { role: 'guards', icon: '🛡', name: 'Guards', meter: st.security,
      head: st.security >= 1 ? 'Well watched' : st.security > 0.6 ? 'Thinly watched' : 'Unwatched',
      line: st.security >= 1 ? 'Thefts and vandalism are unlikely.' : `About ${st.guardsNeeded} guard${st.guardsNeeded === 1 ? '' : 's'} would cover ${st.tiles} tiles (one per ${TILES_PER_GUARD}).` },
    { role: 'restorers', icon: '🎨', name: 'Restorers', meter: st.avgCond / 100,
      head: `Collection at ${Math.round(st.avgCond)}%`,
      line: st.desks === 0 ? 'Needs a Restoration Bench (Decorate → Furniture).' : st.worn ? `${st.worn} piece${st.worn === 1 ? ' is' : 's are'} badly worn.` : 'Pieces on show wear slowly; restorers bring them back.' },
  ];
  return (
    <div className="col gap12">
      {rows.map(r => {
        const locked = s.level < STAFF_LEVEL[r.role];
        return (
          <div key={r.role} className={'card' + (locked ? ' locked' : '')}>
            <div className="row gap8">
              <span className="big-ico">{r.icon}</span>
              <div className="grow">
                <b>{r.name} · {r.head}</b>
                <Bar value={r.meter} color={r.meter > 0.75 ? '#2f9e63' : r.meter > 0.45 ? '#f0b23c' : '#d8453f'} />
              </div>
            </div>
            <div className="small muted">{locked ? `Unlocks at level ${STAFF_LEVEL[r.role]}.` : r.line}</div>
            {!locked && (
              <div className="row gap8">
                <div className="stepper small">
                  <button onClick={() => fire(r.role)} disabled={s.staff[r.role] <= 0} aria-label={'Let one go: ' + r.name}>−</button>
                  <b>{s.staff[r.role]}</b>
                  <button onClick={() => hire(r.role)} aria-label={'Hire: ' + r.name}>＋</button>
                </div>
                <span className="small muted grow">{fmt(WAGES[r.role])} a day each</span>
              </div>
            )}
          </div>
        );
      })}
      <div className="small muted">Wages: {fmt(st.wagesPerDay)} a day. In a small museum you manage alone; bigger crowds and buildings need help.</div>
    </div>
  );
}

function News() {
  const s = S();
  if (!s.news.length) return <Empty>Nothing to report yet.</Empty>;
  return (
    <div className="news">
      {s.news.slice(-25).reverse().map((n, i) => (
        <div key={i} className={'news-row ' + n.kind}><span>Day {n.day}</span><p>{n.text}</p></div>
      ))}
    </div>
  );
}

function Money() {
  const s = S();
  const st = stats();
  const r = st.priceRatio;
  const verdict = s.ticket === 0 ? 'Free entry' : r < 0.7 ? 'A bargain' : r < 1.15 ? 'Fair price' : r < 1.5 ? 'Pricey' : 'Rip-off';
  const last = s.ledger[s.ledger.length - 1];
  const week = s.ledger.slice(-7);
  const sum = (k: 'tickets' | 'donations' | 'shop' | 'loans' | 'rent' | 'wages' | 'other') => week.reduce((n, d) => n + d[k], 0);
  const stepSize = st.fair > 40 ? 5 : st.fair > 12 ? 2 : 1;
  const perDay = st.visitors * (s.ticket + st.donationPer + st.shopPer);
  const [more, setMore] = useState(false);
  return (
    <div className="col gap12">
      {rulesOf(s)?.freeEntry && (
        <div className="card">
          <h3>Free entry</h3>
          <div className="verdict good">No tickets here</div>
          <div className="small muted center-text">About {Math.round(st.visitors)} visitors and {fmt(perDay)} a day in donations. The council adds {fmt(rulesOf(s)?.grantWeekly ?? 0)} a week.</div>
        </div>
      )}
      <div className="card" style={rulesOf(s)?.freeEntry ? { display: 'none' } : undefined}>
        <h3>Ticket price</h3>
        <div className="stepper">
          <button onClick={() => setTicket(s.ticket - stepSize)}>−</button>
          <b>{fmt(s.ticket)}</b>
          <button onClick={() => setTicket(s.ticket + stepSize)}>＋</button>
        </div>
        <div className={'verdict ' + (r >= 1.5 ? 'bad' : r >= 1.15 ? 'warn' : 'good')}>{verdict}</div>
        <div className="small muted center-text">About {Math.round(st.visitors)} visitors and {fmt(perDay)} a day</div>
        <button className={'toggle' + (s.autoTicket ? ' on' : '')} onClick={() => setAutoTicket(!s.autoTicket)}>
          <i />Keep the price fair for me
        </button>
      </div>
      <div className="card">
        <div className="row gap8">
          <div className="grow"><b>Word of mouth</b><Bar value={s.buzz / 100} color="#e8559a" />
            <div className="small muted">{st.buzzTarget > s.buzz + 3 ? 'Rising' : st.buzzTarget < s.buzz - 3 ? 'Falling' : 'Steady'} · nicer rooms and fair prices raise it</div>
          </div>
        </div>
        <button className="btn wide" disabled={s.marketingDays > 0 || s.money < marketingCost(st)} onClick={startMarketing}>
          {s.marketingDays > 0 ? `Posters up · ${s.marketingDays} days left` : `Poster campaign · ${fmt(marketingCost(st))} · +30% visitors for a week`}
        </button>
      </div>
      <div className="card">
        <h3>Last 7 days</h3>
        <div className="breakdown">
          <div><span>Tickets</span><b className="good-text">{fmt(sum('tickets'))}</b></div>
          <div><span>Donations</span><b className="good-text">{fmt(sum('donations'))}</b></div>
          {sum('shop') > 0 && <div><span>Shop & café</span><b className="good-text">{fmt(sum('shop'))}</b></div>}
          {sum('loans') > 0 && <div><span>Pieces rented out</span><b className="good-text">{fmt(sum('loans'))}</b></div>}
          <div><span>Rent</span><b className="bad-text">−{fmt(sum('rent'))}</b></div>
          {sum('wages') > 0 && <div><span>Wages</span><b className="bad-text">−{fmt(sum('wages'))}</b></div>}
          <div><span>Buying, selling, events</span><b>{fmt(sum('other'))}</b></div>
        </div>
        <button className="link" onClick={() => setMore(!more)}>{more ? 'Hide' : 'Yesterday'}</button>
        {more && last && <div className="small muted">Day {last.day}: {last.visitors} visitors, {fmt(last.tickets + last.donations + last.shop)} taken at the door.</div>}
      </div>
      <div className="small muted">Rent of {fmt(st.rent)} is due every Sunday night. Miss it three weeks running and you are evicted.</div>
    </div>
  );
}

function Rooms() {
  const s = S();
  const st = stats();
  const b = building();
  return (
    <div className="col gap12">
      {b.sections.map(sec => (
        <div key={sec.id}>
          {b.sections.length > 1 && <h3>{sec.name}{st.wingThemes[sec.id] ? ` · ${STYLES[st.wingThemes[sec.id]!].name} ${sec.kind}` : ''}</h3>}
          <div className="list">
            {sec.rooms.map(r => {
              const rs = s.rooms[r.id], q = st.rooms[r.id];
              return (
                <div key={r.id} className={'card' + (rs.rented ? '' : ' quiet')}>
                  <div className="row gap8">
                    <div className="grow">
                      <b>{r.name}</b>
                      <div className="small muted">{roomGeo(r.id).tiles.length} tiles · {fmt(roomRent(r.id))}/wk
                        {rs.rented && rs.theme ? ` · ${STYLES[rs.theme].name}` : ''}</div>
                      {q && <Stars value={q.stars} />}
                    </div>
                    {rs.rented
                      ? <button className="btn" onClick={() => setUi({ sectionId: sec.id, focusRoom: r.id, panel: window.innerWidth < 900 ? null : ui.panel })}>View</button>
                      : <button className="btn primary" disabled={!canRent(r.id)}
                        onClick={() => setUi({ modal: { type: 'rent', roomId: r.id } })}>Rent</button>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function Locations() {
  const s = S();
  return (
    <div className="list">
      {BUILDINGS.map(b => {
        const here = b.id === s.buildingId;
        const locked = s.level < b.levelReq;
        const rooms = allRooms(b);
        const tiles = rooms.reduce((n, r) => n + roomGeo(r.id).tiles.length, 0);
        return (
          <div key={b.id} className={'card' + (here ? ' on' : locked ? ' locked' : '')}>
            <div className="row gap8">
              <div className="grow">
                <b>{b.name}</b>
                <div className="small muted">{b.district} · {rooms.length} rooms · {tiles} tiles</div>
                <div className="small">Street traffic ×{b.footfall} · from {fmt(rooms[0].rent)}/wk</div>
              </div>
              {here ? <span className="tag">You are here</span>
                : locked ? <span className="small muted">Level {b.levelReq}</span>
                  : <button className="btn primary" onClick={() => setUi({ modal: { type: 'move', buildingId: b.id } })}>{fmt(moveCost(b.id))}</button>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------
   RANKINGS
   ------------------------------------------------------------ */
function Rankings() {
  const s = S();
  const st = stats();
  const [league, setLeague] = useState<'all' | League>('city');
  const all = rankings(s, st.prestige);
  const rows = league === 'all' ? all : all.filter(r => r.you || r.league === league);
  const meIdx = rows.findIndex(r => r.you);
  const above = meIdx > 0 ? rows[meIdx - 1] : null;
  return (
    <>
      <Tabs tabs={[['city', 'City'], ['nation', 'National'], ['world', 'World'], ['all', 'Everyone']]} value={league} onChange={setLeague} />
      <div className="stat-hero">
        <div><b className="big">#{meIdx + 1}</b><div className="small muted">of {rows.length}</div></div>
        <div><b className="big">{Math.round(st.prestige).toLocaleString('en-US')}</b><div className="small muted">prestige</div></div>
        <div><b className="big">{above ? (above.prestige - Math.round(st.prestige)).toLocaleString('en-US') : '—'}</b><div className="small muted">{above ? 'to overtake' : 'top spot!'}</div></div>
      </div>
      <div className="rank-list">
        {rows.map((r, i) => (
          <div key={r.id} className={'rank-row' + (r.you ? ' you' : '')}>
            <span className="rank-n">{i + 1}</span>
            <span className="grow"><b>{r.name}</b><small>{r.you ? 'You' : `${r.city} · ${LEAGUE_NAME[r.league as League]}`}</small></span>
            <span className="rank-p">{r.prestige.toLocaleString('en-US')}</span>
          </div>
        ))}
      </div>
      <p className="small muted">Prestige comes from the pieces you show, how good the rooms are, and word of mouth.</p>
    </>
  );
}
