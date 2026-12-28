/**
 * The game's drawing, HUD and sound over a state written by hand, for checking what the sim does
 * not drive yet. Only the smoke test builds it. It is no part of the game's own bundle.
 */
import { createRoot } from 'react-dom/client';
import { GameAudio } from '../../src/audio/audio';
import { DRONES } from '../../src/data/drones';
import { FEEL } from '../../src/data/feel';
import { PUMPHOUSE, PUMPHOUSE_SCENE, pumphouse } from '../../src/data/mission';
import { ENEMY_CHASSIS } from '../../src/data/enemies';
import { PUMPHOUSE_TERRAIN, terrainHeight } from '../../src/data/terrain';
import { GUNS, WEAPONS } from '../../src/data/weapons';
import type { Game } from '../../src/game';
import { View } from '../../src/render/view';
import { EventQueue } from '../../src/sim/events';
import { createMech } from '../../src/sim/mech';
import { createProjectiles } from '../../src/sim/projectiles';
import { StatsMeter } from '../../src/stats';
import {
  DRONE_ID, type DroneKind, type DroneState, type EnemyKind, type GunId, type PartId, type SimEventKind, type SimState,
  type Vec3, type WeaponId,
} from '../../src/types';
import { App } from '../../src/ui/App';
import '../../src/ui/style.css';

const config = pumphouse(1);
const ground = (x: number, z: number): number => terrainHeight(PUMPHOUSE_TERRAIN, x, z);
const at = (x: number, z: number): Vec3 => ({ x, y: ground(x, z), z });

const fresh = (): SimState => {
  const unit = config.units[0];
  if (!unit) throw new Error('no player');
  const player = createMech(0, unit, config.chassis[unit.loadout.chassis]);
  player.aimPoint = { x: 0, y: player.pose.position.y + 8, z: -200 };
  return {
    tick: 0,
    seed: 1,
    mechs: [player],
    drones: [],
    projectiles: createProjectiles(),
    mission: { phase: 'intermission', wave: 0, timer: 8, objectiveHealth: 400, objectiveMaxHealth: 400 },
  };
};

let state = fresh();
const events = new EventQueue();

const emit = (
  kind: SimEventKind, mech: number, position: Vec3, extra: { other?: number; part?: PartId; weapon?: GunId; value?: number } = {},
): void => {
  const e = events.push(kind, state.tick, mech);
  e.other = extra.other ?? -1;
  e.part = extra.part ?? null;
  e.weapon = extra.weapon ?? null;
  e.value = extra.value ?? 0;
  e.position.x = position.x;
  e.position.y = position.y;
  e.position.z = position.z;
};

const addMech = (kind: EnemyKind, x: number, z: number, yaw = Math.PI): number => {
  const id = state.mechs.length;
  const loadout = PUMPHOUSE.loadouts[kind];
  const mech = createMech(id, { team: 'enemy', loadout, spawn: at(x, z), yaw, pilot: kind }, config.chassis[ENEMY_CHASSIS[kind]]);
  mech.aimPoint = { x: 0, y: ground(x, z) + 6, z: -34 };
  state.mechs.push(mech);
  emit('spawn', id, mech.pose.position);
  return id;
};

const addDrone = (kind: DroneKind, x: number, z: number, yaw = Math.PI): number => {
  const spec = DRONES[kind];
  const drone: DroneState = {
    id: DRONE_ID + state.drones.length,
    kind,
    alive: true,
    position: at(x, z),
    prevPosition: at(x, z),
    yaw,
    prevYaw: yaw,
    aimYaw: yaw,
    aimPitch: 0,
    speed: spec.stopsToFire ? 0 : spec.speed,
    health: spec.health,
    maxHealth: spec.health,
    cooldown: 0,
    target: 0,
  };
  state.drones.push(drone);
  emit('spawn', drone.id, drone.position);
  return drone.id;
};

/** A shot in flight from `from` toward `to`. */
const shoot = (weapon: GunId, owner: number, from: Vec3, to: Vec3, age = 0.1): void => {
  const p = state.projectiles.find((q) => !q.active);
  if (!p) return;
  const spec = GUNS[weapon];
  const speed = 'speed' in spec ? spec.speed : 300;
  const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) || 1;
  p.active = true;
  p.weapon = weapon;
  p.owner = owner;
  p.age = age;
  p.velocity = { x: ((to.x - from.x) / d) * speed, y: ((to.y - from.y) / d) * speed, z: ((to.z - from.z) / d) * speed };
  p.position = { x: from.x + p.velocity.x * age, y: from.y + p.velocity.y * age, z: from.z + p.velocity.z * age };
  p.prevPosition = { x: p.position.x - p.velocity.x / 60, y: p.position.y - p.velocity.y / 60, z: p.position.z - p.velocity.z / 60 };
};

