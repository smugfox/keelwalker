import type { WeaponId, WeaponSpec } from '../types';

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
    heat: 17,
    cycle: 3.3,
    range: 300,
    ammo: null,
    damage: 26,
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
    range: 180,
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
    range: 220,
    ammo: 400,
    damage: 1.5,
    // placeholder
    speed: 260,
    // placeholder
    spreadDeg: 0.8,
  },
  deckGun: {
    id: 'deckGun',
    name: 'Deck gun',
    kind: 'slug',
    mount: 'arm',
    tons: 10,
    heat: 8,
    cycle: 3.4,
    range: 420,
    ammo: 24,
    damage: 34,
    // placeholder
    speed: 140,
  },
  flareRack: {
    id: 'flareRack',
    name: 'Flare rack',
    kind: 'homing',
    mount: 'shoulder',
    tons: 7,
    heat: 12,
    cycle: 4.5,
    range: 350,
    ammo: 96,
    damage: 8,
    count: 5,
    lockTime: 1.2,
    // placeholder
    speed: 70,
    // placeholder
    turnDeg: 90,
  },
  depthMortar: {
    id: 'depthMortar',
    name: 'Depth mortar',
    kind: 'arc',
    mount: 'shoulder',
    tons: 8,
    heat: 10,
    cycle: 4.0,
    range: 380,
    ammo: 20,
    damage: 30,
    splashRadius: 12,
    // placeholder
    speed: 65,
  },
};
