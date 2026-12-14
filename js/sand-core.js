// The rules of Sand Buckets, shared by the game, its background worker and the dev tools.
// Everything here is deterministic: the same moves on the same sand always give the same result,
// so the solver's plans and the player's game never drift apart.
//
// A sand byte is EMPTY, or a colour (low 4 bits) plus 16 * tone (a per-grain shade that only
// the renderer cares about; it travels with the grain so falling sand keeps its texture).
// Sand drains only when a move ends (the player lets go), then settles completely.

import { EMPTY, mulberry32 } from './util.js';

export const BOX = -1; // colour of a gift box: slides like a bucket, never drains

const BUCKET_SHAPES = {
  1: [[[0, 0]]],
  2: [[[0, 0], [1, 0]], [[0, 0], [0, 1]]],
  3: [
    [[0, 0], [1, 0], [0, 1]], [[0, 0], [1, 0], [1, 1]],
    [[0, 0], [0, 1], [1, 1]], [[1, 0], [0, 1], [1, 1]],
    [[0, 0], [1, 0], [2, 0]], [[0, 0], [0, 1], [0, 2]],
  ],
};
const DIRS = [[0, -1], [1, 0], [-1, 0], [0, 1]];

// A rock: never falls, never drains, and sand rests on it.
export const ROCK = 254;
// Wet sand: this bit on a grain. Wet grains stick to wet neighbours (up, down, left, right)
// and a whole clump drops one row at a time, only once nothing is under any part of it.
// Worlds only look for clumps when w.wet is set.
export const WET = 0x40;

export function makeWorld(N, GW, GH, spread = 1) {
  const col = new Uint8Array(N);
  for (let x = 0; x < N; x++) col[x] = Math.floor((x * GW) / N);
  return { N, GW, GH, spread: Math.max(1, spread | 0), col };
}

// ---- Sand --------------------------------------------------------------------------

// Moves the grain at (x, y) one row down if it can: straight down, or sliding up to `spread`
// cells sideways along open cells first. Returns true if it moved.
function fall(a, N, x, y, d, spread) {
  const i = y * N + x, b = i + N;
  if (a[b] === EMPTY) { a[b] = a[i]; a[i] = EMPTY; return true; }
  for (let t = 0, s = d; t < 2; t++, s = -s) {
    for (let k = 1; k <= spread; k++) {
      const nx = x + s * k;
      if (nx < 0 || nx >= N) break;
      if (k > 1 && a[i + s * (k - 1)] !== EMPTY) break; // the path along the row must be open
      if (a[b + s * k] !== EMPTY) continue;
      // Reserve the gap for a dry grain directly above, even if we scan it last.
      // Rocks and wet clumps don't take individual falls.
      const above = a[i + s * k];
      if (above !== EMPTY && above !== ROCK && !(above & WET)) break;
      a[b + s * k] = a[i]; a[i] = EMPTY; return true;
    }
  }
  return false;
}

/** One gravity pass: every grain that can drop does, by one row. Returns true if any moved. */
export function gravity(w, a, it) {
  const { N, spread } = w;
  let moved = false;
  for (let y = N - 2; y >= 0; y--) {
    const flip = (y + it) & 1, row = y * N;
    for (let k = 0; k < N; k++) {
      const x = flip ? k : N - 1 - k;
      if (a[row + x] === EMPTY || a[row + x] === ROCK || a[row + x] & WET) continue;
      if (fall(a, N, x, y, (x + it) & 1 ? 1 : -1, spread)) moved = true;
    }
  }
  if (w.wet && dropClumps(w, a)) moved = true;
  return moved;
}

