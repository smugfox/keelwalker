import {
  COLLISION, FOOTFALL, GUN_SOUNDS, LOOPS, LOOP_LEVELS, type Layer, type LoopSpec, MIX, RHYTHM, VOLUME, type Recording, SAMPLES, SOUNDS, type SampleId, type SoundSpec,
} from '../data/sound';
import { STEP_SECONDS } from '../data/sim';
import { WEAPONS } from '../data/weapons';
import { type BrinePool, type EventReader, type GunId, type MechState, OBJECTIVE_ID, type ReadonlyDeep, type SimEvent, type SimView, type Vec3 } from '../types';
import { Throttle, VoicePool, distanceGain, footfallGain, footfallPitch, footfallSeconds } from './mix';

/** One pooled channel: a filter and a gain that stay wired, fed by a new source each time. */
interface Voice {
  filter: BiquadFilterNode;
  gain: GainNode;
  source: AudioScheduledSourceNode | null;
}

interface Loop {
  filter: BiquadFilterNode;
  gain: GainNode;
  pitch: readonly OscillatorNode[];
  /** The recording, once it runs in place of the oscillators. */
  tape: AudioBufferSourceNode | null;
  /** Multiplies every level asked of it. */
  level: number;
}

interface Graph {
  ctx: AudioContext;
  master: GainNode;
  voices: Voice[];
  noise: AudioBuffer;
  hum: Loop;
  engine: Loop;
  servo: Loop;
  sled: Loop;
}

/** How a sound reaches the player: its share of full level and of its cutoff, and how late. */
interface Heard {
  loud: number;
  clear: number;
  delay: number;
}

/** What rings the player's whole hull. The rest rattles on it. */
const HEAVY_HITS: ReadonlySet<GunId> = new Set<GunId>(['deckGun', 'lightDeckGun', 'flareRack', 'arcCutter']);

const HERE: Heard = { loud: 1, clear: 1, delay: 0 };

/** Lock progress of the best working homing weapon against the current target, 0 when there is none. */
const lockOf = (mech: ReadonlyDeep<MechState>): number => {
  if (!mech.alive || mech.target < 0) return 0;
  let best = 0;
  for (let i = 0; i < mech.weapons.length; i++) {
    const w = mech.weapons[i];
    if (w && WEAPONS[w.id].kind === 'homing' && w.ammo !== 0) best = Math.max(best, w.locked ? 1 : w.lock);
  }
  return best;
};

/**
 * Plays recordings, and makes the other sounds here from oscillators and noise. Nothing exists until the
 * first click or key press, because browsers won't start audio before that.
 */
export class GameAudio {
  muted = false;
  /** 0 to 1, a share of `MIX.master`. */
  volume: number = VOLUME.default;
  private graph: Graph | null = null;
  private wanted = true;
  private readonly pool = new VoicePool(MIX.voices);
  private readonly throttle = new Throttle();
  private readonly abort = new AbortController();
  private lockState = 0;
  private nextLock = 0;
  private nextRepair = 0;
  private readonly tapes = new Map<SampleId, AudioBuffer>();
  private lastTake = 0;
  private inside = false;
  private lastYaw = 0;
  private lastTick = 0;
  /** Reused, since a step can sound every few frames. */
  private readonly step: Recording = { ...FOOTFALL.recording };

  constructor(target: EventTarget, private readonly pools: readonly BrinePool[] = []) {
    const { signal } = this.abort;
    const unlock = (): void => this.unlock();
    target.addEventListener('pointerdown', unlock, { signal });
    target.addEventListener('keydown', unlock, { signal });
  }

  toggleMute(): void {
    this.muted = !this.muted;
    this.applyLevel();
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    this.applyLevel();
  }

  private level(): number {
    return this.muted ? 0 : MIX.master * this.volume;
  }

  private applyLevel(): void {
    const g = this.graph;
    if (g) g.master.gain.setTargetAtTime(this.level(), g.ctx.currentTime, 0.02);
  }

  /** False while paused or in a background tab. */
  setActive(active: boolean): void {
    this.wanted = active;
    this.sync();
  }

  /** Silence everything, for a restart. */
  reset(): void {
    this.throttle.clear();
    this.pool.clear();
    this.lockState = this.nextLock = this.nextRepair = 0;
    const g = this.graph;
    if (!g) return;
    for (const voice of g.voices) this.stop(voice);
    for (const loop of [g.hum, g.engine, g.servo, g.sled]) {
      loop.gain.gain.cancelScheduledValues(g.ctx.currentTime);
      loop.gain.gain.setValueAtTime(0, g.ctx.currentTime);
    }
  }

