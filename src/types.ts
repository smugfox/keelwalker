/**
 * Shared contracts. Owned by the lead.
 *
 * Conventions
 * - Units: meters, seconds, tons. Y is up.
 * - Angles in state and commands are radians. Fields ending in `Deg` are degrees and appear only in data.
 * - Yaw 0 faces -Z and positive yaw turns left (same as a Three.js rotation.y).
 *   Forward is (-sin(yaw), 0, -cos(yaw)).
 * - A position is the point on the ground between the feet, not the body center.
 * - Unit ids: a mech's id is its index in `state.mechs`. A drone's is DRONE_ID plus its index in
 *   `state.drones`. The objective is OBJECTIVE_ID. Owners, targets and the `mech` and `other` of events
 *   are unit ids, and -1 is the world or nobody. Drones and the objective have one hitbox, part 'hull'.
 */

export const DRONE_ID = 100;
export const OBJECTIVE_ID = 200;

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
/** The small enemies. */
export type DroneKind = 'skimmer' | 'crawler';
export type DroneGunId = 'lightRivetGun' | 'lightDeckGun';
/** Paints the player can pick in the mech lab. Grey is kept for the enemy. */
export type PlayerPaintId = 'olive' | 'sand' | 'primer' | 'soot';
/** Every paint: the player's, the enemy's, and the grey of the test range. */
export type PaintId = PlayerPaintId | 'enemy' | 'grey';
/** Anything a shot can come from. */
export type GunId = WeaponId | DroneGunId;
export type Difficulty = 'easy' | 'normal' | 'hard';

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

export interface DifficultySpec {
  /** Largest aim error of enemy pilots and drones. */
  aimErrorDeg: number;
  reactionSeconds: number;
}

/** How enemy pilots' nerve moves, and where their behavior changes. */
export interface NerveSpec {
  start: number;
  max: number;
  /** Points per second back toward `start`. */
  returnPerSecond: number;
  platingLost: number;
  shutdown: number;
  allyDestroyed: number;
  armLost: number;
  secondArmLost: number;
  legLost: number;
  landedHit: number;
  /** Hits on the player closer together than this count once, so a stream of rivets isn't worth a fortune. */
  landedHitGap: number;
  /** At or above: rushes. */
  rushAt: number;
  /** Below: backs into cover. */
  cautiousBelow: number;
  /** Below: retreats to cool down. */
  retreatBelow: number;
}

/** A small enemy: one health pool, no heat, no limbs, no nerve. */
export interface DroneSpec {
  kind: DroneKind;
  name: string;
  speed: number;
  acceleration: number;
  turnDeg: number;
  /** How fast the gun swings. */
  aimDeg: number;
  health: number;
  gun: DroneGunId;
  /** Distance band it fights in, and how near it must be to open fire. */
  bandNear: number;
  bandFar: number;
  openFire: number;
  /** It only shoots while standing still. */
  stopsToFire: boolean;
  /** Of the movement capsule. */
  radius: number;
  height: number;
  /** The one hitbox, measured from the ground under it and turning with `yaw`. */
  box: BoxShape;
  /** Where shots start, measured the same way but turning with `aimYaw`. */
  muzzle: Readonly<Vec3>;
}

export interface DroneGunSpec {
  id: DroneGunId;
  name: string;
  kind: 'stream' | 'slug';
  damage: number;
  cycle: number;
  range: number;
  speed: number;
  /** 0 for a slug. */
  spreadDeg: number;
}

export interface WaveSpec {
  mechs: readonly EnemyKind[];
  drones: readonly DroneKind[];
}

export interface MissionSpec {
  waves: readonly WaveSpec[];
  /** Between waves. */
  intermissionSeconds: number;
  /** From the start of the mission to the first wave. */
  openingSeconds: number;
  objective: { health: number; box: StaticBox };
  /** Repairs plating and reloads ammo for a player standing on it. Not frames, and not lost arms. */
  pad: {
    x: number;
    z: number;
    radius: number;
    /** Plating points per second for each part whose frame is left. */
    platingPerSecond: number;
    /** Share of a full magazine per second, for each weapon that works. */
    ammoSharePerSecond: number;
  };
  /** Where enemies come in. Used in turn, spread out so that nobody spawns inside anybody. */
  spawns: readonly { readonly x: number; readonly z: number }[];
  loadouts: Record<EnemyKind, Loadout>;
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
  paint: PaintId;
}

// ---------------------------------------------------------------- mech lab

/** Why a loadout can't launch. A loadout can hold any of these while it's being edited in the lab. */
export type LoadoutProblem =
  | { kind: 'overPayload'; tons: number }
  | { kind: 'wrongMount'; mount: MountId; weapon: WeaponId }
  | { kind: 'noWeapons' };

export interface LoadoutCheck {
  /** Tons of the fitted weapons. */
  weaponTons: number;
  /** Chassis payload minus weapon tons. Negative when over. */
  spareTons: number;
  /** Extra plating from spare payload, as a fraction: max(0, spare) times 2.5%. */
  bonusPlating: number;
  /** Empty when the loadout can launch. */
  problems: readonly LoadoutProblem[];
}

