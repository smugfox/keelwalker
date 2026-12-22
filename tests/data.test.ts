import { describe, expect, it } from 'vitest';
import { CHASSIS } from '../src/data/chassis';
import { ENEMY_CHASSIS, PUMPHOUSE } from '../src/data/mission';
import { DAMAGE, HEAT, PILOT } from '../src/data/rules';
import { WEAPONS } from '../src/data/weapons';
import type { ChassisId, ChassisSpec, WeaponSpec } from '../src/types';

const ORDER: ChassisId[] = ['skiff', 'trawler', 'icebreaker'];
const lightest = CHASSIS.skiff;

/** Every number in a nested plain object. */
const numbersIn = (value: unknown): number[] => {
  if (typeof value === 'number') return [value];
  if (value && typeof value === 'object') return Object.values(value).flatMap(numbersIn);
  return [];
};

describe('chassis table', () => {
  it.each(ORDER)('%s has finite, positive numbers', (id) => {
    for (const n of numbersIn(CHASSIS[id])) {
      expect(Number.isFinite(n)).toBe(true);
      expect(n).toBeGreaterThan(0);
    }
  });

  it('keys match ids and names', () => {
    expect(Object.keys(CHASSIS).sort()).toEqual([...ORDER].sort());
    for (const id of ORDER) expect(CHASSIS[id].id).toBe(id);
  });

  it('heights are 8 to 13 meters', () => {
    for (const id of ORDER) {
      expect(CHASSIS[id].height).toBeGreaterThanOrEqual(8);
      expect(CHASSIS[id].height).toBeLessThanOrEqual(13);
    }
  });

  it('fractions are within 0 to 1', () => {
    for (const id of ORDER) {
      expect(CHASSIS[id].reverseFraction).toBeGreaterThan(0);
      expect(CHASSIS[id].reverseFraction).toBeLessThanOrEqual(1);
    }
  });

  it('heavier chassis are slower, turn less, twist less, pitch less, accelerate less', () => {
    const [a, b, c] = ORDER.map((id) => CHASSIS[id]) as [ChassisSpec, ChassisSpec, ChassisSpec];
    for (const [light, heavy] of [[a, b], [b, c]] as const) {
      expect(heavy.mass).toBeGreaterThan(light.mass);
      expect(heavy.topSpeed).toBeLessThan(light.topSpeed);
      expect(heavy.legTurnDeg).toBeLessThan(light.legTurnDeg);
      expect(heavy.torsoTwistDeg).toBeLessThan(light.torsoTwistDeg);
      expect(heavy.aimPitchDeg).toBeLessThan(light.aimPitchDeg);
      expect(heavy.acceleration).toBeLessThan(light.acceleration);
    }
  });

  it('heavier chassis have more plating, frame and payload', () => {
    const [a, b, c] = ORDER.map((id) => CHASSIS[id]) as [ChassisSpec, ChassisSpec, ChassisSpec];
    for (const [light, heavy] of [[a, b], [b, c]] as const) {
      expect(heavy.payload).toBeGreaterThan(light.payload);
      for (const part of ['hull', 'arm', 'leg'] as const) {
        expect(heavy[part].plating).toBeGreaterThan(light[part].plating);
        expect(heavy[part].frame).toBeGreaterThan(light[part].frame);
      }
    }
  });

  it('matches spec literals', () => {
    expect(CHASSIS.skiff.topSpeed).toBe(24);
    expect(CHASSIS.trawler.mass).toBe(55);
    expect(CHASSIS.icebreaker.legTurnDeg).toBe(34);
    expect(CHASSIS.icebreaker.torsoTwistDeg).toBe(65);
    expect(CHASSIS.trawler.payload).toBe(22);
    expect(CHASSIS.skiff.hull).toEqual({ plating: 52, frame: 40 });
    expect(CHASSIS.trawler.arm).toEqual({ plating: 45, frame: 33 });
    expect(CHASSIS.icebreaker.leg).toEqual({ plating: 100, frame: 72 });
  });
});

