import { describe, expect, it } from 'vitest';
import { SLOW_GUNNER } from '../src/data/combat';
import { CHASSIS } from '../src/data/chassis';
import { HEAT } from '../src/data/rules';
import { TEST_SCENE, greyBox } from '../src/data/testScene';
import { terrainHeight } from '../src/data/terrain';
import { WEAPONS } from '../src/data/weapons';
import { PILOT_STATES } from '../src/sim/pilots';
import type { SimEvent, UnitSpec } from '../src/types';
import { DEG, DT, dummy, loadout, start, unit, weaponOf, withBoxes } from './helpers';

const middle = (SLOW_GUNNER.bandNear + SLOW_GUNNER.bandFar) / 2;
const player = unit({ loadout: loadout('arcCutter', 'deckGun') });
const gunner = (distance: number, u: Partial<UnitSpec> = {}): UnitSpec =>
  dummy({ pilot: 'slowGunner', loadout: loadout(null, 'deckGun'), spawn: { x: 0, y: 0, z: -distance }, ...u });
const states = (events: SimEvent[]) => events.map((e) => PILOT_STATES[e.value]);
const wall = withBoxes({ center: { x: 0, y: 15, z: -40 }, half: { x: 60, y: 15, z: 3 }, yaw: 0 });

describe('nobody at the controls', () => {
  it('ignores commands', async () => {
    const { run, mech, events } = await start([player, dummy({ loadout: loadout('arcCutter', 'deckGun') })]);
    run(3, {}, { throttle: 1, turn: 1, aimYaw: 1, fire: [true, true, true] });
    expect(mech(1)).toMatchObject({ speed: 0, throttle: 0, target: -1, pose: { torsoYaw: 0, legYaw: Math.PI } });
    expect(events('fire')).toHaveLength(0);
  });
});

