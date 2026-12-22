import { FEEL, type FeelSpec } from './data/feel';
import { greyBox } from './data/testScene';
import { KeyboardInput } from './input/keyboard';
import { FixedLoop } from './loop';
import { createPhysics } from './physics/rapier';
import { View } from './render/view';
import { createCommands } from './sim/commands';
import { Sim } from './sim/sim';
import { type Stats, StatsMeter } from './stats';
import type { ChassisSpec, SimView } from './types';

/** Live values. Changing them takes effect on the next step or frame. */
export interface Tuning {
  /** The player's chassis. */
  readonly chassis: ChassisSpec;
  readonly feel: FeelSpec;
  /** Whether the enemy moves and shoots. */
  enemyActive: boolean;
}

/** What the UI and the smoke test may touch. */
export interface Game {
  /** Read it fresh each time: a restart replaces it. */
  readonly state: SimView;
  readonly stats: Readonly<Stats>;
  readonly paused: boolean;
  setPaused(paused: boolean): void;
  /** Starts the fight again with the current tuning. */
  restart(): Promise<void>;
  readonly tuning: Tuning;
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
  const config = greyBox(readSeed());
  const feel = { ...FEEL };
  let physics = await createPhysics();
  let sim = new Sim(physics, config);
  const view = new View(canvas, config, feel);
  const input = new KeyboardInput(window);
  const meter = new StatsMeter();
  const commands = [createCommands()];
  const player = commands[0] ?? createCommands();
  const listeners = new Set<() => void>();

  const loop = new FixedLoop(
    () => {
      input.sample(player);
      const start = performance.now();
      sim.step(commands);
      meter.addStep(performance.now() - start);
    },
    (alpha, dt) => {
      view.render(sim.state, alpha, loop.running ? Math.min(dt, 0.1) : 0);
      // Sound and effects will read the events here, before they're cleared.
      sim.events.clear();
    },
  );

  const resize = (): void => view.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  window.addEventListener('resize', resize);
  resize();

  const syncHidden = (): void => {
    loop.setHidden(document.hidden);
    input.release();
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
  const enemy = config.units.find((u) => u.pilot === 'slowGunner');
  if (!playerUnit) throw new Error('No player unit');
  const tuning: Tuning = {
    chassis: config.chassis[playerUnit.loadout.chassis],
    feel,
    get enemyActive() {
      return enemy?.pilot === 'slowGunner';
    },
    set enemyActive(active) {
      if (enemy) enemy.pilot = active ? 'slowGunner' : 'none';
    },
  };
  let restarting = false;

  return {
    get state() {
      return sim.state;
    },
    tuning,
    async restart() {
      if (restarting) return;
      restarting = true;
      try {
        const next = await createPhysics();
        const old = physics;
        // No await from here on, so no frame can see half of it.
        physics = next;
        sim = new Sim(next, config);
        view.resetMechs();
        old.dispose();
        input.release();
      } finally {
        restarting = false;
      }
    },
    stats: meter.stats,
    get paused() {
      return loop.paused;
    },
    setPaused(paused) {
      if (paused === loop.paused) return;
      loop.setPaused(paused);
      input.release();
      for (const listener of listeners) listener();
    },
    onPauseChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};
