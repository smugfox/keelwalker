import {
  BackSide, Color, DataTexture, Fog, HemisphereLight, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshToonMaterial,
  NearestFilter,
  RedFormat,
} from 'three';
import { LAYOUTS } from '../../data/layout';
import { terrainHeight } from '../../data/terrain';
import { shipDesign } from '../mechs/ship';
import { trawlerC } from '../mechs/trawlerC';
import { Kit, type P2, outlineOf } from './kit';
import {
  type Look, type LookContext, Stage, canvasTexture, fbm, mix, noise, onBox, paintPixels, skyDome, skyU,
  smoothstep, solidMesh, terrainGeometry,
} from './stage';

/**
 * Direction C, "Storm ink". A black front fills the sky while low sun still rakes the salt from
 * behind. Drawn like a print: a few flat tones per surface, and an ink line round every shape.
 * The landmarks are the bones of wrecks.
 */
export const PALETTE_C = {
  storm: 0x2f2c3b,
  stormMid: 0x4b4759,
  stormPale: 0x7c7482,
  gap: 0xf3e2b8,
  horizon: 0x8f8189,
  fog: 0x70677a,
  salt: 0xf1ebdd,
  streak: 0xcfc5b0,
  saltShade: 0xb5aebe,
  ochre: 0xc9973f,
  rock: 0xd9cdb4,
  rockDark: 0xb29f86,
  tar: 0x46342a,
  timber: 0x7a5c42,
  redLead: 0x8f4a3a,
  bone: 0xede3cc,
  verdigris: 0x6fa897,
  iron: 0x2e2a27,
  ink: 0x1c1820,
  sun: 0xfff0d0,
} as const;
const P = PALETTE_C;

/** Low, from behind the start and to the left. */
/** How much brighter than a painted surface the salt is under this low sun. */
const GLARE = 1.9;
const SUN = { x: -105, y: 60, z: 80 };
const INK = 0.07;

const skyTexture = () =>
  canvasTexture(1024, 512, (g, w, h) => {
    const sunU = skyU(SUN.x, SUN.z);
    const sunV = 0.5 - Math.atan2(SUN.y, Math.hypot(SUN.x, SUN.z)) / Math.PI;
    paintPixels(g, w, h, (u, v) => {
      if (v > 0.5) return P.fog;
      const up = 1 - v * 2;
      let away = Math.abs(u - sunU);
      away = Math.min(away, 1 - away) * 2;
      // Heaped cloud in three flat tones, like a print, darkest ahead of you.
      const heap = fbm(u * 5 + fbm(u * 3, v * 6, 2, 9, 3) * 1.2, v * 8, 5, 2, 5) + smoothstep(0.2, 1, away) * 0.07;
      let color = mix(P.stormPale, P.stormMid, smoothstep(0.43, 0.45, heap));
      color = mix(color, P.storm, smoothstep(0.52, 0.54, heap));
      color = mix(color, 0x211f2b, smoothstep(0.62, 0.64, heap));
      // Where the sun gets through, behind you.
      const tear = Math.hypot(away * 1.4, (v - sunV) * 3.2) + (heap - 0.5) * 0.9;
      color = mix(color, P.gap, smoothstep(0.4, 0.36, tear));
      color = mix(color, 0xfffbe8, smoothstep(0.2, 0.16, tear));
      // A pale band of far weather under the front, and rain hanging from it ahead.
      const band = smoothstep(0.11, 0.0, up);
      color = mix(color, P.horizon, band * 0.9);
      const rain = smoothstep(0.45, 0.8, fbm(u * 24 + up * 3, 0.5, 2, 5, 24)) * smoothstep(0.5, 0.9, away) * smoothstep(0.3, 0.05, up);
      return mix(color, P.storm, rain * 0.4);
    });
  });

/** Three flat steps of light. */
const toonSteps = (): DataTexture => {
  const steps = new DataTexture(new Uint8Array([95, 170, 255, 255]), 4, 1, RedFormat);
  steps.minFilter = steps.magFilter = NearestFilter;
  steps.needsUpdate = true;
  return steps;
};

/** The outline of a hull turned over, seen end on: straight sides, round shoulders, flat top. */
const turtle = (half: number, h: number): P2[] => {
  const pts: P2[] = [[half, 0]];
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * (Math.PI / 2);
    pts.push([half - 1.5 + Math.cos(a) * 1.5, h - 1.5 + Math.sin(a) * 1.5]);
  }
  for (let i = 6; i >= 0; i--) {
    const a = (i / 6) * (Math.PI / 2);
    pts.push([-(half - 1.5 + Math.cos(a) * 1.5), h - 1.5 + Math.sin(a) * 1.5]);
  }
  pts.push([-half, 0]);
  return pts;
};

