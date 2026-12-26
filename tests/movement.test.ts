import { describe, expect, it } from 'vitest';
import { CLIMB_CREEP, GAIT } from '../src/data/combat';
import { CHASSIS } from '../src/data/chassis';
import { DAMAGE, PILOT } from '../src/data/rules';
import { MAX_SLOPE_DEG } from '../src/data/sim';
import type { SceneSpec, SimEvent } from '../src/types';
import { DEG, DT, start, unit } from './helpers';

const spec = CHASSIS.trawler;
const twist = PILOT.twistLimitDeg * DEG;

describe('live tuning', () => {
  it('reads the chassis every step', async () => {
    const chassis = structuredClone(CHASSIS);
    const { run } = await start([unit()], undefined, { chassis });
    run(8, { throttle: 1 });
    chassis.trawler.topSpeed = 5;
    expect(run(5, {}).speed).toBeCloseTo(5, 5);
  });
});

describe('recenter', () => {
  /** Presses C once and checks every step until it's done. */
  const recenter = async (legYaw: number, torsoYaw: number) => {
    const { mech, steps, lookAt } = await start([unit({ yaw: legYaw })]);
    lookAt(0, torsoYaw, 0);
    const m = mech(0);
    const heading = m.pose.legYaw + m.pose.torsoYaw;
    steps(1, { recenter: true });
    expect(m.recentering).toBe(true);
    let count = 1;
    for (; m.recentering && count < 600; count++) {
      const rate = m.legTurnRate;
      steps(1, {});
      expect(m.pose.legYaw + m.pose.torsoYaw).toBeCloseTo(heading, 9);
      expect(m.pose.torsoYaw * Math.sign(torsoYaw)).toBeGreaterThanOrEqual(-1e-9);
      expect(Math.abs(m.legTurnRate)).toBeLessThanOrEqual(spec.legTurnDeg * DEG + 1e-9);
      expect(Math.abs(m.legTurnRate - rate)).toBeLessThanOrEqual(spec.legTurnAccelDeg * DEG * DT + 1e-9);
    }
    expect(m.recentering).toBe(false);
    expect(m.legTurnRate).toBe(0);
    expect(m.pose.torsoYaw).toBeCloseTo(0, 9);
    expect(m.aimTargetYaw).toBeCloseTo(0, 9);
    return { m, seconds: count * DT };
  };

  it('turns the legs under the torso, which holds its heading, and never overshoots', async () => {
    for (const degrees of [110, 40, -75, -3]) await recenter(0, degrees * DEG);
  });

  it('takes about as long as the ramp allows', async () => {
    const { seconds } = await recenter(0, 90 * DEG);
    const ideal = 90 / spec.legTurnDeg + spec.legTurnDeg / spec.legTurnAccelDeg;
    expect(seconds).toBeGreaterThan(ideal - 2 * DT);
    expect(seconds).toBeLessThan(ideal + 0.25);
  });

  it('goes the short way across the 180 degree wrap', async () => {
    const left = await recenter(150 * DEG, 90 * DEG);
    expect(left.m.pose.legYaw).toBeCloseTo(240 * DEG, 9);
    const right = await recenter(-150 * DEG, -90 * DEG);
    expect(right.m.pose.legYaw).toBeCloseTo(-240 * DEG, 9);
  });

  it('is cancelled by any turn input, and holding the button does not restart it', async () => {
    const { mech, steps, lookAt } = await start();
    lookAt(0, 1, 0);
    steps(10, { recenter: true });
    expect(mech(0).recentering).toBe(true);
    steps(1, { recenter: true, turn: 0.1 });
    expect(mech(0).recentering).toBe(false);
    steps(10, { recenter: true });
    expect(mech(0).recentering).toBe(false);
  });

  it('waits for a torso that is still on its way to the aim', async () => {
    const { mech, steps, run } = await start();
    steps(1, { recenter: true, aimYaw: 1 });
    const m = run(4, {});
    expect(mech(0).recentering).toBe(false);
    expect(m.pose.legYaw).toBeCloseTo(1, 6);
    expect(m.pose.torsoYaw).toBeCloseTo(0, 6);
  });
});

