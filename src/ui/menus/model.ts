/**
 * The numbers the lab, title and results show, worked out from a loadout. Plain functions, no React,
 * so they can be tested. Rules are in docs/ART.md, "Numbers".
 */
import { CHASSIS } from '../../data/chassis';
import { PLAYER_LOADOUT } from '../../data/mission';
import { HEAT, SUSTAINED_FIRE } from '../../data/rules';
import { VOLUME } from '../../data/sound';
import { WEAPONS } from '../../data/weapons';
import { checkLoadout, mountKind, parseLoadout } from '../../sim/loadout';
import { sustainedFire } from '../../sim/sustained';
import type { Loadout, LoadoutCheck, LoadoutProblem, MountId, SustainedFire, WeaponId } from '../../types';
import { MOUNT_LOWER, MOUNTS, WEAPON_BLURB } from './copy';

/** Damage a second with every shot hitting: damage times count over cycle. */
export const weaponDps = (id: WeaponId): number => {
  const w = WEAPONS[id];
  return (w.damage * (w.kind === 'homing' ? w.count : 1)) / w.cycle;
};

export const weaponHps = (id: WeaponId): number => WEAPONS[id].heat / WEAPONS[id].cycle;

/** Everything the band and the title list show for one loadout. */
export interface Readout {
  readonly loadout: Loadout;
  readonly check: LoadoutCheck;
  readonly payload: number;
  /** Damage a second, all firing, all hits. */
  readonly firepower: number;
  readonly heatIn: number;
  /** Plating with the bonus, rounded up as the HUD shows it. */
  readonly plating: { hull: number; arms: number; legs: number };
  /** The sim's fire test, or null with nothing fitted. */
  readonly fire: SustainedFire | null;
}

export const readout = (loadout: Loadout): Readout => {
  const spec = CHASSIS[loadout.chassis];
  const check = checkLoadout(loadout, spec);
  let firepower = 0;
  let heatIn = 0;
  let any = false;
  for (const mount of MOUNTS) {
    const fit = loadout.mounts[mount];
    if (!fit) continue;
    any = true;
    firepower += weaponDps(fit.weapon);
    heatIn += weaponHps(fit.weapon);
  }
  const k = 1 + check.bonusPlating;
  return {
    loadout,
    check,
    payload: spec.payload,
    firepower,
    heatIn,
    plating: { hull: Math.ceil(spec.hull.plating * k), arms: Math.ceil(spec.arm.plating * k), legs: Math.ceil(spec.leg.plating * k) },
    fire: any ? sustainedFire(loadout) : null,
  };
};

export const COOLING = HEAT.coolingPerSecond;

/** One decimal, rounded. */
export const one = (n: number): string => (Math.round(n * 10) / 10).toFixed(1);
/** Fire time: one decimal, rounded down. */
export const seconds = (s: number): string => (Math.floor(s * 10 + 1e-9) / 10).toFixed(1);
/** The plating bonus, "+17.5%" or "+0%". */
export const bonus = (fraction: number): string => {
  const pct = Math.round(fraction * 1000) / 10;
  return `+${Number.isInteger(pct) ? pct.toFixed(0) : pct.toFixed(1)}%`;
};

/** The fire time figure and its caption lines. */
export const fireFigure = (fire: SustainedFire | null): { figure: string; caption: string[] } => {
  if (!fire) return { figure: '–', caption: ['nothing to fire'] };
  if (fire.secondsToShutdown !== null) return { figure: `${seconds(fire.secondsToShutdown)} s`, caption: ['to shutdown'] };
  const caption = [`Heat peaks at ${Math.round(fire.peakHeat)} of ${HEAT.max}`];
  if (fire.firstDry) caption.push(`${WEAPONS[fire.firstDry.weapon].name} runs dry at ${Math.floor(fire.firstDry.seconds)} s`);
  return { figure: 'No limit', caption };
};

/** A change, as an arrow, an amount and a word. Worse ones are drawn in `warn`. */
export interface Delta {
  readonly text: string;
  readonly worse: boolean;
}

