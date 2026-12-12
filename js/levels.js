// Everything personal lives here: titles, photos, notes and difficulty.
// photo: a path like "photos/dog-beach.jpg", or "dummy:<name>" for a placeholder drawing
//        (dummy names: dog, tree, house, cat, snowman).
// size:  picture resolution (N x N pixels).  colors: how many colours to reduce to.
//
// Spool Loop difficulty:   spoolSize [min, max] ammo, links (pairs), hidden ("?" spools),
//                          shuffle (how out-of-order spools come), slots (waiting slots), lapTime (seconds)
// Sand Buckets difficulty: waves (how many puzzle sets), gridW, gridH (bucket grid), empty (free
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
    game: 'sand',
    photo: 'dummy:tree',
    size: 32,
    colors: 4,
    seed: 1,
    note: 'Placeholder note: a memory about this photo goes here.',
    difficulty: { waves: 1, gridW: 4, gridH: 5, empty: 5, buckets: [5, 6], par: [5, 8], spread: 2 },
  },
  {
    title: 'Home',
    game: 'spool',
    photo: 'dummy:house',
    size: 64,
    colors: 6,
    note: 'Placeholder note: a memory about this photo goes here.',
    difficulty: { spoolSize: [40, 140], links: 2, shuffle: 3 },
  },
  {
    title: 'Grumpy',
    game: 'sand',
    photo: 'dummy:cat',
    size: 40,
    colors: 5,
    note: 'Placeholder note: a memory about this photo goes here.',
    difficulty: { waves: 3, gridW: 5, gridH: 5, empty: 5, buckets: [4, 5], par: [6, 10], spread: 2 },
  },
  {
    title: 'Snow day',
    game: 'spool',
    photo: 'dummy:snowman',
    size: 64,
    colors: 5,
    note: 'Placeholder note for the final photo.',
    difficulty: { spoolSize: [40, 160], links: 3, hidden: 4, shuffle: 4 },
  },
];

export const FINALE = {
  title: 'Merry Christmas!',
  message: 'Placeholder: your Christmas message goes here.',
};
