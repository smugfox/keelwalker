import type { ChassisId, ChassisLayout } from '../types';

/**
 * Grey box proportions, shared by hitboxes and rendering so that what you see is what you hit.
 * `s` scales everything, `w` widens it and `l` scales the legs.
 */
const layout = (s: number, w: number, l = s): ChassisLayout => ({
  hipHeight: 5.3 * l,
  hipOffset: 1.5 * s * w,
  thigh: 3.1 * l,
  shin: 3.1 * l,
  torsoHeight: 5.3 * l + 0.5 * s,
  boxes: {
    // Fitted to the drawn Trawler hulls, player and enemy, seen from the side.
    hull: { center: { x: 0, y: 2.8 * s, z: 0 }, half: { x: 1.9 * s * w, y: 2.4 * s, z: 3.1 * s } },
    leftArm: { center: { x: -2.75 * s * w, y: 2.2 * s, z: -0.3 * s }, half: { x: 0.7 * s, y: s, z: 1.9 * s } },
    rightArm: { center: { x: 2.75 * s * w, y: 2.2 * s, z: -0.3 * s }, half: { x: 0.7 * s, y: s, z: 1.9 * s } },
    leftLeg: { center: { x: -1.5 * s * w, y: 2.7 * l, z: 0 }, half: { x: 0.8 * s, y: 2.7 * l, z: s } },
    rightLeg: { center: { x: 1.5 * s * w, y: 2.7 * l, z: 0 }, half: { x: 0.8 * s, y: 2.7 * l, z: s } },
  },
  muzzles: {
    leftArm: { x: -2.75 * s * w, y: 2.1 * s, z: -2.4 * s },
    rightArm: { x: 2.75 * s * w, y: 2.1 * s, z: -2.4 * s },
    shoulder: { x: 0, y: 4.8 * s, z: -0.5 * s },
  },
  eye: { x: 0, y: 3.6 * s, z: -2.4 * s },
});

export const LAYOUTS: Record<ChassisId, ChassisLayout> = {
  skiff: layout(0.8, 0.95, 0.9),
  trawler: layout(1, 1),
  icebreaker: layout(1.18, 1.15),
};
