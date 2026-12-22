import type { BrinePool, Loadout, MissionSpec, SceneSpec, SimConfig, StaticBox } from '../types';
import { CHASSIS } from './chassis';
import { ENEMY_CHASSIS } from './enemies';
import { PUMPHOUSE_TERRAIN, POOL_SITES, terrainHeight } from './terrain';

const heightAt = (x: number, z: number): number => terrainHeight(PUMPHOUSE_TERRAIN, x, z);

/** Sunk a little, so no gap shows on a slope. */
const onGround = (x: number, z: number, half: StaticBox['half'], yaw: number): StaticBox => ({
  center: { x, y: heightAt(x, z) + half.y - 1.5, z },
  half,
  yaw,
});

/**
 * The pumphouse stands in the middle and enemies come from the north, -Z. Cover sits 60 to 260 m out, in
 * lines that leave long gaps to shoot through. The look dresses boxes by index, in turn: a building, stacked containers,
 * a blockhouse and an outcrop.
 */
export const PUMPHOUSE_SCENE: SceneSpec = {
  terrain: PUMPHOUSE_TERRAIN,
  boxes: [
    onGround(-62, -105, { x: 14, y: 7, z: 4 }, 0.2),
    onGround(-38, -62, { x: 4, y: 5, z: 9 }, 0.4),
    onGround(44, -78, { x: 5, y: 6, z: 5 }, -0.3),
    onGround(72, -40, { x: 9, y: 5, z: 4 }, 0.9),
    onGround(30, -165, { x: 14, y: 7, z: 4 }, -0.35),
    onGround(-120, -150, { x: 4, y: 5, z: 9 }, -0.5),
    onGround(-140, -45, { x: 5, y: 6, z: 5 }, 0.5),
    onGround(-20, -215, { x: 11, y: 6, z: 5 }, 0.3),
    onGround(130, -185, { x: 14, y: 7, z: 4 }, 0.6),
    onGround(95, -240, { x: 4, y: 5, z: 9 }, 1.1),
    onGround(-190, -190, { x: 5, y: 6, z: 5 }, 0.2),
    onGround(-95, -255, { x: 12, y: 6, z: 5 }, -0.4),
  ],
  pools: POOL_SITES.map(({ x, z, radius }): BrinePool => ({ x, z, radius, level: heightAt(x, z) + 1.2 })),
};

const guns = (chassis: Loadout['chassis'], left: 'rivetGun' | 'deckGun', right: 'rivetGun' | null, shoulder: 'flareRack' | 'depthMortar' | null): Loadout => ({
  chassis,
  mounts: {
    leftArm: { weapon: left, group: 0 },
    rightArm: right && { weapon: right, group: 1 },
    shoulder: shoulder && { weapon: shoulder, group: 2 },
  },
  paint: 'enemy',
});

/** Mission: Pumphouse, from docs/SPEC.md. */
export const PUMPHOUSE: MissionSpec = {
  waves: [
    { mechs: ['runner'], drones: ['skimmer', 'skimmer', 'skimmer', 'skimmer'] },
    { mechs: ['hunter', 'hunter'], drones: ['crawler', 'crawler', 'crawler'] },
    { mechs: ['breaker', 'runner', 'runner'], drones: ['crawler', 'crawler'] },
  ],
  intermissionSeconds: 15,
  openingSeconds: 8,
  objective: { health: 400, box: { center: { x: 0, y: heightAt(0, 0) + 6.5, z: 0 }, half: { x: 13, y: 8, z: 9 }, yaw: 0 } },
  // Beside the pumphouse, so standing there leaves the front open.
  pad: { x: 36, z: 8, radius: 11, platingPerSecond: 3.5, ammoSharePerSecond: 0.04 },
  spawns: [
    { x: 0, z: -330 }, { x: -170, z: -280 }, { x: 165, z: -280 }, { x: -85, z: -318 },
    { x: 85, z: -318 }, { x: -235, z: -225 }, { x: 235, z: -225 },
  ],
  // Only shots that can be seen coming. Cutters and needles land the moment they fire, and playing against that
  // felt unfair.
  loadouts: {
    runner: guns(ENEMY_CHASSIS.runner, 'rivetGun', 'rivetGun', null),
    hunter: guns(ENEMY_CHASSIS.hunter, 'deckGun', null, 'flareRack'),
    breaker: guns(ENEMY_CHASSIS.breaker, 'deckGun', 'rivetGun', 'depthMortar'),
  },
};

export const PLAYER_LOADOUT: Loadout = {
  chassis: 'trawler',
  mounts: {
    leftArm: { weapon: 'arcCutter', group: 0 },
    rightArm: { weapon: 'deckGun', group: 1 },
    shoulder: { weapon: 'flareRack', group: 2 },
  },
  paint: 'player',
};

export const pumphouse = (seed: number, autopilot = false): SimConfig => ({
  seed,
  scene: PUMPHOUSE_SCENE,
  units: [
    {
      team: 'player',
      loadout: PLAYER_LOADOUT,
      spawn: { x: 0, y: heightAt(0, -34), z: -34 },
      yaw: 0,
      pilot: autopilot ? 'autopilot' : 'commands',
    },
  ],
  // A copy, because the tuning panel changes it.
  chassis: structuredClone(CHASSIS),
  mission: PUMPHOUSE,
  difficulty: 'normal',
  enemiesActive: true,
});
