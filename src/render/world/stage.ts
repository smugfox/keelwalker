import {
  BackSide, BufferAttribute, type BufferGeometry, CanvasTexture, Color, type DirectionalLight, Group, type Material,
  Mesh, MeshBasicMaterial, type Object3D, type PerspectiveCamera, PlaneGeometry, RepeatWrapping, SRGBColorSpace,
  type Scene, SphereGeometry, type Texture, type WebGLRenderer,
} from 'three';
import type { SimConfig, StaticBox, TerrainSpec, UnitSpec, Vec3 } from '../../types';
import type { MechDesign } from '../mechs/greyMech';
import type { ShipDesign } from '../mechs/ship';
import type { Kit } from './kit';
import type { SitePaint } from './site';

export interface LookContext {
  scene: Scene;
  renderer: WebGLRenderer;
  sun: DirectionalLight;
  config: SimConfig;
}

/** What a drawn mech shows a look. */
export interface Drawn {
  readonly group: Object3D;
  readonly shown: { x: number; y: number; z: number; legYaw: number; torsoYaw: number };
}

/** One art direction: its world, light and mechs. */
export interface Look {
  /** From the player to the sun, meters. */
  readonly sun: Readonly<Vec3>;
  design(unit: Pick<UnitSpec, 'team' | 'loadout'>, index: number): MechDesign;
  /** A material for the drones, in the enemy's paint. */
  dronePaint(): Material;
  /** Materials for the pumphouse, the pad and the pools. */
  sitePaint(): SitePaint;
  /** Every frame, after the camera rig has placed the camera and before drawing. */
  frame(camera: PerspectiveCamera, mechs: readonly Drawn[], cockpit: boolean): void;
}

/**
 * A fixed camera for screenshots, set from the console or a script as `window.kwPhoto`. With `focus`
 * it circles that mech: `az` is degrees round from dead ahead of its torso. Without, `x`, `y`, `z`,
 * `yaw` and `pitch` place it in the world.
 */
export interface PhotoSpec {
  focus?: number;
  az?: number;
  dist?: number;
  /** Camera height above the mech's feet, and the height it looks at. */
  height?: number;
  lookAt?: number;
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
  pitch?: number;
  fov?: number;
  /** The focus mech alone, solid black on white. */
  black?: boolean;
}

declare global {
  interface Window {
    kwPhoto?: PhotoSpec | null;
    /** Draw calls and triangles of each mech as built, without its shadow. */
    kwMechs?: { drawCalls: number; triangles: number }[];
    /** What the renderer is holding on to, for checking that restarts leak nothing. */
    kwMemory?: () => { geometries: number; textures: number; programs: number };
  }
}

const DEG = Math.PI / 180;

// ---------------------------------------------------------------- noise and textures

const fract = (v: number): number => v - Math.floor(v);
/** Repeatable noise in 0 to 1 for a whole-number point. */
export const hash = (x: number, y: number, seed = 0): number =>
  fract(Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123);

/** Smooth noise in 0 to 1. With `period` it repeats every that many units. */
export const noise = (x: number, y: number, seed = 0, period = 0): number => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const wrap = (v: number): number => (period > 0 ? ((v % period) + period) % period : v);
  const a = hash(wrap(xi), wrap(yi), seed);
  const b = hash(wrap(xi + 1), wrap(yi), seed);
  const c = hash(wrap(xi), wrap(yi + 1), seed);
  const d = hash(wrap(xi + 1), wrap(yi + 1), seed);
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};

/** Layered noise in 0 to 1. */
export const fbm = (x: number, y: number, octaves = 4, seed = 0, period = 0): number => {
  let sum = 0;
  let weight = 0.5;
  let total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += weight * noise(x, y, seed + i * 13, period);
    total += weight;
    x *= 2;
    y *= 2;
    period *= 2;
    weight *= 0.5;
  }
  return sum / total;
};

export const canvasTexture = (
  width: number, height: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true,
): CanvasTexture => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  if (g) draw(g, width, height);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  if (srgb) texture.colorSpace = SRGBColorSpace;
  return texture;
};

/** Fills a canvas pixel by pixel. `shade` returns 0xRRGGBB for a point in 0 to 1. */
export const paintPixels = (
  g: CanvasRenderingContext2D, w: number, h: number, shade: (u: number, v: number) => number,
): void => {
  const image = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const hex = shade(x / w, y / h);
      const i = (y * w + x) * 4;
      image.data[i] = (hex >> 16) & 255;
      image.data[i + 1] = (hex >> 8) & 255;
      image.data[i + 2] = hex & 255;
      image.data[i + 3] = 255;
    }
  }
  g.putImageData(image, 0, 0);
};

const channel = (a: number, b: number, t: number, shift: number): number =>
  Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * t) << shift;
