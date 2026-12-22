import { BoxGeometry, Color, Group, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, Vector3 } from 'three';
import type { FeelSpec } from '../../data/feel';
import type { ChassisLayout, ChassisSpec, MechState, PartId, ReadonlyDeep, Vec3 } from '../../types';
import { type HeightAt, type Leg, Walk, type WalkInput } from './walk';

const PARTS: readonly PartId[] = ['hull', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
const WRECKED = new Color(0x2a2724);
const FLASH = new Color(0xffffff);
const FALL_SECONDS = 1.4;
/** How far it tips on the flat, radians. Short of a right angle, since the hull has a front. */
const FALL_ANGLE = 1.35;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const box = (x: number, y: number, z: number, material: MeshLambertMaterial): Mesh => {
  const mesh = new Mesh(new BoxGeometry(x, y, z), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};

export interface LegMeshes {
  /** Origin halfway along the bone, Y up the bone, -Z forward. */
  thigh: Object3D;
  shin: Object3D;
  /** Origin at the middle of the sole. Its rotation order must be YXZ. */
  foot: Object3D;
}

/** A drawn mech that replaces the grey boxes on the same skeleton. Used by the art directions. */
export interface MechDesign {
  /** Origin between the hips. */
  pelvis: Object3D;
  /** Origin at the torso pivot. */
  torso: Object3D;
  /** Left and right. Already placed at the middle of the arm's box, which is where they pitch. */
  arms: readonly [Object3D, Object3D];
  legs: readonly [LegMeshes, LegMeshes];
  /** `wear` runs from 0, whole, to 1, wrecked. `flash` is 1 on a hit and fades. */
  shade(part: PartId, wear: number, flash: number): void;
  /** An arm's gun has fired: throw it back in its mount. 0 is the left arm. */
  kick?(arm: 0 | 1): void;
  /** Every frame, for anything the design moves on its own. */
  settle?(dt: number): void;
  dispose(): void;
}

/** Phase 1 mech: plain boxes on the real skeleton and the real hitbox sizes, or a design on the same rig. */
export class GreyMech {
  readonly group = new Group();
  /** Turns with the aim. Its origin is the torso pivot. The cockpit camera can hang from it. */
  readonly torso = new Group();
  readonly walk: Walk;
  /** The interpolated pose drawn this frame, for cameras and the HUD. */
  readonly shown = { x: 0, y: 0, z: 0, legYaw: 0, torsoYaw: 0, aimPitch: 0 };

  private readonly input: WalkInput;
  private readonly legs: readonly [LegMeshes, LegMeshes];
  private readonly pelvis: Object3D;
  private readonly arms: readonly [Object3D, Object3D];
  private readonly materials: Record<PartId, MeshLambertMaterial>;
  private readonly base: Color;
  private readonly flash: Record<PartId, number> = { hull: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0 };
  private readonly health: Record<PartId, number> = { hull: -1, leftArm: -1, rightArm: -1, leftLeg: -1, rightLeg: -1 };
  private fallen = 0;
  private shadowed = true;

  constructor(
    private readonly spec: Readonly<ChassisSpec>,
    private readonly layout: ChassisLayout,
    feel: Readonly<FeelSpec>,
    private readonly heightAt: HeightAt,
    color: number,
    private readonly design?: MechDesign,
  ) {
    this.walk = new Walk(layout, feel, heightAt);
    this.input = { x: 0, y: 0, z: 0, legYaw: 0, steps: 0, speed: 0, topSpeed: spec.topSpeed, lostLeg: -1 };
    this.base = new Color(color);
    const material = (): MeshLambertMaterial => new MeshLambertMaterial({ color });
    this.materials = {
      hull: material(), leftArm: material(), rightArm: material(), leftLeg: material(), rightLeg: material(),
    };
    this.torso.rotation.order = 'YXZ';
    if (design) {
      this.legs = design.legs;
      for (const leg of design.legs) this.group.add(leg.thigh, leg.shin, leg.foot);
      this.pelvis = design.pelvis;
      this.arms = design.arms;
      this.torso.add(design.torso, ...design.arms);
      this.pelvis.rotation.order = 'YXZ';
      this.group.add(this.pelvis, this.torso);
      return;
    }
    const dark = new MeshLambertMaterial({ color: 0x4a4845 });
    const s = layout.hipHeight / 5.3;

    this.legs = [this.makeLeg(this.materials.leftLeg, s), this.makeLeg(this.materials.rightLeg, s)];
    this.pelvis = box(layout.hipOffset * 2, 1.1 * s, 1.5 * s, dark);

    const { hull, leftArm, rightArm } = layout.boxes;
    const hullMesh = box(hull.half.x * 2, hull.half.y * 2, hull.half.z * 2, this.materials.hull);
    hullMesh.position.copy(hull.center);
    // A pale strip along the front, so the torso's facing reads at a distance.
    const brow = box(hull.half.x * 1.5, 0.6 * s, 0.4 * s, new MeshLambertMaterial({ color: 0xe8c15a }));
    brow.position.set(0, hull.center.y + hull.half.y * 0.6, -hull.half.z - 0.1 * s);
    this.arms = [this.makeArm(leftArm.center, leftArm.half, layout.muzzles.leftArm, this.materials.leftArm, dark),
      this.makeArm(rightArm.center, rightArm.half, layout.muzzles.rightArm, this.materials.rightArm, dark)];
    const waist = box(hull.half.x * 0.9, 1.4 * s, 1.5 * s, dark);
    waist.position.y = hull.center.y - hull.half.y - 0.4 * s;
    this.torso.add(hullMesh, brow, waist, ...this.arms);
    this.pelvis.rotation.order = 'YXZ';
    this.group.add(this.pelvis, this.torso);
  }

  update(mech: ReadonlyDeep<MechState>, alpha: number, dt: number): void {
    const { prevPose: a, pose: b } = mech;
    const { shown, input, walk } = this;
    shown.x = lerp(a.position.x, b.position.x, alpha);
    shown.y = lerp(a.position.y, b.position.y, alpha);
    shown.z = lerp(a.position.z, b.position.z, alpha);
    shown.legYaw = lerp(a.legYaw, b.legYaw, alpha);
    shown.torsoYaw = lerp(a.torsoYaw, b.torsoYaw, alpha);
    shown.aimPitch = lerp(a.aimPitch, b.aimPitch, alpha);
    this.shade(mech, dt);
    this.design?.settle?.(dt);

    input.x = shown.x;
    input.y = shown.y;
    input.z = shown.z;
    input.legYaw = shown.legYaw;
    input.steps = lerp(a.steps, b.steps, alpha);
    input.speed = mech.speed;
    input.topSpeed = this.spec.topSpeed;
    input.lostLeg = mech.parts.leftLeg.frame <= 0 ? 0 : mech.parts.rightLeg.frame <= 0 ? 1 : -1;
    walk.update(input, dt);

    // The group sits at the feet, so a destroyed mech can topple around them.
    this.group.position.set(shown.x, shown.y, shown.z);
    this.fallen = mech.alive ? 0 : Math.min(1, this.fallen + dt / FALL_SECONDS);
    if (this.fallen > 0) this.topple(this.fallen * this.fallen);
    else this.group.quaternion.identity();

    const { body } = walk;
    const x = body.x - shown.x;
    const y = body.y - shown.y;
    const z = body.z - shown.z;
    this.pelvis.position.set(x, y, z);
    this.pelvis.rotation.set(body.pitch, shown.legYaw, -body.roll);
    this.torso.position.set(x, y + this.layout.torsoHeight - this.layout.hipHeight, z);
    this.torso.rotation.set(body.pitch, shown.legYaw + shown.torsoYaw, -body.roll);
    this.arms[0].rotation.x = this.arms[1].rotation.x = shown.aimPitch;
    this.arms[0].visible = mech.parts.leftArm.frame > 0;
    this.arms[1].visible = mech.parts.rightArm.frame > 0;

    this.placeLeg(this.legs[0], walk.legs[0]);
    this.placeLeg(this.legs[1], walk.legs[1]);
  }

  /** Falls on its face, onto the ground that is there. */
  private topple(share: number): void {
    const { shown, layout } = this;
    const sin = Math.sin(shown.legYaw);
    const cos = Math.cos(shown.legYaw);
    const length = layout.torsoHeight + layout.boxes.hull.center.y;
    let slope = -Infinity;
    for (let i = 1; i <= 2; i++) {
      const ahead = (length * i) / 2;
      slope = Math.max(slope, (this.heightAt(shown.x - sin * ahead, shown.z - cos * ahead) - shown.y) / ahead);
    }
    this.right.set(cos, 0, -sin);
    this.group.quaternion.setFromAxisAngle(this.right, -(FALL_ANGLE - Math.atan(slope)) * share);
  }

  /** Whether it throws a shadow. Each one costs as many draw calls as the mech itself. */
  set shadow(on: boolean) {
    if (on === this.shadowed) return;
    this.shadowed = on;
    this.group.traverse((o) => {
      if (o instanceof Mesh && !(o.material instanceof MeshBasicMaterial)) o.castShadow = on;
    });
  }

  /** Recoil, for designs that show it. */
  kick(arm: 0 | 1): void {
    this.design?.kick?.(arm);
  }

  dispose(): void {
    if (this.design) {
      this.design.dispose();
      this.group.removeFromParent();
      return;
    }
    this.group.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      (o.geometry as BoxGeometry).dispose();
      (o.material as MeshLambertMaterial).dispose();
    });
    this.group.removeFromParent();
  }

  private makeLeg(material: MeshLambertMaterial, s: number): LegMeshes {
    const { thigh, shin } = this.layout;
    const foot = new Group();
    const sole = box(1.5 * s, 0.55 * s, 2.7 * s, material);
    sole.position.set(0, 0.275 * s, -0.25 * s);
    foot.add(sole);
    foot.rotation.order = 'YXZ';
    const leg = { thigh: box(1.15 * s, thigh * 1.08, 1.3 * s, material), shin: box(0.9 * s, shin * 1.04, 0.95 * s, material), foot };
    this.group.add(leg.thigh, leg.shin, foot);
    return leg;
  }

  private makeArm(
    center: Readonly<Vec3>, half: Readonly<Vec3>, muzzle: Readonly<Vec3>,
    material: MeshLambertMaterial, dark: MeshLambertMaterial,
  ): Mesh {
    const arm = box(half.x * 2, half.y * 2, half.z * 2, material);
    arm.position.copy(center);
    const barrel = box(half.x * 0.8, half.x * 0.8, 1.2, dark);
    barrel.position.set(muzzle.x - center.x, muzzle.y - center.y, muzzle.z - center.z + 0.3);
    arm.add(barrel);
    return arm;
  }

  /** Darkens with frame damage and flashes on a hit. */
  private shade(mech: ReadonlyDeep<MechState>, dt: number): void {
    for (const part of PARTS) {
      const p = mech.parts[part];
      const total = p.plating + p.frame;
      if (this.health[part] >= 0 && total < this.health[part]) this.flash[part] = 1;
      this.health[part] = total;
      this.flash[part] = Math.max(0, this.flash[part] - dt * 6);
      const wear = mech.alive ? 0.25 * (1 - p.plating / p.maxPlating) + 0.6 * (1 - p.frame / p.maxFrame) : 0.9;
      if (this.design) this.design.shade(part, wear, this.flash[part]);
      else this.materials[part].color.copy(this.base).lerp(WRECKED, wear).lerp(FLASH, this.flash[part] * 0.6);
    }
  }

  private readonly bone = new Vector3();
  private readonly right = new Vector3();
  private readonly front = new Vector3();
  private readonly basis = new Matrix4();

  private placeLeg(meshes: LegMeshes, leg: Readonly<Leg>): void {
    this.placeBone(meshes.thigh, leg.hip, leg.knee);
    this.placeBone(meshes.shin, leg.knee, leg.ankle);
    const { shown } = this;
    meshes.foot.position.set(leg.foot.x - shown.x, leg.foot.y - shown.y, leg.foot.z - shown.z);
    meshes.foot.rotation.set(leg.footPitch, leg.footYaw, 0);
  }

  private placeBone(mesh: Object3D, from: Readonly<Vec3>, to: Readonly<Vec3>): void {
    const { shown, bone, right, front } = this;
    mesh.position.set(
      (from.x + to.x) / 2 - shown.x, (from.y + to.y) / 2 - shown.y, (from.z + to.z) / 2 - shown.z,
    );
    bone.set(from.x - to.x, from.y - to.y, from.z - to.z).normalize();
    right.set(Math.cos(shown.legYaw), 0, -Math.sin(shown.legYaw));
    front.crossVectors(right, bone).normalize();
    right.crossVectors(bone, front);
    mesh.quaternion.setFromRotationMatrix(this.basis.makeBasis(right, bone, front));
  }
}
