import { readdirSync, statSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameAudio } from '../src/audio/audio';
import { PUMPHOUSE_SCENE } from '../src/data/mission';
import { FOOTFALL, GUN_SOUNDS, LOOPS, LOOP_LEVELS, MAX_PITCH, MIX, SAMPLES, SOUNDS, type SoundSpec } from '../src/data/sound';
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
  /** Every buffer source made, in order, and every gain and filter. */
  const sources: { buffer: unknown; playbackRate: { value: number } }[] = [];
  const filters: { frequency: { value: number } }[] = [];
  const clock = { now: 0 };
  const param = () => ({
    value: 0, setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined,
    exponentialRampToValueAtTime: () => undefined, setTargetAtTime: () => undefined, cancelScheduledValues: () => undefined,
  });
  const node = () => {
    const n = {
      type: '', gain: param(), frequency: param(), Q: param(), threshold: param(), knee: param(), ratio: param(), attack: param(),
      release: param(), playbackRate: param(), buffer: null as unknown, loop: false, connect: (to: unknown) => to, disconnect: () => undefined,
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
    createBiquadFilter = () => {
      const n = node();
      filters.push(n);
      return n;
    };
    createDynamicsCompressor = node;
    createBufferSource = () => {
      const n = node();
      sources.push(n);
      return n;
    };
    decodeAudioData = (data: unknown) => Promise.resolve({ duration: 1, name: data });
    createBuffer = () => ({ getChannelData: () => new Float32Array(100) });
    resume = () => Promise.resolve();
    suspend = () => Promise.resolve();
    close = () => Promise.resolve();
  }
  return { Context, started, clock, sources, filters };
};

const mech = () => ({
  alive: true, shutdown: false, speed: 0, repairing: false, target: 1, team: 'player',
  pose: { torsoYaw: 0, position: { x: 0, y: 0, z: 0 } },
  parts: {},
  weapons: [{ id: 'flareRack', mount: 'shoulder', ammo: 70, beam: 0, lock: 0 }],
});