/**
 * Every fire group held from heat 0, no coolant, no brine, on the real heat and weapon rules.
 * Depends on the weapons only, not the chassis.
 */
export interface SustainedFire {
  /** Seconds to the first shutdown, or null if there is none within the test. */
  secondsToShutdown: number | null;
  peakHeat: number;
  /** Heat every `SUSTAINED_FIRE.sampleSeconds` over the first `SUSTAINED_FIRE.traceSeconds`, starting at 0 s. */
  heatTrace: readonly number[];
  /** The first weapon to run out of ammo, and when, or null. */
  firstDry: { weapon: WeaponId; seconds: number } | null;
}

/** What the results screen shows, counted from sim events for unit 0. */
export interface MissionTally {
  seconds: number;
  wavesCleared: number;
  won: boolean;
  objectiveHealth: number;
  objectiveMax: number;
  /** One row per fitted player weapon, in mount order. A flare rack salvo counts each flare. */
  weapons: readonly { mount: MountId; weapon: WeaponId; fired: number; hit: number; damage: number }[];
  /** Destroyed and sent, per enemy kind, mechs then drones. */
  enemies: readonly { kind: EnemyKind | DroneKind; destroyed: number; sent: number }[];
  shutdowns: number;
  overrides: number;
  coolantUsed: number;
  coolantMax: number;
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

/** A round pool of brine. Its surface is flat at height `level`. A mech whose feet are inside cools faster. */
export interface BrinePool {
  x: number;
  z: number;
  radius: number;
  level: number;
}

export interface SceneSpec {
  terrain: TerrainSpec;
  boxes: readonly StaticBox[];
  pools: readonly BrinePool[];
}

/**
 * Who flies a mech: the commands passed to `step`, nobody, the slow enemy of the test range, one of the
 * mission's three, or the autopilot that plays the mission for the player.
 */
export type PilotKind = 'commands' | 'none' | 'slowGunner' | EnemyKind | 'autopilot';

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
  /** The mechs there from the start. Unit 0 is the player. Waves add theirs after these. */
  units: readonly UnitSpec[];
  chassis: Record<ChassisId, ChassisSpec>;
  /** null for the test range: no waves, no objective, and `mission.phase` stays 'free'. */
  mission: MissionSpec | null;
  difficulty: Difficulty;
  /** False holds every enemy and the mission clock still. Read live. */
  enemiesActive: boolean;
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
  /** 0 to 1 progress toward a lock on the mech's target. Fades while the target can't be seen. */
  lock: number;
  /** The lock was completed, and holds until `lock` has faded to 0. */
  locked: boolean;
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
  loadout: Loadout;
  pilot: PilotKind;
  /** 0 to 10, for the mission's enemy mechs. Others stay at the starting value. */
  nerve: number;
  /** Standing in brine. */
  inBrine: boolean;
  /** Standing on the repair pad while it has something to do. */
  repairing: boolean;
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
  /** Unit id of a mech or drone, or -1. For the player, the foe nearest the crosshair. */
  target: number;
  alive: boolean;
}

/** Added when a wave starts and never removed, so an id stays valid. Dead ones have `alive` false. */
export interface DroneState {
  id: number;
  kind: DroneKind;
  alive: boolean;
  position: Vec3;
  prevPosition: Vec3;
  yaw: number;
  prevYaw: number;
  /** World angles of the gun. */
  aimYaw: number;
  aimPitch: number;
  speed: number;
  health: number;
  maxHealth: number;
  /** Seconds until it can fire again. */
  cooldown: number;
  /** Unit id it is after, or -1. */
  target: number;
}

/** Projectiles are pooled. Skip entries that are not active. */
export interface ProjectileState {
  active: boolean;
  weapon: GunId;
  owner: number;
  /** Homing target unit id, or -1. */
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
  /** Seconds left in the intermission, which also runs before the first wave. */
  timer: number;
  objectiveHealth: number;
  objectiveMaxHealth: number;
}

export interface SimState {
  tick: number;
  seed: number;
  /** Mech 0 is the player. */
  mechs: MechState[];
  drones: DroneState[];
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
  /** `mech` is the drone's unit id. */
  | 'droneDamaged'
  | 'droneDestroyed'
  /** A mech or drone has joined the fight. */
  | 'spawn'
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
  /** Unit id it happened to or that did it, or -1. */
  mech: number;
  /** The other unit involved, or -1. */
  other: number;
  /** For 'fire', the part that carries the gun. The shoulder mount is on the hull. */
  part: PartId | null;
  weapon: GunId | null;
  position: Vec3;
  /** Damage, impact speed, footfall force, wave number, or 1 for won and 0 for lost, depending on kind. */
  value: number;
  /**
   * For what a mech's weapon did ('fire', 'dryFire', 'impact', and the damage, broken, destroyed events it
   * caused): the shooter's mount. null otherwise.
   */
  mount: MountId | null;
  /**
   * Which shot of a mech's weapon it was, or -1. The sim numbers shots from 0 in the order they leave. A beam
   * is one shot for its whole burn, and each flare of a salvo is its own: for 'fire' this is the first of them,
   * and `value` is how many shots the pull sent.
   */
  shot: number;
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
  /** Unit id, or -1 for the world. */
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
