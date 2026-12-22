import type { ChassisLayout, Loadout, WeaponId } from '../../types';
import { TorusGeometry } from 'three';
import type { Kit, P2, Ring } from '../world/kit';
import { ALONG_X, ALONG_Z, Draft, type ShipParts, sideProfile } from './ship';

/** Direction B, "Brine lamp": a riveted steam paddle tug, all curves, seen by its own lamps. */
export interface PaintB {
  hull: number;
  bottom: number;
  house: number;
  funnel: number;
  band: number;
  black: number;
  brass: number;
  rope: number;
  steel: number;
  deck: number;
  /** Lit windows, or dark glass. */
  window: number | null;
  lamp: number;
}

export const PLAYER_B: PaintB = {
  hull: 0x2f6456, bottom: 0x7a3230, house: 0xdcbd88, funnel: 0x8a3430, band: 0xdcbd88, black: 0x232124,
  brass: 0xb9954e, rope: 0xbfa574, steel: 0x8e8c92, deck: 0x6e5a4a, window: 0xffd98a, lamp: 0xffe6b0,
};
export const ENEMY_B: PaintB = {
  hull: 0x2b2930, bottom: 0x514c58, house: 0xcbc4b8, funnel: 0x2b2930, band: 0xcbc4b8, black: 0x1b1a1d,
  brass: 0x77736e, rope: 0x8a8378, steel: 0x77757c, deck: 0x4c4850, window: null, lamp: 0xff5a3c,
};

const DARK_GLASS = 0x1d2228;
const ARC = 0xc8f6ff;

/** A round-bilged cross-section with a bulwark, from the port rail around the keel to starboard. */
const hullRing = (z: number, beam: number, sheer: number, keel: number): Ring => {
  const side: P2[] = [];
  for (const deg of [18, 36, 54, 72, 90]) {
    const a = (deg * Math.PI) / 180;
    side.push([beam * Math.sin(a) ** 0.5, keel + (sheer - keel) * (1 - Math.cos(a) ** 0.42)]);
  }
  const inner = Math.max(beam - 0.14, beam * 0.5);
  side.push([beam, sheer + 0.4], [inner, sheer + 0.4], [inner, sheer + 0.02]);
  const port = side.map(([x, y]): P2 => [-x, y]).reverse();
  return { z, pts: [...port, [0, keel], ...side] };
};

const hullColors = (p: PaintB): number[] => [
  p.house, p.black, p.black, p.hull, p.hull, p.hull, p.bottom, p.bottom,
  p.bottom, p.bottom, p.hull, p.hull, p.hull, p.black, p.black, p.house, p.deck,
];

