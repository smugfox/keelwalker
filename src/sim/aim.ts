import { LOCK, SHOTS } from '../data/combat';
import { LAYOUTS } from '../data/layout';
import { PILOT } from '../data/rules';
import { STEP_SECONDS } from '../data/sim';
import type { MechCommands, MechState, MountId, RayHit, Vec3 } from '../types';
import { aimDirection, torsoPoint } from './frames';
import { DEG, approach, clamp, vec } from './math';
import { isAlive, nextFoe, unitCenter } from './units';
import { type World, memoryOf } from './world';

const foe = vec();

const eye = vec();
const aim = vec();
const middle = vec();
const outward = vec();
const hit: RayHit = { distance: 0, point: vec(), normal: vec(), owner: -1, part: null };

/** Moves the wanted aim, then the torso and guns toward it. */
export const turnTorso = (w: World, m: MechState, c: MechCommands): void => {
  const pose = m.pose;
  if (m.shutdown) {
    // Nothing moves, and nothing is left over to swing round on restart.
    m.aimTargetYaw = pose.torsoYaw;
    m.aimTargetPitch = pose.aimPitch;
    return;
  }
  const spec = w.config.chassis[m.chassis];
  const twist = PILOT.twistLimitDeg * DEG;
  m.aimTargetYaw = clamp(m.aimTargetYaw + c.aimYaw, -twist, twist);
  m.aimTargetPitch = clamp(m.aimTargetPitch + c.aimPitch, -PILOT.pitchDownDeg * DEG, PILOT.pitchUpDeg * DEG);
  pose.torsoYaw = approach(pose.torsoYaw, m.aimTargetYaw, spec.torsoTwistDeg * DEG * STEP_SECONDS);
  pose.aimPitch = approach(pose.aimPitch, m.aimTargetPitch, spec.aimPitchDeg * DEG * STEP_SECONDS);
};

/** Vector from the eye to the middle of a unit, in `foe`. Returns the cosine of its angle off the aim. */
const offAim = (w: World, id: number): number => {
  unitCenter(w, id, foe);
  foe.x -= eye.x;
  foe.y -= eye.y;
  foe.z -= eye.z;
  return (foe.x * aim.x + foe.y * aim.y + foe.z * aim.z) / Math.max(1e-6, Math.hypot(foe.x, foe.y, foe.z));
};

const locking = (m: MechState): boolean => {
  for (let i = 0; i < m.weapons.length; i++) if ((m.weapons[i]?.lock ?? 0) > 0) return true;
  return false;
};

/** For a human pilot: the mech or drone nearest the crosshair, kept until it's well off screen. */
const pickTarget = (w: World, m: MechState): void => {
  let best = Math.cos(SHOTS.targetPickDeg * DEG);
  if (locking(m) && isAlive(w, m.target)) {
    // Someone else has to be clearly nearer to break into a lock.
    const held = Math.acos(clamp(offAim(w, m.target), -1, 1)) - LOCK.holdDeg * DEG;
    if (held < SHOTS.targetPickDeg * DEG) best = Math.cos(Math.max(0, held));
  }
  let picked = -1;
  for (let id = nextFoe(w, m.team, -1); id >= 0; id = nextFoe(w, m.team, id)) {
    const close = offAim(w, id);
    if (close > best) {
      best = close;
      picked = id;
    }
  }
  if (picked >= 0) m.target = picked;
  else if (!isAlive(w, m.target) || offAim(w, m.target) < Math.cos(SHOTS.targetKeepDeg * DEG)) m.target = -1;
};

/**
 * Needs the physics world to be up to date with the pose. The guns converge on whatever the aim ray
 * hits, but no farther than the target when aiming near it. Otherwise a shot that leads a moving
 * target would converge far behind it, and pass beside it by the width of the arm.
 */
export const updateAimPoint = (w: World, m: MechState): void => {
  torsoPoint(m, LAYOUTS[m.chassis].eye, eye);
  aimDirection(m.pose, aim);
  if (m.pilot === 'commands') pickTarget(w, m);
  let reach: number = SHOTS.aimDistance;
  const solid = w.physics.castRay(eye, aim, reach, m.id, hit);
  if (solid) reach = hit.distance;
  const surface = reach;
  if (isAlive(w, m.target) && offAim(w, m.target) > Math.cos(SHOTS.convergeDeg * DEG)) {
    reach = Math.min(reach, Math.max(SHOTS.minConverge, foe.x * aim.x + foe.y * aim.y + foe.z * aim.z));
  }
  memoryOf(w, m).aimSolid = solid && reach === surface;
  // A mech's near side is closer than its middle, so a direct hit still ends at the surface.
  m.aimPoint.x = eye.x + aim.x * reach;
  m.aimPoint.y = eye.y + aim.y * reach;
  m.aimPoint.z = eye.z + aim.z * reach;
};

/**
 * Muzzles reach past the capsule that keeps a mech out of walls. One that is inside something is
 * moved back toward the middle of the mech until it's clear.
 */
const pullOut = (w: World, m: MechState, muzzle: Vec3): void => {
  const { x, z } = m.pose.position;
  const reach = Math.hypot(muzzle.x - x, muzzle.z - z);
  if (reach < 1e-6) return;
  middle.x = x;
  middle.y = muzzle.y;
  middle.z = z;
  outward.x = (muzzle.x - x) / reach;
  outward.z = (muzzle.z - z) / reach;
  if (!w.physics.castRay(middle, outward, reach, m.id, hit)) return;
  const clear = Math.max(0, hit.distance - SHOTS.muzzleClearance);
  muzzle.x = x + outward.x * clear;
  muzzle.z = z + outward.z * clear;
};

/** Where a shot from this mount starts, and its unit direction. */
export const shotLine = (w: World, m: MechState, mount: MountId, from: Vec3, along: Vec3): void => {
  torsoPoint(m, LAYOUTS[m.chassis].muzzles[mount], from);
  pullOut(w, m, from);
  aimDirection(m.pose, along);
  const x = m.aimPoint.x - from.x;
  const y = m.aimPoint.y - from.y;
  const z = m.aimPoint.z - from.z;
  if (x * along.x + y * along.y + z * along.z < SHOTS.minConverge) return;
  const length = Math.hypot(x, y, z);
  along.x = x / length;
  along.y = y / length;
  along.z = z / length;
};
