import { Group, PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA } from '../src/data/controls';
import { FEEL } from '../src/data/feel';
import { LAYOUTS } from '../src/data/layout';
import { PILOT } from '../src/data/rules';
import { CameraRig, chaseSpot, clearShare } from '../src/render/camera';
import { Follow } from '../src/render/follow';
import { Shake, falloff } from '../src/render/shake';
import { direction } from '../src/sim/frames';
import type { ChassisId, SceneSpec } from '../src/types';

const DEGREE = Math.PI / 180;

const run = (fps: number, seconds: number, at: (t: number) => void): void => {
  for (let i = 1; i <= Math.round(fps * seconds); i++) at(i / fps);
};

describe('Follow', () => {
  const follow = (fps: number, target: (t: number) => number, seconds = 1): number => {
    const f = new Follow();
    f.snap(target(0));
    run(fps, seconds, (t) => f.step(target(t), 1 / fps, 0.16));
    return f.value;
  };

  it('ends in the same place at 30 and 144 fps', () => {
    const ramp = (t: number) => 17 * t;
    expect(follow(30, ramp)).toBeCloseTo(follow(144, ramp), 9);
    const swing = (t: number) => 5 * Math.sin(2 * t);
    expect(follow(30, swing)).toBeCloseTo(follow(144, swing), 2);
  });

  it('trails a steady mover by the lag time', () => {
    expect(follow(60, (t) => 10 * t, 4)).toBeCloseTo(10 * (4 - 0.16), 6);
  });

  it('keeps up exactly with no lag, and holds while paused', () => {
    const f = new Follow();
    f.snap(0);
    expect(f.step(3, 1 / 60, 0)).toBe(3);
    expect(f.step(9, 0, 0.16)).toBe(3);
  });
});

describe('Shake', () => {
  const after = (fps: number, seconds: number): Shake => {
    const shake = new Shake();
    shake.kick(-0.5, 0.2);
    run(fps, seconds, () => shake.update(1 / fps));
    return shake;
  };

  it('decays the same way at any frame rate', () => {
    // Times that are a whole number of frames at both rates.
    for (const seconds of [1 / 6, 0.5]) {
      expect(after(30, seconds).pitch.value).toBeCloseTo(after(144, seconds).pitch.value, 9);
    }
  });

  it('peaks at the kicked angle, drops first and dies away', () => {
    const shake = new Shake();
    shake.kick(-0.5, 0);
    let low = 0;
    run(1000, 0.3, () => {
      shake.update(0.001);
      low = Math.min(low, shake.pitch.value);
    });
    expect((low * 180) / Math.PI).toBeCloseTo(-0.5, 2);
    expect(Math.abs(after(60, 1.5).pitch.value)).toBeLessThan(1e-5);
  });

  it('does nothing for a zero kick and is capped for a pile of them', () => {
    const shake = new Shake();
    shake.kick(0, 0);
    shake.update(0.05);
    expect(shake.pitch.value).toBe(0);
    for (let i = 0; i < 100; i++) shake.kick(1, 1);
    let high = 0;
    run(200, 0.5, () => {
      shake.update(0.005);
      high = Math.max(high, shake.pitch.value);
    });
    expect((high * 180) / Math.PI).toBeLessThanOrEqual(2.001);
  });

  it('weakens with distance', () => {
    expect(falloff(0)).toBe(1);
    expect(falloff(25)).toBeCloseTo(0.5);
    expect(falloff(200)).toBeLessThan(0.02);
  });
});

