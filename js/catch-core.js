// Sand Catch rules. Pure and deterministic: importable from Node, no DOM.
//
// The picture is a square of coloured grains. Under it runs a conveyor belt with a few
// cradles, evenly spaced, going left to right; a cradle leaving the right end comes back in
// at the left. The player moves pails from the front of supply columns into empty cradles.
// A pail catches grains of its colour from the bottom row, but only from the few columns just
// above it. Removing grains lets the rest fall, which can bring new colours down to other
// waiting pails: a cascade.
//
// Rocks (ROCK) sit in the picture, support sand until a pail matching their gem fills.
//
// Time runs in ticks. Each tick: every pail catches at most one grain per column in reach,
// then the sand takes one gravity step, then the belt moves on.

import { EMPTY, mulberry32 } from './util.js';
import { makeWorld, gravity, ROCK, WET } from './sand-core.js';

export { EMPTY, ROCK, WET };

// ---- State -----------------------------------------------------------------------------

/**
 * grid: { size, cells (Uint8Array of colour indices), palette }
 * deal: { columns: [[{id, color, need}], ...] }
 * A sand byte is EMPTY or colour (low 4 bits) + 16 * tone (0-3, only for looks; it travels
 * with the grain). With tones off every byte is a plain colour index.
 * lap: ticks for a cradle to go once round; reach: columns either side a pail catches from;
 * rate: most grains one pail catches per tick, from columns in reach picked at random.
 * The random picks come from a seed kept in the state, so the same taps replay the same way.
 */
export function create(grid, deal, { slots = 4, spread = 1, tones = 0, lap = 180, reach = 2, rate = 1, delay = 0 } = {}) {
  const N = grid.size, colors = grid.palette.length;
  const total = new Array(colors).fill(0);
  for (const c of grid.cells) if (c !== EMPTY && c !== ROCK) total[c & 15]++;
  const a = Uint8Array.from(grid.cells);
  if (tones) {
    const rng = mulberry32(tones);
    for (let i = 0; i < a.length; i++) if (a[i] !== EMPTY && a[i] !== ROCK) a[i] |= Math.floor(rng() * 4) << 4;
  }
  return {
    N, w: { ...makeWorld(N, 1, 1, spread), wet: grid.cells.some((c) => c !== EMPTY && c !== ROCK && c & WET) }, a, it: 0, t: 0, lap, reach, rate, delay, moving: false, r: 0x5eed,
    ledges: grid.ledges ?? [], // immutable descriptors, active while their first cell is ROCK
    slots: new Array(slots).fill(null),
    supply: deal ? deal.columns.map((col) => col.map((b) => ({ ...b }))) : [],
    seq: 0, taps: 0, total, delivered: new Array(colors).fill(0),
  };
}

export function clone(s) {
  return {
    ...s, a: s.a.slice(),
    slots: s.slots.map((b) => (b ? { ...b } : null)),
    supply: s.supply.map((col) => col.slice()),
    delivered: s.delivered.slice(),
  };
}

export const remaining = (s) => { let n = 0; for (const c of s.a) if (c !== EMPTY && c !== ROCK) n++; return n; };

export function floorColors(s) {
  const out = new Set(), row = (s.N - 1) * s.N;
  for (let x = 0; x < s.N; x++) if (s.a[row + x] !== EMPTY && s.a[row + x] !== ROCK) out.add(s.a[row + x] & 15);
  return [...out];
}

/** Where cradle k is, in columns (0..N), at tick t plus a fraction (for smooth drawing). */
export function slotPos(s, k, frac = 0) {
  const u = (s.t + frac + (k * s.lap) / s.slots.length) % s.lap;
  return (u / s.lap) * s.N;
}

/** The empty cradle that will reach the left end soonest (the loading point), or -1. */
export function freeSlot(s) {
  let best = -1, bp = Infinity;
  s.slots.forEach((b, k) => {
    if (b) return;
    const p = s.N - slotPos(s, k); // distance still to travel before wrapping round
    if (p < bp) { bp = p; best = k; }
  });
  return best;
}

// ---- Simulation ------------------------------------------------------------------------

