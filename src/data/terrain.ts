import type { TerrainSpec } from '../types';

const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** Grey box ground: small bumps, long swells, one steep hill and a rim too steep to climb. */
const greyBoxHeight = (x: number, z: number): number => {
  const r = Math.hypot(x, z);
  const bumps = 0.45 * Math.sin(x / 3.4 + 1) * Math.cos(z / 4.1);
  const swells = 4 * Math.sin(x / 31) * Math.cos(z / 37 + 0.6);
  const hill = 30 * Math.exp(-((x - 130) ** 2 + (z + 60) ** 2) / (2 * 18 ** 2));
  const rim = Math.max(0, r - 360) * 1.6;
  // Flat for the first few steps, so standing and starting can be judged on their own.
  return (bumps + swells) * smooth((r - 15) / 40) + hill + rim;
};

const build = (size: number, cells: number, height: (x: number, z: number) => number): TerrainSpec => {
  const n = cells + 1;
  const heights = new Float32Array(n * n);
  for (let col = 0; col < n; col++) {
    for (let row = 0; row < n; row++) {
      heights[col * n + row] = height((col / cells - 0.5) * size, (row / cells - 0.5) * size);
    }
  }
  return { size, cells, heights };
};

export const GREY_BOX_TERRAIN = build(800, 200, greyBoxHeight);

/** Where brine collects. One close to the pumphouse, two out where the fighting is, all in the open. */
export const POOL_SITES = [
  { x: -78, z: -22, radius: 15 },
  { x: 62, z: -122, radius: 17 },
  { x: -72, z: -178, radius: 18 },
] as const;
const POOL_DEPTH = 1.3;

/** The test ground with a hollow for each pool, deepest in the middle and level round the edge. */
const pumphouseHeight = (x: number, z: number): number => {
  let h = greyBoxHeight(x, z);
  for (const pool of POOL_SITES) {
    const r = Math.hypot(x - pool.x, z - pool.z) / pool.radius;
    if (r >= 2) continue;
    const bowl = greyBoxHeight(pool.x, pool.z) - POOL_DEPTH * (1 - Math.min(1.2, r) ** 2);
    h += (bowl - h) * (1 - smooth(r - 1));
  }
  return h;
};

export const PUMPHOUSE_TERRAIN = build(800, 200, pumphouseHeight);

/** Height on the same triangles Rapier collides with. Outside the terrain it uses the nearest edge. */
export const terrainHeight = (t: TerrainSpec, x: number, z: number): number => {
  const n = t.cells + 1;
  const u = Math.min(t.cells, Math.max(0, (x / t.size + 0.5) * t.cells));
  const v = Math.min(t.cells, Math.max(0, (z / t.size + 0.5) * t.cells));
  const col = Math.min(t.cells - 1, Math.floor(u));
  const row = Math.min(t.cells - 1, Math.floor(v));
  const fu = u - col;
  const fv = v - row;
  const h00 = t.heights[col * n + row] ?? 0;
  const h01 = t.heights[col * n + row + 1] ?? 0;
  const h10 = t.heights[(col + 1) * n + row] ?? 0;
  const h11 = t.heights[(col + 1) * n + row + 1] ?? 0;
  return fu + fv <= 1
    ? h00 + (h10 - h00) * fu + (h01 - h00) * fv
    : h11 + (h01 - h11) * (1 - fu) + (h10 - h11) * (1 - fv);
};
