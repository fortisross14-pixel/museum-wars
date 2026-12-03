/* ============================================================
   STORE — the single mutable game state plus a tiny pub/sub.
   The engine mutates `S()` in place and calls notify(); React
   re-renders from a version counter; the 3D view watches
   layoutVersion to know when to rebuild meshes.
   ============================================================ */
import type { GameState, Toast } from '../data/types';

const SAVE_KEYS = { sandbox: 'museum-tycoon-save-v1', scenario: 'museum-tycoon-campaign-v2' } as const;
const PROGRESS_KEY = 'museum-tycoon-campaign-progress-v2';
/** every campaign museum keeps its own save, so you can come back for more stars */
const saveKey = (mode: Mode, scenarioId?: string | null) =>
  (mode === 'scenario' ? SAVE_KEYS.scenario + ':' + (scenarioId ?? '') : SAVE_KEYS.sandbox);
export type Mode = keyof typeof SAVE_KEYS;

let state: GameState | null = null;
let version = 0;
let layoutVersion = 0;
const listeners = new Set<() => void>();

export function S(): GameState {
  if (!state) throw new Error('game not started');
  return state;
}
export const hasState = () => state !== null;
export function setState(s: GameState | null) { state = s; layoutVersion++; notify(); }

export function notify() { version++; for (const l of listeners) l(); }
export function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
export const getVersion = () => version;
export const getLayoutVersion = () => layoutVersion;
/** call after anything that changes what is physically in the building */
export function bumpLayout() { layoutVersion++; scheduleSave(); notify(); }

/* --- transient effects (never saved) ------------------------- */
export const fx = {
  toasts: [] as Toast[],
  nextToast: 1,
  /** set by the UI while a modal / minigame is open: time stands still */
  hold: false,
  /** optional sound hook, installed by the UI */
  sound: null as null | ((name: 'place' | 'coin' | 'good' | 'bad' | 'bid' | 'tick' | 'dig' | 'cheer') => void),
  /** big moments waiting to be celebrated on screen, oldest first */
  cheers: [] as Cheer[],
};
export interface Cheer { id: number; icon: string; title: string; text: string; reward?: string; }
/** celebrate something: a banner, confetti and a fanfare */
export function cheer(c: Omit<Cheer, 'id'>) {
  fx.cheers.push({ id: fx.nextToast++, ...c });
  if (fx.cheers.length > 5) fx.cheers.shift();
  notify();
}
export function endCheer(id: number) {
  const i = fx.cheers.findIndex(c => c.id === id);
  if (i >= 0) { fx.cheers.splice(i, 1); notify(); }
}
export function toast(kind: Toast['kind'], text: string) {
  fx.toasts.push({ id: fx.nextToast++, kind, text, at: Date.now() });
  if (fx.toasts.length > 4) {
    // drop the least important first, so a rent warning is never the one pushed out
    let i = fx.toasts.findIndex(t => t.kind === 'info');
    if (i < 0) i = fx.toasts.findIndex(t => t.kind === 'good');
    fx.toasts.splice(i < 0 || i === fx.toasts.length - 1 ? 0 : i, 1);
  }
  if (kind !== 'info') fx.sound?.(kind);
  notify();
}
/** drop toasts older than `ms`; each one times out on its own clock */
export function expireToasts(ms: number) {
  const cut = Date.now() - ms;
  const n = fx.toasts.length;
  fx.toasts = fx.toasts.filter(t => t.at > cut);
  if (fx.toasts.length !== n) notify();
}
export function dismissToast(id: number) {
  const i = fx.toasts.findIndex(t => t.id === id);
  if (i >= 0) { fx.toasts.splice(i, 1); notify(); }
}

/* --- persistence ---------------------------------------------- */
/** write the game to this browser. Returns false when storage is full or blocked. */
export function saveGame(): boolean {
  if (!state || !state.started) return false;
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  try { localStorage.setItem(saveKey(state.mode, state.scenarioId), JSON.stringify(state)); return true; } catch { return false; }
}
let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** save shortly after a change, so arranging the museum while paused is never lost */
export function scheduleSave() {
  if (saveTimer || !state || !state.started) return;
  saveTimer = setTimeout(() => { saveTimer = null; saveGame(); }, 1500);
}
/** the raw saved text for a mode (and campaign museum), or null when there is none */
export function readSave(mode: Mode = 'sandbox', scenarioId?: string | null): string | null {
  try { return localStorage.getItem(saveKey(mode, scenarioId)); } catch { return null; }
}
/** keep a copy of the current save before a new museum overwrites it */
export function backupSave(mode: Mode = 'sandbox', scenarioId?: string | null) {
  try {
    const raw = localStorage.getItem(saveKey(mode, scenarioId));
    if (raw) localStorage.setItem(saveKey(mode, scenarioId) + '.bak', raw);
  } catch { /* ignore */ }
}

/* --- campaign progress: stars earned in each museum -------------- */
export interface ScenarioResult { stars: number; days: number[]; }
export function readProgress(): Record<string, ScenarioResult> {
  try {
    const p = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? '{}') as Record<string, ScenarioResult>;
    return p && typeof p === 'object' ? p : {};
  } catch { return {}; }
}
/** record stars earned; a museum never loses stars it already has */
export function writeProgress(id: string, r: ScenarioResult) {
  const all = readProgress();
  const old = all[id];
  if (!old || r.stars >= old.stars) all[id] = r;
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(all)); } catch { /* ignore */ }
}

/* --- UI state shared by React and the 3D view (never saved) ---- */
export type Selection = { type: 'art'; artId: string } | { type: 'decor'; uid: number } | { type: 'staff'; id: number } | null;
export interface Placing {
  /** 'staff': choosing a room to send someone to */
  what: 'art' | 'decor-new' | 'decor-move' | 'staff';
  kind: 'floor' | 'wall' | 'room';
  staffId?: number;
  artId?: string;
  decorId?: string;
  uid?: number;
  rot?: number;           // quarter turns, for floor furniture
}
export type Modal =
  | null
  | { type: 'rent'; roomId: string }
  | { type: 'auction'; saleId: number }
  | { type: 'charm'; offerId: number }
  | { type: 'dig'; expId: number }
  | { type: 'settings' }
  | { type: 'level' }
  | { type: 'needStand'; artId: string }
  | { type: 'move'; buildingId: string };

export const ui = {
  panel: null as string | null,       // 'collection' | 'decor' | 'acquire' | 'museum' | 'rank' | 'room'
  /** which tab a panel should open on, when something sends the player there */
  tab: null as string | null,
  sectionId: '',
  focusRoom: '',
  placing: null as Placing | null,
  selected: null as Selection,
  modal: null as Modal,
};
export function setUi(patch: Partial<typeof ui>) {
  Object.assign(ui, patch);
  fx.hold = ui.modal !== null;
  notify();
}
