import type { Tuning } from '../game';

export interface Slider {
  label: string;
  unit: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  /** Where the value lives. Also its path in the copied JSON. */
  group: 'chassis' | 'feel';
  key: string;
  get(t: Tuning): number;
  set(t: Tuning, value: number): void;
}

type ChassisKey = 'acceleration' | 'braking' | 'legTurnDeg' | 'legTurnAccelDeg' | 'torsoTwistDeg' | 'stepLength';
type FeelKey = 'bodyBob' | 'suspension' | 'cameraShake' | 'cameraLag' | 'mouseSensitivity';
type Look = Pick<Slider, 'label' | 'unit' | 'hint' | 'min' | 'max' | 'step'>;

const chassis = (key: ChassisKey, look: Look): Slider => ({
  ...look,
  group: 'chassis',
  key,
  get: (t) => t.chassis[key],
  set: (t, value) => {
    t.chassis[key] = value;
  },
});
const feel = (key: FeelKey, look: Look): Slider => ({
  ...look,
  group: 'feel',
  key,
  get: (t) => t.feel[key],
  set: (t, value) => {
    t.feel[key] = value;
  },
});

export const SLIDERS: readonly Slider[] = [
  chassis('acceleration', { label: 'Acceleration', unit: 'm/s²', hint: 'Lower takes longer to get moving', min: 1, max: 15, step: 0.1 }),
  chassis('braking', { label: 'Braking', unit: 'm/s²', hint: 'Lower rolls on for longer', min: 1, max: 20, step: 0.1 }),
  chassis('legTurnDeg', { label: 'Turn speed', unit: '°/s', hint: 'Fastest leg turn', min: 10, max: 120, step: 1 }),
  chassis('legTurnAccelDeg', { label: 'Turn build-up', unit: '°/s²', hint: 'Lower swings into and out of turns', min: 10, max: 400, step: 5 }),
  chassis('torsoTwistDeg', { label: 'Twist speed', unit: '°/s', hint: 'How fast the torso follows the mouse', min: 20, max: 240, step: 1 }),
  chassis('stepLength', { label: 'Step length', unit: 'm', hint: 'Longer means fewer, bigger steps', min: 3, max: 9, step: 0.1 }),
  feel('bodyBob', { label: 'Body bob', unit: '', hint: 'Dip on each step', min: 0, max: 0.25, step: 0.005 }),
  feel('suspension', { label: 'Suspension', unit: '', hint: 'Lower sags and recovers slowly', min: 4, max: 30, step: 0.5 }),
  feel('cameraShake', { label: 'Camera shake', unit: '°', hint: '0 turns it off', min: 0, max: 3, step: 0.05 }),
  feel('cameraLag', { label: 'Camera lag', unit: 's', hint: 'How far the camera trails', min: 0, max: 0.6, step: 0.01 }),
  feel('mouseSensitivity', { label: 'Mouse sensitivity', unit: '×', hint: 'Lower aims more finely', min: 0.2, max: 3, step: 0.05 }),
];

/** The slider values as JSON, grouped by the data file they belong in. */
export const tuningJson = (t: Tuning): string => {
  const out: Record<Slider['group'], Record<string, number>> = { chassis: {}, feel: {} };
  for (const s of SLIDERS) out[s.group][s.key] = Number(s.get(t).toFixed(4));
  return JSON.stringify({ id: t.chassis.id, ...out }, null, 2);
};
