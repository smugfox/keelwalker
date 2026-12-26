/**
 * The mech lab's picture of the mech: one model, one fixed camera, lit to be read. See "The live
 * mech" in docs/ART.md. It owns its renderer and draws only when something has changed.
 *
 *   const view = new LabView(canvas);      // a canvas sized by CSS, 4:5, as tall as the lab's main row
 *   view.onDraw = placeTags;               // called after every draw: project and place the HTML now
 *   view.setLoadout(loadout);              // chassis, weapons on mounts, paint
 *   view.setPreview('leftArm', 'rivetGun') // a part under consideration; a null weapon is the mount
 *   view.setPreview(null, null);           // shown empty; a null mount ends the preview
 *   view.turn(1);                          // E: 30 degrees, eased. -1 for Q. Call again on key repeat
 *   view.turnBy(radians);                  // dragging: turns at once
 *   view.front();                          // Home, double-click
 *   view.projectMounts();                  // where each mount is on the canvas, see `MountMark`
 *   view.projectHeight(11);                // where 11 m above the floor is, for the height rule
 *   view.resize();                         // after the canvas's CSS size changes
 *   view.dispose();                        // frees every GPU resource. The view is dead after it
 *
 * To preview a chassis or a paint, pass `setLoadout` the loadout as it would be, and pass the real
 * one again when the preview ends. Geometry and textures are kept, so going back costs nothing.
 *
 * Skiff and Icebreaker are the Trawler's shape at their own layout, as they are in the field.
 * The camera never moves, so their sizes can be compared against the height rule.
 *
 * All points are CSS pixels from the canvas's top left corner. They change only when `onDraw` fires.
 */
import {
  ACESFilmicToneMapping, DirectionalLight, Group, HemisphereLight, Mesh, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
  Scene, ShadowMaterial, Vector3, WebGLRenderer,
} from 'three';
import { CHASSIS } from '../../data/chassis';
import { FEEL } from '../../data/feel';
import { LAYOUTS } from '../../data/layout';
import { createMech } from '../../sim/mech';
import type { ChassisLayout, Loadout, MountId, Vec3, WeaponId } from '../../types';
import { GreyMech } from '../mechs/greyMech';
import { type DrawnPaintId, PaintShop, paintOf } from '../mechs/paints';
import { type ShipParts, shipDesign } from '../mechs/ship';
import { trawlerD } from '../mechs/trawlerD';

/** A mount on the canvas. */
export interface MountMark {
  /** The muzzle: where the leader line ends. */
  x: number;
  y: number;
  /** The box round the weapon, for the four corner brackets. */
  box: { left: number; top: number; width: number; height: number };
  /** The hull or the other arm stands between the camera and the muzzle, as when the mech is turned away. */
  hidden: boolean;
}

const DEG = Math.PI / 180;
/** The camera: a long lens from ahead and a little to the mech's left, as in a recognition drawing. */
const CAMERA = { fov: 17, distance: 60, height: 9.5, round: 28 * DEG, lookAt: 7.9 } as const;
const EXPOSURE = 1.25;
const TURN_STEP = 30 * DEG;
const TURN_SECONDS = 0.15;
/** Frames of standing still given to a new model, so it has settled onto its feet before it is seen. */
const SETTLE_STEPS = 90;
/** Fits kept built. Enough for a chassis's worth of hovering without holding every one there is. */
const KEPT = 16;
const MOUNTS: readonly MountId[] = ['leftArm', 'rightArm', 'shoulder'];
const PLAYER_PAINTS: readonly DrawnPaintId[] = ['olive', 'sand', 'primer', 'soot'];
/** Half the box round what rides the shoulder, on the Trawler: 2.4 m across, 1.8 m high. */
const SHOULDER_BOX = { x: 1.2, y: 0.9, z: 1.0, back: 0.6 } as const;

const keyOf = (l: Readonly<Loadout>): string =>
  `${paintOf(l.paint, false)} ${l.chassis} ${l.mounts.leftArm?.weapon} ${l.mounts.rightArm?.weapon} ${l.mounts.shoulder?.weapon}`;

