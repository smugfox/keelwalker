import { LAYOUTS } from '../../data/layout';
import type { ChassisLayout, Loadout, WeaponId } from '../../types';
import type { Kit, P2, Place } from '../world/kit';
import { ALONG_X, ALONG_Z, Draft, SLOTS, type ShipParts } from './ship';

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

type Outline = readonly (readonly [number, number])[];

/** The top of an outline at `z`, for standing things on a deck. */
const deckAt = (outline: Outline, z: number): number => {
  let top = -Infinity;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    if (!a || !b) continue;
    const lo = Math.min(a[0], b[0]);
    const hi = Math.max(a[0], b[0]);
    if (z < lo || z > hi || hi - lo < 1e-6) continue;
    top = Math.max(top, a[1] + ((b[1] - a[1]) * (z - a[0])) / (b[0] - a[0]));
  }
  return top;
};

/**
 * Hull outlines from the side, as [z, y] with forward to the left. Each is convex.
 * The player's machine is a wedge that climbs from front to back: a low blunt bow, the cab pushed
 * forward over it, a deck sloping up to a tall hunch between the shoulders, and the engine
 * falling away behind that. The enemy's runs the other way: a tall slab of a prow over a deep
 * jaw, and a roof that falls in one line to a long low tail.
 * Both decks pass just under the shoulder hardpoint, so a weapon there fires from outside.
 */
const HULL = {
  player: {
    lower: [[-1.9, 0.95], [-3.3, 1.35], [-3.95, 1.85], [-3.95, 2.6], [-2.95, 3.05], [3.3, 3.05], [3.3, 2.7], [2.6, 1.35], [1.9, 0.95]],
    upper: [[-2.9, 2.9], [-2.85, 3.95], [-2.3, 4.25], [0.7, 5.05], [2.3, 5.05], [2.3, 2.9]],
    tail: [[0.4, 2.9], [0.4, 5.0], [0.8, 5.7], [2.6, 5.7], [3.3, 5.2], [3.75, 4.4], [3.75, 2.9], [3.2, 2.3]],
    flank: [[-1.4, 1.1], [-2.5, 1.75], [-2.6, 2.85], [-1.6, 3.9], [0.4, 4.75], [2.4, 5.2], [3.1, 4.5], [3.1, 1.9], [2.0, 1.0]],
  },
  enemy: {
    lower: [[-1.9, 0.95], [-3.2, 1.05], [-3.5, 1.6], [-3.3, 3.05], [3.3, 3.05], [3.3, 2.7], [2.6, 1.35], [1.9, 0.95]],
    upper: [[-3.0, 2.9], [-3.15, 4.7], [-2.85, 5.4], [-2.2, 5.55], [2.4, 3.5], [2.4, 2.9]],
    tail: [[2.2, 2.9], [2.2, 3.6], [4.3, 3.3], [4.4, 2.95], [3.9, 2.5]],
    flank: [[-1.5, 1.1], [-2.6, 1.6], [-2.75, 3.6], [-2.2, 4.9], [-1.2, 5.0], [2.6, 3.3], [2.6, 1.6], [1.8, 1.0]],
  },
} as const satisfies Record<string, Record<string, Outline>>;

/** An exhaust stack leaning back, with a sooty lip. */
const stack = (k: Kit, p: PaintD, x: number, y: number, z: number, height: number, radius: number): void => {
  const lean = 0.35;
  k.tint(p.metal).cyl(radius, radius * 1.25, height, { x, y: y + (Math.cos(lean) * height) / 2, z: z + (Math.sin(lean) * height) / 2, rx: lean }, 8);
  k.tint(SOOT).cyl(radius * 1.15, radius * 1.15, 0.2, { x, y: y + Math.cos(lean) * height, z: z + Math.sin(lean) * height, rx: lean }, 8);
};

