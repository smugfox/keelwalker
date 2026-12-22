import type { CanvasTexture } from 'three';
import { canvasTexture, fbm, hash, mix, noise, paintPixels, smoothstep } from './stage';

/** Color, height and roughness for one tiling surface, made in code at load. */
export interface Maps {
  map: CanvasTexture;
  bumpMap: CanvasTexture;
  roughnessMap: CanvasTexture;
}

interface Sample {
  color: number;
  /** 0 to 1. */
  height: number;
  rough: number;
}

const grey = (v: number): number => {
  const b = Math.round(255 * Math.min(1, Math.max(0, v)));
  return (b << 16) | (b << 8) | b;
};

/** Three textures from one function, which is run once per pixel. */
const bake = (size: number, sample: (u: number, v: number, out: Sample) => void): Maps => {
  const heights = new Float32Array(size * size);
  const roughs = new Float32Array(size * size);
  const out: Sample = { color: 0, height: 0, rough: 0 };
  let i = 0;
  const map = canvasTexture(size, size, (g, w, h) =>
    paintPixels(g, w, h, (u, v) => {
      sample(u, v, out);
      heights[i] = out.height;
      roughs[i] = out.rough;
      i++;
      return out.color;
    }),
  );
  let j = 0;
  const bumpMap = canvasTexture(size, size, (g, w, h) => paintPixels(g, w, h, () => grey(heights[j++] ?? 0)), false);
  let k = 0;
  const roughnessMap = canvasTexture(size, size, (g, w, h) => paintPixels(g, w, h, () => grey(roughs[k++] ?? 1)), false);
  return { map, bumpMap, roughnessMap };
};

/** How a paint scheme breaks up the base coat. The colors multiply the paint under them. */
export interface Camo {
  mid: number;
  dark: number;
  /** Hard-edged splinters instead of soft blotches. */
  splinter: boolean;
  seed: number;
}

/** Distance to the nearest panel seam, in repeats. Some seams are missing, so panels vary in size. */
const seam = (u: number, v: number, cells: number, seed: number): number => {
  const x = u * cells;
  const y = v * cells;
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const fx = x - cx;
  const fy = y - cy;
  let d = 1;
  if (hash(cx % cells, cy % cells, seed) > 0.3) d = Math.min(d, fx);
  if (hash((cx + 1) % cells, cy % cells, seed) > 0.3) d = Math.min(d, 1 - fx);
  if (hash(cx % cells, cy % cells, seed + 7) > 0.3) d = Math.min(d, fy);
  if (hash(cx % cells, (cy + 1) % cells, seed + 7) > 0.3) d = Math.min(d, 1 - fy);
  return d / cells;
};

/**
 * Painted armor plate, 4 m to a repeat: camouflage, panel seams with fasteners, streaks of grime,
 * and chips where the paint has gone down to dark steel.
 */
export const armorMaps = (camo: Camo): Maps =>
  bake(512, (u, v, out) => {
    const s = camo.seed;
    let tone: number;
    if (camo.splinter) {
      const a = Math.floor(u * 3 + v * 2 + 0.35 * Math.sin(v * 2 * Math.PI));
      const b = Math.floor(v * 4 - u);
      tone = hash(((a % 5) + 5) % 5, ((b % 4) + 4) % 4, s);
    } else {
      tone = fbm(u * 3 + 0.3 * Math.sin(v * 4 * Math.PI), v * 3, 3, s, 3) * 1.25 - 0.12;
    }
    const edge = camo.splinter ? 0.004 : 0.02;
    let color = mix(0xffffff, camo.mid, smoothstep(0.5 - edge, 0.5 + edge, tone));
    color = mix(color, camo.dark, smoothstep(0.66 - edge, 0.66 + edge, tone));
    let rough = 0.66;
    let height = 0.6 + (fbm(u * 6, v * 6, 2, s + 3, 6) - 0.5) * 0.12;

    // Grime runs down the plate. Dust gathers in patches.
    const streak = fbm(u * 28, v * 2, 3, s + 11, 2);
    const dirt = fbm(u * 7, v * 7, 4, s + 17, 7);
    color = mix(color, 0x6a6258, smoothstep(0.55, 0.9, streak) * 0.22 * smoothstep(0.3, 0.7, dirt) + smoothstep(0.5, 0.8, dirt) * 0.35);
    rough += smoothstep(0.5, 0.8, dirt) * 0.2;

    const d = seam(u, v, 4, s);
    const line = smoothstep(0.0045, 0.0015, d);
    // Paint wears off along seams and in scuffed patches.
    const worn = smoothstep(0.03, 0.004, d) * 0.5 + smoothstep(0.55, 0.75, fbm(u * 5, v * 5, 3, s + 23, 5)) * 0.6;
    const chip = smoothstep(0.7, 0.74, fbm(u * 60, v * 60, 2, s + 29, 60) * 0.62 + worn * 0.42);
    color = mix(color, 0x57504a, chip * 0.9);
    rough -= chip * 0.34;
    height -= chip * 0.12;
    color = mix(color, 0x25221f, line * 0.85);
    height -= line * 0.55;

    // Fasteners along the seams.
    const along = Math.min(Math.abs(((u * 32) % 1) - 0.5), Math.abs(((v * 32) % 1) - 0.5)) / 32;
    const bolt = smoothstep(0.0045, 0.0025, Math.hypot(d - 0.014, along));
    color = mix(color, 0x3a3632, bolt * 0.7);
    height += bolt * 0.3;

    out.color = color;
    out.height = height;
    out.rough = Math.min(1, Math.max(0.2, rough));
  });

