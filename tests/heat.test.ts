import { describe, expect, it } from 'vitest';
import { HEAT } from '../src/data/rules';
import { WEAPONS } from '../src/data/weapons';
import { DEG, DT, FIRE_LEFT, FIRE_RIGHT, dummy, health, loadout, start, unit, weaponOf } from './helpers';

const armed = unit({ loadout: loadout('arcCutter', 'deckGun') });
const COOL = HEAT.coolingPerSecond;
const HOT_COOL = COOL * (1 - HEAT.warningCoolingLoss);

describe('cooling', () => {
  it('is slower above the warning level', async () => {
    const { mech, steps } = await start();
    mech(0).heat = HEAT.warningAt - 1;
    steps(30);
    expect(mech(0).heat).toBeCloseTo(HEAT.warningAt - 1 - COOL / 2, 9);
    mech(0).heat = HEAT.max - 1;
    steps(30);
    expect(mech(0).heat).toBeCloseTo(HEAT.max - 1 - HOT_COOL / 2, 9);
  });

  it('is full speed at exactly the warning level and slower just above it', async () => {
    const { mech, steps } = await start();
    mech(0).heat = HEAT.warningAt;
    steps(1);
    expect(mech(0).heat).toBeCloseTo(HEAT.warningAt - COOL * DT, 9);
    mech(0).heat = HEAT.warningAt + 0.5;
    steps(1);
    expect(mech(0).heat).toBeCloseTo(HEAT.warningAt + 0.5 - HOT_COOL * DT, 9);
  });

  it('keeps heat between zero and the maximum', async () => {
    const { mech, steps, run } = await start([armed, dummy()]);
    const m = mech(0);
    // Start just under the top, so the first shot pushes past it and has to be clamped.
    m.heat = HEAT.max - 5;
    let top = 0;
    for (let i = 0; i < 1200; i++) {
      steps(1, { fire: [true, true, false] });
      expect(m.heat).toBeGreaterThanOrEqual(0);
      expect(m.heat).toBeLessThanOrEqual(HEAT.max);
      top = Math.max(top, m.heat);
    }
    expect(top).toBeGreaterThan(HEAT.max - 1);
    m.heat = 2;
    run(1, { flush: true });
    expect(m.heat).toBe(0);
  });

  it('stops at zero, and warns once on the way up', async () => {
    const { mech, steps, events, run } = await start([armed]);
    expect(run(1).heat).toBe(0);
    mech(0).heat = HEAT.warningAt - 1;
    steps(1, FIRE_RIGHT);
    expect(events('heatWarning')).toHaveLength(1);
    steps(100);
    expect(events('heatWarning')).toHaveLength(0);
  });
});

describe('flush', () => {
  it('removes its heat over its time, on top of cooling, using one charge per press', async () => {
    const { mech, run, events, steps } = await start();
    const m = mech(0);
    m.heat = HEAT.warningAt;
    // Held, and pressed again while it runs.
    run(HEAT.flushSeconds / 2, { flush: true });
    steps(1);
    run(HEAT.flushSeconds / 2 - DT, { flush: true });
    expect(m.heat).toBeCloseTo(HEAT.warningAt - HEAT.flushHeat - COOL * HEAT.flushSeconds, 6);
    expect(m.flushTime).toBe(0);
    expect(m.flushCharges).toBe(HEAT.flushCharges - 1);
    run(3, { flush: true });
    expect(m.flushCharges).toBe(HEAT.flushCharges - 1);
    expect(events('flush')).toHaveLength(0);
  });

  it('runs out', async () => {
    const { mech, run, steps, events } = await start();
    for (let i = 0; i < HEAT.flushCharges; i++) {
      steps(1, { flush: true });
      expect(events('flush')).toHaveLength(1);
      run(HEAT.flushSeconds);
    }
    expect(mech(0).flushCharges).toBe(0);
    steps(1, { flush: true });
    expect(events('flush')).toHaveLength(0);
    expect(mech(0).flushTime).toBe(0);
  });
});

