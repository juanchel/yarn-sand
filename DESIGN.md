# Photo Puzzle Gift: Design Doc

A Christmas gift: a small phone puzzle game built from personal photos (her dogs, trips, the two of us). It has two game types that alternate across a level pack, and ends with a Christmas finale. Deployed as a static GitHub Pages site and played in a phone browser.

This doc is the single source of truth. Any AI or person working on the project should read it first and keep it up to date when decisions change.

## Status

- Both game types were prototyped and tested: **Spool Loop** and **Sand Buckets** play well.
- Cut after testing or review: Tilt Box, Column Fill, Pom-Pom Pop, Stamp Order, Arrow Escape, Picture Jam, Roller Paint, and others. Lesson learned: the fun games let her predict exactly what a move does, show what's coming, and make space scarce. Colour is the core mechanic, not decoration.
- Deadline: playable by Christmas Day 2026.

## Experience flow

1. **Title screen:** game name, a "Play" button, and a short personal line.
2. **Level map:** a simple vertical path of levels. Completed levels show a thumbnail of their photo. Progress is saved in `localStorage`.
3. **Level:** one of the two game types, built from a photo.
4. **Reveal:** on win, the pixel picture fades into the real photo, and a personal note appears under it, followed by a "Next" button.
5. **Finale:** the last level uses a special photo. Its reveal plays a Christmas message screen with a little falling snow or confetti.

No accounts, no ads, no sound required (optional soft sound effects are a nice-to-have, with a mute toggle).

## Game 1: Spool Loop

Coloured spools ride a track around the picture and shoot away matching pixels. The challenge is the order: the waiting area must never overflow.

**Layout (portrait phone):**
- Picture in the upper middle; a rectangular track around its four sides.
- 5 **waiting slots** under the track.
- A **supply** below: 5 columns of spools, several deep. Each spool shows its colour and ammo number.

**Rules:**
1. Tap the front spool of any supply column, or a spool in a waiting slot, to send it onto the track.
2. At most 5 spools are on the track at once; taps are ignored while it is full.
3. A spool travels exactly one lap (about 4 s, tunable). At every track position it looks straight inward across the picture: up its column from the bottom side, left along its row from the right side, and so on.
4. It only hits the **nearest remaining pixel** in that line. If that pixel matches its colour and it has ammo, the pixel is removed and ammo drops by 1. A different colour in front blocks it.
5. A spool at 0 ammo disappears immediately. After its lap, a spool with ammo left parks in a free waiting slot and can be sent again.
6. **Linked spools** (joined by a bar) leave the supply together, ride together, and park together, using 2 slots.
7. **Win:** all pixels gone. **Lose:** a spool finishes its lap and no waiting slot is free. Retry restarts the level.

**Level generation:** for each colour, total ammo across its spools equals that colour's pixel count. Split into spools (size range per level), shuffle into the supply columns, and add links per the level's difficulty.

**Twists (introduced gradually across levels):**
- Linked spools (pairs, later triples).
- Hidden spools: shows "?" until it reaches the front of its column.
- Small-ammo spools that are easy to waste.
- Fewer waiting slots (4 instead of 5) on hard levels.

## Game 2: Sand Buckets

The picture is a pile of coloured sand in a wooden frame, resting on a sliding-block puzzle. Each level is one or more **sets**: small solver-checked sliding puzzles. Slide every bucket of the set under sand of its colour; it fills up, pops and flies into the jar at the top. It is relaxed: there is no way to lose.

**Layout (portrait phone):**
- Top: a glass "jar" progress bar that fills with every bucket's sand, and one gift marker per set.
- The sand picture, one grain per pixel, over a dark backdrop with drifting snow.
- A ledge with one chute per grid column. Dots show which colours each chute accepts for the whole set. A dot disappears once there are no more buckets of its colour.
- The bucket grid (e.g. 5x5) on green felt. The top row (gold stitched outline) is the drain row. Pieces are buckets (colour, shape of 1 to 3 cells, a number = grains still wanted) and gift boxes (just in the way).

