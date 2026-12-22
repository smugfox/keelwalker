import { LOB } from '../data/combat';
import { GRAVITY } from '../data/sim';
import type { MechState, RayHit, Vec3 } from '../types';
import { DEG, copyVec, vec } from './math';
import { type World, memoryOf } from './world';

const DOWN: Readonly<Vec3> = { x: 0, y: -1, z: 0 };
const spot = vec();
const hit: RayHit = { distance: 0, point: vec(), normal: vec(), owner: -1, part: null };

/**
 * Where the shell is meant to come down, in `spot`: the aim point if that's on something, or the ground below
 * it. Aim just over a wall at a target behind it, and the shell lands at the target's feet.
 */
const pickSpot = (w: World, m: MechState, from: Readonly<Vec3>, range: number): void => {
  copyVec(m.aimPoint, spot);
  const away = Math.hypot(spot.x - from.x, spot.z - from.z);
  const tooFar = away > range;
  if (tooFar) {
    spot.x = from.x + ((spot.x - from.x) * range) / away;
    spot.z = from.z + ((spot.z - from.z) * range) / away;
    // Pulled in, it may be under a hill.
    spot.y = Math.max(spot.y, from.y + LOB.groundSearch / 2);
  }
  if (!tooFar && memoryOf(w, m).aimSolid) return;
  spot.y = w.physics.castRay(spot, DOWN, LOB.groundSearch, m.id, hit) ? hit.point.y : m.pose.position.y;
};

/** Seconds a shell takes to come down `away` meters off, on level ground. */
export const lobTime = (away: number): number => Math.sqrt((2 * away * Math.tan(LOB.elevationDeg * DEG)) / GRAVITY);

/** Turns `along` into the launch direction, and returns the launch speed, `maxSpeed` at most. */
export const lob = (w: World, m: MechState, from: Readonly<Vec3>, range: number, maxSpeed: number, along: Vec3): number => {
  pickSpot(w, m, from, range);
  const x = Math.max(1e-3, Math.hypot(spot.x - from.x, spot.z - from.z));
  const y = spot.y - from.y;
  let tan = Math.tan(LOB.elevationDeg * DEG);
  // The speed at which this elevation comes down on the spot. None does if the spot is above the line.
  const above = x * tan - y;
  let speed = above > 0 ? Math.sqrt((GRAVITY * x * x * (1 + tan * tan)) / (2 * above)) : Infinity;
  if (speed > maxSpeed) {
    // Too far or too high for that. Full speed then, and the lower of the two elevations that get there.
    speed = maxSpeed;
    const v2 = speed * speed;
    const root = v2 * v2 - GRAVITY * (GRAVITY * x * x + 2 * y * v2);
    tan = root >= 0 ? (v2 - Math.sqrt(root)) / (GRAVITY * x) : 1;
  }
  const flat = 1 / Math.hypot(1, tan);
  along.x = ((spot.x - from.x) / x) * flat;
  along.y = tan * flat;
  along.z = ((spot.z - from.z) / x) * flat;
  return speed;
};
