/**
 * How sharp the 3D view is drawn. The game is limited by pixels, not draw calls: on Retina screens 4x MSAA at
 * full resolution is most of the frame. The HUD and menus are HTML and stay sharp whatever this says.
 */
export const RESOLUTION = {
  /** Never more pixels per CSS pixel than this. */
  maxPixelRatio: 2,
  /**
   * Pixels a frame at the start. Measured 2026-12-28 on an Apple M4, wave one, MSAA on: 60 fps up to about
   * 3.7 million, 53 at 4.5 million, 26 at 14.7 million (2560x1440 at 2x).
   */
  startPixels: 3_700_000,
  /** Never fewer pixels per CSS pixel than this, however slow the machine. */
  minPixelRatio: 0.6,
  /** Frames are averaged over this long before the resolution changes. */
  windowMs: 1000,
  /**
   * An average frame slower than this (56 fps) takes the resolution down a step. On a 60 Hz screen that is a
   * dropped frame every few frames, which reads as judder.
   */
  slowFrameMs: 1000 / 56,
  /** An average frame at least this fast (58 fps) counts as calm. A try up is kept only if its first second is calm. */
  calmFrameMs: 1000 / 58,
  /** Each step changes the pixel count by this factor: about 15% on each side. */
  stepPixels: 0.72,
  /**
   * How long it must stay calm before trying a step up. Doubles after each failed try, up to `maxUpAfterMs`: each
   * change costs one long frame (up to about 80 ms measured) while the GPU resizes its buffers.
   */
  upAfterMs: 10_000,
  maxUpAfterMs: 160_000,
  /** A frame longer than this is a hitch (a load, a tab switch), not a slow machine: the window starts again. */
  hitchMs: 100,
} as const;

/**
 * The game draws at most this often. On a 120 Hz screen it draws every other refresh: an even 60 fps, the
 * spec's target. Without it an M4 at 5K managed 57 fps on a 120 Hz screen with 94% of frames late, which reads
 * as judder. 9.5 ms lets 60, 90 and 100 Hz screens draw every refresh, and 120, 144 and 165 Hz every other.
 */
export const MIN_FRAME_MS = 9.5;
