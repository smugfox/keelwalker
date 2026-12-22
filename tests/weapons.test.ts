import { describe, expect, it } from 'vitest';
import { SHOTS } from '../src/data/combat';
import { LAYOUTS } from '../src/data/layout';
import { HEAT } from '../src/data/rules';
import { WEAPONS } from '../src/data/weapons';
import type { WeaponSpec } from '../src/types';
import { DEG, DT, FIRE_LEFT, FIRE_RIGHT, dummy, health, loadout, start, unit, weaponOf, withBoxes } from './helpers';

const kindOf = <K extends WeaponSpec['kind']>(spec: WeaponSpec, kind: K): Extract<WeaponSpec, { kind: K }> => {
  if (spec.kind !== kind) throw new Error(`${spec.id} is not a ${kind}`);
  return spec as Extract<WeaponSpec, { kind: K }>;
};
const cutter = kindOf(WEAPONS.arcCutter, 'beam');
const gun = kindOf(WEAPONS.deckGun, 'slug');
const CYCLE = (spec: WeaponSpec) => Math.round(spec.cycle * 60);
const BURN = Math.round(cutter.duration * 60);
const armed = unit({ loadout: loadout('arcCutter', 'deckGun') });
const wall = withBoxes({ center: { x: 0, y: 10, z: -52 }, half: { x: 40, y: 20, z: 2 }, yaw: 0 });

describe('aim point', () => {
  it('is the first thing in front of the eye, or far away', async () => {
    const blocked = await start([armed], wall);
    expect(blocked.steps(1).aimPoint.z).toBeCloseTo(-50, 3);
    const { eye } = LAYOUTS.trawler;
    const clear = await start([armed]);
    clear.lookAt(0, 0, 10 * DEG);
    const m = clear.mech(0);
    expect(m.aimPoint.z).toBeCloseTo(eye.z - SHOTS.aimDistance * Math.cos(10 * DEG), 3);
  });

  it('ignores the mech itself but not others', async () => {
    const { steps } = await start([armed, dummy()]);
    const hullFront = -60 + LAYOUTS.trawler.boxes.hull.half.z;
    expect(steps(1).aimPoint.z).toBeCloseTo(hullFront, 3);
  });

  it('converges at the range of a target that is being led, not far behind it', async () => {
    const { eye } = LAYOUTS.trawler;
    const { mech, lookAt } = await start([armed, dummy({ spawn: { x: 0, y: 0, z: -100 } })]);
    lookAt(0, 8 * DEG, 0);
    const m = mech(0);
    expect(m.target).toBe(1);
    // Abreast of the target, measured along the aim, so a little short of it in z.
    expect(m.aimPoint.z).toBeCloseTo(eye.z - (100 + eye.z) * Math.cos(8 * DEG) ** 2, 1);
    lookAt(0, 60 * DEG, 0);
    expect(m.target).toBe(-1);
    expect(Math.hypot(m.aimPoint.x, m.aimPoint.z)).toBeGreaterThan(SHOTS.aimDistance * 0.9);
  });

  it('lets an arm gun hit a crossing target with the right lead', async () => {
    const walker = dummy({ spawn: { x: -30, y: 0, z: -140 }, yaw: -Math.PI / 2, pilot: 'commands' });
    const { mech, run, lookAt, events } = await start([armed, walker]);
    run(4, {}, { throttle: 1 });
    const target = mech(1);
    const { eye, muzzles, torsoHeight, boxes } = LAYOUTS.trawler;
    const muzzleZ = muzzles.rightArm.z;
    const time = (muzzleZ - target.pose.position.z) / gun.speed;
    const x = target.pose.position.x + target.speed * (time + 2 * DT);
    const depth = eye.z - target.pose.position.z;
    const drop = torsoHeight + boxes.hull.center.y - (torsoHeight + eye.y);
    lookAt(0, Math.atan2(-x, depth), Math.atan2(drop, Math.hypot(x, depth)));
    const fly = { throttle: 1 };
    run(DT, FIRE_RIGHT, fly);
    while (events('impact').length === 0 && target.pose.position.x < 200) run(DT, {}, fly);
    const [impact] = events('impact');
    // Side on, its near arm covers the hull. What matters is how centered the hit is.
    expect(impact).toMatchObject({ mech: 1 });
    expect(Math.abs((impact?.position.x ?? 999) - target.pose.position.x)).toBeLessThan(1);
  });

  it('is where shots from both arms converge', async () => {
    const { steps, events, run, mech } = await start([armed], wall);
    steps(1, FIRE_RIGHT);
    run(1);
    const [impact] = events('impact');
    expect(impact?.mech).toBe(-1);
    expect(impact?.position.x).toBeCloseTo(0, 3);
    steps(1, FIRE_LEFT);
    expect(weaponOf(mech(0)).beamEnd.x).toBeCloseTo(0, 3);
  });

  it('is ignored when something is right in front of the eye', async () => {
    const { muzzles, torsoHeight } = LAYOUTS.trawler;
    // Behind the muzzle, so aiming at it would shoot backward.
    const post = withBoxes({ center: { x: 0, y: torsoHeight + 3.6, z: -4 }, half: { x: 0.3, y: 0.3, z: 0.3 }, yaw: 0 });
    const { steps, sim } = await start([armed], post);
    steps(1, FIRE_RIGHT);
    const slug = sim.state.projectiles.find((p) => p.active);
    expect(slug?.velocity.x).toBeCloseTo(0, 9);
    expect(slug?.velocity.z).toBeCloseTo(-gun.speed, 9);
    expect(slug?.prevPosition.x).toBeCloseTo(muzzles.rightArm.x, 9);
  });
});

