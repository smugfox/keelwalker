import { LOB, SHOTS } from '../data/combat';
import { GRAVITY, STEP_SECONDS } from '../data/sim';
import { GUNS } from '../data/weapons';
import type { GunId, MountId, ProjectileState, RayHit, Vec3 } from '../types';
import { land } from './impact';
import { DEG, clamp, copyVec, distance, vec } from './math';
import { isAlive, unitCenter } from './units';
import type { World } from './world';

const dt = STEP_SECONDS;
type Source = World['flying'][number];
const hit: RayHit = { distance: 0, point: vec(), normal: vec(), owner: -1, part: null };
const along = vec();
const wanted = vec();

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

/** The index of a free slot, or of the one that has been flying longest. */
const slot = (pool: ProjectileState[]): number => {
  let oldest = 0;
  for (let i = 0; i < pool.length; i++) {
    const p = pool[i];
    if (!p) continue;
    if (!p.active) return i;
    if (p.age > (pool[oldest]?.age ?? Infinity)) oldest = i;
  }
  return oldest;
};

/** `target` is the unit id it homes on, or -1. `mount` and `shot` say which of a mech's shots it is. */
export const launch = (
  w: World,
  owner: number,
  weapon: GunId,
  speed: number,
  from: Readonly<Vec3>,
  direction: Readonly<Vec3>,
  target = -1,
  mount: MountId | null = null,
  shot = -1,
): void => {
  const index = slot(w.state.projectiles);
  const p = w.state.projectiles[index];
  const source = w.flying[index];
  if (!p || !source) return;
  source.mount = mount;
  source.shot = shot;
  p.active = true;
  p.weapon = weapon;
  p.owner = owner;
  p.target = target;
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
    const source = w.flying[i];
    if (!p?.active || !source) continue;
    const kind = GUNS[p.weapon].kind;
    if (kind === 'arc') fall(w, p, source);
    else {
      if (kind === 'homing') home(w, p);
      fly(w, p, source);
    }
  }
};

/** Straight ahead, up to the range of the gun. */
const fly = (w: World, p: ProjectileState, source: Source): void => {
  const speed = Math.hypot(p.velocity.x, p.velocity.y, p.velocity.z);
  const left = GUNS[p.weapon].range - speed * p.age;
  const reach = Math.min(speed * dt, left);
  along.x = p.velocity.x / speed;
  along.y = p.velocity.y / speed;
  along.z = p.velocity.z / speed;
  sweep(w, p, source, reach);
  if (reach >= left) p.active = false;
};

/** A parabola. The step along it is exact, so it lands where the launch was worked out to. */
const fall = (w: World, p: ProjectileState, source: Source): void => {
  const { velocity } = p;
  along.x = velocity.x * dt;
  along.y = velocity.y * dt - (GRAVITY * dt * dt) / 2;
  along.z = velocity.z * dt;
  velocity.y -= GRAVITY * dt;
  const reach = Math.hypot(along.x, along.y, along.z);
  along.x /= reach;
  along.y /= reach;
  along.z /= reach;
  sweep(w, p, source, reach);
  if (p.age > LOB.maxAge) p.active = false;
};

/** Moves it `reach` further, or to whatever is in the way. */
const sweep = (w: World, p: ProjectileState, source: Source, reach: number): void => {
  copyVec(p.position, p.prevPosition);
  p.age += dt;
  if (reach > 0 && w.physics.castRay(p.position, along, reach, p.owner, hit)) {
    copyVec(hit.point, p.position);
    p.active = false;
    land(w, p.owner, p.weapon, hit, along, source.mount, source.shot);
    return;
  }
  p.position.x += along.x * Math.max(0, reach);
  p.position.y += along.y * Math.max(0, reach);
  p.position.z += along.z * Math.max(0, reach);
};

/** Turns toward the middle of its target, as fast as it can. Once the target is gone it flies straight on. */
const home = (w: World, p: ProjectileState): void => {
  const spec = GUNS[p.weapon];
  if (p.target < 0 || spec.kind !== 'homing') return;
  if (!isAlive(w, p.target) || !unitCenter(w, p.target, wanted)) {
    p.target = -1;
    return;
  }
  const { velocity } = p;
  const far = distance(wanted, p.position);
  if (far < 1e-6) return;
  wanted.x = (wanted.x - p.position.x) / far;
  wanted.y = (wanted.y - p.position.y) / far;
  wanted.z = (wanted.z - p.position.z) / far;
  const cos = (velocity.x * wanted.x + velocity.y * wanted.y + velocity.z * wanted.z) / spec.speed;
  const angle = Math.acos(clamp(cos, -1, 1));
  const share = angle > 0 ? Math.min(1, (spec.turnDeg * DEG * dt) / angle) : 1;
  const sin = Math.sin(angle);
  // Dead ahead there is nothing to turn, and dead behind there is no telling which way.
  if (sin < 1e-6) return;
  const keep = Math.sin((1 - share) * angle) / sin;
  const add = (Math.sin(share * angle) / sin) * spec.speed;
  velocity.x = velocity.x * keep + wanted.x * add;
  velocity.y = velocity.y * keep + wanted.y * add;
  velocity.z = velocity.z * keep + wanted.z * add;
};
