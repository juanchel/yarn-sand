// Everything personal lives here: titles, photos, notes and difficulty.
// photo: a path like "photos/dog-beach.jpg", or "dummy:<name>" for a placeholder drawing
//        (dummy names: dog, tree, house, cat, snowman).
// size:  picture resolution (N x N pixels).  colors: how many colours to reduce to.
//
// Spool Loop difficulty:   spoolSize [min, max] ammo, links (pairs), hidden ("?" spools),
//                          shuffle (how out-of-order spools come), slots (waiting slots), lapTime (seconds),
//                          frozen (iced spools that melt one per spool sent out), knots (stitches needing two strands)
// Sand Catch difficulty:   slots (open pails, default 4), tweaks (how many pails get merged or
//                          offered early, i.e. harder; default 6), maxCap (biggest pail), spread,
//                          lapTime (seconds per belt lap, 5.5), sandSpeed (sand steps per second, 21),
//                          reach (columns either side of a pail it catches from, 2),
//                          rocks (little ledges of rock in the picture), wet (damp patches that stick
//                          together and drop as one clump)
// Color Sweep difficulty:  slack (spare brushes on top of the tightest route found, default 0),
//                          tries (how hard the deal maker looks for a short route, 300).
//                          stones (pixels that never go and block lanes), ice (pixels needing two sweeps).
//                          Keep size small (16-24): every pixel is a lane cell.
// Sand Buckets difficulty (old, unused): waves (how many puzzle sets), gridW, gridH (bucket grid), empty (free
//                          cells to slide into), buckets [min, max] per set, par [min, max] drags
//                          wanted for the first set (+1 each later set), spread (how flat sand slumps)

export const GAME_TITLE = 'Yarn & Sand';
export const SUBTITLE = 'A little puzzle game, made just for you.';

export const LEVELS = [
  {
    title: 'Good boy',
    game: 'spool',
    photo: 'dummy:dog',
    size: 40,
    colors: 5,
    note: 'Placeholder note: a memory about this photo goes here.',
    difficulty: { spoolSize: [20, 70], shuffle: 1 },
  },
  {
    title: 'Deck the halls',
    game: 'catch',
    photo: 'dummy:tree',
    size: 32,
    colors: 5,
    seed: 3,
    note: 'Placeholder note: a memory about this photo goes here.',
    difficulty: { slots: 4, tweaks: 5, wet: 3 },
  },
  {
    title: 'Snowed in',
    game: 'sweep',
    photo: 'dummy:snowman',
    size: 16,
    colors: 4,
    note: 'Placeholder note: a memory about this photo goes here.',
    difficulty: { ice: 6 },
  },

  {
    title: 'Home',
    game: 'spool',
    photo: 'dummy:house',
    size: 64,
    colors: 6,
    note: 'Placeholder note: a memory about this photo goes here.',
    difficulty: { spoolSize: [40, 140], links: 2, shuffle: 3, frozen: 2, knots: 12 },
  },
  {
    title: 'Grumpy',
    game: 'catch',
    photo: 'dummy:cat',
    size: 32,
    colors: 5,
    note: 'Placeholder note: a memory about this photo goes here.',
    seed: 1,
    difficulty: { slots: 4, tweaks: 8, rocks: 5 },
  },
  {
    title: 'Fetch!',
    game: 'sweep',
    photo: 'dummy:dog',
    size: 20,
    colors: 5,
    note: 'Placeholder note: a memory about this photo goes here.',
    difficulty: { stones: 7, ice: 6 },
  },

  {
    title: 'Snow day',
    game: 'spool',
    photo: 'dummy:snowman',
    size: 64,
    colors: 5,
    note: 'Placeholder note for the final photo.',
    difficulty: { spoolSize: [40, 160], links: 3, hidden: 4, shuffle: 4, frozen: 2, knots: 24 },
  },
];

export const FINALE = {
  title: 'Merry Christmas!',
  message: 'Placeholder: your Christmas message goes here.',
};
