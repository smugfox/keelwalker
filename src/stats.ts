/** Live numbers for the F3 overlay and the smoke test. Mutated in place every frame. */
export interface Stats {
  fps: number;
  /** Average and worst milliseconds per sim step over the last half second. */
  simMs: number;
  simMaxMs: number;
  /** Whole frame, shadow pass included. */
  drawCalls: number;
  triangles: number;
  /** null where the browser doesn't report it. */
  memoryMb: number | null;
  /** Pixels drawn per CSS pixel in the 3D view, and the size drawn. Set by the resolution governor. */
  pixelRatio: number;
  drawWidth: number;
  drawHeight: number;
}

const WINDOW_MS = 500;

interface MemoryPerformance {
  memory?: { usedJSHeapSize: number };
}

export class StatsMeter {
  readonly stats: Stats = { fps: 0, simMs: 0, simMaxMs: 0, drawCalls: 0, triangles: 0, memoryMb: null, pixelRatio: 1, drawWidth: 0, drawHeight: 0 };
  private windowStart = -1;
  private frames = 0;
  private steps = 0;
  private stepTotal = 0;
  private stepMax = 0;

  addStep(ms: number): void {
    this.steps++;
    this.stepTotal += ms;
    if (ms > this.stepMax) this.stepMax = ms;
  }

  /** Forget the current window, so a pause doesn't read as a slow frame. */
  restart(): void {
    this.windowStart = -1;
  }

  addFrame(nowMs: number, drawCalls: number, triangles: number): void {
    const s = this.stats;
    s.drawCalls = drawCalls;
    s.triangles = triangles;
    if (this.windowStart < 0) {
      this.begin(nowMs);
      return;
    }
    this.frames++;
    const elapsed = nowMs - this.windowStart;
    if (elapsed < WINDOW_MS) return;
    s.fps = (this.frames * 1000) / elapsed;
    s.simMs = this.steps > 0 ? this.stepTotal / this.steps : 0;
    s.simMaxMs = this.stepMax;
    const memory = (performance as MemoryPerformance).memory;
    s.memoryMb = memory ? memory.usedJSHeapSize / 1048576 : null;
    this.begin(nowMs);
  }

  private begin(nowMs: number): void {
    this.windowStart = nowMs;
    this.frames = this.steps = this.stepTotal = this.stepMax = 0;
  }
}
