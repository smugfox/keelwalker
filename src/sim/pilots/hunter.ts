import { COVER, HUNTER as TUNING } from '../../data/pilots';
import { STEP_SECONDS } from '../../data/sim';
import type { MechState } from '../../types';
import { headingTo } from '../frames';
import { countDown, flatDistance } from '../math';
import type { Pilot } from './pilot';
import { canFire } from './gunnery';
import { orbit } from './steering';
import { type Role, goAlong, nearestFoe, useCover } from './tactics';

/** Time to step out: a gun is about to be ready, or a lock is on its way. */
const wantsShot = (m: MechState, p: Pilot): boolean => {
  if (p.hot || p.rhythm.rest > TUNING.peekSeconds) return false;
  for (let i = 0; i < m.weapons.length; i++) {
    const weapon = m.weapons[i];
    if (weapon && canFire(m, weapon) && weapon.cooldown < TUNING.peekSeconds) return true;
  }
  return false;
};

/** From some boxes there is no shot, with a wall or a hill behind them. It doesn't wait there for ever. */
const noteBlind = (p: Pilot, step: boolean): void => {
  p.open = countDown(p.open, STEP_SECONDS);
  if (p.senses.inSight || p.cover < 0) p.blind = 0;
  else if (step) p.blind += STEP_SECONDS;
  if (p.blind < COVER.blindSeconds) return;
  p.blind = 0;
  p.open = COVER.openSeconds;
};

/** Keeps its distance. Reloads behind cover and steps out to shoot. In the open it walks sideways instead. */
export const hunter: Role = {
  rhythm: () => TUNING,
  target: nearestFoe,
  openFire: () => TUNING.openFire,
  walk(w, m, p, stance, spec, looked, course) {
    const { seenAt } = p.senses;
    const { bandNear, bandFar, radius, width, rushRadius } = TUNING;
    const cautious = stance === 'cautious';
    // Rattled, it stays put and shoots only at what comes into view.
    const step = !cautious && wantsShot(m, p);
    noteBlind(p, step);
    if (stance !== 'rush' && p.open === 0 && useCover(w, m, p, spec, bandNear, bandFar, looked, step, cautious ? 1 : TUNING.rushPace, course)) {
      return step ? 'peek' : 'cover';
    }
    const away = flatDistance(seenAt, m.pose.position);
    const at = stance === 'rush' ? rushRadius : radius;
    const far = away > at + width;
    const heading = orbit(headingTo(m.pose.position, seenAt), away, at, width, p.side);
    // Out of sight it walks closer, whatever the distance.
    goAlong(course, p.senses.inSight ? heading : headingTo(m.pose.position, seenAt), far || stance === 'rush' ? TUNING.rushPace : TUNING.pace);
    if (stance === 'rush') return 'rush';
    return far || !p.senses.inSight ? 'approach' : 'strafe';
  },
};
