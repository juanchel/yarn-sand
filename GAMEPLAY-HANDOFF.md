# Yarn & Sand — design decisions and prototype handoff

Updated December 11, 2026. Read this first for current priorities. DESIGN.md is the older project design and is still useful for the gift flow, Yarn and legacy Sand. Its Sand section describes a previous direction. The working tree and the playtest results below are newer.

## Start here

This is a personal Christmas gift for the developer's girlfriend, intended for a phone browser by Christmas Day 2026. The pictures will be memories from their lives, including their dogs and a trip to Wyoming. For now the project uses placeholder drawings. The developer wants something cute, satisfying most of the time, occasionally hard, and genuinely worth playing even before adding artwork.

**The next proposed experiment is Sand Catch.** The developer liked the idea. It has not been implemented. If asked to continue development, make a small standalone prototype, playtest it, and stop for feedback before investing in presentation. Sweep and Packing are the two strongest tested alternatives. The final game lineup is undecided.

**Do not rebuild Yarn.** The developer already likes it. Keep the experimental pages, the working Sand code and the main campaign intact during trials. The developer cares more about a few thoughtful puzzles than a high count of modes. They are managing model credits. Read the relevant files selectively, avoid repeating the brainstorm, and favor small verifiable changes.

### Working environment

- Actual project on Windows: ~/Documents/yarn-sand
- This is a Git working tree with existing uncommitted work, including untracked prototype files. Start by checking git status. Do not reset, clean, overwrite unrelated edits, commit or publish as part of a prototype request.
- Plain HTML, CSS and JavaScript modules. No framework or build step. In PowerShell, run the following from the project directory if the server is not already up.

```powershell
Set-Location ~/Documents/yarn-sand
git status --short
node dev-server.mjs
```

