/* ============================================================
   STORE — the single mutable game state plus a tiny pub/sub.
   The engine mutates `S()` in place and calls notify(); React
   re-renders from a version counter; the 3D view watches
   layoutVersion to know when to rebuild meshes.
   ============================================================ */
import type { GameState, Toast } from '../data/types';

const SAVE_KEY = 'museum-tycoon-save-v1';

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
export function bumpLayout() { layoutVersion++; notify(); }

/* --- transient effects (never saved) ------------------------- */
export const fx = {
  toasts: [] as Toast[],
  nextToast: 1,
  /** set by the UI while a modal / minigame is open: time stands still */
  hold: false,
  /** optional sound hook, installed by the UI */
  sound: null as null | ((name: 'place' | 'coin' | 'good' | 'bad' | 'bid' | 'tick' | 'dig') => void),
};
export function toast(kind: Toast['kind'], text: string) {
  fx.toasts.push({ id: fx.nextToast++, kind, text });
  if (fx.toasts.length > 4) fx.toasts.shift();
  if (kind !== 'info') fx.sound?.(kind);
  notify();
}
export function dismissToast(id: number) {
  const i = fx.toasts.findIndex(t => t.id === id);
  if (i >= 0) { fx.toasts.splice(i, 1); notify(); }
}

/* --- persistence ---------------------------------------------- */
export function saveGame() {
  if (!state) return;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch { /* storage full or blocked */ }
}
export function loadSaved(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as GameState;
    if (!s || s.version !== 1) return null;
    return s;
  } catch { return null; }
}
export function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}

/* --- UI state shared by React and the 3D view (never saved) ---- */
export type Selection = { type: 'art'; artId: string } | { type: 'decor'; uid: number } | null;
export interface Placing {
  what: 'art' | 'decor-new' | 'decor-move';
  kind: 'floor' | 'wall';
  artId?: string;
  decorId?: string;
  uid?: number;
}
export type Modal =
  | null
  | { type: 'rent'; roomId: string }
  | { type: 'auction'; saleId: number }
  | { type: 'charm'; offerId: number }
  | { type: 'dig'; expId: number }
  | { type: 'settings' }
  | { type: 'move'; buildingId: string };

export const ui = {
  panel: null as string | null,       // 'collection' | 'decor' | 'acquire' | 'museum' | 'rank' | 'room'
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