const torso = (d: Draft, p: PaintB, enemy: boolean): void => {
  const k = d.paint.torso;
  const glow = d.glow.torso;

  k.tint(p.black).cyl(1.0, 1.1, 0.9, { y: -0.1 }, 16);
  k.tint(p.brass).cyl(1.14, 1.14, 0.12, { y: 0.3 }, 16);

  k.tint(p.hull).loft(
    [
      hullRing(2.42, 0.9, 1.75, 1.2), hullRing(2.0, 1.5, 1.75, 0.75), hullRing(1.0, 1.85, 1.8, 0.45),
      hullRing(-0.4, 1.9, 1.85, 0.4), hullRing(-1.5, 1.7, 1.95, 0.45), hullRing(-2.3, 1.1, 2.1, 0.6),
      hullRing(-2.8, 0.5, 2.2, 0.85), hullRing(-3.05, 0.1, 2.25, 1.2),
    ],
    hullColors(p),
  );
  k.tint(p.black).beam([0, 1.1, -3.08], [0, 2.7, -3.1], 0.16, 0.14);
  k.tint(p.black).beam([0, 0.38, 1.0], [0, 0.4, -1.6], 0.2, 0.14);
  // Bow pudding: a fat rope fender wrapped round the stem.
  k.tint(p.rope).solid(new TorusGeometry(1, 0.2, 7, 14, Math.PI), { y: 2.15, z: -1.62, rx: -Math.PI / 2, sx: 1.72, sy: 1.5 }, 60);
  for (const a of [-0.9, -0.45, 0, 0.45, 0.9]) {
    k.tint(p.black).torus(0.25, 0.05, { x: Math.sin(a) * 1.72, y: 2.15, z: -1.62 - Math.cos(a) * 1.5, ry: -a + Math.PI / 2 }, 8, 4);
  }
  // Tyres over the stern, where the chase camera sees them.
  for (const [x, z, turn] of [[0, 2.52, 0], [-1.02, 2.3, -0.55], [1.02, 2.3, 0.55]] as const) {
    k.tint(p.black).torus(0.46, 0.17, { x, y: 1.55, z, ry: turn }, 12, 6);
    k.tint(p.steel).strut([x, 1.95, z - 0.02], [x, 2.2, z - 0.1], 0.03, 4);
  }

  // Wheelhouse, round at the front.
  k.tint(p.house).cyl(1.05, 1.05, 2.1, { y: 2.95, z: -0.8 }, 18);
  k.tint(p.house).box(2.1, 2.1, 1.25, { y: 2.95, z: -0.15 });
  k.tint(p.hull).cyl(1.07, 1.07, 0.7, { y: 2.25, z: -0.8 }, 18);
  k.tint(p.hull).box(2.14, 0.7, 1.27, { y: 2.25, z: -0.15 });
  const panes = p.window === null ? k.tint(DARK_GLASS) : glow.tint(p.window);
  for (let i = -3; i <= 3; i++) {
    const a = (i * 25 * Math.PI) / 180;
    panes.box(0.36, 0.62, 0.06, { x: -Math.sin(a) * 1.05, y: 3.4, z: -0.8 - Math.cos(a) * 1.05, ry: a });
  }
  for (const side of [-1, 1]) panes.box(0.06, 0.62, 0.7, { x: side * 1.06, y: 3.4, z: -0.1 });
  panes.box(0.5, 0.62, 0.06, { x: 0.5, y: 3.4, z: 0.49 });
  k.tint(p.black).cyl(1.2, 1.2, 0.12, { y: 4.06, z: -0.8 }, 18);
  k.tint(p.black).box(2.36, 0.12, 1.4, { y: 4.06, z: -0.15 });
  // Searchlight on the roof.
  k.tint(p.brass).cyl(0.2, 0.2, 0.3, { y: 4.35, z: -1.2, ...ALONG_Z }, 8);
  k.tint(p.black).strut([0, 4.1, -1.15], [0, 4.25, -1.15], 0.05, 4);
  glow.tint(p.lamp).cyl(0.17, 0.17, 0.04, { y: 4.35, z: -1.37, ...ALONG_Z }, 8);

  if (enemy) {
    // Two thin stacks abreast, and red lamps wide apart on the roof and one low on the stem.
    for (const side of [-1, 1]) {
      k.tint(p.funnel).cyl(0.3, 0.34, 3.0, { x: side * 0.5, y: 3.5, z: 1.05, rx: 0.14 }, 10);
      k.tint(p.band).cyl(0.325, 0.33, 0.3, { x: side * 0.5, y: 4.3, z: 1.16, rx: 0.14 }, 10);
      glow.tint(p.lamp).ball(0.2, { x: side * 1.0, y: 4.3, z: -0.3 }, 6);
    }
    glow.tint(p.lamp).ball(0.2, { y: 2.85, z: -3.1 }, 6);
  } else {
    // One tall raked funnel, and a mast with three lamps in a line: the lights of a tug with a tow.
    k.tint(p.funnel).cyl(0.5, 0.58, 3.7, { y: 3.75, z: 1.0, rx: 0.14 }, 14);
    k.tint(p.band).cyl(0.535, 0.55, 0.5, { y: 4.55, z: 1.11, rx: 0.14 }, 14);
    k.tint(p.black).cyl(0.52, 0.525, 0.55, { y: 5.32, z: 1.22, rx: 0.14 }, 14);
    k.tint(p.brass).strut([0.62, 2.2, 0.55], [0.62, 4.9, 0.9], 0.05, 5);
    k.tint(p.black).strut([0, 4.1, -0.25], [0, 5.75, -0.2], 0.06, 5);
    for (const y of [4.7, 5.15, 5.6]) glow.tint(p.lamp).ball(0.16, { y, z: -0.34 }, 6);
  }

  // Cowl vents either side of the funnel, mouths forward.
  for (const side of [-1, 1]) {
    k.tint(p.house).cyl(0.2, 0.2, 1.1, { x: side * 1.2, y: 2.4, z: 1.25 }, 8);
    k.tint(p.house).cyl(0.42, 0.2, 0.55, { x: side * 1.2, y: 3.0, z: 1.05, rx: -Math.PI / 2 }, 10);
    k.tint(p.funnel).cyl(0.36, 0.36, 0.03, { x: side * 1.2, y: 3.0, z: 0.77, rx: -Math.PI / 2 }, 10);
  }
  // Towing bow over the stern, with the hawser coiled under it.
  for (const side of [-1, 1]) k.tint(p.black).strut([side * 1.25, 1.8, 1.85], [side * 1.0, 2.95, 1.95], 0.07, 5);
  k.tint(p.black).strut([-1.0, 2.95, 1.95], [1.0, 2.95, 1.95], 0.07, 5);
  k.tint(p.rope).torus(0.42, 0.13, { y: 1.95, z: 1.75, rx: Math.PI / 2 }, 12, 5);
  k.tint(p.rope).torus(0.38, 0.12, { y: 2.12, z: 1.75, rx: Math.PI / 2 }, 12, 5);
  glow.tint(p.lamp).ball(0.13, { y: 2.2, z: 2.45 }, 6);
};

