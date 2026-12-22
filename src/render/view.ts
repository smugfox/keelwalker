import {
  BoxGeometry, CanvasTexture, Color, DirectionalLight, Fog, HemisphereLight, Mesh,
  MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, RepeatWrapping, Scene,
  SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import { CAMERA } from '../data/controls';
import { type FeelSpec, HAZE } from '../data/feel';
import { LAYOUTS } from '../data/layout';
import { terrainHeight } from '../data/terrain';
import { direction } from '../sim/frames';
import type { EventReader, SimConfig, SimEvent, SimView, Vec3 } from '../types';
import { CameraRig } from './camera';
import { Effects } from './effects';
import { GreyMech } from './mechs/greyMech';
import { falloff } from './shake';
import { createLook } from './world/look';
import { readLook } from './world/lookId';
import type { Look } from './world/stage';

const SKY = 0xd9d4c7;
/** From the player to the sun. */
const SUN = { x: 60, y: 110, z: 45 };

/** A point on screen in CSS pixels. Not visible when behind the camera. */
export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
}

/** The two crosshair marks. */
export interface AimMarks {
  /** Where shots go. */
  readonly dot: ScreenPoint;
  /** Where the mouse wants the aim, ahead of the torso while it catches up. */
  readonly ring: ScreenPoint;
}

/** Grey box view: terrain, solid boxes and mechs made of boxes. */
export class View {
  readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(60, 1, 0.5, 1200);
  private readonly sun = new DirectionalLight(0xfff1d8, 2.4);
  private mechs: readonly GreyMech[] = [];
  private readonly rig: CameraRig;
  private readonly effects = new Effects(readLook() !== null);
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  private width = 1;
  private height = 1;
  readonly marks: AimMarks = { dot: { x: 0, y: 0, visible: false }, ring: { x: 0, y: 0, visible: false } };
  private readonly point = new Vector3();
  private readonly aim = new Vector3();
  private readonly eye = new Vector3();
  private readonly wanted = { x: 0, y: 0, z: 0 };
  /** Materials of the player's torso, hidden from the cockpit but still casting a shadow. */
  private shell: MeshLambertMaterial[] = [];
  /** An art direction chosen with `?look=`. Without one this is the grey box. */
  private readonly look: Look | null;

  constructor(canvas: HTMLCanvasElement, private readonly config: SimConfig, private readonly feel: Readonly<FeelSpec>) {
    const sceneSpec = config.scene;
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    // Reset by hand each frame. The automatic reset would drop the shadow pass from the counts.
    this.renderer.info.autoReset = false;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.look = createLook({ scene: this.scene, renderer: this.renderer, sun: this.sun, config });
    if (!this.look) {
      this.scene.background = new Color(SKY);
      this.scene.fog = new Fog(SKY, HAZE.near, HAZE.far);
      this.scene.add(new HemisphereLight(0xf4f1ea, 0x8a7f70, 1.6));
    }

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.1;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -90;
    cam.right = cam.top = 90;
    cam.far = 300;
    this.scene.add(this.sun, this.sun.target);

    if (!this.look) this.greyBox(sceneSpec);

    this.rig = new CameraRig(this.camera, sceneSpec, feel);
    this.scene.add(this.effects.group);
    this.resetMechs();
  }

  /** The phase 1 ground and boxes. */
  private greyBox(sceneSpec: SimConfig['scene']): void {
    const { size, cells, heights } = sceneSpec.terrain;
    const surface = new PlaneGeometry(size, size, cells, cells);
    surface.rotateX(-Math.PI / 2);
    const at = surface.getAttribute('position');
    // PlaneGeometry runs row by row, the height map column by column.
    for (let i = 0; i < at.count; i++) {
      const col = i % (cells + 1);
      at.setY(i, heights[col * (cells + 1) + Math.floor(i / (cells + 1))] ?? 0);
    }
    surface.computeVertexNormals();
    const ground = new Mesh(surface, new MeshLambertMaterial({ map: this.gridTexture(size / 10) }));
    ground.receiveShadow = true;
    this.scene.add(ground);

    const solid = new MeshLambertMaterial({ color: 0x8d8d8a });
    for (const b of sceneSpec.boxes) {
      const mesh = this.box(b.half.x * 2, b.half.y * 2, b.half.z * 2, solid);
      mesh.position.set(b.center.x, b.center.y, b.center.z);
      mesh.rotation.y = b.yaw;
      this.scene.add(mesh);
    }
  }

  get cameraMode(): 'chase' | 'cockpit' {
    return this.rig.mode;
  }

  /** How much the view is magnified right now, 1 for not at all. */
  get zoom(): number {
    return this.rig.zoom;
  }

  /** Whether the zoom key is held. */
  setZoom(on: boolean): void {
    this.rig.zooming = on;
  }

  toggleCamera(): void {
    this.rig.toggle();
  }

  /** Fresh mechs, for the start and for a restart. */
  resetMechs(): void {
    for (const mech of this.mechs) mech.dispose();
    const { config, feel } = this;
    const heightAt = (x: number, z: number): number => terrainHeight(config.scene.terrain, x, z);
    this.effects.setGround(heightAt);
    this.mechs = config.units.map((unit, index) => {
      const id = unit.loadout.chassis;
      const color = unit.team === 'player' ? 0x6f9a92 : 0xa8705c;
      const mech = new GreyMech(config.chassis[id], LAYOUTS[id], feel, heightAt, color, this.look?.design(unit, index));
      this.scene.add(mech.group);
      return mech;
    });
    this.shell = [];
    this.mechs[0]?.torso.traverse((o) => {
      if (o instanceof Mesh && !o.userData['cockpit']) this.shell.push(o.material as MeshLambertMaterial);
    });
    this.rig.reset();
    this.effects.reset();
    this.marks.dot.visible = this.marks.ring.visible = false;
  }

