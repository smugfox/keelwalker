import {
  ACESFilmicToneMapping, BufferAttribute, BufferGeometry, Color, Fog, HemisphereLight, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PMREMGenerator, type PerspectiveCamera, Scene,
} from 'three';
import { LAYOUTS } from '../../data/layout';
import { terrainHeight } from '../../data/terrain';
import type { Loadout, StaticBox } from '../../types';
import { type ShipParts, shipDesign } from '../mechs/ship';
import { trawlerD } from '../mechs/trawlerD';
import { Kit } from './kit';
import { type SitePlan, clearOfSite } from './site';
import {
  type Look, type LookContext, Stage, canvasTexture, fbm, hash, mix, noise, paintPixels, skyDome, skyU, smoothstep,
  solidMesh, terrainGeometry,
} from './stage';
import { SPRITE_LIGHT, SpriteBatch } from './sprites';
import { type Maps, armorMaps, concreteMaps, groundMaps, sheetMaps } from './surface';

/**
 * Direction D: a battlefield late in the day. Low sun through dust haze, broken cloud, dry stony
 * ground with scrub, and the leavings of an army: a blockhouse, a shelled building, stacked
 * containers, trucks. Worn military paint on everything, and nothing bright.
 */
export const PALETTE_D = {
  zenith: 0x4f6784,
  sky: 0x8497a6,
  haze: 0xc2b39b,
  glow: 0xf3dcb0,
  cloudLit: 0xeadfca,
  cloudShade: 0x666b76,
  sun: 0xffe4c0,
  earth: 0x7d7566,
  earthDark: 0x625c50,
  scrubby: 0x63624f,
  rock: 0x7c746a,
  rockPale: 0x9a9082,
  concrete: 0x9c988f,
  concreteDark: 0x5f5c56,
  olive: 0x4c4f3a,
  canvas: 0x625e47,
  rust: 0x6e4a36,
  tyre: 0x161617,
  scrub: 0x3d4130,
  dry: 0x675e42,
  wood: 0x4a4036,
  smoke: 0x1f1d1c,
} as const;

const P = PALETTE_D;
/** Low on the left and a little ahead of the start. */
const SUN = { x: -110, y: 46, z: -40 };

const skyTexture = () =>
  canvasTexture(1024, 512, (g, w, h) => {
    const sunU = skyU(SUN.x, SUN.z);
    const sunUp = Math.atan2(SUN.y, Math.hypot(SUN.x, SUN.z)) / (Math.PI / 2);
    // Cloud lies on a flat layer overhead, so it bunches up toward the horizon as real cloud does.
    const cloud = (a: number, e: number, shift: number): number => {
      const reach = 1 / Math.tan(Math.max(0.05, e));
      const x = Math.cos(a) * reach + shift * Math.cos(sunU * 2 * Math.PI);
      const z = Math.sin(a) * reach + shift * Math.sin(sunU * 2 * Math.PI);
      return fbm(x * 0.55 + 7, z * 0.55 + 3, 5, 91) + 0.12 * fbm(x * 2.4, z * 2.4, 3, 93);
    };
    paintPixels(g, w, h, (u, v) => {
      if (v > 0.5) return P.haze;
      const up = 1 - v * 2;
      let away = Math.abs(u - sunU);
      away = Math.min(away, 1 - away) * 2;
      const near = Math.hypot(away * 2.2, (up - sunUp) * 1.6);
      let color = mix(P.sky, P.zenith, smoothstep(0.1, 0.8, up));
      color = mix(color, P.haze, smoothstep(0.3, 0.0, up) * 0.95);
      color = mix(color, P.glow, smoothstep(0.75, 0.0, near) * 0.85);

      const a = u * 2 * Math.PI;
      const e = (up * Math.PI) / 2;
      const density = cloud(a, e, 0);
      const cover = smoothstep(0.5, 0.64, density) * smoothstep(0.015, 0.09, up);
      // Thicker toward the sun means that side of the cloud is in its own shade.
      const lit = smoothstep(-0.07, 0.07, density - cloud(a, e, -0.35)) * 0.75 + 0.25 * smoothstep(0.75, 0.55, density);
      let body = mix(P.cloudShade, P.cloudLit, lit);
      body = mix(body, P.glow, smoothstep(0.9, 0.1, near) * 0.5);
      body = mix(body, P.haze, smoothstep(0.22, 0.02, up) * 0.8);
      color = mix(color, body, cover * 0.92);
      return mix(color, 0xfff6dc, smoothstep(0.035, 0.012, near));
    });
  });

/**
 * Far ridges standing beyond each edge of the ground, in three rows that pale with distance. Their
 * tops wander on their own, so the skyline stops following the even rim of the terrain.
 */
