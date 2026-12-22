import { STEP_SECONDS } from '../data/sim';
import { WEAPONS } from '../data/weapons';
import type { MechCommands, MechState, RayHit, Vec3, WeaponSpec, WeaponState } from '../types';
import { shotLine } from './aim';
import { addHeat } from './heat';
import { copyVec, countDown, vec } from './math';
import { mountPart } from './mech';
import { launch } from './projectiles';
import { type World, memoryOf } from './world';

const dt = STEP_SECONDS;
const from = vec();
const along = vec();
const hit: RayHit = { distance: 0, point: vec(), normal: vec(), owner: -1, part: null };

/** The kinds that work so far. Others can be carried but do nothing. */
export const isBuilt = (spec: WeaponSpec): boolean => spec.kind === 'beam' || spec.kind === 'slug';

export const weaponWorks = (m: MechState, w: WeaponState): boolean =>
  isBuilt(WEAPONS[w.id]) && m.parts[mountPart(w.mount)].frame > 0;

/** Uses the pose and aim point from the end of the last step, which is what the physics world shows. */
export const updateWeapons = (w: World, m: MechState, c: MechCommands): void => {
  const { dryFired } = memoryOf(w, m);
  for (let i = 0; i < m.weapons.length; i++) {
    const weapon = m.weapons[i];
    if (!weapon) continue;
    const spec = WEAPONS[weapon.id];
    weapon.cooldown = countDown(weapon.cooldown, dt);
    const held = c.fire[weapon.group];
    if (!held) dryFired[i] = false;
    if (held && !m.shutdown && weapon.cooldown === 0 && weapon.beam <= 0 && weaponWorks(m, weapon)) {
      if (weapon.ammo !== 0) pull(w, m, weapon, spec);
      else if (!dryFired[i]) {
        dryFired[i] = true;
        report(w, m, weapon, 'dryFire');
      }
    }
    if (weapon.beam > 0 && spec.kind === 'beam') burn(w, m, weapon, spec);
  }
};

const report = (w: World, m: MechState, weapon: WeaponState, kind: 'fire' | 'dryFire'): void => {
  shotLine(w, m, weapon.mount, from, along);
  const e = w.events.push(kind, w.state.tick, m.id);
  e.weapon = weapon.id;
  e.part = mountPart(weapon.mount);
  copyVec(from, e.position);
};

const pull = (w: World, m: MechState, weapon: WeaponState, spec: WeaponSpec): void => {
  weapon.cooldown = spec.cycle;
  if (weapon.ammo !== null) weapon.ammo--;
  report(w, m, weapon, 'fire');
  switch (spec.kind) {
    case 'beam':
      // Heat and damage are spread over the burn.
      weapon.beam = spec.duration;
      break;
    case 'slug':
      addHeat(w, m, spec.heat);
      launch(w, m.id, weapon.id, spec.speed, from, along);
      break;
  }
};

type BeamSpec = Extract<WeaponSpec, { kind: 'beam' }>;

const burn = (w: World, m: MechState, weapon: WeaponState, spec: BeamSpec): void => {
  const share = Math.min(dt, weapon.beam) / spec.duration;
  weapon.beam = countDown(weapon.beam, dt);
  addHeat(w, m, spec.heat * share);
  if (traceBeam(w, m, weapon, spec, weapon.beamEnd) && hit.part) {
    w.hits.push(hit.owner, hit.part, spec.damage * share, m.id, weapon.id, hit.point, along);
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
