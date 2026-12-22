import type { MechCommands, MechState } from '../../types';
import type { World } from '../world';
import { type Pilot, release } from './pilot';
export const flyAutopilot = (_w: World, _m: MechState, p: Pilot): MechCommands => {
  release(p.commands);
  return p.commands;
};