describe('chase camera', () => {
  const DEG = Math.PI / 180;

  it.each(['skiff', 'trawler', 'icebreaker'] as ChassisId[])(
    'sees past the %s hull to where the guns point, at every pitch',
    (id) => {
      const layout = LAYOUTS[id];
      const { center, half } = layout.boxes.hull;
      const feet = { x: 0, y: 0, z: 0 };
      const camera = { x: 0, y: 0, z: 0 };
      const along = { x: 0, y: 0, z: 0 };
      const eyeY = layout.torsoHeight + layout.eye.y;
      for (let pitch = -PILOT.pitchDownDeg; pitch <= PILOT.pitchUpDeg; pitch += 5) {
        chaseSpot(layout, feet, 0, pitch * DEG, camera);
        direction(0, pitch * DEG, along);
        for (const reach of [30, 90, 400]) {
          const aim = { x: 0, y: eyeY + along.y * reach, z: layout.eye.z + along.z * reach };
          // The guns can't point at something under the ground.
          if (aim.y < 0) continue;
          for (let t = 0; t <= 1; t += 0.002) {
            const y = camera.y + (aim.y - camera.y) * t - layout.torsoHeight;
            const z = camera.z + (aim.z - camera.z) * t;
            const inside = Math.abs(y - center.y) < half.y && Math.abs(z - center.z) < half.z;
            expect(inside, `${id} pitch ${pitch} reach ${reach}`).toBe(false);
          }
        }
      }
    },
  );

  const flat: SceneSpec = {
    terrain: { size: 200, cells: 2, heights: new Float32Array(9) },
    boxes: [{ center: { x: 0, y: 8, z: 20 }, half: { x: 10, y: 8, z: 2 }, yaw: 0 }],
    pools: [],
  };

  it('is pulled in front of a box in the way', () => {
    const from = { x: 0, y: 12, z: 0 };
    const share = clearShare(flat, from, { x: 0, y: 15, z: 30 });
    expect(share * 30).toBeLessThan(18);
    expect(share * 30).toBeGreaterThan(15);
    expect(clearShare(flat, from, { x: 0, y: 15, z: -30 })).toBe(1);
  });

  it('stays above the ground', () => {
    expect(clearShare(flat, { x: 0, y: 12, z: 0 }, { x: 0, y: -12, z: -30 })).toBeLessThan(0.5);
  });
});

describe('CameraRig', () => {
  it('points exactly along the aim while turning, so only the position trails', () => {
    const terrain = { size: 800, cells: 2, heights: new Float32Array(9) };
    const camera = new PerspectiveCamera();
    const rig = new CameraRig(camera, { terrain, boxes: [], pools: [] }, FEEL);
    const shown = { x: 0, y: 0, z: 0, legYaw: 0, torsoYaw: 0, aimPitch: 0 };
    const mech = { shown, torso: new Group() };
    run(60, 1, (t) => {
      shown.z = -17 * t;
      shown.legYaw = 0.9 * t;
      shown.torsoYaw = -0.4 * t;
      shown.aimPitch = 0.2 * Math.sin(5 * t);
      rig.update(1 / 60, mech, LAYOUTS.trawler, false);
      expect(camera.rotation.y).toBeCloseTo(shown.legYaw + shown.torsoYaw, 9);
      expect(camera.rotation.x).toBeCloseTo(shown.aimPitch - CAMERA.tiltDeg * DEGREE, 9);
    });
  });

  it('magnifies by the set amount, leaves the crosshair where it was and comes back', () => {
    const terrain = { size: 800, cells: 2, heights: new Float32Array(9) };
    const camera = new PerspectiveCamera();
    const rig = new CameraRig(camera, { terrain, boxes: [], pools: [] }, FEEL);
    const mech = { shown: { x: 0, y: 0, z: 0, legYaw: 0, torsoYaw: 0, aimPitch: 0 }, torso: new Group() };
    const settle = (): { half: number; crosshair: number } => {
      run(60, 1, () => rig.update(1 / 60, mech, LAYOUTS.trawler, false));
      const half = Math.tan((camera.fov * DEGREE) / 2);
      // Height on screen of a point far off along the aim, as a share of half the screen.
      return { half, crosshair: Math.tan(-camera.rotation.x) / half };
    };
    const wide = settle();
    expect(rig.zoom).toBe(1);
    expect(camera.fov).toBe(CAMERA.chaseFov);
    rig.zooming = true;
    const close = settle();
    expect(rig.zoom).toBe(CAMERA.zoom);
    expect(wide.half / close.half).toBeCloseTo(CAMERA.zoom, 6);
    expect(close.crosshair).toBeCloseTo(wide.crosshair, 2);
    rig.zooming = false;
    settle();
    expect(camera.fov).toBe(CAMERA.chaseFov);
  });
});
