import { type PerspectiveCamera, Vector3 } from 'three';
import { CAMERA } from '../data/controls';
import type { FeelSpec } from '../data/feel';
import { terrainHeight } from '../data/terrain';
import type { ChassisLayout, ReadonlyDeep, SceneSpec, StaticBox, Vec3 } from '../types';
import { Follow } from './follow';
import type { GreyMech } from './mechs/greyMech';
import { Shake } from './shake';

export type CameraMode = 'chase' | 'cockpit';

const DEG = Math.PI / 180;

/** Where the chase camera wants to be, for a mech whose feet are at `feet`. */
export const chaseSpot = (
  layout: ChassisLayout,
  feet: Readonly<Vec3>,
  yaw: number,
  pitch: number,
  out: Vec3,
): void => {
  const scale = layout.torsoHeight / CAMERA.refTorsoHeight;
  const orbit = pitch * CAMERA.pitchOrbit;
  const up = (CAMERA.up + Math.max(0, -pitch) * CAMERA.lookDownLift) * scale;
  const back = CAMERA.back * scale;
  const y = up * Math.cos(orbit) - back * Math.sin(orbit);
  const behind = up * Math.sin(orbit) + back * Math.cos(orbit);
  out.x = feet.x + behind * Math.sin(yaw);
  out.y = feet.y + layout.torsoHeight + layout.eye.y + y;
  out.z = feet.z + behind * Math.cos(yaw);
};

/** Share of the way from `from` to `to` at which a box, grown by `margin`, is entered. 1 if it isn't. */
const boxEntry = (box: StaticBox, from: Readonly<Vec3>, to: Readonly<Vec3>, margin: number): number => {
  const sin = Math.sin(box.yaw);
  const cos = Math.cos(box.yaw);
  const fx = from.x - box.center.x;
  const fz = from.z - box.center.z;
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  let near = 0;
  let far = 1;
  for (let axis = 0; axis < 3; axis++) {
    const start = axis === 0 ? fx * cos - fz * sin : axis === 1 ? from.y - box.center.y : fx * sin + fz * cos;
    const run = axis === 0 ? dx * cos - dz * sin : axis === 1 ? to.y - from.y : dx * sin + dz * cos;
    const half = (axis === 0 ? box.half.x : axis === 1 ? box.half.y : box.half.z) + margin;
    if (Math.abs(run) < 1e-9) {
      if (Math.abs(start) > half) return 1;
      continue;
    }
    const a = (-half - start) / run;
    const b = (half - start) / run;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near > far) return 1;
  }
  return near;
};

const SAMPLES = 16;

/** Share of the way from `from` to `to` that is clear of boxes. */
const boxShare = (scene: SceneSpec, from: Readonly<Vec3>, to: Readonly<Vec3>): number => {
  let share = 1;
  for (let i = 0; i < scene.boxes.length; i++) {
    const box = scene.boxes[i];
    if (box) share = Math.min(share, boxEntry(box, from, to, CAMERA.clearance));
  }
  return share;
};

const buried = (scene: SceneSpec, from: Readonly<Vec3>, to: Readonly<Vec3>, t: number): boolean =>
  from.y + (to.y - from.y) * t <
  terrainHeight(scene.terrain, from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t) + CAMERA.clearance;

/** Share of the way from `from` to `to` that is clear of terrain. */
const groundShare = (scene: SceneSpec, from: Readonly<Vec3>, to: Readonly<Vec3>): number => {
  for (let i = 1; i <= SAMPLES; i++) {
    if (!buried(scene, from, to, i / SAMPLES)) continue;
    // Narrowed down, or the camera would move in steps of a sixteenth.
    let clear = (i - 1) / SAMPLES;
    let blocked = i / SAMPLES;
    for (let k = 0; k < 6; k++) {
      const middle = (clear + blocked) / 2;
      if (buried(scene, from, to, middle)) blocked = middle;
      else clear = middle;
    }
    return clear;
  }
  return 1;
};

export const clearShare = (scene: SceneSpec, from: Readonly<Vec3>, to: Readonly<Vec3>): number =>
  Math.min(boxShare(scene, from, to), groundShare(scene, from, to));

