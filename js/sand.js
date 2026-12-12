// Sand Buckets: a sand picture rests on a sliding-block grid of buckets that drain matching sand.

import { EMPTY, mulberry32, rgb, shade, textOn, roundRect, Canvas, vibrate } from './util.js';

const SHAPES = {
  1: [[[0, 0]]],
  2: [[[0, 0], [1, 0]], [[0, 0], [0, 1]]],
  3: [
    [[0, 0], [1, 0], [0, 1]], [[0, 0], [1, 0], [1, 1]],
    [[0, 0], [0, 1], [1, 1]], [[1, 0], [0, 1], [1, 1]],
    [[0, 0], [1, 0], [2, 0]], [[0, 0], [0, 1], [0, 2]],
  ],
  4: [[[0, 0], [1, 0], [0, 1], [1, 1]]],
};

function shuffle(a, rng) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---- Solvability check -------------------------------------------------------
// Runs the real sand rules on a 16x16 copy of the picture, treating the game as
// turn-based (after each one-cell move the sand settles fully), and searches for
// a sequence of moves that clears all the sand.

const COARSE = 16;

function coarsen(cells, N, res = COARSE) {
  const C = Math.min(res, N);
  const out = new Uint8Array(C * C);
  for (let cy = 0; cy < C; cy++) {
    for (let cx = 0; cx < C; cx++) {
      const tally = new Map();
      const x0 = Math.floor((cx * N) / C), x1 = Math.floor(((cx + 1) * N) / C);
      const y0 = Math.floor((cy * N) / C), y1 = Math.floor(((cy + 1) * N) / C);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const v = cells[y * N + x];
        tally.set(v, (tally.get(v) || 0) + 1);
      }
      let best = EMPTY, bc = -1;
      for (const [v, c] of tally) if (c > bc) { bc = c; best = v; }
      out[cy * C + cx] = best;
    }
  }
  return { cells: out, C };
}

// How far a grain may slide sideways in one fall step. 1 = classic 45-degree sand piles;
// bigger values let sand spread out flatter (easier: less sand left stranded on slopes).
let SPREAD = 1;
export function setSpread(n) { SPREAD = Math.max(1, n | 0); }

// Moves the grain at (x, y) one row down if it can (straight down, or sliding up to SPREAD
// cells sideways along open cells first). Returns true if it moved.
function fall(a, W, x, y, d) {
  const i = y * W + x, v = a[i], b = i + W;
  if (a[b] === EMPTY) { a[b] = v; a[i] = EMPTY; return true; }
  for (const s of [d, -d]) {
    for (let k = 1; k <= SPREAD; k++) {
      const nx = x + s * k;
      if (nx < 0 || nx >= W) break;
      if (k > 1 && a[y * W + nx - s] !== EMPTY) break; // the path along the row must be open
      if (a[b + s * k] === EMPTY) { a[b + s * k] = v; a[i] = EMPTY; return true; }
    }
  }
  return false;
}

function settle(sand, buckets, C, GW, GH, rng) {
  const occ = new Array(GW * GH).fill(null);
  for (const b of buckets) for (const [dx, dy] of b.cells) occ[(b.y + dy) * GW + b.x + dx] = b;
  for (let iter = 0, quiet = 0; iter < 2000 && quiet < 2; iter++) {
    let changed = false;
    for (let y = C - 2; y >= 0; y--) {
      for (let x = 0; x < C; x++) {
        if (sand[y * C + x] === EMPTY) continue;
        if (fall(sand, C, x, y, rng() < 0.5 ? -1 : 1)) changed = true;
      }
    }
    const row = (C - 1) * C;
    for (let x = 0; x < C; x++) {
      const v = sand[row + x];
      if (v === EMPTY) continue;
      const b = occ[Math.floor((x * GW) / C)];
      if (b && b.color === v && b.cap > 0) {
        sand[row + x] = EMPTY; b.cap--; changed = true;
        if (b.cap === 0) for (const [dx, dy] of b.cells) occ[(b.y + dy) * GW + b.x + dx] = null;
      }
    }
    quiet = changed ? 0 : quiet + 1;
  }
  return buckets.filter((b) => b.cap > 0);
}

