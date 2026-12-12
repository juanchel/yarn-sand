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

The picture is a pile of coloured sand resting on a sliding-block puzzle. She slides buckets to the top row so they drain the right colours. It is relaxed: there is no way to lose.

**Layout (portrait phone):**
- Sand picture on top, one grain per pixel.
- Directly under it, a bucket grid (default 5 wide by 6 tall) with 2 to 3 empty cells. Each bucket has a colour, a shape (1x1, 1x2, 2x1, 2x2, L of 3), and a capacity number. Each grid column sits under an equal share of the sand columns.

**Rules:**
1. Drag a bucket to slide it through empty cells in a straight line, as far as the drag goes. Each slide is one move.
2. Sand follows falling-sand rules every frame: down if empty, else diagonally down-left or down-right if empty, else stay. Sand flows sideways like this.
3. The sand rests on the grid's top edge. Above a top-row cell of a **matching** bucket, grains of that colour fall in, and the capacity counts down. Sand above an empty cell or a non-matching bucket stays put and blocks what is above it.
4. A full bucket pops and disappears, freeing its cells.
5. **Win:** all sand gone. Undo and Restart are always available. Show the move count; stars are optional.

**Level generation:** for each colour, split its grain count across 1 to 3 buckets. Place buckets randomly, and reject layouts where no bucket can move.

**Twists (introduced gradually across levels):**
- Bigger and L-shaped buckets that are harder to route.
- A fixed bucket that can't move.
- Frozen sand of one colour that only starts flowing once a neighbouring colour is cleared.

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
    difficulty: { gridW: 5, gridH: 6, empty: 3 }
  }
  // ...
];
```

**Suggested pack:** 10 to 12 levels, alternating game types, difficulty rising slowly, with twists introduced one at a time. The last level is the finale.

## Tech

- Plain HTML, CSS and JavaScript (ES modules). No frameworks, no build step, so it deploys straight to GitHub Pages and anyone can edit it.
- Rendering on `<canvas>`. The sand simulation updates a typed array and draws it via `ImageData`.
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
js/sand.js          Sand Buckets game
js/levels.js        level list (photos, notes, difficulty)
photos/             her photos (resized to about 800px before committing)
tools/preview.html  dev-only tuning page (not built yet)
dev-server.mjs      local test server: `node dev-server.mjs`, then http://localhost:8123
DESIGN.md           this file
```

**Testing:** add `?all` to the URL to unlock every level. `window.__game` holds the running game in the console.

**Implementation notes:**
- Spool Loop builds its supply by peeling the picture from the outside in, so spools come roughly in the order their colours become reachable; `shuffle` controls how far they're mixed up. Laps speed up 1.7x once less than 8% of pixels remain.
- Sand Buckets never starts with a top-row bucket sitting under matching sand, so nothing drains before the first move. The grid is filled by an exact-cover search; big colours are split into more buckets so the grid can always be filled.
- Every Sand Buckets layout is checked by a solver (`checkSolvable` in `js/sand.js`) before it's used. It runs the real sand rules at full resolution, treating the game as turn-based (sand settles fully after each one-cell move). Layouts it can't clear within 30,000 search steps are thrown away; after 25 failures it adds an empty cell. `tools/sand-solver.js` reports the result for every sand level (run it from the browser console).
- Known gap: the real game is real-time with random sand slumping, so it can differ slightly from the solver's turn-based run. Undo and Restart cover the rare case where that matters. Found in playtesting: this really happens (a move the solver liked dead-ended live), and long solutions come from sand settling in 45° slopes that strand grains. Planned fix: deterministic sand, drain only on release, flatter sand, roomier boards, stuck detection and a Hint button.
- Sand `difficulty.spread` (default 1): how far a falling grain may slide sideways, so higher values give flatter piles. Deck the Halls uses 6 on a 4×4 board as a stop-gap easy level.
- Spool Loop look: the picture is drawn as knitted V stitches (pre-rendered sprite per colour, stamped into an offscreen layer; removing one repairs the overlapping neighbours). The rail is a stitched felt band with real quarter-circle corners; spools ride it by arc length and turn with it. Spools start empty (bare wood with painted end caps and a colour badge) and collect yarn: each shot unravels a stitch and the strand reels into the spool, which winds fuller as its number counts down, then flies off when full. Also: a rail capacity meter, launch and park hop animations, supply rows sliding forward, slots pulsing red when almost full, a board shake on losing, and yarn confetti on winning. `lapTime` default is now 6.2 s.
- Similar colours (closer than 45 RGB units) are merged by the converter so every colour is easy to tell apart. Small details can disappear, so pick photos with big clear shapes or raise `colors`.

## Privacy note

A GitHub Pages site is public: anyone with the link can see the photos and notes, and on a public repo anyone can browse them. Keep that in mind when choosing photos and notes. Options: use an obscure repo name and accept that it's link-only, or keep the photos out of the repo until the last moment.

## Open questions

- Game name and title screen text.
- Final list of photos, plus a note for each.
- The finale photo and Christmas message.
