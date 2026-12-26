import { describe, expect, it } from 'vitest';
import { CHASSIS } from '../src/data/chassis';
import { PLAYER_LOADOUT } from '../src/data/mission';
import { DAMAGE } from '../src/data/rules';
import { WEAPONS } from '../src/data/weapons';
import { checkLoadout, parseLoadout } from '../src/sim/loadout';
import type { Loadout } from '../src/types';
import { start, unit } from './helpers';

const fit = (left: Loadout['mounts']['leftArm'], right: Loadout['mounts']['rightArm'], shoulder: Loadout['mounts']['shoulder'], chassis: Loadout['chassis'] = 'trawler'): Loadout => ({
  chassis,
  mounts: { leftArm: left, rightArm: right, shoulder },
  paint: 'olive',
});

describe('checkLoadout', () => {
  it('works out tons, spare payload and plating', () => {
    const c = checkLoadout(PLAYER_LOADOUT, CHASSIS.trawler);
    const tons = WEAPONS.arcCutter.tons + WEAPONS.deckGun.tons + WEAPONS.flareRack.tons;
    expect(c.weaponTons).toBe(tons);
    expect(c.spareTons).toBe(CHASSIS.trawler.payload - tons);
    expect(c.bonusPlating).toBeCloseTo((CHASSIS.trawler.payload - tons) * DAMAGE.platingPerSpareTon, 12);
    expect(c.problems).toEqual([]);
  });

  it('says by how much a loadout is over payload, and gives no plating for it', () => {
    const heavy = fit({ weapon: 'deckGun', group: 0 }, { weapon: 'deckGun', group: 1 }, { weapon: 'depthMortar', group: 2 });
    const c = checkLoadout(heavy, CHASSIS.trawler);
    expect(c.spareTons).toBe(CHASSIS.trawler.payload - 28);
    expect(c.bonusPlating).toBe(0);
    expect(c.problems).toEqual([{ kind: 'overPayload', tons: 28 - CHASSIS.trawler.payload }]);
    expect(checkLoadout(heavy, CHASSIS.icebreaker).problems).toEqual([]);
  });

  it('finds weapons on the wrong kind of mount', () => {
    const wrong = fit({ weapon: 'flareRack', group: 0 }, null, { weapon: 'needleArray', group: 2 });
    expect(checkLoadout(wrong, CHASSIS.icebreaker).problems).toEqual([
      { kind: 'wrongMount', mount: 'leftArm', weapon: 'flareRack' },
      { kind: 'wrongMount', mount: 'shoulder', weapon: 'needleArray' },
    ]);
  });

  it('will not launch with nothing fitted, though the plating is full', () => {
    const c = checkLoadout(fit(null, null, null), CHASSIS.skiff);
    expect(c.problems).toEqual([{ kind: 'noWeapons' }]);
    expect(c.bonusPlating).toBeCloseTo(CHASSIS.skiff.payload * DAMAGE.platingPerSpareTon, 12);
  });

  it('gives the same plating the game builds the mech with', async () => {
    for (const chassis of ['skiff', 'trawler', 'icebreaker'] as const) {
      const loadout = fit({ weapon: 'needleArray', group: 0 }, null, { weapon: 'flareRack', group: 2 }, chassis);
      const { mech } = await start([unit({ loadout })]);
      const bonus = checkLoadout(loadout, CHASSIS[chassis]).bonusPlating;
      expect(mech(0).parts.hull.maxPlating).toBeCloseTo(CHASSIS[chassis].hull.plating * (1 + bonus), 9);
      expect(mech(0).parts.leftLeg.maxPlating).toBeCloseTo(CHASSIS[chassis].leg.plating * (1 + bonus), 9);
    }
  });
});

describe('parseLoadout', () => {
  const saved = (): Record<string, unknown> => JSON.parse(JSON.stringify(PLAYER_LOADOUT)) as Record<string, unknown>;
  const change = (edit: (raw: Record<string, unknown>, mounts: Record<string, unknown>) => void): unknown => {
    const raw = saved();
    edit(raw, raw.mounts as Record<string, unknown>);
    return raw;
  };

  it('reads back what was saved', () => {
    expect(parseLoadout(saved())).toEqual(PLAYER_LOADOUT);
    const sparse = fit(null, { weapon: 'rivetGun', group: 0 }, null, 'skiff');
    expect(parseLoadout(JSON.parse(JSON.stringify(sparse)))).toEqual(sparse);
  });

  it('returns a fresh loadout with nothing extra in it', () => {
    const raw = change((r, m) => {
      r.extra = 1;
      (m.leftArm as Record<string, unknown>).note = 'x';
    });
    expect(parseLoadout(raw)).toEqual(PLAYER_LOADOUT);
  });

  it.each([
    ['missing', undefined],
    ['null', null],
    ['a string', 'trawler'],
    ['an array', []],
    ['a number', 3],
    ['no mounts', change((r) => delete r.mounts)],
    ['mounts as an array', change((r) => (r.mounts = []))],
    ['a missing mount', change((_r, m) => delete m.shoulder)],
    ['an unknown chassis', change((r) => (r.chassis = 'barge'))],
    ['a chassis from the prototype', change((r) => (r.chassis = 'toString'))],
    ['an unknown weapon', change((_r, m) => (m.leftArm = { weapon: 'laser', group: 0 }))],
    ['a weapon as a number', change((_r, m) => (m.leftArm = { weapon: 3, group: 0 }))],
    ['a mount that is a string', change((_r, m) => (m.leftArm = 'arcCutter'))],
    ['a fire group of 3', change((_r, m) => (m.leftArm = { weapon: 'arcCutter', group: 3 }))],
    ['a fire group as text', change((_r, m) => (m.leftArm = { weapon: 'arcCutter', group: '1' }))],
    ['a fraction of a fire group', change((_r, m) => (m.leftArm = { weapon: 'arcCutter', group: 0.5 }))],
    ['no fire group', change((_r, m) => (m.leftArm = { weapon: 'arcCutter' }))],
    ['an unknown paint', change((r) => (r.paint = 'pink'))],
    ["the enemy's paint", change((r) => (r.paint = 'enemy'))],
    ['the test range grey', change((r) => (r.paint = 'grey'))],
    ['no paint', change((r) => delete r.paint)],
    ['a wrong mount', change((_r, m) => (m.shoulder = { weapon: 'needleArray', group: 2 }))],
    ['over payload', change((_r, m) => (m.leftArm = { weapon: 'deckGun', group: 0 }))],
    ['nothing fitted', change((_r, m) => (m.leftArm = m.rightArm = m.shoulder = null))],
  ])('refuses %s', (_name, raw) => {
    expect(parseLoadout(raw)).toBeNull();
  });

  it('never throws, even on objects that do', () => {
    const hostile = new Proxy({}, { get: () => { throw new Error('no'); }, has: () => { throw new Error('no'); } });
    expect(parseLoadout(hostile)).toBeNull();
    const getter = { chassis: 'trawler', paint: 'olive', get mounts(): never { throw new Error('no'); } };
    expect(parseLoadout(getter)).toBeNull();
  });
});
