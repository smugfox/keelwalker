import { GameAudio } from './audio/audio';
import { FEEL, type FeelSpec } from './data/feel';
import { MIN_FRAME_MS } from './data/render';
import { pumphouse } from './data/mission';
import { greyBox } from './data/testScene';
import { KeyboardInput, SIM_KEYS } from './input/keyboard';
import { MouseInput } from './input/mouse';
import { FixedLoop } from './loop';
import { createPhysics } from './physics/rapier';
import { ResolutionGovernor } from './render/resolution';
import { type AimMarks, View } from './render/view';
import { createCommands } from './sim/commands';
import { Sim } from './sim/sim';
import { MissionTallyCounter } from './sim/tally';
import { type Stats, StatsMeter } from './stats';
import type { BrinePool, ChassisSpec, Difficulty, Loadout, MissionSpec, MissionTally, SimConfig, SimView, UnitSpec } from './types';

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
  /** 0 to 1. */
  readonly volume: number;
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

/** What the title, lab, pause and results screens drive. */
export interface GameControl extends Game {
  readonly loadout: Loadout;
  readonly difficulty: Difficulty;
  /** Builds a fresh mission with this mech and difficulty. Pause is left as it is. */
  setup(loadout: Loadout, difficulty: Difficulty): Promise<void>;
  /** Hands the controls to the player: cockpit view, enemies on, no pause. Call `takeMouse` first, from the key press. */
  launch(): void;
  /** Asks for pointer lock. Only works from a click or key press. */
  takeMouse(): void;
  /** A menu has the keyboard: R, V and the drive keys do nothing in the game. */
  setMenu(open: boolean): void;
  /** Stops drawing and stepping, for while the lab covers the screen. */
  setSuspended(suspended: boolean): void;
  /** The title's fixed photo camera on the player's mech, or the normal one. */
  setTitleCamera(on: boolean): void;
  toggleMute(): void;
  /** 0 to 1. Unmutes, so a change is heard. */
  setVolume(volume: number): void;
  /** The results of the mission so far, or null on the test range. */
  tally(): MissionTally | null;
}

/** Starting options. Without them the game plays at once with the default mech, as it always has. */
export interface GameOptions {
  loadout?: Loadout;
  difficulty?: Difficulty;
  /** Start paused, behind a menu. */
  menu?: boolean;
  /** 0 to 1. */
  volume?: number;
}

/** The title's photo camera, from docs/ART.md, "Title". */
const TITLE_PHOTO = { focus: 0, az: 35, dist: 34, height: 2.5, lookAt: 7, fov: 38 } as const;

/** `?seed=N`. Without it, every load gets a different seed. */
const readSeed = (): number => {
  const raw = new URLSearchParams(location.search).get('seed');
  const n = raw === null || raw === '' ? NaN : Number(raw);
  return Number.isFinite(n) ? n >>> 0 : crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
};

