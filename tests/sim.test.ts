import { afterEach, describe, expect, it } from 'vitest';
import { TEST_CHASSIS, TEST_SCENE } from '../src/data/testScene';
import { createPhysics } from '../src/physics/rapier';
import { createCommands } from '../src/sim/commands';
import { Sim } from '../src/sim/sim';
import type { MechCommands, MechState, PhysicsPort, RayHit, SceneSpec } from '../src/types';

const open: SceneSpec = { ...TEST_SCENE, boxes: [] };
let physics: PhysicsPort | undefined;
afterEach(() => {
  physics?.dispose();
  physics = undefined;
});

const start = async (scene: SceneSpec) => {
  physics = await createPhysics();
  const sim = new Sim(physics, scene, TEST_CHASSIS, 1);
  const run = (seconds: number, commands: Partial<MechCommands>): MechState => {
    const c = [{ ...createCommands(), ...commands }];
    for (let i = 0; i < Math.round(seconds * 60); i++) sim.step(c);
    return player(sim);
  };
  return { sim, run };
};
const player = (sim: Sim): MechState => {
  const m = sim.state.mechs[0];
  if (!m) throw new Error('no player');
  return m;
};

describe('driving', () => {
  it('stands still on the ground without commands', async () => {
    const { run } = await start(open);
    const m = run(5, {});
    expect(m.grounded).toBe(true);
    expect(Math.abs(m.pose.position.y)).toBeLessThan(0.1);
    expect(Math.hypot(m.pose.position.x, m.pose.position.z)).toBeLessThan(0.001);
  });

  it('reaches top speed along -Z and keeps its throttle', async () => {
    const { run } = await start(open);
    run(2, { throttle: 1 });
    const m = run(3, {});
    expect(m.throttle).toBe(1);
    expect(m.speed).toBeCloseTo(TEST_CHASSIS.topSpeed, 1);
    expect(m.pose.position.z).toBeLessThan(-40);
    expect(Math.abs(m.pose.position.x)).toBeLessThan(0.01);
  });

  it('never loses or skips a step on open ground', async () => {
    const { run } = await start(open);
    run(6, { throttle: 1 });
    for (let i = 0; i < 300; i++) {
      const m = run(1 / 60, {});
      expect(m.prevPose.position.z - m.pose.position.z).toBeCloseTo(TEST_CHASSIS.topSpeed / 60, 4);
      expect(m.pose.position.y).toBeCloseTo(0, 4);
      expect(m.grounded).toBe(true);
    }
  });

  it('stops on X', async () => {
    const { run } = await start(open);
    run(4, { throttle: 1 });
    const m = run(3, { stop: true });
    expect(m.throttle).toBe(0);
    expect(m.speed).toBe(0);
  });

  it('limits reverse', async () => {
    const { run } = await start(open);
    const m = run(5, { throttle: -1 });
    expect(m.speed).toBeCloseTo(-TEST_CHASSIS.topSpeed * TEST_CHASSIS.reverseFraction, 1);
    expect(m.pose.position.z).toBeGreaterThan(5);
  });

  it('turns right at the leg turn rate', async () => {
    const { run } = await start(open);
    const m = run(1, { turn: 1 });
    expect((m.pose.legYaw * 180) / Math.PI).toBeCloseTo(-TEST_CHASSIS.legTurnDeg, 3);
    run(2, { throttle: 1 });
    expect(m.pose.position.x).toBeGreaterThan(1);
  });

  it('is stopped by a wall, with an event', async () => {
    const { sim, run } = await start(TEST_SCENE);
    const m = run(10, { throttle: 1 });
    // The wall's near face is at z = -66.
    expect(m.pose.position.z).toBeGreaterThan(-66 + TEST_CHASSIS.radius - 0.2);
    expect(m.pose.position.z).toBeLessThan(-60);
    expect(Math.abs(m.speed)).toBeLessThan(0.5);
    const kinds = Array.from({ length: sim.events.length }, (_, i) => sim.events.at(i).kind);
    expect(kinds).toContain('collision');
  });

  it('repeats exactly for the same commands', async () => {
    const drive = async () => {
      const { sim, run } = await start(TEST_SCENE);
      run(3, { throttle: 1, turn: 0.3 });
      run(6, { turn: -0.5 });
      const result = structuredClone(sim.state);
      physics?.dispose();
      physics = undefined;
      return result;
    };
    expect(await drive()).toEqual(await drive());
  });
});

