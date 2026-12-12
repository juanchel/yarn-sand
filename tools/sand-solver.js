// Dev tool: build each Sand Buckets level the way the game does and report what the solver found.
// Run from the browser console on the game page:
//   const { checkSandLevels } = await import('/tools/sand-solver.js'); await checkSandLevels()

import { LEVELS } from '../js/levels.js';
import { loadSource, imageToGrid } from '../js/convert.js';
import { genBuckets, setSpread } from '../js/sand.js';
import { EMPTY, mulberry32 } from '../js/util.js';

export async function checkSandLevels() {
  const out = [];
  for (const [i, L] of LEVELS.entries()) {
    if (L.game !== 'sand') continue;
    const d = L.difficulty || {};
    const grid = imageToGrid(await loadSource(L.photo), L.size ?? 64, L.colors ?? 5);
    const counts = new Array(grid.palette.length).fill(0);
    for (const v of grid.cells) if (v !== EMPTY) counts[v]++;
    setSpread(d.spread ?? 1);
    const t0 = performance.now();
    let result;
    try {
      const b = genBuckets(grid.cells, grid.size, counts, d.gridW ?? 5, d.gridH ?? 6, d.empty ?? 3,
        mulberry32(L.seed ?? (i + 1) * 7919));
      result = { buckets: b.length, solutionMoves: b.solution };
    } catch (e) {
      result = { error: String(e) };
    }
    out.push({ level: i + 1, title: L.title, ...result, ms: Math.round(performance.now() - t0) });
  }
  return out;
}
