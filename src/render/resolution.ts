import { RESOLUTION } from '../data/render';

type Spec = typeof RESOLUTION;

/**
 * Picks the 3D view's pixel ratio so the frame rate holds. It keeps a pixel budget rather than a ratio, so a
 * resize keeps the cost the same. Slow for a second: one step down. Calm for a while: one step up, kept only if
 * the next second is calm too. No allocations per frame.
 */
export class ResolutionGovernor {
  private pixels: number;
  private cssPixels = 1;
  private cap = 1;
  private total = 0;
  private frames = 0;
  private calmMs = 0;
  private upAfterMs: number;
  /** The budget before a try up, or -1 when not trying. */
  private before = -1;
  /** The pixel ratio to draw at. */
  ratio = 1;

  constructor(private readonly spec: Spec = RESOLUTION) {
    this.pixels = spec.startPixels;
    this.upAfterMs = spec.upAfterMs;
  }

  /** The canvas size in CSS pixels and the screen's pixel ratio. Returns the ratio to draw at. */
  setViewport(width: number, height: number, devicePixelRatio: number): number {
    this.cssPixels = Math.max(1, width * height);
    this.cap = Math.min(devicePixelRatio || 1, this.spec.maxPixelRatio);
    this.restart();
    this.apply();
    return this.ratio;
  }

  /** Forget the frames so far, after a pause or while hidden. */
  restart(): void {
    this.total = 0;
    this.frames = 0;
  }

  /** One frame's length. Returns true when the ratio changed. */
  frame(ms: number): boolean {
    const s = this.spec;
    if (ms > s.hitchMs) {
      this.restart();
      return false;
    }
    this.total += ms;
    this.frames++;
    if (this.total < s.windowMs) return false;
    const average = this.total / this.frames;
    const span = this.total;
    this.restart();
    const was = this.ratio;

    if (this.before >= 0) {
      // The second after a try up: keep it only if it was calm. Otherwise go back, and wait longer next time.
      if (average > s.calmFrameMs) {
        this.pixels = this.before;
        this.upAfterMs = Math.min(this.upAfterMs * 2, s.maxUpAfterMs);
      }
      this.before = -1;
      this.calmMs = 0;
    } else if (average > s.slowFrameMs) {
      this.calmMs = 0;
      if (this.ratio > s.minPixelRatio) {
        // From what is drawn now, which may be under the budget when the screen caps the ratio.
        this.pixels = Math.min(this.pixels, this.drawn()) * s.stepPixels;
      }
    } else {
      this.calmMs = average <= s.calmFrameMs ? this.calmMs + span : 0;
      if (this.calmMs >= this.upAfterMs && this.ratio < this.cap) {
        this.before = this.pixels;
        this.pixels = Math.min(this.pixels, this.drawn()) / s.stepPixels;
        this.calmMs = 0;
      }
    }
    this.apply();
    return this.ratio !== was;
  }

  /** Pixels drawn a frame at the current ratio. */
  private drawn(): number {
    return this.ratio * this.ratio * this.cssPixels;
  }

  private apply(): void {
    const fit = Math.sqrt(this.pixels / this.cssPixels);
    const floor = Math.min(this.spec.minPixelRatio, this.cap);
    this.ratio = Math.max(floor, Math.min(this.cap, fit));
  }
}
