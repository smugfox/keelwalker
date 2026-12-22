import { expect, it } from 'vitest';
import { Rng } from '../src/sim/rng';

const take = (rng: Rng, n: number): number[] => Array.from({ length: n }, () => rng.next());

it('repeats for the same seed and differs for another', () => {
  expect(take(new Rng(42), 50)).toEqual(take(new Rng(42), 50));
  expect(take(new Rng(42), 50)).not.toEqual(take(new Rng(43), 50));
});

it('stays in range and spreads evenly', () => {
  const rolls = take(new Rng(7), 20_000);
  expect(Math.min(...rolls)).toBeGreaterThanOrEqual(0);
  expect(Math.max(...rolls)).toBeLessThan(1);
  expect(rolls.reduce((a, b) => a + b) / rolls.length).toBeCloseTo(0.5, 1);
  const buckets = new Array<number>(10).fill(0);
  const rng = new Rng(7);
  for (let i = 0; i < 20_000; i++) {
    const n = rng.int(10);
    buckets[n] = (buckets[n] ?? 0) + 1;
  }
  for (const count of buckets) expect(Math.abs(count - 2000)).toBeLessThan(250);
});

it('resumes from a saved state', () => {
  const a = new Rng(9);
  take(a, 5);
  const b = new Rng(0);
  b.state = a.state;
  expect(take(b, 5)).toEqual(take(a, 5));
});

it('gives forks their own sequence', () => {
  const a = new Rng(9);
  const fork = a.fork();
  expect(take(fork, 5)).not.toEqual(take(a, 5));
});