| Local page | What it actually contains |
| --- | --- |
| [Main campaign](http://localhost:8123/) | Title, map, levels, saved progress, reveals and finale |
| [Unlocked playtest](http://localhost:8123/?all) | Same game with the level lock bypassed. Completing levels can still save progress |
| [Strategy trials](http://localhost:8123/trials.html) | Sweep, Packing, Ice Breakers. Four hand-authored boards apiece. Start here to see the strongest recent work |
| [Earlier photo trials](http://localhost:8123/try.html) | Patchwork, Color Reach and Pixel Pop. Photo picker, five placeholders, regular and hard settings |

The launch file in .claude/launch.json also uses node dev-server.mjs on port 8123. The server is local development infrastructure. Avoid exposing personal photos through a public deployment without explicit approval. An obscure public URL is not access control.

### Code map

| File | Purpose |
| --- | --- |
| index.html, css/, js/main.js | Screen flow, level selection, session cleanup, restart, win/loss and localStorage. Existing progress key is yarnsand.progress.v1 |
| js/levels.js | Titles, photos, notes, seeds, sizes, color counts and difficulty. Current campaign slots 1/3/5 are Yarn. Slots 2/4 are rough Frost Pop placeholders, despite the project name |
| js/dummy.js | Generated dog, tree, house, cat and snowman illustrations |
| js/convert.js | loadSource, imageToGrid, gridCanvas. Center crop, downsample, palette reduction, tiny-detail cleanup and color counts |
| js/util.js | Canvas sizing and pointer coordinates, drawCover, mulberry32, EMPTY, RGB helpers |
| js/spool.js | Finished-feeling Yarn reference. Look at peel and SpoolGame for supply and pacing ideas |
| js/sand.js | Previous SandGame, including rendering, grain playback, drag handling, jar, effects, undo and worker interface |
| js/sand-core.js | Deterministic simulation, old sliding solver, wave generator and fixed-gate variant. Read the caveats below |
| js/sand-worker.js | Background entry point for legacy Sand tasks |
| tools/sand-solver.js, tools/sand-detours.mjs | Legacy Sand checks. The level-based check filters for sand levels, so it can return no results in the current Frost campaign. Neither checks Sand Catch |
| js/frost.js | Earlier tap-to-blast experiment used by the main campaign |
| try.html, js/try.js, js/try-core.js | First three photo mechanics. Useful reference for switching games, local file input, per-board history and move targets |
| trials.html, js/trials.js, js/trials-core.js | Latest three strategy mechanics. Core has boards, initial, moves, step, won, solve. UI is separate |

## What the developer has actually said

- Yarn is solid. Sand was visually appealing but unclear and tedious. On Grumpy the player reached 82 moves with a white bucket still needing 16 grains. The screenshot alone never established whether that exact position was unsolvable. What matters is the player could not tell.
- Having to lift a finger to turn a corner felt bad. The old sliding build now permits multi-axis dragging, with one Undo per gesture.
- A fixed-chute revision prevented buried-grain dead ends but made the game feel nonsensical. Sand was being drawn through unrelated material. Preserve visible cause and effect.
- Frost Pop felt disconnected from the picture underneath. Color Reach always had another clickable color. Patchwork was okay but the wrong kind of puzzle. Pixel Pop lost the picture almost immediately. The developer felt all three lacked enough challenge.
- The developer found the latest three strategy games pretty fun. Their reservation about Ice Breakers was that it would leave much of the image unused.
- They are happy to drop Sand if needed. They would like to salvage it if the existing work can be reused economically. They liked the new bucket-supply concept.
- The repeated brief is **rough gameplay prototypes only**. The existing polish is not a requirement for a new prototype. No time should go into detailed art, sound, animation systems or a campaign integration until the core works.

## Why Yarn is the benchmark

Spools of particular colors and capacities travel around the picture and collect reachable stitches. Unfinished spools occupy limited waiting slots. Visible supply columns give information about what is coming. The photo's boundaries and colors determine which spools can finish now, which will sit around, and which might become useful after another color is removed.

The useful moment to reproduce is having little space left, seeing a desirable spool under an awkward one, and deciding whether to risk sending it. A good choice can cause several things to resolve in succession. Routine moves are satisfying too. The player can usually explain both success and failure.

Use these questions to assess the next build.

1. Does swapping in a different picture change the strategy?
2. Can the player predict a useful consequence before committing?
3. Is there a tempting legal move that can cost something meaningful?
4. Does a clever move sometimes clear significantly more than expected?
5. Are there obvious signs of progress and a clear ending?
6. If a mistake makes winning impossible, does the game explain what happened and offer an immediate recovery?
7. Is the challenge deciding what to do, or spending time on repetitive gestures?

## Priority experiment — Sand Catch

### The pitch

Keep the photograph made of falling colored grains. Remove the sliding grid, blocking gifts, per-column bucket alignment, sets, par scoring, fixed magic chutes and automatic disposal of leftover sand. Offer a limited number of open buckets and several visible columns of upcoming buckets. Let the player decide which colors to activate and when to risk occupying a slot.

The difference from Yarn should come from gravity. Yarn exposes a largely stationary picture from the perimeter. In Sand Catch, removing the base of a mound changes which colors reach the bottom. A single choice can trigger a cascade through buckets that were waiting.

### First playable layout

```text
            [ Restart ] [ Undo ]
         grains left / total grains
       +---------------------------+
       |                           |
       |    colored sand photo     |
       |                           |
       | R R B B B Y Y G G G B B   |
       +---------------------------+
           full-width collection
          [R 24] [B 36] [Y 18] [ ]

              Pick a bucket
           [G 16] [R 24] [B 12] [Y 8]
           [R 20] [Y 10] [G 24] [B 9]
           [B 16] [G 14] [R 18] [Y 7]
```

Numbers are illustrative. Use actual counts for gameplay. Four active slots and four supply columns are starting values. Keep at least the next two buckets in each column visible. The top bucket of each column is selectable. Use large simple colored buttons and a square canvas. A bucket's number is how many more grains it needs. A slot's horizontal position has no relationship to the sand above it. A shared trough or gap between the two rows will help explain this.

### Exact proposed rules

1. Start from a center-cropped, quantized image. Try the dog and tree at 24–32 pixels square and 4–5 actual colors. Use the converter's resulting palette length and counts. Some requested colors can merge.
2. A tap takes the front bucket from one column, advances that column and occupies one free active slot. The bucket can be chosen before its color is exposed. That is a strategic risk.
3. Collect matching grains **only from the physical bottom row**, across its entire width. Any active bucket of that color can receive them. Never pull buried grains through a different color. Use the oldest active matching bucket first for duplicates. Slot index alone is insufficient if old slots are reused.
4. For each simulation pass, scan exposed grains in a fixed order. Deliver one grain at a time, decrementing remaining capacity. Remove a full bucket immediately. Subsequent grains can go into the next matching bucket. Then run gravity with a deterministic alternating bias. Repeat until there are no transfers or falls. Use one consistent ordering in every simulator, hint, preview and replay.
5. Sand falling into the bottom row can start another active bucket automatically. Continue the entire chain before evaluating loss. Never let a second tap modify a half-settled simulation. In a bare build, compute the final state instantly and replay a few frames. Let the next tap finish playback first if useful.
6. The player wins when every grain has been collected and all bucket demand is satisfied. No free end-of-level drain. Reveal the original photo. Preserve the single-level test loop with Replay and Photo selection.
7. After settling, if grains remain, every active slot is occupied, and nothing else can drain, stop immediately. Explain the blockage in ordinary language. Example: “All four buckets are waiting. Blue and gold are at the bottom. Undo your last bucket.” Show Undo and Restart. A game that can lose clearly is fine. An ambiguous endless state is not.
8. With empty active slots and no supply left, settle first. If demand still cannot be met, surface a diagnostic during development. With correct totals and a reachable floor this should never occur.
9. Undo restores the entire state before the last choice, including all grain positions, queue order, remaining capacity, assignment age, counters and gravity phase. Restart reuses the same seed and supply. Do not charge for Undo.
10. Optional after the first playtest: highlight floor colors and show the immediate projected fill for a held supply bucket. Compute it by cloning state and running the same rules. Avoid telling the player which strategic choice to make unless they request a hint.

### A concrete decision

A mass of red rests on blue and gold. Two other active buckets are stalled. Red is available now, so the player could reserve a slot for it. They could also use a smaller blue bucket first to expose gold, possibly filling one of the existing buckets. If they reserve too much for buried colors, there will be no room for the bucket that would break the blockage. If they time it right, blue finishes, gold drops, red becomes exposed, and multiple buckets finish on one tap.

Hand-build one such situation early. If there is never a good reason to take a bucket before it can immediately fill, the supply is probably too generous. If future colors are opaque and a player can only guess, simplify gravity or reveal more supply.

### Implementation plan

Keep this isolated. Suggested new files are catch.html, js/catch.js, js/catch-core.js and tools/catch-check.mjs. These names are proposals, not existing files. A local page at /catch.html should work with the current server. Reuse the old renderer only when inexpensive.

- Start with a pure simulation interface such as create(grid, seed, difficulty), legalMoves(state), play(state, column), settle(state, onPass), status(state), clone(state). The rules module should be importable in Node without a DOM. Keep presentation-only delays outside it.
- Model sand as a flat typed array, supply as four arrays of plain buckets, and active slots as an array of bucket records or nulls. Store unique bucket IDs and an insertion sequence. Track the original color totals and counters for conservation checks.
- js/sand-core.js exports makeWorld and gravity. Reuse their deterministic falling behavior if it fits. Start with spread 1, then compare 2. Keep the simulation phase deterministic. A fresh world should have no gates set.
- **Do not call legacy resolve unchanged.** Its default branch uses a sliding grid and top-row bucket footprints. Its fixed-gate branch extracts matching grains anywhere in the picture. Neither implements the new full-width exposed floor. Write a small dedicated collection loop.
- Legacy Sand stores tone information in high bits. Check EMPTY before masking a grain with 15. Starting with the converter's plain color indices is easiest. Do not assume the number of colors equals the requested maximum.
- Use js/convert.js for loadSource, imageToGrid and gridCanvas. A copied photo picker pattern from try.html is reasonable. A photo chosen locally should remain in the browser. No uploads or network dependency needed.
- Existing js/sand.js has reusable ideas in buildArt, drawSandLayer, spawnGrain, drawBucket, popPiece and drawBar. Much of the artwork references the old grid, bucket shapes and wave lifecycle. Skip extracting those parts if it slows down the experiment. Colored rectangles and a simple remaining-count label suffice.
- For playback, capture transfers by source column, color and receiving bucket ID. Keep the sand and bucket display in the same frame. A strip of changing bottom colors and the number collected this move are enough feedback for a first build.

### Making a fair supply

**Matching the total number of grains is necessary but does not prove a deal is winnable.** The order in the supply columns matters. A cheap way to build a verified deal is to produce one winning sequence first and then interleave it across columns.

1. Count each color in the initial grid. For a 32×32 trial aim for roughly 16–28 buckets total. Scale by the actual picture and adjust after testing. Do not split a rare color into many tiny buckets.
2. For the simplest guaranteed route, work on a clone with no waiting buckets. Pick an exposed color. Test how many of that color can flow in a continuous run by simulating a large temporary bucket to stability on a second clone.
3. Choose a positive capacity no greater than that run, then replay the real capped bucket from the original step state. Record that color, capacity and unique ID. Repeat to exhaustion. Choose among exposed colors with a seeded RNG. Many tiny runs are a warning that this construction alone may be too tedious.
4. Deal the recorded buckets into several columns in chronological order, appending each to its column. The recorded order must remain a valid interleaving of the fronts. Verify by replaying through the actual tap function. This is a baseline that can be too easy because immediate fills are always possible.
5. For a more interesting deal, allow some buckets to need more than the initial run. Simulate a partial fill and keep the bucket active. Reserve its unfilled capacity when calculating how many more buckets of that color may be issued. Retain a free slot for recovery during generation. Backtrack or retry if you cannot progress. A second method is to merge same-color buckets from the baseline and retain the changed deal only after a full successful replay.
6. Validate the final displayed deal with real moves, not an abstract color sequence. Store the winning column sequence for regression tests. If generation fails within a small budget, retry another seed or use a known fallback deal. Do not stall the phone UI.
7. Count winning and losing opening choices on small test boards. A bounded search may return unknown. Never label a position impossible solely because a search budget expired. A fully occupied, settled board with remaining grains is a direct loss condition and needs no search.
8. Compare a few simple agents. One picks the largest immediate fill, one picks randomly, one follows the verified path. If every strategy wins every time, reduce slack. If only the hidden witness can reasonably win, simplify. Keep large clears and avoid a slow single-grain tail.

### Suggested levels and pass criteria

| Trial | Setup | What to learn |
| --- | --- | --- |
| Tutorial | 3 colors, broad layers, 4 slots | Can a new player anticipate a fill from looking at the floor? |
| Avalanche | A narrow support under a large patch, two matching buckets already waiting | Can one deliberate move resolve several buckets? |
| Trap | A buried color on several supply fronts and an accessible recovery color | Can the player see why a tempting choice is risky? |
| Photo | Dog, tree, cat and a local photo with mixed colors | Does the same rule stay legible on irregular contours? |
| Tight | 3 slots, larger capacities, 5 colors | Is the challenge planning ahead or gambling on physics? |

Verify that per-color starting grains equal remaining grains plus delivered grains. Remaining demand across supply and active buckets must exactly equal remaining grains of each color. Check nonnegative counters, no double assignment, full slots during a valid cascade, duplicate colors, stable loss, exact Undo, reproducible Restart, one-color images, tiny rare colors and a final bucket that clears the last grain. Replay every saved route to zero. Test on a narrow portrait viewport.

**Keep Sand Catch only if** the falling picture gives useful information, cascades feel earned, and managing buckets feels meaningfully different from Yarn. Otherwise archive the experiment. The previous rendering work is not a reason to keep a weak game.

## Tested strategic alternatives

These already run at /trials.html. The strategy page deliberately uses colored squares and hand-designed patterns. There are no photo-generated deals in these versions. All 12 boards passed browser tests with solution hints, victory, Undo and Restart. Losing openings were tested where available. The solver reports an unwinnable branch immediately, which prevents wandering but can also encourage trial and error. Use the boards to compare decisions before adding animations.

### Color Sweep

Choose a roller color, then a direction from the top, bottom, left or right. Every parallel lane starts at that edge, skips empty gaps, clears all matching tiles and stops at the first different color. Each use consumes one roller of that color regardless of yield. Arrow counts preview the yield. The shape stays fixed until each pixel is removed.

The interesting choice is whether to take a large visible patch now or remove another color to expose several patches for a single later pass. On board 3, Divide, the largest opening sweep loses. Board 4, Ribbon, had three winning openings among fourteen legal actions. The solver found routes of 3, 5, 6 and 8 moves on the four boards. These are examples, not claims of shortest paths.

For a photo prototype, convert the picture to a modest grid and simulate legal sweeps until clear. Count the rollers of each color actually used. Supply those counts and replay the route. Search several possible routes, keeping boards where one or more obvious greedy choices fail but several understandable solutions remain. Consider 12–24 pixels square first. Do not assume a full 40×40 photo will be a good puzzle. The existing exhaustive solver is for tiny boards. For larger ones use a bounded search, seeded route and caching. Distinguish an unknown result from a proven dead end.

Presentation later could use brushes sweeping colored snow, a directional swipe or edge buttons, a ghost preview and a clean photo underneath. This is a strong candidate for keeping the image spatially intact with simple controls.

### Color Packing

An exposed group consists of orthogonally touching tiles of one color. A group is selectable if any member touches the board edge or an empty space. Tap to remove the entire group. Two open boxes request specific colors and quantities. Matching tiles fill them in order. A completed box ships immediately, the next opens, and waiting tiles are applied automatically. Only remaining overflow consumes scarce tray space. The ordered queue is visible. Clear all groups and satisfy all boxes.

The final implementation uses two open boxes rather than the three in the first brainstorm. Tray sizes on the four boards are 3, 2, 2 and 1. The tested winning routes take 9, 10, 12 and 15 group selections. On Rush order, only two of eleven opening groups led to a win. This is the strongest tested example of Yarn-like storage pressure.

For photos, normalize scale before setting box sizes. A 150-pixel sky and tiny eye highlights cannot reasonably share a one-pixel overflow limit. Test coarse connected regions, counts in pixel units with scaled capacity, or parcel units per region. Build a legal removal order by peeling exposed groups. Construct requests from actual removed colors, then split, merge or reorder a few requests and verify the final queue against the real tray simulation. Preserve exact color totals and automatic shipping before overflow checks. Use deterministic generation, a known solution and immediate Undo.

A later Christmas treatment could make each box a little present that closes, receives a ribbon and slides away. The pieces remaining in the picture should keep their original positions. The player should see what will fit, which box opens next and how much overflow a tap creates.

### Ice Breakers

The existing version suspends a connected mosaic from the striped top edge. One matching hammer removes one exposed colored tile. Orthogonal connections support the remaining pieces. Anything disconnected from the roof falls away. Stars fall with those pieces and the goal is to free all stars. The short solutions took 2, 2, 3 and 4 hits. The final board had two winning first moves out of 24.

The developer liked the strategy but correctly noted that a star rescue can end with much of the picture untouched. Keep it secondary. One experiment would be to require every photo tile to fall, with the roof attached through a handful of visible fasteners and optional star bonuses. Watch for the trivial solution of simply tapping every attachment. Another option is a small special level where rescuing the last star triggers a final visual collapse, but that still does not make the leftover picture relevant to the decisions. Do not quietly claim it solves the concern.

## Earlier experiments and why they were set aside

### Sliding Sand Buckets

The original picture rested above a grid of shaped buckets and gift blocks. The player routed buckets under matching exposed sand. Multiple sets were generated and checked with a worker. The final leftovers went to a jar. A solvable starting layout did not guarantee a solvable position after arbitrary partial pours.

Changes already made include continuous corner-turning drags, one Undo per gesture, previewed yields, one-tap starred buckets, small faces and gentler early sets. A later revision fixed chute colors per set, guaranteed complete fills by drawing from anywhere, and used a fallback hint route. Random detour tests passed. The developer disliked the loss of understandable physics. Keep the art and deterministic gravity available. Do not resume tuning the sliding puzzle unless asked.

### Frost Pop

Currently occupies slots 2 and 4 in the main campaign as a rough experiment. Tap same-color groups, clear ice, refill the board and make row, column, area or color specials. A move budget creates pressure. The photo is a reveal layer and does not control the puzzle. The developer pointed this out immediately. A visually pleasing reveal alone is insufficient.

### Patchwork, Color Reach and Pixel Pop

These are archived together at /try.html with five drawings, local photo input, two difficulties, Peek, Hint and Undo. Automated routes completed all 30 sample combinations. That established technical solvability, not fun.

- **Patchwork** swaps scrambled square photo tiles. Correct relative neighbors join and move together. Displaced pieces cycle into the vacated spaces. Strong emotional fit and photo recognition, but the developer is looking for a different genre. Keep as a possible slower milestone only if requested.
- **Color Reach** expands the revealed photo up to three cells deep across matching boundaries from a center seed. An attainable move target rewards efficiency. The developer felt they could just pick any next color. Soft targets alone did not create stakes.
- **Pixel Pop** clears same-shade groups, drops blocks, closes columns left and auto-pops newly joined groups of five or more. Singles are removable to avoid stranded fragments. The first move depends on the photograph, then gravity quickly destroys its layout. There was too little pressure to plan.
- **Paint Pour** was a proposal only. Use a limited set of paints to restore a muted picture, filling contiguous regions that unlock neighbors. It risks the same issue as Color Reach unless the supply creates meaningful constraints.

### Other brainstorms

- **Unwrap / Ribbon Match** would cover a gift with overlapping ribbons. Exposed bows can be removed into a limited tray. Three matching colors tie into a bow and disappear. Several layers and visible future colors could create planning. Simple unrestricted removal is too obvious. The picture would be more reward than puzzle. A one-time finale revealing a personal letter may suit it better.
- **Snow Globe** evolved into Frost Pop. **Embroidery** involved connecting colored buttons with noncrossing threads. **Cookie Tray** involved sorting decorated cookies into tins. **Bubble Bath** involved popping connected bubbles. These were ideas, not implemented projects. No need to revive them now.

## Gift flow and later decisions

The existing concept is a title screen, level map, alternating puzzles, original-photo reveal with a personal note, then a Christmas finale with a special message. Progress is local. The name Yarn & Sand is provisional. Photos, notes, final game list, level count, production art and deployment remain open. A 20–25 level pack was only a brainstorming example. The developer has not requested a particular count.

Possible visual themes if a mechanic survives testing include knitted stitches for Yarn, brushing away colored snow for Sweep, gift boxes for Packing and a glass keepsake jar for Sand Catch. Alternate only the games that prove enjoyable with the actual images. Preserve the special reveal and avoid adding timers, monetization, accounts or unrelated systems.

## Suggested next prompt

> Read GAMEPLAY-HANDOFF.md in the yarn-sand project. Build just the standalone, bare Sand Catch prototype described there. Keep Yarn and the other trials untouched. Test exact color accounting, a real cascade, a clear losing position with Undo and verified winning supplies on the placeholder photos. Open it locally for me to play. Do not polish it yet.
