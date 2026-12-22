import { DRONES } from '../data/drones';
import { DRONE_ID, OBJECTIVE_ID, type DroneState, type Team, type Vec3 } from '../types';
import { direction, partCenter, turned } from './frames';
import { copyVec } from './math';
import type { World } from './world';

/** Look-ups that work for any unit id: a mech, a drone or the objective. */

export const isDrone = (id: number): boolean => id >= DRONE_ID && id < OBJECTIVE_ID;

export const droneOf = (w: World, id: number): DroneState | undefined =>
  isDrone(id) ? w.state.drones[id - DRONE_ID] : undefined;

export const isAlive = (w: World, id: number): boolean => {
  if (id === OBJECTIVE_ID) return w.state.mission.objectiveHealth > 0;
  return (isDrone(id) ? w.state.drones[id - DRONE_ID] : w.state.mechs[id])?.alive ?? false;
};

/** Drones are always the enemy's, and the objective the player's. null for the world. */
export const teamOf = (w: World, id: number): Team | null => {
  if (id === OBJECTIVE_ID) return 'player';
  return isDrone(id) ? 'enemy' : (w.state.mechs[id]?.team ?? null);
};

/** The next living mech or drone against `team` after id `after`, or -1. Start from -1. */
export const nextFoe = (w: World, team: Team, after: number): number => {
  const { mechs, drones } = w.state;
  for (let i = after + 1; i < mechs.length; i++) {
    const m = mechs[i];
    if (m?.alive && m.team !== team) return i;
  }
  if (team === 'enemy') return -1;
  for (let i = Math.max(0, after + 1 - DRONE_ID); i < drones.length; i++) if (drones[i]?.alive) return DRONE_ID + i;
  return -1;
};

/** The middle of what there is to shoot at: a mech's hull, or the one box of the others. False if there is no such unit. */
export const unitCenter = (w: World, id: number, out: Vec3): boolean => {
  if (id === OBJECTIVE_ID) {
    const objective = w.config.mission?.objective;
    if (objective) copyVec(objective.box.center, out);
    return objective !== undefined;
  }
  const drone = droneOf(w, id);
  if (drone) turned(drone.position, drone.yaw, DRONES[drone.kind].box.center, out);
  const mech = drone ? undefined : w.state.mechs[id];
  if (mech) partCenter(mech, 'hull', out);
  return drone !== undefined || mech !== undefined;
};

/** Over the ground. */
export const unitVelocity = (w: World, id: number, out: Vec3): void => {
  const drone = droneOf(w, id);
  const mech = drone ? undefined : w.state.mechs[id];
  direction(drone?.yaw ?? mech?.pose.legYaw ?? 0, 0, out);
  const speed = drone?.speed ?? mech?.speed ?? 0;
  out.x *= speed;
  out.z *= speed;
};
