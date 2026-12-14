// Color Sweep, campaign version. Rules live in sweep-core.js.
//
// The picture is made of coloured snow. Pick a brush from the shelf, then swipe across the
// picture: the brush enters from the edge you swipe away from, and every lane of bristles
// pushes in, sweeping up its colour until it bumps into a different one. Each sweep uses one
// brush of that colour. Clear the picture with the brushes on the shelf.

import { rgb, shade, clamp, roundRect, vibrate, mulberry32, Canvas } from './util.js';
import { FONT } from './spool.js';
import { obstacleSprite, placeObstacles } from './obstacles.js';
import { colorNames } from './catch-core.js';
import { canvasOf, star, wood } from './catch-game.js';
import * as S from './sweep-core.js';
import { sound } from './sound.js';

const TAU = Math.PI * 2;
const PULL = 34; // how far a swipe must go, in pixels, before letting go sweeps
const EMPTY = S.EMPTY;
const ease = (k) => 1 - Math.pow(1 - k, 3);
const lerp = (a, b, k) => a + (b - a) * k;
const backOut = (k) => { const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
const EDGE = ['top', 'bottom', 'left', 'right'];
const LIFT = 0.28; // seconds for the brush to lift away after a sweep

export class SweepGame {
  constructor(stage, grid, diff, cb, seed) {
    this.cb = cb;
    this.grid = grid;
    this.N = grid.size;
    this.pal = grid.palette;
    this.names = colorNames(this.pal);
    // stones and ice, re-rolled in the rare case stones wall some snow off from every edge
    this.pic = grid;
    if (grid.layout) grid = placeObstacles(grid, grid.layout);
    for (let t = 0; ; t++) {
      const g = diff.stones || diff.ice ? S.addObstacles(grid, { stones: diff.stones ?? 0, ice: diff.ice ?? 0, seed: seed + t * 101 }) : grid;
      try { this.deal = S.makeDeal(g, { seed, slack: diff.slack ?? 0, tries: diff.tries ?? 300 }); grid = g; break; }
      catch (e) { if (t > 20) throw e; }
    }
    this.s = S.create(grid, this.deal);
    if (diff.refill) this.s.stock = S.counts(this.s);
    this.shown = this.s.a.slice(); // what is drawn: cells vanish as the bristles reach them
    this.iceShown = this.s.ice.slice();
    this.total = S.remaining(this.s);
    this.history = [];
    this.fx = [];
    this.puffs = [];
    this.segs = [];
    this.barShown = 0;
    this.sel = -1;
    this.drag = null;
    this.anim = null;
    this.back = null; // a cancelled brush sliding back out
    this.time = 0;
    this.shakeBoard = 0;
    this.trayPulse = 0;
    this.state = 'play';
    this.dirty = true;
    this.brushVis = this.pal.map(() => ({ lift: 0, shake: 0, pop: 0 }));
    this.cv = new Canvas(stage, () => this.layout());
    this.layout();
    this.onDown = (e) => this.down(e);
    this.onMove = (e) => this.move(e);
    this.onUp = (e) => this.up(e);
    const c = this.cv.canvas;
    c.addEventListener('pointerdown', this.onDown);
    c.addEventListener('pointermove', this.onMove);
    c.addEventListener('pointerup', this.onUp);
    c.addEventListener('pointercancel', this.onUp);
    // start with the brush there is most of, so the first swipe just works
    this.select(this.s.stock.indexOf(Math.max(...this.s.stock)), true);
    this.last = performance.now();
    this.frame = (t) => this.loop(t);
    this.raf = requestAnimationFrame(this.frame);
    cb.onMoves?.(0);
  }

  // ---- Layout & art --------------------------------------------------------------------

  layout() {
    const { W, H } = this.cv;
    const top = 50, below = 190;
    const P = Math.max(150, Math.min(W - 56, 440, H - top - below));
    const spare = Math.max(0, H - top - below - P);
    const py = top + 6 + Math.min(spare * 0.3, 30);
    Object.assign(this, { P, px: (W - P) / 2, py, cell: P / this.N });
    const n = this.pal.length;
    this.slotW = Math.min(84, (W - 20) / n);
    // the shelf sits in the middle of the space under the window, clear of the message line
    this.shelfY = py + P + 112 + Math.min(spare * 0.4, 70);
    this.brushX = this.pal.map((_, c) => W / 2 + (c - (n - 1) / 2) * this.slotW);
    this.bar = { x: W * 0.1, y: 24, w: W * 0.8, h: 16 };
    this.buildArt();
  }

  buildArt() {
    const { dpr } = this.cv;
    const { N, P } = this;
    const u = Math.max(3, Math.ceil(this.cell * dpr));
    const rng = mulberry32(911);
    // coloured snow: a powdery grain, a little variation from pixel to pixel, and a gentle
    // light from the top left so each pixel is soft and slightly rounded
    this.sprites = this.pal.map((col) => [0, 1, 2, 3].map((t) => {
      const c = canvasOf(u, u), g = c.getContext('2d');
      const base = shade(col, 0.95 + t * 0.025);
      g.fillStyle = rgb(base);
      g.fillRect(0, 0, u, u);
      for (let i = 0; i < Math.round(u * u * 0.2); i++) {
        g.fillStyle = rgb(shade(base, rng() < 0.55 ? 1.15 : 0.88), 0.45);
        g.fillRect(Math.floor(rng() * u), Math.floor(rng() * u), 1, 1);
      }
      const gr = g.createLinearGradient(0, 0, u, u);
      gr.addColorStop(0, 'rgba(255,255,255,0.11)');
      gr.addColorStop(0.5, 'rgba(255,255,255,0)');
      gr.addColorStop(1, 'rgba(0,0,0,0.08)');
      g.fillStyle = gr;
      g.fillRect(0, 0, u, u);
      return c;
    }));
    const m = new DOMMatrix([1 / dpr, 0, 0, 1 / dpr, 0, 0]);
    this.tiles = this.pal.map((_, ci) => {
      const c = canvasOf(u * 4, u * 4), g = c.getContext('2d');
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) g.drawImage(this.sprites[ci][Math.floor(rng() * 4)], x * u, y * u);
      const p = this.cv.ctx.createPattern(c, 'repeat');
      p.setTransform(m);
      return p;
    });
    this.stoneSprite = obstacleSprite(u, 'stone');
    this.iceSprite = obstacleSprite(u, 'ice');
    this.tone = Uint8Array.from({ length: N * N }, () => Math.floor(rng() * 4));
    const D = P * dpr;
    this.edges = Float64Array.from({ length: N + 1 }, (_, i) => Math.round((i * D) / N));
    this.layer = canvasOf(D, D);
    this.lctx = this.layer.getContext('2d');
    // a frosty windowpane behind the snow
    this.pane = canvasOf(D, D);
    const s = this.pane.getContext('2d');
    const g = s.createLinearGradient(0, 0, D * 0.3, D);
    // dark, nearly black glass, so swept-clean panes never look like snow of any colour
    g.addColorStop(0, '#16110f'); g.addColorStop(1, '#0a0707');
    s.fillStyle = g;
    s.fillRect(0, 0, D, D);
    // two soft diagonal reflections
    s.save();
    s.rotate(-0.6);
    for (const [o, w, a] of [[0.15, 0.12, 0.05], [0.42, 0.05, 0.04]]) {
      s.fillStyle = `rgba(255,240,220,${a})`;
      s.fillRect(-D, D * o, D * 3, D * w);
    }
    s.restore();
    const r2 = mulberry32(31);
    for (let i = 0; i < 26; i++) {
      s.fillStyle = `rgba(255,245,225,${0.08 + r2() * 0.22})`;
      s.beginPath();
      s.arc(r2() * D, r2() * D, (r2() < 0.15 ? 1.4 : 0.7) * dpr, 0, TAU);
      s.fill();
    }
    this.dirty = true;
  }

  drawLayer() {
    const { N } = this, a = this.shown, g = this.lctx, e = this.edges;
    g.clearRect(0, 0, this.layer.width, this.layer.height);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = y * N + x, v = a[i];
        if (v === EMPTY) continue;
        const w = e[x + 1] - e[x], h = e[y + 1] - e[y];
        if (v === S.STONE) { g.drawImage(this.stoneSprite, e[x], e[y], w, h); continue; }
        g.drawImage(this.sprites[v][this.tone[i]], e[x], e[y], w, h);
        if (this.iceShown[i]) g.drawImage(this.iceSprite, e[x], e[y], w, h);
      }
    }
    const snow = (k) => a[k] !== EMPTY && a[k] !== S.STONE;
    // a thin dark line where two different colours of snow meet
    g.fillStyle = 'rgba(30,15,10,0.28)';
    const lw = Math.max(1, Math.round(this.cv.dpr));
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = y * N + x;
        if (!snow(i)) continue;
        if (x < N - 1 && snow(i + 1) && a[i + 1] !== a[i]) g.fillRect(e[x + 1] - lw / 2, e[y], lw, e[y + 1] - e[y]);
        if (y < N - 1 && snow(i + N) && a[i + N] !== a[i]) g.fillRect(e[x], e[y + 1] - lw / 2, e[x + 1] - e[x], lw);
      }
    }
    // where snow meets the clear glass: a soft bright crest along the top, a soft shadow
    // along the bottom, so drifts look like soft heaps rather than tiles
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = y * N + x;
        if (!snow(i)) continue;
        const w = e[x + 1] - e[x], h = e[y + 1] - e[y], t = Math.max(1, h * 0.18);
        if (y > 0 && a[i - N] === EMPTY) { g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(e[x], e[y], w, t); }
        if (y < N - 1 && a[i + N] === EMPTY) { g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(e[x], e[y + 1] - t, w, t); }
      }
    }
    this.dirty = false;
  }

  // ---- Lanes -----------------------------------------------------------------------------

  /** cell index for lane i at depth t, sweeping from edge d */
  at(d, i, t) {
    const N = this.N;
    return d === 0 ? t * N + i : d === 1 ? (N - 1 - t) * N + i : d === 2 ? i * N + t : i * N + N - 1 - t;
  }

  /** Where each lane's bristles stop, and which cells they sweep up on the way. */
  lanes(c, d) {
    const { N } = this, a = this.s.a, stop = new Float32Array(N), cells = [], crack = [];
    for (let i = 0; i < N; i++) {
      let t = 0;
      for (; t < N; t++) {
        const k = this.at(d, i, t), v = a[k];
        if (v === EMPTY) continue;
        if (v !== c) break;
        if (this.s.ice[k]) { crack.push({ k, i, t }); break; } // bumps into the ice and cracks it
        cells.push({ k, i, t });
      }
      stop[i] = t;
    }
    return { stop, cells, crack, c, d, max: Math.max(...stop) };
  }

  // ---- Input ---------------------------------------------------------------------------

  inShelf(p) {
    return p.y > this.shelfY - 80 && p.y < this.shelfY + 44;
  }

  down(e) {
    const p = this.cv.pos(e);
    if (this.state !== 'play') return;
    if (this.inShelf(p)) {
      const c = this.brushX.findIndex((x) => Math.abs(p.x - x) < this.slotW / 2);
      if (c >= 0) this.select(c);
      return;
    }
    if (this.anim) this.finishAnim();
    if (this.state !== 'play') return;
    this.drag = { id: e.pointerId, x0: p.x, y0: p.y, d: -1, front: 0, info: null };
    this.cv.canvas.setPointerCapture?.(e.pointerId);
  }

  move(e) {
    const g = this.drag;
    if (!g || e.pointerId !== g.id) return;
    const p = this.cv.pos(e), dx = p.x - g.x0, dy = p.y - g.y0, dist = Math.max(Math.abs(dx), Math.abs(dy));
    // a short pull does nothing, so the brush only shows once letting go would sweep
    if (dist < PULL) {
      // pulled back in: the brush slides away again
      if (g.info) this.back = { info: g.info, front: g.front, t: 0 };
      g.d = -1; g.info = null;
      return;
    }
    if (this.sel < 0 || !this.s.stock[this.sel]) {
      this.drag = null;
      this.trayPulse = 1;
      this.say('Pick a brush first');
      return;
    }
    // swiping down sweeps in from the top, and so on
    const d = Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 0 : 1) : dx > 0 ? 2 : 3;
    if (d !== g.d) { g.d = d; g.info = this.lanes(this.sel, d); this.back = null; }
    // while the finger is down the broom only peeks in from its edge; it sweeps on release
    g.dist = dist;
    g.front = Math.min(0.2, (dist - PULL) / 90 - 0.1);
  }

  up(e) {
    const g = this.drag;
    if (!g || e.pointerId !== g.id) return;
    this.drag = null;
    if (g.d < 0) return;
    const { info } = g;
    if (!info.cells.length && !info.crack.length) {
      this.back = { info, front: g.front, t: 0 };
      this.brushVis[this.sel].shake = 0.4;
      vibrate(25);
      this.say(`No ${this.names[this.sel]} to reach from the ${EDGE[g.d]}`, this.sel);
      return;
    }
    this.sweep(info, g.front);
  }

  select(c, quiet = false) {
    if (c < 0 || !this.s.stock[c]) {
      if (c >= 0) { this.brushVis[c].shake = 0.4; vibrate(20); }
      return;
    }
    if (this.sel !== c) {
      this.sel = c; this.brushVis[c].pop = 1;
      if (!quiet) { vibrate(6); sound('tap'); }
    }
  }

  // ---- Moves -----------------------------------------------------------------------------

  sweep(info, front) {
    this.history.push({ s: S.clone(this.s), shown: this.shown.slice(), iceShown: this.iceShown.slice(), segs: this.segs.map((g) => ({ ...g, at: 0 })), sel: this.sel });
    S.apply(this.s, info.c, info.d);
    sound('brush');
    vibrate(10);
    const dur = 0.2 + Math.max(0, info.max - front) * 0.022;
    this.anim = { info, f0: Math.max(0, Math.min(front, info.max)), t: -0.09, dur, lift: 0, gone: 0, thud: false };
    this.brushVis[info.c].pop = 1; // the shelf brush hops as it's used
    this.cb.onMoves?.(this.s.moves);
  }

  /** The broom's depth into the picture: one straight broom, as far as the furthest lane goes. */
  fronts(info, front) {
    return new Float32Array(this.N).fill(Math.min(front, info.max));
  }

  stepAnim(dt) {
    const A = this.anim;
    if (!A) return;
    A.t += dt;
    // a quick pull back first (wind-up), then the shove
    const k = clamp(A.t / A.dur, 0, 1);
    A.front = A.t < 0 ? A.f0 - 0.7 * Math.sin((Math.PI * (A.t + 0.09)) / 0.09) : lerp(A.f0, A.info.max + 0.01, 1 - Math.pow(1 - k, 4));
    if (k >= 1 && !A.thud) {
      A.thud = true;
      const [ux, uy] = [[0, 1], [0, -1], [1, 0], [-1, 0]][A.info.d];
      this.kick = { x: ux * 6, y: uy * 6, t: 0 };
      vibrate(14);
    }
    for (const cl of A.info.cells) {
      if (this.shown[cl.k] === EMPTY || A.front < cl.t + 0.55) continue;
      this.shown[cl.k] = EMPTY;
      this.dirty = true;
      A.gone++;
      this.puff(cl.k, A.info.d, A.info.c);
    }
    for (const cl of A.info.crack) {
      if (!this.iceShown[cl.k] || A.front < cl.t - 0.05) continue;
      this.crackIce(cl.k);
    }
    if (k >= 1) {
      A.lift += dt;
      if (A.lift >= LIFT) this.endSweep();
    }
  }

  finishAnim() {
    const A = this.anim;
    if (!A) return;
    for (const cl of A.info.cells) {
      if (this.shown[cl.k] !== EMPTY) { this.shown[cl.k] = EMPTY; this.puff(cl.k, A.info.d, A.info.c); }
    }
    for (const cl of A.info.crack) if (this.iceShown[cl.k]) this.crackIce(cl.k);
    this.dirty = true;
    this.endSweep();
  }

  endSweep() {
    const A = this.anim;
    this.anim = null;
    const { cells, c } = A.info, n = cells.length;
    const st0 = S.status(this.s);
    if (st0 === 'play') sound('clear');
    if (!n) { this.afterSweep(c, st0); return; } // only cracked ice
    // "+N" over the middle of what was swept, and a stream of snow up to the jar
    let sx = 0, sy = 0;
    for (const cl of cells) { const q = this.center(cl.k); sx += q.x; sy += q.y; }
    const cx = sx / n, cy = sy / n;
    this.fx.push({ k: 'plus', x: cx, y: cy, n, color: c, t: 0, life: 1 });
    const motes = Math.min(14, 4 + Math.round(n / 6));
    for (let m = 0; m < motes; m++) {
      const cl = cells[Math.floor((m / motes) * n)], q = this.center(cl.k);
      this.fx.push({ k: 'mote', x: q.x, y: q.y, color: c, t: 0, delay: m * 0.025, life: 0.55, bend: (Math.random() - 0.5) * 80 });
    }
    this.segs.push({ color: c, n, at: this.time + 0.55 + motes * 0.025 });
    this.afterSweep(c, S.status(this.s));
  }

  afterSweep(c, st) {
    if (!this.s.stock[c]) {
      this.brushVis[c].pop = 1;
      const next = this.s.stock.findIndex((x, j) => x && S.counts(this.s)[j]);
      // only move on if the player is still holding the brush that just ran out
      if (st === 'play' && this.sel === c) this.sel = next;
    }
    if (st === 'won') this.win();
    else if (st === 'lost') this.lose();
  }

  // Ice cracks: the frost pane shatters into shards and the snow underneath is ready to sweep.
  crackIce(k) {
    sound('ice');
    this.iceShown[k] = 0;
    this.dirty = true;
    vibrate(8);
    const q = this.center(k);
    for (let n = 0; n < 7; n++) {
      const a = (n / 7) * TAU + Math.random() * 0.5, sp = 60 + Math.random() * 120;
      this.puffs.push({ x: q.x, y: q.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, t: 0, life: 0.5 + Math.random() * 0.2,
        s: Math.max(2, this.cell * 0.35), shard: true, rot: Math.random() * TAU });
    }
  }

  center(k) {
    return { x: this.px + ((k % this.N) + 0.5) * this.cell, y: this.py + (Math.floor(k / this.N) + 0.5) * this.cell };
  }

  puff(k, d, c) {
    if (this.puffs.length > 700) return;
    const q = this.center(k);
    const [ux, uy] = [[0, 1], [0, -1], [1, 0], [-1, 0]][d];
    for (let n = 0; n < 4; n++) {
      const sp = 90 + Math.random() * 170, side = (Math.random() - 0.5) * 120;
      this.puffs.push({
        x: q.x + (Math.random() - 0.5) * this.cell, y: q.y + (Math.random() - 0.5) * this.cell,
        vx: ux * sp - uy * side, vy: uy * sp + ux * side - 30, t: 0, life: 0.45 + Math.random() * 0.3,
        s: Math.max(2, this.cell * (0.35 + Math.random() * 0.4)), c, tone: n & 3, rot: Math.random() * TAU,
      });
    }
    if (Math.random() < 0.3) {
      this.puffs.push({ x: q.x, y: q.y, vx: ux * 60 + (Math.random() - 0.5) * 80, vy: uy * 60 - 60 - Math.random() * 60,
        t: 0, life: 0.5, s: 4 + Math.random() * 4, star: true, rot: Math.random() * TAU });
    }
  }

  undo() {
    if (this.state === 'won') return;
    const h = this.history.pop();
    if (!h) return;
    this.anim = null;
    this.drag = null;
    this.back = null;
    this.s = h.s;
    this.shown = h.shown;
    this.iceShown = h.iceShown;
    this.segs = h.segs;
    this.sel = h.sel;
    this.state = 'play';
    this.fx = this.fx.filter((f) => f.k === 'confetti');
    this.puffs = [];
    this.toast = null;
    this.dirty = true;
    this.cb.onMoves?.(this.s.moves);
  }

  win() {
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

  // The rescue: enough extra brushes to finish from here, plus one spare. Undo keeps them.
  canRevive() { return this.state === 'lost'; }

  revive() {
    if (!this.canRevive()) return false;
    const need = S.rescue(this.s);
    if (!need) return false;
    const left = S.counts(this.s);
    const add = need.map((n, c) => Math.max(0, n - this.s.stock[c]));
    const spare = left.indexOf(Math.max(...left));
    add[spare]++;
    for (const st of [this.s, ...this.history.map((h) => h.s)]) st.stock = st.stock.map((x, c) => x + add[c]);
    add.forEach((n, c) => { if (n) this.brushVis[c].pop = 1; });
    this.state = 'play';
    this.toast = null;
    this.dirty = true;
    if (!this.s.stock[this.sel] || !left[this.sel]) this.select(add.findIndex((n, c) => n && left[c]), true);
    return true;
  }

  lose() {
    this.state = 'lost';
    sound('lose');
    this.shakeBoard = 0.5;
    vibrate([60, 40, 60]);
    const msg = S.explain(this.s, this.names).replace('rollers', 'brushes').replace('No roller you have', 'None of your brushes');
    setTimeout(() => this.state === 'lost' && this.cb.onLose(msg), 900);
  }

  // ---- Loop ----------------------------------------------------------------------------

  loop(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    this.stepAnim(dt);
    this.draw(dt);
    this.raf = requestAnimationFrame(this.frame);
  }

  // ---- Drawing -------------------------------------------------------------------------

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
    let kx = 0, ky = 0;
    if (this.kick && (this.kick.t += dt) < 0.3) {
      const q = this.kick.t / 0.3, a = Math.sin(q * Math.PI * 2.5) * (1 - q);
      kx = this.kick.x * a; ky = this.kick.y * a;
    }
    ctx.save();
    ctx.translate(kx, ky);

    // the window: wooden frame, glass, snow
    ctx.fillStyle = 'rgba(15,5,3,0.45)';
    roundRect(ctx, px - 12, py - 8, P + 24, P + 24, 12); ctx.fill();
    wood(ctx, px - 11, py - 11, P + 22, P + 22, 11, 3);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    roundRect(ctx, px - 3, py - 3, P + 6, P + 6, 5); ctx.fill();
    if (this.dirty) this.drawLayer();
    ctx.drawImage(this.pane, px, py, P, P);
    ctx.drawImage(this.layer, px, py, P, P);
    this.drawShimmer();
    this.drawPreview();
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(px, py, P, 3);
    ctx.fillRect(px, py, 3, P);
    if (this.state === 'won') this.drawWinPicture();
    ctx.restore();

    this.drawPuffs(dt);
    this.drawBrushes();
    this.drawShelf(dt);
    this.fx = this.fx.filter((f) => (f.t += dt) < f.life + (f.delay || 0));
    for (const f of this.fx) {
      if (f.k === 'plus') this.drawPlus(f);
      else if (f.k === 'mote') this.drawMote(f);
      else if (f.k === 'confetti') this.drawConfetti(f, dt);
    }
    this.drawTutorial();
    this.drawToast(dt);
    ctx.restore();
  }

  // The picked brush's colour in the picture: a soft diagonal glint crosses every one of its
  // pixels at the same moment.
  drawShimmer() {
    if (this.sel < 0 || this.drag?.info || this.anim || this.state !== 'play') return;
    const { ctx } = this.cv;
    const { px, py, cell, N } = this, c = this.sel, a = this.shown;
    const mine = (k) => a[k] === c;
    ctx.save();
    // the glint: one cell-sized tile with a diagonal band, repeated over every picked pixel
    const T = 2.4, k = (this.time % T) / 0.9; // the band crosses in 0.9 s, then rests
    if (k < 1) {
      const dpr = this.cv.dpr, w = Math.max(2, Math.round(cell * dpr));
      const tile = (this.glint ||= canvasOf(w, w));
      if (tile.width !== w) tile.width = tile.height = w;
      const g = tile.getContext('2d');
      g.clearRect(0, 0, w, w);
      const pos = -0.4 + k * 1.8; // band centre, along the diagonal, in tile widths
      const gr = g.createLinearGradient(0, 0, w, w);
      const st = (v) => Math.min(1, Math.max(0, v));
      // white light vanishes on white snow, so light colours get a pearly glint instead:
      // pink into lavender into mint across the band, like the inside of a shell
      const [r0, g0, b0] = this.pal[c], lum = (0.299 * r0 + 0.587 * g0 + 0.114 * b0) / 255;
      const m = Math.min(1, Math.max(0, (lum - 0.55) / 0.3));
      const mix = (rgbPearl, f) => rgbPearl.map((v, i) => Math.round(v * m + [255, 252, 240][i] * (1 - m))).join(',') + ',' + f;
      const peak = 0.14 + m * 0.24;
      gr.addColorStop(st(pos - 0.3), `rgba(${mix([255, 200, 225], 0)})`);
      gr.addColorStop(st(pos - 0.12), `rgba(${mix([255, 200, 225], peak * 0.8)})`);
      gr.addColorStop(st(pos), `rgba(${mix([215, 205, 255], peak)})`);
      gr.addColorStop(st(pos + 0.12), `rgba(${mix([185, 240, 230], peak * 0.8)})`);
      gr.addColorStop(st(pos + 0.3), `rgba(${mix([185, 240, 230], 0)})`);
      g.fillStyle = gr; g.fillRect(0, 0, w, w);
      const pat = ctx.createPattern(tile, 'repeat');
      pat.setTransform(new DOMMatrix([cell / w, 0, 0, cell / w, px, py]));
      ctx.fillStyle = pat;
      ctx.beginPath();
      for (let i = 0; i < a.length; i++) if (mine(i)) ctx.rect(px + (i % N) * cell, py + ((i / N) | 0) * cell, cell, cell);
      ctx.fill();
    }
    ctx.restore();
  }

  // While dragging: the snow the brush will take glows, the rest dims a little.
  drawPreview() {
    const g = this.drag;
    if (!g || g.d < 0 || !g.info) return;
    const { ctx } = this.cv;
    const { px, py, P, cell } = this;
    const take = new Set([...g.info.cells, ...g.info.crack].map((cl) => cl.k));
    ctx.save();
    ctx.fillStyle = 'rgba(10,14,24,0.35)';
    ctx.beginPath();
    for (let k = 0; k < this.shown.length; k++) {
      if (this.shown[k] === EMPTY || take.has(k)) continue;
      ctx.rect(px + (k % this.N) * cell, py + Math.floor(k / this.N) * cell, cell + 0.5, cell + 0.5);
    }
    ctx.fill();
    const pulse = 0.55 + 0.35 * Math.sin(this.time * 9);
    ctx.fillStyle = `rgba(255,255,240,${0.22 * pulse})`;
    ctx.beginPath();
    for (const k of take) ctx.rect(px + (k % this.N) * cell, py + Math.floor(k / this.N) * cell, cell + 0.5, cell + 0.5);
    ctx.fill();
    ctx.restore();
    // count bubble near the finger's start
    const n = take.size;
    ctx.save();
    ctx.font = `700 ${Math.round(clamp(P * 0.05, 14, 20))}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const t = n ? `+${n}` : '×';
    const bx = clamp(g.x0, px + 24, px + P - 24), by = clamp(g.y0 - 34, py + 16, py + P - 16);
    ctx.lineWidth = 5; ctx.strokeStyle = n ? rgb(shade(this.pal[g.info.c], 0.35)) : '#5a1a12';
    ctx.strokeText(t, bx, by);
    ctx.fillStyle = n ? '#fffaf0' : '#ffb3a7';
    ctx.fillText(t, bx, by);
    ctx.restore();
  }

  // The broom in the picture: it slides straight across, flicking its colour away as it passes.
  drawBrushes() {
    const g = this.drag, A = this.anim, B = this.back;
    if (A) {
      const lift = clamp(A.lift / LIFT, 0, 1);
      this.drawBrush(A.info, this.fronts(A.info, A.front), 1 - lift, lift);
    } else if (B) {
      B.t += 1 / 60;
      const k = clamp(B.t / 0.2, 0, 1);
      this.drawBrush(B.info, new Float32Array(this.N).fill(B.front - ease(k) * 0.8), 1 - k, 0, !B.info.cells.length && !B.info.crack.length);
      if (k >= 1) this.back = null;
    } else if (g && g.d >= 0 && g.info) {
      const blocked = !g.info.cells.length && !g.info.crack.length;
      this.drawBrush(g.info, new Float32Array(this.N).fill(g.front), 1, 0, blocked);
    }
  }

  drawBrush(info, f, alpha, lift, blocked = false) {
    if (alpha <= 0) return;
    const { ctx } = this.cv;
    const { px, py, P, cell, N } = this;
    const col = this.pal[info.c];
    const bl = clamp(cell * 0.9, 7, 13), bb = clamp(cell * 0.7, 6, 10), hl = 34;
    ctx.save();
    ctx.globalAlpha = alpha;
    // lane space: u runs along the edge, v runs into the picture
    const T = [[1, 0, 0, 1, px, py], [1, 0, 0, -1, px, py + P], [0, 1, 1, 0, px, py], [0, 1, -1, 0, px + P, py]][info.d];
    ctx.transform(...T);
    ctx.translate(0, -lift * 18);
    // swoosh: a fading smear behind the bristles while it moves
    const moving = this.anim && this.anim.info === info && this.anim.t > 0 && this.anim.lift === 0;
    if (moving) {
      const tip = f[0] * cell - bl - bb, len = Math.min(Math.max(0, tip), cell * 5);
      if (len > 2) {
        const sg = ctx.createLinearGradient(0, tip - len, 0, tip);
        sg.addColorStop(0, rgb(shade(col, 1.3), 0)); sg.addColorStop(1, rgb(shade(col, 1.3), 0.35));
        ctx.fillStyle = sg;
        ctx.fillRect(0, tip - len, P, len);
      }
    }
    // handle, from the middle of the brush's back, sticking out of the window
    let mean = 0;
    for (let i = 0; i < N; i++) mean += f[i];
    mean = (mean / N) * cell;
    const hb = mean - bl - bb;
    const hg = ctx.createLinearGradient(P / 2 - 5, 0, P / 2 + 5, 0);
    hg.addColorStop(0, '#7a4a26'); hg.addColorStop(0.5, '#c98d55'); hg.addColorStop(1, '#6e4122');
    ctx.fillStyle = hg;
    roundRect(ctx, P / 2 - 5, hb - hl, 10, hl + 2, 5); ctx.fill();
    // wooden back, one block per lane so it bends round what it bumps into
    ctx.fillStyle = '#8a5530';
    for (let i = 0; i < N; i++) ctx.fillRect(i * cell - 0.3, f[i] * cell - bl - bb, cell + 0.6, bb);
    ctx.fillStyle = '#c98d55';
    for (let i = 0; i < N; i++) ctx.fillRect(i * cell - 0.3, f[i] * cell - bl - bb, cell + 0.6, bb * 0.35);
    // bristles in the brush's colour
    ctx.fillStyle = blocked ? '#8a3a30' : rgb(shade(col, 0.85));
    for (let i = 0; i < N; i++) ctx.fillRect(i * cell - 0.3, f[i] * cell - bl, cell + 0.6, bl);
    ctx.fillStyle = rgb(shade(col, blocked ? 0.5 : 1.25));
    for (let i = 0; i < N; i++) ctx.fillRect(i * cell - 0.3, f[i] * cell - bl * 0.3, cell + 0.6, bl * 0.3);
    // a pale lip along the bristle tips and a shadow behind, so the brush reads on its own colour
    ctx.fillStyle = 'rgba(255,248,230,0.75)';
    for (let i = 0; i < N; i++) ctx.fillRect(i * cell - 0.3, f[i] * cell - 1.6, cell + 0.6, 1.6);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (let i = 0; i < N; i++) ctx.fillRect(i * cell - 0.3, f[i] * cell - bl - bb - 2.5, cell + 0.6, 2.5);
    ctx.strokeStyle = rgb(shade(col, 0.55), 0.6);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < N; i++) {
      for (let s = 1; s < 3; s++) {
        const u = (i + s / 3) * cell;
        ctx.moveTo(u, f[i] * cell - bl + 1); ctx.lineTo(u, f[i] * cell - 1);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  drawPuffs(dt) {
    const { ctx } = this.cv;
    this.puffs = this.puffs.filter((p) => {
      p.t += dt;
      if (p.t >= p.life) return false;
      p.vx *= 1 - dt * 3; p.vy = p.vy * (1 - dt * 3) + 260 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += dt * 4;
      const k = p.t / p.life, sz = p.s * (1 - k * 0.6);
      if (p.shard) {
        ctx.save(); ctx.globalAlpha = 1 - k; ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = 'rgba(220,240,255,0.95)';
        ctx.beginPath(); ctx.moveTo(-sz / 2, -sz / 3); ctx.lineTo(sz / 2, 0); ctx.lineTo(-sz / 3, sz / 2); ctx.closePath(); ctx.fill();
        ctx.restore();
        return true;
      }
      if (p.star) { star(ctx, p.x, p.y, sz, p.rot, `rgba(255,248,220,${1 - k})`); return true; }
      ctx.save();
      ctx.globalAlpha = 1 - k * k;
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.drawImage(this.sprites[p.c][p.tone], -sz / 2, -sz / 2, sz, sz);
      ctx.restore();
      return true;
    });
  }

  // The shelf of brushes under the window.
  drawShelf(dt) {
    const { ctx, W } = this.cv;
    const y = this.shelfY, n = this.pal.length;
    const w = Math.min(W - 16, this.slotW * n + 16);
    this.trayPulse = Math.max(0, this.trayPulse - dt * 1.5);
    this.drawShelfBoard(W / 2 - w / 2, y, w);
    if (this.trayPulse > 0) {
      ctx.strokeStyle = `rgba(255,219,136,${this.trayPulse})`;
      ctx.lineWidth = 3;
      roundRect(ctx, W / 2 - w / 2 - 4, y - 62, w + 8, 98, 14); ctx.stroke();
    }
    const left = S.counts(this.s);
    for (let c = 0; c < n; c++) {
      const v = this.brushVis[c], x = this.brushX[c], have = this.s.stock[c];
      v.lift += ((this.sel === c ? 1 : 0) - v.lift) * Math.min(1, dt * 12);
      v.shake = Math.max(0, v.shake - dt);
      v.pop = Math.max(0, v.pop - dt * 3);
      const sx = Math.sin(this.time * 60) * 6 * v.shake;
      const bob = this.sel === c ? Math.sin(this.time * 4) * 1.5 : 0;
      ctx.save();
      // contact shadow on the shelf top, smaller as the brush lifts
      ctx.save();
      ctx.fillStyle = `rgba(30,12,6,${0.38 - v.lift * 0.18})`;
      ctx.beginPath();
      ctx.ellipse(x + sx, y + 16, Math.min(this.slotW * 0.68, 54) * (0.55 - v.lift * 0.12), 5, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      const hop = Math.sin(Math.PI * v.pop) * 10;
      const L = v.lift, col = this.pal[c];
      // a glowing ring on the shelf top under the picked brush
      if (L > 0.02) {
        ctx.save();
        ctx.globalAlpha = L;
        ctx.strokeStyle = rgb(shade(col, 1.45), 0.9);
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.ellipse(x, y + 16, this.slotW * 0.42, 7, 0, 0, TAU); ctx.stroke();
        const gl = ctx.createRadialGradient(x, y - 20, 4, x, y - 20, 52);
        gl.addColorStop(0, rgb(shade(col, 1.6), 0.5)); gl.addColorStop(1, rgb(col, 0));
        ctx.fillStyle = gl;
        ctx.beginPath(); ctx.arc(x, y - 20, 52, 0, TAU); ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        for (let n = 0; n < 4; n++) {
          const a = this.time * 1.8 + (n / 4) * TAU;
          star(ctx, x + Math.cos(a) * this.slotW * 0.42, y - 22 + Math.sin(a) * 26, 3.5 + Math.sin(this.time * 6 + n) * 1.2, a, 'rgba(255,245,210,0.9)');
        }
        ctx.restore();
      }
      ctx.translate(x + sx, y + 16 - L * 26 + bob - hop);
      ctx.rotate(Math.sin(this.time * 3.2) * 0.13 * L);
      ctx.scale(1 + v.pop * 0.1 + L * 0.14, 1 - v.pop * 0.06 + L * 0.14);
      if (!have) ctx.globalAlpha = 0.28;
      else if (this.sel >= 0 && this.sel !== c) ctx.globalAlpha = 0.62;
      this.drawBrushIcon(c, Math.min(this.slotW * 0.68, 54));
      ctx.restore();
      // how many brushes, and how much of that colour is still up there
      ctx.save();
      ctx.font = `700 13px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const bx = x + Math.min(this.slotW * 0.68, 54) / 2 - 2, by = y - 50 - v.lift * 30;
      if (have) {
        ctx.fillStyle = '#fff6e6';
        ctx.beginPath(); ctx.arc(bx, by, 11, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgb(shade(this.pal[c], 0.6)); ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#3a2418';
        ctx.fillText(`${have}`, bx, by + 0.5);
      } else if (!left[c]) {
        ctx.fillStyle = '#8fd18a';
        ctx.fillText('✓', bx, by);
      }
      ctx.restore();
      if (this.sel === c && v.lift > 0.3) {
        ctx.save();
        ctx.globalAlpha = (v.lift - 0.3) / 0.7;
        ctx.font = `700 11px ${FONT}`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fff3dc';
        ctx.fillText(this.names[c], x, y + 36);
        ctx.restore();
      }
    }
  }

  // The shelf seen from three-quarters above: a wooden top to stand on, then its front edge.
  drawShelfBoard(x, y, w) {
    const { ctx } = this.cv;
    const D = 30, F = 12, top = y + 16 - D * 0.55; // brushes stand a little past the middle of the top
    ctx.fillStyle = 'rgba(15,5,3,0.4)';
    roundRect(ctx, x + 2, top + D + 4, w - 4, F + 8, 6); ctx.fill();
    // top surface, slightly narrower at the back
    const inset = 10;
    const g = ctx.createLinearGradient(0, top, 0, top + D);
    g.addColorStop(0, '#8a5a34'); g.addColorStop(1, '#c48a54');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x + inset, top); ctx.lineTo(x + w - inset, top);
    ctx.lineTo(x + w, top + D); ctx.lineTo(x, top + D); ctx.closePath(); ctx.fill();
    // grain on the top
    ctx.save();
    ctx.clip();
    const rng = mulberry32(17);
    for (let i = 0; i < 7; i++) {
      const yy = top + 3 + (i / 7) * D;
      ctx.strokeStyle = `rgba(${rng() < 0.5 ? '70,38,18' : '225,170,110'},${0.12 + rng() * 0.1})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, yy);
      for (let xx = x; xx <= x + w; xx += 16) ctx.lineTo(xx, yy + Math.sin(xx * 0.04 + i * 2) * 1.2);
      ctx.stroke();
    }
    ctx.restore();
    // a bright front lip, then the front face
    ctx.fillStyle = '#e0a76a';
    ctx.fillRect(x, top + D - 1.5, w, 2);
    wood(ctx, x, top + D, w, F, 4, 11);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(x, top + D, w, 2);
  }

  // A little hand brush, standing on its bristles: handle up.
  drawBrushIcon(c, w) {
    const { ctx } = this.cv;
    const col = this.pal[c], h = w * 0.42;
    const hg = ctx.createLinearGradient(-4, 0, 4, 0);
    hg.addColorStop(0, '#7a4a26'); hg.addColorStop(0.5, '#d49a62'); hg.addColorStop(1, '#6e4122');
    ctx.fillStyle = hg;
    roundRect(ctx, -4, -h - 36, 8, 27, 4); ctx.fill();
    ctx.fillStyle = '#5a341b';
    ctx.beginPath(); ctx.arc(0, -h - 31, 1.6, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e2ad74';
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 3, -h - 13); ctx.lineTo(w / 2 - 3, -h - 13); ctx.lineTo(w / 2, -h - 7); ctx.lineTo(-w / 2, -h - 7);
    ctx.closePath(); ctx.fill();
    wood(ctx, -w / 2, -h - 8, w, 9, 3, 5 + c);
    const bg = ctx.createLinearGradient(0, -h, 0, 0);
    bg.addColorStop(0, rgb(shade(col, 0.7))); bg.addColorStop(1, rgb(shade(col, 1.15)));
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 2, -h + 1); ctx.lineTo(w / 2 - 2, -h + 1);
    ctx.lineTo(w / 2, 0); ctx.lineTo(-w / 2, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = rgb(shade(col, 0.5), 0.55);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let s = 1; s < 7; s++) { const u = -w / 2 + (w * s) / 7; ctx.moveTo(u * 0.95, -h + 2); ctx.lineTo(u, -1); }
    ctx.stroke();
  }

  drawTutorial() {
    if (this.s.moves > 0 || this.drag || this.anim || this.state !== 'play') return;
    const { ctx, W } = this.cv;
    const y = this.py + this.P + 34;
    ctx.save();
    ctx.font = `600 13px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const t = 'Pick a brush, then swipe across the picture';
    const w = ctx.measureText(t).width + 26;
    ctx.fillStyle = 'rgba(30,14,12,0.85)';
    roundRect(ctx, W / 2 - w / 2, y - 12, w, 24, 12); ctx.fill();
    ctx.fillStyle = '#fff3e0';
    ctx.fillText(t, W / 2, y + 1);
    ctx.restore();
  }

  drawPlus(f) {
    const { ctx } = this.cv;
    const k = clamp(f.t / f.life, 0, 1), col = this.pal[f.color];
    const pop = f.t < 0.22 ? backOut(f.t / 0.22) : 1;
    ctx.save();
    ctx.globalAlpha = k > 0.65 ? 1 - (k - 0.65) / 0.35 : 1;
    ctx.translate(clamp(f.x, 40, this.cv.W - 40), f.y - ease(k) * 36);
    ctx.rotate(Math.sin(f.t * 14) * 0.08 * (1 - k));
    ctx.scale(pop * 1.15, pop * 1.15);
    ctx.font = `700 ${Math.round(clamp(this.P * 0.075, 20, 30))}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = 6; ctx.strokeStyle = rgb(shade(col, 0.35));
    ctx.strokeText(`+${f.n}`, 0, 0);
    ctx.fillStyle = '#fffaf0';
    ctx.fillText(`+${f.n}`, 0, 0);
    ctx.restore();
    if (f.t < 0.5) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const q = f.t / 0.5;
      for (let n = 0; n < 6; n++) {
        const a = (n / 6) * TAU + f.n, d = 10 + 34 * ease(q);
        star(ctx, f.x + Math.cos(a) * d, f.y + Math.sin(a) * d, 5 * (1 - q), q * 5, `rgba(255,240,190,${1 - q})`);
      }
      ctx.restore();
    }
  }

  // A pinch of swept snow flying up into the jar.
  drawMote(f) {
    if (f.t < f.delay) return;
    const { ctx } = this.cv;
    const k = clamp((f.t - f.delay) / f.life, 0, 1), e = k * k * (3 - 2 * k);
    const home = this.barTip();
    const cx = (f.x + home.x) / 2 + f.bend, cy = Math.min(f.y, home.y) - 40;
    const x = (1 - e) * (1 - e) * f.x + 2 * (1 - e) * e * cx + e * e * home.x;
    const y = (1 - e) * (1 - e) * f.y + 2 * (1 - e) * e * cy + e * e * home.y;
    const sz = 7 * (1 - k * 0.4);
    ctx.drawImage(this.sprites[f.color][1], x - sz / 2, y - sz / 2, sz, sz);
    if (k >= 1 && !f.landed) { f.landed = true; this.barPop = { x: home.x, y: home.y, col: this.pal[f.color], t: 0 }; }
  }

  drawWinPicture() {
    const { ctx } = this.cv;
    const { px, py, P } = this;
    const k = clamp((this.time - this.winAt) / 1.2, 0, 1);
    if (!this.pixPic) {
      const c = canvasOf(this.N, this.N), g = c.getContext('2d'), img = g.createImageData(this.N, this.N);
      this.pic.cells.forEach((v, i) => { if (v === EMPTY) return; const [r, gg, b] = this.pal[v]; img.data.set([r, gg, b, 255], i * 4); });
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

  // Progress: a glass tube that fills with a stripe of snow per sweep.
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
    const mp = this.barPop;
    if (mp && (mp.t += dt) < 0.45) {
      const q = mp.t / 0.45;
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgb(shade(mp.col, 1.5), 1 - q);
      ctx.lineWidth = 3 * (1 - q) + 0.5;
      ctx.beginPath(); ctx.arc(mp.x, mp.y, 6 + 18 * ease(q), 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }

  say(text, color = null, life = 1.8) {
    this.toast = { text, color, t: 0, life };
  }

  drawToast(dt) {
    const { ctx, W } = this.cv;
    const t = this.toast;
    if (!t || (t.t += dt) > t.life) return;
    const y = this.py + this.P + 34;
    const a = Math.min(1, t.t * 6, (t.life - t.t) * 4);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `600 13px ${FONT}`;
    const w = ctx.measureText(t.text).width + 26;
    ctx.fillStyle = 'rgba(30,14,12,0.9)';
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

  destroy() {
    cancelAnimationFrame(this.raf);
    const c = this.cv.canvas;
    c.removeEventListener('pointerdown', this.onDown);
    c.removeEventListener('pointermove', this.onMove);
    c.removeEventListener('pointerup', this.onUp);
    c.removeEventListener('pointercancel', this.onUp);
    this.cv.destroy();
  }
}