/** Blend of two 0xRRGGBB colors, in screen values. */
export const mix = (a: number, b: number, t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return channel(a, b, c, 16) | channel(a, b, c, 8) | channel(a, b, c, 0);
};
export const smoothstep = (lo: number, hi: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- ground and sky

/**
 * The scene's height map as a mesh, on the same triangles the physics uses. `colorAt` gets the
 * slope as the upward part of the normal: 1 is level. One texture repeat covers `tile` meters.
 */
export const terrainGeometry = (
  terrain: TerrainSpec, tile: number,
  colorAt: (x: number, z: number, height: number, level: number, out: Color) => void,
): BufferGeometry => {
  const { size, cells, heights } = terrain;
  const surface = new PlaneGeometry(size, size, cells, cells);
  surface.rotateX(-Math.PI / 2);
  const at = surface.getAttribute('position');
  // PlaneGeometry runs row by row, the height map column by column.
  for (let i = 0; i < at.count; i++) {
    const col = i % (cells + 1);
    at.setY(i, heights[col * (cells + 1) + Math.floor(i / (cells + 1))] ?? 0);
  }
  surface.computeVertexNormals();
  const normal = surface.getAttribute('normal');
  const uv = surface.getAttribute('uv');
  const colors = new Float32Array(at.count * 3);
  const color = new Color();
  for (let i = 0; i < at.count; i++) {
    color.setRGB(1, 1, 1);
    colorAt(at.getX(i), at.getZ(i), at.getY(i), normal.getY(i), color);
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
    uv.setXY(i, (uv.getX(i) * size) / tile, (uv.getY(i) * size) / tile);
  }
  surface.setAttribute('color', new BufferAttribute(colors, 3));
  return surface;
};

/** A sphere seen from inside. The texture wraps once around: its top row is straight up. */
export const skyDome = (map: Texture): Mesh => {
  const dome = new Mesh(
    new SphereGeometry(1000, 48, 24),
    new MeshBasicMaterial({ map, side: BackSide, fog: false, depthWrite: false }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  return dome;
};

/** Where on a sky texture a compass direction falls, 0 to 1 across. */
export const skyU = (dx: number, dz: number): number => fract(Math.atan2(dz, -dx) / (2 * Math.PI) + 1);

/** Puts the kit's frame at a solid box: origin on the middle of its footprint at its lowest point, turned with it. */
export const onBox = (kit: Kit, box: StaticBox, build: (w: number, h: number, d: number) => void): void => {
  kit.push({ x: box.center.x, y: box.center.y - box.half.y, z: box.center.z, ry: box.yaw });
  build(box.half.x * 2, box.half.y * 2, box.half.z * 2);
  kit.pop();
};

export const solidMesh = (geometry: BufferGeometry, material: Material, shadows = true): Mesh => {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = shadows;
  return mesh;
};

// ---------------------------------------------------------------- the stage

const BLACK = new MeshBasicMaterial({ color: 0x000000 });
const WHITE = new Color(0xffffff);

/** What the three looks share: a world group, the sky that follows the camera, and the photo camera. */
export class Stage {
  /** Everything that is not a mech or an effect. */
  readonly world = new Group();
  sky: Mesh | null = null;
  /** The player's mech, for its cockpit frame. */
  player: ShipDesign | null = null;

  /** Takes note of a mech as it is built. */
  adopt(index: number, design: ShipDesign): ShipDesign {
    if (index === 0) {
      this.player = design;
      window.kwMechs = [];
    }
    (window.kwMechs ??= [])[index] = { drawCalls: design.drawCalls, triangles: design.triangles };
    return design;
  }
  private black = false;
  private background: Scene['background'] = null;
  private fog: Scene['fog'] = null;

  constructor(private readonly scene: Scene) {
    scene.add(this.world);
  }

  frame(camera: PerspectiveCamera, mechs: readonly Drawn[], cockpit: boolean): void {
    const photo = window.kwPhoto;
    const frame = this.player?.cockpit;
    if (frame) frame.visible = cockpit && !photo;
    if (photo) this.pose(camera, mechs, photo);
    this.setBlack(photo?.black === true, mechs, photo?.focus ?? 0);
    if (this.sky) this.sky.position.copy(camera.position);
  }

  private pose(camera: PerspectiveCamera, mechs: readonly Drawn[], photo: PhotoSpec): void {
    const focus = photo.focus === undefined ? undefined : mechs[photo.focus];
    if (focus) {
      const { shown } = focus;
      const angle = shown.legYaw + shown.torsoYaw + (photo.az ?? 0) * DEG;
      const dist = photo.dist ?? 24;
      const height = photo.height ?? 2;
      const lookAt = photo.lookAt ?? 6;
      camera.position.set(shown.x - Math.sin(angle) * dist, shown.y + height, shown.z - Math.cos(angle) * dist);
      camera.rotation.set(Math.atan2(lookAt - height, dist), angle + Math.PI, 0);
    } else {
      camera.position.set(photo.x ?? 0, photo.y ?? 10, photo.z ?? 0);
      camera.rotation.set((photo.pitch ?? 0) * DEG, (photo.yaw ?? 0) * DEG, 0);
    }
    const fov = photo.fov ?? 40;
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }

  private setBlack(on: boolean, mechs: readonly Drawn[], focus: number): void {
    if (on === this.black && !on) return;
    const { scene } = this;
    if (on && !this.black) {
      this.background = scene.background;
      this.fog = scene.fog;
    }
    this.black = on;
    this.world.visible = !on;
    scene.overrideMaterial = on ? BLACK : null;
    scene.background = on ? WHITE : this.background;
    scene.fog = on ? null : this.fog;
    for (let i = 0; i < mechs.length; i++) {
      const mech = mechs[i];
      if (mech) mech.group.visible = !on || i === focus;
    }
  }
}
