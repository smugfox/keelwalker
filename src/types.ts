/**
 * Shared contracts. Owned by the lead.
 *
 * Conventions
 * - Units: meters, seconds, tons. Y is up.
 * - Angles in state and commands are radians. Fields ending in `Deg` are degrees and appear only in data.
 * - Yaw 0 faces -Z and positive yaw turns left (same as a Three.js rotation.y).
 *   Forward is (-sin(yaw), 0, -cos(yaw)).
 * - A position is the point on the ground between the feet, not the body center.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

// ---------------------------------------------------------------- ids

export type ChassisId = 'skiff' | 'trawler' | 'icebreaker';
export type WeaponId =
  | 'arcCutter'
  | 'needleArray'
  | 'rivetGun'
  | 'deckGun'
  | 'flareRack'
  | 'depthMortar';
export type PartId = 'hull' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg';
export type MountId = 'leftArm' | 'rightArm' | 'shoulder';
export type Team = 'player' | 'enemy';
export type EnemyKind = 'runner' | 'hunter' | 'breaker';

// ---------------------------------------------------------------- content (src/data)

export interface PartSpec {
  plating: number;
  frame: number;
}

export interface ChassisSpec {
  id: ChassisId;
  name: string;
  mass: number;
  /** Total height, 8 to 13 m. */
  height: number;
  /** Radius of the movement capsule. */
  radius: number;
  topSpeed: number;
  /** Reverse limit as a fraction of topSpeed. */
  reverseFraction: number;
  /** How fast held W or S moves the throttle, in full throttles per second. */
  throttleRate: number;
  acceleration: number;
  braking: number;
  legTurnDeg: number;
  /** How fast the leg turn builds up and dies away, degrees per second squared. */
  legTurnAccelDeg: number;
  torsoTwistDeg: number;
  /** Pitch speed of the guns. */
  aimPitchDeg: number;
  /** Ground covered by one step (one foot) at top speed. Slower walking takes shorter steps. */
  stepLength: number;
  payload: number;
  hull: PartSpec;
  /** Each arm. */
  arm: PartSpec;
  /** Each leg. */
  leg: PartSpec;
}

export interface BoxShape {
  center: Readonly<Vec3>;
  half: Readonly<Vec3>;
}

/**
 * Where things are on a mech. Legs, `hipHeight` and `torsoHeight` are measured from the feet and turn
 * with legYaw. The hull, arms, muzzles and eye are measured from the torso pivot (0, torsoHeight, 0)
 * and turn with legYaw + torsoYaw. Forward is -Z, right is +X.
 */
export interface ChassisLayout {
  hipHeight: number;
  hipOffset: number;
  thigh: number;
  shin: number;
  torsoHeight: number;
  boxes: Record<PartId, BoxShape>;
  muzzles: Record<MountId, Readonly<Vec3>>;
  /** Cockpit camera, and the origin of the aim ray. */
  eye: Readonly<Vec3>;
}

/** Rules shared by every chassis. */
export interface PilotSpec {
  /** Twist limit either side of the legs. */
  twistLimitDeg: number;
  pitchUpDeg: number;
  pitchDownDeg: number;
  /** Climbing slows from here, and stops at MAX_SLOPE_DEG in data/sim.ts. */
  slopeSlowDeg: number;
}

export interface HeatSpec {
  max: number;
  coolingPerSecond: number;
  warningAt: number;
  /** Share of cooling lost above `warningAt`. */
  warningCoolingLoss: number;
  /** A shutdown ends when heat falls below this. */
  restartBelow: number;
  overrideSeconds: number;
  /** Hull frame damage per second during an override. */
  overrideDamagePerSecond: number;
  flushCharges: number;
  flushHeat: number;
  flushSeconds: number;
  brineCoolingMultiplier: number;
}

export interface DamageSpec {
  /** Share of damage to a missing arm that reaches the hull. */
  armOverflowToHull: number;
  oneLegSpeedFraction: number;
  rearHullMultiplier: number;
  /** Width of the rear arc, centered straight behind the torso. */
  rearArcDeg: number;
  /** Extra plating per spare ton, as a fraction. */
  platingPerSpareTon: number;
}

export interface MissionSpec {
  waves: readonly (readonly EnemyKind[])[];
  intermissionSeconds: number;
  objectiveHealth: number;
}

interface WeaponBase {
  id: WeaponId;
  name: string;
  mount: 'arm' | 'shoulder';
  tons: number;
  heat: number;
  /** Seconds from one trigger pull to the next. Includes any beam time. */
  cycle: number;
  range: number;
  /** null means unlimited. */
  ammo: number | null;
}

