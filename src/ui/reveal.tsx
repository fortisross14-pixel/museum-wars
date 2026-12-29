/* ============================================================
   REVEAL — a new piece arrives in a crate, the lid comes off and
   it turns to face you.
   ============================================================ */
import { useEffect, useState } from 'react';
import { S, fx } from '../engine/store';
import type { RevealHow } from '../engine/store';
import { fmt } from '../engine/game';
import { art, artValue, pieceAppeal } from '../engine/econ';
import { placementKind, floorSize, rarityIndex, rarityOf } from '../data/styles';
import { ArtThumb, RarityTag, StyleTag } from './common';
import { Letters, Rays } from './motion';
import { calm } from './calm';
import { putOnShow } from './actions';

const HOW: Record<RevealHow, string> = {
  auction: 'Won at auction', gift: 'A gift for good', loan: 'Lent to you for 20 days', dig: 'Found on expedition', event: 'New to the museum',
};
export function Reveal({ artId, how, next, nextLabel = 'Later', more, leaving }:
  { artId: string; how: RevealHow; next: () => void; nextLabel?: string;
    /** something else is still waiting (another lot), so placing can wait */ more?: boolean; leaving?: () => void }) {
  const a = art(artId), r = rarityOf(a), rank = rarityIndex(a);
  const [open, setOpen] = useState(calm);
  useEffect(() => {
    if (open) { fx.sound?.(rank >= 3 ? 'cheer' : 'good'); return; }
    const t = setTimeout(() => setOpen(true), 950);
    return () => clearTimeout(t);
  }, [open, rank]);
  if (!open) {
    return (
      <button className="reveal shut" onClick={() => setOpen(true)} aria-label="Open the crate">
        <span className="crate" style={{ ['--ray' as string]: r.hex }}><i className="crate-lid" /><i className="crate-box">?</i></span>
        <span className="muted">{HOW[how]}…</span>
      </button>
    );
  }
  const spot = placementKind(a) === 'wall' ? 'Hangs on a wall' : floorSize(a) === 'large' ? 'Stands on a plinth' : 'Goes on a pedestal or in a case';
  return (
    <div className="reveal open" style={{ ['--ray' as string]: r.hex }}>
      <div className="fanfare-title">{HOW[how]}</div>
      <Rays color={r.hex}><div className="flip"><ArtThumb art={a} size={168} /></div></Rays>
      <h2><Letters text={a.name} /></h2>
      <div className="row gap6 center stamp"><RarityTag art={a} /><StyleTag art={a} /></div>
      <div className="reveal-nums"><span>⭐ {Math.round(pieceAppeal(a))} appeal</span><span>💰 {fmt(artValue(a))}</span></div>
      <p className="small muted">{spot}. Piece number {S().pieces.length} in your collection.</p>
      <div className="col gap8">
        {!more && <button className="btn big primary glow" onClick={() => { leaving?.(); putOnShow(artId); }}>Put it on show</button>}
        <button className={'btn big' + (more ? ' primary glow' : '')} onClick={next}>{nextLabel}</button>
      </div>
    </div>
  );
}
