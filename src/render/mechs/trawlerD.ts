import type { ChassisLayout, Loadout, WeaponId } from '../../types';
import type { Kit, P2, Place } from '../world/kit';
import { ALONG_X, ALONG_Z, Draft, type ShipParts } from './ship';

/**
 * The Trawler as a 55 ton war machine: a hunched hull between wide shoulders, a small armored
 * cockpit high in the nose, weapon pods for arms, and thick legs on exposed joints.
 */
export interface PaintD {
  base: number;
  /** Second shade of the base coat, for overlapping plates. */
  alt: number;
  /** Frames and structure under the armor. */
  dark: number;
  metal: number;
  steel: number;
  cable: number;
  glass: number;
  /** Stenciled numbers. */
  mark: number;
  /** Unit stripe. */
  stripe: number;
  light: number;
  lens: number;
  number: string;
}

export const PLAYER_D: PaintD = {
  base: 0x58573f, alt: 0x4b4e39, dark: 0x2a2b26, metal: 0x4b4c4c, steel: 0x9b9c9a, cable: 0x1a1a1b, glass: 0x0a1014,
  mark: 0xb5af92, stripe: 0x7c3423, light: 0xffe9b8, lens: 0x9fe8ff, number: '27',
};
export const ENEMY_D: PaintD = {
  base: 0x777a7d, alt: 0x64686c, dark: 0x2b2c2f, metal: 0x444446, steel: 0x8e8f92, cable: 0x161617, glass: 0x140c0c,
  mark: 0xc9c9c2, stripe: 0xb08a2a, light: 0xff3b24, lens: 0xff8a5c, number: '61',
};

const SOOT = 0x1c1a18;
const DUST = 0x6f6554;

/**
 * An armor slab: a side-view outline as [z, y] points, `width` across X, every edge chamfered.
 * The chamfers catch the light, which is most of what makes plate read as thick.
 */
const slab = (k: Kit, outline: readonly P2[], width: number, bevel: number, x = 0, place: Place = {}): Kit => {
  let cz = 0;
  let cy = 0;
  for (const [z, y] of outline) {
    cz += z / outline.length;
    cy += y / outline.length;
  }
  const full = outline.map(([z, y]): P2 => [-z, y]);
  const inset = outline.map(([z, y]): P2 => {
    const dz = z - cz;
    const dy = y - cy;
    const shrink = Math.max(0, 1 - (bevel * 1.3) / (Math.hypot(dz, dy) || 1));
    return [-(cz + dz * shrink), cy + dy * shrink];
  });
  const h = width / 2;
  return k.loft(
    [{ z: -h, pts: inset }, { z: -h + bevel, pts: full }, { z: h - bevel, pts: full }, { z: h, pts: inset }],
    undefined,
    { x, ry: Math.PI / 2, ...place },
  );
};

/** A chamfered box. */
const plate = (k: Kit, w: number, h: number, d: number, bevel: number, place: Place = {}): Kit => {
  const ring = (x: number, y: number): P2[] => [[-x, -y], [x, -y], [x, y], [-x, y]];
  const outer = ring(w / 2, h / 2);
  const inner = ring(w / 2 - bevel, h / 2 - bevel);
  return k.loft(
    [{ z: -d / 2, pts: inner }, { z: -d / 2 + bevel, pts: outer }, { z: d / 2 - bevel, pts: outer }, { z: d / 2, pts: inner }],
    undefined,
    place,
  );
};

const FONT: Record<string, readonly string[]> = {
  '0': ['111', '101', '101', '101', '111'], '1': ['010', '110', '010', '010', '111'], '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'], '4': ['101', '101', '111', '001', '001'], '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'], '7': ['111', '001', '010', '010', '010'], '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
};

