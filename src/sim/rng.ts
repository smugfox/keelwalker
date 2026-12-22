/**
 * Seeded generator (mulberry32). `state` can be saved and restored.
 * Take a `fork` per system, so an extra roll in one doesn't shift the others.
 */
export class Rng {
  state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** 0 inclusive to 1 exclusive. */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  /** Integer from 0 to count - 1. */
  int(count: number): number {
    return Math.floor(this.next() * count);
  }

  fork(): Rng {
    return new Rng(Math.floor(this.next() * 4294967296));
  }
}
