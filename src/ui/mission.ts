/** What the HUD says about the mission, the target and the lock. No browser needed. */
import { DRONES } from '../data/drones';
import { WEAPONS } from '../data/weapons';
import { DRONE_ID, type MechState, type ReadonlyDeep, type SimView } from '../types';

export interface Brief {
  objective: string;
  /** "400 / 400", or dashes until the mission is running. */
  health: string;
  /** 0 to 1. */
  share: number;
  wave: string;
  /** Countdown, or how many are left. */
  status: string;
}

export const enemiesLeft = (state: SimView): number => {
  const own = state.mechs[0]?.team;
  let left = 0;
  for (const mech of state.mechs) if (mech.team !== own && mech.alive) left++;
  for (const drone of state.drones) if (drone.alive) left++;
  return left;
};

/** `waves` is how many the mission has, or 0 for the test range. */
export const brief = (state: SimView, waves: number): Brief => {
  if (waves === 0) {
    return { objective: 'TEST RANGE', health: '', share: 0, wave: '', status: `${enemiesLeft(state)} TARGETS LEFT` };
  }
  const { phase, wave, timer, objectiveHealth: health, objectiveMaxHealth: max } = state.mission;
  const known = max > 0;
  const share = known ? Math.max(0, Math.min(1, health / max)) : 0;
  const out: Brief = {
    objective: 'DEFEND THE PUMPHOUSE',
    health: known ? `${Math.max(0, Math.ceil(health))} / ${max}` : '-- / --',
    share,
    wave: `WAVE ${Math.max(1, wave)} OF ${waves}`,
    status: '',
  };
  const left = enemiesLeft(state);
  if (phase === 'intermission') {
    out.wave = `WAVE ${Math.min(waves, wave + 1)} OF ${waves}`;
    out.status = `${wave === 0 ? 'FIRST' : 'NEXT'} WAVE IN ${Math.max(0, Math.ceil(timer))} S`;
  } else if (phase === 'wave') out.status = `${left} ${left === 1 ? 'ENEMY' : 'ENEMIES'} LEFT`;
  else if (phase === 'won') out.status = 'ALL WAVES CLEARED';
  else if (phase === 'lost') out.status = 'MISSION LOST';
  else out.status = 'STANDING BY';
  return out;
};

/** The big message in the middle, or nothing. `hint` is shown when there is nothing else to say. */
export const notice = (state: SimView, waves: number, hint: string): string => {
  const mech = state.mechs[0];
  if (!mech) return '';
  const { phase, objectiveHealth, objectiveMaxHealth } = state.mission;
  if (waves > 0) {
    if (phase === 'won') return 'Mission won. The pumphouse held. Press R to restart.';
    if (phase === 'lost') {
      return objectiveMaxHealth > 0 && objectiveHealth <= 0
        ? 'Mission lost. The pumphouse is down. Press R to restart.'
        : 'Mission lost. Your mech was destroyed. Press R to restart.';
    }
  }
  if (!mech.alive) return 'Destroyed. Press R to restart.';
  if (waves === 0 && enemiesLeft(state) === 0) return 'All enemies destroyed. Press R to restart.';
  return hint;
};

/** How long after the last hit the pumphouse still counts as under attack, in sim steps. */
const ALARM_TICKS = 4 * 60;

/** Watches the pumphouse's health. Timed in sim steps, so a pause holds it. */
export class Alarm {
  private health = Infinity;
  private until = -1;
  private tick = 0;

  update(state: SimView): boolean {
    const { objectiveHealth, objectiveMaxHealth, phase } = state.mission;
    // A step count that went backward is a restart.
    if (state.tick < this.tick) {
      this.health = Infinity;
      this.until = -1;
    }
    this.tick = state.tick;
    if (objectiveMaxHealth <= 0) return false;
    if (objectiveHealth < this.health && Number.isFinite(this.health)) this.until = state.tick + ALARM_TICKS;
    this.health = objectiveHealth;
    return state.tick < this.until && objectiveHealth > 0 && phase !== 'won' && phase !== 'lost';
  }
}

/** Progress of the best lock the mech has on its target, 0 to 1, or -1 with no homing weapon fitted. */
export const lockProgress = (mech: ReadonlyDeep<MechState>): number => {
  let best = -1;
  for (const w of mech.weapons) {
    if (WEAPONS[w.id].kind !== 'homing') continue;
    const lost = mech.parts[w.mount === 'shoulder' ? 'hull' : w.mount].frame <= 0;
    if (!lost && w.ammo !== 0) best = Math.max(best, mech.target < 0 ? 0 : w.lock);
  }
  return best;
};

export const lockText = (lock: number): string =>
  lock < 0 ? '' : lock >= 1 ? '[ LOCKED ]' : lock > 0 ? `LOCKING ${Math.floor(lock * 100)}%` : 'NO LOCK';

const title = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Whether the mission is over, when nothing is left to warn about. */
const over = (state: SimView): boolean => state.mission.phase === 'won' || state.mission.phase === 'lost';

/** Whether an enemy holds a lock on the player. */
export const locked = (state: SimView): boolean => {
  if (over(state) || !state.mechs[0]?.alive) return false;
  for (const mech of state.mechs) {
    if (!mech.alive || mech.team === 'player' || mech.target !== 0) continue;
    for (const w of mech.weapons) if (WEAPONS[w.id].kind === 'homing' && w.lock >= 1 && w.ammo !== 0) return true;
  }
  return false;
};

export interface TargetInfo {
  name: string;
  /** Null when there is none. Height included in the distance, as before. */
  distance: number;
  /** A drone's one health value. Null for a mech, which has parts. */
  health: { now: number; max: number } | null;
}

export const targetInfo = (state: SimView): TargetInfo | null => {
  const mech = state.mechs[0];
  const id = mech?.target ?? -1;
  if (!mech || id < 0) return null;
  const from = mech.pose.position;
  if (id >= DRONE_ID) {
    const drone = state.drones[id - DRONE_ID];
    if (!drone?.alive) return null;
    const to = drone.position;
    return {
      name: DRONES[drone.kind].name,
      distance: Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z),
      health: { now: Math.max(0, Math.ceil(drone.health)), max: drone.maxHealth },
    };
  }
  const other = state.mechs[id];
  if (!other) return null;
  const to = other.pose.position;
  const known = other.pilot === 'runner' || other.pilot === 'hunter' || other.pilot === 'breaker';
  return {
    name: known ? title(other.pilot) : 'Mech',
    distance: Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z),
    health: null,
  };
};
