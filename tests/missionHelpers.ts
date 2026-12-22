import { afterEach } from 'vitest';
import { CHASSIS } from '../src/data/chassis';
import { PUMPHOUSE } from '../src/data/mission';
import { createPhysics } from '../src/physics/rapier';
import { createCommands } from '../src/sim/commands';
import { Sim } from '../src/sim/sim';
import {
  DRONE_ID, type DroneState, type Loadout, type MechState, type MissionSpec, type PhysicsPort, type SimConfig, type SimEvent, type WeaponId,
  type WaveSpec,
} from '../src/types';
import { type Orders, open, unit } from './helpers';

let running: PhysicsPort[] = [];
afterEach(() => {
  for (const p of running) p.dispose();
  running = [];
});

/** One weapon on the shoulder, in fire group 2. */
export const shoulder = (weapon: WeaponId, chassis: Loadout['chassis'] = 'trawler'): Loadout => ({
  chassis,
  mounts: { leftArm: null, rightArm: null, shoulder: { weapon, group: 2 } },
  paint: 'grey',
});
export const FIRE_SHOULDER: Orders = { fire: [false, false, true] };

/**
 * A mission on flat ground that starts on the first step, with the pumphouse out of the way at x = 300 and a
 * spawn 100 m ahead of the player.
 */
export const mission = (waves: WaveSpec[], change: Partial<MissionSpec> = {}): MissionSpec => ({
  ...PUMPHOUSE,
  waves,
  openingSeconds: 1 / 60,
  objective: { health: 400, box: { center: { x: 300, y: 6, z: 0 }, half: { x: 13, y: 8, z: 9 }, yaw: 0 } },
  pad: { ...PUMPHOUSE.pad, x: 200, z: 60 },
  spawns: [{ x: 0, z: -100 }, { x: 40, z: -100 }, { x: -40, z: -100 }, { x: 80, z: -100 }, { x: -80, z: -100 }],
  ...change,
});

export const play = async (change: Partial<SimConfig> = {}) => {
  const physics = await createPhysics();
  running.push(physics);
  const config: SimConfig = {
    seed: 1, scene: open, units: [unit()], chassis: CHASSIS, mission: null, difficulty: 'normal', enemiesActive: true, ...change,
  };
  const sim = new Sim(physics, config);
  const mech = (id: number): MechState => {
    const m = sim.state.mechs[id];
    if (!m) throw new Error(`no mech ${id}`);
    return m;
  };
  const drone = (index: number): DroneState => {
    const d = sim.state.drones[index];
    if (!d) throw new Error(`no drone ${DRONE_ID + index}`);
    return d;
  };
  /** Steps with the player's orders. Clears old events first. `each` runs after every step. */
  const steps = (count: number, orders: Orders = {}, each?: () => void): void => {
    const commands = [{ ...createCommands(), ...orders }];
    sim.events.clear();
    for (let i = 0; i < count; i++) {
      sim.step(commands);
      each?.();
    }
  };
  const run = (seconds: number, orders: Orders = {}, each?: () => void): void => steps(Math.round(seconds * 60), orders, each);
  const events = (kind?: SimEvent['kind']): SimEvent[] =>
    Array.from({ length: sim.events.length }, (_, i) => structuredClone(sim.events.at(i))).filter((e) => !kind || e.kind === kind);
  /** Turns the player's guns to a point at once, and lets the aim point catch up. */
  const aimAt = (x: number, y: number, z: number): void => {
    const m = mech(0);
    const eye = { x: 0, y: 5.8 + 3.6, z: -2.4 };
    const { position } = m.pose;
    m.pose.torsoYaw = m.aimTargetYaw = Math.atan2(position.x - x, position.z - z) - m.pose.legYaw;
    m.pose.aimPitch = m.aimTargetPitch = Math.atan2(y - position.y - eye.y, Math.hypot(x - position.x, z - position.z) + eye.z);
    steps(1);
  };
  return { sim, config, mech, drone, steps, run, events, aimAt };
};

/** Nobody can be hurt for good. */
export const heal = (m: MechState): void => {
  for (const p of Object.values(m.parts)) {
    p.plating = p.maxPlating;
    p.frame = p.maxFrame;
  }
};
