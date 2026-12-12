// Placeholder "photos" drawn in code, until the real images are ready.
// Each returns a 512x512 canvas that goes through the same converter as a real photo.

const S = 512;

function ellipse(ctx, x, y, rx, ry, color, rot = 0) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fill();
}
function poly(ctx, pts, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
}
function rect(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}
function grad(ctx, top, bottom, y0 = 0, y1 = S) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, y0, S, y1 - y0);
}

const scenes = {
  dog(ctx) {
    grad(ctx, '#7fbdf7', '#bfe0ff');
    grad(ctx, '#62b04f', '#4e9a3e', 400, S);
    ellipse(ctx, 150, 250, 55, 115, '#6e4320', -0.25);
    ellipse(ctx, 362, 250, 55, 115, '#6e4320', 0.25);
    ellipse(ctx, 256, 270, 140, 135, '#b9803f');
    ellipse(ctx, 256, 345, 85, 62, '#f4e7d2');
    ellipse(ctx, 256, 392, 24, 30, '#e8677a');
    ellipse(ctx, 256, 312, 30, 22, '#2a1d17');
    ellipse(ctx, 205, 245, 17, 19, '#2a1d17');
    ellipse(ctx, 307, 245, 17, 19, '#2a1d17');
  },
  tree(ctx) {
    grad(ctx, '#12304a', '#245572');
    ellipse(ctx, 256, 520, 360, 110, '#eef4f8');
    rect(ctx, 228, 395, 56, 70, '#7a4a22');
    poly(ctx, [[256, 90], [120, 240], [392, 240]], '#2f8a43');
    poly(ctx, [[256, 160], [95, 330], [417, 330]], '#2f8a43');
    poly(ctx, [[256, 235], [75, 420], [437, 420]], '#2f8a43');
    const star = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 24 : 54, a = -Math.PI / 2 + (i * Math.PI) / 5;
      star.push([256 + r * Math.cos(a), 92 + r * Math.sin(a)]);
    }
    poly(ctx, star, '#ffd23f');
    [[215, 220], [300, 290], [180, 360], [330, 385], [250, 330]].forEach(([x, y]) => ellipse(ctx, x, y, 18, 18, '#e23c3c'));
    [[290, 205], [200, 300], [270, 395]].forEach(([x, y]) => ellipse(ctx, x, y, 15, 15, '#ffd23f'));
  },
  house(ctx) {
    grad(ctx, '#ff8f52', '#ffd27a', 0, 400);
    ellipse(ctx, 400, 120, 58, 58, '#fff1a8');
    grad(ctx, '#4f8a3a', '#3f7330', 400, S);
    rect(ctx, 125, 250, 262, 170, '#f2e2c4');
    poly(ctx, [[100, 262], [256, 130], [412, 262]], '#b8332a');
    rect(ctx, 228, 325, 56, 95, '#6b3e1f');
    rect(ctx, 150, 285, 52, 48, '#ffd84d');
    rect(ctx, 310, 285, 52, 48, '#ffd84d');
  },
  cat(ctx) {
    grad(ctx, '#f7b0c4', '#f9cfdb');
    poly(ctx, [[120, 120], [150, 260], [240, 190]], '#8a8f99');
    poly(ctx, [[392, 120], [362, 260], [272, 190]], '#8a8f99');
    poly(ctx, [[135, 155], [158, 240], [215, 197]], '#f08aa4');
    poly(ctx, [[377, 155], [354, 240], [297, 197]], '#f08aa4');
    ellipse(ctx, 256, 300, 160, 140, '#8a8f99');
    ellipse(ctx, 256, 360, 80, 55, '#eef0f2');
    ellipse(ctx, 196, 280, 30, 26, '#86d37c');
    ellipse(ctx, 316, 280, 30, 26, '#86d37c');
    ellipse(ctx, 196, 280, 9, 22, '#1e1e1e');
    ellipse(ctx, 316, 280, 9, 22, '#1e1e1e');
    poly(ctx, [[238, 330], [274, 330], [256, 350]], '#f08aa4');
  },
  snowman(ctx) {
    grad(ctx, '#0f2340', '#2b4c7c');
    ellipse(ctx, 420, 85, 36, 36, '#ffe9a3');
    ellipse(ctx, 256, 540, 380, 120, '#f4f8fb');
    ellipse(ctx, 256, 395, 118, 108, '#f4f8fb');
    ellipse(ctx, 256, 255, 88, 80, '#f4f8fb');
    ellipse(ctx, 256, 145, 62, 58, '#f4f8fb');
    rect(ctx, 200, 196, 112, 26, '#d63a3a');
    rect(ctx, 280, 200, 26, 70, '#d63a3a');
    rect(ctx, 206, 38, 100, 66, '#1d1d24');
    rect(ctx, 180, 98, 152, 16, '#1d1d24');
    poly(ctx, [[256, 140], [256, 160], [318, 152]], '#f28a2e');
    ellipse(ctx, 234, 132, 8, 8, '#1d1d24');
    ellipse(ctx, 278, 132, 8, 8, '#1d1d24');
    [255, 300, 345].forEach((y) => ellipse(ctx, 256, y, 9, 9, '#1d1d24'));
  },
};

export function drawDummy(name) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  (scenes[name] || scenes.dog)(ctx);
  return cv;
}
