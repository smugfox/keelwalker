import { useEffect, useState } from 'react';
import type { Game } from '../game';
import './tuning.css';
import { SLIDERS, tuningJson } from './tuning';

/** F4. Sliders act at once. Driving by keyboard keeps working while it's open. */
export const TuningPanel = ({ game }: { game: Game }) => {
  const { tuning } = game;
  const [defaults] = useState(() => SLIDERS.map((s) => s.get(tuning)));
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(defaults);
  const [enemy, setEnemy] = useState(tuning.enemyActive);
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no');

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.code !== 'F4' || e.repeat || e.altKey) return;
      e.preventDefault();
      setOpen((on) => !on);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The mouse is needed for the sliders. Giving it up normally pauses, which would hide what they do.
  useEffect(() => {
    if (!open || !document.pointerLockElement) return;
    const resume = (): void => game.setPaused(false);
    document.addEventListener('pointerlockchange', resume, { once: true });
    document.exitPointerLock();
    return () => document.removeEventListener('pointerlockchange', resume);
  }, [open, game]);

  if (!open) return null;

  const change = (index: number, value: number): void => {
    SLIDERS[index]?.set(tuning, value);
    setValues((all) => all.map((v, i) => (i === index ? value : v)));
    setCopied('no');
  };
  const reset = (): void => {
    SLIDERS.forEach((s, i) => s.set(tuning, defaults[i] ?? s.get(tuning)));
    setValues(defaults);
    setCopied('no');
  };
  const copy = (): void => {
    navigator.clipboard.writeText(tuningJson(tuning)).then(
      () => setCopied('yes'),
      () => setCopied('failed'),
    );
  };

  return (
    <section className="tuning" aria-label="Tuning">
      <h2>Tuning: {tuning.chassis.name}</h2>
      {SLIDERS.map((s, i) => {
        const value = values[i] ?? 0;
        const changed = value !== defaults[i];
        return (
          <label key={s.key} title={s.hint}>
            <span>
              {s.label}
              {changed && ' (changed)'}
            </span>
            <span>
              {Number(value.toFixed(3))} {s.unit}
            </span>
            <input
              type="range"
              min={s.min}
              max={s.max}
              step={s.step}
              value={value}
              onChange={(e) => change(i, e.currentTarget.valueAsNumber)}
            />
            <small>{s.hint}</small>
          </label>
        );
      })}
      <label className="tuning-check">
        <input
          type="checkbox"
          checked={enemy}
          onChange={(e) => {
            tuning.enemyActive = e.currentTarget.checked;
            setEnemy(e.currentTarget.checked);
          }}
        />
        Enemy moves and shoots
      </label>
      <div className="tuning-buttons">
        <button type="button" onClick={copy}>
          {copied === 'yes' ? 'Copied' : 'Copy as JSON'}
        </button>
        <button type="button" onClick={reset}>
          Reset
        </button>
      </div>
      {copied === 'failed' && <textarea readOnly rows={8} value={tuningJson(tuning)} aria-label="Tuning as JSON" />}
    </section>
  );
};
