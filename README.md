# Puzzle Cottage

A Christmas gift in 35 small phone puzzles. Bear and Pico play the leads, including as stand-ins for the couple on dates and a road trip. The tone is affectionate and a little ridiculous. Keep real photos of the couple out of the game.

## Start here on the ComfyUI computer

The public campaign opens only in the installed app. Browser visits show installation help. Localhost bypasses that screen for playtesting. Use [the installation preview](http://localhost:8123/?install) to check it locally.

1. Pull the latest `main`. Run `node dev-server.mjs` from the repository root on a trusted network. No build or package install is needed for the game.
2. Open [the unlocked level map](http://localhost:8123/?all) and select **Ad gallery**. The normal [game](http://localhost:8123/) unlocks the gallery after the last level. Use a separate browser profile for test progress.
3. Compare the [puzzle sheet](art/campaign-preview.png) with the [paintings](art/reveals-preview.webp) in level order. The [artwork folder](art/Bear-and-Pico/) contains the full-size illustrations and reference paintings.
4. The approved exports live in `ads/`. Keep ComfyUI projects and working renders outside the game directory.

## Casting and look

- **Bear** is the bigger boy, a black-and-tan German shepherd with very tall upright ears, a dark muzzle and tan brows. He is goofy. Give him an earnest job and let his tongue, ears or enthusiasm betray him.
- **Pico** is the smaller boy. Fox-red coat, cream cheeks, muzzle and chest, small pale blaze, dark eyes, pointed ears. His side-eye makes a great punchline.
- Start with [Bear’s front view](art/references/bear/front.png) and [Pico’s front view](art/references/pico/front.png). Each folder has two more angles. Frame the dogs alone when preparing video inputs, especially in Bear’s standing photo where a person is visible at the edge.
- Use [Taishoken](art/Bear-and-Pico/taishoken.png) for the pair and [Divine Biscuit](art/Bear-and-Pico/creation-of-the-biscuit.png) for Bear's comedy. Keep their sizes and markings consistent across cuts.
- Aim for warm, tactile illustration with expressive faces and clear silhouettes. Keep the subject legible on a phone. Let the museum pieces borrow the brushwork of their respective paintings.

## Rescue commercials

Completed rewarded views follow the table in order, looping from **OnlyPaws** back to **Bark & Barker**. The next video is saved locally. Closing early and watching gallery previews leave the order unchanged.

| Spot | Duration | File |
| --- | --- | --- |
| Bark & Barker | 13 s | [legal.mp4](ads/legal.mp4) |
| Eau de Chien | 12 s | [fragrance.mp4](ads/fragrance.mp4) |
| BARK Home Security | 16 s | [security.mp4](ads/security.mp4) |
| Fetchara | 14.92 s | [fetchara.mp4](ads/fetchara.mp4) |
| Bear 2028 | 15 s | [bear-2028.mp4](ads/bear-2028.mp4) |
| Pico 2028 | 15.5 s | [pico-2028.mp4](ads/pico-2028.mp4) |
| Canis X7 | 15 s | [canis-x7.mp4](ads/canis-x7.mp4) |
| K9 RAGE | 15 s | [k9-rage.mp4](ads/k9-rage.mp4) |
| Hedgehogs. Not Even Once. | 15 s | [hedgehogs.mp4](ads/hedgehogs.mp4) |
| Ancestry.dog | 15.46 s | [ancestry.mp4](ads/ancestry.mp4) |
| BarkAway | 16.21 s | [barkaway.mp4](ads/barkaway.mp4) |
| OnlyPaws | 18.54 s | [onlypaws.mp4](ads/onlypaws.mp4) |

### Wire in and test a clip

1. Export a browser-friendly MP4 (suggested H.264, yuv420p, AAC if using sound, fast start). Keep only the final compressed export in the repo. Keep raw renders, private references, workflow secrets and keys outside the served directory. Strip generation metadata before publishing.
2. Add the export to `ads/` and its matching entry to `spots` in [js/ads.js](js/ads.js). Array order sets playback order. Commit both changes together.
3. Only entries with a video appear in rotation and the gallery. Keep fallback copy for video errors. Verify motion, sound, framing and playback completion on the phone.
4. Gallery playback is for preview. To test rewards, lose level 10 (Second Date), choose the watch option, and check that closing early gives no bonus. Finish the clip and claim the reward. The existing board should resume with extra brushes. Completed rewarded views advance the rotation in local storage.

## High-resolution reveals

**All 35 levels have painted reveals.** The [puzzle sheet](art/campaign-preview.png) and the [painting sheet](art/reveals-preview.webp) follow the same order. The original `taishoken.png`, `spaghetti-date.png` and `starry-tetons.png` remain available as references.

For replacement art, match the puzzle’s broad shapes and color placement so the crossfade feels natural. The current paintings are 1254 × 1254 pixels. Save clean square exports under `art/Bear-and-Pico/`. Set `photo` in [js/levels.js](js/levels.js) in the fourth argument for Yarn and Sweep or the third for Sand. Check the win transition and the completed map thumbnail, then refresh the painting sheet.

| Level | Puzzle | Painting | Scene |
| --- | --- | --- | --- |
| 1 | [snow](art/puzzles/snow.png) | [Our Christmas Tree](art/Bear-and-Pico/our-christmas-tree.webp) | A simple snowy white tree, entirely bare. No star, ornament or tinsel. |
| 2 | [cider](art/puzzles/cider.png) | [Liquid Gold](art/Bear-and-Pico/liquid-gold.webp) | Glowing apple cider, red apple, East Bay Blindwood inspiration. |
| 3 | [flowers](art/puzzles/flowers.png) | [Just Because](art/Bear-and-Pico/just-because.webp) | One lush red rose surrounded by lavender. |
| 4 | [tinsel](art/puzzles/tinsel.png) | [Apparently Too Much](art/Bear-and-Pico/apparently-too-much.webp) | The extravagant counterproposal. Ornaments, top star and spiraling tinsel. |
| 5 | [chaos](art/puzzles/chaos.png) | [Silent Night](art/Bear-and-Pico/silent-night.webp) | Two guilty faces tangled in Christmas decorations. |
| 6 | [spaghetti](art/puzzles/spaghetti.png) | [One Last Noodle](art/Bear-and-Pico/one-last-noodle.webp) | Bear and Pico sharing a strand of spaghetti by the water. |
| 7 | [swans](art/puzzles/swans.png) | [The Notebook](art/Bear-and-Pico/willow-lake.webp) | Bear and Pico in a wooden boat with swans under the willows. |
| 8 | [bow](art/puzzles/bow.png) | [I’m Flying](art/Bear-and-Pico/im-flying.webp) | Dogs at the bow of an ocean liner, ears in the wind. |
| 9 | [ramen](art/puzzles/ramen.png) | [First Date](art/Bear-and-Pico/taishoken-for-two.webp) | Bear and Pico with two bowls of ramen at Taishoken. |
| 10 | [spin](art/puzzles/spin.png) | [Second Date](art/Bear-and-Pico/second-date.webp) | Private ping-pong room at SPIN SF. Tie score. |
| 11 | [movie](art/puzzles/movie.png) | [Third Date](art/Bear-and-Pico/third-date.webp) | The two dogs in theater seats, popcorn, a little heart on screen. |
| 12 | [tower](art/puzzles/tower.png) | [Above the Clouds](art/Bear-and-Pico/above-the-clouds.webp) | Salesforce Tower towering absurdly high above the fog at sunset. |
| 13 | [gothic-denim](art/puzzles/gothic-denim.png) | [American Gothic](art/Bear-and-Pico/american-gothic.png) | Pico and Bear in denim in front of the farmhouse. |
| 14 | [scream](art/puzzles/scream.png) | [The Scream](art/Bear-and-Pico/the-scream.webp) | Bear's exaggerated open-mouthed Scream on the bridge. |
| 15 | [pearl](art/puzzles/pearl.png) | [The Pearl Earring](art/Bear-and-Pico/pearl-earring.webp) | Pico in blue and gold with a single pearl earring. |
| 16 | [wave](art/puzzles/wave.png) | [The Great Wave](art/Bear-and-Pico/the-great-wave.webp) | Tiny boat with both dogs beneath the Great Wave. |
| 17 | [thinker](art/puzzles/thinker.png) | [The Thinker](art/Bear-and-Pico/the-thinker.webp) | Bear resting his muzzle on one paw. |
| 18 | [poker](art/puzzles/poker.png) | [Poker Night](art/Bear-and-Pico/poker-night.webp) | Both dogs in sunglasses holding spectacularly bad hands. |
| 19 | [delaware](art/puzzles/delaware.png) | [The Delaware](art/Bear-and-Pico/crossing-the-delaware.webp) | Bear and Pico crossing the river in a rowboat. |
| 20 | [biscuit](art/puzzles/biscuit.png) | [Divine Biscuit](art/Bear-and-Pico/creation-of-the-biscuit.png) | Pico reaching out of the clouds with a biscuit for Bear. |
| 21 | [nigiri](art/puzzles/nigiri.png) | [Omakase](art/Bear-and-Pico/omakase.webp) | Chef's choice assortment of different nigiri on a dark tray. |
| 22 | [chefs](art/puzzles/chefs.png) | [Sushi Masters](art/Bear-and-Pico/sushi-masters.webp) | Bear and Pico run the sushi counter. |
| 23 | [mead](art/puzzles/mead.png) | [The Meadery](art/Bear-and-Pico/the-meadery.webp) | Golden mead jug and honey. |
| 24 | [mill](art/puzzles/mill.png) | [The Cider Mill](art/Bear-and-Pico/the-cider-mill.webp) | Dogs at an apple press surrounded by apples. |
| 25 | [lavender](art/puzzles/lavender.png) | [Lavender Fields](art/Bear-and-Pico/lavender-fields.webp) | Rows of lavender receding toward the sunset. |
| 26 | [rose](art/puzzles/rose.png) | [A Rose for You](art/Bear-and-Pico/a-rose-for-you.webp) | One deep red rose against dark foliage. |
| 27 | [drive](art/puzzles/drive.png) | [No Humans Allowed](art/Bear-and-Pico/no-humans-allowed.webp) | Dogs take a rented sedan on a fall road trip. |
| 28 | [elko](art/puzzles/elko.png) | [Dinner in Elko](art/Bear-and-Pico/dinner-in-elko.webp) | Star Hotel, the Basque dinner stop in Elko, Nevada. |
| 29 | [overnight](art/puzzles/overnight.png) | [Five-Star Stay](art/Bear-and-Pico/five-star-stay.webp) | Both asleep in the sedan at a Nevada gas station under the moon. |
| 30 | [burger](art/puzzles/burger.png) | [A Quick Pit Stop](art/Bear-and-Pico/a-quick-pit-stop.webp) | Culver's burger break. |
| 31 | [cabin](art/puzzles/cabin.png) | [Finally Here](art/Bear-and-Pico/finally-here.webp) | Dogs facing a low wooden cabin with wide front windows in golden Wyoming sagebrush. |
| 32 | [wine](art/puzzles/wine.png) | [Tasting Notes](art/Bear-and-Pico/tasting-notes.webp) | Two glasses above Jackson Town Square, antler arch below. |
| 33 | [tetons](art/puzzles/tetons.png) | [Starry Tetons](art/Bear-and-Pico/starry-tetons-landscape.webp) | The Teton range beneath a swirling night sky. |
| 34 | [winter](art/puzzles/winter.png) | [Home for Christmas](art/Bear-and-Pico/home-for-christmas.webp) | Snowy cabin glowing from within on Christmas night. |
| 35 | [together](art/puzzles/together.png) | [You and Me](art/Bear-and-Pico/you-and-me.webp) | Both dogs from behind, leaning together before the sunset mountains. |

## Keep gameplay stable during art production

The main campaign lives in `LEVELS`. The separate `PROTOTYPES` array, older design notes and experimental pages are historical. Keep each level’s numeric ID fixed when reordering. Existing saves, history entries and default deal seeds use that ID. The map follows array order. Yarn defaults to five parking spots. First Date, All In, Reaching Out, Sushi Masters and No Humans Allowed use four. Five-Star Stay uses three. Sand has five belt slots except on Third Date (11) and Lavender Fields (25), which use four. Harder boards use more colors and mechanics. Level 10 is deliberately challenging to introduce rescue ads. Yarn rescues add two spots, Sand gets magnet pails and Sweep gets extra brushes.

The PNGs under `art/puzzles/` are playable data. Never overwrite them with high-resolution exports. Palette order, obstacle coordinates and the precomputed Sand solutions in `js/pail-routes.js` depend on them. Adjust Sand speed with `pace` to preserve the 116 simulation ticks per lap. Recheck solvability after changing slot counts or game rules. For a reveal-only change, leave the board and its settings alone.
