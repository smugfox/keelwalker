import type { SceneSpec, Vec3 } from '../types';
import { flatDistance } from './math';

/** Feet inside a pool and under its surface. The edge of a pool can be dry. */
export const inBrine = (scene: SceneSpec, feet: Readonly<Vec3>): boolean => {
  const { pools } = scene;
  for (let i = 0; i < pools.length; i++) {
    const pool = pools[i];
    if (pool && feet.y < pool.level && flatDistance(feet, pool) < pool.radius) return true;
  }
  return false;
};
