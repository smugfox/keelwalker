import { SLOW_GUNNER as TUNING } from '../data/combat';
import { LAYOUTS } from '../data/layout';
import { MAX_SLOPE_DEG, STEP_SECONDS } from '../data/sim';
import { WEAPONS } from '../data/weapons';
import type { MechCommands, MechState, RayHit, Vec3, WeaponState } from '../types';
import { createCommands } from './commands';
import { direction, partCenter, torsoPoint } from './frames';
import { DEG, clamp, copyVec, vec, wrapAngle } from './math';
import type { Rng } from './rng';
import { weaponWorks } from './weapons';
import type { World } from './world';

const dt = STEP_SECONDS;

/** The `value` of a pilotState event is an index into this list. */
export const PILOT_STATES = ['idle', 'approach', 'strafe', 'backOff', 'cool'] as const;
export type PilotMode = (typeof PILOT_STATES)[number];
type Move = 'approach' | 'strafe' | 'backOff';

/** What an enemy pilot knows and wants. It sees the target only when it looks, not in between. */
export interface Pilot {
  readonly commands: MechCommands;
  readonly rng: Rng;
  mode: PilotMode;
  move: Move;
  hot: boolean;
  /** Seconds until the next look. */
  nextLook: number;
  /** Where the target was at the last look, how it moved, and how long ago that was. */
  seenAt: Vec3;
  seenVelocity: Vec3;
  seenAge: number;
  inSight: boolean;
  /** Seconds the target has been in sight without a break. */
  sightTime: number;
  errorYaw: number;
  errorPitch: number;
  /** Which way it walks around the target and around walls. */
  side: 1 | -1;
  avoidTime: number;
  /** World heading along the wall it is avoiding. */
  avoidHeading: number;
}

export const createPilot = (rng: Rng): Pilot => ({
  commands: createCommands(),
  rng,
  mode: 'idle',
  move: 'approach',
  hot: false,
  nextLook: 0,
  seenAt: vec(),
  seenVelocity: vec(),
  seenAge: 0,
  inSight: false,
  sightTime: 0,
  errorYaw: 0,
  errorPitch: 0,
  side: rng.next() < 0.5 ? -1 : 1,
  avoidTime: 0,
  avoidHeading: 0,
});

const eye = vec();
const muzzle = vec();
const point = vec();
const along = vec();
const hit: RayHit = { distance: 0, point: vec(), normal: vec(), owner: -1, part: null };

const headingTo = (from: Readonly<Vec3>, to: Readonly<Vec3>): number => Math.atan2(from.x - to.x, from.z - to.z);

/** A slow enemy that shoots back. It only fills in commands: every limit is the sim's, as for the player. */
export const flySlowGunner = (w: World, m: MechState, p: Pilot): MechCommands => {
  const c = p.commands;
  c.throttle = c.turn = c.aimYaw = c.aimPitch = 0;
  c.stop = c.flush = false;
  c.fire[0] = c.fire[1] = c.fire[2] = false;

  const target = nearestFoe(w, m);
  if (target?.id !== m.target) {
    m.target = target?.id ?? -1;
    p.nextLook = p.sightTime = 0;
    p.inSight = false;
  }
  if (!target) {
    c.stop = true;
    setMode(w, m, p, 'idle');
    return c;
  }

  p.nextLook -= dt;
  p.seenAge += dt;
  p.avoidTime = Math.max(0, p.avoidTime - dt);
  if (p.nextLook <= 0) look(w, m, p, target);
  p.sightTime = p.inSight ? p.sightTime + dt : 0;

  if (m.heat >= TUNING.holdFireHeat) p.hot = true;
  else if (m.heat <= TUNING.resumeHeat) p.hot = false;
  c.flush = m.heat > TUNING.flushHeat;

  chooseMove(m, p);
  setMode(w, m, p, p.hot || m.shutdown ? 'cool' : p.move);
  steer(w, m, p);
  aimAndFire(m, p);
  return c;
};