/** Stenciled digits facing +Z of `place`, centered on it. `px` is the size of one stencil cell. */
const stencil = (k: Kit, text: string, px: number, place: Place): void => {
  k.push(place);
  const width = text.length * 4 - 1;
  for (let c = 0; c < text.length; c++) {
    const rows = FONT[text[c] ?? ''];
    if (!rows) continue;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r] ?? '';
      for (let i = 0; i < row.length; i++) {
        if (row[i] !== '1') continue;
        let run = 1;
        while (row[i + run] === '1') run++;
        k.box(run * px, px, 0.012, { x: (c * 4 + i + run / 2 - width / 2) * px, y: (2 - r) * px });
        i += run;
      }
    }
  }
  k.pop();
};

/** A piston: a sleeve from `a` part of the way to `b`, and a bright rod the rest. */
const piston = (k: Kit, p: PaintD, a: readonly [number, number, number], b: readonly [number, number, number], r: number): void => {
  const mid: [number, number, number] = [a[0] + (b[0] - a[0]) * 0.55, a[1] + (b[1] - a[1]) * 0.55, a[2] + (b[2] - a[2]) * 0.55];
  k.tint(p.dark).strut(a, mid, r, 8);
  k.tint(p.steel).strut(mid, b, r * 0.55, 6);
  k.tint(p.metal).ball(r * 1.2, { x: a[0], y: a[1], z: a[2] }, 6).ball(r * 1.1, { x: b[0], y: b[1], z: b[2] }, 6);
};

