// Sand Catch playtest page: bare UI over js/catch-core.js.
import { loadSource, imageToGrid, gridCanvas } from './convert.js';
import { rgb, textOn, EMPTY } from './util.js';
import * as C from './catch-core.js';

const LEVELS = [
  { title: '1. Tutorial', built: 'tutorial', seed: 3 },
  { title: '2. Avalanche', built: 'avalanche', seed: 2 },
  { title: '3. Trap', built: 'trap', seed: 1 },
  { title: '4. Dog', photo: 'dummy:dog' },
  { title: '5. Tree', photo: 'dummy:tree' },
  { title: '6. Cat', photo: 'dummy:cat' },
  { title: '7. Snowman', photo: 'dummy:snowman' },
  { title: '8. House', photo: 'dummy:house' },
  { title: '9. Tight (dog, 3 slots)', photo: 'dummy:dog', slots: 3, tweaks: 10 },
];
const SIZE = 32, COLORS = 5;

const $ = (id) => document.getElementById(id);
const cv = document.querySelector('canvas'), ctx = cv.getContext('2d');
ctx.imageSmoothingEnabled = false;
let lv, grid, names, deal, s, history, seed, frames = [], timer = 0, custom = null, version = 0;

LEVELS.forEach((l, i) => $('level').add(new Option(l.title, i)));
$('level').onchange = () => load(+$('level').value);
$('restart').onclick = () => { finish(); start(); };
$('deal').onclick = () => { finish(); seed++; makeDeal(); start(); };
$('undo').onclick = () => { finish(); if (history.length) { s = history.pop(); say(''); render(); } };
$('next').onclick = () => { const i = Math.min(LEVELS.length - 1, +$('level').value + 1); $('level').value = i; load(i); };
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
  finish();
  const id = ++version;
  lv = i === 'custom' ? { title: 'My photo', custom: true } : LEVELS[i];
  say('Building a deal…');
  if (lv.built) grid = C.BUILT[lv.built]();
  else {
    const src = lv.custom ? custom : await loadSource(lv.photo);
    if (id !== version) return;
    grid = imageToGrid(src, SIZE, COLORS);
  }
  names = C.colorNames(grid.palette);
  cv.width = cv.height = grid.size * 16; ctx.imageSmoothingEnabled = false;
  seed = lv.seed || 1;
  await new Promise((r) => setTimeout(r, 20)); // let the message paint
  if (id !== version) return;
  makeDeal();
  start();
}

function makeDeal() {
  const t = performance.now();
  deal = C.makeDeal(grid, { seed, slots: lv.slots || 4, tweaks: lv.tweaks || 6 });
  console.log(`deal seed ${seed}`, deal.stats, `${Math.round(performance.now() - t)} ms`, 'witness', deal.witness.join(''));
}

function start() {
  s = C.create(grid, deal, { slots: lv.slots || 4 });
  history = [];
  say(lv.built === 'tutorial'
    ? 'Tap a bucket below. Open buckets catch their colour from the bottom row of sand; the rest falls down.'
    : '');
  render();
}

function tap(col) {
  finish();
  if (C.status(s) !== 'play') return;
  const before = C.clone(s);
  const snaps = [];
  if (C.place(s, col) < 0) return;
  const r = { got: 0, filled: [] };
  while (!C.quiet(s)) {
    const t = C.tick(s);
    r.got += t.got; r.filled.push(...t.filled);
    snaps.push({ a: s.a.slice(), slots: s.slots.map((b) => b && { color: b.color, need: b.need }) });
  }
  history.push(before);
  // Replay at most ~40 frames.
  const step = Math.max(1, Math.ceil(snaps.length / 60));
  frames = snaps.filter((_, i) => i % step === 0);
  const st = C.status(s);
  if (st === 'won') say(`Solved in ${s.taps} taps!`, 'good');
  else if (st === 'lost') say(C.explain(s, names), 'bad');
  else if (st === 'stuck') say('Dev: free slots, no supply, sand left. This deal is broken.', 'bad');
  else if (r.filled.length >= 2) say(`Cascade! ${r.filled.length} buckets filled, ${r.got} grains.`, 'good');
  else if (r.got) say(`Caught ${r.got} grains${r.filled.length ? ', 1 bucket filled' : ''}.`);
  else say(`That bucket waits for ${names[s.slots.find((b) => b && b.seq === s.seq - 1)?.color ?? 0]} to reach the bottom.`);
  renderControls();
  animate();
}

function animate() {
  if (!frames.length) { render(); return; }
  const f = frames.shift();
  drawSand(f.a);
  drawSlots(f.slots);
  timer = setTimeout(animate, 28);
}

function finish() {
  clearTimeout(timer);
  if (frames.length) { frames = []; render(); }
}

// ---- Drawing -------------------------------------------------------------------------------

function drawSand(a) {
  const N = grid.size, k = cv.width / N;
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, cv.width, cv.height);
  for (let i = 0; i < a.length; i++) {
    if (a[i] === EMPTY) continue;
    ctx.fillStyle = rgb(grid.palette[a[i]]);
    ctx.fillRect((i % N) * k, Math.floor(i / N) * k, Math.ceil(k), Math.ceil(k));
  }
  const row = (N - 1) * N;
  $('floor').innerHTML = '';
  for (let x = 0; x < N; x++) {
    const el = document.createElement('i');
    const c = a[row + x];
    el.style.background = c === EMPTY ? 'transparent' : rgb(grid.palette[c]);
    $('floor').append(el);
  }
}

function bucket(tag, b, extra = '') {
  const el = document.createElement(tag);
  el.className = 'b ' + extra;
  if (b) {
    const col = grid.palette[b.color];
    el.style.background = rgb(col);
    el.style.color = textOn(col);
    el.textContent = b.need;
    el.title = names[b.color];
  }
  return el;
}

function drawSlots(slots) {
  const box = $('slots');
  box.style.gridTemplateColumns = `repeat(${slots.length},1fr)`;
  box.innerHTML = '';
  for (const b of slots) box.append(b ? bucket('div', b) : bucket('div', null, 'empty'));
}

function renderControls() {
  const box = $('supply');
  box.innerHTML = '';
  const free = s.slots.includes(null) && C.status(s) === 'play';
  s.supply.forEach((colm, i) => {
    const col = document.createElement('div');
    col.className = 'col';
    colm.slice(0, 3).forEach((b, j) => {
      const el = bucket(j ? 'div' : 'button', b);
      if (!j) { el.disabled = !free; el.onclick = () => tap(i); }
      col.append(el);
    });
    if (colm.length > 3) {
      const m = document.createElement('div');
      m.className = 'more';
      m.textContent = `+${colm.length - 3} more`;
      col.append(m);
    }
    if (!colm.length) col.append(bucket('div', null, 'empty'));
    box.append(col);
  });
  const left = C.remaining(s), total = grid.size * grid.size;
  $('stats').textContent = `${left} / ${total} grains left · ${s.taps} taps`;
  $('undo').disabled = !history.length;
  $('next').hidden = C.status(s) !== 'won';
}

function render() {
  renderControls();
  drawSlots(s.slots);
  if (C.status(s) === 'won') {
    ctx.drawImage(gridCanvas(grid), 0, 0, cv.width, cv.height);
    $('floor').innerHTML = '';
  } else drawSand(s.a);
}

function say(text, cls = '') {
  $('msg').textContent = text;
  $('msg').className = cls;
}

load(0);
