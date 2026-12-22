/**
 * What stands on the mission's map: the pumphouse, the repair pad and the brine pools. The
 * pumphouse fills the objective's box exactly, because that box is what shots hit.
 */
import {
  BufferAttribute, BufferGeometry, Color, Group, type Material, Mesh, MeshBasicMaterial, type MeshStandardMaterial,
  type MeshLambertMaterial,
} from 'three';
import type { BrinePool, MissionSpec, ReadonlyDeep, SimView, StaticBox } from '../../types';
import { Kit, type P2 } from './kit';
import { fbm } from './stage';

type HeightAt = (x: number, z: number) => number;
type Tinted = MeshStandardMaterial | MeshLambertMaterial;

/** The materials a look hands over. The site owns them from then on. All take vertex colors. */
export interface SitePaint {
  concrete: Tinted;
  sheet: Tinted;
  plain: Tinted;
  ground: Tinted;
  water: Material;
}

export interface SitePlan {
  mission: ReadonlyDeep<MissionSpec> | null;
  pools: readonly BrinePool[];
}

/** Whether a spot is clear of the pumphouse, the pad and the pools, for scattering scenery. */
export const clearOfSite = (plan: SitePlan, x: number, z: number, margin = 1): boolean => {
  for (const pool of plan.pools) if (Math.hypot(x - pool.x, z - pool.z) < pool.radius * 1.15 + margin) return false;
  const mission = plan.mission;
  if (!mission) return true;
  const { pad, objective: { box } } = mission;
  if (Math.hypot(x - pad.x, z - pad.z) < pad.radius + margin) return false;
  const dx = x - box.center.x;
  const dz = z - box.center.z;
  const along = dx * Math.cos(box.yaw) - dz * Math.sin(box.yaw);
  const out = dx * Math.sin(box.yaw) + dz * Math.cos(box.yaw);
  return Math.abs(along) > box.half.x + margin || Math.abs(out) > box.half.z + margin;
};

const CONCRETE = 0x9a968b;
const CONCRETE_DARK = 0x605d55;
const TANK = 0x7d8072;
const TANK_BAND = 0x4a4c43;
const PIPE = 0x6e4a36;
const PIPE_PALE = 0x8f9089;
const STEEL = 0x3c3e3d;
const HAZARD = 0x97813a;
const LAMP = 0xffc27a;

interface Kits {
  concrete: Kit;
  sheet: Kit;
  plain: Kit;
  glow: Kit;
}

/** A rounded square column, for the tanks: square enough that nothing much of the box is empty. */
const tankRing = (w: number, d: number, cut: number): P2[] => {
  const x = w / 2;
  const y = d / 2;
  return [[-x + cut, -y], [x - cut, -y], [x, -y + cut], [x, y - cut], [x - cut, y], [-x + cut, y], [-x, y - cut], [-x, -y + cut]];
};

/**
 * The pumphouse in its own frame: origin at the bottom middle of the box, `w` by `h` by `d`. A
 * concrete pump floor covers the whole footprint, with four tanks on it and the pump hall between.
 */
