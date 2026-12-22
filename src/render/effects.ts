import {
  AdditiveBlending, BoxGeometry, Color, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh, Matrix4,
  type Material, MeshBasicMaterial, MeshLambertMaterial, Quaternion, Vector3,
} from 'three';
import { LAYOUTS } from '../data/layout';
import { STEP_SECONDS } from '../data/sim';
import type { EventReader, MountId, SimEvent, SimView } from '../types';
import type { GreyMech } from './mechs/greyMech';
import { muzzleWorld } from './muzzle';

const BEAMS = 12;
const SLUGS = 48;
const FLASHES = 48;
const PUFFS = 256;
/** Beam ends are remembered for this many mechs, with this many weapons each. */
const MECHS = 16;
const MOUNTS = 3;
/** Seconds between sparks where a beam ends. */
const SPARK_EVERY = 0.07;
/** Seconds between puffs of smoke from a mech that is badly hurt, and how little hull plating counts as that. */
const SMOKE_EVERY = 0.08;
const BADLY_HURT = 0.35;
/** A slug isn't drawn until it is this far out. Right at the gun it would fill the cockpit view. */
const CLEAR_OF_GUN = 7;
/** Longest streak behind a slug, meters. */
const TRACER = 12;

const FORWARD = new Vector3(0, 0, 1);

/** Short-lived blobs in one instanced mesh. When full, the oldest goes. */
class Particles {
  readonly mesh: InstancedMesh;
  private readonly position: Float32Array;
  private readonly velocity: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly from: Float32Array;
  private readonly to: Float32Array;
  private readonly color: Color[];
  private next = 0;
  private readonly matrix = new Matrix4();

  /** `rise` is how fast a long-lived puff drifts up and downwind, m/s. Short-lived ones barely move. */
  constructor(
    private readonly size: number, material: Material, private readonly drag: number, detail = 0,
    private readonly rise = 0,
  ) {
    this.mesh = instanced(new IcosahedronGeometry(0.5, detail), material, size);
    this.position = new Float32Array(size * 3);
    this.velocity = new Float32Array(size * 3);
    this.age = new Float32Array(size);
    this.life = new Float32Array(size);
    this.from = new Float32Array(size);
    this.to = new Float32Array(size);
    this.color = Array.from({ length: size }, () => new Color());
    for (let i = 0; i < size; i++) this.mesh.setColorAt(i, this.color[i] as Color);
  }

  /** Grows from `from` to `to` meters across, then shrinks away. */
  spawn(
    x: number, y: number, z: number, vx: number, vy: number, vz: number,
    life: number, from: number, to: number, color: number,
  ): void {
    const i = this.next;
    this.next = (i + 1) % this.size;
    this.position[i * 3] = x;
    this.position[i * 3 + 1] = y;
    this.position[i * 3 + 2] = z;
    this.velocity[i * 3] = vx;
    this.velocity[i * 3 + 1] = vy;
    this.velocity[i * 3 + 2] = vz;
    this.age[i] = 0;
    this.life[i] = life;
    this.from[i] = from;
    this.to[i] = to;
    this.color[i]?.setHex(color);
  }