export class LabView {
  /** Called after each draw. Place tags, lines and brackets from here. */
  onDraw: (() => void) | null = null;
  /** What the last draw cost, shadow pass included. */
  readonly cost = { drawCalls: 0, triangles: 0 };

  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(CAMERA.fov, 0.8, 20, 120);
  private readonly key = new DirectionalLight(0xfff1d8, 2.4);
  private readonly floor: Mesh<PlaneGeometry, ShadowMaterial>;
  /** Turns the mech. The floor and the lights stay put. */
  private readonly table = new Group();
  private readonly shop: PaintShop;
  private readonly built = new Map<string, ShipParts>();
  private mech: GreyMech | null = null;
  private layout: ChassisLayout = LAYOUTS.trawler;
  private loadout: Loadout | null = null;
  private preview: { mount: MountId; weapon: WeaponId | null } | null = null;
  private shownKey = '';
  private width = 1;
  private height = 1;
  private frame = 0;
  private warm = 0;
  private dead = false;
  private readonly spin = { from: 0, to: 0, start: -1 };
  private readonly point = new Vector3();
  private readonly eye = new Vector3();
  private readonly marks: Record<MountId, MountMark> = {
    leftArm: { x: 0, y: 0, box: { left: 0, top: 0, width: 0, height: 0 }, hidden: false },
    rightArm: { x: 0, y: 0, box: { left: 0, top: 0, width: 0, height: 0 }, hidden: false },
    shoulder: { x: 0, y: 0, box: { left: 0, top: 0, width: 0, height: 0 }, hidden: false },
  };
  private readonly result: Record<MountId, MountMark | null> = { leftArm: null, rightArm: null, shoulder: null };
  private readonly spot = { x: 0, y: 0 };

