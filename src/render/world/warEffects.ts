import {
  type Camera, Color, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshBasicMaterial,
  MeshLambertMaterial, PlaneGeometry, PointLight, Quaternion, Vector3,
} from 'three';
import { LAYOUTS } from '../../data/layout';
import { STEP_SECONDS } from '../../data/sim';
import type { SimEvent, SimView } from '../../types';
import type { GreyMech } from '../mechs/greyMech';
import { muzzleWorld } from '../muzzle';
import { SpriteBatch, StreakBatch } from './sprites';
import { canvasTexture, fbm, paintPixels, smoothstep } from './stage';

/**
 * Weapon effects for the battlefield look. Smoke and dust are soft lit sprites, light is added
 * on top as glows and streaks, and hits throw sparks and fragments that fall. Every pool is a
 * fixed size and made once. The lights always exist, so nothing recompiles in a fight.
 */

const SMOKE = 320;
const GLOWS = 64;
const SPARKS = 192;
const CHUNKS = 56;
const SCORCHES = 24;
const LIGHTS = 3;
const BEAMS = 12;
const SLUGS = 48;
/** Beam ends are remembered for this many mechs, with this many weapons each. */
const MECHS = 16;
const MOUNTS = 3;
/** Seconds between sparks where a beam burns, and between puffs from a burning mech. */
const SPARK_EVERY = 0.05;
const SMOKE_EVERY = 0.09;
/** A mech smokes once its hull plating is down to this share. */
const BADLY_HURT = 0.35;
/** Longest streak behind a shell, meters, and how far out it starts. */
const STREAK = 18;
const CLEAR_OF_GUN = 2.5;
const GRAVITY = 24;
const NO_FLOOR = -1e5;

type Tone = readonly [number, number, number];
const tone = (hex: number): Tone => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};
const SAND = tone(0xdccba6);
const DIRT = tone(0x54463a);
const GUN_SMOKE = tone(0xb9b4aa);
const HIT_SMOKE = tone(0x55504a);
const BLACK_SMOKE = tone(0x35312e);
const SOOT_SMOKE = tone(0x3d3935);
const BEAM: Tone = [0.16, 0.5, 1.0];
const BEAM_FLARE: Tone = [0.45, 0.75, 1.0];
const MOLTEN: Tone = [1.0, 0.78, 0.45];
const EMBER: Tone = [1.0, 0.36, 0.08];
const FLASH: Tone = [1.0, 0.86, 0.6];
const TRACER: Tone = [1.0, 0.55, 0.18];

const P = 21;

/** Soft sprites that drift, grow, turn and fade. When the pool is full the oldest goes. */
class Drift {
  private readonly data: Float32Array;
  private next = 0;

  /** `sharp` ones are at their brightest when made and die away. The others swell in first. */
  constructor(private readonly size: number, private readonly sharp: boolean) {
    this.data = new Float32Array(size * P);
  }

  spawn(
    x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, from: number, to: number,
    color: Tone, alpha: number, floor: number, rise: number, drag: number, turn: number, spin: number, cell: number, tall = 1,
  ): void {
    const d = this.data;
    let i = this.next * P;
    this.next = (this.next + 1) % this.size;
    d[i++] = x;
    d[i++] = y;
    d[i++] = z;
    d[i++] = vx;
    d[i++] = vy;
    d[i++] = vz;
    d[i++] = 0;
    d[i++] = life;
    d[i++] = from;
    d[i++] = to;
    d[i++] = turn;
    d[i++] = spin;
    d[i++] = cell;
    d[i++] = floor;
    d[i++] = color[0];
    d[i++] = color[1];
    d[i++] = color[2];
    d[i++] = alpha;
    d[i++] = rise;
    d[i++] = drag;
    d[i] = tall;
  }

  update(dt: number, batch: SpriteBatch): void {
    const d = this.data;
    for (let n = 0; n < this.size; n++) {
      const i = n * P;
      const life = d[i + 7] ?? 0;
      if (life <= 0) continue;
      const age = (d[i + 6] ?? 0) + dt;
      if (age >= life) {
        d[i + 7] = 0;
        continue;
      }
      d[i + 6] = age;
      const slow = Math.exp(-(d[i + 19] ?? 0) * dt);
      const rise = (d[i + 18] ?? 0) * dt;
      for (let k = 0; k < 3; k++) {
        const v = (d[i + 3 + k] ?? 0) * slow;
        d[i + 3 + k] = v;
        d[i + k] = (d[i + k] ?? 0) + v * dt;
      }
      // What rises is also carried off downwind.
      d[i] = (d[i] ?? 0) + rise * 0.45;
      d[i + 1] = (d[i + 1] ?? 0) + rise;
      d[i + 10] = (d[i + 10] ?? 0) + (d[i + 11] ?? 0) * dt;
      const t = age / life;
      const from = d[i + 8] ?? 0;
      const size = from + ((d[i + 9] ?? 0) - from) * (1 - (1 - t) * (1 - t));
      const fade = this.sharp ? (1 - t) * (1 - t) : Math.min(1, t / 0.12) * (1 - smoothstep(0.35, 1, t));
      // What lies on the ground stays sitting on it as it swells, its underside fading into it.
      const floor = d[i + 13] ?? 0;
      const tall = d[i + 20] ?? 1;
      const y = floor > NO_FLOOR / 2 ? Math.max(d[i + 1] ?? 0, floor + size * tall * 0.4) : d[i + 1] ?? 0;
      batch.add(
        d[i] ?? 0, y, d[i + 2] ?? 0, size, d[i + 10] ?? 0, d[i + 12] ?? 0, floor,
        d[i + 14] ?? 0, d[i + 15] ?? 0, d[i + 16] ?? 0, (d[i + 17] ?? 0) * fade, tall,
      );
    }
  }

