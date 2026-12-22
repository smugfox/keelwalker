/**
 * Mixes the game's recorded sounds from raw recordings, and writes them to public/sounds as WAV.
 *
 *   node scripts/sounds/bake.mjs <folder with the recordings> [names...]
 *
 * The recordings aren't in the repository. docs/CREDITS.md says where each one comes from, and recipes.mjs
 * says how they are layered. It runs in Playwright's Chromium, which can decode and mix audio offline.
 */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { RATE, RECIPES } from './recipes.mjs';

const [, , raw, ...only] = process.argv;
if (!raw) throw new Error('Give the folder with the raw recordings');
const files = new Map(readdirSync(raw, { recursive: true }).map((f) => [path.basename(String(f)), path.join(raw, String(f))]));
const out = path.resolve('public/sounds');
mkdirSync(out, { recursive: true });

/** Runs in the page. Returns 16 bit samples and the level it had to turn down by. */
const mix = async ({ recipe, rate }) => {
  const random = (() => {
    let s = 7;
    return () => {
      s = (s * 1103515245 + 12345) % 2147483648;
      return s / 1073741824 - 1;
    };
  })();
  const total = recipe.seconds + (recipe.loop ?? 0);
  const ctx = new OfflineAudioContext(1, Math.ceil(total * rate), rate);
  const bus = ctx.createGain();
  const shape = ctx.createWaveShaper();
  const drive = recipe.drive ?? 1;
  shape.curve = Float32Array.from({ length: 4097 }, (_, i) => Math.tanh(((i / 2048 - 1) * drive)) / Math.tanh(drive));
  shape.oversample = '4x';
  const rumble = ctx.createBiquadFilter();
  rumble.type = 'highpass';
  rumble.frequency.value = 30;
  const top = ctx.createBiquadFilter();
  top.type = 'lowpass';
  top.frequency.value = recipe.top ?? 9000;
  bus.connect(shape).connect(rumble).connect(top).connect(ctx.destination);

  let room = null;
  if (recipe.room) {
    const { seconds, cutoff, gain } = recipe.room;
    const n = Math.ceil(seconds * rate);
    const buffer = ctx.createBuffer(1, n, rate);
    const d = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = random() * (1 - i / n) ** 3 * Math.min(1, i / (0.02 * rate));
    room = ctx.createConvolver();
    room.buffer = buffer;
    const dull = ctx.createBiquadFilter();
    dull.type = 'lowpass';
    dull.frequency.value = cutoff;
    const level = ctx.createGain();
    level.gain.value = gain;
    room.connect(dull).connect(level).connect(bus);
  }

  for (const l of recipe.layers) {
    const at = l.at ?? 0;
    const level = ctx.createGain();
    const seconds = l.seconds ?? 1;
    let chain;
    let long;
    if (l.sine) {
      const osc = ctx.createOscillator();
      long = seconds;
      osc.frequency.setValueAtTime(l.sine[0], at);
      osc.frequency.exponentialRampToValueAtTime(l.sine[1], at + long);
      osc.start(at);
      osc.stop(at + long);
      chain = osc;
    } else {
      const data = await ctx.decodeAudioData(await (await fetch(`/${encodeURIComponent(l.file)}`)).arrayBuffer());
      const mono = ctx.createBuffer(1, data.length, data.sampleRate);
      const x = mono.getChannelData(0);
      for (let c = 0; c < data.numberOfChannels; c++) {
        const d = data.getChannelData(c);
        for (let i = 0; i < d.length; i++) x[i] += d[i] / data.numberOfChannels;
      }
      const s0 = Math.floor((l.from ?? 0) * data.sampleRate);
      const s1 = Math.min(x.length, s0 + Math.floor(seconds * data.sampleRate));
      let peak = 0;
      for (let i = s0; i < s1; i++) peak = Math.max(peak, Math.abs(x[i]));
      // `hit` starts right at the blow: the first sample over a fifth of the peak, less a few milliseconds.
      let first = s0;
      if (l.hit) {
        while (first < s1 && Math.abs(x[first]) < peak * 0.2) first++;
        first = Math.max(s0, first - Math.floor(0.004 * data.sampleRate));
      }
      for (let i = 0; i < x.length; i++) x[i] /= peak || 1;
      const src = ctx.createBufferSource();
      src.buffer = mono;
      src.playbackRate.value = l.rate ?? 1;
      const span = (s1 - first) / data.sampleRate;
      long = span / (((l.rate ?? 1) + (l.rateTo ?? l.rate ?? 1)) / 2);
      if (l.rateTo) {
        src.playbackRate.setValueAtTime(l.rate ?? 1, at);
        src.playbackRate.linearRampToValueAtTime(l.rateTo, at + long);
      }
      src.start(at, first / data.sampleRate, span);
      chain = src;
    }
    for (const [type, key] of [['highpass', 'above'], ['lowpass', 'below']]) {
      if (!l[key]) continue;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = l[key];
      chain = chain.connect(f);
    }
    if (l.drive) {
      const s = ctx.createWaveShaper();
      s.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * l.drive));
      chain = chain.connect(s);
    }
    const fadeIn = l.fadeIn ?? 0.001;
    const g = level.gain;
    g.setValueAtTime(0, at);
    g.linearRampToValueAtTime(l.gain, at + fadeIn);
    if (l.decay) g.setTargetAtTime(0, at + fadeIn, l.decay);
    else {
      g.setValueAtTime(l.gain, Math.max(at + fadeIn, at + long - (l.fadeOut ?? 0.05)));
      g.linearRampToValueAtTime(0, at + long);
    }
    chain.connect(level).connect(bus);
    if (room && l.room !== false) level.connect(room);
  }

  const x = (await ctx.startRendering()).getChannelData(0);
  const n = Math.floor(recipe.seconds * rate);
  if (recipe.loop) {
    // The end runs on past the loop point, and is blended over the start with equal power.
    const m = Math.floor(recipe.loop * rate);
    for (let i = 0; i < m; i++) x[i] = x[i] * Math.sin((i / m) * (Math.PI / 2)) + (x[n + i] ?? 0) * Math.cos((i / m) * (Math.PI / 2));
  } else for (let i = 0; i < 0.08 * rate; i++) x[n - 1 - i] *= i / (0.08 * rate);
  let peak = 0;
  let power = 0;
  for (let i = 0; i < n; i++) {
    peak = Math.max(peak, Math.abs(x[i]));
    power += x[i] * x[i];
  }
  const level = recipe.level ?? 0.95;
  return { samples: Array.from(x.subarray(0, n), (v) => Math.round((v / peak) * level * 32767)), rms: (Math.sqrt(power / n) / peak) * level };
};

const wav = (samples, rate) => {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + samples.length * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => b.writeInt16LE(Math.max(-32768, Math.min(32767, s)), 44 + i * 2));
  return b;
};

const browser = await chromium.launch();
const page = await browser.newPage();
await page.route('http://sounds/**', (route) => {
  const name = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
  if (!name) return route.fulfill({ contentType: 'text/html', body: '' });
  const file = files.get(name);
  return file ? route.fulfill({ path: file, contentType: 'application/octet-stream' }) : route.fulfill({ status: 404 });
});
await page.goto('http://sounds/');
for (const [name, recipe] of Object.entries(RECIPES)) {
  if (only.length && !only.some((o) => name.startsWith(o))) continue;
  for (const l of recipe.layers) if (l.file && !files.has(l.file)) throw new Error(`${name} needs ${l.file}`);
  const rate = recipe.rate ?? RATE;
  const { samples, rms } = await page.evaluate(mix, { recipe, rate });
  writeFileSync(path.join(out, `${name}.wav`), wav(samples, rate));
  process.stdout.write(`${name}: ${(samples.length / rate).toFixed(2)} s, ${((samples.length * 2) / 1024).toFixed(0)} KB, average level ${rms.toFixed(3)}\n`);
}
await browser.close();
