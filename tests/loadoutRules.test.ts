import { describe, expect, it } from 'vitest';
import { CHASSIS } from '../src/data/chassis';
import { WEAPONS } from '../src/data/weapons';
import { checkLoadout, mountKind, parseLoadout } from '../src/sim/loadout';
import { createMech } from '../src/sim/mech';
import type { ChassisId, FireGroup, Loadout, MountFit, MountId, PlayerPaintId, UnitSpec, WeaponId } from '../src/types';

const CHASSIS_IDS = Object.keys(CHASSIS) as ChassisId[];
const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];
const MOUNT_IDS: MountId[] = ['leftArm', 'rightArm', 'shoulder'];
const PAINTS: PlayerPaintId[] = ['olive', 'sand', 'primer', 'soot'];
const GROUPS: FireGroup[] = [0, 1, 2];
const SPEC_PAYLOAD: Record<ChassisId, number> = { skiff: 14, trawler: 22, icebreaker: 31 };

const make = (chassis: ChassisId, l: WeaponId | null, r: WeaponId | null, s: WeaponId | null, paint: PlayerPaintId = 'olive'): Loadout => ({
  chassis,
  mounts: {
    leftArm: l && { weapon: l, group: 0 },
    rightArm: r && { weapon: r, group: 1 },
    shoulder: s && { weapon: s, group: 2 },
  },
  paint,
});

const tonsOf = (l: Loadout): number => MOUNT_IDS.reduce((t, m) => t + (l.mounts[m] ? WEAPONS[l.mounts[m].weapon].tons : 0), 0);
const options: (WeaponId | null)[] = [null, ...WEAPON_IDS];
/** Every combination of weapons (or nothing) on the three mounts, mounts ignored. */
const allFits = (chassis: ChassisId): Loadout[] =>
  options.flatMap((l) => options.flatMap((r) => options.map((s) => make(chassis, l, r, s))));
const rightMount = (l: Loadout): boolean => checkLoadout(l, CHASSIS[l.chassis]).problems.every((p) => p.kind !== 'wrongMount');
const hasProblem = (l: Loadout, kind: string): boolean => checkLoadout(l, CHASSIS[l.chassis]).problems.some((p) => p.kind === kind);

describe('spec numbers', () => {
  it('payloads are 14, 22 and 31 tons', () => {
    for (const id of CHASSIS_IDS) expect(CHASSIS[id].payload).toBe(SPEC_PAYLOAD[id]);
  });
  it('spare payload is worth 2.5% plating a ton', () => {
    // Skiff with a single 3 ton needle array: 11 spare tons.
    const c = checkLoadout(make('skiff', 'needleArray', null, null), CHASSIS.skiff);
    expect(c.spareTons).toBe(11);
    expect(c.bonusPlating).toBeCloseTo(0.275, 12);
  });
});

describe('weight limits', () => {
  for (const id of CHASSIS_IDS) {
    const payload = CHASSIS[id].payload;
    const valid = allFits(id).filter(rightMount);
    const withTons = (t: number) => allFits(id).filter((l) => tonsOf(l) === t && rightMount(l));

    it(`${id}: a fit exactly at payload is valid with no bonus plating`, () => {
      const exact = withTons(payload);
      // The icebreaker's three mounts can't reach 31 t with the weapons that exist; its heaviest is checked below.
      if (id === 'icebreaker') expect(exact).toEqual([]);
      else expect(exact.length).toBeGreaterThan(0);
      for (const l of exact) {
        const c = checkLoadout(l, CHASSIS[id]);
        expect(c.weaponTons).toBe(payload);
        expect(c.spareTons).toBe(0);
        expect(c.bonusPlating).toBe(0);
        expect(c.problems).toEqual([]);
      }
    });

    it(`${id}: one ton over is overPayload with tons 1`, () => {
      const over = allFits(id).filter((l) => tonsOf(l) === payload + 1 && !hasProblem(l, 'noWeapons'));
      // The icebreaker can't be loaded over payload at all.
      if (id === 'icebreaker') expect(over).toEqual([]);
      else expect(over.length).toBeGreaterThan(0);
      for (const l of over) {
        const c = checkLoadout(l, CHASSIS[id]);
        expect(c.spareTons).toBe(-1);
        expect(c.bonusPlating).toBe(0);
        expect(c.problems[0]).toEqual({ kind: 'overPayload', tons: 1 });
      }
    });

    it(`${id}: overPayload exactly when tons exceed payload, with the right excess`, () => {
      for (const l of allFits(id)) {
        const t = tonsOf(l);
        const found = checkLoadout(l, CHASSIS[id]).problems.filter((p) => p.kind === 'overPayload');
        if (t > payload) expect(found).toEqual([{ kind: 'overPayload', tons: t - payload }]);
        else expect(found).toEqual([]);
      }
    });

    it(`${id}: heaviest and lightest valid fits`, () => {
      const fits = valid.filter((l) => tonsOf(l) <= payload && tonsOf(l) > 0);
      const heaviest = Math.max(...fits.map(tonsOf));
      const lightest = Math.min(...fits.map(tonsOf));
      expect(lightest).toBe(Math.min(...WEAPON_IDS.map((w) => WEAPONS[w].tons)));
      for (const l of fits.filter((f) => tonsOf(f) === heaviest)) {
        expect(checkLoadout(l, CHASSIS[id]).spareTons).toBe(payload - heaviest);
      }
      for (const l of fits.filter((f) => tonsOf(f) === lightest)) {
        expect(checkLoadout(l, CHASSIS[id]).problems).toEqual([]);
      }
    });
  }
});

