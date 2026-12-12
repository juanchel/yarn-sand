// Color Packing playtest page: bare UI over js/packing-core.js.
import { loadSource, imageToGrid } from './convert.js';
import { rgb, textOn } from './util.js';
import { colorNames } from './catch-core.js';
import * as K from './packing-core.js';

const LEVELS = [
  { title: 'Tree', photo: 'dummy:tree', colors: 4 },
  { title: 'House', photo: 'dummy:house', colors: 4 },
  { title: 'Snowman', photo: 'dummy:snowman', colors: 4 },
  { title: 'Dog', photo: 'dummy:dog', colors: 5 },
  { title: 'Cat', photo: 'dummy:cat', colors: 5 },
];
const $ = (id) => document.getElementById(id);
const cv = document.querySelector('canvas'), ctx = cv.getContext('2d');
let lv, src, grid, names, deal, s, history, seed = 1, sel = null, fade = null, custom = null, version = 0;

LEVELS.forEach((l, i) => $('level').add(new Option(l.title, i)));
$('level').onchange = () => load($('level').value);
$('size').onchange = () => build();
$('tray-size').onchange = () => build();
$('block').onchange = () => build();
$('restart').onclick = () => start();
$('deal').onclick = () => { seed++; build(); };
$('undo').onclick = () => { if (history.length) { s = history.pop(); sel = null; say(''); render(); } };
$('hint').onclick = hint;
cv.onclick = tap;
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
  if (!src) return;
  grid = imageToGrid(src, +$('size').value, lv.colors);
  names = colorNames(grid.palette);
  const t = performance.now();
  deal = K.makeDeal(grid, { seed, tray: +$('tray-size').value, block: +$('block').value });
  console.log(`packing deal seed ${seed}`, deal.stats, `${Math.round(performance.now() - t)} ms`);
  start();
}

function start() {
  s = K.create(grid, deal);
  history = [];
  sel = null;
  say('Tap a patch on the edge to preview it, tap again to pick it.');
  render();
}

// What picking this group would do, worked out on a copy.
function preview(g) {
  const t = K.clone(s);
  return K.take(t, g);
}

function tap(e) {
  if (K.status(s) !== 'play') return;
  const r = cv.getBoundingClientRect(), N = grid.size;
  const x = Math.floor(((e.clientX - r.left) / r.width) * N), y = Math.floor(((e.clientY - r.top) / r.height) * N);
  const i = y * N + x;
  const g = K.groups(s).find((g) => g.cells.includes(i));
  if (!g) return;
  if (!g.open) { sel = null; say('That patch is boxed in. Clear something next to it first.', 'bad'); render(); return; }
  if (!sel || !sel.cells.includes(i)) {
    sel = g;
    const p = preview(g);
    const boxed = p.n - p.toTray;
    say(`${cap(names[g.c])} ×${p.n}: ${boxed > 0 ? `${boxed} into boxes` : 'no box wants it'}${p.shipped.length ? `, ships ${p.shipped.length}` : ''}${p.toTray > 0 ? `, ${p.toTray} to the tray` : ''}. Tap again to pick.`,
      p.toTray > 0 && K.total(s) + p.toTray > s.limit ? 'bad' : '');
    render();
    return;
  }
  history.push(K.clone(s));
  const res = K.take(s, g);
  fade = { cells: g.cells, c: g.c, t: performance.now() };
  sel = null;
  const st = K.status(s);
  if (st === 'won') say(`Everything packed in ${s.picks} picks!`, 'good');
  else if (st === 'lost') say(`The tray overflowed (${K.total(s)} of ${s.limit}). Undo to try another way.`, 'bad');
  else say(res.shipped.length ? `Shipped ${res.shipped.length} box${res.shipped.length > 1 ? 'es' : ''}!` : res.toTray ? `${res.toTray} went to the tray.` : `Packed ${res.n}.`);
  render();
  requestAnimationFrame(tick);
}

function hint() {
  if (K.status(s) !== 'play') return;
  const r = K.solve(s, 20000);
  if (r.route) {
    sel = K.groups(s).find((g) => g.cells.includes(r.route[0]));
    say(`Try this ${names[sel.c]} patch (${r.route.length} picks left on this route).`);
  } else if (r.gaveUp) say('Could not find a route quickly. You may still be fine.', 'bad');
  else say('No way to finish from here. Undo.', 'bad');
  render();
}

