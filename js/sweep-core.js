// Color Sweep: pure rules, importable from Node.
//
// The picture is an N x N grid of palette colours. Pick a roller colour and an edge. Every lane
// (row or column) starting at that edge is swept inward: empty cells are skipped, matching cells
// are cleared, and the lane stops at the first cell of a different colour. One sweep uses one
// roller of that colour, whatever it clears. Clear the whole picture with the rollers given.
//
// Deals: many randomised playthroughs look for a short route; the rollers it used, colour by
// colour, are the supply (plus optional slack). That route is kept as the witness.

export const EMPTY = 255;
export const DIRS = ['top', 'bottom', 'left', 'right'];

export function create(grid, deal) {
  return { N: grid.size, a: Uint8Array.from(grid.cells), stock: deal.stock.slice(), moves: 0 };
}

export const clone = (s) => ({ ...s, a: s.a.slice(), stock: s.stock.slice() });

export function remaining(s) {
  let n = 0;
  for (const v of s.a) if (v !== EMPTY) n++;
  return n;
}

// Cells a sweep of colour c from edge d would clear.
export function sweepCells(s, c, d) {
  const { N, a } = s, out = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const k = d === 0 ? j * N + i : d === 1 ? (N - 1 - j) * N + i : d === 2 ? i * N + j : i * N + N - 1 - j;
      const v = a[k];
      if (v === EMPTY) continue;
      if (v !== c) break;
      out.push(k);
    }
  }
  return out;
}

// Every sweep that clears something, colour-major. Ignores stock when all = true.
export function legalMoves(s, all = false) {
  const out = [], P = s.stock.length;
  for (let c = 0; c < P; c++) {
    if (!all && !s.stock[c]) continue;
    for (let d = 0; d < 4; d++) {
      const cells = sweepCells(s, c, d);
      if (cells.length) out.push({ c, d, cells });
    }
  }
  return out;
}

export function apply(s, c, d) {
  const cells = sweepCells(s, c, d);
  if (!cells.length || !s.stock[c]) return null;
  for (const k of cells) s.a[k] = EMPTY;
  s.stock[c]--;
  s.moves++;
  return cells;
}

export function counts(s) {
  const n = new Array(s.stock.length).fill(0);
  for (const v of s.a) if (v !== EMPTY) n[v]++;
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
      const v = m.cells.length * (1 + temp * (rnd() * 2 - 1));
      if (v > bv) { bv = v; best = m; }
    }
    apply(s, best.c, best.d);
    route.push(best.c * 4 + best.d);
  }
  return route;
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
    ms.sort((a, b) => b.cells.length - a.cells.length);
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
  const key = (s) => s.stock.join(',') + '|' + Array.from(s.a, (v) => (v === EMPTY ? '.' : v)).join('');
  function go(s) {
    const st = status(s);
    if (st === 'won') return [];
    if (st === 'lost') return null;
    if (++nodes > budget) { gaveUp = true; return null; }
    const k = key(s);
    if (seen.has(k)) return null;
    seen.add(k);
    const ms = legalMoves(s).sort((a, b) => b.cells.length - a.cells.length);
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
  const stock = usage(best, P);
  const order = stock.map((n, c) => c).sort((a, b) => stock[b] - stock[a]);
  for (let i = 0; i < slack; i++) stock[order[i % P]]++;
  const deal = { stock, witness: best };
  const g = greedy(create(grid, deal));
  deal.stats = { sweeps: best.length, greedyWins: g.won, greedyMoves: g.route.length, slack };
  return deal;
}