describe('shutdown', () => {
  it('comes with the shot that reaches the maximum and lasts until heat is below the restart level', async () => {
    const { mech, steps, events, run } = await start([armed]);
    const m = mech(0);
    m.heat = HEAT.max - WEAPONS.deckGun.heat / 2;
    steps(1, FIRE_RIGHT);
    expect(events('shutdown')).toHaveLength(1);
    expect(m.shutdown).toBe(true);
    const seconds = (HEAT.max - HEAT.warningAt) / HOT_COOL + (HEAT.warningAt - HEAT.restartBelow) / COOL;
    run(seconds - 0.1);
    expect(m.shutdown).toBe(true);
    run(0.2);
    expect(m.shutdown).toBe(false);
    expect(events('restart')).toHaveLength(1);
  });

  it('stops the mech, freezes the torso and silences the guns', async () => {
    const { mech, steps, events, run } = await start([armed]);
    const m = mech(0);
    run(6, { throttle: 1 });
    run(1, { turn: 1, aimYaw: 0.01 });
    m.heat = HEAT.max;
    steps(1, { turn: 1, aimYaw: 1 });
    const { torsoYaw, aimPitch } = m.pose;
    const speed = m.speed;
    expect(speed).toBeGreaterThan(10);
    steps(10, { throttle: 1, turn: 1, aimYaw: 0.5, aimPitch: 0.1, recenter: true, ...FIRE_LEFT });
    expect(m.speed).toBeLessThan(speed);
    expect(m.speed).toBeGreaterThan(0);
    run(3, { throttle: 1, turn: 1, aimYaw: 0.5, aimPitch: 0.1, recenter: true, ...FIRE_LEFT });
    expect(m.shutdown).toBe(true);
    expect(m.speed).toBe(0);
    expect(m.throttle).toBe(0);
    expect(m.legTurnRate).toBe(0);
    expect(m.pose).toMatchObject({ torsoYaw, aimPitch });
    expect(events('fire')).toHaveLength(0);
    // Mouse movement during the shutdown isn't saved up for the restart.
    m.heat = 0;
    run(1);
    expect(m.shutdown).toBe(false);
    expect(m.pose.torsoYaw).toBe(torsoYaw);
  });

  it('cuts a beam off, with no more heat or damage', async () => {
    const { mech, steps } = await start([armed, dummy()]);
    const m = mech(0);
    m.heat = HEAT.max - WEAPONS.arcCutter.heat / 2;
    const before = health(mech(1));
    for (let i = 0; i < 60 && !m.shutdown; i++) steps(1, FIRE_LEFT);
    expect(m.shutdown).toBe(true);
    expect(weaponOf(m).beam).toBe(0);
    const dealt = before - health(mech(1));
    expect(dealt).toBeGreaterThan(WEAPONS.arcCutter.damage * 0.4);
    expect(dealt).toBeLessThan(WEAPONS.arcCutter.damage * 0.8);
    steps(60, FIRE_LEFT);
    expect(before - health(mech(1))).toBe(dealt);
  });
});

describe('override', () => {
  const overheated = async () => {
    const s = await start([armed]);
    s.mech(0).heat = HEAT.max;
    s.steps(1);
    expect(s.mech(0).shutdown).toBe(true);
    return s;
  };

  it('only starts during a shutdown', async () => {
    const { mech, steps, events } = await start([armed]);
    mech(0).heat = HEAT.max - 5;
    steps(2, { override: true });
    expect(events('overrideStart')).toHaveLength(0);
    // Still held when the shutdown comes: that isn't a press.
    mech(0).heat = HEAT.max;
    steps(5, { override: true });
    expect(mech(0).shutdown).toBe(true);
    steps(1);
    steps(1, { override: true });
    expect(events('overrideStart')).toHaveLength(1);
    expect(mech(0).shutdown).toBe(false);
  });

  it('gives a working mech for its time and burns the hull frame under the plating', async () => {
    const { mech, steps, run, events } = await overheated();
    const m = mech(0);
    steps(1, { override: true, throttle: 1, ...FIRE_RIGHT });
    expect(events('fire')).toHaveLength(1);
    run(HEAT.overrideSeconds - DT, { override: true, throttle: 1 });
    expect(m.overrideTime).toBe(0);
    expect(m.speed).toBeGreaterThan(5);
    const { hull } = m.parts;
    expect(hull.maxFrame - hull.frame).toBeCloseTo(HEAT.overrideSeconds * HEAT.overrideDamagePerSecond, 6);
    expect(hull.plating).toBe(hull.maxPlating);
    run(1);
    expect(hull.maxFrame - hull.frame).toBeCloseTo(HEAT.overrideSeconds * HEAT.overrideDamagePerSecond, 6);
  });

  it('carries on when heat is below the maximum at the end', async () => {
    const { mech, steps, run, events } = await overheated();
    steps(1, { override: true });
    run(HEAT.overrideSeconds + 1);
    expect(events('shutdown')).toHaveLength(0);
    expect(mech(0).shutdown).toBe(false);
    expect(mech(0).heat).toBeGreaterThan(HEAT.restartBelow);
  });

  it('shuts down again when heat is still at the maximum at the end', async () => {
    const { mech, steps, events } = await overheated();
    const m = mech(0);
    steps(1, { override: true });
    const rest = Math.round(HEAT.overrideSeconds * 60) - 1;
    for (let i = 0; i < rest - 1; i++) {
      m.heat = HEAT.max;
      steps(1);
      expect(m.shutdown).toBe(false);
    }
    m.heat = HEAT.max;
    steps(1);
    expect(events('shutdown')).toHaveLength(1);
    expect(m.shutdown).toBe(true);
    expect(m.overrideTime).toBe(0);
  });

  it('can kill', async () => {
    const { mech, steps, run, events } = await overheated();
    mech(0).parts.hull.frame = HEAT.overrideDamagePerSecond;
    steps(1, { override: true });
    run(1.1);
    expect(mech(0).alive).toBe(false);
    expect(events('mechDestroyed')).toMatchObject([{ mech: 0, other: -1, weapon: null }]);
  });
});

describe('heat and aim', () => {
  it('leaves the aim where the torso stopped', async () => {
    const { mech, steps } = await start([armed]);
    steps(5, { aimYaw: 10 * DEG });
    mech(0).heat = HEAT.max;
    steps(2);
    expect(mech(0).aimTargetYaw).toBe(mech(0).pose.torsoYaw);
  });
});
