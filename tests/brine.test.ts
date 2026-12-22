import { expect, it } from 'vitest';
import { PUMPHOUSE_SCENE, pumphouse } from '../src/data/mission';
import { HEAT } from '../src/data/rules';
import type { SceneSpec } from '../src/types';
import { DT, open, start, unit } from './helpers';
import { play } from './missionHelpers';

const pool = (level: number): SceneSpec => ({ ...open, pools: [{ x: 0, z: -30, radius: 10, level }] });
const at = (z: number) => unit({ spawn: { x: 0, y: 0, z } });

it('brine doubles the cooling, below the warning and above it', async () => {
  const cooled = async (z: number, heat: number) => {
    const { steps, mech } = await start([at(z)], pool(1));
    steps(2);
    mech(0).heat = heat;
    steps(1);
    return heat - mech(0).heat;
  };
  for (const heat of [40, 90]) {
    const dry = await cooled(0, heat);
    expect(dry).toBeCloseTo(HEAT.coolingPerSecond * (heat > HEAT.warningAt ? 1 - HEAT.warningCoolingLoss : 1) * DT, 9);
    expect(await cooled(-30, heat)).toBeCloseTo(dry * HEAT.brineCoolingMultiplier, 9);
  }
});

it('does not double the coolant', async () => {
  const { steps, mech } = await start([at(-30)], pool(1));
  steps(2);
  mech(0).heat = 95;
  steps(1, { flush: true });
  expect(95 - mech(0).heat).toBeLessThan((HEAT.flushHeat / HEAT.flushSeconds + 2 * HEAT.coolingPerSecond) * DT);
});

it('counts only while the feet are in it', async () => {
  const { run, steps, mech } = await start([at(0)], pool(1));
  steps(1);
  expect(mech(0).inBrine).toBe(false);
  const wet: number[] = [];
  for (let i = 0; i < 600; i++) {
    steps(1, { throttle: 1 });
    if (mech(0).inBrine) wet.push(mech(0).pose.position.z);
  }
  expect(Math.max(...wet)).toBeCloseTo(-20, 0);
  expect(Math.min(...wet)).toBeCloseTo(-40, 0);
  expect(mech(0).inBrine).toBe(false);
  run(1);
  // Above the surface is dry, even inside the circle.
  const dry = await start([at(-30)], pool(-0.5));
  dry.steps(5);
  expect(dry.mech(0).inBrine).toBe(false);
});

it('works in the pools of the mission map', async () => {
  for (const { x, z, level } of PUMPHOUSE_SCENE.pools) {
    const { units } = pumphouse(1);
    const { run, mech } = await play({ scene: PUMPHOUSE_SCENE, units: units.map((u) => ({ ...u, spawn: { x, y: level, z } })) });
    run(1);
    expect(mech(0).inBrine).toBe(true);
  }
});