describe('mount types', () => {
  it('mountKind is arm for both arms and shoulder for the shoulder', () => {
    expect(mountKind('leftArm')).toBe('arm');
    expect(mountKind('rightArm')).toBe('arm');
    expect(mountKind('shoulder')).toBe('shoulder');
  });

  for (const id of CHASSIS_IDS) {
    it(`${id}: every weapon on every mount reports wrongMount exactly when the kind differs`, () => {
      for (const mount of MOUNT_IDS) {
        for (const weapon of WEAPON_IDS) {
          const l = make(id, null, null, null);
          l.mounts[mount] = { weapon, group: 0 };
          const wrong = checkLoadout(l, CHASSIS[id]).problems.filter((p) => p.kind === 'wrongMount');
          if (WEAPONS[weapon].mount !== (mount === 'shoulder' ? 'shoulder' : 'arm')) {
            expect(wrong).toEqual([{ kind: 'wrongMount', mount, weapon }]);
          } else {
            expect(wrong).toEqual([]);
          }
        }
      }
    });
  }
});

describe('plating from spare payload', () => {
  for (const id of CHASSIS_IDS) {
    it(`${id}: bonusPlating is max(0, payload - tons) x 2.5% for every fit`, () => {
      for (const l of allFits(id)) {
        const c = checkLoadout(l, CHASSIS[id]);
        expect(c.weaponTons).toBe(tonsOf(l));
        expect(c.bonusPlating).toBeCloseTo(Math.max(0, CHASSIS[id].payload - tonsOf(l)) * 0.025, 12);
      }
    });

    it(`${id}: createMech starts every part at chassis plating x (1 + bonus), frames unchanged`, () => {
      const spec = CHASSIS[id];
      for (const l of allFits(id).filter((f) => tonsOf(f) > 0 && rightMount(f))) {
        const unit: UnitSpec = { team: 'player', loadout: l, spawn: { x: 0, y: 0, z: 0 }, yaw: 0, pilot: 'commands' };
        const mech = createMech(0, unit, spec);
        const k = 1 + Math.max(0, spec.payload - tonsOf(l)) * 0.025;
        const base = { hull: spec.hull, leftArm: spec.arm, rightArm: spec.arm, leftLeg: spec.leg, rightLeg: spec.leg };
        for (const [part, s] of Object.entries(base) as [keyof typeof base, typeof spec.hull][]) {
          expect(mech.parts[part].plating).toBeCloseTo(s.plating * k, 9);
          expect(mech.parts[part].maxPlating).toBeCloseTo(s.plating * k, 9);
          expect(mech.parts[part].frame).toBe(s.frame);
          expect(mech.parts[part].maxFrame).toBe(s.frame);
        }
      }
    });
  }
});

describe('empty loadout', () => {
  for (const id of CHASSIS_IDS) {
    it(`${id}: nothing fitted gives noWeapons, any single weapon on any mount does not`, () => {
      expect(checkLoadout(make(id, null, null, null), CHASSIS[id]).problems).toEqual([{ kind: 'noWeapons' }]);
      for (const mount of MOUNT_IDS) {
        for (const weapon of WEAPON_IDS) {
          const l = make(id, null, null, null);
          l.mounts[mount] = { weapon, group: 0 };
          expect(hasProblem(l, 'noWeapons')).toBe(false);
        }
      }
    });
  }
});

