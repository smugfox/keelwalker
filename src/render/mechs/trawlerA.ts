import type { ChassisLayout, Loadout, WeaponId } from '../../types';
import type { Kit, P2, Ring } from '../world/kit';
import { ALONG_X, ALONG_Z, Draft, type ShipParts, sideProfile } from './ship';

/** Direction A, "Noon enamel": a small fishing trawler that stood up, in chalky harbor paint. */
export interface PaintA {
  hull: number;
  bottom: number;
  stripe: number;
  house: number;
  roof: number;
  trim: number;
  deck: number;
  iron: number;
  steel: number;
  glass: number;
  wood: number;
  net: number;
  ring: number;
}

export const PLAYER_A: PaintA = {
  hull: 0x5fa79a, bottom: 0xa63d2f, stripe: 0xf2e6c8, house: 0xf4ebd3, roof: 0x4f9488, trim: 0xe0b33a,
  deck: 0xb58b5a, iron: 0x3a3835, steel: 0xb9b6ac, glass: 0x27434a, wood: 0x9a7448, net: 0x2f6b63, ring: 0xc24a32,
};
export const ENEMY_A: PaintA = {
  hull: 0x8e3b2b, bottom: 0x262422, stripe: 0xd8cdb4, house: 0xcfc6b2, roof: 0x2e2b29, trim: 0x2e2b29,
  deck: 0x7a6a55, iron: 0x2b2927, steel: 0x8f8a80, glass: 0x35302c, wood: 0x5d5148, net: 0x3b3531, ring: 0xd8cdb4,
};

const LAMP_WHITE = 0xfff4d6;
const LAMP_GREEN = 0x7dffb0;
const LAMP_RED = 0xff4a2e;
const ARC = 0xc8f6ff;

/** One hull cross-section: bulwark, topsides, boot stripe, bottom, keel, and back up the other side. */
const hullRing = (z: number, beam: number, sheer: number, keel: number): Ring => {
  const water = Math.max(1.25, keel + 0.3 * (sheer - keel));
  const stripe = Math.min(sheer - 0.08, water + 0.22);
  const bilge = keel + 0.4 * (water - keel);
  const inner = Math.max(beam - 0.14, beam * 0.5);
  const side: P2[] = [
    [beam * 0.62, bilge], [beam * 0.95, water], [beam * 0.985, stripe], [beam, sheer], [inner, sheer], [inner, sheer - 0.3],
  ];
  const port = side.map(([x, y]): P2 => [-x, y]).reverse();
  return { z, pts: [...port, [0, keel], ...side] };
};

const hullColors = (p: PaintA): number[] => [
  p.house, p.trim, p.hull, p.stripe, p.bottom, p.bottom, p.bottom, p.bottom, p.stripe, p.hull, p.trim, p.house, p.deck,
];