export type WeaponSpec = WeaponBase &
  (
    | { kind: 'beam'; /** Total over the whole duration. */ damage: number; duration: number }
    | { kind: 'pulse'; damage: number }
    | { kind: 'stream'; damage: number; speed: number; spreadDeg: number }
    | { kind: 'slug'; damage: number; speed: number }
    | {
        kind: 'homing';
        /** Per flare. */ damage: number;
        count: number;
        lockTime: number;
        speed: number;
        turnDeg: number;
      }
    | { kind: 'arc'; damage: number; splashRadius: number; speed: number }
  );

export type FireGroup = 0 | 1 | 2;

export interface MountFit {
  weapon: WeaponId;
  group: FireGroup;
}

export interface Loadout {
  chassis: ChassisId;
  mounts: Record<MountId, MountFit | null>;
  paint: string;
}

/** A solid, yaw-rotated box in the scene. `center` is the box center. */
export interface StaticBox {
  center: Readonly<Vec3>;
  half: Readonly<Vec3>;
  yaw: number;
}

/** A square height map centered on the origin: `heights[col * (cells + 1) + row]`, columns along X, rows along Z. */
export interface TerrainSpec {
  size: number;
  cells: number;
  heights: Float32Array;
}

export interface SceneSpec {
  terrain: TerrainSpec;
  boxes: readonly StaticBox[];
}

/** Who flies a mech: the commands passed to `step`, nobody, or a slow enemy that shoots back. */
export type PilotKind = 'commands' | 'none' | 'slowGunner';

export interface UnitSpec {
  team: Team;
  loadout: Loadout;
  /** Feet position. */
  spawn: Readonly<Vec3>;
  yaw: number;
  pilot: PilotKind;
}

/** Specs are read live every step, so the tuning panel can change them while the sim runs. */
export interface SimConfig {
  seed: number;
  scene: SceneSpec;
  /** Unit 0 is the player. Mech ids are indexes into this list. */
  units: readonly UnitSpec[];
  chassis: Record<ChassisId, ChassisSpec>;
}

// ---------------------------------------------------------------- commands (into the sim)

/**
 * What a pilot asks for during one sim step. Player input, enemy AI and the autopilot all
 * produce these. Limits (turn rates, twist range, heat) are enforced by the sim, not the sender.
 */
export interface MechCommands {
  /** Axis, -1 to 1. Moves the persistent throttle. */
  throttle: number;
  /** Sets the throttle to zero. */
  stop: boolean;
  /** Axis, -1 (left) to 1 (right). Turns the legs. */
  turn: number;
  /** Change in the wanted aim during this step, radians. The torso follows at its own speed. */
  aimYaw: number;
  aimPitch: number;
  /** Turn the legs under the torso. */
  recenter: boolean;
  /** Held trigger, by fire group. */
  fire: [boolean, boolean, boolean];
  flush: boolean;
  /** Override a heat shutdown. */
  override: boolean;
}

// ---------------------------------------------------------------- state (out of the sim)

export interface PartState {
  plating: number;
  frame: number;
  maxPlating: number;
  maxFrame: number;
}

export interface WeaponState {
  id: WeaponId;
  mount: MountId;
  group: FireGroup;
  /** Seconds until it can fire again. */
  cooldown: number;
  /** null means unlimited. */
  ammo: number | null;
  /** Seconds of beam left, 0 when not firing. */
  beam: number;
  /** Where the beam currently ends. Only meaningful while `beam` > 0. */
  beamEnd: Vec3;
  /** 0 to 1 progress toward a lock on the mech's target. */
  lock: number;
}

/** What rendering interpolates between two steps. */
export interface Pose {
  position: Vec3;
  /** Facing of the legs. */
  legYaw: number;
  /** Torso angle relative to the legs. */
  torsoYaw: number;
  aimPitch: number;
  /**
   * Steps walked, never wrapped. A foot lands each time it passes a whole number. Going up: left on
   * even, right on odd. In reverse it counts down and the whole cycle plays backward, so the other foot
   * lands: right on even, left on odd. Turning on the spot also moves it.
   */
  steps: number;
}

export interface MechState {
  id: number;
  team: Team;
  chassis: ChassisId;
  pose: Pose;
  /** The pose one step earlier. */
  prevPose: Pose;
  /** Wanted torso angle relative to the legs, and wanted pitch. */
  aimTargetYaw: number;
  aimTargetPitch: number;
  /** Persistent, from -reverseFraction to 1. */
  throttle: number;
  /** Signed speed along the leg facing. */
  speed: number;
  /** Radians per second. */
  legTurnRate: number;
  /** The legs are turning to line up under the torso. */
  recentering: boolean;
  /**
   * Where the shots converge: along the aim ray from the eye, at the first thing it hits, or at the
   * target's range when aiming near the target.
   */
  aimPoint: Vec3;
  verticalSpeed: number;
  grounded: boolean;
  heat: number;
  shutdown: boolean;
  /** Seconds of override left, 0 when inactive. */
  overrideTime: number;
  flushCharges: number;
  /** Seconds of flush left, 0 when inactive. */
  flushTime: number;
  parts: Record<PartId, PartState>;
  weapons: WeaponState[];
  /** Mech id, or -1. For the player, the foe nearest the crosshair. */
  target: number;
  alive: boolean;
}

