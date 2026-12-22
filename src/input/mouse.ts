import { CONTROLS } from '../data/controls';
import type { MechCommands } from '../types';

export interface MouseHooks {
  /** The canvas was clicked while the pointer was free. */
  onEngage(): void;
  /** The pointer lock went away without `unlock`, usually through Esc. */
  onLockLost(): void;
  /** Read on every step, since it can be changed while playing. */
  sensitivity(): number;
}

/** Mouse button to fire group: left is group 0, right is group 1, middle is group 2. */
const groupOf = (button: number): 0 | 1 | 2 | null => (button === 0 ? 0 : button === 2 ? 1 : button === 1 ? 2 : null);

/**
 * Pointer-locked aiming. Movement piles up until a sim step takes it, so a frame with no step loses
 * nothing and a frame with two doesn't count it twice. Ignored while the pointer isn't locked.
 */
export class MouseInput {
  private dx = 0;
  private dy = 0;
  private readonly held: [boolean, boolean, boolean] = [false, false, false];
  private readonly tapped: [boolean, boolean, boolean] = [false, false, false];
  private wasLocked = false;
  /** The game itself is letting go, so nothing was lost. The event comes later. */
  private lettingGo = false;
  private readonly abort = new AbortController();

  constructor(
    private readonly doc: Document,
    private readonly canvas: HTMLElement,
    win: EventTarget,
    private readonly hooks: MouseHooks,
  ) {
    const { signal } = this.abort;
    const on = <E extends Event>(target: EventTarget, type: string, handler: (e: E) => void): void =>
      target.addEventListener(type, handler as (e: Event) => void, { signal });

    on<MouseEvent>(canvas, 'mousedown', (e) => this.press(e));
    on<MouseEvent>(doc, 'mouseup', (e) => {
      const group = groupOf(e.button);
      if (group !== null) this.held[group] = false;
    });
    on<MouseEvent>(doc, 'mousemove', (e) => {
      if (!this.locked) return;
      this.dx += e.movementX;
      this.dy += e.movementY;
    });
    on(canvas, 'contextmenu', (e) => e.preventDefault());
    on(canvas, 'auxclick', (e) => e.preventDefault());
    on(doc, 'pointerlockchange', () => {
      const locked = this.locked;
      const lost = this.wasLocked && !locked && !this.lettingGo;
      this.lettingGo = false;
      this.wasLocked = locked;
      this.release();
      if (lost) this.hooks.onLockLost();
    });
    on(win, 'blur', () => this.release());
  }

  get locked(): boolean {
    return this.doc.pointerLockElement === this.canvas;
  }

  /** A browser may refuse, for instance right after Esc. The next click tries again. */
  requestLock(): void {
    try {
      // Older browsers return nothing, newer ones a promise that rejects on refusal.
      Promise.resolve(this.canvas.requestPointerLock()).catch(() => undefined);
    } catch {
      // Refused synchronously.
    }
  }

  unlock(): void {
    if (!this.locked) return;
    this.lettingGo = true;
    this.doc.exitPointerLock();
  }

  release(): void {
    this.dx = this.dy = 0;
    this.held.fill(false);
    this.tapped.fill(false);
  }

  /** Call once per sim step, after the keyboard. */
  sample(out: MechCommands): void {
    const s = CONTROLS.mouseRadiansPerPixel * this.hooks.sensitivity();
    // Right on screen is a turn to the right, which is negative yaw. Up is positive pitch.
    out.aimYaw = 0 - this.dx * s;
    out.aimPitch = 0 - this.dy * s;
    this.dx = this.dy = 0;
    out.fire[0] ||= this.held[0] || this.tapped[0];
    out.fire[1] ||= this.held[1] || this.tapped[1];
    out.fire[2] ||= this.held[2] || this.tapped[2];
    this.tapped.fill(false);
  }

  dispose(): void {
    this.abort.abort();
  }

  private press(e: MouseEvent): void {
    // The middle button would start the browser's drag-to-scroll.
    if (e.button === 1) e.preventDefault();
    const group = groupOf(e.button);
    if (group === null) return;
    // The click that takes the controls doesn't also fire.
    if (!this.locked) {
      if (group === 0) {
        this.hooks.onEngage();
        this.requestLock();
      }
      return;
    }
    this.held[group] = this.tapped[group] = true;
  }
}