/** Returns the number of moves in a solution found, or -1 if none was found within maxNodes. */
export function checkSolvable(cells, N, buckets, GW, GH, maxNodes = 2500, res = COARSE) {
  const end = searchSolution(cells, N, buckets, GW, GH, maxNodes, res);
  return end ? end.moves : -1;
}

/** The list of one-cell moves [bucketId, dx, dy] that clears the level, or null. */
export function solvePath(cells, N, buckets, GW, GH, maxNodes = 30000, weight = 0) {
  let end = searchSolution(cells, N, buckets, GW, GH, maxNodes, N, weight);
  if (!end) return null;
  const path = [];
  for (; end.prev; end = end.prev) path.unshift(end.move);
  return path;
}

// weight 0: drain as fast as possible. weight > 0: minimise drags + weight * sand left (shorter solutions).
function searchSolution(cells, N, buckets, GW, GH, maxNodes, res, weight = 0) {
  const { cells: sand0, C } = coarsen(cells, N, res);
  // Scale bucket capacities down to the coarse grain counts, colour by colour.
  const counts = new Map();
  for (const v of sand0) if (v !== EMPTY) counts.set(v, (counts.get(v) || 0) + 1);
  const start = buckets.map((b) => ({ id: b.id, color: b.color, cells: b.cells, x: b.x, y: b.y, cap: 0 }));
  for (const [color, cnt] of counts) {
    const mine = start.filter((b) => b.color === color);
    if (!mine.length) return null;
    const full = buckets.filter((b) => b.color === color).reduce((a, b) => a + b.cap, 0);
    let given = 0;
    mine.forEach((b, i) => {
      b.cap = Math.max(1, Math.round((buckets.find((o) => o.id === b.id).cap * cnt) / full));
      given += b.cap;
    });
    mine.sort((a, b) => b.cap - a.cap);
    for (let i = 0; given !== cnt && i < 1000; i++) {
      const b = mine[i % mine.length];
      if (given > cnt && b.cap > 1) { b.cap--; given--; } else if (given < cnt) { b.cap++; given++; }
    }
  }
  // Colours too small to survive coarsening have nothing to drain here.
  const live = start.filter((b) => b.cap > 0 && counts.has(b.color));
  const blockers = start.filter((b) => !counts.has(b.color)).map((b) => ({ ...b, cap: Infinity }));
  const rng = mulberry32(12345);
  const key = (bs) => bs.map((b) => `${b.id}:${b.x},${b.y},${b.cap}`).join(';');
  const leftOf = (bs) => bs.reduce((a, b) => a + (b.cap === Infinity ? 0 : b.cap), 0);
  const sandStart = sand0.slice();
  const first = settle(sandStart, [...live, ...blockers], C, GW, GH, rng);

  // Min-heap on (sand left, moves): drain whenever possible, otherwise explore
  // sliding moves breadth-first until the next drain becomes possible.
  const heap = [];
  const score = (n) => n.drags + weight * n.left;
  const less = weight
    ? (a, b) => score(a) < score(b)
    : (a, b) => a.left < b.left || (a.left === b.left && a.moves < b.moves);
  const push = (n) => {
    heap.push(n);
    for (let i = heap.length - 1; i > 0;) {
      const p = (i - 1) >> 1;
      if (!less(heap[i], heap[p])) break;
      [heap[i], heap[p]] = [heap[p], heap[i]]; i = p;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && less(heap[l], heap[m])) m = l;
        if (r < heap.length && less(heap[r], heap[m])) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m], heap[i]]; i = m;
      }
    }
    return top;
  };

  // bottom[x] = colour of the grain resting on the grid at sand column x
  const bottomOf = (sand) => sand.subarray((C - 1) * C);
  push({ sand: sandStart, bs: first, moves: 0, drags: 0, left: leftOf(first) });
  const seen = new Set([key(first)]);
  let nodes = 0;
  while (heap.length && nodes++ < maxNodes) {
    const cur = pop();
    if (cur.left === 0) return cur;
    if (checkSolvable.debug && (!checkSolvable.debug.best || cur.left < checkSolvable.debug.best.left)) {
      checkSolvable.debug.best = { ...cur, C, nodes };
    }
    const occ = new Array(GW * GH).fill(null);
    for (const b of cur.bs) for (const [dx, dy] of b.cells) occ[(b.y + dy) * GW + b.x + dx] = b;
    const bottom = bottomOf(cur.sand);
    for (const b of cur.bs) {
      for (const [mx, my] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
        const ok = b.cells.every(([cx, cy]) => {
          const nx = b.x + cx + mx, ny = b.y + cy + my;
          if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) return false;
          const o = occ[ny * GW + nx];
          return !o || o === b;
        });
        if (!ok) continue;
        const moved = { ...b, x: b.x + mx, y: b.y + my };
        // The sand is at rest, so only a bucket arriving under its own colour changes anything.
        const drains = moved.cells.some(([cx, cy]) => {
          if (moved.y + cy !== 0) return false;
          const gx = moved.x + cx;
          for (let x = Math.ceil((gx * C) / GW); x < C && Math.floor((x * GW) / C) === gx; x++) {
            if (bottom[x] === moved.color) return true;
          }
          return false;
        });
        let bs = cur.bs.map((o) => (o === b ? moved : o));
        let sand = cur.sand;
        if (drains) {
          sand = cur.sand.slice();
          bs = settle(sand, bs.map((o) => ({ ...o })), C, GW, GH, rng);
        }
        const k = key(bs);
        if (seen.has(k)) continue;
        seen.add(k);
        const lm = cur.move, same = lm && lm[0] === b.id && lm[1] === mx && lm[2] === my;
        push({ sand, bs, moves: cur.moves + 1, drags: cur.drags + (same ? 0 : 1), left: drains ? leftOf(bs) : cur.left, prev: cur, move: [b.id, mx, my] });
      }
    }
  }
  if (checkSolvable.debug) Object.assign(checkSolvable.debug, { nodes, heapLeft: heap.length, seen: seen.size });
  return null;
}

