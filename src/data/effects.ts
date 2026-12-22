/** How the weapon and battle effects look: pool sizes, timings and sizes. The sim never reads these. */
import type { GunId } from '../types';

/** Every pool is this big and made once. When one is full, its oldest entry goes. */
export const EFFECT_POOLS = {
  smoke: 420,
  glows: 96,
  /** Glow cards drawn in one frame: the pool, plus those laid down afresh by beams and shells. */
  glowCards: 320,
  sparks: 224,
  chunks: 72,
  scorches: 32,
  lights: 3,
  beams: 12,
  /** Every projectile the sim can have in flight. */
  shells: 128,
  darts: 48,
  /** Dead drones still smoking. */
  embers: 12,
} as const;

export const EFFECT_TIMES = {
  /** Seconds between sparks where a beam burns, and between puffs from a burning mech. */
  sparkEvery: 0.05,
  smokeEvery: 0.09,
  /** Between puffs of a flare's or a mortar shell's trail. */
  trailEvery: 0.03,
  /** Between puffs of dust under a hover sled. */
  dustEvery: 0.11,
  /** Between bursts off the pumphouse while it is being shot. */
  objectiveEvery: 0.2,
  /** How long a dead drone smokes. */
  emberSeconds: 9,
} as const;

/** How long after the last hit the pumphouse still counts as under attack. */
export const ALARM_SECONDS = 4;

/** A hover sled rides up and down this much, meters, this many radians a second. */
export const SLED_BOB = { height: 0.14, rate: 2.6 } as const;

export const EFFECT_LIMITS = {
  /** A mech smokes once its hull plating is down to this share. */
  badlyHurt: 0.35,
  /** A drone smokes below this share of its health. */
  droneHurt: 0.5,
  /** The pumphouse burns below this share. */
  objectiveHurt: 0.5,
  gravity: 24,
  /** A shell isn't drawn until it is this far out, meters. */
  clearOfGun: 2.5,
  /** A wreck farther than this from the player casts no shadow, meters. */
  wreckShadow: 45,
} as const;

/** How a projectile in flight is drawn: a streak with a glowing head. */
export interface ShellLook {
  /** Longest streak behind it, meters. */
  streak: number;
  width: number;
  /** Least width, as a fraction of the distance from the eye. */
  pin: number;
  gain: number;
  glow: number;
  color: readonly [number, number, number];
  trail: 'none' | 'flare' | 'mortar';
}

const AMBER = [1.0, 0.55, 0.18] as const;

export const SHELLS: Partial<Record<GunId, ShellLook>> = {
  deckGun: { streak: 18, width: 0.34, pin: 0.007, gain: 1.5, glow: 1.7, color: AMBER, trail: 'none' },
  lightDeckGun: { streak: 11, width: 0.22, pin: 0.005, gain: 1.3, glow: 1.1, color: AMBER, trail: 'none' },
  rivetGun: { streak: 7, width: 0.12, pin: 0.0028, gain: 1.6, glow: 0.45, color: [1.0, 0.72, 0.32], trail: 'none' },
  lightRivetGun: { streak: 5, width: 0.09, pin: 0.0022, gain: 1.3, glow: 0.32, color: [1.0, 0.5, 0.24], trail: 'none' },
  flareRack: { streak: 3.5, width: 0.4, pin: 0.006, gain: 1.6, glow: 2.3, color: [1.0, 0.3, 0.16], trail: 'flare' },
  depthMortar: { streak: 4, width: 0.6, pin: 0.008, gain: 0.7, glow: 1.3, color: [1.0, 0.45, 0.14], trail: 'mortar' },
};

/** The needle array: short bright darts that cross the range almost at once. */
export const DARTS = {
  count: 5,
  speed: 1100,
  length: 7,
  width: 0.14,
  pin: 0.0032,
  /** Seconds between one dart and the next. */
  spacing: 0.018,
  /** Meters either side of the line. */
  scatter: 0.35,
  color: [0.72, 0.95, 1.0] as const,
} as const;