const change = (now: string, then: string, unit: string, up: string, down: string, upIsBetter = true): Delta | null => {
  const d = Math.round((Number(then) - Number(now)) * 10) / 10;
  if (d === 0) return null;
  const amount = Number.isInteger(d) ? Math.abs(d).toFixed(0) : Math.abs(d).toFixed(1);
  const up_ = d > 0;
  return { text: `${up_ ? '▲' : '▼'} ${amount}${unit} ${up_ ? up : down}`, worse: up_ !== upIsBetter };
};

export const firepowerDelta = (now: Readout, then: Readout): Delta | null =>
  change(one(now.firepower), one(then.firepower), '', 'more', 'less');

export const platingDelta = (now: Readout, then: Readout): Delta | null => {
  if (then.check.spareTons < 0) return null;
  return change(String(now.check.bonusPlating * 100), String(then.check.bonusPlating * 100), '', 'more', 'less');
};

export const fireDelta = (now: Readout, then: Readout): Delta | null => {
  const a = now.fire?.secondsToShutdown ?? null;
  const b = then.fire?.secondsToShutdown ?? null;
  if (!now.fire || !then.fire) return null;
  if (a === null && b === null) return null;
  // Built: crossing between a time and "No limit" has no amount.
  if (a === null) return { text: '▼ shorter', worse: true };
  if (b === null) return { text: '▲ longer', worse: false };
  return change(seconds(a), seconds(b), ' s', 'longer', 'shorter');
};

/** Why a loadout can't launch, in the words the design shows. */
export interface Explained {
  readonly tone: 'bad' | 'warn';
  /** Beside "Mech lab" in the header. */
  readonly save: string;
  /** Left of the Launch button. */
  readonly launch: string;
  /** Under the payload bar. */
  readonly message: string;
  /** Said after `message` where there is room; the header already says it. */
  readonly messageMore?: string;
  /** Said after "Not saved" in the header where there is room. */
  readonly saveMore: string;
}

export const explain = (p: LoadoutProblem): Explained => {
  switch (p.kind) {
    case 'overPayload':
      return {
        tone: 'bad',
        save: 'Not saved',
        saveMore: `: Over payload by ${p.tons} t`,
        launch: `Can't launch: over payload by ${p.tons} t.`,
        message: `Over payload by ${p.tons} t. Swap or empty a mount, or pick a chassis that carries more.`,
        messageMore: "You can't launch like this.",
      };
    case 'noWeapons':
      return {
        tone: 'warn',
        save: 'Not saved',
        saveMore: ': No weapons fitted',
        launch: "Can't launch: no weapons fitted.",
        message: 'No weapons fitted. Fit at least one to launch.',
      };
    case 'wrongMount': {
      // Built: can't be reached by hand, only from code. Kept short.
      const name = WEAPONS[p.weapon].name;
      const where = MOUNT_LOWER[p.mount];
      return {
        tone: 'bad',
        save: 'Not saved',
        saveMore: `: ${name} can't go on the ${where}`,
        launch: `Can't launch: ${name.toLowerCase()} can't go on the ${where}.`,
        message: `${name} can't go on the ${where}. Empty the mount or fit another weapon.`,
        messageMore: "You can't launch like this.",
      };
    }
  }
};

/** A row of the fit list. */
export interface FitOption {
  /** null is Empty. */
  readonly weapon: WeaponId | null;
  readonly fitted: boolean;
  readonly disabled: boolean;
  /** "Shoulder mount only". */
  readonly reason: string;
  /** Fitting it would take the loadout over payload. */
  readonly over: boolean;
  /** How many tons over, when `over`. */
  readonly overBy: number;
}

const ALL = Object.keys(WEAPONS) as WeaponId[];

