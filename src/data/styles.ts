/* ============================================================
   STYLES & RARITIES
   ============================================================ */
import type { StyleDef, StyleId, RarityBand, ArtType, Artifact } from './types';

export const STYLES: Record<StyleId, StyleDef> = {
  egyptian:      { id: 'egyptian',      name: 'Egyptian',      color: '#d2a23a', icon: '☥' },
  classical:     { id: 'classical',     name: 'Classical',     color: '#9fb4c7', icon: '🏛' },
  medieval:      { id: 'medieval',      name: 'Medieval',      color: '#8c5a3c', icon: '⚔' },
  renaissance:   { id: 'renaissance',   name: 'Renaissance',   color: '#a8493a', icon: '⚜' },
  baroque:       { id: 'baroque',       name: 'Baroque',       color: '#7a3b52', icon: '♛' },
  asian:         { id: 'asian',         name: 'Asian',         color: '#c8453b', icon: '⛩' },
  romanticism:   { id: 'romanticism',   name: 'Romanticism',   color: '#4f6d8f', icon: '☁' },
  impressionism: { id: 'impressionism', name: 'Impressionism', color: '#7fb3a6', icon: '❀' },
  modernism:     { id: 'modernism',     name: 'Modernism',     color: '#e0b030', icon: '▦' },
  contemporary:  { id: 'contemporary',  name: 'Contemporary',  color: '#5b5fd6', icon: '◎' },
  popculture:    { id: 'popculture',    name: 'Pop Culture',   color: '#e8559a', icon: '★' },
  precolumbian:  { id: 'precolumbian',  name: 'Pre-Columbian', color: '#5f9a55', icon: '☀' },
  islamic:       { id: 'islamic',       name: 'Islamic',       color: '#2e8b9a', icon: '✦' },
};
export const STYLE_IDS = Object.keys(STYLES) as StyleId[];

export const RARITY_BANDS: RarityBand[] = [
  { id: 'common',    name: 'Common',     min: 0,   hex: '#9a9488' },
  { id: 'uncommon',  name: 'Uncommon',   min: 10,  hex: '#5fa35a' },
  { id: 'rare',      name: 'Rare',       min: 20,  hex: '#3f8fd0' },
  { id: 'epic',      name: 'Epic',       min: 50,  hex: '#a060d8' },
  { id: 'legend',    name: 'Legendary',  min: 100, hex: '#e89a2a' },
  { id: 'worldicon', name: 'World Icon', min: 200, hex: '#e8504a' },
];

export function rarityOf(a: Artifact | number): RarityBand {
  const score = typeof a === 'number' ? a : a.score;
  let band = RARITY_BANDS[0];
  for (const b of RARITY_BANDS) if (score >= b.min) band = b;
  return band;
}
export function rarityIndex(a: Artifact | number): number {
  return RARITY_BANDS.indexOf(rarityOf(a));
}

export const TYPE_ICON: Record<ArtType, string> = {
  Painting: '🖼', Sculpture: '🗿', Manuscript: '📜', Object: '🏺',
};

/** Paintings hang on walls; everything else stands on the floor. */
export function placementKind(a: Artifact): 'wall' | 'floor' {
  return a.type === 'Painting' ? 'wall' : 'floor';
}
