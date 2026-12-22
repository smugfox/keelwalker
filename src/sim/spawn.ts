import { type ChassisSpec, DRONE_ID, type DroneKind, type MechState, type UnitSpec, type Vec3 } from '../types';
import { DRONES } from '../data/drones';
import { createDrone, createMind } from './drones';
import { createMech, createMemory } from './mech';
import { createPilot } from './pilots';
import type { World } from './world';

/** Puts a mech on the field, with the next free id. */
export const addMech = (w: World, unit: UnitSpec): MechState => {
  const spec: ChassisSpec = w.config.chassis[unit.loadout.chassis];
  const m = createMech(w.state.mechs.length, unit, spec);
  w.state.mechs.push(m);
  w.memory.push(createMemory(m.weapons.length));
  w.pilots.push(createPilot(w.rng.fork()));
  w.physics.addMover(m.id, spec.radius, spec.height, m.pose.position);
  return m;
};

export const addDrone = (w: World, kind: DroneKind, at: Readonly<Vec3>, yaw: number): number => {
  const d = createDrone(DRONE_ID + w.state.drones.length, kind, at, yaw);
  w.state.drones.push(d);
  w.minds.push(createMind(w.rng.fork(), d));
  w.physics.addMover(d.id, DRONES[kind].radius, DRONES[kind].height, d.position);
  return d.id;
};
