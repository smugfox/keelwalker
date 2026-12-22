import type { ChassisId, ChassisSpec } from '../types';

/**
 * Player chassis, from docs/SPEC.md.
 *
 * Spec fields: name, mass, topSpeed, legTurnDeg, torsoTwistDeg, payload, hull, arm, leg.
 *
 * Tuning placeholders, NOT in the spec. Keep these values until the lead and the human tune them:
 * height, radius, reverseFraction, throttleRate, acceleration, braking, legTurnAccelDeg,
 * aimPitchDeg, stepLength.
 */
export const CHASSIS: Record<ChassisId, ChassisSpec> = {
  skiff: {
    id: 'skiff',
    name: 'Skiff',
    mass: 30,
    // placeholder
    height: 8.8,
    // placeholder
    radius: 2,
    topSpeed: 24,
    // placeholder
    reverseFraction: 0.4,
    // placeholder
    throttleRate: 0.8,
    // placeholder
    acceleration: 8,
    // placeholder
    braking: 11,
    legTurnDeg: 75,
    // placeholder
    legTurnAccelDeg: 180,
    torsoTwistDeg: 130,
    // placeholder
    aimPitchDeg: 90,
    // placeholder
    stepLength: 6.8,
    payload: 14,
    hull: { plating: 52, frame: 40 },
    arm: { plating: 28, frame: 20 },
    leg: { plating: 40, frame: 28 },
  },
  trawler: {
    id: 'trawler',
    name: 'Trawler',
    mass: 55,
    // placeholder
    height: 11,
    // placeholder
    radius: 2.5,
    topSpeed: 17,
    // placeholder
    reverseFraction: 0.4,
    // placeholder
    throttleRate: 0.7,
    // placeholder
    acceleration: 4.5,
    // placeholder
    braking: 7,
    legTurnDeg: 52,
    // placeholder
    legTurnAccelDeg: 90,
    torsoTwistDeg: 95,
    // placeholder
    aimPitchDeg: 65,
    // placeholder
    stepLength: 6.5,
    payload: 22,
    hull: { plating: 84, frame: 62 },
    arm: { plating: 45, frame: 33 },
    leg: { plating: 62, frame: 46 },
  },
  icebreaker: {
    id: 'icebreaker',
    name: 'Icebreaker',
    mass: 85,
    // placeholder
    height: 13,
    // placeholder
    radius: 3.1,
    topSpeed: 11,
    // placeholder
    reverseFraction: 0.4,
    // placeholder
    throttleRate: 0.6,
    // placeholder
    acceleration: 2.6,
    // placeholder
    braking: 4,
    legTurnDeg: 34,
    // placeholder
    legTurnAccelDeg: 50,
    torsoTwistDeg: 65,
    // placeholder
    aimPitchDeg: 45,
    // placeholder
    stepLength: 6,
    payload: 31,
    hull: { plating: 130, frame: 98 },
    arm: { plating: 70, frame: 52 },
    leg: { plating: 100, frame: 72 },
  },
};
