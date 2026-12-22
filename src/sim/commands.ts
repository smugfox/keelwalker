import type { MechCommands } from '../types';

export const createCommands = (): MechCommands => ({
  throttle: 0,
  stop: false,
  turn: 0,
  aimYaw: 0,
  aimPitch: 0,
  recenter: false,
  fire: [false, false, false],
  flush: false,
  override: false,
});
