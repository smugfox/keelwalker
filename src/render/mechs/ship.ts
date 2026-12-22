import {
  BackSide, type BufferGeometry, Color, Group, type Material, Mesh, MeshBasicMaterial, type Object3D,
} from 'three';
import type { ChassisLayout, PartId } from '../../types';
import { Kit, type P2, outlineOf } from '../world/kit';
import type { LegMeshes, MechDesign } from './greyMech';

/** The pieces of a mech that move on their own. Each has its own frame, see `MechDesign`. */
export const SLOTS = [
  'pelvis', 'torso', 'armL', 'armR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR',
] as const;
export type Slot = (typeof SLOTS)[number];
export type Layer = Partial<Record<Slot, BufferGeometry>>;

/** Geometry for one mech, shared by every mech drawn from it. */
export interface ShipParts {
  /** Lit, with vertex colors. Takes damage tint. */
  paint: Layer;
  /** Lamps and lit windows. Unlit. */
  glow: Layer;
  /** Outline shells, drawn with back faces only. */
  ink?: Layer;
  /** Seen only from the cockpit camera, in the torso's frame. */
  cockpit?: BufferGeometry;
  /** Other mechs draw from the same geometry, so a mech that goes leaves it be. */
  shared?: boolean;
}

/** A material that can be tinted for damage. */
export type PaintMaterial = Material & { color: Color; emissive: Color };

export interface ShipStyle {
  /** A new lit material with vertex colors. Called once per part. */
  paint(): PaintMaterial;
  /** Color of the outline shell, if the parts have one. */
  ink?: number;
}

/** The design, plus what only a look needs. */
export interface ShipDesign extends MechDesign {
  /** Meshes drawn in the chase view, and their triangles. For checking the budget. */
  readonly drawCalls: number;
  readonly triangles: number;
  /** Shown in place of the torso when the camera is inside it. */
  readonly cockpit: Object3D | null;
}

const PART_OF: Record<Slot, PartId> = {
  pelvis: 'hull', torso: 'hull', armL: 'leftArm', armR: 'rightArm',
  thighL: 'leftLeg', shinL: 'leftLeg', footL: 'leftLeg', thighR: 'rightLeg', shinR: 'rightLeg', footR: 'rightLeg',
};
const WRECKED = new Color(0x3a3532);

/** Shells for every piece of a layer. */
export const inkLayer = (paint: Layer, thickness: number): Layer => {
  const ink: Layer = {};
  for (const slot of SLOTS) {
    const geometry = paint[slot];
    if (geometry) ink[slot] = outlineOf(geometry, thickness);
  }
  return ink;
};

/** How far a firing gun is thrown back in its mount, meters. */
const RECOIL = 0.45;