  reset(): void {
    this.data.fill(0);
  }
}

const S = 9;

/** Sparks: bright points that fly, fall and cool, each drawn as a short streak along its path. */
class Sparks {
  private readonly data = new Float32Array(SPARKS * S);
  private next = 0;

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, heat: number): void {
    const d = this.data;
    let i = this.next * S;
    this.next = (this.next + 1) % SPARKS;
    d[i++] = x;
    d[i++] = y;
    d[i++] = z;
    d[i++] = vx;
    d[i++] = vy;
    d[i++] = vz;
    d[i++] = 0;
    d[i++] = life;
    d[i] = heat;
  }

  update(dt: number, streaks: StreakBatch): void {
    const d = this.data;
    for (let n = 0; n < SPARKS; n++) {
      const i = n * S;
      const life = d[i + 7] ?? 0;
      if (life <= 0) continue;
      const age = (d[i + 6] ?? 0) + dt;
      if (age >= life) {
        d[i + 7] = 0;
        continue;
      }
      d[i + 6] = age;
      const vx = d[i + 3] ?? 0;
      const vy = (d[i + 4] ?? 0) - GRAVITY * dt;
      const vz = d[i + 5] ?? 0;
      d[i + 4] = vy;
      const x = (d[i] ?? 0) + vx * dt;
      const y = (d[i + 1] ?? 0) + vy * dt;
      const z = (d[i + 2] ?? 0) + vz * dt;
      d[i] = x;
      d[i + 1] = y;
      d[i + 2] = z;
      const t = age / life;
      const heat = (d[i + 8] ?? 1) * (1 - t);
      // White to yellow to a dull red as it cools.
      streaks.add(x - vx * 0.045, y - vy * 0.045, z - vz * 0.045, x, y, z, 0.1, 0.7, 0.0035, 1, 0.3 + 0.5 * (1 - t), 0.06 + 0.3 * (1 - t), heat * 2.2);
    }
  }

  reset(): void {
    this.data.fill(0);
  }
}

const C = 11;
const TUMBLE = new Vector3(0.6, 0.7, 0.39).normalize();

/** Fragments of armor and clods of earth: small dark solids that are thrown, tumble and fall. */
class Chunks {
  readonly mesh: InstancedMesh;
  private readonly data = new Float32Array(CHUNKS * C);
  private readonly color = new Color();
  private readonly matrix = new Matrix4();
  private readonly at = new Vector3();
  private readonly turn = new Quaternion();
  private readonly scale = new Vector3();
  private next = 0;

  constructor() {
    this.mesh = new InstancedMesh(new IcosahedronGeometry(0.5, 0), new MeshLambertMaterial({ flatShading: true }), CHUNKS);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    for (let i = 0; i < CHUNKS; i++) this.mesh.setColorAt(i, this.color);
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, shade: number, spin: number): void {
    const d = this.data;
    let i = this.next * C;
    this.next = (this.next + 1) % CHUNKS;
    d[i++] = x;
    d[i++] = y;
    d[i++] = z;
    d[i++] = vx;
    d[i++] = vy;
    d[i++] = vz;
    d[i++] = 0;
    d[i++] = life;
    d[i++] = size;
    d[i++] = spin;
    d[i] = shade;
  }