/** Without `recorded` every recording fails to load, as with the files missing. */
const setup = (recorded = false) => {
  const fake = fakeContext();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', (url: string) => Promise.resolve({ ok: recorded, status: 404, arrayBuffer: () => Promise.resolve(url) }));
  vi.stubGlobal('AudioContext', fake.Context);
  const target = new EventTarget();
  const audio = new GameAudio(target, PUMPHOUSE_SCENE.pools);
  target.dispatchEvent(new Event('keydown'));
  const fixture = {
    tick: 0,
    mechs: [mech(), mech()],
    drones: [{ alive: true, kind: 'skimmer', position: { x: 5, y: 0, z: 5 } }],
    mission: { phase: 'wave', objectiveHealth: 0, objectiveMaxHealth: 400 },
  };
  return { ...fake, audio, fixture, state: fixture as unknown as SimState };
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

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
        audio.update(state, 17, 1);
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

describe('recordings', () => {
  const loaded = async () => {
    const all = setup(true);
    // Let the fetches and decodes finish.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const played = (): string[] => all.sources.map((s) => /(\w+)\.wav/.exec((s.buffer as { name?: string } | null)?.name ?? '')?.[1] ?? 'noise');
    return { ...all, played };
  };

  it('ships every file it asks for, small enough to load at once', () => {
    let bytes = 0;
    for (const id of SAMPLES) bytes += statSync(`public/sounds/${id}.wav`).size;
    expect(bytes).toBeLessThan(2.5e6);
    expect(readdirSync('public/sounds').sort()).toEqual(SAMPLES.map((id) => `${id}.wav`).sort());
  });

  it('has a recording for everything but the two lock tones', () => {
    const made = Object.entries({ ...GUN_SOUNDS, ...SOUNDS }).filter(([, spec]) => !('recording' in spec)).map(([id]) => id);
    expect(made).toEqual(['locked', 'lockHeld']);
  });

  it('runs the beam, the reactor, the torso motor and the sled from recordings', async () => {
    const { played } = await loaded();
    expect(played()).toEqual([LOOPS.hum, LOOPS.engine, LOOPS.servo, LOOPS.sled].map((l) => l.recording.take));
  });

  it('plays one recording for a shot, and a different take each time', async () => {
    const { audio, state, clock, played } = await loaded();
    const events = new EventQueue();
    events.push('fire', 1, 0).weapon = 'deckGun';
    const before = played().length;
    for (let i = 0; i < 12; i++) {
      clock.now += 1;
      audio.handle(events, state);
    }
    const shots = played().slice(before);
    expect(shots).toHaveLength(12);
    for (const [i, shot] of shots.entries()) {
      expect(GUN_SOUNDS.deckGun.recording?.takes).toContain(shot);
      expect(shot).not.toBe(shots[i - 1]);
    }
  });

  it('plays a heavier step slower', async () => {
    const { audio, state, sources } = await loaded();
    const rate = (force: number): number => {
      const events = new EventQueue();
      events.push('footfall', 1, 0).value = force;
      audio.handle(events, state);
      return sources.at(-1)?.playbackRate.value ?? NaN;
    };
    expect(rate(1)).toBeLessThan(rate(0.2));
    expect(FOOTFALL.recording.rate + FOOTFALL.rateWithForce).toBeGreaterThan(0.5);
  });

  it('rings the hull when the player is hit, and not when someone else is', async () => {
    const { audio, state, played } = await loaded();
    const hit = (mech: number, weapon: 'deckGun' | 'rivetGun'): string[] => {
      const events = new EventQueue();
      events.push('impact', 1, mech).weapon = weapon;
      const before = played().length;
      audio.handle(events, state);
      return played().slice(before);
    };
    expect(hit(0, 'deckGun')[0]).toMatch(/^hull/);
    expect(hit(0, 'rivetGun')[0]).toMatch(/^hull/);
    expect(hit(1, 'deckGun').join()).not.toMatch(/hull/);
  });

  it('muffles the world from the cockpit, and not the player\'s own guns', async () => {
    const { audio, state, filters, clock } = await loaded();
    const cutoff = (mech: number, inside: boolean): number => {
      clock.now += 60;
      audio.setInside(inside);
      const before = filters.map((f) => f.frequency.value);
      for (const f of filters) f.frequency.value = 0;
      const events = new EventQueue();
      events.push('fire', 1, mech).weapon = 'deckGun';
      audio.handle(events, state);
      const heard = Math.max(...filters.map((f) => f.frequency.value));
      filters.forEach((f, i) => (f.frequency.value = before[i] ?? 0));
      return heard;
    };
    expect(cutoff(1, true)).toBeCloseTo(cutoff(1, false) * MIX.hullMuffle);
    expect(cutoff(0, true)).toBeCloseTo(cutoff(0, false));
  });

  it('turns the torso motor over only while the torso turns', async () => {
    const { audio, fixture, state } = await loaded();
    const graph = (audio as unknown as { graph: { servo: { gain: { gain: { setTargetAtTime: (v: number) => void } } } } }).graph;
    const levels: number[] = [];
    graph.servo.gain.gain.setTargetAtTime = (v) => void levels.push(v);
    const me = fixture.mechs[0];
    if (!me) throw new Error('no player');
    const step = (yaw: number): number | undefined => {
      fixture.tick++;
      me.pose.torsoYaw += yaw;
      audio.update(state, 17, 1);
      // A second frame of the same step changes nothing.
      audio.update(state, 17, 1);
      return levels.at(-1);
    };
    expect(step(0)).toBe(0);
    expect(step(1 / 60)).toBeCloseTo(LOOP_LEVELS.servo * LOOPS.servo.recording.level);
    expect(step(0)).toBe(0);
    expect(levels).toHaveLength(3);
  });
});
