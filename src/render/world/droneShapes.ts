/**
 * The small enemies as merged geometry, built once. Each fills its hitbox from data/drones.ts and
 * stays within 1,500 triangles. Painted like the enemy's mechs.
 */
import type { BufferGeometry } from 'three';
import { DRONES } from '../../data/drones';
import { ENEMY_D } from '../mechs/trawlerD';
import { Kit, type P2 } from './kit';

/** How high the crawler's turret ring and its gun sit above the ground. */
export const TURRET_RING = 2.4;
export const BARREL_HEIGHT = DRONES.crawler.muzzle.y;

export interface DroneShapes {
  skimmer: { hull: BufferGeometry; gun: BufferGeometry; glow: BufferGeometry; wreck: BufferGeometry };
  /** `turret` and `barrel` turn about the drone's middle. The barrel is built about its trunnion. */
  crawler: { hull: BufferGeometry; turret: BufferGeometry; barrel: BufferGeometry; glow: BufferGeometry; wreck: BufferGeometry };
}

const P = ENEMY_D;
const SOOT = 0x1c1a18;
const ALONG_Z = Math.PI / 2;

/** A side view outline as [z, y] points, given width across X. */
const side = (k: Kit, outline: readonly P2[], width: number, x = 0): Kit =>
  k.prism(outline.map(([z, y]): P2 => [-z, y]), width, { x, ry: Math.PI / 2 });

const painted = (): Kit => {
  const k = new Kit();
  k.vary = 0.05;
  return k;
};

/** A hover sled: a flat armored hull on a skirt, a fan pod at each rear corner, a cab and a gun. */
const skimmer = (): DroneShapes['skimmer'] => {
  const k = painted();
  const glow = new Kit();
  side(k.tint(P.base), [[-2.8, 1.85], [-1.7, 2.6], [1.9, 2.6], [2.6, 2.3], [2.6, 1.8], [-2.3, 1.55]], 2.6);
  side(k.tint(SOOT), [[-2.3, 1.55], [2.5, 1.8], [2.2, 1.25], [-1.9, 1.2]], 3.0);
  for (const s of [-1, 1]) {
    side(k.tint(P.alt), [[-2.2, 1.6], [-1.2, 2.25], [1.0, 2.2], [1.0, 1.5]], 0.45, s * 1.5);
    // Fan pods: a duct with a dark mouth and a guard bar.
    k.tint(P.dark).cyl(0.62, 0.7, 1.7, { x: s * 1.18, y: 2.2, z: 2.0, rx: ALONG_Z }, 10);
    k.tint(SOOT).cyl(0.46, 0.46, 0.1, { x: s * 1.18, y: 2.2, z: 2.9, rx: ALONG_Z }, 10);
    k.tint(P.metal).box(1.1, 0.09, 0.08, { x: s * 1.18, y: 2.2, z: 2.95 });
    k.tint(P.stripe).box(0.06, 0.18, 1.6, { x: s * 1.74, y: 1.9, z: -0.1 });
    glow.tint(P.light).box(0.34, 0.11, 0.06, { x: s * 0.8, y: 1.9, z: -2.62 });
    glow.tint(P.lens).box(0.5, 0.05, 1.8, { x: s * 1.1, y: 1.19, z: 0 });
  }
  side(k.tint(P.alt), [[-1.3, 2.55], [-0.7, 3.15], [0.6, 3.2], [1.1, 2.55]], 1.3);
  glow.tint(P.light).box(0.9, 0.1, 0.04, { y: 2.9, z: -1.02, rx: -0.75 });
  k.tint(P.cable).strut([0.55, 3.1, 0.5], [0.65, 3.9, 0.9], 0.025, 4);

  const gun = painted();
  gun.tint(P.dark).box(0.62, 0.42, 0.9, { y: 2.2, z: -1.95 });
  for (const s of [-1, 1]) gun.tint(P.metal).cyl(0.075, 0.075, 1.2, { x: s * 0.13, y: 2.2, z: -2.3, rx: ALONG_Z }, 6);
  gun.tint(P.steel).box(0.45, 0.2, 0.12, { y: 2.2, z: -2.82 });

  // Come to rest on its belly, broken.
  const w = painted();
  side(w.tint(0x2a2725), [[-2.6, 0.55], [-1.6, 1.15], [0.6, 0.95], [1.0, 0.2], [-2.2, 0.05]], 2.6);
  w.tint(0x211f1d).box(2.3, 0.45, 1.8, { x: 0.35, y: 0.35, z: 1.9, ry: 0.35, rz: 0.2 });
  w.tint(P.dark).cyl(0.62, 0.7, 1.5, { x: -1.5, y: 0.55, z: 2.0, rx: ALONG_Z, ry: -0.5 }, 9);
  w.tint(0x35302c).box(1.0, 0.12, 1.4, { x: 1.7, y: 0.2, z: -0.6, ry: 0.7, rz: -0.3 });
  w.tint(P.metal).strut([0.2, 0.6, 0.2], [0.9, 1.7, 0.7], 0.06, 5);

  return { hull: k.build(0.25), gun: gun.build(0.25), glow: glow.build(), wreck: w.build(0.25) };
};