/** Empty, the weapons this mount takes, then the others, disabled. */
export const fitOptions = (loadout: Loadout, mount: MountId): FitOption[] => {
  const kind = mountKind(mount);
  const check = checkLoadout(loadout, CHASSIS[loadout.chassis]);
  const current = loadout.mounts[mount]?.weapon ?? null;
  const currentTons = current ? WEAPONS[current].tons : 0;
  const payload = CHASSIS[loadout.chassis].payload;
  const row = (weapon: WeaponId | null): FitOption => {
    const disabled = weapon !== null && WEAPONS[weapon].mount !== kind;
    const tons = check.weaponTons - currentTons + (weapon ? WEAPONS[weapon].tons : 0);
    const fitted = weapon === current;
    const over = weapon !== null && !disabled && !fitted && tons > payload;
    return {
      weapon,
      fitted,
      disabled,
      reason: disabled ? (kind === 'arm' ? 'Shoulder mount only' : 'Arm mount only') : '',
      over,
      overBy: over ? tons - payload : 0,
    };
  };
  return [row(null), ...ALL.filter((w) => WEAPONS[w].mount === kind).map(row), ...ALL.filter((w) => WEAPONS[w].mount !== kind).map(row)];
};

/** The sentence under the fit list. */
export const inspect = (option: FitOption): { name: string; text: string; warn: string } => {
  if (!option.weapon) return { name: 'Empty.', text: 'Nothing fitted here. Its weight goes to plating.', warn: '' };
  const name = `${WEAPONS[option.weapon].name}.`;
  if (option.disabled) return { name, text: `${option.reason}.`, warn: '' };
  const text = `${WEAPON_BLURB[option.weapon]} ${one(weaponDps(option.weapon))} damage and ${one(weaponHps(option.weapon))} heat a second.`;
  return { name, text, warn: option.over ? `Fitting it here puts you ${option.overBy} t over payload.` : '' };
};

/** "0:48", "3:12". */
export const clock = (s: number): string => {
  const whole = Math.max(0, Math.floor(s));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

/** The heat trace as SVG points in a 60 x 100 box: time across, heat up. */
export const tracePoints = (fire: SustainedFire): string => {
  const step = SUSTAINED_FIRE.sampleSeconds;
  const pts = fire.heatTrace.map((h, i) => `${(i * step).toFixed(2)},${(HEAT.max - h).toFixed(1)}`);
  const stop = fire.secondsToShutdown;
  if (stop !== null && stop <= SUSTAINED_FIRE.traceSeconds) pts.push(`${stop.toFixed(2)},0.0`);
  return pts.join(' ');
};

export const TRACE_SECONDS = SUSTAINED_FIRE.traceSeconds;

// ---------------------------------------------------------------- saving

export const SAVE_KEY = 'keelwalker.loadout';

/** The saved loadout, or the default when it is missing or broken. Never throws, never tells. */
export const loadLoadout = (storage: Pick<Storage, 'getItem'> | null): Loadout => {
  try {
    const raw = storage?.getItem(SAVE_KEY);
    if (raw) return parseLoadout(JSON.parse(raw)) ?? PLAYER_LOADOUT;
  } catch {
    // Not JSON, or storage refused.
  }
  return PLAYER_LOADOUT;
};

/** Writes the loadout if it could launch. Returns whether it did. */
export const saveLoadout = (storage: Pick<Storage, 'setItem'> | null, loadout: Loadout): boolean => {
  if (checkLoadout(loadout, CHASSIS[loadout.chassis]).problems.length > 0) return false;
  try {
    storage?.setItem(SAVE_KEY, JSON.stringify(loadout));
    return true;
  } catch {
    return false;
  }
};

export const VOLUME_KEY = 'keelwalker.volume';

/** The saved volume, 0 to 1, or the default if none is saved or it is not a number in range. */
export const loadVolume = (storage: Storage | null): number => {
  try {
    const raw = storage?.getItem(VOLUME_KEY);
    const v = raw?.trim() ? Number(raw) : Number.NaN;
    return Number.isFinite(v) && v >= 0 && v <= 1 ? v : VOLUME.default;
  } catch {
    return VOLUME.default;
  }
};

export const saveVolume = (storage: Storage | null, volume: number): void => {
  try {
    storage?.setItem(VOLUME_KEY, String(volume));
  } catch {
    // Private mode or full: the volume just isn't kept.
  }
};

/** localStorage, or null where it is blocked. */
export const browserStorage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
