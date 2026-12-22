import { LAYOUTS } from '../data/layout';
import type { MechState, PartId, Pose, Vec3 } from '../types';

/** Unit vector for a heading and pitch. Positive pitch is up. */
export const direction = (yaw: number, pitch: number, out: Vec3): void => {
  const flat = Math.cos(pitch);
  out.x = -Math.sin(yaw) * flat;
  out.y = Math.sin(pitch);
  out.z = -Math.cos(yaw) * flat;
};

/** Heading from one point to another, over the ground. */
export const headingTo = (from: Readonly<Vec3>, to: Readonly<Vec3>): number =>
  Math.atan2(from.x - to.x, from.z - to.z);

export const pitchTo = (from: Readonly<Vec3>, to: Readonly<Vec3>): number =>
  Math.atan2(to.y - from.y, Math.hypot(to.x - from.x, to.z - from.z));

/** Turns a unit vector `angle` away from where it points. `roll` picks the way: 0 is right, a quarter turn is up. */
export const tilt = (d: Vec3, angle: number, roll: number): void => {
  const flat = Math.hypot(d.x, d.z);
  const rx = flat > 1e-6 ? -d.z / flat : 1;
  const rz = flat > 1e-6 ? d.x / flat : 0;
  const side = Math.sin(angle) * Math.cos(roll);
  const rise = Math.sin(angle) * Math.sin(roll);
  const ahead = Math.cos(angle);
  // Up is right x forward. Right is level, so it has no y.
  const ux = -rz * d.y;
  const uy = rz * d.x - rx * d.z;
  const uz = rx * d.y;
  d.x = d.x * ahead + rx * side + ux * rise;
  d.y = d.y * ahead + uy * rise;
  d.z = d.z * ahead + rz * side + uz * rise;
};

export const aimDirection = (pose: Pose, out: Vec3): void =>
  direction(pose.legYaw + pose.torsoYaw, pose.aimPitch, out);

/** World position of a point given in the frame of something that stands at `origin` and faces `yaw`. */
export const turned = (origin: Readonly<Vec3>, yaw: number, local: Readonly<Vec3>, out: Vec3): void => {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  out.x = origin.x + local.x * cos + local.z * sin;
  out.y = origin.y + local.y;
  out.z = origin.z - local.x * sin + local.z * cos;
};

const place = (pose: Pose, yaw: number, lift: number, local: Readonly<Vec3>, out: Vec3): void => {
  turned(pose.position, yaw, local, out);
  out.y = pose.position.y + lift + local.y;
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