  /** Whether the player listens from the cockpit, where the hull muffles the world. */
  setInside(inside: boolean): void {
    this.inside = inside;
  }

  handle(events: EventReader, state: SimView): void {
    if (this.graph?.ctx.state !== 'running' || this.muted) return;
    for (let i = 0; i < events.length; i++) this.react(events.at(i), state);
  }

  /** The running sounds, and the ones that follow from the state: the lock and the repairs. */
  update(state: SimView, topSpeed: number, twistRate: number): void {
    const g = this.graph;
    if (g?.ctx.state !== 'running') return;
    const own = state.mechs[0];
    if (!own) return;
    const at = own.pose.position;
    let hum = 0;
    for (let i = 0; i < state.mechs.length; i++) {
      const m = state.mechs[i];
      if (!m?.alive) continue;
      for (let k = 0; k < m.weapons.length; k++) {
        if ((m.weapons[k]?.beam ?? 0) <= 0) continue;
        const { position } = m.pose;
        const d = Math.hypot(position.x - at.x, position.z - at.z);
        hum = Math.max(hum, LOOP_LEVELS.hum * distanceGain(d));
      }
    }
    let sled = 0;
    for (let i = 0; i < state.drones.length; i++) {
      const drone = state.drones[i];
      if (!drone?.alive || drone.kind !== 'skimmer') continue;
      sled = Math.max(sled, LOOP_LEVELS.sled * distanceGain(Math.hypot(drone.position.x - at.x, drone.position.z - at.z)));
    }
    const t = g.ctx.currentTime;
    g.hum.gain.gain.setTargetAtTime(hum * g.hum.level, t, 0.02);
    g.sled.gain.gain.setTargetAtTime(sled * g.sled.level, t, 0.1);

    const running = own.alive && !own.shutdown;
    const pace = Math.min(1, Math.abs(own.speed) / topSpeed);
    const engine = running ? (LOOP_LEVELS.engineIdle + LOOP_LEVELS.engineByPace * pace) * (this.inside ? 1 : LOOP_LEVELS.engineOutside) : 0;
    g.engine.gain.gain.setTargetAtTime(engine * g.engine.level, t, 0.15);
    g.engine.tape?.playbackRate.setTargetAtTime(LOOP_LEVELS.reactorRate + LOOP_LEVELS.reactorRateByPace * pace, t, 0.3);
    const base = (LOOP_LEVELS.enginePitch + LOOP_LEVELS.enginePitchByPace * pace) * 1.003;
    for (let i = 0; i < g.engine.pitch.length; i++) g.engine.pitch[i]?.frequency.setTargetAtTime(base * (i + 1), t, 0.3);

    // By sim steps, since a fast screen draws several frames between two of them.
    const seconds = (state.tick - this.lastTick) * STEP_SECONDS;
    if (seconds !== 0) {
      const speed = Math.min(1, Math.abs((own.pose.torsoYaw - this.lastYaw) / seconds) / twistRate);
      const turning = running && speed > LOOP_LEVELS.servoLeast;
      g.servo.gain.gain.setTargetAtTime(turning ? LOOP_LEVELS.servo * Math.sqrt(speed) * g.servo.level : 0, t, turning ? 0.04 : 0.08);
      if (turning) g.servo.tape?.playbackRate.setTargetAtTime(LOOP_LEVELS.servoRate + LOOP_LEVELS.servoRateBySpeed * speed, t, 0.08);
      this.lastTick = state.tick;
      this.lastYaw = own.pose.torsoYaw;
    }

    if (this.muted) return;
    this.lock(lockOf(own), t);
    if (!own.repairing || !own.alive) this.nextRepair = 0;
    else if (t >= this.nextRepair) {
      this.nextRepair = t + RHYTHM.repairEvery;
      this.sound(SOUNDS.repair);
    }
  }

  private lock(lock: number, t: number): void {
    if (lock <= 0) {
      this.lockState = 0;
      this.nextLock = 0;
      return;
    }
    if (lock >= 1) {
      if (this.lockState < 1) {
        this.sound(SOUNDS.locked);
        this.nextLock = t + RHYTHM.lockHeldEvery;
      } else if (t >= this.nextLock) {
        this.sound(SOUNDS.lockHeld);
        this.nextLock = t + RHYTHM.lockHeldEvery;
      }
    } else if (t >= this.nextLock || this.lockState >= 1) {
      this.sound(SOUNDS.lockTick);
      this.nextLock = t + RHYTHM.lockSlow + (RHYTHM.lockFast - RHYTHM.lockSlow) * lock;
    }
    this.lockState = lock;
  }

