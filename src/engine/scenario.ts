/* ============================================================
   SCENARIO RULES — judging objectives and stars
   against the live game.
   ============================================================ */
import type { GameState } from '../data/types';
import type { Objective, ScenarioDef, StarDef, Rules } from '../data/scenarios';
import { SCENARIO_BY_ID } from '../data/scenarios';
import { STYLES, RARITY_BANDS, rarityIndex } from '../data/styles';
import { RIVALS } from '../data/world';
import { BUILDING_BY_ID } from '../data/buildings';
import { DECOR_BY_ID } from '../data/decor';
import type { MuseumStats } from './econ';
import { roomsIn } from './layout';
import { art, isHome, rankings } from './econ';

export interface ObjectiveView { text: string; progress: number; now: string; done: boolean; }

export const scenarioOf = (s: GameState): ScenarioDef | null =>
  (s.mode === 'scenario' && s.scenarioId ? SCENARIO_BY_ID[s.scenarioId] ?? null : null);
export const rulesOf = (s: GameState): Rules | undefined => scenarioOf(s)?.rules;
/** the chapter being played, or null once all three stars are earned */
export const currentStar = (s: GameState): StarDef | null => scenarioOf(s)?.stars[s.sc.star] ?? null;

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const starText = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1)) + '★';
const TALLY: Record<string, [string, string]> = {
  auctionsWon: ['Win', 'auction lot'], donors: ['Win over', 'donor'],
  relics: ['Bring home', 'expedition relic'], loansOut: ['Rent out', 'piece'], outdone: ['Outdo', 'rival show'],
};

/** pieces a gallery needs before it counts as one */
const SHOW_MIN = 3;
/** a gallery counts once there is a show in it; a darkened room shows just the one */
const isOpen = (s: GameState, st: MuseumStats, id: string) => (st.rooms[id]?.pieces ?? 0) >= (s.rooms[id]?.way === 'dark' ? 1 : SHOW_MIN);
/** furniture that is there to be enjoyed: not display stands, tills or workplaces */
export const decorCount = (s: GameState) => s.decor.filter(d => {
  const c = DECOR_BY_ID[d.decorId]?.cat;
  return c === 'decor' || c === 'comfort' || c === 'hygiene' || c === 'facility';
}).length;
/** visitors over the last seven days, today included */
export function weekVisitors(s: GameState): number {
  return s.ledger.slice(-6).reduce((n, d) => n + d.visitors, 0) + s.today.visitors;
}
/** money taken at the door over the last seven days, today included */
export function weekRevenue(s: GameState): number {
  const sum = (d: GameState['today']) => d.tickets + d.donations + d.shop;
  return s.ledger.slice(-6).reduce((n, d) => n + sum(d), 0) + sum(s.today);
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
    case 'revenueWeek': return `Take ${money(o.amount)} at the door in 7 days`;
    case 'pureRevenue': return `Earn ${money(o.amount)} at the door showing only ${STYLES[o.style].name} pieces`;
    case 'displayed': {
      const kind = [o.minRarity != null ? RARITY_BANDS[o.minRarity].name + ' or better' : '', o.style ? STYLES[o.style].name : '']
        .filter(Boolean).join(' ');
      return o.source === 'dig'
        ? `Show ${o.count} ${kind ? kind + ' ' : ''}piece${o.count > 1 ? 's' : ''} found on expeditions`
        : `Have ${o.count} ${kind ? kind + ' ' : ''}piece${o.count > 1 ? 's' : ''} on display`;
    }
    case 'styles': return `Show pieces from ${o.count} different traditions`;
    case 'rooms': return `Open ${o.count} galleries, each with ${SHOW_MIN}+ pieces`;
    case 'decor': return `Have ${o.count} decorations in place`;
    case 'prestige': return `Reach ${o.amount.toLocaleString('en-US')} prestige`;
    case 'buzz': return `Raise word of mouth to ${o.amount}`;
    case 'money': return `Have ${money(o.amount)} in the bank`;
    case 'beat': return `Overtake ${RIVALS.find(r => r.id === o.rivalId)?.name ?? 'your rival'}`;
    case 'wingTheme': return (o.wings ?? 1) > 1
      ? `Give ${o.wings} floors or wings (${o.rooms}+ galleries each) a theme of their own`
      : `Give a whole floor or wing (${o.rooms}+ galleries) one theme`;
    case 'tally': return `${TALLY[o.what][0]} ${o.count} ${TALLY[o.what][1]}${o.count > 1 ? 's' : ''}`;
    case 'halls': return o.count > 1 ? `Open ${o.count} halls in a wing of your own` : 'Open a hall in a wing of your own';
    case 'shows': return `Put on ${o.count > 1 ? `${o.count} shows` : 'a show'} worth ${o.stars}★${o.stars < 3 ? ' or more' : ''}`;
  }
}

export function judge(o: Objective, s: GameState, st: MuseumStats): { text: string; progress: number; now: string; met: boolean } {
  return { ...judgeRaw(o, s, st), text: objectiveText(o) };
}
const ratio = (v: number, goal: number, now?: string) => ({ progress: v / goal, now: now ?? Math.round(v).toLocaleString('en-US'), met: v >= goal });

