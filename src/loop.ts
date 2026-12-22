import { MAX_FRAME_SECONDS, STEP_SECONDS } from './data/sim';

/**
 * Turns uneven frame times into fixed steps. It reads no clock itself: call `frame` with a
 * timestamp. Time spent paused or in a background tab is dropped, never caught up.
 */
export class FixedLoop {
  private last = -1;
  private accumulator = 0;
  private userPaused = false;
  private hidden = false;

  constructor(
    private readonly step: () => void,
    /** alpha is how far the frame sits between the previous step (0) and the latest (1). */
    private readonly render: (alpha: number, frameSeconds: number) => void,
  ) {}

  get paused(): boolean {
    return this.userPaused;
  }

  get running(): boolean {
    return !this.userPaused && !this.hidden;
  }

  setPaused(paused: boolean): void {
    this.userPaused = paused;
    this.last = -1;
  }

  /** Separate from the pause, so coming back to the tab keeps whatever the player had chosen. */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    this.last = -1;
  }

  frame(nowMs: number): void {
    // The first frame after a start or a pause has nothing to measure from.
    const elapsed = this.last < 0 ? 0 : Math.max(0, (nowMs - this.last) / 1000);
    this.last = nowMs;
    if (this.running) {
      this.accumulator += Math.min(elapsed, MAX_FRAME_SECONDS);
      // The tolerance stops rounding from making a 60 Hz display alternate between 0 and 2 steps.
      while (this.accumulator >= STEP_SECONDS - 1e-6) {
        this.accumulator = Math.max(0, this.accumulator - STEP_SECONDS);
        this.step();
      }
    }
    this.render(this.accumulator / STEP_SECONDS, elapsed);
  }
}
