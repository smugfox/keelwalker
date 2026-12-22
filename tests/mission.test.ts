import { describe, expect, it } from 'vitest';
import { DRONES } from '../src/data/drones';
import { PUMPHOUSE, pumphouse } from '../src/data/mission';
import { WEAPONS } from '../src/data/weapons';
import { DRONE_ID, OBJECTIVE_ID, type WaveSpec } from '../src/types';
import { DT, FIRE_RIGHT, dummy, loadout, unit, weaponOf } from './helpers';
import { heal, mission, play } from './missionHelpers';

const armed = unit({ loadout: loadout('arcCutter', 'deckGun') });
const runners = (n: number): WaveSpec => ({ mechs: Array.from({ length: n }, () => 'runner' as const), drones: [] });
type Game = Awaited<ReturnType<typeof play>>;

/** Everyone against the player goes down on the next step, by the game's own rules. */
const wipeOut = (g: Game): void => {
  for (const m of g.sim.state.mechs) {
    if (m.team !== 'enemy' || !m.alive) continue;
    // An override burns the frame, so this needs no shot.
    m.parts.hull.frame = 0.001;
    m.overrideTime = 1;
  }
  for (const d of g.sim.state.drones) d.alive = false;
  g.steps(1);
};

describe('waves', () => {
  it('open with a countdown, then follow the spec with 15 s in between, and end in a win', async () => {
    const g = await play(pumphouse(3));
    const { mission: state, mechs, drones } = g.sim.state;
    expect(state).toEqual({
      phase: 'intermission', wave: 0, timer: PUMPHOUSE.openingSeconds, objectiveHealth: 400, objectiveMaxHealth: 400,
    });
    let known = 1;
    for (const [i, wave] of PUMPHOUSE.waves.entries()) {
      const wait = i === 0 ? PUMPHOUSE.openingSeconds : PUMPHOUSE.intermissionSeconds;
      expect(state.timer).toBeCloseTo(wait, 6);
      g.run(wait - DT);
      expect(state.phase).toBe('intermission');
      expect(mechs).toHaveLength(known);
      g.steps(1);
      expect(state).toMatchObject({ phase: 'wave', wave: i + 1, timer: 0 });
      expect(g.events('waveStart')).toMatchObject([{ value: i + 1 }]);
      expect(mechs.slice(known).map((m) => m.pilot)).toEqual(wave.mechs);
      known = mechs.length;
      expect(drones.filter((d) => d.alive).map((d) => d.kind)).toEqual(wave.drones);
      const spawned = g.events('spawn');
      expect(spawned).toHaveLength(wave.mechs.length + wave.drones.length);
      expect(spawned.every((e) => (e.mech >= DRONE_ID ? drones[e.mech - DRONE_ID] : mechs[e.mech])?.alive)).toBe(true);
      // Still going while anyone is left.
      g.run(1, {}, () => heal(g.mech(0)));
      expect(state.phase).toBe('wave');
      wipeOut(g);
      expect(g.events('waveCleared')).toMatchObject([{ value: i + 1 }]);
    }
    expect(state.phase).toBe('won');
    expect(g.events('missionEnd')).toMatchObject([{ value: 1 }]);
    g.run(30);
    expect(state).toMatchObject({ phase: 'won', wave: 3 });
    expect(g.events('waveStart')).toHaveLength(0);
    expect(drones.map((d) => d.id)).toEqual(drones.map((_, i) => DRONE_ID + i));
    expect(mechs.map((m) => m.id)).toEqual(mechs.map((_, i) => i));
  });

  it('come in at the spawns, clear of each other, on the ground and facing the pumphouse', async () => {
    const g = await play(pumphouse(1));
    g.run(PUMPHOUSE.openingSeconds);
    const units = [...g.sim.state.mechs.slice(1).map((m) => m.pose.position), ...g.sim.state.drones.map((d) => d.position)];
    expect(units).toHaveLength(5);
    units.forEach((a, i) => {
      expect(PUMPHOUSE.spawns.some((s) => Math.hypot(s.x - a.x, s.z - a.z) < 0.01)).toBe(true);
      units.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(12));
    });
    const y = units.map((u) => u.y);
    g.steps(1);
    g.sim.state.drones.forEach((d, i) => expect(d.position.y).toBeCloseTo(y[i + 1] ?? NaN, 0));
    const { pose } = g.mech(1);
    expect(-Math.sin(pose.legYaw) * -pose.position.x + -Math.cos(pose.legYaw) * -pose.position.z).toBeGreaterThan(300);
  });

  it('do not spawn on top of someone who is waiting there', async () => {
    const spawns = [{ x: 0, z: -100 }, { x: 60, z: -100 }];
    const g = await play({ units: [{ ...armed, spawn: { x: 3, y: 0, z: -100 } }], mission: mission([runners(1)], { spawns }) });
    g.steps(1);
    expect(g.mech(1).pose.position.x).toBe(60);
  });

  it('stand still while enemies are switched off', async () => {
    const g = await play({ units: [armed], mission: mission([runners(1)], { openingSeconds: 5 }) });
    g.run(2);
    const { mission: state } = g.sim.state;
    const before = structuredClone(state);
    g.config.enemiesActive = false;
    g.run(20);
    expect(state).toEqual(before);
    g.config.enemiesActive = true;
    g.run(3);
    expect(state.phase).toBe('wave');
    g.config.enemiesActive = false;
    wipeOut(g);
    g.run(1);
    expect(state.phase).toBe('wave');
  });
});

