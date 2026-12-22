import { NERVE } from '../../data/enemies';
import { LAYOUTS } from '../../data/layout';
import { COVER, RETREAT, STEERING } from '../../data/pilots';
import { STEP_SECONDS } from '../../data/sim';
import { terrainHeight } from '../../data/terrain';
import type { ChassisSpec, MechCommands, MechState, StaticBox, Vec3 } from '../../types';
import { headingTo } from '../frames';
import { DEG, clamp, flatDistance, vec, wrapAngle } from '../math';
import { nextFoe, unitCenter } from '../units';
import type { World } from '../world';
import type { Pilot, PilotMode } from './pilot';
import type { RhythmSpec } from './rhythm';
import { drive, findWay } from './steering';

const spot = vec();

/** Unit id of the nearest foe over the ground, or -1. */
export const nearestFoe = (w: World, m: MechState): number => {
  let best = -1;
  let bestDistance = Infinity;
  for (let id = nextFoe(w, m.team, -1); id >= 0; id = nextFoe(w, m.team, id)) {
    unitCenter(w, id, spot);
    const away = flatDistance(spot, m.pose.position);
    if (away < bestDistance) {
      best = id;
      bestDistance = away;
    }
  }
  return best;
};

export type StanceId = 'rush' | 'fight' | 'cautious' | 'retreat';

/** Nerve decides how it fights. Once it runs, it stays away until it has cooled and is sure of itself again. */
export const stanceOf = (m: MechState, p: Pilot): StanceId => {
  if (m.nerve < NERVE.retreatBelow) p.retreating = true;
  else if (m.nerve >= NERVE.retreatBelow + RETREAT.nerveMargin && m.heat < RETREAT.heatBelow) p.retreating = false;
  if (p.retreating) return 'retreat';
  if (m.nerve >= NERVE.rushAt) return 'rush';
  return m.nerve < NERVE.cautiousBelow ? 'cautious' : 'fight';
};

/** Where the legs should take it. */
export interface Course {
  heading: number;
  /** Throttle, negative to walk backward along the heading. */
  pace: number;
  /** How far ahead the way matters. */
  reach: number;
}

export const goAlong = (course: Course, heading: number, pace: number): void => {
  course.heading = heading;
  course.pace = pace;
  course.reach = STEERING.lookAhead;
};

/** Stands and turns to face a point, so the guns aren't stuck at the end of their twist. */
export const standFacing = (course: Course, m: MechState, to: Readonly<Vec3>): void =>
  goAlong(course, headingTo(m.pose.position, to), 0);

/** Walks to a spot and stops there facing `watching`. Walks backward if it's close behind. */
export const goTo = (course: Course, m: MechState, to: Readonly<Vec3>, pace: number, watching: Readonly<Vec3>): void => {
  const away = flatDistance(to, m.pose.position);
  if (away < STEERING.arrive) {
    standFacing(course, m, watching);
    return;
  }
  const heading = headingTo(m.pose.position, to);
  const slowed = pace * clamp(away / STEERING.slowWithin, STEERING.slowest, 1);
  const behind = Math.abs(wrapAngle(heading - m.pose.legYaw)) > STEERING.backUpDeg * DEG;
  if (behind && away < STEERING.backUpWithin) goAlong(course, heading + Math.PI, -slowed);
  else goAlong(course, heading, slowed);
  course.reach = Math.min(course.reach, away);
};

/** Follows a course. It looks for a way past what is in front of it only when it looks around at all. */
export const follow = (
  w: World, m: MechState, c: MechCommands, p: Pilot, spec: ChassisSpec, eye: Readonly<Vec3>, course: Readonly<Course>, looked: boolean,
): void => {
  if (course.pace <= 0) p.detour = 0;
  else if (looked) findWay(w, m.id, eye, course.heading, spec.radius, course.reach, p);
  comeLoose(m, p, course);
  drive(m, c, spec, course.heading + p.detour, course.pace, STEERING);
};

/** Two mechs nose to nose, or one in a corner, would push for ever. */
const comeLoose = (m: MechState, p: Pilot, course: Readonly<Course>): void => {
  const pushing = course.pace > 0 && m.throttle > STEERING.slowest / 2 && Math.abs(m.speed) < STEERING.stuckSpeed && !m.shutdown;
  p.stuck = pushing ? p.stuck + STEP_SECONDS : 0;
  if (p.stuck < STEERING.stuckSeconds) return;
  p.stuck = 0;
  p.side = p.side === 1 ? -1 : 1;
  p.detourSide = p.detourSide === 1 ? -1 : 1;
  p.detour = p.detourSide * STEERING.stuckTurnDeg * DEG;
  p.detourLooks = STEERING.stuckLooks;
};

/** Half the width of a box, seen along a unit direction over the ground. */
const extent = (box: StaticBox, x: number, z: number): number => {
  const sin = Math.sin(box.yaw);
  const cos = Math.cos(box.yaw);
  return box.half.x * Math.abs(x * cos - z * sin) + box.half.z * Math.abs(x * sin + z * cos);
};

