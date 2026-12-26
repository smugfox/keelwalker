import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { CHASSIS } from '../../data/chassis';
import { WEAPONS } from '../../data/weapons';
import { LabView } from '../../render/world/labView';
import type { Loadout, MountId, WeaponId } from '../../types';
import { MOUNT_SHORT, MOUNTS, ROLE } from './copy';
import { cx } from './Menu';

/** The mockup's box is 840 x 1050; the rule's ticks are measured in that box. */
const BOX_W = 840;
const RULE = { x: 4, short: 12, long: 22, own: 34, dots: 230 } as const;
const METERS = 13;

export interface StageHandle {
  turn(direction: -1 | 1): void;
  front(): void;
}

interface Props {
  /** The loadout as it would be with a chassis or paint preview, and without a part preview. */
  loadout: Loadout;
  /** A part shown on a mount without fitting it. */
  preview: { mount: MountId; weapon: WeaponId | null } | null;
  selected: MountId;
  onPick(mount: MountId): void;
}

/**
 * The live mech, its height rule, and a tag for each mount joined to its hardpoint. The model is
 * drawn by `LabView` only when something changes; lines, brackets and ticks are written here after
 * each draw, straight to the DOM.
 */
export const Stage = forwardRef<StageHandle, Props>(({ loadout, preview, selected, onPick }, handle) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<LabView | null>(null);
  const tags = useRef<Partial<Record<MountId, HTMLDivElement | null>>>({});
  const labels = useRef<(HTMLSpanElement | null)[]>([]);
  /** What the overlay needs to know about the React state, read at draw time. */
  const now = useRef({ selected, preview, height: CHASSIS[loadout.chassis].height });
  now.current = { selected, preview, height: CHASSIS[loadout.chassis].height };
  const shown = preview ? { ...loadout, mounts: { ...loadout.mounts, [preview.mount]: preview.weapon ? { weapon: preview.weapon, group: loadout.mounts[preview.mount]?.group ?? 0 } : null } } : loadout;

  /** Writes the lines, brackets and the height rule. */
  const place = useRef<() => void>(() => undefined);
  place.current = (): void => {
    const v = view.current;
    const s = svg.current;
    const c = canvas.current;
    if (!v || !s || !c) return;
    const w = c.clientWidth;
    const k = w / BOX_W;
    const marks = v.projectMounts();
    const { selected: sel, preview: pre, height } = now.current;
    const el = (name: string): SVGElement => s.querySelector(`[data-k="${name}"]`) as SVGElement;
    for (const mount of MOUNTS) {
      const m = marks[mount];
      const tag = tags.current[mount];
      const line = el(`line-${mount}`);
      const brackets = el(`br-${mount}`);
      if (!m || !tag) continue;
      // From the side of the tag that faces the mech.
      const right = mount === 'rightArm';
      const x0 = tag.offsetLeft + (right ? tag.offsetWidth : 0);
      const y0 = tag.offsetTop + tag.offsetHeight / 2;
      line.setAttribute('points', `${x0.toFixed(1)},${y0.toFixed(1)} ${m.x.toFixed(1)},${m.y.toFixed(1)}`);
      line.setAttribute('class', cx(mount === sel && 'sel', m.hidden && 'hid'));
      const { left, top, width, height: h } = m.box;
      const a = Math.min(16 * k, width / 3, h / 3);
      const r = left + width;
      const b = top + h;
      const on = mount === sel;
      brackets.setAttribute(
        'd',
        on ? `M${left},${top + a}V${top}H${left + a} M${r - a},${top}H${r}V${top + a} M${r},${b - a}V${b}H${r - a} M${left + a},${b}H${left}V${b - a}` : '',
      );
      brackets.setAttribute('class', cx(pre && pre.mount === mount ? 'dash' : 'hot', m.hidden && 'hid'));
    }
    // The height rule: a tick a meter, longer at 0, 5 and 10, and this chassis's height.
    const y = (meters: number): number => v.projectHeight(meters).y;
    const x = RULE.x * k;
    el('rule').setAttribute('d', `M${x},${y(0)}V${y(METERS)}`);
    let ticks = '';
    for (let i = 0; i <= METERS; i++) ticks += `M${x},${y(i)}H${(i % 5 === 0 ? RULE.long : RULE.short) * k}`;
    el('ticks').setAttribute('d', ticks);
    const yh = y(height);
    el('own').setAttribute('d', `M${x},${yh}H${RULE.own * k}`);
    el('dots').setAttribute('d', `M${RULE.own * k},${yh}H${RULE.dots * k}`);
    const tickLabels: readonly [number, string][] = [[0, '0 m'], [5, '5 m'], [10, '10 m'], [height, `${height.toFixed(1)} m`]];
    tickLabels.forEach(([meters, text], i) => {
      const label = labels.current[i];
      if (!label) return;
      // A round label too near this chassis's own gives way to it.
      const hide = i < 3 && Math.abs(meters - height) < 1.6;
      label.style.display = hide ? 'none' : '';
      label.style.top = `${y(meters)}px`;
      label.textContent = text;
    });
  };

  useEffect(() => {
    const c = canvas.current;
    if (!c) return undefined;
    const v = new LabView(c);
    view.current = v;
    v.onDraw = () => place.current();
    const watch = new ResizeObserver(() => v.resize());
    watch.observe(c);
    return () => {
      watch.disconnect();
      v.dispose();
      view.current = null;
    };
  }, []);

  useEffect(() => {
    view.current?.setLoadout(loadout);
  }, [loadout]);
  useEffect(() => {
    view.current?.setPreview(preview?.mount ?? null, preview?.weapon ?? null);
  }, [preview]);
  // A new selection or a tag that changed size moves lines without a new draw of the mech.
  useLayoutEffect(() => place.current());

  useImperativeHandle(handle, () => ({
    turn: (d) => view.current?.turn(d),
    front: () => view.current?.front(),
  }));

  const drag = useRef<number | null>(null);
  const spec = CHASSIS[loadout.chassis];

  return (
    <div className="stage">
      <h1>
        {spec.name}
        <span>
          {ROLE[spec.id]} · {spec.mass} t
        </span>
        {spec.id !== 'trawler' && <span className="standin">Stand-in model: Trawler shape, scaled</span>}
      </h1>
      <div
        ref={box}
        className={`mechbox c-${spec.id}`}
        onPointerDown={(e) => {
          if (e.button !== 0 || (e.target as Element).closest('.mtag')) return;
          drag.current = e.clientX;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (drag.current === null) return;
          view.current?.turnBy((e.clientX - drag.current) * 0.01);
          drag.current = e.clientX;
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onDoubleClick={() => view.current?.front()}
      >
        <canvas ref={canvas} role="img" aria-label={`${spec.name} with the current loadout, seen from the front left`} />
        <svg ref={svg} aria-hidden="true">
          <path data-k="rule" />
          <path data-k="ticks" />
          <path data-k="own" className="hot" />
          <path data-k="dots" className="dots" />
          {MOUNTS.map((m) => (
            <g key={m}>
              <polyline data-k={`line-${m}`} />
              <path data-k={`br-${m}`} />
            </g>
          ))}
        </svg>
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className={i === 3 ? 'tick own' : 'tick'}
            ref={(el) => {
              labels.current[i] = el;
            }}
          />
        ))}
        {MOUNTS.map((mount) => {
          const fit = shown.mounts[mount];
          const pre = preview?.mount === mount;
          return (
            <div
              key={mount}
              ref={(el) => {
                tags.current[mount] = el;
              }}
              className={cx('mtag', `t-${mount}`, mount === selected && 'is-on', pre && 'is-preview')}
              onClick={() => onPick(mount)}
            >
              {MOUNT_SHORT[mount]}
              {pre ? (
                <>
                  {' · '}
                  <em>preview</em>
                </>
              ) : (
                fit && ` · grp ${fit.group + 1}`
              )}
              <b>{fit ? WEAPONS[fit.weapon].name : 'Empty'}</b>
            </div>
          );
        })}
      </div>
      <div className="view">
        <span className="key">Q</span> <span className="key">E</span> turn &nbsp; <span className="key">Home</span> front
      </div>
    </div>
  );
});
Stage.displayName = 'Stage';
