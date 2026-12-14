// Small shared helpers: seeded random, colours, canvas setup, drawing.

export const EMPTY = 255;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const rgb = ([r, g, b], a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
export const shade = ([r, g, b], f) => [Math.min(255, r * f), Math.min(255, g * f), Math.min(255, b * f)];
export const luminance = ([r, g, b]) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
export const textOn = (col) => (luminance(col) > 0.62 ? '#2b221e' : '#ffffff');
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export class FastForward {
  progress = 0;

  speed(seconds, active) {
    this.progress = clamp(this.progress + (active ? seconds : -seconds) / 2.5, 0, 1);
    const t = this.progress;
    return 1 + 1.4 * t * t * (3 - 2 * t);
  }

  draw(ctx, bar, time) {
    if (!this.progress) return;
    ctx.save();
    ctx.globalAlpha = this.progress;
    ctx.translate(bar.x - 22, bar.y);
    ctx.fillStyle = '#ffd36e';
    const pulse = 1 + 0.12 * Math.sin(time * 10);
    ctx.scale(pulse, pulse);
    for (const x of [-7, 1]) {
      ctx.beginPath();
      ctx.moveTo(x, -6);
      ctx.lineTo(x + 8, 0);
      ctx.lineTo(x, 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export const preferences = { snow: !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches, vibration: true, sound: true, music: true };
try { Object.assign(preferences, JSON.parse(localStorage.getItem('cottage.settings'))); } catch {}

export function vibrate(ms) {
  if (!preferences.vibration) return;
  try { navigator.vibrate?.(ms); } catch { /* not supported */ }
}

// A canvas that fills its parent and keeps itself sized for the device pixel ratio.
export class Canvas {
  constructor(parent, onResize) {
    this.parent = parent;
    this.onResize = onResize;
    this.canvas = document.createElement('canvas');
    parent.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.ro = new ResizeObserver(() => this.resize());
    this.resize();
    this.ro.observe(parent);
  }
  resize() {
    const r = this.parent.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.W = Math.max(1, r.width);
    this.H = Math.max(1, r.height);
    this.canvas.width = Math.round(this.W * this.dpr);
    this.canvas.height = Math.round(this.H * this.dpr);
    this.canvas.style.width = this.W + 'px';
    this.canvas.style.height = this.H + 'px';
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // The owner sets .cv after construction, so only notify on later resizes.
    if (this.ready) this.onResize?.();
    this.ready = true;
  }
  pos(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  destroy() {
    this.ro.disconnect();
    this.canvas.remove();
  }
}

// Draw an image centre-cropped to a square into the given box.
export function drawCover(ctx, src, x, y, w, h) {
  const sw = src.naturalWidth || src.width;
  const sh = src.naturalHeight || src.height;
  const s = Math.min(sw, sh);
  ctx.drawImage(src, (sw - s) / 2, (sh - s) / 2, s, s, x, y, w, h);
}

// Gentle falling snow behind a screen.
export class Snow {
  constructor(parent, count = 70) {
    this.cv = document.createElement('canvas');
    this.cv.className = 'snow';
    parent.prepend(this.cv);
    this.ctx = this.cv.getContext('2d');
    this.parent = parent;
    this.flakes = [];
    const rnd = Math.random;
    for (let i = 0; i < count; i++) {
      this.flakes.push({ x: rnd(), y: rnd(), r: 1 + rnd() * 2.5, s: 0.02 + rnd() * 0.05, w: rnd() * 6.28 });
    }
    this.last = performance.now();
    this.loop = (t) => {
      const dt = Math.min(0.05, (t - this.last) / 1000);
      this.last = t;
      this.draw(dt);
      this.raf = requestAnimationFrame(this.loop);
    };
    this.raf = requestAnimationFrame(this.loop);
  }
  draw(dt) {
    const r = this.parent.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.cv.width !== Math.round(r.width * dpr) || this.cv.height !== Math.round(r.height * dpr)) {
      this.cv.width = Math.round(r.width * dpr);
      this.cv.height = Math.round(r.height * dpr);
    }
    const { ctx } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, r.width, r.height);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const f of this.flakes) {
      f.y += f.s * dt * 3;
      f.w += dt;
      if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
      const x = (f.x + Math.sin(f.w) * 0.01) * r.width;
      ctx.beginPath();
      ctx.arc(x, f.y * r.height, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  destroy() {
    cancelAnimationFrame(this.raf);
    this.cv.remove();
  }
}
