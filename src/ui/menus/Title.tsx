import { useState } from 'react';
import { CHASSIS } from '../../data/chassis';
import { WEAPONS } from '../../data/weapons';
import type { Difficulty, Loadout } from '../../types';
import { DIFFICULTIES, DIFFICULTY_NAME, MISSION_NAME, MOUNT_NAME, MOUNTS } from './copy';
import { ControlsSheet, Footer, type KeyHandler, type MenuItem, SoundValue, StepArrow, useMenu } from './Menu';
import { bonus, fireFigure, readout } from './model';

interface Props {
  loadout: Loadout;
  difficulty: Difficulty;
  muted: boolean;
  onLaunch(): void;
  onLab(): void;
  onDifficulty(d: Difficulty): void;
  onSound(): void;
  volume: number;
  /** ← quieter, → louder. */
  onVolume(direction: -1 | 1): void;
  keys: { current: KeyHandler | null };
}

/** Your mech, as it will launch. Also used nowhere else, so kept here. */
const YourMech = ({ loadout }: { loadout: Loadout }) => {
  const r = readout(loadout);
  const fire = fireFigure(r.fire);
  const spec = CHASSIS[loadout.chassis];
  return (
    <>
      <div className="lbl">
        <span>Your mech</span>
        <span>Change it in the lab</span>
      </div>
      <div className="kv">
        <span className="k">Chassis</span>
        <span>{spec.name}</span>
        <span className="dim">{spec.mass} t</span>
        {MOUNTS.map((m) => {
          const fit = loadout.mounts[m];
          return [
            <span key={`${m}k`} className="k">{MOUNT_NAME[m]}</span>,
            <span key={`${m}w`} className={fit ? undefined : 'dim'}>{fit ? WEAPONS[fit.weapon].name : 'Empty'}</span>,
            <span key={`${m}g`} className="dim">{fit ? `grp ${fit.group + 1}` : ''}</span>,
          ];
        })}
        <span className="k">Plating</span>
        <span>{bonus(r.check.bonusPlating)}</span>
        <span />
        <span className="k">Fire time</span>
        <span>{fire.figure}</span>
        <span className="dim">{r.fire?.secondsToShutdown !== null && r.fire ? 'to shutdown' : ''}</span>
      </div>
    </>
  );
};

/** The title: a column over the Pumphouse, paused at its first step, seen by the photo camera. */
export const Title = ({ loadout, difficulty, muted, volume, onLaunch, onLab, onDifficulty, onSound, onVolume, keys }: Props) => {
  const [controls, setControls] = useState(false);
  const step = (d: -1 | 1): void => {
    const i = DIFFICULTIES.indexOf(difficulty);
    onDifficulty(DIFFICULTIES[(i + d + DIFFICULTIES.length) % DIFFICULTIES.length] ?? 'normal');
  };
  const items: MenuItem[] = [
    {
      id: 'launch',
      label: `Launch: ${MISSION_NAME}`,
      val: (focused) => (focused ? <span className="key">Enter</span> : null),
      onSelect: onLaunch,
    },
    { id: 'lab', label: 'Mech lab', onSelect: onLab },
    {
      id: 'difficulty',
      label: 'Difficulty',
      val: (
        <>
          <StepArrow direction={-1} /> <b>{DIFFICULTY_NAME[difficulty]}</b> <StepArrow direction={1} />
        </>
      ),
      onSelect: () => step(1),
      onChange: step,
    },
    { id: 'controls', label: 'Controls', val: controls ? 'Open' : null, onSelect: () => setControls((o) => !o) },
    { id: 'sound', label: 'Sound', val: <SoundValue muted={muted} volume={volume} />, onSelect: onSound, onChange: onVolume, selects: true },
  ];
  const { menu, onKey } = useMenu(items);
  keys.current = (e) => {
    if (controls && e.code === 'Escape') {
      setControls(false);
      return true;
    }
    return onKey(e);
  };

  return (
    <div className="screen live">
      {controls && <div className="shade" onMouseDown={() => setControls(false)} />}
      <div className="side">
        <h1 className="wide">Keelwalker</h1>
        <div className="sub plain">Mech combat sim. Prototype.</div>
        {menu}
        <YourMech loadout={loadout} />
        <Footer keys={[['↑ ↓', 'move'], ['Enter', 'select'], ['← →', 'change']]} />
      </div>
      {controls && <ControlsSheet closable />}
    </div>
  );
};
