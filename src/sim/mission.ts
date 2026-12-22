import { ENEMY_CHASSIS } from '../data/enemies';
import { OBJECTIVE_SKIN, SPAWN_CLEAR } from '../data/combat';
import { GUN_HABITS } from '../data/pilots';
import { STEP_SECONDS } from '../data/sim';
import { terrainHeight } from '../data/terrain';
import { WEAPONS } from '../data/weapons';
import { OBJECTIVE_ID, type MechState, type MissionSpec, type MissionState, type PhysicsPort, type SimEventKind, type Vec3 } from '../types';
import { headingTo } from './frames';
import { copyVec, countDown, flatDistance, vec } from './math';
import { PARTS } from './mech';
import { addDrone, addMech } from './spawn';
import { nextFoe, unitCenter } from './units';
import { weaponWorks } from './weapons';
import { type World, memoryOf } from './world';

const dt = STEP_SECONDS;
const PLAYER = 0;
const at = vec();

/** Without a mission the phase stays 'free' and nothing here does anything. */
export const createMission = (spec: MissionSpec | null): MissionState => ({
  phase: spec ? 'intermission' : 'free',
  wave: 0,
  timer: spec?.openingSeconds ?? 0,
  objectiveHealth: spec?.objective.health ?? 0,
  objectiveMaxHealth: spec?.objective.health ?? 0,
});

/** The pumphouse is a wall to walk into, and a hitbox a hair larger for shots to find. */
export const buildObjective = (physics: PhysicsPort, spec: MissionSpec): void => {
  const { box } = spec.objective;
  physics.addBox(box);
  const half = { x: box.half.x + OBJECTIVE_SKIN, y: box.half.y + OBJECTIVE_SKIN, z: box.half.z + OBJECTIVE_SKIN };
  physics.setHitbox(OBJECTIVE_ID, 'hull', half, box.center, box.yaw);
};

/** Runs last in a step, once it's clear who is left. */
export const updateMission = (w: World): void => {
  const spec = w.config.mission;
  const { mission } = w.state;
  const player = w.state.mechs[PLAYER];
  if (!spec || !player || !w.config.enemiesActive) return;
  repair(w, player, spec);
  if (mission.phase !== 'wave' && mission.phase !== 'intermission') return;

  // Losing comes first: going down with the last enemy isn't a win.
  if (!player.alive || mission.objectiveHealth <= 0) end(w, 'lost');
  else if (mission.phase === 'intermission') {
    mission.timer = countDown(mission.timer, dt);
    if (mission.timer === 0) startWave(w, spec);
  } else if (nextFoe(w, 'player', -1) < 0) {
    announce(w, 'waveCleared', mission.wave);
    if (mission.wave >= spec.waves.length) end(w, 'won');
    else {
      mission.phase = 'intermission';
      mission.timer = spec.intermissionSeconds;
    }
  }
};

const announce = (w: World, kind: SimEventKind, value: number): void => {
  const e = w.events.push(kind, w.state.tick, -1);
  unitCenter(w, OBJECTIVE_ID, e.position);
  e.value = value;
};

const end = (w: World, phase: 'won' | 'lost'): void => {
  w.state.mission.phase = phase;
  announce(w, 'missionEnd', phase === 'won' ? 1 : 0);
};

const startWave = (w: World, spec: MissionSpec): void => {
  const { mission } = w.state;
  const wave = spec.waves[mission.wave];
  if (!wave) return;
  mission.phase = 'wave';
  mission.wave++;
  announce(w, 'waveStart', mission.wave);
  const facing = (): number => headingTo(at, spec.objective.box.center);
  for (const kind of wave.mechs) {
    findSpawn(w, spec);
    const loadout = spec.loadouts[kind];
    if (loadout.chassis !== ENEMY_CHASSIS[kind]) throw new Error(`A ${kind} needs the ${ENEMY_CHASSIS[kind]} chassis`);
    const { id } = addMech(w, { team: 'enemy', loadout, spawn: at, yaw: facing(), pilot: kind });
    const pilot = w.pilots[id];
    if (pilot) {
      // At odds, so that a wave doesn't open with all of its guns at once.
      pilot.rhythm.rest = w.rng.range(GUN_HABITS.settleSeconds * GUN_HABITS.settleShare, GUN_HABITS.settleSeconds);
      pilot.flareTime = w.rng.range(GUN_HABITS.flareSeconds * GUN_HABITS.firstFlareShare, GUN_HABITS.flareSeconds);
    }
    greet(w, id);
  }
  for (const kind of wave.drones) {
    findSpawn(w, spec);
    greet(w, addDrone(w, kind, at, facing()));
  }
};

const greet = (w: World, id: number): void => {
  const e = w.events.push('spawn', w.state.tick, id);
  copyVec(at, e.position);
};

/** The next spawn in turn that nobody is standing on, in `at`. */
const findSpawn = (w: World, spec: MissionSpec): void => {
  const { spawns } = spec;
  const arrived = w.state.mechs.length + w.state.drones.length - w.config.units.length;
  for (let tries = 0; tries < spawns.length; tries++) {
    const spot = spawns[(arrived + tries) % spawns.length];
    if (!spot) continue;
    at.x = spot.x;
    at.z = spot.z;
    at.y = terrainHeight(w.config.scene.terrain, spot.x, spot.z);
    if (isClear(w, at)) return;
  }
};

const isClear = (w: World, spot: Readonly<Vec3>): boolean => {
  const { mechs, drones } = w.state;
  for (const m of mechs) if (m.alive && flatDistance(m.pose.position, spot) < SPAWN_CLEAR) return false;
  for (const d of drones) if (d.alive && flatDistance(d.position, spot) < SPAWN_CLEAR) return false;
  return true;
};

/** Plating and ammo for the player, while they stand on the pad. Broken parts and lost arms stay that way. */
const repair = (w: World, m: MechState, { pad }: MissionSpec): void => {
  m.repairing = false;
  if (!m.alive || flatDistance(m.pose.position, pad) > pad.radius) return;
  for (let i = 0; i < PARTS.length; i++) {
    const p = m.parts[PARTS[i] ?? 'hull'];
    if (p.frame <= 0 || p.plating >= p.maxPlating) continue;
    p.plating = Math.min(p.maxPlating, p.plating + pad.platingPerSecond * dt);
    m.repairing = true;
  }
  const { loading } = memoryOf(w, m);
  for (let i = 0; i < m.weapons.length; i++) {
    const weapon = m.weapons[i];
    if (!weapon || weapon.ammo === null || !weaponWorks(m, weapon)) continue;
    const full = WEAPONS[weapon.id].ammo ?? 0;
    if (weapon.ammo >= full) continue;
    // Whole rounds only. The part of one that's on its way waits here.
    const load = (loading[i] ?? 0) + full * pad.ammoSharePerSecond * dt;
    const rounds = Math.min(Math.floor(load + 1e-9), full - weapon.ammo);
    weapon.ammo += rounds;
    loading[i] = Math.max(0, load - rounds);
    m.repairing = true;
  }
};
