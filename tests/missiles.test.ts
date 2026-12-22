import { describe, expect, it } from 'vitest';
import { LOCK } from '../src/data/combat';
import { HEAT } from '../src/data/rules';
import { WEAPONS } from '../src/data/weapons';
import { DRONE_ID } from '../src/types';
import { DEG, DT, dummy, health, start, unit, weaponOf, withBoxes } from './helpers';
import { FIRE_SHOULDER, mission, play, shoulder } from './missionHelpers';

const rack = WEAPONS.flareRack;
if (rack.kind !== 'homing') throw new Error('wrong kind');
const armed = unit({ loadout: shoulder('flareRack') });
const LOCK_STEPS = Math.round(rack.lockTime * 60);
const SALVO_SECONDS = LOCK.staggerSeconds * rack.count;
const target = (z = -200, x = 0) => dummy({ spawn: { x, y: 0, z } });

describe('lock', () => {
  it('builds over the lock time and says so once', async () => {
    const { steps, events, mech } = await start([armed, target()]);
    // The target is known from the start, and the first step already counts.
    steps(LOCK_STEPS - 2);
    const w = weaponOf(mech(0));
    expect(w.lock).toBeGreaterThan(0.95);
    expect(w.lock).toBeLessThan(1);
    expect(events('lock')).toHaveLength(0);
    steps(2);
    expect(w.lock).toBe(1);
    expect(events('lock')).toMatchObject([{ mech: 0, other: 1, weapon: 'flareRack', part: 'hull' }]);
    steps(120);
    expect(events('lock')).toHaveLength(0);
  });

  it('needs the target near the aim, and falls away when it slips off', async () => {
    const { steps, run, lookAt, mech } = await start([armed, target()]);
    run(2);
    const w = weaponOf(mech(0));
    lookAt(0, (LOCK.coneDeg + 2) * DEG, 0);
    expect(mech(0).target).toBe(1);
    steps(10);
    expect(w.lock).toBeLessThan(1);
    expect(w.lock).toBeGreaterThan(0.5);
    run(LOCK.fadeSeconds);
    expect(w.lock).toBe(0);
    lookAt(0, (LOCK.coneDeg - 2) * DEG, 0);
    run(rack.lockTime);
    expect(w.lock).toBe(1);
  });

  it('holds once it is full, until it has faded out', async () => {
    const { steps, run, lookAt, mech, events, sim } = await start([armed, target()]);
    run(2);
    const w = weaponOf(mech(0));
    lookAt(0, (LOCK.coneDeg + 2) * DEG, 0);
    steps(1);
    expect(w.lock).toBeLessThan(1);
    expect(w.locked).toBe(true);
    // Flares let go now still find the target, and getting it back in the cone is no new lock.
    steps(1, FIRE_SHOULDER);
    expect(sim.state.projectiles.filter((p) => p.active).map((p) => p.target)).toEqual([1]);
    lookAt(0, 0, 0);
    run(1);
    expect(w.lock).toBe(1);
    expect(events('lock')).toHaveLength(0);
    lookAt(0, (LOCK.coneDeg + 2) * DEG, 0);
    run(LOCK.fadeSeconds + 0.1);
    expect(w.locked).toBe(false);
  });

  it('needs a line of sight', async () => {
    const wall = withBoxes({ center: { x: 0, y: 15, z: -100 }, half: { x: 60, y: 15, z: 3 }, yaw: 0 });
    const { run, mech } = await start([armed, target()], wall);
    run(3);
    expect(mech(0).target).toBe(1);
    expect(weaponOf(mech(0)).lock).toBe(0);
  });

  it('needs the target in range', async () => {
    const at = async (z: number) => {
      const { run, mech } = await start([armed, target(z)]);
      run(2);
      return weaponOf(mech(0)).lock;
    };
    expect(await at(-rack.range - 5)).toBe(0);
    expect(await at(-rack.range + 5)).toBe(1);
  });

  it('starts over for another target', async () => {
    const { run, steps, lookAt, mech } = await start([armed, target(-200, -40), target(-200, 40)]);
    lookAt(0, Math.atan2(40, 200), 0);
    run(2);
    const w = weaponOf(mech(0));
    expect(mech(0).target).toBe(1);
    expect(w.lock).toBe(1);
    lookAt(0, -Math.atan2(40, 200), 0);
    expect(mech(0).target).toBe(2);
    expect(w.lock).toBeLessThan(0.05);
    steps(LOCK_STEPS);
    expect(w.lock).toBe(1);
  });

  it('is not broken by someone who only passes a little nearer the crosshair', async () => {
    const { run, lookAt, mech } = await start([armed, target(-200, -10), target(-200, 14)]);
    lookAt(0, 0, 0);
    expect(mech(0).target).toBe(1);
    run(0.5);
    lookAt(0, -1.5 * DEG, 0);
    expect(mech(0).target).toBe(1);
    lookAt(0, -Math.atan2(14, 200), 0);
    expect(mech(0).target).toBe(2);
  });

  it('works on drones', async () => {
    const { run, aimAt, events } = await play({
      units: [armed], mission: mission([{ mechs: [], drones: ['crawler'] }]), enemiesActive: true,
    });
    run(0.1);
    aimAt(0, 1.9, -100);
    let locked = false;
    run(3, {}, () => (locked ||= events('lock').some((e) => e.other === DRONE_ID)));
    expect(locked).toBe(true);
  });
});

