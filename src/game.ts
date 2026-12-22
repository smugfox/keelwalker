import { CHASSIS } from './data/chassis';
import { FEEL } from './data/feel';
import { TEST_SCENE } from './data/testScene';
import { KeyboardInput } from './input/keyboard';
import { FixedLoop } from './loop';
import { createPhysics } from './physics/rapier';
import { View } from './render/view';
import { createCommands } from './sim/commands';
import { Sim } from './sim/sim';
import { type Stats, StatsMeter } from './stats';
import type { SimConfig, SimView } from './types';

/** What the UI and the smoke test may touch. */
export interface Game {
  readonly state: SimView;
  readonly stats: Readonly<Stats>;
  readonly paused: boolean;
  setPaused(paused: boolean): void;
  /** Called when the pause changes. Returns an unsubscribe function. */
  onPauseChange(listener: () => void): () => void;
}

/** `?seed=N`. Without it, every load gets a different seed. */
const readSeed = (): number => {
  const raw = new URLSearchParams(location.search).get('seed');
  const n = raw === null || raw === '' ? NaN : Number(raw);
  return Number.isFinite(n) ? n >>> 0 : crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
};

const greyBox = (seed: number): SimConfig => ({
  seed,
  scene: TEST_SCENE,
  units: [
    {
      team: 'player',
      loadout: { chassis: 'trawler', mounts: { leftArm: null, rightArm: null, shoulder: null }, paint: 'grey' },
      spawn: { x: 0, y: 0, z: 0 },
      yaw: 0,
      pilot: 'commands',
    },
  ],
  chassis: structuredClone(CHASSIS),
});

export const startGame = async (canvas: HTMLCanvasElement): Promise<Game> => {
  const physics = await createPhysics();
  const config = greyBox(readSeed());
  const sim = new Sim(physics, config);
  const view = new View(canvas, config, { ...FEEL });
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

  return {
    state: sim.state,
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
