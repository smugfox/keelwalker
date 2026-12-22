import { describe, expect, it } from 'vitest';
import { CONTROLS } from '../src/data/controls';
import { KeyboardInput } from '../src/input/keyboard';
import { MouseInput } from '../src/input/mouse';
import { FixedLoop } from '../src/loop';
import { createCommands } from '../src/sim/commands';

const event = (type: string, fields: object = {}): Event => Object.assign(new Event(type), fields);

const setupMouse = (refuse = false) => {
  const doc = Object.assign(new EventTarget(), {
    pointerLockElement: null as unknown,
    exitPointerLock: () => setLocked(false),
  });
  const canvas = Object.assign(new EventTarget(), {
    requestPointerLock: () => (refuse ? Promise.reject(new Error('refused')) : (setLocked(true), Promise.resolve())),
  });
  const setLocked = (on: boolean): void => {
    doc.pointerLockElement = on ? canvas : null;
    doc.dispatchEvent(event('pointerlockchange'));
  };
  const win = new EventTarget();
  const seen = { engaged: 0, lost: 0, sensitivity: 1 };
  const mouse = new MouseInput(doc as unknown as Document, canvas as unknown as HTMLElement, win, {
    onEngage: () => seen.engaged++,
    onLockLost: () => seen.lost++,
    sensitivity: () => seen.sensitivity,
  });
  const move = (movementX: number, movementY: number) =>
    doc.dispatchEvent(event('mousemove', { movementX, movementY }));
  const down = (button: number) => canvas.dispatchEvent(event('mousedown', { button }));
  const up = (button: number) => doc.dispatchEvent(event('mouseup', { button }));
  return { mouse, win, seen, move, down, up, setLocked };
};

const canvasOf = (mouse: MouseInput): EventTarget => (mouse as unknown as { canvas: EventTarget }).canvas;

const sample = (mouse: MouseInput) => {
  const c = createCommands();
  mouse.sample(c);
  return c;
};

describe('MouseInput', () => {
  it('turns right for movement to the right and looks up for movement up', () => {
    const { mouse, move, setLocked } = setupMouse();
    setLocked(true);
    move(10, -5);
    const c = sample(mouse);
    expect(c.aimYaw).toBeCloseTo(-10 * CONTROLS.mouseRadiansPerPixel);
    expect(c.aimPitch).toBeCloseTo(5 * CONTROLS.mouseRadiansPerPixel);
  });

  it('reports a lock lost to the browser, but not one the game gave up', () => {
    const { mouse, setLocked, seen } = setupMouse();
    setLocked(true);
    mouse.unlock();
    expect(mouse.locked).toBe(false);
    expect(seen.lost).toBe(0);
    setLocked(true);
    setLocked(false);
    expect(seen.lost).toBe(1);
  });

  it('scales the aim with the live sensitivity', () => {
    const { mouse, move, setLocked, seen } = setupMouse();
    setLocked(true);
    seen.sensitivity = 0.5;
    move(10, 0);
    expect(sample(mouse).aimYaw).toBeCloseTo(-5 * CONTROLS.mouseRadiansPerPixel);
  });

  it.each([24, 45, 60, 144, 240])('loses and doubles no movement at %i fps', (fps) => {
    const { mouse, move, setLocked } = setupMouse();
    setLocked(true);
    let total = 0;
    const commands = createCommands();
    const loop = new FixedLoop(
      () => {
        mouse.sample(commands);
        total += commands.aimYaw;
      },
      () => undefined,
    );
    for (let i = 0; i < fps; i++) {
      move(3, 0);
      loop.frame((i * 1000) / fps);
    }
    // One more frame, long enough to hold a step.
    loop.frame(1000 + 50);
    expect(total).toBeCloseTo(-3 * fps * CONTROLS.mouseRadiansPerPixel);
  });

  it('ignores movement and buttons while not locked, and the locking click does not fire', () => {
    const { mouse, move, down, seen } = setupMouse();
    move(50, 50);
    down(0);
    expect(seen.engaged).toBe(1);
    expect(mouse.locked).toBe(true);
    const c = sample(mouse);
    expect(c.aimYaw).toBe(0);
    expect(c.fire).toEqual([false, false, false]);
  });

  it('keeps a click shorter than a frame for one step', () => {
    const { mouse, down, up, setLocked } = setupMouse();
    setLocked(true);
    down(0);
    up(0);
    down(2);
    up(2);
    down(1);
    up(1);
    expect(sample(mouse).fire).toEqual([true, true, true]);
    expect(sample(mouse).fire).toEqual([false, false, false]);
  });

  it('fires group 2 on the middle button and stops the browser from scrolling with it', () => {
    const { mouse, setLocked } = setupMouse();
    setLocked(true);
    const press = Object.assign(new Event('mousedown', { cancelable: true }), { button: 1 });
    canvasOf(mouse).dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    expect(sample(mouse).fire).toEqual([false, false, true]);
  });

  it('drops held buttons on blur and on losing the lock, and reports the loss once', () => {
    const { mouse, win, down, setLocked, seen } = setupMouse();
    setLocked(true);
    down(0);
    win.dispatchEvent(event('blur'));
    expect(sample(mouse).fire[0]).toBe(false);
    down(0);
    setLocked(false);
    expect(sample(mouse).fire[0]).toBe(false);
    expect(seen.lost).toBe(1);
  });

  it('swallows a refused lock', async () => {
    const { mouse, down } = setupMouse(true);
    down(0);
    await Promise.resolve();
    expect(mouse.locked).toBe(false);
  });
});

