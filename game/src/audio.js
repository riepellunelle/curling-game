// Synthesised rink sounds with WebAudio: the rumble of a sliding stone,
// granite clacks, brush swishes and a soft chime when an end is scored.
// No audio files, so the game stays a handful of static files.

let ctx = null;
let noiseBuffer = null;
let slideGain = null;
let slideFilter = null;
let sweepGain = null;
let sweepFilter = null;
let muted = false;

function ensureContext() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  noiseBuffer = makeNoiseBuffer(ctx);
  const noise = noiseBuffer;
  const slide = loopNoise(ctx, noise);
  slideFilter = ctx.createBiquadFilter();
  slideFilter.type = 'lowpass';
  slideFilter.frequency.value = 420;
  slideGain = ctx.createGain();
  slideGain.gain.value = 0;
  slide.connect(slideFilter).connect(slideGain).connect(ctx.destination);
  const sweep = loopNoise(ctx, noise);
  sweepFilter = ctx.createBiquadFilter();
  sweepFilter.type = 'bandpass';
  sweepFilter.frequency.value = 2400;
  sweepFilter.Q.value = 0.8;
  sweepGain = ctx.createGain();
  sweepGain.gain.value = 0;
  sweep.connect(sweepFilter).connect(sweepGain).connect(ctx.destination);
  // Brush strokes scrub back and forth: wobble the swish band at stroke rate.
  const scrub = ctx.createOscillator();
  scrub.frequency.value = 6.5;
  const scrubDepth = ctx.createGain();
  scrubDepth.gain.value = 650;
  scrub.connect(scrubDepth).connect(sweepFilter.frequency);
  scrub.start();
  return ctx;
}

function makeNoiseBuffer(audio) {
  const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    last = last * 0.72 + white * 0.28; // brown-ish, like granite on pebbled ice
    data[i] = last * 2.4;
  }
  return buffer;
}

function loopNoise(audio, buffer) {
  const source = audio.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.start();
  return source;
}

export function unlockAudio() {
  const audio = ensureContext();
  if (audio && audio.state === 'suspended') audio.resume();
}

export function setMuted(value) {
  muted = value;
  if (muted) setSlideLevel(0, 0);
}

export function isMuted() {
  return muted;
}

// Called every frame with the fastest stone's speed and whether brushes work.
export function setSlideLevel(speed, sweeping) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const level = Math.min(0.16, speed / 2600);
  slideGain.gain.setTargetAtTime(level, t, 0.08);
  slideFilter.frequency.setTargetAtTime(300 + speed * 1.5, t, 0.1);
  sweepGain.gain.setTargetAtTime(sweeping ? 0.05 : 0, t, 0.05);
}

// Granite on granite, the real rink sound: a hard strike transient (a few
// milliseconds of bright noise as the running bands meet), the inharmonic
// ring of two dense stone bodies, and a low thump from their mass. Harder
// hits are louder, brighter and ring a little longer; no two hits detune
// quite the same, the way real stones never sound identical twice.
export function playClack(strength) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const force = Math.max(0.08, Math.min(1, strength / 300));
  const master = ctx.createGain();
  master.gain.value = 0.25 + force * 0.75;
  master.connect(ctx.destination);

  // Strike transient: short high-passed noise burst, the "tock" itself.
  const strike = ctx.createBufferSource();
  strike.buffer = noiseBuffer;
  strike.playbackRate.value = 1.6 + Math.random() * 0.5;
  const strikeFilter = ctx.createBiquadFilter();
  strikeFilter.type = 'highpass';
  strikeFilter.frequency.value = 2600 + force * 2200;
  const strikeGain = ctx.createGain();
  strikeGain.gain.setValueAtTime(0.9, t);
  strikeGain.gain.exponentialRampToValueAtTime(0.001, t + 0.028 + force * 0.02);
  strike.connect(strikeFilter).connect(strikeGain).connect(master);
  strike.start(t, Math.random() * 1.2);
  strike.stop(t + 0.07);

  // Stone ring: inharmonic partials of a granite body, each decaying at its
  // own rate, higher modes dying fastest.
  const base = 1180 * (0.94 + Math.random() * 0.12);
  const partials = [
    [1.0, 0.5, 0.34],
    [1.83, 0.34, 0.24],
    [2.71, 0.24, 0.16],
    [3.94, 0.15, 0.1],
    [5.43, 0.08, 0.055],
  ];
  for (const [ratio, level, decay] of partials) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = base * ratio;
    const gain = ctx.createGain();
    const ring = decay * (0.55 + force * 0.8);
    gain.gain.setValueAtTime(level * (0.35 + force * 0.65), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + ring);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + ring + 0.02);
  }

  // Mass thump: 20 kg of granite checking up, felt more than heard.
  const thump = ctx.createOscillator();
  thump.type = 'sine';
  thump.frequency.setValueAtTime(215 + force * 55, t);
  thump.frequency.exponentialRampToValueAtTime(96, t + 0.11);
  const thumpGain = ctx.createGain();
  thumpGain.gain.setValueAtTime(0.55 * force + 0.08, t);
  thumpGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
  thump.connect(thumpGain).connect(master);
  thump.start(t);
  thump.stop(t + 0.18);
}

// The stone set down and let go: a short granite-on-pebble scrape.
export function playRelease() {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const scrape = ctx.createBufferSource();
  scrape.buffer = noiseBuffer;
  scrape.playbackRate.value = 0.8;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(900, t);
  filter.frequency.exponentialRampToValueAtTime(420, t + 0.3);
  filter.Q.value = 0.7;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.16, t + 0.04);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
  scrape.connect(filter).connect(gain).connect(ctx.destination);
  scrape.start(t, Math.random());
  scrape.stop(t + 0.38);
}

export function playScoreChime(points) {
  if (!ctx || muted) return;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  for (let i = 0; i < Math.min(points + 1, notes.length); i++) {
    const t = ctx.currentTime + i * 0.13;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = notes[i];
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.14, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.75);
  }
}
