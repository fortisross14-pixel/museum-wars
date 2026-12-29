import { useEffect, useState } from 'react';

const q = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
/** has the player asked their device for less motion? */
export const calm = () => !!q?.matches;

const KEY = 'museum-wars-lessons';
const seen = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]; } catch { return []; } };
/** lessons are shown once on this device, then wait behind the ? button */
export const lessonSeen = (id: string) => seen().includes(id);
export function markLesson(id: string) {
  try { localStorage.setItem(KEY, JSON.stringify([...new Set([...seen(), id])])); } catch { /* it will simply show again */ }
}

/** 0, 1, 2 … n-1 and round again, one step every `ms` */
export function useBeat(n: number, ms: number): number {
  const [i, setI] = useState(() => (calm() ? n - 1 : 0));
  useEffect(() => {
    if (calm()) return;
    const t = setInterval(() => setI(x => (x + 1) % n), ms);
    return () => clearInterval(t);
  }, [n, ms]);
  return i;
}