export const pumphouseShape = (w: number, h: number, d: number): Kits => {
  const ks: Kits = { concrete: new Kit(), sheet: new Kit(), plain: new Kit(), glow: new Kit() };
  const { concrete: k, sheet, plain, glow } = ks;
  k.vary = sheet.vary = plain.vary = 0.06;
  const floor = h * 0.4;
  const hallWide = w * 0.36;
  const tankWide = (w - hallWide) / 2;
  const tankDeep = d / 2;

  // Pump floor: set back walls between pilasters, and a lip at the top the full size of the box.
  k.tint(CONCRETE_DARK).box(w - 1.1, floor - 0.6, d - 1.1, { y: (floor - 0.6) / 2 });
  k.tint(CONCRETE).box(w, 0.6, d, { y: floor - 0.3 });
  k.tint(CONCRETE).box(w, 1.9, d, { y: 0.95 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) k.tint(CONCRETE).box(1.3, floor, 1.3, { x: sx * (w / 2 - 0.65), y: floor / 2, z: sz * (d / 2 - 0.65) });
    for (const at of [-0.34, 0, 0.34]) k.tint(CONCRETE).box(1.0, floor, 0.8, { x: at * w, y: floor / 2, z: sx * (d / 2 - 0.4) });
    k.tint(CONCRETE).box(0.8, floor, 1.0, { x: sx * (w / 2 - 0.4), y: floor / 2 });
  }
  // Pipe runs in the bays of the long faces, with flanges and valve wheels.
  for (const sz of [-1, 1]) {
    const z = sz * (d / 2 - 0.44);
    for (const [y, r, paint] of [[2.6, 0.3, PIPE], [3.5, 0.18, PIPE_PALE]] as const) {
      plain.tint(paint).cyl(r, r, w - 1.6, { y, z, rz: Math.PI / 2 }, 8);
      for (let i = -5; i <= 5; i += 2) plain.tint(STEEL).cyl(r * 1.45, r * 1.45, 0.18, { x: (i * w) / 12, y, z, rz: Math.PI / 2 }, 8);
    }
    for (const at of [-0.24, 0.24]) {
      plain.tint(PIPE).cyl(0.24, 0.24, 2.6, { x: at * w, y: 1.9, z }, 8);
      plain.tint(HAZARD).torus(0.46, 0.07, { x: at * w, y: 3.05, z: sz * (d / 2 - 0.07) }, 10, 4);
    }
    // A door to the pump floor, framed in worn yellow, with a lamp over it.
    plain.tint(STEEL).box(2.6, 3.0, 0.16, { x: sz * w * 0.13, y: 2.9, z: sz * (d / 2 - 0.09) });
    plain.tint(HAZARD).box(3.0, 0.22, 0.18, { x: sz * w * 0.13, y: 4.5, z: sz * (d / 2 - 0.09) });
    glow.tint(LAMP).box(0.4, 0.16, 0.08, { x: sz * w * 0.13, y: 4.82, z: sz * (d / 2 - 0.05) });
  }
  // The short faces: big intake mains coming out of the wall and turning down.
  for (const sx of [-1, 1]) {
    for (const z of [-d * 0.24, d * 0.24]) {
      plain.tint(PIPE).cyl(0.9, 0.9, 0.9, { x: sx * (w / 2 - 0.45), y: 3.4, z, rz: Math.PI / 2 }, 10);
      plain.tint(STEEL).cyl(1.05, 1.05, 0.22, { x: sx * (w / 2 - 0.11), y: 3.4, z, rz: Math.PI / 2 }, 10);
      plain.tint(PIPE).cyl(0.55, 0.55, 3.2, { x: sx * (w / 2 - 0.55), y: 1.7, z }, 8);
    }
  }

  // Four tanks, two either side of the hall.
  const tall = h * 0.92 - floor;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * (hallWide / 2 + tankWide / 2);
      const z = (sz * d) / 4;
      const tw = tankWide - 0.15;
      const td = tankDeep - 0.15;
      const skin = tankRing(tw, td, 1.1);
      sheet.tint(TANK).loft([{ z: 0, pts: skin }, { z: tall, pts: skin }], undefined, { x, y: floor, z, rx: -Math.PI / 2 });
      for (const at of [0.08, 0.52, 0.96]) {
        const band = tankRing(tw + 0.14, td + 0.14, 1.12);
        plain.tint(TANK_BAND).loft([{ z: -0.16, pts: band }, { z: 0.16, pts: band }], undefined, { x, y: floor + tall * at, z, rx: -Math.PI / 2 });
      }
      sheet.tint(TANK_BAND).taper(tw - 0.6, h - floor - tall, td - 0.6, 0.55, 0.55, { x, y: floor + tall + (h - floor - tall) / 2, z });
      plain.tint(STEEL).cyl(0.5, 0.5, 0.3, { x, y: h - 0.15, z }, 8);
      // A ladder up the outer face, and a gauge lamp.
      for (const rail of [-0.3, 0.3]) plain.tint(STEEL).box(0.08, tall, 0.08, { x: x + sx * (tw / 2 + 0.03), y: floor + tall / 2, z: z + rail });
      for (let r = 0; r < 12; r++) plain.tint(STEEL).box(0.06, 0.05, 0.66, { x: x + sx * (tw / 2 + 0.03), y: floor + 0.4 + (r * (tall - 0.6)) / 12, z });
      glow.tint(LAMP).box(0.5, 0.18, 0.08, { x, y: floor + tall * 0.7, z: z + sz * (td / 2 + 0.02) });
    }
  }

  // The pump hall: a tall shed with rows of lit windows and a ridge roof, a stack and a mast.
  const eaves = h * 0.84;
  sheet.tint(CONCRETE).box(hallWide - 0.1, eaves - floor, d - 0.5, { y: floor + (eaves - floor) / 2 });
  sheet.tint(CONCRETE_DARK).loft(
    [
      { z: -(d - 0.2) / 2, pts: [[-hallWide / 2, eaves], [hallWide / 2, eaves], [0, h - 0.5]] },
      { z: (d - 0.2) / 2, pts: [[-hallWide / 2, eaves], [hallWide / 2, eaves], [0, h - 0.5]] },
    ],
  );
  for (const sz of [-1, 1]) {
    for (const x of [-2.4, 0, 2.4]) {
      plain.tint(STEEL).box(1.7, 2.2, 0.12, { x, y: eaves - 2.0, z: sz * (d / 2 - 0.25) });
      glow.tint(LAMP).box(1.3, 0.34, 0.06, { x, y: eaves - 1.5, z: sz * (d / 2 - 0.18) });
      glow.tint(LAMP).box(1.3, 0.34, 0.06, { x, y: eaves - 2.3, z: sz * (d / 2 - 0.18) });
    }
    plain.tint(HAZARD).box(hallWide - 0.1, 0.3, 0.14, { y: floor + 0.5, z: sz * (d / 2 - 0.2) });
    // Mains from the hall into each tank.
    for (const sx of [-1, 1]) plain.tint(PIPE).cyl(0.42, 0.42, 2.2, { x: sx * (hallWide / 2 + 0.3), y: floor + 1.3, z: (sz * d) / 4, rz: Math.PI / 2 }, 8);
  }
  plain.tint(STEEL).cyl(0.7, 0.8, h - eaves, { y: eaves + (h - eaves) / 2, z: -d * 0.22 }, 10);
  plain.tint(PIPE_PALE).cyl(0.86, 0.86, 0.35, { y: h - 0.175, z: -d * 0.22 }, 10);
  plain.tint(STEEL).strut([0, h - 0.6, d * 0.25], [0, h - 0.05, d * 0.25], 0.09, 5);
  glow.tint(0xff5a3a).box(0.24, 0.1, 0.24, { y: h - 0.05, z: d * 0.25 });
  return ks;
};

