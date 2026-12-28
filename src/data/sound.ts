/**
 * Every sound's numbers: levels, pitches and times. Some play recordings, mixed by scripts/sounds from the
 * sources in docs/CREDITS.md. The rest are made in code from oscillators and noise, and so is the stand-in
 * for each recording that hasn't loaded.
 * The player asked for nothing high or piercing, so pitches and tone cutoffs stay low: no oscillator
 * goes above MAX_PITCH, and the sounds that repeat are soft.
 */
import type { GunId } from '../types';

export const MAX_PITCH = 600;

/** The player's volume, a share of `MIX.master`. The first default (1) was far too loud. */
export const VOLUME = { default: 0.4, step: 0.1 } as const;

export const MIX = {
  /** Full volume. The player's volume scales it. */
  master: 0.55,
  voices: 22,
  /** A compressor before the speakers, so a pile of blasts doesn't clip. */
  limiter: { threshold: -8, ratio: 20, attack: 0.002, release: 0.2 },
  attack: 0.005,
  /** Meters at which an ordinary sound is half as loud, and an explosion. */
  reach: 45,
  blastReach: 160,
  /** Meters a second, for how late a distant blast is heard. */
  soundSpeed: 343,
  /** Cutoff left, as a share, for a sound from very far off. */
  farMuffle: 0.3,
  /** The same for everything outside the hull, heard from the cockpit. */
  hullMuffle: 0.55,
  /** A wall can report two collisions in neighboring steps. */
  thudGap: 0.25,
} as const;

/** One voice of a sound. */
export interface Layer {
  /** 'noise' for the noise buffer, otherwise an oscillator. */
  wave: OscillatorType | 'noise';
  filter: BiquadFilterType;
  /** Filter cutoff or center, Hz. */
  cutoff: number;
  /** Oscillator pitch at the start and end. Ignored for noise. */
  from?: number;
  to?: number;
  gain: number;
  seconds: number;
  delay?: number;
}

/** Files in public/sounds, without the ending. */
export const SAMPLES = [
  'step1', 'step2', 'step3', 'step4', 'cannon1', 'cannon2', 'cannon3', 'arcStart', 'arcLoop', 'hull1', 'hull2', 'hull3', 'reactor', 'servo',
  'rockets1', 'rockets2', 'mortar', 'rivet1', 'rivet2', 'rivet3', 'needle', 'clang1', 'clang2', 'dirt1', 'dirt2', 'brine', 'burst1', 'burst2',
  'boom1', 'boom2', 'wreck', 'mechDown', 'plating', 'clack', 'heat', 'incoming', 'alarm', 'waveHorn', 'clear', 'won', 'lost', 'powerDown',
  'powerUp', 'override', 'vent', 'repair', 'sled',
] as const;
export type SampleId = (typeof SAMPLES)[number];

/** A recording, played once. */
export interface Recording {
  /** Takes of the same sound. One is picked each time, never the same twice running. */
  takes: readonly SampleId[];
  gain: number;
  /** Playback speed. Below 1 is lower, longer and bigger. */
  rate: number;
  /** Share the speed may stray either way, so repeats differ. */
  stray: number;
  /** Tone cutoff, Hz. */
  cutoff: number;
}

export interface SoundSpec {
  /** Plays in place of the layers once it has loaded. */
  recording?: Recording;
  /** Higher keeps its voice when there are too many sounds. */
  priority: number;
  /** Seconds before the same source may sound it again. */
  gap: number;
  layers: readonly Layer[];
}

const noise = (filter: BiquadFilterType, cutoff: number, gain: number, seconds: number, delay = 0): Layer => ({
  wave: 'noise', filter, cutoff, gain, seconds, delay,
});
const osc = (wave: OscillatorType, from: number, to: number, gain: number, seconds: number, delay = 0, cutoff = 1200): Layer => ({
  wave, filter: 'lowpass', cutoff, from, to, gain, seconds, delay,
});

