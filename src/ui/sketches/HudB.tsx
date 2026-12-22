import { HEAT } from '../../data/rules';
import type { Game } from '../../game';
import { Blips, Marks, PartCells, Weapons, useLive } from './common';
import './b.css';

const DEG = Math.PI / 180;
/** A point on a dial: 0 degrees is straight up, clockwise. */
const at = (deg: number, r: number): [number, number] => [Math.sin(deg * DEG) * r, -Math.cos(deg * DEG) * r];
const arc = (from: number, to: number, r: number): string => {
  const [x0, y0] = at(from, r);
  const [x1, y1] = at(to, r);
  return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
};

/** Engine order telegraph. The handle sits at the throttle that was rung, from astern to full. */
const ORDERS: readonly (readonly [number, string])[] = [[-0.4, 'ASTERN'], [0, 'STOP'], [0.5, 'HALF'], [1, 'FULL']];
const orderAngle = (throttle: number): number => throttle * 150 - 60;
const heatAngle = (heat: number): number => -120 + (heat / HEAT.max) * 240;

const Ticks = ({ from, to, count, r, long = 7 }: { from: number; to: number; count: number; r: number; long?: number }) => (
  <>
    {Array.from({ length: count + 1 }, (_, i) => {
      const [x0, y0] = at(from + ((to - from) * i) / count, r);
      const [x1, y1] = at(from + ((to - from) * i) / count, r - long);
      return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} className="skb-tick" />;
    })}
  </>
);

/**
 * Direction B: the engine room gauge board. Round brass instruments with needles and lit
 * markings: a telegraph for throttle, a compass bowl for the legs, a pressure gauge for heat.
 */
export const HudB = ({ game }: { game: Game }) => {
  const ref = useLive(game);
  return (
    <div ref={ref} className="skb">
      <Marks />

      <section className="skb-plate skb-goal">
        <h2>Pumphouse</h2>
        <div className="skb-row">
          <span className="skb-meter">
            <i style={{ width: '100%' }} />
          </span>
          <b>400 / 400</b>
        </div>
        <div>Wave 1 of 3</div>
      </section>

      <div className="skb-scope">
        <div className="skb-radar" data-radar="300">
          <span className="skb-ring" />
          <span className="skb-you" />
          <Blips />
        </div>
        <div className="skb-caption">300 m</div>
      </div>

      <div className="skb-corner skb-left">
        <div className="skb-gauge">
          <svg viewBox="-80 -80 160 160" role="img" aria-label="Throttle telegraph">
            <circle r="76" className="skb-bezel" />
            <circle r="69" className="skb-face" />
            <path d={arc(orderAngle(-0.4), orderAngle(1), 60)} className="skb-arc" />
            {ORDERS.map(([throttle, name]) => {
              const [x, y] = at(orderAngle(throttle), 41);
              const [tx, ty] = at(orderAngle(throttle), 60);
              const [ux, uy] = at(orderAngle(throttle), 66);
              return (
                <g key={name}>
                  <line x1={tx} y1={ty} x2={ux} y2={uy} className="skb-tick" />
                  <text x={x} y={y + 4} className="skb-legend">
                    {name}
                  </text>
                </g>
              );
            })}
            <g className="skb-handle">
              <path d="M-3 0 L-2 -22 H2 L3 0 Z" />
              <path d="M0 -53 L6 -68 H-6 Z" />
            </g>
            <circle r="7" className="skb-hub" />
            <text y="45" className="skb-read" data-id="speed" />
            <text y="59" className="skb-legend" data-id="throttle" />
          </svg>
          <div className="skb-label">Engine</div>
        </div>
        <div className="skb-gauge skb-small">
          <svg viewBox="-80 -80 160 160" role="img" aria-label="Leg direction against the view">
            <circle r="76" className="skb-bezel" />
            <circle r="69" className="skb-face" />
            <Ticks from={0} to={360} count={24} r={66} long={5} />
            <g data-id="legs">
              <path d="M0 -52 L13 -22 H6 V30 H-6 V-22 H-13 Z" className="skb-legs" />
              <rect x="-22" y="6" width="10" height="26" rx="3" className="skb-legs" />
              <rect x="12" y="6" width="10" height="26" rx="3" className="skb-legs" />
            </g>
            <path d="M0 -58 L-9 -76 H9 Z" className="skb-lubber" />
            <path d="M0 0 L-30 -56 A64 64 0 0 1 30 -56 Z" className="skb-view" />
          </svg>
          <div className="skb-label">
            Legs <b data-id="legs-text" data-testid="legs" />
          </div>
        </div>
        <section className="skb-plate">
          <h2>Own ship</h2>
          <PartCells side="self" />
        </section>
      </div>

      <div className="skb-corner skb-right">
        <section className="skb-plate skb-arms">
          <div className="skb-coolant">
            Coolant <b data-id="coolant" />
            <span className="skb-vials" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>
          <Weapons>
            {(i) => (
              <>
                <span className="skb-lamp" />
                <span className="skb-name" data-id={`weapon-${i}-name`} />
                <span className="skb-state" data-id={`weapon-${i}-state`} data-testid={`weapon-${i}-state`} />
                <span className="skb-ammo" data-id={`weapon-${i}-ammo`} />
                <span className="skb-key" data-id={`weapon-${i}-key`} />
              </>
            )}
          </Weapons>
          <div className="skb-foot">
            <span data-id="view" data-testid="view" /> <span data-id="mute" />
          </div>
        </section>
        <div className="skb-gauge">
          <svg viewBox="-80 -80 160 160" role="img" aria-label="Heat">
            <circle r="76" className="skb-bezel" />
            <circle r="69" className="skb-face" />
            <path d={arc(-120, 120, 60)} className="skb-arc" />
            <path d={arc(heatAngle(HEAT.warningAt), 120, 60)} className="skb-danger" />
            <Ticks from={-120} to={120} count={10} r={66} />
            {[0, 20, 40, 60, 80, 100].map((n) => {
              const [x, y] = at(heatAngle(n), 47);
              return (
                <text key={n} x={x} y={y + 5} className="skb-number">
                  {n}
                </text>
              );
            })}
            <g className="skb-needle">
              <path d="M-2.5 12 L-1 -58 H1 L2.5 12 Z" />
            </g>
            <circle r="7" className="skb-hub" />
            <text y="46" className="skb-read" data-id="heat" data-testid="heat" />
            <text y="60" className="skb-alarm" data-id="heat-word" />
          </svg>
          <div className="skb-label">Heat</div>
        </div>
      </div>

      <section className="skb-plate skb-target">
        <h2>
          Target <b data-id="range" data-testid="range" />
        </h2>
        <div className="skb-lock">No lock</div>
        <PartCells side="target" />
      </section>
    </div>
  );
};