const torso = (d: Draft, p: PaintD, enemy: boolean): void => {
  const k = d.paint.torso;
  const glow = d.glow.torso;

  // Waist: the turret ring and the belly under the hull.
  k.tint(p.metal).cyl(1.1, 1.2, 0.75, { y: -0.12 }, 16);
  k.tint(p.dark).cyl(1.5, 1.5, 0.2, { y: 0.34 }, 16);
  slab(k.tint(p.dark), [[-1.5, 0.42], [-2.0, 1.05], [1.95, 1.05], [1.5, 0.42]], 2.7, 0.08);

  // The hull: nose low and forward, rising to a hunch behind the cockpit, then the engine deck.
  slab(k.tint(p.base), [
    [-2.0, 0.95], [-2.7, 1.6], [-2.95, 2.6], [-2.75, 3.9], [-1.8, 4.35], [0.2, 4.95], [1.7, 4.7], [2.45, 3.4], [2.3, 1.4],
    [1.9, 0.95],
  ], 2.3, 0.12);
  // A glacis plate laid over the nose, and a chin under it.
  slab(k.tint(p.alt), [[-2.25, 1.25], [-2.72, 1.75], [-2.97, 2.68], [-2.84, 2.76], [-2.55, 1.85], [-2.1, 1.35]], 1.7, 0.05);
  slab(k.tint(p.dark), [[-1.9, 0.9], [-2.45, 1.3], [-2.35, 1.5], [-1.8, 1.15]], 1.2, 0.04);

  // Side hulls, with an outer plate bolted over each.
  for (const side of [-1, 1] as const) {
    slab(k.tint(p.alt), [
      [-1.7, 1.1], [-2.2, 2.0], [-2.05, 3.5], [-1.0, 4.15], [1.3, 4.15], [2.1, 3.1], [2.0, 1.3], [1.5, 1.0],
    ], 0.8, 0.1, side * 1.55);
    slab(k.tint(p.base), [[-1.45, 1.5], [-1.85, 2.2], [-1.72, 3.3], [-0.9, 3.8], [0.3, 3.8], [0.3, 1.5]], 0.14, 0.05, side * 1.98);
    stencil(k.tint(p.mark), p.number, 0.13, { x: side * 2.056, y: 2.55, z: -0.75, ry: (side * Math.PI) / 2 });
    // Shoulder: the joint, and a pauldron over the arm.
    k.tint(p.metal).cyl(0.6, 0.6, 0.34, { x: side * 2.02, y: 2.2, z: -0.3, ...ALONG_X }, 14);
    k.tint(p.steel).cyl(0.2, 0.2, 0.4, { x: side * 2.04, y: 2.2, z: -0.3, ...ALONG_X }, 8);
    // A thick block of armor over the arm, with a skirt hung from its outer edge.
    plate(k.tint(p.base), 1.85, 0.62, 3.0, 0.14, { x: side * 2.8, y: 4.3, z: -0.1, rz: -side * 0.22 });
    plate(k.tint(p.alt), 1.2, 0.2, 2.2, 0.06, { x: side * 2.75, y: 4.68, z: 0.0, rz: -side * 0.22 });
    plate(k.tint(p.alt), 0.26, 0.95, 2.7, 0.07, { x: side * 3.66, y: 3.72, z: -0.1, rz: -side * 0.1 });
    k.tint(p.dark).box(0.9, 0.7, 1.6, { x: side * 2.3, y: 3.8, z: -0.1 });
    // Ladder rungs up the flank behind the arm.
    for (let i = 0; i < 6; i++) k.tint(p.metal).box(0.1, 0.035, 0.36, { x: side * 2.0, y: 1.35 + i * 0.36, z: 1.55 });
    // Vent slats in the flank.
    for (let i = 0; i < 4; i++) k.tint(SOOT).box(0.06, 0.07, 0.9, { x: side * 1.955, y: 3.45 - i * 0.16, z: 1.05 });
  }
  k.push({ x: -2.8, y: 4.3, z: -0.1, rz: 0.22 }).tint(p.stripe).box(0.34, 0.012, 3.02, { x: -0.7, y: 0.312 }).pop();

  // Top deck: hatch, grab rails, the shoulder hardpoint.
  k.tint(p.dark).cyl(0.42, 0.46, 0.14, { y: 4.86, z: 0.75 }, 10);
  k.tint(p.metal).box(0.3, 0.05, 0.06, { y: 4.95, z: 0.75 });
  for (const side of [-1, 1] as const) {
    k.tint(p.metal).strut([side * 0.75, 4.6, 0.2], [side * 0.75, 5.0, 0.25], 0.025, 4);
    k.tint(p.metal).strut([side * 0.75, 4.6, 1.3], [side * 0.75, 4.92, 1.25], 0.025, 4);
    k.tint(p.metal).strut([side * 0.75, 5.0, 0.25], [side * 0.75, 4.92, 1.25], 0.025, 4);
  }
  k.tint(p.dark).cyl(0.5, 0.56, 0.2, { y: 4.74, z: -0.5 }, 8);
  k.tint(p.metal).cyl(0.3, 0.3, 0.2, { y: 4.84, z: -0.5 }, 8);

  // Engine deck and back: louvres, two exhausts, a stowage box.
  slab(k.tint(p.dark), [[2.25, 1.45], [2.72, 1.75], [2.78, 3.15], [2.3, 3.45]], 1.9, 0.06);
  for (let i = 0; i < 5; i++) k.tint(SOOT).box(1.6, 0.06, 0.14, { y: 1.95 + i * 0.25, z: 2.8, rx: 0.6 });
  for (const side of [-1, 1] as const) {
    k.tint(p.metal).cyl(0.17, 0.22, 0.95, { x: side * 0.72, y: 4.62, z: 2.0, rx: -0.4 }, 8);
    k.tint(SOOT).cyl(0.2, 0.2, 0.2, { x: side * 0.72, y: 5.03, z: 2.17, rx: -0.4 }, 8);
  }
  plate(k.tint(p.alt), 1.1, 0.5, 0.5, 0.05, { y: 3.85, z: 2.3, rx: -0.5 });

  if (enemy) {
    // A slit of sensors instead of glass, shields raised above the shoulders, a fin down the back.
    plate(k.tint(p.dark), 1.9, 0.95, 0.16, 0.05, { y: 3.4, z: -2.84, rx: 0.125 });
    glow.tint(p.light).box(1.25, 0.09, 0.04, { y: 3.42, z: -2.94 });
    glow.tint(p.light).box(0.12, 0.12, 0.04, { x: -0.7, y: 3.7, z: -2.9 });
    for (const side of [-1, 1] as const) {
      slab(k.tint(p.base), [[-1.5, 3.5], [-1.75, 4.4], [-1.2, 5.55], [0.9, 5.55], [1.3, 4.3], [1.1, 3.5]], 0.2, 0.06, side * 3.3, {
        rz: -side * 0.1,
      });
      k.tint(p.stripe).box(0.012, 0.3, 2.0, { x: side * 3.52, y: 5.05, z: -0.2 });
    }
    slab(k.tint(p.alt), [[-0.2, 4.6], [0.3, 5.5], [1.9, 5.5], [2.3, 4.3]], 0.45, 0.08);
  } else {
    // The cockpit: two panes of dark glass in a heavy frame, with a brow over it and a window each side.
    k.tint(p.glass).box(1.56, 0.78, 0.06, { y: 3.42, z: -2.81, rx: 0.125 });
    k.tint(p.dark).box(0.09, 0.84, 0.12, { y: 3.42, z: -2.83, rx: 0.125 });
    for (const side of [-1, 1] as const) {
      k.tint(p.dark).box(0.14, 0.95, 0.18, { x: side * 0.85, y: 3.42, z: -2.8, rx: 0.125 });
      k.tint(p.glass).box(0.05, 0.5, 0.85, { x: side * 1.165, y: 3.52, z: -2.2 });
      k.tint(p.dark).box(0.07, 0.08, 0.95, { x: side * 1.17, y: 3.8, z: -2.2 }).box(0.07, 0.08, 0.95, { x: side * 1.17, y: 3.24, z: -2.2 });
      // Whip antennae from the back of the hunch.
      k.tint(p.cable).strut([side * 0.95, 4.35, 1.65], [side * 1.05, 7.2, 2.15], 0.022, 4);
      k.tint(p.metal).cyl(0.06, 0.08, 0.25, { x: side * 0.95, y: 4.78, z: 1.65 }, 6);
    }
    k.tint(p.dark).box(1.8, 0.12, 0.2, { y: 2.98, z: -2.87 });
    // One lamp cluster, low on the left cheek.
    k.tint(p.dark).box(0.5, 0.26, 0.14, { x: -0.5, y: 1.72, z: -2.72, rx: -0.45 });
    glow.tint(p.light).box(0.16, 0.12, 0.04, { x: -0.6, y: 1.7, z: -2.8, rx: -0.45 }).box(0.16, 0.12, 0.04, { x: -0.38, y: 1.7, z: -2.8, rx: -0.45 });
    plate(k.tint(p.base), 2.0, 0.2, 0.75, 0.05, { y: 4.0, z: -2.52, rx: 0.32 });
    // A sensor head beside the hatch.
    k.tint(p.dark).box(0.4, 0.4, 0.5, { x: -0.55, y: 4.62, z: -1.35 });
    k.tint(p.glass).box(0.3, 0.2, 0.04, { x: -0.55, y: 4.68, z: -1.61 });
  }
};

