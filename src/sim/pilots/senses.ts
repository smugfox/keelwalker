import { STEP_SECONDS } from '../../data/sim';
import type { DifficultySpec, RayHit, Vec3 } from '../../types';
import { DEG, distance, vec } from '../math';
import type { Rng } from '../rng';
import { unitCenter, unitVelocity } from '../units';
import type { World } from '../world';

/** What a pilot or drone knows of its target. It sees it only when it looks, not in between. */
export interface Senses {
  readonly rng: Rng;
  /** Unit id it is watching, or -1. */
  target: number;
  /** Seconds until the next look. */
  nextLook: number;
  /** Where the target was at the last look, how it moved, and how long ago that was. */
  seenAt: Vec3;
  seenVelocity: Vec3;
  seenAge: number;
  inSight: boolean;
  /** Seconds the target has been in sight without a break. */
  sightTime: number;
  /** Off by this much until the next look. */
  errorYaw: number;
  errorPitch: number;
}

export const createSenses = (rng: Rng): Senses => ({
  rng,
  target: -1,
  nextLook: 0,
  seenAt: vec(),
  seenVelocity: vec(),
  seenAge: 0,
  inSight: false,
  sightTime: 0,
  errorYaw: 0,
  errorPitch: 0,
});

const along = vec();
const hit: RayHit = { distance: 0, point: vec(), normal: vec(), owner: -1, part: null };

/** A new target has to be found first. */
export const watch = (s: Senses, target: number): void => {
  if (s.target === target) return;
  s.target = target;
  s.nextLook = s.sightTime = 0;
  s.inSight = false;
};

/** Looks at the target when it's time to. Returns true if it did. `eye` is only read then. */
export const look = (w: World, s: Senses, self: number, eye: Readonly<Vec3>, skill: DifficultySpec, jitter: number): boolean => {
  s.nextLook -= STEP_SECONDS;
  s.seenAge += STEP_SECONDS;
  const looks = s.nextLook <= 0;
  if (looks) glance(w, s, self, eye, skill, jitter);
  s.sightTime = s.inSight ? s.sightTime + STEP_SECONDS : 0;
  return looks;
};

const glance = (w: World, s: Senses, self: number, eye: Readonly<Vec3>, skill: DifficultySpec, jitter: number): void => {
  const { rng } = s;
  s.nextLook = skill.reactionSeconds * (1 + rng.range(-jitter, jitter));
  s.seenAge = 0;
  unitCenter(w, s.target, s.seenAt);
  unitVelocity(w, s.target, s.seenVelocity);
  // The sum of two rolls, so small errors are the most likely.
  s.errorYaw = (rng.next() + rng.next() - 1) * skill.aimErrorDeg * DEG;
  s.errorPitch = (rng.next() + rng.next() - 1) * skill.aimErrorDeg * DEG;

  const far = distance(s.seenAt, eye);
  along.x = (s.seenAt.x - eye.x) / far;
  along.y = (s.seenAt.y - eye.y) / far;
  along.z = (s.seenAt.z - eye.z) / far;
  // Someone else in the way counts too, so nobody shoots through a friend.
  s.inSight = !w.physics.castRay(eye, along, far, self, hit) || hit.owner === s.target;
};
