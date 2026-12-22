import { CLIMB_CREEP, GAIT } from '../data/combat';
import { DAMAGE, PILOT } from '../data/rules';
import { LAYOUTS } from '../data/layout';
import { BLOCKED_RATIO, GRAVITY, MAX_SLOPE_DEG, STEP_SECONDS } from '../data/sim';
import type { ChassisSpec, MechCommands, MechState, MoveResult } from '../types';
import { DEG, approach, clamp, copyVec, smoothstep } from './math';
import type { MechMemory } from './mech';
import { type World, memoryOf } from './world';

const dt = STEP_SECONDS;
const moved: MoveResult = { x: 0, y: 0, z: 0, grounded: false, normal: { x: 0, y: 1, z: 0 } };

/** Throttle, legs, position and walk cycle. */
export const moveMech = (w: World, m: MechState, c: MechCommands): void => {
  const spec = w.config.chassis[m.chassis];
  const memory = memoryOf(w, m);
  turnLegs(m, memory, c, spec);
  const wanted = driveSpeed(m, memory, c, spec);
  const travelled = travel(w, m, memory, wanted);
  if (m.grounded) walk(w, m, memory, spec, wanted, travelled);
};

const turnLegs = (m: MechState, memory: MechMemory, c: MechCommands, spec: ChassisSpec): void => {
  const pose = m.pose;
  const ramp = spec.legTurnAccelDeg * DEG * dt;
  const limit = spec.legTurnDeg * DEG;
  const turn = m.shutdown ? 0 : clamp(c.turn, -1, 1);
  if (c.recenter && !memory.recenterHeld) m.recentering = true;
  if (turn !== 0 || m.shutdown) m.recentering = false;
  memory.recenterHeld = c.recenter;

  if (!m.recentering) {
    m.legTurnRate = approach(m.legTurnRate, 0 - turn * limit, ramp);
    pose.legYaw += m.legTurnRate * dt;
    return;
  }

  // The torso angle is how far the legs still have to go. It's relative, so there is no wrap to handle.
  const left = pose.torsoYaw;
  let turned: number;
  // While the torso is still swinging toward a new aim, being lined up is only passing.
  const settled = Math.abs(m.aimTargetYaw - pose.torsoYaw) < 1e-6;
  if (settled && Math.abs(left) <= ramp * dt && Math.abs(m.legTurnRate) <= ramp) {
    turned = left;
    m.legTurnRate = 0;
    m.recentering = false;
  } else {
    const rate = ramp * brakingRamps(Math.abs(left) / (ramp * dt));
    m.legTurnRate = approach(m.legTurnRate, Math.sign(left) * Math.min(limit, rate), ramp);
    turned = m.legTurnRate * dt;
  }
  // The torso and the wanted aim keep their world heading.
  pose.legYaw += turned;
  pose.torsoYaw -= turned;
  const twist = PILOT.twistLimitDeg * DEG;
  m.aimTargetYaw = clamp(m.aimTargetYaw - turned, -twist, twist);
};

/**
 * The fastest rate that still ramps down to zero in the angle left without passing it. The rate is in
 * ramps (the change allowed per step) and the angle in ramps times steps. Braking from k ramps covers
 * k + (k - 1) + ... + 1, and rates in between fall on straight lines between those sums.
 */
const brakingRamps = (angle: number): number => {
  const k = Math.floor((Math.sqrt(1 + 8 * angle) - 1) / 2);
  return k + (angle - (k * (k + 1)) / 2) / (k + 1);
};

/** 1 on the flat, falling toward CLIMB_CREEP as the climb along the direction of travel nears the limit. */
const climbFactor = (m: MechState, memory: MechMemory, forward: number): number => {
  const n = memory.groundNormal;
  const rise = ((Math.sin(m.pose.legYaw) * n.x + Math.cos(m.pose.legYaw) * n.z) * forward) / n.y;
  const climb = Math.atan(rise) / DEG;
  const t = (climb - PILOT.slopeSlowDeg) / (MAX_SLOPE_DEG - PILOT.slopeSlowDeg);
  return 1 - (1 - CLIMB_CREEP) * smoothstep(t);
};

/** Moves the throttle and the speed. Returns the speed it is heading for. */
const driveSpeed = (m: MechState, memory: MechMemory, c: MechCommands, spec: ChassisSpec): number => {
  m.throttle =
    c.stop || m.shutdown
      ? 0
      : clamp(m.throttle + clamp(c.throttle, -1, 1) * spec.throttleRate * dt, -spec.reverseFraction, 1);
  const limping = m.parts.leftLeg.frame <= 0 || m.parts.rightLeg.frame <= 0;
  let wanted = m.throttle * spec.topSpeed * (limping ? DAMAGE.oneLegSpeedFraction : 1);
  if (wanted !== 0) wanted *= climbFactor(m, memory, Math.sign(wanted));
  const slowing = Math.abs(wanted) < Math.abs(m.speed) || wanted * m.speed < 0;
  m.speed = approach(m.speed, wanted, (slowing ? spec.braking : spec.acceleration) * dt);
  return wanted;
};