const props = (ctx: LookContext): Kit => {
  const k = new Kit();
  k.vary = 0.04;
  k.crease = 30;
  const [capsized, ribs, boiler, plates] = ctx.config.scene.boxes;
  const heightAt = (x: number, z: number): number => terrainHeight(ctx.config.scene.terrain, x, z);

  // A coaster lying keel-up, its bottom plating gone at one end.
  if (capsized) {
    onBox(k, capsized, (w, h, d) => {
      k.tint(P.redLead).prism(turtle(d / 2, h), w, { ry: Math.PI / 2 });
      // Plate seams along the old bottom.
      for (let x = -w / 2 + 2.5; x < w / 2; x += 3.1) k.tint(P.iron).box(0.12, h - 5.2, d + 0.04, { x, y: (h + 5.2) / 2 - 0.9 });
      for (const y of [7.2, 9.2]) k.tint(P.iron).box(w + 0.04, 0.1, d + 0.04, { y });
      k.tint(P.tar).box(w + 0.06, 5.2, d + 0.06, { y: 2.6 });
      k.tint(P.bone).box(w + 0.1, 0.4, d + 0.1, { y: 5.4 });
      // Bilge keels and the flat keel on top.
      k.tint(P.iron).box(w - 3, 0.5, 0.9, { y: h + 0.2 });
      for (const side of [-1, 1]) k.tint(P.iron).box(w - 8, 0.2, 1.0, { y: h - 0.75, z: side * (d / 2 - 0.5), rx: side * 0.8 });
      // Ribs standing bare above the stern, and the screw.
      for (let i = 0; i < 5; i++) {
        const x = w / 2 - 1 - i * 1.7;
        for (const side of [-1, 1]) {
          k.tint(P.bone).beam([x, h - 0.6, side * (d / 2 - 0.8)], [x, h + 2.6 - i * 0.25, side * 0.5], 0.3, 0.3);
        }
      }
      k.tint(P.ochre).cyl(0.5, 0.35, 1.6, { x: -w / 2 + 2.2, y: h + 1.6, rz: Math.PI / 2 }, 8);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * 2 * Math.PI + 0.3;
        k.tint(P.ochre).box(0.14, 2.3, 1.1, { x: -w / 2 + 1.7, y: h + 1.6 + Math.cos(a) * 1.15, z: Math.sin(a) * 1.15, rx: a, ry: 0.35 });
      }
      k.tint(P.iron).box(0.25, 3.4, 2.4, { x: -w / 2 + 0.5, y: h + 1.8 });
    });
  }

  // A hull's skeleton standing on its keel, a little planking left low down.
  if (ribs) {
    onBox(k, ribs, (w, h, d) => {
      k.tint(P.iron).box(w - 1.1, h - 0.6, d - 1.1, { y: (h - 0.6) / 2 });
      k.tint(P.timber).box(w - 1.0, 0.5, d - 1.0, { y: h - 0.25 });
      for (let z = -d / 2 + 0.3; z <= d / 2 - 0.2; z += 1.74) {
        for (const side of [-1, 1]) {
          k.tint(P.bone).box(0.55, h, 0.5, { x: side * (w / 2 - 0.28), y: h / 2, z });
          k.tint(P.bone).beam([side * (w / 2 - 0.28), h - 0.1, z], [side * (w / 2 - 1.6), h + 2.6, z], 0.5, 0.45);
        }
      }
      for (const side of [-1, 1]) {
        for (const [y, tall, color] of [[2.4, 1.5, P.tar], [4.1, 1.3, P.timber], [h - 0.35, 0.7, P.tar]] as const) {
          k.tint(color).box(0.3, tall, d, { x: side * (w / 2 - 0.42), y });
        }
        k.tint(P.tar).box(w, h - 0.4, 0.5, { y: (h - 0.4) / 2, z: side * (d / 2 - 0.25) });
        k.tint(P.bone).box(0.6, h + 2.5, 0.6, { y: (h + 2.5) / 2, z: side * (d / 2 - 0.3) });
      }
    });
  }

  // A scotch boiler in a crib of timber.
  if (boiler) {
    onBox(k, boiler, (w, h, d) => {
      const r = Math.min(h, d) / 2 - 0.7;
      k.tint(P.redLead).cyl(r, r, w - 1.2, { y: h / 2, rz: Math.PI / 2 }, 20);
      for (const x of [-2.6, 0, 2.6]) k.tint(P.iron).cyl(r + 0.08, r + 0.08, 0.35, { x, y: h / 2, rz: Math.PI / 2 }, 20);
      for (const side of [-1, 1]) {
        for (const z of [-2, 0, 2]) k.tint(P.iron).cyl(0.8, 0.8, 0.2, { x: side * (w / 2 - 0.55), y: h / 2 - 1.6, z, rz: Math.PI / 2 }, 10);
      }
      // Log-cabin crib: baulks crossing at the corners, all the way up.
      for (let i = 0; i * 0.75 < h; i++) {
        const y = i * 0.75 + 0.375;
        const tall = Math.min(0.72, h - i * 0.75);
        for (const side of [-1, 1]) {
          if (i % 2) k.tint(P.timber).box(w, tall, 0.7, { y, z: side * (d / 2 - 0.35) });
          else k.tint(P.tar).box(0.7, tall, d, { y, x: side * (w / 2 - 0.35) });
        }
      }
      k.tint(P.iron).cyl(0.7, 0.8, 2.6, { y: h + 1.0, x: 1.5 }, 10);
    });
  }

  // Hull plates stacked on dunnage.
  if (plates) {
    onBox(k, plates, (w, h, d) => {
      let y = 0;
      for (let i = 0; y < h - 0.01; i++) {
        const tall = Math.min(h - y, i % 4 === 3 ? 0.35 : 0.55 + k.random() * 0.5);
        if (i % 4 === 3) {
          for (let x = -w / 2 + 1; x < w / 2; x += 3.2) k.tint(P.timber).box(0.5, tall, d, { x, y: y + tall / 2 });
          k.tint(P.iron).box(w - 0.6, tall, d - 0.6, { y: y + tall / 2 });
        } else {
          const color = [P.redLead, P.tar, P.bone, P.verdigris][Math.floor(k.random() * 4)] ?? P.tar;
          k.tint(color).box(w - k.random() * 0.3, tall, d - k.random() * 0.3, { y: y + tall / 2, ry: (k.random() - 0.5) * 0.012 });
        }
        y += tall;
      }
    });
  }

  // Rib ends and a chain, low enough to walk over.
  for (let i = 0; i < 9; i++) {
    const x = -15 + i * 1.5;
    const z = -24 - Math.sin(i * 0.7) * 1.2;
    k.tint(P.bone).beam([x, heightAt(x, z) - 0.2, z], [x + 0.25, heightAt(x, z) + 0.75, z - 0.5], 0.28, 0.3);
  }
  for (let i = 0; i < 14; i++) {
    const x = 6 + i * 0.5;
    const z = -9 - Math.sin(i * 0.5) * 0.8;
    k.tint(P.iron).box(0.46, 0.16, 0.26, { x, y: heightAt(x, z) + 0.08, z, ry: i % 2 ? 0.6 : -0.5 });
  }
  return k;
};

