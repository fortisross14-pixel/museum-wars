/* ============================================================
   MINIGAMES — pure logic for the auction, the donor charm
   meter and the expedition dig. The UI owns timing and drawing.
   ============================================================ */
import { BIDDER_NAMES, DIG_TIERS } from '../data/world';
import { art, artValue, nice } from './econ';
import { rarityIndex } from '../data/styles';

const rnd = Math.random;
const range = (a: number, b: number) => a + rnd() * (b - a);

/* ------------------------------------------------------------
   AUCTION
   ------------------------------------------------------------ */
export interface Bidder { name: string; ceiling: number; out: boolean; }
export interface Lot {
  artId: string;
  value: number;
  bid: number;                  // current standing bid (0 = none yet)
  ask: number;                  // the next bid the room is asked for
  leader: number;               // -1 nobody, -2 you, else bidder index
  bidders: Bidder[];
  stage: number;                // 0 open, 1 going once, 2 going twice
  stageLeft: number;            // seconds left in this stage
  rivalIn: number;              // seconds until a rival may act (<0 = none planned)
  over: boolean;
  won: boolean;
  line: string;                 // what the auctioneer just said
}

export const STAGE_TIME = 1.8;
const usd = (n: number) => '$' + n.toLocaleString('en-US');
const step = (bid: number) => Math.max(10, nice(bid * 0.09));

/** `keen`: a museum with a show to fill, which will pay over the odds */
export function makeLot(artId: string, keen: string | null = null): Lot {
  const value = artValue(art(artId));
  const names = [...BIDDER_NAMES].sort(() => rnd() - 0.5);
  const n = rnd() < 0.5 ? 2 : 3;
  const bidders: Bidder[] = [];
  for (let i = 0; i < n; i++) bidders.push({ name: names[i], ceiling: value * range(0.4, 1.08), out: false });
  if (rnd() < 0.15) bidders[0].ceiling *= 1.3;       // somebody really wants it
  if (keen) bidders[0] = { name: keen, ceiling: value * range(0.95, 1.4), out: false };
  const open = Math.max(20, nice(value * 0.3));
  return {
    artId, value, bid: 0, ask: open, leader: -1, bidders,
    stage: 0, stageLeft: STAGE_TIME + 1.2, rivalIn: range(0.8, 2.4),
    over: false, won: false, line: `Who will start me at ${usd(open)}?`,
  };
}

function planRival(lot: Lot) {
  const able = lot.bidders.some((b, i) => !b.out && i !== lot.leader && b.ceiling >= lot.ask);
  for (const b of lot.bidders) if (b.ceiling < lot.ask) b.out = true;
  // a keen room answers fast; near their limits they hesitate, sometimes to the last second
  lot.rivalIn = able ? range(0.5, STAGE_TIME * 2.6) : -1;
}
function place(lot: Lot, who: number, amount: number) {
  lot.bid = amount;
  lot.leader = who;
  lot.ask = amount + step(amount);
  lot.stage = 0;
  lot.stageLeft = STAGE_TIME;
  planRival(lot);
}

/** advance the room by dt seconds */
export function stepLot(lot: Lot, dt: number) {
  if (lot.over) return;
  if (lot.rivalIn >= 0) {
    lot.rivalIn -= dt;
    if (lot.rivalIn < 0) {
      const able = lot.bidders.map((b, i) => ({ b, i }))
        .filter(x => !x.b.out && x.i !== lot.leader && x.b.ceiling >= lot.ask);
      if (able.length) {
        const pickOne = able[Math.floor(rnd() * able.length)];
        place(lot, pickOne.i, lot.ask);
        lot.line = `${pickOne.b.name} bids ${usd(lot.bid)}.`;
        return;
      }
    }
  }
  lot.stageLeft -= dt;
  if (lot.stageLeft <= 0) {
    lot.stage++;
    lot.stageLeft = STAGE_TIME;
    if (lot.stage === 1) lot.line = lot.leader === -1 ? 'No interest? Last chance…' : 'Going once…';
    else if (lot.stage === 2) lot.line = lot.leader === -1 ? 'Passing…' : 'Going twice…';
    else {
      lot.over = true;
      lot.won = lot.leader === -2;
      lot.line = lot.leader === -1 ? 'Unsold.' : lot.won ? 'Sold — to you!' : `Sold to ${lot.bidders[lot.leader].name}.`;
    }
  }
}

