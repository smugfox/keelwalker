/** How the walk, the camera and the mouse feel. The sim's rules never read these. */
export interface FeelSpec {
  /** How far the body dips on each step at top speed, as a share of hip height. */
  bodyBob: number;
  /** Sideways shift over the planted foot, as a share of hip spacing. */
  bodySway: number;
  /** Foot height mid-swing at top speed, as a share of hip height. */
  footLift: number;
  /** Radians of lean per m/s² of speed change. */
  accelLean: number;
  /** Share of a foot's cycle spent on the ground. Over 0.5 means both feet are sometimes down. */
  duty: number;
  /** Stiffness of the body's vertical spring, radians per second. Lower is heavier and slower. */
  suspension: number;
  /** Camera kick on a full-force footfall at close range, in degrees. 0 turns shake off. */
  cameraShake: number;
  /** Seconds the chase camera's position trails behind. Its direction always matches the aim exactly. */
  cameraLag: number;
  /** Multiplies CONTROLS.mouseRadiansPerPixel. */
  mouseSensitivity: number;
}

export const FEEL: FeelSpec = {
  bodyBob: 0.075,
  bodySway: 0.22,
  footLift: 0.24,
  accelLean: 0.014,
  duty: 0.56,
  suspension: 13,
  cameraShake: 0.1,
  cameraLag: 0.16,
  mouseSensitivity: 1,
};

/** Finer points of the walk. These have no sliders. */
export const WALK = {
  /** Fastest a swinging foot may move, m/s: standing, and added per m/s of travel. */
  footSpeed: 8,
  footSpeedPerSpeed: 5,
  /** How far the toe drops as a foot peels off, radians. */
  toePeel: 0.45,
  /** The body is lowest this share of a step after a landing. */
  dipDelay: 0.16,
  /** Side to side roll, radians. */
  roll: 0.035,
  /** With a lost leg, the dip and the roll over it are this much bigger. */
  limpDip: 2.4,
  limpRoll: 2.5,
} as const;

/** The spring the camera's shake hangs on. */
export const SHAKE = {
  /** Radians per second. */
  stiffness: 17,
  damping: 0.45,
  /** No pile of hits swings the view further than this. */
  limitDeg: 2,
  /** Distance at which another mech's footfall shakes half as much, meters. */
  halfDistance: 25,
} as const;

/** Where the haze starts and where it hides everything, meters. The longest gun reaches 650. */
export const HAZE = { near: 350, far: 1100 } as const;