**Rules:**
1. Drag through empty cells, turning corners without lifting. Each straight stretch counts as one move toward par. Backtracking erases the retraced path. Undo rewinds the whole gesture. Tap a starred bucket to take its only straight slide that fills it completely. Dragging previews how many grains the selected bucket will collect.
2. Release a bucket under a matching dot to fill it completely. The chute draws matching grains from anywhere in the picture, even if they are buried.
3. A full bucket pops and frees its cells. When a set's buckets are all full, its gift boxes unwrap and the next set arrives.
4. After the last set, the leftover sand pours out into the jar, then the photo is revealed.
5. The sand is fully deterministic (no randomness), so the same moves always give the same result.
6. Undo, Hint and Restart are always available. A hint can retrace a detour if the solver runs out of time. The win screen says how many moves it took; matching par (the sum of each set's shortest solution) adds a gold PAR seal. Being over par is never shown as a failure.

**How sets are built** (while playing, in a Web Worker, from the sand as it really is):
1. Pick 3 to 6 bucket colours from what rests on or just above the floor.
2. Pack those buckets plus gift boxes into the grid with a few empty cells. Nothing may start out draining.
3. Play the set forward: route each bucket, in an order the sand allows, by the fewest drags to a spot where it drains, then let the sand settle. Each bucket's number becomes what it drained, reserving enough of each colour for every possible order. Fix gates at the collection points. Any detour can be reversed with the surviving pieces and the original route replayed, skipping cleared buckets.
4. An A* solver (fewest drags) measures the real par. Many candidates are tried and the best is kept: par within the level's range, many different pieces used, gift boxes in the way, and plenty of sand cleared.

**Ideas for later:** a fixed piece that can't move; buckets that need two separate runs; frozen sand that only flows once a neighbour colour is cleared.

## Photos to levels

Photos are converted in the browser at load time, so there is no build step.

1. Center-crop the photo to a square (optional per-level crop offset).
2. Shrink to N x N (default 64).
3. Reduce to K colours (default 5, range 3 to 8) with k-means, then smooth stray single pixels (a 3x3 majority filter) so colours come in clean areas.
4. Optionally force the background to one colour for a clean subject.

A dev-only **preview page** (`tools/preview.html`) shows every level's pixel result side by side with its photo, with sliders for N and K, so settings can be tuned by eye and copied into the level config.

**Photo tips:** square-ish shots where the subject is big and stands out from the background. Close-ups of the dogs are ideal.

## Level config

All levels live in one file, `js/levels.js`, so editing the game never requires touching code:

```js
export const LEVELS = [
  {
    game: "spool",            // "spool" or "sand"
    photo: "photos/dog-beach.jpg",
    size: 64,                 // N
    colors: 5,                // K
    note: "Our first beach day with Biscuit.",
    difficulty: { spoolSize: [30, 150], links: 0, slots: 5 }
  },
  {
    game: "sand",
    photo: "photos/couch.jpg",
    size: 64,
    colors: 4,
    note: "Movie night, three of us on one couch.",
    difficulty: { waves: 3, gridW: 5, gridH: 5, empty: 5, buckets: [4, 5], par: [6, 10], spread: 2 }
  }
  // ...
];
```

**Suggested pack:** 10 to 12 levels, alternating game types, difficulty rising slowly, with twists introduced one at a time. The last level is the finale.

## Tech

- Plain HTML, CSS and JavaScript (ES modules). No frameworks, no build step, so it deploys straight to GitHub Pages and anyone can edit it.
- Rendering on `<canvas>`. The sand is a typed array; each grain is stamped from a small pre-rendered sprite into an offscreen layer that is only redrawn when sand moves.
- Touch-first input (pointer events), portrait layout, and `viewport` meta set for phones. Add a web app manifest so she can "Add to Home Screen".
- Progress in `localStorage`.

**File layout:**

```
index.html          title screen, level map, game container
css/style.css
js/main.js          screens, level flow, reveal, saving
js/convert.js       photo -> pixel grid (crop, resize, k-means, smoothing)
js/dummy.js         placeholder pictures drawn in code ("dummy:dog" etc.)
js/util.js          shared helpers (seeded random, canvas, drawing, snow)
js/spool.js         Spool Loop game
js/sand.js          Sand Buckets game (input, animation, drawing)
js/sand-core.js     Sand Buckets rules, solver and set builder (shared with the worker and tools)
js/sand-worker.js   runs the set builder and solver off the main thread
js/levels.js        level list (photos, notes, difficulty)
photos/             her photos (resized to about 800px before committing)
tools/preview.html  dev-only tuning page (not built yet)
dev-server.mjs      local test server: `node dev-server.mjs`, then http://localhost:8123
DESIGN.md           this file
```

**Testing:** add `?all` to the URL to unlock every level. `window.__game` holds the running game in the console.

**Implementation notes:**
- Spool Loop builds its supply by peeling the picture from the outside in, so spools come roughly in the order their colours become reachable; `shuffle` controls how far they're mixed up. Once the picture is nearly done (12% left, or the supply box is empty) the whole game runs at 2.4x, with a fast-forward badge by the progress bar.
- Sand Buckets: `difficulty` keys are `waves` (number of sets; 1 for an easy level), `gridW`, `gridH`, `empty` (free cells), `buckets` ([min, max] per set), `par` ([min, max] drags for the first set, +1 for each later set) and `spread` (how far sand slides sideways as it falls; default 2). `tools/sand-solver.js` builds every sand level's sets and replays their solutions (run it from the browser console). Real playtesting found the old real-time random sand could dead-end moves the solver liked, which is why sand is now deterministic and settles only when a move ends.
- Sand Buckets look: textured grains with a bright lip where sand meets air; buckets are glossy plastic tubs with a well that fills with sand as their number counts down; dragging a bucket over a spot where it would drain lights up that column; draining sand streams down through the chute into the bucket; full buckets flash, throw out grains and fly into the jar; ribbon banners for each set; confetti and stars at the end.
- Spool Loop look: the picture is drawn as knitted V stitches (pre-rendered sprite per colour, stamped into an offscreen layer; removing one repairs the overlapping neighbours). The rail is a stitched felt band with real quarter-circle corners; spools ride it by arc length and turn with it. Spools start empty (bare wood with painted end caps and a colour badge) and collect yarn: each shot unravels a stitch and the strand reels into the spool, which winds fuller as its number counts down, then flies off when full. Also: a rail capacity meter, launch and park hop animations, supply rows sliding forward, slots pulsing red when almost full, a board shake on losing, and yarn confetti on winning. `lapTime` default is now 6.2 s.
- Similar colours (closer than 45 RGB units) are merged by the converter so every colour is easy to tell apart. Small details can disappear, so pick photos with big clear shapes or raise `colors`.

## Privacy note

A GitHub Pages site is public: anyone with the link can see the photos and notes, and on a public repo anyone can browse them. Keep that in mind when choosing photos and notes. Options: use an obscure repo name and accept that it's link-only, or keep the photos out of the repo until the last moment.

## Open questions

- Game name and title screen text.
- Final list of photos, plus a note for each.
- The finale photo and Christmas message.
