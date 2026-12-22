import type { ChassisSpec, SceneSpec, StaticBox } from '../types';
import { GREY_BOX_TERRAIN, terrainHeight } from './terrain';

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
  legTurnAccelDeg: 90,
  aimPitchDeg: 65,
  stepLength: 6.5,
  torsoTwistDeg: 95,
  payload: 22,
  hull: { plating: 84, frame: 62 },
  arm: { plating: 45, frame: 33 },
  leg: { plating: 62, frame: 46 },
};

/** Sunk a little, so no gap shows on a slope. */
const onGround = (x: number, z: number, half: StaticBox['half'], yaw: number): StaticBox => ({
  center: { x, y: terrainHeight(GREY_BOX_TERRAIN, x, z) + half.y - 1.5, z },
  half,
  yaw,
});

export const TEST_SCENE: SceneSpec = {
  terrain: GREY_BOX_TERRAIN,
  boxes: [
    onGround(0, -70, { x: 14, y: 7, z: 4 }, 0),
    onGround(-32, -40, { x: 4, y: 5, z: 9 }, 0.4),
    onGround(34, -30, { x: 5, y: 6, z: 5 }, -0.3),
    onGround(22, 35, { x: 9, y: 4, z: 3 }, 0.9),
  ],
};