const nearestFoe = (w: World, m: MechState): MechState | undefined => {
  let best: MechState | undefined;
  let bestDistance = Infinity;
  for (let i = 0; i < w.state.mechs.length; i++) {
    const other = w.state.mechs[i];
    if (!other?.alive || other.team === m.team) continue;
    const a = other.pose.position;
    const b = m.pose.position;
    const distance = (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
    if (distance < bestDistance) {
      best = other;
      bestDistance = distance;
    }
  }
  return best;
};

const setMode = (w: World, m: MechState, p: Pilot, mode: PilotMode): void => {
  if (p.mode === mode) return;
  p.mode = mode;
  const e = w.events.push('pilotState', w.state.tick, m.id);
  e.other = m.target;
  copyVec(m.pose.position, e.position);
  e.value = PILOT_STATES.indexOf(mode);
};

const look = (w: World, m: MechState, p: Pilot, target: MechState): void => {
  const { rng } = p;
  p.nextLook = TUNING.reactionSeconds * (1 + rng.range(-TUNING.reactionJitter, TUNING.reactionJitter));
  p.seenAge = 0;
  partCenter(target, 'hull', p.seenAt);
  direction(target.pose.legYaw, 0, p.seenVelocity);
  p.seenVelocity.x *= target.speed;
  p.seenVelocity.z *= target.speed;
  // The sum of two rolls, so small errors are the most likely.
  p.errorYaw = (rng.next() + rng.next() - 1) * TUNING.aimErrorDeg * DEG;
  p.errorPitch = (rng.next() + rng.next() - 1) * TUNING.aimErrorDeg * DEG;

  torsoPoint(m, LAYOUTS[m.chassis].eye, eye);
  along.x = p.seenAt.x - eye.x;
  along.y = p.seenAt.y - eye.y;
  along.z = p.seenAt.z - eye.z;
  const distance = Math.hypot(along.x, along.y, along.z);
  along.x /= distance;
  along.y /= distance;
  along.z /= distance;
  p.inSight = !w.physics.castRay(eye, along, distance, m.id, hit) || hit.owner === target.id;

  lookForWalls(w, m, p);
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
  if (committed && Math.abs(headingError(m, p)) < TUNING.steerDeg * DEG) p.side = p.side === 1 ? -1 : 1;
  p.avoidTime = TUNING.avoidSeconds;
  p.avoidHeading = Math.atan2(hit.normal.x, hit.normal.z) + (p.side * Math.PI) / 2;
};

const chooseMove = (m: MechState, p: Pilot): void => {
  const range = Math.hypot(p.seenAt.x - m.pose.position.x, p.seenAt.z - m.pose.position.z);
  const { bandNear, bandFar, bandMargin } = TUNING;
  const far = bandFar - (p.move === 'approach' ? bandMargin : 0);
  const near = bandNear + (p.move === 'backOff' ? bandMargin : 0);
  p.move = !p.inSight || range > far ? 'approach' : range < near ? 'backOff' : 'strafe';
};

/** How far the legs still have to turn to go where it wants. */
const headingError = (m: MechState, p: Pilot): number => {
  if (p.move === 'approach' && p.avoidTime > 0) return wrapAngle(p.avoidHeading - m.pose.legYaw);
  const offset = p.move === 'strafe' ? p.side * TUNING.strafeDeg * DEG : 0;
  return wrapAngle(headingTo(m.pose.position, p.seenAt) + offset - m.pose.legYaw);
};

const steer = (w: World, m: MechState, p: Pilot): void => {
  const c = p.commands;
  const error = headingError(m, p);
  c.turn = clamp(-error / (TUNING.steerDeg * DEG), -1, 1);
  const way = p.move === 'backOff' ? -1 : 1;
  const wanted = way * TUNING.throttle * clamp(Math.cos(error), TUNING.turningThrottle, 1);
  const rate = w.config.chassis[m.chassis].throttleRate * dt;
  c.throttle = clamp((wanted - m.throttle) / rate, -1, 1);
};

/** The first weapon that can still fire. It aims for this one. */
const mainWeapon = (m: MechState): WeaponState | undefined => {
  for (let i = 0; i < m.weapons.length; i++) {
    const weapon = m.weapons[i];
    if (weapon && weapon.ammo !== 0 && weaponWorks(m, weapon)) return weapon;
  }
  return undefined;
};

const aimAndFire = (m: MechState, p: Pilot): void => {
  const c = p.commands;
  const weapon = mainWeapon(m);
  const layout = LAYOUTS[m.chassis];
  torsoPoint(m, layout.eye, eye);
  torsoPoint(m, layout.muzzles[weapon?.mount ?? 'shoulder'], muzzle);

  const spec = weapon ? WEAPONS[weapon.id] : undefined;
  const speed = spec && 'speed' in spec ? spec.speed : Infinity;
  let time = p.seenAge;
  for (let i = 0; i < 3; i++) {
    point.x = p.seenAt.x + p.seenVelocity.x * time;
    point.y = p.seenAt.y;
    point.z = p.seenAt.z + p.seenVelocity.z * time;
    time = p.seenAge + Math.hypot(point.x - muzzle.x, point.y - muzzle.y, point.z - muzzle.z) / speed;
  }
  const range = Math.hypot(point.x - muzzle.x, point.y - muzzle.y, point.z - muzzle.z);

  // The guns converge where the aim ray lands. When that is behind the lead point, the shot is still off to
  // the muzzle's side as it gets there, so aim that much the other way.
  const reach = Math.hypot(m.aimPoint.x - eye.x, m.aimPoint.y - eye.y, m.aimPoint.z - eye.z);
  const unconverged = Math.max(0, 1 - range / reach);
  point.x -= (muzzle.x - eye.x) * unconverged;
  point.y -= (muzzle.y - eye.y) * unconverged;
  point.z -= (muzzle.z - eye.z) * unconverged;

  const yaw = headingTo(eye, point) + p.errorYaw;
  const pitch = Math.atan2(point.y - eye.y, Math.hypot(point.x - eye.x, point.z - eye.z)) + p.errorPitch;
  const wantedYaw = wrapAngle(yaw - m.pose.legYaw);
  c.aimYaw = wantedYaw - m.aimTargetYaw;
  c.aimPitch = pitch - m.aimTargetPitch;

  const tolerance = TUNING.aimToleranceDeg * DEG;
  const lined = Math.abs(wantedYaw - m.pose.torsoYaw) < tolerance && Math.abs(pitch - m.pose.aimPitch) < tolerance;
  if (!weapon || !spec || !lined || p.hot || range > Math.min(spec.range, TUNING.openFire)) return;
  if (p.inSight && p.sightTime >= TUNING.reactionSeconds) c.fire[weapon.group] = true;
};
