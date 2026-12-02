import { useSyncExternalStore } from 'react';
import { subscribe, getVersion } from '../engine/store';

/** re-render whenever the game or ui state changes */
export function useGame(): number {
  return useSyncExternalStore(subscribe, getVersion);
}
