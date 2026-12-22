import {
  type Camera, Color, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4, MeshBasicMaterial,
  MeshLambertMaterial, PlaneGeometry, PointLight, Quaternion, Vector3,
} from 'three';
import { DARTS, EFFECT_LIMITS, EFFECT_POOLS, EFFECT_TIMES, SHELLS } from '../../data/effects';
import { LAYOUTS } from '../../data/layout';
import { STEP_SECONDS } from '../../data/sim';
import { WEAPONS } from '../../data/weapons';
import { type BoxShape, type BrinePool, DRONE_ID, OBJECTIVE_ID, type SimEvent, type SimView } from '../../types';
import type { GreyMech } from '../mechs/greyMech';
import { muzzleWorld } from '../muzzle';
import { SpriteBatch, StreakBatch } from './sprites';
import { canvasTexture, fbm, paintPixels, smoothstep } from './stage';

/**
 * Weapon effects for the battlefield look. Smoke and dust are soft lit sprites, light is added
 * on top as glows and streaks, and hits throw sparks and fragments that fall. Every pool is a
 * fixed size and made once. The lights always exist, so nothing recompiles in a fight.
 */

const SMOKE = EFFECT_POOLS.smoke;
const GLOWS = EFFECT_POOLS.glows;
const SPARKS = EFFECT_POOLS.sparks;
const CHUNKS = EFFECT_POOLS.chunks;
const SCORCHES = EFFECT_POOLS.scorches;
const LIGHTS = EFFECT_POOLS.lights;
const BEAMS = EFFECT_POOLS.beams;
const DARTS_MAX = EFFECT_POOLS.darts;
/** Beam ends are remembered for this many mechs, with this many weapons each. */
const MECHS = 16;
const MOUNTS = 3;
const SPARK_EVERY = EFFECT_TIMES.sparkEvery;
const SMOKE_EVERY = EFFECT_TIMES.smokeEvery;
const BADLY_HURT = EFFECT_LIMITS.badlyHurt;
const CLEAR_OF_GUN = EFFECT_LIMITS.clearOfGun;
const GRAVITY = EFFECT_LIMITS.gravity;
const NO_FLOOR = -1e5;
/** Numbers kept for each dart: from, to, age. */
const D = 7;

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
const WATER = tone(0x9fb0a4);
const CONCRETE = tone(0x8f8b82);
const NOBODY = -1;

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

  /** The pumphouse and the brine, for what happens to them. Set by the view. */
  site: { objective: BoxShape | null; pools: readonly BrinePool[] } = { objective: null, pools: [] };

  private readonly smokeBatch = new SpriteBatch(SMOKE, 'smoke', 2);
  private readonly glowBatch = new SpriteBatch(EFFECT_POOLS.glowCards, 'glow', 4);
  private readonly streaks = new StreakBatch(BEAMS * 2 + EFFECT_POOLS.shells + SPARKS + DARTS_MAX, 3);
  private readonly darts = new Float32Array(DARTS_MAX * D);
  /** Whose dart each is, for moving its end when the hit is reported. */
  private readonly dartOwner = new Int16Array(DARTS_MAX).fill(NOBODY);
  private nextDart = 0;
  /** Where dead drones lie smoking: x, y, z, seconds left. */
  private readonly embers = new Float32Array(EFFECT_POOLS.embers * 4);
  private nextEmber = 0;
  private trailClock = 0;
  private dustClock = 0;
  private objectiveClock = 0;
  private blown = false;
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

  private readonly from = new Vector3();
  private readonly to = new Vector3();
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
    this.darts.fill(0);
    this.dartOwner.fill(NOBODY);
    this.embers.fill(0);
    this.trailClock = this.dustClock = this.objectiveClock = 0;
    this.blown = false;
    this.state = null;
    this.mechs = null;
  }

  /** Before `react`, so that the first events have someone to have come from. */
  see(state: SimView, mechs: readonly GreyMech[]): void {
    this.state = state;
    this.mechs = mechs;
  }

  update(state: SimView, mechs: readonly GreyMech[], alpha: number, dt: number, camera: Camera): void {
    this.state = state;
    this.mechs = mechs;
    this.smokeBatch.clear();
    this.glowBatch.clear();
    this.streaks.clear();
    this.trackBeams(state);
    this.drawBeams(state, mechs, alpha, dt);
    this.drawShells(state, alpha, dt);
    this.drawDarts(dt);
    this.smoulder(state, mechs, dt);
    this.smallThings(state, dt);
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
      case 'footfall': {
        const force = Math.min(1.3, Math.max(0.4, e.value));
        const level = this.waterAt(x, z);
        if (level !== null && y < level) this.splash(x, level, z, force);
        else this.step(x, y, z, force);
        break;
      }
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
      case 'droneDamaged':
        this.spray(x, y + 2, z, 4, 16, 0.8);
        break;
      case 'droneDestroyed':
        this.wreck(x, y, z);
        break;
      case 'objectiveDamaged':
        if (this.objectiveClock > 0) break;
        this.objectiveClock = EFFECT_TIMES.objectiveEvery;
        this.debris(x, y, z, 5, 9, 0.34, 0.22);
        this.puffs(x, y, z, 3, 2.5, 1.6, 1.2, 4.2, CONCRETE, 0.7, NO_FLOOR, 1.2);
        break;
      case 'spawn':
        this.arrive(x, y, z);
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
    const from = this.where(e.other);
    if (from) this.away.set(from.x - e.position.x, 0, from.z - e.position.z);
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

  /** Where a mech, a drone or the pumphouse stands, by unit id. */
  private where(id: number): { x: number; y: number; z: number } | undefined {
    if (id < 0) return undefined;
    if (id === OBJECTIVE_ID) return this.site.objective?.center;
    if (id >= DRONE_ID) return this.state?.drones[id - DRONE_ID]?.position;
    return this.state?.mechs[id]?.pose.position;
  }

  /** The level of the brine over a spot, or null on dry ground. */
  private waterAt(x: number, z: number): number | null {
    for (let i = 0; i < this.site.pools.length; i++) {
      const pool = this.site.pools[i];
      if (pool && (x - pool.x) ** 2 + (z - pool.z) ** 2 < pool.radius ** 2) return pool.level;
    }
    return null;
  }

  private fire(e: Readonly<SimEvent>): void {
    const { x, y, z } = e.position;
    const shooter = e.mech < DRONE_ID ? this.state?.mechs[e.mech] : undefined;
    const drone = e.mech >= DRONE_ID ? this.state?.drones[e.mech - DRONE_ID] : undefined;
    const drawn = this.mechs?.[e.mech];
    const { dir, u, v } = this;
    if (shooter) dir.set(shooter.aimPoint.x - x, shooter.aimPoint.y - y, shooter.aimPoint.z - z);
    else if (drone) {
      const level = Math.cos(drone.aimPitch);
      dir.set(-Math.sin(drone.aimYaw) * level, Math.sin(drone.aimPitch), -Math.cos(drone.aimYaw) * level);
    } else dir.set(0, 0, -1);
    const reach = dir.length();
    if (reach < 1e-3) dir.set(0, 0, -1);
    dir.normalize();
    // Whichever arm's gun it was is thrown back.
    if (drawn && (e.part === 'leftArm' || e.part === 'rightArm') && (e.weapon === 'deckGun' || e.weapon === 'needleArray')) {
      drawn.kick(e.part === 'leftArm' ? 0 : 1);
    }
    switch (e.weapon) {
      case 'arcCutter':
        this.flash(x, y, z, 2.6, 0.07, BEAM_FLARE, 1);
        return;
      case 'needleArray':
        this.flash(x, y, z, 2.6, 0.07, BEAM_FLARE, 0.9);
        this.volley(e.mech, x, y, z, Math.min(reach > 1e-3 ? reach : WEAPONS.needleArray.range, WEAPONS.needleArray.range));
        return;
      // A stream fires many times a second, so it gets a flicker and nothing that lasts.
      case 'rivetGun':
        this.glows.spawn(x, y, z, 0, 0, 0, 0.05, 1.3, 1.7, FLASH, 0.9, NO_FLOOR, 0, 0, 0, 0, 0);
        return;
      case 'lightRivetGun':
        this.glows.spawn(x, y, z, 0, 0, 0, 0.05, 0.9, 1.1, EMBER, 1.1, NO_FLOOR, 0, 0, 0, 0, 0);
        return;
      case 'lightDeckGun':
        this.flash(x, y, z, 3.6, 0.09, FLASH, 1.2);
        this.puffs(x, y, z, 3, 3, 1.0, 0.8, 2.6, GUN_SMOKE, 0.5, NO_FLOOR, 0.6);
        return;
      case 'flareRack':
        this.flash(x, y, z, 2.6, 0.08, EMBER, 1.1);
        this.puffs(x, y, z, 2, 3, 1.1, 0.9, 3.4, GUN_SMOKE, 0.55, NO_FLOOR, 1.4);
        return;
      case 'depthMortar':
        this.flash(x, y + 0.5, z, 7, 0.14, FLASH, 1.4);
        this.puffs(x, y + 0.6, z, 8, 5, 1.8, 1.4, 5, GUN_SMOKE, 0.6, NO_FLOOR, 1.8);
        this.light(x, y + 2, z, 60, 0.15);
        return;
      default:
        break;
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
  }

  private hit(e: Readonly<SimEvent>): void {
    const { x, y, z } = e.position;
    const weight = Math.min(1.4, Math.max(0.45, Math.sqrt(e.value / 30)));
    if (e.weapon === 'needleArray') this.retarget(e.other, x, y, z);
    if (e.weapon === 'depthMortar') {
      this.blast(x, y, z);
      return;
    }
    // A rivet: a couple of sparks, or a spit of dirt, and no more.
    if (e.weapon === 'rivetGun' || e.weapon === 'lightRivetGun') {
      this.spray(x, y, z, 3, 16, 0.8);
      if (e.part === null) this.puffs(x, y, z, 1, 1.5, 0.6, 0.5, 1.8, DIRT, 0.6, NO_FLOOR, 0.8);
      return;
    }
    const water = this.waterAt(x, z);
    if (e.part === null && water !== null && y < water + 0.6) {
      this.splash(x, water, z, weight * 1.3);
      return;
    }
    if (e.mech === OBJECTIVE_ID) {
      this.flash(x, y, z, 4 * weight, 0.09, FLASH, 1.3);
      this.spray(x, y, z, Math.round(6 * weight), 20, 0.9);
      this.debris(x, y, z, Math.round(6 * weight), 11, 0.34, 0.3);
      this.puffs(x, y, z, 4, 3, 1.3, 1.1 * weight, 4 * weight, CONCRETE, 0.75, NO_FLOOR, 1.2);
      this.light(x + this.away.x * 3, y + 1, z + this.away.z * 3, 40 * weight, 0.12);
      return;
    }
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

  /** A spread of darts from the gun toward the aim. */
  private volley(owner: number, x: number, y: number, z: number, reach: number): void {
    const { dir, u, v } = this;
    u.crossVectors(dir, UP).normalize();
    v.crossVectors(dir, u);
    for (let i = 0; i < DARTS.count; i++) {
      const n = this.nextDart;
      this.nextDart = (n + 1) % DARTS_MAX;
      const a = (this.random() - 0.5) * 2 * DARTS.scatter;
      const b = (this.random() - 0.5) * 2 * DARTS.scatter;
      const d = this.darts;
      d[n * D] = x;
      d[n * D + 1] = y;
      d[n * D + 2] = z;
      d[n * D + 3] = x + dir.x * reach + u.x * a + v.x * b;
      d[n * D + 4] = y + dir.y * reach + u.y * a + v.y * b;
      d[n * D + 5] = z + dir.z * reach + u.z * a + v.z * b;
      // Negative age waits its turn. Zero marks a free slot, so the first starts just after.
      d[n * D + 6] = -i * DARTS.spacing - 1e-6;
      this.dartOwner[n] = owner;
    }
  }

  /** The hit was reported: darts just fired by `owner` end there. */
  private retarget(owner: number, x: number, y: number, z: number): void {
    const d = this.darts;
    for (let n = 0; n < DARTS_MAX; n++) {
      const age = d[n * D + 6] ?? 0;
      if (this.dartOwner[n] !== owner || age === 0 || age > DARTS.spacing) continue;
      d[n * D + 3] = x + (this.random() - 0.5) * DARTS.scatter;
      d[n * D + 4] = y + (this.random() - 0.5) * DARTS.scatter;
      d[n * D + 5] = z + (this.random() - 0.5) * DARTS.scatter;
    }
  }

  private drawDarts(dt: number): void {
    const d = this.darts;
    const [r, g, b] = DARTS.color;
    for (let n = 0; n < DARTS_MAX; n++) {
      const i = n * D;
      let age = d[i + 6] ?? 0;
      if (age === 0) continue;
      age += dt;
      if (age === 0) age = 1e-6;
      d[i + 6] = age;
      if (age < 0) continue;
      this.from.set(d[i] ?? 0, d[i + 1] ?? 0, d[i + 2] ?? 0);
      this.to.set(d[i + 3] ?? 0, d[i + 4] ?? 0, d[i + 5] ?? 0);
      const length = this.from.distanceTo(this.to) || 1;
      const head = age * DARTS.speed;
      if (head - DARTS.length > length) {
        d[i + 6] = 0;
        continue;
      }
      const at = this.a.lerpVectors(this.from, this.to, Math.min(1, head / length));
      const tail = this.b.lerpVectors(this.from, this.to, Math.max(0, head - DARTS.length) / length);
      this.streaks.add(tail.x, tail.y, tail.z, at.x, at.y, at.z, DARTS.width, 0.8, DARTS.pin, r, g, b, 1.8);
      if (head < length) this.glowBatch.add(at.x, at.y, at.z, 0.7, 0, 0, NO_FLOOR, r, g, b, 1.2);
    }
  }

  /** A mortar shell landing: a tall fireball, and dust thrown out to the edge of the splash. */
  private blast(x: number, y: number, z: number): void {
    const reach = WEAPONS.depthMortar.kind === 'arc' ? WEAPONS.depthMortar.splashRadius : 12;
    const ground = this.ground?.(x, z) ?? y;
    this.flash(x, y + 2, z, reach * 2.2, 0.2, FLASH, 1.7);
    this.flash(x, y + 1.5, z, reach, 0.45, EMBER, 1.4);
    this.fireball(x, y + 2, z, 9, 3.5, 8, 0.8);
    this.spray(x, y + 0.5, z, 40, 34, 1.1);
    this.debris(x, y + 0.5, z, 20, 20, 0.55, 0.12);
    this.puffs(x, y + 1, z, 10, 7, 3.2, 2.6, 9, BLACK_SMOKE, 0.85, NO_FLOOR, 3);
    // A ring that runs out to about the splash radius and stops there.
    for (let i = 0; i < 20; i++) {
      const angle = (i / 20) * Math.PI * 2 + this.random() * 0.25;
      const out = reach * (2.2 + 0.5 * this.random());
      this.smoke.spawn(
        x + Math.cos(angle) * 1.5, ground + 0.7, z + Math.sin(angle) * 1.5, Math.cos(angle) * out, 0.7, Math.sin(angle) * out,
        1.7 + 0.6 * this.random(), 2.6, 6.5, SAND, 0.7, ground - 0.1, 0.25, 2.4,
        (this.random() - 0.5) * 0.5, (this.random() - 0.5) * 0.15, Math.floor(this.random() * 4), 0.5,
      );
    }
    this.burn(x, z, reach * 1.4);
    this.light(x, y + 4, z, 300, 0.4);
  }

  /** A drone going up: a small kill, and a heap that smokes for a while. */
  private wreck(x: number, y: number, z: number): void {
    const cy = y + 2;
    this.flash(x, cy, z, 11, 0.16, FLASH, 1.6);
    this.flash(x, cy, z, 5, 0.35, EMBER, 1.2);
    this.fireball(x, cy, z, 6, 2, 5, 0.7);
    this.spray(x, cy, z, 26, 26, 1);
    this.debris(x, cy, z, 12, 15, 0.45, 0.09);
    this.puffs(x, cy, z, 7, 4, 2.4, 1.6, 6, BLACK_SMOKE, 0.85, NO_FLOOR, 3);
    this.burn(x, z, 7);
    this.light(x, cy + 1, z, 110, 0.3);
    const n = this.nextEmber;
    this.nextEmber = (n + 1) % EFFECT_POOLS.embers;
    this.embers[n * 4] = x;
    this.embers[n * 4 + 1] = y + 1.2;
    this.embers[n * 4 + 2] = z;
    this.embers[n * 4 + 3] = EFFECT_TIMES.emberSeconds;
  }

  /** Something joining the fight kicks up dust. */
  private arrive(x: number, y: number, z: number): void {
    this.puffs(x, y + 1, z, 8, 5, 2.4, 3, 9, SAND, 0.6, y - 0.1, 0.4);
  }

  /** Water thrown up out of a pool. */
  private splash(x: number, level: number, z: number, force: number): void {
    for (let i = 0; i < 8; i++) {
      const angle = this.random() * Math.PI * 2;
      const out = (2 + 4 * this.random()) * force;
      this.smoke.spawn(
        x + Math.cos(angle), level + 0.3, z + Math.sin(angle), Math.cos(angle) * out, (3 + 7 * this.random()) * force, Math.sin(angle) * out,
        0.6 + 0.4 * this.random(), 0.8 * force, 3.2 * force, WATER, 0.7, level, -4, 3,
        this.random() * 6.3, (this.random() - 0.5), Math.floor(this.random() * 4),
      );
    }
  }

  /** Dust under the sleds, smoke off hurt drones, wrecks and a hurt pumphouse, and its end. */
  private smallThings(state: SimView, dt: number): void {
    this.objectiveClock = Math.max(0, this.objectiveClock - dt);
    this.dustClock += dt;
    const dust = dt > 0 && this.dustClock >= EFFECT_TIMES.dustEvery;
    if (dust) this.dustClock %= EFFECT_TIMES.dustEvery;
    for (let i = 0; i < state.drones.length; i++) {
      const drone = state.drones[i];
      if (!drone?.alive || !dust) continue;
      const { x, y, z } = drone.position;
      if (drone.kind === 'skimmer') {
        const fast = Math.min(1, Math.abs(drone.speed) / 20);
        const water = this.waterAt(x, z);
        const floor = water !== null && y < water ? water : y;
        this.smoke.spawn(
          x + (this.random() - 0.5) * 2.5, floor + 0.4, z + (this.random() - 0.5) * 2.5,
          (this.random() - 0.5) * 6, 0.6, (this.random() - 0.5) * 6, 0.9 + this.random() * 0.6, 1.6, 4 + 3 * fast,
          floor > y ? WATER : SAND, 0.3 + 0.25 * fast, floor - 0.1, 0.2, 2.5, this.random() * 6.3, 0.3, Math.floor(this.random() * 4), 0.45,
        );
      }
      if (drone.health < drone.maxHealth * EFFECT_LIMITS.droneHurt) {
        this.smoke.spawn(x, y + 2.6, z, (this.random() - 0.5), 2.5, (this.random() - 0.5), 1.4, 0.6, 2.6, BLACK_SMOKE, 0.6, NO_FLOOR, 2, 1.6, this.random() * 6.3, 0.4, Math.floor(this.random() * 4));
      }
    }
    for (let n = 0; n < EFFECT_POOLS.embers; n++) {
      const left = this.embers[n * 4 + 3] ?? 0;
      if (left <= 0) continue;
      this.embers[n * 4 + 3] = left - dt;
      const x = this.embers[n * 4] ?? 0;
      const y = this.embers[n * 4 + 1] ?? 0;
      const z = this.embers[n * 4 + 2] ?? 0;
      const flicker = 0.6 + 0.4 * this.random();
      this.glowBatch.add(x, y - 0.4, z, 2.2 * flicker, 0, 0, NO_FLOOR, EMBER[0], EMBER[1], EMBER[2], 0.5 * flicker * Math.min(1, left / 2));
      if (dust) {
        this.smoke.spawn(x, y, z, (this.random() - 0.5), 2.5 + this.random() * 2, (this.random() - 0.5), 2.2, 0.8, 3.6, BLACK_SMOKE, 0.7, NO_FLOOR, 2.6, 1.6, this.random() * 6.3, 0.4, Math.floor(this.random() * 4));
      }
    }
    this.objective(state, dust);
  }

  private objective(state: SimView, puff: boolean): void {
    const box = this.site.objective;
    const { objectiveHealth: health, objectiveMaxHealth: max } = state.mission;
    if (!box || max <= 0) return;
    const share = health / max;
    const top = box.center.y + box.half.y;
    if (share <= 0 && !this.blown) {
      this.blown = true;
      for (let i = 0; i < 5; i++) {
        const x = box.center.x + (i - 2) * box.half.x * 0.42;
        const z = box.center.z + (this.random() - 0.5) * box.half.z;
        const y = box.center.y + this.random() * box.half.y * 0.6;
        this.away.set(0, 0, 0);
        this.flash(x, y + 3, z, 20, 0.3 + i * 0.06, FLASH, 1.5);
        this.fireball(x, y + 3, z, 7, 4, 11, 1.2 + i * 0.1);
        this.spray(x, y + 3, z, 30, 34, 1.1);
        this.debris(x, y + 3, z, 12, 22, 0.8, 0.2);
        this.puffs(x, y + 4, z, 8, 7, 5, 4, 14, BLACK_SMOKE, 0.9, NO_FLOOR, 4.5);
      }
      this.light(box.center.x, top + 4, box.center.z, 500, 0.7);
    }
    if (!puff || share >= EFFECT_LIMITS.objectiveHurt) return;
    const heavy = share <= 0 ? 3 : 1;
    for (let i = 0; i < heavy; i++) {
      const x = box.center.x + (this.random() - 0.5) * box.half.x * (share <= 0 ? 1.6 : 0.5);
      const z = box.center.z + (this.random() - 0.5) * box.half.z;
      this.smoke.spawn(x, top - 0.5, z, 0, 4 + this.random() * 2, 0, 4 + this.random(), 2.2, 9, this.random() < 0.6 ? BLACK_SMOKE : SOOT_SMOKE, 0.75, NO_FLOOR, 3.5, 1.4, this.random() * 6.3, 0.3, Math.floor(this.random() * 4));
      if (share <= 0) this.glowBatch.add(x, top, z, 5 * (0.6 + 0.4 * this.random()), 0, 0, NO_FLOOR, EMBER[0], EMBER[1], EMBER[2], 0.5);
    }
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
      const s = LAYOUTS[mech.chassis].eye.y / LAYOUTS.trawler.eye.y;
      this.a.set((this.random() - 0.5) * 1.6 * s, 4.3 * s, (1.9 + (this.random() - 0.5)) * s).applyMatrix4(drawn.torso.matrixWorld);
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

  private drawShells(state: SimView, alpha: number, dt: number): void {
    this.trailClock += dt;
    const trail = dt > 0 && this.trailClock >= EFFECT_TIMES.trailEvery;
    if (trail) this.trailClock %= EFFECT_TIMES.trailEvery;
    let n = 0;
    for (let i = 0; i < state.projectiles.length && n < EFFECT_POOLS.shells; i++) {
      const p = state.projectiles[i];
      if (!p?.active) continue;
      const look = SHELLS[p.weapon];
      if (!look) continue;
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
      const tail = Math.min(look.streak, flown - CLEAR_OF_GUN * 0.5);
      const [r, g, b] = look.color;
      // A hot streak that narrows and cools behind the shell, and the shell itself glowing.
      this.streaks.add(x - ax * tail, y - ay * tail, z - az * tail, x + ax * 0.5, y + ay * 0.5, z + az * 0.5, look.width, 0.99, look.pin, r, g, b, look.gain);
      this.glowBatch.add(x, y, z, look.glow, 0, 0, NO_FLOOR, r, g, b, 1.6);
      n++;
      if (!trail || look.trail === 'none') continue;
      const flare = look.trail === 'flare';
      this.smoke.spawn(
        x - ax * 1.2, y - ay * 1.2, z - az * 1.2, (this.random() - 0.5) * 1.5, (this.random() - 0.5) * 1.5, (this.random() - 0.5) * 1.5,
        flare ? 0.9 + this.random() * 0.5 : 1.5, flare ? 0.55 : 0.9, flare ? 2.6 : 3.6, flare ? GUN_SMOKE : HIT_SMOKE, flare ? 0.6 : 0.5,
        NO_FLOOR, 0.7, 1.5, this.random() * 6.3, (this.random() - 0.5), Math.floor(this.random() * 4),
      );
    }
  }
}
