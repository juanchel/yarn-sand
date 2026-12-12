// Color Packing: pure rules, importable from Node.
//
// The picture is an N x N grid. A group is a patch of same-colour pixels touching side by side.
// A group can be picked if any of its pixels touches the picture's edge or an empty cell. Picking
// removes the whole group. Boxes wait in a queue; the first two are open and each asks for one
// colour and an amount. Picked pixels fill the open boxes of their colour; a full box ships and the
// next one opens, taking matching pixels from the tray. Whatever no open box wants goes to the
// tray, which holds only `tray` pixels. Patches never cross the lines of a `block` x `block`
// grid, so a big sky comes apart in several pieces. Overfill the tray and you lose. Clear the picture to win.
//
// Deals: peel the picture in a random legal order, make one box per group (split at maxBox),
// then try a few merges and swaps, keeping each only if that same order still wins.

export const EMPTY = 255;
export const OPEN = 2;

export function create(grid, deal) {
  return {
    N: grid.size, a: Uint8Array.from(grid.cells), q: deal.boxes.map((b) => [...b]), tray: new Array(grid.palette.length).fill(0),
    limit: deal.tray, picks: 0, lost: false, B: deal.block || grid.size,
  };
}

export const clone = (s) => ({ ...s, a: s.a.slice(), q: s.q.map((b) => [...b]), tray: s.tray.slice() });

function near(i, N) {
  const out = [];
  if (i >= N) out.push(i - N);
  if (i < N * (N - 1)) out.push(i + N);
  if (i % N) out.push(i - 1);
  if (i % N < N - 1) out.push(i + 1);
  return out;
}

/** All groups: { cells, c, open } where open means it can be picked. */
export function groups(s) {
  const { N, a, B } = s, seen = new Uint8Array(a.length), out = [];
  const blk = (k) => Math.floor((k % N) / B) + Math.floor(Math.floor(k / N) / B) * 1000;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === EMPTY || seen[i]) continue;
    const c = a[i], cells = [i];
    seen[i] = 1;
    let open = false;
    for (let j = 0; j < cells.length; j++) {
      const ns = near(cells[j], N);
      if (ns.length < 4) open = true;
      for (const k of ns) {
        if (a[k] === EMPTY) open = true;
        else if (a[k] === c && !seen[k] && blk(k) === blk(i)) { seen[k] = 1; cells.push(k); }
      }
    }
    out.push({ cells, c, open });
  }
  return out;
}

export const total = (s) => s.tray.reduce((x, y) => x + y, 0);

/** Pick the group containing cell i. Returns { n, shipped, toTray } or null if not pickable. */
export function pick(s, i) {
  const g = groups(s).find((g) => g.cells.includes(i));
  if (!g || !g.open || s.lost) return null;
  return take(s, g);
}

export function take(s, g) {
  for (const k of g.cells) s.a[k] = EMPTY;
  s.picks++;
  const before = total(s);
  s.tray[g.c] += g.cells.length;
  const shipped = settle(s);
  const toTray = total(s) - before;
  if (total(s) > s.limit) s.lost = true;
  return { n: g.cells.length, c: g.c, shipped, toTray };
}

/** Feed tray pixels into the open boxes; ship full ones and open the next. */
function settle(s) {
  const shipped = [];
  for (let i = 0; i < Math.min(OPEN, s.q.length);) {
    const b = s.q[i], use = Math.min(b[1], s.tray[b[0]]);
    s.tray[b[0]] -= use;
    b[1] -= use;
    if (!b[1]) { shipped.push(b[0]); s.q.splice(i, 1); i = 0; } else i++;
  }
  return shipped;
}

export function remaining(s) {
  let n = 0;
  for (const v of s.a) if (v !== EMPTY) n++;
  return n;
}

export const status = (s) => (s.lost ? 'lost' : !remaining(s) && !s.q.length ? 'won' : 'play');

// ---- Deals --------------------------------------------------------------------------------

