import { HEAT } from '../data/rules';
import { STEP_SECONDS } from '../data/sim';
import {
  DRONE_ID,
  type DroneKind,
  type EnemyKind,
  type EventReader,
  type MissionTally,
  type MountId,
  OBJECTIVE_ID,
  type SimView,
  type WeaponId,
} from '../types';

const PLAYER = 0;
const MOUNTS: readonly MountId[] = ['leftArm', 'rightArm', 'shoulder'];
/** Mechs, then drones, as the results screen lists them. */
const KINDS: readonly (EnemyKind | DroneKind)[] = ['runner', 'hunter', 'breaker', 'skimmer', 'crawler'];

const mountIndex = (mount: MountId | null): number =>
  mount === 'leftArm' ? 0 : mount === 'rightArm' ? 1 : mount === 'shoulder' ? 2 : -1;

const kindIndex = (kind: string): number => {
  for (let i = 0; i < KINDS.length; i++) if (KINDS[i] === kind) return i;
  return -1;
};

/** The mission's enemy kind of a unit id, as an index into KINDS, or -1. */
const kindOf = (state: SimView, id: number): number => {
  if (id >= DRONE_ID && id < OBJECTIVE_ID) {
    const d = state.drones[id - DRONE_ID];
    return d ? kindIndex(d.kind) : -1;
  }
  const m = state.mechs[id];
  return m && m.team === 'enemy' ? kindIndex(m.pilot) : -1;
};

/** Drones and the enemy's mechs. Not the objective, and not the player's own splash. */
const isFoe = (state: SimView, id: number): boolean =>
  (id >= DRONE_ID && id < OBJECTIVE_ID) || state.mechs[id]?.team === 'enemy';

/**
 * Counts a mission for the results screen, for unit 0. Feed it every batch of events before they are cleared,
 * with the state as it is after them. Nothing is allocated while counting; `tally` builds the result.
 *
 * A hit is a shot that did any damage to an enemy: a beam counts once for its burn, a mortar shell once however
 * many it splashes, each flare once. Damage is what was taken off the enemy, rear hits and overflow included.
 * Enemies destroyed are counted whoever destroyed them.
 */
export class MissionTallyCounter {
  private readonly weapons: (WeaponId | null)[] = [null, null, null];
  private readonly fired = [0, 0, 0];
  private readonly hit = [0, 0, 0];
  private readonly damage = [0, 0, 0];
  /** By mount: the last shot counted as a hit. A mount's shots land in order, and a beam's slices one after another. */
  private readonly lastHit = [-1, -1, -1];
  private readonly destroyed = KINDS.map(() => 0);
  private readonly sent = KINDS.map(() => 0);
  private shutdowns = 0;
  private overrides = 0;
  private coolantUsed = 0;
  private wavesCleared = 0;
  private won = false;
  private ended = false;
  private seconds = 0;
  private objectiveHealth = 0;
  private objectiveMax = 0;

  /** From the state at the start of the mission. Enemies already on the field count as sent. */
  constructor(state: SimView) {
    const player = state.mechs[PLAYER];
    for (const mount of MOUNTS) this.weapons[mountIndex(mount)] = player?.loadout.mounts[mount]?.weapon ?? null;
    for (const m of state.mechs) {
      const kind = kindOf(state, m.id);
      if (kind >= 0) this.sent[kind] = (this.sent[kind] ?? 0) + 1;
    }
    this.read(state);
  }

  /** The events of one or more steps, and the state after them. */
  add(events: EventReader, state: SimView): void {
    for (let i = 0; i < events.length; i++) {
      const e = events.at(i);
      switch (e.kind) {
        case 'fire':
          if (e.mech === PLAYER) this.count(this.fired, mountIndex(e.mount), e.value);
          break;
        case 'partDamaged':
        case 'droneDamaged':
          if (e.other === PLAYER && isFoe(state, e.mech)) this.landed(mountIndex(e.mount), e.shot, e.value);
          break;
        case 'spawn':
          this.count(this.sent, kindOf(state, e.mech), 1);
          break;
        case 'mechDestroyed':
        case 'droneDestroyed':
          this.count(this.destroyed, kindOf(state, e.mech), 1);
          break;
        case 'shutdown':
          if (e.mech === PLAYER) this.shutdowns++;
          break;
        case 'overrideStart':
          if (e.mech === PLAYER) this.overrides++;
          break;
        case 'flush':
          if (e.mech === PLAYER) this.coolantUsed++;
          break;
        case 'waveCleared':
          this.wavesCleared++;
          break;
        case 'missionEnd':
          this.won = e.value === 1;
          // The clock stops here, whatever runs on behind the results screen.
          this.seconds = e.tick * STEP_SECONDS;
          this.ended = true;
          break;
        default:
          break;
      }
    }
    this.read(state);
  }

  tally(): MissionTally {
    return {
      seconds: this.seconds,
      wavesCleared: this.wavesCleared,
      won: this.won,
      objectiveHealth: this.objectiveHealth,
      objectiveMax: this.objectiveMax,
      weapons: MOUNTS.flatMap((mount, i) => {
        const weapon = this.weapons[i];
        return weapon
          ? [{ mount, weapon, fired: this.fired[i] ?? 0, hit: this.hit[i] ?? 0, damage: this.damage[i] ?? 0 }]
          : [];
      }),
      enemies: KINDS.map((kind, i) => ({ kind, destroyed: this.destroyed[i] ?? 0, sent: this.sent[i] ?? 0 })),
      shutdowns: this.shutdowns,
      overrides: this.overrides,
      coolantUsed: this.coolantUsed,
      coolantMax: HEAT.flushCharges,
    };
  }

  private read(state: SimView): void {
    if (!this.ended) this.seconds = state.tick * STEP_SECONDS;
    this.objectiveHealth = state.mission.objectiveHealth;
    this.objectiveMax = state.mission.objectiveMaxHealth;
  }

  private count(into: number[], index: number, amount: number): void {
    if (index >= 0) into[index] = (into[index] ?? 0) + amount;
  }

  private landed(mount: number, shot: number, damage: number): void {
    if (mount < 0 || damage <= 0) return;
    this.count(this.damage, mount, damage);
    if (shot >= 0 && this.lastHit[mount] !== shot) {
      this.lastHit[mount] = shot;
      this.count(this.hit, mount, 1);
    }
  }
}
