import { describe, expect, it } from 'vitest';
import { LAYOUTS } from '../src/data/layout';
import { HEAT } from '../src/data/rules';
import { WEAPONS } from '../src/data/weapons';
import { DEG, DT, FIRE_LEFT, dummy, health, loadout, start, unit, weaponOf, withBoxes } from './helpers';

const needle = WEAPONS.needleArray;
const rivet = WEAPONS.rivetGun;
if (needle.kind !== 'pulse' || rivet.kind !== 'stream') throw new Error('wrong kinds');
const wallAt = (z: number) => withBoxes({ center: { x: 0, y: 20, z: z - 1 }, half: { x: 90, y: 60, z: 1 }, yaw: 0 });

describe('needle array', () => {
  const armed = unit({ loadout: loadout('needleArray', null) });

  it('hits the moment it fires, with an impact where it lands', async () => {
    const { steps, events, mech, sim } = await start([armed, dummy()]);
    const before = health(mech(1));
    steps(1, FIRE_LEFT);
    expect(events('fire')).toHaveLength(1);
    const [impact] = events('impact');
    expect(impact).toMatchObject({ mech: 1, other: 0, part: 'hull', weapon: 'needleArray', value: needle.damage });
    expect(impact?.position.z).toBeCloseTo(-60 + LAYOUTS.trawler.boxes.hull.half.z, 3);
    expect(before - health(mech(1))).toBeCloseTo(needle.damage, 9);
    expect(sim.state.projectiles.some((p) => p.active)).toBe(false);
    expect(mech(0).heat).toBeCloseTo(needle.heat - HEAT.coolingPerSecond * DT, 9);
  });

  it('repeats once per cycle and never runs dry', async () => {
    const { run, events, mech } = await start([armed]);
    run(needle.cycle * 5 - DT, FIRE_LEFT);
    expect(events('fire')).toHaveLength(5);
    expect(weaponOf(mech(0)).ammo).toBeNull();
  });

  it('reaches as far as its range', async () => {
    const muzzle = LAYOUTS.trawler.muzzles.leftArm;
    const hits = async (z: number) => {
      const { steps, events } = await start([armed], wallAt(z));
      steps(1, FIRE_LEFT);
      return events('impact').length;
    };
    expect(await hits(muzzle.z - needle.range + 1)).toBe(1);
    expect(await hits(muzzle.z - needle.range - 1)).toBe(0);
  });
});

describe('rivet gun', () => {
  const armed = unit({ loadout: loadout('rivetGun', null) });

  it('keeps its rate, although a cycle is not a whole number of steps', async () => {
    const { run, events, mech } = await start([armed]);
    run(12, FIRE_LEFT);
    const shots = events('fire').length;
    expect(shots).toBeGreaterThanOrEqual(Math.floor(12 / rivet.cycle));
    expect(shots).toBeLessThanOrEqual(Math.ceil(12 / rivet.cycle));
    expect(weaponOf(mech(0)).ammo).toBe((rivet.ammo ?? 0) - shots);
  });

  it('does not save up rounds while the trigger is up', async () => {
    const { run, steps, events } = await start([armed]);
    run(3);
    steps(7, FIRE_LEFT);
    expect(events('fire')).toHaveLength(1);
  });

  it('spreads inside its cone, and not along one line', async () => {
    const { run, events } = await start([armed], wallAt(-200));
    run(10, FIRE_LEFT);
    const hits = events('impact');
    expect(hits.length).toBeGreaterThan(60);
    const { muzzles, torsoHeight, eye } = LAYOUTS.trawler;
    // The middle of the cone is the aim point, on the wall straight ahead of the eye.
    const middle = { x: 0, y: torsoHeight + eye.y };
    const reach = 200 + muzzles.leftArm.z;
    const off = hits.map((e) => ({ x: e.position.x - middle.x, y: e.position.y - middle.y }));
    const widest = Math.max(...off.map((o) => Math.hypot(o.x, o.y)));
    expect(widest).toBeLessThan(reach * Math.tan(rivet.spreadDeg * DEG) * 1.02);
    expect(widest).toBeGreaterThan(reach * Math.tan(rivet.spreadDeg * DEG) * 0.7);
    for (const axis of ['x', 'y'] as const) {
      expect(Math.min(...off.map((o) => o[axis]))).toBeLessThan(-0.8);
      expect(Math.max(...off.map((o) => o[axis]))).toBeGreaterThan(0.8);
    }
  });

  it('does its damage per round, and scatters the same way for the same seed', async () => {
    const shoot = async (seed: number) => {
      const { run, events, mech } = await start([armed, dummy()], undefined, { seed });
      const before = health(mech(1));
      run(3, FIRE_LEFT);
      const hits = events('impact');
      run(1);
      return { dealt: before - health(mech(1)), hits };
    };
    const a = await shoot(5);
    expect(a.dealt).toBeCloseTo(24 * rivet.damage, -1);
    expect(await shoot(5)).toEqual(a);
    expect((await shoot(6)).hits).not.toEqual(a.hits);
  });
});
