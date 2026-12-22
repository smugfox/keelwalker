import { GameAudio } from './audio/audio';
import { FEEL, type FeelSpec } from './data/feel';
import { pumphouse } from './data/mission';
import { greyBox } from './data/testScene';
import { KeyboardInput, SIM_KEYS } from './input/keyboard';
import { MouseInput } from './input/mouse';
import { FixedLoop } from './loop';
import { createPhysics } from './physics/rapier';
import { type AimMarks, View } from './render/view';
import { createCommands } from './sim/commands';
import { Sim } from './sim/sim';
import { type Stats, StatsMeter } from './stats';
import type { BrinePool, ChassisSpec, MissionSpec, SimView } from './types';

/** Live values. Changing them takes effect on the next step or frame. */
export interface Tuning {
  /** The player's chassis. */
  readonly chassis: ChassisSpec;
  readonly feel: FeelSpec;
  /** Whether enemies move and shoot, and waves come. */
  enemyActive: boolean;
}

/** What the HUD reads besides the state. Updated in place. */
export interface HudFeed {
  readonly marks: AimMarks;
  /** The pointer is locked to the game. */
  readonly locked: boolean;
  readonly muted: boolean;
  readonly camera: 'chase' | 'cockpit';
  /** Magnification, 1 when not zoomed. */
  readonly zoom: number;
}

/** What the UI and the smoke test may touch. */
export interface Game {
  /** Read it fresh each time: a restart replaces it. */
  readonly state: SimView;
  readonly stats: Readonly<Stats>;
  readonly paused: boolean;
  setPaused(paused: boolean): void;
  /** Gives the mouse back without pausing. */
  freeMouse(): void;
  /** Starts the fight again with the current tuning. */
  restart(): Promise<void>;
  readonly tuning: Tuning;
  readonly hud: HudFeed;
  /** The mission being played, or null on the test range. Never changes. */
  readonly mission: MissionSpec | null;
  readonly pools: readonly BrinePool[];
  /** Called after each drawn frame. Returns an unsubscribe function. */
  onFrame(listener: () => void): () => void;
  /** Called when the pause changes. Returns an unsubscribe function. */
  onPauseChange(listener: () => void): () => void;
}

/** `?seed=N`. Without it, every load gets a different seed. */
const readSeed = (): number => {
  const raw = new URLSearchParams(location.search).get('seed');
  const n = raw === null || raw === '' ? NaN : Number(raw);
  return Number.isFinite(n) ? n >>> 0 : crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
};

