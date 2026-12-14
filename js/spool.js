// Spool Loop: spools ride a rail around a knitted picture and shoot yarn at the nearest
// matching stitch. Gameplay rules are in DESIGN.md; this file is rules + all the visuals.

import { EMPTY, mulberry32, rgb, shade, roundRect, Canvas, vibrate, clamp, FastForward } from './util.js';
import { sound } from './sound.js';

const COLS = 5;
const TAU = Math.PI * 2;
export const FONT = '"Fredoka", "Baloo 2", system-ui, sans-serif';
const ease = (k) => 1 - Math.pow(1 - k, 3);
const lerp = (a, b, k) => a + (b - a) * k;
const CREAM = [236, 214, 170];
const backOut = (k) => { const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };

/** A four-pointed twinkle. */
function star(ctx, x, y, r, rot, fill) {
  if (r <= 0.2) return;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot);
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU, d = i % 2 ? r * 0.32 : r;
    ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

// Peel the picture from the outside in. Each layer = pixels visible from some edge.
function peel(cells, N, K, knots) {
  const c = cells.slice();
  const layers = [];
  let left = c.reduce((a, v) => a + (v !== EMPTY), 0);
  const mark = new Uint8Array(N * N);
  while (left > 0) {
    mark.fill(0);
    const idx = [];
    const add = (i) => { if (!mark[i]) { mark[i] = 1; idx.push(i); } };
    for (let x = 0; x < N; x++) {
      for (let y = N - 1; y >= 0; y--) if (c[y * N + x] !== EMPTY) { add(y * N + x); break; }
      for (let y = 0; y < N; y++) if (c[y * N + x] !== EMPTY) { add(y * N + x); break; }
    }
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) if (c[y * N + x] !== EMPTY) { add(y * N + x); break; }
      for (let x = N - 1; x >= 0; x--) if (c[y * N + x] !== EMPTY) { add(y * N + x); break; }
    }
    const L = new Array(K).fill(0);
    for (const i of idx) { L[c[i]] += 1 + (knots?.[i] || 0); c[i] = EMPTY; }
    left -= idx.length;
    layers.push(L);
  }
  return layers;
}

// ---- Drawing helpers ------------------------------------------------------------

function woodGradient(ctx, x0, x1) {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, '#a46f3f');
  g.addColorStop(0.3, '#f2d29c');
  g.addColorStop(0.6, '#d9a66b');
  g.addColorStop(1, '#8e5c31');
  return g;
}

/**
 * A wooden spool wound with yarn. Local frame: the spool's axis is vertical, `rot` turns it.
 * fill (0..1) = how much yarn is left on it; spin scrolls the wraps.
 */
export function drawSpool(ctx, x, y, r, col, label, o = {}) {
  const { alpha = 1, rot = 0, fill = 1, spin = 0, scale = 1 } = o;
  if (alpha <= 0) return;
  r *= scale;
  const w = r * 1.5, h = r * 1.9;
  const fh = h * 0.16;
  const bodyH = h - 2 * fh + 2;
  const core = w * 0.4;
  const yw = fill > 0.004 ? core * 1.12 + (w * 0.98 - core * 1.12) * clamp(fill, 0, 1) : 0;
  const wool = col || [128, 116, 110];
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;

  // soft drop shadow
  ctx.save();
  ctx.translate(r * 0.1, r * 0.24);
  ctx.rotate(rot);
  ctx.fillStyle = 'rgba(20,8,6,0.32)';
  ctx.beginPath(); ctx.ellipse(0, h * 0.42, w * 0.72, h * 0.16, 0, 0, TAU); ctx.fill();
  ctx.restore();

  ctx.rotate(rot);
  // wooden core
  ctx.fillStyle = woodGradient(ctx, -core / 2, core / 2);
  ctx.fillRect(-core / 2, -bodyH / 2, core, bodyH);

  // wound yarn (none on an empty spool)
  if (yw > 0) {
    const g = ctx.createLinearGradient(-yw / 2, 0, yw / 2, 0);
    g.addColorStop(0, rgb(shade(wool, 0.55)));
    g.addColorStop(0.35, rgb(shade(wool, 1.15)));
    g.addColorStop(0.55, rgb(shade(wool, 1.02)));
    g.addColorStop(1, rgb(shade(wool, 0.5)));
    ctx.fillStyle = g;
    roundRect(ctx, -yw / 2, -bodyH / 2, yw, bodyH, Math.min(r * 0.25, yw / 2));
    ctx.fill();
    ctx.save();
    ctx.clip();
    const sp = Math.max(3, r * 0.3);
    const off = ((spin * sp) % sp + sp) % sp;
    ctx.lineCap = 'round';
    for (let yy = -bodyH / 2 - sp * 2 + off; yy < bodyH / 2 + sp; yy += sp) {
      ctx.strokeStyle = rgb(shade(wool, 0.62), 0.85);
      ctx.lineWidth = Math.max(1, r * 0.1);
      ctx.beginPath(); ctx.moveTo(-yw / 2, yy); ctx.quadraticCurveTo(0, yy + sp * 0.75, yw / 2, yy + sp * 0.2); ctx.stroke();
      ctx.strokeStyle = rgb(shade(wool, 1.35), 0.45);
      ctx.lineWidth = Math.max(0.6, r * 0.045);
      ctx.beginPath(); ctx.moveTo(-yw / 2, yy - sp * 0.3); ctx.quadraticCurveTo(0, yy + sp * 0.45, yw / 2, yy - sp * 0.1); ctx.stroke();
    }
    ctx.restore();
  }

  // flanges are painted in the spool's colour, so even an empty spool says what it collects
  const fg = ctx.createLinearGradient(-w * 0.62, 0, w * 0.62, 0);
  fg.addColorStop(0, rgb(shade(wool, 0.6)));
  fg.addColorStop(0.3, rgb(shade(wool, 1.3)));
  fg.addColorStop(0.65, rgb(shade(wool, 1.0)));
  fg.addColorStop(1, rgb(shade(wool, 0.55)));
  for (const fy of [-h / 2, h / 2 - fh]) {
    ctx.fillStyle = fg;
    roundRect(ctx, -w * 0.62, fy, w * 1.24, fh, fh * 0.45);
    ctx.fill();
    ctx.strokeStyle = rgb(shade(wool, 0.35), 0.9);
    ctx.lineWidth = Math.max(1, r * 0.06);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,245,220,0.35)';
    ctx.fillRect(-w * 0.5, fy + fh * 0.18, w, Math.max(1, fh * 0.16));
  }
  ctx.restore();

  // the number stays upright however the spool is turned
  if (label != null) {
    ctx.save();
    ctx.globalAlpha = alpha;
    const fs = Math.round(r * (String(label).length > 2 ? 0.66 : 0.88));
    ctx.font = `700 ${fs}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    // a round badge in the yarn colour: the quickest way to read a spool
    const br = r * (String(label).length > 2 ? 0.66 : 0.58);
    ctx.beginPath(); ctx.arc(x, y, br, 0, TAU);
    const bg = ctx.createRadialGradient(x - br * 0.3, y - br * 0.4, br * 0.1, x, y, br);
    bg.addColorStop(0, rgb(shade(wool, 1.35)));
    bg.addColorStop(1, rgb(shade(wool, 0.8)));
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.11);
    ctx.strokeStyle = '#fff3e0';
    ctx.stroke();
    ctx.lineWidth = Math.max(2.5, r * 0.22);
    ctx.strokeStyle = 'rgba(45,22,16,0.92)';
    ctx.strokeText(label, x, y + 1);
    ctx.fillStyle = '#fffaf0';
    ctx.fillText(label, x, y + 1);
    ctx.restore();
  }
}

/**
 * A spool standing upright, seen from above at an angle: the number sits on its top cap.
 * fill (0..1) = yarn collected so far, wound round the wooden core.
 */
export function drawSpoolTop(ctx, x, y, r, col, label, o = {}) {
  const { alpha = 1, fill = 0, spin = 0, scale = 1 } = o;
  if (alpha <= 0) return;
  r *= scale;
  const R = r * 0.8; // flange radius
  const k = 0.5; // how flat the ellipses look (viewing angle)
  const t = r * 0.14; // flange thickness
  const H = r * 1.0; // height between the flanges
  const top = -(H + 2 * t) / 2, bot = top + t + H;
  const wool = col || [128, 116, 110];
  const rc = R * 0.5;
  const yr = fill > 0.004 ? rc * 1.08 + (R * 0.93 - rc * 1.08) * clamp(fill, 0, 1) : 0;
  const ell = (cy, rad) => { ctx.beginPath(); ctx.ellipse(0, cy, rad, rad * k, 0, 0, TAU); };
  const slab = (cy, rad, light, dark, edge) => {
    // a short cylinder: dark side band, then the lit top face
    const band = ctx.createLinearGradient(-rad, 0, rad, 0);
    band.addColorStop(0, edge); band.addColorStop(0.3, dark); band.addColorStop(1, edge);
    ctx.fillStyle = band;
    ell(cy + t, rad); ctx.fill();
    ctx.fillRect(-rad, cy, rad * 2, t);
    ell(cy, rad);
    const g = ctx.createRadialGradient(-rad * 0.3, cy - rad * k * 0.45, rad * 0.05, 0, cy, rad * 1.05);
    g.addColorStop(0, light); g.addColorStop(1, dark);
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = Math.max(1, rad * 0.06);
    ctx.strokeStyle = 'rgba(255,250,235,0.55)';
    ctx.beginPath(); ctx.ellipse(0, cy, rad * 0.97, rad * k * 0.94, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
  };
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;

  // ground shadow
  ctx.fillStyle = 'rgba(20,8,6,0.35)';
  ctx.beginPath(); ctx.ellipse(R * 0.12, bot + t + R * k * 0.55, R * 1.05, R * k * 1.05, 0, 0, TAU); ctx.fill();

  const capLight = rgb(shade(wool, 1.3)), capDark = rgb(shade(wool, 0.75)), capEdge = rgb(shade(wool, 0.5));
  slab(bot, R, capLight, capDark, capEdge);

  // wooden core
  ctx.fillStyle = woodGradient(ctx, -rc, rc);
  ctx.fillRect(-rc, top + t, rc * 2, bot - top - t);
  ell(bot, rc); ctx.fill();

  // collected yarn, wound round the core
  if (yr > 0) {
    const g = ctx.createLinearGradient(-yr, 0, yr, 0);
    g.addColorStop(0, rgb(shade(wool, 0.55)));
    g.addColorStop(0.35, rgb(shade(wool, 1.15)));
    g.addColorStop(0.6, rgb(shade(wool, 1.0)));
    g.addColorStop(1, rgb(shade(wool, 0.5)));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-yr, top + t);
    ctx.lineTo(-yr, bot);
    ctx.ellipse(0, bot, yr, yr * k, 0, Math.PI, 0, true);
    ctx.lineTo(yr, top + t);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.clip();
    const sp = Math.max(2.5, r * 0.17);
    const off = ((spin * sp) % sp + sp) % sp;
    ctx.lineWidth = Math.max(0.8, r * 0.06);
    for (let yy = top + t + off - sp; yy < bot + sp; yy += sp) {
      ctx.strokeStyle = rgb(shade(wool, 0.62), 0.8);
      ctx.beginPath(); ctx.ellipse(0, yy, yr, yr * k, 0, 0.15, Math.PI - 0.15); ctx.stroke();
    }
    ctx.restore();
  }

  slab(top, R, capLight, capDark, capEdge);
  ctx.restore();

  if (label != null) {
    ctx.save();
    ctx.globalAlpha = alpha;
    // printed on the cap, so squashed by the same viewing angle
    const fs = Math.round(r * (String(label).length > 2 ? 0.56 : 0.74));
    ctx.translate(x, y + top + r * 0.04);
    ctx.scale(1, 0.78);
    ctx.font = `700 ${fs}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2.5, r * 0.2);
    ctx.strokeStyle = rgb(shade(wool, 0.3), 0.95);
    ctx.strokeText(label, 0, 0);
    ctx.fillStyle = '#fffaf0';
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }
}