/** Drops every wet clump with nothing under it by one row. Returns true if any dropped. */
function dropClumps(w, a) {
  const N = w.N, label = new Int32Array(N * N).fill(-1);
  let moved = false, id = 0;
  const wet = (k) => a[k] !== EMPTY && a[k] !== ROCK && a[k] & WET;
  for (let k = N * N - 1; k >= 0; k--) {
    if (!wet(k) || label[k] >= 0) continue;
    // gather the clump
    const cells = [k];
    label[k] = id;
    for (let q = 0; q < cells.length; q++) {
      const c = cells[q], x = c % N;
      for (const n of [c - N, c + N, x > 0 ? c - 1 : -1, x < N - 1 ? c + 1 : -1]) {
        if (n >= 0 && n < N * N && label[n] < 0 && wet(n)) { label[n] = id; cells.push(n); }
      }
    }
    // Free to drop only if every cell has room below, or more of its own clump. Dry grains
    // caught between two parts of the clump ride along with it.
    const riders = [];
    const free = cells.every((c) => {
      const b = c + N;
      if (b >= N * N) return false;
      if (a[b] === EMPTY || label[b] === id) return true;
      let j = b;
      while (j < N * N && a[j] !== EMPTY && a[j] !== ROCK && !(a[j] & WET)) j += N;
      if (j >= N * N || label[j] !== id) return false;
      for (let r = b; r < j; r += N) riders.push(r);
      return true;
    });
    if (free) {
      const all = [...new Set([...cells, ...riders])].sort((p, q) => q - p); // bottom first
      for (const c of all) { a[c + N] = a[c]; a[c] = EMPTY; label[c] = -1; }
      moved = true;
    }
    id++;
  }
  return moved;
}

/** For each grid column, a bitmask of the colours resting on it. */
export function bottomMasks(w, sand) {
  if (w.gates) return w.gates;
  const m = new Int32Array(w.GW), row = (w.N - 1) * w.N;
  for (let x = 0; x < w.N; x++) {
    const v = sand[row + x];
    if (v !== EMPTY) m[w.col[x]] |= 1 << (v & 15);
  }
  return m;
}

/** Would bucket b, standing at (x, y), start draining? */
export function drainsAt(mask, b, x, y) {
  if (b.color === BOX) return false;
  for (const [dx, dy] of b.cells) if (y + dy === 0 && (mask[x + dx] >> b.color) & 1) return true;
  return false;
}

/**
 * Lets the sand fall and the top-row buckets drain until nothing changes. Mutates `sand` and
 * the buckets' `cap`; returns the pieces still standing. onPass(events) runs after every pass
 * with a flat [sandX, bucketId, ...] list of the grains drained in it (for the animation).
 */
export function resolve(w, sand, pieces, onPass) {
  const { N, GW } = w;
  // The generator uses ordinary gravity to budget real grains. In play each
  // gate can draw its colour from anywhere, so no other pour can bury it.
  if (w.gates) {
    for (const b of pieces) {
      if (!drainsAt(w.gates, b, b.x, b.y)) continue;
      const [dx] = b.cells.find(([x,y]) => !b.y && !y && (w.gates[b.x+x] & (1 << b.color)));
      const g = b.x + dx;
      const outlet = w.col.indexOf(g);
      const width = w.col.lastIndexOf(g) - outlet + 1;
      const batch = Math.max(2, Math.ceil(b.cap / 32));
      while (b.cap) {
        const events = [];
        // Prefer the lowest grains nearest this chute.
        for (let y = N-1; y >= 0 && b.cap && events.length < batch*2; y--) {
          for (let r = 0; r < N && b.cap && events.length < batch*2; r++) {
            const x = (outlet + Math.ceil(r/2) * (r%2 ? 1 : -1) + N) % N;
            const i = y*N+x;
            if (sand[i] === EMPTY || (sand[i] & 15) !== b.color) continue;
            sand[i] = EMPTY;
            b.cap--;
            events.push(outlet + (x % width), b.id);
          }
        }
        if (!events.length) throw Error('Insufficient reserved sand');
        gravity(w,sand,b.cap);
        onPass?.(events);
      }
    }
    for (let i = 0; gravity(w,sand,i); i++) onPass?.([]);
    return pieces.filter(b => b.color === BOX || b.cap > 0);
  }
  const top = new Array(GW).fill(null);
  for (const b of pieces) {
    if (b.color === BOX) continue;
    for (const [dx, dy] of b.cells) if (b.y + dy === 0) top[b.x + dx] = b;
  }
  const row = (N - 1) * N;
  for (let it = 0; ; it++) {
    let changed = gravity(w, sand, it);
    const ev = onPass ? [] : null;
    for (let x = 0; x < N; x++) {
      const v = sand[row + x];
      if (v === EMPTY) continue;
      const b = top[w.col[x]];
      if (!b || b.color !== (v & 15)) continue;
      sand[row + x] = EMPTY;
      b.cap--;
      changed = true;
      ev?.push(x, b.id);
      if (b.cap === 0) for (let g = 0; g < GW; g++) if (top[g] === b) top[g] = null;
    }
    onPass?.(ev);
    if (!changed) break;
  }
  return pieces.filter((b) => b.color === BOX || b.cap > 0);
}

