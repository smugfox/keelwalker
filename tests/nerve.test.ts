import { describe, expect, it } from 'vitest';
import { NERVE } from '../src/data/enemies';
import { PUMPHOUSE } from '../src/data/mission';
import { RETREAT } from '../src/data/pilots';
import { PILOT_STATES } from '../src/sim/pilots';
import type { EnemyKind, MechState, PartId, SimEvent, UnitSpec } from '../src/types';
import { FIRE_LEFT, FIRE_RIGHT, dummy, loadout, unit, weaponOf, withBoxes } from './helpers';
import { heal, play } from './missionHelpers';

const enemy = (pilot: EnemyKind, z: number, u: Partial<UnitSpec> = {}): UnitSpec =>
  dummy({ pilot, loadout: PUMPHOUSE.loadouts[pilot], spawn: { x: 0, y: 0, z }, ...u });
const armed = unit({ loadout: loadout('needleArray', 'deckGun') });
/** Far off and out of reach, unless told otherwise. */
const pair = (u: Partial<UnitSpec> = {}) => play({ units: [armed, enemy('runner', -700, u)] });
const strip = (m: MechState, part: PartId, plating: number, frame: number): void => {
  m.parts[part].plating = plating;
  m.parts[part].frame = frame;
};
const states = (events: SimEvent[]) => events.filter((e) => e.mech === 1).map((e) => PILOT_STATES[e.value]);

describe('nerve', () => {
  it('drifts back to where it started, from both sides', async () => {
    // Unarmed, so that nothing else moves it.
    const { run, mech } = await pair({ loadout: loadout(null, null, 'skiff') });
    expect(mech(1).nerve).toBe(NERVE.start);
    mech(1).nerve = 2;
    run(10);
    expect(mech(1).nerve).toBeCloseTo(2 + 10 * NERVE.returnPerSecond, 6);
    mech(1).nerve = 9;
    run(10);
    expect(mech(1).nerve).toBeCloseTo(9 - 10 * NERVE.returnPerSecond, 6);
    run(60);
    expect(mech(1).nerve).toBe(NERVE.start);
  });

  /** Shoots the one part of a target that stands still, and returns how its nerve moved. */
  const shot = async (part: PartId, plating: number, frame: number, prepare?: (m: MechState) => void) => {
    const { steps, run, mech, aimAt, events } = await play({ units: [armed, enemy('hunter', -100)] });
    const m = mech(1);
    m.pilot = 'none';
    steps(1);
    const x = { hull: 0, leftArm: 2.75, rightArm: -2.75, leftLeg: 1.5, rightLeg: -1.5 }[part];
    aimAt(x, part.endsWith('Leg') ? 2.7 : 8, -100);
    m.pilot = 'hunter';
    strip(m, part, plating, frame);
    prepare?.(m);
    const before = m.nerve;
    steps(1, FIRE_LEFT);
    const hit = events('impact').map((e) => e.part);
    run(0);
    return { change: m.nerve - before, hit };
  };

  it('falls when plating goes, a limb goes and a second arm goes', async () => {
    const plating = await shot('hull', 5, 60);
    expect(plating.hit).toEqual(['hull']);
    expect(plating.change).toBeCloseTo(NERVE.platingLost, 1);
    const arm = await shot('leftArm', 0, 3);
    expect(arm.hit).toEqual(['leftArm']);
    expect(arm.change).toBeCloseTo(NERVE.armLost, 1);
    const second = await shot('leftArm', 0, 3, (m) => strip(m, 'rightArm', 0, 0));
    expect(second.change).toBeCloseTo(NERVE.secondArmLost, 1);
    const leg = await shot('leftLeg', 0, 3);
    expect(leg.hit).toEqual(['leftLeg']);
    expect(leg.change).toBeCloseTo(NERVE.legLost, 1);
    const both = await shot('leftArm', 5, 3);
    expect(both.change).toBeCloseTo(NERVE.platingLost + NERVE.armLost, 1);
  });

  it('falls on a shutdown', async () => {
    const { steps, mech } = await pair();
    mech(1).heat = 100;
    steps(1);
    expect(mech(1).shutdown).toBe(true);
    expect(mech(1).nerve).toBeCloseTo(NERVE.start + NERVE.shutdown, 1);
  });

  it('falls for the others when one of them is destroyed', async () => {
    const { steps, mech, aimAt } = await play({
      units: [armed, dummy({ spawn: { x: 0, y: 0, z: -100 } }), enemy('runner', -700), enemy('hunter', -700, { spawn: { x: 60, y: 0, z: -700 } })],
    });
    aimAt(0, 8.6, -100);
    strip(mech(1), 'hull', 0, 1);
    steps(1, FIRE_LEFT);
    expect(mech(1).alive).toBe(false);
    for (const id of [2, 3]) expect(mech(id).nerve).toBeCloseTo(NERVE.start + NERVE.allyDestroyed, 1);
  });

  it('rises for a hit on the player, but once for a burst', async () => {
    const { run, events, mech } = await play({ units: [armed, enemy('runner', -110)] });
    let hits = 0;
    let rises = 0;
    let before = mech(1).nerve;
    for (let i = 0; i < 60 * 20; i++) {
      run(1 / 60);
      heal(mech(0));
      hits += events('partDamaged').filter((e) => e.mech === 0 && e.other === 1).length;
      if (mech(1).nerve - before > NERVE.landedHit / 2) rises++;
      before = mech(1).nerve;
    }
    expect(hits).toBeGreaterThan(10);
    expect(rises).toBeGreaterThan(1);
    expect(rises).toBeLessThan(hits / 2);
  });

  it('is only for the mission\'s enemies', async () => {
    const { run, mech } = await play({
      units: [armed, enemy('hunter', -90), dummy({ pilot: 'slowGunner', spawn: { x: 60, y: 0, z: -300 } })],
    });
    for (const id of [0, 2]) mech(id).heat = 100;
    run(5, FIRE_RIGHT);
    expect(mech(0).nerve).toBe(NERVE.start);
    expect(mech(2).nerve).toBe(NERVE.start);
  });
});

