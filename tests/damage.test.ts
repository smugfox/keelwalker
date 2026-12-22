import { describe, expect, it } from 'vitest';
import { CHASSIS } from '../src/data/chassis';
import { LAYOUTS } from '../src/data/layout';
import { DAMAGE } from '../src/data/rules';
import { WEAPONS } from '../src/data/weapons';
import type { MechState, PartId, RayHit } from '../src/types';
import { DEG, FIRE_LEFT, FIRE_RIGHT, dummy, loadout, start, unit, weaponOf } from './helpers';

const rayHit = (): RayHit => ({
  distance: 0, point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 0 }, owner: -1, part: null,
});

const shot = WEAPONS.deckGun.damage;
const cutter = WEAPONS.arcCutter;
const BURN = cutter.kind === 'beam' ? Math.round(cutter.duration * 60) : 0;
const armed = unit({ loadout: loadout('arcCutter', 'deckGun') });

/** Aims at a part of a dummy that faces the player 60 m away. `fromX` is where the shooter stands. */
const aimAt = (part: PartId, fromX = 0): { yaw: number; pitch: number } => {
  const l = LAYOUTS.trawler;
  const { center } = l.boxes[part];
  const leg = part === 'leftLeg' || part === 'rightLeg';
  const y = center.y + (leg ? 0 : l.torsoHeight) - (l.torsoHeight + l.eye.y);
  // The dummy faces us, so its left is on our right.
  const x = -center.x - fromX;
  const depth = 60 + center.z + l.eye.z;
  return { yaw: Math.atan2(-x, depth), pitch: Math.atan2(y, Math.hypot(x, depth)) };
};
/** Like `aimAt`, for a dummy that faces away from us, so the shot comes from behind. */
const aimAtRear = (part: PartId): { yaw: number; pitch: number } => {
  const l = LAYOUTS.trawler;
  const { center } = l.boxes[part];
  const leg = part === 'leftLeg' || part === 'rightLeg';
  const y = center.y + (leg ? 0 : l.torsoHeight) - (l.torsoHeight + l.eye.y);
  const x = center.x;
  const depth = 60 - center.z + l.eye.z;
  return { yaw: Math.atan2(-x, depth), pitch: Math.atan2(y, Math.hypot(x, depth)) };
};
const set = (m: MechState, part: PartId, plating: number, frame: number): void => {
  m.parts[part].plating = plating;
  m.parts[part].frame = frame;
};
/** One deck gun slug into a part, set up as `prepare` says. */
const shoot = async (part: PartId, prepare: (m: MechState) => void, target = dummy()) => {
  const s = await start([armed, target]);
  const { yaw, pitch } = aimAt(part);
  s.lookAt(0, yaw, pitch);
  const m = s.mech(1);
  prepare(m);
  // Hitboxes follow the change.
  s.steps(1);
  s.steps(1, FIRE_RIGHT);
  const early = s.events();
  s.run(1);
  return { ...s, m, early };
};

