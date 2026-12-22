/**
 * What each sound is made of. Times in seconds, `from` and `seconds` in the recording. `rate` slows a recording
 * down and so makes the thing in it bigger, and with `rateTo` it changes on the way. `at` is when the layer comes in. `hit` starts it right at the blow.
 */
export const RATE = 24000;
/** Samples a second for sounds with nothing much above 4 kHz, at half the size. */
const DULL = 12000;

const HAMMER = 'MechanicalspringhammerATLAS4large.ogg';
const FURNACE = 'UHPfurnace.ogg';
const PILE = 'PileDrivingRigFirstpile.ogg';

/**
 * Tons settling onto soft ground: a pile driver with all its knock filtered off, a dull stomp, and earth giving
 * way under the sole. It swells in over a few hundredths, since a sharp start sounds like a hammer. The steel is
 * only a faint creak as the leg takes the weight.
 */
const step = (hammer, pile, rate) => ({
  rate: DULL,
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
  rate: 16000,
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
  rate: DULL,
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

const METAL = 'mechanical_explosion.wav';
const SCRAP = 'Emptyingsteelscrapfromatruck.ogg';
const JET = 'SaabJ35DDraken8211passingtwotimes.ogg';
const FOGHORN = 'Foghorn.ogg';
const HORN = 'Signalhorn.ogg';
const TELEGRAPH = 'ShipSodekengineordertelegraph.ogg';
const CUTTER = 'Rodcutter.ogg';
const ENGINE = 'IcebreakerKunashipsengine.ogg';
const FORGE = 'Waterpouredonthefireforge.ogg';

/** A salvo of rockets: the charge goes, then a jet's roar tears away. */
const rockets = (bang, from) => ({
  rate: 16000,
  seconds: 1.9,
  drive: 2,
  top: 4500,
  room: { seconds: 1.4, cutoff: 900, gain: 0.05 },
  layers: [
    { file: bang, from: 0, seconds: 0.8, hit: true, rate: 0.7, gain: 0.7, below: 1800, fadeOut: 0.6 },
    { file: JET, from, seconds: 2.4, rate: 1.5, rateTo: 0.8, gain: 1, below: 4000, drive: 2.5, fadeIn: 0.03, decay: 0.42 },
    { file: JET, from: from + 2, seconds: 1.2, rate: 0.6, gain: 0.7, below: 500, fadeIn: 0.05, decay: 0.4 },
  ],
});

/** One round of a machine gun. Short, since eight go off a second. */
const rivet = (shot, hammer) => ({
  rate: 16000,
  seconds: 0.3,
  drive: 2,
  top: 3500,
  layers: [
    { file: shot, from: 0, seconds: 0.25, hit: true, rate: 0.75, gain: 1, below: 3200, decay: 0.06 },
    { file: 'bang_05.ogg', from: 0, seconds: 0.4, hit: true, rate: 0.7, gain: 0.7, below: 700, decay: 0.06 },
    { file: HAMMER, from: hammer, seconds: 0.2, hit: true, rate: 1.3, at: 0.02, gain: 0.15, below: 3000, decay: 0.04 },
  ],
});

/** Metal on metal, seen from outside: a rod cutter's jaws and a hammer. */
const clang = (from, hammer) => ({
  rate: 16000,
  seconds: 0.8,
  drive: 1.8,
  top: 4000,
  layers: [
    { file: CUTTER, from, seconds: 0.6, hit: true, rate: 0.7, gain: 0.9, below: 3800, decay: 0.16 },
    { file: HAMMER, from: hammer, seconds: 0.5, hit: true, rate: 0.6, gain: 0.7, below: 2400, decay: 0.14 },
  ],
});

/** A shell into dry earth: a thump, then clods coming down. */
const dirt = (bang) => ({
  rate: DULL,
  seconds: 1.2,
  drive: 1.6,
  top: 2200,
  layers: [
    { file: bang, from: 0, seconds: 0.9, hit: true, rate: 0.5, gain: 1, below: 700, fadeIn: 0.006, decay: 0.2 },
    { file: METAL, from: 0.2, seconds: 1, rate: 0.7, at: 0.04, gain: 0.35, below: 900, fadeIn: 0.05, decay: 0.3 },
    { file: 'fw_02.ogg', from: 0.2, seconds: 0.8, rate: 0.45, at: 0.15, gain: 0.12, below: 1500, fadeIn: 0.1, fadeOut: 0.5 },
  ],
});

/** A rocket's small charge. */
const burst = (bang) => ({
  rate: 16000,
  seconds: 1.4,
  drive: 2.2,
  top: 4500,
  room: { seconds: 1, cutoff: 800, gain: 0.05 },
  layers: [
    { file: bang, from: 0, seconds: 1, hit: true, rate: 0.75, gain: 1, below: 4000, fadeOut: 0.6 },
    { file: METAL, from: 0, seconds: 0.9, rate: 0.8, gain: 0.5, below: 800, decay: 0.25 },
  ],
});

/** A real explosion: the crack, a wall of low noise, and a long roll. */
const boom = (bang, body) => ({
  rate: 16000,
  seconds: 3.2,
  drive: 2.8,
  top: 4500,
  room: { seconds: 2.8, cutoff: 700, gain: 0.09 },
  layers: [
    { file: bang, from: 0, seconds: 1, hit: true, rate: 0.55, gain: 0.9, below: 4000, fadeOut: 0.9 },
    { file: METAL, from: 0, seconds: 1.36, rate: 0.5, gain: 1, below: 900, fadeOut: 1.8 },
    { file: body, from: 0, seconds: 1.2, hit: true, rate: 0.35, at: 0.05, gain: 0.8, below: 500, fadeOut: 2 },
  ],
});

/** Blasts of a horn: when each one starts and how long it lasts. */
const blasts = (file, from, rate, below, times) => times.map(([at, seconds]) => ({
  file, from, seconds: seconds * rate, rate, at, gain: 0.8, below, fadeIn: 0.02, fadeOut: 0.05,
}));

/** Strokes of the brass telegraph a ship's bridge used to signal its engine room. */
const strokes = (rate, times) => times.map((at) => ({
  file: TELEGRAPH, from: 14.8, seconds: 1.2, hit: true, rate, at, gain: 0.8, below: 2200, decay: 0.2,
}));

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
    rate: DULL,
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
    rate: DULL,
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
    rate: DULL,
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
    rate: DULL,
    seconds: 3,
    loop: 0.6,
    level: 0.8,
    drive: 1.4,
    top: 2400,
    layers: [{ file: 'Hoist.ogg', from: 26, seconds: 4, rate: 1, gain: 0.9, above: 70, below: 2000, fadeIn: 0.01 }],
  },

  rockets1: rockets('bang_03.ogg', 32.4),
  rockets2: rockets('bang_07.ogg', 13),
  // A shell thrown out of a wide tube.
  mortar: {
    rate: DULL,
    seconds: 1.6,
    drive: 2,
    top: 2600,
    room: { seconds: 1.2, cutoff: 500, gain: 0.07 },
    layers: [
      { file: 'bang_03.ogg', from: 0, seconds: 1, hit: true, rate: 0.42, gain: 1, below: 900, decay: 0.2 },
      { file: 'cannon_04.ogg', from: 0, seconds: 0.8, hit: true, rate: 0.5, gain: 0.7, below: 1400, decay: 0.12 },
      { file: HAMMER, from: 20.8, seconds: 0.5, hit: true, rate: 0.55, gain: 0.25, below: 1800, decay: 0.1 },
      { sine: [70, 34], seconds: 0.5, gain: 0.35, decay: 0.12, fadeIn: 0.004, room: false },
    ],
  },
  rivet1: rivet('shot_01.ogg', 20.8),
  rivet2: rivet('shot_02.ogg', 21.8),
  rivet3: rivet('shot_03.ogg', 22.8),
  // A flight of needles: three quick discharges and the snap of the arc behind them.
  needle: {
    rate: 16000,
    seconds: 0.5,
    drive: 2,
    top: 3600,
    layers: [
      ...[0, 0.045, 0.09].map((at, i) => ({ file: `shot_0${i + 1}.ogg`, from: 0, seconds: 0.25, hit: true, rate: 1, at, gain: 0.9 - i * 0.15, below: 3400, decay: 0.04 })),
      { file: FURNACE, from: 41, seconds: 0.4, rate: 1.1, gain: 0.45, above: 200, below: 2600, drive: 3, decay: 0.09 },
    ],
  },
  clang1: clang(6.1, 26),
  clang2: clang(7.0, 27),
  dirt1: dirt('bang_07.ogg'),
  dirt2: dirt('bang_09.ogg'),
  // A shell into brine: a dull slap, then boiling water.
  brine: {
    rate: DULL,
    seconds: 1.3,
    drive: 1.4,
    top: 3500,
    layers: [
      { file: 'bang_07.ogg', from: 0, seconds: 0.9, hit: true, rate: 0.55, gain: 0.8, below: 500, fadeIn: 0.01, decay: 0.15 },
      { file: FORGE, from: 18.8, seconds: 1.3, rate: 1, at: 0.03, gain: 0.9, above: 700, below: 3200, fadeIn: 0.05, decay: 0.35 },
    ],
  },
  burst1: burst('bang_06.ogg'),
  burst2: burst('fw_06.ogg'),
  boom1: boom('cannon_02.ogg', 'bang_09.ogg'),
  boom2: boom('bang_01.ogg', 'cannon_01.ogg'),
  // An arm or a leg gone: an explosion, and its pieces landing.
  wreck: {
    rate: 16000,
    seconds: 3,
    drive: 2.4,
    top: 4500,
    room: { seconds: 1.6, cutoff: 900, gain: 0.05 },
    layers: [
      { file: 'bang_09.ogg', from: 0, seconds: 1, hit: true, rate: 0.6, gain: 0.9, below: 3500, fadeOut: 0.8 },
      { file: METAL, from: 0, seconds: 1.36, rate: 0.6, gain: 0.8, below: 1400, fadeOut: 1.2 },
      { file: SCRAP, from: 48.3, seconds: 1.8, rate: 0.75, at: 0.35, gain: 0.55, below: 3500, fadeIn: 0.05, fadeOut: 1.4 },
      { file: HAMMER, from: 28, seconds: 0.6, hit: true, rate: 0.4, at: 0.5, gain: 0.4, below: 1500, fadeOut: 0.8 },
    ],
  },
  // A whole mech: a first blast, a second as the reactor goes, and tons of steel coming down.
  mechDown: {
    rate: 16000,
    seconds: 5,
    drive: 2.8,
    top: 4200,
    room: { seconds: 3, cutoff: 700, gain: 0.07 },
    layers: [
      { file: 'cannon_02.ogg', from: 0, seconds: 1.6, hit: true, rate: 0.5, gain: 0.8, below: 3500, fadeOut: 1.4 },
      { file: METAL, from: 0, seconds: 1.36, rate: 0.5, gain: 0.7, below: 900, fadeOut: 1.8 },
      { file: 'bang_09.ogg', from: 0, seconds: 1.1, hit: true, rate: 0.4, at: 0.55, gain: 1, below: 2500, fadeOut: 1.8 },
      { file: METAL, from: 0, seconds: 1.36, rate: 0.38, at: 0.6, gain: 1, below: 700, fadeOut: 2.4 },
      { file: SCRAP, from: 46.8, seconds: 3, rate: 0.7, at: 0.9, gain: 0.45, below: 2800, fadeIn: 0.3, fadeOut: 2 },
      { file: HAMMER, from: 29, seconds: 0.7, hit: true, rate: 0.3, at: 1.7, gain: 0.6, below: 900, fadeOut: 1.4 },
    ],
  },
  // Armor plate shearing off.
  plating: {
    rate: 16000,
    seconds: 1.3,
    drive: 2.2,
    top: 4000,
    layers: [
      { file: CUTTER, from: 6.1, seconds: 1.4, hit: true, rate: 0.8, gain: 1, below: 3800, fadeOut: 0.8 },
      { file: SCRAP, from: 48.4, seconds: 0.9, rate: 0.8, at: 0.1, gain: 0.5, below: 3200, fadeIn: 0.05, fadeOut: 0.8 },
      { file: METAL, from: 0, seconds: 0.6, rate: 0.7, gain: 0.4, below: 700, fadeOut: 0.6 },
    ],
  },
  // An empty breech, and a relay closing.
  clack: {
    rate: DULL,
    seconds: 0.16,
    top: 2400,
    layers: [
      { file: HAMMER, from: 30, seconds: 0.2, hit: true, rate: 1.5, gain: 0.9, below: 2200, decay: 0.02 },
      { file: CUTTER, from: 6.1, seconds: 0.2, hit: true, rate: 1.4, at: 0.05, gain: 0.4, below: 2000, decay: 0.02 },
    ],
  },
  // Too hot: two blunt blasts of a horn.
  heat: { rate: DULL, seconds: 0.85, top: 1500, layers: blasts(HORN, 2.5, 0.62, 1100, [[0, 0.28], [0.4, 0.28]]) },
  // Rockets coming in: four quick ones, higher than the heat's.
  incoming: { rate: DULL, seconds: 0.8, top: 1900, layers: blasts(HORN, 2.5, 0.95, 1500, [[0, 0.1], [0.17, 0.1], [0.34, 0.1], [0.51, 0.1]]) },
  // The pumphouse is being shot: a ship's alarm bell, slowed until it's nearer a rattle than a ring.
  alarm: {
    rate: DULL,
    seconds: 1.8,
    top: 2000,
    layers: [{ file: 'IcebreakerKunaalarmbell.ogg', from: 9.6, seconds: 1.05, rate: 0.6, gain: 0.8, below: 1500, fadeIn: 0.01, fadeOut: 0.3 }],
  },
  // The next wave: a foghorn an octave down, far across the valley.
  waveHorn: {
    rate: DULL,
    seconds: 3.6,
    top: 1200,
    room: { seconds: 1.8, cutoff: 700, gain: 0.05 },
    layers: [
      { file: FOGHORN, from: 66, seconds: 1.1, rate: 0.5, gain: 0.8, below: 900, fadeIn: 0.12, fadeOut: 0.3 },
      { file: FOGHORN, from: 66.5, seconds: 1, rate: 0.375, gain: 0.5, below: 600, fadeIn: 0.2, fadeOut: 0.4 },
    ],
  },
  clear: { rate: DULL, seconds: 1.6, top: 2200, layers: strokes(0.7, [0, 0.22, 0.44]) },
  won: {
    rate: DULL,
    seconds: 4,
    top: 1600,
    room: { seconds: 1.8, cutoff: 800, gain: 0.05 },
    layers: [
      { file: FOGHORN, from: 66, seconds: 0.3, rate: 0.5, gain: 0.8, below: 1000, fadeIn: 0.05, fadeOut: 0.15 },
      { file: FOGHORN, from: 66, seconds: 1, rate: 0.5, at: 0.8, gain: 0.7, below: 1000, fadeIn: 0.05, fadeOut: 0.6 },
      { file: FOGHORN, from: 67, seconds: 1.5, rate: 0.75, at: 0.8, gain: 0.6, below: 1200, fadeIn: 0.08, fadeOut: 0.6 },
    ],
  },
  // The foghorn running out of air.
  lost: {
    rate: DULL,
    seconds: 4,
    top: 1000,
    room: { seconds: 1.8, cutoff: 600, gain: 0.06 },
    layers: [
      { file: FOGHORN, from: 66, seconds: 1.4, rate: 0.5, rateTo: 0.28, gain: 0.8, below: 800, fadeIn: 0.1, fadeOut: 1.6 },
      { file: ENGINE, from: 84, seconds: 2, rate: 0.8, rateTo: 0.25, gain: 0.5, below: 500, fadeIn: 0.1, fadeOut: 1.8 },
    ],
  },
  // The reactor dying, and an old engine's last turns.
  powerDown: {
    rate: DULL,
    seconds: 2.8,
    drive: 1.4,
    top: 2200,
    layers: [
      { file: ENGINE, from: 50, seconds: 1.9, rate: 1.3, rateTo: 0.15, gain: 0.9, below: 1500, fadeIn: 0.02, fadeOut: 1.2 },
      { file: 'Hotbulbenginestopping.ogg', from: 78, seconds: 7, rate: 2.6, gain: 0.5, below: 1600, fadeIn: 0.3, fadeOut: 0.6 },
      { file: HAMMER, from: 31, seconds: 0.4, hit: true, rate: 0.6, gain: 0.4, below: 1200, fadeOut: 0.3 },
    ],
  },
  // The starter turning, and the engine catching.
  powerUp: {
    rate: DULL,
    seconds: 2.8,
    drive: 1.6,
    top: 2400,
    layers: [
      { file: 'FSRTarpan239Dvanstarting.ogg', from: 6.8, seconds: 2.5, rate: 0.9, gain: 0.8, below: 1800, fadeIn: 0.05, fadeOut: 0.8 },
      { file: ENGINE, from: 50, seconds: 1.8, rate: 0.2, rateTo: 1.1, gain: 0.7, below: 1200, fadeIn: 0.4, fadeOut: 0.6 },
    ],
  },
  override: { rate: DULL, seconds: 1, top: 2200, layers: strokes(0.55, [0, 0.16]) },
  // Coolant dumped overboard, as water on a forge fire.
  vent: {
    rate: DULL,
    seconds: 2,
    drive: 1.5,
    top: 4500,
    layers: [
      { file: FORGE, from: 18.5, seconds: 2, rate: 1, gain: 0.9, above: 500, below: 4000, fadeIn: 0.04, fadeOut: 1.4 },
      { file: JET, from: 33, seconds: 1.4, rate: 0.7, gain: 0.3, above: 200, below: 1600, fadeIn: 0.03, fadeOut: 1.5 },
    ],
  },
  repair: {
    rate: 16000,
    seconds: 0.5,
    top: 2600,
    layers: [{ file: 'Rivetingmachine.ogg', from: 40.6, seconds: 0.36, rate: 0.8, gain: 0.8, below: 2200, fadeIn: 0.03, fadeOut: 0.15 }],
  },
  sled: {
    rate: DULL,
    seconds: 3,
    loop: 0.8,
    level: 0.8,
    top: 2200,
    layers: [{ file: JET, from: 32.4, seconds: 3, rate: 0.7, gain: 0.8, below: 1800, fadeIn: 0.01 }],
  },
};
