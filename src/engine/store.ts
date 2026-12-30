/* ============================================================
   STORE — the single mutable game state plus a tiny pub/sub.
   The engine mutates `S()` in place and calls notify(); React
   re-renders from a version counter; the 3D view watches
   layoutVersion to know when to rebuild meshes.
   ============================================================ */
import type { Placement, Purpose, GameState, Toast } from '../data/types';
import { planFor, replan } from './layout';
import { DIRECTOR_KEY, mergeDirector } from './director';
import { onVault, writeFile, readFile, allFiles, flushAndCheck, closing, mergeWith } from './vault';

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
export function setState(s: GameState | null) {
  state = s;
  if (s && planFor() !== s) replan(s, true);
  layoutVersion++; notify();
}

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
  sound: null as null | ((name: 'place' | 'coin' | 'good' | 'bad' | 'bid' | 'tick' | 'dig' | 'cheer' | 'note', step?: number) => void),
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

/* --- persistence (the storing itself is in vault.ts) ---------- */
onVault(notify);
/** hand the game to the vault. Returns false when there is nothing to save. */
export function saveGame(): boolean {
  if (!state || !state.started || state.practice) return false;
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  writeFile(saveKey(state.mode, state.scenarioId), JSON.stringify(state));
  return true;
}
/** save and read the save back: true only when it is certainly stored */
export async function saveNow(): Promise<boolean> {
  if (!saveGame()) return !state || !!state.practice;
  return flushAndCheck(saveKey(state!.mode, state!.scenarioId));
}
/** the page is being hidden or closed */
export function saveOnLeave() { saveGame(); closing(); }
let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** save shortly after a change, so arranging the museum while paused is never lost */
export function scheduleSave() {
  if (saveTimer || !state || !state.started || state.practice) return;
  saveTimer = setTimeout(() => { saveTimer = null; saveGame(); }, 1500);
}
/** the raw saved text for a mode (and campaign museum), or null when there is none */
export const readSave = (mode: Mode = 'sandbox', scenarioId?: string | null): string | null => readFile(saveKey(mode, scenarioId));
/** keep a copy of the current save before a new museum overwrites it */
export function backupSave(mode: Mode = 'sandbox', scenarioId?: string | null) {
  const raw = readSave(mode, scenarioId);
  if (raw) writeFile(saveKey(mode, scenarioId) + '.bak', raw);
}

/* --- every museum in one file, to carry to another device ------- */
const KIND = 'museum-wars-saves';
export const exportSaves = () => JSON.stringify({ kind: KIND, made: new Date().toISOString(), files: allFiles() });
/** returns how many museums came in, or 0 when the file is not one of ours */
export function importSaves(text: string): number {
  try {
    const p = JSON.parse(text) as { kind?: string; files?: { key: string; text: string }[] };
    if (p.kind !== KIND || !Array.isArray(p.files)) return 0;
    let n = 0;
    for (const f of p.files) {
      if (typeof f?.key !== 'string' || typeof f.text !== 'string' || !f.key.startsWith('museum-tycoon-')) continue;
      if (typeof JSON.parse(f.text) !== 'object') continue;
      if (f.key === DIRECTOR_KEY) { writeFile(f.key, mergeDirector(readFile(f.key) ?? '{}', f.text)); continue; }
      if (f.key === PROGRESS_KEY) { writeFile(f.key, mergeProgress(readFile(f.key) ?? '{}', f.text)); continue; }
      if (f.key.endsWith('.bak')) continue;
      const mine = readFile(f.key);
      if (mine && mine !== f.text) writeFile(f.key + '.bak', mine);
      writeFile(f.key, f.text); n++;
    }
    notify();
    return n;
  } catch { return 0; }
}

/* --- campaign progress: stars earned in each museum -------------- */
export interface ScenarioResult { stars: number; days: number[]; }
type Progress = Record<string, ScenarioResult>;
const parseProgress = (raw: string | null): Progress => {
  try { const p = JSON.parse(raw ?? '{}') as Progress; return p && typeof p === 'object' ? p : {}; } catch { return {}; }
};
/** stars from two devices or windows: keep the better of each */
function mergeProgress(a: string, b: string): string {
  const out = parseProgress(a);
  for (const [id, r] of Object.entries(parseProgress(b))) if (!out[id] || r.stars > out[id].stars) out[id] = r;
  return JSON.stringify(out);
}
mergeWith(PROGRESS_KEY, mergeProgress);
export const readProgress = (): Progress => parseProgress(readFile(PROGRESS_KEY));
/** record stars earned; a museum never loses stars it already has */
export function writeProgress(id: string, r: ScenarioResult) {
  const all = readProgress();
  const old = all[id];
  if (!old || r.stars >= old.stars) all[id] = r;
  writeFile(PROGRESS_KEY, JSON.stringify(all));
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
  turned?: boolean;       // the player has turned it, so its front is theirs to choose
  /** a stand bought for this piece, which goes into it at once */
  thenArt?: string;
  /** open the catalogue again when done */
  back?: boolean;
}
/** build mode: which tool the pointer holds */
export type BuildTool = 'room' | 'wall' | 'door' | 'erase' | 'move';
export type RevealHow = 'auction' | 'gift' | 'loan' | 'dig' | 'event';
export type Modal =
  | null
  | { type: 'rent'; lotId: string }
  /** a plot of your own wing: what to build on it */
  | { type: 'hall'; lotId: string }
  /** what is this room for? */
  | { type: 'purpose'; roomId: string; plan?: Purpose }
  | { type: 'auction'; saleId: number }
  | { type: 'charm'; offerId: number }
  | { type: 'dig'; expId: number }
  | { type: 'settings' }
  | { type: 'level' }
  /** opening day: who may come in */
  | { type: 'opening' }
  | { type: 'needStand'; artId: string }
  /** a new piece arrives: unwrap it with some ceremony */
  | { type: 'reveal'; artId: string; how: RevealHow }
  | { type: 'move'; buildingId: string };

export const ui = {
  panel: null as string | null,       // 'collection' | 'decor' | 'acquire' | 'museum' | 'show' | 'room'
  /** which tab a panel should open on, when something sends the player there */
  tab: null as string | null,
  sectionId: '',
  focusRoom: '',
  placing: null as Placing | null,
  /** where the thing in hand is: can it be placed there, and if not, why */
  aim: null as { ok: boolean; why: string | null; room: string | null; /** the place on the wall, in the practice room */ place?: number;
    /** where a piece in the hand would be, and the one it would change places with */ at?: Placement; swap?: string } | null,
  selected: null as Selection,
  modal: null as Modal,
  /** hanging the show: the pieces laid out below, the clock stopped */
  hang: false,
  /** the opening day the player has looked at and put off answering */
  dueSeen: 0,
  /** show what the pieces in this room say to each other */
  links: false,
  /** the guided route is being drawn up */
  route: false,
  build: null as BuildTool | null,
  /** the kind of room being drawn, once one is picked */
  plan: null as Purpose | null,
  /** what the stroke being drawn would build, in words */
  draft: null as { text: string; ok: boolean } | null,
};
export function setUi(patch: Partial<typeof ui>) {
  Object.assign(ui, patch);
  // the museum waits while you read a card, move the walls or hang a show
  fx.hold = ui.modal !== null || ui.build !== null || ui.hang;
  notify();
}
