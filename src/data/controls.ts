/** Input and camera numbers for the player. None of this reaches the sim's rules. */

export const CONTROLS = {
  /** Aim change per pixel of mouse movement at sensitivity 1, radians. */
  mouseRadiansPerPixel: 0.0022,
} as const;

/** Distances are for a mech whose torso pivot is at `refTorsoHeight`; others scale from there. */
export const CAMERA = {
  refTorsoHeight: 5.8,
  chaseFov: 60,
  cockpitFov: 72,
  /** Chase camera, relative to a pivot at eye height: behind, and above. */
  back: 26,
  up: 6,
  /** Share of the aim pitch the camera swings around the pivot. The view itself follows all of it. */
  pitchOrbit: 0.7,
  /** Extra height per radian of downward aim, so the hull doesn't cover the aim point. */
  lookDownLift: 9,
  /** Downward tilt off the aim, degrees. Puts the mech low in the frame. */
  tiltDeg: 5,
  /** The point above the eye the camera is pulled toward when something is in the way. */
  anchorUp: 3,
  /** Kept between the camera and terrain or boxes. */
  clearance: 1.2,
  /** Footfalls shake the view this much as hard as hits and gunfire, so walking doesn't spoil the aim. */
  footfallShake: 0.3,
  /** Seconds to ease in when terrain comes between the camera and the mech. */
  terrainSeconds: 0.12,
  /** Seconds to ease back out after being pulled in. */
  releaseSeconds: 0.35,
  /** Magnification while the zoom key is held, and the seconds to ease in and out of it. */
  zoom: 3,
  zoomSeconds: 0.06,
} as const;
