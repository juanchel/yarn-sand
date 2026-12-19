// Checks Sand Catch rules and deals on the hand-built pictures.  Run: node tools/catch-check.mjs
import {
  ROCK, settle,
  BUILT, EMPTY, create, clone, play, status, audit, legalMoves, remaining, makeDeal, runAgent, agents, explain, colorNames,
} from '../js/catch-core.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('  FAIL', msg); } };
const t0 = Date.now();

// A full belt can revive even when the only matching grain sits on a ledge.
for (const below of [EMPTY, 1]) {
  const cells = Uint8Array.of(EMPTY, 0, EMPTY, ROCK, ROCK, ROCK, 1, below, 1);
  const grid = { size: 3, cells, palette: [[0, 0, 0], [255, 255, 255]] };
  const deal = { columns: [[{ id: 0, color: 0, need: 1 }, { id: 1, color: 1, need: below === EMPTY ? 2 : 3 }]] };
  const s = create(grid, deal, { slots: 1, reach: 3 });
  play(s, 0);
  ok(status(s) === 'lost', 'ordinary pail blocked by ledge');
  s.magnet = [0];
  ok(status(s) === 'play', 'magnet rescue sees through ledge');
  ok(settle(s).got === 1 && !s.slots[0], 'magnet fills across ledge');
  ok(s.a.slice(3, 6).every(v => v === ROCK) && !audit(s).length, 'ledge and grain counts preserved');
}

// A passing pail should catch only the bottom zero when the middle one can fall.
// Without that one, a corner zero should still slide into the gap.
for (const direction of [0, 1]) {
  for (const middle of [1, EMPTY]) {
    const cells = Uint8Array.of(EMPTY, EMPTY, EMPTY, 0, middle, 0, 1, 0, 1);
    const grid = { size: 3, cells, palette: [[0, 0, 0], [255, 255, 255]] };
    const s = create(grid, { columns: [[{ id: 0, color: 0, need: 3 }]] }, { slots: 1, reach: 3 });
    s.it = direction;
    const { got } = play(s, 0);
    if (middle === 1) {
      ok(got === 1 && s.a.slice(3).join() === [0, EMPTY, 0, 1, 1, 1].join(), 'straight drop has priority');
    } else {
      ok(got === 3, 'uncontested diagonal slides still drain');
    }
  }
}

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

// A gem ledge holds sand until the matching pail fills.
{
  const C = await import('../js/catch-core.js');
  const { placeObstacles } = await import('../js/obstacles.js');
  const grid = placeObstacles({
    size: 3, palette: [0, 1],
    cells: Uint8Array.of(1, 1, 1, 0, 0, 0, 0, 1, 1),
  }, { rocks: [[0, 1, 3, 1]] });
  const s = create(grid, { columns: [[
    { id: 0, color: 0, need: 1 }, { id: 1, color: 1, need: 2 }, { id: 2, color: 1, need: 3 },
  ]] }, { reach: 3 });
  play(s, 0);
  ok(s.a[4] === C.ROCK, 'another color cannot break a ledge');
  const before = clone(s);
  C.place(s, 0);
  C.tick(s);
  ok(s.a[4] === C.ROCK, 'a partial pail leaves the ledge intact');
  const hit = C.tick(s);
  ok(hit.broken?.length === 1 && s.a[4] === 1, 'a full match releases the sand immediately');
  ok(before.a[4] === C.ROCK, 'undo snapshot retains the ledge');
  C.settle(s);
  play(before, 0);
  ok(before.a.join() === s.a.join(), 'replay after undo agrees');
  play(s, 0);
  ok(status(s) === 'won' && !audit(s).length, 'released grains all accounted for');
}

// Unmarked prototype rocks stay put.
{
  const C = await import('../js/catch-core.js');
  for (let seed = 1; seed <= 3; seed++) {
    let grid, deal;
    for (let t = 0; ; t++) {
      grid = C.addRocks(BUILT.tutorial(), { rocks: 4, seed: seed + t * 7 });
      try { deal = C.makeDeal(grid, { seed, slots: 4 }); break; } catch (e) { if (t > 10) throw e; }
    }
    const r = C.runAgent(grid, deal, { slots: 4 }, C.agents.witness(deal));
    ok(r.result === 'won', `rocks seed ${seed} wins (${r.result})`);
    ok(!r.errs.length, 'rocks audit: ' + r.errs[0]);
    ok(grid.cells.some((v) => v === C.ROCK), 'rocks are in the picture');
  }
}

// Wet sand: a clump hangs together until nothing is under it, then drops as one; deals still win.
{
  const C = await import('../js/catch-core.js');
  const W = C.WET, E = C.EMPTY;
  // 4x4: a 2x2 wet clump on top of one dry grain in column 1; column 2 under the clump is open
  const cells = Uint8Array.from([
    E, E, E, E,
    E, 0 | W, 1 | W, E,
    E, 2, E, E,
    2, 2, 2, E,
  ]);
  const s = C.create({ size: 4, cells, palette: [[0, 0, 0], [1, 1, 1], [2, 2, 2]] }, null, { slots: 1 });
  C.tick(s);
  ok(s.a[5] === (0 | W) && s.a[6] === (1 | W), 'a wet clump resting on one grain stays whole');
  s.a[9] = s.a[12] = s.a[13] = s.a[14] = E; // take the dry grains away
  for (let i = 0; i < 4; i++) C.tick(s);
  ok(s.a[13] === (0 | W) && s.a[14] === (1 | W), 'with nothing under it the clump drops as one to the floor');
  for (let seed = 1; seed <= 3; seed++) {
    const grid = C.addWet(BUILT.tutorial(), { wet: 3, seed });
    ok(grid.cells.some((v) => v !== E && v !== C.ROCK && v & W), 'wet grains are in the picture');
    const deal = C.makeDeal(grid, { seed, slots: 4 });
    const r = C.runAgent(grid, deal, { slots: 4 }, C.agents.witness(deal));
    ok(r.result === 'won', `wet seed ${seed} wins (${r.result})`);
    ok(!r.errs.length, 'wet audit: ' + r.errs[0]);
  }
}

// Landing delay: a pail catches nothing for its first few ticks, and deals still win.
{
  const C = await import('../js/catch-core.js');
  for (let seed = 1; seed <= 2; seed++) {
    const grid = BUILT.tutorial(), rules = { slots: 4, delay: 11 };
    const deal = C.makeDeal(grid, { seed, ...rules });
    ok(C.runAgent(grid, deal, rules, C.agents.witness(deal)).result === 'won', `delay seed ${seed} wins`);
    const s = C.create(grid, deal, rules);
    C.place(s, deal.witness[0]);
    for (let i = 0; i < 11; i++) C.tick(s);
    ok(s.delivered.every((n) => n === 0), 'no grains before the landing delay is up');
  }
}

console.log(fails ? `${fails} FAILURES` : 'all checks passed', `(${Date.now() - t0} ms)`);
process.exit(fails ? 1 : 0);