/** the player bids the asking price, or jumps well past it to scare the room */
export function playerBid(lot: Lot, jump: boolean, money: number): boolean {
  if (lot.over || lot.leader === -2) return false;
  const amount = jump ? jumpAmount(lot) : lot.ask;
  if (amount > money) return false;
  place(lot, -2, amount);
  if (jump) {
    for (const b of lot.bidders) if (!b.out && b.ceiling < amount * 1.18 && rnd() < 0.75) b.out = true;
    planRival(lot);
    lot.line = `A bold ${usd(amount)} from you! The room gasps.`;
  } else {
    lot.line = `${usd(amount)} with you.`;
  }
  return true;
}
export const jumpAmount = (lot: Lot) => nice(lot.ask + step(lot.ask) * 3);

/** a readable "tell" for each rival: how close to their limit they are */
export function bidderMood(lot: Lot, i: number): string {
  const b = lot.bidders[i];
  if (b.out || b.ceiling < lot.ask) return '🏳️';
  const r = lot.ask / b.ceiling;
  return r < 0.6 ? '😎' : r < 0.82 ? '🤔' : '😰';
}

/* ------------------------------------------------------------
   DONOR CHARM — stop the needle in the sweet spot, three times
   ------------------------------------------------------------ */
export interface CharmRound { center: number; half: number; speed: number; }
export const CHARM_STEPS = ['The welcome', 'The tour', 'The toast'];

export function makeCharm(artId: string, level: number): CharmRound[] {
  const r = rarityIndex(art(artId));
  const ease = Math.max(0.55, Math.min(1.5, 1 + 0.12 * (level - 1 - r * 1.6)));
  return [0, 1, 2].map(i => ({
    center: range(0.2, 0.8),
    half: 0.115 * ease * (1 - i * 0.12),
    speed: 0.55 + i * 0.2 + r * 0.04,       // sweeps per second
  }));
}
/** 2 = perfect, 1 = good, 0 = miss */
export function charmScore(round: CharmRound, pos: number): number {
  const d = Math.abs(pos - round.center);
  return d <= round.half * 0.36 ? 2 : d <= round.half ? 1 : 0;
}
export function charmResult(total: number): 'permanent' | 'temporary' | 'fail' {
  return total >= 5 ? 'permanent' : total >= 3 ? 'temporary' : 'fail';
}

/* ------------------------------------------------------------
   EXPEDITION DIG — numbers tell you how far the nearest find is
   ------------------------------------------------------------ */
export type CellKind = 'empty' | 'relic' | 'cache' | 'rock';
export interface DigCell { kind: CellKind; dug: boolean; hint: number; }
export interface DigBoard {
  size: number;
  cells: DigCell[];
  digsLeft: number;
  relicFound: boolean;
  cachesFound: number;
  done: boolean;
}

export function makeDig(tier: number, extraDigs = 0): DigBoard {
  const t = DIG_TIERS[tier];
  const n = t.size * t.size;
  const cells: DigCell[] = Array.from({ length: n }, () => ({ kind: 'empty' as CellKind, dug: false, hint: 0 }));
  const free = () => {
    for (;;) { const i = Math.floor(rnd() * n); if (cells[i].kind === 'empty') return i; }
  };
  cells[free()].kind = 'relic';
  for (let i = 0; i < t.caches; i++) cells[free()].kind = 'cache';
  for (let i = 0; i < t.rocks; i++) cells[free()].kind = 'rock';
  const board: DigBoard = { size: t.size, cells, digsLeft: t.digs + extraDigs, relicFound: false, cachesFound: 0, done: false };
  return board;
}
/** Manhattan distance from cell i to the nearest find still buried */
export function digHint(b: DigBoard, i: number): number {
  const x = i % b.size, y = Math.floor(i / b.size);
  let best = 99;
  b.cells.forEach((c, j) => {
    if (c.dug || (c.kind !== 'relic' && c.kind !== 'cache')) return;
    const d = Math.abs(x - (j % b.size)) + Math.abs(y - Math.floor(j / b.size));
    if (d < best) best = d;
  });
  return best;
}
export function digAt(b: DigBoard, i: number): CellKind | null {
  const c = b.cells[i];
  if (b.done || c.dug || c.kind === 'rock' || b.digsLeft <= 0) return null;
  c.dug = true;
  b.digsLeft--;
  if (c.kind === 'relic') b.relicFound = true;
  else if (c.kind === 'cache') b.cachesFound++;
  // refresh every revealed hint: a find removed changes the distances
  b.cells.forEach((cc, j) => { if (cc.dug && cc.kind === 'empty') cc.hint = digHint(b, j); });
  const left = b.cells.some(cc => !cc.dug && (cc.kind === 'relic' || cc.kind === 'cache'));
  if (b.digsLeft <= 0 || !left) b.done = true;
  return c.kind;
}
