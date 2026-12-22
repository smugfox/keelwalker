import { NERVE } from '../data/enemies';
import { STEP_SECONDS } from '../data/sim';
import type { MechState, SimEvent } from '../types';
import { approach, clamp } from './math';
import { teamOf } from './units';
import type { World } from './world';

/** Only the mission's enemy pilots have any. */
const hasNerve = (m: MechState): boolean => m.pilot === 'runner' || m.pilot === 'hunter' || m.pilot === 'breaker';

const shift = (m: MechState | undefined, amount: number): void => {
  if (m?.alive && hasNerve(m)) m.nerve = clamp(m.nerve + amount, 0, NERVE.max);
};

/** Reads what happened this step, from event `first` on. Then nerve drifts back to where it started. */
export const updateNerve = (w: World, first: number): void => {
  const { mechs } = w.state;
  for (let i = 0; i < w.pilots.length; i++) {
    const p = w.pilots[i];
    if (!p) continue;
    p.sinceHurt += STEP_SECONDS;
    p.sinceLanded += STEP_SECONDS;
  }
  for (let i = first; i < w.events.length; i++) feel(w, w.events.at(i));
  for (let i = 0; i < mechs.length; i++) {
    const m = mechs[i];
    if (m?.alive && hasNerve(m)) m.nerve = approach(m.nerve, NERVE.start, NERVE.returnPerSecond * STEP_SECONDS);
  }
};

const feel = (w: World, e: SimEvent): void => {
  const m = w.state.mechs[e.mech];
  if (!m) return;
  switch (e.kind) {
    case 'platingBroken':
      shift(m, NERVE.platingLost);
      break;
    case 'shutdown':
      shift(m, NERVE.shutdown);
      break;
    case 'partDestroyed':
      shift(m, lossOf(m, e.part));
      break;
    case 'mechDestroyed':
      // Losing a drone frightens nobody, or four skimmers would take a runner's nerve with them.
      for (let i = 0; i < w.state.mechs.length; i++) {
        const other = w.state.mechs[i];
        if (other && other.team === m.team) shift(other, NERVE.allyDestroyed);
      }
      break;
    case 'partDamaged':
      hurt(w, m, e.other);
      break;
  }
};

const lossOf = (m: MechState, part: SimEvent['part']): number => {
  if (part === 'leftLeg' || part === 'rightLeg') return NERVE.legLost;
  if (part !== 'leftArm' && part !== 'rightArm') return 0;
  const other = part === 'leftArm' ? m.parts.rightArm : m.parts.leftArm;
  return other.frame <= 0 ? NERVE.secondArmLost : NERVE.armLost;
};

const hurt = (w: World, m: MechState, by: number): void => {
  const team = teamOf(w, by);
  if (team === null || team === m.team) return;
  const victim = w.pilots[m.id];
  if (victim) victim.sinceHurt = 0;
  const shooter = w.pilots[by];
  if (m.team !== 'player' || !shooter || shooter.sinceLanded < NERVE.landedHitGap) return;
  shooter.sinceLanded = 0;
  shift(w.state.mechs[by], NERVE.landedHit);
};
