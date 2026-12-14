import { preferences } from './util.js';

// Keep one player across screen changes. Assign the first URL on a user gesture.
const tracks = ['windowlight', 'pawprints', 'first-snow'];
const player = new Audio();
let index = 0;

export function syncMusic() {
  if (!preferences.music || document.hidden || document.querySelector('.commercial')) {
    player.pause();
    return;
  }
  if (!player.src) player.src = `music/${tracks[index]}.mp3`;
  if (player.paused) {
    player.play().catch(error => {
      // Some mobile browsers require another tap after returning to the game.
      if (error.name === 'NotAllowedError') {
        document.addEventListener('click', syncMusic, { once: true });
      }
    });
  }
}

player.onended = () => {
  index = (index + 1) % tracks.length;
  player.src = `music/${tracks[index]}.mp3`;
  syncMusic();
};
document.addEventListener('visibilitychange', () => {
  if (player.src) syncMusic();
});
