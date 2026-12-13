// Turns a photo (or a dummy drawing) into a small pixel grid with a limited palette.

import { EMPTY, mulberry32 } from './util.js';
import { drawDummy } from './dummy.js';

export async function loadSource(photo) {
  if (photo.startsWith('dummy:')) return drawDummy(photo.slice(6));
  const img = new Image();
  img.src = photo;
  await img.decode();
  return img;
}

// Shrink in halving steps so large photos keep their detail.
function downscale(src, size) {
  const sw = src.naturalWidth || src.width;
  const sh = src.naturalHeight || src.height;
  const s = Math.min(sw, sh);
  let cur = document.createElement('canvas');
  let dim = s;
  while (dim / 2 > size) dim = Math.ceil(dim / 2);
  cur.width = cur.height = dim;
  let ctx = cur.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, (sw - s) / 2, (sh - s) / 2, s, s, 0, 0, dim, dim);
  while (dim > size) {
    const nd = Math.max(size, Math.ceil(dim / 2));
    const next = document.createElement('canvas');
    next.width = next.height = nd;
    const nctx = next.getContext('2d', { willReadFrequently: true });
    nctx.imageSmoothingQuality = 'high';
    nctx.drawImage(cur, 0, 0, dim, dim, 0, 0, nd, nd);
    cur = next;
    ctx = nctx;
    dim = nd;
  }
  return cur.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, size, size).data;
}

/**
 * Returns { size, palette: [[r,g,b], ...], cells: Uint8Array (palette index per pixel), counts }.
 * Palette is sorted by how many pixels use each colour.
 */
export function imageToGrid(src, size = 64, k = 5, seed = 7) {
  const data = downscale(src, size);
  const n = size * size;
  const px = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    px[i * 3] = data[i * 4];
    px[i * 3 + 1] = data[i * 4 + 1];
    px[i * 3 + 2] = data[i * 4 + 2];
  }
  const rng = mulberry32(seed);
  const d2 = (i, c) => {
    const dr = px[i * 3] - c[0], dg = px[i * 3 + 1] - c[1], db = px[i * 3 + 2] - c[2];
    return dr * dr + dg * dg + db * db;
  };

  // k-means++ start
  const centres = [];
  const first = Math.floor(rng() * n);
  centres.push([px[first * 3], px[first * 3 + 1], px[first * 3 + 2]]);
  const dist = new Float32Array(n).fill(Infinity);
  while (centres.length < k) {
    let sum = 0;
    const c = centres[centres.length - 1];
    for (let i = 0; i < n; i++) { dist[i] = Math.min(dist[i], d2(i, c)); sum += dist[i]; }
    if (sum === 0) break;
    let r = rng() * sum, pick = 0;
    for (let i = 0; i < n; i++) { r -= dist[i]; if (r <= 0) { pick = i; break; } }
    centres.push([px[pick * 3], px[pick * 3 + 1], px[pick * 3 + 2]]);
  }

  const assign = new Uint8Array(n);
  for (let iter = 0; iter < 14; iter++) {
    const sums = centres.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < centres.length; c++) {
        const d = d2(i, centres[c]);
        if (d < bd) { bd = d; best = c; }
      }
      assign[i] = best;
      const s = sums[best];
      s[0] += px[i * 3]; s[1] += px[i * 3 + 1]; s[2] += px[i * 3 + 2]; s[3]++;
    }
    centres.forEach((c, j) => {
      const s = sums[j];
      if (s[3]) { c[0] = s[0] / s[3]; c[1] = s[1] / s[3]; c[2] = s[2] / s[3]; }
    });
  }

  // Merge colours that are too similar to tell apart in the game.
  const MERGE = 45 * 45;
  const map = centres.map((_, i) => i);
  for (let a = 0; a < centres.length; a++) {
    for (let b = a + 1; b < centres.length; b++) {
      if (map[b] !== b) continue;
      const [r1, g1, b1] = centres[a], [r2, g2, b2] = centres[b];
      if ((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2 < MERGE) map[b] = map[a];
    }
  }
  for (let i = 0; i < n; i++) assign[i] = map[assign[i]];

  // Clean up stray single pixels.
  const out = assign.slice();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const tally = new Map();
      let same = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          const v = assign[ny * size + nx];
          if (v === assign[i]) same++;
          tally.set(v, (tally.get(v) || 0) + 1);
        }
      }
      if (same <= 1) {
        let best = assign[i], bc = -1;
        for (const [v, c] of tally) if (c > bc) { bc = c; best = v; }
        out[i] = best;
      }
    }
  }

  return compactGrid(size, out, centres);
}

// Read authored pixel art at native resolution. A single cell can be an eye
// or part of a thin line, so skip photo quantization and noise removal.
export function pixelArtGrid(src) {
  const size = src.naturalWidth;
  if (size !== src.naturalHeight) throw new Error('Puzzle art must be square');
  const data = downscale(src, size);
  const cells = new Uint8Array(size * size);
  const palette = [];
  const indices = new Map();
  for (let i = 0; i < cells.length; i++) {
    const offset = i * 4;
    const key = (data[offset] << 16) | (data[offset + 1] << 8) | data[offset + 2];
    if (!indices.has(key)) {
      if (palette.length >= 8) throw new Error('Puzzle art exceeds eight colors');
      indices.set(key, palette.length);
      palette.push([data[offset], data[offset + 1], data[offset + 2]]);
    }
    cells[i] = indices.get(key);
  }
  return compactGrid(size, cells, palette);
}

// Compact the palette, most-used colour first.
function compactGrid(size, out, centres) {
  const n = size * size;
  const counts = new Map();
  for (let i = 0; i < n; i++) counts.set(out[i], (counts.get(out[i]) || 0) + 1);
  const order = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  const remap = new Map(order.map((c, j) => [c, j]));
  const cells = new Uint8Array(n);
  for (let i = 0; i < n; i++) cells[i] = remap.get(out[i]);
  const palette = order.map((c) => centres[c].map(Math.round));
  return { size, palette, cells, counts: order.map((c) => counts.get(c)) };
}

// An N x N canvas of the grid, for drawing scaled up with smoothing off.
export function gridCanvas(grid) {
  const { size, palette, cells } = grid;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === EMPTY) continue;
    const [r, g, b] = palette[cells[i]];
    img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}