const tape = (takes: readonly SampleId[], gain: number, rate = 1, stray = 0.05, cutoff = 4500): Recording => ({ takes, gain, rate, stray, cutoff });
const RIVET: readonly SampleId[] = ['rivet1', 'rivet2', 'rivet3'];
const CLANG: readonly SampleId[] = ['clang1', 'clang2'];

export const GUN_SOUNDS: Record<GunId, SoundSpec> = {
  arcCutter: { priority: 2, gap: 0.1, recording: tape(['arcStart'], 0.5, 1, 0.05, 3200), layers: [osc('triangle', 210, 80, 0.34, 0.2), noise('bandpass', 450, 0.25, 0.16)] },
  // A short hard thump and rattle.
  needleArray: { priority: 2, gap: 0.1, recording: tape(['needle'], 0.55), layers: [noise('bandpass', 700, 0.45, 0.09), osc('square', 180, 70, 0.14, 0.09, 0, 700), noise('lowpass', 420, 0.2, 0.08, 0.045)] },
  // Fires eight times a second, so each round is small and dull.
  rivetGun: { priority: 1, gap: 0.09, recording: tape(RIVET, 0.38, 1, 0.08), layers: [noise('lowpass', 650, 0.24, 0.06), osc('triangle', 120, 55, 0.2, 0.07)] },
  deckGun: { priority: 3, gap: 0.1, recording: tape(['cannon1', 'cannon2', 'cannon3'], 1.3, 1, 0.04, 6500), layers: [noise('lowpass', 1100, 0.8, 0.55), osc('sine', 110, 32, 0.9, 0.6), noise('lowpass', 240, 0.5, 0.9, 0.05)] },
  // A salvo leaves in one breath.
  flareRack: { priority: 3, gap: 0.5, recording: tape(['rockets1', 'rockets2'], 0.75), layers: [noise('bandpass', 520, 0.5, 0.7), noise('lowpass', 300, 0.45, 0.45), osc('sawtooth', 90, 190, 0.12, 0.5, 0, 500)] },
  depthMortar: { priority: 3, gap: 0.3, recording: tape(['mortar'], 1.2), layers: [osc('sine', 85, 30, 1, 0.5), noise('lowpass', 420, 0.7, 0.4), osc('triangle', 170, 60, 0.2, 0.18)] },
  lightRivetGun: { priority: 0, gap: 0.2, recording: tape(RIVET, 0.2, 1.3, 0.1, 3000), layers: [noise('lowpass', 500, 0.14, 0.05), osc('triangle', 150, 80, 0.1, 0.05)] },
  lightDeckGun: { priority: 2, gap: 0.2, recording: tape(['cannon1', 'cannon2', 'cannon3'], 0.9, 1.3, 0.06, 5000), layers: [noise('lowpass', 900, 0.45, 0.28), osc('sine', 140, 48, 0.45, 0.3)] },
};

const HULL: readonly SampleId[] = ['hull1', 'hull2', 'hull3'];

/** Walking into something: the hull again, slower. Louder by the speed, in meters a second, over `fullAt`. */
export const COLLISION = { recording: tape(HULL, 0.8, 0.65, 0.08, 1400), least: 0.3, fullAt: 12 } as const;

