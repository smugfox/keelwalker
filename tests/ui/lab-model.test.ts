import { describe, expect, it } from 'vitest';
import { PLAYER_LOADOUT } from '../../src/data/mission';
import { VOLUME } from '../../src/data/sound';
import type { Loadout } from '../../src/types';
import {
  loadVolume,
  bonus, clock, explain, fireDelta, fireFigure, firepowerDelta, fitOptions, inspect, loadLoadout, one, platingDelta, readout,
  SAVE_KEY, saveLoadout, seconds, tracePoints,
} from '../../src/ui/menus/model';

const with_ = (patch: Partial<Loadout['mounts']>, chassis: Loadout['chassis'] = 'trawler'): Loadout => ({
  ...PLAYER_LOADOUT,
  chassis,
  mounts: { ...PLAYER_LOADOUT.mounts, ...patch },
});

const store = (raw: string | null) => {
  const data = new Map<string, string>();
  if (raw !== null) data.set(SAVE_KEY, raw);
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
};

describe('the lab readout', () => {
  it('matches the numbers in the approved mockup for the default loadout', () => {
    const r = readout(PLAYER_LOADOUT);
    expect(one(r.firepower)).toBe('26.7');
    expect(one(r.heatIn)).toBe('11.1');
    expect(bonus(r.check.bonusPlating)).toBe('+0%');
    expect(r.plating).toEqual({ hull: 84, arms: 45, legs: 62 });
    expect(fireFigure(r.fire).figure).toBe('15.0 s');
  });

  it('shows the needle array preview as the mockup does', () => {
    const now = readout(PLAYER_LOADOUT);
    const then = readout(with_({ rightArm: { weapon: 'needleArray', group: 1 } }));
    expect(one(then.firepower)).toBe('27.6');
    expect(bonus(then.check.bonusPlating)).toBe('+17.5%');
    expect(then.plating).toEqual({ hull: 99, arms: 53, legs: 73 });
    expect(firepowerDelta(now, then)).toEqual({ text: '▲ 0.9 more', worse: false });
    expect(platingDelta(now, then)).toEqual({ text: '▲ 17.5 more', worse: false });
    expect(fireDelta(now, then)).toEqual({ text: '▼ 5.6 s shorter', worse: true });
  });

  it('reads "No limit" with the peak and the first to run dry', () => {
    const r = readout(with_({ leftArm: null }));
    const f = fireFigure(r.fire);
    expect(f.figure).toBe('No limit');
    expect(f.caption[0]).toMatch(/^Heat peaks at \d+ of 100$/);
    expect(f.caption[1]).toMatch(/^Deck gun runs dry at \d+ s$/);
    expect(bonus(r.check.bonusPlating)).toBe('+12.5%');
  });

  it('reads a dash and no time with nothing fitted', () => {
    const r = readout(with_({ leftArm: null, rightArm: null, shoulder: null }));
    expect(r.fire).toBeNull();
    expect(fireFigure(r.fire).figure).toBe('–');
    expect(one(r.firepower)).toBe('0.0');
  });

  it('rounds fire time down and clocks whole seconds', () => {
    expect(seconds(9.45)).toBe('9.4');
    expect(seconds(15.0166)).toBe('15.0');
    expect(clock(48.9)).toBe('0:48');
    expect(clock(192)).toBe('3:12');
  });

  it('draws the trace in a 60 by 100 box, ending at the shutdown', () => {
    const fire = readout(PLAYER_LOADOUT).fire;
    if (!fire) throw new Error('no fire');
    const pts = tracePoints(fire).split(' ');
    expect(pts[0]).toBe('0.00,100.0');
    expect(pts.at(-1)).toMatch(/^15\.\d\d,0\.0$/);
  });
});