// ---- Level generation ----------------------------------------------------------

// Builds a bucket layout that a solver can clear. Adds empty cells if it struggles.
export function genBuckets(cells, N, counts, GW, GH, empty, rng) {
  // under[gx] = sand colours resting directly above grid column gx at the start.
  const under = Array.from({ length: GW }, () => new Set());
  for (let x = 0; x < N; x++) {
    const v = cells[(N - 1) * N + x];
    if (v !== EMPTY) under[Math.floor((x * GW) / N)].add(v);
  }
  for (let extra = 0; extra <= 3; extra++) {
    let solverRuns = 0;
    for (let attempt = 0; attempt < 400 && solverRuns < 25; attempt++) {
      const buckets = layoutAttempt(counts, GW, GH, empty + extra, rng, under);
      if (!buckets) continue;
      solverRuns++;
      const moves = checkSolvable(cells, N, buckets, GW, GH, 30000, N);
      if (moves >= 0) {
        buckets.solution = moves;
        return buckets;
      }
    }
  }
  throw new Error('Could not build a solvable bucket layout.');
}

function layoutAttempt(counts, GW, GH, empty, rng, under) {
  const total = counts.reduce((a, b) => a + b, 0);
  {
    const area = GW * GH - empty;
    // Buckets per colour: big colours get more, and there must be enough buckets
    // (about 2.6 cells each on average) to fill the grid.
    const nbs = counts.map((cnt) => {
      if (!cnt) return 0;
      const share = cnt / total;
      return Math.min(cnt, share > 0.3 ? 3 : share > 0.12 ? 2 : 1);
    });
    const minN = Math.ceil(area / 2.6);
    for (let g = 0; nbs.reduce((a, b) => a + b, 0) < minN && g < 100; g++) {
      let best = -1;
      counts.forEach((cnt, c) => { if (nbs[c] < cnt && (best < 0 || cnt / nbs[c] > counts[best] / nbs[best])) best = c; });
      if (best < 0) break;
      nbs[best]++;
    }
    const specs = [];
    counts.forEach((cnt, color) => {
      const nb = nbs[color];
      if (!nb) return;
      const w = Array.from({ length: nb }, () => 0.6 + rng());
      const ws = w.reduce((a, b) => a + b, 0);
      const caps = w.map((x) => Math.max(1, Math.floor((cnt * x) / ws)));
      caps[0] += cnt - caps.reduce((a, b) => a + b, 0);
      caps.forEach((cap) => specs.push({ color, cap }));
    });
    const n = specs.length;
    const sizes = new Array(n).fill(1);
    let rem = area - n;
    for (let g = 0; rem > 0 && g < 2000; g++) {
      const i = Math.floor(rng() * n);
      if (sizes[i] < 4) { sizes[i]++; rem--; }
    }
    sizes.sort((a, b) => b - a);
    specs.sort((a, b) => b.cap - a.cap);
    const pieces = specs.map((s, i) => {
      const opts = SHAPES[sizes[i]];
      return { ...s, cells: opts[Math.floor(rng() * opts.length)] };
    });

    // Fill the grid cell by cell: each first-empty cell gets a piece or is left empty.
    const occ = new Array(GW * GH).fill(-1); // -1 free, -2 left empty, else piece index
    const used = new Array(pieces.length).fill(false);
    let emptiesLeft = GW * GH - pieces.reduce((a, p) => a + p.cells.length, 0);
    let placed = 0, steps = 0;
    const fits = (p, x, y) => p.cells.every(([dx, dy]) => {
      const nx = x + dx, ny = y + dy;
      return nx >= 0 && ny >= 0 && nx < GW && ny < GH && occ[ny * GW + nx] === -1;
    });
    const set = (p, x, y, v) => p.cells.forEach(([dx, dy]) => (occ[(y + dy) * GW + x + dx] = v));
    const order = shuffle(pieces.map((_, i) => i), rng);
    const fill = () => {
      if (placed === pieces.length) return true;
      if (++steps > 60000) return false;
      const cell = occ.indexOf(-1);
      if (cell < 0) return false;
      const cx = cell % GW, cy = Math.floor(cell / GW);
      const tryEmpty = () => {
        if (emptiesLeft <= 0) return false;
        occ[cell] = -2; emptiesLeft--;
        if (fill()) return true;
        occ[cell] = -1; emptiesLeft++;
        return false;
      };
      if (rng() < 0.25 && tryEmpty()) return true;
      for (const i of order) {
        if (used[i]) continue;
        const p = pieces[i];
        for (const [ax, ay] of p.cells) {
          const x = cx - ax, y = cy - ay;
          if (!fits(p, x, y)) continue;
          set(p, x, y, i); used[i] = true; placed++;
          p.x = x; p.y = y;
          if (fill()) return true;
          set(p, x, y, -1); used[i] = false; placed--;
        }
      }
      return tryEmpty();
    };
    if (!fill()) return null;
    for (let i = 0; i < occ.length; i++) if (occ[i] === -2) occ[i] = -1;

    const buckets = pieces.map((p, id) => ({ id, color: p.color, cap: p.cap, cells: p.cells, x: p.x, y: p.y, vx: p.x, vy: p.y, bump: 0 }));
    const movable = buckets.some((b) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) =>
      b.cells.every(([cx, cy]) => {
        const nx = b.x + cx + dx, ny = b.y + cy + dy;
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) return false;
        const o = occ[ny * GW + nx];
        return o < 0 || o === b.id;
      })));
    // Nothing should start draining before the first move.
    const quiet = buckets.every((b) => b.cells.every(([cx, cy]) => b.y + cy > 0 || !under[b.x + cx].has(b.color)));
    return movable && quiet ? buckets : null;
  }
}

