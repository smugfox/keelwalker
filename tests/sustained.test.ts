import { describe, expect, it } from 'vitest';
import { PLAYER_LOADOUT } from '../src/data/mission';
import { HEAT, SUSTAINED_FIRE } from '../src/data/rules';
import { createPhysics } from '../src/physics/rapier';
import { Sim } from '../src/sim/sim';
import {
  precomputeSustainedFire, runSustainedFire, sustainedConfig, sustainedFire, testLoadout, weaponSets,
} from '../src/sim/sustained';
import type { Loadout, MountFit, WeaponId } from '../src/types';

const swap = (loadout: Loadout, mount: keyof Loadout['mounts'], weapon: WeaponId | null): Loadout => ({
  ...loadout,
  mounts: { ...loadout.mounts, [mount]: weapon && { weapon, group: loadout.mounts[mount]?.group ?? 0 } },
});

/** Timings are measured in the first test, while nothing has been worked out yet. */
describe('sustained fire', () => {
  it('is quick once warmed up', () => {
    let from = performance.now();
    sustainedFire(PLAYER_LOADOUT);
    const cold = performance.now() - from;
    from = performance.now();
    precomputeSustainedFire();
    const all = performance.now() - from;
    const sets = weaponSets();
    from = performance.now();
    const calls = 10_000;
    for (let i = 0; i < calls; i++) {
      const weapons = sets[i % sets.length] ?? [];
      // Mount order turned round, to miss any shortcut that only works on the sorted order.
      sustainedFire(testLoadout(weapons.slice().reverse()));
    }
    const warm = (performance.now() - from) / calls;
    console.warn(`sustained fire: cold ${cold.toFixed(1)} ms, all ${sets.length} sets ${all.toFixed(0)} ms, warm ${(warm * 1000).toFixed(2)} us a call`);
    expect(warm).toBeLessThan(0.5);
    // Generous, for slow test machines: the lab can work these out when it opens.
    expect(all).toBeLessThan(3000);
  });

  it('covers 45 sets of weapons', () => {
    const sets = weaponSets();
    expect(sets).toHaveLength(45);
    expect(new Set(sets.map((s) => s.slice().sort().join('+'))).size).toBe(45);
  });

  it('gives the numbers of the design', () => {
    const base = sustainedFire(PLAYER_LOADOUT);
    expect(base.secondsToShutdown).toBeCloseTo(15.0, 1);
    expect(base.peakHeat).toBe(HEAT.max);
    expect(sustainedFire(swap(PLAYER_LOADOUT, 'rightArm', 'needleArray')).secondsToShutdown).toBeCloseTo(9.4, 1);
    expect(sustainedFire(swap(PLAYER_LOADOUT, 'shoulder', 'depthMortar')).secondsToShutdown).toBeCloseTo(18.1, 1);
    const cool = sustainedFire(swap(PLAYER_LOADOUT, 'leftArm', null));
    expect(cool.secondsToShutdown).toBeNull();
    expect(cool.peakHeat).toBeGreaterThan(30);
    expect(cool.peakHeat).toBeLessThan(34);
    expect(cool.firstDry).toEqual({ weapon: 'deckGun', seconds: 75 });
  });

  it('traces heat every sample over the first stretch, or up to the shutdown', () => {
    const per = Math.round(SUSTAINED_FIRE.traceSeconds / SUSTAINED_FIRE.sampleSeconds);
    const cool = sustainedFire(swap(PLAYER_LOADOUT, 'leftArm', null));
    expect(cool.heatTrace).toHaveLength(per + 1);
    expect(cool.heatTrace[0]).toBe(0);
    const base = sustainedFire(PLAYER_LOADOUT);
    const shutdown = base.secondsToShutdown ?? 0;
    expect(base.heatTrace).toHaveLength(Math.floor(shutdown / SUSTAINED_FIRE.sampleSeconds) + 1);
    expect(Math.max(...base.heatTrace)).toBeLessThan(HEAT.max);
    expect(Math.max(...base.heatTrace)).toBeGreaterThan(HEAT.warningAt);
  });

  it('does not depend on the chassis, mount order, fire groups or paint', () => {
    const base = sustainedFire(PLAYER_LOADOUT);
    const mixed: Loadout = {
      chassis: 'icebreaker',
      mounts: {
        leftArm: { weapon: 'deckGun', group: 2 },
        rightArm: { weapon: 'arcCutter', group: 2 },
        shoulder: { weapon: 'flareRack', group: 0 } satisfies MountFit,
      },
      paint: 'soot',
    };
    expect(sustainedFire(mixed)).toBe(base);
  });

  it('gives nothing for an empty loadout', () => {
    const empty = sustainedFire(testLoadout([]));
    expect(empty.secondsToShutdown).toBeNull();
    expect(empty.peakHeat).toBe(0);
    expect(empty.firstDry).toBeNull();
  });

  it('is what the full sim on the real physics gives, for every set', async () => {
    for (const weapons of weaponSets()) {
      const name = weapons.join('+');
      const kept = sustainedFire(testLoadout(weapons));
      const onRapier = async (order: WeaponId[]) => {
        const physics = await createPhysics();
        const result = runSustainedFire(new Sim(physics, sustainedConfig(order)));
        physics.dispose();
        return result;
      };
      // The test fits the weapons sorted, so this is the very same run.
      const real = await onRapier(weapons.slice().sort());
      // In another mount order the heat adds up in another order, and only the last bits of it change.
      const turned = await onRapier(weapons.slice().reverse());
      expect(kept, name).toEqual(real);
      expect(turned.secondsToShutdown, name).toBe(kept.secondsToShutdown);
      expect(turned.firstDry, name).toEqual(kept.firstDry);
      expect(turned.heatTrace.length, name).toBe(kept.heatTrace.length);
      turned.heatTrace.forEach((h, i) => expect(h, name).toBeCloseTo(kept.heatTrace[i] ?? NaN, 9));
    }
  }, 30_000);

  it('does not let a caller change what is kept', () => {
    const r = sustainedFire(PLAYER_LOADOUT);
    expect(Object.isFrozen(r) && Object.isFrozen(r.heatTrace)).toBe(true);
  });
});
