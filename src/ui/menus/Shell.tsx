import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { STEP_HZ } from '../../data/sim';
import { VOLUME } from '../../data/sound';
import type { GameControl } from '../../game';
import { sustainedFire } from '../../sim/sustained';
import type { Difficulty, Loadout } from '../../types';
import { App } from '../App';
import { Lab } from './Lab';
import type { KeyHandler } from './Menu';
import { browserStorage, saveLoadout, saveVolume } from './model';
import { Pause } from './Pause';
import { type EndParts, Results } from './Results';
import { Title } from './Title';
import './menus.css';

export type Screen = 'title' | 'lab' | 'game' | 'results';

/** Seconds from the end of a mission to its results, so the last moment is seen first. */
const RESULTS_DELAY_MS = 2000;

interface Ended {
  tally: NonNullable<ReturnType<GameControl['tally']>>;
  destroyedInWave: number | null;
  parts: EndParts | null;
  fireTime: number | null;
}

const blur = (): void => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
};

/**
 * Which screen is up, and the one keyboard listener that serves them all: title, lab, the game with
 * its pause screen, and results. The HUD runs under pause and results.
 */
export const Shell = ({ game, start }: { game: GameControl; start: Screen }) => {
  const [screen, setScreen] = useState<Screen>(start);
  const [labFrom, setLabFrom] = useState<'title' | 'results' | 'pause'>('title');
  /** The last loadout that could launch: what is saved, shown on the title and launched. */
  const [saved, setSaved] = useState<Loadout>(() => game.loadout);
  /** What the lab is editing. May be over payload or empty. */
  const [working, setWorking] = useState<Loadout>(() => game.loadout);
  const [difficulty, setDifficulty] = useState<Difficulty>(() => game.difficulty);
  const [ended, setEnded] = useState<Ended | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const paused = useSyncExternalStore(game.onPauseChange, () => game.paused);
  const titleKeys = useRef<KeyHandler | null>(null);
  const labKeys = useRef<KeyHandler | null>(null);
  const pauseKeys = useRef<KeyHandler | null>(null);
  const resultsKeys = useRef<KeyHandler | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (start === 'title') game.setTitleCamera(true);
  }, [game, start]);

  const resume = (): void => {
    pauseKeys.current = null;
    // Only from a key press or a click: the browser allows pointer lock then.
    game.takeMouse();
    game.setPaused(false);
    blur();
  };

  const toTitle = (): void => {
    setScreen('title');
    setEnded(null);
    game.setMenu(true);
    game.setSuspended(false);
    game.setPaused(true);
    game.setTitleCamera(true);
    game.setup(saved, difficulty).catch((e: unknown) => console.error(e));
  };

  /** The results of the mission that just ended, or null if it hasn't ended. */
  const readEnd = (): Ended | null => {
    const phase = game.state.mission.phase;
    if (phase !== 'won' && phase !== 'lost') return null;
    const tally = game.tally();
    if (!tally) return null;
    const me = game.state.mechs[0];
    return {
      tally,
      destroyedInWave: me && !me.alive ? Math.max(1, game.state.mission.wave) : null,
      parts: me ? structuredClone(me.parts) : null,
      fireTime: sustainedFire(game.loadout).secondsToShutdown,
    };
  };

  const toLab = (from: 'title' | 'results' | 'pause'): void => {
    // Opened from pause after the mission ended, before its results came up: Back goes to those results.
    if (from === 'pause') {
      const end = readEnd();
      if (end) {
        setEnded(end);
        from = 'results';
      }
    }
    setLabFrom(from);
    setScreen('lab');
    game.setMenu(true);
    game.setPaused(true);
    game.setSuspended(true);
  };

  const launch = (loadout: Loadout): void => {
    if (busy.current) return;
    busy.current = true;
    game.takeMouse();
    game.setSuspended(false);
    game
      .setup(loadout, difficulty)
      .then(() => {
        setEnded(null);
        game.launch();
        setScreen('game');
        blur();
      })
      .catch((e: unknown) => console.error(e))
      .finally(() => {
        busy.current = false;
      });
  };

  const retry = (): void => {
    if (busy.current) return;
    busy.current = true;
    game.takeMouse();
    game
      .restart()
      .then(() => {
        setEnded(null);
        game.launch();
        setScreen('game');
        blur();
      })
      .catch((e: unknown) => console.error(e))
      .finally(() => {
        busy.current = false;
      });
  };

  // Results come up a little after the mission ends.
  useEffect(() => {
    if (screen !== 'game' || !game.mission) return undefined;
    let timer = 0;
    let endedState: GameControl['state'] | null = null;
    const off = game.onFrame(() => {
      // A restart within the delay starts a new mission on the same screen: drop the old end.
      if (timer && game.state !== endedState) {
        clearTimeout(timer);
        timer = 0;
      }
      const phase = game.state.mission.phase;
      if (timer || (phase !== 'won' && phase !== 'lost')) return;
      endedState = game.state;
      timer = window.setTimeout(() => {
        timer = 0;
        const now = game.state.mission.phase;
        if (game.state !== endedState || (now !== 'won' && now !== 'lost')) return;
        const end = readEnd();
        if (!end) return;
        setEnded(end);
        setScreen('results');
        game.setMenu(true);
        game.setPaused(true);
        blur();
      }, RESULTS_DELAY_MS);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [game, screen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // The tuning panel's fields keep their own keys.
      if (e.target instanceof HTMLInputElement) return;
      // The game toggles sound on M from any screen; redraw so Title and Pause show it.
      if (e.code === 'KeyM' && !e.repeat) redraw();
      let used = false;
      if (screen === 'game') {
        if (!game.paused) {
          if (!e.repeat && (e.code === 'Escape' || e.code === 'KeyP')) {
            pauseKeys.current = null;
            game.setPaused(true);
          }
          return;
        }
        if (pauseKeys.current) used = pauseKeys.current(e);
        else if (!e.repeat && (e.code === 'Escape' || e.code === 'KeyP')) {
          // Paused this very moment, before the pause screen is up: a second press resumes.
          resume();
          used = true;
        }
      } else if (screen === 'title') used = titleKeys.current?.(e) ?? false;
      else if (screen === 'lab') used = labKeys.current?.(e) ?? false;
      else used = resultsKeys.current?.(e) ?? false;
      if (used) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const toggleSound = (): void => {
    game.toggleMute();
    redraw();
  };
  const changeVolume = (direction: -1 | 1): void => {
    const next = Math.round((game.hud.volume + direction * VOLUME.step) * 10) / 10;
    game.setVolume(Math.min(1, Math.max(0, next)));
    saveVolume(browserStorage(), game.hud.volume);
    redraw();
  };
  const mission = game.mission
    ? {
        wave: game.state.mission.wave,
        waves: game.mission.waves.length,
        health: game.state.mission.objectiveHealth,
        max: game.state.mission.objectiveMaxHealth,
      }
    : null;

  return (
    <>
      {(screen === 'game' || screen === 'results') && <App game={game} />}
      <div className="kwm">
        {screen === 'title' && (
          <Title
            loadout={saved}
            difficulty={difficulty}
            muted={game.hud.muted}
            volume={game.hud.volume}
            onVolume={changeVolume}
            onLaunch={() => launch(saved)}
            onLab={() => toLab('title')}
            onDifficulty={setDifficulty}
            onSound={toggleSound}
            keys={titleKeys}
          />
        )}
        {screen === 'lab' && (
          <Lab
            loadout={working}
            onChange={(l) => {
              setWorking(l);
              // Only a loadout that could launch is kept. The last good one stays saved meanwhile.
              if (saveLoadout(browserStorage(), l)) setSaved(l);
            }}
            onBack={() => {
              if (labFrom === 'results' && ended) {
                setScreen('results');
                game.setSuspended(false);
              } else toTitle();
            }}
            onLaunch={() => launch(working)}
            keys={labKeys}
          />
        )}
        {screen === 'game' && paused && (
          <Pause
            mission={mission}
            seconds={game.state.tick / STEP_HZ}
            muted={game.hud.muted}
            volume={game.hud.volume}
            onVolume={changeVolume}
            onResume={resume}
            onRestart={() => {
              game.takeMouse();
              game
                .restart()
                .then(() => game.setPaused(false))
                .catch((e: unknown) => console.error(e));
              blur();
            }}
            onLab={() => toLab('pause')}
            onSound={toggleSound}
            onQuit={toTitle}
            keys={pauseKeys}
          />
        )}
        {screen === 'results' && ended && (
          <Results
            tally={ended.tally}
            destroyedInWave={ended.destroyedInWave}
            waves={game.mission?.waves.length ?? 3}
            difficulty={game.difficulty}
            parts={ended.parts}
            fireTime={ended.fireTime}
            onRetry={retry}
            onLab={() => toLab('results')}
            onTitle={toTitle}
            keys={resultsKeys}
          />
        )}
      </div>
    </>
  );
};
