// Color Sweep playtest page: bare UI over js/sweep-core.js.
import { loadSource, imageToGrid } from './convert.js';
import { rgb, textOn } from './util.js';
import { colorNames } from './catch-core.js';
import * as S from './sweep-core.js';

const LEVELS = [
  { title: 'Tree', photo: 'dummy:tree', colors: 4 },
  { title: 'House', photo: 'dummy:house', colors: 4 },
  { title: 'Snowman', photo: 'dummy:snowman', colors: 4 },
  { title: 'Dog', photo: 'dummy:dog', colors: 5 },
  { title: 'Cat', photo: 'dummy:cat', colors: 5 },
];
const ARROW = ['▼', '▲', '▶', '◀'];
const $ = (id) => document.getElementById(id);
const cv = document.querySelector('canvas'), ctx = cv.getContext('2d');
let lv, src, grid, names, deal, s, history, seed = 1, sel = -1, pick = -1, fade = null, custom = null, version = 0;

LEVELS.forEach((l, i) => $('level').add(new Option(l.title, i)));
$('level').onchange = () => load($('level').value);
$('size').onchange = () => load($('level').value);
$('restart').onclick = () => start();
$('deal').onclick = () => { seed++; build(); };
$('undo').onclick = () => { if (history.length) { s = history.pop(); sel = pick = -1; say(''); render(); } };
$('hint').onclick = hint;
document.querySelectorAll('.edge').forEach((b) => (b.onclick = () => edge(+b.dataset.d)));
$('file').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const url = URL.createObjectURL(f);
  try {
    custom = await loadSource(url);
    if (!$('level').querySelector('[value=custom]')) $('level').add(new Option('My photo', 'custom'));
    $('level').value = 'custom';
    e.target.value = '';
    load('custom');
  } catch { say('Could not open that photo.', 'bad'); }
  finally { URL.revokeObjectURL(url); }
};

async function load(i) {
  const id = ++version;
  lv = i === 'custom' ? { title: 'My photo', colors: 5, custom: true } : LEVELS[+i];
  src = lv.custom ? custom : await loadSource(lv.photo);
  if (id !== version) return;
  seed = 1;
  build();
}

function build() {
  grid = imageToGrid(src, +$('size').value, lv.colors);
  names = colorNames(grid.palette);
  const t = performance.now();
  deal = S.makeDeal(grid, { seed });
  console.log(`sweep deal seed ${seed}`, deal.stats, `${Math.round(performance.now() - t)} ms`, 'stock', deal.stock.join('/'));
  start();
}

function start() {
  s = S.create(grid, deal);
  history = [];
  sel = pick = -1;
  fade = null;
  say(`Pick a roller, then an edge. Each lane clears ${'matching'} pixels until another colour blocks it.`);
  render();
}

function roller(c) {
  if (S.status(s) !== 'play' || !s.stock[c]) return;
  sel = sel === c ? -1 : c;
  pick = -1;
  if (sel >= 0) say(`${cap(names[c])}: tap an edge to preview, tap it again to sweep.`);
  render();
}

function edge(d) {
  if (sel < 0) { say('Pick a roller first.'); return; }
  const n = S.sweepCells(s, sel, d).length;
  if (!n) return;
  if (pick !== d) { pick = d; say(`Sweeping ${names[sel]} from the ${S.DIRS[d]} clears ${n}. Tap again to sweep.`); render(); return; }
  const before = S.clone(s);
  const cells = S.apply(s, sel, d);
  history.push(before);
  fade = { cells, c: sel, t: performance.now() };
  const used = sel;
  sel = pick = -1;
  const st = S.status(s);
  if (st === 'won') say(`Picture cleared with ${s.moves} sweeps!`, 'good');
  else if (st === 'lost') say(S.explain(s, names) + ' Undo to try another way.', 'bad');
  else say(`Cleared ${cells.length}. ${s.stock[used] ? '' : `That was your last ${names[used]} roller.`}`);
  if (s.stock[used] && st === 'play') sel = used; // keep the roller picked if there are more
  render();
  requestAnimationFrame(tick);
}

function hint() {
  if (S.status(s) !== 'play') return;
  const t = performance.now();
  const r = S.solve(s, 20000);
  console.log('hint search', r.nodes, 'nodes', Math.round(performance.now() - t), 'ms');
  if (r.route) {
    const m = r.route[0];
    sel = m >> 2; pick = m & 3;
    say(`Try ${names[sel]} from the ${S.DIRS[pick]} (${r.route.length} sweeps left on this route).`);
  } else if (r.gaveUp) say('Could not find a route quickly. You may still be fine.', 'bad');
  else say('No way to finish from here. Undo.', 'bad');
  render();
}

const cap = (w) => w[0].toUpperCase() + w.slice(1);
function say(t, cls = '') { $('msg').textContent = t; $('msg').className = cls; }

// ---- Drawing -------------------------------------------------------------------------------

function tick() {
  render();
  if (fade && performance.now() - fade.t < 350) requestAnimationFrame(tick);
  else fade = null;
}

function render() {
  const N = grid.size, k = cv.width / N;
  const ghost = sel >= 0 && pick >= 0 ? new Set(S.sweepCells(s, sel, pick)) : null;
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, cv.width, cv.height);
  for (let i = 0; i < s.a.length; i++) {
    const v = s.a[i];
    if (v === S.EMPTY) continue;
    const x = (i % N) * k, y = Math.floor(i / N) * k;
    ctx.fillStyle = rgb(grid.palette[v]);
    ctx.fillRect(x, y, Math.ceil(k), Math.ceil(k));
    if (ghost && !ghost.has(i)) { ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(x, y, Math.ceil(k), Math.ceil(k)); }
  }
  if (ghost) {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.5, k * 0.12);
    for (const i of ghost) ctx.strokeRect((i % N) * k + ctx.lineWidth / 2, Math.floor(i / N) * k + ctx.lineWidth / 2, k - ctx.lineWidth, k - ctx.lineWidth);
  }
  if (fade) {
    const q = Math.min(1, (performance.now() - fade.t) / 350);
    ctx.fillStyle = rgb(grid.palette[fade.c], 1 - q);
    for (const i of fade.cells) {
      const sz = k * (1 - q * 0.6), x = (i % N) * k + (k - sz) / 2, y = Math.floor(i / N) * k + (k - sz) / 2;
      ctx.fillRect(x, y, sz, sz);
    }
  }
  // edges: how much each direction would clear with the picked roller
  for (let d = 0; d < 4; d++) {
    const b = $('e' + d), n = sel >= 0 ? S.sweepCells(s, sel, d).length : 0;
    b.textContent = sel < 0 ? ARROW[d] : n ? `${ARROW[d]} ${n}` : '·';
    b.disabled = sel >= 0 && !n;
    b.className = 'edge' + (sel >= 0 && n ? ' on' : '') + (pick === d ? ' pick' : '');
  }
  const left = S.counts(s);
  $('rollers').innerHTML = '';
  s.stock.forEach((n, c) => {
    const b = document.createElement('button');
    b.className = 'r' + (sel === c ? ' sel' : '');
    b.style.background = rgb(grid.palette[c]);
    b.style.color = textOn(grid.palette[c]);
    b.innerHTML = `×${n}<small>${left[c]} px</small>`;
    b.disabled = !n;
    b.onclick = () => roller(c);
    $('rollers').append(b);
  });
  $('stats').textContent = `${S.remaining(s)} pixels left · ${s.stock.reduce((a, b) => a + b, 0)} rollers · ${s.moves} sweeps`;
}

load(0);
