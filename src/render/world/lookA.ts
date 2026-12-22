import { Color, Fog, HemisphereLight, MeshLambertMaterial } from 'three';
import { LAYOUTS } from '../../data/layout';
import { terrainHeight } from '../../data/terrain';
import { shipDesign } from '../mechs/ship';
import { trawlerA } from '../mechs/trawlerA';
import { Kit } from './kit';
import {
  type Look, type LookContext, Stage, canvasTexture, fbm, hash, mix, noise, onBox, paintPixels, skyDome, skyU,
  smoothstep, solidMesh, terrainGeometry,
} from './stage';

/**
 * Direction A, "Noon enamel". Clear high noon on a white salt pan. Hard short shadows, strong
 * bounce light from the ground, painted hulks for landmarks. Flat shading, no textures on machines.
 */
export const PALETTE_A = {
  salt: 0xf3efe4,
  saltDamp: 0xd6d6d4,
  crack: 0xc4b9a2,
  dune: 0xe6d6b0,
  cliff: 0xe4dcc8,
  cliffDark: 0xcdbfa3,
  cliffPale: 0xf1ecdf,
  zenith: 0x2f7fb8,
  sky: 0x74b6dc,
  horizon: 0xdce9ee,
  sun: 0xfff6e0,
  enamel: 0xf4ebd3,
  seafoam: 0x5fa79a,
  oxide: 0xa63d2f,
  mustard: 0xe0b33a,
  tar: 0x2e2b29,
  rust: 0x8a4a2b,
  glass: 0x27434a,
} as const;
const P = PALETTE_A;

const SUN = { x: 55, y: 125, z: 42 };

const groundTexture = () =>
  canvasTexture(512, 512, (g, w, h) => {
    // Salt crust broken into uneven plates: the edges of a jittered grid of cells.
    const cells = 14;
    const site = (cx: number, cy: number): [number, number] => {
      const wx = ((cx % cells) + cells) % cells;
      const wy = ((cy % cells) + cells) % cells;
      return [cx + 0.15 + 0.7 * hash(wx, wy, 1), cy + 0.15 + 0.7 * hash(wx, wy, 2)];
    };
    paintPixels(g, w, h, (u, v) => {
      const x = u * cells;
      const y = v * cells;
      let near = 9;
      let next = 9;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const [sx, sy] = site(Math.floor(x) + i, Math.floor(y) + j);
          const dist = Math.hypot(sx - x, sy - y);
          if (dist < near) {
            next = near;
            near = dist;
          } else if (dist < next) next = dist;
        }
      }
      const edge = next - near;
      const grain = fbm(u * 40, v * 40, 3, 5, 40);
      let color = mix(0xf2efe8, 0xffffff, grain);
      // A raised pale lip beside each crack, then the crack.
      color = mix(color, 0xffffff, smoothstep(0.16, 0.07, edge) * 0.6);
      color = mix(color, P.crack, smoothstep(0.05, 0.015, edge) * 0.85);
      return color;
    });
  });

const skyTexture = () =>
  canvasTexture(1024, 512, (g, w, h) => {
    const sunU = skyU(SUN.x, SUN.z);
    const sunV = 0.5 - Math.atan2(SUN.y, Math.hypot(SUN.x, SUN.z)) / Math.PI;
    paintPixels(g, w, h, (u, v) => {
      // v runs from straight up at 0 to straight down at 1.
      const up = Math.max(0, 1 - v * 2);
      let color = mix(P.horizon, P.sky, smoothstep(0, 0.22, up));
      color = mix(color, P.zenith, smoothstep(0.15, 0.95, up));
      let du = Math.abs(u - sunU);
      du = Math.min(du, 1 - du) * 2 * Math.max(0.2, Math.sin(Math.PI * v));
      const glare = Math.hypot(du, v - sunV);
      color = mix(color, 0xffffff, smoothstep(0.2, 0, glare) * 0.55);
      color = mix(color, 0xffffff, smoothstep(0.022, 0.016, glare));
      // High thin cloud, stretched along the horizon.
      const wisp = fbm(u * 9, v * 46, 4, 3, 9);
      color = mix(color, 0xffffff, smoothstep(0.56, 0.8, wisp) * smoothstep(0.02, 0.2, up) * smoothstep(0.75, 0.35, up) * 0.5);
      return v > 0.5 ? P.horizon : color;
    });
  });