const pelvis = (k: Kit, p: PaintD): void => {
  slab(k.tint(p.dark), [[-1.0, -0.72], [-1.3, 0.1], [-0.8, 0.7], [0.8, 0.7], [1.3, 0.1], [1.0, -0.72]], 2.3, 0.08);
  slab(k.tint(p.alt), [[-1.25, -1.15], [-1.56, -0.2], [-1.32, 0.55], [-1.1, 0.48], [-1.05, -1.05]], 1.2, 0.06);
  slab(k.tint(p.alt), [[1.15, -0.9], [1.46, -0.1], [1.3, 0.5], [1.08, 0.45], [1.02, -0.85]], 1.35, 0.06);
  for (const side of [-1, 1] as const) {
    k.tint(p.metal).cyl(0.66, 0.66, 0.5, { x: side * 1.5, ...ALONG_X }, 14);
    k.tint(p.steel).cyl(0.24, 0.24, 1.2, { x: side * 1.5, ...ALONG_X }, 8);
    plate(k.tint(p.base), 0.16, 1.25, 1.5, 0.05, { x: side * 2.3, y: 0.15, rz: -side * 0.1 });
    k.tint(p.cable).strut([side * 0.55, 0.55, 0.85], [side * 0.45, 1.0, 0.95], 0.06, 5);
    k.tint(p.cable).strut([side * 0.35, 0.55, -0.8], [side * 0.3, 1.0, -0.9], 0.05, 5);
  }
};