  dispose(): void {
    this.abort.abort();
    void this.graph?.ctx.close();
    this.graph = null;
  }

  private unlock(): void {
    if (!this.graph) {
      try {
        this.graph = this.build(new AudioContext());
        void this.load(this.graph);
      } catch {
        // No audio device. The game runs silent.
        return;
      }
    }
    this.sync();
  }

  private sync(): void {
    const ctx = this.graph?.ctx;
    if (!ctx || ctx.state === 'closed') return;
    const change = this.wanted ? ctx.resume() : ctx.suspend();
    change.catch(() => undefined);
  }

  /** A recording that fails to load leaves its made-up sound in place. */
  private async load(g: Graph): Promise<void> {
    await Promise.all(
      SAMPLES.map(async (id) => {
        try {
          const response = await fetch(`${import.meta.env.BASE_URL}sounds/${id}.wav`);
          if (!response.ok) throw new Error(String(response.status));
          this.tapes.set(id, await g.ctx.decodeAudioData(await response.arrayBuffer()));
        } catch (error) {
          if (this.graph === g) console.warn(`No recording for ${id}`, error);
        }
      }),
    );
    if (this.graph !== g) return;
    this.runTape(g, g.hum, LOOPS.hum);
    this.runTape(g, g.engine, LOOPS.engine);
    this.runTape(g, g.servo, LOOPS.servo);
    this.runTape(g, g.sled, LOOPS.sled);
  }

  private runTape(g: Graph, loop: Loop, { recording }: LoopSpec): void {
    const buffer = recording && this.tapes.get(recording.take);
    if (!recording || !buffer) return;
    for (const osc of loop.pitch) {
      osc.stop();
      osc.disconnect();
    }
    loop.pitch = [];
    loop.filter.frequency.value = recording.cutoff;
    loop.level = recording.level;
    loop.tape = g.ctx.createBufferSource();
    loop.tape.buffer = buffer;
    loop.tape.loop = true;
    loop.tape.connect(loop.filter);
    loop.tape.start();
  }

  private build(ctx: AudioContext): Graph {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = MIX.limiter.threshold;
    limiter.knee.value = 0;
    limiter.ratio.value = MIX.limiter.ratio;
    limiter.attack.value = MIX.limiter.attack;
    limiter.release.value = MIX.limiter.release;
    limiter.connect(ctx.destination);
    const master = ctx.createGain();
    master.gain.value = this.level();
    master.connect(limiter);

    const voices = Array.from({ length: MIX.voices }, (): Voice => {
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      filter.connect(gain).connect(master);
      return { filter, gain, source: null };
    });

    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

    const loop = ({ waves, cutoff }: LoopSpec): Loop => {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      filter.connect(gain).connect(master);
      const pitch = waves.map(([wave, frequency]) => {
        const osc = ctx.createOscillator();
        osc.type = wave;
        osc.frequency.value = frequency;
        osc.connect(filter);
        osc.start();
        return osc;
      });
      return { filter, gain, pitch, tape: null, level: 1 };
    };

    return {
      ctx,
      master,
      voices,
      noise,
      hum: loop(LOOPS.hum),
      engine: loop(LOOPS.engine),
      servo: loop(LOOPS.servo),
      sled: loop(LOOPS.sled),
    };
  }

  private stop(voice: Voice): void {
    voice.source?.stop();
    voice.source?.disconnect();
    voice.source = null;
    voice.gain.gain.cancelScheduledValues(0);
    voice.gain.gain.value = 0;
  }

  private play(layer: Layer, priority: number, heard: Heard): void {
    const g = this.graph;
    const gain = layer.gain * heard.loud;
    if (!g || gain < 0.005) return;
    const start = g.ctx.currentTime + heard.delay + (layer.delay ?? 0);
    const index = this.pool.take(g.ctx.currentTime, start - g.ctx.currentTime + layer.seconds, priority);
    const voice = g.voices[index];
    if (!voice) return;
    this.stop(voice);

    let source: AudioScheduledSourceNode;
    if (layer.wave === 'noise') {
      const buffer = g.ctx.createBufferSource();
      buffer.buffer = g.noise;
      buffer.loop = true;
      source = buffer;
    } else {
      const osc = g.ctx.createOscillator();
      osc.type = layer.wave;
      osc.frequency.setValueAtTime(layer.from ?? 100, start);
      osc.frequency.exponentialRampToValueAtTime(layer.to ?? 100, start + layer.seconds);
      source = osc;
    }
    voice.filter.type = layer.filter;
    voice.filter.frequency.value = layer.cutoff * heard.clear;
    voice.gain.gain.setValueAtTime(0, start);
    voice.gain.gain.linearRampToValueAtTime(gain, start + MIX.attack);
    voice.gain.gain.exponentialRampToValueAtTime(0.001, start + layer.seconds);
    source.connect(voice.filter);
    source.start(start);
    source.stop(start + layer.seconds);
    voice.source = source;
  }