describe('deck gun', () => {
  it('repeats once per cycle while held, at the cost of ammo and heat at the pull', async () => {
    const { steps, events, mech } = await start([armed]);
    steps(1, FIRE_RIGHT);
    const w = weaponOf(mech(0), 1);
    expect(mech(0).heat).toBeCloseTo(gun.heat - HEAT.coolingPerSecond * DT, 9);
    expect(w.ammo).toBe((gun.ammo ?? 0) - 1);
    expect(events('fire')).toMatchObject([{ mech: 0, weapon: 'deckGun', part: 'rightArm' }]);
    steps(CYCLE(gun) - 1, FIRE_RIGHT);
    expect(events('fire')).toHaveLength(0);
    steps(1, FIRE_RIGHT);
    expect(events('fire')).toHaveLength(1);
  });

  it('flies straight at its speed and hits once', async () => {
    const { steps, events, run, mech, sim } = await start([armed, dummy()]);
    steps(1, FIRE_RIGHT);
    const slug = sim.state.projectiles.find((p) => p.active);
    const v = slug?.velocity ?? { x: 0, y: 0, z: 0 };
    expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(gun.speed, 6);
    const before = health(mech(1));
    run(1);
    expect(events('impact')).toMatchObject([{ mech: 1, other: 0, part: 'hull', weapon: 'deckGun' }]);
    expect(before - health(mech(1))).toBeCloseTo(gun.damage, 9);
    expect(sim.state.projectiles.some((p) => p.active)).toBe(false);
  });

  it('does not pass through thin things at any speed', async () => {
    const sheet = withBoxes({ center: { x: 0, y: 10, z: -99.7 }, half: { x: 40, y: 20, z: 0.01 }, yaw: 0 });
    const { steps, run, events } = await start([armed], sheet);
    steps(1, FIRE_RIGHT);
    run(2);
    expect(events('impact')).toHaveLength(1);
    expect(events('impact')[0]?.position.z).toBeCloseTo(-99.69, 2);
  });

  it('expires at its range', async () => {
    const at = async (distance: number) => {
      const muzzle = LAYOUTS.trawler.muzzles.rightArm.z;
      const far = withBoxes({
        center: { x: 0, y: 10, z: muzzle - distance - 1 }, half: { x: 90, y: 40, z: 1 }, yaw: 0,
      });
      const { steps, run, events, sim } = await start([armed], far);
      steps(1, FIRE_RIGHT);
      run(4);
      expect(sim.state.projectiles.some((p) => p.active)).toBe(false);
      return events('impact').length;
    };
    expect(await at(gun.range - 1)).toBe(1);
    expect(await at(gun.range + 1)).toBe(0);
  });

  it('hits teammates, but never its own mech', async () => {
    const { steps, run, events } = await start([armed, dummy({ team: 'player' })]);
    steps(1, FIRE_RIGHT);
    run(1);
    expect(events('impact')).toMatchObject([{ mech: 1, other: 0 }]);
  });

  it('clicks once per press when empty', async () => {
    const { steps, events, mech } = await start([armed]);
    weaponOf(mech(0), 1).ammo = 1;
    steps(CYCLE(gun) * 3, FIRE_RIGHT);
    expect(events('fire')).toHaveLength(1);
    expect(events('dryFire')).toMatchObject([{ mech: 0, weapon: 'deckGun' }]);
    steps(30, FIRE_RIGHT);
    expect(events('dryFire')).toHaveLength(0);
    steps(1);
    steps(30, FIRE_RIGHT);
    expect(events('dryFire')).toHaveLength(1);
    expect(weaponOf(mech(0), 1).ammo).toBe(0);
  });
});