describe('what nerve does', () => {
  const cover = withBoxes(
    { center: { x: 30, y: 8, z: -260 }, half: { x: 14, y: 8, z: 4 }, yaw: 0.2 },
    { center: { x: -60, y: 8, z: -330 }, half: { x: 9, y: 8, z: 9 }, yaw: 0 },
  );
  const at = async (kind: EnemyKind, nerve: number, seconds: number, z = -250) => {
    const game = await play({ scene: cover, units: [armed, enemy(kind, z)] });
    game.mech(1).nerve = nerve;
    game.run(seconds, {}, () => {
      game.mech(1).nerve = nerve;
      heal(game.mech(0));
    });
    const { position } = game.mech(1).pose;
    return { ...game, states: states(game.events('pilotState')), range: Math.hypot(position.x, position.z), shots: game.events('fire').length };
  };

  it('at 7 it rushes: closer, and with more shots', async () => {
    const calm = await at('runner', 6, 40, -200);
    const bold = await at('runner', 8, 40, -200);
    expect(calm.states).toContain('circle');
    expect(calm.states).not.toContain('rush');
    expect(bold.states).toEqual(['rush']);
    expect(bold.shots).toBeGreaterThan(calm.shots * 1.2);
  });

  it('under 4 it backs into cover and shoots less', async () => {
    const calm = await at('hunter', 6, 60);
    const wary = await at('hunter', 3, 60);
    expect(wary.states).toContain('cover');
    expect(wary.states).not.toContain('peek');
    expect(wary.mech(1).speed).toBeCloseTo(0, 1);
    expect(wary.shots).toBeLessThan(calm.shots / 2);
  });

  it('under 2 it runs, cools down and comes back', async () => {
    const { run, mech, events } = await play({ units: [armed, enemy('runner', -120)] });
    run(3);
    mech(1).nerve = 1.2;
    mech(1).heat = 60;
    run(8, {}, () => heal(mech(0)));
    expect(states(events('pilotState'))).toContain('retreat');
    const { position } = mech(1).pose;
    expect(Math.hypot(position.x, position.z)).toBeGreaterThan(200);
    // Back to its senses, once cool.
    const wait = (NERVE.retreatBelow + RETREAT.nerveMargin - 1.2) / NERVE.returnPerSecond;
    run(wait + 25, {}, () => heal(mech(0)));
    expect(mech(1).heat).toBeLessThan(60);
    expect(states(events('pilotState')).some((s) => s === 'approach' || s === 'circle')).toBe(true);
    expect(weaponOf(mech(1)).ammo).toBeGreaterThan(0);
  });
});
