import { DRONES } from '../data/drones';
import { BLOCKED_RATIO, GRAVITY, STEP_SECONDS } from '../data/sim';
import { DRONE_GUNS } from '../data/weapons';
import type { DroneKind, DroneState, MoveResult, Vec3 } from '../types';
import { direction, turned } from './frames';
import { DEG, approach, clamp, copyVec, countDown, vec, wrapAngle } from './math';
import { type Rhythm, createRhythm } from './pilots/rhythm';
import { type Senses, createSenses } from './pilots/senses';
import type { Route } from './pilots/steering';
import { launch } from './projectiles';
import type { Rng } from './rng';
import { scatter } from './weapons';
import type { World } from './world';

const dt = STEP_SECONDS;
const from = vec();
const along = vec();
const moved: MoveResult = { x: 0, y: 0, z: 0, grounded: false, normal: { x: 0, y: 1, z: 0 } };

/** What a drone wants, and what it remembers. The first four are its commands. */
export interface DroneMind extends Route {
  /** World heading, and share of its speed. */
  heading: number;
  pace: number;
  /** World angles for the gun. */
  aimYaw: number;
  aimPitch: number;
  trigger: boolean;

  readonly senses: Senses;
  readonly rhythm: Rhythm;
  side: 1 | -1;
  /** Shots since it last stopped, and seconds left of moving on. */
  shots: number;
  moveTime: number;
  /** How far from its target it likes to stop. */
  stopRange: number;

  verticalSpeed: number;
  grounded: boolean;
  /** The mover and the hitbox are still in the physics world. */
  solid: boolean;
}

export const createDrone = (id: number, kind: DroneKind, at: Readonly<Vec3>, yaw: number): DroneState => ({
  id,
  kind,
  alive: true,
  position: { x: at.x, y: at.y, z: at.z },
  prevPosition: { x: at.x, y: at.y, z: at.z },
  yaw,
  prevYaw: yaw,
  aimYaw: yaw,
  aimPitch: 0,
  speed: 0,
  health: DRONES[kind].health,
  maxHealth: DRONES[kind].health,
  cooldown: 0,
  target: -1,
});

export const createMind = (rng: Rng, d: DroneState): DroneMind => {
  const { bandNear, bandFar } = DRONES[d.kind];
  return {
    heading: d.yaw,
    pace: 0,
    aimYaw: d.yaw,
    aimPitch: 0,
    trigger: false,
    senses: createSenses(rng),
    rhythm: createRhythm(),
    side: rng.next() < 0.5 ? -1 : 1,
    detour: 0,
    detourSide: 1,
    detourLooks: 0,
    shots: 0,
    moveTime: 0,
    stopRange: rng.range(bandNear, bandFar),
    verticalSpeed: 0,
    grounded: false,
    solid: true,
  };
};

/** Uses the pose from the end of the last step, like the mechs' weapons. */
export const fireDrone = (w: World, d: DroneState, mind: DroneMind): void => {
  const spec = DRONES[d.kind];
  d.cooldown = countDown(d.cooldown, dt);
  if (!mind.trigger || d.cooldown > 0 || (spec.stopsToFire && d.speed !== 0)) return;
  const gun = DRONE_GUNS[spec.gun];
  d.cooldown = gun.cycle;
  mind.shots++;
  turned(d.position, d.aimYaw, spec.muzzle, from);
  direction(d.aimYaw, d.aimPitch, along);
  if (gun.spreadDeg > 0) scatter(w, along, gun.spreadDeg);
  launch(w, d.id, gun.id, gun.speed, from, along);
  const e = w.events.push('fire', w.state.tick, d.id);
  e.part = 'hull';
  e.weapon = gun.id;
  copyVec(from, e.position);
};

export const moveDrone = (w: World, d: DroneState, mind: DroneMind): void => {
  const spec = DRONES[d.kind];
  const swing = spec.aimDeg * DEG * dt;
  d.aimYaw += clamp(wrapAngle(mind.aimYaw - d.aimYaw), -swing, swing);
  d.aimPitch = approach(d.aimPitch, mind.aimPitch, swing);

  const error = wrapAngle(mind.heading - d.yaw);
  const turn = spec.turnDeg * DEG * dt;
  if (mind.pace > 0) d.yaw += clamp(error, -turn, turn);
  d.speed = approach(d.speed, mind.pace * spec.speed * Math.max(0, Math.cos(error)), spec.acceleration * dt);

  mind.verticalSpeed = mind.grounded ? 0 : mind.verticalSpeed - GRAVITY * dt;
  const x = -Math.sin(d.yaw) * d.speed * dt;
  const z = -Math.cos(d.yaw) * d.speed * dt;
  w.physics.moveMover(d.id, x, mind.verticalSpeed * dt, z, moved);
  d.position.x += moved.x;
  d.position.y += moved.y;
  d.position.z += moved.z;
  mind.grounded = moved.grounded;
  const wanted = x * x + z * z;
  const kept = wanted > 0 ? Math.max(0, (moved.x * x + moved.z * z) / wanted) : 1;
  if (kept < BLOCKED_RATIO) d.speed *= kept;
};

export const placeDrone = (w: World, d: DroneState, mind: DroneMind): void => {
  if (!mind.solid) return;
  if (!d.alive) {
    w.physics.removeMover(d.id);
    mind.solid = false;
    return;
  }
  const { box } = DRONES[d.kind];
  turned(d.position, d.yaw, box.center, from);
  w.physics.setHitbox(d.id, 'hull', box.half, from, d.yaw);
};
