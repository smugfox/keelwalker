import { BLOCKED_RATIO, GRAVITY, STEP_SECONDS } from '../data/sim';
import type {
  ChassisSpec,
  MechCommands,
  MechState,
  MoveResult,
  PartSpec,
  PartState,
  PhysicsPort,
  Pose,
  SimConfig,
  SimState,
  Vec3,
} from '../types';
import { EventQueue } from './events';
import { Rng } from './rng';

const DEG = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const approach = (v: number, target: number, step: number): number =>
  v < target ? Math.min(v + step, target) : Math.max(v - step, target);

const createPose = (p: Readonly<Vec3>): Pose => ({
  position: { x: p.x, y: p.y, z: p.z },
  legYaw: 0,
  torsoYaw: 0,
  aimPitch: 0,
  steps: 0,
});

const copyPose = (from: Pose, to: Pose): void => {
  to.position.x = from.position.x;
  to.position.y = from.position.y;
  to.position.z = from.position.z;
  to.legYaw = from.legYaw;
  to.torsoYaw = from.torsoYaw;
  to.aimPitch = from.aimPitch;
  to.steps = from.steps;
};

const createPart = (s: PartSpec): PartState => ({
  plating: s.plating,
  frame: s.frame,
  maxPlating: s.plating,
  maxFrame: s.frame,
});

const createMech = (id: number, spec: ChassisSpec, spawn: Readonly<Vec3>): MechState => ({
  id,
  team: 'player',
  chassis: spec.id,
  pose: createPose(spawn),
  prevPose: createPose(spawn),
  aimTargetYaw: 0,
  aimTargetPitch: 0,
  throttle: 0,
  speed: 0,
  legTurnRate: 0,
  recentering: false,
  aimPoint: { x: 0, y: 0, z: 0 },
  verticalSpeed: 0,
  grounded: false,
  heat: 0,
  shutdown: false,
  overrideTime: 0,
  flushCharges: 0,
  flushTime: 0,
  parts: {
    hull: createPart(spec.hull),
    leftArm: createPart(spec.arm),
    rightArm: createPart(spec.arm),
    leftLeg: createPart(spec.leg),
    rightLeg: createPart(spec.leg),
  },
  weapons: [],
  target: -1,
  alive: true,
});

/**
 * Phase 0: one mech that drives with throttle and turn commands. Torso, heat, damage and weapons
 * arrive in phase 1.
 */
export class Sim {
  readonly state: SimState;
  /** Fills up over any number of steps. Whoever reads the events clears them. */
  readonly events = new EventQueue();
  readonly rng: Rng;
  private readonly moved: MoveResult = { x: 0, y: 0, z: 0, grounded: false, normal: { x: 0, y: 1, z: 0 } };
  private readonly chassis: ChassisSpec;

  constructor(
    private readonly physics: PhysicsPort,
    { seed, scene, units, chassis }: SimConfig,
  ) {
    const player = units[0];
    if (!player) throw new Error('The sim needs at least one unit');
    this.chassis = chassis[player.loadout.chassis];
    this.rng = new Rng(seed);
    const t = scene.terrain;
    physics.addHeightfield(t.cells, t.cells, t.heights, t.size, t.size);
    for (const box of scene.boxes) physics.addBox(box);
    physics.addMover(0, this.chassis.radius, this.chassis.height, player.spawn);
    physics.step(STEP_SECONDS);
    this.state = {
      tick: 0,
      seed,
      mechs: [createMech(0, this.chassis, player.spawn)],
      projectiles: [],
      mission: { phase: 'free', wave: 0, timer: 0, objectiveHealth: 0, objectiveMaxHealth: 0 },
    };
  }

  /** Advances one fixed step. `commands[i]` drives mech i. */
  step(commands: readonly MechCommands[]): void {
    this.state.tick++;
    for (let i = 0; i < this.state.mechs.length; i++) {
      const mech = this.state.mechs[i];
      const command = commands[i];
      if (mech && command) this.drive(mech, command);
    }
    this.physics.step(STEP_SECONDS);
  }

  private drive(m: MechState, c: MechCommands): void {
    const dt = STEP_SECONDS;
    const spec = this.chassis;
    const pose = m.pose;
    copyPose(pose, m.prevPose);

    m.throttle = c.stop
      ? 0
      : clamp(m.throttle + clamp(c.throttle, -1, 1) * spec.throttleRate * dt, -spec.reverseFraction, 1);
    const wanted = m.throttle * spec.topSpeed;
    const slowing = Math.abs(wanted) < Math.abs(m.speed) || wanted * m.speed < 0;
    m.speed = approach(m.speed, wanted, (slowing ? spec.braking : spec.acceleration) * dt);
    pose.legYaw -= clamp(c.turn, -1, 1) * spec.legTurnDeg * DEG * dt;

    m.verticalSpeed = m.grounded ? 0 : m.verticalSpeed - GRAVITY * dt;
    const forwardX = -Math.sin(pose.legYaw);
    const forwardZ = -Math.cos(pose.legYaw);
    const distance = m.speed * dt;
    const moved = this.moved;
    this.physics.moveMover(m.id, forwardX * distance, m.verticalSpeed * dt, forwardZ * distance, moved);
    pose.position.x += moved.x;
    pose.position.y += moved.y;
    pose.position.z += moved.z;
    m.grounded = moved.grounded;

    const made = moved.x * forwardX + moved.z * forwardZ;
    if (Math.abs(distance) > 1e-6 && made / distance < BLOCKED_RATIO) {
      const before = m.speed;
      m.speed = made / dt;
      if (Math.abs(before) - Math.abs(m.speed) > 1) {
        const e = this.events.push('collision', this.state.tick, m.id);
        e.position.x = pose.position.x;
        e.position.y = pose.position.y;
        e.position.z = pose.position.z;
        e.value = Math.abs(before) - Math.abs(m.speed);
      }
    }
  }
}
