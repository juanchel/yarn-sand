// Screens and level flow: title, level map, game, reveal, finale.

import { LEVELS as campaign, PROTOTYPES, GAME_TITLE, SUBTITLE, FINALE } from './levels.js';
import { loadSource, imageToGrid, pixelArtGrid, gridCanvas } from './convert.js';
import { SpoolGame, knitCanvas } from './spool.js';
import { FrostGame } from './frost.js';
import { SandGame } from './sand.js';
import { CatchGame } from './catch-game.js';
import { SweepGame } from './sweep-game.js';
import { Snow, drawCover, clamp } from './util.js';
import { ads, watchAd, bonus } from './ads.js';

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const prototypes = params.has('prototypes');
const LEVELS = prototypes ? PROTOTYPES : campaign;
const KEY = prototypes ? 'yarnsand.prototypes.v1' : 'yarnsand.campaign.v1';
const progress = (() => {
  try { return JSON.parse(localStorage.getItem(KEY)) || { done: {} }; } catch { return { done: {} }; }
})();
const save = () => localStorage.setItem(KEY, JSON.stringify(progress));
const isDone = (i) => !!progress.done[i];
// Add ?all to the URL to unlock every level while testing.
const unlockAll = prototypes || params.has('all');
const isOpen = (i) => unlockAll || i === 0 || isDone(i) || isDone(i - 1);

const cache = new Map();
function prepare(i) {
  if (!cache.has(i)) {
    const L = LEVELS[i];
    cache.set(i, prepareArtwork(L));
  }
  return cache.get(i);
}

async function prepareArtwork(level) {
  if (level.pixelArt) {
    const art = await loadSource(level.pixelArt);
    const src = level.photo ? await loadSource(level.photo) : art;
    const grid = pixelArtGrid(art);
    if (level.stones || level.ice || level.rocks || level.wet) grid.layout = level;
    return { src, grid };
  }
  const src = await loadSource(level.photo);
  return { src, grid: imageToGrid(src, level.size ?? 64, level.colors ?? 5) };
}

// Matching drawn arrows for the toolbar: the font's ↶ and ↻ glyphs sit at different heights.
const ARROW = (flip) => `<svg viewBox="0 0 24 24" width="22" height="22" style="display:block;margin:auto${flip ? ';transform:scaleX(-1)' : ''}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12a7 7 0 1 1-2.05-4.95"/><path d="M19 4v4.5h-4.5"/></svg>`;

function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c);
  return e;
}

let game = null;
let snow = null;
let anim = 0;
function clear() {
  game?.destroy(); game = null;
  snow?.destroy(); snow = null;
  cancelAnimationFrame(anim);
  app.innerHTML = '';
}

function showTitle() {
  clear();
  const scr = h('div', { class: 'screen title' },
    h('div', { class: 'title-inner' },
      h('div', { class: 'logo' }, '🧶'),
      h('h1', { text: GAME_TITLE }),
      h('p', { class: 'sub', text: SUBTITLE }),
      h('button', { class: 'btn big', text: 'Play', onclick: showMap })));
  app.append(scr);
  snow = new Snow(scr, 50);
}

let lastLevel = null;
function showMap() {
  clear();
  const list = h('div', { class: 'map' });
  // Levels and chapter titles stay hidden until reached; one mystery card hints at what's next.
  const reached = LEVELS.findIndex((_, i) => !isOpen(i));
  LEVELS.some((L, i) => {
    if (i === reached) {
      const lock = h('canvas', { class: 'thumb', width: 144, height: 144 });
      drawThumb(lock, i, false, false);
      list.append(h('div', { class: 'node locked' }, lock,
        h('div', { class: 'node-text' },
          h('div', { class: 'node-title', text: `${i + 1}. ???` }),
          h('div', { class: 'node-sub', text: 'Finish the level above to unlock' }))));
      return true;
    }
    if (L.chapter) list.append(h('h2', { class: 'chapter', text: L.chapter }));
    const done = isDone(i), open = isOpen(i), last = i === LEVELS.length - 1;
    const thumb = h('canvas', { class: 'thumb', width: 144, height: 144 });
    const kind = L.game === 'spool' ? 'Yarn' : L.game === 'frost' ? 'Frost Pop' : L.game === 'catch' ? 'Sand' : L.game === 'sweep' ? 'Sweep' : 'Sand (old)';
    const status = done ? 'Done' : open ? 'Play' : 'Locked';
    list.append(h('button', {
      class: `node${done ? ' done' : ''}${open ? '' : ' locked'}`,
      onclick: () => open && startLevel(i),
    },
    thumb,
    h('div', { class: 'node-text' },
      h('div', { class: 'node-title', text: `${i + 1}. ${L.title || 'Level ' + (i + 1)}` }),
      h('div', { class: 'node-sub', text: `${kind}${last ? ' · Finale' : ''} · ${status}` }))));
    drawThumb(thumb, i, done, open);
    return false;
  });
  app.append(h('div', { class: 'screen' },
    h('header', { class: 'bar' },
      h('button', { class: 'icon', text: '←', 'aria-label': 'Back', onclick: showTitle }),
      h('div', { class: 'bar-title', text: GAME_TITLE })),
    h('div', { class: 'scroll' }, list,
      (unlockAll || isDone(LEVELS.length - 1)) ? h('button', { class: 'btn gallery-btn', text: '▶ Ad gallery', onclick: showGallery }) : null,
      h('button', {
        class: 'link', text: 'Reset progress',
        onclick: () => { if (confirm('Reset all progress?')) { progress.done = {}; progress.lessons = {}; lastLevel = null; save(); showMap(); } },
      }))));
  const focus = lastLevel ?? (unlockAll ? 0 : LEVELS.findIndex((_, i) => !isDone(i)));
  if (focus > 1) list.querySelectorAll('.node')[focus].scrollIntoView({ block: 'center' });
}

