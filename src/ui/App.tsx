import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Game } from '../game';
import { DebugOverlay } from './DebugOverlay';
import { TuningPanel } from './TuningPanel';
import { Hud } from './Hud';

const HELP = [
  'W/S throttle', 'A/D turn', 'X stop', 'C center legs', 'mouse aim', 'LMB/1 and RMB/2 fire', 'F flush',
  'O override', 'V camera', 'R restart', 'M sound', 'Esc free mouse', 'P pause', 'F3 stats', 'F4 tuning',
];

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
      <Hud game={game} />
      {debug && <DebugOverlay stats={game.stats} />}
      <TuningPanel game={game} />
      {paused && (
        <div className="paused" role="status">
          Paused, and your mouse is free. Click the game to resume.
        </div>
      )}
      <div className="help">
        {HELP.map((item) => (
          <span key={item}>{item}</span>
        ))}
      </div>
    </>
  );
};
