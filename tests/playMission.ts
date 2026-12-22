import { pumphouse } from '../src/data/mission';
import { createPhysics } from '../src/physics/rapier';
import { createCommands } from '../src/sim/commands';
import { Sim } from '../src/sim/sim';
import { DRONE_ID, OBJECTIVE_ID, type SimConfig } from '../src/types';

export interface WaveReport {
  seconds: number;
  /** Plating and frame the player lost, and what the pumphouse lost. */
  damageTaken: number;
  objectiveLost: number;
}

export interface GunReport {
  shots: number;
  hits: number;
  damage: number;
}

export interface MissionReport {
  seed: number;
  result: 'won' | 'lost' | 'unfinished';
  /** Who went down first, when lost. */
  lostTo: 'player' | 'pumphouse' | null;
  /** Of the mission clock, not real time. */
  seconds: number;
  waves: WaveReport[];
  damageTaken: number;
  playerHealthLeft: number;
  objectiveLeft: number;
  peakHeat: number;
  shutdowns: number;
  flushes: number;
  /** By who shot and with what: shots fired at the player, hits on them and the damage done. */
  guns: Record<string, GunReport>;
  /** Real milliseconds per sim step. */
  stepMean: number;
  stepP99: number;
  stepWorst: number;
}

const targetOf = (sim: Sim, id: number): number | undefined =>
  (id >= DRONE_ID ? sim.state.drones[id - DRONE_ID] : sim.state.mechs[id])?.target;

/** Plays a whole mission with the autopilot, as fast as it can. Use the seed to repeat it. */
export const playMission = async (seed: number, change: Partial<SimConfig> = {}, limitSeconds = 900): Promise<MissionReport> => {
  const physics = await createPhysics();
  const sim = new Sim(physics, { ...pumphouse(seed, true), ...change });
  const { mission, mechs } = sim.state;
  const player = mechs[0];
  if (!player) throw new Error('No player');
  const commands = [createCommands()];
  const waves: WaveReport[] = [];
  const times = new Float64Array(limitSeconds * 60);
  let steps = 0;
  let damageTaken = 0;
  let peakHeat = 0;
  let shutdowns = 0;
  let flushes = 0;
  const guns: Record<string, GunReport> = {};
  /** The shooter's kind and gun. */
  const gunOf = (id: number, weapon: string): GunReport => {
    const who = id >= DRONE_ID ? sim.state.drones[id - DRONE_ID]?.kind : mechs[id]?.pilot;
    return (guns[`${who ?? 'nobody'} ${weapon}`] ??= { shots: 0, hits: 0, damage: 0 });
  };
  let wave: WaveReport | undefined;
  while (mission.phase !== 'won' && mission.phase !== 'lost' && steps < times.length) {
    const from = performance.now();
    sim.step(commands);
    times[steps++] = performance.now() - from;
    peakHeat = Math.max(peakHeat, player.heat);
    for (let i = 0; i < sim.events.length; i++) {
      const e = sim.events.at(i);
      if (e.kind === 'waveStart') waves.push((wave = { seconds: 0, damageTaken: 0, objectiveLost: 0 }));
      if (e.kind === 'fire' && e.weapon && targetOf(sim, e.mech) !== OBJECTIVE_ID) {
        // A salvo is one shot, but every flare can hit.
        gunOf(e.mech, e.weapon).shots += e.weapon === 'flareRack' ? 5 : 1;
      }
      if (e.kind === 'impact' && e.weapon && (e.other === 0 ? e.mech > 0 && e.mech !== OBJECTIVE_ID : e.mech === 0)) gunOf(e.other, e.weapon).hits++;
      if (e.kind === 'partDamaged' && e.weapon && (e.other === 0) !== (e.mech === 0)) gunOf(e.other, e.weapon).damage += e.value;
      if (e.kind === 'droneDamaged' && e.weapon && e.other === 0) gunOf(e.other, e.weapon).damage += e.value;
      if (e.kind === 'objectiveDamaged' && wave) wave.objectiveLost += e.value;
      if (e.mech !== 0) continue;
      if (e.kind === 'shutdown') shutdowns++;
      if (e.kind === 'flush') flushes++;
      if (e.kind === 'partDamaged') {
        damageTaken += e.value;
        if (wave) wave.damageTaken += e.value;
      }
    }
    if (mission.phase === 'wave' && wave) wave.seconds += 1 / 60;
    sim.events.clear();
  }
  physics.dispose();
  const sorted = times.subarray(0, steps).slice().sort();
  const result = mission.phase === 'won' || mission.phase === 'lost' ? mission.phase : 'unfinished';
  return {
    seed,
    result,
    lostTo: result !== 'lost' ? null : player.alive ? 'pumphouse' : 'player',
    seconds: steps / 60,
    waves,
    damageTaken,
    playerHealthLeft: Object.values(player.parts).reduce((sum, p) => sum + p.plating + p.frame, 0),
    objectiveLeft: mission.objectiveHealth,
    peakHeat,
    shutdowns,
    flushes,
    guns,
    stepMean: sorted.reduce((sum, t) => sum + t, 0) / steps,
    stepP99: sorted[Math.floor(steps * 0.99)] ?? NaN,
    stepWorst: sorted[steps - 1] ?? NaN,
  };
};
