import type { MechState, PhysicsPort, SimConfig, SimState } from '../types';
import type { EventQueue } from './events';
import type { HitQueue } from './hits';
import type { MechMemory } from './mech';

/** What the rule modules share. One per Sim. */
export interface World {
  readonly state: SimState;
  readonly events: EventQueue;
  readonly physics: PhysicsPort;
  readonly config: SimConfig;
  /** Same index as state.mechs. */
  readonly memory: readonly MechMemory[];
  /** Hits found this step. Applied together, so the order of mechs never decides who shoots first. */
  readonly hits: HitQueue;
}

export const memoryOf = (w: World, m: MechState): MechMemory => {
  const memory = w.memory[m.id];
  if (!memory) throw new Error(`No memory for mech ${m.id}`);
  return memory;
};
