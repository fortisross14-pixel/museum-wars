/* ============================================================
   MOTION — numbers that roll, titles that arrive letter by letter,
   and a steady beat for little looping demonstrations.
   Everything rests at its plain final state when the device asks
   for less motion.
   ============================================================ */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { calm } from './calm';

/** a number that rolls to its new value; a big jump also floats the difference past */
export function Num({ value, format, delta }: { value: number; format: (n: number) => string; delta?: boolean }) {
  const [shown, setShown] = useState(value);
  const [jump, setJump] = useState<{ id: number; by: number } | null>(null);
  const from = useRef(value);
  useEffect(() => {
    const a = from.current, by = value - a;
    if (!by) return;
    // ticket money trickles in all day; only purchases and windfalls get the floating figure
    const big = Math.abs(by) > Math.max(20, Math.abs(a) * 0.015);
    if (delta && big) setJump(j => ({ id: (j?.id ?? 0) + 1, by }));
    if (calm()) { from.current = value; setShown(value); return; }
    const t0 = performance.now(), dur = big ? 650 : 220;
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      from.current = k < 1 ? a + by * e : value;
      setShown(from.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, delta]);
  return (
    <span className="num">
      {format(Math.round(shown))}
      {jump && <i key={jump.id} className={'num-jump ' + (jump.by > 0 ? 'up' : 'down')} aria-hidden="true">{jump.by > 0 ? '+' : '−'}{format(Math.abs(jump.by))}</i>}
    </span>
  );
}

/** a title whose letters drop in one after another; read out as one phrase */
export function Letters({ text, className }: { text: string; className?: string }) {
  const gap = Math.min(38, 620 / Math.max(1, text.length));
  let n = 0;
  return (
    <span className={'letters ' + (className ?? '')}>
      <span className="sr">{text}</span>
      {text.split(' ').map((word, w) => (
        <span key={w} className="word" aria-hidden="true">
          {[...word].map((c, i) => <i key={i} style={{ animationDelay: n++ * gap + 'ms' }}>{c}</i>)}
          {'\u00a0'}
        </span>
      ))}
    </span>
  );
}

/** a line of text whose words fade up in reading order */
export function Words({ text, delay = 0 }: { text: string; delay?: number }) {
  const words = text.split(' '), gap = Math.min(32, 900 / words.length);
  return <span className="words">{words.map((w, i) => <span key={i} style={{ animationDelay: delay + i * gap + 'ms' }}>{w} </span>)}</span>;
}

/** slow rays turning behind something worth looking at */
export function Rays({ color, children }: { color: string; children: ReactNode }) {
  return <div className="rays" style={{ ['--ray' as string]: color }}><span className="rays-spin" aria-hidden="true" />{children}</div>;
}