  update(dt: number): void {
    const d = this.data;
    const { mesh, matrix, at, turn, scale, color } = this;
    let shown = 0;
    for (let n = 0; n < CHUNKS; n++) {
      const i = n * C;
      const life = d[i + 7] ?? 0;
      if (life <= 0) continue;
      const age = (d[i + 6] ?? 0) + dt;
      if (age >= life) {
        d[i + 7] = 0;
        continue;
      }
      d[i + 6] = age;
      const vy = (d[i + 4] ?? 0) - GRAVITY * dt;
      d[i + 4] = vy;
      d[i] = (d[i] ?? 0) + (d[i + 3] ?? 0) * dt;
      d[i + 1] = (d[i + 1] ?? 0) + vy * dt;
      d[i + 2] = (d[i + 2] ?? 0) + (d[i + 5] ?? 0) * dt;
      const t = age / life;
      const size = (d[i + 8] ?? 0) * (t < 0.8 ? 1 : (1 - t) / 0.2);
      at.set(d[i] ?? 0, d[i + 1] ?? 0, d[i + 2] ?? 0);
      turn.setFromAxisAngle(TUMBLE, age * (d[i + 9] ?? 0));
      scale.set(size, size * 0.55, size * 0.8);
      mesh.setMatrixAt(shown, matrix.compose(at, turn, scale));
      const shade = d[i + 10] ?? 0;
      mesh.setColorAt(shown, color.setRGB(shade, shade * 0.93, shade * 0.86));
      shown++;
    }
    mesh.count = shown;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  reset(): void {
    this.data.fill(0);
    this.mesh.count = 0;
  }
}

/** A burnt patch with a ragged edge, as an alpha map. */
const scorchMap = () =>
  canvasTexture(128, 128, (g, w, h) => {
    paintPixels(g, w, h, (u, v) => {
      const x = u * 2 - 1;
      const y = v * 2 - 1;
      const r = Math.hypot(x, y);
      const ragged = 0.74 + (fbm(x * 2.4 + 4, y * 2.4, 4, 71) - 0.5) * 0.6;
      const burnt = smoothstep(ragged, ragged * 0.4, r) * smoothstep(0.97, 0.8, r) * (0.7 + 0.3 * fbm(x * 9, y * 9, 2, 73));
      const byte = Math.round(Math.max(0, Math.min(1, burnt)) * 255);
      return (byte << 16) | (byte << 8) | byte;
    });
  }, false);

const UP = new Vector3(0, 1, 0);

export class WarEffects {
  readonly group = new Group();
  /** Height of the ground, for telling a hit on the ground from a hit on a wall. */
  ground: ((x: number, z: number) => number) | null = null;

  private readonly smokeBatch = new SpriteBatch(SMOKE, 'smoke', 2);
  private readonly glowBatch = new SpriteBatch(GLOWS + 64, 'glow', 4);
  private readonly streaks = new StreakBatch(BEAMS * 2 + SLUGS + SPARKS, 3);
  private readonly smoke = new Drift(SMOKE, false);
  private readonly glows = new Drift(GLOWS, true);
  private readonly sparks = new Sparks();
  private readonly chunks = new Chunks();
  private readonly scorch: InstancedMesh;
  private scorched = 0;
  private readonly lights: PointLight[] = [];
  private readonly lit = new Float32Array(LIGHTS * 3);
  /** Each beam's end after the last two steps seen, so it can be drawn in between. */
  private readonly ends = Array.from({ length: MECHS * MOUNTS }, () => ({ on: false, from: new Vector3(), to: new Vector3() }));
  private seenTick = -1;
  private sparkClock = 0;
  private smokeClock = 0;
  private seed = 7;
  private state: SimView | null = null;
  private mechs: readonly GreyMech[] | null = null;

  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly dir = new Vector3();
  private readonly away = new Vector3();
  private readonly u = new Vector3();
  private readonly v = new Vector3();
  private readonly matrix = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly spin = new Quaternion();
  private readonly scale = new Vector3();

  constructor() {
    const patch = new PlaneGeometry(1, 1);
    patch.rotateX(-Math.PI / 2);
    this.scorch = new InstancedMesh(
      patch,
      new MeshBasicMaterial({
        color: 0x0d0b0a, alphaMap: scorchMap(), transparent: true, opacity: 0.78, depthWrite: false, polygonOffset: true,
        polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      }),
      SCORCHES,
    );
    this.scorch.frustumCulled = false;
    this.scorch.count = 0;
    this.scorch.renderOrder = 1;
    for (let i = 0; i < LIGHTS; i++) {
      const light = new PointLight(0xffc48a, 0, 80, 2);
      this.lights.push(light);
      this.group.add(light);
    }
    this.group.add(this.scorch, this.chunks.mesh, this.smokeBatch.mesh, this.streaks.mesh, this.glowBatch.mesh);
  }

  reset(): void {
    this.smoke.reset();
    this.glows.reset();
    this.sparks.reset();
    this.chunks.reset();
    this.scorch.count = 0;
    this.scorched = 0;
    this.lit.fill(0);
    for (const light of this.lights) light.intensity = 0;
    this.sparkClock = 0;
    this.smokeClock = 0;
    this.seenTick = -1;
    for (const end of this.ends) end.on = false;
    this.state = null;
    this.mechs = null;
  }

  update(state: SimView, mechs: readonly GreyMech[], alpha: number, dt: number, camera: Camera): void {
    this.state = state;
    this.mechs = mechs;
    this.smokeBatch.clear();
    this.glowBatch.clear();
    this.streaks.clear();
    this.trackBeams(state);
    this.drawBeams(state, mechs, alpha, dt);
    this.drawShells(state, alpha);
    this.smoulder(state, mechs, dt);
    this.smoke.update(dt, this.smokeBatch);
    this.glows.update(dt, this.glowBatch);
    this.sparks.update(dt, this.streaks);
    this.chunks.update(dt);
    for (let i = 0; i < LIGHTS; i++) {
      const life = this.lit[i * 3 + 2] ?? 0;
      const light = this.lights[i];
      if (!light || life <= 0) continue;
      const age = (this.lit[i * 3 + 1] ?? 0) + dt;
      this.lit[i * 3 + 1] = age;
      const left = Math.max(0, 1 - age / life);
      light.intensity = (this.lit[i * 3] ?? 0) * left * left;
      if (left <= 0) this.lit[i * 3 + 2] = 0;
    }
    this.smokeBatch.flush(camera);
    this.glowBatch.flush(camera);
    this.streaks.flush();
  }

