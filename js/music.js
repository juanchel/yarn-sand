import { preferences } from './util.js';

// Keep one player across screen changes, starting on the title screen.
const tracks = ['windowlight', 'pawprints', 'first-snow'];
const player = new Audio();
let index = 0;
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
  if (!player.src) player.src = `music/${tracks[index]}.mp3`;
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
  index = (index + 1) % tracks.length;
  player.src = `music/${tracks[index]}.mp3`;
  syncMusic();
};
document.addEventListener('visibilitychange', syncMusic);
