import { pailRoutes, PAIL_LAP_TICKS } from './pail-routes.js';

// Everything personal lives here: titles, photos, notes and difficulty.
// photo: a path like "photos/dog-beach.jpg", or "dummy:<name>" for a placeholder drawing
//        (dummy names: dog, tree, house, cat, snowman).
// size:  picture resolution (N x N pixels).  colors: how many colours to reduce to.
//
// Spool Loop difficulty:   spoolSize [min, max] ammo, links (pairs), hidden ("?" spools),
//                          shuffle (how out-of-order spools come), slots (waiting slots), lapTime (seconds),
//                          frozen (iced spools that melt one per spool sent out), knots (stitches needing two strands)
// Sand Catch difficulty:   slots (open pails), pace (playback multiplier), tweaks (how many pails get merged or
//                          offered early, i.e. harder; default 6), maxCap (biggest pail), spread,
//                          lapTime (seconds per belt lap, 5.5), sandSpeed (sand steps per second, 21),
//                          reach (columns either side of a pail it catches from, 2),
//                          rocks (ledges with an optional fourth value for the pail color that breaks them), wet (damp patches that stick
//                          together and drop as one clump)
// Color Sweep difficulty:  slack (spare brushes on top of the tightest route found, default 0),
//                          tries (how hard the deal maker looks for a short route, 300).
//                          stones (pixels that never go and block lanes), ice (pixels needing two sweeps).
//                          Keep size small (16-24): every pixel is a lane cell.
// Sand Buckets difficulty (old, unused): waves (how many puzzle sets), gridW, gridH (bucket grid), empty (free
//                          cells to slide into), buckets [min, max] per set, par [min, max] drags
//                          wanted for the first set (+1 each later set), spread (how flat sand slumps)

export const GAME_TITLE = 'Puzzle Cottage';

const YARN_SLOTS = 5;
const SAND_SLOTS = 5;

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
    difficulty: { slots: 4, tweaks: 4 },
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
const yarn = (id, title, art, difficulty = {}, extra = {}) => ({
  id, title, game: 'spool', pixelArt: 'art/puzzles/' + art + '.png',
  difficulty: { spoolSize: [45, 125], lapTime: 4.6, shuffle: 2, slots: YARN_SLOTS, ...difficulty }, ...extra,
});
// Broad bands of colour on Movie and Lavender still leave room to plan with four slots.
const sand = (id, title, art, { slots = SAND_SLOTS, ...extra } = {}) => ({
  id, title, game: 'catch', pixelArt: 'art/puzzles/' + art + '.png',
  difficulty: { slots, pace: 1.4, paceReferenceSize: 32, lapTicks: PAIL_LAP_TICKS, route: pailRoutes[art] }, ...extra,
});
const sweep = (id, title, art, slack, extra = {}) => ({
  id, title, game: 'sweep', pixelArt: 'art/puzzles/' + art + '.png',
  difficulty: { slack }, ...extra,
});