export const SOUNDS = {
  /** A hit on the player's own armor, heard from inside it. */
  hitHull: { priority: 4, gap: 0.08, recording: tape(HULL, 1.1, 1, 0.08, 3000), layers: [noise('bandpass', 520, 0.8, 0.2), osc('triangle', 170, 70, 0.45, 0.22), osc('square', 232, 225, 0.08, 0.14, 0, 700)] },
  /** The same from small rounds, which come often. */
  hitHullLight: { priority: 1, gap: 0.1, recording: tape(HULL, 0.3, 1.6, 0.15, 1800), layers: [noise('bandpass', 560, 0.18, 0.05)] },
  /** A hit on armor: a dull clang. */
  hitArmor: { priority: 2, gap: 0.05, recording: tape(CLANG, 0.8, 1, 0.08), layers: [noise('bandpass', 520, 0.8, 0.2), osc('triangle', 170, 70, 0.45, 0.22), osc('square', 232, 225, 0.08, 0.14, 0, 700)] },
  hitGround: { priority: 1, gap: 0.08, recording: tape(['dirt1', 'dirt2'], 0.8, 1, 0.1), layers: [noise('lowpass', 420, 0.7, 0.3), osc('sine', 80, 34, 0.4, 0.25)] },
  hitBrine: { priority: 1, gap: 0.08, recording: tape(['brine'], 0.7, 1, 0.1), layers: [noise('bandpass', 750, 0.5, 0.4), noise('lowpass', 300, 0.4, 0.3, 0.06)] },
  hitStation: { priority: 2, gap: 0.12, recording: tape(CLANG, 0.9, 0.65, 0.08, 2600), layers: [noise('lowpass', 700, 0.7, 0.35), osc('triangle', 120, 45, 0.45, 0.35)] },
  /** A rivet striking. Very soft, there are so many. */
  hitRivet: { priority: 0, gap: 0.1, recording: tape(CLANG, 0.14, 2, 0.2, 2600), layers: [noise('bandpass', 560, 0.18, 0.05)] },
  hitNeedle: { priority: 1, gap: 0.1, recording: tape(CLANG, 0.35, 1.6, 0.1, 3000), layers: [noise('bandpass', 600, 0.4, 0.1), osc('triangle', 200, 110, 0.18, 0.08)] },
  hitFlare: { priority: 2, gap: 0.09, recording: tape(['burst1', 'burst2'], 0.7, 1, 0.12), layers: [noise('lowpass', 800, 0.6, 0.28), osc('sine', 100, 40, 0.4, 0.3)] },
  /** A mortar shell going off. */
  blast: { priority: 4, gap: 0.1, recording: tape(['boom1', 'boom2'], 1, 1, 0.06), layers: [noise('lowpass', 520, 1, 1.4), osc('sine', 70, 24, 1, 1.1), noise('bandpass', 240, 0.6, 1.8, 0.12)] },
  partDestroyed: { priority: 4, gap: 0.2, recording: tape(['wreck'], 0.85), layers: [noise('lowpass', 500, 0.9, 1.1), osc('sawtooth', 130, 28, 0.45, 0.9, 0, 600)] },
  mechDestroyed: { priority: 4, gap: 0.2, recording: tape(['mechDown'], 1), layers: [noise('lowpass', 480, 1, 1.9), osc('sine', 75, 22, 1, 1.6), osc('sawtooth', 130, 30, 0.4, 1.1, 0.12, 500), noise('lowpass', 200, 0.7, 2.4, 0.3)] },
  platingBroken: { priority: 3, gap: 0.2, recording: tape(['plating'], 0.55, 1, 0.1), layers: [osc('square', 310, 140, 0.24, 0.28, 0, 800), osc('square', 455, 200, 0.16, 0.2, 0, 800), noise('bandpass', 1000, 0.28, 0.2)] },
  droneDamaged: { priority: 1, gap: 0.15, recording: tape(CLANG, 0.35, 1.5, 0.1), layers: [osc('square', 260, 180, 0.14, 0.09, 0, 700), noise('bandpass', 650, 0.3, 0.1)] },
  droneDestroyed: { priority: 3, gap: 0.08, recording: tape(['wreck'], 0.7, 1.35, 0.08), layers: [noise('lowpass', 750, 0.8, 0.8), osc('sine', 120, 35, 0.6, 0.6), osc('sawtooth', 300, 55, 0.18, 0.5, 0, 600)] },
  stationDown: { priority: 6, gap: 1, recording: tape(['mechDown'], 1.2, 0.72, 0), layers: [noise('lowpass', 420, 1, 3), osc('sine', 60, 20, 1, 2.6), noise('bandpass', 200, 0.8, 3.2, 0.35), osc('sawtooth', 90, 26, 0.35, 2.2, 0.6, 400)] },
  dryFire: { priority: 4, gap: 0.3, recording: tape(['clack'], 0.4), layers: [osc('square', 240, 150, 0.14, 0.05, 0, 800), noise('lowpass', 900, 0.12, 0.04, 0.05)] },
  heatWarning: { priority: 5, gap: 1, recording: tape(['heat'], 0.32, 1, 0), layers: [osc('triangle', 440, 440, 0.3, 0.16), osc('triangle', 440, 440, 0.3, 0.16, 0.24)] },
  shutdown: { priority: 5, gap: 0.5, recording: tape(['powerDown'], 0.6, 1, 0), layers: [osc('sawtooth', 320, 40, 0.3, 1.1, 0, 900)] },
  restart: { priority: 5, gap: 0.5, recording: tape(['powerUp'], 0.55, 1, 0), layers: [osc('sawtooth', 60, 330, 0.22, 0.8, 0, 900)] },
  overrideStart: { priority: 5, gap: 0.3, recording: tape(['override'], 0.4, 1, 0), layers: [osc('square', 330, 495, 0.12, 0.35, 0, 800)] },
  flush: { priority: 4, gap: 0.5, recording: tape(['vent'], 0.45), layers: [noise('bandpass', 900, 0.3, 1.4)] },
  /** The pumphouse's klaxon, when it is being shot. */
  alarm: { priority: 5, gap: 5, recording: tape(['alarm'], 0.3, 1, 0), layers: [osc('square', 330, 330, 0.14, 0.28, 0, 700), osc('square', 247, 247, 0.14, 0.34, 0.32, 700), osc('square', 330, 330, 0.14, 0.28, 0.72, 700), osc('square', 247, 247, 0.14, 0.34, 1.04, 700)] },
  waveStart: { priority: 6, gap: 2, recording: tape(['waveHorn'], 0.45, 1, 0), layers: [osc('sawtooth', 98, 98, 0.28, 0.5, 0, 500), osc('sawtooth', 147, 147, 0.28, 0.9, 0.42, 600), osc('sine', 49, 49, 0.5, 1.3)] },
  waveCleared: { priority: 6, gap: 2, recording: tape(['clear'], 0.4, 1, 0), layers: [osc('triangle', 196, 196, 0.3, 0.3), osc('triangle', 247, 247, 0.3, 0.3, 0.22), osc('triangle', 294, 294, 0.32, 0.7, 0.44)] },
  won: { priority: 7, gap: 3, recording: tape(['won'], 0.5, 1, 0), layers: [osc('triangle', 196, 196, 0.32, 0.45), osc('triangle', 294, 294, 0.32, 0.45, 0.3), osc('triangle', 392, 392, 0.34, 1.4, 0.6), osc('sine', 98, 98, 0.45, 2), osc('triangle', 247, 247, 0.2, 1.4, 0.6)] },
  lost: { priority: 7, gap: 3, recording: tape(['lost'], 0.5, 1, 0), layers: [osc('sawtooth', 147, 139, 0.26, 0.8, 0, 500), osc('sawtooth', 110, 104, 0.26, 0.9, 0.55, 450), osc('sawtooth', 73, 49, 0.3, 2, 1.15, 350)] },
  /** A step of the lock building: a soft knock, coming faster as it nears. */
  lockTick: { priority: 4, gap: 0, recording: tape(['clack'], 0.2, 1.3, 0.02), layers: [osc('triangle', 300, 300, 0.14, 0.05)] },
  locked: { priority: 5, gap: 0, layers: [osc('triangle', 392, 392, 0.22, 0.09), osc('triangle', 523, 523, 0.22, 0.16, 0.1)] },
  /** While the lock is held. */
  lockHeld: { priority: 3, gap: 0, layers: [osc('sine', 392, 392, 0.09, 0.08)] },
  /** Flares are on their way to the player: two falling pairs, unlike the player's own rising tone. */
  threat: { priority: 6, gap: 2, recording: tape(['incoming'], 0.35, 1, 0), layers: [osc('square', 370, 370, 0.14, 0.1, 0, 800), osc('square', 277, 277, 0.14, 0.14, 0.12, 800), osc('square', 370, 370, 0.14, 0.1, 0.34, 800), osc('square', 277, 277, 0.14, 0.14, 0.46, 800)] },
  /** A ratchet, while the pad is repairing. */
  repair: { priority: 1, gap: 0, recording: tape(['repair'], 0.25, 1, 0.1), layers: [noise('bandpass', 420, 0.2, 0.09), osc('triangle', 130, 90, 0.2, 0.12), noise('bandpass', 520, 0.14, 0.06, 0.14)] },
} as const satisfies Record<string, SoundSpec>;

