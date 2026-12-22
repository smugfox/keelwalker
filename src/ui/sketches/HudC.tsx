import { HEAT } from '../../data/rules';
import type { Game } from '../../game';
import { Blips, Marks, PartCells, Weapons, useLive } from './common';
import './c.css';

/** Rulers are 420 units tall, drawn from 10 to 430. */
const TOP = 10;
const SPAN = 420;
const throttleY = (throttle: number): number => TOP + (1 - (throttle + 0.4) / 1.4) * SPAN;
const heatY = (heat: number): number => TOP + (1 - heat / HEAT.max) * SPAN;
const ORDERS: readonly (readonly [number, string])[] = [[1, 'Full'], [0.5, 'Half'], [0, 'Stop'], [-0.4, 'Astern']];

/**
 * Direction C: ink on the glass. No panels at all. Two tall rulers stand at the edges of the
 * view like the margins of a chart, throttle on the left and heat on the right, and everything
 * else is line work and chart lettering with a dark edge so it holds on salt and on storm.
 */
export const HudC = ({ game }: { game: Game }) => {
  const ref = useLive(game);
  return (
    <div ref={ref} className="skc">
      <Marks />

      <div className="skc-goal">
        <h2>Pumphouse</h2>
        <div className="skc-row">
          <span className="skc-meter">
            <i style={{ width: '100%' }} />
          </span>
          <b>400 / 400</b>
        </div>
        <div>Wave 1 of 3</div>
        <div className="skc-radar" data-radar="300">
          <span className="skc-ring" />
          <span className="skc-you" />
          <Blips />
        </div>
        <div className="skc-caption">300 m</div>
      </div>

      <div className="skc-rule skc-throttle">
        <svg viewBox="0 0 150 440" aria-hidden="true">
          <line x1="14" y1={TOP} x2="14" y2={TOP + SPAN} />
          {ORDERS.map(([throttle, name]) => (
            <g key={name}>
              <line x1="14" y1={throttleY(throttle)} x2="34" y2={throttleY(throttle)} />
              <text x="42" y={throttleY(throttle) + 5}>{name}</text>
            </g>
          ))}
          {[0.25, 0.75].map((t) => (
            <line key={t} x1="14" y1={throttleY(t)} x2="24" y2={throttleY(t)} />
          ))}
          <path className="skc-at-throttle" d={`M14 ${TOP + SPAN} l-13 -9 v18 Z M14 ${TOP + SPAN} h22`} />
        </svg>
        <div className="skc-read">
          <b data-id="speed" />
        </div>
        <div>
          Throttle <b data-id="throttle" />
        </div>
      </div>

      <div className="skc-rule skc-heat">
        <svg viewBox="0 0 150 440" aria-hidden="true">
          <rect className="skc-heat-fill" x="126" y={TOP} width="10" height={SPAN} />
          <line x1="136" y1={TOP} x2="136" y2={TOP + SPAN} />
          {Array.from({ length: 11 }, (_, i) => (
            <line key={i} x1="136" y1={heatY(i * 10)} x2={i % 2 ? 122 : 114} y2={heatY(i * 10)} />
          ))}
          {[0, 20, 40, 60, 80, 100].map((n) => (
            <text key={n} x="106" y={heatY(n) + 5} textAnchor="end">
              {n}
            </text>
          ))}
          <path className="skc-warn" d={`M136 ${heatY(HEAT.warningAt)} H84 l-10 -8 M84 ${heatY(HEAT.warningAt)} l-10 8`} />
          <text x="68" y={heatY(HEAT.warningAt) + 5} textAnchor="end">
            warn
          </text>
        </svg>
        <div className="skc-read">
          <b data-id="heat" data-testid="heat" />
        </div>
        <div>
          Heat <strong data-id="heat-word" />
        </div>
      </div>

      <div className="skc-corner skc-left">
        <div className="skc-legs">
          <svg viewBox="-60 -60 120 120" role="img" aria-label="Leg direction against the view">
            <circle r="52" />
            {Array.from({ length: 12 }, (_, i) => (
              <line key={i} x1="0" y1="-52" x2="0" y2={i % 3 ? -46 : -42} transform={`rotate(${i * 30})`} />
            ))}
            <path className="skc-view" d="M-20 -34 L0 -58 L20 -34" />
            <g data-id="legs">
              <path className="skc-keel" d="M0 -40 C-10 -28 -15 -12 -15 4 L-12 30 H12 L15 4 C15 -12 10 -28 0 -40 Z" />
              <path d="M-6 2 V20 M6 2 V20 M0 -40 V-14" />
            </g>
          </svg>
          <div>
            Legs <b data-id="legs-text" data-testid="legs" />
          </div>
          <div className="skc-small">
            <span data-id="view" data-testid="view" /> <span data-id="mute" />
          </div>
        </div>
        <div>
          <h2>Own ship</h2>
          <PartCells side="self" />
        </div>
      </div>

      <div className="skc-corner skc-right">
        <div className="skc-coolant">
          Coolant <b data-id="coolant" />
          <span className="skc-notches" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </div>
        <Weapons>
          {(i) => (
            <>
              <span className="skc-key" data-id={`weapon-${i}-key`} />
              <span className="skc-name" data-id={`weapon-${i}-name`} />
              <span className="skc-bar" />
              <span className="skc-state" data-id={`weapon-${i}-state`} data-testid={`weapon-${i}-state`} />
              <span className="skc-ammo" data-id={`weapon-${i}-ammo`} />
            </>
          )}
        </Weapons>
      </div>

      <div className="skc-target">
        <h2>
          Target <b data-id="range" data-testid="range" />
        </h2>
        <div className="skc-small">no lock</div>
        <PartCells side="target" />
      </div>
    </div>
  );
};