// Seeded random number kept in the state (mulberry32), so clones and replays agree.
function rand(s) {
  s.r = (s.r + 0x6d2b79f5) | 0;
  let t = Math.imul(s.r ^ (s.r >>> 15), 1 | s.r);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * One tick. onTx({ x, color, id, k, full }) is called for every grain caught.
 * Returns { got, moved, filled: [pail], broken?: [ledge] }.
 */
export function tick(s, onTx) {
  const { N, reach } = s, row = (N - 1) * N, filled = [];
  const rate = s.rate ?? 1;
  let got = 0;
  for (let k = 0; k < s.slots.length; k++) {
    const b = s.slots[k];
    if (!b) continue;
    // a pail just set down waits a moment before it starts catching
    if (b.wait > 0) { b.wait--; continue; }
    const cc = Math.floor(slotPos(s, k));
    // matching grains on the bottom row within reach; take up to `rate` of them at random
    const xs = [];
    for (let x = Math.max(0, cc - reach); x <= Math.min(N - 1, cc + reach); x++) {
      const v = s.a[row + x];
      if (v !== EMPTY && v !== ROCK && (v & 15) === b.color) xs.push(x);
    }
    for (let n = 0; n < rate && xs.length; n++) {
      const x = xs.splice(Math.floor(rand(s) * xs.length), 1)[0];
      s.a[row + x] = EMPTY; b.need--; s.delivered[b.color]++; got++;
      const full = b.need === 0;
      if (onTx) onTx({ x, color: b.color, id: b.id, k, full });
      if (full) { filled.push(b); s.slots[k] = null; break; }
    }
  }
  let broken;
  if (filled.length) {
    for (const ledge of s.ledges) {
      const start = ledge.y * N + ledge.x;
      if (s.a[start] !== ROCK || !filled.some(b => b.color === ledge.color)) continue;
      s.a.fill(EMPTY, start, start + ledge.length);
      (broken ??= []).push(ledge);
    }
  }
  const pulled = s.magnet ? pull(s) : 0;
  const moved = gravity(s.w, s.a, s.it++) || pulled > 0;
  s.t = (s.t + 1) % s.lap;
  s.moving = moved || got > 0;
  return { got, moved, filled, broken };
}

// ---- Magnet pails (the rescue) ---------------------------------------------------------
// s.magnet lists the ids of magnet pails. A magnet pail on the belt pulls grains of its colour
// down through the sand in the columns it reaches: each tick, in each such column, the lowest grain of its colour that
// rests on a grain of another colour swaps places with it. Grains are never added or lost.
// The beam passes through rock ledges. Wet clumps still block it.

const dry = (v) => v !== EMPTY && v !== ROCK && !(v & WET);
function pullTarget({ a, N }, i, color) {
  if (!dry(a[i]) || (a[i] & 15) !== color) return -1;
  let j = i + N;
  while (a[j] === ROCK) j += N;
  if (j >= a.length) return -1;
  // Gravity handles adjacent gaps, but cannot cross a ledge.
  if (a[j] === EMPTY) return j > i + N ? j : -1;
  return dry(a[j]) && (a[j] & 15) !== color ? j : -1;
}

function pull(s) {
  const { N, reach } = s;
  let n = 0;
  const done = new Set();
  for (let k = 0; k < s.slots.length; k++) {
    const b = s.slots[k];
    if (!b || b.wait > 0 || !s.magnet?.includes(b.id)) continue;
    const cc = Math.floor(slotPos(s, k));
    for (let x = Math.max(0, cc - reach); x <= Math.min(N - 1, cc + reach); x++) {
      if (done.has(x)) continue;
      for (let y = N - 2; y >= 0; y--) {
        const i = y * N + x;
        const j = pullTarget(s, i, b.color);
        if (j < 0) continue;
        const t = s.a[i]; s.a[i] = s.a[j]; s.a[j] = t;
        done.add(x); n++;
        break;
      }
    }
  }
  return n;
}

/** True if some grain of colour c could still be pulled down somewhere in the picture. */
export function canPull(s, c) {
  for (let i = 0; i < (s.N - 1) * s.N; i++) if (pullTarget(s, i, c) >= 0) return true;
  return false;
}

/** Nothing is falling and no pail on the belt will ever find its colour without a new tap. */
export function quiet(s) {
  if (s.moving) return false;
  const floor = floorColors(s);
  return !s.slots.some((b) => b && (floor.includes(b.color) || (s.magnet?.includes(b.id) && canPull(s, b.color))));
}

/** Tick until quiet. Returns { got, filled, ticks }. */
export function settle(s, onTx) {
  const filled = [];
  let got = 0, ticks = 0;
  while (!quiet(s) && ticks < 200000) {
    const r = tick(s, onTx);
    got += r.got; filled.push(...r.filled); ticks++;
  }
  return { got, filled, ticks };
}

export function legalMoves(s) {
  if (!s.slots.includes(null)) return [];
  const out = [];
  s.supply.forEach((col, i) => { if (col.length) out.push(i); });
  return out;
}

/** Put the front pail of supply column `col` into the next free cradle. Returns the cradle or -1. */
export function place(s, col) {
  const k = freeSlot(s);
  if (k < 0 || !s.supply[col] || !s.supply[col].length) return -1;
  const b = s.supply[col].shift();
  s.slots[k] = { ...b, cap: b.need, seq: s.seq++, wait: s.delay || 0 };
  s.taps++;
  return k;
}

/** place, then run until quiet (for tools and deal checks). */
export function play(s, col, onTx) {
  if (place(s, col) < 0) return null;
  return settle(s, onTx);
}

/** 'won' | 'lost' (all cradles full, nothing can ever drain) | 'stuck' (should never happen) | 'play' */
export function status(s) {
  if (!remaining(s)) return 'won';
  if (!quiet(s) || legalMoves(s).length) return 'play';
  return s.slots.includes(null) ? 'stuck' : 'lost';
}

/** Conservation checks. Returns a list of problems (empty when fine). */
export function audit(s) {
  const errs = [], colors = s.total.length;
  const left = new Array(colors).fill(0), demand = new Array(colors).fill(0);
  for (const v of s.a) if (v !== EMPTY && v !== ROCK) left[v & 15]++;
  for (const b of s.slots) if (b) demand[b.color] += b.need;
  for (const col of s.supply) for (const b of col) demand[b.color] += b.need;
  const ids = new Set();
  for (const b of [...s.slots.filter(Boolean), ...s.supply.flat()]) {
    if (ids.has(b.id)) errs.push(`bucket ${b.id} appears twice`);
    ids.add(b.id);
    if (!(b.need > 0)) errs.push(`bucket ${b.id} has need ${b.need}`);
  }
  for (let c = 0; c < colors; c++) {
    if (left[c] + s.delivered[c] !== s.total[c]) errs.push(`colour ${c}: ${left[c]} left + ${s.delivered[c]} delivered != ${s.total[c]}`);
    if (demand[c] !== left[c]) errs.push(`colour ${c}: demand ${demand[c]} != ${left[c]} grains left`);
  }
  return errs;
}

// ---- Words -----------------------------------------------------------------------------

const NAMED = [
  ['red', [205, 50, 50]], ['orange', [235, 135, 40]], ['gold', [225, 190, 60]], ['yellow', [245, 230, 90]],
  ['green', [70, 160, 70]], ['dark green', [30, 90, 45]], ['blue', [60, 100, 210]], ['navy', [35, 50, 95]], ['sky blue', [130, 190, 235]], ['teal', [40, 140, 140]],
  ['purple', [130, 70, 170]], ['pink', [240, 150, 180]], ['brown', [120, 75, 40]], ['tan', [200, 160, 115]],
  ['cream', [235, 220, 185]], ['white', [245, 245, 245]], ['grey', [140, 140, 140]], ['black', [25, 25, 30]],
];
export function colorNames(palette) {
  const base = palette.map(([r, g, b]) => {
    let best = NAMED[0][0], bd = Infinity;
    for (const [n, [R, G, B]] of NAMED) {
      const d = (r - R) ** 2 + (g - G) ** 2 + (b - B) ** 2;
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  });
  // Two colours with the same name: call them light and dark (and plain in between).
  const lum = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;
  const out = base.slice();
  for (const n of new Set(base)) {
    const ids = base.map((m, i) => (m === n ? i : -1)).filter((i) => i >= 0);
    if (ids.length < 2) continue;
    ids.sort((a, b) => lum(palette[b]) - lum(palette[a]));
    ids.forEach((i, k) => {
      out[i] = k === 0 ? `light ${n}` : k === ids.length - 1 ? `dark ${n}` : k === 1 ? n : `${n} ${k + 1}`;
    });
  }
  return out;
}

const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

export function explain(s, names) {
  const wants = [...new Set(s.slots.filter(Boolean).map((b) => names[b.color]))];
  const floor = floorColors(s).map((c) => names[c]);
  return `All ${s.slots.length} buckets are waiting for ${list(wants)}, but only ${list(floor)} ${floor.length > 1 ? 'are' : 'is'} at the bottom. Undo your last bucket.`;
}

// ---- Dealing ---------------------------------------------------------------------------

/** How many grains of colour c would flow into a bottomless bucket right now. */
function runOf(s, c) {
  const t = clone(s);
  t.slots[freeSlot(t)] = { id: -1, color: c, need: 1e9, seq: -1 };
  settle(t);
  return t.delivered[c] - s.delivered[c];
}

/** Play a list of buckets in order (each into a slot as soon as one is free). True if it wins. */
export function replayOrder(grid, order, rules, waitSeed = 0) {
  const s = create(grid, { columns: [order] }, rules);
  const rng = waitSeed ? mulberry32(waitSeed) : null;
  for (let g = 0; status(s) === 'play' && g < 1000; g++) {
    if (!quiet(s) || !legalMoves(s).length) { settle(s); continue; }
    // A player may wait a while before tapping; the belt keeps turning meanwhile.
    if (rng) for (let n = Math.floor(rng() * s.lap); n > 0; n--) tick(s);
    play(s, 0);
  }
  return status(s) === 'won';
}

/**
 * Builds a winnable supply. First a baseline where every bucket fills the moment it is taken,
 * then a few "merges" (two same-colour buckets become one that waits around) and "early"
 * moves (a bucket offered before its colour is exposed), each kept only if a full replay
 * through the real rules still wins. Returns { columns, witness: [column per tap], stats }.
 */
export function makeDeal(grid, opts = {}) {
  // Keep a deal only if it also wins when the player waits a while before taps.
  const { seed = 1, slots = 4, spread = 1, lap = 180, reach = 2, rate = 1, delay = 0, waits = 3 } = opts;
  const rules = { slots, spread, lap, reach, rate, delay };
  let deal;
  for (let attempt = 0; attempt < 4; attempt++) {
    deal = buildDeal(grid, { ...opts, seed: seed + attempt * 1013 });
    const cols = deal.columns.map((c) => c.slice()), order = deal.witness.map((c) => cols[c].shift());
    let ok = true;
    for (let w = 1; w <= waits && ok; w++) ok = replayOrder(grid, order, rules, seed * 31 + w);
    deal.stats.attempt = attempt;
    if (ok) return deal;
  }
  deal.stats.robust = false;
  return deal;
}

function buildDeal(grid, { seed = 1, slots = 4, cols = 4, spread = 1, lap = 180, reach = 2, rate = 1, delay = 0, maxCap, tweaks = 6, tries = 24 } = {}) {
  const rules = { slots, spread, lap, reach, rate, delay };
  const rng = mulberry32(seed);
  const N = grid.size;
  maxCap = maxCap || Math.round((N * N) / 18);
  const minCap = Math.max(4, Math.round(maxCap / 6));

  // 1. Baseline: peel the picture with buckets that always fill immediately.
  let s = create(grid, null, rules);
  let order = [];
  while (remaining(s)) {
    const opts = floorColors(s).map((c) => ({ c, run: runOf(s, c) })).filter((o) => o.run > 0);
    if (!opts.length) throw new Error('nothing drains');
    // Prefer big runs, but not always.
    const weights = opts.map((o) => Math.sqrt(o.run));
    let r = rng() * weights.reduce((a, b) => a + b, 0), pick = opts[0];
    for (let i = 0; i < opts.length; i++) { r -= weights[i]; if (r <= 0) { pick = opts[i]; break; } }
    let cap = pick.run;
    if (cap > maxCap) {
      cap = Math.round(maxCap * (0.6 + 0.4 * rng()));
      if (pick.run - cap < minCap) cap = pick.run - minCap;
    }
    const b = { id: order.length, color: pick.c, need: cap };
    order.push(b);
    const k = freeSlot(s);
    s.slots[k] = { ...b, seq: s.seq++ };
    settle(s);
    if (s.slots[k]) throw new Error('baseline pail did not fill');
  }
  const baseline = order.length;

  // 2. Make it more interesting, keeping only changes that still win.
  let merges = 0, earlies = 0;
  for (let t = 0, kept = 0; t < tries && kept < tweaks; t++) {
    const next = order.slice();
    if (rng() < 0.5) {
      // Merge bucket j into an earlier same-colour bucket i.
      const j = 1 + Math.floor(rng() * (next.length - 1));
      const cands = [];
      for (let i = 0; i < j; i++) if (next[i].color === next[j].color && j - i >= 2) cands.push(i);
      if (!cands.length) continue;
      const i = cands[Math.floor(rng() * cands.length)];
      if (next[i].need + next[j].need > maxCap * 1.6) continue;
      next[i] = { ...next[i], need: next[i].need + next[j].need };
      next.splice(j, 1);
      if (replayOrder(grid, next, rules)) { order = next; kept++; merges++; }
    } else {
      // Offer bucket j earlier than its colour is ready.
      const j = 2 + Math.floor(rng() * (next.length - 2));
      const i = Math.max(0, j - 2 - Math.floor(rng() * 5));
      const [b] = next.splice(j, 1);
      next.splice(i, 0, b);
      if (replayOrder(grid, next, rules)) { order = next; kept++; earlies++; }
    }
  }

  const { columns, witness } = dealColumns(order, cols, rng);
  return { columns, witness, stats: { baseline, buckets: order.length, merges, earlies } };
}

// Deal in order across columns; the recorded order stays a valid interleaving.
function dealColumns(order, cols, rng) {
  order = order.map((b, i) => ({ ...b, id: i }));
  const columns = Array.from({ length: cols }, () => []), witness = [];
  let last = -1;
  for (const b of order) {
    let c = Math.floor(rng() * cols);
    if (c === last && rng() < 0.6) c = (c + 1 + Math.floor(rng() * (cols - 1))) % cols;
    columns[c].push(b);
    witness.push(c);
    last = c;
  }
  return { columns, witness };
}

export function campaignDeal(route, seed) {
  const order = route.map(([color, need]) => ({ color, need }));
  return dealColumns(order, 4, mulberry32(seed));
}

// ---- Agents (for checking how forgiving a deal is) -------------------------------------

export function runAgent(grid, deal, opts, pickMove) {
  const s = create(grid, deal, opts);
  let cascades = 0, n = 0;
  while (status(s) === 'play') {
    const m = pickMove(s, n++);
    const r = play(s, m);
    if (r.filled.length >= 2) cascades++;
  }
  return { result: status(s), taps: s.taps, cascades, errs: audit(s) };
}

export const agents = {
  witness: (deal) => (s, n) => deal.witness[n],
  random: (seed) => { const rng = mulberry32(seed); return (s) => { const m = legalMoves(s); return m[Math.floor(rng() * m.length)]; }; },
  greedy: () => (s) => {
    let best = -1, bg = -1;
    for (const m of legalMoves(s)) {
      const t = clone(s);
      const g = play(t, m).got;
      if (g > bg) { bg = g; best = m; }
    }
    return best;
  },
};

// ---- Hand-built pictures -----------------------------------------------------------------

function paint(N, palette, fn) {
  const cells = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) cells[y * N + x] = fn(x, y);
  return { size: N, palette, cells };
}

export const BUILT = {
  // Three broad colours: a red hill on gold ground under a blue sky.
  tutorial: () => paint(20, [[120, 180, 235], [215, 70, 60], [235, 195, 80]], (x, y) => {
    const hill = (x - 13) ** 2 / 50 + (y - 20) ** 2 / 110 < 1;
    if (hill) return 1;
    if (y >= 15) return 2;
    return 0;
  }),
  // A big red block balanced on a narrow blue pillar, gold ground either side.
  avalanche: () => paint(24, [[120, 180, 235], [215, 70, 60], [60, 90, 200], [235, 195, 80]], (x, y) => {
    if (y >= 5 && y <= 13 && x >= 4 && x <= 19) return 1;
    if (y >= 14 && x >= 10 && x <= 13) return 2;
    if (y >= 14) return 3;
    return 0;
  }),
  // Gold buried under green, behind a purple wall; blue sky everywhere else.
  trap: () => paint(24, [[120, 180, 235], [70, 160, 70], [235, 195, 80], [130, 70, 170]], (x, y) => {
    if (x >= 16 && y >= 8) return 3;
    if (y >= 19 && x < 16) return x % 8 < 4 ? 2 : 1;
    if (y >= 12 && x < 16) return 1;
    return 0;
  }),
};

/**
 * Rocks for a picture: little ledges, one or two cells wide (wider ones would hold sand that
 * could never slide off), away from the bottom rows. Returns a copy of grid.
 */
export function addRocks(grid, { rocks = 0, seed = 1 } = {}) {
  const N = grid.size, cells = Uint8Array.from(grid.cells), rng = mulberry32(seed * 97 + 5);
  for (let n = 0, tries = 0; n < rocks && tries < 500; tries++) {
    const y = Math.floor(N * 0.25 + rng() * N * 0.5), x = 1 + Math.floor(rng() * (N - 3)), w = rng() < 0.5 ? 1 : 2;
    const ks = Array.from({ length: w }, (_, j) => y * N + x + j);
    // keep rocks apart so they never join into a wide ledge
    const near = (k) => [-1, 1, -N, N, -N - 1, -N + 1, N - 1, N + 1, -2, 2].some((d) => cells[k + d] === ROCK);
    if (ks.some((k) => cells[k] === ROCK || near(k))) continue;
    for (const k of ks) cells[k] = ROCK;
    n++;
  }
  return { ...grid, cells };
}

/**
 * Wet patches for a picture: `wet` blobs of about `size` grains (default N*N/40) grown from
 * random spots in the upper two-thirds. Returns a copy of grid with WET set on those grains.
 */
export function addWet(grid, { wet = 0, size, seed = 1 } = {}) {
  const N = grid.size, cells = Uint8Array.from(grid.cells), rng = mulberry32(seed * 131 + 9);
  size = size || Math.round((N * N) / 40);
  const sand = (k) => cells[k] !== EMPTY && cells[k] !== ROCK && !(cells[k] & WET);
  for (let n = 0, tries = 0; n < wet && tries < 200; tries++) {
    const start = Math.floor(N * (0.08 + rng() * 0.6)) * N + Math.floor(rng() * N);
    if (!sand(start)) continue;
    const blob = [start], seen = new Set(blob);
    while (blob.length < size) {
      // grow from a random cell already in the blob, so the patch comes out lumpy
      const c = blob[Math.floor(rng() * blob.length)], x = c % N;
      const ns = [c - N, c + N, x > 0 ? c - 1 : -1, x < N - 1 ? c + 1 : -1].filter((k) => k >= 0 && k < N * N && !seen.has(k) && sand(k));
      if (!ns.length) { if (blob.every((b) => ![b - N, b + N, b - 1, b + 1].some((k) => k >= 0 && k < N * N && !seen.has(k) && sand(k)))) break; continue; }
      const k = ns[Math.floor(rng() * ns.length)];
      seen.add(k); blob.push(k);
    }
    for (const k of blob) cells[k] |= WET;
    n++;
  }
  return { ...grid, cells };
}
