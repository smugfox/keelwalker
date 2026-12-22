import { type FeelSpec, WALK } from '../../data/feel';
import type { ChassisLayout, Vec3 } from '../../types';

/** Ground height under a point. */
export type HeightAt = (x: number, z: number) => number;

/** One rendered moment of a mech: the sim pose, interpolated, plus its rates. */
export interface WalkInput {
  x: number;
  y: number;
  z: number;
  legYaw: number;
  steps: number;
  /** Signed, along the leg facing. */
  speed: number;
  topSpeed: number;
  /** -1 none, 0 left, 1 right. A lost leg drags. */
  lostLeg: number;
}

export interface Leg {
  hip: Vec3;
  knee: Vec3;
  ankle: Vec3;
  /** Center of the sole. */
  foot: Vec3;
  footYaw: number;
  /** Toe up is positive. Follows the slope while planted. */
  footPitch: number;
  planted: boolean;
}

interface LegState extends Leg {
  side: -1 | 1;
  /** Where the foot left the ground. */
  from: Vec3;
  fromYaw: number;
  /** Where the swing is heading, kept from the last frame. */
  to: Vec3;
  /** Direction of the swing in progress. */
  swing: number;
  /** 0 at lift-off, 1 at the landing and while planted. */
  landed: number;
  /** How far through the swing it was when it set off from `from`. */
  start: number;
}

const vec = (): Vec3 => ({ x: 0, y: 0, z: 0 });
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => t * t * (3 - 2 * t);
const stamp = (t: number): number => Math.sin(Math.PI * Math.pow(t, 1.25));
const fract = (v: number): number => v - Math.floor(v);

const createLeg = (side: -1 | 1): LegState => ({
  side,
  hip: vec(),
  knee: vec(),
  ankle: vec(),
  foot: vec(),
  footYaw: 0,
  footPitch: 0,
  planted: true,
  from: vec(),
  fromYaw: 0,
  to: vec(),
  swing: 1,
  landed: 1,
  start: 0,
});

/** Share of a leg's full length it may stretch to, so the knee never locks straight. */
const MAX_REACH = 0.985;
/** A jump longer than this in one frame is a respawn, not a walk. */
const TELEPORT = 6;

/**
 * Procedural two-legged walk. A planted foot keeps its exact world position until it lifts, and a
 * swinging foot aims for the spot that puts the body halfway over it mid-stance. The body then
 * hangs from the feet: it follows the ground on a spring, dips as each foot lands, and drops when a
 * leg would overstretch.
 */
export class Walk {
  readonly legs: readonly [LegState, LegState] = [createLeg(-1), createLeg(1)];
  /** Middle of the pelvis, at hip height. */
  readonly body = { x: 0, y: 0, z: 0, pitch: 0, roll: 0 };
  readonly ankleHeight: number;

  private started = false;
  private lastX = 0;
  private lastZ = 0;
  private lastYaw = 0;
  private lastSteps = 0;
  private lastSpeed = 0;
  /** Steps per second. The sign gives the walking direction. */
  private rate = 0;
  private direction = 1;
  /** Follows `direction` smoothly, for the parts of the cycle that differ in reverse. */
  private sense = 1;
  /** Meters covered per step right now. */
  private stride = 0;
  private yawRate = 0;
  private height = 0;
  private heightSpeed = 0;
  private lean = 0;

  constructor(
    private readonly layout: ChassisLayout,
    private readonly feel: Readonly<FeelSpec>,
    private readonly heightAt: HeightAt,
  ) {
    this.ankleHeight = layout.hipHeight * 0.1;
  }

  update(input: Readonly<WalkInput>, dt: number): void {
    const jumped = Math.hypot(input.x - this.lastX, input.z - this.lastZ) > TELEPORT;
    if (!this.started || jumped) this.reset(input);
    if (dt > 0) this.measure(input, dt);

    const pace = clamp(Math.abs(input.speed) / input.topSpeed, 0, 1);
    for (const leg of this.legs) this.moveFoot(leg, input, pace, dt);
    this.moveBody(input, pace, dt);
    for (const leg of this.legs) this.solveLeg(leg, input.legYaw);
  }

