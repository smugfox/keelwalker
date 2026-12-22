import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA } from '../src/data/controls';
import { CHASSIS } from '../src/data/chassis';
import { FEEL } from '../src/data/feel';
import { LAYOUTS } from '../src/data/layout';
import { GREY_BOX_TERRAIN, terrainHeight } from '../src/data/terrain';
import { greyBox } from '../src/data/testScene';
import { CameraRig } from '../src/render/camera';
import { GreyMech } from '../src/render/mechs/greyMech';
import type { SceneSpec } from '../src/types';
import { DEG, FIRE_LEFT, FIRE_RIGHT, type Orders, dummy, health, loadout, start, unit, withBoxes } from './helpers';

/** Problems found in the phase 1 review, each measured the way it was found. */

const ground = (x: number, z: number): number => terrainHeight(GREY_BOX_TERRAIN, x, z);
const hills: SceneSpec = { terrain: GREY_BOX_TERRAIN, boxes: [] };
const at = (x: number, z: number, yaw = 0) => unit({ spawn: { x, y: ground(x, z), z }, yaw });
const drawn = (heightAt = ground) => new GreyMech(CHASSIS.trawler, LAYOUTS.trawler, FEEL, heightAt, 0x808080);

/** Fastest any foot moves in one frame while the mech is slower than 1.5 m/s, meters. */
const worstStep = async (moving: number, then: Orders, first: Orders = { throttle: 1 }): Promise<number> => {
  const { steps, sim } = await start([at(60, 60)], hills);
  const grey = drawn();
  let worst = 0;
  const feet = grey.walk.legs.map((l) => ({ ...l.foot }));
  for (let i = 0; i < moving + 240; i++) {
    const m = steps(1, i < moving ? first : then);
    grey.update(m, 1, 1 / 60);
    grey.walk.legs.forEach((leg, k) => {
      const was = feet[k];
      if (!was) return;
      const step = Math.hypot(leg.foot.x - was.x, leg.foot.y - was.y, leg.foot.z - was.z);
      if (i > 2 && Math.abs(m.speed) < 1.5) worst = Math.max(worst, step);
      Object.assign(was, leg.foot);
    });
  }
  expect(sim.state.tick).toBeGreaterThan(200);
  return worst;
};

describe('feet', () => {
  it.each([['a stop', { stop: true }], ['a reversal', { throttle: -1 }]] as const)('never jump during %s', async (_, then) => {
    let worst = 0;
    for (let moving = 60; moving < 160; moving += 5) worst = Math.max(worst, await worstStep(moving, then));
    expect(worst).toBeLessThan(0.4);
  });

  it('come down while pushing against a wall', async () => {
    const { run } = await start([unit()], withBoxes({ center: { x: 0, y: 8, z: -20 }, half: { x: 30, y: 8, z: 2 }, yaw: 0 }));
    const grey = drawn(() => 0);
    const m = run(6, { throttle: 1 });
    expect(m.pose.steps).toBe(Math.round(m.pose.steps));
    for (let i = 0; i < 60; i++) grey.update(run(1 / 60, { throttle: 1 }), 1, 1 / 60);
    for (const leg of grey.walk.legs) expect(leg.foot.y).toBeCloseTo(0, 2);
  });
});

describe('walls', () => {
  it.each([[10, 15], [20, 13], [45, 7]])('are slid along at %i degrees without grinding to a halt', async (deg, least) => {
    const wall = withBoxes({ center: { x: 0, y: 8, z: 0 }, half: { x: 300, y: 8, z: 2 }, yaw: 0 });
    const { run } = await start([unit({ spawn: { x: -150, y: 0, z: 8 }, yaw: -(90 - deg) * DEG })], wall);
    run(6, { throttle: 1 });
    const early = run(1, { throttle: 1 }).speed;
    const m = run(3, { throttle: 1 });
    expect(m.speed).toBeGreaterThan(least);
    expect(Math.abs(m.speed - early)).toBeLessThan(0.3);
    expect(m.speed).toBeLessThanOrEqual(CHASSIS.trawler.topSpeed);
    expect(m.pose.position.z).toBeGreaterThan(4.4);
  });

  it.each([['right', FIRE_RIGHT, 1], ['left', FIRE_LEFT, -1]] as const)('on the %s do not swallow the gun', async (_, fire, side) => {
    const wall = withBoxes({ center: { x: side * 4.52, y: 8, z: 0 }, half: { x: 2, y: 8, z: 40 }, yaw: 0 });
    const s = await start([unit({ loadout: loadout('arcCutter', 'deckGun') }), dummy({ spawn: { x: 0, y: 0, z: -80 } })], wall);
    const before = health(s.mech(1));
    s.steps(1, fire);
    s.run(2);
    expect(health(s.mech(1))).toBeLessThan(before - 15);
  });
});

it('the enemy stops when it is switched off', async () => {
  const { scene, units } = greyBox(1);
  const own = units.map((u) => ({ ...u }));
  const { run, mech } = await start(own, scene);
  run(3);
  expect(Math.abs(mech(2).speed)).toBeGreaterThan(1);
  const enemy = own[2];
  if (enemy) enemy.pilot = 'none';
  run(3);
  expect(mech(2).speed).toBe(0);
});

describe('a wreck', () => {
  it.each([[60, 60, 0], [60, 60, 1.6], [130, -40, 3.14], [130, -80, 0], [112, -60, 1.6], [112, -60, 4.7]])(
    'at %i, %i facing %f lies on the ground, and the cockpit view stays above it',
    async (x, z, yaw) => {
      const { steps, mech } = await start([at(x, z, yaw)], hills);
      const grey = drawn();
      const camera = new PerspectiveCamera();
      const rig = new CameraRig(camera, hills, FEEL);
      rig.toggle();
      steps(30);
      grey.update(mech(0), 1, 1 / 60);
      mech(0).alive = false;
      for (let i = 0; i < 120; i++) {
        grey.update(mech(0), 1, 1 / 60);
        rig.update(1 / 60, grey, LAYOUTS.trawler, false);
        expect(camera.position.y).toBeGreaterThan(ground(camera.position.x, camera.position.z) + CAMERA.clearance - 0.01);
      }
      grey.group.updateMatrixWorld(true);
      const { center } = LAYOUTS.trawler.boxes.hull;
      const hull = grey.torso.localToWorld(camera.position.clone().set(center.x, center.y, center.z));
      const above = hull.y - ground(hull.x, hull.z);
      expect(above).toBeGreaterThan(0);
      expect(above).toBeLessThan(4);
    },
  );
});

it.each([[60, -60, -1.57], [200, -60, 1.57], [130, 10, 0]])('the camera never jump-cuts while crossing the hill from %i, %i', async (x, z, yaw) => {
  const { steps } = await start([at(x, z, yaw)], hills);
  const grey = drawn();
  const camera = new PerspectiveCamera();
  const rig = new CameraRig(camera, hills, { ...FEEL, cameraShake: 0 });
  const was = camera.position.clone();
  let worst = 0;
  for (let i = 0; i < 1200; i++) {
    grey.update(steps(1, { throttle: 1 }), 1, 1 / 60);
    rig.update(1 / 60, grey, LAYOUTS.trawler, false);
    if (i > 0) worst = Math.max(worst, camera.position.distanceTo(was));
    was.copy(camera.position);
  }
  expect(worst).toBeLessThan(2);
});
