import { NERVE } from '../data/enemies';
import { HEAT } from '../data/rules';
import { WEAPONS } from '../data/weapons';
import type {
  ChassisSpec,
  Loadout,
  MechState,
  MountId,
  PartId,
  PartSpec,
  PartState,
  Pose,
  UnitSpec,
  Vec3,
  WeaponState,
} from '../types';
import { checkLoadout } from './loadout';
import { copyVec, vec } from './math';

export const PARTS: readonly PartId[] = ['hull', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
const MOUNTS: readonly MountId[] = ['leftArm', 'rightArm', 'shoulder'];

/** The part that carries a mount. The shoulder belongs to the hull. */
export const mountPart = (mount: MountId): PartId => (mount === 'shoulder' ? 'hull' : mount);

const createPose = (p: Readonly<Vec3>, yaw: number): Pose => ({
  position: { x: p.x, y: p.y, z: p.z },
  legYaw: yaw,
  torsoYaw: 0,
  aimPitch: 0,
  steps: 0,
});

export const copyPose = (from: Pose, to: Pose): void => {
  copyVec(from.position, to.position);
  to.legYaw = from.legYaw;
  to.torsoYaw = from.torsoYaw;
  to.aimPitch = from.aimPitch;
  to.steps = from.steps;
};

const createPart = (s: PartSpec, platingFactor: number): PartState => ({
  plating: s.plating * platingFactor,
  frame: s.frame,
  maxPlating: s.plating * platingFactor,
  maxFrame: s.frame,
});

const createWeapons = (loadout: Loadout): WeaponState[] => {
  const weapons: WeaponState[] = [];
  for (const mount of MOUNTS) {
    const fit = loadout.mounts[mount];
    if (!fit) continue;
    weapons.push({
      id: fit.weapon,
      mount,
      group: fit.group,
      cooldown: 0,
      ammo: WEAPONS[fit.weapon].ammo,
      beam: 0,
      beamEnd: vec(),
      lock: 0,
      locked: false,
    });
  }
  return weapons;
};

export const createMech = (id: number, unit: UnitSpec, spec: ChassisSpec): MechState => {
  const weapons = createWeapons(unit.loadout);
  // The same sum the mech lab shows.
  const plating = 1 + checkLoadout(unit.loadout, spec).bonusPlating;
  return {
    id,
    team: unit.team,
    chassis: spec.id,
    loadout: unit.loadout,
    pilot: unit.pilot,
    nerve: NERVE.start,
    inBrine: false,
    repairing: false,
    pose: createPose(unit.spawn, unit.yaw),
    prevPose: createPose(unit.spawn, unit.yaw),
    aimTargetYaw: 0,
    aimTargetPitch: 0,
    throttle: 0,
    speed: 0,
    legTurnRate: 0,
    recentering: false,
    aimPoint: vec(),
    verticalSpeed: 0,
    grounded: false,
    heat: 0,
    shutdown: false,
    overrideTime: 0,
    flushCharges: HEAT.flushCharges,
    flushTime: 0,
    parts: {
      hull: createPart(spec.hull, plating),
      leftArm: createPart(spec.arm, plating),
      rightArm: createPart(spec.arm, plating),
      leftLeg: createPart(spec.leg, plating),
      rightLeg: createPart(spec.leg, plating),
    },
    weapons,
    target: -1,
    alive: true,
  };
};

export interface Salvo {
  left: number;
  /** Seconds until the next flare. */
  timer: number;
  /** Unit id the flares home on, or -1. */
  target: number;
  /** The shot id of the next flare. */
  shot: number;
}

/** Per-mech memory that isn't part of the public state. */
export interface MechMemory {
  /** Buttons as they were last step, to react to presses only. */
  flushHeld: boolean;
  overrideHeld: boolean;
  recenterHeld: boolean;
  /** By weapon index: this trigger press already clicked on an empty magazine. */
  dryFired: boolean[];
  /** By weapon index: the shot id of its last pull. A beam keeps it for the whole burn. */
  shots: number[];
  /** By weapon index: what is still to come of a salvo. */
  salvos: Salvo[];
  /** By weapon index: rounds the repair pad has started to load, below 1. */
  loading: number[];
  /** The target the locks were built on. */
  lockTarget: number;
  /** The aim ray ended on something, not in the air. */
  aimSolid: boolean;
  /** Of the ground underfoot after the last move. */
  groundNormal: Vec3;
  /** How fast the raised foot is coming down after a stop, steps per second. */
  settleRate: number;
  /** The mover and hitboxes are still in the physics world. */
  solid: boolean;
}

export const createMemory = (weapons: number): MechMemory => ({
  flushHeld: false,
  overrideHeld: false,
  recenterHeld: false,
  dryFired: Array.from({ length: weapons }, () => false),
  shots: Array.from({ length: weapons }, () => -1),
  salvos: Array.from({ length: weapons }, () => ({ left: 0, timer: 0, target: -1, shot: -1 })),
  loading: Array.from({ length: weapons }, () => 0),
  lockTarget: -1,
  aimSolid: false,
  groundNormal: { x: 0, y: 1, z: 0 },
  settleRate: 0,
  solid: true,
});
