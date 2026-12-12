// Node checks for Color Packing rules and deals, on blobby synthetic pictures.
import * as K from '../js/packing-core.js';

function blobs(N, P, seed) {
  let r = seed;
  const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const pts = Array.from({ length: P * 3 }, (_, i) => [rnd() * N, rnd() * N, i % P]);
  const cells = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let b = 0, bd = Infinity;
    for (const [px, py, c] of pts) { const d = (px - x) ** 2 + (py - y) ** 2; if (d < bd) { bd = d; b = c; } }
    cells[y * N + x] = b;
  }
  return { size: N, palette: Array.from({ length: P }, () => [0, 0, 0]), cells };
}
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } };
const t0 = Date.now();
for (const [N, P] of [[10, 4], [12, 5], [14, 5]]) {
  for (let seed = 1; seed <= 3; seed++) {
    const g = blobs(N, P, seed), t = Date.now();
    const deal = K.makeDeal(g, { seed });
    ok(K.replay(g, deal, deal.witness), 'witness replays');
    const sum = deal.boxes.reduce((a, b) => a + b[1], 0);
    ok(sum === N * N, 'boxes ask for exactly every pixel');
    const sol = K.solve(K.create(g, deal), 4000);
    console.log(`N=${N} P=${P} seed=${seed}: ${deal.stats.picks} picks, ${deal.boxes.length} boxes (${deal.stats.merges} merges, ${deal.stats.swaps} swaps), greedy ${deal.stats.greedyWins ? 'wins' : 'loses'}, solver ${sol.route ? 'found ' + sol.route.length : sol.gaveUp ? 'gave up' : 'none'}, ${Date.now() - t} ms`);
  }
}
// a loss: a 0-pixel tray and a pick nobody wants
const g = blobs(10, 4, 5), deal = K.makeDeal(g, { seed: 5 });
const s = K.create(g, { ...deal, tray: 0 });
const want = new Set(s.q.slice(0, 2).map((b) => b[0]));
const bad = K.groups(s).find((x) => x.open && !want.has(x.c));
if (bad) { K.take(s, bad); ok(K.status(s) === 'lost', 'overfull tray loses'); }
console.log(`all checks passed (${Date.now() - t0} ms)`);
