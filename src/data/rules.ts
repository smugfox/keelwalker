import type { DamageSpec, HeatSpec, PilotSpec } from '../types';

/**
 * Shared rules, from docs/SPEC.md. Percentages are fractions.
 *
 * Not in the spec, placeholders: pitchUpDeg, pitchDownDeg, rearArcDeg.
 */
export const PILOT: PilotSpec = {
  // Spec: torso twists up to 110 degrees either side of the legs.
  twistLimitDeg: 110,
  // placeholder
  pitchUpDeg: 30,
  // placeholder
  pitchDownDeg: 25,
  // Spec: slopes over 35 degrees slow you.
  slopeSlowDeg: 35,
};

export const HEAT: HeatSpec = {
  max: 100,
  coolingPerSecond: 7,
  // Spec: over 70 is warning.
  warningAt: 70,
  // Spec: cooling drops by 15% above warning.
  warningCoolingLoss: 0.15,
  // Spec: shutdown ends when heat falls under 50.
  restartBelow: 50,
  overrideSeconds: 4,
  overrideDamagePerSecond: 6,
  flushCharges: 3,
  flushHeat: 45,
  flushSeconds: 1.5,
  // Spec: standing in brine doubles cooling.
  brineCoolingMultiplier: 2,
};

export const DAMAGE: DamageSpec = {
  // Spec: half of further damage to a missing arm passes to the hull.
  armOverflowToHull: 0.5,
  // Spec: one leg gone drops top speed to 40%.
  oneLegSpeedFraction: 0.4,
  // Spec: hull hits from behind do 1.5 times damage.
  rearHullMultiplier: 1.5,
  // placeholder
  rearArcDeg: 120,
  // Spec: 2.5% extra plating per spare ton.
  platingPerSpareTon: 0.025,
};

/** The mech lab's sustained fire test. */
export const SUSTAINED_FIRE = {
  /** How long the test runs before it calls a loadout one that never shuts down. */
  maxSeconds: 120,
  /** The heat trace in the lab covers this much of the test. */
  traceSeconds: 60,
  sampleSeconds: 0.25,
  /** Sets the lab works out per task when it opens: about 15 ms of work, so keys stay quick. */
  precomputePerTask: 4,
} as const;
