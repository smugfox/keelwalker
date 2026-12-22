/** How enemy pilots, small enemies and the autopilot drive and shoot. Aim and reaction are in DIFFICULTY. */

/** Walking, for everyone but the test range's slow gunner. */
export const STEERING = {
  /** Full turn input above this heading error, proportional below. */
  steerDeg: 20,
  /** Throttle share kept while the legs still point the wrong way. */
  turningThrottle: 0.25,
  /** Looks this far ahead for things it can't walk over. */
  lookAhead: 32,
  /** Then tries this much to either side, this many times. */
  tryDeg: 25,
  tries: 6,
  /** Keeps going round for this many more looks after the way is clear, or it would turn straight back into the corner. */
  detourLooks: 2,
  /** Circling, it turns in by up to this much when too far out. */
  orbitInDeg: 65,
  /** And out by this much when too near. A mech that turns farther away can't twist its guns back onto the target. */
  orbitOutDeg: 15,
  /** Walking to a spot: slows down this near, to this share of its pace, and is there within `arrive`. */
  slowWithin: 14,
  slowest: 0.25,
  arrive: 2.5,
  /** Goes round other mechs from this far, plus the size of both. */
  mechAhead: 22,
  /** With the throttle open and no way on for this long, it tries the other way round, this far off its heading. */
  stuckSeconds: 1,
  stuckSpeed: 0.5,
  stuckTurnDeg: 100,
  /** Keeps to that for this many looks. */
  stuckLooks: 4,
  /** Backs up to a spot that is nearer than this and more than this far behind it. */
  backUpWithin: 45,
  backUpDeg: 115,
} as const;

export const GUN_HABITS = {
  /** Turns to the next weapon this long before it's ready. */
  readySeconds: 0.35,
  /** Mortars are for targets slower than this, m/s. Anything faster has walked out from under the shell. */
  lobBelowSpeed: 6,
  /**
   * Enemies keep their flares this long after a salvo. Flares always find their way, and too many of them feel
   * like being hit every time.
   */
  flareSeconds: 40,
  /** A mech that has just come in holds its fire for up to this long. */
  settleSeconds: 10,
  settleShare: 0.5,
  /** And its flares for at least this share of `flareSeconds`. */
  firstFlareShare: 0.25,
  /** Whatever a pilot rethinks every so often comes up to this share earlier or later. */
  rethinkJitter: 1 / 3,
  /** Each look comes up to this share earlier or later than the reaction time, at random. */
  reactionJitter: 0.25,
} as const;

interface Stance {
  /** Stops shooting at the first heat and starts again at the second. */
  holdFireHeat: number;
  resumeHeat: number;
  /** Uses a coolant charge above this. */
  flushHeat: number;
  /** Shoots when the guns are this close to where it wants them. */
  aimToleranceDeg: number;
  /** Rests between bursts for this share of its usual time. */
  restShare: number;
}

/** What nerve changes for every enemy pilot. The nerve levels are in NERVE. */
export const STANCES: Record<'rush' | 'fight' | 'cautious' | 'retreat', Stance> = {
  rush: { holdFireHeat: 88, resumeHeat: 60, flushHeat: 85, aimToleranceDeg: 1.1, restShare: 0.65 },
  fight: { holdFireHeat: 65, resumeHeat: 40, flushHeat: 85, aimToleranceDeg: 0.8, restShare: 1 },
  cautious: { holdFireHeat: 45, resumeHeat: 20, flushHeat: 80, aimToleranceDeg: 0.6, restShare: 1.7 },
  retreat: { holdFireHeat: 30, resumeHeat: 10, flushHeat: 75, aimToleranceDeg: 0.6, restShare: 2 },
};

export const RETREAT = {
  /** Comes back once its nerve is this far over the level where it left, and its heat under this. */
  nerveMargin: 0.6,
  heatBelow: 25,
  /** Hides at least this far from its target if there is cover, or just runs. */
  minRange: 200,
  pace: 1,
} as const;

export const COVER = {
  /** Left between a mech and the wall it hides behind. */
  gap: 2,
  /** Gives a box up when it has wanted to shoot from there for this long and never saw its target. */
  blindSeconds: 4,
  /** Then it comes closer in the open, and looks for cover again after this. */
  openSeconds: 12,
  /** How far past the corner it steps to shoot. */
  peekGap: 3,
  /** The top of the box has to be this far above the middle of the hull. */
  overHull: 0.6,
  /** Doesn't walk farther than this to hide. */
  search: 130,
  /** Stays this close to the middle of the map. The rim starts at 360. */
  arena: 335,
} as const;