const leg = (d: Draft, p: PaintD, side: -1 | 1, thighLength: number, shinLength: number): void => {
  const thigh = side < 0 ? d.paint.thighL : d.paint.thighR;
  const shin = side < 0 ? d.paint.shinL : d.paint.shinR;
  const foot = side < 0 ? d.paint.footL : d.paint.footR;
  const t = thighLength / 2;
  const s = shinLength / 2;

  // Thigh: a frame with a thick plate over the front and outside, and the drive piston behind.
  thigh.tint(p.metal).box(0.72, thighLength - 0.5, 0.8);
  slab(thigh.tint(p.base), [[-0.78, 1.25], [-0.98, 0.2], [-0.82, -1.15], [-0.35, -1.3], [-0.3, 1.3]], 1.5, 0.09);
  plate(thigh.tint(p.alt), 0.16, 2.2, 1.35, 0.05, { x: side * 0.8, y: 0.05, z: 0.1 });
  slab(thigh.tint(p.alt), [[0.42, 1.15], [0.86, 0.85], [0.92, -0.85], [0.5, -1.15]], 1.2, 0.07);
  piston(thigh, p, [-side * 0.5, 1.05, 0.5], [-side * 0.5, -1.15, 0.5], 0.13);
  thigh.tint(p.cable).strut([-side * 0.42, 1.3, 0.25], [-side * 0.44, -1.3, 0.3], 0.05, 5);
  thigh.tint(p.cable).strut([-side * 0.44, 1.3, 0.05], [-side * 0.46, -1.3, 0.1], 0.04, 5);
  // Knee: the joint and a cap that juts forward.
  thigh.tint(p.metal).cyl(0.56, 0.56, 1.25, { y: -t, ...ALONG_X }, 14);
  thigh.tint(p.steel).cyl(0.2, 0.2, 1.4, { y: -t, ...ALONG_X }, 8);
  slab(thigh.tint(p.alt), [[-0.5, -t + 0.6], [-1.08, -t + 0.12], [-1.02, -t - 0.45], [-0.45, -t - 0.62]], 1.05, 0.08);

  // Shin: heavier toward the ankle.
  shin.tint(p.metal).box(0.62, shinLength - 0.4, 0.7);
  slab(shin.tint(p.base), [
    [-0.6, 0.95], [-0.86, -0.2], [-1.02, -1.3], [-0.2, -1.5], [0.9, -1.3], [0.8, -0.2], [0.5, 0.95],
  ], 1.6, 0.1);
  slab(shin.tint(p.alt), [[-0.86, 0.35], [-1.13, -1.22], [-0.98, -1.32], [-0.74, 0.3]], 0.95, 0.05);
  piston(shin, p, [0, 1.3, 0.55], [0, -0.6, 0.98], 0.13);
  for (let i = 0; i < 3; i++) shin.tint(SOOT).box(0.05, 0.07, 0.55, { x: side * 0.805, y: -0.55 - i * 0.17, z: 0.1 });
  stencil(shin.tint(p.mark), p.number, 0.07, { x: side * 0.806, y: 0.35, z: 0.05, ry: (side * Math.PI) / 2 });
  shin.tint(p.metal).cyl(0.44, 0.44, 1.15, { y: -s, ...ALONG_X }, 12);

  // Foot: a wedge with two toes ahead and a spur behind.
  slab(foot.tint(p.base), [[-1.2, 0], [-1.36, 0.36], [-0.7, 0.88], [0.5, 0.88], [1.0, 0.46], [1.05, 0]], 1.8, 0.09);
  for (const toe of [-0.56, 0.56]) {
    slab(foot.tint(p.alt), [[-1.1, 0], [-2.0, 0], [-2.06, 0.26], [-1.32, 0.62], [-1.1, 0.56]], 0.76, 0.07, toe);
    piston(foot, p, [toe, 0.86, -0.75], [toe, 0.5, -1.55], 0.07);
  }
  slab(foot.tint(p.dark), [[0.9, 0], [1.55, 0], [1.5, 0.3], [0.95, 0.52]], 0.95, 0.06);
  slab(foot.tint(p.alt), [[-0.72, 0.82], [-0.95, 1.22], [-0.62, 1.4], [-0.45, 0.86]], 1.05, 0.05);
  for (const out of [-1, 1]) foot.tint(p.dark).box(0.2, 0.3, 0.9, { x: out * 0.96, y: 0.2, z: -0.1 });
};

