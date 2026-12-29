/* ============================================================
   EVENT SCENES — a small moving picture at the top of each card,
   chosen by what kind of thing has happened.
   ============================================================ */
type Kind = 'police' | 'thief' | 'rain' | 'party' | 'flash' | 'gift' | 'money' | 'paper' | 'bus' | 'cat' | 'visit' | 'level' | 'repair';
const BY_ICON: Record<string, Kind> = {
  '🚔': 'police', '🚨': 'police', '🕵️': 'thief', '🧥': 'thief', '🔦': 'thief', '🕴️': 'thief', '🚿': 'rain', '💧': 'rain', '🪣': 'rain',
  '💒': 'party', '🎬': 'flash', '🤳': 'flash', '📱': 'flash', '🎁': 'gift', '👵': 'gift', '📦': 'gift', '💌': 'gift',
  '💰': 'money', '🤝': 'money', '💸': 'money', '🎩': 'money', '📰': 'paper', '📋': 'paper', '🔍': 'paper', '🚌': 'bus', '🐈': 'cat', '🔧': 'repair', '🏗️': 'repair', '🚧': 'repair',
};
/** the bits that move about: [what, how many] */
const BITS: Record<Kind, [string, number]> = {
  police: ['', 0], thief: ['', 0], rain: ['💧', 9], party: ['❤️', 7], flash: ['', 5], gift: ['✨', 7], money: ['🪙', 8], paper: ['📄', 5],
  bus: ['', 0], cat: ['🐾', 6], visit: ['', 4], level: ['⭐', 9], repair: ['🔩', 5],
};
export function EventScene({ icon, level }: { icon: string; level?: boolean }) {
  const kind: Kind = level ? 'level' : BY_ICON[icon] ?? 'visit';
  const [bit, n] = BITS[kind];
  return (
    <div className={'scene scene-' + kind} aria-hidden="true">
      <span className="scene-floor" />
      {kind === 'thief' && <span className="scene-torch" />}
      {kind === 'police' && <><span className="scene-lamp red" /><span className="scene-lamp blue" /></>}
      {Array.from({ length: n }, (_, i) => (
        <i key={i} className="scene-bit" style={{ left: 6 + (i * 61.8) % 88 + '%', animationDelay: (i * 0.37) % 2 + 's' }}>{bit}</i>
      ))}
      <b className="scene-ico">{icon}</b>
    </div>
  );
}