const ridges = (size: number): BufferGeometry => {
  const half = size / 2;
  const positions: number[] = [];
  const colors: number[] = [];
  const tone = new Color();
  const foot = new Color();
  const rows = [
    { out: 30, keep: 1.0, lift: 6, swell: 85, crag: 26, color: 0x6c665d, seed: 5 },
    { out: 150, keep: 0.9, lift: 50, swell: 150, crag: 40, color: 0x8a8780, seed: 9 },
    { out: 330, keep: 0.75, lift: 110, swell: 230, crag: 50, color: 0xa3a19c, seed: 14 },
  ];
  const steps = 120;
  for (const row of rows) {
    const reach = half + row.out;
    /** `s` runs once round the square, 0 to 4, so the line closes on itself at the corners. */
    const at = (s: number): [number, number, number] => {
      const edge = Math.min(3, Math.floor(s));
      const along = ((s - edge) * 2 - 1) * reach;
      const rim = Math.max(0, Math.hypot(half, along * (half / reach)) - 360) * 1.6;
      const swell = fbm(s * 2.5, row.seed, 2, row.seed, 10);
      const crag = fbm(s * 14, row.seed + 0.5, 4, row.seed + 3, 56);
      const y = rim * row.keep + row.lift + Math.max(0, swell - 0.25) * 1.5 * row.swell + (crag - 0.5) * 2 * row.crag;
      const x = edge === 0 ? along : edge === 1 ? reach : edge === 2 ? -along : -reach;
      const z = edge === 0 ? -reach : edge === 1 ? along : edge === 2 ? reach : -along;
      return [x, y, z];
    };
    const paint = (top: boolean, y: number): void => {
      if (top) tone.setHex(row.color).multiplyScalar(0.92 + Math.min(0.2, y / 1500));
      else tone.copy(foot.setHex(row.color).lerp(tone.setHex(P.haze), 0.55));
      colors.push(tone.r, tone.g, tone.b);
    };
    for (let i = 0; i < steps * 4; i++) {
      const a = at(i / steps);
      const b = at(((i + 1) % (steps * 4)) / steps);
      positions.push(a[0], -40, a[2], b[0], -40, b[2], b[0], b[1], b[2], a[0], -40, a[2], b[0], b[1], b[2], a[0], a[1], a[2]);
      paint(false, 0);
      paint(false, 0);
      paint(true, b[1]);
      paint(false, 0);
      paint(true, b[1]);
      paint(true, a[1]);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  return geometry;
};

/** Where the burnt truck stands, far off, with its smoke over it. */
const FIRE: readonly [number, number] = [118, -292];
const PUFFS = 64;
const PLUME_SECONDS = 48;

/**
 * The far smoke column: soft sprites that climb a bent path from the fire, swelling and paling as
 * they go, each fading in at the foot and out at the top so that none is ever seen to appear.
 */
const plume = (ground: number): ((camera: PerspectiveCamera, seconds: number) => void) & { mesh: Mesh } => {
  const batch = new SpriteBatch(PUFFS, 'smoke', 1);
  const each = new Float32Array(PUFFS * 6);
  for (let i = 0; i < PUFFS; i++) {
    each[i * 6] = (i + hash(i, 1, 51)) / PUFFS;
    each[i * 6 + 1] = hash(i, 2, 52) - 0.5;
    each[i * 6 + 2] = hash(i, 3, 53) - 0.5;
    each[i * 6 + 3] = hash(i, 4, 54) * 6.3;
    each[i * 6 + 4] = (hash(i, 5, 55) - 0.5) * 0.16;
    each[i * 6 + 5] = 0.8 + hash(i, 6, 56) * 0.5;
  }
  const low = new Color(0x1c1a19);
  const high = new Color(0x7a756e);
  const draw = (camera: PerspectiveCamera, seconds: number): void => {
    batch.clear();
    for (let i = 0; i < PUFFS; i++) {
      const t = (seconds / PLUME_SECONDS + (each[i * 6] ?? 0)) % 1;
      const spread = 3.5 + t * 20;
      const size = spread * 2.3 * (each[i * 6 + 5] ?? 1);
      const fade = smoothstep(0, 0.08, t) * (1 - smoothstep(0.5, 1, t));
      batch.add(
        FIRE[0] + t * t * 95 + (each[i * 6 + 1] ?? 0) * spread, ground + 2 + t ** 1.25 * 165 + (each[i * 6 + 2] ?? 0) * spread * 0.6,
        FIRE[1] + t * t * 30 + (each[i * 6 + 2] ?? 0) * spread, size, (each[i * 6 + 3] ?? 0) + (each[i * 6 + 4] ?? 0) * seconds, i % 4, -1e5,
        low.r + (high.r - low.r) * t, low.g + (high.g - low.g) * t, low.b + (high.b - low.b) * t, 0.8 * fade,
      );
    }
    batch.flush(camera);
  };
  return Object.assign(draw, { mesh: batch.mesh });
};

interface Kits {
  concrete: Kit;
  sheet: Kit;
  rock: Kit;
  /** Vehicles, steelwork, wood and plants: vertex color only. */
  plain: Kit;
  glow: Kit;
  /** Tracks pressed into the ground. Drawn dark and see-through. */
  marks: Kit;
}

/** A shelled office block: floors and columns standing, the infill dark, one end of the top floor gone. */
const building = (ks: Kits, w: number, h: number, d: number): void => {
  const k = ks.concrete;
  const floors = 4;
  const storey = (h - 1.5) / floors;
  k.tint(0x1b1a18).box(w - 0.5, h - 0.4, d - 0.5, { y: (h - 0.4) / 2 });
  for (let f = 0; f <= floors; f++) {
    const gone = f === floors ? 0.38 : 0;
    k.tint(P.concrete).box(w * (1 - gone), 0.55, d, { x: (-w * gone) / 2, y: 1.5 + f * storey - (f === 0 ? 0.6 : 0.275) + (f === 0 ? 0.3 : 0) });
  }
  const bays = 7;
  for (let b = 0; b <= bays; b++) {
    const x = -w / 2 + 0.35 + (b * (w - 0.7)) / bays;
    const top = x > w * 0.12 ? h - storey * (0.35 + k.random() * 0.5) : h;
    for (const z of [-d / 2 + 0.3, d / 2 - 0.3]) k.tint(P.concrete).box(0.7, top, 0.6, { x, y: top / 2, z });
  }
  // Infill panels, some of them missing.
  for (let f = 0; f < floors; f++) {
    for (let b = 0; b < bays; b++) {
      const x = -w / 2 + 0.35 + ((b + 0.5) * (w - 0.7)) / bays;
      if (f === floors - 1 && x > w * 0.12) continue;
      for (const side of [-1, 1]) {
        if (k.random() < 0.3) continue;
        const y = 1.5 + f * storey + 0.75;
        k.tint(mix(P.concrete, P.concreteDark, 0.3 + k.random() * 0.4)).box((w - 0.7) / bays - 0.7, 1.0, 0.18, { x, y, z: side * (d / 2 - 0.28) });
      }
    }
  }
  // The fallen slab of the top floor, and what was on the roof.
  k.tint(P.concreteDark).box(w * 0.3, 0.5, d * 0.9, { x: w * 0.27, y: h - storey * 0.75, rz: -0.22 });
  for (let i = 0; i < 5; i++) ks.plain.tint(P.rust).strut([w * 0.14 + i * 1.1, h - storey, d / 2 - 0.3], [w * 0.16 + i * 1.1, h + 0.6 + k.random(), d / 2 - 0.2 - k.random() * 0.5], 0.035, 4);
  ks.plain.tint(0x5c5f5e).cyl(1.3, 1.3, 2.0, { x: -w * 0.3, y: h + 1.6 }, 12);
  for (const leg of [-1, 1]) ks.plain.tint(P.wood).box(0.14, 0.6, 2.0, { x: -w * 0.3 + leg * 0.9, y: h + 0.3 });
  ks.plain.tint(0x3a3b3a).strut([-w * 0.1, h, -d * 0.3], [-w * 0.1, h + 6.5, -d * 0.3], 0.06, 5);
  ks.plain.tint(0x77786f).box(1.6, 0.9, 1.1, { x: -w * 0.42, y: h + 0.45, z: d * 0.2 });
};

const CONTAINER_PAINT = [0x55372d, 0x3a474a, 0x46493a, 0x5a5953, 0x52462f, 0x32393f];

/** Shipping containers, three wide and three high. Forty-footers at one end, twenty-footers at the other. */
const containers = (ks: Kits, w: number, h: number, d: number): void => {
  const k = ks.sheet;
  const across = w / 3;
  const tall = (h - 1.5) / 3;
  const lengths = [d * 0.655, d * 0.335];
  let z = -d / 2;
  for (let s = 0; s < 2; s++) {
    const length = lengths[s] ?? 0;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        if (row === 2 && col === 2 && s === 1) continue;
        const x = (col - 1) * across;
        const y = 1.5 + row * tall + tall / 2;
        const paint = CONTAINER_PAINT[Math.floor(k.random() * CONTAINER_PAINT.length)] ?? P.rust;
        k.tint(paint).box(across - 0.1, tall - 0.08, length - 0.12, { x, y, z: z + length / 2 });
        // Corner posts and the door bars at the end that faces out.
        const end = s === 0 ? z + 0.02 : z + length - 0.02;
        for (const bar of [-0.6, -0.2, 0.2, 0.6]) ks.plain.tint(0x8a8a84).box(0.05, tall - 0.4, 0.05, { x: x + bar * across * 0.5, y, z: end });
      }
    }
    z += length + (d - (lengths[0] ?? 0) - (lengths[1] ?? 0));
  }
  k.tint(0x2a2a29).box(w - 0.3, 1.5, d - 0.3, { y: 0.75 });
};

