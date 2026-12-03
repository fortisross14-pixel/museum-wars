/* shared little UI pieces */
import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { Artifact, DecorDef } from '../data/types';
import { artThumb, decorThumb, subscribeThumbs, thumbsVersion } from '../three/thumbs';
import { rarityOf, STYLES, TYPE_ICON } from '../data/styles';

export function ArtThumb({ art, size = 64 }: { art: Artifact; size?: number }) {
  useSyncExternalStore(subscribeThumbs, thumbsVersion);
  const r = rarityOf(art);
  const url = artThumb(art);
  return (
    <div className={'thumb' + (art.type === 'Painting' ? ' thumb-painting' : '')}
      style={{ width: size, height: size, borderColor: r.hex }}>
      {url ? <img src={url} alt="" draggable={false} /> : <span>{TYPE_ICON[art.type]}</span>}
    </div>
  );
}
export function DecorThumb({ def, size = 56 }: { def: DecorDef; size?: number }) {
  useSyncExternalStore(subscribeThumbs, thumbsVersion);
  const url = decorThumb(def);
  return (
    <div className="thumb thumb-decor" style={{ width: size, height: size }}>
      {url ? <img src={url} alt="" draggable={false} /> : <span>🪑</span>}
    </div>
  );
}

export function RarityTag({ art }: { art: Artifact }) {
  const r = rarityOf(art);
  const pale = r.id === 'common' || r.id === 'uncommon' || r.id === 'legend';
  return <span className="tag" style={{ background: r.hex, color: pale ? '#1f1d26' : '#fff' }}>{r.name}</span>;
}
export function StyleTag({ art }: { art: Artifact }) {
  const s = STYLES[art.style];
  return <span className="tag tag-style" style={{ borderColor: s.color }}><i style={{ color: s.color }}>{s.icon}</i> {s.name}</span>;
}

/** `cap` dims the stars a room cannot reach until it shows a rarer piece */
export function Stars({ value, cap }: { value: number; cap?: number }) {
  const out: ReactNode[] = [];
  for (let i = 1; i <= 5; i++) {
    const shut = cap != null && cap > 0 && i - 0.5 > cap;
    out.push(<span key={i} className={value >= i ? 'star on' : value >= i - 0.5 ? 'star half' : shut ? 'star shut' : 'star'}>★</span>);
  }
  return <span className="stars" title={cap ? `Up to ${cap} stars with the pieces on show` : undefined}>{out}</span>;
}

export function Bar({ value, color }: { value: number; color?: string }) {
  return (
    <div className="bar"><div style={{ width: Math.max(0, Math.min(100, value * 100)) + '%', background: color }} /></div>
  );
}

export function Modal({ children, wide, onClose }: { children: ReactNode; wide?: boolean; onClose?: () => void }) {
  return (
    <div className="modal-back" onClick={e => { if (e.target === e.currentTarget && onClose) onClose(); }}>
      <div className={'modal' + (wide ? ' modal-wide' : '')}>{children}</div>
    </div>
  );
}