// IDs are the original zero-based save keys and deal seeds. Keep them stable when reordering.
export const LEVELS = [
  yarn(0, 'Christmas Tree', 'snow', { spoolSize: [20, 36], shuffle: 1 }, {
    photo: 'art/Bear-and-Pico/our-christmas-tree.webp',
    chapter: 'A little Christmas',
    lesson: ['Yarn', 'Tap a front spool that matches the edge of the picture. If it comes back with yarn left, tap it again when more of its color shows.'],
    note: 'The ideal Christmas tree.',
  }),
  sweep(1, 'Liquid Gold', 'cider', 9, {
    photo: 'art/Bear-and-Pico/liquid-gold.webp',
    lesson: ['Color Sweep', 'Pick a brush and swipe across the picture. Each row clears matching squares until another color gets in the way. Try another edge to reach behind it.'],
    note: 'A nice cup of warm cider from Blindwood.',
  }),
  sand(2, 'Just Because', 'flowers', {
    photo: 'art/Bear-and-Pico/just-because.webp',
    lesson: ['Sand Catch', 'Tap a front pail that matches the sand along the bottom. Each pail rides until it fills. Leave room for the next color.'],
    note: 'I’ve yet to get you real roses, so please accept these virtual ones.',
  }),
  yarn(3, 'Christmas Tree 2', 'tinsel', { spoolSize: [40, 110], shuffle: 1 }, {
    seed: 6, // Snow in the first drawer and tree shadow in the second.
    photo: 'art/Bear-and-Pico/apparently-too-much.webp',
    note: 'The actual ideal Christmas tree.',
  }),
  sand(4, 'Silent Night', 'chaos', {
    seed: 1,
    photo: 'art/Bear-and-Pico/silent-night.webp',
    note: 'Fine, you win. The dogs probably would’ve gone ham on the ornaments anyway.',
  }),

  yarn(30, 'One Last Noodle', 'spaghetti', { spoolSize: [40, 108], shuffle: 1 }, {
    seed: 4, chapter: 'Love, according to Hollywood', photo: 'art/Bear-and-Pico/one-last-noodle.webp',
    note: 'Bear and Pico in Lady and the Tramp.',
  }),
  sand(32, 'Out on the Lake', 'swans', {
    seed: 6, // A bottom-color-first strategy clears this early deal.
    photo: 'art/Bear-and-Pico/willow-lake.webp',
    note: 'Bear and Pico in The Notebook.',
  }),
  yarn(31, 'I’m Flying', 'bow', { spoolSize: [45, 116], shuffle: 1, links: 1 }, {
    photo: 'art/Bear-and-Pico/im-flying.webp',
    lesson: ['Linked spools', 'Tap either spool at the front to send both. They ride together and need two parking spots until both are empty.'],
    seed: 494,
    note: 'Bear and Pico in Titanic.',
  }),

  yarn(5, 'First Date', 'ramen', { slots: 4, spoolSize: [36, 100], shuffle: 15, links: 1 }, {
    seed: 47595,
    chapter: 'How it all started', photo: 'art/Bear-and-Pico/taishoken-for-two.webp',
    note: 'Bear and Pico having ramen at Taishoken, where we first met.',
  }),
  // A tight 13-swipe deal. The largest available sweep can waste a scarce brush.
  sweep(6, 'Second Date', 'spin', 0, {
    photo: 'art/Bear-and-Pico/second-date.webp',
    seed: 55437, note: 'We have yet to break our tie in ping pong.',
  }),
  sand(7, 'Third Date', 'movie', {
    seed: 63364,
    slots: 4,
    photo: 'art/Bear-and-Pico/third-date.webp',
    note: 'Bear and Pico watching Rental Family, one of the few movies you didn’t Wikipedia first.',
  }),
  sweep(8, 'Above the Clouds', 'tower', 5, {
    seed: 71276, // Keep the first stone lesson forgiving with one fewer spare brush.
    photo: 'art/Bear-and-Pico/above-the-clouds.webp',
    stones: [[11, 7, 2], [11, 13, 2]],
    lesson: ['Stone blocks', 'The two dark bands on the tower stop your brush. Swipe from the other side to clear the squares behind them. The stones can stay.'],
    note: 'The Salesforce Tower. I know how much you love this building.',
  }),

  yarn(9, 'Down on the Farm', 'gothic-denim', { spoolSize: [36, 100], shuffle: 18, links: 2 }, {
    seed: 79820, chapter: 'The museum of Bear & Pico', photo: 'art/Bear-and-Pico/american-gothic.png',
    note: 'Bear and Pico in American Gothic by Grant Wood.',
  }),
  sand(10, 'A Bad Day', 'scream', {
    seed: 87111,
    photo: 'art/Bear-and-Pico/the-scream.webp',
    rocks: [[13, 35, 15, 2]],
    lesson: ['Rock ledges', 'Send the dark pail first to clear sand under the ledge. Then fill a brown pail to match the gem and break the rock.'],
    note: 'Bear and Pico in The Scream by Edvard Munch.',
  }),
  sweep(11, 'Something Shiny', 'pearl', 5, {
    photo: 'art/Bear-and-Pico/pearl-earring.webp',
    stones: [[15, 12], [16, 13], [16, 14]],
    note: 'Bear and Pico in Girl with a Pearl Earring by Johannes Vermeer.',
  }),
  sand(12, 'Surf’s Up', 'wave', {
    photo: 'art/Bear-and-Pico/the-great-wave.webp',
    rocks: [[3, 34, 14, 2], [22, 30, 15, 3]],
    note: 'Bear and Pico in The Great Wave off Kanagawa by Hokusai.',
  }),
  sweep(13, 'Deep Thoughts', 'thinker', 2, {
    photo: 'art/Bear-and-Pico/the-thinker.webp',
    stones: [[4, 20, 3], [10, 20, 4], [17, 20, 3]],
    note: 'Bear and Pico as The Thinker by Auguste Rodin.',
  }),
  yarn(14, 'All In', 'poker', { slots: 4, shuffle: 18, links: 2 }, {
    seed: 119415, photo: 'art/Bear-and-Pico/poker-night.webp',
    note: 'Bear and Pico in Dogs Playing Poker by Cassius Marcellus Coolidge.',
  }),
  sand(15, 'Row, Row, Row', 'delaware', {
    photo: 'art/Bear-and-Pico/crossing-the-delaware.webp',
    rocks: [[3, 34, 14, 4], [21, 31, 16, 3]],
    note: 'Bear and Pico in Washington Crossing the Delaware by Emanuel Leutze.',
  }),
  yarn(16, 'Reaching Out', 'biscuit', { slots: 4, shuffle: 16, spoolSize: [36, 100], links: 2, hidden: 3 }, {
    seed: 135239, photo: 'art/Bear-and-Pico/creation-of-the-biscuit.png',
    lesson: ['Mystery spools', 'A question mark hides the yarn color. Send the spool in front to reveal it.'],
    note: 'Bear and Pico in The Creation of Adam by Michelangelo.',
  }),

  sweep(17, 'Omakase', 'nigiri', 8, {
    photo: 'art/Bear-and-Pico/omakase.webp',
    chapter: 'A few of your favorite things',
    ice: [[5, 5, 2], [13, 5, 2], [5, 15, 2], [13, 15, 2]],
    lesson: ['On ice', 'Look for the glassy squares on the nigiri. One matching swipe cracks the ice. A second clears the color underneath.'],
    note: 'Some sushi, because I know it’s your favorite food.',
  }),
  yarn(18, 'Sushi Masters', 'chefs', { slots: 4, spoolSize: [30, 78], shuffle: 9, links: 1, hidden: 4 }, {
    photo: 'art/Bear-and-Pico/sushi-masters.webp',
    seed: 150583,
    note: 'And some sushi with your dogs, because they’re cute.',
  }),
  sweep(19, 'The Meadery', 'mead', 5, {
    photo: 'art/Bear-and-Pico/the-meadery.webp',
    ice: [[6, 11], [6, 12], [15, 11], [15, 12], [8, 18, 5]],
    note: 'Just a random bottle of mead, since I’m running out of ideas.',
  }),
  sand(20, 'The Cider Mill', 'mill', {
    seed: 166301,
    photo: 'art/Bear-and-Pico/the-cider-mill.webp',
    wet: [[11, 20, 5], [12, 21, 4], [22, 20, 6], [23, 21, 4], [17, 35, 7], [17, 36, 7]],
    lesson: ['Wet sand', 'The shiny patches move together. Clear the sand supporting a clump so it can drop toward the pails.'],
    note: 'More cider with Bear and Pico.',
  }),
  sand(21, 'Lavender Fields', 'lavender', {
    slots: 4,
    photo: 'art/Bear-and-Pico/lavender-fields.webp',
    wet: [[16, 6, 5], [15, 7, 7], [15, 8, 7], [16, 9, 5]],
    note: 'A whole field of lavender.',
  }),
  sweep(22, 'A Rose for You', 'rose', 5, {
    photo: 'art/Bear-and-Pico/a-rose-for-you.webp',
    ice: [[6, 3], [7, 2, 2], [14, 6], [6, 9, 2], [15, 15, 2]],
    note: 'A rose, just because.',
  }),

  yarn(23, 'No Humans Allowed', 'drive', { slots: 4, shuffle: 18, frozen: 2 }, {
    seed: 191008,
    photo: 'art/Bear-and-Pico/no-humans-allowed.webp',
    chapter: 'The great road trip',
    lesson: ['Frozen spools', 'Send other spools around the track to melt the ice. The number counts down with each spool you launch.'],
    note: 'Bear and Pico go on a road trip.',
  }),
  sand(24, 'Dinner in Elko', 'elko', {
    photo: 'art/Bear-and-Pico/dinner-in-elko.webp',
    rocks: [[2, 30, 10, 2], [13, 27, 10, 6], [24, 30, 10, 3]],
    note: 'Bear and Pico stop for Basque food in Nevada.',
  }),
  yarn(25, 'Five-Star Stay', 'overnight', { slots: 3, shuffle: 8, frozen: 3 }, {
    seed: 206992,
    photo: 'art/Bear-and-Pico/five-star-stay.webp',
    note: 'Bear snores all night in the car.',
  }),
  sweep(26, 'A Quick Pit Stop', 'burger', 5, {
    photo: 'art/Bear-and-Pico/a-quick-pit-stop.webp',
    stones: [[3, 14, 2], [11, 14, 2]], ice: [[14, 7, 2], [17, 7, 2], [15, 12, 3]],
    note: 'A deluxe meal at Culver’s, of course.',
  }),
  sand(27, 'Finally Here', 'cabin', {
    seed: 221837,
    photo: 'art/Bear-and-Pico/finally-here.webp',
    rocks: [[2, 35, 14, 4], [17, 39, 14, 5], [32, 33, 14, 2]],
    wet: [[5, 27, 4], [5, 28, 4], [20, 27, 4], [20, 28, 4]],
    note: 'At the cabin at last.',
  }),
  sweep(28, 'Tasting Notes', 'wine', 2, {
    photo: 'art/Bear-and-Pico/tasting-notes.webp',
    stones: [[4, 21, 3], [17, 21, 3]], ice: [[3, 13, 2], [16, 13, 2], [5, 16], [18, 16]],
    note: 'Having wine in Jackson Hole.',
  }),
  sand(29, 'Starry Tetons', 'tetons', {
    photo: 'art/Bear-and-Pico/starry-tetons-landscape.webp',
    wet: [[26, 33, 7], [28, 34, 7], [26, 35, 7]],
    note: 'A starry night over the Tetons.',
  }),

  yarn(33, 'Home for Christmas', 'winter', { frozen: 1, shuffle: 1 }, {
    photo: 'art/Bear-and-Pico/home-for-christmas.webp',
    chapter: 'Merry Christmas',
    note: 'Bear and Pico, home for Christmas.',
  }),
  yarn(34, 'You and Me', 'together', { shuffle: 0, lapTime: 3.8, spoolSize: [52, 120] }, {
    photo: 'art/Bear-and-Pico/you-and-me.webp',
    note: 'My favorite adventure so far.',
  }),
];

export const FINALE = {
  title: 'Merry Christmas!',
  message: 'I made you a little game about all the things that remind me of you. ❤️',
};
