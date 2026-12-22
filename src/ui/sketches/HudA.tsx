import { HEAT } from '../../data/rules';
import type { Game } from '../../game';
import { Blips, Marks, PartCells, Weapons, useLive } from './common';
import './a.css';

const MARKS = [100, 80, 60, 40, 20];

/**
 * Direction A: enamel signs. Every readout is a painted plate bolted to the wheelhouse, with
 * stencil lettering. Heat is read like a ship's draught: the red rises up the marks to a load line.
 */
export const HudA = ({ game }: { game: Game }) => {
  const ref = useLive(game);
  return (
    <div ref={ref} className="ska">
      <Marks />

      <section className="ska-plate ska-goal">
        <h2>PUMPHOUSE</h2>
        <div className="ska-row">
          <span className="ska-meter">
            <i style={{ width: '100%' }} />
          </span>
          <b>400 / 400</b>
        </div>
        <div>WAVE 1 OF 3</div>
      </section>

      <section className="ska-plate ska-scope">
        <div className="ska-radar" data-radar="300">
          <span className="ska-ring" />
          <span className="ska-you" />
          <Blips />
        </div>
        <div className="ska-caption">300 M</div>
      </section>

      <div className="ska-corner ska-left">
        <section className="ska-plate ska-drive">
          <svg className="ska-dial" viewBox="-60 -60 120 120" role="img" aria-label="Leg direction against the view">
            <circle r="56" className="ska-dial-face" />
            <path d="M0 0 L-27 -47 A54 54 0 0 1 27 -47 Z" className="ska-dial-view" />
            <g data-id="legs">
              <path d="M0 -46 C-11 -32 -17 -14 -17 4 L-14 34 H0 Z" className="ska-port" />
              <path d="M0 -46 C11 -32 17 -14 17 4 L14 34 H0 Z" className="ska-starboard" />
              <rect x="-11" y="2" width="8" height="20" rx="2" className="ska-foot" />
              <rect x="3" y="2" width="8" height="20" rx="2" className="ska-foot" />
              <path d="M0 -58 L7 -46 H-7 Z" className="ska-foot" />
            </g>
          </svg>
          <div className="ska-drive-text">
            <div>
              LEGS <b data-id="legs-text" data-testid="legs" />
            </div>
            <div className="ska-telegraph" aria-hidden="true">
              <span className="ska-pointer" />
              <span style={{ left: '0%' }}>ASTERN</span>
              <span style={{ left: '28.6%' }}>STOP</span>
              <span style={{ left: '64.3%' }}>HALF</span>
              <span style={{ left: '100%' }}>FULL</span>
            </div>
            <div>
              THROTTLE <b data-id="throttle" />
            </div>
            <div className="ska-speed">
              <b data-id="speed" />
            </div>
            <div className="ska-small">
              <span data-id="view" data-testid="view" /> <span data-id="mute" />
            </div>
          </div>
        </section>
        <section className="ska-plate">
          <h2>OWN SHIP</h2>
          <PartCells side="self" />
        </section>
      </div>

      <div className="ska-corner ska-right">
        <section className="ska-plate ska-heat">
          <h2>HEAT</h2>
          <div className="ska-draught">
            <span className="ska-water" />
            <span className="ska-loadline" style={{ bottom: `${(HEAT.warningAt / HEAT.max) * 100}%` }} />
            {MARKS.map((m) => (
              <span key={m} className="ska-mark" style={{ bottom: `${m}%` }}>
                {m}
              </span>
            ))}
          </div>
          <div>
            <b data-id="heat" data-testid="heat" />
          </div>
          <strong data-id="heat-word" />
        </section>
        <section className="ska-plate ska-arms">
          <div className="ska-coolant">
            COOLANT <b data-id="coolant" />
            <span className="ska-cans" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>
          <Weapons>
            {(i) => (
              <>
                <span className="ska-key" data-id={`weapon-${i}-key`} />
                <span className="ska-name" data-id={`weapon-${i}-name`} />
                <span className="ska-lamp" />
                <span className="ska-state" data-id={`weapon-${i}-state`} data-testid={`weapon-${i}-state`} />
                <span className="ska-ammo" data-id={`weapon-${i}-ammo`} />
              </>
            )}
          </Weapons>
        </section>
      </div>

      <section className="ska-plate ska-target">
        <h2>
          TARGET <b data-id="range" data-testid="range" />
        </h2>
        <div className="ska-lock">NO LOCK</div>
        <PartCells side="target" />
      </section>
    </div>
  );
};
