import type { DroneGunId, DroneGunSpec, GunId, WeaponId, WeaponSpec } from '../types';

/**
 * Weapons, from the docs/SPEC.md weapon table.
 *
 * Tuning placeholders, NOT in the spec. Keep these values until the lead and the human tune them:
 * rivetGun speed and spreadDeg, deckGun speed, flareRack speed and turnDeg, depthMortar speed.
 */
export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  arcCutter: {
    id: 'arcCutter',
    name: 'Arc cutter',
    kind: 'beam',
    mount: 'arm',
    tons: 5,
    heat: 24,
    cycle: 4.5,
    range: 450,
    ammo: null,
    damage: 34,
    duration: 0.7,
  },
  needleArray: {
    id: 'needleArray',
    name: 'Needle array',
    kind: 'pulse',
    mount: 'arm',
    tons: 3,
    heat: 7,
    cycle: 1.1,
    range: 250,
    ammo: null,
    damage: 12,
  },
  rivetGun: {
    id: 'rivetGun',
    name: 'Rivet gun',
    kind: 'stream',
    mount: 'arm',
    tons: 6,
    heat: 0.8,
    cycle: 0.12,
    range: 300,
    ammo: 400,
    damage: 1.5,
    // placeholder
    speed: 350,
    // placeholder
    spreadDeg: 0.8,
  },
  deckGun: {
    id: 'deckGun',
    name: 'Deck gun',
    kind: 'slug',
    mount: 'arm',
    tons: 10,
    heat: 14,
    cycle: 5,
    range: 650,
    ammo: 16,
    damage: 50,
    // placeholder
    speed: 300,
  },
  flareRack: {
    id: 'flareRack',
    name: 'Flare rack',
    kind: 'homing',
    mount: 'shoulder',
    tons: 7,
    heat: 18,
    cycle: 6,
    range: 600,
    ammo: 70,
    damage: 11,
    count: 5,
    lockTime: 1.2,
    // placeholder
    speed: 120,
    // placeholder
    turnDeg: 90,
  },
  depthMortar: {
    id: 'depthMortar',
    name: 'Depth mortar',
    kind: 'arc',
    mount: 'shoulder',
    tons: 8,
    heat: 16,
    cycle: 6,
    range: 500,
    ammo: 14,
    damage: 45,
    splashRadius: 12,
    // placeholder
    speed: 75,
  },
};

/** Lighter guns for the small enemies. Ranges are the spec's, the rest are starting points. */
export const DRONE_GUNS: Record<DroneGunId, DroneGunSpec> = {
  lightRivetGun: {
    id: 'lightRivetGun', name: 'Light rivet gun', kind: 'stream', damage: 0.8, cycle: 0.25, range: 200, speed: 350, spreadDeg: 1.2,
  },
  lightDeckGun: {
    id: 'lightDeckGun', name: 'Light deck gun', kind: 'slug', damage: 12, cycle: 4, range: 400, speed: 220, spreadDeg: 0,
  },
};

/** Every gun a shot can come from. */
export const GUNS: Record<GunId, WeaponSpec | DroneGunSpec> = { ...WEAPONS, ...DRONE_GUNS };
