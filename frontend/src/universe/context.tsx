import { createContext, useContext } from 'react';
import type { Artwork, Plan } from '../types';
import type { World } from './World';

export type Universe = {
  /** Null while loading, and for good when the browser has no WebGL. */
  world: World | null;
  works: Artwork[];
  /** True when the visitor asked for less motion, or cannot draw 3D. */
  still: boolean;
  setStill: (v: boolean) => void;
  run: (plan: Plan) => void;
  ask: (text: string) => void;
};
export const UniverseContext = createContext<Universe>(null as unknown as Universe);
export const useUniverse = () => useContext(UniverseContext);
