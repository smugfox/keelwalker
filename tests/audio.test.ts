import { describe, expect, it } from 'vitest';
import { GameAudio } from '../src/audio/audio';
import { Throttle, VoicePool, distanceGain, footfallGain, footfallPitch } from '../src/audio/mix';

describe('VoicePool', () => {
  it('never plays more than it has voices', () => {
    const pool = new VoicePool(4);
    for (let i = 0; i < 20; i++) pool.take(0, 1, 1);
    expect(pool.active(0.5)).toBe(4);
    expect(pool.active(2)).toBe(0);
  });

  it('drops a quiet sound rather than cut off an important one', () => {
    const pool = new VoicePool(2);
    pool.take(0, 1, 5);
    pool.take(0, 1, 5);
    expect(pool.take(0.1, 1, 1)).toBe(-1);
    expect(pool.take(0.1, 1, 5)).toBeGreaterThanOrEqual(0);
  });

  it('steals the lowest priority, and among equals the one nearest its end', () => {
    const pool = new VoicePool(3);
    const long = pool.take(0, 3, 1);
    const short = pool.take(0, 1, 1);
    pool.take(0, 0.5, 4);
    expect(pool.take(0.1, 1, 2)).toBe(short);
    expect(pool.take(0.1, 1, 2)).toBe(long);
  });
});

describe('Throttle', () => {
  it('plays one thud for collisions in neighboring steps', () => {
    const throttle = new Throttle();
    expect(throttle.allow('thud', 10, 0.25)).toBe(true);
    expect(throttle.allow('thud', 10 + 1 / 60, 0.25)).toBe(false);
    expect(throttle.allow('thud', 10.3, 0.25)).toBe(true);
    expect(throttle.allow('other', 10.3, 0.25)).toBe(true);
  });
});

describe('footfalls and distance', () => {
  it('sounds lower and louder the harder they land, and quieter farther off', () => {
    expect(footfallPitch(1)).toBeLessThan(footfallPitch(0.3));
    expect(footfallGain(1)).toBeGreaterThan(footfallGain(0.3));
    expect(distanceGain(0)).toBe(1);
    expect(distanceGain(200)).toBeLessThan(0.1);
  });
});

describe('GameAudio', () => {
  it('makes no audio context before a click or key press', () => {
    // There is none in this environment, so building one too early would throw.
    const audio = new GameAudio(new EventTarget());
    audio.setActive(false);
    audio.setActive(true);
    audio.reset();
    audio.toggleMute();
    expect(audio.muted).toBe(true);
  });
});