  react(e: Readonly<SimEvent>): void {
    const { x, y, z } = e.position;
    this.bounce(e);
    // Lights stand off the surface, toward the shooter, so they light it and do not drown it.
    const lx = x + this.away.x * 3;
    const lz = z + this.away.z * 3;
    switch (e.kind) {
      case 'footfall':
        this.step(x, y, z, Math.min(1.3, Math.max(0.4, e.value)));
        break;
      case 'fire':
        this.fire(e);
        break;
      case 'impact':
        this.hit(e);
        break;
      case 'platingBroken':
        this.flash(x, y, z, 3.4, 0.1, FLASH, 1.2);
        this.spray(x, y, z, 18, 26, 1);
        this.debris(x, y, z, 8, 13, 0.32, 0.1);
        this.puffs(x, y, z, 3, 3, 0.9, 1.0, 3.2, HIT_SMOKE, 0.65, NO_FLOOR, 2);
        break;
      case 'partDestroyed':
        this.flash(lx, y, lz, 15, 0.18, FLASH, 1.6);
        this.flash(lx, y, lz, 7, 0.32, EMBER, 1.2);
        this.fireball(x + this.away.x, y, z + this.away.z, 6, 2.4, 6, 0.6);
        this.spray(x, y, z, 34, 34, 1);
        this.debris(x, y, z, 14, 17, 0.5, 0.09);
        this.puffs(x, y, z, 9, 5, 2.6, 2.2, 7.5, BLACK_SMOKE, 0.85, NO_FLOOR, 3);
        this.light(lx, y + 1, lz, 130, 0.3);
        break;
      case 'mechDestroyed':
        this.kill(x, y, z);
        break;
      default:
        break;
    }
  }

  /** Cheap scatter. It only has to look uneven. */
  private random(): number {
    this.seed = (this.seed * 48271) % 2147483647;
    return this.seed / 2147483647;
  }

  /** A flash that is brightest at once: a wide colored one and a small white one inside it. */
  private flash(x: number, y: number, z: number, size: number, life: number, color: Tone, gain: number): void {
    this.glows.spawn(x, y, z, 0, 0, 0, life, size, size * 1.25, color, gain, NO_FLOOR, 0, 0, 0, 0, 0);
    this.glows.spawn(x, y, z, 0, 0, 0, life * 0.6, size * 0.45, size * 0.5, FLASH, gain * 1.4, NO_FLOOR, 0, 0, 0, 0, 0);
  }

  /** Burning gas that swells, rises and goes out. */
  private fireball(x: number, y: number, z: number, count: number, from: number, to: number, life: number): void {
    for (let i = 0; i < count; i++) {
      const s = 0.7 + 0.6 * this.random();
      this.glows.spawn(
        x + (this.random() - 0.5) * from * 1.5, y + (this.random() - 0.5) * from, z + (this.random() - 0.5) * from * 1.5,
        (this.random() - 0.5) * 7, 2 + this.random() * 6, (this.random() - 0.5) * 7,
        life * (0.7 + 0.6 * this.random()), from * s, to * s, EMBER, 0.85, NO_FLOOR, 3, 2, 0, 0, 0,
      );
    }
  }

  /** Smoke or dust thrown out from a point. `floor` is the ground it fades into, if it is on it. */
  private puffs(
    x: number, y: number, z: number, count: number, speed: number, life: number, from: number, to: number,
    color: Tone, alpha: number, floor: number, rise: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = this.random() * Math.PI * 2;
      const out = speed * (0.4 + 0.6 * this.random());
      const s = 0.75 + 0.5 * this.random();
      this.smoke.spawn(
        x, y, z, Math.cos(angle) * out, speed * (0.2 + 0.7 * this.random()), Math.sin(angle) * out,
        life * (0.7 + 0.5 * this.random()), from * s, to * s, color, alpha * (0.75 + 0.25 * this.random()), floor, rise * (0.45 + 1.1 * this.random()), 2.6,
        this.random() * 6.3, (this.random() - 0.5) * 0.9, Math.floor(this.random() * 4),
      );
    }
  }

  /** Points `away` from a hit back toward whoever made it, or up if nobody did. */
  private bounce(e: Readonly<SimEvent>): void {
    const from = e.other >= 0 ? this.state?.mechs[e.other] : undefined;
    if (from) this.away.set(from.pose.position.x - e.position.x, 0, from.pose.position.z - e.position.z);
    else this.away.set(0, 0, 0);
    if (this.away.lengthSq() > 1e-6) this.away.normalize();
  }

