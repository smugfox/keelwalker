import { useEffect, useMemo, useRef, useState } from 'react';
import { CHASSIS } from '../../data/chassis';
import { PLAYER_LOADOUT } from '../../data/mission';
import { DAMAGE, HEAT, SUSTAINED_FIRE } from '../../data/rules';
import { WEAPONS } from '../../data/weapons';
import { mountKind } from '../../sim/loadout';
import { precomputeSustainedFire } from '../../sim/sustained';
import type { ChassisId, FireGroup, Loadout, MountId, PlayerPaintId, WeaponId } from '../../types';
import { CHASSIS_IDS, MISSION_NAME, MOUNT_LOWER, MOUNT_NAME, MOUNT_SHORT, MOUNTS, PAINT, PAINT_IDS, ROLE } from './copy';
import { cx, type KeyHandler } from './Menu';
import {
  bonus, COOLING, type Delta, explain, fireDelta, fireFigure, firepowerDelta, fitOptions, inspect, one, platingDelta, readout,
  type Readout, seconds, TRACE_SECONDS, tracePoints, weaponDps,
} from './model';
import { Stage, type StageHandle } from './Stage';

/** Something under the mouse or keyboard focus, shown as it would be after 150 ms. */
type Candidate =
  | { kind: 'fit'; mount: MountId; weapon: WeaponId | null }
  | { kind: 'chassis'; id: ChassisId }
  | { kind: 'paint'; id: PlayerPaintId };

type Zone = 'chassis' | 'paint' | 'mounts' | 'fit' | 'launch' | 'reset' | 'back';
/** Tab order, from docs/ART.md, "Keyboard, lab". */
const ZONES: readonly Zone[] = ['chassis', 'paint', 'mounts', 'fit', 'launch', 'reset', 'back'];
const PREVIEW_MS = 150;
/** Where the warning line sits on the heat trace, whose top is shutdown and bottom is cold (0 to 100). */
const WARN_Y = ((HEAT.max - HEAT.warningAt) / HEAT.max) * 100;

const keyOf = (c: Candidate | null): string =>
  !c ? '' : c.kind === 'fit' ? `fit ${c.mount} ${c.weapon}` : `${c.kind} ${c.id}`;

const fitWeapon = (l: Loadout, mount: MountId, weapon: WeaponId | null): Loadout => {
  const old = l.mounts[mount];
  // A new weapon takes the mount's own group: 1 for the left arm, 2 for the right, 3 for the shoulder.
  const group = old?.group ?? (MOUNTS.indexOf(mount) as FireGroup);
  return { ...l, mounts: { ...l.mounts, [mount]: weapon ? { weapon, group } : null } };
};

const apply = (l: Loadout, c: Candidate | null): Loadout => {
  if (!c) return l;
  if (c.kind === 'fit') return fitWeapon(l, c.mount, c.weapon);
  if (c.kind === 'chassis') return { ...l, chassis: c.id };
  return { ...l, paint: c.id };
};

const DeltaMark = ({ d }: { d: Delta | null }) => (d ? <span className={cx('delta', d.worse && 'warn')}>{d.text}</span> : null);

interface Props {
  loadout: Loadout;
  onChange(l: Loadout): void;
  onBack(): void;
  onLaunch(): void;
  keys: { current: KeyHandler | null };
}