/** Returns the signed distance covered along the leg facing. */
const travel = (w: World, m: MechState, memory: MechMemory, wanted: number): number => {
  const pose = m.pose;
  m.verticalSpeed = m.grounded ? 0 : m.verticalSpeed - GRAVITY * dt;
  const forwardX = -Math.sin(pose.legYaw);
  const forwardZ = -Math.cos(pose.legYaw);
  const distance = m.speed * dt;
  w.physics.moveMover(m.id, forwardX * distance, m.verticalSpeed * dt, forwardZ * distance, moved);
  pose.position.x += moved.x;
  pose.position.y += moved.y;
  pose.position.z += moved.z;
  m.grounded = moved.grounded;
  copyVec(moved.normal, memory.groundNormal);

  const made = moved.x * forwardX + moved.z * forwardZ;
  const kept = Math.abs(distance) > 1e-6 ? Math.max(0, made / distance) : 1;
  if (kept < BLOCKED_RATIO) {
    const before = m.speed;
    // A share of the speed being asked for, not of the last step's, or a slide along a wall would
    // shrink every step until it stopped.
    const cap = kept * Math.max(Math.abs(wanted), Math.abs(before));
    m.speed = Math.sign(before) * Math.min(Math.abs(before), cap);
    const lost = Math.abs(before) - Math.abs(m.speed);
    if (lost > 1) {
      const e = w.events.push('collision', w.state.tick, m.id);
      copyVec(pose.position, e.position);
      e.value = lost;
    }
  }
  return made;
};

const stepLength = (m: MechState, spec: ChassisSpec): number => {
  const pace = Math.min(1, Math.abs(m.speed) / spec.topSpeed);
  return spec.stepLength * (GAIT.shortStep + (1 - GAIT.shortStep) * pace);
};

const walk = (
  w: World,
  m: MechState,
  memory: MechMemory,
  spec: ChassisSpec,
  wanted: number,
  travelled: number,
): void => {
  const pose = m.pose;
  const before = pose.steps;
  const speed = Math.abs(m.speed);
  // Pushing against a wall counts as standing, so no foot is left in the air.
  const idle = Math.abs(wanted) < GAIT.restSpeed || Math.abs(travelled) < GAIT.stuckTravel;
  if (speed < GAIT.restSpeed && idle && m.legTurnRate === 0) {
    const landing = Math.round(before);
    if (before === landing) {
      memory.settleRate = 0;
      return;
    }
    memory.settleRate = Math.min(GAIT.settleRate, memory.settleRate + GAIT.settleAcceleration * dt);
    pose.steps = approach(before, landing, memory.settleRate * dt);
  } else {
    memory.settleRate = 0;
    const turning = Math.abs(m.legTurnRate) / (GAIT.turnDegPerStep * DEG);
    const onTheSpot = Math.max(0, 1 - speed / GAIT.turnBlendSpeed);
    pose.steps = before + travelled / stepLength(m, spec) + turning * onTheSpot * dt;
  }

  const after = pose.steps;
  if (after > before) for (let n = Math.floor(before) + 1; n <= after; n++) footfall(w, m, spec, n, 1);
  else for (let n = Math.ceil(before) - 1; n >= after; n--) footfall(w, m, spec, n, -1);
};

/** Forward, left lands on even and right on odd. Backward plays the same cycle in reverse, so they swap. */
const footfall = (w: World, m: MechState, spec: ChassisSpec, n: number, way: 1 | -1): void => {
  const left = (n % 2 === 0) === (way > 0);
  const pace = Math.min(1, Math.abs(m.speed) / spec.topSpeed);
  const side = LAYOUTS[m.chassis].hipOffset * (left ? -1 : 1);
  // A foot lands half a step ahead of the body, or behind it in reverse. On the spot it lands beside it.
  const stride = Math.min(1, Math.abs(m.speed) / GAIT.turnBlendSpeed);
  const ahead = (way * stride * stepLength(m, spec)) / 2;
  const sin = Math.sin(m.pose.legYaw);
  const cos = Math.cos(m.pose.legYaw);
  const e = w.events.push('footfall', w.state.tick, m.id);
  e.part = left ? 'leftLeg' : 'rightLeg';
  e.position.x = m.pose.position.x + side * cos - ahead * sin;
  e.position.y = m.pose.position.y;
  e.position.z = m.pose.position.z - side * sin - ahead * cos;
  e.value = clamp((GAIT.restForce + (1 - GAIT.restForce) * pace) * (spec.mass / GAIT.forceMass), 0, 1);
};