/** The player's two views, and the shake on both. */
export class CameraRig {
  mode: CameraMode = 'chase';
  /** The zoom key is held. */
  zooming = false;
  /** Magnification drawn this frame. */
  zoom = 1;
  readonly shake = new Shake();
  private readonly x = new Follow();
  private readonly y = new Follow();
  private readonly z = new Follow();
  private readonly feet = new Vector3();
  private readonly anchor = new Vector3();
  private readonly spot = new Vector3();
  private readonly eye = new Vector3();
  private pull = 1;
  private groundPull = 1;
  private fresh = true;

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly scene: SceneSpec,
    private readonly feel: Readonly<FeelSpec>,
  ) {
    camera.rotation.order = 'YXZ';
    camera.fov = CAMERA.chaseFov;
  }

  reset(): void {
    this.fresh = true;
    this.shake.reset();
  }

  toggle(): void {
    this.mode = this.mode === 'chase' ? 'cockpit' : 'chase';
  }

  /** `shown` is the pose drawn this frame. `calm` turns shake off, for reduced motion. */
  update(
    dt: number,
    mech: ReadonlyDeep<Pick<GreyMech, 'shown'>> & Pick<GreyMech, 'torso'>,
    layout: ChassisLayout,
    calm: boolean,
  ): void {
    const { shown, torso } = mech;
    const yaw = shown.legYaw + shown.torsoYaw;
    const pitch = shown.aimPitch;
    if (this.fresh) {
      this.fresh = false;
      this.x.snap(shown.x);
      this.y.snap(shown.y);
      this.z.snap(shown.z);
      this.pull = this.groundPull = 1;
    }
    const lag = this.feel.cameraLag;
    this.feet.set(this.x.step(shown.x, dt, lag), this.y.step(shown.y, dt, lag), this.z.step(shown.z, dt, lag));
    this.shake.update(dt);
    
    const { camera } = this;
    const goal = this.zooming ? CAMERA.zoom : 1;
    const eased = calm && dt > 0 ? goal : goal + (this.zoom - goal) * Math.exp(-dt / CAMERA.zoomSeconds);
    this.zoom = Math.abs(eased - goal) < 1e-3 ? goal : eased;
    const wide = this.mode === 'chase' ? CAMERA.chaseFov : CAMERA.cockpitFov;
    const fov = this.zoom === 1 ? wide : (2 * Math.atan(Math.tan((wide * DEG) / 2) / this.zoom)) / DEG;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }

    // Magnified, the same angle would look that much bigger.
    const shaking = !calm && this.feel.cameraShake > 0 ? 1 / this.zoom : 0;
    let viewPitch = pitch;
    let roll = 0;
    if (this.mode === 'cockpit') {
      // Rides the drawn torso, so the walk's bob and lean come through. Aim itself is not delayed.
      torso.updateWorldMatrix(true, false);
      this.eye.set(layout.eye.x, layout.eye.y, layout.eye.z).applyMatrix4(torso.matrixWorld);
      camera.position.copy(this.eye);
      roll = torso.rotation.z;
    } else {
      // Only the position trails. If the direction did too, the crosshair would swim across the screen.
      chaseSpot(layout, this.feet, yaw, pitch, this.spot);
      this.anchor.set(this.feet.x, this.feet.y + layout.torsoHeight + layout.eye.y + CAMERA.anchorUp, this.feet.z);
      const ground = groundShare(this.scene, this.anchor, this.spot);
      const ease = ground < this.groundPull ? CAMERA.terrainSeconds : CAMERA.releaseSeconds;
      this.groundPull = ground + (this.groundPull - ground) * Math.exp(-dt / ease);
      const share = boxShare(this.scene, this.anchor, this.spot);
      // In at once for a wall, out gently. Terrain eases both ways, since the floor below keeps the
      // camera out of the ground and a crest passing behind the mech would otherwise be a jump cut.
      this.pull = share < this.pull ? share : share + (this.pull - share) * Math.exp(-dt / CAMERA.releaseSeconds);
      camera.position.lerpVectors(this.anchor, this.spot, Math.min(this.pull, this.groundPull));
      // Less tilt when magnified, so the crosshair stays where it was on screen.
      viewPitch = pitch - (CAMERA.tiltDeg * DEG) / this.zoom;
    }
    // Also in the cockpit, which goes down with the wreck.
    const floor = terrainHeight(this.scene.terrain, camera.position.x, camera.position.z) + CAMERA.clearance;
    if (camera.position.y < floor) camera.position.y = floor;
    camera.rotation.set(
      viewPitch + this.shake.pitch.value * shaking,
      yaw,
      roll + this.shake.roll.value * shaking,
    );
  }
}