export const Lab = ({ loadout, onChange, onBack, onLaunch, keys }: Props) => {
  const [mount, setMount] = useState<MountId>('leftArm');
  const [zone, setZone] = useState<Zone | null>('mounts');
  const [fitAt, setFitAt] = useState(0);
  const [chassisAt, setChassisAt] = useState(CHASSIS_IDS.indexOf(loadout.chassis));
  const [paintAt, setPaintAt] = useState(Math.max(0, PAINT_IDS.indexOf(loadout.paint as PlayerPaintId)));
  const [hover, setHover] = useState<Candidate | null>(null);
  const [hoverRow, setHoverRow] = useState<number | null>(null);
  const [preview, setPreview] = useState<Candidate | null>(null);
  const [asking, setAsking] = useState(false);
  const stage = useRef<StageHandle>(null);
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const ref = (name: string) => (el: HTMLElement | null): void => {
    refs.current[name] = el;
  };

  const options = useMemo(() => fitOptions(loadout, mount), [loadout, mount]);
  const fittedAt = Math.max(0, options.findIndex((o) => o.fitted));

  // The fit list starts on the fitted row when the mount changes.
  useEffect(() => setFitAt(fittedAt), [mount]);

  // On opening, focus is on the selected mount. The sustained fire runs for every set once the lab is up.
  useEffect(() => {
    refs.current['mount-leftArm']?.focus();
    // A few sets a task, so a key press never waits behind all of them.
    let id = 0;
    const step = (from: number): void => {
      const next = precomputeSustainedFire(from, SUSTAINED_FIRE.precomputePerTask);
      if (next >= 0) id = window.setTimeout(() => step(next), 0);
    };
    const frame = requestAnimationFrame(() => {
      id = window.setTimeout(() => step(0), 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(id);
    };
  }, []);

  // What keyboard focus would preview.
  const focusCand: Candidate | null = (() => {
    if (zone === 'fit') {
      const o = options[fitAt];
      return o && !o.fitted && !o.disabled ? { kind: 'fit', mount, weapon: o.weapon } : null;
    }
    if (zone === 'chassis') {
      const id = CHASSIS_IDS[chassisAt];
      return id && id !== loadout.chassis ? { kind: 'chassis', id } : null;
    }
    if (zone === 'paint') {
      const id = PAINT_IDS[paintAt];
      return id && id !== loadout.paint ? { kind: 'paint', id } : null;
    }
    return null;
  })();
  const target = hover ?? focusCand;
  const targetKey = keyOf(target);
  const targetRef = useRef(target);
  targetRef.current = target;
  useEffect(() => {
    if (!targetKey) {
      setPreview(null);
      return undefined;
    }
    const id = window.setTimeout(() => setPreview(targetRef.current), PREVIEW_MS);
    return () => clearTimeout(id);
  }, [targetKey]);
  // A preview of what is already there is no preview.
  const live = preview && keyOf(preview) === targetKey ? preview : null;

  const now = useMemo(() => readout(loadout), [loadout]);
  const then = useMemo(() => (live ? readout(apply(loadout, live)) : null), [loadout, live]);
  const shown: Readout = then ?? now;
  const problem = now.check.problems[0];
  const why = problem ? explain(problem) : null;

  const focusZone = (z: Zone): void => {
    const name =
      z === 'chassis' ? `chassis-${chassisAt}` : z === 'paint' ? `paint-${paintAt}` : z === 'mounts' ? `mount-${mount}` : z === 'fit' ? `fit-${fitAt}` : z;
    refs.current[name]?.focus();
  };

  const change = (l: Loadout): void => onChange(l);
  const setGroup = (m: MountId, g: FireGroup): void => {
    const fit = loadout.mounts[m];
    if (fit) change({ ...loadout, mounts: { ...loadout.mounts, [m]: { ...fit, group: g } } });
  };
  const pickMount = (m: MountId): void => {
    setMount(m);
    refs.current[`mount-${m}`]?.focus();
  };
  const fitRow = (i: number): void => {
    const o = options[i];
    if (!o || o.disabled) return;
    change(fitWeapon(loadout, mount, o.weapon));
  };
  const launch = (): void => {
    if (why) refs.current['launch']?.focus();
    else onLaunch();
  };
  const reset = (): void => {
    if (!asking) {
      setAsking(true);
      refs.current['reset']?.focus();
      return;
    }
    setAsking(false);
    change(PLAYER_LOADOUT);
    setChassisAt(CHASSIS_IDS.indexOf(PLAYER_LOADOUT.chassis));
    setPaintAt(PAINT_IDS.indexOf(PLAYER_LOADOUT.paint as PlayerPaintId));
  };

  keys.current = (e) => {
    const code = e.code;
    if (code === 'Tab') {
      const i = zone ? ZONES.indexOf(zone) : -1;
      const next = ZONES[(i + (e.shiftKey ? -1 : 1) + ZONES.length) % ZONES.length] ?? 'chassis';
      focusZone(next);
      return true;
    }
    if (code === 'Escape') {
      if (asking) setAsking(false);
      else if (zone === 'fit') focusZone('mounts');
      else onBack();
      return true;
    }
    if (code === 'KeyL') {
      launch();
      return true;
    }
    if (code === 'KeyR') {
      if (!asking) reset();
      return true;
    }
    if (code === 'KeyQ' || code === 'KeyE') {
      stage.current?.turn(code === 'KeyQ' ? -1 : 1);
      return true;
    }
    if (code === 'Home') {
      stage.current?.front();
      return true;
    }
    if (e.repeat && code !== 'ArrowUp' && code !== 'ArrowDown' && code !== 'ArrowLeft' && code !== 'ArrowRight') return false;
    const press = code === 'Enter' || code === 'NumpadEnter' || code === 'Space';
    const group = code === 'Digit1' ? 0 : code === 'Digit2' ? 1 : code === 'Digit3' ? 2 : null;
    if ((zone === 'mounts' || zone === 'fit') && group !== null) {
      setGroup(mount, group);
      return true;
    }
    if ((zone === 'mounts' || zone === 'fit') && (code === 'Delete' || code === 'Backspace')) {
      change(fitWeapon(loadout, mount, null));
      return true;
    }
    switch (zone) {
      case 'chassis': {
        if (code === 'ArrowLeft' || code === 'ArrowRight') {
          const i = (chassisAt + (code === 'ArrowLeft' ? -1 : 1) + 3) % 3;
          setChassisAt(i);
          refs.current[`chassis-${i}`]?.focus();
          return true;
        }
        if (press) {
          const id = CHASSIS_IDS[chassisAt];
          if (id) change({ ...loadout, chassis: id });
          return true;
        }
        return false;
      }
      case 'paint': {
        if (code.startsWith('Arrow')) {
          const col = paintAt % 2;
          const row = Math.floor(paintAt / 2);
          const i = code === 'ArrowLeft' || code === 'ArrowRight' ? row * 2 + (1 - col) : (1 - row) * 2 + col;
          setPaintAt(i);
          refs.current[`paint-${i}`]?.focus();
          return true;
        }
        if (press) {
          const id = PAINT_IDS[paintAt];
          if (id) change({ ...loadout, paint: id });
          return true;
        }
        return false;
      }
      case 'mounts': {
        if (code === 'ArrowUp' || code === 'ArrowDown') {
          const i = Math.max(0, Math.min(2, MOUNTS.indexOf(mount) + (code === 'ArrowUp' ? -1 : 1)));
          pickMount(MOUNTS[i] ?? 'leftArm');
          return true;
        }
        if (press || code === 'ArrowRight') {
          setFitAt(fittedAt);
          refs.current[`fit-${fittedAt}`]?.focus();
          return true;
        }
        return false;
      }
      case 'fit': {
        if (code === 'ArrowUp' || code === 'ArrowDown') {
          const i = Math.max(0, Math.min(options.length - 1, fitAt + (code === 'ArrowUp' ? -1 : 1)));
          setFitAt(i);
          refs.current[`fit-${i}`]?.focus();
          return true;
        }
        if (code === 'ArrowLeft') {
          focusZone('mounts');
          return true;
        }
        if (press) {
          fitRow(fitAt);
          return true;
        }
        return false;
      }
      default:
        // Buttons press themselves on Enter and Space.
        return false;
    }
  };

  const onFocusZone = (z: Zone) => (): void => setZone(z);
  const onBlurAll = (e: React.FocusEvent): void => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setZone(null);
  };

  // ---------------------------------------------------------------- pieces

  const chassisCols = CHASSIS_IDS.map((id) => CHASSIS[id]);
  const hovChassis = hover?.kind === 'chassis' ? hover.id : null;
  const colClass = (id: ChassisId, last = false): string =>
    cx(id === loadout.chassis && 'on', id === loadout.chassis && last && 'last', id === hovChassis && id !== loadout.chassis && 'hov');
  const chassisHover = (id: ChassisId) => ({
    onMouseEnter: () => setHover(id === loadout.chassis ? null : { kind: 'chassis', id }),
    onMouseLeave: () => setHover(null),
  });
  const rows: readonly [string, (c: (typeof chassisCols)[number]) => React.ReactNode][] = [
    ['Role', (c) => <span className="s13 role">{ROLE[c.id]}</span>],
    ['Speed m/s', (c) => c.topSpeed],
    ['Turn °/s', (c) => c.legTurnDeg],
    ['Twist °/s', (c) => c.torsoTwistDeg],
    ['Payload t', (c) => <b>{c.payload}</b>],
    ['Height m', (c) => c.height.toFixed(1)],
    ['Hull', (c) => `${c.hull.plating} / ${c.hull.frame}`],
    ['Arms', (c) => `${c.arm.plating} / ${c.arm.frame}`],
    ['Legs', (c) => `${c.leg.plating} / ${c.leg.frame}`],
  ];

  const stageLoadout = live && live.kind !== 'fit' ? apply(loadout, live) : loadout;
  const stagePreview = live?.kind === 'fit' ? { mount: live.mount, weapon: live.weapon } : null;
  const partPreview = live?.kind === 'fit' ? live : null;

  // Inspect: the row under the mouse, else under focus, else the fitted one.
  const inspectAt = hoverRow ?? (zone === 'fit' ? fitAt : fittedAt);
  const inspected = options[inspectAt] ? inspect(options[inspectAt]) : null;

  // Payload bar.
  const sl = shown.loadout;
  const used = shown.check.weaponTons;
  const total = Math.max(shown.payload, used);
  const pct = (t: number): string => `${((100 * t) / total).toFixed(3)}%`;
  let room = shown.payload;
  const blocks = MOUNTS.flatMap((m) => {
    const fit = sl.mounts[m];
    if (!fit) return [];
    const tons = WEAPONS[fit.weapon].tons;
    const inside = Math.max(0, Math.min(tons, room));
    room -= inside;
    return [{ mount: m, tons, inside, cand: partPreview?.mount === m }];
  });
  const over = Math.max(0, used - shown.payload);
  const spare = Math.max(0, shown.payload - used);
  const barProblem = shown.check.problems.find((p) => p.kind === 'overPayload' || p.kind === 'noWeapons');
  const barWhy = barProblem ? explain(barProblem) : null;
  const fig = fireFigure(shown.fire);
  const stop = shown.fire?.secondsToShutdown ?? null;
  const showStop = stop !== null && stop <= TRACE_SECONDS;
  const plateWas = (a: number, b: number) =>
    then && a !== b ? (
      <b>
        <span className="was">{a} &rarr;</span> {b}
      </b>
    ) : (
      <b>{b}</b>
    );

  return (
    <div className="frame" onBlur={onBlurAll}>
      <div className="hdr">
        <b className="s20">Mech lab</b>
        <span className={cx('s13', why ? why.tone : 'dim')}>
          {why ? why.save : 'Saved'}
          {why && <span className="x">{why.saveMore}</span>}
        </span>
        <span className="grow" />
        {why && <span className={cx(why.tone, 'plain')} id="launch-why">{why.launch}</span>}
        <button type="button" className="btn" ref={ref('back')} onFocus={onFocusZone('back')} onClick={onBack} tabIndex={-1}>
          <span className="key">Esc</span> Back
        </button>
        <button
          type="button"
          className="btn"
          ref={ref('reset')}
          onFocus={onFocusZone('reset')}
          onBlur={() => setAsking(false)}
          onClick={reset}
          tabIndex={-1}
        >
          <span className="key">R</span> {asking ? 'Reset? Enter again' : 'Reset'}
        </button>
        <button
          type="button"
          className={cx('btn primary', why && 'is-disabled')}
          aria-disabled={why ? true : undefined}
          aria-describedby={why ? 'launch-why' : undefined}
          ref={ref('launch')}
          onFocus={onFocusZone('launch')}
          onClick={launch}
          tabIndex={-1}
        >
          <span className="key">L</span> Launch: {MISSION_NAME}
        </button>
      </div>

      <div className="cols main">
        <div className="col">
          <div className="lbl">
            <span>Chassis</span>
            <span className="x">Hull, arms, legs: plating / frame</span>
          </div>
          <div className="ctab" role="radiogroup" aria-label="Chassis" onFocus={onFocusZone('chassis')}>
            <div className="k" />
            {chassisCols.map((c, i) => (
              <div
                key={c.id}
                ref={ref(`chassis-${i}`)}
                className={cx('head', colClass(c.id), c.id === hovChassis && c.id !== loadout.chassis && 'is-hover')}
                role="radio"
                aria-checked={c.id === loadout.chassis}
                tabIndex={i === chassisAt ? 0 : -1}
                onClick={() => {
                  setChassisAt(i);
                  change({ ...loadout, chassis: c.id });
                }}
                {...chassisHover(c.id)}
              >
                <b>
                  {c.id === loadout.chassis && <span className="mark">&#9679;</span>}
                  {c.name}
                </b>
                <span>{c.mass} t</span>
              </div>
            ))}
            {rows.map(([label, cell], r) => [
              <div key={label} className="k">
                {label}
              </div>,
              ...chassisCols.map((c) => (
                <div key={`${label}${c.id}`} className={colClass(c.id, r === rows.length - 1)} {...chassisHover(c.id)}>
                  {cell(c)}
                </div>
              )),
            ])}
          </div>
          <div className="gap" />
          <div className="lbl">
            <span>Paint</span>
          </div>
          <div className="paints" role="radiogroup" aria-label="Paint" onFocus={onFocusZone('paint')}>
            {PAINT_IDS.map((id, i) => {
              const p = PAINT[id];
              return (
                <div
                  key={id}
                  ref={ref(`paint-${i}`)}
                  className={cx('paint', id === loadout.paint && 'is-on')}
                  role="radio"
                  aria-checked={id === loadout.paint}
                  tabIndex={i === paintAt ? 0 : -1}
                  onClick={() => {
                    setPaintAt(i);
                    change({ ...loadout, paint: id });
                  }}
                  onMouseEnter={() => setHover(id === loadout.paint ? null : { kind: 'paint', id })}
                  onMouseLeave={() => setHover(null)}
                >
                  <span
                    className="sw"
                    style={{ background: `linear-gradient(135deg, ${p.base} 0 55%, ${p.dark} 55%)`, ['--stripe' as string]: p.stripe }}
                  />
                  <span className="nm">
                    {p.name}
                    <span className="pat">{p.pattern}</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <Stage ref={stage} loadout={stageLoadout} preview={stagePreview} selected={mount} onPick={pickMount} />

        <div className="col">
          <div className="lbl">
            <span>Mounts</span>
            <span>
              Fire group: 1 <span className="key">LMB</span> 2 <span className="key">RMB</span> 3 <span className="key">MMB</span>
            </span>
          </div>
          <div role="listbox" aria-label="Mounts" onFocus={onFocusZone('mounts')}>
            {MOUNTS.map((m) => {
              const fit = loadout.mounts[m];
              return (
                <div
                  key={m}
                  ref={ref(`mount-${m}`)}
                  className={cx('row mount', m === mount && 'is-on', !fit && 'is-empty')}
                  role="option"
                  aria-selected={m === mount}
                  tabIndex={m === mount ? 0 : -1}
                  onClick={() => pickMount(m)}
                >
                  <span className="slot">{MOUNT_NAME[m]}</span>
                  <span className="name">{fit ? WEAPONS[fit.weapon].name : 'Empty'}</span>
                  <span className="r">{fit ? WEAPONS[fit.weapon].tons : 0} t</span>
                  <span className={cx('grp', !fit && 'is-off')} role="radiogroup" aria-label={`Fire group, ${MOUNT_LOWER[m]}`}>
                    {([0, 1, 2] as const).map((g) => (
                      <i
                        key={g}
                        className={fit?.group === g ? 'is-on' : undefined}
                        role="radio"
                        aria-checked={fit?.group === g}
                        aria-disabled={!fit || undefined}
                        onClick={(e) => {
                          e.stopPropagation();
                          setGroup(m, g);
                        }}
                      >
                        {g + 1}
                      </i>
                    ))}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="gap" />
          <div className="lbl">
            <span>Fit {MOUNT_LOWER[mount]}</span>
            <span>{mountKind(mount)} weapons</span>
          </div>
          <div role="listbox" aria-label={`Weapons for the ${MOUNT_LOWER[mount]}`} onFocus={onFocusZone('fit')} onMouseLeave={() => setHoverRow(null)}>
            <div className="row thead" aria-hidden="true">
              <span className="name">Weapon</span>
              <span>t</span>
              <span>Dmg</span>
              <span>Heat</span>
              <span>Cycle</span>
              <span>Range</span>
              <span>Ammo</span>
            </div>
            {options.map((o, i) => {
              const w = o.weapon ? WEAPONS[o.weapon] : null;
              return (
                <div
                  key={o.weapon ?? 'empty'}
                  ref={ref(`fit-${i}`)}
                  className={cx('row opt', o.fitted && 'is-on', !w && 'is-empty', o.disabled && 'is-off')}
                  role="option"
                  aria-selected={o.fitted}
                  aria-disabled={o.disabled || undefined}
                  tabIndex={i === fitAt ? 0 : -1}
                  onClick={() => {
                    setFitAt(i);
                    fitRow(i);
                  }}
                  onMouseEnter={() => {
                    setHoverRow(i);
                    setHover(o.fitted || o.disabled ? null : { kind: 'fit', mount, weapon: o.weapon });
                  }}
                  onMouseLeave={() => setHover(null)}
                >
                  <span className="name">{w ? w.name : 'Empty'}</span>
                  {o.disabled ? (
                    <span className="why">{o.reason}</span>
                  ) : w ? (
                    <>
                      {o.over ? (
                        <span className="warn" title="Would be over payload">
                          {w.tons}!
                        </span>
                      ) : (
                        <span>{w.tons}</span>
                      )}
                      <span>{w.kind === 'homing' ? `${w.damage}×${w.count}` : w.damage}</span>
                      <span>{w.heat}</span>
                      <span>{w.cycle}</span>
                      <span>{w.range}</span>
                      <span>{w.ammo === null ? <span title="No ammo needed" aria-label="no ammo needed">&infin;</span> : w.ammo}</span>
                    </>
                  ) : (
                    <>
                      <span>0</span>
                      {[0, 1, 2, 3, 4].map((n) => (
                        <span key={n} className="dim">
                          &ndash;
                        </span>
                      ))}
                    </>
                  )}
                </div>
              );
            })}
            {inspected && (
              <div className="inspect plain">
                <b>{inspected.name}</b> {inspected.text}
                {inspected.warn && <span className="warn"> {inspected.warn}</span>}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="cols band" aria-live="polite">
        <div className="inst">
          <div className="lbl">
            <span>Firepower</span>
            <span>All firing, all hits</span>
          </div>
          <div className="read">
            <span className="big">{one(shown.firepower)}</span>
            {then && <DeltaMark d={firepowerDelta(now, then)} />}
            <span className="cap">damage a second</span>
          </div>
          <div className="lines">
            {MOUNTS.map((m) => {
              const fit = sl.mounts[m];
              return [
                <span key={`${m}s`} className="slot">
                  {MOUNT_SHORT[m]}
                </span>,
                <span key={`${m}n`} className={fit ? undefined : 'dim'}>
                  {fit ? WEAPONS[fit.weapon].name : 'Empty'}
                  {partPreview?.mount === m && <span className="s13 dim"> preview</span>}
                </span>,
                <span key={`${m}v`} className="r">
                  {fit ? one(weaponDps(fit.weapon)) : '–'}
                </span>,
              ];
            })}
          </div>
        </div>

        <div className="inst">
          <div className="lbl">
            <span>Payload and plating</span>
            <span>
              <b>{used}</b> of <b>{shown.payload} t</b> used<span className="x"> · each spare ton adds {DAMAGE.platingPerSpareTon * 100}% plating</span>
            </span>
          </div>
          <div className="read">
            {over > 0 ? (
              <>
                <span className="big bad">{over} t over</span>
                <span className="cap">payload</span>
              </>
            ) : (
              <>
                <span className="big">{bonus(shown.check.bonusPlating)}</span>
                {then && <DeltaMark d={platingDelta(now, then)} />}
                <span className="cap">plating</span>
              </>
            )}
          </div>
          <div className="bar" role="img" aria-label={`${used} of ${shown.payload} tons used`}>
            {blocks.map((b) =>
              b.inside > 0 ? (
                <div key={b.mount} className={cx('w', b.cand && 'cand')} style={{ width: pct(b.inside) }}>
                  {b.tons} t
                </div>
              ) : null,
            )}
            {spare > 0 && (
              <div className="spare" style={{ width: pct(spare) }}>
                {spare} t
              </div>
            )}
            {over > 0 && <div className="over" style={{ width: pct(over) }} />}
            <div className={cx('limit', over > 0 && 'bad')} style={{ left: pct(shown.payload) }} />
          </div>
          <div className="under">
            {blocks.map((b) => (
              <span key={b.mount} style={{ width: pct(b.tons) }}>
                {MOUNT_SHORT[b.mount]}
              </span>
            ))}
            {spare > 0 && <span style={{ width: pct(spare) }}>Spare</span>}
          </div>
          {barWhy ? (
            <div className={cx('msg plain', barWhy.tone)}>
              {barWhy.message}
              {barWhy.messageMore && <span className="x"> {barWhy.messageMore}</span>}
            </div>
          ) : (
            <div className="foot">
              Plating: hull {plateWas(now.plating.hull, shown.plating.hull)} · arms {plateWas(now.plating.arms, shown.plating.arms)} · legs{' '}
              {plateWas(now.plating.legs, shown.plating.legs)}
              <span className="x"> · frame does not change</span>
            </div>
          )}
        </div>

        <div className="inst heat">
          <div className="lbl">
            <span>Sustained fire</span>
            <span>Every trigger held, from cold</span>
          </div>
          <div className="read">
            <span className="big">{fig.figure}</span>
            {then && <DeltaMark d={fireDelta(now, then)} />}
            <span className="cap">
              {fig.caption.map((c, i) => (
                <span key={c}>
                  {i > 0 && <br />}
                  {c}
                </span>
              ))}
            </span>
          </div>
          <div className="trace">
            <svg viewBox="0 0 60 100" preserveAspectRatio="none" aria-hidden="true">
              <line className="lim" x1="0" y1="0" x2="60" y2="0" />
              <line className="wrn" x1="0" y1={WARN_Y} x2="60" y2={WARN_Y} />
              {then && now.fire && <polyline className="old" points={tracePoints(now.fire)} />}
              {shown.fire && <polyline className={then ? 'cand' : 'heat'} points={tracePoints(shown.fire)} />}
              {showStop && <line className="stop" x1={stop} y1="0" x2={stop} y2="100" />}
            </svg>
            <span className="y100">Shutdown</span>
            <span className="y70">Warning</span>
            <span className="x0">0</span>
            <span className="x60">{TRACE_SECONDS} s</span>
            {showStop && (
              <span className="xs" style={{ left: `${((100 * stop) / TRACE_SECONDS).toFixed(2)}%` }}>
                {seconds(stop)} s
              </span>
            )}
          </div>
          <div className="foot">
            Heat in <b>{one(shown.heatIn)}</b> a second · cooling <b>{one(COOLING)}</b> a second
          </div>
        </div>
      </div>

      <div className="ftr">
        <span>
          <b>Tab</b> next section
        </span>
        <span>
          <b>&uarr; &darr; &larr; &rarr;</b> move
        </span>
        <span>
          <b>Enter</b> fit
        </span>
        <span>
          <b>1 2 3</b> fire group
        </span>
        <span>
          <b>Del</b> empty the mount
        </span>
        <span>
          <b>Q E</b> turn mech
        </span>
        <span className="grow" />
        <span className="x">Hovering or focusing a part shows what it would change</span>
      </div>
    </div>
  );
};
