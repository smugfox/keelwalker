import {
  AdditiveBlending, type Camera, Color, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh,
  PlaneGeometry, ShaderMaterial, type Texture, UniformsLib, UniformsUtils, Vector3,
} from 'three';
import { canvasTexture, fbm, paintPixels, smoothstep } from './stage';

/**
 * Soft things drawn as flat cards that face the camera: smoke, dust, glows, and streaks of light.
 * Each kind is one instanced mesh, filled afresh every frame from whatever is alive, so the cost
 * is one draw call and no allocation however much is going on.
 */

/** The light that smoke and dust stand in. A look sets these once. */
export const SPRITE_LIGHT = {
  sun: { value: new Vector3(-0.6, 0.6, -0.5).normalize() },
  sunColor: { value: new Color(1.25, 1.1, 0.92) },
  ambient: { value: new Color(0.24, 0.27, 0.31) },
};

const BATCHES: SpriteBatch[] = [];

declare global {
  interface Window {
    /** How many soft sprites were drawn last frame, and how many screens' worth of the screen they landed on, overlaps counted. */
    kwSprites?: () => { count: number; cover: number };
  }
}

const CELLS = 2;
/** Numbers kept for each card between `add` and `flush`. */
const STAGE = 12;

/**
 * Four smoke shapes in one texture. Red is how thick the smoke is. Green and blue lean the
 * surface one way or the other, so light falls unevenly across a puff.
 */
const smokeAtlas = (): Texture =>
  canvasTexture(512, 512, (g, w, h) => {
    paintPixels(g, w, h, (u, v) => {
      const cx = Math.min(CELLS - 1, Math.floor(u * CELLS));
      const cy = Math.min(CELLS - 1, Math.floor(v * CELLS));
      const cell = cy * CELLS + cx;
      const x = (u * CELLS - cx) * 2 - 1;
      const y = (v * CELLS - cy) * 2 - 1;
      const r = Math.hypot(x, y);
      const lumps = fbm(x * 1.7 + cell * 7.3, y * 1.7 + 3.1, 4, 40 + cell);
      const wisps = fbm(x * 4.5 + 11, y * 4.5 + cell * 2.9, 3, 60 + cell);
      // A ragged outline, eaten into by the finer noise so that no puff is a plain disc.
      const edge = Math.max(0.12, 0.56 + (lumps - 0.5) * 1.0);
      let thick = smoothstep(edge, edge * 0.3, r) * smoothstep(0.12, 0.8, wisps * 0.55 + (1 - r / edge) * 0.8);
      thick *= (0.65 + 0.35 * wisps) * smoothstep(0.94, 0.7, r);
      const leanX = fbm(x * 2.6 + 5, y * 2.6 + cell, 3, 80 + cell);
      const leanY = fbm(x * 2.6 + cell, y * 2.6 + 9, 3, 90 + cell);
      const byte = (n: number): number => Math.max(0, Math.min(255, Math.round(n * 255)));
      return (byte(thick) << 16) | (byte(leanX) << 8) | byte(leanY);
    });
  }, false);

let atlas: Texture | null = null;

const spriteLoad = (): { count: number; cover: number } => {
  let count = 0;
  let cover = 0;
  for (const batch of BATCHES) {
    count += batch.count;
    cover += batch.cover;
  }
  return { count, cover };
};

const SPRITE_VERTEX = /* glsl */ `
attribute vec4 aCenter;
attribute vec4 aLook;
attribute vec4 aTint;
varying vec2 vDisc;
varying vec2 vTurn;
varying vec4 vTint;
varying vec2 vCell;
varying float vLift;
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(aCenter.xyz, 1.0);
  vDisc = position.xy * 2.0;
  vTurn = vec2(cos(aLook.x), sin(aLook.x));
  vCell = vec2(mod(aLook.y, ${CELLS}.0), floor(aLook.y / ${CELLS}.0)) / ${CELLS}.0;
  vTint = aTint;
  // How far this corner stands above the ground the puff rose from, in fractions of its size.
  float tall = aLook.w;
  float up = aCenter.y + 0.5 * aCenter.w * (vDisc.x * viewMatrix[1][0] + vDisc.y * tall * viewMatrix[1][1]);
  vLift = (up - aLook.z) / (0.3 * aCenter.w * tall);
  mvPosition.xy += position.xy * aCenter.w * vec2(1.0, tall);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const SMOKE_FRAGMENT = /* glsl */ `