export const startGame = async (canvas: HTMLCanvasElement): Promise<Game> => {
  // `?scene=range` is the test range: two standing targets and one slow enemy, with no mission.
  const query = new URLSearchParams(location.search);
  const autopilot = query.get('autopilot') === '1';
  const config = query.get('scene') === 'range' ? greyBox(readSeed()) : pumphouse(readSeed(), autopilot);
  const feel = { ...FEEL };
  let physics = await createPhysics();
  let sim = new Sim(physics, config);
  const view = new View(canvas, config, feel);
  const input = new KeyboardInput(window);
  const audio = new GameAudio(window, config.scene.pools);
  const mouse = new MouseInput(document, canvas, window, {
    onEngage: () => {
      engage();
      setPaused(false);
    },
    onLockLost: () => setPaused(true),
    // Magnified, the mouse slows to match, so the crosshair crosses the picture at the same speed.
    sensitivity: () => feel.mouseSensitivity / view.zoom,
  });
  /** The player's aim point before the latest step, so the crosshair can be drawn in between. */
  const prevAim = { x: 0, y: 0, z: 0 };
  const holdAim = (): void => {
    const aim = sim.state.mechs[0]?.aimPoint;
    if (!aim) return;
    prevAim.x = aim.x;
    prevAim.y = aim.y;
    prevAim.z = aim.z;
  };
  holdAim();
  const frameListeners = new Set<() => void>();
  const meter = new StatsMeter();
  const commands = [createCommands()];
  const player = commands[0] ?? createCommands();
  const listeners = new Set<() => void>();

  const loop = new FixedLoop(
    () => {
      input.sample(player);
      mouse.sample(player);
      holdAim();
      const start = performance.now();
      sim.step(commands);
      meter.addStep(performance.now() - start);
    },
    (alpha, dt) => {
      // Effects, shake and sound read the events once, before they're cleared.
      view.handleEvents(sim.events, sim.state);
      audio.handle(sim.events, sim.state);
      sim.events.clear();
      view.setZoom(input.zoom);
      view.render(sim.state, alpha, loop.running ? Math.min(dt, 0.1) : 0);
      view.markAim(sim.state, prevAim, alpha);
      audio.setInside(view.cameraMode === 'cockpit');
      audio.update(sim.state, tuning.chassis.topSpeed, tuning.chassis.torsoTwistDeg * (Math.PI / 180));
      for (const listener of frameListeners) listener();
    },
  );

  const resize = (): void => view.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  window.addEventListener('resize', resize);
  resize();

  const syncHidden = (): void => {
    loop.setHidden(document.hidden);
    input.release();
    mouse.release();
    audio.setActive(!document.hidden && !loop.paused);
    meter.restart();
  };
  document.addEventListener('visibilitychange', syncHidden);
  syncHidden();

  // Asks for the next frame last, so an error stops the game instead of repeating 60 times a second.
  const tick = (now: number): void => {
    loop.frame(now);
    const { calls, triangles } = view.renderer.info.render;
    meter.addFrame(now, calls, triangles);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  const playerUnit = config.units[0];
  if (!playerUnit) throw new Error('No player unit');
  // The enemy waits until someone has taken the controls.
  let enemyOn = true;
  let engaged = autopilot;
  const orderEnemy = (): void => {
    config.enemiesActive = enemyOn && engaged;
  };
  orderEnemy();
  const engage = (): void => {
    engaged = true;
    orderEnemy();
  };
  const tuning: Tuning = {
    chassis: config.chassis[playerUnit.loadout.chassis],
    feel,
    get enemyActive() {
      return enemyOn;
    },
    set enemyActive(active) {
      enemyOn = active;
      orderEnemy();
    },
  };
  let restarting = false;

  const setPaused = (paused: boolean): void => {
    if (paused === loop.paused) return;
    loop.setPaused(paused);
    input.release();
    mouse.release();
    if (paused) mouse.unlock();
    audio.setActive(!paused && !document.hidden);
    for (const listener of listeners) listener();
  };

  const restart = async (): Promise<void> => {
    if (restarting) return;
    restarting = true;
    try {
      const next = await createPhysics();
      const old = physics;
      // No await from here on, so no frame can see half of it.
      physics = next;
      sim = new Sim(next, config);
      view.resetMechs();
      audio.reset();
      holdAim();
      old.dispose();
    } finally {
      restarting = false;
    }
  };

  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (SIM_KEYS.has(e.code)) engage();
    if (e.code === 'KeyR') restart().catch((error: unknown) => console.error(error));
    else if (e.code === 'KeyV') view.toggleCamera();
    else if (e.code === 'KeyM') audio.toggleMute();
  });

  const hud: HudFeed = {
    marks: view.marks,
    get locked() {
      return mouse.locked;
    },
    get muted() {
      return audio.muted;
    },
    get camera() {
      return view.cameraMode;
    },
    get zoom() {
      return view.zoom;
    },
  };

  return {
    get state() {
      return sim.state;
    },
    tuning,
    restart,
    hud,
    mission: config.mission,
    pools: config.scene.pools,
    onFrame(listener) {
      frameListeners.add(listener);
      return () => frameListeners.delete(listener);
    },
    stats: meter.stats,
    get paused() {
      return loop.paused;
    },
    setPaused,
    freeMouse: () => mouse.unlock(),
    onPauseChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};
