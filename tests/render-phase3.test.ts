import { Box3, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { DRONES } from '../src/data/drones';
import { PUMPHOUSE, PUMPHOUSE_SCENE } from '../src/data/mission';
import { droneShapes } from '../src/render/world/droneShapes';
import { clearOfSite, pumphouseShape } from '../src/render/world/site';

const { half } = PUMPHOUSE.objective.box;
const WIDE = half.x * 2;
const TALL = half.y * 2;
const DEEP = half.z * 2;

const pumphouse = () => {
  const ks = pumphouseShape(WIDE, TALL, DEEP);
  return [ks.concrete, ks.sheet, ks.plain, ks.glow].map((kit) => new Mesh(kit.build(), new MeshBasicMaterial()));
};

describe('pumphouse', () => {
  it('fills the box that shots hit, no more and no less', () => {
    const bounds = new Box3();
    for (const mesh of pumphouse()) bounds.union(new Box3().setFromObject(mesh));
    expect(bounds.min.x).toBeCloseTo(-half.x, 1);
    expect(bounds.max.x).toBeCloseTo(half.x, 1);
    expect(bounds.min.z).toBeCloseTo(-half.z, 1);
    expect(bounds.max.z).toBeCloseTo(half.z, 1);
    expect(bounds.min.y).toBeCloseTo(0, 1);
    expect(bounds.max.y).toBeCloseTo(TALL, 1);
  });

  it('has something close behind nearly every face of the box', () => {
    const meshes = pumphouse();
    const ray = new Raycaster();
    let shots = 0;
    let deep = 0;
    // Straight in at each side, from a meter and a half above the ground to two below the top.
    for (let y = 3; y <= TALL - 2; y += 0.7) {
      for (let along = -0.97; along <= 0.97; along += 0.06) {
        for (const [from, toward, span] of [
          [new Vector3(along * half.x, y, -half.z - 1), new Vector3(0, 0, 1), 1],
          [new Vector3(along * half.x, y, half.z + 1), new Vector3(0, 0, -1), 1],
          [new Vector3(-half.x - 1, y, along * half.z), new Vector3(1, 0, 0), 1],
          [new Vector3(half.x + 1, y, along * half.z), new Vector3(-1, 0, 0), 1],
        ] as const) {
          ray.set(from, toward);
          const hit = ray.intersectObjects(meshes)[0];
          shots += span;
          if (!hit || hit.distance - 1 > 2) deep++;
        }
      }
    }
    expect(deep / shots).toBeLessThan(0.08);
  });
});

describe('drone shapes', () => {
  const shapes = droneShapes();
  const triangles = (list: readonly { getAttribute(name: string): { count: number } }[]): number =>
    list.reduce((sum, g) => sum + g.getAttribute('position').count / 3, 0);

  it('stays within 1,500 triangles and 4 draw calls a drone', () => {
    const { skimmer, crawler } = shapes;
    for (const living of [[skimmer.hull, skimmer.gun, skimmer.glow], [crawler.hull, crawler.turret, crawler.barrel, crawler.glow]]) {
      expect(living.length).toBeLessThanOrEqual(4);
      expect(triangles(living)).toBeLessThanOrEqual(1500);
    }
    expect(triangles([skimmer.wreck])).toBeLessThanOrEqual(1500);
    expect(triangles([crawler.wreck])).toBeLessThanOrEqual(1500);
  });

  it('draws the hulls about where they can be hit', () => {
    const bounds = (list: readonly import('three').BufferGeometry[]): Box3 => {
      const box = new Box3();
      for (const g of list) box.union(new Box3().setFromObject(new Mesh(g)));
      return box;
    };
    const sled = bounds([shapes.skimmer.hull]);
    const carriage = bounds([shapes.crawler.hull, shapes.crawler.turret]);
    for (const [drawn, spec] of [[sled, DRONES.skimmer], [carriage, DRONES.crawler]] as const) {
      expect(drawn.max.x).toBeCloseTo(spec.box.half.x, 0);
      expect(drawn.max.z).toBeCloseTo(spec.box.half.z, 0);
      expect(Math.abs(drawn.min.y - (spec.box.center.y - spec.box.half.y))).toBeLessThan(0.3);
    }
  });
});

describe('scenery', () => {
  it('is kept off the pumphouse, the pad and the pools', () => {
    const plan = { mission: PUMPHOUSE, pools: PUMPHOUSE_SCENE.pools };
    expect(clearOfSite(plan, 0, 0)).toBe(false);
    expect(clearOfSite(plan, PUMPHOUSE.pad.x, PUMPHOUSE.pad.z)).toBe(false);
    for (const pool of PUMPHOUSE_SCENE.pools) expect(clearOfSite(plan, pool.x + pool.radius - 1, pool.z)).toBe(false);
    expect(clearOfSite(plan, 0, 60)).toBe(true);
    expect(clearOfSite({ mission: null, pools: [] }, 0, 0)).toBe(true);
  });
});
