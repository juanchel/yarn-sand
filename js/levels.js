import { pailRoutes } from './pail-routes.js';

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

const YARN_SLOTS = 5;
const SAND_SLOTS = 4;

// Open ?prototypes to play these independently of the gift campaign.
export const PROTOTYPES = [
  {
    title: 'One last noodle', game: 'spool',
    pixelArt: 'art/puzzles/spaghetti.png', photo: 'art/Bear-and-Pico/spaghetti-date.png',
    difficulty: { spoolSize: [45, 140], shuffle: 1, slots: YARN_SLOTS },
  },
  {
    title: 'Divine Biscuit', game: 'spool',
    pixelArt: 'art/puzzles/biscuit.png', photo: 'art/Bear-and-Pico/creation-of-the-biscuit.png',
    difficulty: { spoolSize: [45, 140], shuffle: 1, slots: YARN_SLOTS },
  },
  {
    title: 'American Gothic', game: 'spool',
    pixelArt: 'art/puzzles/gothic.png', photo: 'art/Bear-and-Pico/american-gothic.png',
    difficulty: { spoolSize: [45, 140], shuffle: 1, slots: YARN_SLOTS },
  },
  {
    title: 'Starry Tetons', game: 'catch',
    pixelArt: 'art/puzzles/tetons.png',
    difficulty: { slots: SAND_SLOTS, tweaks: 4 },
  },
  {
    title: 'First snow', game: 'sweep',
    pixelArt: 'art/puzzles/snow.png',
    difficulty: { slack: 2 },
  },
  {
    title: 'All the trimmings', game: 'spool',
    pixelArt: 'art/puzzles/tinsel.png',
    difficulty: { spoolSize: [45, 140], shuffle: 1, slots: YARN_SLOTS },
  },
];

// Positions are [column, row] from the top left. A third number paints
// a horizontal run with that many cells. The source art stays intact for the reveal.
const yarn = (title, art, difficulty = {}, extra = {}) => ({
  title, game: 'spool', pixelArt: 'art/puzzles/' + art + '.png',
  difficulty: { spoolSize: [45, 125], lapTime: 4.6, shuffle: 2, ...difficulty, slots: YARN_SLOTS }, ...extra,
});
const sand = (title, art, extra = {}) => ({
  title, game: 'catch', pixelArt: 'art/puzzles/' + art + '.png',
  difficulty: { slots: SAND_SLOTS, route: pailRoutes[art] }, ...extra,
});
const sweep = (title, art, slack, extra = {}) => ({
  title, game: 'sweep', pixelArt: 'art/puzzles/' + art + '.png',
  difficulty: { slack }, ...extra,
});

