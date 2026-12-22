import type { MechCommands, MechState } from '../../types';
import type { World } from '../world';
import { flyAutopilot } from './autopilot';
import { flyEnemy } from './enemy';
import type { Pilot } from './pilot';
import { flySlowGunner } from './slowGunner';

export { PILOT_STATES, createPilot, type Pilot, type PilotMode } from './pilot';

/** The commands of a mech that flies itself, or null if nobody is at the controls. */
export const fly = (w: World, m: MechState, p: Pilot): MechCommands | null => {
  switch (m.pilot) {
    case 'slowGunner':
      return flySlowGunner(w, m, p);
    case 'runner':
    case 'hunter':
    case 'breaker':
      return flyEnemy(w, m, p, m.pilot);
    case 'autopilot':
      return flyAutopilot(w, m, p);
    case 'commands':
    case 'none':
      return null;
  }
};