/** A strand of yarn along a sagging curve, drawn from t0 to t1 of its length. */
function strand(ctx, a, b, col, width, sag = 0, t0 = 0, t1 = 1, alpha = 1) {
  if (t1 <= t0) return;
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
  const cx = mx - (dy / len) * sag, cy = my + (dx / len) * sag;
  const pts = [];
  const n = 12;
  for (let i = 0; i <= n; i++) {
    const t = lerp(t0, t1, i / n), u = 1 - t;
    pts.push([u * u * a.x + 2 * u * t * cx + t * t * b.x, u * u * a.y + 2 * u * t * cy + t * t * b.y]);
  }
  const path = () => { ctx.beginPath(); ctx.moveTo(...pts[0]); for (const p of pts) ctx.lineTo(...p); };
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  path(); ctx.strokeStyle = rgb(shade(col, 0.45)); ctx.lineWidth = width + 1.6; ctx.stroke();
  path(); ctx.strokeStyle = rgb(col); ctx.lineWidth = width; ctx.stroke();
  ctx.setLineDash([width * 1.1, width * 1.1]);
  path(); ctx.strokeStyle = rgb(shade(col, 1.4), 0.7); ctx.lineWidth = Math.max(0.8, width * 0.35); ctx.stroke();
  ctx.restore();
}

/** One knit "V" stitch, u device pixels wide; it reaches 0.2u up into the row above. */
const DEPTH = 0.6; // how tall each stitch's side is, in stitches
const REVEAL = 0.3; // how much of the side peeks out under the row in front, in stitches

/**
 * A stitch seen from three-quarters above: its top, squeezed a little shorter, and below it the
 * side, a full stitch deep, stacked one device pixel at a time so the edge stays crisp. The row
 * in front covers most of the side, leaving a strip under every stitch; where the stitch in
 * front is missing, the whole side shows.
 */
function drawStitch(k, top, side, x, y, u) {
  const d = DEPTH * u, h = u * 1.2 - REVEAL * u, y0 = (y - 0.2) * u, n = Math.max(1, Math.round(d));
  for (let j = n; j >= 1; j--) k.drawImage(side, x * u, y0 + (d * j) / n, u, h);
  k.drawImage(top, x * u, y0, u, h);
}

function stitchSprite(color, u, recessed = false) {
  // Add a little reflected light even to near-black wool. Keep the exposed sides darker.
  const col = color.map(c => (c + (255 - c) * 0.12) * (recessed ? 0.8 : 1));
  const cv = canvasOf(u, u * 1.2);
  const g = cv.getContext('2d');
  for (const side of [-1, 1]) {
    g.save();
    g.translate(u / 2 + side * u * 0.2, u * 0.65);
    g.rotate(side * 0.5);
    const rx = u * 0.25, ry = u * 0.56;
    const gr = g.createLinearGradient(-rx, 0, rx, 0);
    gr.addColorStop(0, rgb(shade(col, 0.78)));
    gr.addColorStop(0.45, rgb(shade(col, 1.25)));
    gr.addColorStop(1, rgb(shade(col, 0.88)));
    g.fillStyle = gr;
    g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.fill();
    if (u >= 5) {
      g.strokeStyle = rgb(shade(col, 0.55), 0.7);
      g.lineWidth = Math.max(0.6, u * 0.05);
      g.stroke();
      g.strokeStyle = rgb(shade(col, 0.72), 0.75);
      g.lineWidth = Math.max(0.5, u * 0.035);
      for (const k of [-0.35, 0.05, 0.45]) {
        g.beginPath(); g.moveTo(-rx * 0.75, ry * k - ry * 0.15); g.lineTo(rx * 0.75, ry * k + ry * 0.1); g.stroke();
      }
    }
    g.restore();
  }
  return cv;
}

const SHADOW_M = 0.45; // shadow sprite margin, in stitches

/** The blurred shadow of one stitch (same shape as stitchSprite, with a margin for the blur). */
function stitchShadow(u) {
  const m = u * SHADOW_M;
  const cv = canvasOf(u + 2 * m, u * 1.2 + 2 * m);
  const g = cv.getContext('2d');
  // draw the shape far off-canvas and keep only its shadow (works on every browser)
  const far = cv.width * 4;
  g.shadowColor = 'rgba(5,1,0,0.92)';
  g.shadowBlur = Math.max(1, u * 0.18);
  g.shadowOffsetX = far;
  g.fillStyle = '#000';
  for (const side of [-1, 1]) {
    g.save();
    g.translate(m + u / 2 + side * u * 0.2 - far, m + u * 0.65);
    g.rotate(side * 0.5);
    g.beginPath(); g.ellipse(0, 0, u * 0.25, u * 0.56, 0, 0, TAU); g.fill();
    g.restore();
  }
  return cv;
}

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

// ---- Game ---------------------------------------------------------------------------

export class SpoolGame {
  constructor(stage, grid, diff, cb, seed) {
    this.cb = cb;
    this.N = grid.size;
    this.pal = grid.palette;
    this.cells = grid.cells.slice();
    this.rng = mulberry32(seed);
    // Knotted stitches take two strands of yarn to undo: the first pulls the knot out.
    this.knots = new Uint8Array(this.cells.length);
    for (let n = 0, tries = 0; n < (diff.knots ?? 0) && tries < 5000; tries++) {
      const i = Math.floor(this.rng() * this.cells.length);
      if (this.cells[i] !== EMPTY && !this.knots[i]) { this.knots[i] = 1; n++; }
    }
    this.total = this.remaining = this.cells.reduce((a, v) => a + (v !== EMPTY), 0) + this.knots.reduce((a, v) => a + v, 0);
    this.slotCount = diff.slots ?? 5;
    this.trackMax = diff.trackMax ?? 5;
    this.lapTime = diff.lapTime ?? 6.2;
    this.slots = new Array(this.slotCount).fill(null);
    this.riders = [];
    this.fastForward = new FastForward();
    this.circling = false;
    this.fx = [];
    this.time = 0;
    this.shakeBoard = 0;
    this.capFlash = 0;
    this.state = 'play';
    this.collected = 0; // yarn delivered to the progress bar by finished spools
    this.barShown = 0;
    this.barSegs = [];
    this.buildSupply(diff);
    this.cv = new Canvas(stage, () => this.layout());
    this.layout();
    this.onDown = (e) => this.tap(e);
    this.cv.canvas.addEventListener('pointerdown', this.onDown);
    this.last = performance.now();
    this.frame = (t) => this.loop(t);
    this.raf = requestAnimationFrame(this.frame);
  }