/** Dry stony ground, about 24 m to a repeat. Pale so that the terrain's own colors show through. */
export const groundMaps = (): Maps =>
  bake(512, (u, v, out) => {
    const soil = fbm(u * 6, v * 6, 5, 41, 6);
    const grit = fbm(u * 64, v * 64, 2, 43, 64);
    let color = mix(0xb7a892, 0xe3d8c4, soil);
    color = mix(color, 0x8e8272, smoothstep(0.55, 0.8, grit) * 0.5);
    let height = soil * 0.5 + grit * 0.15;
    // Stones sit proud of the dirt, lit on one side by the bump.
    const stones = fbm(u * 22 + 3.7, v * 22, 3, 47, 22);
    const stone = smoothstep(0.6, 0.66, stones);
    color = mix(color, mix(0x9c968c, 0xcfc8bc, noise(u * 90, v * 90, 53, 90)), stone * 0.85);
    height += stone * (0.25 + (stones - 0.6) * 1.2);
    // Dry cracks in the hollows.
    const crack = smoothstep(0.035, 0.0, Math.abs(fbm(u * 12, v * 12, 3, 59, 12) - 0.5)) * smoothstep(0.5, 0.35, soil);
    color = mix(color, 0x6e6457, crack * 0.6);
    height -= crack * 0.2;
    out.color = color;
    out.height = Math.min(1, Math.max(0, height));
    out.rough = 0.96 - stone * 0.16;
  });

/** Cast concrete with shutter lines and stains, and painted ribbed sheet steel. Both 4 m to a repeat. */
export const concreteMaps = (): Maps =>
  bake(256, (u, v, out) => {
    const cloud = fbm(u * 5, v * 5, 4, 61, 5);
    let color = mix(0xb9b5ab, 0xe6e2d8, cloud);
    const lift = Math.min((v * 4) % 1, 1 - ((v * 4) % 1)) / 4;
    const board = smoothstep(0.004, 0.0015, lift);
    const stain = smoothstep(0.5, 0.9, fbm(u * 20, v * 2, 3, 67, 2));
    color = mix(color, 0x77716a, stain * 0.5 + board * 0.5);
    const pit = smoothstep(0.7, 0.76, fbm(u * 50, v * 50, 2, 71, 50));
    color = mix(color, 0x6b665f, pit * 0.6);
    out.color = color;
    out.height = 0.6 + (cloud - 0.5) * 0.2 - board * 0.4 - pit * 0.3;
    out.rough = 0.92;
  });

export const sheetMaps = (): Maps =>
  bake(256, (u, v, out) => {
    const rib = 0.5 + 0.5 * Math.sin(u * 2 * Math.PI * 16);
    const rust = smoothstep(0.55, 0.8, fbm(u * 6, v * 6, 4, 73, 6) + smoothstep(0.5, 0.9, fbm(u * 30, v * 3, 2, 79, 3)) * 0.25);
    let color = mix(0xc4c0b8, 0xf0ede6, fbm(u * 9, v * 9, 3, 83, 9));
    color = mix(color, 0x7d5a44, rust * 0.5);
    out.color = mix(color, 0x8f8a84, (1 - rib) * 0.25);
    out.height = rib * 0.8 - rust * 0.1;
    out.rough = 0.6 + rust * 0.35;
  });