const torso = (d: Draft, p: PaintD, enemy: boolean): void => {
  const k = d.paint.torso;
  const glow = d.glow.torso;
  const hull = enemy ? HULL.enemy : HULL.player;
  const deck = (z: number): number => Math.max(deckAt(hull.upper, z), deckAt(hull.tail, z));

  // Waist: the turret ring and the belly under the hull.
  k.tint(p.metal).cyl(1.1, 1.2, 0.75, { y: -0.12 }, 16);
  k.tint(p.dark).cyl(1.5, 1.5, 0.2, { y: 0.34 }, 16);
  slab(k.tint(p.dark), [[-1.5, 0.42], [-2.0, 1.05], [1.95, 1.05], [1.5, 0.42]], 2.7, 0.08);

  // The hull in three pieces: the bow and chassis, the cab and deck over it, the engine behind.
  slab(k.tint(p.alt), hull.lower, 2.5, 0.14);
  slab(k.tint(p.base), hull.upper, 2.3, 0.12);
  slab(k.tint(enemy ? p.dark : p.base), hull.tail, enemy ? 1.9 : 2.36, 0.1);
  // A skid plate under the bow and a towing eye.
  slab(k.tint(p.dark), [[-1.9, 0.88], [-3.2, enemy ? 0.98 : 1.26], [-3.1, enemy ? 1.2 : 1.45], [-1.8, 1.1]], 1.5, 0.04);
  k.tint(p.metal).torus(0.16, 0.045, { y: enemy ? 1.35 : 1.6, z: enemy ? -3.42 : -3.72, rx: 0.5 }, 8, 5);

  // Flanks, with a plate bolted over the front of each and the radiators let into the back.
  for (const side of [-1, 1] as const) {
    slab(k.tint(p.alt), hull.flank, 0.8, 0.1, side * 1.55);
    const face: Outline = enemy
      ? [[-1.5, 1.55], [-2.3, 2.0], [-2.45, 3.5], [-1.95, 4.45], [-1.1, 4.55], [0.35, 3.9], [0.35, 1.55]]
      : [[-1.35, 1.55], [-2.2, 2.15], [-2.25, 2.75], [-1.3, 3.65], [0.35, 4.3], [0.35, 1.55]];
    slab(k.tint(p.base), face, 0.14, 0.05, side * 1.98);
    stencil(k.tint(p.mark), p.number, 0.13, { x: side * 2.056, y: 2.6, z: -1.0, ry: (side * Math.PI) / 2 });
    const top = enemy ? 3.35 : 4.55;
    const end = enemy ? 2.45 : 2.9;
    slab(k.tint(p.dark), [[0.9, 1.75], [0.9, top], [end, top - (enemy ? 0.6 : 0.2)], [end, 1.95]], 0.1, 0.03, side * 1.97);
    for (let i = 0; i < (enemy ? 5 : 9); i++) {
      k.tint(SOOT).box(0.07, 0.09, end - 1.1, { x: side * 2.02, y: 2.05 + i * 0.27, z: (end + 0.9) / 2, rx: -0.5 });
    }
    // Shoulder: the joint, and ladder rungs up the gap behind it.
    k.tint(p.metal).cyl(0.6, 0.6, 0.34, { x: side * 2.02, y: 2.2, z: -0.3, ...ALONG_X }, 14);
    k.tint(p.steel).cyl(0.2, 0.2, 0.4, { x: side * 2.04, y: 2.2, z: -0.3, ...ALONG_X }, 8);
    for (let i = 0; i < 6; i++) k.tint(p.metal).box(0.1, 0.035, 0.36, { x: side * 2.0, y: 1.35 + i * 0.36, z: 0.63 });
  }

  // Engine: louvres across the stern, and a stowage box slung beneath it.
  const back = enemy ? 4.4 : 3.75;
  for (let i = 0; i < (enemy ? 2 : 4); i++) k.tint(SOOT).box(1.6, 0.07, 0.16, { y: (enemy ? 3.0 : 3.1) + i * (enemy ? 0.17 : 0.3), z: back - 0.03, rx: 0.6 });
  plate(k.tint(p.alt), 1.3, 0.55, 0.5, 0.05, { y: 2.3, z: 3.3, rx: -0.35 });

  if (enemy) {
    // A tall prow with a slit of sensors near the top, shields swept forward on the shoulders,
    // and stacks at the end of the tail.
    plate(k.tint(p.dark), 1.9, 0.62, 0.16, 0.05, { y: 5.05, z: -3.03, rx: 0.4 });
    glow.tint(p.light).box(1.25, 0.09, 0.04, { y: 5.07, z: -3.12, rx: 0.4 });
    glow.tint(p.light).box(0.12, 0.12, 0.04, { x: -0.75, y: 3.9, z: -3.2 });
    plate(k.tint(p.alt), 1.9, 1.3, 0.12, 0.05, { y: 3.8, z: -3.12, rx: -0.08 });
    plate(k.tint(p.alt), 1.7, 0.12, 1.6, 0.05, { y: deck(-0.9) + 0.04, z: -0.9, rx: 0.42 });
    k.tint(p.dark).cyl(0.42, 0.46, 0.14, { y: deck(1.0) - 0.02, z: 1.0, rx: 0.42 }, 10);
    k.tint(SOOT).box(1.4, 0.06, 0.9, { y: deck(3.2) + 0.02, z: 3.2, rx: 0.14 });
    for (const side of [-1, 1] as const) {
      slab(k.tint(p.base), [[-1.9, 3.2], [-2.1, 4.6], [-1.5, 5.4], [0.9, 4.6], [1.3, 3.8], [1.1, 3.2]], 0.22, 0.06, side * 3.3, { rz: -side * 0.1 });
      k.tint(p.stripe).box(0.012, 0.26, 1.5, { x: side * 3.53, y: 4.5, z: -0.6 });
      plate(k.tint(p.dark), 1.5, 0.5, 2.2, 0.08, { x: side * 2.7, y: 3.75, z: 0.0 });
      stack(k, p, side * 0.55, deck(3.9) - 0.1, 3.9, 1.0, 0.16);
    }
    return;
  }

  // Shoulders: a block of armor over each arm, raked like the deck, with a skirt outside it.
  for (const side of [-1, 1] as const) {
    plate(k.tint(p.base), 1.9, 0.66, 3.2, 0.14, { x: side * 2.85, y: 4.85, z: 0.75, rx: -0.24, rz: -side * 0.2 });
    plate(k.tint(p.alt), 1.2, 0.2, 2.2, 0.06, { x: side * 2.8, y: 5.25, z: 0.95, rx: -0.24, rz: -side * 0.2 });
    plate(k.tint(p.alt), 0.26, 0.95, 2.8, 0.07, { x: side * 3.72, y: 4.2, z: 0.7, rx: -0.24, rz: -side * 0.1 });
    plate(k.tint(p.dark), 1.4, 0.5, 1.6, 0.08, { x: side * 2.3, y: 4.35, z: 0.9 });
    // Stacks at the back of the hunch, and whip antennae ahead of them.
    stack(k, p, side * 0.78, 5.6, 2.2, 1.25, 0.19);
    k.tint(p.cable).strut([side * 0.98, 5.7, 1.0], [side * 1.08, 8.3, 1.5], 0.022, 4);
    k.tint(p.metal).cyl(0.06, 0.08, 0.25, { x: side * 0.98, y: 5.82, z: 1.0 }, 6);
    // The cab's side windows.
    k.tint(p.glass).box(0.05, 0.5, 0.85, { x: side * 1.165, y: 3.5, z: -2.3 });
    k.tint(p.dark).box(0.07, 0.08, 0.95, { x: side * 1.17, y: 3.78, z: -2.3 }).box(0.07, 0.08, 0.95, { x: side * 1.17, y: 3.22, z: -2.3 });
    k.tint(p.dark).box(0.14, 0.95, 0.18, { x: side * 0.85, y: 3.45, z: -2.83, rx: 0.05 });
  }
  k.push({ x: -2.85, y: 4.85, z: 0.75, rx: -0.24, rz: 0.2 }).tint(p.stripe).box(0.34, 0.012, 3.22, { x: -0.72, y: 0.332 }).pop();
  // The hunch: a hatch on top, radiator fins down its back, a grille in its face over the deck.
  k.tint(p.dark).cyl(0.42, 0.46, 0.14, { y: 5.74, z: 1.45 }, 10);
  k.tint(p.metal).box(0.3, 0.05, 0.06, { y: 5.83, z: 1.45 });
  for (let i = 0; i < 5; i++) k.tint(p.metal).box(1.7, 0.05, 0.05, { y: deck(2.75 + i * 0.2) + 0.05, z: 2.75 + i * 0.2 });
  k.tint(SOOT).box(1.5, 0.06, 0.5, { y: 5.35, z: 0.58, rx: -1.05 });
  // The deck: the shoulder hardpoint, and a sensor head by the cab.
  k.tint(p.dark).cyl(0.5, 0.56, 0.2, { y: deck(-0.5) + 0.02, z: -0.5, rx: -0.26 }, 8);
  k.tint(p.metal).cyl(0.3, 0.3, 0.2, { y: deck(-0.5) + 0.12, z: -0.5, rx: -0.26 }, 8);
  k.tint(p.dark).box(0.4, 0.4, 0.5, { x: -0.6, y: deck(-1.9) + 0.12, z: -1.9 });
  k.tint(p.glass).box(0.3, 0.2, 0.04, { x: -0.6, y: deck(-1.9) + 0.18, z: -2.16 });
  // The cab: two panes of dark glass in a heavy frame, a brow over it, a sill under.
  k.tint(p.glass).box(1.56, 0.78, 0.06, { y: 3.45, z: -2.84, rx: 0.05 });
  k.tint(p.dark).box(0.09, 0.84, 0.12, { y: 3.45, z: -2.86, rx: 0.05 });
  k.tint(p.dark).box(1.8, 0.12, 0.2, { y: 3.0, z: -2.9 });
  plate(k.tint(p.base), 2.0, 0.2, 0.75, 0.05, { y: 4.03, z: -2.6, rx: 0.32 });
  // The bow: a plate over its upper face, a heavier one across its front, and a lamp cluster.
  plate(k.tint(p.base), 1.7, 0.1, 0.95, 0.04, { y: 2.87, z: -3.45, rx: -0.42 });
  plate(k.tint(p.base), 2.1, 0.62, 0.12, 0.04, { y: 2.22, z: -3.98 });
  k.tint(p.dark).box(0.55, 0.26, 0.1, { x: -0.62, y: 2.22, z: -4.06 });
  glow.tint(p.light).box(0.17, 0.13, 0.04, { x: -0.74, y: 2.22, z: -4.12 }).box(0.17, 0.13, 0.04, { x: -0.5, y: 2.22, z: -4.12 });
};

