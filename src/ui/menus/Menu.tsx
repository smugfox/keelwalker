import { type MouseEvent as ReactMouseEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { CONTROLS } from './copy';

/** A key the screen on show may take. Return true when it was used. */
export type KeyHandler = (e: KeyboardEvent) => boolean;

export interface MenuItem {
  readonly id: string;
  readonly label: ReactNode;
  /** Shown at the right. A function sees whether the item has focus. */
  readonly val?: ReactNode | ((focused: boolean) => ReactNode);
  /** Asks first, in place, with this sentence. A second Enter confirms. */
  readonly ask?: string;
  readonly disabled?: boolean;
  readonly onSelect: () => void;
  /** ← and →, for a value. Enter and a click step it up, unless `selects`. */
  readonly onChange?: (direction: -1 | 1) => void;
  /** Enter and a click on the item call `onSelect` even though it has a value. The arrows still step it. */
  readonly selects?: boolean;
}

/** The clickable ◀ and ▶ of a value: a click on one steps the value that way. */
export const StepArrow = ({ direction }: { direction: -1 | 1 }) => (
  <span className="step" aria-hidden="true" data-step={direction}>
    {direction < 0 ? '\u25C0' : '\u25B6'}
  </span>
);

const stepOf = (target: EventTarget | null): -1 | 1 | null => {
  const at = target instanceof Element ? target.closest('[data-step]') : null;
  const step = at?.getAttribute('data-step');
  return step === '-1' ? -1 : step === '1' ? 1 : null;
};

/** The Sound item's value: Off when muted, else ten cells and a percent, with ← → arrows. */
export const SoundValue = ({ muted, volume }: { muted: boolean; volume: number }) => {
  const filled = Math.round(volume * 10);
  return (
    <>
      <StepArrow direction={-1} />{' '}
      {muted ? (
        <b>Off</b>
      ) : (
        <>
          <span className="vol" aria-hidden="true">
            {Array.from({ length: 10 }, (_, i) => (
              <i key={i} className={i < filled ? 'on' : undefined} />
            ))}
          </span>{' '}
          <b>{Math.round(volume * 100)}%</b>
        </>
      )}{' '}
      <StepArrow direction={1} />
    </>
  );
};

const cx = (...names: (string | false | null | undefined)[]): string => names.filter(Boolean).join(' ');

/**
 * The menu of the title, pause and results screens. ↑ ↓ move and wrap, Enter or Space select, ← →
 * change a value. Items that end something ask first, in place; Esc, an arrow or a click elsewhere
 * cancels. The focused item holds the browser's focus too, so a screen reader follows it.
 */
export const useMenu = (items: readonly MenuItem[], start = 0) => {
  const [focus, setFocus] = useState(start);
  const [asking, setAsking] = useState<string | null>(null);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const at = Math.min(focus, items.length - 1);

  useEffect(() => {
    refs.current[at]?.focus({ preventScroll: true });
  }, [at, asking]);

  // A click anywhere else cancels a question.
  useEffect(() => {
    if (!asking) return undefined;
    const cancel = (e: MouseEvent): void => {
      if (!(e.target instanceof Element) || !e.target.closest('.is-ask')) setAsking(null);
    };
    document.addEventListener('mousedown', cancel);
    return () => document.removeEventListener('mousedown', cancel);
  }, [asking]);

  const select = (i: number): void => {
    const item = items[i];
    if (!item || item.disabled) return;
    if (item.ask && asking !== item.id) {
      setAsking(item.id);
      return;
    }
    setAsking(null);
    item.onSelect();
  };

  const move = (d: number): void => {
    setAsking(null);
    setFocus((at + d + items.length) % items.length);
  };

  const onKey: KeyHandler = (e) => {
    switch (e.code) {
      case 'ArrowUp':
        move(-1);
        return true;
      case 'ArrowDown':
        move(1);
        return true;
      case 'Enter':
      case 'NumpadEnter':
      case 'Space': {
        const item = items[at];
        // On a value, Enter steps it.
        if (item?.onChange && !item.ask && !item.selects) item.onChange(1);
        else select(at);
        return true;
      }
      case 'ArrowLeft':
      case 'ArrowRight':
        setAsking(null);
        items[at]?.onChange?.(e.code === 'ArrowLeft' ? -1 : 1);
        return true;
      case 'Escape':
        if (!asking) return false;
        setAsking(null);
        return true;
      default:
        return false;
    }
  };

  const menu = (
    <div className="menu" role="menu">
      {items.map((item, i) => {
        const focused = i === at;
        const ref = (el: HTMLDivElement | null): void => {
          refs.current[i] = el;
        };
        const click = (e: ReactMouseEvent): void => {
          setFocus(i);
          const step = item.onChange && !item.ask ? stepOf(e.target) : null;
          if (step && item.onChange) item.onChange(step);
          else if (item.onChange && !item.ask && !item.selects) item.onChange(1);
          else select(i);
        };
        if (asking === item.id) {
          return (
            <div key={item.id} ref={ref} className="item is-ask is-focus plain" role="menuitem" tabIndex={0} onClick={click}>
              {item.ask}
            </div>
          );
        }
        const val = typeof item.val === 'function' ? item.val(focused) : item.val;
        return (
          <div
            key={item.id}
            ref={ref}
            className={cx('item', focused && 'is-focus', item.disabled && 'is-off')}
            role="menuitem"
            aria-disabled={item.disabled || undefined}
            tabIndex={focused ? 0 : -1}
            onClick={click}
          >
            {item.label}
            {val !== undefined && val !== null && <span className="val">{val}</span>}
          </div>
        );
      })}
    </div>
  );

  return { menu, onKey, asking, focus: at, setFocus };
};

/** The keys, as a sheet over the picture. Always open in pause; opened from the title. */
export const ControlsSheet = ({ closable }: { closable: boolean }) => (
  <div className="sheet" aria-label="Controls" role="region">
    <div className="lbl">
      <span>Controls</span>
      {closable && (
        <span>
          <span className="key">Esc</span> close
        </span>
      )}
    </div>
    <div className="keys">
      {CONTROLS.map(([key, does]) => (
        <div key={key}>
          <span>{key}</span>
          <span className="dim plain">{does}</span>
        </div>
      ))}
    </div>
  </div>
);

export const Footer = ({ keys }: { keys: readonly (readonly [string, string])[] }) => (
  <div className="ftr">
    {keys.map(([k, does]) => (
      <span key={k}>
        <b>{k}</b> {does}
      </span>
    ))}
  </div>
);

export { cx };
