import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Game } from '../game';
import { readLook } from '../render/world/lookId';
import { DebugOverlay } from './DebugOverlay';
import { TuningPanel } from './TuningPanel';
import { Hud } from './Hud';
import { SKETCHES } from './sketches';

const HELP = [
  'W/S throttle', 'A/D turn', 'X stop', 'C center legs', 'mouse aim', 'LMB/1, RMB/2 and MMB/3/Q fire', 'Shift zoom', 'F flush',
  'O override', 'V camera', 'R restart', 'M sound', 'Esc free mouse', 'P pause', 'F3 stats', 'F4 tuning',
];

/** The look's own HUD stands in for the plain one, which `?look=grey` brings back. */
const look = readLook();
const Sketch = look ? SKETCHES[look] : null;

export const App = ({ game }: { game: Game }) => {
  const [debug, setDebug] = useState(false);
  const paused = useSyncExternalStore(game.onPauseChange, () => game.paused);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.repeat) return;
      if (e.code === 'F3') {
        // Otherwise the browser opens its find bar.
        e.preventDefault();
        setDebug((on) => !on);
      } else if (e.code === 'Escape' || e.code === 'KeyP') {
        game.setPaused(!game.paused);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [game]);

  return (
    <>
      {Sketch ? <Sketch game={game} /> : <Hud game={game} />}
      {debug && <DebugOverlay stats={game.stats} />}
      <TuningPanel game={game} />
      {paused && (
        <div className="paused" role="status">
          Paused, and your mouse is free. Click the game to resume.
        </div>
      )}
      {(!Sketch || paused) && (
        <div className="help">
          {HELP.map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>
      )}
    </>
  );
};