const pelvis = (k: Kit, p: PaintB): void => {
  // A boiler drum for a pelvis.
  k.tint(p.black).cyl(0.72, 0.72, 2.9, ALONG_X, 14);
  for (const x of [-0.7, 0, 0.7]) k.tint(p.brass).cyl(0.76, 0.76, 0.1, { x, ...ALONG_X }, 14);
  for (const side of [-1, 1]) {
    k.tint(p.hull).cyl(0.8, 0.8, 0.8, { x: side * 1.5, ...ALONG_X }, 14);
    k.tint(p.brass).cyl(0.32, 0.32, 0.9, { x: side * 1.5, ...ALONG_X }, 8);
  }
};

const leg = (d: Draft, p: PaintB, side: -1 | 1, thighLength: number, shinLength: number): void => {
  const thigh = side < 0 ? d.paint.thighL : d.paint.thighR;
  const shin = side < 0 ? d.paint.shinL : d.paint.shinR;
  const foot = side < 0 ? d.paint.footL : d.paint.footR;
  const t = thighLength / 2;
  const s = shinLength / 2;

  thigh.tint(p.hull).cyl(0.54, 0.44, thighLength, {}, 12);
  for (const y of [0.9, 0, -0.9]) thigh.tint(p.black).cyl(0.53 - (0.9 - y) * 0.028, 0.53 - (0.9 - y) * 0.028, 0.12, { y }, 12);
  thigh.tint(p.black).ball(0.62, { y: -t }, 10);
  thigh.tint(p.brass).cyl(0.34, 0.34, 1.32, { y: -t, ...ALONG_X }, 10);

  shin.tint(p.bottom).cyl(0.42, 0.34, shinLength, {}, 12);
  shin.tint(p.steel).strut([0, s - 0.4, -0.5], [0, -s + 0.6, -0.4], 0.09);
  shin.tint(p.black).cyl(0.44, 0.44, 0.14, { y: s - 0.55 }, 12);
  shin.tint(p.black).ball(0.46, { y: -s + 0.1 }, 8);

  // A caisson foot with a tyre for a tread.
  foot.tint(p.black).cyl(0.82, 0.9, 0.46, { y: 0.23, z: -0.2 }, 14);
  foot.tint(p.black).torus(0.9, 0.2, { y: 0.24, z: -0.2, rx: Math.PI / 2 }, 14, 6);
  foot.tint(p.hull).cyl(0.5, 0.7, 0.2, { y: 0.55, z: -0.1 }, 10);
  foot.tint(p.steel).box(0.9, 0.16, 0.7, { y: 0.1, z: -1.2 });
};

/** The outline of a paddle box: an arch on a flat bottom. */
const arch = (radius: number, base: number): P2[] => {
  const pts: P2[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI;
    pts.push([Math.cos(a) * radius, base + Math.sin(a) * radius]);
  }
  return pts;
};