/** The four solid boxes as painted hulks, and the loose salvage around the start. */
const props = (ctx: LookContext): Kit => {
  const k = new Kit();
  k.vary = 0.04;
  const [block, section, tank, barge] = ctx.config.scene.boxes;
  const heightAt = (x: number, z: number): number => terrainHeight(ctx.config.scene.terrain, x, z);

  // A coaster's accommodation block, still on a slab of its hull.
  if (block) {
    onBox(k, block, (w, h, d) => {
      const hull = 5.6;
      k.tint(P.oxide).box(w, 3.2, d, { y: 1.6 });
      k.tint(P.enamel).box(w + 0.04, 0.3, d + 0.04, { y: 3.35 });
      k.tint(P.tar).box(w, hull - 3.5, d, { y: (hull + 3.5) / 2 });
      k.tint(P.enamel).box(w - 0.5, h - hull, d - 0.5, { y: (h + hull) / 2 });
      k.tint(P.mustard).box(w, 0.14, d, { y: hull + 1.05 });
      for (let x = -w / 2 + 0.5; x <= w / 2; x += 3) {
        k.tint(P.mustard).box(0.12, 1.1, d, { x, y: hull + 0.55 });
      }
      // Two decks of windows on the long sides.
      for (const side of [-1, 1]) {
        for (const y of [hull + 2.6, hull + 5.6]) {
          for (let x = -w / 2 + 2.2; x < w / 2 - 1.5; x += 2.4) {
            k.tint(P.glass).box(1.1, 0.9, 0.1, { x, y, z: side * (d / 2 - 0.24) });
          }
          k.tint(P.seafoam).box(w - 0.4, 0.22, 0.08, { y: y - 1.2, z: side * (d / 2 - 0.23) });
        }
      }
      // The cut ends: deck edges and frames where the rest of the ship was.
      for (const side of [-1, 1]) {
        k.tint(P.rust).box(0.1, h - hull - 0.6, d - 1.4, { x: side * (w / 2 - 0.22), y: (h + hull) / 2 });
        for (const y of [hull + 0.2, hull + 3.1, hull + 6.1, h - 0.3]) {
          k.tint(P.enamel).box(0.16, 0.25, d - 0.5, { x: side * (w / 2 - 0.2), y });
        }
        for (const z of [-2.2, 0, 2.2]) k.tint(P.enamel).box(0.16, h - hull, 0.22, { x: side * (w / 2 - 0.2), y: (h + hull) / 2, z });
      }
      // Above the solid part, out of reach: funnel, mast and a vent.
      k.tint(P.enamel).box(9, 2.4, d - 2.5, { x: -5, y: h + 1.2 });
      k.tint(P.glass).box(9.1, 0.9, d - 3.5, { x: -5, y: h + 1.5 });
      k.tint(P.mustard).cyl(1.5, 1.7, 5.2, { x: 6, y: h + 2.6, rz: -0.08 }, 14);
      k.tint(P.tar).cyl(1.52, 1.52, 1.2, { x: 6.3, y: h + 5.4, rz: -0.08 }, 14);
      k.tint(P.tar).strut([-5, h + 2.4, 0], [-5, h + 9, 0], 0.16);
      k.tint(P.tar).box(0.14, 0.14, 4.4, { x: -5, y: h + 7.4 });
    });
  }

  // A slice of hull standing on its keel, frames showing at the cuts.
  if (section) {
    onBox(k, section, (w, h, d) => {
      k.tint(P.oxide).box(w, 4.4, d, { y: 2.2 });
      k.tint(P.enamel).box(w + 0.04, 0.35, d + 0.04, { y: 4.55 });
      k.tint(P.seafoam).box(w, h - 4.7, d, { y: (h + 4.7) / 2 });
      for (const side of [-1, 1]) {
        k.tint(P.tar).box(w - 1.2, h - 2.6, 0.1, { y: h / 2 + 0.8, z: side * (d / 2 + 0.02) });
        for (const x of [-w / 2 + 0.3, w / 2 - 0.3]) k.tint(P.rust).box(0.5, h - 1.6, 0.2, { x, y: h / 2 + 0.8, z: side * (d / 2 + 0.03) });
        for (const y of [3.0, 6.3, h - 0.25]) k.tint(P.rust).box(w, 0.4, 0.2, { y, z: side * (d / 2 + 0.03) });
        k.tint(P.rust).box(0.3, h - 3, 0.2, { y: h / 2 + 1.5, z: side * (d / 2 + 0.03) });
        // Draught marks up the corner.
        for (let y = 2.2; y < 4.2; y += 0.5) k.tint(P.enamel).box(0.06, 0.2, 0.5, { x: w / 2 + 0.02, y, z: side * (d / 2 - 0.8) });
      }
      // On deck, out of reach: hatch coaming, a derrick post and a cowl vent.
      k.tint(P.rust).box(w - 2.6, 0.9, d - 7, { y: h + 0.45 });
      k.tint(P.mustard).strut([0, h, d / 2 - 2], [0, h + 6.5, d / 2 - 2], 0.3, 8);
      k.tint(P.mustard).strut([0, h + 1.2, d / 2 - 2], [0, h + 5.2, -d / 2 + 3], 0.18, 6);
      k.tint(P.enamel).cyl(0.45, 0.45, 2.2, { x: 2.4, y: h + 1.1, z: -d / 2 + 1.6 }, 8);
      k.tint(P.enamel).cyl(0.75, 0.45, 0.9, { x: 2.4, y: h + 2.3, z: -d / 2 + 1.25, rx: -Math.PI / 2 }, 8);
    });
  }

  // A fuel tank in its cradle of girders.
  if (tank) {
    onBox(k, tank, (w, h, d) => {
      const r = Math.min(w, d) / 2 - 0.45;
      k.tint(P.enamel).cyl(r, r, h - 1.2, { y: (h - 1.2) / 2 }, 20);
      k.tint(P.mustard).cyl(r + 0.03, r + 0.03, 1.0, { y: h - 3.2 }, 20);
      k.tint(P.rust).cyl(r + 0.05, r + 0.05, 3.2, { y: 1.6 }, 20);
      k.tint(P.enamel).ball(r, { y: h - 1.2, sy: 0.3 }, 16);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) k.tint(P.oxide).box(0.6, h, 0.6, { x: sx * (w / 2 - 0.3), y: h / 2, z: sz * (d / 2 - 0.3) });
      }
      for (const y of [5.2, h - 0.25]) {
        for (const side of [-1, 1]) {
          k.tint(P.oxide).box(w, 0.45, 0.45, { y, z: side * (d / 2 - 0.25) });
          k.tint(P.oxide).box(0.45, 0.45, d, { y, x: side * (w / 2 - 0.25) });
        }
      }
      for (const side of [-1, 1]) {
        k.tint(P.oxide).beam([-w / 2 + 0.4, 5.3, side * (d / 2 - 0.2)], [w / 2 - 0.4, h - 0.4, side * (d / 2 - 0.2)], 0.22);
        k.tint(P.oxide).beam([side * (w / 2 - 0.2), 5.3, d / 2 - 0.4], [side * (w / 2 - 0.2), h - 0.4, -d / 2 + 0.4], 0.22);
        k.tint(P.oxide).beam([-w / 2 + 0.4, 5.1, side * (d / 2 - 0.2)], [w / 2 - 0.4, 1.4, side * (d / 2 - 0.2)], 0.22);
        k.tint(P.oxide).beam([side * (w / 2 - 0.2), 5.1, -d / 2 + 0.4], [side * (w / 2 - 0.2), 1.4, d / 2 - 0.4], 0.22);
      }
      k.tint(P.tar).cyl(0.35, 0.35, 1.6, { y: h + 0.6 }, 8);
      k.tint(P.mustard).torus(0.6, 0.07, { y: h + 1.5, rx: Math.PI / 2 }, 10, 4);
    });
  }

  // A dumb barge with its hatch boards stacked on deck.
  if (barge) {
    onBox(k, barge, (w, h, d) => {
      k.tint(P.tar).box(w, 2.6, d, { y: 1.3 });
      k.tint(P.oxide).box(w, 2.6, d, { y: 3.9 });
      k.tint(P.mustard).box(w + 0.1, 0.3, d + 0.1, { y: 5.25 });
      for (let i = 0; i < 4; i++) {
        const x = -w / 2 + 2.25 + i * 4.5;
        k.tint(i % 2 ? P.seafoam : P.enamel).box(4.3, h - 5.5, d - 0.5, { x, y: (h + 5.5) / 2 });
        k.tint(P.tar).box(0.2, h - 5.4, d - 0.4, { x: x - 1.2, y: (h + 5.5) / 2 });
        k.tint(P.tar).box(0.2, h - 5.4, d - 0.4, { x: x + 1.2, y: (h + 5.5) / 2 });
      }
      for (const side of [-1, 1]) {
        for (const x of [-5.5, 0, 5.5]) k.tint(P.tar).torus(0.55, 0.2, { x, y: 4.1, z: side * (d / 2 + 0.2) }, 10, 5);
      }
    });
  }

  // Loose things, all low enough to walk over. Rows of raked salt, an anchor and its chain.
  const onGround = (x: number, z: number, build: () => void, ry = 0): void => {
    k.push({ x, y: heightAt(x, z), z, ry });
    build();
    k.pop();
  };
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 7; i++) {
      const x = 9 + row * 5.5 + (i % 2) * 0.6;
      const z = -16 - i * 5.2 - row * 1.5;
      onGround(x, z, () => k.tint(0xffffff).cyl(0.12, 1.25, 0.95, { y: 0.4 }, 9));
    }
  }
  onGround(-8, -14, () => {
    k.tint(P.rust).box(0.22, 0.22, 2.6, { y: 0.14 });
    k.tint(P.rust).box(1.9, 0.2, 0.26, { y: 0.14, z: -1.25 });
    k.tint(P.rust).box(0.2, 0.2, 0.7, { x: -0.9, y: 0.14, z: -0.95, ry: 0.7 });
    k.tint(P.rust).box(0.2, 0.2, 0.7, { x: 0.9, y: 0.14, z: -0.95, ry: -0.7 });
    k.tint(P.rust).box(1.3, 0.18, 0.18, { y: 0.32, z: 1.15 });
    for (let i = 0; i < 12; i++) {
      k.tint(P.tar).box(0.34, 0.12, 0.2, { x: Math.sin(i * 0.5) * 0.7, y: 0.07, z: 1.6 + i * 0.36, ry: i % 2 ? 0.5 : -0.5 });
    }
  }, 0.5);
  onGround(-13, -27, () => {
    for (let i = 0; i < 5; i++) k.tint(i % 2 ? P.seafoam : P.enamel).box(3.2, 0.14, 0.5, { y: 0.1 + i * 0.13, z: (i % 3) * 0.2, ry: i * 0.06 });
  }, 0.8);
  return k;
};