/** `openFire` and the distances are the spec's. */
export const RUNNER = {
  /** Shoots for the first time, then rests for the second. The same for all of them. */
  burstSeconds: 0.7,
  restSeconds: 4.6,
  openFire: 250,
  radius: 125,
  width: 35,
  /** Runs until it's within this many widths of its circle. */
  farWidths: 2,
  rushRadius: 80,
  cautiousRadius: 140,
  pace: 0.8,
  /** Picks its way round again after this long, give or take a third. */
  rethinkSeconds: 5,
  /** In front of its target it goes for the back by the shorter way. Farther round than this, it keeps on. */
  frontDeg: 100,
} as const;

export const HUNTER = {
  burstSeconds: 2,
  restSeconds: 8,
  openFire: 500,
  bandNear: 200,
  bandFar: 350,
  radius: 275,
  width: 75,
  rushRadius: 205,
  pace: 0.55,
  rushPace: 0.8,
  /** Leaves cover this long before a gun is ready. */
  peekSeconds: 1.8,
} as const;

export const BREAKER = {
  burstSeconds: 2,
  restSeconds: 4.5,
  /** Against the pumphouse, which can't step aside. */
  siege: { burstSeconds: 2.5, restSeconds: 11 },
  openFire: 400,
  /** It shoots at the pumphouse only from this near. */
  objectiveOpenFire: 240,
  /** Circles the pumphouse here once it has arrived. */
  radius: 170,
  width: 60,
  walkPace: 0.85,
  circlePace: 0.35,
  /** Stays on whoever hit it for this long after the last hit. */
  grudgeSeconds: 8,
} as const;

/** Both small enemies. Distances and speeds are in DRONES. */
export const DRONE_PILOTS = {
  /** Shoots when the gun is this close to where it wants it. */
  aimToleranceDeg: 1.5,
  /** Checks for walls from this high up. */
  eyeHeight: 2.5,
  skimmer: {
    /** Its gun turns all the way round, so it can turn away as it likes. */
    orbitOutDeg: 60,
    /** The pack circles between these distances, and takes this long to come in and pull out again. */
    radius: 90,
    swing: 30,
    swingSeconds: 11,
    width: 40,
    /** Angle between one and the next around the target. */
    spacingDeg: 17,
    pace: 0.7,
    burstSeconds: 1.5,
    restSeconds: 2.5,
    /** Speeds up or slows down by this much per radian it is out of place. */
    catchUp: 0.9,
    minPace: 0.4,
  },
  crawler: {
    /** Moves on after this many shots, for this long. */
    shotsPerStop: 2,
    moveSeconds: 4,
    /** Backs away from a target nearer than this instead of stopping. */
    tooNear: 75,
    /** Its gun is slow enough by itself. */
    burstSeconds: 1,
    restSeconds: 0,
    /** Changes its mind only if the other target is this much nearer. */
    switchMargin: 40,
  },
} as const;

/** Plays the mission for the player: a decent pilot, not a great one. */
export const AUTOPILOT = {
  /** Its own aim and reaction, whatever the difficulty of the enemies. */
  skill: { aimErrorDeg: 0.8, reactionSeconds: 0.4 },
  aimToleranceDeg: 0.6,
  openFire: 450,
  holdFireHeat: 76,
  resumeHeat: 52,
  flushHeat: 78,
  /** Walks sideways around its target at this distance. */
  radius: 190,
  width: 70,
  pace: 0.75,
  /** Turns round now and then, after this long give or take a third. */
  turnSeconds: 5,
  /** Comes back when it's this far from the pumphouse, until it's this near again. */
  leash: 150,
  home: 80,
  /** Where it waits for a wave: in front of the pumphouse. */
  post: { x: 22, z: -30 },
  /** Goes after a target it hasn't seen for this long, however far off. */
  huntSeconds: 6,
  /** A target it hasn't seen for this long isn't worth sticking to. */
  lostSeconds: 2,
  /** Looks for a better target this often. */
  rethinkSeconds: 1.5,
  /** A new target has to be this much nearer. One that threatens the pumphouse counts as this much nearer. */
  switchMargin: 50,
  threatBonus: 150,
  threatRange: 260,
  /** Goes to the pad when the hull's plating is under the first share, and leaves it over the second. */
  repairBelow: 0.45,
  repairedAt: 0.85,
  /** Between waves it goes there for any plating or ammo under this share. */
  tidyBelow: 0.95,
} as const;
