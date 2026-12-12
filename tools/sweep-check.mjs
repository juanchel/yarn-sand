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
// stones and ice: deals still replay, stones stay, ice needs a second sweep
for (let seed = 1; seed <= 6; seed++) {
  let g, deal;
  for (let t = 0; ; t++) {
    g = S.addObstacles(blobs(16, 5, seed), { stones: 6, ice: 8, seed: seed + t * 101 });
    try { deal = S.makeDeal(g, { seed }); break; } catch { ok(t < 20, 'obstacle reroll'); }
  }
  ok(S.replay(g, deal, deal.witness), 'obstacle witness replays');
  const s = S.create(g, deal);
  for (const m of deal.witness) S.apply(s, m >> 2, m & 3);
  ok(s.a.filter((v) => v === S.STONE).length === g.cells.filter((v) => v === S.STONE).length, 'stones never cleared');
  ok(s.ice.every((v) => !v) || S.remaining(s) === 0, 'ice gone at the end');
  console.log(`obstacles seed=${seed}: ${deal.stats.sweeps} sweeps, greedy ${deal.stats.greedyWins ? 'wins' : 'loses'}`);
}
const one = S.create({ size: 3, palette: [[0, 0, 0]], cells: new Uint8Array([0, 0, 0, 0, 0, 0, 0, 0, 0]), ice: new Uint8Array([0, 1, 0, 0, 0, 0, 0, 0, 0]) }, { stock: [5] });
const first = S.apply(one, 0, 0);
ok(first.crack.length === 1 && one.a[1] === 0 && !one.ice[1], 'first sweep cracks the ice and leaves the pixel');
S.apply(one, 0, 0);
ok(one.a[1] === S.EMPTY, 'second sweep clears it');
// a loss: take away the last colour's rollers
const g = blobs(12, 4, 9), deal = S.makeDeal(g, { seed: 9 });
const s = S.create(g, { stock: deal.stock.map((n, c) => (c === 3 ? 0 : n)) });
ok(S.status(s) === 'lost', 'no rollers for a colour is a loss');
ok(/No c3 rollers left/.test(S.explain(s, ['c0', 'c1', 'c2', 'c3'])), 'explains the loss');
console.log(`all checks passed (${Date.now() - t0} ms)`);
