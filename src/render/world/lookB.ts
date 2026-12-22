import {
  Color, Fog, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PMREMGenerator, PlaneGeometry, Scene,
} from 'three';
import { LAYOUTS } from '../../data/layout';
import { terrainHeight } from '../../data/terrain';
import { shipDesign } from '../mechs/ship';
import { trawlerB } from '../mechs/trawlerB';
import { Kit } from './kit';
import {
  type Look, type LookContext, Stage, canvasTexture, fbm, mix, noise, onBox, paintPixels, skyDome, skyU,
  smoothstep, solidMesh, terrainGeometry,
} from './stage';

/**
 * Direction B, "Brine lamp". The hour before an overcast sunrise, after rain. The flats are wet and
 * throw the bright strip of sky under the cloud back at you. Brine stands in every hollow. Coral
 * stacks for landmarks. Smooth, wet shading with a rivet texture on the machines.
 */
export const PALETTE_B = {
  cloud: 0x6a6678,
  cloudLight: 0x938c9c,
  zenith: 0x4c4b5e,
  horizon: 0xb9a9ae,
  band: 0xf6d4ae,
  glow: 0xffeccc,
  fog: 0xbdabaa,
  mud: 0x6b6470,
  crust: 0xcbc2c2,
  puddle: 0x4a4656,
  brine: 0xa9a2aa,
  rock: 0x4f3f4c,
  coralDeep: 0x5e4556,
  coral: 0xae8f8b,
  coralPale: 0xd6cabc,
  sun: 0xffc49a,
  lamp: 0xffe6b0,
} as const;
const P = PALETTE_B;
const WHITE = new Color(0xe9e0d8);

/** Low and ahead of the start, a little to the left. */
const SUN = { x: -52, y: 34, z: -135 };
/** Brine stands up to this height, so it fills the hollows of the terrain. */
const BRINE_LEVEL = -2.3;

const groundShade = (u: number, v: number): [number, number] => {
  const warp = fbm(u * 5, v * 5, 3, 2, 5);
  const ripples = 0.5 + 0.5 * Math.sin((v * 34 + warp * 3) * 2 * Math.PI);
  const puddle = smoothstep(0.54, 0.42, fbm(u * 4, v * 4, 4, 7, 4));
  const crust = smoothstep(0.5, 0.85, ripples) * (1 - puddle) * smoothstep(0.38, 0.62, fbm(u * 9, v * 9, 3, 9, 9));
  const color = mix(mix(mix(P.mud, 0x58525e, ripples * 0.5), P.crust, crust * 0.85), P.puddle, puddle * 0.85);
  const rough = Math.round(255 * Math.min(1, Math.max(0.06, 0.72 - puddle * 0.64 - ripples * 0.12 + crust * 0.2)));
  return [color, (rough << 16) | (rough << 8) | rough];
};

const skyTexture = () =>
  canvasTexture(1024, 512, (g, w, h) => {
    const sunU = skyU(SUN.x, SUN.z);
    paintPixels(g, w, h, (u, v) => {
      if (v > 0.5) return P.fog;
      const up = 1 - v * 2;
      let away = Math.abs(u - sunU);
      away = Math.min(away, 1 - away) * 2;
      let color = mix(P.horizon, P.cloud, smoothstep(0.02, 0.3, up));
      color = mix(color, P.zenith, smoothstep(0.3, 1, up));
      // Long flat rolls of cloud, lit from below on the sun's side.
      const rolls = fbm(u * 8, v * 34, 4, 5, 8);
      color = mix(color, P.cloudLight, smoothstep(0.48, 0.72, rolls) * (0.3 + 0.5 * smoothstep(0.6, 0, away)));
      color = mix(color, 0x3f3e50, smoothstep(0.5, 0.28, rolls) * 0.45 * smoothstep(0.08, 0.3, up));
      // The clear strip under the deck.
      const lift = 0.05 + 0.05 * noise(u * 14, 0.5, 4, 14);
      const strip = smoothstep(lift + 0.09, lift * 0.4, up) * (0.3 + 0.7 * smoothstep(0.7, 0, away));
      color = mix(color, P.band, strip * 0.92);
      color = mix(color, P.glow, smoothstep(0.16, 0, away) * smoothstep(0.1, 0.01, up));
      return color;
    });
  });

/**
 * A stand of tufa and organ-pipe coral filling a box: pillars shoulder to shoulder round the edge,
 * taller spires inside. Everything above the box is out of reach.
 */
