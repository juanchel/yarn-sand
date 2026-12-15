// Sand Catch for the main campaign: the rules live in catch-core.js, this is the show.
//
// The picture is coloured sand in a wooden frame. Under it a conveyor belt carries
// cradles from left to right, round and round. Tapping a front pail in the tray drops it into
// the next free cradle; as it rides along it catches its colour from the few columns of sand
// just above it. Grains hop down into the pail, the sand above slumps, and a full pail pops
// and flies into the progress tube at the top.

import { rgb, shade, clamp, roundRect, vibrate, mulberry32, Canvas, EMPTY, FastForward } from './util.js';
import { FONT } from './spool.js';
import { obstacleSprite, placeObstacles } from './obstacles.js';
import * as C from './catch-core.js';
import { sound } from './sound.js';

const TAU = Math.PI * 2;
const ease = (k) => 1 - Math.pow(1 - k, 3);
const lerp = (a, b, k) => a + (b - a) * k;
const backOut = (k) => { const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
const SIZE = [1, 0.78, 0.64]; // supply pail sizes by depth
const FLY = 0.32;             // seconds for a pail to hop from the tray to its cradle
const SHIP = 0.85;            // seconds for a full pail's celebration and flight
const BAND = 10;              // belt front face thickness
const GAP = 44;               // clear air between the picture and the tops of the pails

export function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function star(ctx, x, y, r, rot, fill) {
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

export function wood(ctx, x, y, w, h, r, seed = 1) {
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, '#c98d55'); g.addColorStop(0.07, '#9c6436'); g.addColorStop(1, '#6e4122');
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, r); ctx.fill();
  ctx.save();
  roundRect(ctx, x, y, w, h, r); ctx.clip();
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
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(x, y + h - 3, w, 3);
  ctx.restore();
}

export class CatchGame {
  constructor(stage, grid, diff, cb, seed) {
    this.cb = cb;
    this.grid = grid;
    if (grid.layout) grid = placeObstacles(grid, grid.layout);
    this.N = grid.size;
    this.pal = grid.palette;
    this.names = C.colorNames(this.pal);
    // Speed up playback together with the pail flights. Changing the ticks per lap
    // or the landing delay would change which grains the authored routes collect.
    // Keep the time to fall a full board constant as campaign grids grow.
    this.pace = (diff.pace ?? 1) * this.N / (diff.paceReferenceSize ?? this.N);
    this.tps = diff.sandSpeed ?? 21;
    const slots = diff.slots ?? 4;
    const lap = diff.lapTicks ?? Math.max(slots * 8, Math.round((this.tps * (diff.lapTime ?? 5.5)) / slots) * slots);
    // a pail starts catching a moment after it lands on the belt, not the instant it is tapped
    const delay = Math.ceil((FLY + 0.04) * this.tps);
    this.opts = { slots, spread: diff.spread ?? 1, tones: seed || 1, lap, reach: diff.reach ?? 2, rate: diff.catchRate ?? 1, delay };
    this.pauseWhenQuiet = !!diff.route;
    // rocks: re-rolled in the rare case a layout leaves sand that can never drain
    if (diff.giant) {
      const columns = [[], [], [], []];
      C.create(grid).total.forEach((need, color) => {
        if (need) columns[color % 4].push({ id: color, color, need });
      });
      this.deal = { columns };
    } else if (diff.route) {
      this.deal = C.campaignDeal(diff.route, seed);
    } else for (let t = 0; ; t++) {
      let g = diff.rocks ? C.addRocks(grid, { rocks: diff.rocks, seed: seed + t * 7 }) : grid;
      if (diff.wet) g = C.addWet(g, { wet: diff.wet, seed: seed + t * 7 });
      try {
        this.deal = C.makeDeal(g, { seed, slots, spread: this.opts.spread, lap, reach: this.opts.reach, rate: this.opts.rate, delay,
          tweaks: diff.tweaks ?? 6, maxCap: diff.maxCap });
        grid = g;
        break;
      } catch (e) { if (t > 10) throw e; }
    }
    this.s = C.create(grid, this.deal, this.opts);
    this.total = C.remaining(this.s);
    this.history = [];
    this.parts = [];
    this.inflight = new Map(); // pail id -> grains still falling into it
    this.leaving = [];         // full pails still riding while their last grains land
    this.fx = [];
    this.vis = new Map(); // pail id -> { fly, shake, kick }
    this.segs = [];       // progress tube stripes: { col, color, n, at }
    this.barShown = 0;
    this.time = 0;
    this.fastForward = new FastForward();
    this.acc = 0;
    this.fills = 0;
    this.shakeBoard = 0;
    this.slotFlash = 0;
    this.state = 'play';
    this.dirty = true;
    this.cv = new Canvas(stage, () => this.layout());
    this.layout();
    this.onDown = (e) => this.tap(e);
    this.cv.canvas.addEventListener('pointerdown', this.onDown);
    this.last = performance.now();
    this.frame = (t) => this.loop(t);
    this.raf = requestAnimationFrame(this.frame);
    cb.onMoves?.(0);
  }

  // ---- Layout & art --------------------------------------------------------------------

  layout() {
    const { W, H } = this.cv;
    const R = Math.min(27, ((W - 24) / 4) * 0.3);
    const top = 50;
    // first guess the picture size, then size the pails to the belt and fit everything
    let P = Math.min(W - 44, 420);
    let pr = 0, belt = 0, below = 0, D = 0;
    for (let i = 0; i < 2; i++) {
      pr = clamp((P / this.opts.slots) * 0.28, 13, 24);
      D = pr * 0.9; // depth of the belt's top surface, seen from three-quarters above
      // floor lip to the top of the belt: room for the grains to drop into the pails
      belt = 11 + GAP + 2.18 * pr - 0.55 * D;
      below = belt + D + BAND + 28 + R * 1.6 + R * 3.75 + R * 0.9 + 14 + 8;
      P = Math.max(140, Math.min(W - 44, H - top - below));
    }
    const spare = Math.max(0, H - top - below - P);
    const py = top + Math.min(spare * 0.35, 24);
    Object.assign(this, { P, R, pr, D, px: (W - P) / 2, py, cell: P / this.N });
    this.beltY = py + P + belt + Math.min(spare * 0.15, 12);
    this.colW = Math.min(84, (W - 24) / 4);
    this.colX = [0, 1, 2, 3].map((c) => W / 2 + (c - 1.5) * this.colW);
    this.supY = this.beltY + D + BAND + 28 + R * 1.6 + Math.min(spare * 0.25, 16);
    this.bar = { x: W * 0.1, y: 24, w: W * 0.8, h: 16 };
    this.buildArt();
  }

