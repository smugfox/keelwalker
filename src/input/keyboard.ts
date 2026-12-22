import type { MechCommands } from '../types';

/** Keys that drive the mech. */
export const SIM_KEYS: ReadonlySet<string> = new Set([
  'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyX', 'KeyC', 'KeyF', 'KeyO', 'Digit1', 'Digit2',
  'Digit3', 'KeyQ',
]);

/** Held to magnify the view. The sim never hears of it. */
const ZOOM_KEYS: ReadonlySet<string> = new Set(['ShiftLeft', 'ShiftRight']);

/** Physical key positions, so WASD stays in place on any layout. */
export class KeyboardInput {
  private readonly held = new Set<string>();
  /** Taps shorter than a frame still count for one step. */
  private readonly tapped = new Set<string>();
  private readonly abort = new AbortController();

  constructor(target: Window) {
    const { signal } = this.abort;
    target.addEventListener(
      'keydown',
      (e) => {
        if (!(SIM_KEYS.has(e.code) || ZOOM_KEYS.has(e.code)) || e.ctrlKey || e.metaKey || e.altKey) return;
        if (!e.repeat) this.tapped.add(e.code);
        this.held.add(e.code);
      },
      { signal },
    );
    target.addEventListener('keyup', (e) => this.held.delete(e.code), { signal });
    // No keyup arrives while another window has focus, so let go of everything.
    target.addEventListener('blur', () => this.release(), { signal });
  }

  get zoom(): boolean {
    for (const code of ZOOM_KEYS) if (this.held.has(code)) return true;
    return false;
  }

  release(): void {
    this.held.clear();
    this.tapped.clear();
  }

  /** Call once per sim step, before the mouse, which adds to the triggers. */
  sample(out: MechCommands): void {
    out.throttle = this.down('KeyW') - this.down('KeyS');
    out.turn = this.down('KeyD') - this.down('KeyA');
    out.stop = this.down('KeyX') === 1;
    out.recenter = this.down('KeyC') === 1;
    out.flush = this.down('KeyF') === 1;
    out.override = this.down('KeyO') === 1;
    out.fire[0] = this.down('Digit1') === 1;
    out.fire[1] = this.down('Digit2') === 1;
    out.fire[2] = this.down('Digit3') === 1 || this.down('KeyQ') === 1;
    this.tapped.clear();
  }

  dispose(): void {
    this.abort.abort();
  }

  private down(code: string): number {
    return this.held.has(code) || this.tapped.has(code) ? 1 : 0;
  }
}