  private reset(input: Readonly<WalkInput>): void {
    this.started = true;
    this.lastX = input.x;
    this.lastZ = input.z;
    this.lastYaw = input.legYaw;
    this.lastSteps = input.steps;
    this.lastSpeed = input.speed;
    this.rate = this.stride = this.yawRate = this.heightSpeed = this.lean = 0;
    this.height = input.y + this.layout.hipHeight;
    for (const leg of this.legs) {
      this.home(leg, input.x, input.z, input.legYaw, 0, leg.foot);
      leg.footYaw = input.legYaw;
      leg.planted = true;
      this.liftOff(leg, 0);
    }
  }

  private measure(input: Readonly<WalkInput>, dt: number): void {
    const blend = 1 - Math.exp(-dt / 0.05);
    this.rate = lerp(this.rate, (input.steps - this.lastSteps) / dt, blend);
    this.yawRate = lerp(this.yawRate, (input.legYaw - this.lastYaw) / dt, blend);
    if (Math.abs(this.rate) > 0.05) this.direction = Math.sign(this.rate);
    this.sense = lerp(this.sense, this.direction, 1 - Math.exp(-dt / 0.12));
    // Turning on the spot also counts steps, so this shrinks to nothing when only turning.
    if (Math.abs(this.rate) > 0.1) this.stride = lerp(this.stride, Math.abs(input.speed / this.rate), blend);
    const accel = clamp((input.speed - this.lastSpeed) / dt, -20, 20);
    this.lean = lerp(this.lean, accel * this.feel.accelLean, 1 - Math.exp(-dt / 0.22));
    this.lastX = input.x;
    this.lastZ = input.z;
    this.lastYaw = input.legYaw;
    this.lastSteps = input.steps;
    this.lastSpeed = input.speed;
  }

  /** The spot on the ground under a hip, moved `ahead` meters along the facing. */
  private home(leg: LegState, x: number, z: number, yaw: number, ahead: number, out: Vec3): void {
    const side = leg.side * this.layout.hipOffset;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    out.x = x + cos * side - sin * ahead;
    out.z = z - sin * side - cos * ahead;
    out.y = this.heightAt(out.x, out.z);
  }

  /** `start` is how far through the swing it already is. */
  private liftOff(leg: LegState, start: number): void {
    leg.start = Math.min(start, 0.999);
    leg.from.x = leg.foot.x;
    leg.from.y = leg.foot.y;
    leg.from.z = leg.foot.z;
    leg.fromYaw = leg.footYaw;
  }