const arm = (d: Draft, p: PaintB, side: -1 | 1, weapon: WeaponId | null): void => {
  const k = side < 0 ? d.paint.armL : d.paint.armR;
  const glow = side < 0 ? d.glow.armL : d.glow.armR;
  k.tint(p.black).cyl(0.3, 0.3, 0.95, { x: -side * 0.5, ...ALONG_X }, 8);
  // Paddle box with its sunburst.
  sideProfile(k.tint(p.hull), arch(1.42, -0.5), 1.05);
  sideProfile(k.tint(p.house), arch(1.2, -0.46), 0.08, side * 0.55);
  for (let i = 1; i < 6; i++) {
    const a = (i / 6) * Math.PI;
    k.tint(p.hull).beam(
      [side * 0.6, -0.4 + Math.sin(a) * 0.3, Math.cos(a) * 0.3], [side * 0.6, -0.46 + Math.sin(a) * 1.18, Math.cos(a) * 1.18], 0.09, 0.06,
    );
  }
  k.tint(p.brass).cyl(0.3, 0.3, 0.2, { x: side * 0.58, y: -0.42, ...ALONG_X }, 10);
  // Floats showing under the box.
  for (const z of [-0.75, 0, 0.75]) k.tint(p.black).box(0.85, 0.42, 0.1, { y: -0.7, z, rx: z * 0.5 });

  k.tint(p.black).box(0.62, 0.56, 0.7, { y: -0.1, z: -1.45 });
  if (weapon === 'deckGun') {
    k.tint(p.steel).cyl(0.19, 0.23, 0.5, { y: -0.1, z: -1.85, ...ALONG_Z }, 10);
    k.tint(p.brass).cyl(0.26, 0.26, 0.14, { y: -0.1, z: -2.05, ...ALONG_Z }, 10);
  } else if (weapon) {
    for (const y of [-0.26, 0.06]) k.tint(p.brass).box(0.08, 0.08, 0.5, { y, z: -1.88 });
    k.tint(p.house).cyl(0.26, 0.26, 0.07, { y: -0.1, z: -1.86, ...ALONG_Z }, 8);
    glow.tint(ARC).box(0.1, 0.42, 0.06, { y: -0.1, z: -2.13 });
  }
};

/**
 * What the pilot sees of the wheelhouse: a round-headed window with a brass rim, wide enough that
 * nothing crosses the middle of the view at any aim.
 */
const cockpit = (k: Kit, p: PaintB, eye: ChassisLayout['eye']): void => {
  const z = eye.z - 0.9;
  const steps = 9;
  for (let i = 0; i < steps; i++) {
    const a = Math.PI * (0.06 + (0.88 * (i + 0.5)) / steps);
    const place = { x: Math.cos(a) * 1.3, y: eye.y - 0.25 + Math.sin(a) * 1.12, z, rz: a - Math.PI / 2 };
    k.tint(p.black).box(0.52, 0.34, 0.3, { ...place, x: Math.cos(a) * 1.44, y: eye.y - 0.25 + Math.sin(a) * 1.26 });
    k.tint(p.brass).box(0.5, 0.07, 0.36, place);
  }
  k.tint(p.black).box(3.6, 0.5, 0.5, { y: eye.y - 0.88, z });
  k.tint(p.brass).box(3.6, 0.07, 0.56, { y: eye.y - 0.61, z });
};

export const trawlerB = (layout: ChassisLayout, loadout: Readonly<Loadout>, enemy: boolean): ShipParts => {
  const p = enemy ? ENEMY_B : PLAYER_B;
  const d = new Draft();
  for (const kit of Object.values(d.paint)) kit.crease = 50;
  torso(d, p, enemy);
  pelvis(d.paint.pelvis, p);
  for (const side of [-1, 1] as const) {
    leg(d, p, side, layout.thigh, layout.shin);
    arm(d, p, side, loadout.mounts[side < 0 ? 'leftArm' : 'rightArm']?.weapon ?? null);
  }
  if (!enemy) cockpit(d.cockpit, p, layout.eye);
  return d.finish(0.5);
};
