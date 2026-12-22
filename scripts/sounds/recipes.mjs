/**
 * What each sound is made of. Times in seconds, `from` and `seconds` in the recording. `rate` slows a recording
 * down and so makes the thing in it bigger. `at` is when the layer comes in. `hit` starts it right at the blow.
 */
export const RATE = 24000;

const HAMMER = 'MechanicalspringhammerATLAS4large.ogg';
const FURNACE = 'UHPfurnace.ogg';
const PILE = 'PileDrivingRigFirstpile.ogg';

/**
 * Tons settling onto soft ground: a pile driver with all its knock filtered off, a dull stomp, and earth giving
 * way under the sole. It swells in over a few hundredths, since a sharp start sounds like a hammer. The steel is
 * only a faint creak as the leg takes the weight.
 */
const step = (hammer, pile, rate) => ({
  seconds: 1.3,
  drive: 1.2,
  top: 1500,
  layers: [
    { file: PILE, from: pile, seconds: 0.5, hit: true, rate: 0.42 * rate, gain: 0.9, below: 260, fadeIn: 0.03, fadeOut: 0.7 },
    { file: 'stomp.flac', from: 0, seconds: 0.59, rate: 0.55 * rate, gain: 0.6, below: 220, fadeIn: 0.04, fadeOut: 0.6 },
    { file: 'mechanical_explosion.wav', from: 0.1, seconds: 0.7, rate: 0.6 * rate, at: 0.03, gain: 0.3, below: 420, fadeIn: 0.07, fadeOut: 0.9 },
    { file: HAMMER, from: hammer, seconds: 0.6, hit: true, rate: 0.4 * rate, at: 0.09, gain: 0.07, below: 700, fadeIn: 0.03, fadeOut: 0.7 },
    { sine: [52 * rate, 32 * rate], seconds: 0.4, gain: 0.3, decay: 0.09, fadeIn: 0.025 },
  ],
});

/** A big gun: a sharp crack, the bang under it, a slowed explosion for the body, and the roll across the valley. */
const cannon = (crack, bang, body) => ({
  seconds: 2.9,
  drive: 2.4,
  top: 7000,
  room: { seconds: 2.6, cutoff: 900, gain: 0.075 },
  layers: [
    { file: 'Black%20Powder.wav', from: crack, seconds: 0.25, hit: true, rate: 0.8, gain: 0.7, below: 6000, fadeOut: 0.15 },
    { file: bang, from: 0, seconds: 1, hit: true, rate: 0.7, gain: 0.8, fadeOut: 0.6 },
    { file: body, from: 0, seconds: 1.6, hit: true, rate: 0.45, gain: 0.9, below: 900, fadeOut: 1.2 },
    { file: 'mechanical_explosion.wav', from: 0, seconds: 1.36, rate: 0.6, gain: 0.35, below: 700, fadeIn: 0.02, fadeOut: 1.5 },
    { sine: [90, 30], seconds: 0.7, gain: 0.45, decay: 0.16, fadeIn: 0.003, room: false },
    // The breech slams shut on the next round.
    { file: HAMMER, from: 15.7, seconds: 0.4, hit: true, rate: 0.8, at: 0.95, gain: 0.09, below: 2200, fadeOut: 0.3 },
  ],
});

/** A shell on your own armor, from inside: a plate struck, the whole hull ringing after it, and things knocked loose. */
const hull = (hammer, rate) => ({
  seconds: 1.3,
  drive: 2.2,
  top: 4200,
  room: { seconds: 0.5, cutoff: 1400, gain: 0.09 },
  layers: [
    { file: HAMMER, from: hammer, seconds: 0.7, hit: true, rate: 0.72 * rate, gain: 0.8, below: 3600, fadeOut: 0.5 },
    { file: HAMMER, from: hammer + 1.03, seconds: 0.7, hit: true, rate: 0.36 * rate, gain: 0.8, below: 1200, fadeOut: 1 },
    { file: 'mechanical_explosion.wav', from: 0, seconds: 0.8, rate: 0.8 * rate, gain: 0.3, below: 1000, fadeOut: 0.8 },
    { file: 'mechanical_explosion.wav', from: 0.3, seconds: 0.9, rate: 1.1, at: 0.12, gain: 0.07, above: 900, below: 3500, fadeIn: 0.05, fadeOut: 0.7 },
  ],
});

export const RECIPES = {
  hull1: hull(18.7, 1),
  hull2: hull(24.9, 0.9),
  hull3: hull(31.1, 1.12),
  step1: step(14.6, 6.5, 1),
  step2: step(15.6, 7.25, 0.95),
  step3: step(16.7, 8.0, 1.04),
  step4: step(17.7, 8.85, 0.98),
  cannon1: cannon(0.05, 'bang_05.ogg', 'cannon_02.ogg'),
  cannon2: cannon(0.7, 'cannon_05.ogg', 'cannon_02.ogg'),
  cannon3: cannon(1.45, 'bang_05.ogg', 'cannon_01.ogg'),
  // The beam: a steelworks' electric arc, pushed until it tears. Nothing above 3.2 kHz, so it never whines.
  arcStart: {
    seconds: 0.7,
    drive: 2,
    top: 3600,
    layers: [
      { file: 'Black%20Powder.wav', from: 2.1, seconds: 0.2, hit: true, rate: 0.5, gain: 0.7, below: 2200, fadeOut: 0.2 },
      { file: FURNACE, from: 44.8, seconds: 0.8, rate: 1.2, gain: 1, below: 3200, drive: 3, decay: 0.16 },
      { file: FURNACE, from: 25, seconds: 0.5, rate: 0.7, gain: 0.8, below: 500, decay: 0.12 },
    ],
  },
  arcLoop: {
    seconds: 4,
    loop: 0.6,
    level: 0.8,
    drive: 1.8,
    top: 3200,
    layers: [
      { file: FURNACE, from: 34, seconds: 5, rate: 1, gain: 0.8, below: 2800, drive: 3, fadeIn: 0.01 },
      { file: FURNACE, from: 48, seconds: 3, rate: 0.6, gain: 0.7, below: 600, fadeIn: 0.01 },
    ],
  },
  // An icebreaker's engine room, slowed and laid over itself at two speeds.
  reactor: {
    seconds: 6,
    loop: 1,
    level: 0.8,
    top: 1800,
    layers: [
      { file: 'IcebreakerKunashipsengine.ogg', from: 84, seconds: 6, rate: 0.8, gain: 0.9, below: 900, fadeIn: 0.01 },
      { file: 'IcebreakerKunashipsengine.ogg', from: 48, seconds: 5, rate: 0.6, gain: 0.35, below: 500, fadeIn: 0.01 },
    ],
  },
  servo: {
    seconds: 3,
    loop: 0.6,
    level: 0.8,
    drive: 1.4,
    top: 2400,
    layers: [{ file: 'Hoist.ogg', from: 26, seconds: 4, rate: 1, gain: 0.9, above: 70, below: 2000, fadeIn: 0.01 }],
  },
};
