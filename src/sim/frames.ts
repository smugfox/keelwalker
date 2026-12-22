import { LAYOUTS } from '../data/layout';
import type { MechState, PartId, Pose, Vec3 } from '../types';

/** Unit vector for a heading and pitch. Positive pitch is up. */
export const direction = (yaw: number, pitch: number, out: Vec3): void => {
  const flat = Math.cos(pitch);
  out.x = -Math.sin(yaw) * flat;
  out.y = Math.sin(pitch);
  out.z = -Math.cos(yaw) * flat;
};

export const aimDirection = (pose: Pose, out: Vec3): void =>
  direction(pose.legYaw + pose.torsoYaw, pose.aimPitch, out);

const place = (pose: Pose, yaw: number, lift: number, local: Readonly<Vec3>, out: Vec3): void => {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  out.x = pose.position.x + local.x * cos + local.z * sin;
  out.y = pose.position.y + lift + local.y;
  out.z = pose.position.z - local.x * sin + local.z * cos;
};

/** World position of a point given in the torso frame of ChassisLayout. */
export const torsoPoint = (m: MechState, local: Readonly<Vec3>, out: Vec3): void =>
  place(m.pose, m.pose.legYaw + m.pose.torsoYaw, LAYOUTS[m.chassis].torsoHeight, local, out);

const isLeg = (part: PartId): boolean => part === 'leftLeg' || part === 'rightLeg';

/** World center of a part's box. */
export const partCenter = (m: MechState, part: PartId, out: Vec3): void => {
  const { center } = LAYOUTS[m.chassis].boxes[part];
  if (isLeg(part)) place(m.pose, m.pose.legYaw, 0, center, out);
  else torsoPoint(m, center, out);
};

export const partYaw = (m: MechState, part: PartId): number =>
  isLeg(part) ? m.pose.legYaw : m.pose.legYaw + m.pose.torsoYaw;
