import { LAYOUTS } from '../../data/layout';
import { GUN_HABITS } from '../../data/pilots';
import { HEAT } from '../../data/rules';
import { WEAPONS } from '../../data/weapons';
import { STEP_SECONDS } from '../../data/sim';
import type { MechCommands, MechState, WeaponSpec, WeaponState } from '../../types';
import { headingTo, pitchTo, torsoPoint } from '../frames';
import { DEG, distance, vec, wrapAngle } from '../math';
import { lobTime } from '../mortar';
import { weaponWorks } from '../weapons';
import type { Senses } from './senses';

const eye = vec();
const muzzle = vec();
const point = vec();

/** Where the guns have to point for a hit, as far as the pilot can tell. */
export interface Aim {
  /** Relative to the legs. */
  yaw: number;
  pitch: number;
  /** From the muzzle to where the shot should meet the target. */
  range: number;
}

/** Seconds a shot takes. Beams are instant, and flares find their own way. */
const flightTime = (spec: WeaponSpec | undefined, away: number): number => {
  if (spec?.kind === 'arc') return lobTime(away);
  return spec?.kind === 'slug' || spec?.kind === 'stream' ? away / spec.speed : 0;
};

/** Leads the target by the weapon's flight time. The pilot's error is in it. Without a weapon it just points. */
export const aimFor = (m: MechState, s: Senses, weapon: WeaponState | undefined, out: Aim): void => {
  const layout = LAYOUTS[m.chassis];
  torsoPoint(m, layout.eye, eye);
  torsoPoint(m, layout.muzzles[weapon?.mount ?? 'shoulder'], muzzle);
  const spec = weapon && WEAPONS[weapon.id];
  let time = s.seenAge;
  for (let i = 0; i < 3; i++) {
    point.x = s.seenAt.x + s.seenVelocity.x * time;
    point.y = s.seenAt.y;
    point.z = s.seenAt.z + s.seenVelocity.z * time;
    time = s.seenAge + flightTime(spec, distance(point, muzzle));
  }
  out.range = distance(point, muzzle);

  // The guns converge where the aim ray lands. When that is behind the lead point, the shot is still off to
  // the muzzle's side as it gets there, so aim that much the other way.
  const unconverged = Math.max(0, 1 - out.range / distance(m.aimPoint, eye));
  point.x -= (muzzle.x - eye.x) * unconverged;
  point.y -= (muzzle.y - eye.y) * unconverged;
  point.z -= (muzzle.z - eye.z) * unconverged;
  out.yaw = wrapAngle(headingTo(eye, point) + s.errorYaw - m.pose.legYaw);
  out.pitch = pitchTo(eye, point) + s.errorPitch;
};

export const swingTo = (m: MechState, c: MechCommands, aim: Readonly<Aim>): void => {
  c.aimYaw = aim.yaw - m.aimTargetYaw;
  c.aimPitch = aim.pitch - m.aimTargetPitch;
};

export const linedUp = (m: MechState, aim: Readonly<Aim>, toleranceDeg: number): boolean =>
  Math.abs(aim.yaw - m.pose.torsoYaw) < toleranceDeg * DEG && Math.abs(aim.pitch - m.pose.aimPitch) < toleranceDeg * DEG;

/** The first weapon that can still fire. */
export const mainWeapon = (m: MechState): WeaponState | undefined => {
  for (let i = 0; i < m.weapons.length; i++) {
    const weapon = m.weapons[i];
    if (weapon && canFire(m, weapon)) return weapon;
  }
  return undefined;
};

/** It still works and has rounds. It may have to reload first. */
export const canFire = (m: MechState, weapon: WeaponState): boolean => weapon.ammo !== 0 && weaponWorks(m, weapon);

const lead: Aim = { yaw: 0, pitch: 0, range: 0 };
const own: Aim = { yaw: 0, pitch: 0, range: 0 };

/** Worth pointing at the target now: ready, and in reach. */
const useful = (m: MechState, s: Senses, weapon: WeaponState): boolean => {
  if (weapon.beam > 0) return true;
  if (weapon.cooldown > GUN_HABITS.readySeconds || !canFire(m, weapon)) return false;
  const spec = WEAPONS[weapon.id];
  if (spec.kind === 'arc' && Math.hypot(s.seenVelocity.x, s.seenVelocity.z) > GUN_HABITS.lobBelowSpeed) return false;
  return distance(s.seenAt, m.pose.position) < spec.range;
};

/** What a pilot is willing to shoot at the moment. Filled in fresh each step. */
export interface FireOrder {
  hold: boolean;
  /** Keeps its flares. */
  noFlares: boolean;
  /** Has to have seen the target for this long. */
  reactionSeconds: number;
  /** Holds its fire beyond this, even if the gun reaches farther. */
  openFire: number;
  aimToleranceDeg: number;
}

/**
 * Points at the target with the first weapon that's ready, and fires every one that would hit from there.
 * True if it pulls a trigger.
 */
export const shoot = (m: MechState, c: MechCommands, s: Senses, order: Readonly<FireOrder>): boolean => {
  let first: WeaponState | undefined;
  for (let i = 0; i < m.weapons.length; i++) {
    const weapon = m.weapons[i];
    // A beam that is burning has to stay on the target.
    if (weapon && (!first || weapon.beam > 0) && useful(m, s, weapon)) first = weapon;
  }
  aimFor(m, s, first ?? mainWeapon(m), lead);
  // The legs turn after the torso in a step. Allowing for it keeps the guns on target while they do.
  lead.yaw -= m.legTurnRate * STEP_SECONDS;
  swingTo(m, c, lead);
  if (order.hold || !s.inSight || s.sightTime < order.reactionSeconds) return false;
  let heat = m.heat;
  let shot = false;
  for (let i = 0; i < m.weapons.length; i++) {
    const weapon = m.weapons[i];
    if (!weapon || weapon.cooldown > STEP_SECONDS || !useful(m, s, weapon)) continue;
    const spec = WEAPONS[weapon.id];
    aimFor(m, s, weapon, own);
    if (own.range > Math.min(spec.range, order.openFire)) continue;
    // Flares need a lock instead of an exact aim.
    if (spec.kind === 'homing' ? order.noFlares || weapon.lock < 1 : !linedUp(m, own, order.aimToleranceDeg)) continue;
    // Never into a shutdown on purpose.
    if (heat + spec.heat >= HEAT.max) continue;
    heat += spec.heat;
    c.fire[weapon.group] = shot = true;
  }
  return shot;
};

/** Whether it should hold its fire, from its heat and whether it was already doing so. */
export const staysHot = (m: MechState, hot: boolean, rules: { readonly holdFireHeat: number; readonly resumeHeat: number }): boolean =>
  m.heat >= rules.holdFireHeat || (hot && m.heat > rules.resumeHeat);