  /** False when none of its takes has loaded. */
  private playTape(r: Recording, priority: number, heard: Heard): boolean {
    const g = this.graph;
    let take = Math.floor(Math.random() * r.takes.length);
    if (take === this.lastTake) take = (take + 1) % r.takes.length;
    const id = r.takes[take];
    const buffer = id && this.tapes.get(id);
    if (!g || !buffer) return false;
    this.lastTake = take;
    const gain = r.gain * heard.loud;
    if (gain < 0.005) return true;
    const rate = r.rate * (1 + (Math.random() * 2 - 1) * r.stray);
    const now = g.ctx.currentTime;
    const start = now + heard.delay;
    const voice = g.voices[this.pool.take(now, heard.delay + buffer.duration / rate, priority)];
    if (!voice) return true;
    this.stop(voice);
    const source = g.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    voice.filter.type = 'lowpass';
    voice.filter.frequency.value = r.cutoff * heard.clear;
    voice.gain.gain.setValueAtTime(gain, start);
    source.connect(voice.filter);
    source.start(start);
    voice.source = source;
    return true;
  }

  private sound(spec: SoundSpec, heard: Heard = HERE): void {
    if (spec.recording && this.playTape(spec.recording, spec.priority, heard)) return;
    for (let i = 0; i < spec.layers.length; i++) {
      const layer = spec.layers[i];
      if (layer) this.play(layer, spec.priority, heard);
    }
  }

  /** `sound`, no more often than its gap allows for whoever `key` names. */
  private once(key: string, spec: SoundSpec, heard: Heard = HERE): void {
    const now = this.graph?.ctx.currentTime ?? 0;
    if (this.throttle.allow(key, now, spec.gap)) this.sound(spec, heard);
  }