describe('torso', () => {
  it('chases the aim at its own speed and stops on it', async () => {
    const { steps, mech } = await start();
    steps(1, { aimYaw: 0.5, aimPitch: 0.2 });
    const m = mech(0);
    expect(m.pose.torsoYaw).toBeCloseTo(spec.torsoTwistDeg * DEG * DT, 9);
    expect(m.pose.aimPitch).toBeCloseTo(spec.aimPitchDeg * DEG * DT, 9);
    for (let i = 0; i < 60; i++) {
      steps(1, {});
      expect(m.pose.torsoYaw).toBeLessThanOrEqual(0.5);
      expect(m.pose.aimPitch).toBeLessThanOrEqual(0.2);
    }
    expect(m.pose.torsoYaw).toBe(0.5);
    expect(m.pose.aimPitch).toBe(0.2);
  });

  it('stops at the twist and pitch limits', async () => {
    const { run } = await start();
    const m = run(3, { aimYaw: 0.1, aimPitch: 0.1 });
    expect(m.pose.torsoYaw).toBeCloseTo(twist, 9);
    expect(m.pose.aimPitch).toBeCloseTo(PILOT.pitchUpDeg * DEG, 9);
    run(4, { aimYaw: -0.1, aimPitch: -0.1 });
    expect(m.pose.torsoYaw).toBeCloseTo(-twist, 9);
    expect(m.pose.aimPitch).toBeCloseTo(-PILOT.pitchDownDeg * DEG, 9);
  });

  it('is carried along by the legs, and stays at its limit while they turn', async () => {
    const { run, steps, mech } = await start();
    run(3, { aimYaw: 0.1 });
    const m = mech(0);
    for (const turn of [1, -1]) {
      const heading = m.pose.legYaw + m.pose.torsoYaw;
      for (let i = 0; i < 120; i++) {
        steps(1, { turn, aimYaw: 0.1 });
        expect(m.pose.torsoYaw).toBeCloseTo(twist, 9);
      }
      expect(Math.sign(m.pose.legYaw + m.pose.torsoYaw - heading)).toBe(-turn);
    }
  });
});

describe('slopes', () => {
  /** A plane that rises toward -Z. */
  const ramp = (degrees: number): SceneSpec => {
    const n = 20;
    const heights = new Float32Array((n + 1) * (n + 1));
    for (let col = 0; col <= n; col++) {
      for (let row = 0; row <= n; row++) {
        heights[col * (n + 1) + row] = (0.5 - row / n) * 800 * Math.tan(degrees * DEG);
      }
    }
    return { terrain: { size: 800, cells: n, heights }, boxes: [], pools: [] };
  };
  const topSpeed = async (degrees: number, yaw: number, throttle = 1): Promise<number> => {
    const { run } = await start([unit({ yaw })], ramp(degrees));
    return Math.abs(run(12, { throttle }).speed);
  };

  it('slows a climb more and more between the two limits', async () => {
    expect(await topSpeed(PILOT.slopeSlowDeg - 1, 0)).toBeCloseTo(spec.topSpeed, 3);
    const middle = await topSpeed((PILOT.slopeSlowDeg + MAX_SLOPE_DEG) / 2, 0);
    expect(middle / spec.topSpeed).toBeCloseTo((1 + CLIMB_CREEP) / 2, 2);
    expect(await topSpeed(MAX_SLOPE_DEG - 1, 0)).toBeLessThan(spec.topSpeed * (CLIMB_CREEP + 0.02));
  });

  it('slows reversing uphill too', async () => {
    const reverse = spec.topSpeed * spec.reverseFraction;
    expect(await topSpeed(45, Math.PI, -1)).toBeLessThan(reverse * 0.4);
  });

  it('leaves going down and across alone', async () => {
    expect(await topSpeed(45, Math.PI)).toBeCloseTo(spec.topSpeed, 3);
    expect(await topSpeed(45, Math.PI / 2)).toBeCloseTo(spec.topSpeed, 3);
  });
});

