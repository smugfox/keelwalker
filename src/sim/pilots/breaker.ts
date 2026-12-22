import { BREAKER as TUNING } from '../../data/pilots';
import { OBJECTIVE_ID, type MechState } from '../../types';
import { headingTo } from '../frames';
import { flatDistance, vec } from '../math';
import { isAlive, unitCenter } from '../units';
import type { World } from '../world';
import type { Pilot } from './pilot';
import { orbit } from './steering';
import { type Role, goAlong, nearestFoe } from './tactics';

const goal = vec();

/** The pumphouse, unless someone in reach has hit it lately. */
const pickTarget = (w: World, m: MechState, p: Pilot): number => {
  const foe = nearestFoe(w, m);
  if (!isAlive(w, OBJECTIVE_ID)) return foe;
  if (foe < 0 || p.sinceHurt > TUNING.grudgeSeconds) return OBJECTIVE_ID;
  unitCenter(w, foe, goal);
  return flatDistance(goal, m.pose.position) < TUNING.openFire ? foe : OBJECTIVE_ID;
};

/** Slow and thick. Its legs always go for the pumphouse. Being hit only turns its guns. */
export const breaker: Role = {
  rhythm: (m) => (m.target === OBJECTIVE_ID ? TUNING.siege : TUNING),
  target: pickTarget,
  openFire: (m) => (m.target === OBJECTIVE_ID ? TUNING.objectiveOpenFire : TUNING.openFire),
  walk(w, m, p, stance, _spec, _looked, course) {
    // Without a pumphouse to go for it goes for its target.
    if (!unitCenter(w, isAlive(w, OBJECTIVE_ID) ? OBJECTIVE_ID : m.target, goal)) return 'idle';
    const away = flatDistance(goal, m.pose.position);
    const { radius, width } = TUNING;
    goAlong(course, orbit(headingTo(m.pose.position, goal), away, radius, width, p.side), away > radius + width ? TUNING.walkPace : TUNING.circlePace);
    if (stance === 'rush') return 'rush';
    return m.target === OBJECTIVE_ID ? 'assault' : 'turnedOn';
  },
};