function rng32(seed) {
  let r = seed | 0;
  return () => {
    r = (r + 0x6d2b79f5) | 0;
    let t = Math.imul(r ^ (r >>> 15), 1 | r);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Replays a route (list of cell indices, one per pick) under a deal. */
export function replay(grid, deal, route) {
  const s = create(grid, deal);
  for (const i of route) if (!pick(s, i)) return false;
  return status(s) === 'won';
}

// Always pick the biggest group an open box wants; otherwise the smallest group.
export function greedy(s0) {
  const s = clone(s0), route = [];
  while (status(s) === 'play') {
    const gs = groups(s).filter((g) => g.open);
    if (!gs.length) break;
    const want = new Set(s.q.slice(0, OPEN).map((b) => b[0]));
    const w = gs.filter((g) => want.has(g.c)).sort((x, y) => y.cells.length - x.cells.length);
    const g = w[0] || gs.sort((x, y) => x.cells.length - y.cells.length)[0];
    route.push(g.cells[0]);
    take(s, g);
  }
  return { won: status(s) === 'won', route };
}

/** Bounded search for a finishing route from s. gaveUp = true means unknown. */
export function solve(s0, budget = 20000) {
  let nodes = 0, gaveUp = false;
  const seen = new Set();
  function go(s) {
    const st = status(s);
    if (st === 'won') return [];
    if (st === 'lost') return null;
    if (++nodes > budget) { gaveUp = true; return null; }
    const key = Array.from(s.a).join(',') + '|' + s.q.length + ',' + (s.q[0] || []).join(':') + '|' + s.tray.join(',');
    if (seen.has(key)) return null;
    seen.add(key);
    const want = new Set(s.q.slice(0, OPEN).map((b) => b[0]));
    const gs = groups(s).filter((g) => g.open)
      .sort((x, y) => (want.has(y.c) - want.has(x.c)) || x.cells.length - y.cells.length);
    for (const g of gs) {
      const t = clone(s);
      take(t, g);
      const r = go(t);
      if (r) return [g.cells[0], ...r];
      if (gaveUp) return null;
    }
    return null;
  }
  const route = go(clone(s0));
  return { route, gaveUp: !route && gaveUp, nodes };
}

/**
 * tray: pixels the tray holds. maxBox: biggest box. tweaks: merges/swaps tried.
 * Returns { boxes: [[colour, amount], ...], tray, witness: [cell per pick], stats }.
 */
export function makeDeal(grid, { seed = 1, tray = 8, maxBox = 12, tweaks = 40, block = 4 } = {}) {
  const rnd = rng32(seed * 104729 + 3);
  const s = create(grid, { boxes: [], tray: Infinity, block });
  // a random peel, favouring smaller groups a little so big patches open up later
  const route = [], peel = [];
  while (remaining(s)) {
    const gs = groups(s).filter((g) => g.open);
    const g = gs[Math.floor(rnd() * gs.length)];
    route.push(g.cells[0]);
    peel.push([g.c, g.cells.length]);
    for (const k of g.cells) s.a[k] = EMPTY;
  }
  let boxes = [];
  for (const [c, n] of peel) {
    const parts = Math.ceil(n / maxBox);
    for (let p = 0; p < parts; p++) boxes.push([c, Math.floor(n / parts) + (p < n % parts ? 1 : 0)]);
  }
  // merge neighbours of one colour when they fit in one box
  boxes = boxes.reduce((out, b) => {
    const l = out[out.length - 1];
    if (l && l[0] === b[0] && l[1] + b[1] <= maxBox) l[1] += b[1]; else out.push([...b]);
    return out;
  }, []);
  const ok = (bx) => replay(grid, { boxes: bx, tray, block }, route);
  if (!ok(boxes)) throw new Error('baseline deal does not replay');
  let merges = 0, swaps = 0;
  for (let t = 0; t < tweaks; t++) {
    const bx = boxes.map((b) => [...b]);
    const i = Math.floor(rnd() * (bx.length - 1));
    if (rnd() < 0.5) {
      // merge a box into a later one of the same colour
      const j = bx.findIndex((b, k) => k > i + 1 && b[0] === bx[i][0] && b[1] + bx[i][1] <= maxBox);
      if (j < 0) continue;
      bx[j][1] += bx[i][1];
      bx.splice(i, 1);
      if (ok(bx)) { boxes = bx; merges++; }
    } else {
      [bx[i], bx[i + 1]] = [bx[i + 1], bx[i]];
      if (bx[i][0] !== bx[i + 1][0] && ok(bx)) { boxes = bx; swaps++; }
    }
  }
  const deal = { boxes, tray, block, witness: route };
  deal.stats = { picks: route.length, boxes: boxes.length, merges, swaps, greedyWins: greedy(create(grid, deal)).won };
  return deal;
}
