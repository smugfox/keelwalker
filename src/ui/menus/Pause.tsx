import { MISSION_NAME } from './copy';
import { ControlsSheet, Footer, type KeyHandler, type MenuItem, SoundValue, useMenu } from './Menu';
import { clock } from './model';

interface Props {
  /** null on the test range. */
  mission: { wave: number; waves: number; health: number; max: number } | null;
  seconds: number;
  muted: boolean;
  onResume(): void;
  onRestart(): void;
  onLab(): void;
  onSound(): void;
  volume: number;
  /** ← quieter, → louder. */
  onVolume(direction: -1 | 1): void;
  onQuit(): void;
  keys: { current: KeyHandler | null };
}

/**
 * Pause: the frozen frame, dimmed, with the menu at the left and the keys at the right. Restart, lab
 * and quit ask first, in place. Clicks on the picture go through to the game, which resumes it.
 */
export const Pause = ({ mission, seconds, muted, volume, onResume, onRestart, onLab, onSound, onVolume, onQuit, keys }: Props) => {
  const items: MenuItem[] = [
    { id: 'resume', label: 'Resume', val: <span className="key">Esc</span>, onSelect: onResume },
    { id: 'restart', label: mission ? 'Restart mission' : 'Restart', ask: 'Restart? Enter again to confirm.', onSelect: onRestart },
    { id: 'lab', label: 'Mech lab', val: 'Ends the mission', ask: 'Mech lab? Enter again to confirm.', onSelect: onLab },
    {
      id: 'sound',
      label: 'Sound',
      val: (
        <>
          <SoundValue muted={muted} volume={volume} /> <span className="key">M</span>
        </>
      ),
      onSelect: onSound,
      onChange: onVolume,
      selects: true,
    },
    { id: 'quit', label: 'Quit to title', val: 'Ends the mission', ask: 'Quit? Enter again to confirm.', onSelect: onQuit },
  ];
  const { menu, onKey, asking } = useMenu(items);
  keys.current = (e) => {
    if (onKey(e)) return true;
    // Esc cancels a question first, in the menu. Otherwise Esc and P resume.
    if (e.code === 'Escape' || e.code === 'KeyP') {
      onResume();
      return true;
    }
    return false;
  };
  const place = mission ? `${MISSION_NAME} · wave ${Math.max(1, mission.wave)} of ${mission.waves}` : 'Test range';

  return (
    <div className="screen live pass">
      <div className="shade" />
      <div className="side">
        <div role="status">
          <h1>Paused</h1>
          <div className="sub">
            {place} · {clock(seconds)}
          </div>
        </div>
        {menu}
        {mission && (
          <>
            <div className="lbl">
              <span>Pumphouse</span>
              <span>
                <b>{Math.ceil(mission.health)}</b> / {mission.max}
              </span>
            </div>
            <div className="meter">
              <i style={{ width: `${(100 * Math.max(0, mission.health)) / Math.max(1, mission.max)}%` }} />
            </div>
          </>
        )}
        <div className="sub plain s13" style={{ marginTop: 12 }}>
          The mouse is free while paused. Resume takes it back.
        </div>
        <Footer keys={asking ? [['↑ ↓', 'move'], ['Enter', 'select'], ['Esc', 'cancel']] : [['↑ ↓', 'move'], ['Enter', 'select']]} />
      </div>
      <ControlsSheet closable={false} />
    </div>
  );
};
