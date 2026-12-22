import { SLOW_GUNNER as TUNING } from '../../data/combat';
import { LAYOUTS } from '../../data/layout';
import { MAX_SLOPE_DEG, STEP_SECONDS } from '../../data/sim';
import { WEAPONS } from '../../data/weapons';
import type { MechCommands, MechState, RayHit } from '../../types';
import { direction, headingTo, torsoPoint } from '../frames';
import { DEG, copyVec, flatDistance, vec, wrapAngle } from '../math';
import type { World } from '../world';
import { type Aim, aimFor, linedUp, mainWeapon, staysHot, swingTo } from './gunnery';
import { type Pilot, release, setMode } from './pilot';
import { look, watch } from './senses';
import { drive } from './steering';
import { nearestFoe } from './tactics';

const eye = vec();
const along = vec();
const aim: Aim = { yaw: 0, pitch: 0, range: 0 };
const hit: RayHit = { distance: 0, point: vec(), normal: vec(), owner: -1, part: null };

/** The slow enemy of the test range. It only fills in commands: every limit is the sim's, as for the player. */
export const flySlowGunner = (w: World, m: MechState, p: Pilot): MechCommands => {
  const c = p.commands;
  release(c);
  m.target = nearestFoe(w, m);
  watch(p.senses, m.target);
  if (m.target < 0) {
    c.stop = true;
    setMode(w, m, p, 'idle');
    return c;
  }

  p.avoidTime = Math.max(0, p.avoidTime - STEP_SECONDS);
  torsoPoint(m, LAYOUTS[m.chassis].eye, eye);
  if (look(w, p.senses, m.id, eye, TUNING, TUNING.reactionJitter)) lookForWalls(w, m, p);

  p.hot = staysHot(m, p.hot, TUNING);
  c.flush = m.heat > TUNING.flushHeat;
  chooseMove(m, p);
  setMode(w, m, p, p.hot || m.shutdown ? 'cool' : p.move);
  const pace = TUNING.throttle * (p.move === 'backOff' ? -1 : 1);
  drive(m, c, w.config.chassis[m.chassis], heading(m, p), pace, TUNING);
  aimAndFire(m, p);
  return c;
};

/**
 * Walks along the face of anything it can't walk over. It swaps sides only when it already points the way
 * it wants to go and that way is blocked, not while it's still turning.
 */
const lookForWalls = (w: World, m: MechState, p: Pilot): void => {
  if (p.move === 'backOff') return;
  copyVec(m.pose.position, eye);
  eye.y += LAYOUTS[m.chassis].hipHeight;
  direction(m.pose.legYaw, 0, along);
  if (!w.physics.castRay(eye, along, TUNING.lookAhead, m.id, hit)) return;
  if (hit.owner < 0 && hit.normal.y > Math.cos(MAX_SLOPE_DEG * DEG)) return;
  const committed = p.move === 'strafe' || p.avoidTime > 0;
  const error = wrapAngle(heading(m, p) - m.pose.legYaw);
  if (committed && Math.abs(error) < TUNING.steerDeg * DEG) p.side = p.side === 1 ? -1 : 1;
  p.avoidTime = TUNING.avoidSeconds;
  p.avoidHeading = Math.atan2(hit.normal.x, hit.normal.z) + (p.side * Math.PI) / 2;
};

const chooseMove = (m: MechState, p: Pilot): void => {
  const range = flatDistance(p.senses.seenAt, m.pose.position);
  const { bandNear, bandFar, bandMargin } = TUNING;
  const far = bandFar - (p.move === 'approach' ? bandMargin : 0);
  const near = bandNear + (p.move === 'backOff' ? bandMargin : 0);
  p.move = !p.senses.inSight || range > far ? 'approach' : range < near ? 'backOff' : 'strafe';
};

/** Where it wants its legs to point. */
const heading = (m: MechState, p: Pilot): number => {
  if (p.move === 'approach' && p.avoidTime > 0) return p.avoidHeading;
  const offset = p.move === 'strafe' ? p.side * TUNING.strafeDeg * DEG : 0;
  return headingTo(m.pose.position, p.senses.seenAt) + offset;
};

const aimAndFire = (m: MechState, p: Pilot): void => {
  const { commands: c, senses } = p;
  const weapon = mainWeapon(m);
  aimFor(m, senses, weapon, aim);
  swingTo(m, c, aim);
  if (!weapon || p.hot || !linedUp(m, aim, TUNING.aimToleranceDeg)) return;
  if (aim.range > Math.min(WEAPONS[weapon.id].range, TUNING.openFire)) return;
  if (senses.inSight && senses.sightTime >= TUNING.reactionSeconds) c.fire[weapon.group] = true;
};
