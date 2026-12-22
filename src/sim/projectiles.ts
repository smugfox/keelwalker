import { SHOTS } from '../data/combat';
import { STEP_SECONDS } from '../data/sim';
import { WEAPONS } from '../data/weapons';
import type { ProjectileState, RayHit, Vec3, WeaponId } from '../types';
import { copyVec, vec } from './math';
import type { World } from './world';

const hit: RayHit = { distance: 0, point: vec(), normal: vec(), owner: -1, part: null };
const along = vec();

export const createProjectiles = (): ProjectileState[] =>
  Array.from({ length: SHOTS.poolSize }, () => ({
    active: false,
    weapon: 'deckGun',
    owner: -1,
    target: -1,
    position: vec(),
    prevPosition: vec(),
    velocity: vec(),
    age: 0,
  }));

/** A free slot, or the one that has been flying longest. */
const slot = (pool: ProjectileState[]): ProjectileState | undefined => {
  let oldest = pool[0];
  for (let i = 0; i < pool.length; i++) {
    const p = pool[i];
    if (!p) continue;
    if (!p.active) return p;
    if (oldest && p.age > oldest.age) oldest = p;
  }
  return oldest;
};

export const launch = (
  w: World,
  owner: number,
  weapon: WeaponId,
  speed: number,
  from: Readonly<Vec3>,
  direction: Readonly<Vec3>,
): void => {
  const p = slot(w.state.projectiles);
  if (!p) return;
  p.active = true;
  p.weapon = weapon;
  p.owner = owner;
  p.target = -1;
  copyVec(from, p.position);
  copyVec(from, p.prevPosition);
  p.velocity.x = direction.x * speed;
  p.velocity.y = direction.y * speed;
  p.velocity.z = direction.z * speed;
  p.age = 0;
};

/** Each one sweeps a ray along its path, so nothing is thin enough to pass through. */
export const updateProjectiles = (w: World): void => {
  const pool = w.state.projectiles;
  for (let i = 0; i < pool.length; i++) {
    const p = pool[i];
    if (p?.active) fly(w, p);
  }
};

const fly = (w: World, p: ProjectileState): void => {
  const spec = WEAPONS[p.weapon];
  const speed = Math.hypot(p.velocity.x, p.velocity.y, p.velocity.z);
  const left = spec.range - speed * p.age;
  const reach = Math.min(speed * STEP_SECONDS, left);
  along.x = p.velocity.x / speed;
  along.y = p.velocity.y / speed;
  along.z = p.velocity.z / speed;
  copyVec(p.position, p.prevPosition);
  p.age += STEP_SECONDS;

  if (reach > 0 && w.physics.castRay(p.position, along, reach, p.owner, hit)) {
    copyVec(hit.point, p.position);
    p.active = false;
    const e = w.events.push('impact', w.state.tick, hit.owner);
    e.other = p.owner;
    e.part = hit.part;
    e.weapon = p.weapon;
    copyVec(hit.point, e.position);
    e.value = spec.damage;
    if (hit.part) w.hits.push(hit.owner, hit.part, spec.damage, p.owner, p.weapon, hit.point, along);
    return;
  }
  p.position.x += along.x * Math.max(0, reach);
  p.position.y += along.y * Math.max(0, reach);
  p.position.z += along.z * Math.max(0, reach);
  if (reach >= left) p.active = false;
};