  constructor(private readonly canvas: HTMLCanvasElement) {
    // Clear to nothing: the page's own background shows round the mech.
    const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = EXPOSURE;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    // Reset by hand each draw. The automatic reset would drop the shadow pass from the counts.
    renderer.info.autoReset = false;
    this.renderer = renderer;
    this.shop = new PaintShop(renderer.capabilities.getMaxAnisotropy());

    const { camera, scene, key } = this;
    camera.position.set(-Math.sin(CAMERA.round) * CAMERA.distance, CAMERA.height, -Math.cos(CAMERA.round) * CAMERA.distance);
    camera.lookAt(0, CAMERA.lookAt, 0);
    camera.updateMatrixWorld();

    scene.add(new HemisphereLight(0xb9c4cc, 0x6a5a45, 1.7));
    key.position.set(-16, 30, -30);
    key.target.position.set(0, 6, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.normalBias = 0.06;
    const reach = key.shadow.camera;
    reach.left = reach.bottom = -13;
    reach.right = reach.top = 13;
    reach.near = 10;
    reach.far = 90;
    const fill = new DirectionalLight(0x9fb2c6, 1.1);
    fill.position.set(26, 12, -20);
    scene.add(key, key.target, fill);

    // A floor that shows nothing but the shadow.
    this.floor = new Mesh(new PlaneGeometry(80, 80), new ShadowMaterial({ opacity: 0.55 }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    scene.add(this.floor, this.table);
    this.resize();
  }

  setLoadout(loadout: Readonly<Loadout>): void {
    this.loadout = { chassis: loadout.chassis, paint: loadout.paint, mounts: { ...loadout.mounts } };
    this.show();
  }

  /** Shows `weapon` on `mount` without fitting it. A null weapon shows the mount empty. A null mount ends it. */
  setPreview(mount: MountId | null, weapon: WeaponId | null): void {
    this.preview = mount ? { mount, weapon } : null;
    this.show();
  }

  /** A step round. 1 swings the nose toward the right of the screen, for E. -1 the other way, for Q. */
  turn(direction: -1 | 1): void {
    const { spin } = this;
    spin.from = this.table.rotation.y;
    // A press while it is still turning adds to where it was heading.
    spin.to = Math.round(((spin.start < 0 ? spin.from : spin.to) + direction * TURN_STEP) / TURN_STEP) * TURN_STEP;
    spin.start = performance.now();
    this.redraw();
  }

  /** Turns at once, for dragging. */
  turnBy(radians: number): void {
    this.spin.start = -1;
    this.table.rotation.y += radians;
    this.redraw();
  }

  front(): void {
    const { spin } = this;
    // The short way round.
    const now = this.table.rotation.y;
    spin.from = now - Math.round(now / (2 * Math.PI)) * 2 * Math.PI;
    this.table.rotation.y = spin.from;
    spin.to = 0;
    spin.start = performance.now();
    this.redraw();
  }

  /**
   * Each mount's muzzle and the box round its weapon, as last drawn. A mount is there whether or
   * not anything is fitted. All null before the first loadout. The same object is returned each call.
   */
  projectMounts(): Readonly<Record<MountId, MountMark | null>> {
    return this.result;
  }

  /** Where a height above the floor falls on the canvas, on the mech's center line. */
  projectHeight(meters: number): { x: number; y: number } {
    this.toCanvas(this.point.set(0, meters, 0), this.spot);
    return { x: this.spot.x, y: this.spot.y };
  }

  /** Reads the canvas's CSS size. Call when it changes. */
  resize(): void {
    this.width = Math.max(1, this.canvas.clientWidth);
    this.height = Math.max(1, this.canvas.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height, false);
    // The field of view is up and down, so a canvas of another shape shows the mech at the same height.
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.redraw();
  }

  dispose(): void {
    if (this.dead) return;
    this.dead = true;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.warm);
    this.onDraw = null;
    this.mech?.dispose();
    this.mech = null;
    for (const parts of this.built.values()) discard(parts);
    this.built.clear();
    this.shop.dispose();
    this.floor.geometry.dispose();
    this.floor.material.dispose();
    this.key.shadow.dispose();
    this.renderer.renderLists.dispose();
    this.renderer.dispose();
  }

  /** The loadout on show: the fitted one with the previewed part in place. */
  private shown(): Loadout | null {
    const { loadout, preview } = this;
    if (!loadout || !preview) return loadout;
    const fit = loadout.mounts[preview.mount];
    const mounts = { ...loadout.mounts, [preview.mount]: preview.weapon ? { weapon: preview.weapon, group: fit?.group ?? 1 } : null };
    return { ...loadout, mounts };
  }

  /** Swaps the model for the one now wanted, if it is another. */
  private show(): void {
    const loadout = this.shown();
    if (!loadout || this.dead) return;
    const key = keyOf(loadout);
    if (key === this.shownKey) return;
    this.shownKey = key;
    const paint = paintOf(loadout.paint, false);
    const layout = LAYOUTS[loadout.chassis];
    const spec = CHASSIS[loadout.chassis];

    let parts = this.built.get(key);
    if (parts) this.built.delete(key);
    else {
      parts = trawlerD(layout, loadout, false);
      parts.shared = true;
    }
    // Newest last. The oldest goes when there are too many, but never the one on show.
    this.built.set(key, parts);
    this.mech?.dispose();
    for (const [old, kept] of this.built) {
      if (this.built.size <= KEPT) break;
      this.built.delete(old);
      discard(kept);
    }

    const mech = new GreyMech(spec, layout, FEEL, flat, 0, shipDesign(parts, this.shop.style(paint), layout));
    const still = createMech(0, { team: 'player', loadout, spawn: ORIGIN, yaw: 0, pilot: 'none' }, spec);
    // Standing still is the same every time, so a new part swaps in without the mech shifting.
    for (let i = 0; i < SETTLE_STEPS; i++) mech.update(still, 1, 1 / 60);
    this.table.add(mech.group);
    this.mech = mech;
    this.layout = layout;
    this.redraw();
    this.warmUp();
  }

  /** Bakes the paints not yet used, one at a time while nothing else is going on, so trying one on is instant. */
  private warmUp(): void {
    if (this.warm || this.dead) return;
    const next = PLAYER_PAINTS.find((id) => !this.shop.has(id));
    if (!next) return;
    this.warm = window.setTimeout(() => {
      this.warm = 0;
      if (this.dead) return;
      this.shop.maps(next);
      this.warmUp();
    }, 250);
  }

  private redraw(): void {
    if (this.frame || this.dead) return;
    this.frame = requestAnimationFrame(this.draw);
  }

  private readonly draw = (now: number): void => {
    this.frame = 0;
    if (this.dead) return;
    const { spin, renderer } = this;
    if (spin.start >= 0) {
      const t = Math.min(1, (now - spin.start) / (TURN_SECONDS * 1000));
      this.table.rotation.y = spin.from + (spin.to - spin.from) * (1 - (1 - t) ** 3);
      if (t >= 1) spin.start = -1;
      else this.redraw();
    }
    renderer.info.reset();
    renderer.render(this.scene, this.camera);
    this.cost.drawCalls = renderer.info.render.calls;
    this.cost.triangles = renderer.info.render.triangles;
    this.mark();
    this.onDraw?.();
  };

  /** Works out where the mounts are, from the model as it was just drawn. */
  private mark(): void {
    const { mech, layout, marks, result, point } = this;
    if (!mech) return;
    const scale = layout.boxes.hull.half.y / LAYOUTS.trawler.boxes.hull.half.y;
    const eye = mech.torso.worldToLocal(this.eye.copy(this.camera.position));
    for (const mount of MOUNTS) {
      const muzzle = layout.muzzles[mount];
      const mark = marks[mount];
      this.toCanvas(mech.torso.localToWorld(point.set(muzzle.x, muzzle.y, muzzle.z)), mark);
      let center: Readonly<Vec3>;
      let half: Readonly<Vec3>;
      if (mount === 'shoulder') {
        center = { x: muzzle.x, y: muzzle.y, z: muzzle.z + SHOULDER_BOX.back * scale };
        half = { x: SHOULDER_BOX.x * scale, y: SHOULDER_BOX.y * scale, z: SHOULDER_BOX.z * scale };
        mark.hidden = false;
      } else {
        ({ center, half } = layout.boxes[mount]);
        mark.hidden = blocked(eye, muzzle, layout.boxes.hull) || blocked(eye, muzzle, layout.boxes[mount === 'leftArm' ? 'rightArm' : 'leftArm']);
      }
      let left = Infinity;
      let top = Infinity;
      let right = -Infinity;
      let bottom = -Infinity;
      for (let corner = 0; corner < 8; corner++) {
        point.set(
          center.x + (corner & 1 ? half.x : -half.x), center.y + (corner & 2 ? half.y : -half.y), center.z + (corner & 4 ? half.z : -half.z),
        );
        this.toCanvas(mech.torso.localToWorld(point), this.spot);
        left = Math.min(left, this.spot.x);
        right = Math.max(right, this.spot.x);
        top = Math.min(top, this.spot.y);
        bottom = Math.max(bottom, this.spot.y);
      }
      mark.box.left = left;
      mark.box.top = top;
      mark.box.width = right - left;
      mark.box.height = bottom - top;
      result[mount] = mark;
    }
  }

  private toCanvas(world: Vector3, out: { x: number; y: number }): void {
    world.project(this.camera);
    out.x = (world.x * 0.5 + 0.5) * this.width;
    out.y = (0.5 - world.y * 0.5) * this.height;
  }
}

const ORIGIN: Readonly<Vec3> = { x: 0, y: 0, z: 0 };
const flat = (): number => 0;

/** Whether a box stands on the line from `a` to `b`. All in the same frame. */
const blocked = (a: Readonly<Vec3>, b: Readonly<Vec3>, box: { center: Readonly<Vec3>; half: Readonly<Vec3> }): boolean => {
  let enter = 0;
  let leave = 1;
  for (const axis of AXES) {
    const from = a[axis] - box.center[axis];
    const along = b[axis] - a[axis];
    const half = box.half[axis];
    if (Math.abs(along) < 1e-9) {
      if (Math.abs(from) > half) return false;
      continue;
    }
    const t1 = (-half - from) / along;
    const t2 = (half - from) / along;
    enter = Math.max(enter, Math.min(t1, t2));
    leave = Math.min(leave, Math.max(t1, t2));
  }
  return enter < leave;
};
const AXES = ['x', 'y', 'z'] as const;

const discard = (parts: ShipParts): void => {
  for (const layer of [parts.paint, parts.glow, parts.ink ?? {}]) {
    for (const geometry of Object.values(layer)) geometry.dispose();
  }
  parts.cockpit?.dispose();
};