export const createLookC = (ctx: LookContext): Look => {
  const { scene, config, sun } = ctx;
  const stage = new Stage(scene);
  scene.background = new Color(P.fog);
  scene.fog = new Fog(P.fog, 240, 1400);
  // Cool from the cloud above, warm off the salt below.
  stage.world.add(new HemisphereLight(0x8480a0, 0xcfc6b4, 1.5));
  sun.color.setHex(P.sun);
  sun.intensity = 3.0;

  const steps = toonSteps();
  const map = canvasTexture(512, 512, (g, w, h) =>
    paintPixels(g, w, h, (u, v) => {
      // Salt combed by the wind: long streaks one way, a little grain.
      const streak = fbm(u * 3, v * 30, 4, 4, 3);
      const grain = fbm(u * 50, v * 50, 2, 8, 50);
      let color = mix(0xfaf7ee, 0xe6dfd0, smoothstep(0.4, 0.7, streak));
      color = mix(color, P.streak, smoothstep(0.66, 0.8, streak));
      return mix(color, 0xffffff, smoothstep(0.6, 0.9, grain) * 0.5);
    }),
  );
  map.anisotropy = ctx.renderer.capabilities.getMaxAnisotropy();
  const tone = new Color();
  const ground = solidMesh(
    terrainGeometry(config.scene.terrain, 30, (x, z, height, level, out) => {
      const r = Math.hypot(x, z);
      const patch = fbm(x / 70, z / 70, 3, 31);
      out.setHex(mix(P.salt, P.saltShade, smoothstep(-1, -3.8, height) * 0.55 + smoothstep(0.5, 0.8, patch) * 0.3));
      out.lerp(tone.setHex(P.ochre), smoothstep(4, 16, height) * smoothstep(340, 300, r) * 0.3);
      const band = noise(height / 8 + patch, 0.5, 3);
      tone.setHex(mix(P.rock, P.rockDark, smoothstep(0.4, 0.5, band)));
      const cliff = Math.max(smoothstep(352, 366, r), smoothstep(0.93, 0.8, level));
      out.lerp(tone, cliff);
      out.lerp(tone.setHex(P.fog), smoothstep(40, 200, height) * 0.5);
      // The sun is low, so flat ground catches little of it. Salt throws back more than paint does.
      out.multiplyScalar(GLARE - (GLARE - 1.15) * cliff);
    }),
    new MeshLambertMaterial({ map, vertexColors: true }),
  );
  ground.castShadow = false;
  stage.world.add(ground);

  stage.sky = skyDome(skyTexture());
  stage.world.add(stage.sky);

  const wrecks = props(ctx).build();
  stage.world.add(
    solidMesh(wrecks, new MeshToonMaterial({ gradientMap: steps, vertexColors: true })),
    new Mesh(outlineOf(wrecks, INK * 1.6), new MeshBasicMaterial({ color: P.ink, side: BackSide })),
  );

  const style = { paint: () => new MeshToonMaterial({ gradientMap: steps, vertexColors: true }), ink: P.ink };
  return {
    sun: SUN,
    design(unit, index) {
      const layout = LAYOUTS[unit.loadout.chassis];
      return stage.adopt(index, shipDesign(trawlerC(layout, unit.loadout, unit.team !== 'player', INK), style, layout));
    },
    frame: (camera, mechs, cockpit) => stage.frame(camera, mechs, cockpit),
  };
};
