/* ============================================================
   SCENARIO RULES — judging objectives against the live game.
   ============================================================ */
import type { GameState } from '../data/types';
import type { Objective, ScenarioDef } from '../data/scenarios';
import { SCENARIO_BY_ID } from '../data/scenarios';
import { STYLES, RARITY_BANDS, rarityIndex } from '../data/styles';
import { RIVALS } from '../data/world';
import { BUILDING_BY_ID } from '../data/buildings';
import type { MuseumStats } from './econ';
import { art, isHome, rankings } from './econ';

export interface ObjectiveView { text: string; progress: number; now: string; done: boolean; }

export const scenarioOf = (s: GameState): ScenarioDef | null =>
  (s.mode === 'scenario' && s.scenarioId ? SCENARIO_BY_ID[s.scenarioId] ?? null : null);

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const starText = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1)) + '★';

/** visitors over the last seven finished days plus today */
export function weekVisitors(s: GameState): number {
  return s.ledger.slice(-6).reduce((n, d) => n + d.visitors, 0) + s.today.visitors;
}

/** rooms that hold only one style, with their style and numbers */
function pureRoomList(s: GameState, st: MuseumStats) {
  const out: { roomId: string; style: string; pieces: number; stars: number; themed: boolean }[] = [];
  for (const [roomId, rs] of Object.entries(st.rooms)) {
    let style: string | null = null, mixed = false, n = 0;
    for (const p of s.pieces) {
      if (p.placement?.roomId !== roomId || !isHome(p, s.day)) continue;
      const ps = art(p.artId).style;
      n++;
      if (style === null) style = ps; else if (style !== ps) mixed = true;
    }
    if (style && !mixed) out.push({ roomId, style, pieces: n, stars: rs.stars, themed: s.rooms[roomId].theme === style });
  }
  return out;
}

/** the objective in words, without needing a game in progress */
export function objectiveText(o: Objective): string {
  switch (o.type) {
    case 'pureRooms': {
      const what = o.style ? `only ${STYLES[o.style].name} pieces` : 'its own theme and only matching pieces';
      return o.rooms === 1
        ? `A room with ${what}: ${o.minPieces}+ pieces, ${starText(o.stars)}`
        : `${o.rooms} rooms, each with ${what}: ${o.minPieces}+ pieces, ${starText(o.stars)}`;
    }
    case 'roomStars': return `Get a room to ${starText(o.stars)}`;
    case 'visitorsWeek': return `Welcome ${o.count.toLocaleString('en-US')} visitors in 7 days`;
    case 'pureRevenue': return `Earn ${money(o.amount)} at the door showing only ${STYLES[o.style].name} pieces`;
    case 'displayed': {
      const kind = [o.minRarity != null ? RARITY_BANDS[o.minRarity].name + ' or better' : '', o.style ? STYLES[o.style].name : '']
        .filter(Boolean).join(' ');
      return o.source === 'dig'
        ? `Show ${o.count} pieces found on expeditions`
        : `Have ${o.count} ${kind ? kind + ' ' : ''}piece${o.count > 1 ? 's' : ''} on display`;
    }
    case 'rooms': return `Rent ${o.count} rooms`;
    case 'prestige': return `Reach ${o.amount.toLocaleString('en-US')} prestige`;
    case 'buzz': return `Raise word of mouth to ${o.amount}`;
    case 'beat': return `Overtake ${RIVALS.find(r => r.id === o.rivalId)?.name ?? 'your rival'}`;
    case 'wingTheme': return `Give a whole floor or wing (${o.rooms}+ rooms) one theme`;
  }
}

