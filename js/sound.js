// Synthesized sound effects (host laptop only). Needs one user gesture to unlock.
let ctx = null, master = null;

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

const t0 = () => ctx.currentTime + 0.02;

function noiseBuffer(sec) {
  const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

function tone(type, freq, start, dur, vol, freqEnd) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, start);
  if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(vol, start + Math.min(0.08, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(master);
  o.start(start); o.stop(start + dur + 0.05);
}

export function gunshot() {
  if (!ctx) return;
  const s = t0();
  const n = ctx.createBufferSource(); n.buffer = noiseBuffer(1.2);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass';
  f.frequency.setValueAtTime(6000, s); f.frequency.exponentialRampToValueAtTime(300, s + 0.6);
  const g = ctx.createGain();
  g.gain.setValueAtTime(1.4, s); g.gain.exponentialRampToValueAtTime(0.001, s + 1.1);
  n.connect(f).connect(g).connect(master); n.start(s);
  tone('sine', 120, s, 0.4, 1.0, 40);
}

export function nightFalls() {
  if (!ctx) return;
  const s = t0();
  [55, 82.4, 110].forEach((f, i) => tone('sawtooth', f, s + i * 0.15, 3.2, 0.06, f * 0.94));
  const n = ctx.createBufferSource(); n.buffer = noiseBuffer(3);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1200, s); bp.frequency.exponentialRampToValueAtTime(200, s + 3);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, s);
  g.gain.exponentialRampToValueAtTime(0.12, s + 1); g.gain.exponentialRampToValueAtTime(0.0001, s + 3);
  n.connect(bp).connect(g).connect(master); n.start(s);
}

export function morning() {
  if (!ctx) return;
  const s = t0();
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone('triangle', f, s + i * 0.18, 1.4, 0.18));
}

export function sting() {
  if (!ctx) return;
  const s = t0();
  tone('sawtooth', 220, s, 1.2, 0.12, 110);
  tone('sawtooth', 233, s, 1.2, 0.1, 116);
}

export function tick() {
  if (!ctx) return;
  tone('square', 1400, t0(), 0.05, 0.05);
}

export function fanfare(good) {
  if (!ctx) return;
  const s = t0();
  const notes = good ? [392, 523.25, 659.25, 783.99] : [196, 185, 174.6, 130.8];
  notes.forEach((f, i) => tone(good ? 'triangle' : 'sawtooth', f, s + i * 0.25, 0.9, good ? 0.2 : 0.1));
}