  private moveFoot(leg: LegState, input: Readonly<WalkInput>, pace: number, dt: number): void {
    const { duty } = this.feel;
    // Going forward a foot lands at 0 and lifts at `duty`. Reverse plays that backward, shifted so
    // that the landing, now at `duty`, still falls on a whole step.
    const shift = (duty - 0.5) * (0.5 - 0.5 * this.sense);
    const cycle = fract((input.steps - (leg.side < 0 ? 0 : 1)) / 2 + shift);
    const planted = cycle <= duty;
    const target = leg.to;
    // However the cycle jumps, a foot never moves faster than this.
    const furthest = (WALK.footSpeed + WALK.footSpeedPerSpeed * Math.abs(input.speed)) * dt;

    if (planted) {
      leg.landed = 1;
      // Wherever the swing got to is where the foot stays. One cut short still has to come down.
      leg.foot.y = Math.max(this.heightAt(leg.foot.x, leg.foot.z), leg.foot.y - furthest);
    } else {
      const forward = (cycle - duty) / (1 - duty);
      const t = this.direction > 0 ? forward : 1 - forward;
      if (leg.planted || leg.swing !== this.direction) {
        // Turned back mid-swing, or lifted late: go on from where the foot is, in the time that's left.
        const late = !leg.planted || t > 0.3;
        this.liftOff(leg, late ? t : 0);
        leg.from.y = this.heightAt(leg.foot.x, leg.foot.z);
        leg.swing = this.direction;
      }
      leg.landed = t;
      const stepsLeft = (1 - t) * 2 * (1 - duty);
      const secondsLeft = Math.min(1, stepsLeft / Math.max(0.3, Math.abs(this.rate)));
      const yaw = input.legYaw + clamp(this.yawRate * secondsLeft, -0.6, 0.6);
      const ahead = this.direction * this.stride * (stepsLeft + duty);
      this.home(leg, input.x, input.z, yaw, ahead, target);
      // A slow start and a quick stamp down read as mass.
      const across = smooth(clamp((t - leg.start) / (1 - leg.start), 0, 1));
      const up = lerp(stamp(1 - forward), stamp(forward), 0.5 + 0.5 * this.sense);
      const dragging = input.lostLeg === (leg.side < 0 ? 0 : 1);
      const lift = this.layout.hipHeight * this.feel.footLift * (0.45 + 0.55 * pace) * (dragging ? 0.08 : 1);
      const dx = lerp(leg.from.x, target.x, across) - leg.foot.x;
      const dz = lerp(leg.from.z, target.z, across) - leg.foot.z;
      const share = Math.min(1, furthest / Math.max(1e-6, Math.hypot(dx, dz)));
      leg.foot.x += dx * share;
      leg.foot.z += dz * share;
      const ground = this.heightAt(leg.foot.x, leg.foot.z);
      const wantedY = Math.max(ground, lerp(leg.from.y, target.y, across)) + lift * up;
      leg.foot.y = Math.max(ground, leg.foot.y + clamp(wantedY - leg.foot.y, -furthest, furthest));
      leg.footYaw = lerp(leg.fromYaw, yaw, across);
    }
    leg.planted = planted;

    const reach = 0.8;
    const sin = Math.sin(leg.footYaw) * reach;
    const cos = Math.cos(leg.footYaw) * reach;
    const slope =
      (this.heightAt(leg.foot.x - sin, leg.foot.z - cos) - this.heightAt(leg.foot.x + sin, leg.foot.z + cos)) /
      (2 * reach);
    const swing = planted ? 0 : (cycle - duty) / (1 - duty);
    // Toe drops as it peels off, then levels out for the landing.
    const peel = -WALK.toePeel * Math.sin(Math.PI * Math.min(1, swing * 1.6)) * pace;
    leg.footPitch = lerp(leg.footPitch, Math.atan(slope) + peel, 1 - Math.exp(-dt / 0.05));
  }

