/**
 * Words for the title, lab, pause and results screens. All of it is placeholder copy from the
 * mockups in docs/art/lab/, to be rewritten. Words marked "built" were not in the mockups.
 */
import type { ChassisId, Difficulty, DroneKind, EnemyKind, MountId, PlayerPaintId, WeaponId } from '../../types';

export const MOUNTS: readonly MountId[] = ['leftArm', 'rightArm', 'shoulder'];
export const CHASSIS_IDS: readonly ChassisId[] = ['skiff', 'trawler', 'icebreaker'];
export const PAINT_IDS: readonly PlayerPaintId[] = ['olive', 'sand', 'primer', 'soot'];
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

export const MOUNT_NAME: Record<MountId, string> = { leftArm: 'Left arm', rightArm: 'Right arm', shoulder: 'Shoulder' };
export const MOUNT_SHORT: Record<MountId, string> = { leftArm: 'L arm', rightArm: 'R arm', shoulder: 'Shldr' };
/** "Fit left arm". */
export const MOUNT_LOWER: Record<MountId, string> = { leftArm: 'left arm', rightArm: 'right arm', shoulder: 'shoulder' };

export const ROLE: Record<ChassisId, string> = { skiff: 'Scout', trawler: 'All-rounder', icebreaker: 'Brawler' };

/** What each weapon does, from the behavior column of docs/SPEC.md. */
export const WEAPON_BLURB: Record<WeaponId, string> = {
  arcCutter: 'Beam. Must be held on target for 0.7 s.',
  needleArray: 'Fast short pulse.',
  rivetGun: 'Steady stream, slight spread.',
  deckGun: 'Heavy slug. Lead your target.',
  flareRack: 'Homes after a 1.2 s lock.',
  depthMortar: 'Arcs over cover. 12 m splash.',
};

export const PAINT: Record<PlayerPaintId, { name: string; pattern: string; base: string; dark: string; stripe: string }> = {
  olive: { name: 'Olive', pattern: 'Blotch', base: '#58573f', dark: '#3a3a2b', stripe: '#7c3423' },
  sand: { name: 'Sand', pattern: 'Blotch', base: '#8f7f5e', dark: '#64563f', stripe: '#2f3b33' },
  primer: { name: 'Primer', pattern: 'Splinter', base: '#624236', dark: '#41302a', stripe: '#b5af92' },
  soot: { name: 'Soot', pattern: 'Splinter', base: '#4b5049', dark: '#2c302b', stripe: '#a8842c' },
};

export const DIFFICULTY_NAME: Record<Difficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

export const KIND_NAME: Record<EnemyKind | DroneKind, string> = {
  runner: 'Runner',
  hunter: 'Hunter',
  breaker: 'Breaker',
  skimmer: 'Skimmer',
  crawler: 'Crawler',
};

export const MISSION_NAME = 'Pumphouse';

/** The Controls sheet, title and pause. */
export const CONTROLS: readonly (readonly [string, string])[] = [
  ['W / S', 'Throttle up, down'],
  ['A / D', 'Turn legs'],
  ['X', 'Stop'],
  ['C', 'Center legs under torso'],
  ['Mouse', 'Aim, twist torso'],
  ['Shift', 'Zoom'],
  ['LMB or 1', 'Fire group 1'],
  ['RMB or 2', 'Fire group 2'],
  ['MMB, 3 or Q', 'Fire group 3'],
  ['F', 'Coolant flush'],
  ['O', 'Override shutdown'],
  ['V', 'Cockpit or chase view'],
  ['Esc or P', 'Pause'],
  ['M', 'Sound on, off'],
  ['F3', 'Frame stats'],
  ['F4', 'Tuning panel'],
];

/** "once", "twice", "three times". */
export const times = (n: number): string =>
  n === 1 ? 'once' : n === 2 ? 'twice' : `${['', '', '', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][n] ?? n} times`;
