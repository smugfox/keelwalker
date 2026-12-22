import { describe, expect, it } from 'vitest';
import { CHASSIS } from '../src/data/chassis';
import { DRONES } from '../src/data/drones';
import { DIFFICULTY, ENEMY_CHASSIS, NERVE } from '../src/data/enemies';
import { PUMPHOUSE, PUMPHOUSE_SCENE, pumphouse } from '../src/data/mission';
import { terrainHeight } from '../src/data/terrain';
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
  it('waves are the spec\'s', () => {
    const count = (list: readonly string[], kind: string) => list.filter((k) => k === kind).length;
    const waves = PUMPHOUSE.waves.map(({ mechs, drones }) => [
      count(mechs, 'runner'), count(mechs, 'hunter'), count(mechs, 'breaker'), count(drones, 'skimmer'), count(drones, 'crawler'),
    ]);
    expect(waves).toEqual([[1, 0, 0, 4, 0], [0, 2, 0, 0, 3], [2, 0, 1, 0, 2]]);
  });

  it('small enemies, difficulty and nerve are the spec\'s', () => {
    expect([DRONES.skimmer.speed, DRONES.skimmer.health, DRONES.crawler.speed, DRONES.crawler.health]).toEqual([25, 15, 8, 40]);
    expect(Object.values(DIFFICULTY).map((d) => [d.aimErrorDeg, d.reactionSeconds])).toEqual([[3, 0.9], [1.9, 0.6], [0.9, 0.35]]);
    expect([NERVE.start, NERVE.rushAt, NERVE.cautiousBelow, NERVE.retreatBelow]).toEqual([6, 7, 4, 2]);
  });

  it('every loadout fits its chassis', () => {
    const { chassis, units } = pumphouse(1);
    for (const loadout of [...Object.values(PUMPHOUSE.loadouts), ...units.map((u) => u.loadout)]) {
      const fits = Object.values(loadout.mounts).filter((m) => m !== null);
      expect(fits.reduce((sum, m) => sum + WEAPONS[m.weapon].tons, 0)).toBeLessThanOrEqual(chassis[loadout.chassis].payload);
    }
  });

  it('nobody starts in a box, a pool or the rim', () => {
    const player = pumphouse(1).units[0]?.spawn ?? { x: 0, z: 0 };
    const spots = [...PUMPHOUSE.spawns, player, PUMPHOUSE.pad];
    for (const { x, z } of spots) {
      expect(Math.hypot(x, z)).toBeLessThan(350);
      for (const b of [...PUMPHOUSE_SCENE.boxes, PUMPHOUSE.objective.box]) {
        expect(Math.hypot(b.center.x - x, b.center.z - z)).toBeGreaterThan(Math.hypot(b.half.x, b.half.z) + 3.1);
      }
      for (const p of PUMPHOUSE_SCENE.pools) expect(Math.hypot(p.x - x, p.z - z)).toBeGreaterThan(p.radius + 3.1);
    }
  });

  it('pools are hollows that hold their brine', () => {
    const { terrain, pools } = PUMPHOUSE_SCENE;
    for (const p of pools) {
      expect(p.level - terrainHeight(terrain, p.x, p.z)).toBeGreaterThan(0.8);
      for (let a = 0; a < 6.28; a += 0.3) {
        expect(terrainHeight(terrain, p.x + Math.cos(a) * p.radius * 1.1, p.z + Math.sin(a) * p.radius * 1.1)).toBeGreaterThan(p.level);
      }
    }
  });

  it('mission numbers are positive', () => {
    expect(PUMPHOUSE.intermissionSeconds).toBe(15);
    expect(PUMPHOUSE.objective.health).toBe(400);
  });

  it('every enemy kind maps to a chassis', () => {
    expect(ENEMY_CHASSIS).toEqual({ runner: 'skiff', hunter: 'trawler', breaker: 'icebreaker' });
  });
});

// Type-level guard: a weapon id key must be a WeaponSpec.
const _typed: WeaponSpec = WEAPONS.rivetGun;
void _typed;
