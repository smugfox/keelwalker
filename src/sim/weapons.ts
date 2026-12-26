import { LOCK } from '../data/combat';
import { STEP_SECONDS } from '../data/sim';
import { WEAPONS } from '../data/weapons';
import type { MechCommands, MechState, RayHit, SimEvent, Vec3, WeaponSpec, WeaponState } from '../types';
import { shotLine } from './aim';
import { tilt } from './frames';
import { addHeat } from './heat';
import { land } from './impact';
import { DEG, copyVec, countDown, vec } from './math';
import { type Salvo, mountPart } from './mech';
import { lob } from './mortar';
import { launch } from './projectiles';
import { type World, memoryOf } from './world';

const dt = STEP_SECONDS;
const from = vec();
const along = vec();
const hit: RayHit = { distance: 0, point: vec(), normal: vec(), owner: -1, part: null };

/** The part it's mounted on is still there. */
export const weaponWorks = (m: MechState, w: WeaponState): boolean =>
  m.parts[mountPart(w.mount)].frame > 0;

/** Uses the pose and aim point from the end of the last step, which is what the physics world shows. */
export const updateWeapons = (w: World, m: MechState, c: MechCommands): void => {
  const { dryFired, salvos, shots } = memoryOf(w, m);
  for (let i = 0; i < m.weapons.length; i++) {
    const weapon = m.weapons[i];
    const salvo = salvos[i];
    if (!weapon || !salvo) continue;
    const spec = WEAPONS[weapon.id];
    // A cycle that isn't a whole number of steps ends between two of them. The next one starts that much
    // earlier, or a fast gun held down would lose a tenth of its rounds.
    const late = weapon.cooldown > 0 ? Math.min(0, weapon.cooldown - dt) : 0;
    weapon.cooldown = countDown(weapon.cooldown, dt);
    const held = c.fire[weapon.group];
    if (!held) dryFired[i] = false;
    if (held && !m.shutdown && weapon.cooldown === 0 && weapon.beam <= 0 && weaponWorks(m, weapon)) {
      if (weapon.ammo !== 0) {
        shots[i] = pull(w, m, weapon, spec, salvo);
        if (late < -1e-9) weapon.cooldown += late;
      }
      else if (!dryFired[i]) {
        dryFired[i] = true;
        report(w, m, weapon, 'dryFire');
      }
    }
    if (weapon.beam > 0 && spec.kind === 'beam') burn(w, m, weapon, spec, shots[i] ?? -1);
    if (salvo.left > 0 && spec.kind === 'homing') sendFlares(w, m, weapon, spec, salvo);
  }
};

const report = (w: World, m: MechState, weapon: WeaponState, kind: 'fire' | 'dryFire', shot = -1): SimEvent => {
  shotLine(w, m, weapon.mount, from, along);
  const e = w.events.push(kind, w.state.tick, m.id);
  e.weapon = weapon.id;
  e.part = mountPart(weapon.mount);
  e.mount = weapon.mount;
  e.shot = shot;
  copyVec(from, e.position);
  return e;
};

/** Returns the id of its first shot. */
const pull = (w: World, m: MechState, weapon: WeaponState, spec: WeaponSpec, salvo: Salvo): number => {
  weapon.cooldown = spec.cycle;
  const rounds = Math.min(weapon.ammo ?? Infinity, spec.kind === 'homing' ? spec.count : 1);
  if (weapon.ammo !== null) weapon.ammo -= rounds;
  const shot = w.nextShot;
  w.nextShot += rounds;
  // This also works out `from` and `along`.
  report(w, m, weapon, 'fire', shot).value = rounds;
  switch (spec.kind) {
    case 'beam':
      // Heat and damage are spread over the burn.
      weapon.beam = spec.duration;
      break;
    case 'slug':
      addHeat(w, m, spec.heat);
      launch(w, m.id, weapon.id, spec.speed, from, along, -1, weapon.mount, shot);
      break;
    case 'stream':
      addHeat(w, m, spec.heat);
      scatter(w, along, spec.spreadDeg);
      launch(w, m.id, weapon.id, spec.speed, from, along, -1, weapon.mount, shot);
      break;
    case 'pulse':
      addHeat(w, m, spec.heat);
      if (w.physics.castRay(from, along, spec.range, m.id, hit)) land(w, m.id, weapon.id, hit, along, weapon.mount, shot);
      break;
    case 'homing':
      addHeat(w, m, spec.heat);
      salvo.left = rounds;
      salvo.timer = 0;
      salvo.target = weapon.locked ? m.target : -1;
      salvo.shot = shot;
      break;
    case 'arc': {
      addHeat(w, m, spec.heat);
      const speed = lob(w, m, from, spec.range, spec.speed, along);
      launch(w, m.id, weapon.id, speed, from, along, -1, weapon.mount, shot);
      break;
    }
  }
  return shot;
};

/** Somewhere in a cone of `spreadDeg` around the aim, evenly over its circle. */
export const scatter = (w: World, along: Vec3, spreadDeg: number): void =>
  tilt(along, spreadDeg * DEG * Math.sqrt(w.shotRng.next()), 2 * Math.PI * w.shotRng.next());

type HomingSpec = Extract<WeaponSpec, { kind: 'homing' }>;

/** A salvo goes on by itself once it has started, each flare from where the rack is by then. */
const sendFlares = (w: World, m: MechState, weapon: WeaponState, spec: HomingSpec, salvo: Salvo): void => {
  salvo.timer = countDown(salvo.timer, dt);
  if (salvo.timer > 0) return;
  salvo.timer = LOCK.staggerSeconds;
  salvo.left--;
  shotLine(w, m, weapon.mount, from, along);
  if (salvo.target >= 0) tilt(along, LOCK.fanDeg * DEG, (2 * Math.PI * salvo.left) / spec.count);
  launch(w, m.id, weapon.id, spec.speed, from, along, salvo.target, weapon.mount, salvo.shot++);
};

type BeamSpec = Extract<WeaponSpec, { kind: 'beam' }>;

const burn = (w: World, m: MechState, weapon: WeaponState, spec: BeamSpec, shot: number): void => {
  const share = Math.min(dt, weapon.beam) / spec.duration;
  weapon.beam = countDown(weapon.beam, dt);
  addHeat(w, m, spec.heat * share);
  if (traceBeam(w, m, weapon, spec, weapon.beamEnd) && hit.part) {
    w.hits.push(hit.owner, hit.part, spec.damage * share, m.id, weapon.id, hit.point, along, weapon.mount, shot);
  }
};

const traceBeam = (w: World, m: MechState, weapon: WeaponState, spec: BeamSpec, end: Vec3): boolean => {
  shotLine(w, m, weapon.mount, from, along);
  if (w.physics.castRay(from, along, spec.range, m.id, hit)) {
    copyVec(hit.point, end);
    return true;
  }
  end.x = from.x + along.x * spec.range;
  end.y = from.y + along.y * spec.range;
  end.z = from.z + along.z * spec.range;
  return false;
};

/** After everything has moved, so the beam that is drawn starts and ends where the mechs are now. */
export const updateBeamEnds = (w: World, m: MechState): void => {
  for (let i = 0; i < m.weapons.length; i++) {
    const weapon = m.weapons[i];
    if (!weapon || weapon.beam <= 0) continue;
    const spec = WEAPONS[weapon.id];
    if (spec.kind === 'beam') traceBeam(w, m, weapon, spec, weapon.beamEnd);
  }
};