describe('KeyboardInput', () => {
  const setup = () => {
    const target = new EventTarget();
    const keys = new KeyboardInput(target as unknown as Window);
    const key = (type: 'keydown' | 'keyup', code: string, extra: object = {}) =>
      target.dispatchEvent(event(type, { code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, ...extra }));
    const read = () => {
      const c = createCommands();
      keys.sample(c);
      return c;
    };
    return { input: keys, target, key, read };
  };

  it('registers a tap shorter than a frame for exactly one step', () => {
    const { key, read } = setup();
    for (const code of ['KeyC', 'KeyF', 'KeyO', 'Digit1', 'Digit2']) {
      key('keydown', code);
      key('keyup', code);
    }
    const c = read();
    expect([c.recenter, c.flush, c.override, c.fire[0], c.fire[1]]).toEqual([true, true, true, true, true]);
    const next = read();
    expect([next.recenter, next.flush, next.override, next.fire[0], next.fire[1]]).toEqual([
      false, false, false, false, false,
    ]);
  });

  it('zooms while either Shift is held, and still drives', () => {
    const { input, key, read, target } = setup();
    expect(input.zoom).toBe(false);
    key('keydown', 'ShiftLeft', { shiftKey: true });
    key('keydown', 'KeyW', { shiftKey: true });
    expect(input.zoom).toBe(true);
    expect(read().throttle).toBe(1);
    key('keyup', 'ShiftLeft');
    expect(input.zoom).toBe(false);
    key('keydown', 'ShiftRight', { shiftKey: true });
    expect(input.zoom).toBe(true);
    target.dispatchEvent(new Event('blur'));
    expect(input.zoom).toBe(false);
  });

  it.each(['Digit3', 'KeyQ'])('fires group 2 on %s', (code) => {
    const { key, read } = setup();
    key('keydown', code);
    expect(read().fire).toEqual([false, false, true]);
    key('keyup', code);
    expect(read().fire).toEqual([false, false, false]);
  });

  it('leaves browser shortcuts alone', () => {
    const { key, read } = setup();
    key('keydown', 'KeyF', { ctrlKey: true });
    expect(read().flush).toBe(false);
  });
});
