declare const __APP_VERSION__: { v: number; date: string };
export const VERSION = __APP_VERSION__;
export const niceDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** ask the site itself, past every kept copy */
export async function newestVersion(): Promise<{ v: number; date: string } | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const j = await res.json() as { v?: unknown; date?: unknown };
    return typeof j.v === 'number' ? { v: j.v, date: String(j.date) } : null;
  } catch { return null; }
}
/** fetch the new offline copy if there is one, then start again on it */
export async function refreshToNewest() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    await Promise.race([reg?.update(), new Promise(ok => setTimeout(ok, 4000))]);
  } catch { /* the page itself is always fetched fresh */ }
  location.reload();
}