describe('arc cutter', () => {
  it('spreads its heat and damage evenly over the burn and finishes on its own', async () => {
    const { steps, mech } = await start([armed, dummy()]);
    const before = health(mech(1));
    steps(1, FIRE_LEFT);
    const slice = before - health(mech(1));
    expect(slice).toBeCloseTo(cutter.damage / BURN, 9);
    for (let i = 1; i < BURN; i++) {
      expect(weaponOf(mech(0)).beam).toBeGreaterThan(0);
      const now = health(mech(1));
      steps(1);
      expect(now - health(mech(1))).toBeCloseTo(slice, 9);
    }
    expect(weaponOf(mech(0)).beam).toBe(0);
    expect(before - health(mech(1))).toBeCloseTo(cutter.damage, 9);
    expect(mech(0).heat).toBeCloseTo(cutter.heat - HEAT.coolingPerSecond * cutter.duration, 6);
    steps(10);
    expect(before - health(mech(1))).toBeCloseTo(cutter.damage, 9);
  });

  it('counts its cycle from the pull', async () => {
    const { steps, events } = await start([armed]);
    steps(CYCLE(cutter), FIRE_LEFT);
    expect(events('fire')).toHaveLength(1);
    steps(1, FIRE_LEFT);
    expect(events('fire')).toHaveLength(1);
  });

  it('only hurts what it is touching', async () => {
    const { steps, mech, sim } = await start([armed, dummy()]);
    const before = health(mech(1));
    steps(BURN / 2, FIRE_LEFT);
    // Look away at the torso's own speed. The beam sweeps off the target.
    steps(BURN, { aimYaw: 1 });
    const dealt = before - health(mech(1));
    expect(dealt).toBeGreaterThanOrEqual(cutter.damage / 2 - 1e-6);
    expect(dealt).toBeLessThan(cutter.damage * 0.75);
    expect(sim.state.projectiles.some((p) => p.active)).toBe(false);
  });

  it('is limited by range', async () => {
    const reach = async (distance: number) => {
      const z = LAYOUTS.trawler.muzzles.leftArm.z - distance - LAYOUTS.trawler.boxes.hull.half.z;
      const { steps, mech } = await start([armed, dummy({ spawn: { x: 0, y: 0, z } })]);
      const before = health(mech(1));
      steps(BURN, FIRE_LEFT);
      return before - health(mech(1));
    };
    expect(await reach(cutter.range - 1)).toBeCloseTo(cutter.damage, 6);
    expect(await reach(cutter.range + 1)).toBe(0);
  });

  it('keeps the beam end current while the target and the torso move', async () => {
    const { steps, mech } = await start([armed], wall);
    steps(2, FIRE_LEFT);
    const m = mech(0);
    for (let i = 0; i < 20; i++) {
      steps(1, { aimYaw: 0.01 });
      const end = weaponOf(m).beamEnd;
      expect(end.x).toBeCloseTo(m.aimPoint.x, 4);
      expect(end.z).toBeCloseTo(-50, 4);
    }
    expect(m.aimPoint.x).toBeLessThan(-5);
  });
});

describe('a full loadout', () => {
  it('fires every mount by its own group', async () => {
    const full = loadout('rivetGun', 'needleArray');
    full.mounts.shoulder = { weapon: 'flareRack', group: 2 };
    const { steps, events, mech } = await start([unit({ loadout: full }), dummy()]);
    expect(mech(0).weapons).toHaveLength(3);
    steps(1, { fire: [true, false, false] });
    expect(events('fire')).toMatchObject([{ weapon: 'rivetGun', part: 'leftArm' }]);
    steps(1, { fire: [false, true, true] });
    expect(events('fire')).toMatchObject([{ weapon: 'needleArray', part: 'rightArm' }, { weapon: 'flareRack', part: 'hull' }]);
  });
});