/** A blockhouse: a battered concrete base as big as the footprint, and a lookout storey on top. */
const bunker = (ks: Kits, w: number, h: number, d: number): void => {
  const k = ks.concrete;
  const base = 1.5 + 6.2;
  k.tint(P.concrete).taper(w, base, d, (w - 1.4) / w, (d - 1.4) / d, { y: base / 2 });
  k.tint(P.concreteDark).box(w - 1.0, 0.5, d - 1.0, { y: base + 0.25 });
  k.tint(P.concrete).box(w - 3.2, h - base - 0.9, d - 3.2, { y: base + (h - base - 0.9) / 2 });
  k.tint(P.concreteDark).box(w - 2.2, 0.55, d - 2.2, { y: h - 0.6 });
  // Firing slits right round the lookout, and two in the base.
  for (const turn of [0, 1, 2, 3]) {
    k.push({ ry: (turn * Math.PI) / 2 });
    k.tint(0x100f0e).box(w - 4.4, 0.45, 0.12, { y: h - 2.1, z: -(d - 3.2) / 2 - 0.02 });
    k.tint(0x100f0e).box(1.8, 0.4, 0.3, { x: turn % 2 ? 1.5 : -1.6, y: 1.5 + 3.4, z: -d / 2 + 0.42 });
    k.pop();
  }
  // Blast door with a hazard frame, and a lamp over it.
  ks.plain.tint(0x3c3f3d).box(2.4, 3.2, 0.2, { y: 1.5 + 1.6, z: d / 2 - 0.22 });
  ks.plain.tint(0x8a7430).box(2.9, 0.25, 0.24, { y: 1.5 + 3.35, z: d / 2 - 0.24 });
  for (const side of [-1, 1]) ks.plain.tint(0x8a7430).box(0.25, 3.3, 0.24, { x: side * 1.33, y: 1.5 + 1.65, z: d / 2 - 0.24 });
  ks.glow.tint(0xffc27a).box(0.3, 0.14, 0.1, { y: 1.5 + 3.75, z: d / 2 - 0.3 });
  // On the roof, out of reach: a mast with a dish, and a rail.
  ks.plain.tint(0x3a3b3a).strut([1.5, h, 1.0], [1.5, h + 7, 1.0], 0.09, 6);
  ks.plain.tint(0x8d8e88).cyl(1.3, 0.2, 0.5, { x: 1.5, y: h + 4.2, z: 0.55, rx: 1.2 }, 12);
  for (let i = 0; i < 3; i++) ks.plain.tint(0x3a3b3a).box(0.9 - i * 0.2, 0.05, 0.05, { x: 1.5, y: h + 5.4 + i * 0.6, z: 1.0 });
  for (const turn of [0, 1, 2, 3]) {
    ks.plain.push({ ry: (turn * Math.PI) / 2 });
    ks.plain.tint(0x3a3b3a).box(w - 2.4, 0.05, 0.05, { y: h + 0.75, z: (d - 2.4) / 2 });
    for (const post of [-1, 0, 1]) ks.plain.tint(0x3a3b3a).box(0.05, 1.0, 0.05, { x: post * (w - 2.4) * 0.5, y: h + 0.25, z: (d - 2.4) / 2 });
    ks.plain.pop();
  }
};

