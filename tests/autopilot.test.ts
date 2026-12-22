import { describe, expect, it } from 'vitest';
import { PUMPHOUSE, pumphouse } from '../src/data/mission';
import { createPhysics } from '../src/physics/rapier';
import { createCommands } from '../src/sim/commands';
import { Sim } from '../src/sim/sim';
import type { SimEvent } from '../src/types';
import { heal } from './missionHelpers';
import { playMission } from './playMission';

/** From the performance budget in docs/SPEC.md. */
const BUDGET_MS = 3;

/** Plays until the mission is over. */
const record = async (seed: number) => {
  const physics = await createPhysics();
  const sim = new Sim(physics, pumphouse(seed, true));
  const log: SimEvent[] = [];
  const { mission } = sim.state;
  while (mission.phase !== 'won' && mission.phase !== 'lost' && sim.state.tick < 60 * 900) {
    sim.step([]);
    for (let i = 0; i < sim.events.length; i++) if (sim.events.at(i).kind !== 'footfall') log.push(structuredClone(sim.events.at(i)));
    sim.events.clear();
  }
  const state = structuredClone(sim.state);
  physics.dispose();
  return { state, log };
};

describe('a whole mission', () => {
  it('is identical for the same seed, and not for another', async () => {
    const a = await record(1);
    expect(a.log.filter((e) => e.kind === 'waveStart').length).toBeGreaterThan(1);
    expect(a.log.at(-1)?.kind).toBe('missionEnd');
    expect(await record(1)).toEqual(a);
    expect((await record(2)).log).not.toEqual(a.log);
  }, 30_000);

  it('can be won, and always comes to an end', async () => {
    const reports = [];
    for (let seed = 1; seed <= 10; seed++) reports.push(await playMission(seed));
    expect(reports.filter((r) => r.result === 'unfinished')).toHaveLength(0);
    const won = reports.filter((r) => r.result === 'won');
    expect(won.length).toBeGreaterThanOrEqual(3);
    for (const r of won) expect(r.waves).toHaveLength(PUMPHOUSE.waves.length);
  }, 60_000);
});

describe('autopilot', () => {
  const setUp = async () => {
    const physics = await createPhysics();
    const sim = new Sim(physics, pumphouse(1, true));
    const player = sim.state.mechs[0];
    if (!player) throw new Error('no player');
    const run = (seconds: number, each?: () => void): void => {
      for (let i = 0; i < seconds * 60; i++) {
        sim.step([]);
        each?.();
      }
    };
    return { physics, sim, player, run };
  };

  it('ignores the commands of the player', async () => {
    const { physics, sim, player } = await setUp();
    const full = { ...createCommands(), throttle: -1, turn: 1, fire: [true, true, true] as [boolean, boolean, boolean] };
    for (let i = 0; i < 120; i++) sim.step([full]);
    expect(player.weapons.every((w) => w.cooldown === 0)).toBe(true);
    expect(player.throttle).toBeGreaterThanOrEqual(0);
    physics.dispose();
  });

  it('walks to the pad between waves when it needs it', async () => {
    const { physics, player, run } = await setUp();
    player.parts.hull.plating = 40;
    run(7.5);
    const { x, z, radius } = PUMPHOUSE.pad;
    expect(Math.hypot(player.pose.position.x - x, player.pose.position.z - z)).toBeLessThan(radius);
    expect(player.repairing).toBe(true);
    expect(player.parts.hull.plating).toBeGreaterThan(41);
    physics.dispose();
  });

  it('uses coolant when it gets hot, and keeps out of shutdowns', async () => {
    const { physics, sim, player, run } = await setUp();
    let shutdowns = 0;
    run(90, () => {
      heal(player);
      for (let i = 0; i < sim.events.length; i++) if (sim.events.at(i).kind === 'shutdown' && sim.events.at(i).mech === 0) shutdowns++;
      sim.events.clear();
    });
    expect(shutdowns).toBe(0);
    player.heat = 90;
    const { flushCharges } = player;
    run(0.1);
    expect(player.flushCharges).toBe(flushCharges - 1);
    physics.dispose();
  });
});

it('steps a full wave 3 well within the budget', async () => {
  const physics = await createPhysics();
  const config = pumphouse(1, true);
  const last = PUMPHOUSE.waves.at(-1);
  if (!last) throw new Error('no waves');
  const sim = new Sim(physics, { ...config, mission: { ...PUMPHOUSE, waves: [last], openingSeconds: 1 } });
  const times: number[] = [];
  const shooters = new Set<number>();
  for (let i = 0; i < 5400; i++) {
    // Nobody is allowed to die or run dry.
    for (const m of sim.state.mechs) {
      heal(m);
      for (const w of m.weapons) if (w.ammo !== null) w.ammo = 20;
    }
    for (const d of sim.state.drones) d.health = 1000;
    sim.state.mission.objectiveHealth = 400;
    sim.events.clear();
    const from = performance.now();
    sim.step([]);
    if (i >= 900) times.push(performance.now() - from);
    for (let e = 0; e < sim.events.length; e++) if (sim.events.at(e).kind === 'fire') shooters.add(sim.events.at(e).mech);
  }
  physics.dispose();
  expect(sim.state.mechs.length + sim.state.drones.length).toBe(6);
  expect(sim.state.mechs.every((m) => m.alive) && sim.state.drones.every((d) => d.alive)).toBe(true);
  expect(shooters.size).toBe(6);
  times.sort((a, b) => a - b);
  const mean = times.reduce((sum, t) => sum + t, 0) / times.length;
  const at = (share: number): string => (times[Math.floor(times.length * share)] ?? NaN).toFixed(3);
  console.warn(`sim step, wave 3: mean ${mean.toFixed(3)} ms, median ${at(0.5)}, p99 ${at(0.99)}, max ${at(0.9999)}`);
  expect(mean).toBeLessThan(BUDGET_MS);
  expect(times[Math.floor(times.length * 0.99)]).toBeLessThan(BUDGET_MS);
});