const SALT = new Color(0xbdb39c);
const DAMP_EARTH = new Color(0x6b563c);

/** Flat shapes laid on the ground, a little above it. */
class Decal {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly nor: number[] = [];
  private readonly color = new Color();

  constructor(private readonly heightAt: HeightAt) {}

  private point(x: number, z: number, lift: number): void {
    const h = this.heightAt;
    this.pos.push(x, h(x, z) + lift, z);
    const nx = h(x - 1, z) - h(x + 1, z);
    const nz = h(x, z - 1) - h(x, z + 1);
    const n = Math.hypot(nx, 2, nz);
    this.nor.push(nx / n, 2 / n, nz / n);
    this.col.push(this.color.r, this.color.g, this.color.b);
  }

  /** A band of a ring about a middle, between two radii and two angles, cut fine enough to follow the ground. */
  sector(
    cx: number, cz: number, inner: number, outer: number, from: number, to: number, steps: number, rings: number,
    lift: number, shade: (ring: number, step: number) => number,
  ): void {
    for (let s = 0; s < steps; s++) {
      for (let r = 0; r < rings; r++) {
        const r0 = inner + ((outer - inner) * r) / rings;
        const r1 = inner + ((outer - inner) * (r + 1)) / rings;
        const a0 = from + ((to - from) * s) / steps;
        const a1 = from + ((to - from) * (s + 1)) / steps;
        this.color.setHex(shade(r, s));
        const p = (radius: number, angle: number): void => this.point(cx + Math.cos(angle) * radius, cz + Math.sin(angle) * radius, lift);
        p(r0, a0);
        p(r1, a1);
        p(r1, a0);
        p(r0, a0);
        p(r0, a1);
        p(r1, a1);
      }
    }
  }

