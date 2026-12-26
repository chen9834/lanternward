// Sound for LANTERNWARD: generated asset loops (valley ambience + lantern
// theme, tools/generate_assets.py) under synthesised wind, bells and gong.
// Local files only, no network.
import { mulberry32, WORLD_SEED } from './seed.js';
let ctx = null;
let windGain = null;

export function startAudio() {
  if (ctx) { ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  const len = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  const rand = mulberry32(WORLD_SEED + 777); // deterministic wind noise
  for (let i = 0; i < len; i++) {
    const white = rand() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3.2;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer; src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 420;
  windGain = ctx.createGain();
  windGain.gain.setValueAtTime(0.0001, ctx.currentTime);
  windGain.gain.exponentialRampToValueAtTime(0.05, ctx.currentTime + 2.5);
  src.connect(filter).connect(windGain).connect(ctx.destination);
  src.start();
  for (const [file, vol] of [['assets/audio/valley_ambience.mp3', 0.5],
    ['assets/audio/lantern_theme.mp3', 0.42]]) {
    fetch(file).then((res) => res.arrayBuffer())
      .then((buf) => ctx.decodeAudioData(buf))
      .then((decoded) => {
        const loop = ctx.createBufferSource();
        loop.buffer = decoded; loop.loop = true;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(vol, ctx.currentTime + 3.0); // fade in
        loop.connect(g).connect(ctx.destination);
        loop.start();
      }).catch(() => {});
  }
}

export function setWind(speed01) {
  if (!ctx || !windGain) return;
  windGain.gain.setTargetAtTime(0.04 + speed01 * 0.13, ctx.currentTime, 0.2);
}

function bell(freq, when, dur, gain) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine'; osc.frequency.value = freq;
  g.gain.setValueAtTime(gain, when);
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(when); osc.stop(when + dur);
}

export function lampBell(index) {
  if (!ctx) return;
  const scale = [523.25, 587.33, 659.25, 783.99, 880.0];
  bell(scale[index % scale.length] * 2, ctx.currentTime, 1.1, 0.12);
}

export function towerGong() {
  if (!ctx) return;
  const t = ctx.currentTime;
  bell(196, t, 3.2, 0.22);
  bell(294, t + 0.08, 2.6, 0.14);
  bell(784, t + 0.35, 1.8, 0.08);
  bell(1046.5, t + 0.6, 1.6, 0.07);
}
