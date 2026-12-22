import { STEP_SECONDS } from '../../data/sim';
import { countDown } from '../math';

/** Enemies shoot in bursts with a rest in between, so there is a moment to answer, move or break off. */
export interface Rhythm {
  /** Seconds left of the burst it's in, 0 when none has begun. */
  burst: number;
  /** Seconds left of the rest after it. */
  rest: number;
}

export interface RhythmSpec {
  readonly burstSeconds: number;
  readonly restSeconds: number;
}

export const createRhythm = (): Rhythm => ({ burst: 0, rest: 0 });

/** Call once a step. True while it may shoot. */
export const mayFire = (r: Rhythm, spec: RhythmSpec, restShare: number): boolean => {
  if (r.rest > 0) r.rest = countDown(r.rest, STEP_SECONDS);
  else if (r.burst > 0) {
    r.burst = countDown(r.burst, STEP_SECONDS);
    if (r.burst === 0) r.rest = spec.restSeconds * restShare;
  }
  return r.rest === 0;
};

/** The first shot starts the burst. */
export const fired = (r: Rhythm, spec: RhythmSpec): void => {
  if (r.burst === 0) r.burst = spec.burstSeconds;
};