  /** Dried salt round a pool: uneven in width, pale at the water and fading to the color of the ground. */
  crust(cx: number, cz: number, radius: number): void {
    const STEPS = 96;
    const shares = [0, 0.3, 0.65, 1];
    const p = (step: number, ring: number): void => {
      const a = (step / STEPS) * Math.PI * 2;
      const x = Math.cos(a);
      const z = Math.sin(a);
      const inner = radius * 0.93;
      const width = radius * (0.09 + 0.3 * fbm(cx + x * 5, cz + z * 5, 3, 31));
      const share = shares[ring] ?? 1;
      const out = inner + width * share;
      const px = cx + x * out;
      const pz = cz + z * out;
      this.color.copy(SALT).lerp(DAMP_EARTH, Math.min(1, share * share + 0.5 * fbm(px / 1.6, pz / 1.6, 3, 7) * (ring > 0 ? 1 : 0.4)));
      this.point(px, pz, 0.06);
    };
    for (let s = 0; s < STEPS; s++) {
      for (let r = 0; r + 1 < shares.length; r++) {
        p(s, r);
        p(s + 1, r + 1);
        p(s, r + 1);
        p(s, r);
        p(s + 1, r);
        p(s + 1, r + 1);
      }
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    return geometry;
  }
}

const DIM_LAMP = new Color(0x8a5a22);
const WORK_LAMP = new Color(0x9ff0ff);

export class Site {
  readonly group = new Group();
  private readonly lamps = new MeshBasicMaterial({ vertexColors: true });
  private readonly padLamps = new MeshBasicMaterial({ color: DIM_LAMP });
  private shade = 1;

  constructor(plan: SitePlan, heightAt: HeightAt, private readonly paint: SitePaint) {
    const ground = new Decal(heightAt);
    if (plan.mission) {
      this.pumphouse(plan.mission.objective.box);
      this.pad(plan.mission.pad, ground, heightAt);
    }
    this.pools(plan.pools, ground);
    const flat = new Mesh(ground.build(), paint.ground);
    flat.receiveShadow = true;
    this.group.add(flat);
  }