/** Projectiles are pooled. Skip entries that are not active. */
export interface ProjectileState {
  active: boolean;
  weapon: WeaponId;
  owner: number;
  /** Homing target mech id, or -1. */
  target: number;
  position: Vec3;
  prevPosition: Vec3;
  velocity: Vec3;
  age: number;
}

export interface MissionState {
  phase: 'free' | 'wave' | 'intermission' | 'won' | 'lost';
  /** 1-based, 0 before the first wave. */
  wave: number;
  /** Seconds left in the intermission. */
  timer: number;
  objectiveHealth: number;
  objectiveMaxHealth: number;
}

export interface SimState {
  tick: number;
  seed: number;
  /** Mech 0 is the player. */
  mechs: MechState[];
  projectiles: ProjectileState[];
  mission: MissionState;
}

export type ReadonlyDeep<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends object
    ? { readonly [K in keyof T]: ReadonlyDeep<T[K]> }
    : T;

/** What rendering, audio and UI are given. */
export type SimView = ReadonlyDeep<SimState>;

// ---------------------------------------------------------------- events (out of the sim)

export type SimEventKind =
  | 'footfall'
  | 'collision'
  | 'fire'
  | 'dryFire'
  | 'impact'
  | 'partDamaged'
  | 'platingBroken'
  | 'partDestroyed'
  | 'heatWarning'
  | 'shutdown'
  | 'restart'
  | 'overrideStart'
  | 'flush'
  | 'lock'
  | 'mechDestroyed'
  | 'waveStart'
  | 'waveCleared'
  | 'objectiveDamaged'
  | 'missionEnd'
  /** An enemy pilot changed state. For debugging. */
  | 'pilotState';

/**
 * One flat shape for every event, so the queue can reuse its records.
 * Fields that don't apply hold -1 or null. Records are only valid until the queue is cleared.
 */
export interface SimEvent {
  kind: SimEventKind;
  tick: number;
  /** The mech it happened to or that did it, or -1. */
  mech: number;
  /** The other mech involved, or -1. */
  other: number;
  part: PartId | null;
  weapon: WeaponId | null;
  position: Vec3;
  /** Damage, impact speed, footfall force, wave number, depending on kind. */
  value: number;
}

export interface EventReader {
  readonly length: number;
  at(index: number): Readonly<SimEvent>;
}

// ---------------------------------------------------------------- physics port

export interface MoveResult {
  /** Movement that was actually possible. */
  x: number;
  y: number;
  z: number;
  grounded: boolean;
  /** Of the ground underfoot. Straight up when not grounded. */
  normal: Vec3;
}

export interface RayHit {
  distance: number;
  point: Vec3;
  normal: Vec3;
  /** Mech id, or -1 for the world. */
  owner: number;
  part: PartId | null;
}

/**
 * The only way the sim reaches a physics engine. Implemented in src/physics.
 * Queries see the world as it was at the last `step`, so call `step` once at the end of each sim
 * step, and once after building the scene. Results are written into `out` to avoid allocating.
 */
export interface PhysicsPort {
  addBox(box: StaticBox): void;
  /**
   * Centered on the origin, (rows + 1) * (cols + 1) values. Rows run along Z and columns along X:
   * `heights[col * (rows + 1) + row]`.
   */
  addHeightfield(rows: number, cols: number, heights: Float32Array, sizeX: number, sizeZ: number): void;

  /** An upright capsule that walks. Positions are at its feet. */
  addMover(owner: number, radius: number, height: number, position: Readonly<Vec3>): void;
  /** Moves it, sliding along walls and following the ground. Slopes over MAX_SLOPE_DEG act as walls. */
  moveMover(owner: number, dx: number, dy: number, dz: number, out: MoveResult): void;
  teleportMover(owner: number, position: Readonly<Vec3>): void;
  /** Removes the mover and its hitboxes. */
  removeMover(owner: number): void;

  /** A box that rays can hit and movement ignores. One per mech part. */
  setHitbox(owner: number, part: PartId, half: Readonly<Vec3>, center: Readonly<Vec3>, yaw: number): void;
  removeHitbox(owner: number, part: PartId): void;

  /** `direction` must be unit length. Ignores hitboxes belonging to `ignoreOwner` (-1 for none). */
  castRay(
    origin: Readonly<Vec3>,
    direction: Readonly<Vec3>,
    maxDistance: number,
    ignoreOwner: number,
    out: RayHit,
  ): boolean;

  step(dt: number): void;
  dispose(): void;
}
