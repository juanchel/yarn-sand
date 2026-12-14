import { resetSound } from './sound.js';
import { syncMusic } from './music.js';

// Completed rescue ads advance in this order. Keep the text as a fallback for playback errors.
const spots = [
  { name: 'Bark & Barker', src: 'ads/legal.mp4', icon: '⚖️', color: '#193553', line: 'Injured in a slip and fall?', pitch: 'You may be entitled to financial compensation.', tag: 'Call 1-800-GOOD-BOY' },
  { name: 'Eau de Chien', src: 'ads/fragrance.mp4', icon: '✨', color: '#302448', line: 'Rain. Mystery. Wet dog.', pitch: 'A fragrance that stays with you.', tag: 'Eau de Parfum' },
  { name: 'BARK Home Security', src: 'ads/security.mp4', icon: '🐾', color: '#081c31', line: 'Someone is in your kitchen.', pitch: 'And your guard dog is hiding under the covers.', tag: 'When your watchdog needs a watchdog.' },
  { name: 'Fetchara', src: 'ads/fetchara.mp4', icon: '💊', color: '#17605b', line: 'Do you suffer from Bad Dog Syndrome?', pitch: 'Ask your doctor about Fetchara today.', tag: 'Side effects may include spontaneous disco.' },
  { name: 'Bear 2028', src: 'ads/bear-2028.mp4', icon: '🇺🇸', color: '#091e3b', line: 'Can we afford four more years of Pico?', pitch: 'Repeated leaks. Unprecedented waste.', tag: 'Bear 2028 • Restore law and order' },
  { name: 'Pico 2028', src: 'ads/pico-2028.mp4', icon: '🗳️', color: '#06366c', line: 'Too big for office?', pitch: 'Bear wants a bigger role in your home. He already takes up the entire couch.', tag: 'Pico 2028 • Think small.' },
  { name: 'Canis X7', src: 'ads/canis-x7.mp4', icon: '🚙', color: '#162331', line: 'The all-new Canis X7', pitch: 'Engineered to take you anywhere.', tag: 'Except the vet.' },
  { name: 'K9 RAGE', src: 'ads/k9-rage.mp4', icon: '⚡', color: '#811526', line: 'Unleash your inner wolf!', pitch: '“I can hear colors.” — Bear, actual customer', tag: 'Now in Beef Blast!' },
  { name: 'Hedgehogs. Not Even Once.', src: 'ads/hedgehogs.mp4', icon: '🦔', color: '#244452', line: 'Hedgehogs. Not even once.', pitch: '“I thought biting a hedgehog would make me look cool.” — Bear', tag: 'Hedgehog Awareness Foundation' },
  { name: 'Ancestry.dog', src: 'ads/ancestry.mp4', icon: '🧬', color: '#103d34', line: 'I always knew I had a little wolf in me.', pitch: 'Pico’s DNA results are in. Exactly 1% wolf.', tag: 'Discover who you really are.' },
  { name: 'BarkAway', src: 'ads/barkaway.mp4', icon: '🔔', color: '#082c72', line: 'Hey Bear, what’s that sound?', pitch: 'Reclaim your couch at the push of a button!', tag: 'Batteries included. Door not required.' },
  { name: 'OnlyPaws', src: 'ads/onlypaws.mp4', icon: '💕', color: '#971546', line: 'Pico, 4 • 85 lbs • 6′2″ on hind legs', pitch: '“That’s an older picture.”', tag: 'Now with photo verification.' },
  // Unused concepts stay out of the video rotation and gallery.
  { name: 'Teton Realty', icon: '🏔️', color: '#175145', line: 'Cabin for sale.', pitch: 'Two beds. Four paws. Absolutely no cats.', tag: 'Wyoming • Showings by sniff only' },
  { name: 'Elko After Dark', icon: '🎲', color: '#601634', line: 'Feeling lucky?', pitch: 'Double your treats at the only casino that accepts sticks.', tag: 'Elko, Nevada • No squirrels allowed' },
  { name: 'Flock & Co.', icon: '🎄', color: '#27526d', line: 'Dreaming of a white Christmas?', pitch: 'We’ll remove every ribbon while he sleeps.', tag: 'Free ornament disposal' },
  { name: 'The Ribbon Outlet', icon: '🎀', color: '#902231', line: 'Tree looking a little bare?', pitch: 'Buy one ribbon. Get forty-seven free.', tag: 'Paid for by your boyfriend' },
];
const videos = spots.filter(s => s.src);
export const ads = videos.length ? videos : spots;
const key = 'yarnsand.nextVideo';
let next = 0;
try { next = Number(localStorage.getItem(key)) % ads.length || 0; } catch {}