describe('losing', () => {
  it('happens when the player goes down', async () => {
    const g = await play({ units: [armed], mission: mission([runners(1)]) });
    g.steps(2);
    const m = g.mech(0);
    m.parts.hull.frame = 0.001;
    m.overrideTime = 1;
    g.steps(1);
    expect(g.sim.state.mission.phase).toBe('lost');
    expect(g.events('missionEnd')).toMatchObject([{ value: 0 }]);
    g.run(5);
    expect(g.events('missionEnd')).toHaveLength(0);
  });

  it('goes before winning when both happen at once', async () => {
    const g = await play({ units: [armed], mission: mission([runners(1)]) });
    g.steps(2);
    const m = g.mech(0);
    m.parts.hull.frame = 0.001;
    m.overrideTime = 1;
    wipeOut(g);
    expect(g.mech(1).alive).toBe(false);
    expect(g.sim.state.mission.phase).toBe('lost');
    expect(g.events('waveCleared')).toHaveLength(0);
  });
});

describe('the pumphouse', () => {
  const box = { center: { x: 0, y: 6, z: -80 }, half: { x: 13, y: 8, z: 9 }, yaw: 0 };
  const objective = { health: 400, box };

  it('stops shots and mechs, and the player cannot hurt it', async () => {
    const g = await play({ units: [armed], mission: mission([], { objective, openingSeconds: 99 }) });
    g.run(6, FIRE_RIGHT);
    const [impact] = g.events('impact');
    expect(impact).toMatchObject({ mech: OBJECTIVE_ID, other: 0, part: 'hull', weapon: 'deckGun' });
    expect(impact?.position.z).toBeCloseTo(-71, 0);
    expect(g.events('objectiveDamaged')).toHaveLength(0);
    expect(g.sim.state.mission.objectiveHealth).toBe(400);
    g.run(20, { throttle: 1 });
    expect(g.mech(0).pose.position.z).toBeGreaterThan(-70);
  });

  it('takes damage from the enemy, and none once the mission is over', async () => {
    const shooter = { ...armed, team: 'enemy' as const };
    const player = unit({ spawn: { x: 0, y: 0, z: 200 } });
    const g = await play({ units: [player, dummy({ spawn: { x: 0, y: 0, z: 0 }, yaw: 0, loadout: shooter.loadout, pilot: 'commands' })], mission: mission([], { objective, openingSeconds: 99 }) });
    // Mech 1 reads its commands from the second slot.
    const orders = [{}, { fire: [false, true, false] }].map((o) => ({
      throttle: 0, stop: false, turn: 0, aimYaw: 0, aimPitch: 0, recenter: false, fire: [false, false, false] as [boolean, boolean, boolean],
      flush: false, override: false, ...(o as { fire?: [boolean, boolean, boolean] }),
    }));
    for (let i = 0; i < 60; i++) g.sim.step(orders);
    expect(g.sim.state.mission.objectiveHealth).toBe(400 - WEAPONS.deckGun.damage);
    expect(g.events('objectiveDamaged')).toMatchObject([{ mech: OBJECTIVE_ID, other: 1, weapon: 'deckGun', value: WEAPONS.deckGun.damage }]);
    g.sim.state.mission.phase = 'won';
    for (let i = 0; i < 400; i++) g.sim.step(orders);
    expect(g.sim.state.mission.objectiveHealth).toBe(400 - WEAPONS.deckGun.damage);
  });
});

