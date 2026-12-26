import { describe, expect, it } from 'vitest';
import { PUMPHOUSE, pumphouse } from '../src/data/mission';
import { HEAT } from '../src/data/rules';
import { WEAPONS } from '../src/data/weapons';
import { createPhysics } from '../src/physics/rapier';
import { Sim } from '../src/sim/sim';
import { MissionTallyCounter } from '../src/sim/tally';
import type { Loadout, MechState, MissionTally } from '../src/types';
import { dummy, health, start, unit } from './helpers';

const fitted: Loadout = {
  chassis: 'trawler',
  mounts: {
    leftArm: { weapon: 'arcCutter', group: 0 },
    rightArm: { weapon: 'deckGun', group: 1 },
    shoulder: { weapon: 'flareRack', group: 2 },
  },
  paint: 'olive',
};
const ALL = { fire: [true, true, true] as [boolean, boolean, boolean] };

/** A target that soaks up everything without falling. */
const tough = (m: MechState): void => {
  for (const p of Object.values(m.parts)) {
    p.plating = p.maxPlating = 5000;
    p.frame = p.maxFrame = 5000;
  }
};

describe('mission tally', () => {
  it('counts shots, hits and damage by mount', async () => {
    const game = await start([unit({ loadout: fitted }), dummy()]);
    const target = game.mech(1);
    tough(target);
    const before = health(target);
    const counter = new MissionTallyCounter(game.sim.state);
    // Long enough for a lock, three cutter burns, three slugs and two salvos, short of a shutdown.
    game.run(11, ALL);
    counter.add(game.sim.events, game.sim.state);
    const t = counter.tally();
    const player = game.mech(0);
    expect(player.shutdown).toBe(false);
    expect(t.weapons.map((w) => [w.mount, w.weapon])).toEqual([
      ['leftArm', 'arcCutter'],
      ['rightArm', 'deckGun'],
      ['shoulder', 'flareRack'],
    ]);
    const [cutter, gun, rack] = t.weapons;
    expect(cutter?.fired).toBe(3);
    expect(gun?.fired).toBe(3);
    expect(gun?.fired).toBe((WEAPONS.deckGun.ammo ?? 0) - (player.weapons[1]?.ammo ?? 0));
    // A flare at a time: two salvos of five.
    expect(rack?.fired).toBe((WEAPONS.flareRack.ammo ?? 0) - (player.weapons[2]?.ammo ?? 0));
    expect(rack?.fired).toBe(10);
    // A target standing still, 60 m off: everything lands, once a shot, apart from flares still in the air.
    expect(cutter?.hit).toBe(cutter?.fired);
    expect(gun?.hit).toBe(gun?.fired);
    expect(rack?.hit).toBeGreaterThan(0);
    expect(rack?.hit).toBeLessThanOrEqual(rack?.fired ?? 0);
    const dealt = t.weapons.reduce((sum, w) => sum + w.damage, 0);
    expect(dealt).toBeCloseTo(before - health(target), 6);
    expect(cutter?.damage).toBeCloseTo(3 * WEAPONS.arcCutter.damage, 6);
    expect(gun?.damage).toBeCloseTo(3 * WEAPONS.deckGun.damage, 6);
    expect(rack?.damage).toBeCloseTo((rack?.hit ?? 0) * WEAPONS.flareRack.damage, 6);
  });

  it('counts a mortar shell once, however many parts it splashes', async () => {
    const game = await start([
      unit({ loadout: { ...fitted, mounts: { leftArm: null, rightArm: null, shoulder: { weapon: 'depthMortar', group: 0 } } } }),
      dummy(),
    ]);
    tough(game.mech(1));
    const counter = new MissionTallyCounter(game.sim.state);
    game.run(4, { fire: [true, false, false] });
    const parts = new Set<string>();
    for (let i = 0; i < game.sim.events.length; i++) {
      const e = game.sim.events.at(i);
      if (e.kind === 'partDamaged' && e.mech === 1) parts.add(e.part ?? '');
    }
    counter.add(game.sim.events, game.sim.state);
    const [mortar] = counter.tally().weapons;
    expect(parts.size).toBeGreaterThan(1);
    expect(mortar).toMatchObject({ weapon: 'depthMortar', fired: 1, hit: 1 });
  });

  it("counts the player's heat trouble, and nothing of the enemy's", async () => {
    const game = await start([unit({ loadout: fitted }), dummy({ loadout: fitted, pilot: 'commands' })]);
    tough(game.mech(0));
    tough(game.mech(1));
    const counter = new MissionTallyCounter(game.sim.state);
    // Both fire at each other until they shut down; then the player overrides and flushes.
    game.run(16, ALL, ALL);
    counter.add(game.sim.events, game.sim.state);
    expect(game.mech(0).shutdown).toBe(true);
    expect(game.mech(1).shutdown).toBe(true);
    game.steps(1, { override: true });
    counter.add(game.sim.events, game.sim.state);
    game.steps(1, { flush: true });
    counter.add(game.sim.events, game.sim.state);
    const t = counter.tally();
    expect(t).toMatchObject({ shutdowns: 1, overrides: 1, coolantUsed: 1, coolantMax: HEAT.flushCharges });
    // Cutter burns at 0, 4.5, 9 and 13.5 s, before the shutdown at 15 s. The enemy's are not among them.
    expect(t.weapons[0]?.fired).toBe(4);
  });

  it('adds up a whole Pumphouse played by the autopilot', async () => {
    const tallies: MissionTally[] = [];
    for (const seed of [1, 2, 3]) {
      const physics = await createPhysics();
      const sim = new Sim(physics, pumphouse(seed, true));
      const counter = new MissionTallyCounter(sim.state);
      const { mission } = sim.state;
      let fires = 0;
      while (mission.phase !== 'won' && mission.phase !== 'lost' && sim.state.tick < 60 * 900) {
        // A few steps a batch, as the game loop may give it.
        for (let i = 0; i < 1 + (sim.state.tick % 3); i++) sim.step([]);
        for (let i = 0; i < sim.events.length; i++) if (sim.events.at(i).kind === 'fire' && sim.events.at(i).mech === 0) fires++;
        counter.add(sim.events, sim.state);
        sim.events.clear();
      }
      const end = mission.phase === 'won' || mission.phase === 'lost' ? sim.state.tick : -1;
      // The results screen comes up a little later; the clock must not run on.
      for (let i = 0; i < 120; i++) sim.step([]);
      counter.add(sim.events, sim.state);
      physics.dispose();
      const t = counter.tally();
      tallies.push(t);

      expect(end).toBeGreaterThan(0);
      expect(t.seconds).toBeLessThanOrEqual(end / 60);
      expect(t.seconds).toBeGreaterThan(end / 60 - 3 / 60);
      expect(t.won).toBe(mission.phase === 'won');
      expect(t.objectiveHealth).toBe(mission.objectiveHealth);
      expect(t.objectiveMax).toBe(PUMPHOUSE.objective.health);
      if (t.won) expect(t.wavesCleared).toBe(PUMPHOUSE.waves.length);
      else expect(t.wavesCleared).toBeLessThan(PUMPHOUSE.waves.length);
      expect(t.weapons).toHaveLength(3);
      for (const w of t.weapons) {
        expect(w.hit).toBeGreaterThanOrEqual(0);
        expect(w.hit).toBeLessThanOrEqual(w.fired);
        if (w.hit === 0) expect(w.damage).toBe(0);
        else expect(w.damage).toBeGreaterThan(0);
      }
      // A salvo is one 'fire' but five shots.
      expect(t.weapons.reduce((sum, w) => sum + w.fired, 0)).toBeGreaterThanOrEqual(fires);
      expect(t.weapons.some((w) => w.hit > 0)).toBe(true);

      expect(t.enemies.map((e) => e.kind)).toEqual(['runner', 'hunter', 'breaker', 'skimmer', 'crawler']);
      const wanted = { runner: 0, hunter: 0, breaker: 0, skimmer: 0, crawler: 0 };
      for (const wave of PUMPHOUSE.waves.slice(0, mission.wave)) {
        for (const k of wave.mechs) wanted[k]++;
        for (const k of wave.drones) wanted[k]++;
      }
      for (const e of t.enemies) {
        expect(e.destroyed).toBeLessThanOrEqual(e.sent);
        expect(e.sent).toBe(wanted[e.kind]);
        if (t.won) expect(e.destroyed).toBe(e.sent);
      }
      expect(t.coolantUsed).toBeLessThanOrEqual(t.coolantMax);
    }
    expect(tallies.some((t) => t.won)).toBe(true);
    console.warn(`tally, seed 1: ${JSON.stringify(tallies[0])}`);
  }, 60_000);
});
