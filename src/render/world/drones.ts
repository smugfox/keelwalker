/**
 * Draws every drone in the state with one instanced mesh per moving piece, so drones arriving in
 * the middle of a fight make nothing new and cost no extra draw calls.
 */
import {
  type BufferGeometry, DynamicDrawUsage, Euler, Group, InstancedMesh, type Material, Matrix4, MeshBasicMaterial,
  Quaternion, Vector3,
} from 'three';
import { DRONES } from '../../data/drones';
import type { ReadonlyDeep, DroneState, SimView } from '../../types';
import { BARREL_HEIGHT, type DroneShapes, droneShapes } from './droneShapes';

/** Most of one kind that can be drawn. The mission has nine drones in all. */
const CAPACITY = 32;
const UP = new Vector3(0, 1, 0);
/** A sled rides up and down this much, meters, this many radians a second. */
const BOB = 0.14;
const BOB_RATE = 2.6;

const lerpAngle = (a: number, b: number, t: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

export class Drones {
  readonly group = new Group();
  private readonly shapes: DroneShapes = droneShapes();
  private readonly glow = new MeshBasicMaterial({ vertexColors: true });
  private readonly skimmer: InstancedMesh[];
  private readonly crawler: InstancedMesh[];
  private readonly wrecks: InstancedMesh[];
  private seconds = 0;

  private readonly at = new Vector3();
  private readonly normal = new Vector3();
  private readonly one = new Vector3(1, 1, 1);
  private readonly tilt = new Quaternion();
  private readonly turn = new Quaternion();
  private readonly euler = new Euler(0, 0, 0, 'YXZ');
  private readonly matrix = new Matrix4();
  private readonly part = new Matrix4();

  constructor(private readonly paint: Material, private readonly heightAt: (x: number, z: number) => number) {
    const { skimmer, crawler } = this.shapes;
    const make = (geometry: BufferGeometry, material: Material): InstancedMesh => {
      const mesh = new InstancedMesh(geometry, material, CAPACITY);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      // The bounds would have to be worked out again every frame.
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = material !== this.glow;
      mesh.count = 0;
      this.group.add(mesh);
      return mesh;
    };
    this.skimmer = [make(skimmer.hull, paint), make(skimmer.gun, paint), make(skimmer.glow, this.glow)];
    this.crawler = [make(crawler.hull, paint), make(crawler.turret, paint), make(crawler.barrel, paint), make(crawler.glow, this.glow)];
    this.wrecks = [make(skimmer.wreck, paint), make(crawler.wreck, paint)];
  }

  update(state: SimView, alpha: number, dt: number): void {
    this.seconds += dt;
    let skimmers = 0;
    let crawlers = 0;
    let deadSkimmers = 0;
    let deadCrawlers = 0;
    for (let i = 0; i < state.drones.length; i++) {
      const drone = state.drones[i];
      if (!drone) continue;
      if (!drone.alive) {
        const sled = drone.kind === 'skimmer';
        const n = sled ? deadSkimmers++ : deadCrawlers++;
        if (n >= CAPACITY) continue;
        this.ground(drone.position.x, drone.position.y, drone.position.z, drone.yaw);
        this.wrecks[sled ? 0 : 1]?.setMatrixAt(n, this.matrix);
      } else if (drone.kind === 'skimmer') {
        if (skimmers < CAPACITY) this.sled(drone, alpha, skimmers++);
      } else if (crawlers < CAPACITY) this.gunCarriage(drone, alpha, crawlers++);
    }
    for (const mesh of this.skimmer) this.close(mesh, skimmers);
    for (const mesh of this.crawler) this.close(mesh, crawlers);
    this.close(this.wrecks[0], deadSkimmers);
    this.close(this.wrecks[1], deadCrawlers);
  }

  reset(): void {
    for (const mesh of [...this.skimmer, ...this.crawler, ...this.wrecks]) mesh.count = 0;
    this.seconds = 0;
  }

  dispose(): void {
    for (const mesh of [...this.skimmer, ...this.crawler, ...this.wrecks]) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.paint.dispose();
    this.glow.dispose();
    this.group.removeFromParent();
  }

  private close(mesh: InstancedMesh | undefined, count: number): void {
    if (!mesh) return;
    mesh.count = Math.min(count, CAPACITY);
    mesh.instanceMatrix.needsUpdate = true;
  }

  private place(drone: ReadonlyDeep<DroneState>, alpha: number): void {
    const a = drone.prevPosition;
    const b = drone.position;
    this.at.set(a.x + (b.x - a.x) * alpha, a.y + (b.y - a.y) * alpha, a.z + (b.z - a.z) * alpha);
  }

  /** Leaves `matrix` standing on the ground at a point, leaning with the slope and facing `yaw`. */
  private ground(x: number, y: number, z: number, yaw: number): void {
    const h = this.heightAt;
    this.normal.set(h(x - 2, z) - h(x + 2, z), 4, h(x, z - 2) - h(x, z + 2)).normalize();
    this.tilt.setFromUnitVectors(UP, this.normal).multiply(this.turn.setFromAxisAngle(UP, yaw));
    this.at.set(x, y, z);
    this.matrix.compose(this.at, this.tilt, this.one);
  }

  private sled(drone: ReadonlyDeep<DroneState>, alpha: number, n: number): void {
    this.place(drone, alpha);
    this.at.y += Math.sin(this.seconds * BOB_RATE + drone.id * 1.7) * BOB;
    // Nose down as it gathers way.
    const lean = -0.12 * Math.max(-1, Math.min(1, drone.speed / DRONES.skimmer.speed));
    this.turn.setFromEuler(this.euler.set(lean, lerpAngle(drone.prevYaw, drone.yaw, alpha), 0));
    this.matrix.compose(this.at, this.turn, this.one);
    for (let i = 0; i < this.skimmer.length; i++) this.skimmer[i]?.setMatrixAt(n, this.matrix);
  }

  private gunCarriage(drone: ReadonlyDeep<DroneState>, alpha: number, n: number): void {
    this.place(drone, alpha);
    const { x, y, z } = this.at;
    const yaw = lerpAngle(drone.prevYaw, drone.yaw, alpha);
    this.ground(x, y, z, yaw);
    this.crawler[0]?.setMatrixAt(n, this.matrix);
    this.crawler[3]?.setMatrixAt(n, this.matrix);
    // The turret and gun turn on the tilted hull toward where the gun points in the world.
    this.part.makeRotationY(drone.aimYaw - yaw).premultiply(this.matrix);
    this.crawler[1]?.setMatrixAt(n, this.part);
    this.matrix.copy(this.part);
    this.part.makeRotationX(drone.aimPitch);
    this.part.setPosition(0, BARREL_HEIGHT, 0);
    this.part.premultiply(this.matrix);
    this.crawler[2]?.setMatrixAt(n, this.part);
  }
}
