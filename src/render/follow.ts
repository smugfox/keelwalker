/**
 * A first-order lag that trails a moving target by `tau` seconds. It takes the target as moving in a
 * straight line since the last frame, which makes the answer the same at any frame rate.
 */
export class Follow {
  value = 0;
  private last = 0;

  snap(target: number): void {
    this.value = this.last = target;
  }

  step(target: number, dt: number, tau: number): number {
    if (dt <= 0) return this.value;
    if (tau <= 1e-4) this.snap(target);
    else {
      const slope = (target - this.last) / dt;
      this.value = target - slope * tau + (this.value - this.last + slope * tau) * Math.exp(-dt / tau);
      this.last = target;
    }
    return this.value;
  }
}