export class SandGame {
  constructor(stage, grid, diff, cb, seed) {
    this.cb = cb;
    this.N = grid.size;
    this.pal = grid.palette;
    this.sand = grid.cells.slice();
    this.rng = mulberry32(seed);
    this.GW = diff.gridW ?? 5;
    this.GH = diff.gridH ?? 6;
    const counts = new Array(this.pal.length).fill(0);
    for (const v of this.sand) if (v !== EMPTY) counts[v]++;
    this.left = counts.reduce((a, b) => a + b, 0);
    setSpread(diff.spread ?? 1);
    this.buckets = genBuckets(this.sand, this.N, counts, this.GW, this.GH, diff.empty ?? 3, this.rng);
    this.rebuildOcc();
    this.moves = 0;
    this.history = [];
    this.fx = [];
    this.state = 'play';
    this.tick = 0;

    this.pic = document.createElement('canvas');
    this.pic.width = this.pic.height = this.N;
    this.pctx = this.pic.getContext('2d');
    this.img = this.pctx.createImageData(this.N, this.N);

    this.cv = new Canvas(stage, () => this.layout());
    this.layout();
    const c = this.cv.canvas;
    this.h = {
      down: (e) => this.down(e),
      move: (e) => this.move(e),
      up: (e) => this.up(e),
    };
    c.addEventListener('pointerdown', this.h.down);
    c.addEventListener('pointermove', this.h.move);
    c.addEventListener('pointerup', this.h.up);
    c.addEventListener('pointercancel', this.h.up);
    this.last = performance.now();
    this.frame = (t) => this.loop(t);
    this.raf = requestAnimationFrame(this.frame);
  }

