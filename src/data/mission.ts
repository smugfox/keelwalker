import type { ChassisId, EnemyKind, MissionSpec } from '../types';

/**
 * Enemy types map to a chassis frame, from docs/SPEC.md Enemies.
 * Runner = skiff, hunter = trawler, breaker = icebreaker.
 */
export const ENEMY_CHASSIS: Record<EnemyKind, ChassisId> = {
  runner: 'skiff',
  hunter: 'trawler',
  breaker: 'icebreaker',
};

/** Mission: Pumphouse, from docs/SPEC.md. */
export const PUMPHOUSE: MissionSpec = {
  waves: [
    ['runner', 'runner'],
    ['hunter', 'hunter', 'runner'],
    ['breaker', 'runner', 'runner'],
  ],
  intermissionSeconds: 15,
  objectiveHealth: 400,
};