const refit = (weapons: { leftArm: WeaponId; rightArm: WeaponId; shoulder: WeaponId }): void => {
  const unit = config.units[0];
  if (!unit) return;
  const loadout = {
    ...unit.loadout,
    mounts: {
      leftArm: { weapon: weapons.leftArm, group: 0 as const },
      rightArm: { weapon: weapons.rightArm, group: 1 as const },
      shoulder: { weapon: weapons.shoulder, group: 2 as const },
    },
  };
  state.mechs[0] = createMech(0, { ...unit, loadout }, config.chassis[unit.loadout.chassis]);
  view.resetMechs();
};

const canvas = document.querySelector<HTMLCanvasElement>('#view');
const ui = document.querySelector<HTMLElement>('#ui');
if (!canvas || !ui) throw new Error('missing elements');
const view = new View(canvas, config, { ...FEEL });
const audio = new GameAudio(window, PUMPHOUSE_SCENE.pools);
const meter = new StatsMeter();
const listeners = new Set<() => void>();
let running = true;

const step = (): void => {
  state.tick++;
  for (const mech of state.mechs) {
    Object.assign(mech.prevPose, mech.pose, { position: { ...mech.pose.position } });
  }
  for (const drone of state.drones) {
    drone.prevPosition = { ...drone.position };
    drone.prevYaw = drone.yaw;
  }
  for (const p of state.projectiles) {
    if (!p.active) continue;
    p.prevPosition = { ...p.position };
    p.position = { x: p.position.x + p.velocity.x / 60, y: p.position.y + p.velocity.y / 60, z: p.position.z + p.velocity.z / 60 };
    p.age += 1 / 60;
    if (p.weapon === 'depthMortar') p.velocity.y -= 20 / 60;
    if (p.age > 2 || p.position.y < ground(p.position.x, p.position.z)) p.active = false;
  }
};

/** Draws one frame, `dt` seconds on. A dt of 0 holds the picture still. */
const frame = (dt: number): void => {
  view.handleEvents(events, state);
  audio.handle(events, state);
  events.clear();
  view.render(state, 1, dt);
  view.markAim(state, state.mechs[0]?.aimPoint ?? { x: 0, y: 0, z: 0 }, 1);
  audio.update(state, config.chassis.trawler.topSpeed, config.chassis.trawler.torsoTwistDeg * (Math.PI / 180));
  for (const listener of listeners) listener();
  const { calls, triangles } = view.renderer.info.render;
  meter.addFrame(performance.now(), calls, triangles);
};

const resize = (): void => {
  view.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  // Sizing clears the canvas, so a held picture is drawn again.
  if (!running) frame(0);
};
window.addEventListener('resize', resize);
resize();

const loop = (): void => {
  if (running) {
    step();
    frame(1 / 60);
  } else {
    // The HUD writes its text on its own clock, so it still gets its calls.
    for (const listener of listeners) listener();
  }
  requestAnimationFrame(loop);
};

const restart = (): void => {
  state = fresh();
  events.clear();
  view.resetMechs();
  audio.reset();
};

const game: Game = {
  get state() {
    return state;
  },
  stats: meter.stats,
  paused: false,
  setPaused: () => undefined,
  freeMouse: () => undefined,
  restart: () => Promise.resolve(restart()),
  tuning: { chassis: config.chassis.trawler, feel: { ...FEEL }, enemyActive: true },
  hud: { marks: view.marks, locked: true, muted: false, volume: 1, camera: 'chase', zoom: 1 },
  mission: PUMPHOUSE,
  pools: PUMPHOUSE_SCENE.pools,
  onFrame(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  onPauseChange: () => () => undefined,
};

const fake = {
  get state() {
    return state;
  },
  view,
  emit,
  addMech,
  addDrone,
  shoot,
  refit,
  restart,
  ground,
  weapons: WEAPONS,
  /** Holds the fake clock, so a script can step it itself. */
  hold(): void {
    running = false;
  },
  /** Advances `count` steps, drawing each. */
  advance(count: number): void {
    for (let i = 0; i < count; i++) {
      step();
      frame(1 / 60);
    }
  },
  redraw(): void {
    frame(0);
  },
};

declare global {
  interface Window {
    fake?: typeof fake;
  }
}

createRoot(ui).render(<App game={game} />);
window.fake = fake;
requestAnimationFrame(loop);