  /** Effects and camera shake for this frame's events. Call before they are cleared. */
  handleEvents(events: EventReader, state: SimView): void {
    this.effects.handle(events);
    for (let i = 0; i < events.length; i++) this.jolt(events.at(i), state);
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.renderer.setPixelRatio(Math.min(pixelRatio, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.width = width;
    this.height = height;
  }

  project(world: Readonly<Vec3>, out: ScreenPoint): void {
    const p = this.point.set(world.x, world.y, world.z).applyMatrix4(this.camera.matrixWorldInverse);
    out.visible = p.z < -this.camera.near;
    p.applyMatrix4(this.camera.projectionMatrix);
    out.x = ((p.x + 1) / 2) * this.width;
    out.y = ((1 - p.y) / 2) * this.height;
  }

  render(state: SimView, alpha: number, dt: number): void {
    for (let i = 0; i < state.mechs.length; i++) {
      const mech = state.mechs[i];
      if (mech) this.mechs[i]?.update(mech, alpha, dt);
    }
    const player = this.mechs[0];
    const mech = state.mechs[0];
    if (!player || !mech) return;
    const { x, y, z } = player.shown;

    this.rig.update(dt, player, LAYOUTS[mech.chassis], this.calm.matches);
    const open = this.rig.mode === 'chase';
    for (let i = 0; i < this.shell.length; i++) {
      const material = this.shell[i];
      if (material) material.colorWrite = material.depthWrite = open;
    }
    this.effects.update(state, this.mechs, alpha, dt, this.camera);
    const sun = this.look?.sun ?? SUN;
    this.sun.position.set(x + sun.x, y + sun.y, z + sun.z);
    this.sun.target.position.set(x, y, z);
    this.look?.frame(this.camera, this.mechs, !open);

    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
  }

  /** Call after `render`. `prevAim` is the player's aim point one step before the latest. */
  markAim(state: SimView, prevAim: Readonly<Vec3>, alpha: number): void {
    const { dot, ring } = this.marks;
    const mech = state.mechs[0];
    const player = this.mechs[0];
    if (!mech?.alive || !player) {
      dot.visible = ring.visible = false;
      return;
    }
    const to = mech.aimPoint;
    this.aim.set(
      prevAim.x + (to.x - prevAim.x) * alpha,
      prevAim.y + (to.y - prevAim.y) * alpha,
      prevAim.z + (to.z - prevAim.z) * alpha,
    );
    this.project(this.aim, dot);

    // The ring sits as far out as the dot, so the two meet when the torso arrives.
    const { shown } = player;
    const layout = LAYOUTS[mech.chassis];
    const yaw = shown.legYaw + shown.torsoYaw;
    this.eye.set(
      shown.x + layout.eye.x * Math.cos(yaw) + layout.eye.z * Math.sin(yaw),
      shown.y + layout.torsoHeight + layout.eye.y,
      shown.z - layout.eye.x * Math.sin(yaw) + layout.eye.z * Math.cos(yaw),
    );
    const reach = this.eye.distanceTo(this.aim);
    direction(shown.legYaw + mech.aimTargetYaw, mech.aimTargetPitch, this.wanted);
    this.wanted.x = this.eye.x + this.wanted.x * reach;
    this.wanted.y = this.eye.y + this.wanted.y * reach;
    this.wanted.z = this.eye.z + this.wanted.z * reach;
    this.project(this.wanted, ring);
  }

  /** Camera kicks: footfalls, hits taken and the deck gun going off. */
  private jolt(e: Readonly<SimEvent>, state: SimView): void {
    const own = state.mechs[0]?.pose.position;
    if (!own) return;
    const mine = e.mech === 0;
    const force = this.feel.cameraShake;
    const side = e.part === 'leftLeg' || e.part === 'leftArm' ? 1 : -1;
    if (e.kind === 'footfall') {
      const near = mine ? 1 : 0.6 * falloff(Math.hypot(e.position.x - own.x, e.position.z - own.z));
      const kick = e.value * force * near * CAMERA.footfallShake;
      this.rig.shake.kick(-kick, side * kick * 0.45);
    } else if (e.kind === 'partDamaged' && mine && e.weapon !== null) {
      const kick = Math.min(1, e.value / 25) * force * 2;
      this.rig.shake.kick(kick * 0.6, side * kick);
    } else if (e.kind === 'fire' && mine && e.weapon === 'deckGun') {
      this.rig.shake.kick(force * 1.8, side * force * 0.6);
    }
  }

  /** One square per tile, so speed is readable against the ground. */
  private gridTexture(tiles: number): CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const g = canvas.getContext('2d');
    if (g) {
      g.fillStyle = '#7d766a';
      g.fillRect(0, 0, 256, 256);
      g.fillStyle = '#b8b0a0';
      g.fillRect(3, 3, 250, 250);
    }
    const texture = new CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(tiles, tiles);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    return texture;
  }

  private box(w: number, h: number, d: number, material: MeshLambertMaterial): Mesh {
    const mesh = new Mesh(new BoxGeometry(w, h, d), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
}