  rebuildOcc() {
    this.occ = new Array(this.GW * this.GH).fill(null);
    for (const b of this.buckets) for (const [dx, dy] of b.cells) this.occ[(b.y + dy) * this.GW + b.x + dx] = b;
  }

  layout() {
    const { W, H } = this.cv;
    let S = Math.min(W - 24, H * 0.52);
    let ch = (S / this.GW) * 0.74;
    const need = 16 + S + 10 + ch * this.GH + 12;
    if (need > H) { const k = (H - 38) / (S + ch * this.GH); S *= k; ch *= k; }
    this.S = S;
    this.cell = S / this.N;
    this.cw = S / this.GW;
    this.ch = ch;
    this.sx = (W - S) / 2;
    this.sy = 16;
    this.gx = this.sx;
    this.gy = this.sy + S + 10;
  }

  canMove(b, dx, dy) {
    return b.cells.every(([cx, cy]) => {
      const nx = b.x + cx + dx, ny = b.y + cy + dy;
      if (nx < 0 || ny < 0 || nx >= this.GW || ny >= this.GH) return false;
      const o = this.occ[ny * this.GW + nx];
      return !o || o === b;
    });
  }

  tryMove(b, dx, dy) {
    if (!this.canMove(b, dx, dy)) return false;
    b.x += dx; b.y += dy;
    this.rebuildOcc();
    return true;
  }

  snapshot() {
    return {
      sand: this.sand.slice(),
      buckets: this.buckets.map((b) => ({ ...b })),
      left: this.left,
      moves: this.moves,
    };
  }

  undo() {
    if (this.state !== 'play' || !this.history.length) return;
    const s = this.history.pop();
    this.sand = s.sand;
    this.buckets = s.buckets;
    this.left = s.left;
    this.moves = s.moves;
    this.drag = null;
    this.rebuildOcc();
    this.cb.onMoves?.(this.moves);
  }

  down(e) {
    if (this.state !== 'play') return;
    const p = this.cv.pos(e);
    const gx = Math.floor((p.x - this.gx) / this.cw), gy = Math.floor((p.y - this.gy) / this.ch);
    if (gx < 0 || gy < 0 || gx >= this.GW || gy >= this.GH) return;
    const b = this.occ[gy * this.GW + gx];
    if (!b) return;
    this.drag = { b, sx: p.x, sy: p.y, ox: b.x, oy: b.y, axis: null, snap: this.snapshot() };
    this.cv.canvas.setPointerCapture?.(e.pointerId);
  }