describe('the fit list', () => {
  it('lists Empty, the mount’s weapons, then the rest disabled with the reason', () => {
    const rows = fitOptions(PLAYER_LOADOUT, 'leftArm');
    expect(rows.map((r) => r.weapon)).toEqual([null, 'arcCutter', 'needleArray', 'rivetGun', 'deckGun', 'flareRack', 'depthMortar']);
    expect(rows.find((r) => r.weapon === 'arcCutter')?.fitted).toBe(true);
    expect(rows.filter((r) => r.disabled).map((r) => r.reason)).toEqual(['Shoulder mount only', 'Shoulder mount only']);
    expect(fitOptions(PLAYER_LOADOUT, 'shoulder').filter((r) => r.disabled).every((r) => r.reason === 'Arm mount only')).toBe(true);
  });

  it('marks what would go over payload, as the mockup does', () => {
    const rows = fitOptions(PLAYER_LOADOUT, 'leftArm');
    const over = rows.filter((r) => r.over).map((r) => r.weapon);
    expect(over).toEqual(['rivetGun', 'deckGun']);
    const deck = rows.find((r) => r.weapon === 'deckGun');
    if (!deck) throw new Error('no deck gun');
    expect(inspect(deck).warn).toBe('Fitting it here puts you 5 t over payload.');
  });

  it('describes a weapon with its damage and heat a second', () => {
    const arc = fitOptions(PLAYER_LOADOUT, 'leftArm').find((r) => r.weapon === 'arcCutter');
    if (!arc) throw new Error('no arc cutter');
    expect(inspect(arc)).toEqual({
      name: 'Arc cutter.',
      text: 'Beam. Must be held on target for 0.7 s. 7.6 damage and 5.3 heat a second.',
      warn: '',
    });
  });
});

describe('problems in plain words', () => {
  it('explains over payload', () => {
    const r = readout(with_({ shoulder: { weapon: 'depthMortar', group: 2 } }));
    const p = r.check.problems[0];
    if (!p) throw new Error('expected a problem');
    expect(explain(p)).toEqual({
      tone: 'bad',
      save: 'Not saved',
      saveMore: ': Over payload by 1 t',
      launch: "Can't launch: over payload by 1 t.",
      message: 'Over payload by 1 t. Swap or empty a mount, or pick a chassis that carries more.',
      messageMore: "You can't launch like this.",
    });
  });

  it('explains an empty loadout, in the warning tone', () => {
    const r = readout(with_({ leftArm: null, rightArm: null, shoulder: null }));
    const p = r.check.problems[0];
    if (!p) throw new Error('expected a problem');
    expect(explain(p).tone).toBe('warn');
    expect(explain(p).message).toBe('No weapons fitted. Fit at least one to launch.');
  });

  it('explains a weapon on the wrong mount', () => {
    const e = explain({ kind: 'wrongMount', mount: 'shoulder', weapon: 'deckGun' });
    expect(e.launch).toBe("Can't launch: deck gun can't go on the shoulder.");
  });
});

describe('saving', () => {
  it('falls back to the default, silently, when the save is missing or broken', () => {
    expect(loadLoadout(store(null))).toBe(PLAYER_LOADOUT);
    expect(loadLoadout(store('not json {'))).toBe(PLAYER_LOADOUT);
    expect(loadLoadout(store(JSON.stringify({ chassis: 'skiff' })))).toBe(PLAYER_LOADOUT);
    expect(loadLoadout(null)).toBe(PLAYER_LOADOUT);
    const throwing = { getItem: () => { throw new Error('blocked'); } };
    expect(loadLoadout(throwing)).toBe(PLAYER_LOADOUT);
  });

  it('writes only loadouts that could launch, and reads them back', () => {
    const s = store(null);
    const skiff = with_({ leftArm: { weapon: 'needleArray', group: 0 }, rightArm: { weapon: 'rivetGun', group: 0 }, shoulder: null }, 'skiff');
    expect(saveLoadout(s, skiff)).toBe(true);
    expect(loadLoadout(s)).toEqual(skiff);
    expect(saveLoadout(s, with_({ shoulder: { weapon: 'depthMortar', group: 2 } }))).toBe(false);
    expect(saveLoadout(s, with_({ leftArm: null, rightArm: null, shoulder: null }))).toBe(false);
    expect(loadLoadout(s)).toEqual(skiff);
  });
});

describe('saved volume', () => {
  const store = (value: string | null): Storage => ({ getItem: () => value }) as unknown as Storage;
  it('reads a saved volume and falls back to the default', () => {
    expect(loadVolume(store('0.7'))).toBe(0.7);
    expect(loadVolume(store('0'))).toBe(0);
    for (const bad of [null, '', 'loud', '1.5', '-0.1', 'NaN']) expect(loadVolume(store(bad))).toBe(VOLUME.default);
    expect(loadVolume(null)).toBe(VOLUME.default);
  });
});
