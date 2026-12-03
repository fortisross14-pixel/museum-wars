/* Installing the game as an app: registers the service worker (so it also runs
   offline) and keeps hold of the browser's "install" offer until the player wants it. */

interface InstallOffer extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** installed: already running as an app · ready: the browser will install on request ·
 *  ios: Safari, by hand through Share · manual: by hand through the browser menu */
export type InstallState = 'installed' | 'ready' | 'ios' | 'manual';

let offer: InstallOffer | null = null;
let done = false;
const subs = new Set<() => void>();
const tell = () => subs.forEach(f => f());

function standalone(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches === true
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
function ios(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function installState(): InstallState {
  if (done || standalone()) return 'installed';
  if (offer) return 'ready';
  return ios() ? 'ios' : 'manual';
}
export function onInstallChange(fn: () => void): () => void {
  subs.add(fn);
  return () => { subs.delete(fn); };
}
/** show the browser's own install dialog; true if the player said yes */
export async function promptInstall(): Promise<boolean> {
  const o = offer;
  if (!o) return false;
  offer = null;
  await o.prompt();
  const yes = (await o.userChoice).outcome === 'accepted';
  if (yes) done = true;
  tell();
  return yes;
}

export function initInstall() {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e as InstallOffer; tell(); });
  window.addEventListener('appinstalled', () => { offer = null; done = true; tell(); });
  // only the published game keeps an offline copy: while developing it would serve stale files
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', { scope: import.meta.env.BASE_URL }).catch(() => { /* the game works without it */ });
    });
  }
}
