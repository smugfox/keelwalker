import { describe, expect, it } from 'vitest';
import { CHASSIS } from '../src/data/chassis';
import { DIFFICULTY } from '../src/data/enemies';
import { PUMPHOUSE } from '../src/data/mission';
import { BREAKER, GUN_HABITS, HUNTER, RUNNER } from '../src/data/pilots';
import { WEAPONS } from '../src/data/weapons';
import { PILOT_STATES } from '../src/sim/pilots';
import { type EnemyKind, OBJECTIVE_ID, type SimEvent, type UnitSpec } from '../src/types';
import { DEG, DT, FIRE_LEFT, dummy, loadout, unit, weaponOf, withBoxes } from './helpers';
import { heal, mission, play } from './missionHelpers';

const armed = unit({ loadout: loadout('needleArray', 'deckGun') });
const enemy = (pilot: EnemyKind, z: number, u: Partial<UnitSpec> = {}): UnitSpec =>
  dummy({ pilot, loadout: PUMPHOUSE.loadouts[pilot], spawn: { x: 0, y: 0, z }, ...u });
const states = (events: SimEvent[]) => events.map((e) => PILOT_STATES[e.value]);

/** Plays on, and reads something off every second. Nobody gets hurt. */
const sample = <T>(game: Awaited<ReturnType<typeof play>>, seconds: number, read: () => T): T[] =>
  Array.from({ length: seconds }, () => {
    game.run(1, {}, () => {
      heal(game.mech(0));
      game.mech(1).nerve = 6;
    });
    return read();
  });

describe('runner', () => {
  it('keeps moving at 60 to 150 m', async () => {
    const game = await play({ units: [armed, enemy('runner', -300)] });
    sample(game, 20, () => 0);
    const seen = sample(game, 60, () => {
      const m = game.mech(1);
      return { range: Math.hypot(m.pose.position.x, m.pose.position.z), speed: m.speed };
    });
    for (const s of seen) {
      expect(s.range).toBeGreaterThan(60);
      expect(s.range).toBeLessThan(160);
      expect(s.speed).toBeGreaterThan(3);
    }
    expect(game.mech(1).target).toBe(0);
  });

  it('gets behind a player who does not turn, and hits from there', async () => {
    const game = await play({ units: [armed, enemy('runner', -120)] });
    const off = sample(game, 60, () => {
      const { x, z } = game.mech(1).pose.position;
      // 0 is right in front of the player, PI at the back.
      return Math.abs(Math.atan2(x, -z));
    });
    const behind = off.slice(15).filter((a) => a > 90 * DEG).length;
    expect(behind).toBeGreaterThan(off.slice(15).length * 0.6);
  });

  it('holds its fire beyond its opening range', async () => {
    const game = await play({ units: [armed, enemy('runner', -330)] });
    let first = 0;
    for (let i = 0; i < 1200 && !first; i++) {
      game.steps(1);
      if (game.events('fire').length > 0) first = Math.hypot(game.mech(1).pose.position.x, game.mech(1).pose.position.z);
    }
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(RUNNER.openFire + 5);
  });
});

