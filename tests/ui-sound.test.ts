import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameAudio } from '../src/audio/audio';
import { PUMPHOUSE_SCENE } from '../src/data/mission';
import { GUN_SOUNDS, LOOPS, MAX_PITCH, SOUNDS, type SoundSpec } from '../src/data/sound';
import { GUNS, WEAPONS } from '../src/data/weapons';
import { EventQueue } from '../src/sim/events';
import { DRONE_ID, OBJECTIVE_ID, type SimEventKind, type SimState } from '../src/types';

const all: SoundSpec[] = [...Object.values(GUN_SOUNDS), ...Object.values(SOUNDS)];

describe('sound data', () => {
  it('has a sound for every gun', () => {
    expect(Object.keys(GUN_SOUNDS).sort()).toEqual(Object.keys(GUNS).sort());
  });

  it('stays low: no oscillator above the limit, and no square or saw let through bright', () => {
    for (const spec of all) {
      for (const layer of spec.layers) {
        if (layer.wave === 'noise') continue;
        expect(Math.max(layer.from ?? 0, layer.to ?? 0)).toBeLessThanOrEqual(MAX_PITCH);
        expect(layer.cutoff).toBeLessThanOrEqual(1200);
      }
    }
    for (const loop of Object.values(LOOPS)) {
      for (const [, pitch] of loop.waves) expect(pitch).toBeLessThanOrEqual(MAX_PITCH);
    }
  });
});

/** Just enough of Web Audio to count what is started. */
const fakeContext = () => {
  const started: number[] = [];
  const clock = { now: 0 };
  const param = () => ({
    value: 0, setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined,
    exponentialRampToValueAtTime: () => undefined, setTargetAtTime: () => undefined, cancelScheduledValues: () => undefined,
  });
  const node = () => {
    const n = {
      type: '', gain: param(), frequency: param(), Q: param(), threshold: param(), knee: param(), ratio: param(), attack: param(),
      release: param(), buffer: null, loop: false, connect: (to: unknown) => to, disconnect: () => undefined,
      start: (at?: number) => started.push(at ?? 0), stop: () => undefined,
    };
    return n;
  };
  class Context {
    state = 'running';
    sampleRate = 100;
    destination = node();
    get currentTime() {
      return clock.now;
    }
    createGain = node;
    createOscillator = node;
    createBiquadFilter = node;
    createDynamicsCompressor = node;
    createBufferSource = node;
    createBuffer = () => ({ getChannelData: () => new Float32Array(100) });
    resume = () => Promise.resolve();
    suspend = () => Promise.resolve();
    close = () => Promise.resolve();
  }
  return { Context, started, clock };
};

const mech = () => ({
  alive: true, shutdown: false, speed: 0, repairing: false, target: 1, team: 'player',
  pose: { position: { x: 0, y: 0, z: 0 } },
  parts: {},
  weapons: [{ id: 'flareRack', mount: 'shoulder', ammo: 70, beam: 0, lock: 0 }],
});

const setup = () => {
  const fake = fakeContext();
  vi.stubGlobal('AudioContext', fake.Context);
  const target = new EventTarget();
  const audio = new GameAudio(target, PUMPHOUSE_SCENE.pools);
  target.dispatchEvent(new Event('keydown'));
  const fixture = {
    mechs: [mech(), mech()],
    drones: [{ alive: true, kind: 'skimmer', position: { x: 5, y: 0, z: 5 } }],
    mission: { phase: 'wave', objectiveHealth: 0, objectiveMaxHealth: 400 },
  };
  return { ...fake, audio, fixture, state: fixture as unknown as SimState };
};

afterEach(() => vi.unstubAllGlobals());

describe('GameAudio with events', () => {
  const cases: [SimEventKind, number][] = [
    ['footfall', 0], ['impact', 0], ['impact', -1], ['impact', OBJECTIVE_ID], ['platingBroken', 0], ['partDestroyed', 1],
    ['mechDestroyed', 1], ['droneDamaged', DRONE_ID], ['droneDestroyed', DRONE_ID], ['objectiveDamaged', OBJECTIVE_ID],
    ['waveStart', -1], ['waveCleared', -1], ['missionEnd', -1], ['heatWarning', 0], ['shutdown', 0], ['restart', 0],
    ['overrideStart', 0], ['flush', 0], ['dryFire', 0], ['collision', 0],
  ];

  it.each(cases)('answers %s from unit %i', (kind, unit) => {
    const { audio, state, started } = setup();
    const events = new EventQueue();
    events.push(kind, 1, unit).value = 1;
    const before = started.length;
    audio.handle(events, state);
    expect(started.length).toBeGreaterThan(before);
  });

  it('warns of flares let go at the player, and not of locks or flares meant for others', () => {
    const { audio, fixture, state, started } = setup();
    const events = new EventQueue();
    const [, hunter] = fixture.mechs;
    if (!hunter) throw new Error('no hunter');
    const sounds = (kind: 'lock' | 'fire', target: number): number => {
      Object.assign(hunter, { target });
      events.clear();
      const e = events.push(kind, 1, 1);
      e.other = target;
      e.weapon = 'flareRack';
      const before = started.length;
      audio.handle(events, state);
      return started.length - before;
    };
    expect(sounds('lock', 0)).toBe(0);
    const launch = sounds('fire', 0);
    expect(launch).toBe(GUN_SOUNDS.flareRack.layers.length + SOUNDS.threat.layers.length);
  });

  it('has a shot for every gun, and a hit', () => {
    for (const weapon of Object.keys(GUNS) as (keyof typeof GUNS)[]) {
      const { audio, state, started } = setup();
      const events = new EventQueue();
      events.push('fire', 1, 0).weapon = weapon;
      events.push('impact', 1, 1).weapon = weapon;
      const before = started.length;
      audio.handle(events, state);
      expect(started.length - before).toBeGreaterThan(1);
    }
    expect(Object.keys(WEAPONS)).toHaveLength(6);
  });

  it('knocks faster as a lock builds, sounds once it holds, and ratchets while repairing', () => {
    const { audio, state, fixture, started, clock } = setup();
    const me = fixture.mechs[0];
    const rack = me?.weapons[0];
    if (!me || !rack) throw new Error('no player');
    const count = (seconds: number): number => {
      const before = started.length;
      for (let t = 0; t < seconds * 60; t++) {
        clock.now += 1 / 60;
        audio.update(state, 17);
      }
      return started.length - before;
    };
    expect(count(1)).toBe(0);
    rack.lock = 0.1;
    const slow = count(1);
    rack.lock = 0.9;
    expect(count(1)).toBeGreaterThan(slow);
    rack.lock = 1;
    expect(count(0.05)).toBe(SOUNDS.locked.layers.length);
    rack.lock = 0;
    me.repairing = true;
    expect(count(1.1)).toBe(2 * SOUNDS.repair.layers.length);
  });
});
