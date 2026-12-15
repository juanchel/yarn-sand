import { STONE } from './sweep-core.js';
import { ROCK, WET } from './sand-core.js';

// Keep the original cells for the completed picture and paint only the play board.
export function placeObstacles(grid, level) {
  const { size } = grid;
  const cells = grid.cells.slice();
  const ice = new Uint8Array(cells.length);
  for (const kind of ['stones', 'ice', 'rocks', 'wet']) {
    for (const [x, y, length = 1] of level[kind] ?? []) {
      if (x < 0 || x + length > size || y < 0 || y >= size || length < 1) {
        throw new Error(`Invalid ${kind} placement in ${level.title}`);
      }
      for (let i = y * size + x; i < y * size + x + length; i++) {
        if (cells[i] !== grid.cells[i] || ice[i]) throw new Error(`Overlapping obstacles in ${level.title}`);
        if (kind === 'ice') ice[i] = 1;
        if (kind === 'stones') cells[i] = STONE;
        if (kind === 'rocks') cells[i] = ROCK;
        if (kind === 'wet') cells[i] |= WET;
      }
    }
  }
  const ledges = (level.rocks ?? []).filter(run => run[3] != null)
    .map(([x, y, length, color]) => ({ x, y, length, color }));
  return { ...grid, cells, ice, ledges };
}

// Draw once at the board's backing resolution. The broad facets also read
// on Sand, where a ledge can be only eight screen pixels wide.
export function obstacleSprite(size, kind) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.scale(size / 20, size / 20);
  function facet(fill, ...points) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.closePath();
    ctx.fill();
  }
  if (kind === 'ice') {
    ctx.fillStyle = '#5bdcff35';
    ctx.fillRect(0, 0, 20, 20);
    facet('#dcffffbd', 0,20, 0,0, 20,0, 16,4, 4,4, 4,16);
    facet('#2177beab', 0,20, 4,16, 16,16, 16,4, 20,0, 20,20);
    facet('#ffffffa8', 3,12, 11,3, 15,3, 3,16);
    facet('#fff', 14,8, 15,11, 18,12, 15,13, 14,16, 13,13, 10,12, 13,11);
    ctx.strokeStyle = '#aff7ff';
    ctx.strokeRect(.5, .5, 19, 19);
  } else {
    ctx.fillStyle = '#201b2b';
    ctx.fillRect(0, 0, 20, 20);
    facet('#484860', 1,5, 5,1, 15,1, 19,5, 19,15, 15,19, 5,19, 1,15);
    facet('#c5c5db', 1,5, 5,1, 15,1, 19,5, 14,6, 6,6, 1,15);
    facet('#71748f', 6,5, 15,5, 16,14, 5,15);
    facet('#9299b3', 1,5, 6,5, 5,15, 1,15);
    facet('#363448', 1,15, 16,14, 19,15, 15,19, 5,19);
    facet('#fff2c4', 4,3, 6,1, 12,1, 9,3);
    facet('#4c4b65', 7,10, 10,7, 13,10, 10,13);
  }
  return canvas;
}
