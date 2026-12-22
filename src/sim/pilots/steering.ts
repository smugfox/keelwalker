import { STEERING } from '../../data/pilots';
import { MAX_SLOPE_DEG, STEP_SECONDS } from '../../data/sim';
import type { ChassisSpec, MechCommands, MechState, RayHit, Vec3 } from '../../types';
import { direction } from '../frames';
import { DEG, clamp, vec, wrapAngle } from '../math';
import type { World } from '../world';

const from = vec();
const along = vec();
const hit: RayHit = { distance: 0, point: vec(), normal: vec(), owner: -1, part: null };
const WALKABLE = Math.cos(MAX_SLOPE_DEG * DEG);

/** Turns the legs to a heading and walks. `pace` is the throttle it wants, negative to walk backward along it. */
export const drive = (
  m: MechState, c: MechCommands, spec: ChassisSpec, heading: number, pace: number,
  steering: { readonly steerDeg: number; readonly turningThrottle: number },
): void => {
  const error = wrapAngle(heading - m.pose.legYaw);
  c.turn = clamp(-error / (steering.steerDeg * DEG), -1, 1);
  const wanted = pace * clamp(Math.cos(error), steering.turningThrottle, 1);
  c.throttle = clamp((wanted - m.throttle) / (spec.throttleRate * STEP_SECONDS), -1, 1);
};

/** Another mech is in the lane along `along`. Rays from hip height can pass between its legs. */
const mechInWay = (w: World, self: number, eye: Readonly<Vec3>, reach: number, radius: number): boolean => {
  const { mechs } = w.state;
  for (let i = 0; i < mechs.length; i++) {
    const other = mechs[i];
    if (!other?.alive || other.id === self) continue;
    const x = other.pose.position.x - eye.x;
    const z = other.pose.position.z - eye.z;
    const sizes = radius + w.config.chassis[other.chassis].radius;
    const ahead = x * along.x + z * along.z;
    if (ahead <= 0 || ahead > Math.min(reach, STEERING.mechAhead) + sizes) continue;
    if (Math.abs(x * along.z - z * along.x) < sizes) return true;
  }
  return false;
};

/** Something it can't walk over is within `reach` that way, in a lane twice `radius` wide. */
const blocked = (w: World, self: number, eye: Readonly<Vec3>, heading: number, reach: number, radius: number): boolean => {
  direction(heading, 0, along);
  if (mechInWay(w, self, eye, reach, radius)) return true;
  for (let side = -1; side <= 1; side += 2) {
    from.x = eye.x - along.z * radius * side;
    from.y = eye.y;
    from.z = eye.z + along.x * radius * side;
    if (w.physics.castRay(from, along, reach, self, hit) && (hit.owner >= 0 || hit.normal.y < WALKABLE)) return true;
  }
  return false;
};

/** Which way it is going around what's in front of it. */
export interface Route {
  detour: number;
  detourSide: 1 | -1;
  /** Looks left for which it keeps the detour, clear or not. */
  detourLooks: number;
}

/**
 * Finds how far to turn off `heading` to get past walls, wrecks and others. It tries wider and wider, first on
 * the side it went last time, so it doesn't turn back and forth in front of a long wall.
 */
export const findWay = (w: World, self: number, eye: Readonly<Vec3>, heading: number, radius: number, reach: number, r: Route): void => {
  if (!blocked(w, self, eye, heading, reach, radius)) {
    r.detourLooks--;
    if (r.detour !== 0 && r.detourLooks >= 0 && !blocked(w, self, eye, heading + r.detour, reach, radius)) return;
    r.detour = 0;
    return;
  }
  r.detourLooks = STEERING.detourLooks;
  for (let i = 1; i <= STEERING.tries; i++) {
    const off = i * STEERING.tryDeg * DEG;
    for (let n = 0; n < 2; n++) {
      const side = n === 0 ? r.detourSide : r.detourSide === 1 ? -1 : 1;
      if (blocked(w, self, eye, heading + side * off, reach, radius)) continue;
      r.detour = side * off;
      r.detourSide = side;
      return;
    }
  }
  r.detour = r.detourSide * Math.PI;
};

/**
 * Heading that goes around a point at `radius`, given the bearing to it and how far it is. It turns in when
 * too far out and out when too near. `width` is how far off is all the way.
 */
export const orbit = (toCenter: number, away: number, radius: number, width: number, side: 1 | -1, outDeg: number = STEERING.orbitOutDeg): number => {
  const off = clamp((away - radius) / width, -1, 1);
  return toCenter + side * (90 - (off > 0 ? STEERING.orbitInDeg : outDeg) * off) * DEG;
};
