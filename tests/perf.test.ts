import { expect, it } from 'vitest';
import { TEST_SCENE } from '../src/data/testScene';
import { terrainHeight } from '../src/data/terrain';
import { createCommands } from '../src/sim/commands';
import { dummy, loadout, start, unit } from './helpers';

/** From the performance budget in docs/SPEC.md. */
const BUDGET_MS = 3;

it('steps six fighting mechs well within the budget', async () => {
  const guns = loadout('arcCutter', 'deckGun');
  const enemies = [0, 1, 2, 3, 4].map((i) => {
    const x = Math.sin(i * 1.3) * 110;
    const z = Math.cos(i * 1.3) * 110;
    return dummy({ pilot: 'slowGunner', loadout: guns, spawn: { x, y: terrainHeight(TEST_SCENE.terrain, x, z), z } });
  });
  const { sim, mech } = await start([unit({ loadout: guns }), ...enemies], TEST_SCENE);
  const commands = [{ ...createCommands(), throttle: 0.2, turn: 0.4, aimYaw: 0.01 }];
  commands[0]?.fire.fill(true);
  const times: number[] = [];
  const shooters = new Set<number>();
  for (let i = 0; i < 3600; i++) {
    // Nobody is allowed to die or run dry.
    for (let id = 0; id < 6; id++) {
      const m = mech(id);
      for (const p of Object.values(m.parts)) p.plating = p.maxPlating;
      for (const w of m.weapons) if (w.ammo !== null) w.ammo = 20;
    }
    sim.events.clear();
    const from = performance.now();
    sim.step(commands);
    if (i >= 600) times.push(performance.now() - from);
    for (let e = 0; e < sim.events.length; e++) if (sim.events.at(e).kind === 'fire') shooters.add(sim.events.at(e).mech);
  }
  expect(sim.state.mechs.every((m) => m.alive)).toBe(true);
  expect(shooters.size).toBe(6);
  times.sort((a, b) => a - b);
  const at = (share: number): string => (times[Math.floor(times.length * share)] ?? NaN).toFixed(3);
  const mean = times.reduce((sum, t) => sum + t, 0) / times.length;
  console.warn(`sim step, 6 mechs: mean ${mean.toFixed(3)} ms, median ${at(0.5)}, p99 ${at(0.99)}, max ${at(0.9999)}`);
  expect(mean).toBeLessThan(BUDGET_MS);
});
