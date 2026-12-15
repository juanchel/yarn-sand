import { preferences } from './util.js';

// One shared instrument, unlocked by a gesture on mobile. All pitches are in D major.
const notes = [293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.26, 739.99, 880, 987.77, 1174.66];
let ctx, bus, noise;
let lastClear = -Infinity, step = 0, nextNote = 0;
const last = new Map();

function unlock() {
  if (!preferences.sound) return;
  try {
    if (!ctx || ctx.state === 'closed') {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      resetSound();
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch { ctx = null; } // Silent fallback on devices without Web Audio.
}

// Fade out scheduled notes as well as active ones on navigation, mute and ad playback.
export function resetSound() {
  lastClear = -Infinity;
  step = 0;
  nextNote = 0;
  last.clear();
  if (!ctx || ctx.state === 'closed') return;
  const old = bus;
  if (old) {
    old.gain.setTargetAtTime(0, ctx.currentTime, .004);
    setTimeout(() => old.disconnect(), 40);
  }
  bus = ctx.createGain();
  bus.gain.value = .55;
  bus.connect(ctx.destination);
}

export function initSound() {
  for (const event of ['pointerdown', 'touchend', 'keydown']) {
    document.addEventListener(event, unlock, { capture: true, passive: true });
  }
  document.addEventListener('click', e => {
    if (e.target.closest('button') && !e.target.closest('.commercial') && !document.querySelector('.commercial[open]')) {
      unlock();
      sound('tap');
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetSound();
  });
}

function play(source, output, at, volume, duration, attack) {
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, at);
  env.gain.linearRampToValueAtTime(volume, at + attack);
  env.gain.exponentialRampToValueAtTime(.0001, at + duration);
  output.connect(env).connect(bus);
  source.start(at);
  source.stop(at + duration);
}

function tone(at, hz, volume, duration, end = hz) {
  const osc = ctx.createOscillator();
  osc.frequency.setValueAtTime(hz, at);
  osc.frequency.exponentialRampToValueAtTime(end, at + duration * .7);
  play(osc, osc, at, volume, duration, .006);
}

function rustle(at, hz, volume, duration) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = .85 + Math.random() * .3;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(hz, at);
  filter.frequency.exponentialRampToValueAtTime(hz * .42, at + duration);
  src.connect(filter);
  play(src, filter, at, volume, duration, duration * .19);
}

// Thread pulled taut through a needle: a thin rising zip of noise and a soft plucked string.
function thread(at) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = .9 + Math.random() * .2;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 6;
  filter.frequency.setValueAtTime(1800, at);
  filter.frequency.exponentialRampToValueAtTime(5200, at + .16);
  src.connect(filter);
  play(src, filter, at, .16, .2, .03);
  const pluck = ctx.createOscillator();
  pluck.type = 'triangle';
  const hz = notes[Math.floor(Math.random() * 3)] * 2;
  pluck.frequency.setValueAtTime(hz * 1.01, at);
  pluck.frequency.exponentialRampToValueAtTime(hz, at + .05);
  play(pluck, pluck, at + .015, .07, .26, .004);
}

// A light patter of grains: soft, airy and varied so a long pour does not tick.
function grain(at) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.playbackRate.value = .7 + Math.random() * .6;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = 3200 + Math.random() * 2400;
  src.connect(filter);
  play(src, filter, at, .028 + Math.random() * .012, .09 + Math.random() * .05, .025);
}

function bell(at, hz, volume, length = .62) {
  tone(at, hz, volume, length);
  tone(at, hz * 2.01, volume * .28, length * .55);
  tone(at, hz * 3, volume * .09, length * .32);
}

// Coalesce per-grain and per-stitch events. Keep simultaneous clears distinct.
const spacing = { grain: .06, stitch: .12, ice: .16, launch: .08, thread: .08, tap: .05 };
export function sound(kind) {
  if (!ctx || !preferences.sound || document.hidden || ctx.state === 'closed') return;
  const t = ctx.currentTime;
  if (t - last.get(kind) < spacing[kind]) return;
  last.set(kind, t);
  switch (kind) {
    case 'tap': tone(t, 620, .21, .115, 245); break;
    case 'launch':
      rustle(t, 1150, .2, .28);
      tone(t, 227, .11, .19, 550);
      break;
    case 'stitch':
      tone(t, notes[step % 5], .065, .13);
      break;
    case 'thread': thread(t); break;
    case 'grain': grain(t); break;
    case 'brush': rustle(t, 1850, .37, .43); break;
    case 'rock':
      tone(t, 185, .24, .14, 65);
      rustle(t, 950, .4, .22);
      rustle(t + .08, 1700, .23, .16);
      break;
    case 'ice':
      rustle(t, 4900, .21, .09);
      bell(t, 1480, .065, .23);
      bell(t + .045, 1976, .04, .19);
      break;
    case 'clear':
    case 'cascade': {
      step = t - lastClear < 4 ? Math.min(step + 1, notes.length - 1) : 0;
      lastClear = t;
      const at = Math.max(t, nextNote);
      nextNote = at + .085;
      bell(at, notes[step], .22);
      if (kind === 'cascade') bell(at + .055, notes[step] * 2, .065, .36);
      break;
    }
    case 'win':
      [0, 2, 3, 5, 7, 8].forEach((n, i) => bell(t + .12 * i, notes[n], .21, .95));
      tone(t + .6, notes[0], .17, 1.15);
      break;
    case 'lose':
      tone(t, 370, .18, .34, 294);
      tone(t + .18, 247, .18, .46, 196);
      break;
    case 'reveal':
      [3, 5, 7, 8, 10].forEach((n, i) => bell(t + i * .13, notes[n], .11, 1.25));
      break;
  }
}