describe('physics port', () => {
  const hit = (): RayHit => ({
    distance: 0, point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 0 }, owner: -1, part: null,
  });

  it('casts rays at the world and at hitboxes, and can ignore the shooter', async () => {
    const p = (physics = await createPhysics());
    p.addBox({ center: { x: 0, y: 5, z: -50 }, half: { x: 5, y: 5, z: 1 }, yaw: 0 });
    p.addMover(3, 2, 10, { x: 0, y: 0, z: -20 });
    p.setHitbox(3, 'leftArm', { x: 1, y: 1, z: 1 }, { x: 0, y: 5, z: -20 }, 0);
    p.step(1 / 60);
    const out = hit();
    const from = { x: 0, y: 5, z: 0 };
    const dir = { x: 0, y: 0, z: -1 };
    expect(p.castRay(from, dir, 100, -1, out)).toBe(true);
    expect(out).toMatchObject({ owner: 3, part: 'leftArm' });
    expect(out.distance).toBeCloseTo(19);
    expect(out.normal.z).toBeCloseTo(1);
    expect(p.castRay(from, dir, 100, 3, out)).toBe(true);
    expect(out).toMatchObject({ owner: -1, part: null });
    expect(out.distance).toBeCloseTo(49);
    expect(p.castRay(from, dir, 10, -1, out)).toBe(false);
    p.removeMover(3);
    p.step(1 / 60);
    p.castRay(from, dir, 100, -1, out);
    expect(out.owner).toBe(-1);
  });

  /** Flat until z = 0, then rising toward -Z. */
  const slope = async (degrees: number) => {
    const p = (physics = await createPhysics());
    const n = 40;
    const heights = new Float32Array((n + 1) * (n + 1));
    for (let col = 0; col <= n; col++) {
      for (let row = 0; row <= n; row++) {
        const z = (row / n - 0.5) * 200;
        heights[col * (n + 1) + row] = Math.max(0, -z) * Math.tan((degrees * Math.PI) / 180);
      }
    }
    p.addHeightfield(n, n, heights, 200, 200);
    p.addMover(0, 2.5, 11, { x: 1, y: 0, z: 20 });
    p.step(1 / 60);
    const at = { x: 1, y: 0, z: 20 };
    const out = { x: 0, y: 0, z: 0, grounded: false };
    for (let i = 0; i < 200; i++) {
      p.moveMover(0, 0, 0, -0.2, out);
      at.x += out.x;
      at.y += out.y;
      at.z += out.z;
      p.step(1 / 60);
    }
    return { at, out };
  };

  it('walks up a 45 degree slope', async () => {
    const { at, out } = await slope(45);
    expect(at.z).toBeCloseTo(-20, 1);
    expect(at.y).toBeCloseTo(20, 1);
    expect(out.grounded).toBe(true);
  });

  it('is stopped by a 60 degree slope', async () => {
    const { at } = await slope(60);
    expect(at.z).toBeGreaterThan(-1);
    expect(at.y).toBeLessThan(1.5);
  });

  it('slides along an angled wall without passing through', async () => {
    const p = (physics = await createPhysics());
    p.addBox({ center: { x: 0, y: -1, z: 0 }, half: { x: 200, y: 1, z: 200 }, yaw: 0 });
    p.addBox({ center: { x: 0, y: 5, z: -20 }, half: { x: 60, y: 5, z: 1 }, yaw: Math.PI / 4 });
    p.addMover(0, 2.5, 11, { x: 0, y: 0, z: 0 });
    p.step(1 / 60);
    const at = { x: 0, z: 0 };
    const out = { x: 0, y: 0, z: 0, grounded: false };
    for (let i = 0; i < 150; i++) {
      p.moveMover(0, 0, 0, -0.3, out);
      at.x += out.x;
      at.z += out.z;
      p.step(1 / 60);
      // Distance from the wall's middle plane, whose normal is (sin yaw, 0, cos yaw).
      expect((at.x + at.z + 20) / Math.SQRT2).toBeGreaterThan(1 + 2.5);
    }
    expect(Math.abs(at.x)).toBeGreaterThan(5);
  });

  it('stops one mover at another', async () => {
    const p = (physics = await createPhysics());
    p.addBox({ center: { x: 0, y: -1, z: 0 }, half: { x: 50, y: 1, z: 50 }, yaw: 0 });
    p.addMover(0, 2, 10, { x: 0, y: 0, z: 0 });
    p.addMover(1, 2, 10, { x: 0, y: 0, z: -10 });
    p.step(1 / 60);
    const out = { x: 0, y: 0, z: 0, grounded: false };
    p.moveMover(0, 0, 0, -20, out);
    expect(out.z).toBeGreaterThan(-6.1);
    expect(out.z).toBeLessThan(-5.5);
  });
});