  buildSupply(diff) {
    const { N, rng } = this;
    const K = this.pal.length;
    const [mn, mx] = diff.spoolSize ?? [Math.round(N * 0.6), Math.round(N * 2.4)];
    const target = () => Math.round(mn + rng() * (mx - mn));
    const pending = new Array(K).fill(0);
    const tgt = Array.from({ length: K }, target);
    const lastOf = new Array(K).fill(null);
    const seq = [];
    for (const L of peel(this.cells, N, K, this.knots)) {
      for (let c = 0; c < K; c++) {
        pending[c] += L[c];
        while (pending[c] >= tgt[c]) {
          const s = { color: c, ammo: tgt[c] };
          seq.push(s);
          lastOf[c] = s;
          pending[c] -= tgt[c];
          tgt[c] = target();
        }
      }
    }
    for (let c = 0; c < K; c++) {
      if (!pending[c]) continue;
      if (lastOf[c] && pending[c] < mn * 0.5) lastOf[c].ammo += pending[c];
      else seq.push({ color: c, ammo: pending[c] });
    }
    const w = diff.shuffle ?? 3;
    for (let i = 0; i < seq.length; i++) {
      const j = Math.min(seq.length - 1, i + Math.floor(rng() * (w + 1)));
      [seq[i], seq[j]] = [seq[j], seq[i]];
    }
    this.cols = Array.from({ length: COLS }, () => []);
    seq.forEach((s, i) => {
      Object.assign(s, { id: i, link: null, hidden: false, shake: 0, max: s.ammo, spin: 0, kick: 0, fly: null });
      this.cols[i % COLS].push(s);
    });

    const depth = Math.max(...this.cols.map((c) => c.length));
    // A linked pair is two neighbours in the drawer: side by side, diagonally below, or one
    // right behind the other. Whichever reaches the front first can be tapped, and its thread
    // pulls the partner out of the drawer with it, wherever that one sits.
    const NEAR = [[1, 0], [-1, 0], [1, 1], [-1, 1], [0, 1]];
    for (let l = 0, tries = 0; l < (diff.links ?? 0) && tries < 300; tries++) {
      const d = Math.floor(rng() * depth), c = Math.floor(rng() * COLS);
      const [dc, dd] = NEAR[Math.floor(rng() * NEAR.length)];
      const a = this.cols[c][d], b = this.cols[c + dc]?.[d + dd];
      if (!a || !b || a.link || b.link || a.hidden || b.hidden) continue;
      a.link = b; b.link = a; l++;
    }
    for (let h = 0, tries = 0; h < (diff.hidden ?? 0) && tries < 200; tries++) {
      const d = 1 + Math.floor(rng() * (depth - 1)), c = Math.floor(rng() * COLS);
      const s = this.cols[c][d];
      if (s && !s.link && !s.hidden) { s.hidden = true; h++; }
    }
    // Frozen spools: iced over, with a number. Each spool sent to the rail melts it by one.
    for (let f = 0, tries = 0; f < (diff.frozen ?? 0) && tries < 200; tries++) {
      const d = Math.floor(rng() * Math.min(depth, 3)), c = Math.floor(rng() * COLS);
      const s = this.cols[c][d];
      if (s && !s.link && !s.hidden && !s.frozen) { s.frozen = 2 + Math.floor(rng() * 3); s.thaw = 0; f++; }
    }
  }

  // Every spool that goes onto the rail chips one off each frozen spool's count.
  melt(n) {
    for (const s of [...this.cols.flat(), ...this.slots]) {
      if (!s?.frozen) continue;
      s.frozen = Math.max(0, s.frozen - n);
      s.chip = 1;
      if (!s.frozen) { s.thaw = 1; vibrate(10); sound('ice'); }
    }
  }

  // Never leave the player with nothing to do: if every front spool is frozen and nothing
  // is riding or waiting, the least frozen one thaws.
  unstick() {
    if (this.riders.length || this.slots.some(Boolean)) return;
    const fronts = this.cols.map((c) => c[0]).filter(Boolean);
    if (!fronts.length || fronts.some((s) => !s.frozen)) return;
    const s = fronts.reduce((a, b) => (b.frozen < a.frozen ? b : a));
    s.frozen = 0; s.thaw = 1;
  }

  // ---- Layout ----

  layout() {
    const { W, H } = this.cv;
    const rr = clamp(W * 0.056, 16, 24); // spool size on the rail
    const g = rr / 0.8 + 15; // rail centre distance from the picture
    const out = g + rr; // how far spools stick out past the picture
    const slotW = Math.min(62, (W - 32) / this.slotCount - 10);
    const R = Math.min(27, ((W - 20) / COLS) * 0.32);
    const below = out + 20 + slotW + 24 + R * 6.4 + 8;
    const top = out + 44; // room above the rail for the yarn progress bar
    const P = Math.max(120, Math.min(W - 2 * out - 8, H - top - below));
    Object.assign(this, { g, rr, P, R, c: P / this.N });
    this.px = (W - P) / 2;
    this.py = top;
    this.arc = (Math.PI / 2) * g;
    this.side = P + this.arc;
    this.lap = 4 * this.side;
    const sy = this.py + P + out + 20;
    const totalW = this.slotCount * (slotW + 10) - 10;
    this.slotRects = Array.from({ length: this.slotCount }, (_, i) => ({
      x: (W - totalW) / 2 + i * (slotW + 10), y: sy, w: slotW, h: slotW,
    }));
    const colW = Math.min(78, (W - 16) / COLS);
    this.colW = colW;
    this.colX = Array.from({ length: COLS }, (_, c) => W / 2 + (c - (COLS - 1) / 2) * colW);
    this.supY = sy + slotW + 24 + R;
    this.bar = { x: W * 0.14, y: 20, w: W * 0.66, h: 16 };
    this.buildKnit();
  }