describe('hunter', () => {
  it('fights at 200 to 350 m', async () => {
    const game = await play({ units: [armed, enemy('hunter', -480)] });
    sample(game, 25, () => 0);
    for (const range of sample(game, 60, () => Math.hypot(game.mech(1).pose.position.x, game.mech(1).pose.position.z))) {
      expect(range).toBeGreaterThan(HUNTER.bandNear - 5);
      expect(range).toBeLessThan(HUNTER.bandFar + 10);
    }
    expect(game.mech(1).alive).toBe(true);
  });

  it('reloads behind cover, and steps out to shoot', async () => {
    const box = { center: { x: 25, y: 8, z: -270 }, half: { x: 12, y: 8, z: 4 }, yaw: 0.2 };
    const game = await play({ scene: withBoxes(box), units: [armed, enemy('hunter', -300)] });
    sample(game, 15, () => 0);
    let hidden = 0;
    let shots = 0;
    const log: SimEvent[] = [];
    for (let i = 0; i < 60; i++) {
      game.run(1, {}, () => heal(game.mech(0)));
      const m = game.mech(1);
      // Behind it as seen from the player, at the origin.
      const across = Math.abs(m.pose.position.x * box.center.z - m.pose.position.z * box.center.x) / Math.hypot(box.center.x, box.center.z);
      if (across < 11 && m.pose.position.z < box.center.z) hidden++;
      shots += game.events('fire').length;
      log.push(...game.events('pilotState'));
    }
    expect(hidden).toBeGreaterThan(15);
    expect(shots).toBeGreaterThan(3);
    expect(states(log)).toEqual(expect.arrayContaining(['cover', 'peek']));
  });

  it('needs a lock for its flares, and uses them seldom', async () => {
    const game = await play({ units: [armed, enemy('hunter', -280)] });
    const salvos: number[] = [];
    game.run(120, {}, () => {
      heal(game.mech(0));
      game.mech(1).nerve = 6;
    });
    for (const e of game.events('fire')) if (e.weapon === 'flareRack') salvos.push(e.tick / 60);
    expect(game.events('lock').length).toBeGreaterThan(0);
    expect(salvos.length).toBeGreaterThan(1);
    for (let i = 1; i < salvos.length; i++) expect((salvos[i] ?? 0) - (salvos[i - 1] ?? 0)).toBeGreaterThan(GUN_HABITS.flareSeconds - 1);
    expect(weaponOf(game.mech(1), 1).ammo).toBe((WEAPONS.flareRack.ammo ?? 0) - salvos.length * 5);
  });
});

describe('breaker', () => {
  const box = { center: { x: 0, y: 6, z: 0 }, half: { x: 13, y: 8, z: 9 }, yaw: 0 };
  const siege = (player: UnitSpec['spawn']) =>
    play({
      units: [{ ...armed, spawn: player }],
      mission: mission([{ mechs: ['breaker'], drones: [] }], { objective: { health: 400, box }, spawns: [{ x: 0, z: -330 }] }),
    });

  it('walks at the pumphouse and brings it down if nobody stops it', async () => {
    const game = await siege({ x: 0, y: 0, z: 450 });
    game.run(14);
    expect(game.mech(1).target).toBe(OBJECTIVE_ID);
    expect(states(game.events('pilotState'))).toEqual(['assault']);
    const { mission: state } = game.sim.state;
    for (let i = 0; i < 120 && state.phase === 'wave'; i++) game.run(1);
    expect(state).toMatchObject({ objectiveHealth: 0, phase: 'lost' });
    const { position } = game.mech(1).pose;
    expect(Math.hypot(position.x, position.z)).toBeLessThan(250);
  });

  it('turns on whoever hits it, keeps walking, and goes back to the pumphouse later', async () => {
    const game = await siege({ x: 60, y: 0, z: -120 });
    game.run(8);
    const m = game.mech(1);
    expect(m.target).toBe(OBJECTIVE_ID);
    game.aimAt(m.pose.position.x, 9, m.pose.position.z);
    const before = Math.hypot(m.pose.position.x, m.pose.position.z);
    game.steps(3, FIRE_LEFT);
    expect(game.events('partDamaged').some((e) => e.mech === 1)).toBe(true);
    expect(m.target).toBe(0);
    game.run(BREAKER.grudgeSeconds - 1, {}, () => heal(game.mech(0)));
    expect(m.target).toBe(0);
    expect(states(game.events('pilotState'))).not.toContain('retreat');
    expect(Math.hypot(m.pose.position.x, m.pose.position.z)).toBeLessThan(before - 20);
    game.run(1.5, {}, () => heal(game.mech(0)));
    expect(m.target).toBe(OBJECTIVE_ID);
  });
});