  /** Sparks thrown off a hit, mostly upward, and back the way the shot came. */
  private spray(x: number, y: number, z: number, count: number, speed: number, heat: number): void {
    const bx = this.away.x * speed * 0.45;
    const bz = this.away.z * speed * 0.45;
    for (let i = 0; i < count; i++) {
      const angle = this.random() * Math.PI * 2;
      const out = speed * (0.25 + 0.75 * this.random());
      this.sparks.spawn(
        x, y, z, Math.cos(angle) * out + bx, speed * (0.1 + 0.8 * this.random()), Math.sin(angle) * out + bz,
        0.35 + 0.55 * this.random(), heat * (0.7 + 0.5 * this.random()),
      );
    }
  }

  /** Solid bits that fly off and fall. `shade` is how light they are. */
  private debris(x: number, y: number, z: number, count: number, speed: number, size: number, shade: number): void {
    for (let i = 0; i < count; i++) {
      const angle = this.random() * Math.PI * 2;
      const out = speed * (0.3 + 0.7 * this.random());
      this.chunks.spawn(
        x, y, z, Math.cos(angle) * out + this.away.x * speed * 0.4, speed * (0.3 + 0.8 * this.random()), Math.sin(angle) * out + this.away.z * speed * 0.4,
        0.8 + 0.9 * this.random(), size * (0.5 + this.random()), shade * (0.7 + 0.6 * this.random()), (this.random() - 0.5) * 22,
      );
    }
  }

  /** A warm light on whatever is near, for an instant. Takes whichever lamp is dimmest. */
  private light(x: number, y: number, z: number, peak: number, life: number): void {
    let pick = 0;
    let least = Infinity;
    for (let i = 0; i < LIGHTS; i++) {
      const now = this.lights[i]?.intensity ?? 0;
      if (now < least) {
        least = now;
        pick = i;
      }
    }
    if (least > peak) return;
    this.lights[pick]?.position.set(x, y, z);
    this.lit[pick * 3] = peak;
    this.lit[pick * 3 + 1] = 0;
    this.lit[pick * 3 + 2] = life;
  }

  /** A burnt patch on the ground, laid to its slope. The oldest is reused. */
  private burn(x: number, z: number, size: number): void {
    const ground = this.ground;
    if (!ground) return;
    const y = ground(x, z);
    this.u.set(ground(x - 0.5, z) - ground(x + 0.5, z), 1, ground(x, z - 0.5) - ground(x, z + 0.5)).normalize();
    this.turn.setFromUnitVectors(UP, this.u).multiply(this.spin.setFromAxisAngle(UP, this.random() * 6.3));
    this.a.set(x, y, z).addScaledVector(this.u, 0.08);
    this.scale.set(size, 1, size);
    this.scorch.setMatrixAt(this.scorched % SCORCHES, this.matrix.compose(this.a, this.turn, this.scale));
    this.scorched++;
    this.scorch.count = Math.min(this.scorched, SCORCHES);
    this.scorch.instanceMatrix.needsUpdate = true;
  }

  /** A heavy foot coming down: sand thrown out low and wide. */
  private step(x: number, y: number, z: number, force: number): void {
    for (let i = 0; i < 10; i++) {
      const angle = this.random() * Math.PI * 2;
      const out = (5 + 6 * this.random()) * force;
      const size = (3.2 + 1.4 * this.random()) * force;
      this.smoke.spawn(
        x + Math.cos(angle) * 1.3, y + 0.35 + 0.3 * this.random(), z + Math.sin(angle) * 1.3,
        Math.cos(angle) * out, 0.4 + 0.8 * this.random(), Math.sin(angle) * out,
        1.5 + 0.9 * this.random(), size, size * 2.2, SAND, 0.6 * (0.55 + 0.45 * Math.min(1, force)), y - 0.1, 0.15, 3.2,
        (this.random() - 0.5) * 0.5, (this.random() - 0.5) * 0.15, Math.floor(this.random() * 4), 0.45,
      );
    }
  }

