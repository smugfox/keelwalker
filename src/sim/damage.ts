import { DAMAGE } from '../data/rules';
import { OBJECTIVE_ID, type DroneState, type GunId, type MechState, type MountId, type PartId, type SimEventKind, type Vec3 } from '../types';
import type { Hit } from './hits';
import { DEG, copyVec } from './math';
import { mountPart } from './mech';
import { droneOf, teamOf } from './units';
import type { World } from './world';

/** Beam damage arrives in slices. Anything smaller than this is rounding, not health. */
const DUST = 1e-6;

/** The mount and shot of the hit being applied, for the events it causes. */
let causeMount: MountId | null = null;
let causeShot = -1;

/** Applies everything the queue collected this step, then empties it. */
export const resolveHits = (w: World): void => {
  for (let i = 0; i < w.hits.length; i++) {
    const h = w.hits.at(i);
    causeMount = h.mount;
    causeShot = h.shot;
    const drone = droneOf(w, h.unit);
    if (drone) damageDrone(w, drone, h);
    if (h.unit === OBJECTIVE_ID) damageObjective(w, h);
    const m = drone ? undefined : w.state.mechs[h.unit];
    if (!m) continue;
    const rear = h.part === 'hull' && fromBehind(m, h.direction);
    const damage = h.damage * (rear ? DAMAGE.rearHullMultiplier : 1);
    damagePart(w, m, h.part, damage, h.shooter, h.weapon, h.point);
  }
  causeMount = null;
  causeShot = -1;
  w.hits.clear();
};

const damageDrone = (w: World, d: DroneState, h: Hit): void => {
  if (!d.alive || h.damage <= 0) return;
  const dealt = Math.min(d.health, h.damage);
  d.health -= dealt;
  if (d.health < DUST) d.health = 0;
  reportHit(w, 'droneDamaged', h, h.point, dealt);
  if (d.health > 0) return;
  d.alive = false;
  d.speed = 0;
  d.target = -1;
  reportHit(w, 'droneDestroyed', h, d.position, 0);
};

/** Only the enemy's fire hurts it. */
const damageObjective = (w: World, h: Hit): void => {
  const { mission } = w.state;
  if (teamOf(w, h.shooter) !== 'enemy' || mission.objectiveHealth <= 0) return;
  // Once the mission is decided, stray shots change nothing.
  if (mission.phase === 'won' || mission.phase === 'lost') return;
  const dealt = Math.min(mission.objectiveHealth, h.damage);
  mission.objectiveHealth -= dealt;
  if (mission.objectiveHealth < DUST) mission.objectiveHealth = 0;
  reportHit(w, 'objectiveDamaged', h, h.point, dealt);
};

const reportHit = (w: World, kind: SimEventKind, h: Hit, at: Readonly<Vec3>, value: number): void => {
  const e = w.events.push(kind, w.state.tick, h.unit);
  e.other = h.shooter;
  e.part = 'hull';
  e.weapon = h.weapon;
  copyVec(at, e.position);
  e.value = value;
  e.mount = causeMount;
  e.shot = causeShot;
};

/** A shot from behind travels the same way the torso faces. */
const fromBehind = (m: MechState, shot: Hit['direction']): boolean => {
  const yaw = m.pose.legYaw + m.pose.torsoYaw;
  const flat = Math.hypot(shot.x, shot.z);
  if (flat < DUST) return false;
  const along = (-Math.sin(yaw) * shot.x - Math.cos(yaw) * shot.z) / flat;
  return along >= Math.cos((DAMAGE.rearArcDeg / 2) * DEG);
};

const report = (
  w: World,
  kind: SimEventKind,
  m: MechState,
  part: PartId | null,
  shooter: number,
  weapon: GunId | null,
  at: Readonly<Vec3>,
  value: number,
): void => {
  const e = w.events.push(kind, w.state.tick, m.id);
  e.other = shooter;
  e.part = part;
  e.weapon = weapon;
  copyVec(at, e.position);
  e.value = value;
  e.mount = causeMount;
  e.shot = causeShot;
};

/**
 * Plating first, then frame, in the same hit. What is left over after a limb breaks, and any later hit
 * on a broken limb, goes to the hull at armOverflowToHull. Legs use the same share as arms.
 */
const damagePart = (
  w: World,
  m: MechState,
  part: PartId,
  amount: number,
  shooter: number,
  weapon: GunId | null,
  at: Readonly<Vec3>,
): void => {
  if (!m.alive || amount <= 0) return;
  const p = m.parts[part];
  let left = amount;
  if (p.frame > 0) {
    const hadPlating = p.plating > 0;
    const toPlating = Math.min(p.plating, left);
    p.plating -= toPlating;
    if (p.plating < DUST) p.plating = 0;
    left -= toPlating;
    const toFrame = Math.min(p.frame, left);
    left -= toFrame;
    report(w, 'partDamaged', m, part, shooter, weapon, at, toPlating + toFrame);
    if (hadPlating && p.plating === 0) report(w, 'platingBroken', m, part, shooter, weapon, at, 0);
    loseFrame(w, m, part, toFrame, shooter, weapon, at);
  }
  if (part !== 'hull') damagePart(w, m, 'hull', left * DAMAGE.armOverflowToHull, shooter, weapon, at);
};

const loseFrame = (
  w: World,
  m: MechState,
  part: PartId,
  amount: number,
  shooter: number,
  weapon: GunId | null,
  at: Readonly<Vec3>,
): void => {
  const p = m.parts[part];
  p.frame -= amount;
  if (p.frame >= DUST) return;
  p.frame = 0;
  report(w, 'partDestroyed', m, part, shooter, weapon, at, 0);
  for (let i = 0; i < m.weapons.length; i++) {
    const lost = m.weapons[i];
    if (lost && mountPart(lost.mount) === part) lost.beam = 0;
  }
  const { hull, leftLeg, rightLeg } = m.parts;
  if (hull.frame <= 0 || (leftLeg.frame <= 0 && rightLeg.frame <= 0)) destroy(w, m, shooter, weapon);
};

/** Overrides burn the frame directly, whatever plating is left. */
export const damageHullFrame = (w: World, m: MechState, amount: number): void => {
  const dealt = Math.min(m.parts.hull.frame, amount);
  report(w, 'partDamaged', m, 'hull', -1, null, m.pose.position, dealt);
  loseFrame(w, m, 'hull', dealt, -1, null, m.pose.position);
};

const destroy = (w: World, m: MechState, shooter: number, weapon: GunId | null): void => {
  m.alive = false;
  m.throttle = m.speed = m.verticalSpeed = m.legTurnRate = 0;
  m.overrideTime = m.flushTime = 0;
  m.recentering = m.shutdown = m.inBrine = m.repairing = false;
  m.target = -1;
  for (let i = 0; i < m.weapons.length; i++) {
    const lost = m.weapons[i];
    if (!lost) continue;
    lost.beam = lost.lock = 0;
    lost.locked = false;
  }
  report(w, 'mechDestroyed', m, null, shooter, weapon, m.pose.position, 0);
};
