/** Tuning for the walk, shots and enemy pilots that isn't in the spec's tables. */

export const GAIT = {
  /** Step length near standstill, as a share of the chassis stepLength. Full length at top speed. */
  shortStep: 0.45,
  /** Leg turn covered by one step when turning on the spot. */
  turnDegPerStep: 26,
  /** Turning adds steps of its own below this speed (m/s), fading out as the walk takes over. */
  turnBlendSpeed: 4,
  /** Slower than this counts as standing, and the raised foot comes down. */
  restSpeed: 0.05,
  /** Moving less than this in a step, meters, is standing too, whatever the throttle says. */
  stuckTravel: 1e-4,
  /** How the last foot comes down, in steps per second squared and steps per second. */
  settleAcceleration: 5,
  settleRate: 2.5,
  /** Footfall force when standing, as a share of the force at top speed. */
  restForce: 0.35,
  /** Mass (t) whose footfall at top speed has force 1. */
  forceMass: 85,
} as const;

/** Share of speed left when climbing right at MAX_SLOPE_DEG. Above zero, so a mech can still creep over. */
export const CLIMB_CREEP = 0.04;

export const SHOTS = {
  /** Where the guns converge when the aim ray hits nothing. */
  aimDistance: 800,
  /** The player's target is the foe nearest the crosshair, within this angle. */
  targetPickDeg: 12,
  /** It stays the target until it's this far off the crosshair, or another one is picked. */
  targetKeepDeg: 40,
  /** The guns converge at the target's range while the crosshair is this close to it. Covers leading. */
  convergeDeg: 20,
  /** If the aim point is less than this far ahead of the muzzle, the shot goes straight along the aim. */
  minConverge: 3,
  /** A muzzle inside something is pulled back until it's this far clear, meters. */
  muzzleClearance: 0.15,
  /** Projectiles in flight at once. When full, the oldest is replaced. */
  poolSize: 128,
} as const;

/** Homing weapons. How long a lock takes is the weapon's. */
export const LOCK = {
  /** The target must be this close to the aim for the lock to build. */
  coneDeg: 9,
  /** A full lock holds, and is gone this long after the target slips out of sight, range or the cone. */
  fadeSeconds: 0.8,
  /**
   * While a lock builds, another foe takes over as the player's target only if it's this much nearer the
   * crosshair. Otherwise every drone that crosses it would start the lock again.
   */
  holdDeg: 3,
  /** Between the flares of one salvo. */
  staggerSeconds: 0.09,
  /** Locked flares leave this far off the aim, each to another side, and curve back in. */
  fanDeg: 4,
} as const;

/** How the mortar throws. */
export const LOB = {
  /**
   * A shell leaves at least this steeply and only as fast as it needs to, up to the weapon's speed. At full
   * speed, a low shot within 300 m is too flat to clear any cover, and a high one takes 15 s to come down.
   */
  elevationDeg: 30,
  /** With only air at the aim point, the shell is meant for the ground below it, looked for this far down. */
  groundSearch: 250,
  /** A shell that never comes down, say off the edge of the map, is dropped after this many seconds. */
  maxAge: 30,
} as const;

/** The pumphouse's hitbox stands this far proud of its walls, so that shots find it before the solid box. */
export const OBJECTIVE_SKIN = 0.05;

/** Nobody comes in with anybody this near, meters. */
export const SPAWN_CLEAR = 12;

export const SLOW_GUNNER = {
  /** Time between looks at the target, and how long it must see it before shooting. */
  reactionSeconds: 0.6,
  /** Each look comes up to this share earlier or later than reactionSeconds, at random. */
  reactionJitter: 0.25,
  /** Largest aim error, re-rolled at each look. Small errors are more likely than large ones. */
  aimErrorDeg: 1.9,
  /** Shoots when the guns are this close to where it wants them. */
  aimToleranceDeg: 0.8,
  /** Distance band it likes. It comes this far back inside before it stops correcting. */
  bandNear: 200,
  bandFar: 350,
  bandMargin: 15,
  /** Holds its fire beyond this, even if the gun reaches farther. */
  openFire: 500,
  throttle: 0.4,
  /** Angle between its legs and the target while walking sideways in the band. */
  strafeDeg: 75,
  /** Full turn input above this heading error, proportional below. */
  steerDeg: 20,
  /** Throttle share kept while the legs still point the wrong way. */
  turningThrottle: 0.25,
  /** Looks this far ahead for walls, and walks along them for this long before trying again. */
  lookAhead: 20,
  avoidSeconds: 2.5,
  /** Stops shooting at the first heat and starts again at the second. */
  holdFireHeat: 65,
  resumeHeat: 40,
  /** Uses a coolant charge above this. */
  flushHeat: 85,
} as const;