  private fire(e: Readonly<SimEvent>): void {
    const { x, y, z } = e.position;
    const shooter = this.state?.mechs[e.mech];
    const drawn = this.mechs?.[e.mech];
    const { dir, u, v } = this;
    if (shooter) dir.set(shooter.aimPoint.x - x, shooter.aimPoint.y - y, shooter.aimPoint.z - z);
    else dir.set(0, 0, -1);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
    dir.normalize();
    if (e.weapon !== 'deckGun') {
      this.flash(x, y, z, e.weapon === 'arcCutter' || e.weapon === 'needleArray' ? 2.6 : 2.2, 0.07, e.weapon === 'arcCutter' ? BEAM_FLARE : FLASH, 1);
      return;
    }
    // The big gun: a flash out of the muzzle and to its sides, a jet of smoke along the shot,
    // a ring of it round the muzzle, and the gun thrown back in its mount.
    this.flash(x, y, z, 9, 0.13, FLASH, 1.6);
    this.glows.spawn(x, y, z, dir.x * 60, dir.y * 60, dir.z * 60, 0.14, 3.2, 5, EMBER, 1.4, NO_FLOOR, 0, 9, 0, 0, 0);
    this.glows.spawn(x, y, z, dir.x * 30, dir.y * 30, dir.z * 30, 0.17, 4, 6, EMBER, 1.1, NO_FLOOR, 0, 9, 0, 0, 0);
    u.crossVectors(dir, UP).normalize();
    v.crossVectors(dir, u);
    for (let i = 0; i < 6; i++) {
      const out = 4 + i * 4.5 + this.random() * 3;
      this.smoke.spawn(
        x + dir.x * 0.6, y + dir.y * 0.6, z + dir.z * 0.6, dir.x * out, dir.y * out + 0.4, dir.z * out,
        1.5 + this.random() * 0.9, 0.7 + i * 0.12, 2.4 + i * 0.35, GUN_SMOKE, 0.6, NO_FLOOR, 0.7, 2.8,
        this.random() * 6.3, (this.random() - 0.5) * 1.2, Math.floor(this.random() * 4),
      );
    }
    for (let i = 0; i < 7; i++) {
      const angle = (i / 7) * Math.PI * 2 + this.random() * 0.5;
      const cos = Math.cos(angle) * 5.5;
      const sin = Math.sin(angle) * 5.5;
      this.smoke.spawn(
        x + dir.x * 0.4, y + dir.y * 0.4, z + dir.z * 0.4, u.x * cos + v.x * sin + dir.x * 2.5, u.y * cos + v.y * sin + dir.y * 2.5, u.z * cos + v.z * sin + dir.z * 2.5,
        1.1 + this.random() * 0.6, 0.6, 2.2, GUN_SMOKE, 0.5, NO_FLOOR, 0.5, 3.2,
        this.random() * 6.3, (this.random() - 0.5) * 1.2, Math.floor(this.random() * 4),
      );
    }
    this.light(x + dir.x * 3, y + dir.y * 3 + 1, z + dir.z * 3, 60, 0.13);
    if (shooter && drawn) {
      // Whichever arm's muzzle the shot left from.
      const layout = LAYOUTS[shooter.chassis];
      const left = muzzleWorld(drawn, layout, 'leftArm', this.a).sub(e.position).lengthSq();
      const right = muzzleWorld(drawn, layout, 'rightArm', this.b).sub(e.position).lengthSq();
      drawn.kick(left < right ? 0 : 1);
    }
  }