export type SoundId = keyof typeof SOUNDS;

export const RHYTHM = {
  /** Seconds between lock ticks at the start of a lock and at its end. */
  lockSlow: 0.34,
  lockFast: 0.09,
  lockHeldEvery: 1.1,
  repairEvery: 0.6,
} as const;

/** A footfall of force 0 to 1: heavier is lower, louder and longer. */
export const FOOTFALL = {
  pitch: 82, pitchByForce: 40, gain: 0.25, gainByForce: 0.6, seconds: 0.18, secondsByForce: 0.22,
  /** The knock starts and ends at these multiples of its pitch. */
  start: 1.6, end: 0.6,
  dust: { cutoff: 260, gain: 0.5, seconds: 0.6 },
  /** The recorded step: speed and level at no force, and what full force adds. */
  recording: { takes: ['step1', 'step2', 'step3', 'step4'], gain: 0.14, rate: 1.25, stray: 0.05, cutoff: 1500 },
  gainWithForce: 0.26,
  rateWithForce: -0.3,
} as const;

export interface LoopSpec {
  waves: readonly (readonly [OscillatorType, number])[];
  cutoff: number;
  /** Takes over from the waves once it has loaded. `level` is its loudness beside theirs. */
  recording?: { take: SampleId; cutoff: number; level: number };
}

