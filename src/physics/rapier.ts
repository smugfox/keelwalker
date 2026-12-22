import RAPIER from '@dimforge/rapier3d-compat';
import { MAX_SLOPE_DEG } from '../data/sim';
import type { MoveResult, PartId, PhysicsPort, RayHit, StaticBox, Vec3 } from '../types';

const SOLID = 1;
const MOVER = 2;
const HITBOX = 4;
/** Rapier packs membership in the high 16 bits and what it may interact with in the low 16. */
const groups = (member: number, filter: number): number => ((member << 16) | filter) >>> 0;
const SOLID_GROUPS = groups(SOLID, SOLID | MOVER | HITBOX);
const MOVER_GROUPS = groups(MOVER, SOLID | MOVER);
const HITBOX_GROUPS = groups(HITBOX, HITBOX);
const GROUND_GROUPS = groups(MOVER, SOLID);
const RAY_GROUPS = groups(SOLID | HITBOX, SOLID | HITBOX);

/** Gap kept between a mover and a wall. */
const SKIN = 0.05;
/** Each slide keeps a little less, or it would hit the wall it's already touching. */
const SKIN_STEP = 0.015;
/** Sliding also moves this far off the wall. Exactly parallel motion would count as still touching. */
const CLEARANCE = 0.001;
/** A mover follows ground that drops away by up to this much in one step. */
const SNAP = 0.5;
/**
 * Rays can slip between two terrain triangles, exactly on a grid corner. The ground ray then tries again
 * this far to the side.
 */
const NUDGE = 0.01;
/** First the straight path, then sliding along up to two surfaces. */
const MAX_SWEEPS = 3;
const NO_ROTATION = { x: 0, y: 0, z: 0, w: 1 };

/**
 * The sweep shape floats above the feet by `lift`: just enough to clear any slope up to
 * MAX_SLOPE_DEG and to run into steeper ones. A ray from the middle sets the height.
 */
interface Mover {
  collider: RAPIER.Collider;
  shape: RAPIER.Capsule;
  halfHeight: number;
  /** From the feet up to the center of the sweep shape. */
  sweepCenter: number;
  feet: Vec3;
}
interface HitboxInfo {
  collider: RAPIER.Collider;
  owner: number;
  part: PartId;
  half: Vec3;
}
type Hitboxes = { [P in PartId]?: HitboxInfo | undefined };

/** Rapier's rays miss terrain when a coordinate is almost zero but not quite, like sin(PI). */
const snap = (v: number): number => (Math.abs(v) < 1e-9 ? 0 : v);

const setYaw = (q: { x: number; y: number; z: number; w: number }, yaw: number): void => {
  q.y = Math.sin(yaw / 2);
  q.w = Math.cos(yaw / 2);
};

class RapierPhysics implements PhysicsPort {
  private readonly world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  private readonly movers = new Map<number, Mover>();
  private readonly hitboxes = new Map<number, Hitboxes>();
  private readonly hitboxByHandle = new Map<number, HitboxInfo>();
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  private readonly downRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private readonly v = { x: 0, y: 0, z: 0 };
  private readonly sweep = { x: 0, y: 0, z: 0 };
  private readonly q = { x: 0, y: 0, z: 0, w: 1 };
  private ignoreOwner = -1;
  private readonly rayFilter = (c: RAPIER.Collider): boolean =>
    this.ignoreOwner < 0 || this.hitboxByHandle.get(c.handle)?.owner !== this.ignoreOwner;

