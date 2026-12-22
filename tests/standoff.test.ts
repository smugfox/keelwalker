import { describe, expect, it } from 'vitest';
import { PUMPHOUSE, pumphouse } from '../src/data/mission';
import { terrainHeight } from '../src/data/terrain';
import type { WaveSpec } from '../src/types';
import { heal, play } from './missionHelpers';

/** The real map with one wave, against a player who stands still and can't be hurt for good. */
const parked = async (seed: number, wave: WaveSpec, x: number, z: number) => {
  const config = pumphouse(seed);
  const [me] = config.units;
  if (!me) throw new Error('no player');
  const y = terrainHeight(config.scene.terrain, x, z);
  return play({ ...config, mission: { ...PUMPHOUSE, openingSeconds: 1, waves: [wave] }, units: [{ ...me, spawn: { x, y, z } }] });
};

describe('against a player who stays put', () => {
  it.each([[0, -34], [0, 16], [-24, 0]])('every hunter gets its shots in, with the player at %i, %i', async (x, z) => {
    for (const seed of [1, 2]) {
      const { run, mech, events } = await parked(seed, { mechs: ['hunter', 'hunter'], drones: [] }, x, z);
      run(100, {}, () => heal(mech(0)));
      for (const id of [1, 2]) expect(events('fire').filter((e) => e.mech === id).length, `hunter ${id}, seed ${seed}`).toBeGreaterThan(3);
    }
  }, 30_000);

  it('no runner stays stuck, however often two of them meet', async () => {
    for (const seed of [1, 2, 3]) {
      const { run, sim, mech } = await parked(seed, { mechs: ['runner', 'runner'], drones: [] }, 0, 60);
      const still = [0, 0, 0];
      let longest = 0;
      run(90, {}, () => {
        for (const m of sim.state.mechs) heal(m);
        for (const id of [1, 2]) {
          const m = sim.state.mechs[id];
          if (!m) continue;
          still[id] = Math.abs(m.speed) < 0.5 && !m.shutdown ? (still[id] ?? 0) + 1 / 60 : 0;
          longest = Math.max(longest, still[id] ?? 0);
        }
      });
      expect(mech(1).alive && mech(2).alive).toBe(true);
      expect(longest, `seed ${seed}`).toBeLessThan(4);
    }
  }, 30_000);
});
