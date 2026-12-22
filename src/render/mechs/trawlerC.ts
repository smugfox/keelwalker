import type { ChassisLayout, Loadout, WeaponId } from '../../types';
import type { Kit, P2, Ring } from '../world/kit';
import { ALONG_X, ALONG_Z, Draft, type ShipParts, sideProfile } from './ship';

/** Direction C, "Storm ink": a hull turned keel-up and worn as a shell, with lifeboats for arms. */
export interface PaintC {
  /** Lower strakes, by the gunwale. */
  strake: number;
  strakeDark: number;
  /** Upper strakes, by the keel: the old bottom sheathing. */
  sheath: number;
  sheathPale: number;
  rail: number;
  keel: number;
  patch: number;
  iron: number;
  rib: number;
  bronze: number;
  rope: number;
  lamp: number;
}

export const PLAYER_C: PaintC = {
  strake: 0x5a4334, strakeDark: 0x46342a, sheath: 0x6fa897, sheathPale: 0x8fbfaa, rail: 0xede3cc, keel: 0xede3cc,
  patch: 0xc9973f, iron: 0x2e2a27, rib: 0xd9cdb2, bronze: 0xb58a3c, rope: 0xb8a070, lamp: 0xffdf9c,
};
export const ENEMY_C: PaintC = {
  strake: 0xdad3c3, strakeDark: 0xc4bba8, sheath: 0xa3472f, sheathPale: 0x8a3a28, rail: 0x2e2a27, keel: 0x2e2a27,
  patch: 0xc4bba8, iron: 0x2e2a27, rib: 0x4a4440, bronze: 0x6b655f, rope: 0x8a8378, lamp: 0xff4a2e,
};

const ARC = 0xc8f6ff;

/** One section of an upturned hull: from the port gunwale over the keel to starboard. */
const shellRing = (z: number, beam: number, gunwale: number, keel: number): Ring => {
  const side: P2[] = [];
  for (const deg of [22, 44, 64, 80, 90]) {
    const a = (deg * Math.PI) / 180;
    side.push([beam * Math.sin(a) ** 0.85, keel - (keel - gunwale) * (1 - Math.cos(a) ** 0.7)]);
  }
  const port = side.map(([x, y]): P2 => [-x, y]).reverse();
  return { z, pts: [...port, [0, keel], ...side] };
};

/** Station by station: z, half beam, gunwale height, keel height. */
const SHELL = [
  [2.5, 1.3, 1.5, 3.6], [1.4, 1.85, 1.15, 4.15], [-0.2, 2.0, 1.0, 4.35], [-1.6, 1.7, 1.05, 4.3],
  [-2.6, 0.95, 1.25, 4.0], [-3.2, 0.08, 1.6, 3.3],
] as const;

