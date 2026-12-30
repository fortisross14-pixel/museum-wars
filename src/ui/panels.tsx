/* ============================================================
   PANELS — collection, decorate, acquire, museum, rankings, room.
   Each block: a headline and one short line; detail is a tap away.
   ============================================================ */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { S, ui, setUi, toast } from '../engine/store';
import {
  stats, fmt, building, setTicket, setTheme, setFinish, setLighting,
  moveCost, autoPlace, checkProgress, setAutoTicket,
  needsStand, hireStaff, staffTrouble, staffPlace, RESEARCH_ALL, researchBlock, startResearch, fairTicket, ROLE_IDS,
} from '../engine/game';
import {
  art, artValue, pieceAppeal, isHome, rankings, themeCost, THEME_MATCH, WING_BONUS, DECOR_BONUS, AMENITY_BONUS,
  STAR_CAP, CURATOR_BONUS, payOf, working, beat, rentedIds, SMALL_TEAM, safeIn,
} from '../engine/econ';
import { getView } from '../three/view';
import { roomGeo, roomName, roomSection, roomsIn, allLots, lotArea, hallOf } from '../engine/layout';
import { canGiveUp, canLease, giveUpLot, lotRent } from '../engine/build';
import { PURPOSES } from '../data/rooms';
import { rulesOf } from '../engine/scenario';
import { BUILDINGS } from '../data/buildings';
import { DECOR, FLOORS, WALLS, LIGHTING, PERIOD_POINTS, fitsRoom } from '../data/decor';
import { STYLES, STYLE_IDS, placementKind, RARITY_BANDS } from '../data/styles';
import { UNLOCK, LEAGUE_NAME, ROLES } from '../data/world';
import type { League } from '../data/world';
import type { Artifact, DecorDef, OwnedPiece, StyleId, Staffer } from '../data/types';
import { Acquire } from './acquire';
import { pickUp, startBuild } from './actions';
import { Shows } from './shows';
import { Purse, Route, Techniques, WayPick } from './circuit';
import { TECH_BY_ID, WAYS } from '../data/techniques';
import { crewAt } from '../data/world';
import { RoomHead, ServiceState } from './builder';
import { ArtThumb, DecorThumb, RarityTag, StyleTag, Stars, Bar } from './common';
import { HallNote, WingPlan } from './wing';
import { sectionName } from '../engine/wing';
import { centresOf } from '../engine/gallery';
import { WING, isPlot } from '../data/wing';

const TITLES: Record<string, string> = {
  collection: 'Collection', decor: 'Decorate', acquire: 'Get new art', museum: 'Museum', show: 'Shows', room: 'Room',
};