/** A spine of rock: big angular boulders packed along the footprint. */
const outcrop = (ks: Kits, w: number, h: number, d: number): void => {
  const k = ks.rock;
  k.tint(P.rock).taper(w * 0.96, h * 0.72, d * 0.96, 0.72, 0.6, { y: h * 0.36 });
  const count = 11;
  for (let i = 0; i < count; i++) {
    const x = -w / 2 + ((i + 0.5) * w) / count + (k.random() - 0.5) * 0.8;
    const high = 1.5 + (h - 1.5) * (0.55 + 0.45 * Math.sin(((i + 0.5) / count) * Math.PI)) * (0.75 + k.random() * 0.25);
    const girth = Math.min(high * 0.56, d * (0.4 + k.random() * 0.1));
    k.tint(mix(P.rock, P.rockPale, k.random())).ball(1, {
      x, y: high - girth * (0.9 + k.random() * 0.3), z: (k.random() - 0.5) * (d - 2 * girth), sx: girth, sy: girth, sz: girth,
      rx: k.random() * 6, ry: k.random() * 6, rz: k.random() * 6,
    }, 6, 20);
  }
};

/** A six-wheel cargo truck with a canvas tilt, 7.4 m long. Faces -Z of `place`. */
const truck = (k: Kit, x: number, y: number, z: number, ry: number, burnt = false): void => {
  const body = burnt ? 0x2a2725 : P.olive;
  const tilt = burnt ? 0x24211f : P.canvas;
  k.push({ x, y, z, ry });
  k.tint(0x242422).box(2.2, 0.35, 7.2, { y: 1.05 });
  k.tint(body).box(2.4, 1.5, 1.9, { y: 2.0, z: -2.5 });
  k.tint(body).box(2.3, 0.75, 1.1, { y: 1.6, z: -3.45 });
  k.tint(0x0d1113).box(2.1, 0.6, 0.06, { y: 2.3, z: -3.46, rx: -0.2 });
  k.tint(body).box(2.45, 0.6, 4.4, { y: 1.55, z: 1.25 });
  if (!burnt) k.tint(tilt).taper(2.5, 1.5, 4.4, 0.78, 0.98, { y: 2.6, z: 1.25 });
  else for (let i = 0; i < 4; i++) k.tint(0x3a2c24).box(2.4, 0.05, 0.06, { y: 2.2 + (i % 2) * 0.9, z: -0.6 + i * 1.2 });
  k.tint(0x242422).box(2.5, 0.25, 0.2, { y: 1.05, z: -4.02 });
  for (const side of [-1, 1]) {
    for (const wz of [-2.9, 0.9, 2.3]) k.tint(P.tyre).cyl(0.58, 0.58, 0.4, { x: side * 1.05, y: 0.58, z: wz, rz: Math.PI / 2 }, 10);
  }
  k.pop();
};

