import { preferences } from './util.js';

const themes = {
  title: ['windowlight'],
  map: ['pawprints'],
  finale: ['frosted-glass'],
  'A little Christmas': ['snow-boots', 'first-snow', 'pine-needles'],
  'How it all started': ['two-spoons', 'sunday-pancakes', 'lantern-walk'],
  'The museum of Bear & Pico': ['biscuit-tin', 'ribbon-dance', 'snow-boots'],
  'A few of your favorite things': ['cider-mill', 'two-spoons', 'sunday-pancakes', 'midnight-cocoa'],
  'The great road trip': ['postcard', 'pine-needles', 'cider-mill', 'willow-lake'],
  'Love, according to Hollywood': ['willow-lake', 'ribbon-dance', 'lantern-walk'],
  'Merry Christmas': ['first-snow', 'midnight-cocoa', 'pine-needles'],
};

const fade = 2;
const queues = new Map();
let context, master, active, pending, scene, lastTrack;
let revealing = false;

export function setMusicScene(screen, chapter) {
  if (screen === 'level' || screen === 'reveal') {
    scene = chapter ?? 'A little Christmas';
  } else {
    scene = screen === 'gallery' ? 'map' : screen;
  }
  revealing = screen === 'reveal';
  syncMusic();
}

function chooseTrack(key) {
  const pool = themes[key] ?? themes['A little Christmas'];
  let queue = queues.get(key);
  if (!queue?.length || (queue.length === 1 && queue[0] === lastTrack)) {
    queue = [...pool];
    queues.set(key, queue);
  }
  const choices = queue.filter(track => track !== lastTrack);
  return choices.length ? choices[Math.floor(Math.random() * choices.length)] : queue[0];
}

// Keep the old song audible while the next MP3 loads. A newer navigation
// can supersede both a network request and a decode already in progress.
async function transition(key) {
  const request = new AbortController();
  pending = { key, request };
  const track = chooseTrack(key);
  try {
    const response = await fetch(`music/${track}.mp3`, { signal: request.signal });
    if (!response.ok) throw new Error(response.statusText);
    const buffer = await context.decodeAudioData(await response.arrayBuffer());
    if (request.signal.aborted) return;

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = themes[key]?.length === 1;
    const gain = context.createGain();
    source.connect(gain).connect(master);
    const now = context.currentTime;
    if (active) {
      const previous = active;
      previous.source.onended = null;
      const volume = previous.gain.gain;
      const level = volume.value;
      volume.cancelScheduledValues(now);
      volume.setValueAtTime(level, now);
      volume.linearRampToValueAtTime(0, now + fade);
      previous.source.stop(now + fade);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(1, now + fade);
    }
    active = { key, source, gain };
    lastTrack = track;
    const queue = queues.get(key);
    queue.splice(queue.indexOf(track), 1);
    source.onended = () => {
      if (active?.source !== source) return;
      active = null;
      syncMusic();
    };
    source.start();
  } catch (error) {
    if (!request.signal.aborted) console.warn('Could not play', track, error);
  } finally {
    if (pending?.request === request) pending = null;
  }
}

function resume() {
  if (context && context.state !== 'running' && canPlay()) context.resume().catch(() => {});
}

function canPlay() {
  return scene && preferences.music && !document.hidden && !document.querySelector('.commercial');
}

export function syncMusic() {
  if (pending && pending.key !== scene) {
    pending.request.abort();
    pending = null;
  }
  if (!canPlay()) {
    context?.suspend().catch(() => {});
    return;
  }
  // A separate music clock pauses both sides of a fade without affecting sound effects.
  if (!context) {
    const AudioEngine = window.AudioContext || window.webkitAudioContext;
    if (!AudioEngine) return;
    try { context = new AudioEngine(); } catch { return; }
    master = context.createGain();
    master.connect(context.destination);
  }
  resume();
  master.gain.setTargetAtTime(revealing ? 0.38 : 1, context.currentTime, 0.16);
  if (!pending && active?.key !== scene) transition(scene);
}

for (const event of ['pointerup', 'touchend', 'keydown', 'click']) {
  document.addEventListener(event, resume, { capture: true, passive: true });
}
document.addEventListener('visibilitychange', syncMusic);
