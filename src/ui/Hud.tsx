import { useEffect, useRef } from 'react';
import { HEAT } from '../data/rules';
import type { Game } from '../game';
import { PART_ROWS, WEAPON_ROWS, createHudWriter } from './hudWriter';
import { LockBox } from './sketches/common';
import './hud.css';

const Parts = ({ side }: { side: 'self' | 'target' }) => (
  <table data-id={`${side}-table`}>
    <thead>
      <tr>
        <th scope="col">Part</th>
        <th scope="col">Plating</th>
        <th scope="col">Frame</th>
      </tr>
    </thead>
    <tbody>
      {PART_ROWS.map(([part, name]) => (
        <tr key={part}>
          <th scope="row">{name}</th>
          <td data-id={`${side}-${part}-plating`} data-testid={`${side}-${part}-plating`} />
          <td data-id={`${side}-${part}-frame`} />
        </tr>
      ))}
    </tbody>
  </table>
);

/** A top-down dial. The wedge is the view and stays put, the pair of feet turns with the legs. */
const LegsDial = () => (
  <svg className="dial" viewBox="-50 -50 100 100" role="img" aria-label="Leg direction against the view">
    <circle r="47" className="dial-face" />
    <path d="M0 0 L-24 -40 A47 47 0 0 1 24 -40 Z" className="dial-view" />
    <g data-id="legs">
      <path d="M-20 -8 L-13 -18 L-6 -8 V20 H-20 Z" className="dial-foot" />
      <path d="M6 -8 L13 -18 L20 -8 V20 H6 Z" className="dial-foot" />
      <path d="M0 -46 L9 -31 H3 V-12 H-3 V-31 H-9 Z" className="dial-arrow" />
    </g>
  </svg>
);

/** Rendered once. Everything that changes is written into it after each frame. */
export const Hud = ({ game }: { game: Game }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => (ref.current ? game.onFrame(createHudWriter(ref.current, game)) : undefined), [game]);

  return (
    <div ref={ref} className="hud">
      <div className="mark" data-id="dot">
        <div className="dot" />
      </div>
      <div className="mark" data-id="ring">
        <div className="ring" />
      </div>
      <div className="notice" data-id="notice" data-testid="notice" />
      <LockBox />

      <section className="panel mission">
        <div data-id="objective" data-testid="objective" />
        <div data-id="structure">
          Pumphouse <b data-id="objective-health" data-testid="objective-health" />
        </div>
        <div data-id="wave" data-testid="wave" />
        <div data-id="wave-status" data-testid="wave-status" />
        <div data-id="repairing" data-testid="repairing" />
        <div data-id="brine" data-testid="brine" />
        <strong data-id="alarm" data-testid="alarm" />
        <strong data-id="threat" data-testid="threat" />
      </section>

      <div className="corner left">
        <section className="panel drive">
          <LegsDial />
          <div>
            <div>
              LEGS <b data-id="legs-text" data-testid="legs" />
            </div>
            <div>
              THROTTLE <b data-id="throttle" />
            </div>
            <div className="bar">
              <i data-id="throttle-fill" />
            </div>
            <div>
              SPEED <b data-id="speed" />
            </div>
            <div data-id="view" data-testid="view" />
            <div data-id="mute" />
          </div>
        </section>
        <section className="panel">
          <h2>YOU</h2>
          <Parts side="self" />
        </section>
      </div>

      <section className="panel systems">
        <div>
          HEAT <b data-id="heat" data-testid="heat" /> <strong data-id="heat-word" />
        </div>
        <div className="bar heat">
          <i data-id="heat-fill" />
          <u style={{ left: `${(HEAT.warningAt / HEAT.max) * 100}%` }} />
        </div>
        <div>
          COOLANT <b data-id="coolant" />
        </div>
        <table className="weapons">
          <tbody>
            {Array.from({ length: WEAPON_ROWS }, (_, i) => (
              <tr key={i} data-id={`weapon-${i}`}>
                <td data-id={`weapon-${i}-key`} />
                <th scope="row" data-id={`weapon-${i}-name`} />
                <td data-id={`weapon-${i}-state`} data-testid={`weapon-${i}-state`} />
                <td data-id={`weapon-${i}-ammo`} />
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel target">
        <h2>
          TARGET <b data-id="range" data-testid="range" />
        </h2>
        <div data-id="target-name" data-testid="target-name" />
        <div data-id="lock" data-testid="lock" />
        <Parts side="target" />
        <div data-id="target-drone">
          Health <b data-id="target-health" data-testid="target-health" />
        </div>
      </section>
    </div>
  );
};
