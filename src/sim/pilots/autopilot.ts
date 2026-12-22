import { LAYOUTS } from '../../data/layout';
import { AUTOPILOT as TUNING, GUN_HABITS } from '../../data/pilots';
import { STEP_SECONDS } from '../../data/sim';
import { WEAPONS } from '../../data/weapons';
import { OBJECTIVE_ID, type MechCommands, type MechState, type Vec3 } from '../../types';
import { headingTo, torsoPoint } from '../frames';
import { flatDistance, vec } from '../math';
import { PARTS } from '../mech';
import { isAlive, nextFoe, unitCenter } from '../units';
import { weaponWorks } from '../weapons';
import type { World } from '../world';
import { type FireOrder, shoot, staysHot } from './gunnery';
import { type Pilot, type PilotMode, release, setMode } from './pilot';
import { look, watch } from './senses';
import { orbit } from './steering';
import { type Course, follow, goAlong, goTo, standFacing } from './tactics';

const eye = vec();
const spot = vec();
const goal = vec();
const course: Course = { heading: 0, pace: 0, reach: 0 };

const order: FireOrder = {
  hold: false,
  noFlares: false,
  reactionSeconds: TUNING.skill.reactionSeconds,
  openFire: TUNING.openFire,
  aimToleranceDeg: TUNING.aimToleranceDeg,
};

/** Plays the mission for the player, with the same commands a human has. */
export const flyAutopilot = (w: World, m: MechState, p: Pilot): MechCommands => {
  const c = p.commands;
  release(c);
  p.rethink -= STEP_SECONDS;
  if (p.rethink <= 0 || !isAlive(w, m.target)) {
    p.rethink = TUNING.rethinkSeconds;
    m.target = pickTarget(w, m, p);
  }
  watch(p.senses, m.target);
  const hasTarget = m.target >= 0;
  torsoPoint(m, LAYOUTS[m.chassis].eye, eye);
  let looked = false;
  if (hasTarget) looked = look(w, p.senses, m.id, eye, TUNING.skill, GUN_HABITS.reactionJitter);
  p.unseen = p.senses.inSight ? 0 : p.unseen + STEP_SECONDS;

  p.hot = staysHot(m, p.hot, TUNING);
  c.flush = m.heat > TUNING.flushHeat;

  setMode(w, m, p, walk(w, m, p, hasTarget));
  eye.x = m.pose.position.x;
  eye.y = m.pose.position.y + LAYOUTS[m.chassis].hipHeight;
  eye.z = m.pose.position.z;
  follow(w, m, c, p, w.config.chassis[m.chassis], eye, course, looked || !hasTarget);
  if (hasTarget) {
    order.hold = p.hot;
    shoot(m, c, p.senses, order);
  }
  return c;
};

/** The nearest, unless another is close to the pumphouse. */
const pickTarget = (w: World, m: MechState, p: Pilot): number => {
  let best = -1;
  let bestScore = Infinity;
  const guarded = unitCenter(w, OBJECTIVE_ID, goal);
  for (let id = nextFoe(w, m.team, -1); id >= 0; id = nextFoe(w, m.team, id)) {
    unitCenter(w, id, spot);
    let score = flatDistance(spot, m.pose.position);
    if (id === m.target) score += p.unseen > TUNING.lostSeconds ? TUNING.switchMargin : -TUNING.switchMargin;
    if (guarded && w.state.mechs[id]?.pilot === 'breaker' && flatDistance(spot, goal) < TUNING.threatRange) score -= TUNING.threatBonus;
    if (score >= bestScore) continue;
    best = id;
    bestScore = score;
  }
  return best;
};

/** Anything under `share` that the pad can put right. */
const needsPad = (m: MechState, share: number): boolean => {
  for (let i = 0; i < PARTS.length; i++) {
    const part = m.parts[PARTS[i] ?? 'hull'];
    if (part.frame > 0 && part.plating < part.maxPlating * share) return true;
  }
  for (let i = 0; i < m.weapons.length; i++) {
    const weapon = m.weapons[i];
    if (weapon && weapon.ammo !== null && weaponWorks(m, weapon) && weapon.ammo < (WEAPONS[weapon.id].ammo ?? 0) * share) return true;
  }
  return false;
};

const padSpot = vec();
/** Enemies come from the north. */
const FRONT: Readonly<Vec3> = { x: 0, y: 0, z: -1000 };
const post: Readonly<Vec3> = { x: TUNING.post.x, y: 0, z: TUNING.post.z };

const walk = (w: World, m: MechState, p: Pilot, hasTarget: boolean): PilotMode => {
  const pad = w.config.mission?.pad;
  const { hull } = m.parts;
  const bare = hull.plating / hull.maxPlating;
  if (bare < TUNING.repairBelow) p.repairing = true;
  if (bare > TUNING.repairedAt) p.repairing = false;
  if (pad && (p.repairing || (!hasTarget && needsPad(m, TUNING.tidyBelow)))) {
    padSpot.x = pad.x;
    padSpot.z = pad.z;
    goTo(course, m, padSpot, 1, hasTarget ? p.senses.seenAt : FRONT);
    return 'repair';
  }
  if (!hasTarget) {
    if (pad) goTo(course, m, post, TUNING.pace, FRONT);
    else standFacing(course, m, FRONT);
    return 'idle';
  }

  const { position } = m.pose;
  const { seenAt } = p.senses;
  const away = flatDistance(seenAt, position);
  if (p.unseen > TUNING.huntSeconds) {
    goAlong(course, headingTo(position, seenAt), 1);
    return 'approach';
  }
  const out = Math.hypot(position.x, position.z);
  if (pad && p.unseen === 0) {
    if (out > TUNING.leash) p.returning = true;
    if (out < TUNING.home) p.returning = false;
    if (p.returning) {
      goAlong(course, headingTo(position, post), TUNING.pace);
      return 'backOff';
    }
  }
  p.turnTime -= STEP_SECONDS;
  if (p.turnTime <= 0) {
    p.turnTime = TUNING.turnSeconds * p.senses.rng.range(2 / 3, 4 / 3);
    p.side = p.side === 1 ? -1 : 1;
  }
  goAlong(course, orbit(headingTo(position, seenAt), away, TUNING.radius, TUNING.width, p.side), TUNING.pace);
  return 'circle';
};
