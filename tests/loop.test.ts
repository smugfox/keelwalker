import { describe, expect, it } from 'vitest';
import { FixedLoop } from '../src/loop';

const setup = () => {
  const seen = { steps: 0, alpha: 0 };
  const loop = new FixedLoop(
    () => seen.steps++,
    (alpha) => (seen.alpha = alpha),
  );
  return { seen, loop };
};

describe('FixedLoop', () => {
  it.each([30, 60, 144, 240])('runs 60 steps per second at %i fps', (fps) => {
    const { seen, loop } = setup();
    for (let i = 0; i <= fps * 10; i++) loop.frame((i * 1000) / fps);
    expect(Math.abs(seen.steps - 600)).toBeLessThanOrEqual(1);
  });

  it('gives an alpha between the two steps', () => {
    const { seen, loop } = setup();
    loop.frame(0);
    loop.frame(25);
    expect(seen.steps).toBe(1);
    expect(seen.alpha).toBeCloseTo(0.5);
  });

  it('keeps alpha in range at uneven frame times', () => {
    const { seen, loop } = setup();
    for (let i = 0, t = 0; i < 2000; i++, t += 3 + ((i * 7) % 29)) {
      loop.frame(t);
      expect(seen.alpha).toBeGreaterThanOrEqual(0);
      expect(seen.alpha).toBeLessThanOrEqual(1);
    }
  });

  it('limits the steps after a long stall', () => {
    const { seen, loop } = setup();
    loop.frame(0);
    loop.frame(5000);
    expect(seen.steps).toBe(6);
  });

  it('holds still while paused and does not catch up', () => {
    const { seen, loop } = setup();
    loop.frame(0);
    loop.setPaused(true);
    for (let t = 16; t < 1000; t += 16) loop.frame(t);
    expect(seen.steps).toBe(0);
    loop.setPaused(false);
    loop.frame(1000);
    expect(seen.steps).toBe(0);
    loop.frame(1017);
    expect(seen.steps).toBe(1);
  });

  it('drops the time spent in a background tab', () => {
    const { seen, loop } = setup();
    loop.frame(0);
    loop.setHidden(true);
    loop.setHidden(false);
    loop.frame(60_000);
    expect(seen.steps).toBe(0);
  });

  it('stays paused after a trip to the background', () => {
    const { loop } = setup();
    loop.setPaused(true);
    loop.setHidden(true);
    loop.setHidden(false);
    expect(loop.running).toBe(false);
  });
});
