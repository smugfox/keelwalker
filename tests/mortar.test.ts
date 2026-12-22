import { describe, expect, it } from 'vitest';
import { LOB } from '../src/data/combat';
import { DRONES } from '../src/data/drones';
import { LAYOUTS } from '../src/data/layout';
import { GRAVITY } from '../src/data/sim';
import { WEAPONS } from '../src/data/weapons';
import { DRONE_ID, OBJECTIVE_ID, type PartId } from '../src/types';
import { DEG, DT, dummy, health, start, unit, withBoxes } from './helpers';
import { FIRE_SHOULDER, mission, play, shoulder } from './missionHelpers';

const mortar = WEAPONS.depthMortar;
if (mortar.kind !== 'arc') throw new Error('wrong kind');
const armed = unit({ loadout: shoulder('depthMortar') });
const { eye, torsoHeight } = LAYOUTS.trawler;
/** Pitch that puts the crosshair on the ground at a distance ahead. */
const downTo = (away: number) => -Math.atan2(torsoHeight + eye.y, away + eye.z);

describe('mortar flight', () => {
  it('comes down on the aim point, falling as gravity says', async () => {
    const { steps, sim, events, lookAt } = await start([armed]);
    lookAt(0, 0, downTo(200));
    steps(1, FIRE_SHOULDER);
    const p = sim.state.projectiles.find((q) => q.active);
    if (!p) throw new Error('no shell');
    // The step that launched it has already pulled it down once.
    const { velocity: v } = p;
    expect(Math.atan2(v.y + GRAVITY * DT, -v.z) / DEG).toBeCloseTo(LOB.elevationDeg, 6);
    let top = 0;
    for (let i = 0; i < 600 && p.active; i++) {
      const before = v.y;
      steps(1);
      top = Math.max(top, p.position.y);
      if (p.active) expect(v.y - before).toBeCloseTo(-GRAVITY * DT, 9);
    }
    const [impact] = events('impact');
    expect(impact).toMatchObject({ mech: -1, other: 0, weapon: 'depthMortar' });
    expect(impact?.position.x).toBeCloseTo(0, 3);
    expect(impact?.position.z).toBeCloseTo(-200, 1);
    expect(top).toBeGreaterThan(30);
  });

  it('is never faster than its speed, and stops at its range', async () => {
    const { steps, run, sim, events } = await start([armed]);
    // Level aim meets nothing.
    steps(1, FIRE_SHOULDER);
    const p = sim.state.projectiles.find((q) => q.active);
    const v = p?.velocity ?? { x: 0, y: 0, z: 0 };
    expect(Math.hypot(v.y + GRAVITY * DT, v.z)).toBeLessThanOrEqual(mortar.speed + 1e-9);
    run(12);
    const [impact] = events('impact');
    expect(impact?.position.z).toBeCloseTo(LAYOUTS.trawler.muzzles.shoulder.z - mortar.range, 0);
  });

  it('drops over a wall onto a target behind it', async () => {
    const wall = withBoxes({ center: { x: 0, y: 7, z: -140 }, half: { x: 40, y: 7, z: 4 }, yaw: 0 });
    const { steps, run, mech, events, lookAt } = await start([armed, dummy({ spawn: { x: 0, y: 0, z: -165 } })], wall);
    // Just over the top of the wall.
    lookAt(0, 0, Math.atan2(14.8 - torsoHeight - eye.y, 140 + eye.z));
    expect(mech(0).target).toBe(1);
    const before = health(mech(1));
    steps(1, FIRE_SHOULDER);
    run(8);
    const [impact] = events('impact');
    expect(Math.hypot(impact?.position.x ?? 99, (impact?.position.z ?? 99) + 165)).toBeLessThan(6);
    expect(before - health(mech(1))).toBeGreaterThan(mortar.damage * 0.8);
  });
});

