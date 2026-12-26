import type { MechState, MountId, PhysicsPort, SimConfig, SimState } from '../types';
import type { EventQueue } from './events';
import type { HitQueue } from './hits';
import type { MechMemory } from './mech';
import type { DroneMind } from './drones';
import type { Pilot } from './pilots';
import type { Rng } from './rng';

/** What the rule modules share. One per Sim. */
export interface World {
  readonly state: SimState;
  readonly events: EventQueue;
  readonly physics: PhysicsPort;
  readonly config: SimConfig;
  /** Same index as state.mechs. */
  readonly memory: MechMemory[];
  readonly pilots: Pilot[];
  /** Same index as state.drones. */
  readonly minds: DroneMind[];
  /** For new pilots and drones. Each takes a fork. */
  readonly rng: Rng;
  /** For the spread of the guns. */
  readonly shotRng: Rng;
  /** Hits found this step. Applied together, so the order of mechs never decides who shoots first. */
  readonly hits: HitQueue;
  /** By projectile slot: the mount and shot it came from, as in SimEvent. */
  readonly flying: { mount: MountId | null; shot: number }[];
  /** The id the next shot of a mech's weapon gets. */
  nextShot: number;
}

export const memoryOf = (w: World, m: MechState): MechMemory => {
  const memory = w.memory[m.id];
  if (!memory) throw new Error(`No memory for mech ${m.id}`);
  return memory;
};