describe('slow gunner', () => {
  it('fires only slugs in the grey box, so every shot can be dodged', async () => {
    const { scene, units } = greyBox(1);
    const { run, events } = await start([...units], scene);
    run(60);
    const shots = events('fire').filter((e) => e.mech === 2);
    expect(shots.length).toBeGreaterThan(3);
    for (const e of shots) expect(e.weapon).toBe('deckGun');
  });

  it('turns round, and hits a target that stands still', async () => {
    const { run, events, mech } = await start([player, gunner(middle, { yaw: 0 })]);
    run(30);
    const hits = events('impact').filter((e) => e.mech === 0);
    expect(mech(1).target).toBe(0);
    expect(hits.length).toBeGreaterThan(1);
    expect(hits.every((e) => e.other === 1)).toBe(true);
  });

  it('comes closer from far away and backs off when too close', async () => {
    const far = await start([player, gunner(SLOW_GUNNER.bandFar + 60)]);
    far.run(4);
    expect(states(far.events('pilotState'))).toEqual(['approach']);
    expect(far.mech(1).speed).toBeGreaterThan(2);
    const near = await start([player, gunner(SLOW_GUNNER.bandNear - 40)]);
    near.run(4);
    expect(states(near.events('pilotState'))).toEqual(['backOff']);
    expect(near.mech(1).speed).toBeLessThan(-2);
    expect(near.mech(1).pose.position.z).toBeLessThan(-(SLOW_GUNNER.bandNear - 40));
  });

  it('needs its reaction time before the first shot', async () => {
    const { steps, events } = await start([player, gunner(middle)]);
    steps(Math.floor(SLOW_GUNNER.reactionSeconds / DT) - 1);
    expect(events('fire')).toHaveLength(0);
    steps(60);
    expect(events('fire')).toHaveLength(1);
  });

  it('holds its fire beyond its opening range, even though the gun reaches', async () => {
    const { deckGun } = WEAPONS;
    expect(deckGun.range).toBeGreaterThan(SLOW_GUNNER.openFire + 20);
    const shots = async (distance: number) => {
      const { run, events } = await start([player, gunner(distance)]);
      run(3);
      return events('fire').length;
    };
    expect(await shots(SLOW_GUNNER.openFire + 40)).toBe(0);
    expect(await shots(SLOW_GUNNER.openFire - 20)).toBeGreaterThan(0);
  });

  it('leads a target that walks across', async () => {
    const walker = unit({ spawn: { x: -150, y: 0, z: 0 }, yaw: -Math.PI / 2 });
    const { run, mech, events } = await start([walker, gunner(middle)]);
    run(5, { throttle: 1 });
    // Without a lead, slugs would pass this far behind. Nothing on a mech is that wide.
    const { deckGun } = WEAPONS;
    const flight = middle / (deckGun.kind === 'slug' ? deckGun.speed : NaN);
    expect(mech(0).speed * flight).toBeGreaterThan(10);
    run(12);
    expect(events('impact').filter((e) => e.mech === 0).length).toBeGreaterThan(0);
  });

  it('holds fire without a line of sight, and walks around the wall', async () => {
    const { run, events, mech } = await start([player, gunner(middle)], wall);
    run(3);
    expect(events('fire')).toHaveLength(0);
    expect(states(events('pilotState'))).toEqual(['approach']);
    let fired = false;
    for (let i = 0; i < 90 && !fired; i++) {
      run(1);
      fired = events('fire').length > 0;
    }
    expect(fired).toBe(true);
    expect(Math.abs(mech(1).pose.position.x)).toBeGreaterThan(20);
  });

  it('holds fire while hot, and starts again once it has cooled', async () => {
    const { run, steps, events, mech } = await start([player, gunner(middle)]);
    run(3);
    const m = mech(1);
    m.heat = SLOW_GUNNER.holdFireHeat + 1;
    steps(1);
    expect(states(events('pilotState'))).toEqual(['cool']);
    run((SLOW_GUNNER.holdFireHeat - SLOW_GUNNER.resumeHeat) / HEAT.coolingPerSecond - 0.2);
    expect(events('fire')).toHaveLength(0);
    run(6);
    expect(events('fire').length).toBeGreaterThan(0);
  });

  it('follows the same limits as the player', async () => {
    const { steps, mech } = await start([player, gunner(middle, { yaw: 0 })]);
    const { trawler } = CHASSIS;
    const m = mech(1);
    for (let i = 0; i < 600; i++) {
      const before = { ...m.pose, speed: m.speed };
      steps(1);
      expect(Math.abs(m.pose.torsoYaw - before.torsoYaw)).toBeLessThanOrEqual(trawler.torsoTwistDeg * DEG * DT + 1e-9);
      expect(Math.abs(m.pose.legYaw - before.legYaw)).toBeLessThanOrEqual(trawler.legTurnDeg * DEG * DT + 1e-9);
      expect(Math.abs(m.speed - before.speed)).toBeLessThanOrEqual(trawler.braking * DT + 1e-9);
    }
    expect(weaponOf(m).ammo).toBeLessThan(WEAPONS.deckGun.ammo ?? 0);
  });

  it('goes idle when its target is destroyed', async () => {
    const { run, steps, events, mech } = await start([player, gunner(middle)]);
    run(2);
    mech(0).parts.hull.plating = 0;
    mech(0).parts.hull.frame = 1;
    for (let i = 0; i < 60 && mech(0).alive; i++) run(1);
    expect(mech(0).alive).toBe(false);
    steps(1);
    run(4);
    expect(mech(1).target).toBe(-1);
    expect(mech(1).speed).toBe(0);
    expect(events('fire')).toHaveLength(0);
  });
});

describe('the whole fight', () => {
  const at = (x: number, z: number) => ({ x, y: terrainHeight(TEST_SCENE.terrain, x, z), z });
  const fight = async (seed: number) => {
    const units = [
      player,
      gunner(0, { spawn: at(30, -120) }),
      gunner(0, { spawn: at(-60, 90), loadout: loadout('arcCutter', null) }),
    ];
    const { run, sim, events } = await start(units, TEST_SCENE, { seed });
    const log: SimEvent[] = [];
    for (let i = 0; i < 40; i++) {
      run(1, { throttle: i < 2 ? 1 : 0, turn: Math.sin(i), aimYaw: 0.01 * Math.cos(i), fire: [i % 3 === 0, true, false] });
      log.push(...events());
    }
    return { state: structuredClone(sim.state), log };
  };

  it('is identical for the same seed and commands', async () => {
    const a = await fight(7);
    expect(a.log.some((e) => e.kind === 'partDamaged')).toBe(true);
    expect(await fight(7)).toEqual(a);
  });

  it('differs for another seed', async () => {
    expect((await fight(8)).log).not.toEqual((await fight(7)).log);
  });
});
