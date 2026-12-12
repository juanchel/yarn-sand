// Dev tool: build each Sand Buckets level's sets the way the game does, play the solver's
// solution for each, and report how long they are and how much sand they clear.
// Run from the browser console on the game page:
//   const { checkSandLevels } = await import('/tools/sand-solver.js'); await checkSandLevels()

import { LEVELS } from '../js/levels.js';
import { loadSource, imageToGrid } from '../js/convert.js';
import { makeWave, makeWorld, resolve } from '../js/sand-core.js';
import { EMPTY } from '../js/util.js';

export async function checkSandLevels() {
  const out = [];
  for (const [i, L] of LEVELS.entries()) {
    if (L.game !== 'sand') continue;
    const d = L.difficulty || {};
    const grid = imageToGrid(await loadSource(L.photo), L.size ?? 64, L.colors ?? 5);
    const N = grid.size, GW = d.gridW ?? 5, GH = d.gridH ?? 5, spread = d.spread ?? 2;
    const w = makeWorld(N, GW, GH, spread);
    const sand = Uint8Array.from(grid.cells);
    const total = sand.filter((v) => v !== EMPTY).length;
    let left = total;
    const seed = L.seed ?? (i + 1) * 7919;
    const par = d.par ?? [5, 10];
    const sets = [];
    for (let k = 0; k < (d.waves ?? 1); k++) {
      const r = makeWave({
        N, GW, GH, spread, sand, colors: grid.palette.length, seed: (seed * 31 + k * 977 + 13) >>> 0,
        spec: { buckets: d.buckets ?? [3, 5], empty: d.empty ?? 4, par: [par[0] + k, par[1] + k], budget: 1400 },
      });
      if (!r) { sets.push({ set: k + 1, error: 'no set' }); break; }
      w.gates = r.gates;
      let bs = r.buckets.map((b) => ({ ...b }));
      for (const m of r.path) {
        const b = bs.find((o) => o.id === m.id);
        b.x += m.dx * m.n; b.y += m.dy * m.n;
        bs = resolve(w, sand, bs);
      }
      left -= r.drains;
      sets.push({
        set: k + 1, buckets: r.buckets.filter((b) => b.color >= 0).length, boxes: r.buckets.filter((b) => b.color < 0).length,
        par: r.par, ms: r.ms, cleared: Math.round(100 * (1 - left / total)) + '%', solved: bs.every((b) => b.color < 0),
      });
    }
    out.push({ level: i + 1, title: L.title, sets });
  }
  return out;
}
