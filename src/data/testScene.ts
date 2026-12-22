import type { SceneSpec, SimConfig, StaticBox } from '../types';
import { CHASSIS } from './chassis';
import { GREY_BOX_TERRAIN, terrainHeight } from './terrain';

/** Sunk a little, so no gap shows on a slope. */
const onGround = (x: number, z: number, half: StaticBox['half'], yaw: number): StaticBox => ({
  center: { x, y: terrainHeight(GREY_BOX_TERRAIN, x, z) + half.y - 1.5, z },
  half,
  yaw,
});

export const TEST_SCENE: SceneSpec = {
  terrain: GREY_BOX_TERRAIN,
  boxes: [
    onGround(-50, -100, { x: 14, y: 7, z: 4 }, 0.2),
    onGround(-32, -40, { x: 4, y: 5, z: 9 }, 0.4),
    onGround(34, -30, { x: 5, y: 6, z: 5 }, -0.3),
    onGround(22, 35, { x: 9, y: 4, z: 3 }, 0.9),
  ],
  pools: [],
};

const armed = {
  leftArm: { weapon: 'arcCutter', group: 0 },
  rightArm: { weapon: 'deckGun', group: 1 },
  shoulder: null,
} as const;
const onFoot = (x: number, z: number) => ({ x, y: terrainHeight(GREY_BOX_TERRAIN, x, z), z });

/** Phase 1: the player, a near and a far target that stand still, and a slow enemy that shoots back. */
export const greyBox = (seed: number): SimConfig => ({
  seed,
  scene: TEST_SCENE,
  units: [
    {
      team: 'player',
      loadout: { chassis: 'trawler', mounts: armed, paint: 'grey' },
      spawn: onFoot(0, 0),
      yaw: 0,
      pilot: 'commands',
    },
    {
      team: 'enemy',
      loadout: { chassis: 'trawler', mounts: { leftArm: null, rightArm: null, shoulder: null }, paint: 'grey' },
      spawn: onFoot(8, -90),
      yaw: Math.PI,
      pilot: 'none',
    },
    {
      team: 'enemy',
      // Slugs only. They can be seen coming and dodged, unlike the cutter, which lands the moment it fires.
      loadout: { chassis: 'trawler', mounts: { ...armed, leftArm: null }, paint: 'grey' },
      spawn: onFoot(-110, -325),
      yaw: Math.PI,
      pilot: 'slowGunner',
    },
    {
      // Far enough to judge the guns, the haze and the aim at long range.
      team: 'enemy',
      loadout: { chassis: 'trawler', mounts: { leftArm: null, rightArm: null, shoulder: null }, paint: 'grey' },
      spawn: onFoot(60, -335),
      yaw: Math.PI,
      pilot: 'none',
    },
  ],
  // A copy, because the tuning panel changes it.
  chassis: structuredClone(CHASSIS),
  mission: null,
  difficulty: 'normal',
  enemiesActive: true,
});