const torso = (d: Draft, p: PaintC, enemy: boolean): void => {
  const k = d.paint.torso;
  const glow = d.glow.torso;

  k.tint(p.iron).cyl(1.0, 1.1, 0.95, { y: -0.12 }, 12);
  // The works, slung under the shell in a cradle of ribs.
  k.tint(p.iron).box(2.5, 1.35, 3.7, { y: 0.98, z: -0.1 });
  k.tint(p.iron).box(0.5, 0.3, 4.2, { y: 0.3, z: -0.1 });
  for (const z of [-1.9, -0.7, 0.5, 1.7]) {
    for (const side of [-1, 1]) k.tint(p.rib).beam([side * 1.88, 1.3, z], [side * 1.45, 0.3, z], 0.2, 0.24);
    k.tint(p.rib).box(3.1, 0.2, 0.24, { y: 0.26, z });
  }

  const rings = SHELL.map(([z, beam, gunwale, keel]) => shellRing(z, beam, gunwale, keel));
  const strakes = [p.rail, p.strake, p.strakeDark, p.sheath, p.sheathPale];
  const colors = [...strakes, ...[...strakes].reverse(), p.iron];
  k.tint(p.strakeDark).loft(rings.slice(0, 3), colors);
  // Forward of amidships one strake is a canvas patch.
  const patched = [...colors];
  patched[2] = p.patch;
  k.tint(p.strakeDark).loft(rings.slice(2), patched);

  // Keel along the ridge. The enemy's is cut into teeth.
  for (let i = 0; i + 1 < SHELL.length; i++) {
    const [z0, , , y0] = SHELL[i] as (typeof SHELL)[number];
    const [z1, , , y1] = SHELL[i + 1] as (typeof SHELL)[number];
    if (enemy) {
      const mid = (z0 + z1) / 2;
      sideProfile(k.tint(p.keel), [[z0, y0 - 0.05], [mid, (y0 + y1) / 2 + 0.75], [z1, y1 - 0.05]], 0.24);
    } else {
      const lift = i === SHELL.length - 2 ? 0.1 : 0.5;
      const from = i === 0 ? 0.6 : 0.5;
      sideProfile(k.tint(p.keel), [[z0, y0 - 0.05], [z0, y0 + from], [z1, y1 + lift], [z1, y1 - 0.05]], 0.24);
    }
  }
  k.tint(p.keel).beam([0, 1.55, -3.24], [0, 3.42, -3.22], 0.2, 0.2);

  if (enemy) {
    // Two catheads thrust out past the stem, and three lamps along the ridge.
    for (const side of [-1, 1]) k.tint(p.iron).beam([side * 0.7, 1.9, -2.5], [side * 1.05, 1.75, -3.7], 0.2, 0.2);
    for (const z of [-1.6, -0.2, 1.4]) glow.tint(p.lamp).ball(0.19, { x: 0.55, y: 4.0, z }, 6);
  } else {
    // Rudder and screw at the stern.
    sideProfile(k.tint(p.keel), [[2.5, 3.6], [2.5, 4.2], [3.25, 4.35], [3.3, 2.35], [2.62, 2.0]], 0.12);
    k.tint(p.bronze).cyl(0.17, 0.12, 0.5, { y: 2.55, z: 2.75, ...ALONG_Z }, 8);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * 2 * Math.PI + 0.4;
      k.tint(p.bronze).box(0.5, 0.78, 0.07, { x: Math.sin(a) * 0.45, y: 2.55 + Math.cos(a) * 0.45, z: 2.82, rz: -a, ry: 0.5 });
    }
    // A lantern slung from the stem, and one under the transom.
    k.tint(p.iron).strut([0, 1.62, -3.2], [0, 1.2, -3.25], 0.03, 4);
    glow.tint(p.lamp).cyl(0.14, 0.17, 0.34, { y: 1.02, z: -3.25 }, 6);
    k.tint(p.iron).cyl(0.2, 0.05, 0.14, { y: 1.26, z: -3.25 }, 6);
    glow.tint(p.lamp).cyl(0.12, 0.14, 0.28, { y: 1.55, z: 2.62 }, 6);
  }

  // The lookout: a visor under the prow with a lit slit.
  k.tint(p.iron).box(1.7, 0.75, 0.6, { y: 1.5, z: -2.25 });
  glow.tint(p.lamp).box(1.3, 0.13, 0.05, { y: 1.62, z: -2.57 });
};

const pelvis = (k: Kit, p: PaintC): void => {
  k.tint(p.strakeDark).box(3.2, 0.6, 0.95);
  for (const side of [-1, 1]) {
    k.tint(p.rope).torus(0.5, 0.09, { x: side * 0.75, ry: Math.PI / 2, sy: 0.75 }, 10, 4);
    k.tint(p.rib).cyl(0.76, 0.76, 0.5, { x: side * 1.5, ...ALONG_X }, 12);
    k.tint(p.iron).cyl(0.22, 0.22, 1.0, { x: side * 1.5, ...ALONG_X }, 6);
  }
};

const leg = (d: Draft, p: PaintC, side: -1 | 1, thighLength: number, shinLength: number): void => {
  const thigh = side < 0 ? d.paint.thighL : d.paint.thighR;
  const shin = side < 0 ? d.paint.shinL : d.paint.shinR;
  const foot = side < 0 ? d.paint.footL : d.paint.footR;
  const t = thighLength / 2;
  const s = shinLength / 2;

  // Spars for legs, banded, with a sheave for a knee.
  thigh.tint(p.strake).cyl(0.5, 0.42, thighLength, {}, 8);
  for (const y of [0.85, -0.55]) thigh.tint(p.rail).cyl(0.52, 0.5, 0.2, { y }, 8);
  thigh.tint(p.rib).cyl(0.64, 0.64, 0.46, { y: -t, ...ALONG_X }, 12);
  thigh.tint(p.iron).cyl(0.2, 0.2, 1.1, { y: -t, ...ALONG_X }, 6);
  for (const x of [-0.36, 0.36]) thigh.tint(p.iron).box(0.12, 1.3, 0.7, { x, y: -t + 0.35 });

  shin.tint(p.strakeDark).cyl(0.4, 0.3, shinLength, {}, 8);
  shin.tint(p.sheath).cyl(0.36, 0.31, shinLength * 0.45, { y: -s * 0.55 + 0.02 }, 8);
  shin.tint(p.rope).strut([0, s - 0.3, 0.42], [0, -s + 0.4, 0.34], 0.06, 5);
  shin.tint(p.iron).box(0.7, 0.4, 0.75, { y: -s + 0.12 });

  // An anchor for a foot: two flukes forward, the stock for a heel.
  for (const toe of [-1, 1]) {
    foot.push({ x: toe * 0.32, y: 0.19, z: -0.55, ry: -toe * 0.3 });
    foot.tint(p.iron).box(0.42, 0.38, 1.5, { z: -0.35 });
    sideProfile(foot.tint(p.rib), [[-1.05, -0.19], [-1.05, 0.25], [-1.75, -0.19]], 0.6);
    foot.pop();
  }
  foot.tint(p.iron).box(0.5, 0.38, 1.1, { y: 0.19, z: 0.55 });
  foot.tint(p.iron).box(1.5, 0.26, 0.26, { y: 0.25, z: 1.0 });
  foot.tint(p.iron).box(0.8, 0.5, 0.9, { y: 0.55, z: 0 });
};

