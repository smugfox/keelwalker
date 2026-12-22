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
  cameraShake: 0.5,
  cameraLag: 0.16,
  mouseSensitivity: 1,
};
