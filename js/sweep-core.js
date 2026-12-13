// Color Sweep: pure rules, importable from Node.
//
// The picture is an N x N grid of palette colours. Pick a roller colour and an edge. Every lane
// (row or column) starting at that edge is swept inward: empty cells are skipped, matching cells
// are cleared, and the lane stops at the first cell of a different colour. One sweep uses one
// roller of that colour, whatever it clears. Clear the whole picture with the rollers given.
//
// Stones (STONE) never go and block every lane they sit in; only snow has to be cleared.
// Ice: an iced pixel stops the lane. The first matching sweep cracks the ice, the next clears it.
//
// Deals: many randomised playthroughs look for a short route; the rollers it used, colour by
// colour, are the supply (plus optional slack). That route is kept as the witness.

export const EMPTY = 255;
export const STONE = 254;
export const DIRS = ['top', 'bottom', 'left', 'right'];

export function create(grid, deal) {
  return { N: grid.size, a: Uint8Array.from(grid.cells), ice: Uint8Array.from(grid.ice || new Uint8Array(grid.cells.length)),
    stock: deal.stock.slice(), moves: 0 };
}

export const clone = (s) => ({ ...s, a: s.a.slice(), ice: s.ice.slice(), stock: s.stock.slice() });

export function remaining(s) {
  let n = 0;
  for (const v of s.a) if (v !== EMPTY && v !== STONE) n++;
  return n;
}

// Cells a sweep of colour c from edge d would clear; out.crack lists iced cells it would crack.
export function sweepCells(s, c, d) {
  const { N, a, ice } = s, out = [];
  out.crack = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const k = d === 0 ? j * N + i : d === 1 ? (N - 1 - j) * N + i : d === 2 ? i * N + j : i * N + N - 1 - j;
      const v = a[k];
      if (v === EMPTY) continue;
      if (v !== c) break;
      if (ice[k]) { out.crack.push(k); break; }
      out.push(k);
    }
  }
  return out;
}

/** How much a sweep does: pixels cleared plus ice cracked. */
export const yieldOf = (cells) => cells.length + cells.crack.length;

// Every sweep that clears something, colour-major. Ignores stock when all = true.
export function legalMoves(s, all = false) {
  const out = [], P = s.stock.length;
  for (let c = 0; c < P; c++) {
    if (!all && !s.stock[c]) continue;
    for (let d = 0; d < 4; d++) {
      const cells = sweepCells(s, c, d);
      if (yieldOf(cells)) out.push({ c, d, cells });
    }
  }
  return out;
}

export function apply(s, c, d) {
  const cells = sweepCells(s, c, d);
  if (!yieldOf(cells) || !s.stock[c]) return null;
  for (const k of cells) s.a[k] = EMPTY;
  for (const k of cells.crack) s.ice[k] = 0;
  s.stock[c]--;
  s.moves++;
  return cells;
}

export function counts(s) {
  const n = new Array(s.stock.length).fill(0);
  for (const v of s.a) if (v < n.length) n[v]++;
  return n;
}

// 'won', 'lost' (a colour left with no rollers, or nothing can move), or 'play'.
export function status(s) {
  const left = counts(s);
  if (left.every((x) => !x)) return 'won';
  if (left.some((x, c) => x && !s.stock[c])) return 'lost';
  if (!legalMoves(s).length) return 'lost';
  return 'play';
}

export function explain(s, names) {
  const left = counts(s);
  const c = left.findIndex((x, c) => x && !s.stock[c]);
  if (c >= 0) return `No ${names[c]} rollers left, but ${left[c]} ${names[c]} pixel${left[c] > 1 ? 's' : ''} remain.`;
  return 'No roller you have can reach anything.';
}

// ---- Search -----------------------------------------------------------------------------

