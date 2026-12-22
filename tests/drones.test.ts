import { describe, expect, it } from 'vitest';
import { DRONES } from '../src/data/drones';
import { DIFFICULTY } from '../src/data/enemies';
import { DRONE_GUNS, WEAPONS } from '../src/data/weapons';
import { DRONE_ID, OBJECTIVE_ID, type DroneKind } from '../src/types';
import { DEG, DT, FIRE_LEFT, FIRE_RIGHT, loadout, unit, withBoxes } from './helpers';
import { heal, mission, play } from './missionHelpers';

const armed = unit({ loadout: loadout('needleArray', 'deckGun') });
const field = async (drones: DroneKind[], z: number, change: Parameters<typeof play>[0] = {}) => {
  const spawns = drones.map((_, i) => ({ x: i * 20, z }));
  const game = await play({ units: [armed], mission: mission([{ mechs: [], drones }], { spawns }), ...change });
  game.steps(2);
  return game;
};

describe('drones as targets', () => {
  it('are picked by the crosshair, and the guns converge on them', async () => {
    const { mech, aimAt } = await field(['crawler', 'crawler'], -120, { enemiesActive: true });
    aimAt(0, 3, -120);
    expect(mech(0).target).toBe(DRONE_ID);
    aimAt(20, 3, -120);
    expect(mech(0).target).toBe(DRONE_ID + 1);
    // Beside it, over open ground: abreast of it rather than far behind.
    aimAt(6, 9.4, -120);
    expect(mech(0).aimPoint.z).toBeGreaterThan(-125);
    expect(mech(0).aimPoint.z).toBeLessThan(-110);
  });

  it('lose health and go down, with events', async () => {
    const { aimAt, steps, run, events, drone, mech, sim } = await field(['crawler'], -120);
    aimAt(0, 1.9, -120);
    steps(1, FIRE_LEFT);
    const { damage } = WEAPONS.needleArray;
    expect(events('droneDamaged')).toMatchObject([{ mech: DRONE_ID, other: 0, weapon: 'needleArray', part: 'hull', value: damage }]);
    expect(drone(0).health).toBe(DRONES.crawler.health - damage);
    aimAt(drone(0).position.x, 1.9, drone(0).position.z);
    steps(1, FIRE_RIGHT);
    run(1);
    expect(events('droneDestroyed')).toMatchObject([{ mech: DRONE_ID, other: 0, weapon: 'deckGun' }]);
    // Never more than it had left.
    expect(events('droneDamaged').reduce((sum, e) => sum + e.value, 0)).toBe(DRONES.crawler.health - damage);
    expect(drone(0)).toMatchObject({ alive: false, health: 0, speed: 0, target: -1 });
    expect(mech(0).target).toBe(-1);
    expect(sim.state.drones).toHaveLength(1);
    // Nothing is left standing there.
    aimAt(drone(0).position.x, 1.9, drone(0).position.z);
    run(1.2);
    steps(1, FIRE_LEFT);
    expect(events('impact').filter((e) => e.mech === DRONE_ID)).toHaveLength(0);
  });
});