function hashSand(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s[i] & 15; h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// ---- Solver ------------------------------------------------------------------------
// A move is one drag: one piece, one direction, any distance (exactly what the player does).
// A* search on (drags so far + buckets still to fill) finds the fewest drags; a greedy search on
// sand left is the fallback for long puzzles. Both explore every reachable state eventually, so
// "stuck" is a proof.

// Identical pieces (same colour, load and shape) are interchangeable, so states are keyed by kind.
const kindOf = (b) => `${b.color}.${b.color === BOX ? 0 : b.cap}.${b.cells.join(';')}`;

function sigOf(bs, sand) {
  return bs.filter((b) => b.color !== BOX).map((b) => `${b.color}.${b.cap}`).sort().join(',') + '/' + hashSand(sand);
}

function search(w, sand, buckets, maxNodes, greedy) {
  const { GW, GH } = w;
  const clone = (b) => ({ id: b.id, color: b.color, cap: b.cap, cells: b.cells, x: b.x, y: b.y });
  const goal = (bs) => bs.every((b) => b.color === BOX);
  const leftOf = (bs) => bs.reduce((a, b) => a + (b.color === BOX ? 0 : b.cap), 0);
  const remOf = (bs) => bs.reduce((a, b) => a + (b.color === BOX ? 0 : 1), 0);
  // Kinds become small numbers so a state key is a short string of (kind, cell) codes.
  const kinds = new Map();
  const kindId = (b) => {
    const k = kindOf(b);
    if (!kinds.has(k)) kinds.set(k, kinds.size);
    return kinds.get(k);
  };
  const codes = [];
  const posKey = (n) => {
    codes.length = 0;
    for (const b of n.bs) codes.push(((b.k ??= kindId(b)) << 7) | (b.y * GW + b.x));
    codes.sort((a, b) => a - b);
    return n.sig + '|' + String.fromCharCode(...codes);
  };
  const start = { sand, bs: buckets.map(clone), mask: bottomMasks(w, sand), depth: 0, prev: null, move: null, drained: true };
  start.sig = sigOf(start.bs, sand);
  start.left = leftOf(start.bs);
  start.rem = remOf(start.bs);
  const pathOf = (n) => {
    const p = [];
    for (; n.prev; n = n.prev) p.unshift(n.move);
    return p;
  };
  if (goal(start.bs)) return { path: [], drags: 0, optimal: true };

  // binary heap: A* on drags + buckets left, or greedy on sand left
  const heap = [start];
  const less = greedy
    ? (a, b) => a.left < b.left || (a.left === b.left && a.depth < b.depth)
    : (a, b) => {
      const fa = a.depth + a.rem, fb = b.depth + b.rem;
      return fa < fb || (fa === fb && (a.rem < b.rem || (a.rem === b.rem && a.left < b.left)));
    };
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

  const seen = new Set([posKey(start)]);
  const occ = new Int16Array(GW * GH);
  // The same drain is often reached from many arrangements of the other pieces; settle it once.
  const settled = new Map();
  const drainKey = (sig, bs) => {
    let k = sig + '#';
    for (const b of bs) if (b.color !== BOX && b.cells.some(([, cy]) => b.y + cy === 0)) k += `${b.id}.${b.cap}@${b.x},${b.y};`;
    return k;
  };
  let nodes = 0;
  while (heap.length) {
    if (++nodes > maxNodes) return { unknown: true };
    const cur = pop();
    if (!greedy && goal(cur.bs)) return { path: pathOf(cur), drags: cur.depth, optimal: true, nodes };
    occ.fill(-1);
    cur.bs.forEach((b, i) => { for (const [dx, dy] of b.cells) occ[(b.y + dy) * GW + b.x + dx] = i; });
    const lm = cur.move;
    for (let i = 0; i < cur.bs.length; i++) {
      const b = cur.bs[i];
      for (const [mx, my] of DIRS) {
        // Moving the same piece along the same line again is never better than one longer drag.
        if (lm && !cur.drained && lm.id === b.id && (lm.dx !== 0) === (mx !== 0)) continue;
        for (let n = 1; ; n++) {
          const nx = b.x + mx * n, ny = b.y + my * n;
          let fits = true;
          for (const [cx, cy] of b.cells) {
            const x = nx + cx, y = ny + cy;
            if (x < 0 || y < 0 || x >= GW || y >= GH) { fits = false; break; }
            const o = occ[y * GW + x];
            if (o !== -1 && o !== i) { fits = false; break; }
          }
          if (!fits) break;
          let child;
          if (w.gates && drainsAt(cur.mask,b,nx,ny)) {
            const left = cur.bs.filter(o => o !== b);
            child = { sand, bs:left, mask:w.gates, sig:'', left:leftOf(left), rem:remOf(left), drained:true };
          } else if (drainsAt(cur.mask, b, nx, ny)) {
            const bs2 = cur.bs.map((o) => (o === b ? { ...clone(o), x: nx, y: ny } : clone(o)));
            const dk = drainKey(cur.sig, bs2);
            // Only the top-row buckets take part in a drain, so only their loads are cached.
            let res = settled.get(dk);
            if (!res) {
              const s2 = cur.sand.slice();
              const top = bs2.filter((o) => o.color !== BOX && o.cells.some(([, cy]) => o.y + cy === 0)).map(clone);
              resolve(w, s2, top);
              res = { sand: s2, caps: new Map(top.map((o) => [o.id, o.cap])), mask: bottomMasks(w, s2), hash: null };
              settled.set(dk, res);
            }
            const left = bs2.filter((o) => {
              if (!res.caps.has(o.id)) return true;
              o.cap = res.caps.get(o.id);
              o.k = undefined;
              return o.cap > 0;
            });
            child = { sand: res.sand, bs: left, mask: res.mask, sig: sigOf(left, res.sand), left: leftOf(left), rem: remOf(left), drained: true };
          } else {
            const bs2 = cur.bs.slice();
            bs2[i] = { ...b, x: nx, y: ny };
            child = { sand: cur.sand, bs: bs2, mask: cur.mask, sig: cur.sig, left: cur.left, rem: cur.rem, drained: false };
          }
          const k = posKey(child);
          if (seen.has(k)) continue;
          seen.add(k);
          child.prev = cur;
          child.depth = cur.depth + 1;
          child.move = { id: b.id, dx: mx, dy: my, n };
          if (greedy && goal(child.bs)) return { path: pathOf(child), drags: child.depth, optimal: false, nodes };
          push(child);
        }
      }
    }
  }
  return { stuck: true, nodes };
}

/** Fewest-drags solution, or a greedy one if that takes too long. { path, drags } | { stuck } | { unknown } */
export function solve(w, sand, buckets, { maxNodes = 20000, greedy = true } = {}) {
  const r = search(w, sand, buckets, maxNodes, false);
  if (!r.unknown || !greedy) return r;
  return search(w, sand, buckets, maxNodes * 2, true);
}

// ---- Wave generation ---------------------------------------------------------------
// A wave is built from its own solution: lay out coloured buckets and gift boxes, then route the
// buckets one by one to a spot where they drain, letting the sand run as it goes. Each bucket's
// size is whatever it drained on the way, so the wave is solvable by construction; the A*
// solver then measures how short the best solution really is.

function shuffle(a, rng) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Colours worth a bucket now: what rests on the floor counts most, then what sits just above it
// (a bucket for that can follow once the floor colour is drained).
function floorColors(w, sand, colors) {
  const { N } = w;
  const weight = new Array(colors).fill(0);
  const rows = Math.max(3, Math.round(N * 0.4));
  for (let y = N - 1, seen = 0; y >= 0 && seen < rows; y--) {
    let any = false;
    const f = y === N - 1 ? 3 : Math.max(0.15, 1 - seen / rows);
    for (let x = 0; x < N; x++) {
      const v = sand[y * N + x];
      if (v === EMPTY) continue;
      any = true;
      weight[v & 15] += f;
    }
    if (any) seen++;
  }
  return weight;
}

// One random packing of buckets (colours only for now) and gift boxes, or null.
function layoutAttempt(w, colorsWanted, empty, rng, mask) {
  const { GW, GH } = w;
  const area = GW * GH - empty;
  const specs = colorsWanted.map((color) => ({ color, size: rng() < 0.35 ? 1 : rng() < 0.75 ? 2 : 3 }));
  let cells = specs.reduce((a, b) => a + b.size, 0);
  for (let i = 0; cells > area * 0.6 && i < specs.length * 3; i++) {
    const sp = specs[i % specs.length];
    if (sp.size > 1) { sp.size--; cells--; }
  }
  if (cells > area) return null;
  const pieces = specs.map((sp) => {
    const opts = BUCKET_SHAPES[sp.size];
    return { color: sp.color, cells: opts[Math.floor(rng() * opts.length)] };
  });
  let rem = area - cells;
  while (rem > 0) {
    const r = rng();
    const shape = rem >= 4 && r < 0.2 ? [[0, 0], [1, 0], [0, 1], [1, 1]]
      : rem >= 2 && r < 0.75 ? (rng() < 0.5 ? [[0, 0], [1, 0]] : [[0, 0], [0, 1]])
        : [[0, 0]];
    pieces.push({ color: BOX, cells: shape });
    rem -= shape.length;
  }

  // Fill the grid cell by cell: each first-free cell gets a piece or is left empty.
  const occ = new Array(GW * GH).fill(-1);
  const used = new Array(pieces.length).fill(false);
  let emptiesLeft = empty, placed = 0, steps = 0;
  const fits = (pc, x, y) => pc.cells.every(([dx, dy]) => {
    const nx = x + dx, ny = y + dy;
    return nx >= 0 && ny >= 0 && nx < GW && ny < GH && occ[ny * GW + nx] === -1;
  });
  const set = (pc, x, y, v) => pc.cells.forEach(([dx, dy]) => (occ[(y + dy) * GW + x + dx] = v));
  const order = shuffle(pieces.map((_, i) => i), rng);
  const fill = () => {
    if (placed === pieces.length) return true;
    if (++steps > 20000) return false;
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
    if (rng() < empty / (GW * GH) && tryEmpty()) return true;
    for (const i of order) {
      if (used[i]) continue;
      const pc = pieces[i];
      for (const [ax, ay] of pc.cells) {
        const x = cx - ax, y = cy - ay;
        if (!fits(pc, x, y)) continue;
        if (pc.color !== BOX && drainsAt(mask, pc, x, y)) continue; // nothing drains before the first move
        set(pc, x, y, i); used[i] = true; placed++;
        pc.x = x; pc.y = y;
        if (fill()) return true;
        set(pc, x, y, -1); used[i] = false; placed--;
      }
    }
    return tryEmpty();
  };
  if (!fill()) return null;
  return pieces.map((pc, id) => ({ id, color: pc.color, cap: 0, cells: pc.cells, x: pc.x, y: pc.y }));
}

// Shortest drags that bring bucket \`id\` to a spot where it drains, without making any other
// bucket drain on the way. Returns the end states at the smallest depth: [{ bs, moves }].
function route(w, bs0, id, mask, maxNodes = 4000) {
  const { GW, GH } = w;
  const key = (bs) => bs.map((b) => String.fromCharCode(48 + b.y * GW + b.x)).join('');
  const seen = new Set([key(bs0)]);
  let level = [{ bs: bs0, moves: [] }];
  const occ = new Int16Array(GW * GH);
  let nodes = 0;
  for (let depth = 0; depth < 8 && level.length; depth++) {
    const next = [], goals = [];
    for (const cur of level) {
      if (++nodes > maxNodes) return goals.length ? goals : null;
      occ.fill(-1);
      cur.bs.forEach((b, i) => { for (const [dx, dy] of b.cells) occ[(b.y + dy) * GW + b.x + dx] = i; });
      const lm = cur.moves[cur.moves.length - 1];
      cur.bs.forEach((b, i) => {
        for (const [mx, my] of DIRS) {
          if (lm && lm.id === b.id && (lm.dx !== 0) === (mx !== 0)) continue;
          for (let n = 1; ; n++) {
            const nx = b.x + mx * n, ny = b.y + my * n;
            let fits = true;
            for (const [cx, cy] of b.cells) {
              const x = nx + cx, y = ny + cy;
              if (x < 0 || y < 0 || x >= GW || y >= GH) { fits = false; break; }
              const o = occ[y * GW + x];
              if (o !== -1 && o !== i) { fits = false; break; }
            }
            if (!fits) break;
            const drains = drainsAt(mask, b, nx, ny);
            if (drains && b.id !== id) continue; // would spill another bucket early
            const bs = cur.bs.slice();
            bs[i] = { ...b, x: nx, y: ny };
            const k = key(bs);
            if (seen.has(k)) continue;
            seen.add(k);
            const moves = [...cur.moves, { id: b.id, dx: mx, dy: my, n }];
            if (drains) goals.push({ bs, moves });
            else next.push({ bs, moves });
          }
        }
      });
    }
    if (goals.length) return goals;
    level = next;
  }
  return null;
}

// Plays the wave forward from a layout, choosing where each bucket drains. Sets every bucket's
// cap to what it drained and returns the solution, or null if some bucket can't be served.
function construct(w, sand0, layout, rng, minRun) {
  let sand = sand0.slice();
  let bs = layout.map((b) => ({ ...b, cap: b.color === BOX ? 0 : 1e9 }));
  const caps = new Map();
  const gates = new Int32Array(w.GW);
  const path = [];
  let drained = 0;
  // Serve buckets in an order the sand allows: only colours resting on some floor can drain now.
  for (let todo = layout.filter((b) => b.color !== BOX).map((b) => b.id); todo.length;) {
    const mask = bottomMasks(w, sand);
    const ready = shuffle(todo.filter((id) => {
      const b = bs.find((o) => o.id === id);
      return b && mask.some((m) => (m >> b.color) & 1);
    }), rng);
    let best = null;
    for (const id of ready) {
      const ends = route(w, bs, id, mask);
      if (!ends) continue;
      for (const end of ends.slice(0, 12)) {
        const s2 = sand.slice();
        const b2 = end.bs.map((b) => ({ ...b }));
        resolve(w, s2, b2);
        const got = new Map();
        for (const b of b2) if (b.color !== BOX && b.cap < 1e9) got.set(b.id, 1e9 - b.cap);
        if ((got.get(id) ?? 0) < minRun) continue;
        if ([...got.values()].some((d) => d < minRun)) continue; // no tiny accidental fills
        const total = [...got.values()].reduce((x, y) => x + y, 0);
        const score = total * (0.75 + rng() * 0.5) - end.moves.length * 8;
        if (!best || score > best.score) best = { end, s2, got, total, score };
      }
      if (best) break;
    }
    if (!best) return null;
    sand = best.s2;
    path.push(...best.end.moves);
    drained += best.total;
    for (const [bid, d] of best.got) {
      caps.set(bid,d);
      const b = best.end.bs.find(o => o.id === bid);
      const cols = b.cells.filter(([,y]) => b.y+y === 0).map(([x]) => b.x+x);
      const g = cols.find(x => mask[x] & (1 << b.color)) ?? cols[0];
      gates[g] |= 1 << b.color;
    }
    bs = best.end.bs.filter((b) => !best.got.has(b.id));
    todo = todo.filter((id) => !best.got.has(id));
  }
  const buckets = layout.map((b) => ({ ...b, cap: b.color === BOX ? 0 : caps.get(b.id) }));
  if (buckets.some(b => drainsAt(gates,b,b.x,b.y))) return null;
  // A shared gate can serve a bucket earlier. Its later moves are then redundant.
  const projected = projectPath(gates,buckets,path);
  return { buckets, path:projected, drained, gates };
}

// Removing a bucket only frees space. Skip its future slides, including
// those of any other bucket that reaches a fixed gate early.
export function projectPath(gates,buckets,path) {
  const pending = buckets.map(b => ({...b}));
  return path.filter(m => {
    const b = pending.find(o => o.id === m.id);
    if (!b) return false;
    b.x += m.dx*m.n; b.y += m.dy*m.n;
    if (drainsAt(gates,b,b.x,b.y)) pending.splice(pending.indexOf(b),1);
    return true;
  });
}

// Higher is better: a solution length inside the target range, using many different pieces.
function scoreOf(path, optimal, bs, par, drained, total) {
  const moved = new Set(path.map((m) => m.id));
  const boxes = bs.filter((b) => b.color === BOX && moved.has(b.id)).length;
  const d = path.length;
  const len = d < par[0] ? d - (par[0] - d) * 1.5 : d <= par[1] ? d + 4 : par[1] - (d - par[1]) * 2;
  return len + moved.size * 0.3 + Math.min(boxes, 2) * 0.5 + (drained / total) * 28 + (optimal ? 0 : -1);
}

/**
 * Builds one wave: { buckets, par, path, drains } or null.
 * spec: { buckets: [min, max], empty, par: [min, max], tries, nodes, budget, minRun }
 */
export function makeWave({ N, GW, GH, spread, sand, colors, spec, seed }) {
  const w = makeWorld(N, GW, GH, spread);
  const rng = mulberry32(seed);
  const mask = bottomMasks(w, sand);
  const t0 = Date.now();
  const budget = spec.budget ?? 1500;
  const weight = floorColors(w, sand, colors);
  let total = 0;
  for (const v of sand) if (v !== EMPTY) total++;
  if (!total) return null;
  const pickColor = (taken) => {
    const wts = weight.map((x, c) => x * Math.pow(0.55, taken.filter((t) => t === c).length));
    let r = rng() * wts.reduce((x, y) => x + y, 0);
    for (let c = 0; c < colors; c++) if ((r -= wts[c]) <= 0 && wts[c] > 0) return c;
    return weight.findIndex((x) => x > 0);
  };
  const [lo, hi] = spec.buckets ?? [3, 5];
  const minRun = spec.minRun ?? Math.max(5, Math.round(N * 0.2));
  let best = null;
  const tries = spec.tries ?? 60;
  // If nothing works, loosen up: smaller runs allowed, fewer buckets, more room.
  for (let t = 0; t < tries * 3; t++) {
    if (Date.now() - t0 > budget && best) break;
    if (t === tries * 3 - 1 || Date.now() - t0 > budget * 4) { if (best) break; }
    const relax = Math.min(2, Math.floor(t / tries));
    if (relax && best) break;
    const kHi = Math.max(1, hi - relax), kLo = Math.max(1, Math.min(kHi, lo - relax));
    const k = kLo + Math.floor(rng() * (kHi - kLo + 1));
    const cols = [];
    for (let i = 0; i < k; i++) cols.push(pickColor(cols));
    const layout = layoutAttempt(w, cols, (spec.empty ?? 4) + relax + (t % 3 === 2 ? 1 : 0), rng, mask);
    if (!layout) continue;
    const run = Math.max(2, Math.round(Math.min(minRun, Math.ceil(total / 20)) / (1 + relax)));
    const built = construct(w, sand, layout, rng, run);
    if (!built) continue;
    // Is there a shorter way? Measure the real par (fall back to the built path).
    const r = solve({...w, gates:built.gates}, sand, built.buckets, { maxNodes: spec.nodes ?? 3000, greedy: false });
    const path = r.path && r.path.length <= built.path.length ? r.path : built.path;
    if (path.length < 2) continue;
    const score = scoreOf(path, !!r.path, built.buckets, spec.par, built.drained, total);
    if (!best || score > best.score) best = { gates:built.gates, buckets: built.buckets, path, score, drains: built.drained };
    if (path.length >= spec.par[0] && path.length <= spec.par[1] && t >= (spec.settle ?? 5)) break;
  }
  return best && { gates:best.gates, buckets: best.buckets, par: best.path.length, path: best.path, drains: best.drains, ms: Date.now() - t0 };
}

/** Entry point for the worker (and the same-thread fallback). */
export function work(kind, a) {
  if (kind === 'wave') return makeWave(a);
  if (kind === 'solve') return solve({...makeWorld(a.N, a.GW, a.GH, a.spread), gates:a.gates}, a.sand, a.buckets, { maxNodes: a.maxNodes });
  return null;
}