export function Panel() {
  const id = ui.panel!, s = S();
  return (
    <div className="panel">
      <div className="panel-head">
        <h2>{id === 'room' ? roomName(ui.focusRoom) : TITLES[id]}</h2>
        <button className="x" aria-label="Close" onClick={() => setUi({ panel: null })}>✕</button>
      </div>
      <div className="panel-body" key={id}>
        {id === 'collection' && <Collection />}
        {id === 'decor' && <Decorate key={ui.focusRoom + s.rooms[ui.focusRoom]?.purpose} />}
        {id === 'acquire' && <Acquire key={ui.tab ?? ''} />}
        {id === 'museum' && <Museum />}
        {id === 'show' && <Shows />}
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
  const place = (a: Artifact) => {
    // anything that is not a painting needs a display stand bought and put down first
    if (needsStand(a.id)) setUi({ modal: { type: 'needStand', artId: a.id } });
    else setUi({ placing: { what: 'art', kind: placementKind(a) === 'wall' ? 'wall' : 'floor', artId: a.id }, panel: null, selected: null });
  };
  return (
    <>
      <Tabs tabs={[['stored', 'In storage', stored.length], ['shown', 'On display', shown.length], ['away', 'Away', away.length]]}
        value={tab} onChange={setTab} />
      {tab === 'stored' && stored.length > 1 && (
        <button className="btn wide" onClick={() => {
          const n = autoPlace(ui.sectionId); checkProgress();
          toast('info', n ? `Placed ${n} piece${n === 1 ? '' : 's'}.` : 'No free wall or empty stand on this floor.');
        }}>Fill free walls and stands</button>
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
        patch.sectionId = roomSection(p.placement.roomId).id; patch.focusRoom = p.placement.roomId;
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
  display: 'holds', comfort: 'seating', hygiene: 'hygiene', decor: 'decoration', service: '', staff: '', facility: '',
};
/** hop to another room without leaving the shop */
function RoomPick() {
  const s = S(), ids = roomsIn(ui.sectionId);
  if (ids.length < 2) return null;
  return (
    <div className="room-pick">
      {ids.map(id => {
        const r = s.rooms[id], def = r.purpose ? PURPOSES[r.purpose] : null;
        return <button key={id} className={id === ui.focusRoom ? 'on' : ''} onClick={() => setUi({ focusRoom: id, tab: null })}>{def?.icon ?? '❓'} {r.name}</button>;
      })}
    </div>
  );
}
/** where each thing is filed in a room's catalogue */
type Shelf = 'own' | 'display' | 'comfort' | 'decor' | 'period' | 'wall' | 'extra';
const SHELF: Record<Shelf, string> = {
  own: '', display: 'Display stands', comfort: 'Seats and hygiene', decor: 'Plants, lamps and decoration', period: 'Period settings', wall: 'On the walls', extra: 'Money and extras',
};
const shelfOf = (d: DecorDef, own: boolean): Shelf => own ? 'own' : d.cat === 'display' ? 'display' : d.themed ? 'period' : d.kind === 'wall' ? 'wall'
  : d.cat === 'comfort' || d.cat === 'hygiene' ? 'comfort' : d.cat === 'decor' ? 'decor' : 'extra';
/** callers may ask for a shelf by its old tab name */
const ASKED: Record<string, Shelf> = { display: 'display', floor: 'comfort', wall: 'wall', own: 'own' };
function Decorate() {
  const s = S();
  const st = stats();
  const room = s.rooms[ui.focusRoom], rs = st.rooms[ui.focusRoom];
  const use = room?.purpose ?? null, gallery = use === 'exhibit';
  const [tab, setTab] = useState<'things' | 'room'>(() => ui.tab === 'room' ? 'room' : 'things');
  // go straight to the shelf that was asked for
  const top = useRef<HTMLDivElement>(null), asked = ui.tab;
  useEffect(() => { const shelf = asked && ASKED[asked]; if (shelf) top.current?.querySelector(`[data-shelf="${shelf}"]`)?.scrollIntoView({ block: 'start' }); }, [asked]);
  const theme = room?.theme;
  if (!room) return <Empty>Rent some floor here first.</Empty>;
  if (!use) {
    return <><RoomPick /><Empty>Choose what this room will be, and its furniture appears here.</Empty>
      <button className="btn big primary" onClick={() => setUi({ modal: { type: 'purpose', roomId: room.id } })}>Choose a room</button></>;
  }
  const own = (d: DecorDef) => !gallery && !!d.rooms?.includes(use);
  const needs = new Set(rs?.missing.flatMap(m => PURPOSES[use].needs.filter(n => m.text.startsWith(n.text)).flatMap(n => n.decor)));
  const open = (d: DecorDef) => !d.research || s.research.done.includes(d.research);
  const rank = (d: DecorDef) => (needs.has(d.id) && open(d) ? 0 : 1) + (open(d) ? 0 : 4) + (s.level < d.levelReq ? 8 : 0) - (d.themed && d.themed === theme ? 1 : 0);
  // period settings stay out of sight until they are found; better furniture is shown, to look forward to
  const list = DECOR.filter(d => !d.retired && fitsRoom(d, use) && (open(d) || !d.themed)).sort((a, b) => rank(a) - rank(b));
  const shelves = (Object.keys(SHELF) as Shelf[]).map(k => [k, list.filter(d => shelfOf(d, own(d)) === k)] as const).filter(([, l]) => l.length);
  const tile = (d: DecorDef) => {
    const found = open(d), locked = s.level < d.levelReq, need = needs.has(d.id) && found;
    const gives = own(d) ? (need ? 'Needed' : d.id === 'locker' ? 'for 3 people' : `equipment +${Math.round((d.gear ?? 0) / (PURPOSES[use].gear || 1) * 100)}%`)
      : d.cat === 'display' ? `holds ${d.slots} ${d.holds}` : d.perk ? 'earns 💵'
      : d.watch ? `🛡 +${Math.round(d.watch * 100)}% watching here`
      : d.themed ? (d.themed === theme ? `+${PERIOD_POINTS} here` : `+${PERIOD_POINTS} in a ${STYLES[d.themed].name} room`)
        : d.points ? `+${d.points} ${CAT_NOTE[d.cat]}` : d.blurb;
    if (!locked && !found) {
      return (
        <button key={d.id} className="tile research" onClick={() => setUi({ panel: 'museum', tab: 'research', selected: null })} title={d.blurb}>
          <DecorThumb def={d} size={64} /><b>{d.name}</b><span className="small res-tag">🔬 {RESEARCH_ALL.find(r => r.id === d.research)?.name}</span>
        </button>
      );
    }
    return (
      <button key={d.id} className={'tile' + (locked ? ' locked' : '') + (need ? ' wanted' : '')} disabled={locked || s.money < d.cost} title={d.blurb} onClick={() => pickUp(d)}>
        <DecorThumb def={d} size={64} />
        <b>{d.name}</b>
        {locked ? <span className="small muted">Level {d.levelReq}</span> : <>
          <span className={'small' + (s.money < d.cost ? ' bad-text' : '')}>{fmt(d.cost)}</span>
          <span className={'small ' + (need ? 'wanted-text' : 'muted')}>{gives}</span>
        </>}
      </button>
    );
  };
  return (
    <div ref={top} className="col gap12">
      <RoomPick />
      {rs && gallery && (
        <button className="hint-row" onClick={() => setUi({ panel: 'room' })}>
          <span>{room.name}</span><Stars value={rs.stars} cap={rs.cap} />
          <span className="muted small">decor {Math.round(rs.decor * 100)}% · amenities {Math.round(rs.amenity * 100)}%</span>
        </button>
      )}
      {!gallery && <ServiceState roomId={room.id} brief />}
      <Tabs tabs={[['things', gallery ? 'Furniture' : `${PURPOSES[use].name} furniture`], ['room', 'Floors & paint']]} value={tab} onChange={setTab} />
      {tab === 'room' ? <Finishes /> : shelves.map(([k, l]) => (
        <section key={k} data-shelf={k}>
          <h3>{SHELF[k] || `For the ${PURPOSES[use].name.toLowerCase()}`}</h3>
          <div className="grid">{l.map(tile)}</div>
        </section>
      ))}
    </div>
  );
}

function Finishes() {
  const s = S();
  const roomId = ui.focusRoom;
  const rs = s.rooms[roomId];
  const area = roomGeo(roomId).area;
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
                <span className="small muted">{locked ? `Level ${f.levelReq}` : on ? 'In use' : f.costPerTile ? fmt(f.costPerTile * area) : 'Free'}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <h3>Walls</h3>
        {hallOf(s, roomId) === 'glass' && <p className="small muted">All glass, in a Glass Hall.</p>}
        <div className="swatches">
          {hallOf(s, roomId) !== 'glass' && WALLS.map(f => {
            const locked = s.level < f.levelReq, on = rs.wall === f.id;
            return (
              <button key={f.id} className={'swatch' + (on ? ' on' : '')} disabled={locked || on}
                onClick={() => setFinish(roomId, 'wall', f.id)}>
                <i style={{ background: f.color }} />
                <b>{f.name}</b>
                <span className="small muted">{locked ? `Level ${f.levelReq}` : on ? 'In use' : f.costPerTile ? fmt(f.costPerTile * area) : 'Free'}</span>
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
                <span className="small muted">{locked ? `Level ${l.levelReq}` : on ? 'In use' : i < rs.lighting ? '—' : fmt(l.costPerTile * area)}</span>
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
  if (rs.purpose !== 'exhibit') {
    return (
      <>
        <RoomHead roomId={roomId} />
        {rs.purpose ? <>
          <ServiceState roomId={roomId} />
          <button className="btn big primary" onClick={() => setUi({ panel: 'decor', tab: null })}>Furnish this room</button>
        </> : <Empty>Empty floor. Choose what it will be, or split it into several rooms.</Empty>}
        <BuildHere />
      </>
    );
  }
  const section = roomSection(roomId);
  const cost = themeCost(roomId);
  const counts: Partial<Record<StyleId, number>> = {};
  for (const p of s.pieces) if (p.placement?.roomId === roomId) counts[art(p.artId).style] = (counts[art(p.artId).style] ?? 0) + 1;
  const wingTheme = st.wingThemes[section.id];
  const capName = q.best >= 0 ? RARITY_BANDS[q.best].name : '';
  const nextCap = q.best >= 0 ? STAR_CAP.findIndex((c, i) => i > q.best && c > q.cap) : -1;
  const style = rs.theme ? STYLES[rs.theme] : null;
  const here = s.staffers.filter(m => (m.role === 'janitor' || m.role === 'guard' || m.role === 'curator') && m.rooms.includes(roomId));
  return (
    <>
      <RoomHead roomId={roomId} />
      <div className="stat-hero">
        <div><Stars value={q.stars} cap={q.cap} /><div className="small muted">room rating</div></div>
        <div><b className="big">{Math.round(q.appeal)}</b><div className="small muted">appeal</div></div>
        <div><b className="big">{q.pieces}</b><div className="small muted">pieces</div></div>
      </div>
      <button className="btn wide" onClick={() => { getView()?.focus(roomId); if (window.innerWidth < 900) setUi({ panel: null }); }}>◎ Centre the camera here</button>
      <HallNote roomId={roomId} />
      {q.pieces > 0 && (
        <div className={'note' + (q.stars >= q.cap ? '' : ' good')}>
          Best piece here: <b>{capName}</b>, so this room can reach <b>{q.cap}★</b>.
          {nextCap > 0 ? ` ${/^[aeiou]/i.test(RARITY_BANDS[nextCap].name) ? 'An' : 'A'} ${RARITY_BANDS[nextCap].name} piece would raise that to ${STAR_CAP[nextCap]}★.` : ''}
        </div>
      )}
      <div className="score">
        <ScoreRow icon="🖼" name="Art" stars={q.artStars} of={3} color="#e8643c"
          note={q.artStars >= 3 ? 'The room is well filled.' : `The room is ${pct(q.units / q.unitsWanted)} full. A wide painting or a large statue fills more than a small piece.`} />
        <ScoreRow icon="🪴" name="Decoration" stars={q.decor} of={1} color="#5f9a55"
          note={`Furnishing ${pct(q.furnishing)} · floor, walls and light ${pct(q.finish)}`} />
        <ScoreRow icon="🛋" name="Amenities" stars={q.amenity} of={1} color="#3f8fd0"
          note={`Seating ${pct(q.comfort)} · hygiene ${pct(q.hygiene)} · clean ${pct(q.clean)} · space ${pct(q.space)}`} />
        {q.bonusStars < q.decor + q.amenity - 0.01 && (
          <div className="note">Decoration and amenities can only add as many stars as the art has earned. Show more art.</div>
        )}
        {q.artStars + q.bonusStars > q.cap + 0.01 && q.pieces > 0 && (
          <div className="note">This room has earned more than its best piece allows. It needs a rarer piece to rate higher.</div>
        )}
      </div>
      <div className="breakdown">
        <div><span>🧹 Cleanliness</span><b className={q.dirt > 0.4 ? 'bad-text' : ''}>{q.dirt < 0.15 ? 'Spotless' : q.dirt < 0.4 ? 'A bit grubby' : 'Dirty'}</b></div>
        <div><span>🛡 Security</span><b className={q.security < 0.6 ? 'bad-text' : ''}>{safeIn(s, roomId) ? 'Locked in the vault' : q.security >= 1 ? 'Well watched' : q.security >= 0.6 ? 'Thinly watched' : 'Unwatched'}</b></div>
        {q.pieces > 1 && <div><span>✨ Hanging</span><b className={q.hung > 1.005 ? 'good-text' : ''}>{q.hang.ties.length} link{q.hang.ties.length === 1 ? '' : 's'}{centresOf(q.hang).length ? ' · ' + '👑'.repeat(centresOf(q.hang).length) : ''} · {q.hung >= 1 ? '+' : '−'}{Math.abs(Math.round((q.hung - 1) * 100))}% appeal</b></div>}
        {q.pieces > 0 && <div><span>💰 On show here</span><b>{fmt(q.value)}</b></div>}
        {q.curated && <div><span>🎓 Curated</span><b className="good-text">+{Math.round((CURATOR_BONUS - 1) * 100)}% appeal</b></div>}
        {here.length > 0 && <div><span>Assigned here</span><b>{here.map(m => m.name).join(', ')}</b></div>}
      </div>
      {WAYS.some(id => s.techs.includes(id)) && <><h3>How it hangs{rs.way ? `: ${TECH_BY_ID[rs.way].name}` : ''}</h3><WayPick roomId={roomId} /></>}
      {q.pieces > 1 && <button className={'toggle' + (ui.links ? ' on' : '')} onClick={() => { setUi({ links: !ui.links }); if (!ui.links) return; getView()?.focus(roomId); if (window.innerWidth < 900) setUi({ panel: null }); }}><i />Show what the pieces have in common</button>}
      {q.watchNeed > 1.05 && !safeIn(s, roomId) && (
        <div className={'note' + (q.security >= 1 ? ' good' : '')}>
          {q.security >= 1 ? 'Valuable pieces, and well enough guarded for them.'
            : `Art worth this much draws thieves: this room needs ${q.watchNeed.toFixed(1)}× the usual watching. Assign a guard to it, or add cameras and an alarm (Decorate → Walls).`}
        </div>
      )}
      <button className="link" onClick={() => setMore(!more)}>{more ? 'Hide the sums' : 'How does this earn?'}</button>
      {more && (
        <div className="breakdown">
          <div><span>Art on show (rarity, theme, condition)</span><b>{Math.round(q.base)}</b></div>
          <div><span>Hanging: {q.hang.ties.length} links{q.hang.centre ? ` and ${centresOf(q.hang).map(id => `“${art(id).name}”`).join(' and ')} as the centrepiece${q.hang.also ? 's' : ''}` : ', no centrepiece'}</span><b>×{q.hung.toFixed(2)}</b></div>
          <div><span>Decoration bonus</span><b>+{Math.round(q.decor * DECOR_BONUS * 100)}%</b></div>
          <div><span>Amenities bonus</span><b>+{Math.round(q.amenity * AMENITY_BONUS * 100)}%</b></div>
          {q.led !== 1 && <div><span>On the guided route</span><b>×{q.led.toFixed(2)}</b></div>}
          {q.wing > 1 && <div><span>Themed {section.kind}</span><b>×{WING_BONUS}</b></div>}
          <div><span>Appeal</span><b>{Math.round(q.appeal)}</b></div>
          <p className="small muted">Art is what people come for. A pleasant room adds up to {Math.round((DECOR_BONUS + AMENITY_BONUS) * 100)}% on top; an empty one earns nothing however pretty it is.</p>
        </div>
      )}
      <Tabs tabs={[['theme', 'Theme'], ['finish', 'Floors & paint']]} value={tab} onChange={setTab} />
      {tab === 'finish' ? <Finishes /> : (
        <>
          {style ? (
            <div className={'note' + (q.matching === q.pieces ? ' good' : '')}>
              <b>{style.icon} {style.name} room.</b> {q.matching} of {q.pieces} piece{q.pieces === 1 ? '' : 's'} match and earn +{Math.round((THEME_MATCH - 1) * 100)}%.
              {q.pieces > q.matching ? ` The other ${q.pieces - q.matching} lose a quarter: move them to another room.` : q.pieces ? ' The bonus is fully applied.' : ''}
            </div>
          ) : q.oneStyle && q.pieces >= 2 ? (
            <div className="note">
              <b>No theme set, so no bonus yet.</b> Every piece here is {STYLES[q.oneStyle].name}. {s.level >= UNLOCK.themes
                ? `Make this a ${STYLES[q.oneStyle].name} room and each one earns +${Math.round((THEME_MATCH - 1) * 100)}%.` : `Themes unlock at level ${UNLOCK.themes}.`}
              {s.level >= UNLOCK.themes && (
                <button className="btn primary" disabled={s.money < cost} onClick={() => setTheme(roomId, q.oneStyle)}>
                  Set the {STYLES[q.oneStyle].name} theme · {fmt(cost)}
                </button>
              )}
            </div>
          ) : (
            <div className="note"><b>No theme set.</b> A mixed room gives no bonus and no penalty.</div>
          )}
          <p className="small muted">
            {s.level < UNLOCK.themes ? `Themes unlock at level ${UNLOCK.themes}.`
              : `A themed room gives matching pieces +${Math.round((THEME_MATCH - 1) * 100)}%, others −25%. Changing costs ${fmt(cost)}.`}
          </p>
          {wingTheme
            ? <div className="note good">Whole {section.kind} themed {STYLES[wingTheme].name}: +15% everywhere here.</div>
            : roomsIn(section.id).filter(id => s.rooms[id].purpose === 'exhibit').length > 1 && (
              <div className="note">{s.level >= UNLOCK.wingThemes
                ? `Give every gallery on this ${section.kind} the same theme for a further +15%.`
                : `From level ${UNLOCK.wingThemes}, a whole ${section.kind} in one theme earns a further +15%.`}</div>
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
      <BuildHere />
    </>
  );
}

const BuildHere = () => <button className="btn wide" onClick={() => startBuild()}>🧱 Add a room or change walls</button>;

/* ------------------------------------------------------------
   MUSEUM
   ------------------------------------------------------------ */
type MuseumTab = 'money' | 'staff' | 'research' | 'rooms' | 'move' | 'news' | 'rank';
function Museum() {
  const all: [MuseumTab, string][] = [['money', 'Money'], ['staff', 'Staff'], ['research', 'Insight'], ['rooms', 'Rooms'], ['move', 'Move'], ['news', 'News'], ['rank', 'Rankings']];
  const scenario = S().mode === 'scenario';
  const tabs = all.filter(t => !(scenario && t[0] === 'move'));
  const [tab, setTab] = useState<MuseumTab>(() => tabs.some(t => t[0] === ui.tab) ? ui.tab as MuseumTab : 'money');
  return (
    <>
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'money' && <Money />}
      {tab === 'staff' && <Staff />}
      {tab === 'research' && <Research />}
      {tab === 'rooms' && <Rooms />}
      {tab === 'move' && <Locations />}
      {tab === 'news' && <News />}
      {tab === 'rank' && <Rankings />}
    </>
  );
}

export const SkillDots = ({ n }: { n: number }) => (
  <span className="skill" title={`Skill ${n} of 3`}>{[1, 2, 3].map(i => <i key={i} className={i <= n ? 'on' : ''} />)}</span>
);
function Staff() {
  const s = S();
  const st = stats();
  const n = s.staffers.length;
  const meters: [string, string, number, string][] = [
    ['🧹', 'Cleanliness', 1 - st.dirt, st.dirt < 0.15 ? 'Spotless' : st.dirt < 0.4 ? 'Getting grubby' : 'Dirty'],
    ['🛡', 'Security', st.security, st.security >= 0.99 ? 'Well watched' : st.security > 0.6 ? 'Thinly watched' : 'Unwatched'],
    ['🎨', 'Collection', st.avgCond / 100, `${Math.round(st.avgCond)}% condition${st.worn ? ` · ${st.worn} worn` : ''}`],
  ];
  const select = (m: Staffer) => {
    const rooms = beat(s, m, rentedIds(s));
    const patch: Partial<typeof ui> = { selected: { type: 'staff', id: m.id } };
    if (rooms.length && !rooms.includes(ui.focusRoom)) { patch.focusRoom = rooms[0]; patch.sectionId = roomSection(rooms[0]).id; }
    if (window.innerWidth < 900) patch.panel = null;
    setUi(patch);
  };
  return (
    <div className="col gap12">
      <div className="meters">
        {meters.map(([icon, name, v, text]) => (
          <div key={name}>
            <b>{icon} {name}</b>
            <Bar value={v} color={v > 0.75 ? '#2f9e63' : v > 0.45 ? '#f0b23c' : '#d8453f'} />
            <span className="small muted">{text}</span>
          </div>
        ))}
      </div>
      <h3>Your staff{n ? ` · ${fmt(st.wagesPerDay)} a day` : ''}</h3>
      {crewAt(s.level) > 1 && <p className="small muted">In a museum this size everyone leads a team of {crewAt(s.level)}. Wages are for the whole team.</p>}
      {!n && <Empty>Nobody yet. In a small museum you manage alone; bigger crowds and buildings need help.</Empty>}
      <div className="list">
        {s.staffers.map(m => {
          const trouble = staffTrouble(m);
          return (
            <div key={m.id} className="item staff-row" onClick={() => select(m)}>
              <span className="big-ico">{ROLES[m.role].icon}</span>
              <div className="grow">
                <b>{m.name} <span className="muted">· {ROLES[m.role].name}</span> <SkillDots n={m.skill} /></b>
                <div className="small muted">{staffPlace(m)} · {fmt(payOf(s, m))}/day</div>
                {trouble && <div className="small bad-text">{trouble}</div>}
              </div>
              <span className="mood" title={`Morale ${Math.round(m.morale)}`}>{m.morale >= 70 ? '😀' : m.morale >= 45 ? '😐' : '😟'}</span>
            </div>
          );
        })}
      </div>
      {n > 0 && <p className="small muted">Tap someone to see them, give them rooms to look after, or send them where they are needed. You can also pick them up in the museum and drop them in a room.</p>}
      {n > SMALL_TEAM && st.staffSeats < n && (
        <div className="note">{n} staff and {st.staffSeats ? `room for ${st.staffSeats}` : 'nowhere'} to take a break. Build a staff room, with a row of lockers for every three people, or they will grow unhappy and leave.</div>
      )}
      <h3>Looking for work</h3>
      <div className="list">
        {s.candidates.map(m => (
          <div key={m.id} className="item">
            <span className="big-ico">{ROLES[m.role].icon}</span>
            <div className="grow">
              <b>{m.name} <span className="muted">· {ROLES[m.role].name}</span> <SkillDots n={m.skill} /></b>
              <div className="small muted">{fmt(payOf(s, m))} a day · {m.trait}</div>
            </div>
            <button className="btn primary" onClick={() => hireStaff(m.id)}>Hire</button>
          </div>
        ))}
      </div>
      {ROLE_IDS.filter(r => s.level < ROLES[r].level).map(r => (
        <div key={r} className="card quiet locked"><b>{ROLES[r].icon} {ROLES[r].plural}</b><div className="small muted">From level {ROLES[r].level}. {ROLES[r].does}</div></div>
      ))}
      <p className="small muted">New faces every few days. More skill costs more and gets more done.
        {ROLE_IDS.filter(r => s.level >= ROLES[r].level).map(r => ` ${ROLES[r].plural}: ${ROLES[r].does.toLowerCase()}`).join('')}</p>
    </div>
  );
}

function Research() {
  const s = S();
  const st = stats();
  const r = s.research;
  const team = working(s, 'researcher').length;
  const hired = s.staffers.filter(m => m.role === 'researcher').length;
  if (s.level < ROLES.researcher.level && !r.done.length) {
    return <div className="col gap12"><Purse /><Techniques /><Empty>From level {ROLES.researcher.level}, researchers bring in Insight every day, and it can buy better furniture too.</Empty></div>;
  }
  const rooms = RESEARCH_ALL.filter(x => x.room), general = RESEARCH_ALL.filter(x => !x.room && !x.id.startsWith('set_'));
  const next = rooms.filter(x => !r.done.includes(x.id) && !researchBlock(x)), had = new Set(Object.values(s.rooms).map(x => x.purpose));
  const waiting = rooms.length - next.length - rooms.filter(x => r.done.includes(x.id)).length;
  const settings = RESEARCH_ALL.filter(x => x.id.startsWith('set_'));
  const themes = new Set(Object.values(s.rooms).filter(x => x.theme).map(x => 'set_' + x.theme));
  const row = (x: typeof RESEARCH_ALL[number]) => {
    const done = r.done.includes(x.id), why = researchBlock(x);
    return (
      <div key={x.id} className={'card' + (done ? ' quiet' : '')}>
        <div className="row gap8">
          <span className="big-ico">{x.icon}</span>
          <div className="grow">
            <b>{x.name}{themes.has(x.id) && !done ? ' · for a room you have' : ''}</b>
            <div className="small muted">{x.blurb}</div>
            {x.room && <div className="finds">{DECOR.filter(d => d.research === x.id).map(d => <DecorThumb key={d.id} def={d} size={46} />)}</div>}
          </div>
          {done ? <span className="tag">Done</span>
            : <button className="btn primary" disabled={why !== null || r.points < x.cost} onClick={() => startResearch(x.id)}>{x.cost} 💡</button>}
        </div>
      </div>
    );
  };
  return (
    <div className="col gap12">
      <Purse />
      <Techniques />
      <div className="card">
        <b>🔬 {team ? `${team} researcher${team === 1 ? '' : 's'} at work` : hired ? 'No bench to work at' : 'No researchers'}</b>
        <div className="small muted">{team ? `About ${Math.round(st.researchRate)} Insight a day.`
          : hired ? 'Put a research bench in a research room. Each one seats two.' : 'Hire one under Staff, and put a research bench in a research room.'}
</div>
      </div>
      <h3>Better furniture</h3>
      <div className="list">{next.sort((a, b) => Number(had.has(b.room!)) - Number(had.has(a.room!))).map(row)}</div>
      {waiting > 0 && <p className="small muted">{waiting} more to come, as your rooms and your level grow.</p>}
      <h3>Running the museum</h3>
      <div className="list">{general.map(row)}</div>
      <h3>Period settings</h3>
      <p className="small muted">A showpiece decoration for one tradition. In a room with that theme it is worth +{PERIOD_POINTS} decoration, more than anything in the catalogue.</p>
      <div className="list">{[...settings].sort((a, b) => Number(themes.has(b.id)) - Number(themes.has(a.id))).map(row)}</div>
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
        {!s.autoTicket && s.ticket !== fairTicket() && (
          <button className="btn wide" onClick={() => setTicket(fairTicket())}>Use the fair price: {fmt(fairTicket())}</button>
        )}
        <button className={'toggle' + (s.autoTicket ? ' on' : '')} onClick={() => setAutoTicket(!s.autoTicket)}>
          <i />{s.autoTicket ? 'The price follows the fair price each day' : 'You set the price. Tap to have it follow the fair price'}
        </button>
      </div>
      <div className="card">
        <div className="row gap8">
          <div className="grow"><b>Word of mouth</b><Bar value={s.buzz / 100} color="#e8559a" />
            <div className="small muted">{st.buzzTarget > s.buzz + 3 ? 'Rising' : st.buzzTarget < s.buzz - 3 ? 'Falling' : 'Steady'} · nicer rooms and fair prices raise it</div>
          </div>
        </div>
        <div className="small muted">{s.marketingDays > 0 ? `Posters up for ${s.marketingDays} more day${s.marketingDays === 1 ? '' : 's'}: +30% visitors.` : 'Posters go up with a show: choose them on opening day.'}</div>
      </div>
      <div className="card">
        <h3>Last 7 days</h3>
        <div className="breakdown">
          <div><span>Tickets</span><b className="good-text">{fmt(sum('tickets'))}</b></div>
          <div><span>Donations</span><b className="good-text">{fmt(sum('donations'))}</b></div>
          {sum('shop') > 0 && <div><span>Shop, café and food</span><b className="good-text">{fmt(sum('shop'))}</b></div>}
          {sum('loans') > 0 && <div><span>Pieces rented out</span><b className="good-text">{fmt(sum('loans'))}</b></div>}
          <div><span>Rent</span><b className="bad-text">−{fmt(sum('rent'))}</b></div>
          {sum('wages') > 0 && <div><span>Wages</span><b className="bad-text">−{fmt(sum('wages'))}</b></div>}
          <div><span>Buying, selling, events</span><b>{fmt(sum('other'))}</b></div>
        </div>
        <button className="link" onClick={() => setMore(!more)}>{more ? 'Hide' : 'Yesterday'}</button>
        {more && last && <div className="small muted">Day {last.day}: {last.visitors} visitors, {fmt(last.tickets + last.donations + last.shop)} taken at the door.</div>}
      </div>
      <div className="small muted">Rent{Object.keys(s.wing.halls).length ? ', and the upkeep of your halls,' : ''} of {fmt(st.rent)} is due every Sunday night. Miss it three weeks running and you are evicted.</div>
    </div>
  );
}

function Rooms() {
  const s = S();
  const st = stats();
  const b = building();
  return (
    <div className="col gap12">
      <Route />
      {b.sections.map(sec => (
        <div key={sec.id}>
          {b.sections.length > 1 && <h3>{sectionName(sec)}{st.wingThemes[sec.id] ? ` · ${STYLES[st.wingThemes[sec.id]!].name} ${sec.kind}` : ''}</h3>}
          <div className="list">
            {roomsIn(sec.id).map(id => {
              const r = s.rooms[id], q = st.rooms[id], def = r.purpose ? PURPOSES[r.purpose] : null;
              return (
                <div key={id} className="card tappable" onClick={() => setUi({ sectionId: sec.id, focusRoom: id, panel: 'room', selected: null })}>
                  <div className="row gap8">
                    <span className="use-ico" style={{ background: def?.color ?? '#6b7480' }}>{def?.icon ?? '❓'}</span>
                    <div className="grow">
                      <b>{r.name}</b>
                      <div className="small muted">{roomGeo(id).area} m²{r.purpose === 'exhibit' ? ` · ${r.theme ? STYLES[r.theme].name : 'no theme'}` : ''}{q.dirt > 0.4 ? ' · dirty' : ''}</div>
                      {r.purpose === 'exhibit' ? <div className="row gap6 wrap"><Stars value={q.stars} cap={q.cap} />
                        <span className="small muted">{q.pieces} piece{q.pieces === 1 ? '' : 's'}{q.security < 0.6 ? ' · unwatched' : ''}</span></div>
                        : <div className={'small ' + (q.works ? 'good-text' : 'bad-text')}>{!def ? 'Choose a use' : q.works ? 'Open' : `Still needs: ${q.missing.map(m => m.text.toLowerCase()).join(', ')}`}</div>}
                    </div>
                    <span className="btn">Details ›</span>
                  </div>
                </div>
              );
            })}
          </div>
          {sec.id === WING ? <WingPlan /> : <><h3 className="spaces-head">Rented space</h3>
          <div className="list">
            {sec.lots.map(l => {
              const mine = s.leased.includes(l.id), stuck = mine ? canGiveUp(l.id) : null;
              return (
                <div key={l.id} className={'card' + (mine ? '' : ' quiet')}>
                  <div className="row gap8">
                    <div className="grow"><b>{l.name}</b>
                      <div className="small muted">{lotArea(l.id)} m² · {fmt(lotRent(l.id))}/wk{stuck ? ` · ${stuck}` : ''}</div></div>
                    {mine ? !stuck && <button className="btn" onClick={() => giveUpLot(l.id)}>Give up</button>
                      : <button className="btn primary" disabled={!canLease(l.id)} onClick={() => setUi({ modal: { type: 'rent', lotId: l.id } })}>Rent</button>}
                  </div>
                </div>
              );
            })}
          </div></>}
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
        const lots = allLots(b).filter(l => !isPlot(l.id)), wing = lots.length < allLots(b).length;
        const area = lots.reduce((n, l) => n + lotArea(l.id), 0);
        return (
          <div key={b.id} className={'card' + (here ? ' on' : locked ? ' locked' : '')}>
            <div className="row gap8">
              <div className="grow">
                <b>{b.name}</b>
                <div className="small muted">{b.district} · {lots.length} space{lots.length === 1 ? '' : 's'} · {area} m²{wing ? ' · room for a wing of your own' : ''}</div>
                <div className="small">Street traffic ×{b.footfall} · from {fmt(lots[0].rent)}/wk</div>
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
      <p className="small muted">Prestige comes from the pieces you show, how good the rooms are, and word of mouth. It also earns your levels.</p>
    </>
  );
}
