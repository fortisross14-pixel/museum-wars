/* ============================================================
   SFX — a handful of synthesised blips. No audio files.
   The audio context is created on the first tap (browsers require it).
   ============================================================ */
type Name = 'place' | 'coin' | 'good' | 'bad' | 'bid' | 'tick' | 'dig' | 'cheer' | 'note';

let ctx: AudioContext | null = null;
let out: AudioNode | null = null;       // everything plays through one limiter
let muted = false;
try { muted = localStorage.getItem('museum-mute') === '1'; } catch { /* ignore */ }

export const isMuted = () => muted;
export function setMuted(v: boolean) {
  muted = v;
  try { localStorage.setItem('museum-mute', v ? '1' : '0'); } catch { /* ignore */ }
}
export function unlockAudio() {
  if (ctx) { if (ctx.state !== 'running') void ctx.resume().catch(() => {}); return; }
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = 0.9;
    const limiter = ctx.createDynamicsCompressor();
    master.connect(limiter).connect(ctx.destination);
    out = master;
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  } catch { ctx = null; out = null; }
}

function tone(freq: number, at: number, dur: number, type: OscillatorType, vol: number, slide = 0) {
  if (!ctx || !out) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + dur + 0.02);
}

const last: Partial<Record<Name, number>> = {};
const GAP: Partial<Record<Name, number>> = { coin: 350 };
export function sfx(name: Name, step = 0) {
  if (muted || !ctx || ctx.state !== 'running') return;
  // the same sound never stacks on itself
  const now = performance.now();
  if (now - (last[name] ?? -1e9) < (name === 'note' ? 0 : GAP[name] ?? 140)) return;
  last[name] = now;
  switch (name) {
    case 'place': tone(190, 0, 0.12, 'triangle', 0.22, 0.6); tone(420, 0.02, 0.06, 'sine', 0.08); break;
    case 'coin': tone(1320, 0, 0.07, 'square', 0.035); tone(1760, 0.06, 0.13, 'square', 0.035); break;
    case 'good': tone(523, 0, 0.12, 'triangle', 0.14); tone(659, 0.09, 0.12, 'triangle', 0.14); tone(784, 0.18, 0.22, 'triangle', 0.14); break;
    case 'bad': tone(220, 0, 0.18, 'sawtooth', 0.07, 0.7); tone(165, 0.14, 0.26, 'sawtooth', 0.07, 0.7); break;
    case 'bid': tone(660, 0, 0.07, 'triangle', 0.14); break;
    case 'tick': tone(880, 0, 0.04, 'square', 0.03); break;
    case 'note': {
      // up a five-note scale, so that any run of them sounds like a tune
      const f = 392 * Math.pow(2, ([0, 2, 4, 7, 9][step % 5] + 12 * Math.floor(step / 5)) / 12);
      tone(f, 0, 0.42, 'triangle', 0.15); tone(f * 2, 0, 0.3, 'sine', 0.05); break;
    }
    case 'dig': tone(140, 0, 0.1, 'triangle', 0.2, 0.5); break;
    case 'cheer':
      // a short rising fanfare with a sparkle on top
      [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.16, 'triangle', 0.16));
      tone(1047, 0.36, 0.5, 'triangle', 0.16); tone(1319, 0.36, 0.5, 'sine', 0.09); tone(1568, 0.36, 0.5, 'sine', 0.07);
      tone(2093, 0.5, 0.3, 'sine', 0.04); tone(2637, 0.6, 0.3, 'sine', 0.03);
      break;
  }
}