  move(e) {
    const d = this.drag;
    if (!d) return;
    const p = this.cv.pos(e);
    const dx = (p.x - d.sx) / this.cw, dy = (p.y - d.sy) / this.ch;
    const b = d.b;
    if (b.x === d.ox && b.y === d.oy && Math.abs(dx) < 0.3 && Math.abs(dy) < 0.3) { d.axis = null; return; }
    if (!d.axis) d.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    const want = Math.round(d.axis === 'x' ? dx : dy);
    let cur = d.axis === 'x' ? b.x - d.ox : b.y - d.oy;
    const ux = d.axis === 'x' ? 1 : 0, uy = d.axis === 'y' ? 1 : 0;
    while (cur < want && this.tryMove(b, ux, uy)) cur++;
    while (cur > want && this.tryMove(b, -ux, -uy)) cur--;
  }

  up(e) {
    if (!this.drag) return;
    if (e?.type === 'pointerup') this.move(e); // a quick flick may send no move events
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    if (d.b.x !== d.ox || d.b.y !== d.oy) this.commitMove(d.snap);
  }

  commitMove(snap) {
    this.moves++;
    this.history.push(snap);
    if (this.history.length > 200) this.history.shift();
    this.cb.onMoves?.(this.moves);
    vibrate(6);
  }

  step() {
    const { N } = this;
    const a = this.sand;
    const flip = this.tick & 1;
    for (let y = N - 2; y >= 0; y--) {
      for (let k = 0; k < N; k++) {
        const x = flip ? k : N - 1 - k;
        if (a[y * N + x] === EMPTY) continue;
        fall(a, N, x, y, this.rng() < 0.5 ? -1 : 1);
      }
    }
  }

  drain() {
    const { N, GW } = this;
    const a = this.sand;
    const row = (N - 1) * N;
    for (let x = 0; x < N; x++) {
      const v = a[row + x];
      if (v === EMPTY) continue;
      const b = this.occ[Math.floor((x * GW) / N)];
      if (!b || b.color !== v || b.cap <= 0) continue;
      a[row + x] = EMPTY;
      b.cap--;
      b.bump = 0.12;
      this.left--;
      if (b.cap === 0) this.popBucket(b);
    }
    if (this.left === 0 && this.state === 'play') {
      this.state = 'won';
      vibrate([20, 40, 20]);
      setTimeout(() => this.cb.onWin(), 900);
    }
  }

  popBucket(b) {
    this.buckets = this.buckets.filter((o) => o !== b);
    if (this.drag?.b === b) {
      const d = this.drag;
      this.drag = null;
      if (b.x !== d.ox || b.y !== d.oy) this.commitMove(d.snap);
    }
    this.rebuildOcc();
    const cx = this.gx + (b.x + 0.5) * this.cw, cy = this.gy + (b.y + 0.5) * this.ch;
    this.fx.push({ x: cx, y: cy, col: this.pal[b.color], t: 0, life: 0.45, cells: b.cells, bx: b.x, by: b.y });
    vibrate(25);
  }

