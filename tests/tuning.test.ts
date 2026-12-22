import { expect, it } from 'vitest';
import { CHASSIS } from '../src/data/chassis';
import { FEEL } from '../src/data/feel';
import type { Tuning } from '../src/game';
import { SLIDERS, tuningJson } from '../src/ui/tuning';

const tuning = (): Tuning => ({ chassis: { ...CHASSIS.trawler }, feel: { ...FEEL }, enemyActive: true });

it('starts every slider inside its range', () => {
  for (const s of SLIDERS) {
    expect(s.get(tuning())).toBeGreaterThanOrEqual(s.min);
    expect(s.get(tuning())).toBeLessThanOrEqual(s.max);
  }
});

it('writes each slider to its own value, and copies it as JSON', () => {
  const t = tuning();
  for (const s of SLIDERS) s.set(t, s.max);
  const json = JSON.parse(tuningJson(t)) as Record<string, Record<string, number>>;
  expect(json).toMatchObject({ id: 'trawler' });
  for (const s of SLIDERS) {
    expect(s.get(t)).toBe(s.max);
    expect(json[s.group]?.[s.key]).toBe(s.max);
  }
});
