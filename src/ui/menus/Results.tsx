import type { CSSProperties } from 'react';
import { WEAPONS } from '../../data/weapons';
import type { Difficulty, MissionTally, PartId, PartState } from '../../types';
import { DIFFICULTY_NAME, KIND_NAME, MISSION_NAME, times } from './copy';
import { Footer, type KeyHandler, type MenuItem, useMenu } from './Menu';
import { clock, seconds as fireSeconds } from './model';

/** What is left of the player's mech, part by part. */
export type EndParts = Record<PartId, PartState>;

interface Props {
  tally: MissionTally;
  /** The wave the player's mech was destroyed in, or null if it lived. */
  destroyedInWave: number | null;
  waves: number;
  difficulty: Difficulty;
  parts: EndParts | null;
  /** The loadout's fire time from the lab's test, or null for no limit. */
  fireTime: number | null;
  onRetry(): void;
  onLab(): void;
  onTitle(): void;
  keys: { current: KeyHandler | null };
}

/** The HUD's own figure: [part, outline, label x %, label y %]. Same as src/ui/sketches/HudD.tsx. */
const FIGURE: readonly (readonly [PartId, string, number, number, string])[] = [
  ['hull', '23,6 37,6 43,13 43,33 35,40 25,40 17,33 17,13', 50, -11, 'Hull'],
  ['leftArm', '4,15 14,12 14,35 9,41 3,36', -34, 34, 'L arm'],
  ['rightArm', '56,15 46,12 46,35 51,41 57,36', 134, 34, 'R arm'],
  ['leftLeg', '18,43 28,43 28,57 26,68 13,68 17,57', -26, 86, 'L leg'],
  ['rightLeg', '42,43 32,43 32,57 34,68 47,68 43,57', 126, 86, 'R leg'],
];

const share = (n: number, of: number): number => (of > 0 ? Math.max(0, Math.min(1, n / of)) : 0);

const Doll = ({ parts }: { parts: EndParts }) => (
  <div className="doll">
    <svg viewBox="0 0 60 72" aria-hidden="true">
      {FIGURE.map(([part, points]) => (
        <polygon
          key={part}
          points={points}
          pathLength={100}
          style={{ '--p': share(parts[part].plating, parts[part].maxPlating).toFixed(2), '--f': share(parts[part].frame, parts[part].maxFrame).toFixed(2) } as CSSProperties}
        />
      ))}
    </svg>
    {FIGURE.map(([part, , x, y, name]) => {
      const p = parts[part];
      const gone = p.frame <= 0;
      return (
        <span key={part} style={{ left: `${x}%`, top: `${y}%` }}>
          <em>{name}</em>
          {gone ? (
            <b className="bad">{part === 'hull' ? 'Destroyed' : 'Lost'}</b>
          ) : (
            <>
              <b>{Math.ceil(p.plating)}</b>
              <i>{Math.ceil(p.frame)}</i>
            </>
          )}
        </span>
      );
    })}
  </div>
);

/** "Shut down twice and overrode once." */
const heatSentence = (t: MissionTally, fireTime: number | null): string => {
  if (t.shutdowns === 0) return '';
  const head = `Shut down ${times(t.shutdowns)}${t.overrides > 0 ? ` and overrode ${times(t.overrides)}` : ''}.`;
  return fireTime === null ? head : `${head} This loadout overheats after ${fireSeconds(fireTime)} s of sustained fire: see the lab.`;
};