export const createLookA = (ctx: LookContext): Look => {
  const { scene, config, sun } = ctx;
  const stage = new Stage(scene);
  scene.background = new Color(P.horizon);
  scene.fog = new Fog(P.horizon, 300, 1500);
  // Salt throws light back up, so undersides stay bright.
  stage.world.add(new HemisphereLight(0xcfe6f5, 0xefe2c4, 1.7));
  sun.color.setHex(P.sun);
  sun.intensity = 3.1;

  const terrain = config.scene.terrain;
  const map = groundTexture();
  map.anisotropy = ctx.renderer.capabilities.getMaxAnisotropy();
  const tone = new Color();
  const ground = solidMesh(
    terrainGeometry(terrain, 22, (x, z, height, level, out) => {
      const r = Math.hypot(x, z);
      const patch = fbm(x / 60, z / 60, 3, 11);
      out.setHex(mix(P.salt, P.saltDamp, smoothstep(0.45, 0.75, patch) * 0.6 + smoothstep(-1.5, -3.8, height) * 0.5));
      // The one hill is a drift of blown salt and sand.
      out.lerp(tone.setHex(P.dune), smoothstep(3, 14, height) * smoothstep(340, 300, r));
      // The rim of the basin is the old shore: banded rock.
      const band = noise(height / 7 + patch * 2, 0.5, 3);
      tone.setHex(mix(mix(P.cliff, P.cliffDark, smoothstep(0.35, 0.6, band)), P.cliffPale, smoothstep(0.7, 0.85, band)));
      out.lerp(tone, Math.max(smoothstep(352, 366, r), smoothstep(0.93, 0.8, level)));
      // Far up the rim it fades into the haze, so the wall doesn't crowd the flat.
      out.lerp(tone.setHex(P.horizon), smoothstep(30, 150, height) * 0.75);
    }),
    new MeshLambertMaterial({ map, vertexColors: true }),
  );
  ground.castShadow = false;
  stage.world.add(ground);

  stage.sky = skyDome(skyTexture());
  stage.world.add(stage.sky);
  stage.world.add(solidMesh(props(ctx).build(), new MeshLambertMaterial({ vertexColors: true })));

  const style = { paint: () => new MeshLambertMaterial({ vertexColors: true }) };
  return {
    sun: SUN,
    design(unit, index) {
      const layout = LAYOUTS[unit.loadout.chassis];
      const design = shipDesign(trawlerA(layout, unit.loadout, unit.team !== 'player'), style, layout);
      if (index === 0) stage.player = design;
      return design;
    },
    frame: (camera, mechs, cockpit) => stage.frame(camera, mechs, cockpit),
  };
};