describe('weapon table', () => {
  const ids = Object.keys(WEAPONS) as (keyof typeof WEAPONS)[];

  it('keys match ids', () => {
    expect(ids.sort()).toEqual(['arcCutter', 'deckGun', 'depthMortar', 'flareRack', 'needleArray', 'rivetGun']);
    for (const id of ids) expect(WEAPONS[id].id).toBe(id);
  });

  it.each(ids)('%s has finite, positive numbers', (id) => {
    for (const n of numbersIn(WEAPONS[id])) {
      expect(Number.isFinite(n)).toBe(true);
      expect(n).toBeGreaterThan(0);
    }
  });

  it.each(ids)('%s ammo is null or a positive integer', (id) => {
    const ammo = WEAPONS[id].ammo;
    if (ammo !== null) {
      expect(Number.isInteger(ammo)).toBe(true);
      expect(ammo).toBeGreaterThan(0);
    }
  });

  it.each(ids)('%s fits the lightest payload on its own', (id) => {
    expect(WEAPONS[id].tons).toBeLessThanOrEqual(lightest.payload);
  });

  it('mounts match the spec', () => {
    expect(WEAPONS.arcCutter.mount).toBe('arm');
    expect(WEAPONS.needleArray.mount).toBe('arm');
    expect(WEAPONS.rivetGun.mount).toBe('arm');
    expect(WEAPONS.deckGun.mount).toBe('arm');
    expect(WEAPONS.flareRack.mount).toBe('shoulder');
    expect(WEAPONS.depthMortar.mount).toBe('shoulder');
  });

  it('beam duration is shorter than cycle', () => {
    const beam = WEAPONS.arcCutter;
    expect(beam.kind).toBe('beam');
    if (beam.kind === 'beam') expect(beam.duration).toBeLessThan(beam.cycle);
  });

  it('depth mortar speed squared over g covers its range', () => {
    const mortar = WEAPONS.depthMortar;
    expect(mortar.kind).toBe('arc');
    if (mortar.kind === 'arc') {
      expect((mortar.speed * mortar.speed) / 9.81).toBeGreaterThanOrEqual(mortar.range);
    }
  });

  it('matches spec literals', () => {
    const w = WEAPONS;
    expect([w.arcCutter.damage, w.arcCutter.heat, w.arcCutter.cycle, w.arcCutter.range]).toEqual([34, 24, 4.5, 450]);
    expect([w.needleArray.damage, w.needleArray.tons, w.needleArray.range]).toEqual([12, 3, 250]);
    expect([w.rivetGun.ammo, w.rivetGun.damage, w.rivetGun.cycle]).toEqual([400, 1.5, 0.12]);
    expect([w.deckGun.damage, w.deckGun.ammo, w.deckGun.range]).toEqual([50, 16, 650]);
    const flare = w.flareRack;
    expect(flare.kind).toBe('homing');
    if (flare.kind === 'homing') {
      expect([flare.damage, flare.count, flare.lockTime, flare.ammo]).toEqual([11, 5, 1.2, 70]);
    }
    const mortar = w.depthMortar;
    expect(mortar.kind).toBe('arc');
    if (mortar.kind === 'arc') {
      expect([mortar.damage, mortar.splashRadius, mortar.ammo]).toEqual([45, 12, 14]);
    }
  });
});

describe('rules', () => {
  it('pilot angles are positive and fractions are sane', () => {
    for (const n of numbersIn(PILOT)) expect(n).toBeGreaterThan(0);
    expect(PILOT.twistLimitDeg).toBe(110);
    expect(PILOT.slopeSlowDeg).toBeLessThan(50);
  });

  it('heat thresholds are ordered 0 < restartBelow < warningAt < max', () => {
    expect(HEAT.restartBelow).toBeGreaterThan(0);
    expect(HEAT.restartBelow).toBeLessThan(HEAT.warningAt);
    expect(HEAT.warningAt).toBeLessThan(HEAT.max);
    expect(HEAT.warningAt).toBe(70);
    expect(HEAT.restartBelow).toBe(50);
  });

  it('heat numbers are finite and positive', () => {
    for (const n of numbersIn(HEAT)) {
      expect(Number.isFinite(n)).toBe(true);
      expect(n).toBeGreaterThan(0);
    }
  });

  it('fractions are within 0 to 1', () => {
    expect(HEAT.warningCoolingLoss).toBeGreaterThanOrEqual(0);
    expect(HEAT.warningCoolingLoss).toBeLessThanOrEqual(1);
    expect(DAMAGE.armOverflowToHull).toBeGreaterThanOrEqual(0);
    expect(DAMAGE.armOverflowToHull).toBeLessThanOrEqual(1);
    expect(DAMAGE.oneLegSpeedFraction).toBeGreaterThanOrEqual(0);
    expect(DAMAGE.oneLegSpeedFraction).toBeLessThanOrEqual(1);
    expect(DAMAGE.platingPerSpareTon).toBeGreaterThanOrEqual(0);
    expect(DAMAGE.platingPerSpareTon).toBeLessThanOrEqual(1);
  });

  it('damage and heat literals match the spec', () => {
    expect(HEAT.coolingPerSecond).toBe(7);
    expect(HEAT.warningCoolingLoss).toBe(0.15);
    expect(HEAT.flushCharges).toBe(3);
    expect(HEAT.flushHeat).toBe(45);
    expect(HEAT.brineCoolingMultiplier).toBe(2);
    expect(DAMAGE.rearHullMultiplier).toBe(1.5);
    expect(DAMAGE.platingPerSpareTon).toBe(0.025);
  });
});

describe('mission', () => {
  it('waves are the ones from before the small enemies', () => {
    expect(PUMPHOUSE.waves).toEqual([
      ['runner', 'runner'],
      ['hunter', 'hunter', 'runner'],
      ['breaker', 'runner', 'runner'],
    ]);
  });

  it('mission numbers are positive', () => {
    expect(PUMPHOUSE.intermissionSeconds).toBe(15);
    expect(PUMPHOUSE.objectiveHealth).toBe(400);
  });

  it('every enemy kind maps to a chassis', () => {
    expect(ENEMY_CHASSIS).toEqual({ runner: 'skiff', hunter: 'trawler', breaker: 'icebreaker' });
  });
});

// Type-level guard: a weapon id key must be a WeaponSpec.
const _typed: WeaponSpec = WEAPONS.rivetGun;
void _typed;
