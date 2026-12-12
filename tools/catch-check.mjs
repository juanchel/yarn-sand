// Checks Sand Catch rules and deals on the hand-built pictures.  Run: node tools/catch-check.mjs
import {
  BUILT, create, clone, play, status, audit, legalMoves, remaining, makeDeal, runAgent, agents, explain, colorNames,
} from '../js/catch-core.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('  FAIL', msg); } };
const t0 = Date.now();

for (const [name, make] of Object.entries(BUILT)) {
  const grid = make();
  const names = colorNames(grid.palette);
  for (const slots of [4, 3]) {
    for (let seed = 1; seed <= 3; seed++) {
      const deal = makeDeal(grid, { seed, slots });
      const opts = { slots };
      // Witness replay with conservation checked after every tap.
      const s = create(grid, deal, opts);
      ok(!audit(s).length, `${name} start audit ${audit(s)}`);
      let cascades = 0;
      for (const m of deal.witness) {
        ok(legalMoves(s).includes(m), `${name} s${seed} witness move ${m} illegal at tap ${s.taps}`);
        const r = play(s, m);
        if (r.filled.length >= 2) cascades++;
        const e = audit(s);
        if (e.length) { ok(false, `${name} audit: ${e[0]}`); break; }
      }
      ok(status(s) === 'won', `${name} s${seed} witness ends ${status(s)}`);
      // Restart reproducibility.
      const again = create(grid, deal, opts);
      for (const m of deal.witness) play(again, m);
      ok(again.a.every((v, i) => v === s.a[i]) && again.taps === s.taps, `${name} replay differs`);

      const greedy = runAgent(grid, deal, opts, agents.greedy());
      let rw = 0, cas = 0;
      const R = 30;
      for (let k = 0; k < R; k++) {
        const r = runAgent(grid, deal, opts, agents.random(k * 7 + seed));
        if (r.result === 'won') rw++;
        cas += r.cascades;
        ok(r.result === 'won' || r.result === 'lost', `${name} random ended '${r.result}'`);
        ok(!r.errs.length, `${name} random audit ${r.errs[0]}`);
      }
      console.log(`${name.padEnd(9)} slots ${slots} seed ${seed}: ${deal.stats.buckets} buckets (${deal.stats.merges} merged, ${deal.stats.earlies} early), witness cascades ${cascades}, greedy ${greedy.result}, random wins ${rw}/${R}, random cascades/run ${(cas / R).toFixed(1)}`);
    }
  }

  // A losing position, its explanation, and an exact Undo.
  const deal = makeDeal(grid, { seed: 1, slots: 4 });
  let found = false;
  for (let k = 0; k < 200 && !found; k++) {
    const s = create(grid, deal, { slots: 4 });
    const pick = agents.random(1000 + k);
    let before = null;
    while (status(s) === 'play') { before = clone(s); play(s, pick(s)); }
    if (status(s) === 'lost') {
      found = true;
      const left = remaining(s);
      ok(left > 0 && s.slots.every(Boolean), `${name} lost state not full`);
      const again = clone(s); play(again, 0);
      ok(status(again) === 'lost' && remaining(again) === left, `${name} loss not stable`);
      const undone = clone(before);
      ok(status(undone) === 'play' && !audit(undone).length, `${name} undo state bad`);
      console.log(`${name.padEnd(9)} loss after ${s.taps} taps, ${left} grains left: "${explain(s, names)}"`);
    }
  }
  ok(found, `${name}: random play never lost (deal too generous?)`);
}

// A real cascade: on Avalanche, wait with red and sky, then pull the blue pillar.
{
  const grid = BUILT.avalanche();
  const N = grid.size, sky = 0, red = 1, blue = 2;
  // Measure how much flows with bottomless buckets, then use exactly those sizes.
  const big = { columns: [[{ id: 0, color: red, need: 999 }], [{ id: 1, color: sky, need: 999 }], [{ id: 2, color: blue, need: 999 }], []] };
  const m = create(grid, big, { slots: 4 });
  play(m, 0); play(m, 1); play(m, 2);
  const deal = { columns: big.columns.map((col) => col.map((b) => ({ ...b, need: m.delivered[b.color] }))) };
  const s = create(grid, deal, { slots: 4 });
  const a = play(s, 0), b = play(s, 1);
  ok(a.got === 0 && b.got === 0, 'red/sky should wait at first');
  const c = play(s, 2);
  console.log(`avalanche cascade: one tap filled ${c.filled.length} buckets (${c.filled.map((x) => x.color).join(',')}), ${c.got} grains`);
  ok(c.filled.length === 3, 'pulling the pillar should finish blue, red and sky');
}

console.log(fails ? `${fails} FAILURES` : 'all checks passed', `(${Date.now() - t0} ms)`);
process.exit(fails ? 1 : 0);