/** The pod's mounting, common to every arm: the block that rides the shoulder joint. */
const mount = (k: Kit, p: PaintD, side: -1 | 1): void => {
  k.tint(p.metal).cyl(0.5, 0.5, 0.36, { x: -side * 0.56, ...ALONG_X }, 12);
  k.tint(p.dark).box(0.5, 0.9, 1.1, { x: -side * 0.42, y: 0, z: 0.1 });
};

const arm = (d: Draft, p: PaintD, side: -1 | 1, weapon: WeaponId | null): void => {
  const k = side < 0 ? d.paint.armL : d.paint.armR;
  const glow = side < 0 ? d.glow.armL : d.glow.armR;
  mount(k, p, side);
  const x = side * 0.08;

  if (weapon === null) {
    // No weapon fitted: the housing with a blanking plate over the port.
    slab(k.tint(p.base), [[1.55, -0.7], [1.7, 0.45], [1.2, 0.72], [-0.7, 0.72], [-1.25, 0.2], [-1.25, -0.6], [-0.6, -0.85]], 1.15, 0.09, x);
    plate(k.tint(p.dark), 0.8, 0.6, 0.1, 0.03, { x, y: -0.2, z: -1.27 });
    return;
  }

  if (weapon === 'arcCutter' || weapon === 'needleArray') {
    // Energy weapon: a finned capacitor housing, and a short emitter between two focusing rails.
    slab(k.tint(p.base), [
      [1.75, -0.75], [1.85, 0.2], [1.5, 0.72], [-0.45, 0.72], [-0.95, 0.35], [-0.95, -0.7], [-0.2, -0.92], [1.2, -0.92],
    ], 1.2, 0.09, x);
    for (let i = 0; i < 7; i++) k.tint(p.dark).box(1.3, 0.4, 0.07, { x, y: 0.78, z: 0.05 + i * 0.22 });
    for (const row of [0, 1]) {
      k.tint(p.steel).cyl(0.17, 0.17, 1.3, { x: x + side * 0.66, y: -0.55 + row * 0.42, z: 0.5, ...ALONG_Z }, 8);
    }
    k.tint(p.dark).cyl(0.36, 0.4, 0.5, { x, y: -0.1, z: -1.15, ...ALONG_Z }, 12);
    k.tint(p.metal).cyl(0.24, 0.3, 0.55, { x, y: -0.1, z: -1.62, ...ALONG_Z }, 12);
    k.tint(p.steel).cyl(0.33, 0.33, 0.1, { x, y: -0.1, z: -1.5, ...ALONG_Z }, 12);
    k.tint(p.steel).cyl(0.3, 0.3, 0.12, { x, y: -0.1, z: -1.97, ...ALONG_Z }, 12);
    glow.tint(p.lens).cyl(0.19, 0.19, 0.05, { x, y: -0.1, z: -2.07, ...ALONG_Z }, 10);
    for (const rail of [-1, 1]) {
      slab(k.tint(p.alt), [[-0.9, -0.24], [-2.05, -0.2], [-2.1, -0.1], [-2.05, 0], [-0.9, 0.04]], 0.1, 0.03, x + rail * 0.45);
      k.tint(p.cable).strut([x + rail * 0.3, 0.5, -0.5], [x + rail * 0.26, 0.12, -1.2], 0.05, 5);
    }
    return;
  }

  // Cannon: a receiver with the magazine on top, a recoil sleeve, and a thick barrel with a brake.
  slab(k.tint(p.base), [[1.8, -0.62], [1.8, 0.45], [1.3, 0.72], [-0.3, 0.72], [-0.72, 0.4], [-0.72, -0.78], [1.3, -0.88]], 1.15, 0.09, x);
  plate(k.tint(p.alt), 0.85, 0.42, 1.25, 0.05, { x, y: 0.9, z: 0.85 });
  k.tint(p.dark).box(0.3, 0.3, 0.5, { x: x + side * 0.2, y: 0.8, z: -0.02, rx: 0.5 });
  k.tint(p.dark).box(0.07, 0.3, 0.6, { x: x + side * 0.59, y: 0.1, z: 0.3 });
  k.tint(p.dark).cyl(0.4, 0.44, 0.8, { x, y: -0.1, z: -1.0, ...ALONG_Z }, 12);
  k.tint(p.metal).cyl(0.27, 0.3, 0.75, { x, y: -0.1, z: -1.5, ...ALONG_Z }, 12);
  k.tint(p.dark).cyl(0.37, 0.37, 0.4, { x, y: -0.1, z: -1.9, ...ALONG_Z }, 10);
  k.tint(SOOT).cyl(0.2, 0.2, 0.02, { x, y: -0.1, z: -2.105, ...ALONG_Z }, 10);
  for (const slot of [-1, 1]) k.tint(SOOT).box(0.08, 0.16, 0.26, { x: x + slot * 0.35, y: -0.1, z: -1.9 });
  for (const rod of [-1, 1]) {
    k.tint(p.dark).strut([x + rod * 0.26, -0.56, -0.5], [x + rod * 0.26, -0.56, -1.05], 0.1, 6);
    k.tint(p.steel).strut([x + rod * 0.26, -0.56, -1.05], [x + rod * 0.26, -0.5, -1.55], 0.055, 6);
  }
};

