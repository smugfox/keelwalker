import { describe, expect, it } from 'vitest';
import { RESOLUTION } from '../src/data/render';
import { ResolutionGovernor } from '../src/render/resolution';

const frames = (g: ResolutionGovernor, ms: number, seconds: number): boolean => {
  let changed = false;
  for (let t = 0; t < seconds * 1000; t += ms) changed = g.frame(ms) || changed;
  return changed;
};

describe('ResolutionGovernor', () => {
  it('starts at full Retina sharpness in a small window', () => {
    // 1280x720 at 2x is 3.7 million pixels, inside the start budget.
    expect(new ResolutionGovernor().setViewport(1280, 720, 2)).toBeCloseTo(Math.min(2, Math.sqrt(RESOLUTION.startPixels / (1280 * 720))), 5);
    expect(new ResolutionGovernor().setViewport(1000, 600, 2)).toBe(2);
  });

  it('keeps a large Retina window to the start budget', () => {
    const r = new ResolutionGovernor().setViewport(2560, 1440, 2);
    expect(r * r * 2560 * 1440).toBeCloseTo(RESOLUTION.startPixels, -3);
  });

  it('never goes past the screen or the cap', () => {
    expect(new ResolutionGovernor().setViewport(800, 600, 1)).toBe(1);
    expect(new ResolutionGovernor().setViewport(400, 300, 3)).toBe(RESOLUTION.maxPixelRatio);
  });

  it('steps down after a slow second, and not for one hitch', () => {
    const g = new ResolutionGovernor();
    const start = g.setViewport(2560, 1440, 2);
    g.frame(500);
    expect(frames(g, 16.7, 1.2)).toBe(false);
    expect(frames(g, 30, 1.1)).toBe(true);
    expect(g.ratio).toBeCloseTo(start * Math.sqrt(RESOLUTION.stepPixels), 5);
  });

  it('keeps stepping down to the floor on a very slow machine', () => {
    const g = new ResolutionGovernor();
    g.setViewport(2560, 1440, 2);
    frames(g, 60, 60);
    expect(g.ratio).toBe(RESOLUTION.minPixelRatio);
  });

  // Frame lengths that divide a second exactly, so each call ends on a window's edge.
  const CALM = 12.5;
  const SLOW = 20;
  const wait = RESOLUTION.upAfterMs / 1000;

  it('tries a step up after a calm stretch, and keeps it when it holds', () => {
    const g = new ResolutionGovernor();
    g.setViewport(2560, 1440, 2);
    frames(g, SLOW, 1);
    const low = g.ratio;
    frames(g, CALM, wait - 1);
    expect(g.ratio).toBe(low);
    frames(g, CALM, 1);
    expect(g.ratio).toBeGreaterThan(low);
    const up = g.ratio;
    frames(g, CALM, 1);
    expect(g.ratio).toBe(up);
  });

  it('goes back after a failed try up, and waits twice as long before the next', () => {
    const g = new ResolutionGovernor();
    g.setViewport(2560, 1440, 2);
    frames(g, SLOW, 1);
    const low = g.ratio;
    frames(g, CALM, wait);
    expect(g.ratio).toBeGreaterThan(low);
    frames(g, SLOW, 1);
    expect(g.ratio).toBeCloseTo(low, 5);
    frames(g, CALM, wait);
    expect(g.ratio).toBeCloseTo(low, 5);
    frames(g, CALM, wait);
    expect(g.ratio).toBeGreaterThan(low);
  });

  it('goes back from a try up that only judders, not just one that is slow', () => {
    const g = new ResolutionGovernor();
    g.setViewport(2560, 1440, 2);
    frames(g, SLOW, 1);
    const low = g.ratio;
    frames(g, CALM, wait);
    expect(g.ratio).toBeGreaterThan(low);
    // 57 fps: not slow enough to step down from, but not calm.
    frames(g, 17.5, 1);
    expect(g.ratio).toBeCloseTo(low, 5);
  });

  it('keeps its budget through a resize down and back', () => {
    const g = new ResolutionGovernor();
    const big = g.setViewport(2560, 1440, 2);
    g.setViewport(640, 360, 2);
    expect(g.ratio).toBe(2);
    expect(g.setViewport(2560, 1440, 2)).toBeCloseTo(big, 5);
  });

  it('does nothing on a 120 Hz screen that keeps up', () => {
    const g = new ResolutionGovernor();
    const start = g.setViewport(1280, 720, 2);
    frames(g, 8.3, 30);
    expect(g.ratio).toBe(start);
  });
});