function rng32(seed) {
  let r = seed | 0;
  return () => {
    r = (r + 0x6d2b79f5) | 0;
    let t = Math.imul(r ^ (r >>> 15), 1 | r);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// One randomised playthrough ignoring stock: favours big sweeps, with noise.
function rollout(s0, rnd, temp, cap = Infinity) {
  const s = clone(s0);
  s.stock = s.stock.map(() => 1e9);
  const route = [];
  while (remaining(s)) {
    const ms = legalMoves(s);
    if (!ms.length || route.length >= cap) return null;
    let best = null, bv = -Infinity;
    for (const m of ms) {
      const v = (m.cells.length + m.cells.crack.length * 2) * (1 + temp * (rnd() * 2 - 1));
      if (v > bv) { bv = v; best = m; }
    }
    apply(s, best.c, best.d);
    route.push(best.c * 4 + best.d);
  }
  return route;
}

/**
 * The rescue: rollers per colour that a short route from s needs, ignoring the stock it has.
 * null if no order of sweeps can clear what is left.
 */
export function rescue(s, { seed = 1, tries = 200 } = {}) {
  const rnd = rng32(seed * 7919 + 29);
  let best = null;
  for (let t = 0; t < tries; t++) {
    const r = rollout(s, rnd, t === 0 ? 0 : 0.15 + rnd() * 0.85, best ? best.length - 1 : Infinity);
    if (r && (!best || r.length < best.length)) best = r;
  }
  return best && usage(best, s.stock.length);
}

// Rollers a route uses, per colour.
export function usage(route, P) {
  const n = new Array(P).fill(0);
  for (const m of route) n[m >> 2]++;
  return n;
}

// Plays a route under the deal's stock; returns true if it clears the picture.
export function replay(grid, deal, route) {
  const s = create(grid, deal);
  for (const m of route) if (!apply(s, m >> 2, m & 3)) return false;
  return remaining(s) === 0;
}

// Always take the biggest sweep you can afford.
export function greedy(s0) {
  const s = clone(s0), route = [];
  while (status(s) === 'play') {
    const ms = legalMoves(s);
    ms.sort((a, b) => yieldOf(b.cells) - yieldOf(a.cells));
    apply(s, ms[0].c, ms[0].d);
    route.push(ms[0].c * 4 + ms[0].d);
  }
  return { won: status(s) === 'won', route, s };
}

/**
 * A route that clears s within its stock, or null. Depth-first, biggest sweeps first, with a
 * node budget: null with gaveUp=true means "unknown", not "impossible".
 */
export function solve(s0, budget = 20000) {
  let nodes = 0, gaveUp = false;
  const seen = new Set();
  const key = (s) => s.stock.join(',') + '|' + Array.from(s.a, (v, k) => (v === EMPTY ? '.' : v + (s.ice[k] ? '*' : ''))).join('');
  function go(s) {
    const st = status(s);
    if (st === 'won') return [];
    if (st === 'lost') return null;
    if (++nodes > budget) { gaveUp = true; return null; }
    const k = key(s);
    if (seen.has(k)) return null;
    seen.add(k);
    const ms = legalMoves(s).sort((a, b) => yieldOf(b.cells) - yieldOf(a.cells));
    for (const m of ms) {
      const t = clone(s);
      apply(t, m.c, m.d);
      const r = go(t);
      if (r) return [m.c * 4 + m.d, ...r];
      if (gaveUp) return null;
    }
    return null;
  }
  const route = go(clone(s0));
  return { route, gaveUp: !route && gaveUp, nodes };
}

/**
 * Supply for a picture. slack: spare rollers added in total (spread over the colours used most).
 * Returns { stock, witness, stats }.
 */
export function makeDeal(grid, { seed = 1, tries = 300, slack = 0 } = {}) {
  const P = grid.palette.length, rnd = rng32(seed * 7919 + 17);
  const s = create(grid, { stock: new Array(P).fill(1e9) });
  let best = null;
  for (let t = 0; t < tries; t++) {
    const r = rollout(s, rnd, t === 0 ? 0 : 0.15 + rnd() * 0.85, best ? best.length - 1 : Infinity);
    if (r && (!best || r.length < best.length)) best = r;
  }
  if (!best) throw new Error('some snow can never be reached');
  const stock = usage(best, P);
  const order = stock.map((n, c) => c).sort((a, b) => stock[b] - stock[a]);
  for (let i = 0; i < slack; i++) stock[order[i % P]]++;
  const deal = { stock, witness: best };
  const g = greedy(create(grid, deal));
  deal.stats = { sweeps: best.length, greedyWins: g.won, greedyMoves: g.route.length, slack };
  return deal;
}

/**
 * Stones and ice for a picture: returns a copy of grid with some cells turned to STONE (small
 * clumps, inside the picture, never a whole lane) and an ice mask over some others.
 */
export function addObstacles(grid, { stones = 0, ice = 0, seed = 1 } = {}) {
  const N = grid.size, cells = Uint8Array.from(grid.cells), mask = new Uint8Array(cells.length), rnd = rng32(seed * 31 + 7);
  const inner = (k) => k % N > 0 && k % N < N - 1 && k >= N && k < N * (N - 1);
  for (let n = 0, tries = 0; n < stones && tries < 2000; tries++) {
    let k = Math.floor(rnd() * cells.length);
    if (!inner(k) || cells[k] === STONE) continue;
    // a clump of 1-3
    const size = 1 + Math.floor(rnd() * 3);
    for (let j = 0; j < size && n < stones; j++) {
      if (inner(k) && cells[k] !== STONE) { cells[k] = STONE; n++; }
      k += [1, -1, N, -N][Math.floor(rnd() * 4)];
      if (k < 0 || k >= cells.length) break;
    }
  }
  for (let n = 0, tries = 0; n < ice && tries < 2000; tries++) {
    const k = Math.floor(rnd() * cells.length);
    if (cells[k] === STONE || mask[k]) continue;
    mask[k] = 1; n++;
  }
  return { ...grid, cells, ice: mask };
}