const coralStack = (k: Kit, w: number, h: number, d: number): void => {
  const nx = Math.max(2, Math.round(w / 2.3));
  const nz = Math.max(2, Math.round(d / 2.3));
  const stepX = w / nx;
  const stepZ = d / nz;
  // A dark core, so there is never a view through.
  k.tint(P.coralDeep).box(w - 1.6, h, d - 1.6, { y: h / 2 });
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const edge = i === 0 || j === 0 || i === nx - 1 || j === nz - 1;
      const girth = 0.56 + k.random() * 0.14;
      const rx = stepX * girth;
      const rz = stepZ * girth;
      const x = -w / 2 + stepX * (i + 0.5) + (edge ? 0 : (k.random() - 0.5) * 0.6);
      const z = -d / 2 + stepZ * (j + 0.5) + (edge ? 0 : (k.random() - 0.5) * 0.6);
      const tall = h + (edge ? k.random() * k.random() * 4.5 : 1.5 + k.random() * 5.5);
      const turn = k.random() * 3;
      k.tint(mix(P.coral, P.coralPale, k.random() * 0.7));
      k.cyl(0.7, 1, tall, { x, y: tall / 2, z, ry: turn, sx: rx, sz: rz }, 7);
      k.ball(0.72, { x, y: tall, z, ry: turn, sx: rx, sy: 0.9 * Math.min(rx, rz), sz: rz }, 7);
    }
  }
};

const props = (ctx: LookContext): { solid: Kit; glow: Kit } => {
  const k = new Kit();
  const glow = new Kit();
  k.crease = 35;
  k.vary = 0.07;
  const heightAt = (x: number, z: number): number => terrainHeight(ctx.config.scene.terrain, x, z);
  ctx.config.scene.boxes.forEach((box, index) => {
    onBox(k, box, (w, h, d) => coralStack(k, w, h, d));
    // A marker light on two of the stacks, where no one can walk into it.
    if (index % 2 === 0) {
      onBox(k, box, (w, h) => {
        k.tint(0x2a282c).strut([w / 2 - 2.4, h, 0], [w / 2 - 2.6, h + 6.5, 0.2], 0.12, 6);
        k.tint(0x2a282c).box(0.9, 0.12, 0.9, { x: w / 2 - 2.6, y: h + 6.2, z: 0.2 });
      });
      onBox(glow, box, (w, h) => glow.tint(P.lamp).cyl(0.26, 0.3, 0.55, { x: w / 2 - 2.6, y: h + 6.6, z: 0.2 }, 8));
    }
  });
  // Brain coral and old rope, low enough to walk over.
  for (let i = 0; i < 26; i++) {
    const a = k.random() * 2 * Math.PI;
    const r = 7 + k.random() * 60;
    const x = Math.cos(a) * r;
    const z = -18 + Math.sin(a) * r;
    const y = heightAt(x, z);
    if (y < BRINE_LEVEL + 0.2) continue;
    const size = 0.35 + k.random() * 0.4;
    k.tint(mix(P.coral, P.coralPale, k.random())).ball(size, { x, y: y + size * 0.25, z, sy: 0.6 }, 7);
  }
  for (const [x, z] of [[-6, -10], [11, -27]] as const) {
    const y = heightAt(x, z);
    for (let i = 0; i < 3; i++) k.tint(0xa8926a).torus(0.7 - i * 0.08, 0.1, { x, y: y + 0.1 + i * 0.15, z, rx: Math.PI / 2 }, 12, 5);
  }
  // Dark and wet at the foot, bleached at the top, with pale lines where the water once stood.
  k.wash((position, _, color) => {
    const ground = heightAt(position.x, position.z);
    const up = position.y - Math.max(ground, BRINE_LEVEL);
    color.multiplyScalar(0.38 + 0.62 * smoothstep(-0.5, 9, up));
    const line = noise(position.y * 0.9, 0.5, 9);
    color.lerp(WHITE, smoothstep(0.7, 0.8, line) * 0.28);
  });
  return { solid: k, glow };
};