describe('every enemy pilot', () => {
  it.each(['runner', 'hunter', 'breaker'] as const)('%s keeps to the limits of its chassis and its ammo', async (kind) => {
    const game = await play({ units: [armed, enemy(kind, -280)] });
    const spec = CHASSIS[game.mech(1).chassis];
    const m = game.mech(1);
    for (let i = 0; i < 1500; i++) {
      const before = { ...m.pose, speed: m.speed, ammo: m.weapons.map((w) => w.ammo ?? 0) };
      game.steps(1);
      heal(game.mech(0));
      expect(Math.abs(m.pose.torsoYaw - before.torsoYaw)).toBeLessThanOrEqual(spec.torsoTwistDeg * DEG * DT + 1e-9);
      expect(Math.abs(m.pose.legYaw - before.legYaw)).toBeLessThanOrEqual(spec.legTurnDeg * DEG * DT + 1e-9);
      expect(Math.abs(m.speed)).toBeLessThanOrEqual(spec.topSpeed + 1e-9);
      expect(m.heat).toBeLessThanOrEqual(100);
      m.weapons.forEach((w, n) => expect(w.ammo ?? 0).toBeLessThanOrEqual(before.ammo[n] ?? 0));
    }
    expect(m.weapons.some((w) => (w.ammo ?? 0) < (WEAPONS[w.id].ammo ?? 0))).toBe(true);
  });

  it('waits for the reaction time of the difficulty', async () => {
    const first = async (difficulty: 'easy' | 'hard') => {
      const game = await play({ units: [armed, enemy('runner', -120)], difficulty });
      for (let i = 1; i < 300; i++) {
        game.steps(1);
        if (game.events('fire').length > 0) return i / 60;
      }
      return Infinity;
    };
    const [easy, hard] = [await first('easy'), await first('hard')];
    expect(hard).toBeGreaterThanOrEqual(DIFFICULTY.hard.reactionSeconds - 0.02);
    expect(easy).toBeGreaterThanOrEqual(DIFFICULTY.easy.reactionSeconds - 0.02);
    expect(hard).toBeLessThan(easy);
  });

  it('misses more on easy than on hard', async () => {
    const rate = async (difficulty: 'easy' | 'hard') => {
      const game = await play({ units: [armed, enemy('hunter', -280, { loadout: loadout(null, 'deckGun') })], difficulty });
      game.run(150, {}, () => {
        heal(game.mech(0));
        weaponOf(game.mech(1)).ammo = 16;
      });
      const shots = game.events('fire').length;
      expect(shots).toBeGreaterThan(8);
      return game.events('impact').filter((e) => e.mech === 0).length / shots;
    };
    expect(await rate('hard')).toBeGreaterThan((await rate('easy')) + 0.15);
  });

  it('never has more than the largest aim error', async () => {
    // A target that stands still, so the only thing left between the aim and its middle is the error.
    const game = await play({ units: [armed, enemy('hunter', -280, { loadout: loadout(null, 'deckGun') })] });
    const limit = DIFFICULTY.normal.aimErrorDeg * DEG;
    let widest = 0;
    game.run(60, {}, () => heal(game.mech(0)));
    for (const e of game.events('impact')) {
      const off = Math.atan2(Math.hypot(e.position.x, e.position.y - 8.6), 280);
      if (e.mech === 0) widest = Math.max(widest, off);
    }
    // On both axes, plus the tolerance it shoots at and its own steps.
    expect(widest).toBeLessThan(limit * Math.SQRT2 + 1.5 * DEG);
  });

  it('comes closer when it has nothing left to shoot', async () => {
    const game = await play({ units: [armed, enemy('hunter', -300)] });
    for (const w of game.mech(1).weapons) w.ammo = 0;
    game.run(30);
    expect(states(game.events('pilotState'))).toEqual(['rush']);
    expect(game.events('dryFire')).toHaveLength(0);
  });

  it('stands still and holds its fire while enemies are switched off', async () => {
    const game = await play({ units: [armed, enemy('runner', -120)], enemiesActive: false });
    game.run(5);
    expect(game.mech(1).speed).toBe(0);
    expect(game.events('fire')).toHaveLength(0);
  });
});
