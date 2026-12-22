import { LOCK } from '../data/combat';
import { LAYOUTS } from '../data/layout';
import { STEP_SECONDS } from '../data/sim';
import { WEAPONS } from '../data/weapons';
import type { MechState, RayHit } from '../types';
import { aimDirection, torsoPoint } from './frames';
import { DEG, copyVec, distance, vec } from './math';
import { isAlive, unitCenter } from './units';
import { weaponWorks } from './weapons';
import { type World, memoryOf } from './world';

const eye = vec();
const aim = vec();
const goal = vec();
const line = vec();
const hit: RayHit = { distance: 0, point: vec(), normal: vec(), owner: -1, part: null };

/** How far the target is if it's near the aim and in sight, otherwise Infinity. */
const lockRange = (w: World, m: MechState): number => {
  if (m.shutdown || !isAlive(w, m.target) || !unitCenter(w, m.target, goal)) return Infinity;
  torsoPoint(m, LAYOUTS[m.chassis].eye, eye);
  const far = Math.max(1e-6, distance(goal, eye));
  line.x = (goal.x - eye.x) / far;
  line.y = (goal.y - eye.y) / far;
  line.z = (goal.z - eye.z) / far;
  aimDirection(m.pose, aim);
  if (line.x * aim.x + line.y * aim.y + line.z * aim.z < Math.cos(LOCK.coneDeg * DEG)) return Infinity;
  const blocked = w.physics.castRay(eye, line, far, m.id, hit) && hit.owner !== m.target;
  return blocked ? Infinity : far;
};

/** Homing weapons build a lock on the mech's target, and start over when it picks another. */
export const updateLocks = (w: World, m: MechState): void => {
  const memory = memoryOf(w, m);
  const changed = memory.lockTarget !== m.target;
  memory.lockTarget = m.target;
  let range = NaN;
  for (let i = 0; i < m.weapons.length; i++) {
    const weapon = m.weapons[i];
    if (!weapon) continue;
    const spec = WEAPONS[weapon.id];
    if (spec.kind !== 'homing') continue;
    if (changed || !weaponWorks(m, weapon)) {
      weapon.lock = 0;
      weapon.locked = false;
    }
    if (!weaponWorks(m, weapon)) continue;
    if (Number.isNaN(range)) range = lockRange(w, m);
    if (range > spec.range) {
      weapon.lock = Math.max(0, weapon.lock - STEP_SECONDS / LOCK.fadeSeconds);
      if (weapon.lock === 0) weapon.locked = false;
      continue;
    }
    if (weapon.lock >= 1) continue;
    // Snapped, or rounding could cost an extra step.
    const next = weapon.lock + STEP_SECONDS / spec.lockTime;
    weapon.lock = next > 1 - 1e-9 ? 1 : next;
    if (weapon.lock < 1 || weapon.locked) continue;
    weapon.locked = true;
    const e = w.events.push('lock', w.state.tick, m.id);
    e.other = m.target;
    e.weapon = weapon.id;
    e.part = 'hull';
    copyVec(goal, e.position);
  }
};