  buildKnit() {
    const { N, P } = this;
    const dpr = this.cv.dpr;
    const u = (P / N) * dpr;
    this.u = u;
    const size = P * dpr;
    this.sprites = this.pal.map((col) => stitchSprite(col, u));
    this.sides = this.pal.map((col) => stitchSprite(col, u, true));
    const ghost = stitchSprite([92, 62, 54], u);
    this.base = canvasOf(size, size);
    const b = this.base.getContext('2d');
    b.fillStyle = '#2a1714';
    b.fillRect(0, 0, size, size);
    b.globalAlpha = 0.32;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) b.drawImage(ghost, x * u, (y - 0.2) * u, u, u * 1.2);
    this.knit = canvasOf(size, size);
    this.kctx = this.knit.getContext('2d');
    this.shadowSprite = stitchShadow(u);
    this.shade = canvasOf(size, size);
    this.sctx = this.shade.getContext('2d');
    for (let i = 0; i < N * N; i++) { this.stamp(i); this.stampShadow(i); }
  }

  // Each stitch casts a soft shadow down and to the right. Stitches cover each other's
  // shadows, so it only shows where a stitch has been taken out.
  shadowRect(i) {
    const { N, u } = this, m = u * SHADOW_M;
    return [(i % N) * u - m + u * 0.16, (Math.floor(i / N) - 0.2) * u - m + u * 0.3, u + 2 * m, u * 1.2 + 2 * m];
  }

  stampShadow(i) {
    if (this.cells[i] === EMPTY) return;
    this.sctx.drawImage(this.shadowSprite, ...this.shadowRect(i));
  }

  stamp(i) {
    const v = this.cells[i];
    if (v === EMPTY) return;
    const { N, u } = this;
    drawStitch(this.kctx, this.sprites[v], this.sides[v], i % N, Math.floor(i / N), u);
  }

  // Take one stitch off the knit layer and repair the overlapping neighbours.
  unstitch(i) {
    const { N, u, kctx: k } = this;
    const x = i % N, y = Math.floor(i / N);
    k.save();
    k.beginPath();
    const h = u * (1.2 + DEPTH);
    k.rect(x * u - 0.5, (y - 0.2) * u, u + 1, h);
    k.clip();
    k.clearRect(x * u - 0.5, (y - 0.2) * u, u + 1, h);
    // the stitch behind (its side hangs into this cell) and the two in front (they cover it)
    if (y > 0) this.stamp(i - N);
    if (y < N - 1) this.stamp(i + N);
    if (y < N - 2) this.stamp(i + 2 * N);
    k.restore();
    // shadows: clear this stitch's, then repaint the neighbours' that overlap it
    const sc = this.sctx, r = this.shadowRect(i);
    sc.save();
    sc.beginPath(); sc.rect(...r); sc.clip();
    sc.clearRect(...r);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx, ny = y + dy;
        if ((dx || dy) && nx >= 0 && ny >= 0 && nx < N && ny < N) this.stampShadow(ny * N + nx);
      }
    }
    sc.restore();
  }

  /** Position and heading on the rail at arc length s (corners are real quarter circles). */
  pose(s) {
    const { px, py, P, g, side: SL } = this;
    s = ((s % this.lap) + this.lap) % this.lap;
    const side = Math.min(3, Math.floor(s / SL));
    const u = s - side * SL;
    if (u <= P) {
      if (side === 0) return { x: px + u, y: py + P + g, a: 0 };
      if (side === 1) return { x: px + P + g, y: py + P - u, a: -Math.PI / 2 };
      if (side === 2) return { x: px + P - u, y: py - g, a: -Math.PI };
      return { x: px - g, y: py + u, a: -Math.PI * 1.5 };
    }
    const k = (u - P) / g;
    const corner = [[px + P, py + P], [px + P, py], [px, py], [px, py + P]][side];
    const th = Math.PI / 2 - side * (Math.PI / 2) - k;
    return { x: corner[0] + g * Math.cos(th), y: corner[1] + g * Math.sin(th), a: -side * (Math.PI / 2) - k };
  }

  /** Arc length at which the rail passes column k (k = side * N + j). */
  fireAt(k) {
    const side = Math.floor(k / this.N), j = k % this.N;
    return side * this.side + (j + 0.5) * this.c;
  }

  nearest(side, j) {
    const { N, cells } = this;
    if (side === 0) { for (let y = N - 1; y >= 0; y--) if (cells[y * N + j] !== EMPTY) return y * N + j; }
    else if (side === 1) { const y = N - 1 - j; for (let x = N - 1; x >= 0; x--) if (cells[y * N + x] !== EMPTY) return y * N + x; }
    else if (side === 2) { const x = N - 1 - j; for (let y = 0; y < N; y++) if (cells[y * N + x] !== EMPTY) return y * N + x; }
    else { for (let x = 0; x < N; x++) if (cells[j * N + x] !== EMPTY) return j * N + x; }
    return -1;
  }

  onTrack() { return this.riders.reduce((a, r) => a + r.spools.length, 0); }
  gap() { return this.rr * 3.3; }   // between linked spools riding together
  riderPose(rider, index) {
    const distance = rider.s - index * this.gap();
    return this.pose(rider.looped ? distance : Math.max(0, distance));
  }

  // ---- Input ----

  tap(e) {
    if (this.state !== 'play') return;
    const p = this.cv.pos(e);
    const slot = this.slots.findIndex((s, i) => {
      if (!s) return false;
      const c = s.fly?.flat ? this.slotPos(i) : this.slotCenter(i);
      return Math.abs(p.x - c.x) <= this.slotRects[i].w / 2 + 4 && Math.abs(p.y - c.y) <= this.slotRects[i].h / 2 + 4;
    });
    if (slot >= 0) return this.fromSlot(slot);
    for (let c = 0; c < COLS; c++) {
      const s = this.cols[c][0];
      if (s && Math.abs(p.x - this.colX[c]) < this.R * 1.5 && Math.abs(p.y - this.supY) < this.R * 1.7) this.fromSupply(c);
    }
  }

  deny(group) {
    group.forEach((s) => (s.shake = 0.4));
    this.capFlash = 0.6;
    vibrate(30);
  }

  launch(group, from) {
    if (this.onTrack() + group.length > this.trackMax) { this.deny(group); return false; }
    const dur = 0.32;
    group.forEach((s, n) => { s.fly = { ...from[n], t: 0, dur }; });
    this.riders.push({ s: 0, k: 0, wait: dur, spools: group });
    sound('thread');
    vibrate(8);
    this.melt(group.length);
    return true;
  }

  fromSupply(c) {
    const s = this.cols[c][0];
    if (s.frozen) { s.shake = 0.4; s.chip = 1; vibrate(30); return; }
    const group = [s];
    if (s.link) group.push(s.link); // comes along from wherever it sits in the drawer
    const where = (g) => { const ci = this.cols.findIndex((col) => col.includes(g)); return [ci, this.cols[ci].indexOf(g)]; };
    const from = group.map((g) => this.supplyPos(...where(g)));
    if (!this.launch(group, from)) return;
    const touched = new Set(group.map((g) => where(g)[0]));
    const before = new Map([...touched].map((ci) => [ci, this.cols[ci].slice()]));
    for (const g of group) { const [ci, d] = where(g); this.cols[ci].splice(d, 1); }
    for (const ci of touched) {
      const col = this.cols[ci], old = before.get(ci);
      if (col[0]) col[0].hidden = false;
      // whatever was behind a removed spool slides forward into its place
      col.slice(0, 3).forEach((o, d) => {
        const d0 = old.indexOf(o);
        if (d0 !== d) o.fly = { ...this.supplyPos(ci, Math.min(3, d0)), t: 0, dur: 0.24, flat: true };
      });
    }
  }

  fromSlot(i) {
    const s = this.slots[i];
    const group = [s];
    if (s.link) {
      if (this.slots.includes(s.link)) group.push(s.link);
      else s.link = null;
    }
    const from = group.map((g) => this.slotPos(this.slots.indexOf(g)));
    if (!this.launch(group, from)) return;
    // Keep the free spaces together on the right so a returning pair always fits side by side.
    let next = 0;
    this.slots.forEach((spool, old) => {
      if (!spool || group.includes(spool)) return;
      if (old !== next) {
        const { x, y } = this.slotPos(old);
        spool.fly = { x, y, t: 0, dur: 0.2, flat: true };
      }
      this.slots[next++] = spool;
    });
    this.slots.fill(null, next);
  }

  // ---- Simulation ----

  // The count only decreases. Once every spool fits, parking is no longer needed.
  checkCircling() {
    if (this.circling) return;
    const inDrawer = this.cols.reduce((n, col) => n + col.length, 0);
    const count = inDrawer + this.onTrack() + this.slots.filter(Boolean).length;
    if (count >= this.slotCount) return;
    this.circling = true;
    // Some levels (and ad rescues) have more parking spaces than rail positions.
    this.trackMax = Math.max(this.trackMax, count);
    while (this.slots[0]) this.fromSlot(0);
  }

  endgame() {
    if (this.state !== 'play') return false;
    if (this.remaining <= this.total * 0.12) return true;
    return this.cols.every((c) => !c.length);
  }

  loop(now) {
    const real = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const dt = real * this.fastForward.speed(real, this.endgame());
    this.time += dt;
    if (this.state === 'play') this.update(dt);
    this.draw(dt);
    this.raf = requestAnimationFrame(this.frame);
  }

  update(dt) {
    this.checkCircling();
    this.unstick();
    const speed = this.lap / this.lapTime; // the endgame fast-forward is applied to dt in loop()
    const last = 4 * this.N;
    let ahead = Infinity;
    // On a closed loop the last rider is also just ahead of the first.
    if (this.circling && this.riders.length > 1) {
      const tail = this.riders.at(-1);
      ahead = this.lap + tail.s - (tail.spools.length - 1) * this.gap();
    }
    for (const r of [...this.riders]) {
      if (r.wait > 0) { r.wait -= dt; ahead = -Infinity; continue; }
      r.s = Math.min(r.s + speed * dt, Math.max(r.s, ahead - this.rr * 2.4));
      ahead = r.s - (r.spools.length - 1) * this.gap();
      for (const s of r.spools) s.spin += dt * 1.2;
      while (r.k < last && this.fireAt(r.k) <= r.s && r.spools.length) this.fire(r, r.k++);
      if (!r.spools.length) {
        this.riders.splice(this.riders.indexOf(r), 1);
        if (this.state === 'play') this.checkCircling();
        continue;
      }
      if (r.s >= this.lap) {
        if (this.circling) {
          r.s -= this.lap;
          r.k = 0;
          r.looped = true;
          this.riders.splice(this.riders.indexOf(r), 1);
          this.riders.push(r);
          this.melt(r.spools.length);
        } else {
          this.park(r);
        }
      }
      if (this.state !== 'play') return;
    }
  }

  fire(r, k) {
    const { N } = this;
    const side = Math.floor(k / N), j = k % N;
    r.spools.forEach((s, n) => {
      if (s.ammo <= 0) return;
      const i = this.nearest(side, j);
      if (i < 0 || this.cells[i] !== s.color) return;
      const knot = this.knots[i] > 0;
      if (knot) this.knots[i] = 0; // the knot comes out; the stitch stays for the next strand
      else this.cells[i] = EMPTY;
      this.remaining--;
      sound('stitch');
      s.ammo--;
      const at = this.pose(r.s - n * this.gap());
      const tx = this.px + ((i % N) + 0.5) * this.c, ty = this.py + (Math.floor(i / N) + 0.5) * this.c;
      this.fx.push({ k: 'shot', from: at, r, n, s, x: tx, y: ty, i, v: s.color, col: this.pal[s.color], t: 0, life: 0.34,
        hit: false, sag: (this.rng() - 0.5) * 18, knot });
    });
    // An empty spool leaves the rail, but a linked one waits for its partner: they go together.
    const done = r.spools.filter((s) => s.ammo === 0 && !(s.link && r.spools.includes(s.link) && s.link.ammo > 0));
    if (done.length) {
      sound('clear');
      for (const s of done) {
        this.spawnDone(this.pose(r.s - r.spools.indexOf(s) * this.gap()), s, this.onTrack() - 1);
        s.link = null;
      }
      r.spools = r.spools.filter((s) => !done.includes(s));
      vibrate(12);
    }
    if (this.remaining === 0 && this.state === 'play') this.win();
  }

  // A full spool: pop, shockwave and sparkles, a "+N" for what it collected, then it
  // spins up and flies home into the rail meter, leaving a trail of yarn colour behind.
  spawnDone(at, s, slot) {
    const rnd = this.rng;
    const sparks = Array.from({ length: 12 }, (_, n) => ({
      a: (n / 12) * TAU + rnd() * 0.4, v: 70 + rnd() * 120, size: 3 + rnd() * 4, tw: rnd() * TAU,
    }));
    const curls = Array.from({ length: 7 }, () => ({
      a: rnd() * TAU, v: 60 + rnd() * 110, rot: rnd() * TAU, vr: (rnd() - 0.5) * 16,
    }));
    this.fx.push({ k: 'done', x: at.x, y: at.y, a: at.a, col: this.pal[s.color], n: s.max, slot,
      sparks, curls, trail: [], t: 0, life: 1.3 });
  }

  meterPos(n) {
    const gap = 16;
    const x0 = this.cv.W / 2 - ((this.trackMax - 1) * gap) / 2;
    return { x: x0 + clamp(n, 0, this.trackMax - 1) * gap, y: this.slotRects[0].y - 11 };
  }

  win() {
    this.state = 'won';
    sound('win');
    vibrate([20, 40, 20, 40, 60]);
    const cx = this.px + this.P / 2, cy = this.py + this.P / 2;
    for (let n = 0; n < 70; n++) {
      const a = this.rng() * TAU, v = 160 + this.rng() * 340;
      this.fx.push({ k: 'confetti', x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 220,
        col: this.pal[n % this.pal.length], rot: this.rng() * TAU, vr: (this.rng() - 0.5) * 14,
        t: 0, life: 1.6 + this.rng() * 0.6, delay: 0.35 });
    }
    this.winAt = this.time;
    setTimeout(() => this.cb.onWin(), 1900);
  }

  // The rescue: two more parking spots, and the spool that had nowhere to go parks in one.
  canRevive() { return this.state === 'lost' && !!this.stranded && this.slotCount < 9; }

  revive(n = 2) {
    if (!this.canRevive()) return false;
    this.slotCount += n;
    for (let j = 0; j < n; j++) this.slots.push(null);
    this.layout();
    const r = this.stranded;
    this.stranded = null;
    this.state = 'play';
    this.riders.push(r);
    this.park(r);
    return true;
  }

  park(r) {
    const first = this.slots.indexOf(null);
    this.riders.splice(this.riders.indexOf(r), 1);
    if (first < 0 || first + r.spools.length > this.slots.length) {
      this.stranded = r; // kept so a rescue can park it after all
      this.state = 'lost';
      sound('lose');
      this.shakeBoard = 0.5;
      vibrate([60, 40, 60]);
      setTimeout(() => this.cb.onLose(), 800);
      return;
    }
    r.spools.forEach((s, n) => {
      const p = this.pose(r.s - n * this.gap());
      s.fly = { x: p.x, y: p.y, t: 0, dur: 0.3 };
      this.slots[first + n] = s;
    });
  }

  // ---- Rendering ----

  /** Where a spool is drawn: its home position, or on its way there. */
  flyPos(s, x, y, dt) {
    const f = s.fly;
    if (!f) return { x, y, sc: 1, e: 1 };
    f.t += dt;
    const k = clamp(f.t / f.dur, 0, 1);
    if (k >= 1) s.fly = null;
    const e = ease(k);
    const hop = f.flat ? 0 : Math.sin(Math.PI * k) * 26;
    return { x: lerp(f.x, x, e), y: lerp(f.y, y, e) - hop, sc: 1 + Math.sin(Math.PI * k) * (f.flat ? 0.05 : 0.22), e };
  }

  draw(dt) {
    const { ctx, W, H } = this.cv;
    const { px, py, P, rr } = this;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (this.shakeBoard > 0) {
      this.shakeBoard = Math.max(0, this.shakeBoard - dt);
      ctx.translate(Math.sin(this.time * 70) * 14 * this.shakeBoard, 0);
    }

    this.drawRail();
    this.drawBar(dt);

    // knitted picture in a wooden frame
    ctx.fillStyle = '#6b4325';
    roundRect(ctx, px - 7, py - 7, P + 14, P + 14, 9); ctx.fill();
    ctx.fillStyle = woodGradient(ctx, px - 6, px + P + 6);
    roundRect(ctx, px - 5, py - 5, P + 10, P + 10, 7); ctx.fill();
    ctx.drawImage(this.base, px, py, P, P);
    ctx.drawImage(this.shade, px, py, P, P);
    ctx.drawImage(this.knit, px, py, P, P);
    this.drawKnots();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(px, py, P, 3);
    ctx.fillRect(px, py, 3, P);

    // finished: a warm glow washes over the picture
    if (this.state === 'won') {
      const k = clamp((this.time - this.winAt) / 0.9, 0, 1);
      ctx.fillStyle = `rgba(255,240,200,${0.4 * Math.sin(Math.PI * k)})`;
      ctx.fillRect(px, py, P, P);
    }

    this.fx = this.fx.filter((f) => (f.t += dt) < f.life + (f.delay || 0));
    for (const f of this.fx) if (f.k === 'shot') this.drawShot(f);
    for (const f of this.fx) if (f.k === 'pop') this.drawPop(f);
    for (const f of this.fx) if (f.k === 'unknot') this.drawUnknot(f);

    // riders on the rail; ones still hopping up from the tray are drawn over it, later
    const hopping = this.riders.filter((r) => r.spools.some((s) => s.fly));
    for (const r of this.riders) if (!hopping.includes(r)) this.drawRider(r, dt);
    this.drawSlots(dt);
    this.drawSupply(dt);
    for (const r of hopping) this.drawRider(r, dt);
    this.drawMeter(dt);
    for (const f of this.fx) if (f.k === 'done') this.drawDone(f, dt);
    for (const f of this.fx) if (f.k === 'confetti') this.drawConfetti(f, dt);
    ctx.restore();
  }

  drawRider(r, dt) {
    const { ctx } = this.cv;
    const poses = r.spools.map((_, n) => this.riderPose(r, n));
    const pts = r.spools.map((s, n) => this.flyPos(s, poses[n].x, poses[n].y, dt));
    if (pts.length === 2) strand(ctx, pts[0], pts[1], CREAM, 3, 8);
    r.spools.forEach((s, n) => {
      s.kick = Math.max(0, s.kick - dt * 5);
      s.spin += s.kick * dt * 10;
      drawSpool(ctx, pts[n].x, pts[n].y, this.rr, this.pal[s.color], null, {
        rot: (poses[n].a + Math.PI / 2) * pts[n].e, fill: 1 - s.ammo / s.max, spin: s.spin, scale: pts[n].sc * (1 + s.kick * 0.08),
      });
    });
  }

  /** Where the next finished spool unloads: the end of the yarn already in the bar. */
  barTip() {
    const b = this.bar;
    return { x: b.x + 4 + (b.w - 8) * clamp(this.barShown, 0, 1), y: b.y };
  }

  // Progress: a glass tube that fills with stripes of each finished spool's yarn,
  // ending in a ball of yarn that is the goal.
  drawBar(dt) {
    const { ctx } = this.cv;
    const b = this.bar, r = b.h / 2;
    const target = this.collected / this.total;
    this.barShown += (target - this.barShown) * Math.min(1, dt * 6);
    ctx.save();
    // tube
    ctx.fillStyle = 'rgba(15,5,3,0.45)';
    roundRect(ctx, b.x, b.y - r + 3, b.w, b.h, r); ctx.fill();
    ctx.fillStyle = '#2a1512';
    roundRect(ctx, b.x, b.y - r, b.w, b.h, r); ctx.fill();
    // yarn inside, one stripe per finished spool
    ctx.save();
    roundRect(ctx, b.x + 3, b.y - r + 3, b.w - 6, b.h - 6, r - 3); ctx.clip();
    const inner = b.w - 6, end = b.x + 3 + inner * clamp(this.barShown, 0, 1);
    let x = b.x + 3;
    for (const sg of this.barSegs) {
      const w = (inner * sg.n) / this.total;
      const g = ctx.createLinearGradient(0, b.y - r, 0, b.y + r);
      g.addColorStop(0, rgb(shade(sg.col, 1.3))); g.addColorStop(0.5, rgb(sg.col)); g.addColorStop(1, rgb(shade(sg.col, 0.6)));
      ctx.fillStyle = g;
      ctx.fillRect(x, b.y - r, Math.max(0, Math.min(w, end - x)) + 0.5, b.h);
      x += w;
      if (x >= end) break;
    }
    // wrapped-yarn texture over the fill
    ctx.beginPath(); ctx.rect(b.x, b.y - r, end - b.x, b.h); ctx.clip();
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 1.2;
    for (let sx = b.x - b.h; sx < end; sx += 4) {
      ctx.beginPath(); ctx.moveTo(sx, b.y + r); ctx.lineTo(sx + b.h * 0.6, b.y - r); ctx.stroke();
    }
    ctx.restore();
    // glass shine and wooden rim
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    roundRect(ctx, b.x + 5, b.y - r + 3, b.w - 10, r * 0.55, r * 0.3); ctx.fill();
    ctx.strokeStyle = '#c98d55';
    ctx.lineWidth = 2.5;
    roundRect(ctx, b.x, b.y - r, b.w, b.h, r); ctx.stroke();
    this.fastForward.draw(ctx, b, this.time);
    // the goal: a ball of yarn that glows as the bar fills
    const bx = b.x + b.w + 16, rad = r + 4;
    const glow = clamp(this.barShown, 0, 1);
    if (glow > 0.02) {
      const gg = ctx.createRadialGradient(bx, b.y, rad * 0.5, bx, b.y, rad * 2.2);
      gg.addColorStop(0, `rgba(255,220,150,${0.5 * glow})`); gg.addColorStop(1, 'rgba(255,220,150,0)');
      ctx.fillStyle = gg;
      ctx.beginPath(); ctx.arc(bx, b.y, rad * 2.2, 0, TAU); ctx.fill();
    }
    const bg = ctx.createRadialGradient(bx - rad * 0.35, b.y - rad * 0.4, 1, bx, b.y, rad);
    bg.addColorStop(0, '#ffe7a6'); bg.addColorStop(1, '#d08a2c');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.arc(bx, b.y, rad, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(120,60,10,0.6)';
    ctx.lineWidth = 1.2;
    for (const [a0, a1, k] of [[-2.4, 0.3, 0.75], [-0.6, 2.2, 0.55], [1.2, 3.8, 0.85]]) {
      ctx.beginPath(); ctx.arc(bx, b.y, rad * k, a0, a1); ctx.stroke();
    }
    ctx.restore();
  }

  drawRail() {
    const { ctx } = this.cv;
    const { px, py, P, g, rr } = this;
    const bw = rr * 1.35;
    const path = (o) => roundRect(ctx, px - g - o, py - g - o, P + 2 * (g + o), P + 2 * (g + o), g + o);
    ctx.save();
    path(0); ctx.lineWidth = bw + 6; ctx.strokeStyle = 'rgba(20,8,6,0.45)'; ctx.stroke();
    path(0); ctx.lineWidth = bw; ctx.strokeStyle = '#8f3a33'; ctx.stroke();
    path(-bw * 0.22); ctx.lineWidth = bw * 0.3; ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.stroke();
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255,236,210,0.75)';
    path(bw / 2 - 5); ctx.stroke();
    path(-bw / 2 + 5); ctx.stroke();
    ctx.setLineDash([]);
    // direction chevrons, drifting along the rail
    ctx.strokeStyle = 'rgba(255,220,190,0.22)';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    const step = this.lap / 16, drift = (this.time * 30) % step;
    for (let s = drift; s < this.lap; s += step) {
      const p = this.pose(s);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a);
      ctx.beginPath(); ctx.moveTo(-3, -5); ctx.lineTo(2, 0); ctx.lineTo(-3, 5); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  drawShot(f) {
    const { ctx } = this.cv;
    const k = f.t / f.life;
    // The stitch unravels at once and its yarn is reeled in by the spool, wherever it has moved to.
    if (!f.hit) {
      f.hit = true;
      if (f.knot) {
        this.fx.push({ k: 'unknot', x: f.x, y: f.y, col: f.col, t: 0, life: 0.4 });
      } else this.unstitch(f.i);
      const parts = Array.from({ length: 4 }, () => ({ a: this.rng() * TAU, d: 0.6 + this.rng() * 0.8 }));
      if (!f.knot) this.fx.push({ k: 'pop', x: f.x, y: f.y, col: f.col, v: this.sprites[f.v], parts, t: 0, life: 0.35 });
    }
    if (this.riders.includes(f.r)) f.from = this.riderPose(f.r, f.n);
    const head = ease(clamp(k / 0.5, 0, 1));
    const tail = ease(clamp((k - 0.4) / 0.6, 0, 1));
    if (!f.got && k >= 0.5) { f.got = true; f.s.kick = 1; }
    strand(ctx, f, f.from, f.col, clamp(this.c * 0.55, 2, 4.5), -f.sag, tail, head);
  }

  // A knot: a little bobble of doubled-up yarn sitting on its stitch.
  drawKnots() {
    const { ctx } = this.cv;
    const { N, c, px, py } = this;
    for (let i = 0; i < this.knots.length; i++) {
      if (!this.knots[i] || this.cells[i] === EMPTY) continue;
      const col = this.pal[this.cells[i]];
      const x = px + ((i % N) + 0.5) * c, y = py + (Math.floor(i / N) + 0.5) * c, r = Math.max(2.4, c * 0.42);
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.arc(x + r * 0.15, y + r * 0.3, r, 0, TAU); ctx.fill();
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
      g.addColorStop(0, rgb(shade(col, 1.45))); g.addColorStop(1, rgb(shade(col, 0.7)));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgb(shade(col, 0.45), 0.8);
      ctx.lineWidth = Math.max(0.8, r * 0.22);
      ctx.beginPath();
      ctx.moveTo(x - r * 0.55, y - r * 0.2); ctx.quadraticCurveTo(x, y + r * 0.5, x + r * 0.55, y - r * 0.2);
      ctx.moveTo(x - r * 0.3, y - r * 0.6); ctx.quadraticCurveTo(x + r * 0.1, y, x + r * 0.15, y + r * 0.6);
      ctx.stroke();
    }
  }

  // The knot springs loose: a twist of yarn uncurls and flies off.
  drawUnknot(f) {
    const { ctx } = this.cv;
    const k = f.t / f.life, r = Math.max(3, this.c * 0.5) * (1 + k * 1.6);
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = rgb(shade(f.col, 1.2));
    ctx.lineWidth = Math.max(1.4, this.c * 0.3) * (1 - k * 0.5);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let a = 0; a < TAU * 1.4; a += 0.25) {
      const rr = r * (a / (TAU * 1.4));
      const x = f.x + Math.cos(a + k * 6) * rr, y = f.y + Math.sin(a + k * 6) * rr - k * 10;
      a ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  drawPop(f) {
    const { ctx } = this.cv;
    const k = f.t / f.life;
    const c = this.c;
    const s = c * (1 + k * 1.2);
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.drawImage(f.v, f.x - s / 2, f.y - s * 0.7, s, s * 1.2);
    ctx.strokeStyle = rgb(f.col);
    ctx.lineWidth = Math.max(1.2, c * 0.25);
    ctx.lineCap = 'round';
    for (const p of f.parts) {
      const d = (4 + c * 2.2) * p.d * ease(k);
      const x = f.x + Math.cos(p.a) * d, y = f.y + Math.sin(p.a) * d;
      ctx.beginPath(); ctx.arc(x, y, Math.max(1.5, c * 0.35), p.a, p.a + Math.PI * 1.3); ctx.stroke();
    }
    ctx.restore();
  }

  drawDone(f, dt) {
    const { ctx } = this.cv;
    const { rr } = this;
    const T = f.t, col = f.col, lite = shade(col, 1.5);
    const POP = 0.22, FLY = 0.62;

    // flash + double shockwave
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (T < 0.32) {
      const q = T / 0.32, rad = rr * (1.2 + 3.2 * ease(q));
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, rad);
      g.addColorStop(0, `rgba(255,250,230,${0.9 * (1 - q)})`);
      g.addColorStop(0.4, rgb(lite, 0.6 * (1 - q)));
      g.addColorStop(1, rgb(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(f.x, f.y, rad, 0, TAU); ctx.fill();
    }
    ctx.restore();
    for (const [delay, c, w] of [[0, lite, 7], [0.09, [255, 240, 205], 4]]) {
      const q = (T - delay) / 0.5;
      if (q <= 0 || q >= 1) continue;
      ctx.strokeStyle = rgb(c, 1 - q);
      ctx.lineWidth = w * (1 - q) + 0.5;
      ctx.beginPath(); ctx.arc(f.x, f.y, rr * (0.9 + 4.2 * ease(q)), 0, TAU); ctx.stroke();
    }

    // yarn curls and twinkling star sparkles burst out
    const b = clamp(T / 0.9, 0, 1);
    if (b < 1) {
      ctx.save();
      ctx.lineCap = 'round';
      for (const c of f.curls) {
        const d = c.v * ease(b) * 0.9;
        const x = f.x + Math.cos(c.a) * d, y = f.y + Math.sin(c.a) * d + 60 * b * b;
        ctx.save();
        ctx.globalAlpha = 1 - b;
        ctx.translate(x, y); ctx.rotate(c.rot + c.vr * T);
        ctx.strokeStyle = rgb(col); ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-6, 0); ctx.bezierCurveTo(-2, -6, 2, 6, 6, 0); ctx.stroke();
        ctx.restore();
      }
      ctx.globalCompositeOperation = 'lighter';
      for (const sp of f.sparks) {
        const d = sp.v * ease(b);
        const x = f.x + Math.cos(sp.a) * d, y = f.y + Math.sin(sp.a) * d + 30 * b * b;
        const tw = 0.6 + 0.4 * Math.sin(sp.tw + T * 30);
        star(ctx, x, y, sp.size * (1 - b * 0.7) * tw, T * 3 + sp.tw, `rgba(255,240,190,${(1 - b) * tw})`);
      }
      ctx.restore();
    }

    // "+N": how much yarn this spool collected
    const tq = clamp(T / 1.1, 0, 1);
    if (tq < 1) {
      const pop = T < 0.25 ? backOut(T / 0.25) : 1;
      ctx.save();
      ctx.globalAlpha = tq > 0.7 ? 1 - (tq - 0.7) / 0.3 : 1;
      // rise above the spool, but never off the top of the board
      ctx.translate(clamp(f.x, rr * 1.8, this.cv.W - rr * 1.8), Math.max(rr * 0.75 + 6, f.y - rr * 1.3 - ease(tq) * 34));
      ctx.scale(pop, pop);
      ctx.font = `700 ${Math.round(rr * 1.15)}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = 5; ctx.strokeStyle = rgb(shade(col, 0.35));
      ctx.strokeText(`+${f.n}`, 0, 0);
      ctx.fillStyle = '#fffaf0';
      ctx.fillText(`+${f.n}`, 0, 0);
      ctx.restore();
    }

    // the spool itself: pop and stand up, then spin home to the rail meter
    const home = this.barTip();
    let x = f.x, y = f.y, rot, sc, alpha = 1;
    if (T < POP) {
      const q = T / POP;
      rot = lerp(f.a + Math.PI / 2, 0, ease(q));
      sc = 1 + 0.45 * Math.sin(Math.PI * Math.min(1, q * 1.4));
    } else {
      const u = clamp((T - POP) / FLY, 0, 1);
      const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      const cx = (f.x + home.x) / 2 + (f.x < home.x ? -60 : 60), cy = Math.max(home.y + 24, Math.min(f.y, home.y) - 50);
      x = (1 - e) * (1 - e) * f.x + 2 * (1 - e) * e * cx + e * e * home.x;
      y = (1 - e) * (1 - e) * f.y + 2 * (1 - e) * e * cy + e * e * home.y;
      rot = e * TAU * 1.5;
      sc = lerp(1.1, 0.3, e);
      if (u >= 1) {
        alpha = 0;
        if (!f.landed) {
          f.landed = true;
          this.collected += f.n;
          this.barSegs.push({ col, n: f.n });
          this.barPop = { ...home, col, t: 0 };
          vibrate(10);
        }
      } else {
        f.trail.push({ x, y });
        if (f.trail.length > 16) f.trail.shift();
      }
    }
    if (T >= POP && f.trail.length) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      f.trail.forEach((p, i) => {
        const q = (i + 1) / f.trail.length;
        ctx.fillStyle = rgb(lite, 0.5 * q * (alpha ? 1 : 0.5));
        ctx.beginPath(); ctx.arc(p.x, p.y, 1 + rr * 0.35 * q * sc, 0, TAU); ctx.fill();
      });
      ctx.restore();
      if (!alpha) f.trail.shift();
    }
    if (alpha) drawSpool(ctx, x, y, rr, col, null, { rot, fill: 1, scale: sc, spin: T * 6 });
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
    ctx.strokeStyle = rgb(f.col);
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-7, 0); ctx.bezierCurveTo(-3, -7, 3, 7, 7, 0); ctx.stroke();
    ctx.restore();
  }

  drawSlots(dt) {
    const { ctx } = this.cv;
    const free = this.slots.filter((s) => !s).length;
    const danger = this.state === 'play' && free <= 1 ? 0.5 + 0.5 * Math.sin(this.time * 7) : 0;
    this.slotRects.forEach((r, i) => {
      ctx.fillStyle = 'rgba(20,8,6,0.35)';
      roundRect(ctx, r.x, r.y + 3, r.w, r.h, 14); ctx.fill();
      ctx.fillStyle = '#5b2e29';
      roundRect(ctx, r.x, r.y, r.w, r.h, 14); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      roundRect(ctx, r.x + 4, r.y + 4, r.w - 8, r.h * 0.4, 10); ctx.fill();
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.5;
      const lostHere = this.state === 'lost' && !this.slots[i];
      ctx.strokeStyle = lostHere ? '#ff6b5b' : danger ? `rgba(255,120,100,${0.4 + danger * 0.6})` : 'rgba(255,236,210,0.4)';
      roundRect(ctx, r.x + 4, r.y + 4, r.w - 8, r.h - 8, 10); ctx.stroke();
      ctx.setLineDash([]);
    });
    const positions = this.slots.map((s, i) => s && this.slotPos(i, dt));
    this.slots.forEach((s, i) => {
      if (!s?.link) return;
      const j = this.slots.indexOf(s.link);
      if (j > i) strand(ctx, positions[i], positions[j], CREAM, 3, -10);
    });
    this.slots.forEach((s, i) => {
      if (!s) return;
      const p = positions[i];
      const bob = s.fly ? 0 : Math.sin(this.time * 2.4 + i) * 1.2;
      drawSpoolTop(ctx, p.x + this.shakeX(s, dt), p.y + bob + 2, this.slotRects[i].w * 0.42, this.pal[s.color], s.ammo, {
        fill: 1 - s.ammo / s.max, spin: s.spin, scale: p.sc,
      });
    });
  }

  drawSupply(dt) {
    const { ctx, W } = this.cv;
    const { R } = this;
    const SIZE = [1, 0.78, 0.64];
    this.drawTray();
    // a sunken socket for every place in the tray; the front row's glow says "tap me"
    for (let d = 0; d < 3; d++) {
      for (let c = 0; c < COLS; c++) {
        const p = this.supplyPos(c, d), r = R * SIZE[d];
        const sy = p.y + r * 0.64, rx = r * 0.98, ry = rx * 0.5;
        const g = ctx.createRadialGradient(p.x, sy - ry * 0.4, rx * 0.2, p.x, sy, rx);
        g.addColorStop(0, '#1f0d0b'); g.addColorStop(0.8, '#33140f'); g.addColorStop(1, '#5c2a22');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.ellipse(p.x, sy, rx, ry, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = d === 0 ? `rgba(255,214,140,${0.35 + 0.15 * Math.sin(this.time * 3 + c)})` : 'rgba(255,230,200,0.12)';
        ctx.lineWidth = d === 0 ? 2 : 1;
        ctx.beginPath(); ctx.ellipse(p.x, sy + 0.5, rx, ry, 0, 0.1, Math.PI - 0.1); ctx.stroke();
      }
    }
    for (let d = 2; d >= 0; d--) {
      for (let c = 0; c < COLS; c++) {
        const s = this.cols[c][d];
        if (!s?.link) continue;
        const c2 = this.cols.findIndex((col) => col.includes(s.link));
        const d2 = c2 < 0 ? -1 : this.cols[c2].indexOf(s.link);
        const a = this.supplyPos(c, d);
        if (c2 === c) continue; // one right behind the other: drawn on top, after the spools
        if (d2 >= 0 && d2 < 3) {
          // draw each pair once, from its deeper end so the thread sits behind the nearer spools
          if (d2 > d || (d2 === d && c2 < c)) continue;
          const b = this.supplyPos(c2, d2);
          strand(ctx, a, b, CREAM, d ? 2.5 : 3.5, -8 - Math.abs(c2 - c) * 6);
        } else if (c2 >= 0) {
          // partner is buried deeper in its column: the thread trails off towards it
          const b = { x: lerp(a.x, this.colX[c2], 0.45), y: this.supplyPos(c2, 2).y + this.R * 1.1 };
          strand(ctx, a, b, CREAM, d ? 2.5 : 3.5, -6, 0, 1, 0.75);
        }
      }
      for (let c = 0; c < COLS; c++) {
        const s = this.cols[c][d];
        if (!s) continue;
        const home = this.supplyPos(c, d);
        const p = this.flyPos(s, home.x, home.y, dt);
        const hidden = s.hidden && d > 0;
        const bob = d === 0 && !s.fly ? Math.sin(this.time * 2 + c * 1.3) * 1.5 : 0;
        drawSpoolTop(ctx, p.x + this.shakeX(s, dt), p.y + bob, R * SIZE[d], hidden ? null : this.pal[s.color],
          hidden ? '?' : s.ammo, { scale: p.sc, fill: 0 });
        if (s.frozen || s.thaw > 0) this.drawIce(s, p.x + this.shakeX(s, 0), p.y + bob, R * SIZE[d] * p.sc, dt);
      }
    }
    // a spool tied to the one right behind it: a loop of thread over both, bowing out to the side
    for (let c = 0; c < COLS; c++) {
      const s = this.cols[c][0], t = this.cols[c][1];
      for (const [x, y, d] of [[s, t, 0], [t, this.cols[c][2], 1]]) {
        if (!x?.link || x.link !== y) continue;
        const a = this.supplyPos(c, d), b = this.supplyPos(c, d + 1);
        strand(ctx, { x: a.x + this.R * 0.55, y: a.y + this.R * 0.2 }, { x: b.x + this.R * 0.45, y: b.y }, CREAM, 3, -this.R * 0.9);
      }
    }
  }

  // A block of ice around a frozen spool, with how many more launches it needs to melt.
  drawIce(s, x, y, r, dt) {
    const { ctx } = this.cv;
    s.chip = Math.max(0, (s.chip || 0) - dt * 4);
    let a = 1, sc = 1 + s.chip * 0.06;
    if (!s.frozen) {
      s.thaw = Math.max(0, s.thaw - dt * 2.5);
      a = s.thaw; sc = 1 + (1 - s.thaw) * 0.35;
      // shards flying off as it melts
      ctx.save();
      ctx.globalAlpha = s.thaw;
      ctx.fillStyle = 'rgba(220,240,255,0.9)';
      for (let n = 0; n < 6; n++) {
        const ang = (n / 6) * TAU + 0.4, d = r * (0.8 + (1 - s.thaw) * 1.4);
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(ang) * d, y + Math.sin(ang) * d);
        ctx.lineTo(x + Math.cos(ang + 0.15) * (d + 6), y + Math.sin(ang + 0.15) * (d + 6));
        ctx.lineTo(x + Math.cos(ang - 0.1) * (d + 4), y + Math.sin(ang - 0.1) * (d + 4));
        ctx.fill();
      }
      ctx.restore();
      if (a <= 0) return;
    }
    const w = r * 1.85 * sc, h = r * 2.1 * sc;
    ctx.save();
    ctx.globalAlpha = a;
    const g = ctx.createLinearGradient(x - w / 2, y - h / 2, x + w / 2, y + h / 2);
    g.addColorStop(0, 'rgba(225,245,255,0.78)'); g.addColorStop(0.5, 'rgba(170,215,245,0.55)'); g.addColorStop(1, 'rgba(120,180,230,0.7)');
    ctx.fillStyle = g;
    roundRect(ctx, x - w / 2, y - h / 2, w, h, r * 0.35); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, x - w / 2, y - h / 2, w, h, r * 0.35); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.32, y - h * 0.36); ctx.lineTo(x - w * 0.12, y - h * 0.36);
    ctx.moveTo(x - w * 0.36, y - h * 0.26); ctx.lineTo(x - w * 0.3, y + h * 0.1);
    ctx.stroke();
    if (s.frozen) {
      ctx.font = `700 ${Math.round(r * 0.8)}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = 4; ctx.strokeStyle = '#2d5d86';
      ctx.strokeText(`❄${s.frozen}`, x, y + h * 0.08);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`❄${s.frozen}`, x, y + h * 0.08);
    }
    ctx.restore();
  }

  // The spool supply lives in a wooden sewing box lined with felt.
  drawTray() {
    const { ctx } = this.cv;
    const { R, colW } = this;
    const x0 = this.colX[0] - colW / 2 - 4, x1 = this.colX[COLS - 1] + colW / 2 + 4;
    const y0 = this.supY - R * 1.75, y1 = this.supplyPos(0, 2).y + R * 0.64 * 1.35 + 10;
    const w = x1 - x0, h = y1 - y0;
    ctx.save();
    ctx.fillStyle = 'rgba(15,5,3,0.45)';
    roundRect(ctx, x0 + 2, y0 + 6, w, h, 20); ctx.fill();
    // wooden box with a lit top edge
    const wood = ctx.createLinearGradient(0, y0, 0, y1);
    wood.addColorStop(0, '#c98d55'); wood.addColorStop(0.08, '#9c6436'); wood.addColorStop(1, '#6e4122');
    ctx.fillStyle = wood;
    roundRect(ctx, x0, y0, w, h, 20); ctx.fill();
    // wood grain
    ctx.strokeStyle = 'rgba(60,30,12,0.25)';
    ctx.lineWidth = 1;
    for (let gy = y0 + 5; gy < y1; gy += 7) {
      ctx.beginPath(); ctx.moveTo(x0 + 8, gy); ctx.bezierCurveTo(x0 + w * 0.3, gy + 2, x0 + w * 0.6, gy - 2, x1 - 8, gy + 1); ctx.stroke();
    }
    // felt lining, sunk into the box
    const m = 8;
    const felt = ctx.createLinearGradient(0, y0 + m, 0, y1 - m);
    felt.addColorStop(0, '#3a2a40'); felt.addColorStop(1, '#2c2033');
    ctx.fillStyle = felt;
    roundRect(ctx, x0 + m, y0 + m, w - 2 * m, h - 2 * m, 14); ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; // inner shadow along the top
    ctx.fillRect(x0, y0 + m, w, 7);
    ctx.restore();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = 'rgba(255,240,215,0.45)';
    ctx.lineWidth = 1.5;
    roundRect(ctx, x0 + m + 5, y0 + m + 5, w - 2 * m - 10, h - 2 * m - 10, 10); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Rail capacity: one little yarn ball per spool allowed on the rail.
  drawMeter(dt) {
    const { ctx } = this.cv;
    const mp = this.barPop;
    if (mp && (mp.t += dt) < 0.45) {
      const q = mp.t / 0.45;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgb(shade(mp.col, 1.5), 1 - q);
      ctx.lineWidth = 3 * (1 - q) + 0.5;
      ctx.beginPath(); ctx.arc(mp.x, mp.y, 6 + 18 * ease(q), 0, TAU); ctx.stroke();
      for (let n = 0; n < 5; n++) {
        const a = (n / 5) * TAU - Math.PI / 2, d = 8 + 16 * ease(q);
        star(ctx, mp.x + Math.cos(a) * d, mp.y + Math.sin(a) * d, 4 * (1 - q), q * 4, `rgba(255,240,190,${1 - q})`);
      }
      ctx.restore();
    }
    const used = this.onTrack();
    this.capFlash = Math.max(0, this.capFlash - dt);
    const r = 5.5, gap = 16;
    const x0 = this.cv.W / 2 - ((this.trackMax - 1) * gap) / 2;
    const y = this.meterPos(0).y;
    for (let n = 0; n < this.trackMax; n++) {
      const x = x0 + n * gap + (this.capFlash ? Math.sin(this.time * 60) * 2 : 0);
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
      ctx.fillStyle = n < used ? (this.capFlash ? '#ff6b5b' : '#e8b04a') : 'rgba(255,236,210,0.16)';
      ctx.fill();
      if (n < used) {
        ctx.strokeStyle = 'rgba(120,70,20,0.7)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(x - 1.5, y, r * 0.65, -1, 1); ctx.stroke();
        ctx.beginPath(); ctx.arc(x + 1.5, y, r * 0.65, 2.1, 4.2); ctx.stroke();
      }
    }
  }

  supplyPos(c, d) {
    return { x: this.colX[c], y: this.supY + (d < 3 ? [0, this.R * 2.25, this.R * 4.0][d] : this.R * 5.4) };
  }
  slotCenter(i) {
    const r = this.slotRects[i];
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  }
  slotPos(i, dt = 0) {
    const c = this.slotCenter(i);
    return this.flyPos(this.slots[i], c.x, c.y, dt);
  }
  shakeX(s, dt) {
    if (!s.shake) return 0;
    s.shake = Math.max(0, s.shake - dt);
    return Math.sin(s.shake * 60) * 5;
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.cv.canvas.removeEventListener('pointerdown', this.onDown);
    this.cv.destroy();
  }
}

/** The whole picture knitted, on a canvas `px` device pixels square (used by the reveal). */
export function knitCanvas(grid, px) {
  const { size: N, palette, cells } = grid;
  const u = px / N;
  const sprites = palette.map((col) => stitchSprite(col, u));
  const sides = palette.map((col) => stitchSprite(col, u, true));
  const cv = canvasOf(px, px);
  const k = cv.getContext('2d');
  k.fillStyle = '#3a2420';
  k.fillRect(0, 0, px, px);
  for (let i = 0; i < N * N; i++) {
    if (cells[i] === EMPTY) continue;
    drawStitch(k, sprites[cells[i]], sides[cells[i]], i % N, Math.floor(i / N), u);
  }
  return cv;
}
