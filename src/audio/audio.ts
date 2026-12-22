import type { EventReader, SimEvent, SimView } from '../types';
import { Throttle, VoicePool, distanceGain, footfallGain, footfallPitch, footfallSeconds } from './mix';

const VOICES = 16;
const MASTER = 0.55;
/** A wall can report two collisions in neighboring steps. */
const THUD_GAP = 0.25;

/** One pooled channel: a filter and a gain that stay wired, fed by a new source each time. */
interface Voice {
  filter: BiquadFilterNode;
  gain: GainNode;
  source: AudioScheduledSourceNode | null;
}

interface Loop {
  gain: GainNode;
  pitch: readonly OscillatorNode[];
}

interface Graph {
  ctx: AudioContext;
  master: GainNode;
  voices: Voice[];
  noise: AudioBuffer;
  hum: Loop;
  engine: Loop;
}

interface Sound {
  /** 'noise' for the noise buffer, otherwise an oscillator. */
  wave: OscillatorType | 'noise';
  filter: BiquadFilterType;
  /** Filter cutoff or center, Hz. */
  cutoff: number;
  /** Oscillator pitch at the start and end. Ignored for noise. */
  from: number;
  to: number;
  gain: number;
  seconds: number;
  priority: number;
}

/**
 * Every sound is made here from oscillators and noise. Nothing exists until the first click or key
 * press, because browsers won't start audio before that.
 */
export class GameAudio {
  muted = false;
  private graph: Graph | null = null;
  private wanted = true;
  private readonly pool = new VoicePool(VOICES);
  private readonly throttle = new Throttle();
  private readonly abort = new AbortController();

  constructor(target: EventTarget) {
    const { signal } = this.abort;
    const unlock = (): void => this.unlock();
    target.addEventListener('pointerdown', unlock, { signal });
    target.addEventListener('keydown', unlock, { signal });
  }

  toggleMute(): void {
    this.muted = !this.muted;
    const g = this.graph;
    if (g) g.master.gain.setTargetAtTime(this.muted ? 0 : MASTER, g.ctx.currentTime, 0.02);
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
    const g = this.graph;
    if (!g) return;
    for (const voice of g.voices) this.stop(voice);
    for (const loop of [g.hum, g.engine]) {
      loop.gain.gain.cancelScheduledValues(g.ctx.currentTime);
      loop.gain.gain.setValueAtTime(0, g.ctx.currentTime);
    }
  }

  handle(events: EventReader, state: SimView): void {
    if (this.graph?.ctx.state !== 'running' || this.muted) return;
    for (let i = 0; i < events.length; i++) this.react(events.at(i), state);
  }