export const LEVELS = [
  yarn('Our Christmas Tree', 'snow', { spoolSize: [20, 36], shuffle: 1 }, {
    chapter: 'A little Christmas',
    note: 'I didn’t even want a Christmas tree.',
  }),
  sweep('Liquid Gold', 'cider', 10, {
    lesson: ['Color Sweep', 'Pick a brush and swipe across the picture. Each row clears matching squares until another color gets in the way. Try another edge to reach behind it.'],
  }),
  sand('Just Because', 'flowers', {
    lesson: ['Sand Catch', 'Tap a front pail that matches the sand along the bottom. Each pail rides until it fills. Leave room for the next color.'],
  }),
  yarn('Apparently Too Much', 'tinsel', { shuffle: 1 }, {
    note: 'I suggested ONE strand of tinsel.',
  }),
  sand('Silent Night', 'chaos', { note: 'Fine. You win.' }),

  yarn('First Date', 'ramen', { shuffle: 1, links: 1 }, {
    seed: 47517,
    chapter: 'How it all started', photo: 'art/Bear-and-Pico/taishoken.png',
    lesson: ['Linked spools', 'Tap either spool at the front to send both. They ride together and need two parking spots until both are empty.'],
    note: 'Two bowls of ramen at Taishoken.',
  }),
  // A tight 13-swipe deal. The largest available sweep can waste a scarce brush.
  sweep('Second Date', 'spin', 0, { seed: 55437, note: 'Let’s call it a tie.' }),
  sand('Third Date', 'movie', { note: 'Rental Family. Two tickets, please.' }),
  sweep('Above the Clouds', 'tower', 6, {
    stones: [[11, 7, 2], [11, 13, 2]],
    lesson: ['Stone blocks', 'The two dark bands on the tower stop your brush. Swipe from the other side to clear the squares behind them. The stones can stay.'],
    note: 'I know how much you love this building.',
  }),

  yarn('American Gothic', 'gothic-denim', { shuffle: 5, links: 2 }, {
    seed: 79195, chapter: 'The museum of Bear & Pico', photo: 'art/Bear-and-Pico/american-gothic.png',
  }),
  sand('The Scream', 'scream', {
    rocks: [[4, 23, 2], [3, 29, 2], [33, 37, 2]],
    lesson: ['Rock ledges', 'Watch the sand slide around the little stone ledges along the bridge. Follow the colors that reach the bottom.'],
  }),
  sweep('The Pearl Earring', 'pearl', 8, { stones: [[15, 12], [16, 13], [16, 14]] }),
  sand('The Great Wave', 'wave', { rocks: [[16, 27, 2], [24, 27, 2], [32, 27, 2]] }),
  sweep('The Thinker', 'thinker', 3, { stones: [[4, 20, 3], [10, 20, 4], [17, 20, 3]] }),
  yarn('Poker Night', 'poker', { links: 2 }),
  sand('The Delaware', 'delaware', { rocks: [[9, 31, 2], [18, 31, 2], [27, 31, 2]] }),
  yarn('Divine Biscuit', 'biscuit', { hidden: 3 }, {
    seed: 134625, photo: 'art/Bear-and-Pico/creation-of-the-biscuit.png',
    lesson: ['Mystery spools', 'A question mark hides the yarn color. Send the spool in front to reveal it.'],
  }),

  sweep('Omakase', 'nigiri', 9, {
    chapter: 'A few of your favorite things',
    ice: [[5, 5, 2], [13, 5, 2], [5, 15, 2], [13, 15, 2]],
    lesson: ['On ice', 'Look for the glassy squares on the nigiri. One matching swipe cracks the ice. A second clears the color underneath.'],
  }),
  yarn('Sushi Masters', 'chefs', { shuffle: 5, links: 1, hidden: 4 }, { seed: 150462 }),
  sweep('The Meadery', 'mead', 6, { ice: [[6, 11], [6, 12], [15, 11], [15, 12], [8, 18, 5]] }),
  sand('The Cider Mill', 'mill', {
    wet: [[11, 20, 5], [12, 21, 4], [22, 20, 6], [23, 21, 4], [17, 35, 7], [17, 36, 7]],
    lesson: ['Wet sand', 'The shiny patches move together. Clear the sand supporting a clump so it can drop toward the pails.'],
  }),
  sand('Lavender Fields', 'lavender', { wet: [[16, 6, 5], [15, 7, 7], [15, 8, 7], [16, 9, 5]] }),
  sweep('A Rose for You', 'rose', 8, { ice: [[6, 3], [7, 2, 2], [14, 6], [6, 9, 2], [15, 15, 2]] }),

  yarn('No Humans Allowed', 'drive', { frozen: 2 }, {
    chapter: 'The great road trip',
    lesson: ['Frozen spools', 'Send other spools around the track to melt the ice. The number counts down with each spool you launch.'],
  }),
  sand('Dinner in Elko', 'elko', {
    rocks: [[6, 16, 2], [13, 16, 2], [20, 16, 2], [27, 16, 2]],
    note: 'Dinner for two at the Star Hotel.',
  }),
  yarn('Five-Star Stay', 'overnight', { frozen: 3 }, {
    note: 'A night in a rental car at a Nevada gas station. Five stars for the company.',
  }),
  sweep('A Quick Pit Stop', 'burger', 8, {
    stones: [[3, 14, 2], [11, 14, 2]], ice: [[14, 7, 2], [17, 7, 2], [15, 12, 3]],
  }),
  sand('Finally Here', 'cabin', {
    rocks: [[10, 15, 2], [14, 22], [19, 22], [33, 26]],
    wet: [[5, 27, 4], [5, 28, 4], [20, 27, 4], [20, 28, 4]],
  }),
  sweep('Tasting Notes', 'wine', 3, {
    stones: [[4, 21, 3], [17, 21, 3]], ice: [[3, 13, 2], [16, 13, 2], [5, 16], [18, 16]],
    note: 'Hints of oak, tennis ball and whatever that was on the sidewalk.',
  }),
  sand('Starry Tetons', 'tetons', {
    wet: [[26, 33, 7], [28, 34, 7], [26, 35, 7]],
  }),

  yarn('One Last Noodle', 'spaghetti', { links: 2, hidden: 3 }, {
    chapter: 'Love, according to Hollywood', photo: 'art/Bear-and-Pico/spaghetti-date.png',
  }),
  yarn('I’m Flying', 'bow', { shuffle: 5, links: 2, frozen: 2 }, { seed: 253412 }),
  sand('The Notebook', 'swans', { wet: [[13, 28, 8], [15, 29, 8]] }),

  yarn('Home for Christmas', 'winter', { frozen: 1, shuffle: 1 }, {
    chapter: 'Merry Christmas',
  }),
  yarn('You and Me', 'together', { shuffle: 0, lapTime: 3.8, spoolSize: [65, 150] }),
];

export const FINALE = {
  title: 'Merry Christmas!',
  message: 'I made you a little game about all the things that remind me of you. ❤️',
};
