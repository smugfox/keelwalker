import { DRONES } from '../data/drones';
import { LAYOUTS } from '../data/layout';
import { GUNS } from '../data/weapons';
import { OBJECTIVE_ID, type GunId, type MountId, type RayHit, type Vec3 } from '../types';
import { partCenter, partYaw, turned } from './frames';
import { copyVec, distance, vec } from './math';
import { PARTS } from './mech';
import type { World } from './world';

/** A shot has reached something: the event, and the damage for the end of the step. */
export const land = (
  w: World,
  shooter: number,
  weapon: GunId,
  hit: RayHit,
  along: Readonly<Vec3>,
  mount: MountId | null = null,
  shot = -1,
): void => {
  const spec = GUNS[weapon];
  const e = w.events.push('impact', w.state.tick, hit.owner);
  e.other = shooter;
  e.part = hit.part;
  e.weapon = weapon;
  copyVec(hit.point, e.position);
  e.value = spec.damage;
  e.mount = mount;
  e.shot = shot;
  if (spec.kind === 'arc') explode(w, shooter, weapon, spec.damage, spec.splashRadius, hit.point, mount, shot);
  else if (hit.part) w.hits.push(hit.owner, hit.part, spec.damage, shooter, weapon, hit.point, along, mount, shot);
};

const center = vec();
const away = vec();
const shares = PARTS.map(() => 0);

/** From a point to the nearest point of a box turned by `yaw`. 0 inside it. */
const boxDistance = (p: Readonly<Vec3>, middle: Readonly<Vec3>, half: Readonly<Vec3>, yaw: number): number => {
  const x = p.x - middle.x;
  const z = p.z - middle.z;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  return Math.hypot(
    Math.max(0, Math.abs(x * cos - z * sin) - half.x),
    Math.max(0, Math.abs(p.y - middle.y) - half.y),
    Math.max(0, Math.abs(x * sin + z * cos) - half.z),
  );
};

/**
 * Splash. Damage falls off in a straight line, from all of it at the blast to none at `radius`. A unit takes
 * what is left at its nearest part, once, split over all of its parts in range: the nearer, the more. So a
 * shell does the same total to a mech as to a drone. Walls don't stop it, and the shooter isn't spared.
 */
const explode = (
  w: World,
  shooter: number,
  weapon: GunId,
  damage: number,
  radius: number,
  at: Readonly<Vec3>,
  mount: MountId | null,
  shot: number,
): void => {
  const { mechs, drones } = w.state;
  for (let i = 0; i < mechs.length; i++) {
    const m = mechs[i];
    if (!m?.alive) continue;
    const { boxes } = LAYOUTS[m.chassis];
    let total = 0;
    let most = 0;
    for (let j = 0; j < PARTS.length; j++) {
      const part = PARTS[j];
      if (!part) continue;
      partCenter(m, part, center);
      const gone = (part === 'leftArm' || part === 'rightArm') && m.parts[part].frame <= 0;
      const share = gone ? 0 : Math.max(0, 1 - boxDistance(at, center, boxes[part].half, partYaw(m, part)) / radius);
      shares[j] = share;
      total += share;
      most = Math.max(most, share);
    }
    for (let j = 0; j < PARTS.length; j++) {
      const part = PARTS[j];
      const share = shares[j] ?? 0;
      if (!part || share <= 0) continue;
      partCenter(m, part, center);
      const length = Math.max(1e-6, distance(center, at));
      away.x = (center.x - at.x) / length;
      away.y = (center.y - at.y) / length;
      away.z = (center.z - at.z) / length;
      w.hits.push(m.id, part, (damage * most * share) / total, shooter, weapon, at, away, mount, shot);
    }
  }
  for (let i = 0; i < drones.length; i++) {
    const d = drones[i];
    if (!d?.alive) continue;
    const { box } = DRONES[d.kind];
    turned(d.position, d.yaw, box.center, center);
    const share = 1 - boxDistance(at, center, box.half, d.yaw) / radius;
    if (share > 0) w.hits.push(d.id, 'hull', damage * share, shooter, weapon, at, away, mount, shot);
  }
  const objective = w.config.mission?.objective.box;
  if (!objective) return;
  const share = 1 - boxDistance(at, objective.center, objective.half, objective.yaw) / radius;
  if (share > 0) w.hits.push(OBJECTIVE_ID, 'hull', damage * share, shooter, weapon, at, away, mount, shot);
};
