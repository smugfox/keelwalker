import { RUNNER as TUNING } from '../../data/pilots';
import { STEP_SECONDS } from '../../data/sim';
import type { MechState } from '../../types';
import { headingTo } from '../frames';
import { DEG, flatDistance, wrapAngle } from '../math';
import type { World } from '../world';
import { type Pilot, jittered } from './pilot';
import { orbit } from './steering';
import { type Role, goAlong, nearestFoe, useCover } from './tactics';

/** Circles toward the target's back by the shorter way, and carries on round once it's there. */
const pickSide = (w: World, m: MechState, p: Pilot): void => {
  p.rethink -= STEP_SECONDS;
  if (p.rethink > 0) return;
  const target = w.state.mechs[m.target];
  if (!target) return;
  p.rethink = TUNING.rethinkSeconds * jittered(p);
  const facing = target.pose.legYaw + target.pose.torsoYaw;
  const off = wrapAngle(headingTo(target.pose.position, m.pose.position) - facing);
  if (Math.abs(off) < TUNING.frontDeg * DEG) p.side = off > 0 ? -1 : 1;
};

/** Fast and thin. Never stands still, and goes for the back. */
export const runner: Role = {
  rhythm: () => TUNING,
  target: nearestFoe,
  openFire: () => TUNING.openFire,
  walk(w, m, p, stance, spec, looked, course) {
    const { seenAt } = p.senses;
    const { radius, width, rushRadius, cautiousRadius } = TUNING;
    if (stance === 'cautious' && useCover(w, m, p, spec, rushRadius, TUNING.openFire, looked, false, 1, course)) return 'cover';
    pickSide(w, m, p);
    const away = flatDistance(seenAt, m.pose.position);
    const at = stance === 'rush' ? rushRadius : stance === 'cautious' ? cautiousRadius : radius;
    const far = away > at + width * TUNING.farWidths;
    goAlong(course, orbit(headingTo(m.pose.position, seenAt), away, at, width, p.side), far ? 1 : TUNING.pace);
    if (stance === 'rush') return 'rush';
    return far ? 'approach' : 'circle';
  },
};
