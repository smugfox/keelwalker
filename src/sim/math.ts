import type { Vec3 } from '../types';

export const DEG = Math.PI / 180;

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export const approach = (v: number, target: number, step: number): number =>
  v < target ? Math.min(v + step, target) : Math.max(v - step, target);

export const smoothstep = (t: number): number => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

/** To -PI..PI. For differences only: yaws in the state are never wrapped. */
export const wrapAngle = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

/**
 * Counts a timer down to exactly 0. Without the snap, 3.3 s could take 199 steps instead of 198,
 * because 1/60 isn't exact.
 */
export const countDown = (time: number, dt: number): number => (time - dt > 1e-9 ? time - dt : 0);

export const distance = (a: Readonly<Vec3>, b: Readonly<Vec3>): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Over the ground. */
export const flatDistance = (a: { readonly x: number; readonly z: number }, b: { readonly x: number; readonly z: number }): number =>
  Math.hypot(a.x - b.x, a.z - b.z);

export const vec = (): Vec3 => ({ x: 0, y: 0, z: 0 });

export const copyVec = (from: Readonly<Vec3>, to: Vec3): void => {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
};
