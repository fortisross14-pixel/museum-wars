/* ============================================================
   YOUR OWN WING — the lawn beside the Grand Palace, marked out in
   nine plots. Each hall built there is for keeps, has a rule of
   its own about what hangs in it, and costs more than the last.
   ============================================================ */
export const WING = 'pl-x';
export const isPlot = (lotId: string) => lotId.startsWith(WING);

export type HallId = 'plain' | 'glass' | 'round' | 'vault';
export interface HallDef {
  id: HallId; icon: string; name: string;
  /** what it makes possible, and what that costs */
  gives: string; costs: string;
  /** times the price of the plot */
  price: number;
  /** how it is finished on the day it opens */
  floor: string; wall: string;
}
export const HALLS: HallDef[] = [
  { id: 'glass', icon: '🪟', name: 'Glass Hall', price: 1, floor: 'marble', wall: 'white',
    gives: 'Things on stands link from two metres away, so a centrepiece can have neighbours too.', costs: 'No pictures: the light would fade them.' },
  { id: 'round', icon: '🏛️', name: 'Round Hall', price: 1.2, floor: 'marble', wall: 'burgundy',
    gives: 'Two centrepieces instead of one.', costs: 'Each piece links to one other, not two.' },
  { id: 'vault', icon: '🔐', name: 'Vault', price: 1, floor: 'checker', wall: 'charcoal',
    gives: 'Nothing is ever stolen or worn in here, and it needs no guard.', costs: 'Few at a time get in: it draws a fifth less.' },
  { id: 'plain', icon: '🧱', name: 'Plain Hall', price: 0.6, floor: 'parquet', wall: 'white',
    gives: 'Good for any kind of room.', costs: 'No rule of its own.' },
];
export const HALL_BY_ID = Object.fromEntries(HALLS.map(h => [h.id, h])) as Record<HallId, HallDef>;

/** the first hall, what each one after it adds, and turning a hall into another kind */
export const HALL_PRICE = 10_000_000, HALL_STEP = 5_000_000, REFIT_PRICE = 5_000_000;
export const BUILD_DAYS = 5;
export const VAULT_DRAW = 0.8;
export const GLASS_REACH = 2;

/** a private sale: the owner of a great work wants half as much again as it is worth */
export const PRIVATE_RATE = 1.5, PRIVATE_DAYS = 4;
/** the least rare thing worth a private sale: a Legendary piece */
export const PRIVATE_RARITY = 4;
