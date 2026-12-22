import type { ChassisSpec, SceneSpec } from '../types';

/**
 * Phase 0 stand-in, using the spec's Trawler numbers. Replaced by the real chassis table in phase 1.
 * height, radius, reverseFraction, throttleRate, acceleration and braking are not in the spec.
 */
export const TEST_CHASSIS: ChassisSpec = {
  id: 'trawler',
  name: 'Trawler',
  mass: 55,
  height: 11,
  radius: 2.5,
  topSpeed: 17,
  reverseFraction: 0.4,
  throttleRate: 0.8,
  acceleration: 6,
  braking: 9,
  legTurnDeg: 52,
  torsoTwistDeg: 95,
  payload: 22,
  hull: { plating: 84, frame: 62 },
  arm: { plating: 45, frame: 33 },
  leg: { plating: 62, frame: 46 },
};

export const TEST_SCENE: SceneSpec = {
  groundHalf: 400,
  playerSpawn: { x: 0, y: 0, z: 0 },
  boxes: [
    { center: { x: 0, y: 6, z: -70 }, half: { x: 14, y: 6, z: 4 }, yaw: 0 },
    { center: { x: -32, y: 4, z: -40 }, half: { x: 4, y: 4, z: 9 }, yaw: 0.4 },
    { center: { x: 34, y: 5, z: -30 }, half: { x: 5, y: 5, z: 5 }, yaw: -0.3 },
    { center: { x: 22, y: 3, z: 35 }, half: { x: 9, y: 3, z: 3 }, yaw: 0.9 },
  ],
};
