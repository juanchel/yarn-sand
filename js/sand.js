// Sand Buckets: a sand picture rests on a sliding-block grid. Each set ("wave") is a small sliding
// puzzle: steer every bucket under sand of its colour and it fills up and pops. Gift boxes just
// get in the way. Sets are built while you play (in a worker), from the sand as it really is,
// so each one is solvable and comes with a par. After the last set the leftovers pour away.

import { EMPTY, mulberry32, rgb, shade, roundRect, Canvas, vibrate, clamp } from './util.js';
import { FONT } from './spool.js';
import { BOX, projectPath, makeWorld, resolve, bottomMasks, drainsAt, gravity, work } from './sand-core.js';

const TAU = Math.PI * 2;
const ease = (k) => 1 - Math.pow(1 - k, 3);
const lerp = (a, b, k) => a + (b - a) * k;
const backOut = (k) => { const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
const PASSES = 38; // sand passes per second while it drains (big drains speed up a little, see update)
const FLY = 0.62;   // seconds for a full bucket to fly to the jar

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

// Clockwise rounded rectangle on a Path2D (so overlapping pieces fill as one shape).
function rrPath(p, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  p.moveTo(x + r, y);
  p.lineTo(x + w - r, y); p.arcTo(x + w, y, x + w, y + r, r);
  p.lineTo(x + w, y + h - r); p.arcTo(x + w, y + h, x + w - r, y + h, r);
  p.lineTo(x + r, y + h); p.arcTo(x, y + h, x, y + h - r, r);
  p.lineTo(x, y + r); p.arcTo(x, y, x + r, y, r);
  p.closePath();
}

function star(ctx, x, y, r, rot, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, rr = i % 2 ? r * 0.28 : r;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// Wood panel: warm gradient plus a few grain lines.
function wood(ctx, x, y, w, h, r, seed = 1, dark = 1) {
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, rgb(shade([150, 92, 56], dark)));
  g.addColorStop(0.5, rgb(shade([122, 72, 42], dark)));
  g.addColorStop(1, rgb(shade([96, 54, 32], dark)));
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.save();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  const rng = mulberry32(seed);
  ctx.lineWidth = 1;
  for (let i = 0; i < Math.max(4, h / 7); i++) {
    const yy = y + rng() * h;
    ctx.strokeStyle = `rgba(${rng() < 0.5 ? '60,30,15' : '190,130,80'},${0.12 + rng() * 0.12})`;
    ctx.beginPath();
    ctx.moveTo(x, yy);
    for (let xx = x; xx <= x + w; xx += 18) ctx.lineTo(xx, yy + Math.sin(xx * 0.03 + i) * 1.6);
    ctx.stroke();
  }
  // top highlight, bottom shade
  ctx.fillStyle = 'rgba(255,220,170,0.16)';
  ctx.fillRect(x, y, w, 2);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(x, y + h - 3, w, 3);
  ctx.restore();
}

// Runs the wave builder and solver off the main thread (falls back to this thread if needed).
class Brain {
  constructor() {
    this.jobs = new Map();
    this.n = 0;
    try {
      this.wk = new Worker(new URL('./sand-worker.js', import.meta.url), { type: 'module' });
      this.wk.onmessage = (e) => {
        const j = this.jobs.get(e.data.id);
        if (!j) return;
        this.jobs.delete(e.data.id);
        j.res(e.data.r);
      };
      this.wk.onerror = () => this.local();
    } catch {
      this.wk = null;
    }
  }
  local() {
    this.wk?.terminate();
    this.wk = null;
    for (const [id, j] of this.jobs) { this.jobs.delete(id); this.run(j); }
  }
  run(j) { setTimeout(() => { try { j.res(work(j.kind, j.args)); } catch { j.res(null); } }, 0); }
  ask(kind, args) {
    return new Promise((res) => {
      const id = ++this.n, j = { kind, args, res };
      if (this.wk) { this.jobs.set(id, j); this.wk.postMessage({ id, kind, args }); } else this.run(j);
    });
  }
  destroy() { this.wk?.terminate(); this.jobs.clear(); }
}

export class SandGame {
  constructor(stage, grid, diff, cb, seed) {
    this.cb = cb;
    this.N = grid.size;
    this.pal = grid.palette;
    this.seed = seed;
    this.diff = diff;
    this.GW = diff.gridW ?? 5;
    this.GH = diff.gridH ?? 5;
    this.spread = diff.spread ?? 2;
    this.w = makeWorld(this.N, this.GW, this.GH, this.spread);
    this.waves = diff.waves ?? 1;

    // Every grain gets a tone (0-3) that travels with it, so moving sand keeps its texture.
    const rng = mulberry32(seed ^ 0x9e3779b9);
    this.sand = new Uint8Array(this.N * this.N);
    grid.cells.forEach((v, i) => (this.sand[i] = v === EMPTY ? EMPTY : v | (Math.floor(rng() * 4) << 4)));
    this.total = this.sand.reduce((a, v) => a + (v !== EMPTY ? 1 : 0), 0);
    this.left = this.total;

    this.wave = 0;
    this.moves = 0;
    this.par = 0;
    this.ver = 0;
    this.hints = 0;
    this.buckets = [];
    this.pieces = [];
    this.history = [];
    this.timers = [];
    this.fx = [];
    this.parts = [];
    this.confetti = [];
    this.barSegs = [];
    this.collected = 0;
    this.barShown = 0;
    this.barPop = 0;
    this.chute = new Float32Array(this.GW);
    this.chuteCol = new Array(this.GW).fill(0);
    this.flakes = Array.from({ length: 26 }, () => ({ x: rng(), y: rng(), s: 0.4 + rng() * 0.8, p: rng() * TAU }));
    this.state = 'loading';
    this.time = 0;
    this.warp = 1;
    this.rebuildOcc();

    this.brain = new Brain();
    this.cv = new Canvas(stage, () => this.layout());
    this.layout();
    const c = this.cv.canvas;
    c.style.touchAction = 'none';
    this.h = { down: (e) => this.down(e), move: (e) => this.move(e), up: (e) => this.up(e) };
    c.addEventListener('pointerdown', this.h.down);
    c.addEventListener('pointermove', this.h.move);
    c.addEventListener('pointerup', this.h.up);
    c.addEventListener('pointercancel', this.h.up);
    this.last = performance.now();
    this.frame = (t) => this.loop(t);
    this.raf = requestAnimationFrame(this.frame);
    this.startWave();
  }

  // ---- layout & cached art ------------------------------------------------------------

  layout() {
    const { W, H } = this.cv;
    const hud = this.waves > 1 ? 58 : 46;
    const gap = 30; // the chute ledge between picture and grid
    let S = Math.min(W - 44, 470, (H - hud - gap - 40) / (1 + (this.GH / this.GW) * 0.84));
    S = Math.max(120, S);
    this.S = S;
    this.cell = S / this.N;
    this.cw = S / this.GW;
    // cells are a bit wider than tall, and grow taller when there is room to spare
    const room = (H - hud - 12 - S - gap - 30) / this.GH;
    this.ch = clamp(room, this.cw * 0.84, this.cw * 1.0);
    const used = hud + 12 + S + gap + this.GH * this.ch + 26;
    const top = hud + 12 + Math.max(0, (H - used) * 0.35);
    this.sx = (W - S) / 2;
    this.sy = top;
    this.gx = this.sx;
    this.gy = this.sy + S + gap;
    this.bar = { x: W * 0.17, y: 16, w: W * 0.66, h: 14 };
    this.sprites = null;
    this.dirty = true;
  }

  buildArt() {
    const { dpr } = this.cv;
    const { N, S, pal } = this;
    // grain sprites: colour x tone, with sandy speckle and a soft bevel
    const u = Math.max(2, Math.ceil(this.cell * dpr));
    const rng = mulberry32(4242);
    this.sprites = pal.map((col) => [0, 1, 2, 3].map((t) => {
      const c = canvasOf(u, u), g = c.getContext('2d');
      const base = shade(col, 0.9 + t * 0.05);
      g.fillStyle = rgb(base);
      g.fillRect(0, 0, u, u);
      const n = Math.round(u * u * 0.2);
      for (let i = 0; i < n; i++) {
        const x = Math.floor(rng() * u), y = Math.floor(rng() * u);
        g.fillStyle = rgb(shade(base, rng() < 0.5 ? 1.18 : 0.82), 0.6);
        const sz = rng() < 0.25 ? 2 : 1;
        g.fillRect(x, y, sz, sz);
      }
      const gr = g.createLinearGradient(0, 0, 0, u);
      gr.addColorStop(0, 'rgba(255,255,255,0.12)');
      gr.addColorStop(0.45, 'rgba(255,255,255,0)');
      gr.addColorStop(1, 'rgba(0,0,0,0.14)');
      g.fillStyle = gr;
      g.fillRect(0, 0, u, u);
      return c;
    }));
    // grain tiles for sand inside buckets and the jar, at the picture's grain size
    const m = new DOMMatrix([1 / dpr, 0, 0, 1 / dpr, 0, 0]);
    this.tiles = pal.map((_, ci) => {
      const c = canvasOf(u * 4, u * 4), g = c.getContext('2d');
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) g.drawImage(this.sprites[ci][Math.floor(rng() * 4)], x * u, y * u);
      const p = this.cv.ctx.createPattern(c, 'repeat');
      p.setTransform(m);
      return p;
    });
    // wrapping paper for gift boxes
    {
      const c = canvasOf(14, 14), g = c.getContext('2d');
      g.fillStyle = '#f3e7cc';
      g.fillRect(0, 0, 14, 14);
      g.strokeStyle = 'rgba(196,58,58,0.55)';
      g.lineWidth = 2.2;
      for (let k = -14; k <= 28; k += 7) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k - 14, 14); g.stroke(); }
      g.fillStyle = 'rgba(210,170,70,0.7)';
      g.fillRect(9, 3, 1.6, 1.6);
      this.paper = this.cv.ctx.createPattern(c, 'repeat');
    }
    // integer device-pixel edges for each sand cell (no seams)
    const D = S * dpr;
    this.edges = Float64Array.from({ length: N + 1 }, (_, i) => Math.round((i * D) / N));
    this.layer = canvasOf(D, D);
    this.lctx = this.layer.getContext('2d');
    this.buildBackdrop();
    this.dirty = true;
  }

  // Everything that never moves: picture frame, night sky behind the sand, ledge, board.
  buildBackdrop() {
    const { dpr, W, H } = this.cv;
    const { sx, sy, S, gx, gy, cw, ch, GW, GH } = this;
    const c = canvasOf(W * dpr, H * dpr), ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);
    const bw = GW * cw, bh = GH * ch;
    // one wooden cabinet holding frame, ledge and board
    const cx0 = sx - 16, cy0 = sy - 16, cwid = S + 32, chgt = gy + bh + 14 - cy0;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(ctx, cx0 + 2, cy0 + 8, cwid, chgt, 22);
    ctx.fill();
    wood(ctx, cx0, cy0, cwid, chgt, 22, 7);
    // picture window: night sky
    const sky = ctx.createLinearGradient(0, sy, 0, sy + S);
    sky.addColorStop(0, '#1d1316');
    sky.addColorStop(1, '#2e1d22');
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    roundRect(ctx, sx - 4, sy - 4, S + 8, S + 8, 9);
    ctx.fill();
    ctx.fillStyle = sky;
    ctx.fillRect(sx, sy, S, S);
    const rng = mulberry32(77);
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = `rgba(255,248,220,${0.15 + rng() * 0.5})`;
      const r = rng() < 0.15 ? 1.4 : 0.8;
      ctx.beginPath();
      ctx.arc(sx + rng() * S, sy + rng() * S, r, 0, TAU);
      ctx.fill();
    }
    // the ledge: a slot under every column, where sand pours through
    const ly = sy + S + 4, lh = gy - ly - 6;
    for (let g = 0; g < GW; g++) {
      const x = gx + g * cw + 6, w = cw - 12;
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      roundRect(ctx, x, ly + 3, w, lh - 4, 6);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,220,170,0.14)';
      ctx.fillRect(x + 4, ly + lh - 2, w - 8, 1);
    }
    // board felt and sockets
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    roundRect(ctx, gx - 4, gy - 4, bw + 8, bh + 8, 12);
    ctx.fill();
    const felt = ctx.createLinearGradient(0, gy, 0, gy + bh);
    felt.addColorStop(0, '#24474a');
    felt.addColorStop(1, '#1b3437');
    ctx.fillStyle = felt;
    roundRect(ctx, gx - 2, gy - 2, bw + 4, bh + 4, 11);
    ctx.fill();
    for (let y = 0; y < GH; y++) {
      for (let x = 0; x < GW; x++) {
        const px = gx + x * cw + 4, py = gy + y * ch + 4;
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        roundRect(ctx, px, py, cw - 8, ch - 8, 9);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        roundRect(ctx, px, py + 2, cw - 8, ch - 9, 9);
        ctx.fill();
      }
    }
    // the drain row gets a golden stitched outline
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = 'rgba(244,200,104,0.45)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, gx + 1, gy + 1, bw - 2, ch - 2, 10);
    ctx.stroke();
    ctx.restore();
    this.backdrop = c;
  }

  drawSandLayer() {
    const { N } = this;
    const view = this.play ? this.view : this.sand;
    const g = this.lctx, e = this.edges;
    g.clearRect(0, 0, this.layer.width, this.layer.height);
    for (let y = 0; y < N; y++) {
      const y0 = e[y], hgt = e[y + 1] - y0;
      for (let x = 0; x < N; x++) {
        const v = view[y * N + x];
        if (v === EMPTY) continue;
        g.drawImage(this.sprites[v & 15][(v >> 4) & 3], e[x], y0, e[x + 1] - e[x], hgt);
      }
    }
    // a bright lip wherever sand meets the air
    g.fillStyle = 'rgba(255,250,235,0.32)';
    for (let y = 1; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (view[y * N + x] === EMPTY || view[(y - 1) * N + x] !== EMPTY) continue;
        g.fillRect(e[x], e[y], e[x + 1] - e[x], Math.max(1, (e[y + 1] - e[y]) * 0.22));
      }
    }
    this.dirty = false;
  }

  // ---- pieces & rules ------------------------------------------------------------------

  rebuildOcc() {
    this.occ = new Array(this.GW * this.GH).fill(null);
    for (const b of this.buckets) for (const [dx, dy] of b.cells) this.occ[(b.y + dy) * this.GW + b.x + dx] = b;
  }

  canMove(b, dx, dy) {
    return b.cells.every(([cx, cy]) => {
      const nx = b.x + cx + dx, ny = b.y + cy + dy;
      if (nx < 0 || ny < 0 || nx >= this.GW || ny >= this.GH) return false;
      const o = this.occ[ny * this.GW + nx];
      return !o || o === b;
    });
  }

  args(extra) {
    return { N: this.N, GW: this.GW, GH: this.GH, spread: this.spread, gates:this.w.gates, ...extra };
  }

  plain(bs) {
    return bs.map((b) => ({ id: b.id, color: b.color, cap: b.cap, cells: b.cells, x: b.x, y: b.y }));
  }

  startWave() {
    this.state = 'loading';
    const i = this.wave, n = this.waves;
    this.banner = { text: n > 1 ? `Set ${i + 1} of ${n}` : 'Fill every bucket!', t0: this.time, life: 1.7 };
    const d = this.diff, par = d.par ?? [5, 10];
    const spec = { buckets: d.buckets ?? [3, 5], empty: d.empty ?? 4, par: [par[0] + i, par[1] + i], budget: 1400 };
    const t0 = this.time;
    this.brain.ask('wave', this.args({
      sand: this.sand.slice(), colors: this.pal.length, spec, seed: (this.seed * 31 + i * 977 + 13) >>> 0,
    })).then((r) => {
      if (this.dead) return;
      if (!r || r.error || !r.buckets) { this.finale(); return; }
      this.timers.push({ at: Math.max(this.time, t0 + 0.7), fn: () => this.placeWave(r) });
    });
  }

  placeWave(r) {
    this.w.gates = r.gates;
    const order = [...r.buckets].sort((a, b) => a.y - b.y || a.x - b.x).map((b) => b.id);
    this.buckets = r.buckets.map((b) => ({
      ...b, full: b.cap, show: b.cap, vx: b.x, vy: b.y,
      born: this.time + 0.045 * order.indexOf(b.id), bump: 0, wob: 0, lift: 0,
    }));
    this.pieces = this.buckets.slice();
    this.rebuildOcc();
    if (this.banner) this.banner.life = Math.min(this.banner.life, this.time - this.banner.t0 + 0.35);
    this.par += r.par;
    if (!this.wave) this.coach = this.time;
    this.solution = { ver: this.ver, path: r.path };
    this.fallback = r.path;
    this.history = [];
    this.hintShow = null;
    this.state = 'play';
    vibrate(6);
  }

  snapshot() {
    return {
      sand: this.sand.slice(),
      buckets: this.plain(this.buckets).map((b, i) => ({ ...b, full: this.buckets[i].full })),
      fallback:this.fallback, left: this.left, moves: this.moves, collected: this.collected, segs: this.barSegs.slice(),
    };
  }

  commit(b, dx, dy, segments = 1, trail = [[0,0],[dx,dy]]) {
    this.history.push(this.snapshot());
    if (this.history.length > 120) this.history.shift();
    b.x += dx; b.y += dy;
    this.rebuildOcc();
    this.moves += segments;
    this.coach = null;
    this.ver++;
    this.cb.onMoves?.(this.moves);
    // Following the hint keeps the rest of the known solution valid.
    const sol = this.solution, m = sol?.path?.[0];
    const followed = m && m.id === b.id && m.dx * m.n === dx && m.dy * m.n === dy;
    this.solution = followed ? { ver: this.ver, path: sol.path.slice(1) } : null;
    // Keep a guaranteed hint even if the bounded solver times out.
    // Reverse the detour, then replay the previous route without cleared pieces.
    const reverse = [];
    for (let i = trail.length-1; i > 0; i--) {
      const x = trail[i-1][0]-trail[i][0], y = trail[i-1][1]-trail[i][1];
      const n = Math.abs(x)+Math.abs(y);
      const last = reverse.at(-1);
      if (last && last.dx === Math.sign(x) && last.dy === Math.sign(y)) last.n += n;
      else reverse.push({ id:b.id, dx:Math.sign(x), dy:Math.sign(y), n });
    }
    this.hintShow = null;
    b.land = 1;
    vibrate(7);
    if (drainsAt(bottomMasks(this.w, this.sand), b, b.x, b.y)) this.pour();
    this.fallback = this.solution?.path ?? projectPath(this.w.gates,this.buckets,reverse.concat(this.fallback ?? []));
  }

  // Settle the move at once (the rules), then play the sand back pass by pass (the show).
  pour() {
    const frames = [];
    this.buckets = resolve(this.w, this.sand, this.buckets, (ev) => frames.push({ s: this.sand.slice(), ev }));
    this.rebuildOcc();
    let n = 0;
    for (const f of frames) n += f.ev.length / 2;
    this.left -= n;
    this.view = frames[0]?.s ?? this.sand;
    this.play = { frames, i: 0, acc: 1 };
    this.state = 'pouring';
  }

  byId(id) { return this.pieces.find((p) => p.id === id); }

  applyPass(f, fx) {
    this.view = f.s;
    this.dirty = true;
    const ev = f.ev;
    for (let k = 0; k < ev.length; k += 2) {
      const pc = this.byId(ev[k + 1]);
      if (!pc) continue;
      pc.show--;
      pc.wob = 1;
      const g = this.w.col[ev[k]];
      this.chute[g] = 1;
      this.chuteCol[g] = pc.color;
      if (fx) this.spawnGrain(ev[k], pc);
      if (pc.show <= 0) this.popPiece(pc);
    }
  }

  endPlay() {
    this.play = null;
    this.view = null;
    this.dirty = true;
    this.state = 'play';
    for (const pc of this.pieces) if (pc.color !== BOX) pc.show = pc.cap;
    if (!this.buckets.some((b) => b.color !== BOX)) this.waveDone();
  }

  finishPlayback() {
    const p = this.play;
    if (!p) return;
    while (p.i < p.frames.length) this.applyPass(p.frames[p.i++], false);
    this.endPlay();
  }

  waveDone() {
    this.state = 'cleared';
    this.wave++;
    this.history = [];
    const last = this.wave >= this.waves;
    const boxes = this.pieces.filter((p) => p.color === BOX);
    boxes.forEach((b, i) => this.timers.push({ at: this.time + 0.3 + i * 0.07, fn: () => this.unwrap(b) }));
    this.banner = { text: last ? 'All filled!' : 'Set cleared!', t0: this.time + 0.15, life: 1.35, big: true };
    this.burst(this.gx + (this.GW * this.cw) / 2, this.gy + (this.GH * this.ch) / 2, 26);
    vibrate([10, 30, 10]);
    const wait = 0.5 + boxes.length * 0.07 + 0.9;
    this.timers.push({ at: this.time + wait, fn: () => (last ? this.finale() : this.startWave()) });
  }

  // The leftover sand pours out through the floor, straight into the jar.
  finale() {
    this.state = 'finale';
    this.buckets = [];
    this.rebuildOcc();
    this.pourIt = 0;
    this.pourAcc = 0;
    if (this.left <= 0) this.win();
  }

  stepFinale(dt) {
    const { N } = this;
    this.pourAcc += dt * 40;
    const row = (N - 1) * N;
    while (this.pourAcc >= 1 && this.left > 0) {
      this.pourAcc -= 1;
      gravity(this.w, this.sand, this.pourIt++);
      for (let x = 0; x < N; x++) {
        const v = this.sand[row + x];
        if (v === EMPTY) continue;
        if ((x + this.pourIt) % 3 === 0) this.spawnGrain(x, null);
        this.sand[row + x] = EMPTY;
        this.left--;
        this.addToJar(v & 15, 1);
      }
      this.dirty = true;
    }
    if (this.left <= 0) this.win();
  }

  addToJar(color, n) {
    this.collected += n;
    const last = this.barSegs[this.barSegs.length - 1];
    if (last && last.c === color && last.loose) last.n += n;
    else this.barSegs.push({ c: color, n, loose: true });
  }

  win() {
    if (this.state === 'won') return;
    this.state = 'won';
    // Finishing is the win. Matching the solver's best is a bonus, never a judgement.
    const par = Math.max(1, this.par);
    this.perfect = this.moves <= par;
    this.banner = {
      text: 'Picture complete!', t0: this.time + 0.1, life: 99, big: true, perfect: this.perfect,
      sub: this.perfect ? `${this.moves} moves · best possible!` : `Solved in ${this.moves} moves`,
    };
    const { W } = this.cv;
    for (let i = 0; i < 140; i++) {
      const c = this.pal[i % this.pal.length];
      this.confetti.push({
        x: W / 2 + (Math.random() - 0.5) * 60, y: this.sy + this.S * 0.45,
        vx: (Math.random() - 0.5) * 520, vy: -260 - Math.random() * 420, r: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 12, s: 4 + Math.random() * 5, col: rgb(c), t: 0,
      });
    }
    vibrate([20, 40, 20, 40, 60]);
    this.timers.push({ at: this.time + 2.6, fn: () => this.cb.onWin() });
  }

  // ---- input -----------------------------------------------------------------------

  down(e) {
    if (this.drag || e.isPrimary === false) return;
    if (this.play) this.finishPlayback();
    if (this.state !== 'play') return;
    const p = this.cv.pos(e);
    const cx = Math.floor((p.x - this.gx) / this.cw), cy = Math.floor((p.y - this.gy) / this.ch);
    if (cx < 0 || cy < 0 || cx >= this.GW || cy >= this.GH) return;
    const b = this.occ[cy * this.GW + cx];
    if (!b) return;

    this.drag = { b, id: e.pointerId, sx: p.x, sy: p.y, path: [[0, 0]], moved: false };
    this.cv.canvas.setPointerCapture?.(e.pointerId);
    vibrate(4);
  }

  forecast(b, dx, dy) {
    if (!drainsAt(this.w.gates,b,b.x+dx,b.y+dy)) return null;
    return { dx, dy, full:true, amount:b.cap };
  }

  quickMoves() {
    if (this.quickVer === this.ver && this.quickBoard === this.buckets) return this.quick;
    this.quickBoard = this.buckets;
    this.quickVer = this.ver;
    this.quick = new Map();
    for (const b of this.buckets) {
      if (b.color === BOX) continue;
      const options = [];
      for (const [x,y] of [[0,-1],[-1,0],[1,0]]) {
        for (let i = 1; this.canMove(b,x*i,y*i); i++) {
          const f = this.forecast(b,x*i,y*i);
          if (f?.full) options.push(f);
        }
      }
      if (options.length === 1) this.quick.set(b, options[0]);
    }
    return this.quick;
  }

  move(e) {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    const p = this.cv.pos(e);
    const tx = (p.x-d.sx)/this.cw, ty = (p.y-d.sy)/this.ch;
    if (Math.hypot(tx,ty) > 0.16) d.moved = true;
    // Walk cell boundaries even when a fast swipe skips pointer events.
    // Try the other axis at a wall and erase loops when doubling back.
    let [x,y] = d.path.at(-1);
    while (true) {
      const a = tx-x, b = ty-y;
      const steps = [[Math.sign(a),0,Math.abs(a)],[0,Math.sign(b),Math.abs(b)]];
      const step = steps.sort((u,v) => v[2]-u[2]).find(([i,j,r]) =>
        r > 0.54 && this.canMove(d.b,x+i,y+j));
      if (!step) break;
      x += step[0]; y += step[1];
      const back = d.path.findIndex(([i,j]) => x === i && y === j);
      if (back < 0) d.path.push([x,y]);
      else d.path.length = back+1;
    }
    if (x !== d.x || y !== d.y) {
      d.x = x; d.y = y;
      d.preview = x || y ? this.forecast(d.b,x,y) : null;
      if (d.preview) vibrate(5);
    }
    const a = tx-x, b = ty-y;
    const horizontal = Math.abs(a) > Math.abs(b);
    const free = this.canMove(d.b,x+(horizontal ? Math.sign(a) : 0),y+(horizontal ? 0 : Math.sign(b)));
    const limit = free ? 0.54 : 0.09;
    d.b.vx = d.b.x+x+(horizontal ? clamp(a,-limit,limit) : 0);
    d.b.vy = d.b.y+y+(horizontal ? 0 : clamp(b,-limit,limit));
  }

  up(e) {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    if (e.type === 'pointerup') this.move(e);
    this.drag = null;
    if (e.type !== 'pointerup') return;
    if (!d.moved) {
      const f = this.quickMoves().get(d.b);
      if (f) {
        this.commit(d.b,f.dx,f.dy);
        if (this.play) this.play.delay = 0.14;
      }
      else { d.b.bump = 1; this.coach = this.time; }
      return;
    }
    if (!d.x && !d.y) return;
    let turns = 0, axis;
    for (let i = 1; i < d.path.length; i++) {
      const next = d.path[i][0] === d.path[i-1][0] ? 'y' : 'x';
      if (next !== axis) turns++;
      axis = next;
    }
    this.commit(d.b,d.x,d.y,turns,d.path);
  }

  undo() {
    this.drag = null;
    if (this.play) this.finishPlayback();
    if (this.state !== 'play' || !this.history.length) return;
    const s = this.history.pop();
    const shown = new Map(this.pieces.map((p) => [p.id, p]));
    this.sand = s.sand;
    this.fallback = s.fallback;
    this.left = s.left;
    this.moves = s.moves;
    this.collected = s.collected;
    this.barSegs = s.segs;
    this.buckets = s.buckets.map((b) => {
      const cur = shown.get(b.id);
      return { ...b, show: b.cap, vx: cur ? cur.vx : b.x, vy: cur ? cur.vy : b.y, born: cur ? -9 : this.time, bump: 0, wob: 0, lift: 0 };
    });
    this.pieces = this.buckets.slice();
    this.rebuildOcc();
    this.fx = this.fx.filter((f) => f.kind !== 'done');
    this.parts.length = 0;
    this.ver++;
    this.solution = null;
    this.hintShow = null;
    this.dirty = true;
    this.rewind = this.time;
    this.cb.onMoves?.(this.moves);
    vibrate(5);
  }

  async hint() {
    if (this.drag) return;
    if (this.play) this.finishPlayback();
    if (this.state !== 'play') return;
    const ver = this.ver;
    let path = this.solution?.ver === ver ? this.solution.path : null;
    if (!path) {
      this.thinking = this.time;
      const r = await this.brain.ask('solve', this.args({ sand: this.sand.slice(), buckets: this.plain(this.buckets), maxNodes: 20000 }));
      this.thinking = null;
      if (this.dead || this.ver !== ver || this.state !== 'play') return;
      path = r?.path?.length ? r.path : this.fallback;
      this.solution = { ver, path };
    }
    if (!path.length) return;
    this.hints++;
    this.hintShow = { ...path[0], t0: this.time };
    vibrate(5);
  }

  // ---- effects ---------------------------------------------------------------------

  spawnGrain(x, pc) {
    if (this.parts.length > 600) return;
    const v = (this.play ? this.view : this.sand)[(this.N - 1) * this.N + x];
    const px = this.sx + (x + 0.5) * this.cell;
    let ty, tx = px, col;
    if (pc) {
      col = this.pal[pc.color];
      const tops = pc.cells.filter(([, cy]) => pc.y + cy === 0).map(([cx]) => pc.x + cx);
      const lo = this.gx + Math.min(...tops) * this.cw + 12, hi = this.gx + (Math.max(...tops) + 1) * this.cw - 12;
      tx = clamp(px, lo, hi);
      ty = this.gy + this.ch * 0.42;
    } else {
      col = v !== EMPTY && v !== undefined ? this.pal[v & 15] : [220, 200, 160];
      ty = this.gy + this.GH * this.ch + 40;
    }
    this.parts.push({
      x: px, y: this.sy + this.S - this.cell * 0.5, tx, ty, vx: (tx - px) * 3, vy: 40 + Math.random() * 80,
      col: rgb(shade(col, 0.9 + Math.random() * 0.25)), s: this.cell * (0.55 + Math.random() * 0.35),
    });
  }

  popPiece(pc) {
    this.pieces = this.pieces.filter((p) => p !== pc);
    const xs = pc.cells.map(([x]) => x), ys = pc.cells.map(([, y]) => y);
    const cx = this.gx + (pc.x + (Math.min(...xs) + Math.max(...xs) + 1) / 2) * this.cw;
    const cy = this.gy + (pc.y + (Math.min(...ys) + Math.max(...ys) + 1) / 2) * this.ch;
    const curls = Array.from({ length: 10 }, (_, i) => ({ a: (i / 10) * TAU + Math.random() * 0.4, d: 0.8 + Math.random() * 0.6 }));
    this.fx.push({ kind: 'done', pc: { ...pc }, x: cx, y: cy, t: 0, n: pc.full, curls });
    vibrate(18);
  }

  unwrap(b) {
    this.pieces = this.pieces.filter((p) => p !== b);
    const xs = b.cells.map(([x]) => x), ys = b.cells.map(([, y]) => y);
    const x = this.gx + (b.x + (Math.min(...xs) + Math.max(...xs) + 1) / 2) * this.cw;
    const y = this.gy + (b.y + (Math.min(...ys) + Math.max(...ys) + 1) / 2) * this.ch;
    this.fx.push({ kind: 'unwrap', pc: { ...b }, x, y, t: 0 });
    this.burst(x, y, 7);
  }

  burst(x, y, n) {
    const cols = ['#f4c868', '#e8505b', '#fff3e0', '#5fbf8f'];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = 90 + Math.random() * 260;
      this.confetti.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 140, r: Math.random() * TAU, vr: (Math.random() - 0.5) * 14, s: 3 + Math.random() * 4, col: cols[i % 4], t: 0 });
    }
  }

  barTip() {
    const b = this.bar;
    return { x: b.x + 6 + (b.w - 12) * clamp(this.barShown, 0, 1), y: b.y + b.h / 2 };
  }

  // ---- loop ------------------------------------------------------------------------

  loop(now) {
    const real = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    // the last bucket of the last set, and the final pour, run a little quicker
    const lastOne = this.wave === this.waves - 1 && this.buckets.filter((b) => b.color !== BOX).length <= 1;
    const fast = this.state === 'finale' || (this.state === 'pouring' && lastOne);
    this.warp += ((fast ? 1.8 : 1) - this.warp) * Math.min(1, real * 3);
    const dt = real * this.warp;
    this.time += dt;
    this.update(dt);
    this.draw(dt);
    this.raf = requestAnimationFrame(this.frame);
  }

  update(dt) {
    for (const t of this.timers.filter((x) => this.time >= x.at)) {
      this.timers.splice(this.timers.indexOf(t), 1);
      t.fn();
    }
    if (this.play) {
      const p = this.play;
      // short drains still take ~0.6s so you see them; long ones never drag past ~2.6s
      if (!p.delay || (p.delay -= dt) <= 0) p.acc += dt * Math.max(Math.min(PASSES, p.frames.length / 0.6), p.frames.length / 2.6);
      while (p.acc >= 1 && p.i < p.frames.length) { p.acc -= 1; this.applyPass(p.frames[p.i++], true); }
      if (p.i >= p.frames.length) this.endPlay();
    }
    if (this.state === 'finale') this.stepFinale(dt);
    const k = 1 - Math.exp(-dt * 18);
    for (const b of this.pieces) {
      const dragged = this.drag?.b === b;
      if (!dragged) { b.vx += (b.x - b.vx) * k; b.vy += (b.y - b.vy) * k; }
      b.lift += ((dragged ? 1 : 0) - b.lift) * Math.min(1, dt * 16);
      b.bump = Math.max(0, b.bump - dt * 4);
      b.wob = Math.max(0, b.wob - dt * 5);
      b.land = Math.max(0, (b.land ?? 0) - dt * 5);
    }
    for (let g = 0; g < this.GW; g++) this.chute[g] = Math.max(0, this.chute[g] - dt * 3);
    this.barPop = Math.max(0, this.barPop - dt * 2.5);
    this.barShown += (this.collected / this.total - this.barShown) * Math.min(1, dt * 5);
  }

  // ---- drawing ---------------------------------------------------------------------

  draw(dt) {
    const { ctx, W, H } = this.cv;
    if (!this.sprites) this.buildArt();
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(this.backdrop, 0, 0, W, H);
    this.drawPicture(ctx);
    this.drawChutes(ctx);
    this.drawHint(ctx);
    const order = this.pieces.filter((p) => p !== this.drag?.b).sort((a, b) => a.vy - b.vy);
    for (const p of order) this.drawPiece(ctx, p);
    this.drawGrains(ctx, dt);
    if (this.drag) this.drawPiece(ctx, this.drag.b);
    this.drawFx(ctx, dt);
    this.drawGuide(ctx);
    this.drawBar(ctx);
    this.drawBanner(ctx);
    this.drawToast(ctx);
    this.drawConfetti(ctx, dt);
  }

  drawGuide(ctx) {
    if (this.state !== 'play' || this.banner) return;
    const d = this.drag, f = d?.preview;
    ctx.save();
    const ready = this.quickMoves();
    if (!d?.moved) for (const [b] of ready) {
      if (this.time < b.born + 0.2) continue;
      const [i,j] = b.cells[0];
      const x = this.gx+(b.vx+i+0.81)*this.cw, y = this.gy+(b.vy+j+0.22)*this.ch;
      const r = Math.min(this.ch*0.19,11);
      ctx.fillStyle = '#693819';
      ctx.beginPath(); ctx.arc(x,y,r,0,TAU); ctx.fill();
      star(ctx,x,y,r*0.93,0.18*Math.sin(this.time*4),'#ffdf62');
    }
    let label;
    if (f) label = f.full ? 'Full!  +' + f.amount : '+' + f.amount + ' grains';
    else if (!d?.moved && this.coach != null && this.time-this.coach < 4)
      label = ready.size ? 'Tap ★ or drag to a matching dot' : 'Match a dot to fill the bucket';
    if (label) {
      ctx.font = '700 14px '+FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = ctx.measureText(label).width+26, x = this.cv.W/2, y = this.sy+this.S-34;
      ctx.fillStyle = '#253032ed';
      roundRect(ctx,x-w/2,y-15,w,30,15); ctx.fill();
      ctx.fillStyle = '#fff2bc'; ctx.fillText(label,x,y+1);
    }
    ctx.restore();
  }

  drawPicture(ctx) {
    const { sx, sy, S } = this;
    ctx.save();
    ctx.beginPath();
    ctx.rect(sx, sy, S, S);
    ctx.clip();
    // snow drifting in the empty sky behind the sand
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (const f of this.flakes) {
      const y = sy + (((f.y + this.time * 0.03 * f.s) % 1) * S);
      const x = sx + f.x * S + Math.sin(this.time * 0.8 + f.p) * 6;
      ctx.globalAlpha = 0.35 + f.s * 0.4;
      ctx.beginPath();
      ctx.arc(x, y, 1 + f.s * 1.2, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (this.dirty) this.drawSandLayer();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.layer, sx, sy, S, S);
    ctx.imageSmoothingEnabled = true;
    // where the dragged bucket would drain: light up those columns' floor
    const d = this.drag;
    if (d?.preview) {
      const x = d.b.x + d.x, y = d.b.y + d.y;
      if (drainsAt(bottomMasks(this.w, this.sand), d.b, x, y)) {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 10);
        ctx.globalCompositeOperation = 'lighter';
        for (const [cx, cy] of d.b.cells) {
          if (y + cy !== 0 || !(this.w.gates[x+cx] & (1 << d.b.color))) continue;
          const gx = this.gx + (x + cx) * this.cw;
          const hgt = this.cell * 12;
          const gr = ctx.createLinearGradient(0, sy + S, 0, sy + S - hgt);
          gr.addColorStop(0, `rgba(255,236,190,${0.45 + pulse * 0.25})`);
          gr.addColorStop(1, 'rgba(255,236,190,0)');
          ctx.fillStyle = gr;
          ctx.fillRect(gx, sy + S - hgt, this.cw, hgt);
          this.chute[x + cx] = Math.max(this.chute[x + cx], 0.6 + pulse * 0.4);
          this.chuteCol[x + cx] = d.b.color;
        }
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    // a short shimmer when time is rewound
    if (this.rewind != null && this.time - this.rewind < 0.35) {
      const k = (this.time - this.rewind) / 0.35;
      ctx.fillStyle = `rgba(200,220,255,${0.25 * (1 - k)})`;
      ctx.fillRect(sx, sy, S, S);
    }
    // glass: a couple of soft diagonal glints
    ctx.globalCompositeOperation = 'lighter';
    const gl = ctx.createLinearGradient(sx, sy, sx + S, sy + S);
    gl.addColorStop(0.08, 'rgba(255,255,255,0)');
    gl.addColorStop(0.16, 'rgba(255,255,255,0.10)');
    gl.addColorStop(0.22, 'rgba(255,255,255,0)');
    gl.addColorStop(0.27, 'rgba(255,255,255,0.05)');
    gl.addColorStop(0.31, 'rgba(255,255,255,0)');
    ctx.fillStyle = gl;
    ctx.fillRect(sx, sy, S, S);
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
    // inner shadow on the window edge
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(sx + 1.5, sy + 1.5, S - 3, S - 3);
    ctx.restore();
  }

  drawChutes(ctx) {
    const { N, GW, cw, gx, sy, S, gy } = this;
    const ly = sy + S + 4, lh = gy - ly - 6;
    for (let g = 0; g < GW; g++) {
      const x = gx + g * cw + 6, w = cw - 12;
      const chips = [...new Set(this.pieces.filter(b => b.color !== BOX &&
        (this.w.gates?.[g] & (1 << b.color))).map(b => b.color))];
      const glow = this.chute[g];
      if (glow > 0) {
        ctx.fillStyle = rgb(shade(this.pal[this.chuteCol[g]], 1.3), 0.55 * glow);
        roundRect(ctx, x, ly + 3, w, lh - 4, 6);
        ctx.fill();
        ctx.strokeStyle = `rgba(255,236,190,${0.8 * glow})`;
        ctx.lineWidth = 2;
        roundRect(ctx, x, ly + 3, w, lh - 4, 6);
        ctx.stroke();
      }
      const r = Math.min(7, lh * 0.34, w / (2.6 * chips.length));
      const total = chips.length * r * 2.6;
      chips.forEach((c, i) => {
        const cx = x + w / 2 - total / 2 + r * 1.3 + i * r * 2.6, cy = ly + 3 + (lh - 4) / 2;
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath(); ctx.arc(cx, cy + 1, r, 0, TAU); ctx.fill();
        ctx.fillStyle = rgb(this.pal[c]);
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath(); ctx.arc(cx - r * 0.3, cy - r * 0.35, r * 0.35, 0, TAU); ctx.fill();
      });
    }
  }

  // Outline of a piece's cells as one shape.
  shapePath(cells, ox, oy, inset, r) {
    const { cw, ch } = this;
    const p = new Path2D();
    const has = new Set(cells.map(([x, y]) => x + ',' + y));
    for (const [x, y] of cells) {
      rrPath(p, ox + x * cw + inset, oy + y * ch + inset, cw - inset * 2, ch - inset * 2, r);
      const right = has.has(x + 1 + ',' + y), down = has.has(x + ',' + (y + 1));
      const j = inset + r;
      if (right) p.rect(ox + (x + 1) * cw - j, oy + y * ch + inset, j * 2, ch - inset * 2);
      if (down) p.rect(ox + x * cw + inset, oy + (y + 1) * ch - j, cw - inset * 2, j * 2);
      if (right && down && has.has(x + 1 + ',' + (y + 1))) p.rect(ox + (x + 1) * cw - j, oy + (y + 1) * ch - j, j * 2, j * 2);
    }
    return p;
  }

  // Grid-space box of the cells, in pixels relative to the piece origin.
  box(cells) {
    const xs = cells.map(([x]) => x), ys = cells.map(([, y]) => y);
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    return { x0: x0 * this.cw, y0: y0 * this.ch, x1: (Math.max(...xs) + 1) * this.cw, y1: (Math.max(...ys) + 1) * this.ch };
  }

  drawPiece(ctx, b, o = {}) {
    if (b.born > this.time) return;
    const k = b.born < 0 ? 1 : clamp((this.time - b.born) / 0.38, 0, 1);
    if (k <= 0) return;
    let ox = this.gx + b.vx * this.cw, oy = this.gy + b.vy * this.ch;
    const bx = this.box(b.cells);
    const cx = ox + (bx.x0 + bx.x1) / 2, cy = oy + (bx.y0 + bx.y1) / 2;
    const s = (k < 1 ? backOut(k) : 1) * (1 + b.lift * 0.05 + b.wob * 0.035 * Math.sin(this.time * 40)) * (o.scale ?? 1);
    const sqx = 1 + (b.land ?? 0) * 0.06, sqy = 1 - (b.land ?? 0) * 0.06;
    const bumpX = b.bump * Math.sin(this.time * 60) * 2.5;
    ctx.save();
    ctx.translate(cx + bumpX, cy - b.lift * 4);
    ctx.scale(s * sqx, s * sqy);
    ctx.translate(-cx, -cy);
    if (o.alpha != null) ctx.globalAlpha = o.alpha;
    if (b.color === BOX) this.drawGift(ctx, b, ox, oy);
    else this.drawBucket(ctx, b, ox, oy, o);
    ctx.restore();
  }

  drawBucket(ctx, b, ox, oy, o = {}) {
    const { cw, ch } = this;
    const col = this.pal[b.color];
    const pad = 4, r = Math.min(cw, ch) * 0.2, depth = Math.max(4, ch * 0.1);
    const rim = Math.max(5, Math.min(cw, ch) * 0.13);
    const body = this.shapePath(b.cells, ox, oy, pad, r);
    const bx = this.box(b.cells);
    // ground shadow, deeper when lifted
    ctx.save();
    ctx.translate(0, depth + 2 + b.lift * 6);
    ctx.fillStyle = `rgba(10,20,20,${0.32 + b.lift * 0.1})`;
    ctx.fill(body);
    ctx.restore();
    // a light edge all round, so even dark buckets stand off the felt
    ctx.save();
    ctx.translate(0, depth / 2);
    ctx.fillStyle = 'rgba(255,244,226,0.5)';
    ctx.fill(this.shapePath(b.cells, ox, oy, pad - 1.6, r + 1.6));
    ctx.restore();
    // side wall
    ctx.save();
    ctx.translate(0, depth);
    ctx.fillStyle = rgb(shade(col, 0.55));
    ctx.fill(body);
    ctx.restore();
    // rim highlight, then the body
    ctx.save();
    ctx.translate(0, -1.5);
    ctx.fillStyle = rgb(shade(col, 1.45));
    ctx.fill(body);
    ctx.restore();
    const g = ctx.createLinearGradient(0, oy + bx.y0, 0, oy + bx.y1);
    g.addColorStop(0, rgb(shade(col, 1.12)));
    g.addColorStop(1, rgb(shade(col, 0.88)));
    ctx.fillStyle = g;
    ctx.fill(body);
    // glossy plastic: a soft highlight along the upper left
    ctx.save();
    ctx.clip(body);
    const gl = ctx.createLinearGradient(ox + bx.x0, oy + bx.y0, ox + bx.x0 + (bx.x1 - bx.x0) * 0.6, oy + bx.y0 + (bx.y1 - bx.y0) * 0.6);
    gl.addColorStop(0, 'rgba(255,255,255,0.38)');
    gl.addColorStop(0.35, 'rgba(255,255,255,0.08)');
    gl.addColorStop(0.36, 'rgba(255,255,255,0)');
    ctx.fillStyle = gl;
    ctx.fillRect(ox + bx.x0, oy + bx.y0, bx.x1 - bx.x0, bx.y1 - bx.y0);
    ctx.restore();
    // the well, deeper at the back, and the sand collected in it
    const well = this.shapePath(b.cells, ox, oy, pad + rim, r * 0.6);
    const wg = ctx.createLinearGradient(0, oy + bx.y0, 0, oy + bx.y1);
    wg.addColorStop(0, rgb(shade(col, 0.26)));
    wg.addColorStop(1, rgb(shade(col, 0.5)));
    ctx.fillStyle = wg;
    ctx.fill(well);
    const f = o.fill ?? (b.full ? 1 - b.show / b.full : 0);
    const wy0 = oy + bx.y0 + pad + rim, wy1 = oy + bx.y1 - pad - rim;
    ctx.save();
    ctx.clip(well);
    if (f > 0) {
      const top = wy1 - (wy1 - wy0) * Math.min(1, f) - 1;
      ctx.fillStyle = this.tiles[b.color];
      ctx.fillRect(ox + bx.x0, top, bx.x1 - bx.x0, wy1 - top + 2);
      ctx.fillStyle = rgb(shade(col, 1.35), 0.85);
      ctx.fillRect(ox + bx.x0, top, bx.x1 - bx.x0, 1.6);
    }
    const ig = ctx.createLinearGradient(0, wy0, 0, wy0 + 9);
    ig.addColorStop(0, 'rgba(0,0,0,0.4)');
    ig.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ig;
    ctx.fillRect(ox + bx.x0, wy0 - 2, bx.x1 - bx.x0, 12);
    ctx.restore();
    // the number of grains it still wants, on the cell nearest the middle
    if (o.label === false) return;
    const mx = (bx.x0 + bx.x1) / 2, my = (bx.y0 + bx.y1) / 2;
    const [lx, ly] = b.cells.reduce((m, c) => {
      const dm = Math.hypot((m[0] + 0.5) * cw - mx, (m[1] + 0.5) * ch - my);
      const dc = Math.hypot((c[0] + 0.5) * cw - mx, (c[1] + 0.5) * ch - my);
      return dc < dm ? c : m;
    });
    const fs = Math.round(Math.min(cw, ch) * 0.36);
    ctx.font = `700 ${fs}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, fs * 0.2);
    ctx.strokeStyle = rgb(shade(col, 0.3), 0.85);
    const tx = ox + (lx + 0.5) * cw, ty = oy + (ly + 0.5) * ch + 1;
    ctx.strokeText(b.show, tx, ty);
    ctx.fillStyle = '#fffaf0';
    ctx.fillText(b.show, tx, ty);
    // A tiny face peeks over the rim of the number.
    const u = fs / 22;
    ctx.translate(tx,ty-fs*0.76);
    ctx.scale(u,u);
    ctx.fillStyle = '#321f2b';
    ctx.strokeStyle = '#321f2b';
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    for (const side of [-1,1]) {
      ctx.beginPath();
      if (b.wob > 0.2 || this.drag?.b === b) {
        ctx.arc(side*6,1,2,Math.PI,TAU); ctx.stroke();
      } else {
        ctx.ellipse(side*6,0,1.6,2.1,0,0,TAU); ctx.fill();
      }
    }
    ctx.beginPath(); ctx.arc(0,0,2.4,0.2,Math.PI-0.2); ctx.stroke();
  }

  drawGift(ctx, b, ox, oy) {
    const { cw, ch } = this;
    const pad = 4, r = Math.min(cw, ch) * 0.14, depth = Math.max(4, ch * 0.1);
    const body = this.shapePath(b.cells, ox, oy, pad, r);
    const bx = this.box(b.cells);
    ctx.save();
    ctx.translate(0, depth + 2 + b.lift * 6);
    ctx.fillStyle = `rgba(10,20,20,${0.32 + b.lift * 0.1})`;
    ctx.fill(body);
    ctx.restore();
    ctx.save();
    ctx.translate(0, depth);
    ctx.fillStyle = '#b59a6c';
    ctx.fill(body);
    ctx.restore();
    ctx.fillStyle = this.paper;
    ctx.fill(body);
    // ribbon cross and a bow
    const x0 = ox + bx.x0 + pad, x1 = ox + bx.x1 - pad, y0 = oy + bx.y0 + pad, y1 = oy + bx.y1 - pad;
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, rw = Math.max(5, Math.min(cw, ch) * 0.13);
    ctx.save();
    ctx.clip(body);
    ctx.fillStyle = '#2f7a55';
    ctx.fillRect(mx - rw / 2, y0 - 2, rw, y1 - y0 + depth + 4);
    ctx.fillRect(x0 - 2, my - rw / 2, x1 - x0 + 4, rw);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(mx - rw / 2 + 1, y0 - 2, rw * 0.3, y1 - y0 + depth + 4);
    const sh = ctx.createLinearGradient(0, y0, 0, y1);
    sh.addColorStop(0, 'rgba(255,255,255,0.18)');
    sh.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = sh;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.restore();
    const lr = rw * 1.25;
    ctx.fillStyle = '#25664a';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(mx + s * lr * 0.75, my - lr * 0.15, lr * 0.85, lr * 0.5, s * 0.5, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#3a9467';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(mx + s * lr * 0.7, my - lr * 0.22, lr * 0.6, lr * 0.32, s * 0.5, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#2f7a55';
    ctx.beginPath();
    ctx.arc(mx, my, rw * 0.62, 0, TAU);
    ctx.fill();
  }

  drawHint(ctx) {
    const h = this.hintShow;
    if (!h || this.state !== 'play') return;
    const b = this.buckets.find((x) => x.id === h.id);
    if (!b) return;
    const t = this.time - h.t0;
    const ox = this.gx + (b.x + h.dx * h.n) * this.cw, oy = this.gy + (b.y + h.dy * h.n) * this.ch;
    const pulse = 0.5 + 0.5 * Math.sin(t * 6);
    ctx.save();
    ctx.globalAlpha = 0.25 + pulse * 0.2;
    ctx.fillStyle = '#fff3d6';
    ctx.fill(this.shapePath(b.cells, ox, oy, 5, 10));
    ctx.restore();
    // a bouncing arrow along the move
    const bx = this.box(b.cells);
    const ax = this.gx + b.x * this.cw + (bx.x0 + bx.x1) / 2, ay = this.gy + b.y * this.ch + (bx.y0 + bx.y1) / 2;
    const tx = ax + h.dx * h.n * this.cw, ty = ay + h.dy * h.n * this.ch;
    const k = (t * 1.2) % 1;
    const px = lerp(ax, tx, ease(k)), py = lerp(ay, ty, ease(k));
    ctx.save();
    ctx.globalAlpha = Math.min(1, t * 4) * (1 - Math.max(0, k - 0.8) * 5);
    ctx.translate(px, py);
    ctx.rotate(Math.atan2(h.dy, h.dx));
    ctx.fillStyle = '#fff3d6';
    ctx.strokeStyle = 'rgba(60,30,20,0.6)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(14, 0); ctx.lineTo(-4, -12); ctx.lineTo(-4, -5); ctx.lineTo(-14, -5);
    ctx.lineTo(-14, 5); ctx.lineTo(-4, 5); ctx.lineTo(-4, 12); ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  drawGrains(ctx, dt) {
    const g = 900;
    this.parts = this.parts.filter((p) => {
      p.vy += g * dt;
      p.y += p.vy * dt;
      p.x += (p.tx - p.x) * Math.min(1, dt * 12);
      if (p.y >= p.ty) return false;
      ctx.fillStyle = p.col;
      ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
      return true;
    });
  }

  drawPail(ctx, x, y, r, col, spin = 0) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(spin);
    ctx.fillStyle = rgb(shade(col, 0.6));
    ctx.beginPath();
    ctx.moveTo(-r * 0.85, -r * 0.55); ctx.lineTo(r * 0.85, -r * 0.55);
    ctx.lineTo(r * 0.62, r * 0.85); ctx.lineTo(-r * 0.62, r * 0.85); ctx.closePath();
    ctx.fill();
    const g = ctx.createLinearGradient(-r, 0, r, 0);
    g.addColorStop(0, rgb(shade(col, 0.9)));
    g.addColorStop(0.4, rgb(shade(col, 1.25)));
    g.addColorStop(1, rgb(shade(col, 0.75)));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-r * 0.8, -r * 0.5); ctx.lineTo(r * 0.8, -r * 0.5);
    ctx.lineTo(r * 0.58, r * 0.78); ctx.lineTo(-r * 0.58, r * 0.78); ctx.closePath();
    ctx.fill();
    ctx.fillStyle = this.tiles[this.pal.indexOf(col)] ?? rgb(col);
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.55, r * 0.85, r * 0.3, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = rgb(shade(col, 1.5));
    ctx.lineWidth = Math.max(1.5, r * 0.12);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(230,230,240,0.9)';
    ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.beginPath();
    ctx.arc(0, -r * 0.45, r * 0.8, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.restore();
  }

  drawFx(ctx, dt) {
    this.fx = this.fx.filter((f) => {
      f.t += dt;
      return f.kind === 'done' ? this.drawDone(ctx, f) : this.drawUnwrap(ctx, f);
    });
  }

  // A full bucket: pop, flash, rings and sparkles, then it flies into the jar at the top.
  drawDone(ctx, f) {
    const t = f.t, col = this.pal[f.pc.color];
    const { cw, ch } = this;
    const ox = this.gx + f.pc.x * cw, oy = this.gy + f.pc.y * ch;
    if (t < 0.24) {
      const k = t / 0.24;
      ctx.save();
      ctx.translate(f.x, f.y);
      const s = 1 + Math.sin(k * Math.PI) * 0.16;
      ctx.scale(s, s);
      ctx.translate(-f.x, -f.y);
      ctx.globalAlpha = 1 - k * 0.6;
      this.drawBucket(ctx, { ...f.pc, lift: 0, show: 0 }, ox, oy, { fill: 1, label: false });
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (1 - k) * 0.8;
      ctx.fillStyle = '#ffffff';
      ctx.fill(this.shapePath(f.pc.cells, ox, oy, 4, 10));
      ctx.restore();
    }
    // shockwave rings
    for (let i = 0; i < 2; i++) {
      const k = (t - i * 0.08) / 0.5;
      if (k <= 0 || k >= 1) continue;
      ctx.strokeStyle = rgb(shade(col, 1.4), (1 - k) * 0.8);
      ctx.lineWidth = 4 * (1 - k) + 1;
      ctx.beginPath();
      ctx.arc(f.x, f.y, Math.min(cw, ch) * (0.4 + ease(k) * 1.1), 0, TAU);
      ctx.stroke();
    }
    // grains thrown out
    if (t < 0.7) {
      const k = t / 0.7;
      for (const c of f.curls) {
        const d = Math.min(cw, ch) * c.d * ease(k) * 0.95;
        ctx.fillStyle = rgb(shade(col, 1.1), 1 - k);
        const sz = this.cell * 1.1 * (1 - k * 0.5);
        ctx.fillRect(f.x + Math.cos(c.a) * d - sz / 2, f.y + Math.sin(c.a) * d + k * k * 20 - sz / 2, sz, sz);
      }
      for (let i = 0; i < 4; i++) {
        const a = i * 1.7 + t * 3;
        star(ctx, f.x + Math.cos(a) * cw * 0.55 * ease(k), f.y + Math.sin(a) * ch * 0.6 * ease(k), 6 * (1 - k), t * 5, `rgba(255,240,200,${1 - k})`);
      }
    }
    // "+N"
    if (t < 0.95) {
      const k = t / 0.95;
      const pop = k < 0.25 ? backOut(k / 0.25) : 1;
      ctx.save();
      ctx.translate(f.x, f.y - Math.min(cw, ch) * 0.3 - ease(k) * 26);
      ctx.scale(pop, pop);
      ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      ctx.font = `700 ${Math.round(Math.min(cw, ch) * 0.42)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(40,20,10,0.75)';
      ctx.strokeText('+' + f.n, 0, 0);
      ctx.fillStyle = rgb(shade(col, 1.3));
      ctx.fillText('+' + f.n, 0, 0);
      ctx.restore();
    }
    // the flight to the jar
    const t0 = 0.16;
    if (t >= t0) {
      const k = Math.min(1, (t - t0) / FLY);
      const e = k * k * (3 - 2 * k);
      const home = this.barTip();
      const cxp = (f.x + home.x) / 2 + (f.x < home.x ? -60 : 60), cyp = Math.min(f.y, home.y) + 30;
      const at = (q) => ({
        x: (1 - q) * (1 - q) * f.x + 2 * (1 - q) * q * cxp + q * q * home.x,
        y: (1 - q) * (1 - q) * f.y + 2 * (1 - q) * q * cyp + q * q * home.y,
      });
      for (let i = 1; i <= 6; i++) {
        const q = Math.max(0, e - i * 0.035);
        const p = at(q);
        ctx.fillStyle = rgb(shade(col, 1.15), 0.5 * (1 - i / 7));
        const sz = this.cell * (1.3 - i * 0.12);
        ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
      }
      const p = at(e);
      this.drawPail(ctx, p.x, p.y, Math.min(cw, ch) * 0.34 * (1 - e * 0.55), col, Math.sin(k * 7) * 0.3);
      if (k >= 1 && !f.landed) {
        f.landed = true;
        this.collected += f.n;
        this.barSegs.push({ c: f.pc.color, n: f.n });
        this.barPop = 1;
        vibrate(10);
      }
    }
    return t < t0 + FLY + 0.05;
  }

  // A gift box at the end of a set: the lid pops off and ribbon bits fly.
  drawUnwrap(ctx, f) {
    const t = f.t;
    const k = Math.min(1, t / 0.5);
    const ox = this.gx + f.pc.x * this.cw, oy = this.gy + f.pc.y * this.ch;
    const bx = this.box(f.pc.cells);
    ctx.save();
    ctx.globalAlpha = 1 - k;
    const cx = f.x, cy = f.y;
    ctx.translate(cx, cy - ease(k) * 26);
    ctx.rotate((f.pc.id % 2 ? 1 : -1) * ease(k) * 0.6);
    const s = 1 - k * 0.3;
    ctx.scale(s, s);
    ctx.translate(-cx, -cy);
    this.drawGift(ctx, { ...f.pc, lift: 0 }, ox, oy);
    ctx.restore();
    if (t < 0.3) {
      ctx.fillStyle = `rgba(255,250,235,${0.6 * (1 - t / 0.3)})`;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(bx.x1 - bx.x0, bx.y1 - bx.y0) * 0.5 * (1 + t * 2), 0, TAU);
      ctx.fill();
    }
    return t < 0.55;
  }

  // The jar: a glass tube at the top that fills with every bucket's sand.
  drawBar(ctx) {
    const b = this.bar;
    const r = b.h / 2;
    const pop = this.barPop;
    ctx.save();
    ctx.translate(b.x + b.w / 2, b.y + r);
    ctx.scale(1 + pop * 0.04, 1 + pop * 0.12);
    ctx.translate(-(b.x + b.w / 2), -(b.y + r));
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(ctx, b.x - 4, b.y - 3, b.w + 8, b.h + 8, r + 4);
    ctx.fill();
    wood(ctx, b.x - 4, b.y - 4, b.w + 8, b.h + 8, r + 4, 3);
    ctx.fillStyle = '#1b1220';
    roundRect(ctx, b.x, b.y, b.w, b.h, r);
    ctx.fill();
    ctx.save();
    roundRect(ctx, b.x, b.y, b.w, b.h, r);
    ctx.clip();
    const fillW = b.w * clamp(this.barShown, 0, 1);
    let x = b.x;
    const scale = this.collected > 0 ? (this.barShown * this.total) / this.collected : 0;
    for (const s of this.barSegs) {
      const w = (s.n / this.total) * b.w * scale;
      if (x >= b.x + fillW) break;
      ctx.fillStyle = this.tiles[s.c];
      ctx.fillRect(x, b.y, Math.min(w, b.x + fillW - x) + 0.6, b.h);
      x += w;
    }
    const sh = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
    sh.addColorStop(0, 'rgba(255,255,255,0.35)');
    sh.addColorStop(0.45, 'rgba(255,255,255,0.05)');
    sh.addColorStop(1, 'rgba(0,0,0,0.25)');
    ctx.fillStyle = sh;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.restore();
    // a burst where new sand lands
    if (pop > 0) {
      const tip = this.barTip();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + this.time;
        star(ctx, tip.x + Math.cos(a) * 14 * (1 - pop + 0.3), tip.y + Math.sin(a) * 10 * (1 - pop + 0.3), 4 * pop, a, `rgba(255,240,200,${pop})`);
      }
    }
    ctx.restore();
    // set markers under the jar
    if (this.waves > 1) {
      const n = this.waves, sz = 11, gap = 8;
      const total = n * sz + (n - 1) * gap;
      for (let i = 0; i < n; i++) {
        const x = b.x + b.w / 2 - total / 2 + i * (sz + gap), y = b.y + b.h + 12;
        const done = i < this.wave, cur = i === this.wave && this.state !== 'won';
        const s = cur ? 1 + Math.sin(this.time * 4) * 0.08 : 1;
        ctx.save();
        ctx.translate(x + sz / 2, y + sz / 2);
        ctx.scale(s, s);
        ctx.fillStyle = done ? '#f3e7cc' : cur ? 'rgba(243,231,204,0.85)' : 'rgba(243,231,204,0.25)';
        roundRect(ctx, -sz / 2, -sz / 2, sz, sz, 2.5);
        ctx.fill();
        if (done || cur) {
          ctx.fillStyle = done ? '#2f7a55' : 'rgba(47,122,85,0.8)';
          ctx.fillRect(-1.2, -sz / 2, 2.4, sz);
          ctx.fillRect(-sz / 2, -1.2, sz, 2.4);
        }
        ctx.restore();
      }
    }
  }

  drawBanner(ctx) {
    const bn = this.banner;
    if (!bn) return;
    const t = this.time - bn.t0;
    if (t < 0) return;
    if (t > bn.life) { this.banner = null; return; }
    const inK = Math.min(1, t / 0.32), outK = bn.life - t < 0.3 ? (bn.life - t) / 0.3 : 1;
    const { W } = this.cv;
    const cx = W / 2;
    const cy = bn.sub ? this.sy + this.S * 0.45 : this.gy + (this.GH * this.ch) / 2;
    const fs = bn.big ? 26 : 22;
    ctx.save();
    ctx.translate(cx, cy);
    const s = backOut(inK) * (0.6 + 0.4 * outK);
    ctx.scale(s, s);
    ctx.globalAlpha = outK;
    ctx.font = `700 ${fs}px ${FONT}`;
    const tw = ctx.measureText(bn.text).width + 46;
    const h = fs * 1.9;
    // ribbon tails
    ctx.fillStyle = '#8e2430';
    for (const sgn of [-1, 1]) {
      ctx.beginPath();
      const x0 = sgn * (tw / 2 - 6), x1 = sgn * (tw / 2 + 22);
      ctx.moveTo(x0, -h * 0.32); ctx.lineTo(x1, -h * 0.32); ctx.lineTo(x1 - sgn * 10, h * 0.1);
      ctx.lineTo(x1, h * 0.52); ctx.lineTo(x0, h * 0.52); ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    roundRect(ctx, -tw / 2, -h / 2 + 4, tw, h, 10);
    ctx.fill();
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, '#e2525e');
    g.addColorStop(1, '#b8323f');
    ctx.fillStyle = g;
    roundRect(ctx, -tw / 2, -h / 2, tw, h, 10);
    ctx.fill();
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = 'rgba(255,235,200,0.6)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, -tw / 2 + 5, -h / 2 + 5, tw - 10, h - 10, 7);
    ctx.stroke();
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(90,10,20,0.5)';
    ctx.fillText(bn.text, 0, 2.5);
    ctx.fillStyle = '#fff6e4';
    ctx.fillText(bn.text, 0, 0);
    if (bn.sub) {
      const k = clamp((t - 0.35) / 0.3, 0, 1);
      ctx.globalAlpha = outK * k;
      ctx.font = `600 15px ${FONT}`;
      ctx.fillStyle = 'rgba(255,243,224,0.92)';
      ctx.fillText(bn.sub, 0, h / 2 + 22);
      ctx.globalAlpha = outK;
    }
    if (bn.perfect) {
      // a little gold seal pops in, with a twinkle
      const k = clamp((t - 0.6) / 0.35, 0, 1);
      if (k > 0) {
        ctx.save();
        ctx.translate(0, h / 2 + 66);
        ctx.scale(backOut(k), backOut(k));
        ctx.rotate(Math.sin(t * 2) * 0.06);
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        this.starShape(ctx, 0, 3, 26);
        ctx.fillStyle = '#f4c868';
        this.starShape(ctx, 0, 0, 26);
        ctx.fillStyle = '#c98f2a';
        ctx.font = `700 12px ${FONT}`;
        ctx.fillText('PAR', 0, 1);
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        this.starShape(ctx, -6, -8, 6);
        ctx.restore();
        star(ctx, 30, h / 2 + 50, 7 * (0.6 + 0.4 * Math.sin(t * 5)), t, 'rgba(255,240,200,0.9)');
        star(ctx, -32, h / 2 + 80, 5 * (0.6 + 0.4 * Math.sin(t * 4 + 1)), -t, 'rgba(255,240,200,0.8)');
      }
    }
    ctx.restore();
  }

  starShape(ctx, x, y, r) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.48 : r;
      ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
  }

  drawToast(ctx) {
    let text = null, t = 0;
    if (this.thinking != null && this.time - this.thinking > 0.25) { text = 'Thinking…'; t = 1; }
    else if (this.state === 'loading' && !this.banner) { text = 'Wrapping the next set…'; t = 1; }
    if (!text) return;
    const { W } = this.cv;
    const y = this.gy + this.GH * this.ch - 20;
    ctx.save();
    ctx.font = `600 14px ${FONT}`;
    const w = ctx.measureText(text).width + 30;
    const bob = Math.sin(this.time * 3) * 2;
    const s = t < 0.25 ? backOut(t / 0.25) : 1;
    ctx.translate(W / 2, y + bob);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(30,14,10,0.88)';
    roundRect(ctx, -w / 2, -17, w, 34, 17);
    ctx.fill();
    ctx.strokeStyle = 'rgba(244,200,104,0.7)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, -w / 2, -17, w, 34, 17);
    ctx.stroke();
    ctx.fillStyle = '#fff3e0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 1);
    ctx.restore();
  }

  drawConfetti(ctx, dt) {
    const { H } = this.cv;
    this.confetti = this.confetti.filter((c) => {
      c.t += dt;
      c.vy += 900 * dt;
      c.vx *= 1 - dt * 1.2;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.r += c.vr * dt;
      if (c.y > H + 20 || c.t > 4) return false;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.r);
      ctx.fillStyle = c.col;
      ctx.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2);
      ctx.restore();
      return true;
    });
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.brain.destroy();
    this.cv.destroy();
  }
}