  private moveBody(input: Readonly<WalkInput>, pace: number, dt: number): void {
    const { layout, feel, body } = this;
    const [left, right] = this.legs;
    const activity = Math.max(pace, clamp(Math.abs(this.rate) / 2, 0, 0.35));

    // Lowest just after a landing, highest as the planted leg passes under the body.
    const sinceLanding = fract(input.steps);
    const limping = input.lostLeg >= 0 && (Math.floor(input.steps) & 1) === input.lostLeg ? WALK.limpDip : 1;
    const dip = 0.5 + 0.5 * Math.cos(2 * Math.PI * (sinceLanding - WALK.dipDelay * this.sense));
    const bob = -feel.bodyBob * layout.hipHeight * activity * dip * limping;

    // Weight sits over whichever foot is on the ground.
    const over = -Math.sin(Math.PI * input.steps);
    const sway = over * feel.bodySway * layout.hipOffset * activity;
    const sin = Math.sin(input.legYaw);
    const cos = Math.cos(input.legYaw);
    body.x = input.x + cos * sway;
    body.z = input.z - sin * sway;
    body.roll = over * WALK.roll * activity * (limping > 1 ? WALK.limpRoll : 1);
    body.pitch = this.lean;

    // Follow the feet as well as the ground under the middle, or a bump between them would show.
    const feetGround = (this.heightAt(left.foot.x, left.foot.z) + this.heightAt(right.foot.x, right.foot.z)) / 2;
    let wanted = lerp(input.y, feetGround, 0.5) + layout.hipHeight + bob;
    // Start sinking before a foot lands low or far out, so the landing itself doesn't jolt the body.
    for (const leg of this.legs) {
      const limit = this.reachLimit(leg, leg.planted ? leg.foot : leg.to, input.legYaw);
      if (limit < wanted) wanted = lerp(wanted, limit, smooth(clamp(leg.landed * 1.6, 0, 1)));
    }
    if (dt > 0) {
      // Exact critically damped step, stable at any frame time.
      const w = feel.suspension;
      const offset = this.height - wanted;
      const c = this.heightSpeed + w * offset;
      const decay = Math.exp(-w * dt);
      this.height = wanted + (offset + c * dt) * decay;
      this.heightSpeed = (this.heightSpeed - w * c * dt) * decay;
    }
    let top = this.height;
    for (const leg of this.legs) if (leg.planted) top = Math.min(top, this.reachLimit(leg, leg.foot, input.legYaw));
    if (top < this.height) {
      this.height = top;
      this.heightSpeed = Math.min(0, this.heightSpeed);
    }
    body.y = Math.max(top, input.y + layout.hipHeight * 0.55);
  }

  /** The highest the pelvis can sit with this foot still on the ground. */
  private reachLimit(leg: LegState, foot: Readonly<Vec3>, yaw: number): number {
    const { layout, body } = this;
    const side = leg.side * layout.hipOffset;
    const dx = foot.x - (body.x + Math.cos(yaw) * side);
    const dz = foot.z - (body.z - Math.sin(yaw) * side);
    const length = (layout.thigh + layout.shin) * MAX_REACH;
    const flat = Math.min(Math.hypot(dx, dz), length * 0.9);
    return foot.y + this.ankleHeight + Math.sqrt(length * length - flat * flat);
  }

  private solveLeg(leg: LegState, yaw: number): void {
    const { layout, body } = this;
    const side = leg.side * layout.hipOffset;
    const { hip, knee, ankle, foot } = leg;
    hip.x = body.x + Math.cos(yaw) * side;
    hip.y = body.y - Math.sin(body.roll) * side;
    hip.z = body.z - Math.sin(yaw) * side;

    let dx = foot.x - hip.x;
    let dy = foot.y + this.ankleHeight - hip.y;
    let dz = foot.z - hip.z;
    const a = layout.thigh;
    const b = layout.shin;
    const raw = Math.max(1e-4, Math.hypot(dx, dy, dz));
    const length = clamp(raw, Math.abs(a - b) + 0.05, (a + b) * MAX_REACH);
    dx /= raw;
    dy /= raw;
    dz /= raw;
    ankle.x = hip.x + dx * length;
    ankle.y = hip.y + dy * length;
    ankle.z = hip.z + dz * length;
    // Out of reach only when shoved or falling. Then the foot comes along with the ankle.
    if (raw > length + 1e-3) {
      foot.x = ankle.x;
      foot.y = Math.max(ankle.y - this.ankleHeight, this.heightAt(ankle.x, ankle.z));
      foot.z = ankle.z;
    }

    // The knee bends toward the facing, at right angles to the line from hip to ankle.
    const along = (a * a - b * b + length * length) / (2 * length);
    const out = Math.sqrt(Math.max(0, a * a - along * along));
    let px = -Math.sin(yaw);
    let py = 0;
    let pz = -Math.cos(yaw);
    const dot = px * dx + py * dy + pz * dz;
    px -= dot * dx;
    py -= dot * dy;
    pz -= dot * dz;
    const n = Math.max(1e-4, Math.hypot(px, py, pz));
    knee.x = hip.x + dx * along + (px / n) * out;
    knee.y = hip.y + dy * along + (py / n) * out;
    knee.z = hip.z + dz * along + (pz / n) * out;
  }
}