uniform sampler2D uAtlas;
uniform vec3 uSun;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
varying vec2 vDisc;
varying vec2 vTurn;
varying vec4 vTint;
varying vec2 vCell;
varying float vLift;
#include <common>
#include <fog_pars_fragment>
void main() {
  float r2 = dot(vDisc, vDisc);
  if (r2 >= 1.0) discard;
  vec2 turned = vec2(vTurn.x * vDisc.x - vTurn.y * vDisc.y, vTurn.y * vDisc.x + vTurn.x * vDisc.y);
  vec4 smoke = texture2D(uAtlas, vCell + (turned * 0.5 + 0.5) / ${CELLS}.0);
  float alpha = smoke.r * vTint.a * clamp(vLift, 0.0, 1.0);
  if (alpha < 0.004) discard;
  // A ball's surface, roughened, lit from the sun's side and from the sky above.
  vec2 lean = (smoke.gb - 0.5) * 1.3;
  // Only half a ball's roundness, so the lumps in the smoke show and the card's own shape does not.
  vec3 normal = normalize(vec3(vDisc * 0.55 + vec2(vTurn.x * lean.x + vTurn.y * lean.y, vTurn.x * lean.y - vTurn.y * lean.x), 1.0));
  vec3 sun = normalize((viewMatrix * vec4(uSun, 0.0)).xyz);
  vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float lit = dot(normal, sun) * 0.5 + 0.5;
  float sky = dot(normal, up) * 0.5 + 0.5;
  // Thick smoke shades itself.
  float self = mix(1.0, 0.72, smoke.r);
  // Darker underneath, where the rest of it is in the way of the sky.
  float under = mix(0.7, 1.0, smoothstep(-0.9, 0.5, vDisc.y));
  vec3 color = vTint.rgb * under * (uAmbient * mix(0.45, 1.0, sky) + uSunColor * lit * lit * self);
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const GLOW_FRAGMENT = /* glsl */ `
varying vec2 vDisc;
varying vec4 vTint;
void main() {
  float r2 = dot(vDisc, vDisc);
  if (r2 >= 1.0) discard;
  // A hot middle and a wide soft skirt that reaches nothing at the rim.
  float heat = exp(-r2 * 6.0) + 0.4 * exp(-r2 * 2.0);
  float rim = 1.0 - r2;
  gl_FragColor = vec4(vTint.rgb * (heat * rim * rim * vTint.a) + vec3(exp(-r2 * 18.0) * vTint.a * 0.6), 1.0);
}`;

/**
 * One draw call of camera-facing cards. `clear`, then `add` everything alive, then `flush`.
 * Smoke is sorted far to near so that dark smoke over bright sky and dust over ground both blend
 * the right way round. Glows add up, so their order does not matter.
 */
export class SpriteBatch {
  readonly mesh: Mesh;
  /** After the last flush. */
  count = 0;
  cover = 0;
  private readonly staged: Float32Array;
  private readonly depth: Float32Array;
  private readonly order: Uint16Array;
  private readonly center: InstancedBufferAttribute;
  private readonly look: InstancedBufferAttribute;
  private readonly tint: InstancedBufferAttribute;
  private readonly geometry = new InstancedBufferGeometry();
  private n = 0;

  constructor(private readonly capacity: number, private readonly kind: 'smoke' | 'glow', renderOrder: number) {
    const quad = new PlaneGeometry(1, 1);
    this.geometry.setIndex(quad.getIndex());
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.staged = new Float32Array(capacity * STAGE);
    this.depth = new Float32Array(capacity);
    this.order = new Uint16Array(capacity);
    this.center = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.look = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.tint = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    for (const attribute of [this.center, this.look, this.tint]) attribute.setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('aCenter', this.center);
    this.geometry.setAttribute('aLook', this.look);
    this.geometry.setAttribute('aTint', this.tint);
    this.geometry.instanceCount = 0;

    let material: ShaderMaterial;
    if (kind === 'smoke') {
      const uniforms = UniformsUtils.merge([UniformsLib.fog, { uAtlas: { value: null } }]);
      uniforms['uAtlas'] = { value: (atlas ??= smokeAtlas()) };
      uniforms['uSun'] = SPRITE_LIGHT.sun;
      uniforms['uSunColor'] = SPRITE_LIGHT.sunColor;
      uniforms['uAmbient'] = SPRITE_LIGHT.ambient;
      material = new ShaderMaterial({
        uniforms, vertexShader: SPRITE_VERTEX, fragmentShader: SMOKE_FRAGMENT, transparent: true, depthWrite: false, fog: true,
      });
    } else {
      material = new ShaderMaterial({
        vertexShader: SPRITE_VERTEX, fragmentShader: GLOW_FRAGMENT, transparent: true, depthWrite: false,
        blending: AdditiveBlending, toneMapped: false,
      });
    }
    this.mesh = new Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    BATCHES.push(this);
    window.kwSprites ??= spriteLoad;
  }

  clear(): void {
    this.n = 0;
  }

  /**
   * `size` is meters across. `turn` in radians, `cell` picks the shape, and the card fades out
   * toward `floor`, the height of the ground it came off. Colors are linear. `tall` is its
   * height as a share of its width, for dust that lies low and wide.
   */
  add(
    x: number, y: number, z: number, size: number, turn: number, cell: number, floor: number,
    r: number, g: number, b: number, alpha: number, tall = 1,
  ): void {
    if (this.n >= this.capacity || alpha <= 0.004 || size <= 0) return;
    const s = this.staged;
    let i = this.n++ * STAGE;
    s[i++] = x;
    s[i++] = y;
    s[i++] = z;
    s[i++] = size;
    s[i++] = turn;
    s[i++] = cell;
    s[i++] = floor;
    s[i++] = r;
    s[i++] = g;
    s[i++] = b;
    s[i++] = alpha;
    s[i] = tall;
  }

  flush(camera: Camera): void {
    const { staged, depth, order, n } = this;
    const e = camera.matrixWorld.elements;
    const px = e[12] ?? 0;
    const py = e[13] ?? 0;
    const pz = e[14] ?? 0;
    const fx = -(e[8] ?? 0);
    const fy = -(e[9] ?? 0);
    const fz = -(e[10] ?? 1);
    for (let i = 0; i < n; i++) {
      depth[i] = ((staged[i * STAGE] ?? 0) - px) * fx + ((staged[i * STAGE + 1] ?? 0) - py) * fy + ((staged[i * STAGE + 2] ?? 0) - pz) * fz;
      order[i] = i;
    }
    if (this.kind === 'smoke') {
      // Far to near. The list is short, and mostly in order already from one frame to the next.
      for (let i = 1; i < n; i++) {
        const pick = order[i] ?? 0;
        const d = depth[pick] ?? 0;
        let j = i - 1;
        while (j >= 0 && (depth[order[j] ?? 0] ?? 0) < d) {
          order[j + 1] = order[j] ?? 0;
          j--;
        }
        order[j + 1] = pick;
      }
    }
    const projection = camera.projectionMatrix.elements;
    const wide = projection[0] ?? 1;
    const high = projection[5] ?? 1;
    const center = this.center.array as Float32Array;
    const look = this.look.array as Float32Array;
    const tint = this.tint.array as Float32Array;
    let shown = 0;
    let cover = 0;
    for (let k = 0; k < n; k++) {
      const i = order[k] ?? 0;
      const d = depth[i] ?? 0;
      let size = staged[i * STAGE + 3] ?? 0;
      if (d < -size) continue;
      let alpha = staged[i * STAGE + 10] ?? 0;
      // Nothing soft is allowed to fill the screen. Smoke thins out as it nears the eye, sooner
      // the bigger it is, and no card is drawn wider than it is far.
      if (this.kind === 'smoke') {
        alpha *= smoothstep(1.5, 7, d) * Math.min(1, (1.1 * Math.max(d, 0.1)) / size);
        if (alpha <= 0.004) continue;
        size = Math.min(size, Math.max(d, 1));
      } else {
        size = Math.min(size, 0.3 + 0.6 * Math.max(d, 0));
      }
      const o = shown * 4;
      center[o] = staged[i * STAGE] ?? 0;
      center[o + 1] = staged[i * STAGE + 1] ?? 0;
      center[o + 2] = staged[i * STAGE + 2] ?? 0;
      center[o + 3] = size;
      look[o] = staged[i * STAGE + 4] ?? 0;
      look[o + 1] = staged[i * STAGE + 5] ?? 0;
      look[o + 2] = staged[i * STAGE + 6] ?? 0;
      look[o + 3] = staged[i * STAGE + 11] ?? 1;
      tint[o] = staged[i * STAGE + 7] ?? 0;
      tint[o + 1] = staged[i * STAGE + 8] ?? 0;
      tint[o + 2] = staged[i * STAGE + 9] ?? 0;
      tint[o + 3] = alpha;
      shown++;
      // How much of the screen the card lands on, for keeping an eye on overdraw. A card is
      // about seven tenths full.
      if (d > 0.5) {
        const rx = (staged[i * STAGE] ?? 0) - px;
        const ry = (staged[i * STAGE + 1] ?? 0) - py;
        const rz = (staged[i * STAGE + 2] ?? 0) - pz;
        const x = ((rx * (e[0] ?? 1) + ry * (e[1] ?? 0) + rz * (e[2] ?? 0)) * wide) / d;
        const y = ((rx * (e[4] ?? 0) + ry * (e[5] ?? 1) + rz * (e[6] ?? 0)) * high) / d;
        const hx = (size * 0.5 * wide) / d;
        const hy = (size * 0.5 * (staged[i * STAGE + 11] ?? 1) * high) / d;
        const w = Math.min(1, x + hx) - Math.max(-1, x - hx);
        const h = Math.min(1, y + hy) - Math.max(-1, y - hy);
        if (w > 0 && h > 0) cover += w * h * 0.25 * 0.7;
      }
    }
    this.geometry.instanceCount = shown;
    this.center.needsUpdate = this.look.needsUpdate = this.tint.needsUpdate = true;
    this.count = shown;
    this.cover = cover;
  }
}

const STREAK_VERTEX = /* glsl */ `
attribute vec4 aFrom;
attribute vec4 aTo;
attribute vec4 aTint;
varying vec2 vAt;
varying vec4 vTint;
varying float vTaper;
void main() {
  vec4 a = modelViewMatrix * vec4(aFrom.xyz, 1.0);
  vec4 b = modelViewMatrix * vec4(aTo.xyz, 1.0);
  float along = position.y + 0.5;
  vec4 p = mix(a, b, along);
  // Sideways to both the streak and the line of sight, so its flat side is always toward the eye.
  vec3 side = cross(b.xyz - a.xyz, p.xyz);
  float length2 = dot(side, side);
  side = length2 > 1e-10 ? side * inversesqrt(length2) : vec3(1.0, 0.0, 0.0);
  // The whole part of the last number is the least width, in thousandths of the distance, so a
  // beam keeps its width on screen however far it runs.
  float pin = floor(aTo.w);
  vTaper = aTo.w - pin;
  float width = max(aFrom.w, -p.z * pin * 0.001) * mix(1.0, 0.25 + 0.75 * along, vTaper);
  p.xyz += side * position.x * width;
  vAt = vec2(position.x * 2.0, along);
  vTint = aTint;
  gl_Position = projectionMatrix * p;
}`;

const STREAK_FRAGMENT = /* glsl */ `
varying vec2 vAt;
varying vec4 vTint;
varying float vTaper;
void main() {
  float x2 = vAt.x * vAt.x;
  // White hot down the middle, the color in a smooth skirt, nothing at the edge.
  float skirt = exp(-x2 * 5.0) * (1.0 - x2);
  float core = exp(-x2 * 45.0);
  // A tapered streak is brightest at its head and dies away behind.
  float fade = mix(1.0, vAt.y * vAt.y, vTaper) * smoothstep(0.0, 0.03, vAt.y) * (1.0 - smoothstep(0.985, 1.0, vAt.y));
  gl_FragColor = vec4((vTint.rgb * skirt + vec3(core)) * (fade * vTint.a), 1.0);
}`;

/** Streaks of light between two points: beams, tracers and sparks. They add up, so no sorting. */
export class StreakBatch {
  readonly mesh: Mesh;
  private readonly from: InstancedBufferAttribute;
  private readonly to: InstancedBufferAttribute;
  private readonly tint: InstancedBufferAttribute;
  private readonly geometry = new InstancedBufferGeometry();
  private n = 0;

  constructor(private readonly capacity: number, renderOrder: number) {
    const quad = new PlaneGeometry(1, 1);
    this.geometry.setIndex(quad.getIndex());
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.from = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.to = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.tint = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    for (const attribute of [this.from, this.to, this.tint]) attribute.setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('aFrom', this.from);
    this.geometry.setAttribute('aTo', this.to);
    this.geometry.setAttribute('aTint', this.tint);
    this.geometry.instanceCount = 0;
    this.mesh = new Mesh(this.geometry, new ShaderMaterial({
      // Which way round a ribbon winds depends on where it is seen from, so both faces are drawn.
      vertexShader: STREAK_VERTEX, fragmentShader: STREAK_FRAGMENT, transparent: true, depthWrite: false,
      blending: AdditiveBlending, toneMapped: false, side: DoubleSide,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
  }

  clear(): void {
    this.n = 0;
  }

  /**
   * `taper` 0 is even from end to end. Toward 1 it narrows and fades at `from`, the tail. `pin`
   * is the least width as a fraction of the distance from the eye.
   */
  add(
    ax: number, ay: number, az: number, bx: number, by: number, bz: number, width: number, taper: number, pin: number,
    r: number, g: number, b: number, gain: number,
  ): void {
    if (this.n >= this.capacity || gain <= 0.004) return;
    const o = this.n++ * 4;
    const from = this.from.array as Float32Array;
    const to = this.to.array as Float32Array;
    const tint = this.tint.array as Float32Array;
    from[o] = ax;
    from[o + 1] = ay;
    from[o + 2] = az;
    from[o + 3] = width;
    to[o] = bx;
    to[o + 1] = by;
    to[o + 2] = bz;
    to[o + 3] = Math.min(0.99, taper) + Math.round(pin * 1000);
    tint[o] = r;
    tint[o + 1] = g;
    tint[o + 2] = b;
    tint[o + 3] = gain;
  }

  flush(): void {
    this.geometry.instanceCount = this.n;
    this.from.needsUpdate = this.to.needsUpdate = this.tint.needsUpdate = true;
  }
}