describe('saving and restoring', () => {
  it('round-trips every valid combination: chassis x fits x paints x fire groups', () => {
    let count = 0;
    for (const id of CHASSIS_IDS) {
      for (const base of allFits(id)) {
        if (checkLoadout(base, CHASSIS[id]).problems.length > 0) continue;
        for (const paint of PAINTS) {
          for (const group of GROUPS) {
            const l: Loadout = { ...base, paint, mounts: { ...base.mounts } };
            for (const m of MOUNT_IDS) {
              const f: MountFit | null = l.mounts[m];
              if (f) l.mounts[m] = { weapon: f.weapon, group: GROUPS[(group + MOUNT_IDS.indexOf(m)) % 3] as FireGroup };
            }
            expect(parseLoadout(JSON.parse(JSON.stringify(l)))).toEqual(l);
            count++;
          }
        }
      }
    }
    expect(count).toBeGreaterThan(0);
  });
});

type Fit = { weapon?: unknown; group?: unknown } | null | undefined;
type Rec = { mounts: Record<string, Fit>; [k: string]: unknown };
const arm = (r: Rec) => r.mounts.leftArm as { weapon?: unknown; group?: unknown };
describe('fallbacks', () => {
  const good = (): Rec => JSON.parse(JSON.stringify(make('trawler', 'arcCutter', 'deckGun', 'flareRack')));
  const edit = (f: (r: Rec) => void): unknown => {
    const r = good();
    f(r);
    return r;
  };
  const cases: [string, unknown][] = [
    ['undefined', undefined],
    ['null', null],
    ['a number', 7],
    ['NaN', NaN],
    ['a string', 'trawler'],
    ['a JSON string', JSON.stringify(good())],
    ['an array', [good()]],
    ['an empty object', {}],
    ['a function', () => good()],
    ['a boolean', true],
    ['a symbol', Symbol('x')],
    ['a bigint', 1n],
    ['an unknown chassis', edit((r) => (r.chassis = 'barge'))],
    ['an unknown weapon', edit((r) => (arm(r).weapon = 'laser'))],
    ['an unknown paint', edit((r) => (r.paint = 'pink'))],
    ['enemy paint', edit((r) => (r.paint = 'enemy'))],
    ['grey paint', edit((r) => (r.paint = 'grey'))],
    ['fire group 3', edit((r) => (arm(r).group = 3))],
    ['fire group -1', edit((r) => (arm(r).group = -1))],
    ['fire group 1.5', edit((r) => (arm(r).group = 1.5))],
    ["fire group '1'", edit((r) => (arm(r).group = '1'))],
    ['a missing leftArm', edit((r) => delete r.mounts.leftArm)],
    ['a missing rightArm', edit((r) => delete r.mounts.rightArm)],
    ['a missing shoulder', edit((r) => delete r.mounts.shoulder)],
    ['a wrong-mount fit', edit((r) => (r.mounts.shoulder = { weapon: 'needleArray', group: 2 }))],
    ['a shoulder weapon on an arm', edit((r) => (r.mounts.leftArm = { weapon: 'depthMortar', group: 0 }))],
    ['an over-payload fit', edit((r) => (r.mounts.leftArm = { weapon: 'deckGun', group: 0 }))],
    ['an all-empty loadout', edit((r) => (r.mounts = { leftArm: null, rightArm: null, shoulder: null }))],
    ['an undefined mount', edit((r) => (r.mounts.leftArm = undefined))],
  ];
  it.each(cases)('returns null for %s', (_n, raw) => {
    expect(() => parseLoadout(raw)).not.toThrow();
    expect(parseLoadout(raw)).toBeNull();
  });

  it('returns null for an object with a throwing getter', () => {
    for (const key of ['chassis', 'paint', 'mounts']) {
      const raw = good();
      Object.defineProperty(raw, key, { get: () => { throw new Error('boom'); }, enumerable: true });
      expect(() => parseLoadout(raw)).not.toThrow();
      expect(parseLoadout(raw)).toBeNull();
    }
    const raw = good();
    Object.defineProperty(raw.mounts, 'shoulder', { get: () => { throw new Error('boom'); }, enumerable: true });
    expect(parseLoadout(raw)).toBeNull();
  });
});