/** A point beside a box, in the world: `along` its width from the middle, `out` from its front face. */
const beside = (box: StaticBox, along: number, out: number): [number, number] => {
  const lx = along;
  const lz = box.half.z + out;
  return [box.center.x + lx * Math.cos(box.yaw) + lz * Math.sin(box.yaw), box.center.z - lx * Math.sin(box.yaw) + lz * Math.cos(box.yaw)];
};

const dress = (ctx: LookContext): Kits => {
  const ks: Kits = { concrete: new Kit(), sheet: new Kit(), rock: new Kit(), plain: new Kit(), glow: new Kit(), marks: new Kit() };
  for (const kit of [ks.concrete, ks.sheet, ks.rock, ks.plain]) {
    kit.crease = 30;
    kit.vary = 0.06;
  }
  const { boxes, terrain } = ctx.config.scene;
  const heightAt = (x: number, z: number): number => terrainHeight(terrain, x, z);
  const builders = [building, containers, bunker, outcrop];
  const plan: SitePlan = { mission: ctx.config.mission, pools: ctx.config.scene.pools };
  const clear = (x: number, z: number, margin = 1): boolean => clearOfSite(plan, x, z, margin);
  boxes.forEach((box, index) => {
    const build = builders[index % builders.length] ?? outcrop;
    for (const kit of Object.values(ks)) kit.push({ x: box.center.x, y: box.center.y - box.half.y, z: box.center.z, ry: box.yaw });
    build(ks, box.half.x * 2, box.half.y * 2, box.half.z * 2);
    for (const kit of Object.values(ks)) kit.pop();
  });

  // Trucks drawn up hard against the building, where a mech cannot quite reach, and one by the containers.
  const office = boxes[0];
  const stack = boxes[1];
  if (office) {
    for (const along of [-7, 2.5]) {
      const [x, z] = beside(office, along, 1.65);
      truck(ks.plain, x, heightAt(x, z), z, office.yaw + Math.PI / 2);
    }
    // Rubble along the foot of the damaged end.
    for (let i = 0; i < 26; i++) {
      const [x, z] = beside(office, 3 + ks.concrete.random() * 12, (ks.concrete.random() < 0.5 ? 0.3 : -2 * office.half.z - 2.2) + ks.concrete.random() * 1.8);
      const s = 0.25 + ks.concrete.random() * 0.5;
      if (!clear(x, z)) continue;
      ks.concrete.tint(mix(P.concrete, P.concreteDark, ks.concrete.random())).box(s * 1.8, s, s * 1.3, {
        x, y: heightAt(x, z) + s * 0.3, z, ry: ks.concrete.random() * 3, rz: (ks.concrete.random() - 0.5) * 0.6,
      });
    }
  }
  if (stack) {
    const [x, z] = beside(stack, 0, 5.4);
    truck(ks.plain, x, heightAt(x, z), z, stack.yaw);
  }

  // Low things anywhere a mech walks: scrub, stones, a line of fence posts with the wire down.
  const k = ks.plain;
  for (let i = 0; i < 420; i++) {
    const a = k.random() * 2 * Math.PI;
    const r = 8 + Math.sqrt(k.random()) * 165;
    const x = Math.cos(a) * r;
    const z = -35 + Math.sin(a) * r;
    if (fbm(x / 40, z / 40, 3, 21) < 0.42 || Math.hypot(x, z) > 345 || !clear(x, z, 1.5)) continue;
    const y = heightAt(x, z);
    const size = 0.3 + k.random() * 0.45;
    const green = mix(P.scrub, P.dry, k.random());
    for (let j = 0; j < 2; j++) {
      k.tint(mix(green, 0x23251a, k.random() * 0.5)).ball(size * (0.6 + k.random() * 0.5), {
        x: x + (k.random() - 0.5) * size * 1.6, y: y + size * 0.15, z: z + (k.random() - 0.5) * size * 1.6, sy: 0.4 + k.random() * 0.3, rx: k.random() * 6, ry: k.random() * 6,
      }, 5, 80);
    }
    for (let j = 0; j < 7; j++) {
      const lean = size * 1.5;
      k.tint(mix(P.dry, P.wood, k.random())).beam(
        [x + (k.random() - 0.5) * size, y, z + (k.random() - 0.5) * size],
        [x + (k.random() - 0.5) * lean * 1.6, y + size * (0.9 + k.random() * 1.2), z + (k.random() - 0.5) * lean * 1.6], 0.035, 0.012,
      );
    }
  }
  for (let i = 0; i < 170; i++) {
    const a = ks.rock.random() * 2 * Math.PI;
    const r = 6 + Math.sqrt(ks.rock.random()) * 180;
    const x = Math.cos(a) * r;
    const z = -35 + Math.sin(a) * r;
    const s = 0.15 + ks.rock.random() * ks.rock.random() * 0.75;
    if (!clear(x, z, 1.5)) continue;
    ks.rock.tint(mix(P.rock, P.rockPale, ks.rock.random())).ball(s, {
      x, y: heightAt(x, z) + s * 0.25, z, sx: 1 + ks.rock.random() * 0.8, sy: 0.6 + ks.rock.random() * 0.4, ry: ks.rock.random() * 3, rz: (ks.rock.random() - 0.5) * 0.6,
    }, 5, 20);
  }
  for (let i = 0; i < 16; i++) {
    const x = 48 + i * 3.2;
    const z = -36 - i * 0.9;
    const y = heightAt(x, z);
    const lean = (k.random() - 0.5) * 0.3;
    if (!clear(x, z)) continue;
    k.tint(P.wood).box(0.1, 1.3, 0.1, { x, y: y + 0.6, z, rz: lean, rx: (k.random() - 0.5) * 0.2 });
    if (i > 0 && i % 5 !== 0) {
      const y0 = heightAt(x - 3.2, z + 0.9);
      for (const up of [0.5, 1.05]) k.tint(0x3b3936).strut([x - 3.2, y0 + up, z + 0.9], [x, y + up - 0.08, z], 0.014, 3);
    }
  }
  // Concrete barriers by the blockhouse.
  const post = boxes[2];
  if (post) {
    for (let i = 0; i < 6; i++) {
      const [x, z] = beside(post, -7.5 + i * 2.6, 5.5 + (i % 2) * 0.3);
      ks.concrete.tint(P.concrete).taper(2.4, 0.85, 0.6, 1, 0.36, { x, y: heightAt(x, z) + 0.42, z, ry: post.yaw + (ks.concrete.random() - 0.5) * 0.15 });
    }
    // Dead trees hard against its wall.
    for (const along of [-6.3, 6.6]) {
      const [x, z] = beside(post, along, -post.half.z * 2 - 0.9);
      const y = heightAt(x, z);
      k.tint(P.wood).strut([x, y, z], [x + 0.3, y + 4.2, z + 0.2], 0.16, 5);
      for (let j = 0; j < 5; j++) k.tint(P.wood).strut([x + 0.15 + j * 0.03, y + 1.6 + j * 0.5, z + 0.1], [x + (k.random() - 0.5) * 2.6, y + 3 + j * 0.6, z + (k.random() - 0.5) * 2.6], 0.05, 4);
    }
  }

  // Pylons stepping over the far slope, far out of reach, with the line between them.
  let last: [number, number, number] | null = null;
  for (let i = 0; i < 5; i++) {
    const x = -250 + i * 125;
    const z = -382 - Math.abs(i - 2) * 4;
    const y = heightAt(x, z);
    const top = y + 34;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.tint(0x55585a).strut([x + sx * 3.2, y - 2, z + sz * 3.2], [x + sx * 0.5, top, z + sz * 0.5], 0.16, 4);
    for (const up of [0.3, 0.55, 0.78]) {
      const half = 3.2 - 2.7 * up;
      k.tint(0x55585a).box(half * 2, 0.16, half * 2, { x, y: y - 2 + (top - y + 2) * up, z });
    }
    for (const arm of [top - 2, top - 7]) k.tint(0x55585a).box(11, 0.25, 0.25, { x, y: arm, z });
    if (last) for (const off of [-5.4, 5.4]) k.tint(0x2e2f30).strut([last[0] + off, last[1] - 3, last[2]], [x + off, top - 3, z], 0.05, 3);
    last = [x, top, z];
  }

  // Smoke standing over something burning, a long way off.
  const fire = FIRE;
  const ground = heightAt(fire[0], fire[1]);
  truck(k, fire[0], ground - 0.2, fire[1], 0.7, true);
  ks.glow.tint(0xff7a2a).box(1.6, 0.5, 2.6, { x: fire[0], y: ground + 1.5, z: fire[1], ry: 0.7 });
  // Tracks. A truck's from the road to the building, and a mech's own prints up to where it stands.
  const m = ks.marks;
  if (office) {
    const [tx, tz] = beside(office, -7, 6);
    for (let i = 0; i < 46; i++) {
      const t = i / 45;
      const x = 46 + (tx - 46) * t + Math.sin(t * 5) * 6 * (1 - t);
      const z = 70 + (tz - 70) * t;
      const nx = 46 + (tx - 46) * (t + 0.02) + Math.sin((t + 0.02) * 5) * 6 * (1 - t - 0.02);
      const nz = 70 + (tz - 70) * (t + 0.02);
      const heading = Math.atan2(-(nx - x), -(nz - z));
      for (const wheel of [-1.05, 1.05]) {
        const px = x + Math.cos(heading) * wheel;
        const pz = z - Math.sin(heading) * wheel;
        if (!clear(px, pz, 2)) continue;
        m.tint(0x2a241d).box(0.5, 0.03, 4.4, { x: px, y: heightAt(px, pz) + 0.05, z: pz, ry: heading });
      }
    }
  }
  for (let i = 0; i < 26; i++) {
    const z = 4 + i * 5.2;
    const x = (i % 2 ? 1.5 : -1.5) + Math.sin(i * 0.3) * 3;
    for (const [px, pz, w, l] of [[x, z, 1.5, 1.9], [x - 0.5, z - 1.65, 0.6, 0.9], [x + 0.5, z - 1.65, 0.6, 0.9], [x, z + 1.3, 0.9, 0.6]] as const) {
      if (!clear(px, pz)) continue;
      m.tint(0x2a241d).box(w, 0.03, l, { x: px, y: heightAt(px, pz) + 0.05, z: pz });
    }
  }
  return ks;
};

