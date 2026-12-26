import { CHASSIS } from '../data/chassis';
import { DAMAGE } from '../data/rules';
import { WEAPONS } from '../data/weapons';
import type {
  ChassisId,
  ChassisSpec,
  FireGroup,
  Loadout,
  LoadoutCheck,
  LoadoutProblem,
  MountFit,
  MountId,
  PlayerPaintId,
  WeaponId,
} from '../types';

const MOUNTS: readonly MountId[] = ['leftArm', 'rightArm', 'shoulder'];
const PLAYER_PAINTS: readonly PlayerPaintId[] = ['olive', 'sand', 'primer', 'soot'];
const GROUPS: readonly FireGroup[] = [0, 1, 2];

/** The kind of weapon a mount takes. */
export const mountKind = (mount: MountId): 'arm' | 'shoulder' => (mount === 'shoulder' ? 'shoulder' : 'arm');

/** Payload, plating and anything that stops the loadout from launching. The game builds its mechs from the same numbers. */
export const checkLoadout = (loadout: Loadout, chassis: ChassisSpec): LoadoutCheck => {
  const problems: LoadoutProblem[] = [];
  let weaponTons = 0;
  let fitted = 0;
  for (const mount of MOUNTS) {
    const fit = loadout.mounts[mount];
    if (!fit) continue;
    const spec = WEAPONS[fit.weapon];
    fitted++;
    weaponTons += spec.tons;
    if (spec.mount !== mountKind(mount)) problems.push({ kind: 'wrongMount', mount, weapon: fit.weapon });
  }
  const spareTons = chassis.payload - weaponTons;
  if (spareTons < 0) problems.unshift({ kind: 'overPayload', tons: -spareTons });
  if (fitted === 0) problems.push({ kind: 'noWeapons' });
  return { weaponTons, spareTons, bonusPlating: Math.max(0, spareTons) * DAMAGE.platingPerSpareTon, problems };
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const has = <T extends string>(keys: readonly T[] | Record<T, unknown>, v: unknown): v is T =>
  typeof v === 'string' && (Array.isArray(keys) ? keys.includes(v) : Object.hasOwn(keys, v));

const parseFit = (raw: unknown): MountFit | null | undefined => {
  if (raw === null) return null;
  if (!isRecord(raw) || !has(WEAPONS as Record<WeaponId, unknown>, raw.weapon)) return undefined;
  const group = GROUPS.find((g) => g === raw.group);
  return group === undefined ? undefined : { weapon: raw.weapon, group };
};

/**
 * A saved loadout, read back. null when it is missing, the wrong shape, names something that doesn't exist,
 * isn't one of the player's paints, or couldn't launch. Never throws.
 */
export const parseLoadout = (raw: unknown): Loadout | null => {
  try {
    if (!isRecord(raw) || !isRecord(raw.mounts)) return null;
    if (!has(CHASSIS as Record<ChassisId, unknown>, raw.chassis) || !has(PLAYER_PAINTS, raw.paint)) return null;
    const mounts: Partial<Record<MountId, MountFit | null>> = {};
    for (const mount of MOUNTS) {
      // A missing mount is a broken save, not an empty one.
      if (!Object.hasOwn(raw.mounts, mount)) return null;
      const fit = parseFit(raw.mounts[mount]);
      if (fit === undefined) return null;
      mounts[mount] = fit;
    }
    const loadout: Loadout = {
      chassis: raw.chassis,
      mounts: { leftArm: mounts.leftArm ?? null, rightArm: mounts.rightArm ?? null, shoulder: mounts.shoulder ?? null },
      paint: raw.paint,
    };
    return checkLoadout(loadout, CHASSIS[loadout.chassis]).problems.length === 0 ? loadout : null;
  } catch {
    return null;
  }
};
