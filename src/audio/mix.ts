/** The parts of the sound that need no browser. */

/** Which of a fixed set of voices plays the next sound. */
export class VoicePool {
  private readonly until: number[];
  private readonly rank: number[];

  constructor(size: number) {
    this.until = Array.from({ length: size }, () => 0);
    this.rank = Array.from({ length: size }, () => 0);
  }

  /**
   * A free voice, or the one with the lowest priority that ends soonest, if the new sound matters at
   * least as much. -1 when the sound should be dropped.
   */
  take(now: number, seconds: number, priority: number): number {
    let pick = -1;
    for (let i = 0; i < this.until.length; i++) {
      if ((this.until[i] ?? 0) <= now) {
        pick = i;
        break;
      }
      if ((this.rank[i] ?? 0) > priority) continue;
      if (pick < 0 || this.before(i, pick)) pick = i;
    }
    if (pick < 0) return -1;
    this.until[pick] = now + seconds;
    this.rank[pick] = priority;
    return pick;
  }

  active(now: number): number {
    let n = 0;
    for (const end of this.until) if (end > now) n++;
    return n;
  }

  clear(): void {
    this.until.fill(0);
  }

  private before(a: number, b: number): boolean {
    const byRank = (this.rank[a] ?? 0) - (this.rank[b] ?? 0);
    return byRank !== 0 ? byRank < 0 : (this.until[a] ?? 0) < (this.until[b] ?? 0);
  }
}

/** Lets a sound through at most once per gap. */
export class Throttle {
  private readonly last = new Map<string, number>();

  allow(key: string, now: number, gap: number): boolean {
    const before = this.last.get(key);
    if (before !== undefined && now - before < gap) return false;
    this.last.set(key, now);
    return true;
  }

  clear(): void {
    this.last.clear();
  }
}

/** Loudness left after `distance` meters. */
export const distanceGain = (distance: number): number => 1 / (1 + (distance / 45) ** 2);

/** A footfall of force 0 to 1: heavier is lower, louder and longer. */
export const footfallPitch = (force: number): number => 82 - 40 * force;
export const footfallGain = (force: number): number => 0.25 + 0.6 * force;
export const footfallSeconds = (force: number): number => 0.18 + 0.22 * force;