const torso = (d: Draft, p: PaintA, enemy: boolean): void => {
  const k = d.paint.torso;
  const glow = d.glow.torso;

  // Turntable and the drydock chocks the hull sits in.
  k.tint(p.iron).cyl(1.05, 1.15, 0.8, { y: -0.15 }, 14);
  k.tint(p.trim).cyl(1.2, 1.2, 0.14, { y: 0.28 }, 14);
  for (const z of [-0.95, 0.95]) k.tint(p.wood).box(2.7, 0.55, 0.4, { y: 0.52, z });

  k.tint(p.hull).loft(
    [
      hullRing(2.45, 1.45, 2.3, 1.0), hullRing(1.4, 1.82, 2.18, 0.5), hullRing(-0.2, 1.9, 2.15, 0.4),
      hullRing(-1.5, 1.62, 2.4, 0.45), hullRing(-2.5, 0.9, 2.9, 0.85), hullRing(-3.25, 0.07, 3.3, 2.0),
    ],
    hullColors(p),
  );
  // Stem post and keel shoe, so the bow has an edge from every side.
  k.tint(p.iron).beam([0, 2.0, -3.27], [0, 3.42, -3.36], 0.14, 0.16);
  k.tint(p.iron).beam([0, 0.38, 1.4], [0, 0.38, -1.5], 0.16, 0.14);

  // Wheelhouse, its front raked forward over the foredeck.
  const frontZ = (y: number): number => -0.75 - (y - 1.85) * (0.25 / 2.15);
  sideProfile(k.tint(p.house), [[-0.75, 1.85], [-1.0, 4.0], [1.35, 4.0], [1.35, 1.85]], 2.7);
  sideProfile(k.tint(p.hull), [[-0.78, 1.85], [frontZ(2.45) - 0.03, 2.45], [1.38, 2.45], [1.38, 1.85]], 2.76);
  const pane = (proud: number, lo: number, hi: number): P2[] => [
    [frontZ(lo) - proud, lo], [frontZ(hi) - proud, hi], [frontZ(hi) + 0.05, hi], [frontZ(lo) + 0.05, lo],
  ];
  sideProfile(k.tint(p.glass), pane(0.04, 3.0, 3.75), 2.4);
  for (const x of [-0.6, 0, 0.6]) sideProfile(k.tint(p.house), pane(0.07, 2.98, 3.77), 0.09, x);
  for (const side of [-1, 1]) {
    k.tint(p.glass).box(0.06, 0.72, 1.6, { x: side * 1.36, y: 3.38, z: 0.1 });
    for (const z of [-0.4, 0.6]) k.tint(p.house).box(0.1, 0.74, 0.09, { x: side * 1.37, y: 3.38, z });
  }
  if (enemy) {
    // Plated over, with one lit slit.
    sideProfile(k.tint(p.iron), pane(0.09, 2.92, 3.83), 2.5);
    sideProfile(glow.tint(LAMP_RED), pane(0.11, 3.3, 3.42), 1.9);
  }
  k.tint(p.iron).box(0.72, 1.55, 0.06, { x: -0.62, y: 2.7, z: 1.37 });
  k.tint(p.ring).torus(0.34, 0.1, { x: 0.6, y: 3.05, z: 1.43 }, 12, 5);
  k.tint(p.roof).box(3.0, 0.16, 2.8, { y: 4.08, z: 0.1 });

  if (enemy) {
    // Twin stacks, a lamp on each, and no mast.
    for (const side of [-1, 1]) {
      k.tint(p.iron).cyl(0.2, 0.24, 1.7, { x: side * 0.95, y: 5.0, z: 1.0 }, 8);
      k.tint(p.stripe).cyl(0.22, 0.22, 0.22, { x: side * 0.95, y: 5.35, z: 1.0 }, 8);
      glow.tint(LAMP_RED).ball(0.2, { x: side * 0.95, y: 5.98, z: 1.0 }, 6);
    }
    // A ram on the stem.
    k.tint(p.iron).taper(0.5, 0.9, 0.5, 0.1, 0.1, { y: 2.75, z: -3.55, rx: -Math.PI / 2 });
  } else {
    k.tint(p.trim).cyl(0.3, 0.34, 0.95, { y: 4.6, z: 0.98, rx: 0.12 }, 10);
    k.tint(p.iron).cyl(0.31, 0.31, 0.24, { y: 5.12, z: 1.04, rx: 0.12 }, 10);
    k.tint(p.steel).strut([0, 4.15, -0.15], [0, 5.9, -0.05], 0.07);
    k.tint(p.steel).box(1.7, 0.08, 0.08, { y: 5.3, z: -0.08 });
    k.tint(p.steel).strut([0, 4.15, -0.75], [0, 4.5, -0.75], 0.06);
    k.tint(p.stripe).box(1.25, 0.12, 0.2, { y: 4.56, z: -0.75, ry: 0.5 });
    glow.tint(LAMP_WHITE).ball(0.17, { y: 5.98, z: -0.05 }, 6);
    glow.tint(LAMP_GREEN).ball(0.15, { y: 5.55, z: -0.2 }, 6);
  }

  // Stern gantry with the net drum under it.
  for (const side of [-1, 1]) {
    k.tint(p.trim).beam([side * 1.42, 2.0, 2.2], [side * 1.2, 4.72, 2.95], 0.2, 0.24);
    k.tint(p.iron).strut([side * 1.25, 4.4, 2.85], [side * 1.2, 4.12, 1.4], 0.045, 5);
    k.tint(p.iron).cyl(0.62, 0.62, 0.08, { x: side * 1.05, y: 2.75, z: 1.92, ...ALONG_X }, 10);
  }
  k.tint(p.trim).box(2.75, 0.24, 0.26, { y: 4.72, z: 2.95 });
  k.tint(p.iron).box(0.26, 0.4, 0.2, { y: 4.42, z: 2.95 });
  k.tint(p.net).cyl(0.46, 0.46, 2.0, { y: 2.75, z: 1.92, ...ALONG_X }, 10);
  for (const x of [-0.6, -0.1, 0.45]) k.tint(p.trim).ball(0.15, { x, y: 3.2, z: 1.9 }, 6);

  // Foredeck winch.
  k.tint(p.iron).box(0.9, 0.45, 0.55, { y: 2.42, z: -1.75 });
  k.tint(p.steel).cyl(0.2, 0.2, 1.1, { y: 2.62, z: -1.75, ...ALONG_X }, 8);
};