const arm = (d: Draft, p: PaintC, side: -1 | 1, weapon: WeaponId | null): void => {
  const k = side < 0 ? d.paint.armL : d.paint.armR;
  const glow = side < 0 ? d.glow.armL : d.glow.armR;
  k.tint(p.iron).cyl(0.26, 0.26, 0.95, { x: -side * 0.5, ...ALONG_X }, 8);
  // A ship's boat, keel-up like its mother.
  const boat = (z: number, beam: number, gunwale: number, keel: number): Ring => ({
    z, pts: [[-beam, gunwale], [-beam * 0.8, (gunwale + keel) / 2 + 0.1], [0, keel], [beam * 0.8, (gunwale + keel) / 2 + 0.1], [beam, gunwale]],
  });
  k.tint(p.strakeDark).loft(
    [boat(1.75, 0.06, -0.2, 0.35), boat(1.2, 0.52, -0.5, 0.62), boat(-0.2, 0.66, -0.55, 0.72), boat(-1.3, 0.5, -0.5, 0.62), boat(-1.85, 0.06, -0.2, 0.35)],
    [p.rail, p.sheath, p.sheath, p.rail, p.iron],
  );
  k.tint(p.keel).box(0.12, 0.14, 3.0, { y: 0.74, z: -0.1 });
  // Davit hooks over the top.
  for (const z of [-0.9, 0.8]) {
    k.tint(p.iron).strut([-side * 0.7, 0.2, z], [-side * 0.45, 0.95, z], 0.06, 5);
    k.tint(p.iron).strut([-side * 0.45, 0.95, z], [0, 0.82, z], 0.06, 5);
  }
  // The gun looks out through the boat's stem.
  if (weapon === 'deckGun') {
    k.tint(p.iron).cyl(0.2, 0.24, 0.6, { y: -0.1, z: -1.78, ...ALONG_Z }, 8);
    k.tint(p.bronze).cyl(0.28, 0.28, 0.16, { y: -0.1, z: -2.03, ...ALONG_Z }, 8);
  } else if (weapon) {
    for (const y of [-0.26, 0.06]) k.tint(p.bronze).box(0.08, 0.08, 0.6, { y, z: -1.82 });
    k.tint(p.rail).cyl(0.26, 0.26, 0.08, { y: -0.1, z: -1.82, ...ALONG_Z }, 8);
    glow.tint(ARC).box(0.1, 0.42, 0.06, { y: -0.1, z: -2.13 });
  }
};

/**
 * What the pilot sees: the slot sawn through the planking, a strake above and below and a rib
 * either side. Nothing crosses the middle of the view at any aim.
 */
const cockpit = (k: Kit, p: PaintC, eye: ChassisLayout['eye']): void => {
  const z = eye.z - 0.9;
  k.tint(p.strakeDark).box(3.6, 0.5, 0.3, { y: eye.y + 0.95, z });
  k.tint(p.strake).box(3.6, 0.22, 0.34, { y: eye.y + 0.72, z });
  k.tint(p.strakeDark).box(3.6, 0.5, 0.3, { y: eye.y - 1.05, z });
  k.tint(p.strake).box(3.6, 0.22, 0.34, { y: eye.y - 0.8, z });
  for (const side of [-1, 1] as const) {
    k.tint(p.rib).box(0.2, 1.5, 0.24, { x: side * 1.14, y: eye.y, z: z + 0.04, rz: side * 0.1 });
    k.tint(p.iron).box(0.1, 0.1, 0.3, { x: side * 1.14, y: eye.y + 0.45, z });
    k.tint(p.iron).box(0.1, 0.1, 0.3, { x: side * 1.14, y: eye.y - 0.45, z });
  }
  // The inside of the shell is in its own shade.
  k.wash((_, __, color) => color.multiplyScalar(0.45));
};

export const trawlerC = (layout: ChassisLayout, loadout: Readonly<Loadout>, enemy: boolean, ink: number): ShipParts => {
  const p = enemy ? ENEMY_C : PLAYER_C;
  const d = new Draft();
  for (const kit of Object.values(d.paint)) kit.vary = 0.04;
  torso(d, p, enemy);
  pelvis(d.paint.pelvis, p);
  for (const side of [-1, 1] as const) {
    leg(d, p, side, layout.thigh, layout.shin);
    arm(d, p, side, loadout.mounts[side < 0 ? 'leftArm' : 'rightArm']?.weapon ?? null);
  }
  if (!enemy) cockpit(d.cockpit, p, layout.eye);
  return d.finish(0, ink);
};