/** Where to stand behind a box so that it's in between, and where to step out to shoot past it. */
const placesAt = (box: StaticBox, threat: Readonly<Vec3>, radius: number, side: 1 | -1, hide: Vec3, peek: Vec3): void => {
  const away = Math.max(1e-6, flatDistance(box.center, threat));
  const x = (box.center.x - threat.x) / away;
  const z = (box.center.z - threat.z) / away;
  const back = extent(box, x, z) + radius + COVER.gap;
  hide.x = box.center.x + x * back;
  hide.z = box.center.z + z * back;
  const out = side * (extent(box, -z, x) + radius + COVER.peekGap);
  peek.x = hide.x - z * out;
  peek.z = hide.z + x * out;
};

/** The side of a box a mech is on, as seen from the threat. */
const sideOf = (box: StaticBox, threat: Readonly<Vec3>, at: Readonly<Vec3>): 1 | -1 => {
  const x = box.center.x - threat.x;
  const z = box.center.z - threat.z;
  return (at.x - box.center.x) * -z + (at.z - box.center.z) * x > 0 ? 1 : -1;
};

const peekAt = vec();

/**
 * Picks the nearest box to hide behind, between `near` and `far` from the threat, that no friend is using.
 * It keeps the one it has while that still does. Sets `p.cover`, and `p.side` to the side to peek from.
 */
export const pickCover = (w: World, m: MechState, p: Pilot, threat: Readonly<Vec3>, near: number, far: number, spec: ChassisSpec): void => {
  const { boxes } = w.config.scene;
  const { torsoHeight, boxes: parts } = LAYOUTS[m.chassis];
  const hullHeight = torsoHeight + parts.hull.center.y;
  let best = -1;
  let bestDistance: number = COVER.search;
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    if (!box || coverTaken(w, m, i)) continue;
    placesAt(box, threat, spec.radius, 1, spot, peekAt);
    const ground = terrainHeight(w.config.scene.terrain, spot.x, spot.z);
    if (box.center.y + box.half.y < ground + hullHeight + COVER.overHull) continue;
    const range = flatDistance(spot, threat);
    if (range < near || range > far || Math.hypot(spot.x, spot.z) > COVER.arena) continue;
    const away = flatDistance(spot, m.pose.position);
    if (i === p.cover && away < COVER.search) return;
    if (away < bestDistance) {
      best = i;
      bestDistance = away;
    }
  }
  p.cover = best;
  const box = boxes[best];
  if (box) p.side = sideOf(box, threat, m.pose.position);
};

const coverTaken = (w: World, m: MechState, index: number): boolean => {
  for (let i = 0; i < w.pilots.length; i++) {
    if (i !== m.id && w.pilots[i]?.cover === index && w.state.mechs[i]?.alive) return true;
  }
  return false;
};

/** The spots at the box it picked. False if it has none. */
export const coverPlaces = (w: World, p: Pilot, threat: Readonly<Vec3>, radius: number, hide: Vec3, peek: Vec3): boolean => {
  const box = w.config.scene.boxes[p.cover];
  if (box) placesAt(box, threat, radius, p.side, hide, peek);
  return box !== undefined;
};

const hidingPlace = vec();
const steppingOut = vec();

/** Goes behind cover, or with `step` out from it to shoot. False if there is no cover to be had. */
export const useCover = (
  w: World, m: MechState, p: Pilot, spec: ChassisSpec, near: number, far: number, looked: boolean, step: boolean, pace: number, course: Course,
): boolean => {
  const { seenAt } = p.senses;
  if (looked) pickCover(w, m, p, seenAt, near, far, spec);
  if (!coverPlaces(w, p, seenAt, spec.radius, hidingPlace, steppingOut)) return false;
  goTo(course, m, step ? steppingOut : hidingPlace, pace, seenAt);
  return true;
};

/** Hides far from the target, or runs from it if there is nowhere to hide. */
export const retreat = (w: World, m: MechState, p: Pilot, spec: ChassisSpec, looked: boolean, course: Course): void => {
  if (useCover(w, m, p, spec, RETREAT.minRange, Infinity, looked, false, RETREAT.pace, course)) return;
  const { position } = m.pose;
  const out = Math.hypot(position.x, position.z) > COVER.arena;
  // At the edge of the map it goes along the rim instead of up it.
  goAlong(course, headingTo(p.senses.seenAt, position) + (out ? (p.side * Math.PI) / 2 : 0), RETREAT.pace);
};

/** What sets one kind of enemy apart. The rest is in enemy.ts. */
export interface Role {
  rhythm(m: MechState): RhythmSpec;
  /** Unit id it goes for, or -1. */
  target(w: World, m: MechState, p: Pilot): number;
  /** Holds its fire beyond this. */
  openFire(m: MechState): number;
  /** Sets the course for its legs, and returns the state to show for it. */
  walk(w: World, m: MechState, p: Pilot, stance: StanceId, spec: ChassisSpec, looked: boolean, course: Course): PilotMode;
}