/** What the pilot sees of the machine: the dashboard, the canopy frame, and nothing in the middle. */
const cockpit = (k: Kit, p: PaintD, eye: ChassisLayout['eye']): void => {
  const { y, z } = eye;
  // Dashboard: a hooded coaming across the bottom, lower in the middle than at the sides.
  slab(k.tint(p.dark), [[z - 0.62, y - 0.95], [z - 0.62, y - 0.56], [z - 1.25, y - 0.7], [z - 1.3, y - 1.0]], 1.5, 0.03);
  for (const side of [-1, 1] as const) {
    slab(k.tint(p.dark), [[z - 0.6, y - 0.95], [z - 0.6, y - 0.46], [z - 1.2, y - 0.6], [z - 1.3, y - 1.0]], 1.0, 0.03, side * 1.2);
    k.tint(p.metal).box(0.5, 0.26, 0.04, { x: side * 1.1, y: y - 0.5, z: z - 0.62, rx: -0.2 });
    // Canopy: a pillar each side leaning in to the roof, and a rail from it back along the side.
    k.tint(p.metal).beam([side * 1.42, y - 0.58, z - 1.35], [side * 0.95, y + 0.85, z - 1.05], 0.055, 0.08);
    k.tint(p.dark).beam([side * 1.42, y - 0.56, z - 1.35], [side * 1.9, y - 0.5, z - 0.5], 0.08, 0.08);
    k.tint(p.dark).beam([side * 0.95, y + 0.85, z - 1.05], [side * 1.5, y + 0.9, z - 0.4], 0.07, 0.07);
    k.tint(p.metal).beam([side * 1.38, y - 0.2, z - 1.33], [side * 1.75, y + 0.55, z - 0.7], 0.03, 0.03);
  }
  // Roof: the brow of the canopy, and a switch panel hung from it off to one side.
  slab(k.tint(p.dark), [[z - 0.55, y + 0.95], [z - 0.95, y + 0.8], [z - 0.95, y + 0.7], [z - 0.5, y + 0.78]], 2.2, 0.03);
  k.tint(p.metal).box(0.5, 0.16, 0.2, { x: 0.55, y: y + 0.7, z: z - 0.7 });
  // The inside of the hull is in its own shade.
  k.wash((_, __, color) => color.multiplyScalar(0.55));
};