/** Results: the outcome and the way back at the left, what happened at the right. Shown 2 s after the end. */
export const Results = ({ tally: t, destroyedInWave, waves, difficulty, parts, fireTime, onRetry, onLab, onTitle, keys }: Props) => {
  const items: MenuItem[] = [
    {
      id: 'retry',
      label: 'Retry',
      val: (
        <>
          Same mech <span className="key">R</span>
        </>
      ),
      onSelect: onRetry,
    },
    { id: 'lab', label: 'Mech lab', val: <span className="key">L</span>, onSelect: onLab },
    { id: 'title', label: 'Title', val: <span className="key">Esc</span>, onSelect: onTitle },
  ];
  const { menu, onKey } = useMenu(items);
  keys.current = (e) => {
    if (onKey(e)) return true;
    if (e.code === 'KeyR') onRetry();
    else if (e.code === 'KeyL') onLab();
    else if (e.code === 'Escape') onTitle();
    else return false;
    return true;
  };
  const down = t.objectiveHealth <= 0;
  const how = t.won
    ? 'The pumphouse held.'
    : destroyedInWave !== null
      ? `Your mech was destroyed in wave ${destroyedInWave}.`
      : 'The pumphouse is down.';
  const total = t.weapons.reduce((s, w) => s + w.damage, 0);
  const destroyed = t.enemies.reduce((s, e) => s + e.destroyed, 0);
  const sent = t.enemies.reduce((s, e) => s + e.sent, 0);
  const sentence = heatSentence(t, fireTime);

  return (
    <div className="screen live">
      <div className="shade results" />
      <div className="side">
        <div role="status">
          {t.won ? <h1>&#9632; Mission won</h1> : <h1 className="bad">&#10005; Mission lost</h1>}
          <div className="sub plain">{how}</div>
        </div>
        {menu}
        <div className="lbl">
          <span>Mission</span>
          <span>
            {MISSION_NAME} · {DIFFICULTY_NAME[difficulty]}
          </span>
        </div>
        <div className="kv">
          <span className="k">Time</span>
          <span>{clock(t.seconds)}</span>
          <span />
          <span className="k">Waves cleared</span>
          <span>
            {t.wavesCleared} of {waves}
          </span>
          <span />
          <span className="k">Pumphouse</span>
          <span className={down ? 'bad' : undefined}>{down ? 'Destroyed' : `${Math.ceil(t.objectiveHealth)} / ${t.objectiveMax}`}</span>
          <span />
        </div>
        <div className={down ? 'meter down' : 'meter'}>
          <i style={{ width: `${100 * share(t.objectiveHealth, t.objectiveMax)}%` }} />
        </div>
        <Footer keys={[['↑ ↓', 'move'], ['Enter', 'select']]} />
      </div>
      <div className="sheet">
        <div className="blocks">
          <div>
            <div className="lbl">
              <span>Your weapons</span>
            </div>
            <div className="tbl" style={{ gridTemplateColumns: 'minmax(0,1fr) 60px 60px 60px 80px' }}>
              <span className="h">Weapon</span>
              <span className="h r">Fired</span>
              <span className="h r">Hit</span>
              <span className="h r">Hit %</span>
              <span className="h r">Damage</span>
              {t.weapons.map((w) => [
                <span key={`${w.mount}n`}>{WEAPONS[w.weapon].name}</span>,
                <span key={`${w.mount}f`} className="r">{w.fired}</span>,
                <span key={`${w.mount}h`} className="r">{w.hit}</span>,
                <span key={`${w.mount}p`} className="r">{w.fired > 0 ? `${Math.round((100 * w.hit) / w.fired)}%` : '–'}</span>,
                <span key={`${w.mount}d`} className="r">{Math.round(w.damage).toLocaleString('en-US')}</span>,
              ])}
              <span className="t"><b>All</b></span>
              <span className="t r" />
              <span className="t r" />
              <span className="t r" />
              <span className="t r"><b>{Math.round(total).toLocaleString('en-US')}</b></span>
            </div>
          </div>
          <div>
            <div className="lbl">
              <span>Enemies destroyed</span>
              <span>
                <b>{destroyed}</b> of {sent}
              </span>
            </div>
            <div className="tbl" style={{ gridTemplateColumns: 'minmax(0,1fr) 60px 60px' }}>
              <span className="h">Type</span>
              <span className="h r">Destroyed</span>
              <span className="h r">Sent</span>
              {t.enemies.map((e) => [
                <span key={`${e.kind}n`}>{KIND_NAME[e.kind]}</span>,
                <span key={`${e.kind}d`} className="r">{e.destroyed}</span>,
                <span key={`${e.kind}s`} className="r">{e.sent}</span>,
              ])}
            </div>
          </div>
          <div>
            <div className="lbl">
              <span>Heat</span>
            </div>
            <div className="kv">
              <span className="k">Shutdowns</span>
              <span className={t.shutdowns > 0 ? 'warn' : undefined}>{t.shutdowns}</span>
              <span />
              <span className="k">Overrides</span>
              <span>{t.overrides}</span>
              <span />
              <span className="k">Coolant used</span>
              <span>
                {t.coolantUsed} of {t.coolantMax}
              </span>
              <span />
            </div>
            {sentence && (
              <div className="sub plain s13" style={{ marginTop: 10 }}>
                {sentence}
              </div>
            )}
          </div>
          <div>
            <div className="lbl">
              <span>Your mech at the end</span>
              <span>Plating, frame</span>
            </div>
            {parts && <Doll parts={parts} />}
          </div>
        </div>
      </div>
    </div>
  );
};
