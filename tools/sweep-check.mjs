// Node checks for Color Sweep rules and deals, on blobby synthetic pictures.
import * as S from '../js/sweep-core.js';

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
for (const [N, P] of [[12, 4], [16, 5], [20, 5]]) {
  for (let seed = 1; seed <= 4; seed++) {
    const g = blobs(N, P, seed), t = Date.now();
    const deal = S.makeDeal(g, { seed });
    ok(S.replay(g, deal, deal.witness), `witness replays N=${N} seed=${seed}`);
    ok(deal.stock.reduce((a, b) => a + b) === deal.witness.length, 'stock matches witness');
    // one roller short anywhere should break the witness
    const short = { stock: deal.stock.map((n, i) => (i === deal.witness[0] >> 2 ? n - 1 : n)) };
    ok(!S.replay(g, short, deal.witness), 'witness needs every roller');
    const s = S.create(g, deal);
    const sol = S.solve(s, 3000);
    console.log(`N=${N} P=${P} seed=${seed}: ${deal.stats.sweeps} sweeps, stock ${deal.stock.join('/')}, greedy ${deal.stats.greedyWins ? 'wins' : 'loses'}, solver ${sol.route ? 'found ' + sol.route.length : sol.gaveUp ? 'gave up' : 'proved none'} (${sol.nodes} nodes), ${Date.now() - t} ms`);
  }
}
// a loss: take away the last colour's rollers
const g = blobs(12, 4, 9), deal = S.makeDeal(g, { seed: 9 });
const s = S.create(g, { stock: deal.stock.map((n, c) => (c === 3 ? 0 : n)) });
ok(S.status(s) === 'lost', 'no rollers for a colour is a loss');
ok(/No c3 rollers left/.test(S.explain(s, ['c0', 'c1', 'c2', 'c3'])), 'explains the loss');
console.log(`all checks passed (${Date.now() - t0} ms)`);