/** Meshes for one mech. Materials are its own, so it can be tinted and hidden on its own. */
export const shipDesign = (parts: ShipParts, style: ShipStyle, layout: ChassisLayout): ShipDesign => {
  const paints: Record<PartId, PaintMaterial> = {
    hull: style.paint(), leftArm: style.paint(), rightArm: style.paint(), leftLeg: style.paint(), rightLeg: style.paint(),
  };
  const glow = new MeshBasicMaterial({ vertexColors: true });
  const ink = new MeshBasicMaterial({ color: style.ink ?? 0x000000, side: BackSide });
  const slots = {} as Record<Slot, Group>;
  let drawCalls = 0;
  let triangles = 0;
  const count = (geometry: BufferGeometry): void => {
    drawCalls++;
    triangles += (geometry.getAttribute('position')?.count ?? 0) / 3;
  };
  for (const layer of [parts.paint, parts.glow, parts.ink ?? {}]) {
    for (const slot of SLOTS) {
      const geometry = layer[slot];
      if (geometry) count(geometry);
    }
  }
  for (const slot of SLOTS) {
    const group = new Group();
    const painted = parts.paint[slot];
    if (painted) {
      const mesh = new Mesh(painted, paints[PART_OF[slot]]);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    const lit = parts.glow[slot];
    if (lit) group.add(new Mesh(lit, glow));
    const shell = parts.ink?.[slot];
    if (shell) group.add(new Mesh(shell, ink));
    slots[slot] = group;
  }
  slots.armL.position.copy(layout.boxes.leftArm.center);
  slots.armR.position.copy(layout.boxes.rightArm.center);
  slots.footL.rotation.order = slots.footR.rotation.order = 'YXZ';

  let cockpit: Mesh | null = null;
  const frame = parts.cockpit ? style.paint() : null;
  if (parts.cockpit && frame) {
    cockpit = new Mesh(parts.cockpit, frame);
    cockpit.userData['cockpit'] = true;
    cockpit.visible = false;
    slots.torso.add(cockpit);
  }

  /** Seconds since each arm's gun fired, or -1. */
  const recoil = [-1, -1];
  const legs: readonly [LegMeshes, LegMeshes] = [
    { thigh: slots.thighL, shin: slots.shinL, foot: slots.footL },
    { thigh: slots.thighR, shin: slots.shinR, foot: slots.footR },
  ];
  return {
    pelvis: slots.pelvis,
    torso: slots.torso,
    arms: [slots.armL, slots.armR],
    legs,
    cockpit,
    drawCalls,
    triangles,
    shade(part, wear, flash) {
      const material = paints[part];
      material.color.setScalar(1).lerp(WRECKED, wear);
      // Only a hint. The flash and sparks where the shot lands show the hit.
      material.emissive.setRGB(flash * 0.018, flash * 0.012, flash * 0.006);
      // Lamps go out with the hull.
      if (part === 'hull') glow.color.setScalar(wear > 0.85 ? 0.08 : 1);
    },
    kick(arm) {
      recoil[arm] = 0;
    },
    settle(dt) {
      for (let arm = 0; arm < 2; arm++) {
        const t = recoil[arm] ?? -1;
        if (t < 0) continue;
        const now = t + dt;
        // Thrown back at once, then run slowly forward again.
        const back = now < 0.04 ? now / 0.04 : Math.exp(-(now - 0.04) * 5.5);
        const done = now > 1.2;
        recoil[arm] = done ? -1 : now;
        const slot = arm === 0 ? slots.armL : slots.armR;
        for (let i = 0; i < slot.children.length; i++) {
          const child = slot.children[i];
          if (child) child.position.z = done ? 0 : RECOIL * back;
        }
      }
    },
    dispose() {
      if (!parts.shared) {
        for (const group of Object.values(slots)) {
          for (const child of group.children) if (child instanceof Mesh) child.geometry.dispose();
        }
      }
      for (const material of Object.values(paints)) material.dispose();
      glow.dispose();
      ink.dispose();
      frame?.dispose();
    },
  };
};

/** One kit per moving piece and layer, filled by a design and then turned into geometry. */
export class Draft {
  readonly paint = kits();
  readonly glow = kits();
  readonly cockpit = new Kit();

  /** `uv` is texture repeats per meter. `ink` is the outline thickness in meters. */
  finish(uv = 0, ink = 0): ShipParts {
    const paint: Layer = {};
    const glow: Layer = {};
    for (const slot of SLOTS) {
      if (this.paint[slot].triangles > 0) paint[slot] = this.paint[slot].build(uv);
      if (this.glow[slot].triangles > 0) glow[slot] = this.glow[slot].build();
    }
    const parts: ShipParts = { paint, glow };
    if (ink > 0) parts.ink = inkLayer(paint, ink);
    if (this.cockpit.triangles > 0) parts.cockpit = this.cockpit.build(uv);
    return parts;
  }

  get triangles(): number {
    let sum = 0;
    for (const slot of SLOTS) sum += this.paint[slot].triangles + this.glow[slot].triangles;
    return sum;
  }
}

const kits = (): Record<Slot, Kit> => {
  const all = {} as Record<Slot, Kit>;
  for (const slot of SLOTS) all[slot] = new Kit();
  return all;
};

/** A side view outline, as [z, y] points, given width across X. */
export const sideProfile = (kit: Kit, outline: readonly P2[], width: number, x = 0): Kit =>
  kit.prism(outline.map(([z, y]): P2 => [-z, y]), width, { x, ry: Math.PI / 2 });

/** Places for a cylinder lying along X or along Z. */
export const ALONG_X = { rz: Math.PI / 2 } as const;
export const ALONG_Z = { rx: Math.PI / 2 } as const;
