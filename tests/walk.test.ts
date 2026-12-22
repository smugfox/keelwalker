import { describe, expect, it } from 'vitest';
import { FEEL } from '../src/data/feel';
import { LAYOUTS } from '../src/data/layout';
import { GREY_BOX_TERRAIN, terrainHeight } from '../src/data/terrain';
import { type HeightAt, Walk, type WalkInput } from '../src/render/mechs/walk';
import type { ChassisId, Vec3 } from '../src/types';

const rough: HeightAt = (x, z) => terrainHeight(GREY_BOX_TERRAIN, x, z);
const DT = 1 / 60;
const TOP: Record<ChassisId, number> = { skiff: 24, trawler: 17, icebreaker: 11 };
const STEP: Record<ChassisId, number> = { skiff: 6.8, trawler: 6.5, icebreaker: 6 };

/** Drives a walk the way the sim would: position from speed, steps from distance and turning. */
const drive = (
  id: ChassisId,
  heightAt: HeightAt,
  seconds: number,
  plan: (t: number) => { speed: number; turn?: number },
  each: (walk: Walk, input: WalkInput, t: number) => void,
) => {
  const walk = new Walk(LAYOUTS[id], FEEL, heightAt);
  const input: WalkInput = {
    x: 40, y: heightAt(40, 30), z: 30, legYaw: 0, steps: 0, speed: 0, topSpeed: TOP[id], lostLeg: -1,
  };
  walk.update(input, DT);
  for (let i = 1; i <= seconds * 60; i++) {
    const { speed, turn = 0 } = plan(i * DT);
    input.speed = speed;
    input.legYaw += turn * DT;
    input.x -= Math.sin(input.legYaw) * speed * DT;
    input.z -= Math.cos(input.legYaw) * speed * DT;
    input.y = heightAt(input.x, input.z);
    const length = STEP[id] * (0.45 + 0.55 * Math.min(1, Math.abs(speed) / TOP[id]));
    input.steps += (speed / length + Math.abs(turn) * 1.2) * DT;
    walk.update(input, DT);
    each(walk, input, i * DT);
  }
};
const distance = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const ids: ChassisId[] = ['skiff', 'trawler', 'icebreaker'];

describe('walk', () => {
  it.each(ids)('keeps the planted feet of a %s still, on rough ground', (id) => {
    const last = [{ x: 0, y: 0, z: 0, planted: false }, { x: 0, y: 0, z: 0, planted: false }];
    let worst = 0;
    let checked = 0;
    drive(id, rough, 12, (t) => ({ speed: Math.min(TOP[id], t * 5), turn: Math.sin(t) * 0.3 }), (walk) => {
      walk.legs.forEach((leg, i) => {
        const was = last[i];
        if (!was) return;
        if (leg.planted && was.planted) {
          worst = Math.max(worst, distance(leg.foot, was));
          checked++;
        }
        if (leg.planted) expect(leg.foot.y).toBeCloseTo(rough(leg.foot.x, leg.foot.z), 1);
        expect(leg.foot.y).toBeGreaterThan(rough(leg.foot.x, leg.foot.z) - 0.05);
        Object.assign(was, leg.foot, { planted: leg.planted });
      });
    });
    expect(checked).toBeGreaterThan(300);
    expect(worst).toBeLessThan(0.02);
  });

  it.each(ids)('keeps the leg bones of a %s at their own length', (id) => {
    const { thigh, shin } = LAYOUTS[id];
    drive(id, rough, 8, (t) => ({ speed: Math.min(TOP[id], t * 4) }), (walk) => {
      for (const leg of walk.legs) {
        expect(distance(leg.hip, leg.knee)).toBeCloseTo(thigh, 3);
        expect(distance(leg.knee, leg.ankle)).toBeCloseTo(shin, 3);
      }
    });
  });

  it('lands a foot as steps passes a whole number, left on even, and the other foot in reverse', () => {
    for (const sign of [1, -1]) {
      const planted = [true, true];
      let landings = 0;
      drive('trawler', () => 0, 8, (t) => ({ speed: sign * Math.min(5, t * 4) }), (walk, input, t) => {
        walk.legs.forEach((leg, i) => {
          if (leg.planted && !planted[i] && t > 1) {
            landings++;
            const nearest = Math.round(input.steps);
            expect(Math.abs(input.steps - nearest)).toBeLessThan(0.05);
            expect(Math.abs(nearest % 2)).toBe(sign > 0 ? i : 1 - i);
          }
          planted[i] = leg.planted;
        });
      });
      expect(landings).toBeGreaterThan(4);
    }
  });

  it.each(ids)('never jolts a %s, through a start, a stop and a reversal', (id) => {
    let body = NaN;
    const feet = [NaN, NaN];
    const plan = (t: number) => ({ speed: t < 4 ? Math.min(TOP[id], t * 6) : Math.max(-0.4 * TOP[id], TOP[id] - (t - 4) * 7) });
    drive(id, rough, 10, plan, (walk) => {
      if (!Number.isNaN(body)) expect(Math.abs(walk.body.y - body)).toBeLessThan(0.25);
      body = walk.body.y;
      walk.legs.forEach((leg, i) => {
        const y = feet[i] ?? NaN;
        if (!Number.isNaN(y)) expect(Math.abs(leg.foot.y - y)).toBeLessThan(0.45);
        feet[i] = leg.foot.y;
      });
    });
  });

  it('settles when standing', () => {
    const walk = new Walk(LAYOUTS.trawler, FEEL, () => 0);
    const input: WalkInput = { x: 0, y: 0, z: 0, legYaw: 0, steps: 0, speed: 0, topSpeed: 17, lostLeg: -1 };
    for (let i = 0; i < 120; i++) walk.update(input, DT);
    const y = walk.body.y;
    for (let i = 0; i < 60; i++) walk.update(input, DT);
    expect(walk.body.y).toBeCloseTo(y, 5);
    expect(y).toBeCloseTo(LAYOUTS.trawler.hipHeight, 1);
  });
});
