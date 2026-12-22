import { afterEach } from 'vitest';
import { CHASSIS } from '../src/data/chassis';
import { createPhysics } from '../src/physics/rapier';
import { createCommands } from '../src/sim/commands';
import { Sim } from '../src/sim/sim';
import type {
  ChassisId, ChassisSpec, Loadout, MechCommands, MechState, PhysicsPort, SceneSpec, SimConfig, SimEvent, StaticBox, TerrainSpec,
  UnitSpec, WeaponId,
} from '../src/types';

export const DT = 1 / 60;
export const DEG = Math.PI / 180;

const flat: TerrainSpec = { size: 1600, cells: 2, heights: new Float32Array(9) };
export const open: SceneSpec = { terrain: flat, boxes: [], pools: [] };
export const withBoxes = (...boxes: StaticBox[]): SceneSpec => ({ terrain: flat, boxes, pools: [] });

export const loadout = (left: WeaponId | null, right: WeaponId | null, chassis: ChassisId = 'trawler'): Loadout => ({
  chassis,
  mounts: {
    leftArm: left && { weapon: left, group: 0 },
    rightArm: right && { weapon: right, group: 1 },
    shoulder: null,
  },
  paint: 'grey',
});

/** A player at the origin facing -Z, unless told otherwise. */
export const unit = (u: Partial<UnitSpec> = {}): UnitSpec => ({
  team: 'player',
  loadout: loadout(null, null),
  spawn: { x: 0, y: 0, z: 0 },
  yaw: 0,
  pilot: 'commands',
  ...u,
});
/** A target that stands there, by default 60 m ahead and facing the player. */
export const dummy = (u: Partial<UnitSpec> = {}): UnitSpec =>
  unit({ team: 'enemy', spawn: { x: 0, y: 0, z: -60 }, yaw: Math.PI, pilot: 'none', ...u });

let running: PhysicsPort[] = [];
afterEach(() => {
  for (const p of running) p.dispose();
  running = [];
});

export type Orders = Partial<MechCommands>;
export const FIRE_LEFT: Orders = { fire: [true, false, false] };
export const FIRE_RIGHT: Orders = { fire: [false, true, false] };

export const start = async (
  units: UnitSpec[] = [unit()],
  scene: SceneSpec = open,
  options: { seed?: number; chassis?: Record<ChassisId, ChassisSpec> } = {},
) => {
  const physics = await createPhysics();
  running.push(physics);
  const config: SimConfig = {
    seed: options.seed ?? 1, scene, units, chassis: options.chassis ?? CHASSIS,
    mission: null, difficulty: 'normal', enemiesActive: true,
  };
  const sim = new Sim(physics, config);
  const mech = (id: number): MechState => {
    const m = sim.state.mechs[id];
    if (!m) throw new Error(`no mech ${id}`);
    return m;
  };
  /** Steps with the same commands. `orders[i]` is for mech i. Clears old events first. */
  const steps = (count: number, ...orders: Orders[]): MechState => {
    const commands = orders.map((o) => ({ ...createCommands(), ...o }));
    sim.events.clear();
    for (let i = 0; i < count; i++) sim.step(commands);
    return mech(0);
  };
  const run = (seconds: number, ...orders: Orders[]): MechState => steps(Math.round(seconds * 60), ...orders);
  /** Copies of the events since the last `steps` or `run`. */
  const events = (kind?: SimEvent['kind']): SimEvent[] =>
    Array.from({ length: sim.events.length }, (_, i) => structuredClone(sim.events.at(i))).filter(
      (e) => !kind || e.kind === kind,
    );
  /** Turns mech `id` to look exactly at a point, then lets the aim point catch up. */
  const lookAt = (id: number, yaw: number, pitch: number): void => {
    const m = mech(id);
    m.pose.torsoYaw = m.aimTargetYaw = yaw;
    m.pose.aimPitch = m.aimTargetPitch = pitch;
    steps(1);
  };
  return { sim, config, physics, mech, steps, run, events, lookAt };
};

export const weaponOf = (m: MechState, index = 0) => {
  const w = m.weapons[index];
  if (!w) throw new Error(`no weapon ${index}`);
  return w;
};

/** Plating and frame together. */
export const health = (m: MechState): number =>
  Object.values(m.parts).reduce((sum, p) => sum + p.plating + p.frame, 0);