  private hit(e: Readonly<SimEvent>): void {
    const { x, y, z } = e.position;
    const weight = Math.min(1.4, Math.max(0.45, Math.sqrt(e.value / 30)));
    if (e.part !== null) {
      // Armor: the flash, then sparks and fragments that fall, then a little smoke that clears.
      this.flash(x, y, z, 5.5 * weight, 0.09, FLASH, 1.5);
      this.glows.spawn(x, y, z, 0, 1, 0, 0.22, 2.2 * weight, 3 * weight, EMBER, 0.9, NO_FLOOR, 0, 0, 0, 0, 0);
      this.spray(x, y, z, Math.round(16 * weight), 30, 1);
      this.debris(x, y, z, Math.round(5 * weight), 12, 0.3, 0.09);
      this.puffs(x, y, z, 4, 3.5, 0.75, 1.1 * weight, 3.4 * weight, HIT_SMOKE, 0.7, NO_FLOOR, 2.2);
      this.light(x + this.away.x * 3, y + 1, z + this.away.z * 3, 45 * weight, 0.14);
      return;
    }
    const ground = this.ground?.(x, z);
    const onGround = ground !== undefined && Math.abs(y - ground) < 0.8;
    this.flash(x, y + 0.4, z, 5.5 * weight, 0.09, FLASH, 1.3);
    this.spray(x, y + 0.2, z, Math.round(6 * weight), 18, 0.8);
    if (onGround) {
      // Earth: a fountain of dirt, clods that fall back, and a burn left behind.
      this.puffs(x, y + 0.5, z, 5, 4, 1.3, 1.0 * weight, 4.4 * weight, DIRT, 0.8, ground, 0.4);
      for (let i = 0; i < 6; i++) {
        const s = (1.1 + 0.6 * this.random()) * weight;
        this.smoke.spawn(
          x + (this.random() - 0.5), y + 0.6, z + (this.random() - 0.5), (this.random() - 0.5) * 4, 10 + 13 * this.random(), (this.random() - 0.5) * 4,
          1.1 + 0.6 * this.random(), s, s * 3.2, DIRT, 0.9, ground, 0.2, 3,
          this.random() * 6.3, (this.random() - 0.5), Math.floor(this.random() * 4),
        );
      }
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2 + this.random();
        const out = (7 + 5 * this.random()) * weight;
        this.smoke.spawn(
          x + Math.cos(angle), y + 0.5, z + Math.sin(angle), Math.cos(angle) * out, 0.6, Math.sin(angle) * out,
          1.5 + 0.6 * this.random(), 2.6 * weight, 6.5 * weight, SAND, 0.55, ground, 0.2, 3,
          (this.random() - 0.5) * 0.5, (this.random() - 0.5) * 0.15, Math.floor(this.random() * 4), 0.5,
        );
      }
      this.debris(x, y + 0.2, z, Math.round(7 * weight), 13, 0.34, 0.16);
      this.burn(x, z, (8 + this.random() * 2.5) * weight);
    } else {
      this.puffs(x, y, z, 4, 3, 1.0, 0.9 * weight, 3.2 * weight, GUN_SMOKE, 0.65, NO_FLOOR, 0.8);
      this.debris(x, y, z, Math.round(5 * weight), 8, 0.3, 0.3);
    }
    this.light(x, y + 1.6, z, 60 * weight, 0.12);
  }

  /** A mech going up. The position is where it stands. */
  private kill(x: number, y: number, z: number): void {
    const cy = y + 6.5;
    // The burst stands a little toward whoever fired, so the hull does not hide the heart of it.
    const fx = x + this.away.x * 3.5;
    const fz = z + this.away.z * 3.5;
    this.flash(fx, cy, fz, 36, 0.26, FLASH, 1.8);
    this.flash(fx, cy - 1, fz, 16, 0.55, EMBER, 1.5);
    this.fireball(fx, cy, fz, 12, 5, 13, 1.1);
    this.fireball(x, cy - 3, z, 6, 3, 8, 0.8);
    this.spray(x, cy, z, 64, 44, 1.2);
    this.debris(x, cy, z, 30, 26, 0.75, 0.08);
    this.puffs(x, cy + 1, z, 14, 9, 4.4, 4, 14, BLACK_SMOKE, 0.9, NO_FLOOR, 5);
    this.puffs(x, cy - 2, z, 8, 6, 3.6, 3, 10, SOOT_SMOKE, 0.8, NO_FLOOR, 3.4);
    const ground = this.ground?.(x, z) ?? y;
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2 + this.random() * 0.4;
      const out = 16 + 9 * this.random();
      this.smoke.spawn(
        x + Math.cos(angle) * 2, ground + 0.8, z + Math.sin(angle) * 2, Math.cos(angle) * out, 1, Math.sin(angle) * out,
        1.9 + 0.7 * this.random(), 3.4, 12, SAND, 0.75, ground - 0.1, 0.3, 2.4,
        (this.random() - 0.5) * 0.5, (this.random() - 0.5) * 0.15, Math.floor(this.random() * 4), 0.5,
      );
    }
    this.burn(x, z, 26);
    this.light(x + this.away.x * 9, cy + 2, z + this.away.z * 9, 420, 0.55);
  }

  /** Dark smoke rolling off any mech whose hull plating is nearly gone, and fire in a wreck. */
  private smoulder(state: SimView, mechs: readonly GreyMech[], dt: number): void {
    this.smokeClock += dt;
    const puff = dt > 0 && this.smokeClock >= SMOKE_EVERY;
    if (puff) this.smokeClock %= SMOKE_EVERY;
    for (let m = 0; m < state.mechs.length; m++) {
      const mech = state.mechs[m];
      const drawn = mechs[m];
      if (!mech || !drawn) continue;
      const hull = mech.parts.hull;
      if (mech.alive && hull.plating / hull.maxPlating > BADLY_HURT) continue;
      // From the engine deck, behind the hunch.
      this.a.set((this.random() - 0.5) * 1.6, 4.3, 1.9 + (this.random() - 0.5)).applyMatrix4(drawn.torso.matrixWorld);
      if (!mech.alive) {
        const flicker = 0.6 + 0.4 * this.random();
        this.glowBatch.add(this.a.x, this.a.y - 0.6, this.a.z, 3.4 * flicker, 0, 0, NO_FLOOR, EMBER[0], EMBER[1], EMBER[2], 0.5 * flicker);
      }
      if (!puff) continue;
      // The mech the camera rides smokes thinly and low, so its own smoke never stands in the
      // way of the shot.
      const own = m === 0 && mech.alive;
      const size = own ? 0.7 : 1.0 + this.random() * 0.5;
      this.smoke.spawn(
        this.a.x, this.a.y, this.a.z, (this.random() - 0.5) * 2, own ? 1.5 : 4 + this.random() * 3, (this.random() - 0.5) * 2,
        own ? 1.5 : 3.2 + this.random() * 1.3, size, size * (own ? 3.4 : 4.4), this.random() < 0.6 ? BLACK_SMOKE : SOOT_SMOKE,
        own ? 0.4 : 0.8, NO_FLOOR, own ? 1.2 : 4.2, 1.6,
        this.random() * 6.3, (this.random() - 0.5) * 0.8, Math.floor(this.random() * 4),
      );
    }
  }

  private trackBeams(state: SimView): void {
    if (state.tick === this.seenTick) return;
    this.seenTick = state.tick;
    for (let i = 0; i < this.ends.length; i++) {
      const end = this.ends[i];
      const mech = state.mechs[Math.floor(i / MOUNTS)];
      const weapon = mech?.weapons[i % MOUNTS];
      if (!end) continue;
      if (!mech?.alive || !weapon || weapon.beam <= 0) {
        end.on = false;
        continue;
      }
      const { x, y, z } = weapon.beamEnd;
      if (end.on) end.from.copy(end.to);
      else end.from.set(x, y, z);
      end.to.set(x, y, z);
      end.on = true;
    }
  }

  private drawBeams(state: SimView, mechs: readonly GreyMech[], alpha: number, dt: number): void {
    this.sparkClock += dt;
    const spark = dt > 0 && this.sparkClock >= SPARK_EVERY;
    if (spark) this.sparkClock %= SPARK_EVERY;
    let n = 0;
    for (let m = 0; m < state.mechs.length; m++) {
      const mech = state.mechs[m];
      const drawn = mechs[m];
      if (!mech?.alive || !drawn) continue;
      for (let i = 0; i < mech.weapons.length; i++) {
        const weapon = mech.weapons[i];
        if (!weapon || weapon.beam <= 0 || n >= BEAMS) continue;
        const tip = this.ends[m * MOUNTS + i];
        if (!tip?.on) continue;
        drawn.torso.updateWorldMatrix(true, false);
        const a = muzzleWorld(drawn, LAYOUTS[mech.chassis], weapon.mount, this.a);
        const b = this.b.lerpVectors(tip.from, tip.to, alpha);
        n++;
        // It wavers a little, as a thing that hot would.
        const flicker = 0.82 + 0.36 * this.random();
        this.streaks.add(a.x, a.y, a.z, b.x, b.y, b.z, 0.5 * flicker, 0, 0.011, BEAM[0], BEAM[1], BEAM[2], 1.15 * flicker);
        this.streaks.add(a.x, a.y, a.z, b.x, b.y, b.z, 1.7, 0, 0.03, BEAM[0], BEAM[1], BEAM[2], 0.1 * flicker);
        // A flare where it leaves the emitter, and molten armor where it lands.
        this.glowBatch.add(a.x, a.y, a.z, 1.9 * flicker, 0, 0, NO_FLOOR, BEAM_FLARE[0], BEAM_FLARE[1], BEAM_FLARE[2], 1.1);
        this.glowBatch.add(b.x, b.y, b.z, 2.3 * flicker, 0, 0, NO_FLOOR, MOLTEN[0], MOLTEN[1], MOLTEN[2], 1.5);
        this.glowBatch.add(b.x, b.y, b.z, 5.2, 0, 0, NO_FLOOR, EMBER[0], EMBER[1], EMBER[2], 0.3 * flicker);
        if (!spark) continue;
        this.dir.subVectors(a, b).normalize();
        for (let k = 0; k < 3; k++) {
          // Back toward the gun and outward, as off a grinding wheel.
          this.sparks.spawn(
            b.x, b.y, b.z, this.dir.x * 9 + (this.random() - 0.5) * 26, 4 + this.random() * 16, this.dir.z * 9 + (this.random() - 0.5) * 26,
            0.3 + 0.5 * this.random(), 0.8 + 0.4 * this.random(),
          );
        }
        if (this.random() < 0.3) this.puffs(b.x, b.y, b.z, 1, 2, 0.8, 0.6, 2.2, HIT_SMOKE, 0.45, NO_FLOOR, 2.4);
        this.light(b.x + this.dir.x * 1.5, b.y + this.dir.y * 1.5, b.z + this.dir.z * 1.5, 22, 0.09);
      }
    }
  }

  private drawShells(state: SimView, alpha: number): void {
    let n = 0;
    for (let i = 0; i < state.projectiles.length && n < SLUGS; i++) {
      const p = state.projectiles[i];
      if (!p?.active) continue;
      const { position: to, prevPosition: from, velocity } = p;
      const x = from.x + (to.x - from.x) * alpha;
      const y = from.y + (to.y - from.y) * alpha;
      const z = from.z + (to.z - from.z) * alpha;
      const speed = Math.hypot(velocity.x, velocity.y, velocity.z) || 1;
      // How far it has flown at the moment being drawn.
      const flown = Math.max(0, p.age - (1 - alpha) * STEP_SECONDS) * speed;
      if (flown < CLEAR_OF_GUN) continue;
      const ax = velocity.x / speed;
      const ay = velocity.y / speed;
      const az = velocity.z / speed;
      const tail = Math.min(STREAK, flown - CLEAR_OF_GUN * 0.5);
      // A hot streak that narrows and cools behind the shell, and the shell itself glowing.
      this.streaks.add(x - ax * tail, y - ay * tail, z - az * tail, x + ax * 0.5, y + ay * 0.5, z + az * 0.5, 0.34, 0.99, 0.007, TRACER[0], TRACER[1], TRACER[2], 1.5);
      this.glowBatch.add(x, y, z, 1.7, 0, 0, NO_FLOOR, TRACER[0], TRACER[1], TRACER[2], 1.6);
      n++;
    }
  }
}
