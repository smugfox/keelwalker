import { SHOTS } from '../data/combat';
import { LAYOUTS } from '../data/layout';
import { PILOT } from '../data/rules';
import { STEP_SECONDS } from '../data/sim';
import type { MechCommands, MechState, MountId, RayHit, Vec3 } from '../types';
import { aimDirection, torsoPoint } from './frames';
import { DEG, approach, clamp, copyVec, vec } from './math';
import type { World } from './world';

const eye = vec();
const aim = vec();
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

/** Needs the physics world to be up to date with the pose. */
export const updateAimPoint = (w: World, m: MechState): void => {
  torsoPoint(m, LAYOUTS[m.chassis].eye, eye);
  aimDirection(m.pose, aim);
  if (w.physics.castRay(eye, aim, SHOTS.aimDistance, m.id, hit)) {
    copyVec(hit.point, m.aimPoint);
    return;
  }
  m.aimPoint.x = eye.x + aim.x * SHOTS.aimDistance;
  m.aimPoint.y = eye.y + aim.y * SHOTS.aimDistance;
  m.aimPoint.z = eye.z + aim.z * SHOTS.aimDistance;
};

/** Where a shot from this mount starts, and its unit direction. */
export const shotLine = (m: MechState, mount: MountId, from: Vec3, along: Vec3): void => {
  torsoPoint(m, LAYOUTS[m.chassis].muzzles[mount], from);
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