  loop(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.state === 'play') {
      this.tick++;
      this.step();
      this.step();
      this.drain();
    }
    this.draw(dt);
    this.raf = requestAnimationFrame(this.frame);
  }

  drawBucketShape(ctx, cells, ox, oy, col, alpha = 1, scale = 1) {
    const { cw, ch } = this;
    const pad = 5;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (scale !== 1) {
      const xs = cells.map(([x]) => x), ys = cells.map(([, y]) => y);
      const cx = ox + ((Math.min(...xs) + Math.max(...xs) + 1) / 2) * cw;
      const cy = oy + ((Math.min(...ys) + Math.max(...ys) + 1) / 2) * ch;
      ctx.translate(cx, cy); ctx.scale(scale, scale); ctx.translate(-cx, -cy);
    }
    const set = new Set(cells.map(([x, y]) => x + ',' + y));
    ctx.fillStyle = rgb(shade(col, 0.72));
    for (const [x, y] of cells) {
      roundRect(ctx, ox + x * cw + pad, oy + y * ch + pad + 3, cw - pad * 2, ch - pad * 2, 10); ctx.fill();
    }
    ctx.fillStyle = rgb(col);
    for (const [x, y] of cells) {
      roundRect(ctx, ox + x * cw + pad, oy + y * ch + pad, cw - pad * 2, ch - pad * 2, 10); ctx.fill();
      const j = pad + 10; // covers the gap plus the rounded corners on both sides
      if (set.has(x + 1 + ',' + y)) ctx.fillRect(ox + (x + 1) * cw - j, oy + y * ch + pad, j * 2, ch - pad * 2);
      if (set.has(x + ',' + (y + 1))) ctx.fillRect(ox + x * cw + pad, oy + (y + 1) * ch - j, cw - pad * 2, j * 2);
      if (set.has(x + 1 + ',' + y) && set.has(x + ',' + (y + 1)) && set.has(x + 1 + ',' + (y + 1))) {
        ctx.fillRect(ox + (x + 1) * cw - j, oy + (y + 1) * ch - j, j * 2, j * 2);
      }
    }
    // bucket opening along the top edge of each top cell
    ctx.fillStyle = rgb(shade(col, 0.6));
    for (const [x, y] of cells) {
      if (set.has(x + ',' + (y - 1))) continue;
      roundRect(ctx, ox + x * cw + pad + 6, oy + y * ch + pad + 4, cw - pad * 2 - 12, 7, 3.5); ctx.fill();
    }
    ctx.restore();
  }

  draw(dt) {
    const { ctx, W, H } = this.cv;
    const { N, sx, sy, S, gx, gy, cw, ch, GW, GH } = this;
    ctx.clearRect(0, 0, W, H);

    // sand
    const d = this.img.data;
    for (let i = 0; i < N * N; i++) {
      const v = this.sand[i];
      if (v === EMPTY) { d[i * 4 + 3] = 0; continue; }
      const c = this.pal[v];
      d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255;
    }
    this.pctx.putImageData(this.img, 0, 0);
    ctx.fillStyle = '#221a17';
    roundRect(ctx, sx - 6, sy - 6, S + 12, S + 12, 12); ctx.fill();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.pic, sx, sy, S, S);

    // grid
    ctx.fillStyle = '#2f2521';
    roundRect(ctx, gx - 6, gy - 4, GW * cw + 12, GH * ch + 10, 12); ctx.fill();
    for (let y = 0; y < GH; y++) {
      for (let x = 0; x < GW; x++) {
        ctx.fillStyle = y === 0 ? '#3d302a' : '#382c27';
        roundRect(ctx, gx + x * cw + 4, gy + y * ch + 4, cw - 8, ch - 8, 9); ctx.fill();
      }
    }

    // buckets (display position eases toward grid position)
    const ease = Math.min(1, dt * 22);
    for (const b of this.buckets) {
      b.vx += (b.x - b.vx) * ease;
      b.vy += (b.y - b.vy) * ease;
      b.bump = Math.max(0, b.bump - dt);
      const ox = gx + b.vx * cw, oy = gy + b.vy * ch;
      const lifted = this.drag?.b === b;
      this.drawBucketShape(ctx, b.cells, ox, oy - (lifted ? 3 : 0), this.pal[b.color], 1, 1 + b.bump * 0.5 + (lifted ? 0.03 : 0));
      const [lx, ly] = b.cells.reduce((m, c) => (c[1] < m[1] || (c[1] === m[1] && c[0] < m[0]) ? c : m));
      ctx.font = `800 ${Math.round(Math.min(cw, ch) * 0.36)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = textOn(this.pal[b.color]);
      ctx.fillText(b.cap, ox + (lx + 0.5) * cw, oy + (ly + 0.58) * ch - (lifted ? 3 : 0));
    }

    // popped buckets
    this.fx = this.fx.filter((f) => (f.t += dt) < f.life);
    for (const f of this.fx) {
      const k = f.t / f.life;
      this.drawBucketShape(ctx, f.cells, gx + f.bx * cw, gy + f.by * ch, f.col, 1 - k, 1 + k * 0.35);
    }
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.cv.destroy();
  }
}
