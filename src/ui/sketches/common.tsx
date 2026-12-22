import { type CSSProperties, type ReactNode, type RefObject, useEffect, useRef } from 'react';
import type { Game } from '../../game';
import type { PartId } from '../../types';
import { WEAPON_ROWS } from '../hudWriter';
import { createLive } from './live';
import './common.css';

/** Starts the writers for a sketch. React renders it once. */
export const useLive = (game: Game): RefObject<HTMLDivElement | null> => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => (ref.current ? game.onFrame(createLive(ref.current, game)) : undefined), [game]);
  return ref;
};

/** The two crosshair marks and the notice. Every sketch keeps these as they are in the real HUD. */
export const Marks = () => (
  <>
    <div className="mark" data-id="dot">
      <div className="dot" />
    </div>
    <div className="mark" data-id="ring">
      <div className="ring" />
    </div>
    <div className="notice" data-id="notice" data-testid="notice" />
    <LockBox />
  </>
);

/** Corners round a target while a lock builds, a whole frame and the word once it holds. */
export const LockBox = () => (
  <div className="lockbox" data-id="lockbox" data-testid="lockbox">
    <div className="lockbox-frame">
      <i />
      <i />
      <i />
      <i />
    </div>
    <b data-id="lockbox-text" />
  </div>
);

const CELLS: readonly (readonly [PartId, string, string])[] = [
  ['leftArm', 'L ARM', 'la'],
  ['hull', 'HULL', 'hu'],
  ['rightArm', 'R ARM', 'ra'],
  ['leftLeg', 'L LEG', 'll'],
  ['rightLeg', 'R LEG', 'rl'],
];

const vars = (values: Record<string, string>): CSSProperties => values as CSSProperties;

/**
 * Part damage laid out like the machine: arms either side of the hull, legs under it. Each cell
 * has the plating and frame numbers and a bar for each, so no state is told by color alone.
 */
export const PartCells = ({ side }: { side: 'self' | 'target' }) => (
  <div className="cells" data-id={`${side}-table`}>
    {CELLS.map(([part, name, area]) => (
      <div
        key={part}
        className="cell"
        style={vars({ gridArea: area, '--p': `var(--${side}-${part}-p, 1)`, '--f': `var(--${side}-${part}-f, 1)` })}
      >
        <span className="cell-name">{name}</span>
        <span className="cell-nums">
          <b data-id={`${side}-${part}-plating`} />
          <i data-id={`${side}-${part}-frame`} />
        </span>
        <span className="cell-bar plating" />
        <span className="cell-bar frame" />
      </div>
    ))}
  </div>
);

/** One element per weapon, filled in by the writers. `children` lays out one row. */
export const Weapons = ({ children }: { children: (index: number) => ReactNode }) => (
  <>
    {Array.from({ length: WEAPON_ROWS }, (_, i) => (
      <div key={i} className="weapon" data-id={`weapon-${i}`} data-weapon={i}>
        {children(i)}
      </div>
    ))}
  </>
);

const marks = (count: number, kind: string, className: string) =>
  Array.from({ length: count }, (_, i) => (
    <span key={`${kind}${i}`} className={className} {...{ [`data-${kind}`]: i }} style={{ display: 'none' }} />
  ));

/** Radar marks. The parent is the scope: its middle is you, up is your view. */
export const Blips = () => (
  <>
    {marks(3, 'pool', 'radar-pool')}
    <span className="radar-station" data-station="" style={{ display: 'none' }} />
    {marks(8, 'blip', 'blip')}
    {marks(16, 'drone', 'drone-blip')}
  </>
);