  buildArt() {
    const { dpr } = this.cv;
    const { N, P } = this;
    const u = Math.max(2, Math.ceil(this.cell * dpr));
    const rng = mulberry32(4242);
    this.sprites = this.pal.map((col) => [0, 1, 2, 3].map((t) => {
      const c = canvasOf(u, u), g = c.getContext('2d');
      const base = shade(col, 0.9 + t * 0.05);
      g.fillStyle = rgb(base);
      g.fillRect(0, 0, u, u);
      for (let i = 0; i < Math.round(u * u * 0.2); i++) {
        g.fillStyle = rgb(shade(base, rng() < 0.5 ? 1.18 : 0.82), 0.6);
        const sz = rng() < 0.25 ? 2 : 1;
        g.fillRect(Math.floor(rng() * u), Math.floor(rng() * u), sz, sz);
      }
      const gr = g.createLinearGradient(0, 0, 0, u);
      gr.addColorStop(0, 'rgba(255,255,255,0.12)');
      gr.addColorStop(0.45, 'rgba(255,255,255,0)');
      gr.addColorStop(1, 'rgba(0,0,0,0.14)');
      g.fillStyle = gr;
      g.fillRect(0, 0, u, u);
      return c;
    }));
    // wet sand: the same colour, darker and glossy, with a few bright glints
    this.wetSprites = this.sprites.map((row, ci) => row.map((src) => {
      const c = canvasOf(u, u), g = c.getContext('2d');
      g.drawImage(src, 0, 0);
      g.fillStyle = 'rgba(20,10,30,0.22)'; g.fillRect(0, 0, u, u);
      // a glossy sheen across the top
      const sh = g.createLinearGradient(0, 0, u, u);
      sh.addColorStop(0, 'rgba(200,230,255,0.28)'); sh.addColorStop(0.5, 'rgba(200,230,255,0)');
      g.fillStyle = sh; g.fillRect(0, 0, u, u);
      for (let i = 0; i < Math.max(2, u * u * 0.05); i++) { g.fillStyle = 'rgba(235,248,255,0.8)'; g.fillRect(Math.floor(rng() * u), Math.floor(rng() * u), 1, 1); }
      return c;
    }));
    this.rockSprite = obstacleSprite(u, 'stone');
    // sand tiles to fill pails and the progress tube
    const m = new DOMMatrix([1 / dpr, 0, 0, 1 / dpr, 0, 0]);
    this.tiles = this.pal.map((_, ci) => {
      const c = canvasOf(u * 4, u * 4), g = c.getContext('2d');
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) g.drawImage(this.sprites[ci][Math.floor(rng() * 4)], x * u, y * u);
      const p = this.cv.ctx.createPattern(c, 'repeat');
      p.setTransform(m);
      return p;
    });
    const D = P * dpr;
    this.edges = Float64Array.from({ length: N + 1 }, (_, i) => Math.round((i * D) / N));
    this.layer = canvasOf(D, D);
    this.lctx = this.layer.getContext('2d');
    // night sky behind the sand
    this.sky = canvasOf(D, D);
    const s = this.sky.getContext('2d');
    const g = s.createLinearGradient(0, 0, 0, D);
    g.addColorStop(0, '#1d1316'); g.addColorStop(1, '#30202a');
    s.fillStyle = g;
    s.fillRect(0, 0, D, D);
    const r2 = mulberry32(77);
    for (let i = 0; i < 46; i++) {
      s.fillStyle = `rgba(255,248,220,${0.15 + r2() * 0.5})`;
      s.beginPath();
      s.arc(r2() * D, r2() * D * 0.9, (r2() < 0.15 ? 1.4 : 0.8) * dpr, 0, TAU);
      s.fill();
    }
    this.dirty = true;
  }

  drawSandLayer() {
    const { N } = this, a = this.s.a, g = this.lctx, e = this.edges;
    g.clearRect(0, 0, this.layer.width, this.layer.height);
    for (let y = 0; y < N; y++) {
      const y0 = e[y], hh = e[y + 1] - y0;
      for (let x = 0; x < N; x++) {
        const v = a[y * N + x];
        if (v === EMPTY) continue;
        if (v === C.ROCK) { g.drawImage(this.rockSprite, e[x], y0, e[x + 1] - e[x], hh); continue; }
        if (v & C.WET) { g.drawImage(this.wetSprites[v & 15][(v >> 4) & 3], e[x], y0, e[x + 1] - e[x], hh); continue; }
        g.drawImage(this.sprites[v & 15][(v >> 4) & 3], e[x], y0, e[x + 1] - e[x], hh);
      }
    }
    // wet clumps get an outline: lit along the top and left, shaded along the bottom and right
    const wet = (k) => k >= 0 && k < N * N && a[k] !== EMPTY && a[k] !== C.ROCK && (a[k] & C.WET);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const k = y * N + x;
        if (!wet(k)) continue;
        const x0 = e[x], x1 = e[x + 1], y0 = e[y], y1 = e[y + 1], t = Math.max(1, (x1 - x0) * 0.2);
        g.fillStyle = 'rgba(210,235,255,0.55)';
        if (!wet(k - N)) g.fillRect(x0, y0, x1 - x0, t);
        if (x === 0 || !wet(k - 1)) g.fillRect(x0, y0, t, y1 - y0);
        g.fillStyle = 'rgba(10,5,20,0.6)';
        if (!wet(k + N)) g.fillRect(x0, y1 - t, x1 - x0, t);
        if (x === N - 1 || !wet(k + 1)) g.fillRect(x1 - t, y0, t, y1 - y0);
      }
    }
    // a bright lip wherever sand meets the air
    g.fillStyle = 'rgba(255,250,235,0.3)';
    for (let y = 1; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (a[y * N + x] === EMPTY || a[y * N + x] === C.ROCK || a[(y - 1) * N + x] !== EMPTY) continue;
        g.fillRect(e[x], e[y], e[x + 1] - e[x], Math.max(1, (e[y + 1] - e[y]) * 0.22));
      }
    }
    this.dirty = false;
  }

  // ---- The belt ------------------------------------------------------------------------

  /** Where cradle k is drawn: x, the pail's centre y, and how far it has gone round a roller. */
  cradle(k) {
    const pos = C.slotPos(this.s, k, this.state === 'lost' ? 0 : this.acc);
    const N = this.N, edge = 1.6;
    // sinks away over the right roller, rises again at the left
    const dip = pos > N - edge ? (pos - (N - edge)) / edge : pos < edge * 0.6 ? 1 - pos / (edge * 0.6) : 0;
    const sy = this.beltY + this.D * 0.55; // where the pail stands on the belt
    return { x: this.px + (pos + 0.5) * this.cell, y: sy - this.pr * 0.86 + dip * this.pr * 0.7, sy, dip, pos };
  }

  // ---- Input ---------------------------------------------------------------------------

  tap(e) {
    if (this.state !== 'play') return;
    const p = this.cv.pos(e);
    for (let c = 0; c < 4; c++) {
      const sp = this.supplyPos(c, 0);
      if (Math.abs(p.x - sp.x) < this.colW / 2 && Math.abs(p.y - sp.y) < this.R * 1.6) { this.take(c); return; }
    }
    this.s.slots.forEach((b, k) => {
      if (!b) return;
      const q = this.cradle(k);
      if (Math.hypot(p.x - q.x, p.y - q.y) < this.pr * 1.4) {
        this.v(b.id).shake = 0.4;
      }
    });
  }

  v(id) {
    if (!this.vis.has(id)) this.vis.set(id, { fly: null, shake: 0, kick: 0 });
    return this.vis.get(id);
  }

  take(c) {
    const s = this.s;
    const b = s.supply[c][0];
    if (!b) return;
    if (C.freeSlot(s) < 0) {
      this.v(b.id).shake = 0.4;
      this.slotFlash = 0.6;
      vibrate(30);
      this.say('The belt is full');
      return;
    }
    // a full pail still waiting for grains in the cradle we are about to fill goes now
    const k = C.freeSlot(s), old = this.leaving.find((l) => l.k === k);
    if (old) this.launch(old);
    this.history.push({ s: C.clone(s), segs: this.segs.map((g) => ({ ...g, at: 0 })), acc: this.acc });
    C.place(s, c);
    sound('launch');
    vibrate(8);
    const from = this.supplyPos(c, 0);
    this.v(b.id).fly = { x: from.x, y: from.y, t: 0, dur: FLY };
    s.supply[c].slice(0, 3).forEach((o, d) => { this.v(o.id).fly = { ...this.supplyPos(c, d + 1), t: 0, dur: 0.24, flat: true }; });
    this.fills = 0;
    this.cb.onMoves?.(s.taps);
  }

  undo() {
    if (this.state === 'won') return;
    const h = this.history.pop();
    if (!h) return;
    this.s = h.s;
    this.segs = h.segs;
    this.acc = h.acc;
    this.state = 'play';
    this.fx = this.fx.filter((f) => f.k === 'confetti');
    this.parts = [];
    this.inflight.clear();
    this.leaving = [];
    this.toast = null;
    this.cascade = null;
    this.dirty = true;
    this.cb.onMoves?.(this.s.taps);
  }

  // ---- Simulation ----------------------------------------------------------------------

  onTx(t) {
    sound('grain');
    this.spawnGrain(t.x, t.color, t.k, t.id);
    if (t.full) this.leaving.push({ id: t.id, color: t.color, n: this.capOf(t.id), k: t.k, wait: 0 });
  }

  // Full pails keep riding until their last grain lands, pause a beat, then lift off.
  stepLeaving(dt) {
    for (const l of this.leaving.slice()) {
      if (this.inflight.get(l.id)) continue;
      l.wait += dt;
      if (l.wait >= 0.18) this.launch(l);
    }
  }

  launch(l) {
    this.leaving = this.leaving.filter((o) => o !== l);
    this.inflight.delete(l.id);
    this.ship(l.color, l.n, this.cradle(l.k), l.k);
  }

  capOf(id) {
    // the pail just left its cradle; find its size in the last snapshot or the deal
    for (const col of this.deal.columns) for (const b of col) if (b.id === id) return b.need;
    return 0;
  }

  spawnGrain(x, color, k, id) {
    this.inflight.set(id, (this.inflight.get(id) || 0) + 1);
    this.parts.push({ x, color, k, id, t: 0, dur: 0.58 + Math.random() * 0.16, tone: Math.floor(Math.random() * 4),
      s: Math.max(2.5, this.cell * (0.7 + Math.random() * 0.3)), jit: (Math.random() - 0.5) * this.pr * 0.6 });
  }

  ship(color, n, at, ck) {
    this.fills++;
    if (this.state === 'play') sound(this.fills > 1 ? 'cascade' : 'clear');
    const rnd = Math.random;
    this.fx.push({
      k: 'done', x: at.x, y: at.y, ck, color, n, t: 0, life: SHIP,
      sparks: Array.from({ length: 12 }, (_, i) => ({ a: (i / 12) * TAU + rnd() * 0.4, v: 70 + rnd() * 120, size: 3 + rnd() * 4, tw: rnd() * TAU })),
      trail: [],
    });
    this.segs.push({ col: this.pal[color], color, n, at: this.time + SHIP });
    if (this.fills >= 2) this.cascade = { n: this.fills, t: 0 };
    vibrate(this.fills >= 2 ? [12, 30, 18] : 14);
  }

  win() {
    if (this.state === 'won') return;
    this.state = 'won';
    sound('win');
    this.winAt = this.time;
    vibrate([20, 40, 20, 40, 60]);
    const cx = this.px + this.P / 2, cy = this.py + this.P / 2;
    for (let n = 0; n < 80; n++) {
      const a = Math.random() * TAU, sp = 160 + Math.random() * 340;
      this.fx.push({ k: 'confetti', x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 220, color: n % this.pal.length,
        rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 14, t: 0, life: 1.6 + Math.random() * 0.6, delay: 0.5 });
    }
    setTimeout(() => this.state === 'won' && this.cb.onWin(), 2300);
  }

  // The rescue: the pails on the belt right now become magnets and pull their colour down
  // through the sand until they are full. Once per level.
  canRevive() { return this.state === 'lost' && !this.s.magnet; }

  revive() {
    if (!this.canRevive()) return false;
    const ids = this.s.slots.filter(Boolean).map((b) => b.id);
    for (const st of [this.s, ...this.history.map((h) => h.s)]) st.magnet = ids;
    this.magnetAt = this.time;
    this.state = 'play';
    this.toast = null;
    this.dirty = true;
    return true;
  }

  lose() {
    this.state = 'lost';
    sound('lose');
    this.shakeBoard = 0.5;
    vibrate([60, 40, 60]);
    const msg = C.explain(this.s, this.names).replace(/ Undo your last bucket\.$/, '').replace('buckets', 'pails');
    setTimeout(() => this.state === 'lost' && this.cb.onLose(msg), 900);
  }

  // ---- Loop ----------------------------------------------------------------------------

  endgame() {
    if (this.state !== 'play') return false;
    const waiting = this.s.supply.reduce((n, column) => n + column.length, 0);
    const free = this.s.slots.filter(slot => !slot).length;
    if (waiting <= free) return true;
    return this.s.total.filter((count, color) => count > this.s.delivered[color]).length === 1;
  }

  loop(now) {
    const real = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const dt = real * this.pace * this.fastForward.speed(real, this.endgame());
    this.time += dt;
    this.update(dt);
    this.draw(dt);
    this.raf = requestAnimationFrame(this.frame);
  }

  update(dt) {
    this.stepLeaving(dt);
    if (this.state === 'lost') return;
    if (this.pauseWhenQuiet && C.quiet(this.s)) this.acc = 0;
    else this.acc += dt * this.tps;
    let n = 0;
    while (this.acc >= 1 && n++ < 6) {
      // On authored boards the player can study the next pail indefinitely.
      // Advancing the idle belt would change the drop point and the next cascade.
      this.acc -= 1;
      const r = C.tick(this.s, (t) => this.onTx(t));
      if (r.broken) {
        sound('rock');
        for (const ledge of r.broken) this.fx.push({ k: 'rock', ledge, t: 0, life: 0.7 });
      }
      if (r.moved || r.got) this.dirty = true;
      if (this.pauseWhenQuiet && C.quiet(this.s)) this.acc = 0;
    }
    if (this.acc >= 1) this.acc %= 1;
    if (this.state !== 'play') return;
    const st = C.status(this.s);
    if (st === 'won') this.win();
    else if (st === 'lost') this.lose();
    else if (st === 'stuck') console.error('Sand Catch: free cradles, no supply, sand left. Deal is broken.');
  }

  // ---- Drawing -------------------------------------------------------------------------

  drawLedge({ x, y, length, color }) {
    const { ctx } = this.cv, u = this.cell;
    const w = length * u, r = Math.max(10, u * 1.4);
    ctx.save();
    ctx.translate(this.px + x * u, this.py + (y + 0.5) * u);
    ctx.strokeStyle = '#352637';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0, -u / 2, w, u);
    ctx.fillStyle = rgb(this.pal[color]);
    ctx.fillRect(0, -u / 2, w, 2);
    // A pale rim keeps even the darkest gem legible against the stone.
    ctx.translate(w / 2, 0);
    ctx.beginPath();
    ctx.moveTo(0, -r); ctx.lineTo(r, 0); ctx.lineTo(0, r); ctx.lineTo(-r, 0);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6; ctx.stroke();
    ctx.strokeStyle = '#fff1ce'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fill();
    ctx.fillStyle = '#ffffff99';
    ctx.beginPath();
    ctx.moveTo(-r * .75, 0); ctx.lineTo(0, -r * .75); ctx.lineTo(0, -r * .35);
    ctx.fill();
    ctx.restore();
  }

  drawRubble({ x, y, length, color }, q) {
    const { ctx } = this.cv, u = this.cell;
    ctx.save();
    ctx.globalAlpha = 1 - q * q;
    for (let i = 0; i < length; i++) {
      const dx = (i + .5 - length / 2) * .55 * q;
      const dy = 9 * q * q - (3 + i * 7 % 6) * q;
      ctx.save();
      ctx.translate(this.px + (x + i + .5 + dx) * u, this.py + (y + .5 + dy) * u);
      ctx.rotate(q * (i % 2 ? 5 : -5));
      ctx.drawImage(this.rockSprite, -.45 * u, -.45 * u, .9 * u, .9 * u);
      ctx.fillStyle = rgb(this.pal[color]);
      ctx.fillRect(0, -u * q, u * .45, u * .45);
      ctx.restore();
    }
    ctx.restore();
  }

  draw(dt) {
    const { ctx, W, H } = this.cv;
    const { px, py, P } = this;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (this.shakeBoard > 0) {
      this.shakeBoard = Math.max(0, this.shakeBoard - dt);
      ctx.translate(Math.sin(this.time * 70) * 14 * this.shakeBoard, 0);
    }
    this.drawBar(dt);

    // sand picture in a wooden frame
    ctx.fillStyle = 'rgba(15,5,3,0.45)';
    roundRect(ctx, px - 12, py - 8, P + 24, P + 24, 12); ctx.fill();
    wood(ctx, px - 11, py - 11, P + 22, P + 22, 11, 7);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    roundRect(ctx, px - 3, py - 3, P + 6, P + 6, 5); ctx.fill();
    if (this.dirty) this.drawSandLayer();
    ctx.drawImage(this.sky, px, py, P, P);
    ctx.drawImage(this.layer, px, py, P, P);
    for (const ledge of this.s.ledges) {
      if (this.s.a[ledge.y * this.N + ledge.x] === C.ROCK) this.drawLedge(ledge);
    }
    for (const f of this.fx) if (f.k === 'rock') this.drawRubble(f.ledge, f.t / f.life);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(px, py, P, 3);
    ctx.fillRect(px, py, 3, P);
    if (this.state === 'won') this.drawWinPicture();
    this.drawFloor();

    this.drawBelt(dt);
    this.drawSupply(dt);
    this.fx = this.fx.filter((f) => (f.t += dt) < f.life + (f.delay || 0));
    for (const f of this.fx) if (f.k === 'done') this.drawDone(f);
    for (const f of this.fx) if (f.k === 'confetti') this.drawConfetti(f, dt);
    this.drawToast(dt);
    ctx.restore();
  }

  drawWinPicture() {
    const { ctx } = this.cv;
    const { px, py, P } = this;
    const k = clamp((this.time - this.winAt) / 1.2, 0, 1);
    if (!this.pixPic) {
      const c = canvasOf(this.N, this.N), g = c.getContext('2d'), img = g.createImageData(this.N, this.N);
      this.grid.cells.forEach((v, i) => { if (v === EMPTY) return; const [r, gg, b] = this.pal[v]; img.data.set([r, gg, b, 255], i * 4); });
      g.putImageData(img, 0, 0);
      this.pixPic = c;
    }
    ctx.save();
    ctx.globalAlpha = ease(k);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.pixPic, px, py + (1 - ease(k)) * 18, P, P);
    ctx.restore();
    ctx.fillStyle = `rgba(255,240,200,${0.45 * Math.sin(Math.PI * k)})`;
    ctx.fillRect(px, py, P, P);
  }

  // A brass lip under the picture: the bottom row the pails catch from.
  drawFloor() {
    const { ctx } = this.cv;
    const { px, py, P } = this;
    const y = py + P + 4;
    const g = ctx.createLinearGradient(0, y, 0, y + 8);
    g.addColorStop(0, '#f5d27a'); g.addColorStop(1, '#a46a22');
    ctx.fillStyle = g;
    roundRect(ctx, px - 4, y, P + 8, 7, 3.5); ctx.fill();
  }

  drawBelt(dt) {
    const { ctx } = this.cv;
    const { px, P, pr, cell, N, beltY } = this;
    const s = this.s, row = (N - 1) * N;
    const x0 = px - 16, x1 = px + P + 16;
    const phase = ((s.t + (this.state === 'lost' ? 0 : this.acc)) / s.lap) * P;
    const reach = s.reach;

    // the belt, seen from three-quarters above: a rubber top you can see onto, a thin front
    // edge, and a brass roller at each end
    const D = this.D, H = D + BAND, rad = H / 2;
    const free = s.slots.filter((b) => !b).length;
    const danger = this.state === 'play' && free <= 1 && s.supply.some((c) => c.length) ? 0.5 + 0.5 * Math.sin(this.time * 7) : 0;
    this.slotFlash = Math.max(0, this.slotFlash - dt);
    const red = this.state === 'lost' || this.slotFlash > 0 ? 1 : danger;
    ctx.fillStyle = 'rgba(15,5,3,0.45)';
    roundRect(ctx, x0, beltY + 6, x1 - x0, H, rad); ctx.fill();
    ctx.save();
    roundRect(ctx, x0, beltY, x1 - x0, H, rad); ctx.clip();
    const top = ctx.createLinearGradient(0, beltY, 0, beltY + D);
    top.addColorStop(0, '#3a2d2a'); top.addColorStop(1, '#5a4741');
    ctx.fillStyle = top;
    ctx.fillRect(x0, beltY, x1 - x0, D);
    // treads across the top, sliding right
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 2;
    const step = 12;
    for (let x = x0 - step + (phase % step); x < x1 + step; x += step) {
      ctx.beginPath(); ctx.moveTo(x - 2, beltY); ctx.lineTo(x + 2, beltY + D); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,230,200,0.07)';
    for (let x = x0 - step + (phase % step) + 2; x < x1 + step; x += step) {
      ctx.beginPath(); ctx.moveTo(x - 2, beltY); ctx.lineTo(x + 2, beltY + D); ctx.stroke();
    }
    // front face
    const front = ctx.createLinearGradient(0, beltY + D, 0, beltY + H);
    front.addColorStop(0, '#2a1f1d'); front.addColorStop(1, '#140e0d');
    ctx.fillStyle = front;
    ctx.fillRect(x0, beltY + D, x1 - x0, BAND);
    ctx.fillStyle = 'rgba(255,230,200,0.18)';
    ctx.fillRect(x0, beltY + D - 1, x1 - x0, 1.5);
    // a cup in the belt for each cradle, glowing red when the belt is nearly full
    s.slots.forEach((b, k) => {
      const q = this.cradle(k);
      ctx.save();
      ctx.globalAlpha = 1 - q.dip;
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath(); ctx.ellipse(q.x, q.sy, pr * 0.82, D * 0.3, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = !b && red ? `rgba(255,110,90,${0.5 + red * 0.5})` : 'rgba(255,214,140,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(q.x, q.sy, pr * 0.82, D * 0.3, 0, 0.15, Math.PI - 0.15); ctx.stroke();
      ctx.restore();
    });
    ctx.restore();
    for (const rx of [x0 + rad, x1 - rad]) {
      ctx.fillStyle = '#7a4a26';
      ctx.beginPath(); ctx.arc(rx, beltY + rad, rad, 0, TAU); ctx.fill();
      const hub = ctx.createRadialGradient(rx - rad * 0.3, beltY + rad * 0.7, 1, rx, beltY + rad, rad * 0.8);
      hub.addColorStop(0, '#f5d27a'); hub.addColorStop(1, '#a46a22');
      ctx.fillStyle = hub;
      ctx.beginPath(); ctx.arc(rx, beltY + rad, rad * 0.78, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(90,50,15,0.7)';
      ctx.lineWidth = 1.5;
      const a = (phase / (rad * 0.8)) % TAU;
      for (let i = 0; i < 3; i++) {
        const t = a + (i * TAU) / 3;
        ctx.beginPath(); ctx.moveTo(rx, beltY + rad);
        ctx.lineTo(rx + Math.cos(t) * rad * 0.7, beltY + rad + Math.sin(t) * rad * 0.7); ctx.stroke();
      }
    }

    // grains drop from the sand into the pail mouths, then the pails are drawn over them
    this.drawGrains(dt);

    // pails riding in their cups (the count only drops as grains actually land),
    // plus full ones still riding while their last grains fall in
    const riders = s.slots.map((b, k) => b && { id: b.id, color: b.color, need: b.need, cap: b.cap, k }).filter(Boolean);
    for (const l of this.leaving) riders.push({ id: l.id, color: l.color, need: 0, cap: l.n, k: l.k });
    if (s.magnet) this.drawMagnets(s);
    for (const b of riders) {
      const q = this.cradle(b.k);
      const o = this.v(b.id);
      o.kick = Math.max(0, o.kick - dt * 6);
      const p = this.flyPos(b.id, q.x, q.y, dt);
      const shown = b.need + (this.inflight.get(b.id) || 0);
      ctx.save();
      ctx.globalAlpha = o.fly ? 1 : 1 - q.dip;
      this.drawPail(p.x + this.shakeX(b.id, dt), p.y, pr, b.color, {
        label: shown, fill: 1 - shown / b.cap, scale: p.sc * (1 + o.kick * 0.08),
      });
      ctx.restore();
    }

    if (s.taps === 0 && s.slots.every((b) => !b)) {
      ctx.font = `600 ${Math.round(clamp(P * 0.04, 11, 14))}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const yy = (this.py + P + beltY) / 2 + 4;
      const t1 = 'Pails ride the belt and catch their colour', t2 = 'from the sand just above them';
      const w = ctx.measureText(t1).width + 24;
      ctx.fillStyle = 'rgba(30,14,12,0.82)';
      roundRect(ctx, this.cv.W / 2 - w / 2, yy - 19, w, 38, 12); ctx.fill();
      ctx.fillStyle = 'rgba(255,243,224,0.92)';
      ctx.fillText(t1, this.cv.W / 2, yy - 8);
      ctx.fillText(t2, this.cv.W / 2, yy + 9);
    }
  }

  drawGrains(dt) {
    const { ctx } = this.cv;
    this.parts = this.parts.filter((p) => {
      p.t += dt;
      const k = clamp(p.t / p.dur, 0, 1);
      const q = this.cradle(p.k);
      if (k >= 1) {
        this.inflight.set(p.id, Math.max(0, (this.inflight.get(p.id) || 0) - 1));
        this.v(p.id).kick = 1;
        return false;
      }
      const sx = this.px + (p.x + 0.5) * this.cell, sy = this.py + this.P - this.cell * 0.5;
      const tx = q.x + p.jit, ty = q.y - this.pr * 0.5;
      // a small hop out of the sand, then a fall that speeds up into the pail
      const x = lerp(sx, tx, ease(k)), y = sy + (ty - sy) * k * k - Math.sin(Math.PI * k) * 6;
      ctx.drawImage(this.sprites[p.color][p.tone], x - p.s / 2, y - p.s / 2, p.s, p.s);
      return true;
    });
  }

  // Magnet pails: a soft beam of the pail's colour up through the columns it pulls from,
  // with chevrons drifting down it.
  drawMagnets(s) {
    const { ctx } = this.cv;
    const { px, py, P, cell, N } = this;
    const grow = clamp((this.time - (this.magnetAt ?? -9)) / 0.6, 0, 1);
    ctx.save();
    ctx.beginPath(); ctx.rect(px, py, P, P); ctx.clip();
    s.slots.forEach((b, k) => {
      if (!b || b.wait > 0 || !s.magnet.includes(b.id)) return;
      const q = this.cradle(k);
      const cc = Math.floor(q.pos);
      const xa = px + Math.max(0, cc - s.reach) * cell, xb = px + Math.min(N, cc + s.reach + 1) * cell;
      const [r, g, bl] = this.pal[b.color];
      const pulse = 0.75 + 0.25 * Math.sin(this.time * 5 + k);
      const a = 0.32 * pulse * grow * (1 - q.dip);
      const top = py + P * (1 - 0.75 * grow);
      const grad = ctx.createLinearGradient(0, py + P, 0, top);
      grad.addColorStop(0, `rgba(${r},${g},${bl},${a})`);
      grad.addColorStop(1, `rgba(${r},${g},${bl},0)`);
      ctx.fillStyle = grad;
      ctx.fillRect(xa, top, xb - xa, py + P - top);
      // chevrons sliding down the beam
      const w = Math.min(xb - xa, cell * 3) * 0.32, x = (xa + xb) / 2;
      ctx.strokeStyle = `rgba(255,248,235,${0.55 * grow * (1 - q.dip)})`;
      ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (let n = 0; n < 3; n++) {
        const f = (this.time * 0.9 + n / 3) % 1;
        const y = top + (py + P - top) * f;
        ctx.globalAlpha = Math.sin(Math.PI * f);
        ctx.beginPath(); ctx.moveTo(x - w, y - w * 0.6); ctx.lineTo(x, y); ctx.lineTo(x + w, y - w * 0.6); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    });
    ctx.restore();
  }

  drawPail(x, y, r, color, o = {}) {
    if (o.dim && !this.dimming) {
      // Draw a shaded pail on a scratch canvas first, so the shade never spills onto the
      // tray or pails behind it.
      const real = this.cv, dpr = real.dpr || 1, S = Math.ceil(r * 3.4 * (o.scale ?? 1));
      const c = (this.dimCanvas ||= canvasOf(1, 1));
      if (c.width < S * dpr) { c.width = c.height = Math.ceil(S * dpr); }
      const g = c.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.cv = Object.create(real, { ctx: { value: g } });
      this.dimming = true;
      try { this.drawPail(S / 2, S / 2, r, color, o); } finally { this.cv = real; this.dimming = false; }
      real.ctx.drawImage(c, 0, 0, S * dpr, S * dpr, x - S / 2, y - S / 2, S, S);
      return;
    }
    const { ctx } = this.cv;
    const col = color == null ? [120, 110, 100] : this.pal[color];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(o.rot || 0);
    ctx.scale(o.scale ?? 1, o.scale ?? 1);
    // soft shadow
    ctx.fillStyle = 'rgba(10,4,2,0.35)';
    ctx.beginPath(); ctx.ellipse(0, r * 0.9, r * 0.78, r * 0.2, 0, 0, TAU); ctx.fill();
    // body: a slightly tapered tub with a glossy band
    const body = () => {
      ctx.beginPath();
      ctx.moveTo(-r * 0.86, -r * 0.5); ctx.lineTo(r * 0.86, -r * 0.5);
      ctx.lineTo(r * 0.64, r * 0.82); ctx.quadraticCurveTo(0, r * 0.98, -r * 0.64, r * 0.82);
      ctx.closePath();
    };
    body();
    ctx.fillStyle = rgb(shade(col, 0.5));
    ctx.save(); ctx.translate(0, 2); ctx.fill(); ctx.restore();
    const g = ctx.createLinearGradient(-r, 0, r, 0);
    g.addColorStop(0, rgb(shade(col, 0.82)));
    g.addColorStop(0.35, rgb(shade(col, 1.22)));
    g.addColorStop(1, rgb(shade(col, 0.7)));
    body(); ctx.fillStyle = g; ctx.fill();
    ctx.save(); body(); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(-r, r * 0.05, 2 * r, r * 0.16);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(-r, r * 0.28, 2 * r, r * 0.07);
    ctx.restore();
    // rim and the sand inside
    ctx.fillStyle = rgb(shade(col, 0.28));
    ctx.beginPath(); ctx.ellipse(0, -r * 0.5, r * 0.86, r * 0.28, 0, 0, TAU); ctx.fill();
    const fill = clamp(o.fill ?? 0, 0, 1);
    if (fill > 0 && color != null) {
      ctx.save();
      ctx.beginPath(); ctx.ellipse(0, -r * 0.5, r * 0.8, r * 0.24, 0, 0, TAU); ctx.clip();
      ctx.fillStyle = this.tiles[color];
      const h = r * 0.24 * (0.3 + 0.7 * fill);
      ctx.beginPath(); ctx.ellipse(0, -r * 0.5 + r * 0.24 - h, r * 0.8 * (0.55 + 0.45 * fill), h, 0, 0, TAU); ctx.fill();
      ctx.restore();
      if (fill > 0.9) { // a little heap peeking over the rim
        ctx.fillStyle = this.tiles[color];
        ctx.beginPath(); ctx.ellipse(0, -r * 0.56, r * 0.5, r * 0.18 * (fill - 0.9) * 10, 0, Math.PI, TAU); ctx.fill();
      }
    }
    ctx.strokeStyle = rgb(shade(col, 1.45));
    ctx.lineWidth = Math.max(1.5, r * 0.1);
    ctx.beginPath(); ctx.ellipse(0, -r * 0.5, r * 0.86, r * 0.28, 0, 0, TAU); ctx.stroke();
    // handle
    ctx.strokeStyle = 'rgba(235,230,240,0.85)';
    ctx.lineWidth = Math.max(1.2, r * 0.07);
    ctx.beginPath(); ctx.arc(0, -r * 0.42, r * 0.9, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
    // label
    if (o.label != null) {
      ctx.font = `700 ${Math.round(r * (String(o.label).length > 2 ? 0.62 : 0.74))}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(3, r * 0.16);
      ctx.strokeStyle = rgb(shade(col, 0.3));
      ctx.strokeText(o.label, 0, r * 0.22);
      ctx.fillStyle = '#fffaf0';
      ctx.fillText(o.label, 0, r * 0.22);
    }
    if (o.dim) {
      // shade only the pail: it was drawn on its own little canvas (see the top of drawPail)
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = `rgba(30,15,20,${o.dim})`;
      ctx.fillRect(-r * 1.2, -r * 1.2, r * 2.4, r * 2.4);
    }
    ctx.restore();
  }

  flyPos(id, x, y, dt) {
    const o = this.vis.get(id);
    const f = o?.fly;
    if (!f) return { x, y, sc: 1 };
    f.t += dt;
    const k = clamp(f.t / f.dur, 0, 1);
    if (k >= 1) o.fly = null;
    const e = ease(k);
    const hop = f.flat ? 0 : Math.sin(Math.PI * k) * 30;
    return { x: lerp(f.x, x, e), y: lerp(f.y, y, e) - hop, sc: 1 + Math.sin(Math.PI * k) * (f.flat ? 0.05 : 0.2) };
  }

  shakeX(id, dt) {
    const o = this.vis.get(id);
    if (!o?.shake) return 0;
    o.shake = Math.max(0, o.shake - dt);
    return Math.sin(o.shake * 60) * 5;
  }

  // The pail supply: a small wooden shelf seen from three-quarters above, three shelves deep.
  // Each shelf shows its top and front edge; the row nearest the belt is the one you can take.
  drawSupply(dt) {
    const { ctx } = this.cv;
    const { R, colW } = this;
    const x0 = this.colX[0] - colW / 2 - 4, x1 = this.colX[3] + colW / 2 + 4;
    const plank = (d) => {
      const r = R * SIZE[d], D = r * 0.62 + 6, top = this.supplyPos(0, d).y + r * 0.9 - D * 0.55;
      return { top, D, F: 8, r };
    };
    const last = plank(2), y0 = this.supY - R * 1.75, y1 = last.top + last.D + last.F + 6;
    // shadow and the dark back of the cabinet
    ctx.fillStyle = 'rgba(15,5,3,0.45)';
    roundRect(ctx, x0 + 3, y0 + 7, x1 - x0, y1 - y0, 16); ctx.fill();
    const back = ctx.createLinearGradient(0, y0, 0, y1);
    back.addColorStop(0, '#2a170d'); back.addColorStop(1, '#3d2414');
    ctx.fillStyle = back;
    roundRect(ctx, x0, y0, x1 - x0, y1 - y0, 16); ctx.fill();
    const room = this.state === 'play' && this.s.slots.includes(null);
    const ix0 = x0 + 10, ix1 = x1 - 10;
    // rows top to bottom, so each shelf's pails stand in front of the shelf behind
    for (let d = 0; d < 3; d++) {
      const { top, D, F, r } = plank(d), inset = 7;
      const g = ctx.createLinearGradient(0, top, 0, top + D);
      g.addColorStop(0, '#7e5030'); g.addColorStop(1, '#c48a54');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(ix0 + inset, top); ctx.lineTo(ix1 - inset, top);
      ctx.lineTo(ix1, top + D); ctx.lineTo(ix0, top + D); ctx.closePath(); ctx.fill();
      // front edge, with a lit lip
      ctx.fillStyle = '#6a3e20'; ctx.fillRect(ix0, top + D, ix1 - ix0, F);
      ctx.fillStyle = 'rgba(255,225,180,0.35)'; ctx.fillRect(ix0, top + D, ix1 - ix0, 1.5);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(ix0, top + D + F, ix1 - ix0, 3);
      for (let c = 0; c < 4; c++) {
        const p = this.supplyPos(c, d), sy = p.y + r * 0.9;
        // a worn ring where each pail stands; the front ones glow when a tap would do something
        ctx.fillStyle = 'rgba(40,18,6,0.35)';
        ctx.beginPath(); ctx.ellipse(p.x, sy, r * 0.82, r * 0.24, 0, 0, TAU); ctx.fill();
        if (d === 0 && room && this.s.supply[c].length) {
          ctx.strokeStyle = `rgba(255,214,140,${0.4 + 0.2 * Math.sin(this.time * 3 + c)})`;
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(p.x, sy, r * 1.02, r * 0.32, 0, 0, TAU); ctx.stroke();
        }
      }
      for (let c = 0; c < 4; c++) {
        const b = this.s.supply[c][d];
        if (!b) continue;
        const home = this.supplyPos(c, d);
        const p = this.flyPos(b.id, home.x, home.y, dt);
        const bob = d === 0 && !this.vis.get(b.id)?.fly ? Math.sin(this.time * 2 + c * 1.3) * 1.5 : 0;
        this.drawPail(p.x + this.shakeX(b.id, dt), p.y + bob, r, b.color, {
          label: b.need, scale: p.sc, dim: d ? 0.18 * d : (room ? 0 : 0.25),
        });
      }
    }
    // the cabinet's sides, seen a little from above
    for (const x of [x0, x1 - 10]) {
      wood(ctx, x, y0, 10, y1 - y0, 5, 7);
      ctx.fillStyle = 'rgba(255,225,180,0.18)'; ctx.fillRect(x + 1, y0 + 4, 2, y1 - y0 - 8);
    }
    wood(ctx, x0, y0, x1 - x0, 9, 5, 5);
  }

  // A full pail: pop, flash, sparkles and "+N", then it spins up into the progress tube.
  drawDone(f) {
    if (f.t < 0) return;
    const { ctx } = this.cv;
    // while it pops it keeps riding along with its cradle
    if (f.ck != null && f.t < 0.2) { const q = this.cradle(f.ck); f.x = q.x; f.y = q.y; }
    const T = f.t, col = this.pal[f.color], lite = shade(col, 1.5), r = this.pr;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (T < 0.32) {
      const q = T / 0.32, rad = r * (1.2 + 3 * ease(q));
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, rad);
      g.addColorStop(0, `rgba(255,250,230,${0.9 * (1 - q)})`);
      g.addColorStop(0.4, rgb(lite, 0.6 * (1 - q)));
      g.addColorStop(1, rgb(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(f.x, f.y, rad, 0, TAU); ctx.fill();
    }
    for (const sp of f.sparks) {
      const b = clamp(T / 0.8, 0, 1);
      if (b >= 1) break;
      const d = sp.v * ease(b);
      const tw = 0.6 + 0.4 * Math.sin(sp.tw + T * 30);
      star(ctx, f.x + Math.cos(sp.a) * d, f.y + Math.sin(sp.a) * d + 30 * b * b, sp.size * (1 - b * 0.7) * tw, T * 3 + sp.tw, `rgba(255,240,190,${(1 - b) * tw})`);
    }
    ctx.restore();
    for (const [delay, c, w] of [[0, lite, 6], [0.09, [255, 240, 205], 3.5]]) {
      const q = (T - delay) / 0.5;
      if (q <= 0 || q >= 1) continue;
      ctx.strokeStyle = rgb(c, 1 - q);
      ctx.lineWidth = w * (1 - q) + 0.5;
      ctx.beginPath(); ctx.arc(f.x, f.y, r * (0.9 + 3.6 * ease(q)), 0, TAU); ctx.stroke();
    }
    // +N
    const tq = clamp(T / 1, 0, 1);
    if (tq < 1) {
      const pop = T < 0.25 ? backOut(T / 0.25) : 1;
      ctx.save();
      ctx.globalAlpha = tq > 0.7 ? 1 - (tq - 0.7) / 0.3 : 1;
      ctx.translate(clamp(f.x, r * 2, this.cv.W - r * 2), f.y - r * 1.6 - ease(tq) * 26);
      ctx.scale(pop, pop);
      ctx.font = `700 ${Math.round(r * 1.05)}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = 5; ctx.strokeStyle = rgb(shade(col, 0.35));
      ctx.strokeText(`+${f.n}`, 0, 0);
      ctx.fillStyle = '#fffaf0';
      ctx.fillText(`+${f.n}`, 0, 0);
      ctx.restore();
    }
    // the pail itself
    const POP = 0.2, home = this.barTip();
    let x = f.x, y = f.y, rot = 0, sc;
    if (T < POP) sc = 1 + 0.35 * Math.sin(Math.PI * Math.min(1, (T / POP) * 1.4));
    else {
      const u = clamp((T - POP) / (f.life - POP), 0, 1);
      const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      const cx = (f.x + home.x) / 2 + (f.x < home.x ? -50 : 50), cy = Math.min(f.y, home.y) - 30;
      x = (1 - e) * (1 - e) * f.x + 2 * (1 - e) * e * cx + e * e * home.x;
      y = (1 - e) * (1 - e) * f.y + 2 * (1 - e) * e * cy + e * e * home.y;
      rot = e * TAU;
      sc = lerp(1.05, 0.3, e);
      f.trail.push({ x, y });
      if (f.trail.length > 14) f.trail.shift();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      f.trail.forEach((p, i) => {
        const q = (i + 1) / f.trail.length;
        ctx.fillStyle = rgb(lite, 0.45 * q);
        ctx.beginPath(); ctx.arc(p.x, p.y, 1 + r * 0.3 * q * sc, 0, TAU); ctx.fill();
      });
      ctx.restore();
      if (u >= 0.98 && !f.landed) { f.landed = true; this.barPop = { ...home, col, t: 0 }; vibrate(10); }
    }
    this.drawPail(x, y, r, f.color, { fill: 1, scale: sc, rot });
  }

  drawConfetti(f, dt) {
    if (f.t < f.delay) return;
    const { ctx } = this.cv;
    f.vy += 700 * dt;
    f.vx *= 1 - dt * 1.2;
    f.x += f.vx * dt; f.y += f.vy * dt; f.rot += f.vr * dt;
    const k = (f.t - f.delay) / f.life;
    ctx.save();
    ctx.globalAlpha = 1 - k * k;
    ctx.translate(f.x, f.y); ctx.rotate(f.rot);
    ctx.drawImage(this.sprites[f.color][1], -4, -4, 8, 8);
    ctx.restore();
  }

  barTip() {
    const b = this.bar;
    return { x: b.x + 4 + (b.w - 8) * clamp(this.barShown, 0, 1), y: b.y };
  }

  // Progress: a glass tube that fills with a stripe of sand per finished pail.
  drawBar(dt) {
    const { ctx } = this.cv;
    const b = this.bar, r = b.h / 2;
    const landed = this.segs.filter((s) => s.at <= this.time);
    const target = landed.reduce((a, s) => a + s.n, 0) / this.total;
    this.barShown += (target - this.barShown) * Math.min(1, dt * 6);
    ctx.save();
    ctx.fillStyle = 'rgba(15,5,3,0.45)';
    roundRect(ctx, b.x, b.y - r + 3, b.w, b.h, r); ctx.fill();
    ctx.fillStyle = '#2a1512';
    roundRect(ctx, b.x, b.y - r, b.w, b.h, r); ctx.fill();
    ctx.save();
    roundRect(ctx, b.x + 3, b.y - r + 3, b.w - 6, b.h - 6, r - 3); ctx.clip();
    const inner = b.w - 6, end = b.x + 3 + inner * clamp(this.barShown, 0, 1);
    let x = b.x + 3;
    for (const sg of landed) {
      const w = (inner * sg.n) / this.total;
      ctx.fillStyle = this.tiles[sg.color];
      ctx.fillRect(x, b.y - r, Math.max(0, Math.min(w, end - x)) + 0.5, b.h);
      x += w;
      if (x >= end) break;
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    roundRect(ctx, b.x + 5, b.y - r + 3, b.w - 10, r * 0.55, r * 0.3); ctx.fill();
    ctx.strokeStyle = '#c98d55';
    ctx.lineWidth = 2.5;
    roundRect(ctx, b.x, b.y - r, b.w, b.h, r); ctx.stroke();
    this.fastForward.draw(ctx, b, this.time);
    // landing sparkle
    const mp = this.barPop;
    if (mp && (mp.t += dt) < 0.45) {
      const q = mp.t / 0.45;
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgb(shade(mp.col, 1.5), 1 - q);
      ctx.lineWidth = 3 * (1 - q) + 0.5;
      ctx.beginPath(); ctx.arc(mp.x, mp.y, 6 + 18 * ease(q), 0, TAU); ctx.stroke();
      for (let n = 0; n < 5; n++) {
        const a = (n / 5) * TAU - Math.PI / 2, d = 8 + 16 * ease(q);
        star(ctx, mp.x + Math.cos(a) * d, mp.y + Math.sin(a) * d, 4 * (1 - q), q * 4, `rgba(255,240,190,${1 - q})`);
      }
    }
    ctx.restore();
  }

  say(text, color = null, life = 1.8) {
    this.toast = { text, color, t: 0, life };
  }

  // Short messages float between the belt and the tray; a cascade gets a big banner.
  drawToast(dt) {
    const { ctx, W } = this.cv;
    const y = this.beltY + this.D + BAND + 14;
    const cs = this.cascade;
    if (cs && (cs.t += dt) < 1.4) {
      const k = cs.t / 1.4, pop = cs.t < 0.3 ? backOut(cs.t / 0.3) : 1;
      ctx.save();
      ctx.globalAlpha = k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
      ctx.translate(W / 2, this.py + this.P * 0.5 - ease(k) * 20);
      ctx.scale(pop, pop);
      ctx.rotate(-0.06);
      ctx.font = `700 ${Math.round(clamp(W * 0.09, 26, 40))}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      const t = cs.n >= 3 ? `Avalanche ×${cs.n}!` : `Cascade ×${cs.n}!`;
      ctx.lineWidth = 8; ctx.strokeStyle = '#5a2a0c'; ctx.strokeText(t, 0, 0);
      const g = ctx.createLinearGradient(0, -20, 0, 20);
      g.addColorStop(0, '#fff3c4'); g.addColorStop(1, '#f2b544');
      ctx.fillStyle = g; ctx.fillText(t, 0, 0);
      ctx.restore();
    }
    const t = this.toast;
    if (!t || (t.t += dt) > t.life) return;
    const a = Math.min(1, t.t * 6, (t.life - t.t) * 4);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `600 13px ${FONT}`;
    const w = ctx.measureText(t.text).width + 26;
    ctx.fillStyle = 'rgba(30,14,12,0.88)';
    roundRect(ctx, W / 2 - w / 2, y - 12, w, 24, 12); ctx.fill();
    if (t.color != null) {
      ctx.fillStyle = rgb(this.pal[t.color]);
      ctx.beginPath(); ctx.arc(W / 2 - w / 2 + 12, y, 4, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = '#fff3e0';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(t.text, W / 2 + (t.color != null ? 5 : 0), y + 1);
    ctx.restore();
  }

  supplyPos(c, d) {
    return { x: this.colX[c], y: this.supY + [0, this.R * 2.1, this.R * 3.75][d] };
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.cv.canvas.removeEventListener('pointerdown', this.onDown);
    this.cv.destroy();
  }
}