const pelvis = (k: Kit, p: PaintA): void => {
  k.tint(p.iron).box(2.5, 0.85, 1.4);
  for (const side of [-1, 1]) {
    k.tint(p.hull).cyl(0.72, 0.72, 0.95, { x: side * 1.5, ...ALONG_X }, 12);
    k.tint(p.trim).cyl(0.3, 0.3, 1.05, { x: side * 1.5, ...ALONG_X }, 8);
  }
};

const leg = (d: Draft, p: PaintA, side: -1 | 1, thighLength: number, shinLength: number): void => {
  const thigh = side < 0 ? d.paint.thighL : d.paint.thighR;
  const shin = side < 0 ? d.paint.shinL : d.paint.shinR;
  const foot = side < 0 ? d.paint.footL : d.paint.footR;
  const t = thighLength / 2;
  const s = shinLength / 2;

  // Topsides paint down to the knee, bottom paint below it, as if the waterline ran through the knees.
  thigh.tint(p.hull).taper(0.82, thighLength, 1.0, 1.22, 1.2, {});
  thigh.tint(p.stripe).box(0.9, 0.22, 1.08, { y: -t + 0.75 });
  thigh.tint(p.steel).strut([side * 0.2, t - 0.5, 0.62], [side * 0.2, -t + 0.4, 0.55], 0.11);
  thigh.tint(p.iron).cyl(0.56, 0.56, 1.06, { y: -t, ...ALONG_X }, 12);
  thigh.tint(p.trim).cyl(0.24, 0.24, 1.16, { y: -t, ...ALONG_X }, 8);

  shin.tint(p.bottom).taper(0.66, shinLength, 0.78, 1.25, 1.2, {});
  shin.tint(p.iron).box(0.8, 0.4, 0.9, { y: -s + 0.15 });
  shin.tint(p.steel).strut([-side * 0.18, s - 0.5, -0.48], [-side * 0.18, -s + 0.5, -0.42], 0.09);

  // A pontoon for a foot: flat bottom, turned-up toe.
  sideProfile(foot.tint(p.iron), [[1.2, 0], [1.2, 0.46], [-1.05, 0.46], [-1.78, 0.4], [-1.42, 0]], 1.46);
  foot.tint(p.bottom).box(1.2, 0.1, 1.9, { y: 0.5, z: 0.05 });
  foot.tint(p.iron).box(0.78, 0.45, 0.85, { y: 0.72 });
};

