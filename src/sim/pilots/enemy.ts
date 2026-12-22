import { DIFFICULTY } from '../../data/enemies';
import { LAYOUTS } from '../../data/layout';
import { GUN_HABITS, STANCES } from '../../data/pilots';
import type { EnemyKind, MechCommands, MechState } from '../../types';
import { torsoPoint } from '../frames';
import { vec } from '../math';
import type { World } from '../world';
import { breaker } from './breaker';
import { mainWeapon, shoot, staysHot } from './gunnery';
import { hunter } from './hunter';
import { type Pilot, release, setMode } from './pilot';
import { runner } from './runner';
import { look, watch } from './senses';
import { type Course, type Role, follow, retreat, stanceOf } from './tactics';

const ROLES: Record<EnemyKind, Role> = { runner, hunter, breaker };

const eye = vec();
const course: Course = { heading: 0, pace: 0, reach: 0 };

/**
 * The mission's enemy mechs. They fill in commands like a player: no hidden bonuses. Looking, shooting, heat
 * and running away work the same for all three, and the role says whom to go for and where to walk.
 */
export const flyEnemy = (w: World, m: MechState, p: Pilot, kind: EnemyKind): MechCommands => {
  const c = p.commands;
  const role = ROLES[kind];
  release(c);
  m.target = role.target(w, m, p);
  watch(p.senses, m.target);
  if (m.target < 0) {
    c.stop = true;
    setMode(w, m, p, 'idle');
    return c;
  }

  const spec = w.config.chassis[m.chassis];
  const skill = DIFFICULTY[w.config.difficulty];
  torsoPoint(m, LAYOUTS[m.chassis].eye, eye);
  const looked = look(w, p.senses, m.id, eye, skill, GUN_HABITS.reactionJitter);

  let stance = stanceOf(m, p);
  // With nothing left to shoot, hanging back makes no sense.
  if (stance !== 'retreat' && !mainWeapon(m)) stance = 'rush';
  const rules = STANCES[stance];
  p.hot = staysHot(m, p.hot, rules);
  c.flush = m.heat > rules.flushHeat;

  if (stance === 'retreat') {
    retreat(w, m, p, spec, looked, course);
    setMode(w, m, p, 'retreat');
  } else setMode(w, m, p, role.walk(w, m, p, stance, spec, looked, course));
  // Walls are looked for from the hips, or a low one would go unseen.
  eye.x = m.pose.position.x;
  eye.y = m.pose.position.y + LAYOUTS[m.chassis].hipHeight;
  eye.z = m.pose.position.z;
  follow(w, m, c, p, spec, eye, course, looked);
  shoot(m, c, p.senses, p.hot, skill.reactionSeconds, role.openFire(m), rules.aimToleranceDeg);
  return c;
};
