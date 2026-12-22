import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Game } from '../game';
import { DebugOverlay } from './DebugOverlay';
import { TuningPanel } from './TuningPanel';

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
      {debug && <DebugOverlay stats={game.stats} />}
      <TuningPanel game={game} />
      {paused && (
        <div className="paused" role="status">
          Paused. Press P or Esc to resume.
        </div>
      )}
      <div className="help">W/S throttle · A/D turn · X stop · P pause · F3 stats</div>
    </>
  );
};
