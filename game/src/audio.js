// Synthesized sound for LANTERNWARD: wind, lamp bells and the tower gong.
// No audio files, no network; everything is oscillators and filtered noise.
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
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3.2;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer; src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 420;
  windGain = ctx.createGain(); windGain.gain.value = 0.05;
  src.connect(filter).connect(windGain).connect(ctx.destination);
  src.start();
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