  addBox(box: StaticBox): void {
    setYaw(this.q, box.yaw);
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(box.half.x, box.half.y, box.half.z)
        .setTranslation(box.center.x, box.center.y, box.center.z)
        .setRotation(this.q)
        .setCollisionGroups(SOLID_GROUPS),
    );
  }

  addHeightfield(rows: number, cols: number, heights: Float32Array, sizeX: number, sizeZ: number): void {
    this.world.createCollider(
      RAPIER.ColliderDesc.heightfield(rows, cols, heights, { x: sizeX, y: 1, z: sizeZ }).setCollisionGroups(
        SOLID_GROUPS,
      ),
    );
  }

  addMover(owner: number, radius: number, height: number, position: Readonly<Vec3>): void {
    if (this.movers.has(owner)) throw new Error(`Mover ${owner} already exists`);
    const halfHeight = height / 2;
    const collider = this.world.createCollider(
      RAPIER.ColliderDesc.capsule(halfHeight - radius, radius).setCollisionGroups(MOVER_GROUPS),
    );
    const lift = radius * (1 / Math.cos((MAX_SLOPE_DEG * Math.PI) / 180) - 1) + SKIN * 2;
    // Something squat has no room for that inside its height, so its sweep shape reaches over the top.
    const straight = Math.max(0, (height - lift) / 2 - radius);
    this.movers.set(owner, {
      collider,
      shape: new RAPIER.Capsule(straight, radius),
      halfHeight,
      sweepCenter: lift + radius + straight,
      feet: { x: 0, y: 0, z: 0 },
    });
    this.teleportMover(owner, position);
  }

  moveMover(owner: number, dx: number, dy: number, dz: number, out: MoveResult): void {
    const m = this.mover(owner);
    const { feet } = m;
    const startX = feet.x;
    const startY = feet.y;
    const startZ = feet.z;

    let x = dx;
    let z = dz;
    for (let i = 0; i < MAX_SWEEPS && x * x + z * z > 1e-12; i++) {
      this.v.x = feet.x;
      this.v.y = feet.y + m.sweepCenter;
      this.v.z = feet.z;
      this.sweep.x = x;
      this.sweep.z = z;
      const hit = this.world.castShape(
        this.v, NO_ROTATION, this.sweep, m.shape, SKIN - i * SKIN_STEP, 1, false, undefined, MOVER_GROUPS, m.collider,
      );
      const t = hit ? hit.time_of_impact : 1;
      feet.x += x * t;
      feet.z += z * t;
      if (!hit) break;
      x *= 1 - t;
      z *= 1 - t;
      // A sweep that starts right at a surface gives a normal that can be off by 40 degrees. The
      // closest points give the real one.
      this.v.x = feet.x;
      this.v.z = feet.z;
      const touch = hit.collider.contactShape(m.shape, this.v, NO_ROTATION, SKIN * 2);
      const normal = touch && touch.distance > 0 ? touch.normal1 : hit.normal1;
      const length = Math.hypot(normal.x, normal.z);
      if (length < 1e-6) break;
      const nx = normal.x / length;
      const nz = normal.z / length;
      const into = x * nx + z * nz;
      if (into < CLEARANCE) {
        x += (CLEARANCE - into) * nx;
        z += (CLEARANCE - into) * nz;
      }
      // Never slide back against the way it was going, which would jitter in corners.
      if (x * dx + z * dz <= 0) break;
    }

    const reach = m.halfHeight + SNAP + Math.max(0, -dy);
    const ground = this.findGround(m, 0, reach) ?? this.findGround(m, NUDGE, reach);
    const groundY = ground ? feet.y + m.halfHeight - ground.timeOfImpact : -Infinity;
    const wantedY = feet.y + dy;
    out.grounded = wantedY <= groundY + (dy <= 0 ? SNAP : 0);
    feet.y = out.grounded ? groundY : wantedY;

    out.normal.x = out.grounded && ground ? ground.normal.x : 0;
    out.normal.y = out.grounded && ground ? ground.normal.y : 1;
    out.normal.z = out.grounded && ground ? ground.normal.z : 0;
    this.placeCollider(m);
    out.x = feet.x - startX;
    out.y = feet.y - startY;
    out.z = feet.z - startZ;
  }

  teleportMover(owner: number, position: Readonly<Vec3>): void {
    const m = this.mover(owner);
    m.feet.x = position.x;
    m.feet.y = position.y;
    m.feet.z = position.z;
    this.placeCollider(m);
  }

  removeMover(owner: number): void {
    this.world.removeCollider(this.mover(owner).collider, false);
    this.movers.delete(owner);
    for (const h of Object.values(this.hitboxes.get(owner) ?? {})) if (h) this.removeHitbox(owner, h.part);
  }

  setHitbox(owner: number, part: PartId, half: Readonly<Vec3>, center: Readonly<Vec3>, yaw: number): void {
    let own = this.hitboxes.get(owner);
    if (!own) this.hitboxes.set(owner, (own = {}));
    let h = own[part];
    if (!h) {
      const collider = this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setCollisionGroups(HITBOX_GROUPS),
      );
      h = { collider, owner, part, half: { x: half.x, y: half.y, z: half.z } };
      own[part] = h;
      this.hitboxByHandle.set(collider.handle, h);
    }
    if (h.half.x !== half.x || h.half.y !== half.y || h.half.z !== half.z) {
      h.half.x = half.x;
      h.half.y = half.y;
      h.half.z = half.z;
      h.collider.setHalfExtents(half);
    }
    h.collider.setTranslation(center);
    setYaw(this.q, yaw);
    h.collider.setRotation(this.q);
  }

  removeHitbox(owner: number, part: PartId): void {
    const own = this.hitboxes.get(owner);
    const h = own?.[part];
    if (!own || !h) return;
    own[part] = undefined;
    this.hitboxByHandle.delete(h.collider.handle);
    this.world.removeCollider(h.collider, false);
  }

  castRay(
    origin: Readonly<Vec3>,
    direction: Readonly<Vec3>,
    maxDistance: number,
    ignoreOwner: number,
    out: RayHit,
  ): boolean {
    this.ray.origin.x = snap(origin.x);
    this.ray.origin.y = snap(origin.y);
    this.ray.origin.z = snap(origin.z);
    this.ray.dir.x = snap(direction.x);
    this.ray.dir.y = snap(direction.y);
    this.ray.dir.z = snap(direction.z);
    this.ignoreOwner = ignoreOwner;
    const hit = this.world.castRayAndGetNormal(
      this.ray, maxDistance, true, undefined, RAY_GROUPS, undefined, undefined, this.rayFilter,
    );
    if (!hit) return false;
    const t = hit.timeOfImpact;
    out.distance = t;
    out.point.x = origin.x + direction.x * t;
    out.point.y = origin.y + direction.y * t;
    out.point.z = origin.z + direction.z * t;
    out.normal.x = hit.normal.x;
    out.normal.y = hit.normal.y;
    out.normal.z = hit.normal.z;
    const info = this.hitboxByHandle.get(hit.collider.handle);
    out.owner = info ? info.owner : -1;
    out.part = info ? info.part : null;
    return true;
  }

  step(dt: number): void {
    this.world.timestep = dt;
    this.world.step();
  }

  dispose(): void {
    this.world.free();
  }

  /** The ground under the mover's middle, `aside` meters off center. */
  private findGround(m: Mover, aside: number, reach: number): RAPIER.RayColliderIntersection | null {
    this.downRay.origin.x = snap(m.feet.x + aside);
    this.downRay.origin.y = m.feet.y + m.halfHeight;
    // Not the same amount, which would run along the triangles' diagonal edges.
    this.downRay.origin.z = snap(m.feet.z + aside / 3);
    return this.world.castRayAndGetNormal(this.downRay, reach, true, undefined, GROUND_GROUPS);
  }

  private placeCollider(m: Mover): void {
    this.v.x = m.feet.x;
    this.v.y = m.feet.y + m.halfHeight;
    this.v.z = m.feet.z;
    m.collider.setTranslation(this.v);
  }

  private mover(owner: number): Mover {
    const m = this.movers.get(owner);
    if (!m) throw new Error(`No mover ${owner}`);
    return m;
  }
}

/** Loads the wasm on first use. */
export const createPhysics = async (): Promise<PhysicsPort> => {
  await RAPIER.init();
  return new RapierPhysics();
};