describe('splash', () => {
  /** Drops a shell on the ground this far ahead. */
  const shell = async (away: number, spots: { x: number; z: number }[]) => {
    const game = await start([armed, ...spots.map(({ x, z }) => dummy({ spawn: { x, y: 0, z } }))]);
    game.lookAt(0, 0, downTo(away));
    const before = spots.map((_, i) => health(game.mech(i + 1)));
    game.steps(1, FIRE_SHOULDER);
    game.run(7);
    return { ...game, dealt: spots.map((_, i) => (before[i] ?? 0) - health(game.mech(i + 1))) };
  };

  it('hits everyone in range once, less the farther they are, and nobody outside', async () => {
    const { dealt, events } = await shell(150, [{ x: 5, z: -150 }, { x: -9, z: -150 }, { x: 25, z: -150 }]);
    const [near = 0, far = 0, outside] = dealt;
    expect(near).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(1);
    expect(near).toBeLessThanOrEqual(mortar.damage);
    expect(outside).toBe(0);
    expect(events('impact')).toHaveLength(1);
    const parts = events('partDamaged').filter((e) => e.mech === 1).map((e) => e.part);
    expect(new Set(parts).size).toBe(parts.length);
    expect(parts.length).toBeGreaterThan(2);
  });

  it('falls off in a straight line to nothing at the edge', async () => {
    const { boxes, hipOffset } = LAYOUTS.trawler;
    const leg = hipOffset + boxes.rightLeg.half.x;
    for (const gap of [3, 9]) {
      const { dealt } = await shell(150, [{ x: leg + gap, z: -150 }]);
      expect(dealt[0]).toBeCloseTo(mortar.damage * (1 - gap / mortar.splashRadius), 0);
    }
  });

  it('hurts the nearest part most', async () => {
    const { events } = await shell(150, [{ x: 6, z: -150 }]);
    const by = Object.fromEntries(events('partDamaged').map((e) => [e.part, e.value])) as Record<PartId, number>;
    // The mech faces the player, so its right is at the shell.
    expect(by.rightLeg).toBeGreaterThan(by.leftLeg);
    expect(by.rightLeg).toBeGreaterThan(by.leftArm);
  });

  it('does not spare the shooter', async () => {
    const { mech, run, steps, lookAt } = await start([armed]);
    lookAt(0, 0, -25 * DEG);
    const before = health(mech(0));
    mech(0).aimPoint.x = 0;
    mech(0).aimPoint.y = 0;
    mech(0).aimPoint.z = -6;
    steps(1, FIRE_SHOULDER);
    run(4);
    expect(health(mech(0))).toBeLessThan(before);
  });

  it('hits drones', async () => {
    const { run, steps, aimAt, drone, events } = await play({
      units: [armed], mission: mission([{ mechs: [], drones: ['crawler', 'crawler'] }], { spawns: [{ x: 0, z: -150 }, { x: 13, z: -150 }] }),
    });
    steps(3);
    // Held still, so the shell finds them.
    const hold = [0, 1].map((i) => ({ ...drone(i).position }));
    aimAt(6, 0, -150);
    const pin = () => hold.forEach((at, i) => Object.assign(drone(i).position, at));
    steps(1, FIRE_SHOULDER, pin);
    run(6, {}, pin);
    const hurt = events('droneDamaged');
    expect(hurt.map((e) => e.mech).sort()).toEqual([DRONE_ID, DRONE_ID + 1]);
    for (const e of hurt) {
      expect(e).toMatchObject({ other: 0, weapon: 'depthMortar', part: 'hull' });
      expect(e.value).toBeLessThanOrEqual(Math.min(mortar.damage, DRONES.crawler.health));
    }
  });

  it('hurts the pumphouse only when an enemy fired it', async () => {
    const box = { center: { x: 0, y: 6, z: -150 }, half: { x: 13, y: 8, z: 9 }, yaw: 0 };
    const fire = async (team: 'player' | 'enemy') => {
      const shooter = unit({ loadout: shoulder('depthMortar'), team, pilot: team === 'player' ? 'commands' : 'breaker' });
      const units = team === 'player' ? [shooter] : [unit({ spawn: { x: 0, y: 0, z: 300 } }), shooter];
      const { steps, run, events, sim } = await play({ units, mission: mission([], { objective: { health: 400, box }, openingSeconds: 99 }) });
      steps(1);
      if (team === 'player') steps(1, FIRE_SHOULDER);
      run(12);
      return { hits: events('impact').filter((e) => e.mech === OBJECTIVE_ID).length, left: sim.state.mission.objectiveHealth, hurt: events('objectiveDamaged') };
    };
    const own = await fire('player');
    expect(own.hits).toBe(1);
    expect(own.left).toBe(400);
    const theirs = await fire('enemy');
    expect(theirs.left).toBeLessThan(400);
    expect(theirs.hurt[0]).toMatchObject({ mech: OBJECTIVE_ID, other: 1, weapon: 'depthMortar', part: 'hull' });
  });
});