export const startGame = async (canvas: HTMLCanvasElement, options: GameOptions = {}): Promise<GameControl> => {
  // `?scene=range` is the test range: two standing targets and one slow enemy, with no mission.
  const query = new URLSearchParams(location.search);
  const autopilot = query.get('autopilot') === '1';
  const base = query.get('scene') === 'range' ? greyBox(readSeed()) : pumphouse(readSeed(), autopilot);
  // A copy whose player unit and difficulty the lab and title can change between missions.
  const units: UnitSpec[] = base.units.map((u) => ({ ...u }));
  const config: SimConfig = { ...base, units };
  const you = units[0];
  if (you && options.loadout) you.loadout = options.loadout;
  if (options.difficulty) config.difficulty = options.difficulty;
  let menu = options.menu === true;
  let suspended = false;
  const feel = { ...FEEL };
  let physics = await createPhysics();
  let sim = new Sim(physics, config);
  const view = new View(canvas, config, feel);
  const input = new KeyboardInput(window);
  const audio = new GameAudio(window, config.scene.pools);
  if (options.volume !== undefined) audio.setVolume(options.volume);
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
  let tally = config.mission ? new MissionTallyCounter(sim.state) : null;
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
      tally?.add(sim.events, sim.state);
      sim.events.clear();
      view.setZoom(input.zoom);
      view.render(sim.state, alpha, loop.running ? Math.min(dt, 0.1) : 0);
      view.markAim(sim.state, prevAim, alpha);
      audio.setInside(view.cameraMode === 'cockpit');
      audio.update(sim.state, tuning.chassis.topSpeed, tuning.chassis.torsoTwistDeg * (Math.PI / 180));
      for (const listener of frameListeners) listener();
    },
  );

  const resolution = new ResolutionGovernor();
  const showResolution = (): void => {
    meter.stats.pixelRatio = resolution.ratio;
    // As three sizes the canvas.
    meter.stats.drawWidth = Math.floor(window.innerWidth * resolution.ratio);
    meter.stats.drawHeight = Math.floor(window.innerHeight * resolution.ratio);
  };
  const resize = (): void => {
    view.resize(window.innerWidth, window.innerHeight, resolution.setViewport(window.innerWidth, window.innerHeight, window.devicePixelRatio));
    showResolution();
  };
  window.addEventListener('resize', resize);
  resize();

  const syncHidden = (): void => {
    loop.setHidden(document.hidden || suspended);
    input.release();
    mouse.release();
    audio.setActive(!document.hidden && !loop.paused);
    meter.restart();
    resolution.restart();
  };
  document.addEventListener('visibilitychange', syncHidden);
  syncHidden();

  let lastFrame = -1;
  // Asks for the next frame last, so an error stops the game instead of repeating 60 times a second.
  const tick = (now: number): void => {
    if (suspended) {
      lastFrame = -1;
      requestAnimationFrame(tick);
      return;
    }
    // On a fast screen, wait for the next refresh: an even 60 beats an uneven 80.
    if (lastFrame >= 0 && now - lastFrame < MIN_FRAME_MS) {
      requestAnimationFrame(tick);
      return;
    }
    loop.frame(now);
    if (lastFrame >= 0 && resolution.frame(now - lastFrame)) {
      view.setPixelRatio(resolution.ratio);
      showResolution();
    }
    lastFrame = now;
    const { calls, triangles } = view.renderer.info.render;
    meter.addFrame(now, calls, triangles);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  const playerUnit = config.units[0];
  if (!playerUnit) throw new Error('No player unit');
  // The enemy waits until someone has taken the controls.
  let enemyOn = true;
  let engaged = autopilot && !menu;
  const orderEnemy = (): void => {
    config.enemiesActive = enemyOn && engaged;
  };
  orderEnemy();
  const engage = (): void => {
    engaged = true;
    orderEnemy();
  };
  const tuning: Tuning = {
    get chassis() {
      return config.chassis[playerUnit.loadout.chassis];
    },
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
      tally = config.mission ? new MissionTallyCounter(sim.state) : null;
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
    if (e.code === 'KeyM') audio.toggleMute();
    // A menu or the pause screen has the keyboard.
    if (menu || loop.paused) return;
    if (SIM_KEYS.has(e.code)) engage();
    if (e.code === 'KeyR') restart().catch((error: unknown) => console.error(error));
    else if (e.code === 'KeyV') view.toggleCamera();
  });

  const hud: HudFeed = {
    marks: view.marks,
    get locked() {
      return mouse.locked;
    },
    get muted() {
      return audio.muted;
    },
    get volume() {
      return audio.volume;
    },
    get camera() {
      return view.cameraMode;
    },
    get zoom() {
      return view.zoom;
    },
  };

  if (menu) setPaused(true);

  return {
    get state() {
      return sim.state;
    },
    get loadout() {
      return playerUnit.loadout;
    },
    get difficulty() {
      return config.difficulty;
    },
    async setup(loadout, difficulty) {
      playerUnit.loadout = loadout;
      config.difficulty = difficulty;
      await restart();
    },
    launch() {
      window.kwPhoto = null;
      menu = false;
      view.setCameraMode('cockpit');
      engage();
      setPaused(false);
    },
    takeMouse: () => mouse.requestLock(),
    setMenu(open) {
      menu = open;
      if (open) input.release();
    },
    setSuspended(on) {
      suspended = on;
      // Nothing is drawn meanwhile, so the next frame has nothing to measure from.
      loop.setHidden(on || document.hidden);
    },
    setTitleCamera(on) {
      window.kwPhoto = on ? { ...TITLE_PHOTO } : null;
    },
    toggleMute: () => audio.toggleMute(),
    setVolume(volume) {
      if (audio.muted) audio.toggleMute();
      audio.setVolume(volume);
    },
    tally: () => tally?.tally() ?? null,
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