export const createLookB = (ctx: LookContext): Look => {
  const { scene, config, sun, renderer } = ctx;
  const stage = new Stage(scene);
  scene.background = new Color(P.fog);
  // Mist, thin enough that a mech at 300 m still stands out against the bright strip of sky.
  scene.fog = new Fog(P.fog, 140, 1100);
  stage.world.add(new HemisphereLight(0xa9a6c0, 0x4a4450, 1.1));
  sun.color.setHex(P.sun);
  sun.intensity = 2.2;

  stage.sky = skyDome(skyTexture());
  // The same sky lights and is mirrored in everything wet.
  const backdrop = new Scene();
  backdrop.add(stage.sky);
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(backdrop, 0, 1, 2000).texture;
  scene.environmentIntensity = 0.85;
  pmrem.dispose();
  stage.world.add(stage.sky);

  const terrain = config.scene.terrain;
  const map = canvasTexture(512, 512, (g, w, h) => paintPixels(g, w, h, (u, v) => groundShade(u, v)[0]));
  const roughnessMap = canvasTexture(512, 512, (g, w, h) => paintPixels(g, w, h, (u, v) => groundShade(u, v)[1]), false);
  map.anisotropy = roughnessMap.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const tone = new Color();
  const ground = solidMesh(
    terrainGeometry(terrain, 26, (x, z, height, level, out) => {
      const r = Math.hypot(x, z);
      const patch = fbm(x / 50, z / 50, 3, 21);
      // Darker and wetter toward the brine, paler and crusted on the rises.
      out.setScalar(0.78 + 0.5 * smoothstep(-3, 4, height) + (patch - 0.5) * 0.25);
      out.lerp(tone.setHex(P.coral), smoothstep(5, 16, height) * smoothstep(340, 300, r) * 0.7);
      // The rim is old reef, with pale lines where the water stood.
      const lines = noise(height / 5, 0.5, 6);
      tone.setHex(mix(P.rock, P.crust, smoothstep(0.62, 0.74, lines) * 0.6));
      out.lerp(tone, Math.max(smoothstep(352, 366, r), smoothstep(0.93, 0.8, level)));
      out.lerp(tone.setHex(P.fog), smoothstep(30, 160, height) * 0.7);
    }),
    new MeshStandardMaterial({ map, roughnessMap, roughness: 1, metalness: 0, vertexColors: true }),
  );
  ground.castShadow = false;
  stage.world.add(ground);

  const brine = new Mesh(
    new PlaneGeometry(terrain.size, terrain.size),
    new MeshStandardMaterial({ color: P.brine, roughness: 0.05, metalness: 0.92 }),
  );
  brine.rotation.x = -Math.PI / 2;
  brine.position.y = BRINE_LEVEL;
  brine.receiveShadow = true;
  stage.world.add(brine);

  const pores = canvasTexture(256, 256, (g, w, h) =>
    paintPixels(g, w, h, (u, v) => {
      const hole = smoothstep(0.6, 0.75, fbm(u * 40, v * 40, 2, 3, 40));
      return mix(mix(0xddd6d4, 0xffffff, fbm(u * 6, v * 6, 3, 4, 6)), 0x9a8a90, hole * 0.6);
    }),
  );
  const { solid, glow } = props(ctx);
  stage.world.add(
    solidMesh(solid.build(0.22), new MeshStandardMaterial({ map: pores, roughness: 0.9, metalness: 0, vertexColors: true })),
    new Mesh(glow.build(), new MeshBasicMaterial({ vertexColors: true })),
  );

  // Plates, seams and rivets, 2 m to a repeat.
  const plates = canvasTexture(256, 256, (g, w, h) =>
    paintPixels(g, w, h, (u, v) => {
      const streak = fbm(u * 10, v * 2, 3, 8, 2);
      let color = mix(0xd9d6d2, 0xffffff, streak);
      const su = Math.abs(((u * 2) % 1) - 0.5);
      const sv = Math.abs(((v * 2) % 1) - 0.5);
      const seam = Math.min(su, sv);
      color = mix(color, 0x8d8a88, smoothstep(0.012, 0.004, seam));
      const along = seam === su ? v : u;
      const dot = Math.hypot(seam - 0.035, (((along * 16) % 1) - 0.5) / 16);
      return mix(color, 0x6f6c6a, smoothstep(0.014, 0.008, dot));
    }),
  );
  plates.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const style = {
    paint: () => new MeshStandardMaterial({ map: plates, roughness: 0.42, metalness: 0.15, vertexColors: true }),
  };
  return {
    sun: SUN,
    design(unit, index) {
      const layout = LAYOUTS[unit.loadout.chassis];
      const design = shipDesign(trawlerB(layout, unit.loadout, unit.team !== 'player'), style, layout);
      if (index === 0) stage.player = design;
      return design;
    },
    frame: (camera, mechs, cockpit) => stage.frame(camera, mechs, cockpit),
  };
};
