import type { Vector3 } from 'three';
import type { ChassisLayout, MountId } from '../types';
import type { GreyMech } from './mechs/greyMech';

/** World position of a drawn muzzle. Arm barrels tip with the aim around the middle of the arm. */
export const muzzleWorld = (
  mech: Pick<GreyMech, 'torso' | 'shown'>,
  layout: ChassisLayout,
  mount: MountId,
  out: Vector3,
): Vector3 => {
  const muzzle = layout.muzzles[mount];
  if (mount === 'shoulder') out.set(muzzle.x, muzzle.y, muzzle.z);
  else {
    const { center } = layout.boxes[mount];
    const sin = Math.sin(mech.shown.aimPitch);
    const cos = Math.cos(mech.shown.aimPitch);
    const y = muzzle.y - center.y;
    const z = muzzle.z - center.z;
    out.set(muzzle.x, center.y + y * cos - z * sin, center.z + y * sin + z * cos);
  }
  return out.applyMatrix4(mech.torso.matrixWorld);
};