const standard = (maps: Maps, bump: number): MeshStandardMaterial =>
  new MeshStandardMaterial({ ...maps, bumpScale: bump, roughness: 1, metalness: 0, vertexColors: true });

export const createLookD = (ctx: LookContext): Look => {
  const { scene, config, sun, renderer } = ctx;
  const stage = new Stage(scene);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  scene.background = new Color(P.haze);
  // Dust haze. A mech at 300 m keeps four fifths of its contrast.
  scene.fog = new Fog(P.haze, 70, 1250);
  stage.world.add(new HemisphereLight(0x9fb2c6, 0x6a5a45, 0.9));
  sun.color.setHex(P.sun);
  sun.intensity = 5.2;

  stage.sky = skyDome(skyTexture());
  (stage.sky.material as MeshBasicMaterial).toneMapped = false;
  const backdrop = new Scene();
  backdrop.add(stage.sky);
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(backdrop, 0, 1, 2000).texture;
  scene.environmentIntensity = 0.7;
  pmrem.dispose();
  stage.world.add(stage.sky);

  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  const sharpen = (maps: Maps): Maps => {
    maps.map.anisotropy = maps.bumpMap.anisotropy = maps.roughnessMap.anisotropy = anisotropy;
    return maps;
  };
  const terrain = config.scene.terrain;
  const dirt = sharpen(groundMaps());
  const tone = new Color();
  const ground = solidMesh(
    terrainGeometry(terrain, 24, (x, z, height, level, out) => {
      const r = Math.hypot(x, z);
      const patch = fbm(x / 40, z / 40, 3, 21);
      out.setHex(mix(P.earth, P.earthDark, smoothstep(0.35, 0.7, fbm(x / 90, z / 90, 3, 25))));
      out.lerp(tone.setHex(P.scrubby), smoothstep(0.42, 0.6, patch) * 0.6);
      // Bare rock wherever the ground is steep, in bands on the far slopes.
      const strata = noise(height / 7 + patch * 2, 0.5, 6);
      tone.setHex(mix(P.rock, P.rockPale, smoothstep(0.35, 0.65, strata)));
      out.lerp(tone, Math.max(smoothstep(350, 366, r), smoothstep(0.95, 0.82, level)));
      // Gullies down the far slopes, and the pale of distance toward their tops.
      const wall = smoothstep(352, 372, r);
      const around = Math.atan2(z, x);
      const gully = fbm(around * 44 + height / 30, around * 3 + r / 500, 4, 31);
      out.lerp(tone.setHex(0x4b463f), wall * smoothstep(0.45, 0.75, gully) * 0.4);
      out.lerp(tone.setHex(0x938e86), smoothstep(6, 140, height) * 0.55);
    }),
    standard(dirt, 2),
  );
  ground.castShadow = false;
  stage.world.add(ground);
  stage.world.add(new Mesh(ridges(terrain.size), new MeshBasicMaterial({ vertexColors: true })));

  const ks = dress(ctx);
  const concrete = sharpen(concreteMaps());
  const sheet = sharpen(sheetMaps());
  stage.world.add(
    solidMesh(ks.concrete.build(0.25), standard(concrete, 1.5)),
    solidMesh(ks.sheet.build(0.25), new MeshStandardMaterial({ ...sheet, bumpScale: 1, roughness: 1, metalness: 0.1, vertexColors: true })),
    solidMesh(ks.rock.build(0.12), standard(dirt, 3)),
    solidMesh(ks.plain.build(), new MeshStandardMaterial({ roughness: 0.85, metalness: 0.05, vertexColors: true })),
    new Mesh(ks.glow.build(), new MeshBasicMaterial({ vertexColors: true })),
  );
  const marks = solidMesh(
    ks.marks.build(),
    new MeshStandardMaterial({ vertexColors: true, roughness: 1, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    false,
  );
  marks.receiveShadow = true;
  stage.world.add(marks);

  // Two paint jobs: soft blotches in olive and umber, and hard splinters in slate and rust.
  const paints = [
    sharpen(armorMaps({ mid: 0x97a283, dark: 0x66594b, splinter: false, seed: 3 })),
    sharpen(armorMaps({ mid: 0x9da1a8, dark: 0x8f7468, splinter: true, seed: 8 })),
  ] as const;
  const styles = paints.map((maps) => ({
    paint: () => new MeshStandardMaterial({ ...maps, bumpScale: 1.6, roughness: 1, metalness: 0.2, vertexColors: true }),
  }));
  // Mech geometry is built once for each kind and fit, and shared by every mech drawn from it.
  const built = new Map<string, ShipParts>();
  const parts = (loadout: Readonly<Loadout>, enemy: boolean): ShipParts => {
    const { chassis, mounts } = loadout;
    const key = `${enemy} ${chassis} ${mounts.leftArm?.weapon} ${mounts.rightArm?.weapon} ${mounts.shoulder?.weapon}`;
    let found = built.get(key);
    if (!found) {
      found = trawlerD(LAYOUTS[chassis], loadout, enemy);
      found.shared = true;
      built.set(key, found);
    }
    return found;
  };
  // The mission's enemies are built now, so that a wave arriving doesn't stall the fight.
  if (config.mission) for (const loadout of Object.values(config.mission.loadouts)) parts(loadout, true);
  SPRITE_LIGHT.sun.value.set(SUN.x, SUN.y, SUN.z).normalize();
  window.kwMemory = () => ({
    geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length ?? 0,
  });
  const smoke = plume(terrainHeight(terrain, FIRE[0], FIRE[1]));
  stage.world.add(smoke.mesh);
  return {
    sun: SUN,
    design(unit, index) {
      const layout = LAYOUTS[unit.loadout.chassis];
      const enemy = unit.team !== 'player';
      const style = styles[enemy ? 1 : 0] ?? styles[0];
      if (!style) throw new Error('no paint');
      return stage.adopt(index, shipDesign(parts(unit.loadout, enemy), style, layout));
    },
    dronePaint: () => new MeshStandardMaterial({ ...paints[1], bumpScale: 1.6, roughness: 1, metalness: 0.2, vertexColors: true }),
    sitePaint: () => ({
      concrete: new MeshStandardMaterial({ ...concrete, bumpScale: 1.5, roughness: 1, metalness: 0, vertexColors: true }),
      sheet: new MeshStandardMaterial({ ...sheet, bumpScale: 1, roughness: 1, metalness: 0.1, vertexColors: true }),
      plain: new MeshStandardMaterial({ roughness: 0.85, metalness: 0.05, vertexColors: true }),
      ground: new MeshStandardMaterial({ roughness: 0.95, metalness: 0, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      water: new MeshStandardMaterial({ roughness: 0.08, metalness: 0.4, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }),
    }),
    frame(camera, mechs, cockpit) {
      stage.frame(camera, mechs, cockpit);
      smoke(camera, performance.now() / 1000);
    },
  };
};