const arm = (d: Draft, p: PaintA, side: -1 | 1, weapon: WeaponId | null): void => {
  const k = side < 0 ? d.paint.armL : d.paint.armR;
  const glow = side < 0 ? d.glow.armL : d.glow.armR;
  // Trunnion back to the hull side.
  k.tint(p.iron).cyl(0.28, 0.28, 0.95, { x: -side * 0.5, ...ALONG_X }, 8);
  // Gun locker, chamfered under the front.
  sideProfile(k.tint(p.hull), [[1.0, -0.62], [1.0, 0.6], [-1.2, 0.6], [-1.2, -0.2], [-0.8, -0.62]], 0.95);
  sideProfile(k.tint(p.stripe), [[1.02, 0.18], [1.02, 0.36], [-1.22, 0.36], [-1.22, 0.18]], 0.99);
  // An otter board, the door that holds a trawl open, hung outboard as plating.
  k.push({ x: side * 0.6, y: -0.3, z: 0.1, rz: -side * 0.07 });
  k.tint(p.wood).box(0.16, 1.25, 2.3);
  for (const z of [-0.8, 0, 0.8]) k.tint(p.iron).box(0.2, 1.29, 0.14, { z });
  k.tint(p.iron).box(0.22, 0.2, 2.36, { y: -0.6 });
  k.pop();
  k.tint(p.iron).strut([side * 0.57, 0.3, -0.7], [0, 0.6, -0.5], 0.05, 5);
  k.tint(p.iron).strut([side * 0.57, 0.3, 0.8], [0, 0.6, 0.4], 0.05, 5);

  if (weapon === 'deckGun') {
    k.tint(p.iron).box(0.6, 0.6, 0.5, { y: -0.1, z: -1.3 });
    k.tint(p.steel).cyl(0.19, 0.22, 0.85, { y: -0.1, z: -1.7, ...ALONG_Z }, 10);
    k.tint(p.iron).cyl(0.27, 0.27, 0.2, { y: -0.1, z: -2.02, ...ALONG_Z }, 10);
  } else if (weapon) {
    // Cutter: two electrodes through a stack of insulators.
    k.tint(p.iron).box(0.5, 0.6, 0.4, { y: -0.1, z: -1.3 });
    for (const y of [-0.26, 0.06]) k.tint(p.steel).box(0.08, 0.08, 0.95, { y, z: -1.65 });
    for (const z of [-1.55, -1.72, -1.89]) k.tint(p.stripe).cyl(0.26, 0.26, 0.07, { y: -0.1, z, ...ALONG_Z }, 8);
    glow.tint(ARC).box(0.1, 0.42, 0.06, { y: -0.1, z: -2.12 });
  } else {
    k.tint(p.iron).cyl(0.3, 0.3, 0.12, { y: -0.1, z: -1.26, ...ALONG_Z }, 8);
  }
};

/**
 * What the pilot sees of the wheelhouse: the sill, two corner posts and the head of the window.
 * Nothing crosses the middle of the view, at any aim.
 */
const cockpit = (k: Kit, p: PaintA, eye: ChassisLayout['eye']): void => {
  const z = eye.z - 0.9;
  k.tint(p.house).box(3.4, 0.5, 0.5, { y: eye.y - 0.86, z });
  k.tint(p.wood).box(3.4, 0.07, 0.1, { y: eye.y - 0.59, z: z - 0.26 });
  k.tint(p.house).box(3.4, 0.3, 0.4, { y: eye.y + 0.86, z });
  k.tint(p.trim).box(3.4, 0.06, 0.44, { y: eye.y + 0.69, z });
  for (const side of [-1, 1] as const) {
    k.tint(p.house).box(0.16, 1.5, 0.16, { x: side * 1.12, y: eye.y + 0.05, z, rz: side * -0.07 });
  }
  // Indoors, out of the noon sun.
  k.wash((_, __, color) => color.multiplyScalar(0.62));
};

export const trawlerA = (layout: ChassisLayout, loadout: Readonly<Loadout>, enemy: boolean): ShipParts => {
  const p = enemy ? ENEMY_A : PLAYER_A;
  const d = new Draft();
  for (const kit of Object.values(d.paint)) kit.vary = 0.05;
  torso(d, p, enemy);
  pelvis(d.paint.pelvis, p);
  for (const side of [-1, 1] as const) {
    leg(d, p, side, layout.thigh, layout.shin);
    arm(d, p, side, loadout.mounts[side < 0 ? 'leftArm' : 'rightArm']?.weapon ?? null);
  }
  // Undersides sit in their own shade at noon.
  for (const kit of Object.values(d.paint)) {
    kit.wash((_, normal, color) => {
      if (normal.y < -0.5) color.multiplyScalar(0.82);
    });
  }
  if (!enemy) cockpit(d.cockpit, p, layout.eye);
  return d.finish();
};