describe('flares', () => {
  it('leave one after another, for one salvo of ammo and one lot of heat', async () => {
    const { steps, run, sim, events, mech } = await start([armed, target()]);
    run(2);
    steps(1, FIRE_SHOULDER);
    const flying = () => sim.state.projectiles.filter((p) => p.active);
    expect(flying()).toHaveLength(1);
    expect(mech(0).heat).toBeCloseTo(rack.heat - HEAT.coolingPerSecond * DT, 9);
    expect(weaponOf(mech(0)).ammo).toBe((rack.ammo ?? 0) - rack.count);
    expect(events('fire')).toHaveLength(1);
    run(SALVO_SECONDS, FIRE_SHOULDER);
    expect(flying()).toHaveLength(rack.count);
    expect(events('fire')).toHaveLength(0);
    const far = flying().map((p) => p.position.z).sort((a, b) => a - b);
    for (let i = 1; i < far.length; i++) expect((far[i] ?? 0) - (far[i - 1] ?? 0)).toBeGreaterThan(5);
  });

  it('home on a locked target that walks off, turning no faster than they can', async () => {
    const walker = dummy({ spawn: { x: 0, y: 0, z: -250 }, yaw: Math.PI / 2, pilot: 'commands' });
    const { run, steps, sim, events, mech } = await start([armed, walker]);
    run(1.5);
    steps(1, FIRE_SHOULDER);
    const before = health(mech(1));
    const hits: number[] = [];
    let sharpest = 0;
    for (let i = 0; i < 300; i++) {
      const old = sim.state.projectiles.map((p) => ({ ...p.velocity, active: p.active }));
      steps(1, {}, { throttle: 1 });
      sim.state.projectiles.forEach((p, n) => {
        const o = old[n];
        if (!p.active || !o?.active) return;
        const dot = (p.velocity.x * o.x + p.velocity.y * o.y + p.velocity.z * o.z) / rack.speed ** 2;
        sharpest = Math.max(sharpest, Math.acos(Math.min(1, dot)));
        expect(Math.hypot(p.velocity.x, p.velocity.y, p.velocity.z)).toBeCloseTo(rack.speed, 6);
      });
      hits.push(...events('impact').map((e) => e.mech));
    }
    expect(Math.abs(mech(1).pose.position.x)).toBeGreaterThan(20);
    expect(hits).toEqual([1, 1, 1, 1, 1]);
    expect(before - health(mech(1))).toBeCloseTo(rack.damage * rack.count, 6);
    expect(sharpest).toBeLessThanOrEqual(rack.turnDeg * DEG * DT + 1e-6);
  });

  it('fly straight without a lock', async () => {
    const { steps, run, lookAt, sim } = await start([armed, target(-200, 30)]);
    lookAt(0, 20 * DEG, 0);
    steps(1, FIRE_SHOULDER);
    const p = sim.state.projectiles.find((q) => q.active);
    const v = { ...p?.velocity };
    expect(p?.target).toBe(-1);
    run(0.8);
    expect(p?.velocity).toEqual(v);
  });

  it('fly on when their target is gone', async () => {
    const { run, steps, sim, mech, events } = await start([armed, target()]);
    run(1.5);
    steps(1, FIRE_SHOULDER);
    run(0.5);
    mech(1).parts.hull.plating = 0;
    mech(1).parts.hull.frame = 0.001;
    let destroyed = false;
    for (let i = 0; i < 120; i++) {
      steps(1);
      destroyed ||= events('mechDestroyed').length > 0;
    }
    expect(destroyed).toBe(true);
    for (const p of sim.state.projectiles) if (p.active) expect(p.target).toBe(-1);
  });

  it('launch only what is left in the rack', async () => {
    const { steps, run, sim, mech } = await start([armed, target()]);
    weaponOf(mech(0)).ammo = 2;
    steps(1, FIRE_SHOULDER);
    run(SALVO_SECONDS);
    expect(sim.state.projectiles.filter((p) => p.active)).toHaveLength(2);
    expect(weaponOf(mech(0)).ammo).toBe(0);
  });
});