export function judge(o: Objective, s: GameState, st: MuseumStats): Omit<ObjectiveView, 'done'> & { met: boolean } {
  return { ...judgeRaw(o, s, st), text: objectiveText(o) };
}
function judgeRaw(o: Objective, s: GameState, st: MuseumStats): { progress: number; now: string; met: boolean } {
  switch (o.type) {
    case 'pureRooms': {
      const list = pureRoomList(s, st).filter(r => (o.style ? r.style === o.style : r.themed));
      const good = list.filter(r => r.pieces >= o.minPieces && r.stars >= o.stars);
      // distinct themes when the rooms may each choose their own
      const count = o.style ? good.length : new Set(good.map(r => r.style)).size;
      // partial credit: the best candidate rooms' fill
      const best = list.map(r => Math.min(1, r.pieces / o.minPieces) * 0.6 + Math.min(1, r.stars / o.stars) * 0.4)
        .sort((a, b) => b - a).slice(0, o.rooms);
      const partial = best.reduce((a, b) => a + b, 0) / o.rooms;
      return { progress: count >= o.rooms ? 1 : Math.min(0.95, partial), now: `${Math.min(count, o.rooms)} of ${o.rooms}`, met: count >= o.rooms };
    }
    case 'roomStars': {
      const best = Math.max(0, ...Object.values(st.rooms).map(r => r.stars));
      return { progress: best / o.stars, now: starText(best), met: best >= o.stars };
    }
    case 'visitorsWeek': {
      const v = weekVisitors(s);
      return { progress: v / o.count, now: v.toLocaleString('en-US'), met: v >= o.count };
    }
    case 'pureRevenue': {
      const v = s.sc.counters['pure:' + o.style] ?? 0;
      return { progress: v / o.amount, now: money(v), met: v >= o.amount };
    }
    case 'displayed': {
      let n = 0;
      for (const p of s.pieces) {
        if (!p.placement || !isHome(p, s.day)) continue;
        const a = art(p.artId);
        if (o.style && a.style !== o.style) continue;
        if (o.minRarity != null && rarityIndex(a) < o.minRarity) continue;
        if (o.source && p.source !== o.source) continue;
        n++;
      }
      return { progress: n / o.count, now: String(n), met: n >= o.count };
    }
    case 'rooms': {
      const n = Object.keys(st.rooms).length;
      return { progress: n / o.count, now: String(n), met: n >= o.count };
    }
    case 'prestige':
      return { progress: st.prestige / o.amount, now: Math.round(st.prestige).toLocaleString('en-US'), met: st.prestige >= o.amount };
    case 'buzz':
      return { progress: s.buzz / o.amount, now: String(Math.round(s.buzz)), met: s.buzz >= o.amount };
    case 'beat': {
      const rows = rankings(s, st.prestige);
      const rival = rows.find(r => r.id === o.rivalId);
      const met = rows.findIndex(r => r.you) < rows.findIndex(r => r.id === o.rivalId);
      return { progress: rival ? st.prestige / rival.prestige : 0, now: Math.round(st.prestige).toLocaleString('en-US') + (rival ? ' / ' + rival.prestige.toLocaleString('en-US') : ''), met };
    }
    case 'wingTheme': {
      const b = BUILDING_BY_ID[s.buildingId];
      let best = 0, met = false;
      for (const sec of b.sections) {
        const rented = sec.rooms.filter(r => s.rooms[r.id]?.rented);
        const counts: Record<string, number> = {};
        for (const r of rented) { const t = s.rooms[r.id].theme; if (t) counts[t] = (counts[t] ?? 0) + 1; }
        const top = Math.max(0, ...Object.values(counts));
        best = Math.max(best, Math.min(top, o.rooms));
        if (rented.length >= o.rooms && top === rented.length) met = true;
      }
      return { progress: met ? 1 : Math.min(0.95, best / o.rooms), now: `${best} of ${o.rooms} rooms`, met };
    }
  }
}

/** every objective, with those already ticked staying ticked */
export function objectiveViews(s: GameState, st: MuseumStats): ObjectiveView[] {
  const sc = scenarioOf(s);
  if (!sc) return [];
  return sc.objectives.map((o, i) => {
    const j = judge(o, s, st);
    const done = s.sc.done.includes(i);
    return { text: j.text, now: j.now, progress: done ? 1 : Math.max(0, Math.min(1, j.progress)), done };
  });
}

export type Medal = 'gold' | 'silver' | 'bronze';
export const medalFor = (sc: ScenarioDef, days: number): Medal => (days <= sc.gold ? 'gold' : days <= sc.silver ? 'silver' : 'bronze');
export const MEDAL_ICON: Record<Medal, string> = { gold: '🥇', silver: '🥈', bronze: '🥉' };