async function drawThumb(cv, i, done, open) {
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#2b221e';
  ctx.fillRect(0, 0, 144, 144);
  if (!open) {
    ctx.font = '56px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🔒', 72, 76);
    return;
  }
  const { src, grid } = await prepare(i);
  if (done) {
    ctx.imageSmoothingEnabled = !!LEVELS[i].photo;
    drawCover(ctx, src, 0, 0, 144, 144);
    return;
  }
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = 0.35;
  ctx.imageSmoothingEnabled = LEVELS[i].game === 'spool';
  ctx.drawImage(LEVELS[i].game === 'spool' ? knitCanvas(grid, 144) : gridCanvas(grid), 0, 0, 144, 144);
  ctx.globalAlpha = 1;
  ctx.font = '700 64px Fredoka, system-ui'; ctx.fillStyle = '#fff3e0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('?', 72, 78);
}

async function startLevel(i) {
  lastLevel = i;
  clear();
  const L = LEVELS[i];
  const stage = h('div', { class: 'stage' });
  const moves = h('span', { class: 'moves' });
  let run = () => {};
  const scr = h('div', { class: 'screen' },
    h('header', { class: 'bar' },
      h('button', { class: 'icon', text: '←', 'aria-label': 'Level map', onclick: showMap }),
      h('div', { class: 'bar-title' }, h('div', { text: `${i + 1}. ${L.title || 'Level ' + (i + 1)}` }), moves),
      L.game === 'sand' ? h('button', { class: 'icon', text: '💡', 'aria-label': 'Hint', onclick: () => game?.hint() }) : null,
      L.game === 'sand' || L.game === 'catch' || L.game === 'sweep' ? h('button', { class: 'icon', html: ARROW(true), 'aria-label': 'Undo', onclick: () => { stage.querySelector('.overlay')?.remove(); game?.undo(); } }) : null,
      h('button', { class: 'icon', html: ARROW(false), 'aria-label': 'Restart', onclick: () => run() })),
    stage);
  app.append(scr);
  const { grid } = await prepare(i);
  if (!stage.isConnected) return;
  const seed = L.seed ?? (i + 1) * 7919;
  const offer = bonus(L.game, grid);
  let boosted = false;
  run = () => {
    game?.destroy();
    stage.querySelector('.overlay')?.remove();
    moves.textContent = '';
    const Game = { spool: SpoolGame, frost: FrostGame, catch: CatchGame, sweep: SweepGame }[L.game] || SandGame;
    let label = boosted ? '★ ' + offer.title : '';
    moves.textContent = label;
    const settings = boosted && !offer.revive ? offer.settings : L.difficulty || {};
    const attempt = new Game(stage, grid, settings, {
      onWin: () => { if (game === attempt) { progress.done[i] = true; save(); showReveal(i); } },
      onLose: (why) => {
        if (game !== attempt) return;
        // a rescue carries on from here; any other bonus restarts the level with it
        const can = offer && (offer.revive ? attempt.canRevive?.() : !boosted);
        showLose(stage, run, L.game, why, can ? offer : null, () => {
          if (!offer.revive) { boosted = true; run(); return; }
          if (game !== attempt) return;
          stage.querySelector('.overlay')?.remove();
          if (!attempt.revive()) { attempt.cb.onLose(why); return; }
          label = '★ ' + offer.title;
          moves.textContent = label;
        });
      },
      onMoves: (m) => (moves.textContent = [label, `${m} move${m === 1 ? '' : 's'}`].filter(Boolean).join(' · ')),
    }, seed);
    game = attempt;
    window.__game = game; // handy for debugging in the console
  };
  run();
  if (L.lesson && !progress.lessons?.[i] && !isDone(i)) {
    const [title, description] = L.lesson;
    const close = h('button', { class: 'btn', text: 'Got it', onclick: () => {
      progress.lessons ??= {};
      progress.lessons[i] = true;
      save();
      lesson.remove();
    } });
    const lesson = h('div', { class: L.game === 'spool' ? 'lesson above' : 'lesson' },
      h('div', { class: 'card' }, h('h2', { text: title }), h('p', { text: description }), close));
    stage.append(lesson);
    close.focus({ preventScroll: true });
  }
}

