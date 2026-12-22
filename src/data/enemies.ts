import type { ChassisId, Difficulty, DifficultySpec, EnemyKind, NerveSpec } from '../types';

/** Enemy types map to a chassis frame, from docs/SPEC.md. */
export const ENEMY_CHASSIS: Record<EnemyKind, ChassisId> = {
  runner: 'skiff',
  hunter: 'trawler',
  breaker: 'icebreaker',
};

/** Difficulty changes aim and reaction, never health. */
export const DIFFICULTY: Record<Difficulty, DifficultySpec> = {
  easy: { aimErrorDeg: 3, reactionSeconds: 0.9 },
  normal: { aimErrorDeg: 1.9, reactionSeconds: 0.6 },
  hard: { aimErrorDeg: 0.9, reactionSeconds: 0.35 },
};

/** From docs/SPEC.md, Nerve. Not in the spec: returnPerSecond and landedHitGap. */
export const NERVE: NerveSpec = {
  start: 6,
  max: 10,
  returnPerSecond: 0.08,
  platingLost: -1,
  shutdown: -1,
  allyDestroyed: -2,
  armLost: -2,
  secondArmLost: -3,
  legLost: -3,
  landedHit: 0.5,
  landedHitGap: 1,
  rushAt: 7,
  cautiousBelow: 4,
  retreatBelow: 2,
};