export function watchAd(reward, index = next) {
  resetSound();
  const spot = ads[index];
  const box = document.createElement('dialog');
  box.className = 'commercial';
  box.setAttribute('aria-label', 'Advertisement');
  box.innerHTML = `<header><span>Sponsored</span><output></output><button aria-label="Close ad">×</button></header>
    <progress max="1" value="0"></progress><section></section>
    <footer><button class="btn" hidden></button></footer>`;
  document.body.append(box);
  syncMusic();
  const screen = box.querySelector('section');
  const action = box.querySelector('footer button');
  const bar = box.querySelector('progress');
  const clock = box.querySelector('output');
  let timer, video, finished = false;
  function close() {
    clearInterval(timer);
    video?.pause();
    box.close();
    box.remove();
    syncMusic();
  }
  function finish() {
    if (finished || !box.open) return;
    finished = true;
    clearInterval(timer);
    bar.value = 1;
    clock.textContent = reward ? 'Bonus earned!' : 'End of ad';
    if (reward) {
      next = (index + 1) % ads.length;
      try { localStorage.setItem(key, next); } catch {}
    }
    action.hidden = false;
    action.textContent = reward ? 'Play with bonus' : 'Back to ads';
    action.onclick = () => { close(); reward?.(); };
    // Closing a completed ad also claims the earned reward.
    box.querySelector('header button').onclick = action.onclick;
  }
  function update(t, duration) {
    if (!Number.isFinite(duration) || !duration) return;
    bar.value = t / duration;
    clock.textContent = Math.ceil(duration - t) + 's';
  }
  function preview() {
    if (!box.open || timer || finished) return;
    video?.pause();
    screen.style.background = 'radial-gradient(circle at 50% 35%, #ffffff24, transparent 65%), ' + spot.color;
    screen.innerHTML = `<article><b>${spot.name}</b><div>${spot.icon}</div><h2>${spot.line}</h2>
      <p>${spot.pitch}</p><small>${spot.tag}</small></article>`;
    let ticks = 0;
    update(0, 6);
    timer = setInterval(() => {
      if (document.hidden) return;
      update(++ticks / 10, 6);
      if (ticks >= 60) finish();
    }, 100);
  }
  box.querySelector('header button').onclick = close;
  box.oncancel = e => { e.preventDefault(); box.querySelector('header button').click(); };
  box.showModal();
  if (!spot.src) return preview();
  video = document.createElement('video');
  video.playsInline = true;
  video.controls = true;
  video.ontimeupdate = () => { if (!finished) update(video.currentTime, video.duration); };
  video.onended = finish;
  video.onerror = preview;
  screen.append(video);
  video.src = spot.src;
  video.play().catch(() => { if (video.error) preview(); });
}

// A rescue keeps the game going from where it got stuck (revive: true); one with settings
// restarts the level with them instead.
export function bonus(kind) {
  switch (kind) {
    case 'spool': return { title: '+2 parking spots', detail: 'Two more spots to park spools. Keep going from here.', revive: true };
    case 'catch': return { title: 'Magnet pails', detail: 'The pails on the belt pull their color down through the sand until they are full.', revive: true };
    case 'sweep': return { title: 'Extra brushes', detail: 'Just enough brushes to finish from here, plus a spare.', revive: true };
    case 'frost': return { title: 'Extra moves', detail: 'Get 100 extra moves.', settings: { moves: 100 } };
  }
}