/** What rides the hardpoint on the deck. Its mouth is where the shoulder's shots start. */
const shoulder = (d: Draft, p: PaintD, weapon: WeaponId, muzzle: ChassisLayout['muzzles']['shoulder']): void => {
  const k = d.paint.torso;
  const { y, z } = muzzle;
  if (weapon === 'flareRack') {
    // A squat box of tubes, open at the front, on a short post.
    k.tint(p.metal).cyl(0.26, 0.32, 0.3, { y: y - 0.34, z: z + 0.6 }, 8);
    plate(k.tint(p.alt), 1.7, 0.66, 1.25, 0.07, { y: y + 0.05, z: z + 0.66 });
    plate(k.tint(p.base), 1.8, 0.1, 1.3, 0.03, { y: y + 0.42, z: z + 0.66 });
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * 0.31;
      k.tint(p.dark).cyl(0.14, 0.14, 0.12, { x, y: y + (i % 2 ? -0.08 : 0.14), z: z + 0.02, ...ALONG_Z }, 8);
      d.glow.torso.tint(0xff6a3a).cyl(0.06, 0.06, 0.02, { x, y: y + (i % 2 ? -0.08 : 0.14), z: z - 0.05, ...ALONG_Z }, 6);
    }
    return;
  }
  // The mortar: a fat short tube leaning up out of a cradle, with a recoil plate behind.
  k.tint(p.dark).box(1.3, 0.3, 1.2, { y: y - 0.45, z: z + 0.75 });
  for (const side of [-1, 1]) plate(k.tint(p.alt), 0.18, 0.66, 0.9, 0.05, { x: side * 0.6, y: y - 0.12, z: z + 0.7 });
  const lean = 0.55;
  const along = (t: number): { y: number; z: number; rx: number } => ({ y: y + Math.sin(lean) * t, z: z - Math.cos(lean) * t, rx: -Math.PI / 2 + lean });
  k.tint(p.base).cyl(0.42, 0.46, 1.6, along(-0.55), 12);
  k.tint(p.steel).cyl(0.5, 0.5, 0.2, along(0.2), 12);
  k.tint(SOOT).cyl(0.3, 0.3, 0.04, along(0.31), 12);
  k.tint(p.metal).cyl(0.52, 0.52, 0.26, along(-1.4), 12);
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
  // Over the big plates: a raised panel and an actuator cover outside, two guards down the front.
  plate(thigh.tint(p.base), 0.14, 0.95, 0.95, 0.04, { x: side * 0.9, y: 0.6, z: -0.02 });
  thigh.tint(p.dark).box(0.05, 0.16, 1.38, { x: side * 0.885, y: -0.08, z: 0.1 });
  plate(thigh.tint(p.dark), 0.24, 0.62, 0.6, 0.05, { x: side * 0.92, y: -0.66, z: 0.3 });
  thigh.tint(p.metal).cyl(0.11, 0.11, 0.3, { x: side * 0.92, y: -0.66, z: 0.3, ...ALONG_X }, 8);
  plate(thigh.tint(p.alt), 1.1, 0.8, 0.14, 0.04, { y: 0.72, z: -0.86, rx: -0.19 });
  plate(thigh.tint(p.base), 0.7, 0.8, 0.14, 0.04, { y: -0.45, z: -0.9, rx: 0.12 });
  for (const bolt of [-0.42, 0.42]) thigh.tint(p.metal).cyl(0.07, 0.07, 0.08, { x: bolt, y: 0.72, z: -0.95, rx: Math.PI / 2 - 0.19 }, 6);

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
  // A raised panel and a skirt outside, a ridge down the shin, a cover over the calf.
  plate(shin.tint(p.alt), 0.14, 0.7, 1.05, 0.04, { x: side * 0.84, y: 0.4, z: -0.05 });
  plate(shin.tint(p.alt), 0.18, 0.55, 1.6, 0.05, { x: side * 0.84, y: -1.08, z: -0.06 });
  plate(shin.tint(p.dark), 0.14, 0.5, 0.5, 0.04, { x: -side * 0.82, y: -0.3, z: 0.2 });
  plate(shin.tint(p.base), 0.42, 1.5, 0.16, 0.05, { y: -0.45, z: -1.02, rx: 0.19 });
  plate(shin.tint(p.dark), 1.0, 0.8, 0.2, 0.05, { y: 0.15, z: 0.68, rx: -0.14 });
  shin.tint(p.metal).cyl(0.09, 0.09, 1.7, { y: -1.0, z: 0.55, ...ALONG_X }, 6);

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

  if (weapon === 'needleArray') {
    // A slab-sided magazine and a fan of thin barrels in an open frame, their tips lit.
    slab(k.tint(p.base), [[1.6, -0.6], [1.6, 0.5], [1.1, 0.72], [-0.3, 0.72], [-0.7, 0.3], [-0.7, -0.6], [-0.2, -0.82], [1.1, -0.82]], 1.1, 0.09, x);
    plate(k.tint(p.alt), 1.2, 0.5, 0.9, 0.06, { x, y: -0.1, z: 0.5 });
    for (const [nx, ny] of [[-0.3, 0.2], [0, 0.2], [0.3, 0.2], [-0.3, -0.34], [0, -0.34], [0.3, -0.34]] as const) {
      k.tint(p.steel).cyl(0.075, 0.09, 1.45, { x: x + nx, y: ny, z: -1.35, ...ALONG_Z }, 6);
      glow.tint(p.lens).cyl(0.06, 0.06, 0.05, { x: x + nx, y: ny, z: -2.09, ...ALONG_Z }, 6);
    }
    for (const z of [-1.0, -1.75]) plate(k.tint(p.dark), 0.9, 0.16, 0.14, 0.03, { x, y: -0.07, z });
    for (const rail of [-1, 1]) k.tint(p.dark).strut([x + rail * 0.52, -0.07, -0.6], [x + rail * 0.42, -0.07, -1.8], 0.05, 5);
    return;
  }

  if (weapon === 'rivetGun') {
    // Four barrels in a turning cluster, and a drum of rivets slung on the outside.
    slab(k.tint(p.base), [[1.7, -0.6], [1.7, 0.45], [1.2, 0.68], [-0.4, 0.68], [-0.75, 0.35], [-0.75, -0.65], [1.2, -0.85]], 1.05, 0.09, x);
    k.tint(p.alt).cyl(0.62, 0.62, 0.5, { x: x + side * 0.72, y: -0.15, z: 0.55, ...ALONG_X }, 14);
    k.tint(p.dark).cyl(0.3, 0.3, 0.56, { x: x + side * 0.72, y: -0.15, z: 0.55, ...ALONG_X }, 10);
    k.tint(p.dark).strut([x + side * 0.72, 0.35, 0.4], [x + side * 0.25, 0.5, -0.55], 0.11, 6);
    k.tint(p.dark).cyl(0.42, 0.45, 0.45, { x, y: -0.1, z: -0.95, ...ALONG_Z }, 12);
    for (const [nx, ny] of [[-0.19, 0.19], [0.19, 0.19], [-0.19, -0.19], [0.19, -0.19]] as const) {
      k.tint(p.metal).cyl(0.09, 0.09, 1.3, { x: x + nx, y: -0.1 + ny, z: -1.4, ...ALONG_Z }, 7);
      k.tint(SOOT).cyl(0.05, 0.05, 0.02, { x: x + nx, y: -0.1 + ny, z: -2.06, ...ALONG_Z }, 7);
    }
    k.tint(p.steel).cyl(0.34, 0.34, 0.1, { x, y: -0.1, z: -1.85, ...ALONG_Z }, 10);
    return;
  }

  if (weapon === 'arcCutter') {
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
    // Round the stacks, wherever this hull carries them.
    const back = Math.min(Math.hypot(position.z - 2.6, position.y - 6.3), Math.hypot(position.z - 4.2, position.y - 4.1));
    if (back < 1.1) color.lerp(color.clone().setHex(SOOT), (1.1 - back) * 0.6);
  });
};