/** Dirt, soot and shade, laid over the paint by where a surface is and which way it faces. */
const weather = (d: Draft): void => {
  const dust = { r: ((DUST >> 16) & 255) / 255, g: ((DUST >> 8) & 255) / 255, b: (DUST & 255) / 255 };
  const dirty = (kit: Kit, amount: (y: number) => number, shade = 1): void => {
    kit.wash((position, normal, color) => {
      // The legs stand in the hull's shade and in their own dirt: a tone darker than the hull.
      color.multiplyScalar(normal.y < -0.5 ? 0.6 * shade : shade);
      const a = Math.min(1, Math.max(0, amount(position.y)));
      color.r += (dust.r - color.r) * a;
      color.g += (dust.g - color.g) * a;
      color.b += (dust.b - color.b) * a;
    });
  };
  dirty(d.paint.torso, () => 0);
  dirty(d.paint.pelvis, () => 0.12);
  dirty(d.paint.thighL, (y) => 0.1 - y * 0.05, 0.78);
  dirty(d.paint.thighR, (y) => 0.1 - y * 0.05, 0.78);
  dirty(d.paint.shinL, (y) => 0.2 - y * 0.12, 0.78);
  dirty(d.paint.shinR, (y) => 0.2 - y * 0.12, 0.78);
  dirty(d.paint.footL, (y) => 0.45 - y * 0.2, 0.78);
  dirty(d.paint.footR, (y) => 0.45 - y * 0.2, 0.78);
  // Soot round the muzzles and the exhausts.
  for (const kit of [d.paint.armL, d.paint.armR]) {
    kit.wash((position, normal, color) => {
      if (normal.y < -0.5) color.multiplyScalar(0.6);
      if (position.z < -1.45) color.lerp(color.clone().setHex(SOOT), Math.min(0.75, (-1.45 - position.z) * 1.6));
    });
  }
  d.paint.torso.wash((position, _, color) => {
    const back = Math.hypot(position.z - 2.2, position.y - 4.6);
    if (back < 1.1) color.lerp(color.clone().setHex(SOOT), (1.1 - back) * 0.6);
  });
};

export const trawlerD = (layout: ChassisLayout, loadout: Readonly<Loadout>, enemy: boolean): ShipParts => {
  const p = enemy ? ENEMY_D : PLAYER_D;
  const d = new Draft();
  for (const kit of Object.values(d.paint)) kit.vary = 0.035;
  torso(d, p, enemy);
  pelvis(d.paint.pelvis, p);
  for (const side of [-1, 1] as const) {
    leg(d, p, side, layout.thigh, layout.shin);
    arm(d, p, side, loadout.mounts[side < 0 ? 'leftArm' : 'rightArm']?.weapon ?? null);
  }
  weather(d);
  if (!enemy) cockpit(d.cockpit, p, layout.eye);
  return d.finish(0.25);
};