function showLose(stage, retry, kind, why, offer, activate) {
  const undo = kind === 'catch' || kind === 'sweep';
  const ov = h('div', { class: 'overlay' },
    h('div', { class: 'card' },
      h('h2', { text: undo ? 'Stuck!' : kind === 'frost' ? 'Out of moves!' : 'Out of room!' }),
      h('p', { text: why || (kind === 'frost' ? 'Clear all the blue ice to win.' : 'A spool came back with nowhere to wait.') }),
      offer ? h('div', { class: 'offer' }, h('strong', { text: offer.title }), offer.detail) : null,
      // the ways on, side by side as equal choices
      h('div', { class: 'choices' },
        offer ? h('button', { class: 'btn', text: offer.revive ? '▶ Watch ad & keep going' : '▶ Watch ad & restart', onclick: () => watchAd(activate) }) : null,
        undo ? h('button', { class: 'btn', text: 'Undo', onclick: () => { ov.remove(); game?.undo(); } }) : null,
        h('button', { class: 'btn', text: 'Restart', onclick: retry }))));
  stage.append(ov);
}

function showGallery() {
  clear();
  app.append(h('div', { class: 'screen' },
    h('header', { class: 'bar' },
      h('button', { class: 'icon', text: '←', 'aria-label': 'Level map', onclick: showMap }),
      h('div', { class: 'bar-title', text: 'Ad gallery' })),
    h('div', { class: 'scroll' }, h('div', { class: 'map' },
      ads.map((ad, i) => h('button', { class: 'node', text: '▶  ' + ad.name, onclick: () => watchAd(null, i) }))))));
}

async function showReveal(i) {
  clear();
  const L = LEVELS[i];
  const last = i === LEVELS.length - 1;
  const { src, grid } = await prepare(i);
  const size = Math.min(window.innerWidth - 48, 360, window.innerHeight * 0.5);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cv = h('canvas', { class: 'reveal-cv' });
  cv.width = cv.height = Math.round(size * dpr);
  cv.style.width = cv.style.height = size + 'px';
  const card = h('div', { class: 'reveal-card hidden' },
    L.note ? h('p', { class: 'note', text: L.note }) : null,
    h('button', {
      class: 'btn big',
      text: last ? 'One more thing…' : 'Next',
      onclick: () => (last ? showFinale() : startLevel(i + 1)),
    }),
    h('button', { class: 'link', text: 'Level map', onclick: showMap }));
  const scr = h('div', { class: 'screen reveal' },
    h('div', { class: 'reveal-inner' },
      h('h2', { text: L.title || 'Level complete!' }), cv, card));
  app.append(scr);

  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);
  const knit = L.game === 'spool';
  const pix = knit ? knitCanvas(grid, Math.round(size * dpr)) : gridCanvas(grid);
  const t0 = performance.now();
  const frame = (t) => {
    const k = clamp((t - t0 - 700) / 1800, 0, 1);
    const e = k * k * (3 - 2 * k);
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = knit;
    ctx.globalAlpha = 1;
    ctx.drawImage(pix, 0, 0, size, size);
    ctx.imageSmoothingEnabled = !!L.photo;
    ctx.globalAlpha = e;
    drawCover(ctx, src, 0, 0, size, size);
    ctx.globalAlpha = 1;
    if (k < 1) anim = requestAnimationFrame(frame);
    else card.classList.remove('hidden');
  };
  anim = requestAnimationFrame(frame);
}

function showFinale() {
  clear();
  const scr = h('div', { class: 'screen finale' },
    h('div', { class: 'finale-inner' },
      h('h1', { text: FINALE.title }),
      h('p', { class: 'note', text: FINALE.message }),
      h('button', { class: 'btn', text: 'Back to the map', onclick: showMap })));
  app.append(scr);
  snow = new Snow(scr, 110);
}

if (prototypes) showMap();
else showTitle();