describe('small enemies', () => {
  it('stay inside their speed, turning and aiming limits', async () => {
    const { steps, drone, mech } = await field(['skimmer', 'crawler'], -180);
    for (let i = 0; i < 1200; i++) {
      steps(1, { throttle: i < 60 ? 1 : 0 });
      heal(mech(0));
      for (const d of [drone(0), drone(1)]) {
        const spec = DRONES[d.kind];
        expect(d.speed).toBeLessThanOrEqual(spec.speed + 1e-9);
        expect(Math.abs(d.yaw - d.prevYaw)).toBeLessThanOrEqual(spec.turnDeg * DEG * DT + 1e-9);
        const went = Math.hypot(d.position.x - d.prevPosition.x, d.position.z - d.prevPosition.z);
        expect(went).toBeLessThanOrEqual(spec.speed * DT + 0.01);
        expect(d.position.y).toBeCloseTo(0, 1);
      }
    }
  });

  it('skimmers circle in a pack and shoot on the move', async () => {
    const { run, sim, mech, events, drone } = await field(['skimmer', 'skimmer', 'skimmer', 'skimmer'], -250);
    run(15, {}, () => heal(mech(0)));
    let shots = 0;
    let widest = 0;
    let nearest = Infinity;
    let farthest = 0;
    for (let i = 0; i < 30; i++) {
      run(1, {}, () => heal(mech(0)));
      const { x, z } = mech(0).pose.position;
      const bearings = sim.state.drones.map((d) => Math.atan2(d.position.x - x, d.position.z - z));
      const lead = bearings[0] ?? 0;
      widest = Math.max(widest, ...bearings.map((b) => Math.abs(Math.atan2(Math.sin(b - lead), Math.cos(b - lead)))));
      for (const d of sim.state.drones) {
        const range = Math.hypot(d.position.x - x, d.position.z - z);
        nearest = Math.min(nearest, range);
        farthest = Math.max(farthest, range);
        expect(d.speed).toBeGreaterThan(5);
      }
      for (const e of events('fire')) {
        expect(e).toMatchObject({ weapon: 'lightRivetGun', part: 'hull' });
        expect(e.mech).toBeGreaterThanOrEqual(DRONE_ID);
        shots++;
      }
    }
    expect(shots).toBeGreaterThan(40);
    // A quarter of the circle to a half, not spread all round.
    expect(widest).toBeLessThan(100 * DEG);
    expect(nearest).toBeGreaterThan(DRONES.skimmer.bandNear - 5);
    expect(farthest).toBeLessThan(DRONES.skimmer.bandFar + 15);
    expect(drone(0).target).toBe(0);
  });

  it('crawlers shoot only while standing still, and move on in between', async () => {
    const { steps, events, mech, drone } = await field(['crawler'], -340);
    let shots = 0;
    let moved = 0;
    for (let i = 0; i < 60 * 60; i++) {
      const before = drone(0).speed;
      steps(1);
      heal(mech(0));
      if (drone(0).speed > 1) moved++;
      if (events('fire').length === 0) continue;
      shots++;
      expect(before).toBe(0);
    }
    expect(shots).toBeGreaterThan(5);
    expect(moved).toBeGreaterThan(600);
  });

  it('wait for their reaction time, and need to see the target', async () => {
    const wall = withBoxes({ center: { x: 0, y: 15, z: -50 }, half: { x: 200, y: 15, z: 3 }, yaw: 0 });
    const open = await field(['crawler'], -200);
    open.steps(Math.floor(DIFFICULTY.normal.reactionSeconds * 60) - 3);
    expect(open.events('fire')).toHaveLength(0);
    open.run(4);
    expect(open.events('fire').length).toBeGreaterThan(0);
    const hidden = await field(['crawler'], -200, { scene: wall });
    hidden.run(5);
    expect(hidden.events('fire')).toHaveLength(0);
  });

  it('crawlers go for the pumphouse when it is nearer than the player', async () => {
    const box = { center: { x: 0, y: 6, z: -150 }, half: { x: 13, y: 8, z: 9 }, yaw: 0 };
    const near = mission([{ mechs: [], drones: ['crawler'] }], { objective: { health: 400, box }, spawns: [{ x: 0, z: -330 }] });
    const { run, events, drone, sim } = await field(['crawler'], 0, { mission: near });
    run(30);
    expect(drone(0).target).toBe(OBJECTIVE_ID);
    const hurt = events('objectiveDamaged');
    expect(hurt.length).toBeGreaterThan(2);
    expect(hurt[0]).toMatchObject({ mech: OBJECTIVE_ID, other: DRONE_ID, weapon: 'lightDeckGun', value: DRONE_GUNS.lightDeckGun.damage });
    expect(sim.state.mission.objectiveHealth).toBe(400 - hurt.length * DRONE_GUNS.lightDeckGun.damage);
  });

  it('get around a wall in their way', async () => {
    const wall = withBoxes({ center: { x: 0, y: 6, z: -120 }, half: { x: 30, y: 6, z: 3 }, yaw: 0 });
    const { run, drone, mech, events } = await field(['skimmer', 'crawler'], -300, { scene: wall });
    run(45, {}, () => heal(mech(0)));
    expect(events('fire').filter((e) => e.mech === DRONE_ID).length).toBeGreaterThan(0);
    expect(Math.hypot(drone(0).position.x, drone(0).position.z)).toBeLessThan(150);
  });
});
