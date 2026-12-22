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
  /** Circling, it turns in or out by up to this much to keep its distance. */
  orbitCorrectDeg: 65,
  /** Walking to a spot: slows down this near, and is there within the second distance. */
  slowWithin: 14,
  arrive: 2.5,
  /** Backs up to a spot that is nearer than this and more than this far behind it. */
  backUpWithin: 45,
  backUpDeg: 115,
} as const;

export const GUN_HABITS = {
  /** Turns to the next weapon this long before it's ready. */
  readySeconds: 0.35,
  /** Mortars are for targets slower than this, m/s. Anything faster has walked out from under the shell. */
  lobBelowSpeed: 6,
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
}

/** What nerve changes for every enemy pilot. The nerve levels are in NERVE. */
export const STANCES: Record<'rush' | 'fight' | 'cautious' | 'retreat', Stance> = {
  rush: { holdFireHeat: 88, resumeHeat: 60, flushHeat: 85, aimToleranceDeg: 1.1 },
  fight: { holdFireHeat: 65, resumeHeat: 40, flushHeat: 85, aimToleranceDeg: 0.8 },
  cautious: { holdFireHeat: 45, resumeHeat: 20, flushHeat: 80, aimToleranceDeg: 0.6 },
  retreat: { holdFireHeat: 30, resumeHeat: 10, flushHeat: 75, aimToleranceDeg: 0.6 },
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
  /** How far past the corner it steps to shoot. */
  peekGap: 3,
  /** Doesn't walk farther than this to hide. */
  search: 130,
  /** Stays this close to the middle of the map. The rim starts at 360. */
  arena: 335,
} as const;

/** `openFire` and the distances are the spec's. */
export const RUNNER = {
  openFire: 250,
  radius: 105,
  width: 45,
  rushRadius: 75,
  cautiousRadius: 140,
  pace: 0.8,
  /** Picks its way round again after this long, give or take a third. */
  rethinkSeconds: 5,
  /** In front of its target it goes for the back by the shorter way. Farther round than this, it keeps on. */
  frontDeg: 100,
} as const;

export const HUNTER = {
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
    /** The pack circles between these distances, and takes this long to come in and pull out again. */
    radius: 90,
    swing: 30,
    swingSeconds: 11,
    width: 40,
    /** Angle between one and the next around the target. */
    spacingDeg: 17,
    pace: 0.7,
    /** Speeds up or slows down by this much per radian it is out of place. */
    catchUp: 0.9,
    minPace: 0.4,
  },
  crawler: {
    /** Moves on after this many shots, for this long. */
    shotsPerStop: 2,
    moveSeconds: 4,
    /** Changes its mind only if the other target is this much nearer. */
    switchMargin: 40,
  },
} as const;