  private react(e: Readonly<SimEvent>, state: SimView): void {
    const own = state.mechs[0];
    if (!this.graph || !own) return;
    const mine = e.mech === 0;
    const at = own.pose.position;
    const range = (p: Readonly<Vec3>): number => Math.hypot(p.x - at.x, p.z - at.z);
    const distance = range(e.position);
    const near = distanceGain(distance);
    const hull = this.inside ? MIX.hullMuffle : 1;
    const heard = (loud: number): Heard => ({ loud, clear: hull * (MIX.farMuffle + (1 - MIX.farMuffle) * distanceGain(distance, MIX.blastReach)), delay: 0 });
    /** Blasts carry farther, lose their top and arrive late. */
    const blast = (loud = 1): Heard => {
      const carry = distanceGain(distance, MIX.blastReach);
      return { loud: loud * carry, clear: hull * (MIX.farMuffle + (1 - MIX.farMuffle) * carry), delay: distance / MIX.soundSpeed };
    };
    // The player's own feet are under the cockpit, whatever the distance to the sole.
    switch (e.kind) {
      case 'footfall': {
        const loud = footfallGain(e.value) * (mine ? 1 : near * 0.8);
        this.step.gain = FOOTFALL.recording.gain + FOOTFALL.gainWithForce * e.value;
        this.step.rate = FOOTFALL.recording.rate + FOOTFALL.rateWithForce * e.value;
        if (this.playTape(this.step, mine ? 1 : 0, mine ? HERE : heard(near * 0.8))) break;
        const pitch = footfallPitch(e.value);
        const long = footfallSeconds(e.value);
        const priority = mine ? 1 : 0;
        this.play({ wave: 'sine', filter: 'lowpass', cutoff: 1200, from: pitch * FOOTFALL.start, to: pitch * FOOTFALL.end, gain: loud, seconds: long }, priority, HERE);
        this.play({ wave: 'noise', filter: 'lowpass', cutoff: FOOTFALL.dust.cutoff, gain: loud * FOOTFALL.dust.gain, seconds: long * FOOTFALL.dust.seconds }, 0, HERE);
        break;
      }
      case 'fire':
        if (e.weapon !== null) this.once(`fire${e.mech}${e.weapon}`, GUN_SOUNDS[e.weapon], mine ? HERE : heard(Math.max(near, 0.04)));
        // Enemies let their flares go only with a lock.
        if (e.weapon === 'flareRack' && !mine && own.alive && state.mechs[e.mech]?.target === 0 && state.mission.phase !== 'won' && state.mission.phase !== 'lost') this.once('threat', SOUNDS.threat);
        break;
      case 'impact': {
        // What was hit decides the sound: e.mech is the unit struck, -1 the world.
        const spec =
          e.weapon === 'depthMortar' ? SOUNDS.blast
          : mine && e.weapon !== null ? (HEAVY_HITS.has(e.weapon) ? SOUNDS.hitHull : SOUNDS.hitHullLight)
          : e.weapon === 'rivetGun' || e.weapon === 'lightRivetGun' ? SOUNDS.hitRivet
          : e.weapon === 'needleArray' ? SOUNDS.hitNeedle
          : e.weapon === 'flareRack' ? SOUNDS.hitFlare
          : e.mech === OBJECTIVE_ID ? SOUNDS.hitStation
          : e.mech >= 0 ? SOUNDS.hitArmor
          : this.inBrine(e.position) ? SOUNDS.hitBrine
          : SOUNDS.hitGround;
        // A hit on the player is heard through the hull, wherever it landed.
        const how = spec === SOUNDS.blast ? blast() : mine ? HERE : heard(e.other === 0 ? Math.max(near, 0.3) : near);
        this.once(`hit${e.weapon}${spec === SOUNDS.hitArmor ? e.mech : ''}`, spec, how);
        break;
      }
      case 'platingBroken':
        this.once(`plating${e.mech}`, SOUNDS.platingBroken, heard(mine ? 1 : Math.max(0.25, near) * 0.8));
        break;
      case 'partDestroyed':
        this.once(`lost${e.mech}`, SOUNDS.partDestroyed, heard(mine ? 1 : Math.max(0.3, near)));
        break;
      case 'mechDestroyed':
        this.once(`dead${e.mech}`, SOUNDS.mechDestroyed, mine ? HERE : blast(1));
        break;
      case 'droneDamaged':
        this.once(`drone${e.mech}`, SOUNDS.droneDamaged, heard(Math.max(near, 0.15)));
        break;
      case 'droneDestroyed':
        this.once(`dead${e.mech}`, SOUNDS.droneDestroyed, blast());
        break;
      case 'objectiveDamaged':
        // The klaxon is in the cockpit, so distance doesn't quiet it.
        this.once('alarm', SOUNDS.alarm);
        break;
      case 'waveStart':
        this.once('wave', SOUNDS.waveStart);
        break;
      case 'waveCleared':
        // The last wave also ends the mission, which has its own sound.
        if (state.mission.phase !== 'won') this.once('cleared', SOUNDS.waveCleared);
        break;
      case 'missionEnd':
        if (state.mission.objectiveMaxHealth > 0 && state.mission.objectiveHealth <= 0) this.once('down', SOUNDS.stationDown, { loud: 1, clear: 1, delay: 0 });
        this.once('end', e.value > 0 ? SOUNDS.won : SOUNDS.lost);
        break;
      case 'heatWarning':
        if (mine) this.once('warning', SOUNDS.heatWarning);
        break;
      case 'shutdown':
        if (mine) this.once('shutdown', SOUNDS.shutdown);
        break;
      case 'restart':
        if (mine) this.once('restart', SOUNDS.restart);
        break;
      case 'overrideStart':
        if (mine) this.once('override', SOUNDS.overrideStart);
        break;
      case 'flush':
        if (mine) this.once('flush', SOUNDS.flush);
        break;
      case 'dryFire':
        if (mine) this.once(`dry${e.weapon}`, SOUNDS.dryFire);
        break;
      case 'collision':
        if (mine && this.throttle.allow('thud', this.graph.ctx.currentTime, MIX.thudGap)) {
          const loud = Math.min(1, COLLISION.least + e.value / COLLISION.fullAt);
          if (this.playTape(COLLISION.recording, 3, { loud, clear: 1, delay: 0 })) break;
          this.play({ wave: 'sine', filter: 'lowpass', cutoff: 1200, from: 90, to: 35, gain: loud, seconds: 0.3 }, 3, HERE);
          this.play({ wave: 'noise', filter: 'lowpass', cutoff: 380, gain: loud * 0.6, seconds: 0.2 }, 2, HERE);
        }
        break;
      case 'lock':
        // The player's own lock is followed from the state, in `update`. An enemy's says nothing until it fires.
        break;
      // Repairs are followed from the state, in `update`.
      default:
        break;
    }
  }

  private inBrine(p: Readonly<Vec3>): boolean {
    for (const pool of this.pools) {
      if (p.y < pool.level + 0.3 && Math.hypot(p.x - pool.x, p.z - pool.z) < pool.radius) return true;
    }
    return false;
  }
}
