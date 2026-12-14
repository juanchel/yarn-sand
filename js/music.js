import { preferences } from './util.js';

// A chapter steers the next choice without interrupting the current song.
const themes = {
  menu: ['windowlight', 'pawprints', 'midnight-cocoa', 'first-snow'],
  'A little Christmas': ['snow-boots', 'first-snow', 'pawprints', 'pine-needles'],
  'How it all started': ['two-spoons', 'sunday-pancakes', 'lantern-walk'],
  'The museum of Bear & Pico': ['biscuit-tin', 'ribbon-dance', 'pawprints', 'snow-boots'],
  'A few of your favorite things': ['cider-mill', 'two-spoons', 'sunday-pancakes', 'midnight-cocoa'],
  'The great road trip': ['postcard', 'pine-needles', 'cider-mill', 'willow-lake'],
  'Love, according to Hollywood': ['willow-lake', 'ribbon-dance', 'lantern-walk'],
  'Merry Christmas': ['frosted-glass', 'windowlight', 'first-snow', 'midnight-cocoa'],
};
const tracks = [...new Set(Object.values(themes).flat())];
let theme = themes.menu;
let current = 'windowlight';
const remaining = new Set(tracks);
remaining.delete(current);

export function setMusicChapter(chapter) {
  theme = themes[chapter] ?? themes.menu;
}

function nextTrack() {
  if (!remaining.size) tracks.forEach(track => remaining.add(track));
  const preferred = theme.filter(track => remaining.has(track) && track !== current);
  const choices = preferred.length ? preferred : [...remaining].filter(track => track !== current);
  const next = choices[Math.floor(Math.random() * choices.length)];
  remaining.delete(next);
  return next;
}

const player = new Audio();
const gestures = ['pointerup', 'touchend', 'keydown', 'click'];

function retryPlayback() {
  for (const event of gestures) document.removeEventListener(event, retryPlayback, true);
  syncMusic();
}

export function syncMusic() {
  if (!preferences.music || document.hidden || document.querySelector('.commercial')) {
    player.pause();
    return;
  }
  if (!player.src) player.src = `music/${current}.mp3`;
  if (player.paused) {
    player.play().catch(error => {
      // A fresh browser session may require a tap anywhere on the title screen.
      if (error.name === 'NotAllowedError') {
        for (const event of gestures) document.addEventListener(event, retryPlayback, true);
      }
    });
  }
}

player.onended = () => {
  current = nextTrack();
  player.src = `music/${current}.mp3`;
  syncMusic();
};
document.addEventListener('visibilitychange', syncMusic);
