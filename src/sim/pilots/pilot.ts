import { GUN_HABITS } from '../../data/pilots';
import type { MechCommands, MechState } from '../../types';
import { createCommands } from '../commands';
import { copyVec } from '../math';
import type { Rng } from '../rng';
import type { World } from '../world';
import { type Rhythm, createRhythm } from './rhythm';
import { type Senses, createSenses } from './senses';

/** The `value` of a pilotState event is an index into this list. */
export const PILOT_STATES = [
  'idle', 'approach', 'strafe', 'backOff', 'cool',
  /** Circling at its own distance, on the way to the target's back. */
  'circle',
  /** Sure of itself: closes in and fires hotter. */
  'rush',
  /** Out from behind cover to shoot. */
  'peek',
  /** Behind cover, or on the way there. */
  'cover',
  /** Out of the fight until it has cooled down and found its nerve again. */
  'retreat',
  /** Walking at the pumphouse, or shooting at it. */
  'assault',
  /** The same, but busy with whoever hit it. */
  'turnedOn',
  /** The autopilot, on the pad or on the way there. */
  'repair',
] as const;
export type PilotMode = (typeof PILOT_STATES)[number];

/** What a pilot knows and wants. The parts below `side` are used by some kinds and not by others. */
export interface Pilot {
  readonly commands: MechCommands;
  readonly senses: Senses;
  readonly rhythm: Rhythm;
  mode: PilotMode;
  /** Holds its fire to cool down. */
  hot: boolean;
  /** Which way it walks around the target and around walls. */
  side: 1 | -1;

  /** Slow gunner: what its legs are doing, and the wall it is walking along. */
  move: 'approach' | 'strafe' | 'backOff';
  avoidTime: number;
  avoidHeading: number;

  /** How far off its wanted heading it walks to get past something, radians, and on which side. */
  detour: number;
  detourSide: 1 | -1;
  detourLooks: number;
  /** Index of the scene box it hides behind, or -1. */
  cover: number;
  /** Seconds it has wanted to shoot from its cover without a sight of its target, and seconds left without cover. */
  blind: number;
  open: number;
  /** Seconds it has been pushing against something. */
  stuck: number;
  /** Lost its nerve, and stays away until it's back. */
  retreating: boolean;
  /** Since a foe last hit it, and since it last landed a hit that counted. */
  sinceHurt: number;
  sinceLanded: number;
  /** Until it uses its flares again. */
  flareTime: number;
  /** Seconds until it thinks about its choice of target or place again. */
  rethink: number;

  /** The autopilot: seconds without a sight of its target and until it turns round, and what it's busy with. */
  unseen: number;
  turnTime: number;
  repairing: boolean;
  returning: boolean;
}

export const createPilot = (rng: Rng): Pilot => ({
  commands: createCommands(),
  senses: createSenses(rng),
  rhythm: createRhythm(),
  mode: 'idle',
  hot: false,
  side: rng.next() < 0.5 ? -1 : 1,
  move: 'approach',
  avoidTime: 0,
  avoidHeading: 0,
  detour: 0,
  detourSide: 1,
  detourLooks: 0,
  cover: -1,
  blind: 0,
  open: 0,
  stuck: 0,
  retreating: false,
  sinceHurt: Infinity,
  sinceLanded: Infinity,
  flareTime: 0,
  rethink: 0,
  unseen: 0,
  turnTime: 0,
  repairing: false,
  returning: false,
});

/** About 1, for the times between second thoughts. */
export const jittered = (p: Pilot): number => p.senses.rng.range(1 - GUN_HABITS.rethinkJitter, 1 + GUN_HABITS.rethinkJitter);

/** Lets go of everything. The throttle stays where it was, as it does for a player. */
export const release = (c: MechCommands): void => {
  c.throttle = c.turn = c.aimYaw = c.aimPitch = 0;
  c.stop = c.flush = c.override = c.recenter = false;
  c.fire[0] = c.fire[1] = c.fire[2] = false;
};

export const setMode = (w: World, m: MechState, p: Pilot, mode: PilotMode): void => {
  if (p.mode === mode) return;
  p.mode = mode;
  const e = w.events.push('pilotState', w.state.tick, m.id);
  e.other = m.target;
  copyVec(m.pose.position, e.position);
  e.value = PILOT_STATES.indexOf(mode);
};