/**
 * The one design serves every chassis until the other two are drawn. It is built to the Trawler's
 * size with this chassis's leg bones, then each moving piece is stretched to the chassis's frame,
 * so joints and hitboxes stay where the layout puts them.
 */
export const trawlerD = (layout: ChassisLayout, loadout: Readonly<Loadout>, enemy: boolean): ShipParts => {
  const p = enemy ? ENEMY_D : PLAYER_D;
  const d = new Draft();
  const own = LAYOUTS.trawler.boxes.hull.half;
  const tall = layout.boxes.hull.half.y / own.y;
  const wide = layout.boxes.hull.half.x / own.x / tall;
  const muzzle = layout.muzzles.shoulder;
  for (const kit of Object.values(d.paint)) kit.vary = 0.035;
  torso(d, p, enemy);
  if (loadout.mounts.shoulder) shoulder(d, p, loadout.mounts.shoulder.weapon, { x: 0, y: muzzle.y / tall, z: muzzle.z / tall });
  pelvis(d.paint.pelvis, p);
  for (const side of [-1, 1] as const) {
    leg(d, p, side, layout.thigh / tall, layout.shin / tall);
    arm(d, p, side, loadout.mounts[side < 0 ? 'leftArm' : 'rightArm']?.weapon ?? null);
  }
  weather(d);
  if (!enemy) cockpit(d.cockpit, p, { x: 0, y: layout.eye.y / tall, z: layout.eye.z / tall });
  const parts = d.finish(0.25);
  if (tall === 1 && wide === 1) return parts;
  for (const layer of [parts.paint, parts.glow]) {
    for (const slot of SLOTS) {
      const hips = slot !== 'armL' && slot !== 'armR' && slot !== 'footL' && slot !== 'footR';
      layer[slot]?.scale(hips ? tall * wide : tall, tall, tall);
    }
  }
  parts.cockpit?.scale(tall * wide, tall, tall);
  return parts;
};