const cap = (w) => w[0].toUpperCase() + w.slice(1);
function say(t, cls = '') { $('msg').textContent = t; $('msg').className = cls; }

function tick() {
  render();
  if (fade && performance.now() - fade.t < 300) requestAnimationFrame(tick);
  else fade = null;
}

function render() {
  const N = grid.size, k = cv.width / N;
  const gs = K.groups(s), open = new Set(), gid = new Int32Array(s.a.length).fill(-1);
  gs.forEach((g, j) => { for (const c of g.cells) { gid[c] = j; if (g.open) open.add(c); } });
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, cv.width, cv.height);
  for (let i = 0; i < s.a.length; i++) {
    const v = s.a[i];
    if (v === K.EMPTY) continue;
    const x = (i % N) * k, y = Math.floor(i / N) * k;
    ctx.fillStyle = rgb(grid.palette[v]);
    ctx.fillRect(x, y, Math.ceil(k), Math.ceil(k));
    if (!open.has(i)) { ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.fillRect(x, y, Math.ceil(k), Math.ceil(k)); }
  }
  // thin lines between different groups so patches read as pieces
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < s.a.length; i++) {
    const x = i % N, y = Math.floor(i / N);
    if (s.a[i] === K.EMPTY) continue;
    if (x < N - 1 && gid[i + 1] !== gid[i]) { ctx.moveTo((x + 1) * k, y * k); ctx.lineTo((x + 1) * k, (y + 1) * k); }
    if (y < N - 1 && gid[i + N] !== gid[i]) { ctx.moveTo(x * k, (y + 1) * k); ctx.lineTo((x + 1) * k, (y + 1) * k); }
  }
  ctx.stroke();
  if (sel) {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(2, k * 0.14);
    for (const i of sel.cells) ctx.strokeRect((i % N) * k + ctx.lineWidth / 2, Math.floor(i / N) * k + ctx.lineWidth / 2, k - ctx.lineWidth, k - ctx.lineWidth);
  }
  if (fade) {
    const q = Math.min(1, (performance.now() - fade.t) / 300);
    ctx.fillStyle = rgb(grid.palette[fade.c], 1 - q);
    for (const i of fade.cells) { const sz = k * (1 - q * 0.6); ctx.fillRect((i % N) * k + (k - sz) / 2, Math.floor(i / N) * k + (k - sz) / 2, sz, sz); }
  }
  const chip = (b, tag, extra = '') => {
    const el = document.createElement(tag);
    el.className = extra;
    el.style.background = rgb(grid.palette[b[0]]);
    el.style.color = textOn(grid.palette[b[0]]);
    return el;
  };
  $('open').innerHTML = '';
  for (let j = 0; j < K.OPEN; j++) {
    const b = s.q[j];
    if (!b) { const e = document.createElement('div'); e.className = 'box'; e.style.border = '2px dashed #5b6b77'; $('open').append(e); continue; }
    const e = chip(b, 'div', 'box');
    e.innerHTML = `<small>${names[b[0]]}</small>${b[1]}`;
    $('open').append(e);
  }
  $('queue').innerHTML = '';
  for (const b of s.q.slice(K.OPEN, K.OPEN + 10)) { const e = chip(b, 'i'); e.textContent = b[1]; $('queue').append(e); }
  if (s.q.length > K.OPEN + 10) { const e = document.createElement('i'); e.textContent = `+${s.q.length - K.OPEN - 10}`; e.style.background = '#2a333b'; $('queue').append(e); }
  $('tray').innerHTML = '';
  $('tray').style.width = Math.min(100, 12 + s.limit * 7) + '%';
  const held = [];
  s.tray.forEach((n, c) => { for (let j = 0; j < n; j++) held.push(c); });
  for (let j = 0; j < s.limit; j++) {
    const e = document.createElement('i');
    if (held[j] != null) e.style.background = rgb(grid.palette[held[j]]);
    $('tray').append(e);
  }
  $('tray-label').textContent = `Tray · ${K.total(s)} of ${s.limit}`;
  $('stats').textContent = `${K.remaining(s)} pixels left · ${s.q.length} boxes to go · ${s.picks} picks`;
}

window.__pack = () => ({ s, grid, deal }); // for debugging in the console
load(0);