describe('plating and frame', () => {
  it('turns spare payload into plating', async () => {
    const { mech } = await start([unit(), armed]);
    const spec = CHASSIS.trawler;
    const factor = (tons: number) => 1 + (spec.payload - tons) * DAMAGE.platingPerSpareTon;
    expect(mech(0).parts.hull.maxPlating).toBeCloseTo(spec.hull.plating * factor(0), 9);
    const tons = WEAPONS.arcCutter.tons + WEAPONS.deckGun.tons;
    expect(mech(1).parts.leftArm.plating).toBeCloseTo(spec.arm.plating * factor(tons), 9);
    expect(mech(1).parts.rightLeg.plating).toBeCloseTo(spec.leg.plating * factor(tons), 9);
    expect(mech(1).parts.hull.frame).toBe(spec.hull.frame);
  });

  it('hits the part that was aimed at', async () => {
    for (const part of ['hull', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'] as const) {
      const { m, events } = await shoot(part, () => undefined);
      expect(m.parts[part].maxPlating - m.parts[part].plating).toBeCloseTo(shot, 9);
      expect(events('partDamaged')).toMatchObject([{ mech: 1, other: 0, part, weapon: 'deckGun' }]);
      expect(events('partDamaged')[0]?.value).toBeCloseTo(shot, 9);
      expect(events('platingBroken')).toHaveLength(0);
    }
  });

  it('carries what is left of a hit from plating into the frame', async () => {
    const { m, events } = await shoot('hull', (t) => set(t, 'hull', 10, 60));
    expect(m.parts.hull.plating).toBe(0);
    expect(m.parts.hull.frame).toBeCloseTo(60 - (shot - 10), 9);
    expect(events('platingBroken')).toMatchObject([{ mech: 1, part: 'hull' }]);
    expect(events('partDestroyed')).toHaveLength(0);
  });

  it('can break plating and frame in one hit, which destroys the mech and reports each once', async () => {
    const { m, events } = await shoot('hull', (t) => set(t, 'hull', 10, 5));
    expect(m.alive).toBe(false);
    expect(events('platingBroken')).toMatchObject([{ mech: 1, part: 'hull' }]);
    expect(events('partDestroyed')).toMatchObject([{ mech: 1, part: 'hull' }]);
    expect(events('mechDestroyed')).toMatchObject([{ mech: 1, other: 0, weapon: 'deckGun' }]);
  });
});

describe('arms', () => {
  it('are lost with their weapon and hitbox at zero frame', async () => {
    const s = await shoot('rightArm', (t) => set(t, 'rightArm', 0, 1), dummy({ loadout: loadout('arcCutter', 'deckGun') }));
    expect(s.events('partDestroyed')).toMatchObject([{ mech: 1, part: 'rightArm' }]);
    expect(s.m.alive).toBe(true);
    // A ray through the middle of where the arm was now meets nothing. The dummy's right is on our left.
    const l = LAYOUTS.trawler;
    const { center } = l.boxes.rightArm;
    const from = { x: -center.x, y: l.torsoHeight + center.y, z: -20 };
    expect(s.physics.castRay(from, { x: 0, y: 0, z: -1 }, 100, 0, rayHit())).toBe(false);
    expect(s.physics.castRay({ ...from, x: center.x }, { x: 0, y: 0, z: -1 }, 100, 0, rayHit())).toBe(true);
  });

  it('pass the share of the killing hit that was left over to the hull', async () => {
    const { m } = await shoot('leftArm', (t) => set(t, 'leftArm', 4, 6));
    const overflow = (shot - 10) * DAMAGE.armOverflowToHull;
    expect(m.parts.hull.maxPlating - m.parts.hull.plating).toBeCloseTo(overflow, 9);
  });

  it('pass on hits that land in the same step as the loss', async () => {
    const guns = unit({ loadout: loadout('deckGun', 'deckGun') });
    const { lookAt, steps, run, mech, events } = await start([guns, dummy()]);
    const { yaw, pitch } = aimAt('leftArm');
    lookAt(0, yaw, pitch);
    set(mech(1), 'leftArm', 0, 5);
    steps(1, { fire: [true, true, false] });
    run(1);
    const overflow = (2 * shot - 5) * DAMAGE.armOverflowToHull;
    // Both slugs are in the air for the same time only if they land together.
    expect(new Set(events('impact').map((e) => e.tick)).size).toBe(1);
    const { hull } = mech(1).parts;
    expect(hull.maxPlating - hull.plating).toBeCloseTo(overflow, 9);
  });

  it('leave the other arm working', async () => {
    const { steps, mech, events } = await start([armed, dummy()]);
    set(mech(0), 'leftArm', 0, 0);
    steps(300, { fire: [true, true, false] });
    expect(new Set(events('fire').map((e) => e.weapon))).toEqual(new Set(['deckGun']));
  });

  it('cut a running beam off when they are shot away', async () => {
    const enemy = dummy({ loadout: loadout('arcCutter', null), pilot: 'commands' });
    const { lookAt, steps, mech, events } = await start([armed, enemy]);
    const { yaw, pitch } = aimAt('leftArm');
    lookAt(0, yaw, pitch);
    set(mech(1), 'leftArm', 0, 1);
    steps(1, FIRE_RIGHT);
    let burned = 0;
    while (mech(1).parts.leftArm.frame > 0) {
      steps(1, {}, FIRE_LEFT);
      burned++;
    }
    expect(burned).toBeLessThan(BURN);
    expect(events('partDestroyed')).toHaveLength(1);
    expect(weaponOf(mech(1)).beam).toBe(0);
    const hull = mech(0).parts.hull.plating;
    steps(BURN, {}, FIRE_LEFT);
    expect(mech(0).parts.hull.plating).toBe(hull);
  });
});

describe('legs', () => {
  it('leave a stump that passes damage to the hull', async () => {
    const { m, events } = await shoot('leftLeg', (t) => set(t, 'leftLeg', 0, 0));
    expect(events('impact')).toMatchObject([{ mech: 1, part: 'leftLeg' }]);
    expect(m.parts.hull.maxPlating - m.parts.hull.plating).toBeCloseTo(shot * DAMAGE.armOverflowToHull, 9);
    expect(m.alive).toBe(true);
  });

  it('destroy the mech when both are gone', async () => {
    const { m, events } = await shoot('leftLeg', (t) => {
      set(t, 'leftLeg', 0, 1);
      set(t, 'rightLeg', 0, 0);
    });
    expect(m.alive).toBe(false);
    expect(m.parts.hull.plating).toBe(m.parts.hull.maxPlating);
    expect(events('mechDestroyed')).toMatchObject([{ mech: 1, other: 0, weapon: 'deckGun' }]);
  });

  it('can both go in one step, and the mech dies once', async () => {
    // Mirror images of each other, so both slugs land at the same moment.
    const { lookAt, mech, steps, run, events } = await start([
      unit({ loadout: loadout(null, 'deckGun'), spawn: { x: -6, y: 0, z: 0 } }),
      dummy(),
      unit({ loadout: loadout('deckGun', null), spawn: { x: 6, y: 0, z: 0 } }),
    ]);
    const right = aimAt('rightLeg', -6);
    const left = aimAt('leftLeg', 6);
    lookAt(0, right.yaw, right.pitch);
    lookAt(2, left.yaw, left.pitch);
    set(mech(1), 'leftLeg', 0, 1);
    set(mech(1), 'rightLeg', 0, 1);
    steps(1, FIRE_RIGHT, {}, FIRE_LEFT);
    run(1);
    const lost = events('partDestroyed');
    expect(lost.map((e) => e.part).sort()).toEqual(['leftLeg', 'rightLeg']);
    expect(lost[0]?.tick).toBe(lost[1]?.tick);
    expect(events('mechDestroyed')).toHaveLength(1);
  });
});

describe('the hull', () => {
  const hullLoss = async (torsoDeg: number): Promise<number> => {
    const turnAway = (t: MechState): void => {
      t.pose.torsoYaw = t.aimTargetYaw = torsoDeg * DEG;
      // Out of the way of the shot.
      set(t, 'leftArm', 0, 0);
      set(t, 'rightArm', 0, 0);
    };
    const { m } = await shoot('hull', turnAway, dummy({ yaw: 0 }));
    return m.parts.hull.maxPlating - m.parts.hull.plating;
  };

  it('takes more from behind, measured from the torso and not the legs', async () => {
    const half = DAMAGE.rearArcDeg / 2;
    // The dummy's legs face away from us in all of these.
    expect(await hullLoss(0)).toBeCloseTo(shot * DAMAGE.rearHullMultiplier, 9);
    expect(await hullLoss(half - 3)).toBeCloseTo(shot * DAMAGE.rearHullMultiplier, 9);
    expect(await hullLoss(half + 3)).toBeCloseTo(shot, 9);
    expect(await hullLoss(-half - 3)).toBeCloseTo(shot, 9);
  });

  it('destroys the mech at zero frame, which then leaves the field', async () => {
    const { m, events, mech, run, steps } = await shoot('hull', (t) => set(t, 'hull', 0, 5));
    expect(m.alive).toBe(false);
    expect(events('partDestroyed')).toMatchObject([{ mech: 1, part: 'hull' }]);
    expect(events('mechDestroyed')).toMatchObject([{ mech: 1, other: 0 }]);
    expect(mech(0).aimPoint.z).toBeLessThan(-70);
    steps(1, FIRE_LEFT, FIRE_LEFT);
    run(8, { throttle: 1 }, { throttle: 1 });
    expect(mech(0).pose.position.z).toBeLessThan(-70);
    expect(m.pose.position.z).toBeCloseTo(-60, 6);
    expect(m.prevPose).toEqual(m.pose);
  });

  it('ends a beam in progress when the mech dies', async () => {
    const enemy = dummy({ loadout: loadout('arcCutter', null), pilot: 'commands' });
    const { steps, mech } = await start([armed, enemy]);
    set(mech(1), 'hull', 0, 1);
    steps(1, FIRE_RIGHT);
    let burned = 0;
    for (; mech(1).alive; burned++) steps(1, {}, FIRE_LEFT);
    expect(burned).toBeLessThan(BURN);
    expect(weaponOf(mech(1)).beam).toBe(0);
    const { hull } = mech(0).parts;
    const dealt = hull.maxPlating - hull.plating;
    expect(dealt).toBeGreaterThan(0);
    expect(dealt).toBeLessThan(cutter.damage);
    steps(BURN, {}, FIRE_LEFT);
    expect(hull.maxPlating - hull.plating).toBe(dealt);
  });

  it('lets two mechs kill each other in the same step', async () => {
    const gun = loadout(null, 'deckGun');
    const { steps, run, mech, events } = await start([
      unit({ loadout: gun }), dummy({ loadout: gun, pilot: 'commands' }),
    ]);
    set(mech(0), 'hull', 0, 1);
    set(mech(1), 'hull', 0, 1);
    steps(1, FIRE_RIGHT, FIRE_RIGHT);
    run(1);
    const deaths = events('mechDestroyed');
    expect(deaths.map((e) => e.mech).sort()).toEqual([0, 1]);
    expect(deaths[0]?.tick).toBe(deaths[1]?.tick);
    run(1, { throttle: 1 }, { throttle: 1 });
    expect(mech(0).pose.position.z).toBeCloseTo(0, 6);
  });
});

describe('rear hits', () => {
  it('multiply the hull only, not arms or legs hit from behind', async () => {
    for (const part of ['leftArm', 'leftLeg'] as const) {
      // The dummy faces away from us, so these shots come from behind.
      const s = await start([armed, dummy({ yaw: 0 })]);
      const { yaw, pitch } = aimAtRear(part);
      s.lookAt(0, yaw, pitch);
      const m = s.mech(1);
      const frame = m.parts[part].frame;
      s.steps(1);
      s.steps(1, FIRE_RIGHT);
      s.run(1);
      const hits = s.events('partDamaged');
      expect(hits).toMatchObject([{ mech: 1, part }]);
      expect(hits[0]?.value).toBeCloseTo(shot, 9);
      expect(m.parts[part].maxPlating - m.parts[part].plating).toBeCloseTo(shot, 9);
      expect(m.parts[part].frame).toBe(frame);
    }
  });
});

describe('destroyed mechs', () => {
  it('take nothing more, even from a hit landing in the same step', async () => {
    // Mirror images again. The right leg's loss destroys the mech, and the left leg's stump passes its hit on to the hull.
    const { lookAt, mech, steps, run, events } = await start([
      unit({ loadout: loadout(null, 'deckGun'), spawn: { x: -6, y: 0, z: 0 } }),
      dummy(),
      unit({ loadout: loadout('deckGun', null), spawn: { x: 6, y: 0, z: 0 } }),
    ]);
    const right = aimAt('rightLeg', -6);
    const left = aimAt('leftLeg', 6);
    lookAt(0, right.yaw, right.pitch);
    lookAt(2, left.yaw, left.pitch);
    set(mech(1), 'leftLeg', 0, 0);
    set(mech(1), 'rightLeg', 0, 1);
    const { hull } = mech(1).parts;
    steps(1, FIRE_RIGHT, {}, FIRE_LEFT);
    run(1);
    expect(events('mechDestroyed')).toHaveLength(1);
    expect(events('partDamaged')).toMatchObject([{ mech: 1, part: 'rightLeg' }]);
    expect(hull.plating).toBe(hull.maxPlating);
  });
});