/** Sounds that run on: the beam, the reactor, the torso's motor and the nearest hover sled. */
export const LOOPS = {
  // Low, with a slow beat between two close notes. Nothing sharp, since it runs as long as a beam does.
  hum: { waves: [['sawtooth', 58], ['sawtooth', 61], ['triangle', 116]], cutoff: 280, recording: { take: 'arcLoop', cutoff: 2400, level: 1.3 } },
  engine: { waves: [['sawtooth', 36], ['triangle', 72]], cutoff: 190, recording: { take: 'reactor', cutoff: 900, level: 2.4 } },
  servo: { waves: [['triangle', 88], ['triangle', 91]], cutoff: 260, recording: { take: 'servo', cutoff: 1500, level: 2 } },
  sled: { waves: [['sawtooth', 67], ['triangle', 101]], cutoff: 240, recording: { take: 'sled', cutoff: 1800, level: 1.4 } },
} as const satisfies Record<string, LoopSpec>;

export const LOOP_LEVELS = {
  hum: 0.22,
  engineIdle: 0.05,
  engineByPace: 0.08,
  enginePitch: 36,
  enginePitchByPace: 34,
  /** The recorded reactor's speed, standing and at full pace. */
  reactorRate: 0.9,
  reactorRateByPace: 0.25,
  /** From outside, the reactor is this share as loud as in the cockpit. */
  engineOutside: 0.6,
  /** The torso motor, by share of full twist speed. Slower than the least is silent. */
  servo: 0.13,
  servoRate: 0.8,
  servoRateBySpeed: 0.35,
  servoLeast: 0.06,
  sled: 0.16,
} as const;