  /** The two running sounds: the cutter's hum and the engine. */
  update(state: SimView, topSpeed: number): void {
    const g = this.graph;
    if (g?.ctx.state !== 'running') return;
    const own = state.mechs[0];
    if (!own) return;
    let hum = 0;
    for (let i = 0; i < state.mechs.length; i++) {
      const m = state.mechs[i];
      if (!m?.alive) continue;
      for (let k = 0; k < m.weapons.length; k++) {
        if ((m.weapons[k]?.beam ?? 0) <= 0) continue;
        const { position } = m.pose;
        const d = Math.hypot(position.x - own.pose.position.x, position.z - own.pose.position.z);
        hum = Math.max(hum, 0.22 * distanceGain(d));
      }
    }
    const t = g.ctx.currentTime;
    g.hum.gain.gain.setTargetAtTime(hum, t, 0.02);

    const running = own.alive && !own.shutdown;
    const pace = Math.min(1, Math.abs(own.speed) / topSpeed);
    g.engine.gain.gain.setTargetAtTime(running ? 0.05 + 0.08 * pace : 0, t, 0.15);
    const base = (36 + 34 * pace) * 1.003;
    for (let i = 0; i < g.engine.pitch.length; i++) g.engine.pitch[i]?.frequency.setTargetAtTime(base * (i + 1), t, 0.3);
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

  private build(ctx: AudioContext): Graph {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.2;
    limiter.connect(ctx.destination);
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : MASTER;
    master.connect(limiter);

    const voices = Array.from({ length: VOICES }, (): Voice => {
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      filter.connect(gain).connect(master);
      return { filter, gain, source: null };
    });

    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;

    const loop = (waves: readonly [OscillatorType, number][], type: BiquadFilterType, cutoff: number): Loop => {
      const filter = ctx.createBiquadFilter();
      filter.type = type;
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
      return { gain, pitch };
    };

    return {
      ctx,
      master,
      voices,
      noise,
      // Low, with a slow beat between two close notes. Nothing sharp, since it runs for as long as a beam does.
      hum: loop([['sawtooth', 58], ['sawtooth', 61], ['triangle', 116]], 'lowpass', 280),
      engine: loop([['sawtooth', 36], ['triangle', 72]], 'lowpass', 190),
    };
  }

  private stop(voice: Voice): void {
    voice.source?.stop();
    voice.source?.disconnect();
    voice.source = null;
    voice.gain.gain.cancelScheduledValues(0);
    voice.gain.gain.value = 0;
  }

  private play(s: Sound, delay = 0): void {
    const g = this.graph;
    if (!g || s.gain < 0.005) return;
    const start = g.ctx.currentTime + delay;
    const index = this.pool.take(g.ctx.currentTime, delay + s.seconds, s.priority);
    const voice = g.voices[index];
    if (!voice) return;
    this.stop(voice);

    let source: AudioScheduledSourceNode;
    if (s.wave === 'noise') {
      const buffer = g.ctx.createBufferSource();
      buffer.buffer = g.noise;
      buffer.loop = true;
      source = buffer;
    } else {
      const osc = g.ctx.createOscillator();
      osc.type = s.wave;
      osc.frequency.setValueAtTime(s.from, start);
      osc.frequency.exponentialRampToValueAtTime(s.to, start + s.seconds);
      source = osc;
    }
    voice.filter.type = s.filter;
    voice.filter.frequency.value = s.cutoff;
    voice.gain.gain.setValueAtTime(0, start);
    voice.gain.gain.linearRampToValueAtTime(s.gain, start + 0.005);
    voice.gain.gain.exponentialRampToValueAtTime(0.001, start + s.seconds);
    source.connect(voice.filter);
    source.start(start);
    source.stop(start + s.seconds);
    voice.source = source;
  }

  private tone(
    wave: OscillatorType, from: number, to: number, gain: number, seconds: number, priority: number, delay = 0,
  ): void {
    this.play({ wave, filter: 'lowpass', cutoff: 4000, from, to, gain, seconds, priority }, delay);
  }

  private hiss(filter: BiquadFilterType, cutoff: number, gain: number, seconds: number, priority: number): void {
    this.play({ wave: 'noise', filter, cutoff, from: 0, to: 0, gain, seconds, priority });
  }

  private react(e: Readonly<SimEvent>, state: SimView): void {
    const g = this.graph;
    const own = state.mechs[0];
    if (!g || !own) return;
    const now = g.ctx.currentTime;
    const mine = e.mech === 0;
    const at = own.pose.position;
    const near = distanceGain(Math.hypot(e.position.x - at.x, e.position.z - at.z));
    // The player's own feet are under the cockpit, whatever the distance to the sole.
    switch (e.kind) {
      case 'footfall': {
        const loud = footfallGain(e.value) * (mine ? 1 : near * 0.8);
        const pitch = footfallPitch(e.value);
        const long = footfallSeconds(e.value);
        this.tone('sine', pitch * 1.6, pitch * 0.6, loud, long, mine ? 1 : 0);
        this.hiss('lowpass', 260, loud * 0.5, long * 0.6, 0);
        break;
      }
      case 'fire':
        if (e.weapon === 'deckGun') {
          const loud = mine ? 1 : near;
          this.hiss('lowpass', 1100, 0.8 * loud, 0.55, 3);
          this.tone('sine', 110, 32, 0.9 * loud, 0.6, 3);
        } else if (e.weapon === 'arcCutter') this.tone('triangle', 210, 90, 0.3 * (mine ? 1 : near), 0.16, 2);
        break;
      case 'impact':
        if (this.throttle.allow('impact', now, 0.05)) {
          const loud = e.other === 0 ? Math.max(near, 0.3) : near;
          this.hiss('bandpass', 620, 0.9 * loud, 0.22, 2);
          this.tone('triangle', 160, 60, 0.4 * loud, 0.2, 1);
        }
        break;
      case 'platingBroken':
        if (this.throttle.allow(`plating${e.mech}`, now, 0.2)) {
          const loud = mine ? 0.5 : Math.max(0.25, near) * 0.5;
          this.tone('square', 520, 210, loud * 0.6, 0.25, 3);
          this.tone('square', 743, 305, loud * 0.4, 0.18, 2);
          this.hiss('highpass', 2500, loud * 0.5, 0.2, 2);
        }
        break;
      case 'partDestroyed':
      case 'mechDestroyed': {
        if (!this.throttle.allow(`lost${e.mech}`, now, 0.2)) break;
        const loud = mine ? 1 : Math.max(0.3, near);
        this.hiss('lowpass', 500, loud, 1.1, 4);
        this.tone('sawtooth', 130, 28, loud * 0.5, 0.9, 4);
        break;
      }
      case 'heatWarning':
        if (mine && this.throttle.allow('warning', now, 1)) {
          this.tone('triangle', 440, 440, 0.3, 0.16, 5);
          this.tone('triangle', 440, 440, 0.3, 0.16, 5, 0.24);
        }
        break;
      case 'shutdown':
        if (mine) this.tone('sawtooth', 420, 45, 0.3, 1.1, 5);
        break;
      case 'restart':
        if (mine) this.tone('sawtooth', 70, 440, 0.22, 0.8, 5);
        break;
      case 'overrideStart':
        if (mine) this.tone('square', 660, 990, 0.14, 0.35, 5);
        break;
      case 'flush':
        if (mine) this.hiss('highpass', 3000, 0.25, 1.4, 4);
        break;
      case 'dryFire':
        if (mine && this.throttle.allow('dry', now, 0.1)) this.tone('square', 2100, 1700, 0.16, 0.035, 4);
        break;
      case 'collision':
        if (mine && this.throttle.allow('thud', now, THUD_GAP)) {
          const loud = Math.min(1, 0.3 + e.value / 12);
          this.tone('sine', 90, 35, loud, 0.3, 3);
          this.hiss('lowpass', 380, loud * 0.6, 0.2, 2);
        }
        break;
      default:
        break;
    }
  }
}