describe('walk cycle', () => {
  const legs = (events: SimEvent[]) => events.map((e) => e.part);

  it('takes full steps at top speed, landing left on even and right on odd, ahead of the body', async () => {
    const { run, steps, events, mech } = await start();
    run(8, { throttle: 1 });
    const m = mech(0);
    const from = { z: m.pose.position.z, steps: m.pose.steps };
    let landed = 0;
    for (let i = 0; i < 240; i++) {
      const before = Math.floor(m.pose.steps);
      steps(1, {});
      const now = Math.floor(m.pose.steps);
      const falls = events('footfall');
      expect(falls).toHaveLength(now - before);
      for (const e of falls) {
        landed++;
        expect(e.part).toBe(now % 2 === 0 ? 'leftLeg' : 'rightLeg');
        expect(Math.sign(e.position.x)).toBe(now % 2 === 0 ? -1 : 1);
        expect(m.pose.position.z - e.position.z).toBeCloseTo(spec.stepLength / 2, 6);
        expect(e.value).toBeCloseTo(spec.mass / GAIT.forceMass, 6);
      }
    }
    expect((from.z - m.pose.position.z) / (m.pose.steps - from.steps)).toBeCloseTo(spec.stepLength, 3);
    expect(landed).toBeGreaterThan(8);
  });

  it('runs backward in reverse, landing right on even and left on odd, behind the body', async () => {
    const { run, steps, events, mech } = await start();
    run(4, { throttle: -1 });
    const m = mech(0);
    expect(m.pose.steps).toBeLessThan(0);
    let landed = 0;
    for (let i = 0; i < 300; i++) {
      const before = Math.ceil(m.pose.steps);
      steps(1, {});
      const now = Math.ceil(m.pose.steps);
      const falls = events('footfall');
      expect(falls).toHaveLength(before - now);
      for (const e of falls) {
        landed++;
        expect(e.part).toBe(now % 2 === 0 ? 'rightLeg' : 'leftLeg');
        expect(Math.sign(e.position.x)).toBe(now % 2 === 0 ? 1 : -1);
        // Reversing faces -Z and moves toward +Z, so behind the body is further along +Z.
        expect(e.position.z).toBeGreaterThan(m.pose.position.z + 1);
      }
    }
    expect(landed).toBeGreaterThan(4);
  });

  it('puts the same raised foot back down when it turns round mid-step', async () => {
    const { run, steps, events, mech } = await start();
    run(5, { throttle: 1 });
    const last = legs(events('footfall')).at(-1);
    const falls: SimEvent[] = [];
    let lastForward = last;
    while (falls.length === 0) {
      steps(1, { throttle: -1 });
      if (mech(0).speed >= 0) lastForward = legs(events('footfall')).at(-1) ?? lastForward;
      else falls.push(...events('footfall'));
    }
    expect(['leftLeg', 'rightLeg']).toContain(lastForward);
    // The foot that landed last is standing. The other one was in the air, and comes back down.
    expect(falls[0]?.part).not.toBe(lastForward);
  });

  it('steps on the spot while turning', async () => {
    const { run, events, mech } = await start();
    run(1, { turn: 1 });
    const before = mech(0).pose.steps;
    run(2, { turn: 1 });
    expect(mech(0).pose.steps - before).toBeCloseTo((2 * spec.legTurnDeg) / GAIT.turnDegPerStep, 6);
    expect(new Set(legs(events('footfall'))).size).toBe(2);
  });

  it('puts the raised foot down after a stop, once, on the nearest whole number', async () => {
    for (const seconds of [1.7, 2, 2.3, 2.6, 2.9]) {
      const { run, steps, events, mech } = await start();
      run(seconds, { throttle: 1 });
      const m = mech(0);
      while (m.speed !== 0) steps(1, { stop: true });
      const hanging = m.pose.steps;
      const falls: SimEvent[] = [];
      for (let i = 0; i < 90; i++) {
        const before = m.pose.steps;
        steps(1, {});
        falls.push(...events('footfall'));
        expect(Math.abs(m.pose.steps - before)).toBeLessThanOrEqual(GAIT.settleRate * DT + 1e-9);
      }
      expect(m.pose.steps).toBe(Math.round(hanging));
      expect(falls).toHaveLength(Number.isInteger(hanging) ? 0 : 1);
    }
  });

  it('lands harder for heavier and faster mechs', async () => {
    const force = async (chassis: 'skiff' | 'icebreaker', seconds: number): Promise<number> => {
      const { run, events } = await start([
        unit({ loadout: { chassis, mounts: { leftArm: null, rightArm: null, shoulder: null }, paint: 'grey' } }),
      ]);
      run(seconds, { throttle: 1 });
      return events('footfall').at(-1)?.value ?? NaN;
    };
    expect(await force('icebreaker', 6)).toBeCloseTo(1, 2);
    expect(await force('skiff', 6)).toBeLessThan(await force('icebreaker', 6));
    expect(await force('skiff', 1)).toBeLessThan(await force('skiff', 6));
  });
});

describe('a lost leg', () => {
  it('limits speed to the one leg fraction', async () => {
    const { run, mech } = await start();
    const leg = mech(0).parts.leftLeg;
    leg.plating = leg.frame = 0;
    expect(run(8, { throttle: 1 }).speed).toBeCloseTo(spec.topSpeed * DAMAGE.oneLegSpeedFraction, 5);
  });
});