/** A tracked gun carriage with a low turret and one long gun. */
const crawler = (): DroneShapes['crawler'] => {
  const k = painted();
  const glow = new Kit();
  for (const s of [-1, 1]) {
    // Track: the run of the belt, road wheels and a guard over the top.
    side(k.tint(SOOT), [[-3.2, 0.7], [-2.6, 0.0], [2.6, 0.0], [3.2, 0.7], [2.8, 1.35], [-2.8, 1.35]], 0.75, s * 1.55);
    for (const z of [-2.3, -0.8, 0.8, 2.3]) k.tint(P.metal).cyl(0.5, 0.5, 0.16, { x: s * 1.96, y: 0.6, z, rz: ALONG_Z }, 9);
    side(k.tint(P.alt), [[-3.1, 1.2], [-2.7, 1.55], [2.9, 1.55], [3.2, 1.2]], 0.9, s * 1.55);
    glow.tint(P.light).box(0.24, 0.13, 0.06, { x: s * 1.5, y: 1.4, z: -3.02 });
  }
  side(k.tint(P.base), [[-3.0, 1.0], [-1.9, 2.3], [2.2, 2.3], [3.0, 1.8], [2.8, 0.7], [-2.5, 0.6]], 2.3);
  for (let i = 0; i < 4; i++) k.tint(SOOT).box(1.6, 0.07, 0.22, { y: 2.32, z: 1.2 + i * 0.34 });
  k.tint(P.dark).cyl(1.25, 1.35, 0.2, { y: TURRET_RING - 0.05 }, 12);
  k.tint(P.stripe).box(0.5, 0.03, 1.0, { x: -0.8, y: 2.32, z: -1.3 });

  const t = painted();
  side(t.tint(P.base), [[-1.3, TURRET_RING], [-1.15, 3.35], [-0.3, 3.6], [1.4, 3.5], [1.7, TURRET_RING + 0.1]], 2.2);
  t.tint(P.alt).box(2.5, 0.5, 1.1, { y: 2.95, z: 0.6 });
  t.tint(P.dark).cyl(0.42, 0.46, 0.16, { x: 0.5, y: 3.62, z: 0.5 }, 8);
  t.tint(P.cable).strut([-0.8, 3.5, 1.2], [-0.95, 4.7, 1.5], 0.025, 4);
  t.tint(P.glass).box(0.34, 0.2, 0.08, { x: -0.65, y: 3.25, z: -1.22 });

  // About the trunnion at the origin, pointing -Z. The tip reaches the muzzle.
  const b = painted();
  const tip = -DRONES.crawler.muzzle.z;
  b.tint(P.dark).box(0.8, 0.6, 0.7, { z: -1.2 });
  b.tint(P.metal).cyl(0.17, 0.2, tip - 1.5, { z: -(tip + 1.5) / 2, rx: ALONG_Z }, 8);
  b.tint(P.dark).cyl(0.27, 0.27, 0.42, { z: -tip + 0.21, rx: ALONG_Z }, 8);

  // Burnt out: tracks still under it, the turret knocked off its ring.
  const w = painted();
  for (const s of [-1, 1]) side(w.tint(SOOT), [[-3.0, 0.6], [-2.5, 0.0], [2.5, 0.0], [3.0, 0.6], [2.6, 1.1], [-2.7, 1.1]], 0.75, s * 1.55);
  side(w.tint(0x2a2725), [[-2.8, 0.7], [-1.8, 1.7], [2.0, 1.6], [2.8, 0.6]], 2.3);
  side(w.tint(0x211f1d), [[-1.2, 0], [-1.0, 0.9], [1.3, 0.9], [1.6, 0]], 2.1, 0.6);
  w.tint(P.dark).cyl(0.17, 0.2, 2.2, { x: 1.7, y: 1.0, z: -1.9, rx: ALONG_Z + 0.35, ry: -0.5 }, 7);
  w.tint(0x35302c).box(0.9, 0.12, 1.3, { x: -2.3, y: 0.2, z: 1.0, ry: 0.5, rz: 0.25 });

  return { hull: k.build(0.25), turret: t.build(0.25), barrel: b.build(0.25), glow: glow.build(), wreck: w.build(0.25) };
};

export const droneShapes = (): DroneShapes => ({ skimmer: skimmer(), crawler: crawler() });