  update(dt: number): void {
    const { position, velocity, age, life, matrix, mesh } = this;
    const slow = Math.exp(-this.drag * dt);
    let shown = 0;
    for (let i = 0; i < this.size; i++) {
      const span = life[i] ?? 0;
      const now = (age[i] ?? 0) + dt;
      age[i] = now;
      if (now >= span) {
        life[i] = 0;
        continue;
      }
      for (let k = 0; k < 3; k++) {
        const v = (velocity[i * 3 + k] ?? 0) * slow;
        velocity[i * 3 + k] = v;
        position[i * 3 + k] = (position[i * 3 + k] ?? 0) + v * dt;
      }
      if (this.rise > 0) {
        const up = this.rise * Math.min(1, span / 3) * dt;
        position[i * 3] = (position[i * 3] ?? 0) + up * 0.45;
        position[i * 3 + 1] = (position[i * 3 + 1] ?? 0) + up;
      }
      const t = now / span;
      const grown = (this.from[i] ?? 0) + ((this.to[i] ?? 0) - (this.from[i] ?? 0)) * Math.min(1, t * 2);
      const size = grown * (t < 0.6 ? 1 : (1 - t) / 0.4);
      matrix.makeScale(size, size, size);
      matrix.setPosition(position[i * 3] ?? 0, position[i * 3 + 1] ?? 0, position[i * 3 + 2] ?? 0);
      mesh.setMatrixAt(shown, matrix);
      mesh.setColorAt(shown, this.color[i] as Color);
      shown++;
    }
    mesh.count = shown;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  reset(): void {
    this.life.fill(0);
    this.mesh.count = 0;
  }
}

const instanced = (geometry: BoxGeometry | IcosahedronGeometry, material: Material, size: number): InstancedMesh => {
  const mesh = new InstancedMesh(geometry, material, size);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  // The bounds would have to be worked out again every frame.
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
};

/** Beams, slugs, flashes, impacts and dust. Everything is made once and reused. No lights. */
export class Effects {
  readonly group = new Group();
  private readonly beamCore = instanced(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: 0xeaffff }), BEAMS);
  private readonly beamSheath = instanced(
    new BoxGeometry(1, 1, 1),
    new MeshBasicMaterial({ color: 0x0f7f9c, transparent: true, opacity: 0.6, depthWrite: false }),
    BEAMS,
  );
  /** A wide soft glow round each beam. Only the battlefield look draws it. */
  private readonly beamHalo = instanced(
    new BoxGeometry(1, 1, 1),
    new MeshBasicMaterial({ color: 0x1f6bff, transparent: true, opacity: 0.1, blending: AdditiveBlending, depthWrite: false, toneMapped: false }),
    BEAMS,
  );
  private readonly slugs = instanced(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: 0x1f1b17 }), SLUGS);
  private readonly tracers = instanced(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ color: 0xff9d2e }), SLUGS);
  private readonly flashes = new Particles(FLASHES, new MeshBasicMaterial(), 6);
  private readonly puffs: Particles;
  /** Each beam's end after the last two steps seen, so it can be drawn in between. */
  private readonly ends = Array.from({ length: MECHS * MOUNTS }, () => ({ on: false, from: new Vector3(), to: new Vector3() }));
  private seenTick = -1;
  private sparkClock = 0;
  private smokeClock = 0;
  private seed = 1;

  private readonly matrix = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly mid = new Vector3();
  private readonly along = new Vector3();
  private readonly scale = new Vector3();

  /** `war` is the battlefield look: light that adds up, glow round the beams, sparks, dirt and smoke. */
  constructor(private readonly war = false) {
    // Rounder puffs for the battlefield look, where smoke hangs about.
    this.puffs = new Particles(PUFFS, new MeshLambertMaterial({ transparent: true, opacity: war ? 0.5 : 0.7, depthWrite: false }), 2.5, war ? 1 : 0, war ? 4.5 : 0);
    this.group.add(this.beamCore, this.beamSheath, this.slugs, this.tracers, this.flashes.mesh, this.puffs.mesh);
    if (!war) return;
    this.group.add(this.beamHalo);
    const core = this.beamCore.material as MeshBasicMaterial;
    const sheath = this.beamSheath.material as MeshBasicMaterial;
    const tracer = this.tracers.material as MeshBasicMaterial;
    const flash = this.flashes.mesh.material as MeshBasicMaterial;
    core.color.setHex(0xf4ffff);
    sheath.color.setHex(0x2fb4ff);
    sheath.opacity = 0.6;
    tracer.color.setHex(0xffdf9c);
    flash.transparent = true;
    flash.depthWrite = false;
    sheath.blending = flash.blending = AdditiveBlending;
    core.toneMapped = sheath.toneMapped = tracer.toneMapped = flash.toneMapped = false;
  }

  reset(): void {
    this.flashes.reset();
    this.puffs.reset();
    this.beamCore.count = this.beamSheath.count = this.beamHalo.count = this.slugs.count = this.tracers.count = 0;
    this.sparkClock = 0;
    this.smokeClock = 0;
    this.seenTick = -1;
    for (const end of this.ends) end.on = false;
  }

  handle(events: EventReader): void {
    for (let i = 0; i < events.length; i++) this.react(events.at(i));
  }

  update(state: SimView, mechs: readonly GreyMech[], alpha: number, dt: number): void {
    this.trackBeams(state);
    this.drawBeams(state, mechs, alpha, dt);
    this.drawSlugs(state, alpha);
    if (this.war) this.smoulder(state, mechs, dt);
    this.flashes.update(dt);
    this.puffs.update(dt);
  }

  /** Dark smoke rolling off any mech whose hull plating is nearly gone, and off wrecks. */
  private smoulder(state: SimView, mechs: readonly GreyMech[], dt: number): void {
    this.smokeClock += dt;
    if (dt <= 0 || this.smokeClock < SMOKE_EVERY) return;
    this.smokeClock %= SMOKE_EVERY;
    for (let m = 0; m < state.mechs.length; m++) {
      const mech = state.mechs[m];
      const drawn = mechs[m];
      if (!mech || !drawn) continue;
      const hull = mech.parts.hull;
      if (mech.alive && hull.plating / hull.maxPlating > BADLY_HURT) continue;
      drawn.torso.getWorldPosition(this.a);
      this.puffs.spawn(
        this.a.x + (this.random() - 0.5) * 2, this.a.y + 3 + this.random(), this.a.z + (this.random() - 0.5) * 2,
        1.5 + this.random() * 2, 7 + this.random() * 5, (this.random() - 0.5) * 2,
        3.4 + this.random() * 1.4, 0.9, 2.6 + this.random() * 1.8, this.random() < 0.5 ? 0x2a2725 : 0x3b3733,
      );
    }
  }

  /** Bright bits thrown out from a hit. */
  private sparks(x: number, y: number, z: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = this.random() * Math.PI * 2;
      const out = 14 + 22 * this.random();
      this.flashes.spawn(x, y, z, Math.cos(angle) * out, 10 + 26 * this.random(), Math.sin(angle) * out, 0.3 + 0.25 * this.random(), 0.4, 0.14, 0xffcf7a);
    }
  }

  /** The battlefield look's own answer to an event. False leaves it to the plain one. */
  private reactWar(e: Readonly<SimEvent>): boolean {
    const { x, y, z } = e.position;
    switch (e.kind) {
      case 'footfall':
        this.burst(x, y + 0.3, z, 9, 5, 1.1, 0.6 + 2 * e.value, 0x7a7060, 0.15);
        return true;
      case 'fire':
        if (e.weapon === 'deckGun') {
          this.flash(x, y, z, 5.5, 0.09);
          this.burst(x, y, z, 10, 5, 1.4, 2.4, 0x5a554e, 0.5);
        } else this.flash(x, y, z, 2.2, 0.07);
        return true;
      case 'impact':
        this.flash(x, y, z, 4.5, 0.12);
        this.sparks(x, y, z, 10);
        this.burst(x, y, z, 10, 11, 1.0, 2.6, 0x5d5346, 0.9);
        this.burst(x, y, z, 6, 4, 1.7, 3.4, 0x242120, 0.9);
        return true;
      default:
        return false;
    }
  }

  private react(e: Readonly<SimEvent>): void {
    if (this.war && this.reactWar(e)) return;
    const { x, y, z } = e.position;
    switch (e.kind) {
      case 'footfall':
        this.burst(x, y + 0.3, z, 7, 5, 0.9, 0.5 + 1.8 * e.value, 0x9a8c72, 0.15);
        break;
      case 'fire':
        if (e.weapon === 'deckGun') {
          this.flash(x, y, z, 3.6, 0.1);
          this.burst(x, y, z, 6, 4, 0.8, 1.6, 0x6f6a63, 0.5);
        } else this.flash(x, y, z, 1.4, 0.08);
        break;
      case 'impact':
        this.flash(x, y, z, 4.5, 0.14);
        this.burst(x, y, z, 14, 13, 0.9, 2.4, 0x4a423a, 0.7);
        break;
      case 'platingBroken':
        this.burst(x, y, z, 10, 10, 0.9, 0.9, 0x3b3631, 0.8);
        break;
      case 'partDestroyed':
        this.flash(x, y, z, 5, 0.18);
        this.burst(x, y, z, 24, 12, 1.4, 2.2, 0x2f2a26, 0.8);
        break;
      case 'mechDestroyed':
        this.flash(x, y + 7, z, 10, 0.3);
        this.burst(x, y + 6, z, 60, 16, 2.2, 3.4, 0x2b2724, 0.9);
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

  private flash(x: number, y: number, z: number, size: number, life: number): void {
    this.flashes.spawn(x, y, z, 0, 0, 0, life, size * 0.6, size, 0xffd26a);
    this.flashes.spawn(x, y, z, 0, 0, 0, life * 0.7, size * 0.3, size * 0.55, 0xfffbe8);
  }

  private burst(
    x: number, y: number, z: number, count: number, speed: number,
    life: number, size: number, color: number, lift: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = this.random() * Math.PI * 2;
      const out = speed * (0.4 + 0.6 * this.random());
      this.puffs.spawn(
        x, y, z,
        Math.cos(angle) * out, speed * lift * this.random(), Math.sin(angle) * out,
        life * (0.6 + 0.4 * this.random()), size * 0.35, size * (0.6 + 0.4 * this.random()), color,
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
    const spark = this.sparkClock >= SPARK_EVERY;
    if (spark) this.sparkClock %= SPARK_EVERY;
    let n = 0;
    for (let m = 0; m < state.mechs.length; m++) {
      const mech = state.mechs[m];
      const drawn = mechs[m];
      if (!mech?.alive || !drawn) continue;
      for (let i = 0; i < mech.weapons.length; i++) {
        const weapon = mech.weapons[i];
        if (!weapon || weapon.beam <= 0 || n >= BEAMS) continue;
        this.muzzle(drawn, mech.chassis, weapon.mount, this.a);
        const tip = this.ends[m * MOUNTS + i];
        if (!tip?.on) continue;
        const end = this.b.lerpVectors(tip.from, tip.to, alpha);
        this.stretch(this.a, this.b, this.war ? 0.08 : 0.12, this.beamCore, n);
        this.stretch(this.a, this.b, this.war ? 0.22 : 0.32, this.beamSheath, n);
        if (this.war) this.stretch(this.a, this.b, 0.42, this.beamHalo, n);
        n++;
        if (spark && dt > 0) {
          if (this.war) this.sparks(end.x, end.y, end.z, 2);
          this.flash(end.x, end.y, end.z, this.war ? 1.0 : 1.6, 0.09);
          this.burst(end.x, end.y, end.z, 1, 6, 0.4, 0.6, 0x4a433c, 0.8);
        }
      }
    }
    this.beamCore.count = this.beamSheath.count = n;
    this.beamCore.instanceMatrix.needsUpdate = this.beamSheath.instanceMatrix.needsUpdate = true;
    if (this.war) {
      this.beamHalo.count = n;
      this.beamHalo.instanceMatrix.needsUpdate = true;
    }
  }

  private muzzle(mech: GreyMech, chassis: keyof typeof LAYOUTS, mount: MountId, out: Vector3): void {
    mech.torso.updateWorldMatrix(true, false);
    muzzleWorld(mech, LAYOUTS[chassis], mount, out);
  }

  private drawSlugs(state: SimView, alpha: number): void {
    let n = 0;
    for (let i = 0; i < state.projectiles.length && n < SLUGS; i++) {
      const p = state.projectiles[i];
      if (!p?.active) continue;
      const { position: to, prevPosition: from, velocity } = p;
      this.a.set(
        from.x + (to.x - from.x) * alpha,
        from.y + (to.y - from.y) * alpha,
        from.z + (to.z - from.z) * alpha,
      );
      const speed = Math.hypot(velocity.x, velocity.y, velocity.z) || 1;
      // How far it has flown at the moment being drawn.
      const flown = Math.max(0, p.age - (1 - alpha) * STEP_SECONDS) * speed;
      if (flown < CLEAR_OF_GUN) continue;
      this.along.set(velocity.x / speed, velocity.y / speed, velocity.z / speed);
      this.b.copy(this.a).addScaledVector(this.along, 1.8);
      this.stretch(this.a, this.b, this.war ? 0.28 : 0.4, this.slugs, n);
      this.b.copy(this.a).addScaledVector(this.along, -Math.min(TRACER, flown - CLEAR_OF_GUN));
      this.stretch(this.b, this.a, this.war ? 0.11 : 0.22, this.tracers, n);
      n++;
    }
    this.slugs.count = this.tracers.count = n;
    this.slugs.instanceMatrix.needsUpdate = this.tracers.instanceMatrix.needsUpdate = true;
  }

  /** A unit box stretched from one point to another. */
  private stretch(from: Vector3, to: Vector3, width: number, mesh: InstancedMesh, index: number): void {
    const { mid, turn, scale, matrix } = this;
    mid.subVectors(to, from);
    const length = mid.length();
    if (length > 1e-6) turn.setFromUnitVectors(FORWARD, mid.divideScalar(length));
    else turn.identity();
    scale.set(width, width, Math.max(1e-3, length));
    mid.addVectors(from, to).multiplyScalar(0.5);
    mesh.setMatrixAt(index, matrix.compose(mid, turn, scale));
  }
}
