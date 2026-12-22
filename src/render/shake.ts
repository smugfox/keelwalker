const DEG = Math.PI / 180;

/** Stiffness (radians per second) and damping of the spring the camera hangs on. */
const W = 17;
const ZETA = 0.45;
const WD = W * Math.sqrt(1 - ZETA * ZETA);
/** Peak deflection per unit of starting speed, times W. */
const PEAK = Math.exp((-ZETA / Math.sqrt(1 - ZETA * ZETA)) * Math.acos(ZETA));
/** No pile of hits swings the view further than this, radians. */
const LIMIT = 2 * DEG;

/** An underdamped spring at rest at zero, solved exactly so the frame rate doesn't matter. */
export class Spring {
  value = 0;
  speed = 0;

  /** Starts a swing that would peak at `radians` from rest. */
  kick(radians: number): void {
    const max = (LIMIT * W) / PEAK;
    this.speed = Math.max(-max, Math.min(max, this.speed + (radians * W) / PEAK));
  }

  update(dt: number): void {
    if (dt <= 0) return;
    const decay = Math.exp(-ZETA * W * dt);
    const cos = Math.cos(WD * dt);
    const sin = Math.sin(WD * dt);
    const b = (this.speed + ZETA * W * this.value) / WD;
    const next = decay * (this.value * cos + b * sin);
    this.speed = decay * ((b * WD - ZETA * W * this.value) * cos - (this.value * WD + ZETA * W * b) * sin);
    this.value = Math.max(-LIMIT, Math.min(LIMIT, next));
  }

  reset(): void {
    this.value = this.speed = 0;
  }
}

/** How much of an event's weight is left after `distance` meters. */
export const falloff = (distance: number): number => 1 / (1 + (distance / 25) ** 2);

/** Camera kicks in pitch and roll, radians. */
export class Shake {
  readonly pitch = new Spring();
  readonly roll = new Spring();

  /** `pitchDeg` and `rollDeg` are peak swings. Negative pitch drops the view, like weight landing. */
  kick(pitchDeg: number, rollDeg: number): void {
    this.pitch.kick(pitchDeg * DEG);
    this.roll.kick(rollDeg * DEG);
  }

  update(dt: number): void {
    this.pitch.update(dt);
    this.roll.update(dt);
  }

  reset(): void {
    this.pitch.reset();
    this.roll.reset();
  }
}