describe('the repair pad', () => {
  const pad = { x: 0, z: 0, radius: 10, platingPerSecond: 3, ammoSharePerSecond: 0.05 };
  const spec = mission([], { pad, openingSeconds: 99 });

  it('puts back plating, part by part, but no frame and no lost arm', async () => {
    const g = await play({ units: [armed], mission: spec });
    const { hull, leftArm, rightLeg } = g.mech(0).parts;
    Object.assign(hull, { plating: 10, frame: 30 });
    Object.assign(leftArm, { plating: 0, frame: 0 });
    rightLeg.plating = 0;
    g.run(2);
    expect(hull.plating).toBeCloseTo(16, 6);
    expect(rightLeg.plating).toBeCloseTo(6, 6);
    expect(hull.frame).toBe(30);
    expect(leftArm).toMatchObject({ plating: 0, frame: 0 });
    expect(g.mech(0).repairing).toBe(true);
    g.run(60);
    expect(hull.plating).toBe(hull.maxPlating);
    expect(g.mech(0).repairing).toBe(false);
  });

  it('loads whole rounds, at a share of the magazine, into weapons that work', async () => {
    const g = await play({ units: [{ ...armed, loadout: loadout('rivetGun', 'deckGun') }], mission: spec });
    const [rivets, slugs] = [weaponOf(g.mech(0), 0), weaponOf(g.mech(0), 1)];
    rivets.ammo = 0;
    slugs.ammo = 0;
    for (let i = 0; i < 300; i++) {
      g.steps(1);
      expect(Number.isInteger(slugs.ammo) && Number.isInteger(rivets.ammo)).toBe(true);
    }
    expect(rivets.ammo).toBe(100);
    expect(slugs.ammo).toBe(4);
    g.mech(0).parts.rightArm.frame = 0;
    g.run(60);
    expect(rivets.ammo).toBe(400);
    expect(slugs.ammo).toBe(4);
    expect(g.mech(0).repairing).toBe(false);
  });

  it('works only for the player, and only on the pad', async () => {
    const g = await play({
      units: [{ ...armed, spawn: { x: 0, y: 0, z: 10.5 } }, dummy({ spawn: { x: 3, y: 0, z: -3 } })], mission: spec,
    });
    g.mech(0).parts.hull.plating = g.mech(1).parts.hull.plating = 10;
    g.run(2);
    expect(g.mech(0).parts.hull.plating).toBe(10);
    expect(g.mech(1).parts.hull.plating).toBe(10);
    expect(g.mech(1).repairing).toBe(false);
  });
});

it('without a mission nothing of it exists', async () => {
  const g = await play({ units: [armed, dummy()] });
  g.run(30);
  expect(g.sim.state.mission).toEqual({ phase: 'free', wave: 0, timer: 0, objectiveHealth: 0, objectiveMaxHealth: 0 });
  expect(g.sim.state.drones).toHaveLength(0);
  expect(g.events().filter((e) => /wave|mission|spawn|objective/.test(e.kind))).toHaveLength(0);
  expect(DRONES.skimmer.health).toBe(15);
});