function judgeRaw(o: Objective, s: GameState, st: MuseumStats): { progress: number; now: string; met: boolean } {
  switch (o.type) {
    case 'pureRooms': {
      const list = pureRoomList(s, st).filter(r => (o.style ? r.style === o.style : r.themed));
      const good = list.filter(r => r.pieces >= o.minPieces && r.stars >= o.stars);
      // distinct themes when the rooms may each choose their own
      const count = o.style ? good.length : new Set(good.map(r => r.style)).size;
      const best = list.map(r => Math.min(1, r.pieces / o.minPieces) * 0.6 + Math.min(1, r.stars / o.stars) * 0.4)
        .sort((a, b) => b - a).slice(0, o.rooms);
      const partial = best.reduce((a, b) => a + b, 0) / o.rooms;
      return { progress: count >= o.rooms ? 1 : Math.min(0.95, partial), now: `${Math.min(count, o.rooms)} of ${o.rooms}`, met: count >= o.rooms };
    }
    case 'roomStars': {
      const best = Math.max(0, ...Object.values(st.rooms).map(r => r.stars));
      return { progress: best / o.stars, now: starText(best), met: best >= o.stars };
    }
    case 'visitorsWeek': return ratio(weekVisitors(s), o.count);
    case 'revenueWeek': { const v = weekRevenue(s); return ratio(v, o.amount, money(v)); }
    case 'pureRevenue': { const v = s.sc.counters['pure:' + o.style] ?? 0; return ratio(v, o.amount, money(v)); }
    case 'displayed': {
      let n = 0;
      for (const p of s.pieces) {
        if (!p.placement || !isHome(p, s.day) || p.artId === s.show?.lent) continue;    // borrowed for a week is not the same as having it
        const a = art(p.artId);
        if (o.style && a.style !== o.style) continue;
        if (o.minRarity != null && rarityIndex(a) < o.minRarity) continue;
        if (o.source && p.source !== o.source) continue;
        n++;
      }
      return ratio(n, o.count);
    }
    case 'styles': {
      const set = new Set<string>();
      for (const p of s.pieces) if (p.placement && isHome(p, s.day)) set.add(art(p.artId).style);
      return ratio(set.size, o.count);
    }
    case 'rooms': return ratio(Object.keys(st.rooms).filter(id => isOpen(s, st, id)).length, o.count);
    case 'decor': return ratio(decorCount(s), o.count);
    case 'prestige': return ratio(st.prestige, o.amount);
    case 'buzz': return ratio(s.buzz, o.amount);
    case 'money': return ratio(s.money, o.amount, money(s.money));
    case 'beat': {
      const rows = rankings(s, st.prestige);
      const rival = rows.find(r => r.id === o.rivalId);
      const met = rows.findIndex(r => r.you) < rows.findIndex(r => r.id === o.rivalId);
      return {
        progress: rival ? st.prestige / rival.prestige : 0, met,
        now: Math.round(st.prestige).toLocaleString('en-US') + (rival ? ' / ' + rival.prestige.toLocaleString('en-US') : ''),
      };
    }
    case 'halls': return ratio(Object.values(s.wing.halls).filter(h => h.ready <= s.day).length, o.count);
    case 'wingTheme': {
      const b = BUILDING_BY_ID[s.buildingId];
      const need = o.wings ?? 1;
      let best = 0, wings = 0;
      const used = new Set<string>();
      for (const sec of b.sections) {
        const rented = roomsIn(sec.id).filter(id => s.rooms[id].purpose === 'exhibit' && isOpen(s, st, id));
        const counts: Record<string, number> = {};
        for (const id of rented) { const t = s.rooms[id].theme; if (t) counts[t] = (counts[t] ?? 0) + 1; }
        const top = Object.entries(counts).sort((x, y) => y[1] - x[1])[0];
        best = Math.max(best, Math.min(top?.[1] ?? 0, o.rooms));
        // each themed floor must have a theme of its own
        if (top && rented.length >= o.rooms && top[1] === rented.length && !used.has(top[0])) { wings++; used.add(top[0]); }
      }
      const met = wings >= need;
      return need > 1
        ? { progress: met ? 1 : Math.min(0.95, (wings + best / o.rooms * 0.5) / need), now: `${Math.min(wings, need)} of ${need}`, met }
        : { progress: met ? 1 : Math.min(0.95, best / o.rooms), now: `${best} of ${o.rooms} galleries`, met };
    }
    case 'tally': return ratio(s.counters[o.what] ?? 0, o.count);
    case 'shows': return ratio(s.shows.filter(q => q.stars >= o.stars).length, o.count);
  }
}

/** the current chapter's objectives, with those already ticked staying ticked */
export function objectiveViews(s: GameState, st: MuseumStats): ObjectiveView[] {
  const star = currentStar(s);
  if (!star) return [];
  return star.objectives.map((o, i) => {
    const j = judge(o, s, st);
    const done = s.sc.done.includes(i);
    return { text: j.text, now: j.now, progress: done ? 1 : Math.max(0, Math.min(1, j.progress)), done };
  });
}