  /** Damage darkens the pumphouse and puts its lights out. The pad's lamps show it working. */
  update(state: SimView, seconds: number): void {
    const { objectiveHealth, objectiveMaxHealth } = state.mission;
    const share = objectiveMaxHealth > 0 ? Math.max(0, objectiveHealth / objectiveMaxHealth) : 1;
    const shade = share <= 0 ? 0.28 : 0.6 + 0.4 * share;
    if (shade !== this.shade) {
      this.shade = shade;
      for (const material of [this.paint.concrete, this.paint.sheet, this.paint.plain]) material.color.setScalar(shade);
      this.lamps.color.setScalar(share <= 0 ? 0.05 : 1);
    }
    const repairing = state.mechs[0]?.repairing === true;
    if (repairing) this.padLamps.color.copy(WORK_LAMP).multiplyScalar(0.65 + 0.35 * Math.sin(seconds * 8));
    else this.padLamps.color.copy(DIM_LAMP);
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof Mesh) (o.geometry as BufferGeometry).dispose();
    });
    this.group.removeFromParent();
  }

  private solid(geometry: BufferGeometry, material: Material, shadows = true): Mesh {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = shadows;
    this.group.add(mesh);
    return mesh;
  }

  private pumphouse(box: ReadonlyDeep<StaticBox>): void {
    const ks = pumphouseShape(box.half.x * 2, box.half.y * 2, box.half.z * 2);
    const placed = (geometry: BufferGeometry, material: Material, shadows = true): void => {
      const mesh = this.solid(geometry, material, shadows);
      mesh.position.set(box.center.x, box.center.y - box.half.y, box.center.z);
      mesh.rotation.y = box.yaw;
    };
    placed(ks.concrete.build(0.25), this.paint.concrete);
    placed(ks.sheet.build(0.25), this.paint.sheet);
    placed(ks.plain.build(), this.paint.plain);
    placed(ks.glow.build(), this.lamps, false);
  }

  private pad(pad: ReadonlyDeep<MissionSpec['pad']>, ground: Decal, heightAt: HeightAt): void {
    const { x, z, radius } = pad;
    const turn = Math.PI * 2;
    ground.sector(x, z, 0, radius, 0, turn, 32, 6, 0.07, (r, s) => ((r + (s >> 2)) % 2 ? 0x57554d : 0x5f5c53));
    ground.sector(x, z, radius - 1.1, radius - 0.45, 0, turn, 48, 1, 0.1, (_, s) => (s % 4 < 3 ? 0xb29a4c : 0x45433c));
    // A cross in the middle and a wedge pointing in from each side.
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ground.sector(x, z, 0.3, 3.2, a - 0.2, a + 0.2, 2, 2, 0.11, () => 0xc9c6b8);
      ground.sector(x, z, radius * 0.5, radius * 0.74, a + Math.PI / 4 - 0.16, a + Math.PI / 4 + 0.16, 3, 2, 0.11, (r) => (r ? 0xb29a4c : 0xc9c6b8));
    }
    const posts = new Kit();
    const lamps = new Kit();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * turn + turn / 16;
      const px = x + Math.cos(a) * radius;
      const pz = z + Math.sin(a) * radius;
      const y = heightAt(px, pz);
      posts.tint(STEEL).box(0.5, 0.8, 0.5, { x: px, y: y + 0.25, z: pz, ry: -a });
      lamps.tint(0xffffff).box(0.34, 0.22, 0.34, { x: px, y: y + 0.76, z: pz, ry: -a });
    }
    this.solid(posts.build(), this.paint.plain);
    this.solid(lamps.build(), this.padLamps, false);
  }

  private pools(pools: readonly BrinePool[], ground: Decal): void {
    if (pools.length === 0) return;
    const water: number[] = [];
    const up: number[] = [];
    const color: number[] = [];
    const deep = new Color(0x1d2b28);
    const shallow = new Color(0x55604e);
    const SEGMENTS = 48;
    for (const pool of pools) {
      const at = (share: number, angle: number): void => {
        water.push(pool.x + Math.cos(angle) * pool.radius * share, pool.level, pool.z + Math.sin(angle) * pool.radius * share);
        up.push(0, 1, 0);
        const c = share > 0.9 ? shallow : deep;
        color.push(c.r, c.g, c.b);
      };
      for (let s = 0; s < SEGMENTS; s++) {
        const a0 = (s / SEGMENTS) * Math.PI * 2;
        const a1 = ((s + 1) / SEGMENTS) * Math.PI * 2;
        at(0, 0);
        at(0.72, a1);
        at(0.72, a0);
        at(0.72, a0);
        at(0.72, a1);
        at(1, a1);
        at(0.72, a0);
        at(1, a1);
        at(1, a0);
      }
      ground.crust(pool.x, pool.z, pool.radius);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(water), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(up), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
    const mesh = this.solid(geometry, this.paint.water, false);
    mesh.receiveShadow = true;
  }
}
