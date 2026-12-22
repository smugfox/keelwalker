import type { CSSProperties } from "react";
import { HEAT } from "../../data/rules";
import type { Game } from "../../game";
import type { PartId } from "../../types";
import { Blips, Marks, Weapons, useLive } from "./common";
import "./d.css";

/** Our own mech figure, seen from behind: [part, outline, where its numbers go]. */
const FIGURE: readonly (readonly [PartId, string, number, number])[] = [
  ["hull", "23,6 37,6 43,13 43,33 35,40 25,40 17,33 17,13", 50, -11],
  ["leftArm", "4,15 14,12 14,35 9,41 3,36", -30, 34],
  ["rightArm", "56,15 46,12 46,35 51,41 57,36", 130, 34],
  ["leftLeg", "18,43 28,43 28,57 26,68 13,68 17,57", -22, 86],
  ["rightLeg", "42,43 32,43 32,57 34,68 47,68 43,57", 122, 86],
];
const SHORT: Record<PartId, string> = {
  hull: "HULL",
  leftArm: "L ARM",
  rightArm: "R ARM",
  leftLeg: "L LEG",
  rightLeg: "R LEG",
};

const vars = (values: Record<string, string>): CSSProperties =>
  values as CSSProperties;

/**
 * Damage drawn on the machine itself. Each part fades from whole to lost as its plating goes, its
 * outline breaks up as the frame goes, and the plating and frame numbers stand beside it.
 */
const Figure = ({ side }: { side: "self" | "target" }) => (
  <div className="skd-figure" data-id={`${side}-table`}>
    <svg viewBox="0 0 60 72" aria-hidden="true">
      {FIGURE.map(([part, points]) => (
        <polygon
          key={part}
          points={points}
          pathLength={100}
          style={vars({
            "--p": `var(--${side}-${part}-p, 1)`,
            "--f": `var(--${side}-${part}-f, 1)`,
          })}
        />
      ))}
    </svg>
    {FIGURE.map(([part, , x, y]) => (
      <span
        key={part}
        className="skd-num"
        style={{ left: `${x}%`, top: `${y}%` }}
      >
        <em>{SHORT[part]}</em>
        <b data-id={`${side}-${part}-plating`} />
        <i data-id={`${side}-${part}-frame`} />
      </span>
    ))}
  </div>
);

const TICKS = [-90, -60, -30, 0, 30, 60, 90];

/**
 * Direction D: a targeting display projected on the canopy. Thin lines and small type, nothing
 * solid. Twist tape over the reticle, radar and drive at the lower left, weapons and heat at the
 * lower right, the two machines as figures.
 */
export const HudD = ({ game }: { game: Game }) => {
  const ref = useLive(game);
  return (
    <div ref={ref} className="skd">
      <Marks />

      <div className="skd-twist">
        <div className="skd-tape">
          {TICKS.map((t) => (
            <span
              key={t}
              style={{ left: `${50 + t / 2}%` }}
              className={t === 0 ? "skd-zero" : undefined}
            >
              {t === 0 ? "" : Math.abs(t)}
            </span>
          ))}
          <i className="skd-legs-mark" />
        </div>
        <div>
          LEGS <b data-id="legs-text" data-testid="legs" />
        </div>
      </div>

      <div className="skd-brief">
        <div>
          OBJ / <span data-id="objective" data-testid="objective" />
        </div>
        <div data-id="structure">
          PUMPHOUSE <b data-id="objective-health" data-testid="objective-health" />
          <div className="skd-structure" aria-hidden="true">
            <span data-id="objective-fill" />
          </div>
        </div>
        <div>
          <b data-id="wave" data-testid="wave" />
        </div>
        <div data-id="wave-status" data-testid="wave-status" />
        <strong className="skd-flag" data-id="repairing" data-testid="repairing" />
        <strong className="skd-flag" data-id="brine" data-testid="brine" />
        <strong className="skd-flag" data-id="threat" data-testid="threat" />
        <div className="skd-dim">
          <span data-id="view" data-testid="view" /> <span data-id="mute" />
        </div>
      </div>

      <div className="skd-alarm" data-id="alarm" data-testid="alarm" role="alert" />

      <div className="skd-left">
        <div className="skd-panel">
          <h2>OWN</h2>
          <Figure side="self" />
        </div>
        <div className="skd-nav">
          <div className="skd-radar" data-radar="300">
            <span className="skd-ring" />
            <svg className="skd-own" viewBox="-20 -20 40 40" aria-hidden="true">
              <path d="M-14 -20 L0 0 L14 -20" className="skd-cone" />
              <g data-id="legs">
                <path d="M-5 5 V-4 M5 5 V-4 M0 -3 V-11 M-3 -8 L0 -11 L3 -8" />
              </g>
            </svg>
            <Blips />
            <em>300 M</em>
          </div>
          <div className="skd-drive">
            <div className="skd-bar skd-throttle">
              <span className="skd-fill" />
              <span className="skd-stop" />
            </div>
            <div className="skd-read">
              <b data-id="speed" />
              <span>
                THR <b data-id="throttle" />
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="skd-right">
        <div className="skd-weapons">
          <div className="skd-row skd-head">
            <span>GRP</span>
            <span>WEAPON</span>
            <span>CYCLE</span>
            <span />
            <span>AMMO</span>
          </div>
          <Weapons>
            {(i) => (
              <>
                <span className="skd-key" data-id={`weapon-${i}-key`} />
                <span data-id={`weapon-${i}-name`} />
                <span className="skd-cycle" />
                <span
                  data-id={`weapon-${i}-state`}
                  data-testid={`weapon-${i}-state`}
                />
                <span className="skd-ammo" data-id={`weapon-${i}-ammo`} />
              </>
            )}
          </Weapons>
          <div className="skd-coolant">
            COOLANT <b data-id="coolant" />
            <span className="skd-pips" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>
        </div>
        <div className="skd-heat">
          <div className="skd-bar">
            <span className="skd-fill" />
            <span
              className="skd-limit"
              style={{ bottom: `${(HEAT.warningAt / HEAT.max) * 100}%` }}
            />
          </div>
          <div>HEAT</div>
          <b data-id="heat" data-testid="heat" />
          <strong data-id="heat-word" />
        </div>
      </div>

      <div className="skd-target skd-panel">
        <h2>
          TGT <b data-id="range" data-testid="range" />
        </h2>
        <div className="skd-name" data-id="target-name" data-testid="target-name" />
        <div className="skd-lock" data-id="lock" data-testid="lock" />
        <Figure side="target" />
        <div className="skd-drone" data-id="target-drone">
          HEALTH <b data-id="target-health" data-testid="target-health" />
          <div className="skd-structure" aria-hidden="true">
            <span data-id="target-health-fill" />
          </div>
        </div>
      </div>
    </div>
  );
};
