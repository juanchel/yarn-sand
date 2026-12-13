# Yarn & Sand

A Christmas gift in 35 small phone puzzles. Bear and Pico play the leads, including as stand-ins for the couple on dates and a road trip. The tone is affectionate and a little ridiculous. Keep real photos of the couple out of the game.

## Start here on the ComfyUI computer

1. Pull the latest `main`. Run `node dev-server.mjs` from the repository root on a trusted network. No build or package install is needed for the game.
2. Open [the unlocked level map](http://localhost:8123/?all) and select **Ad gallery**. The normal [game](http://localhost:8123/) unlocks the gallery after the last level. Use a separate browser profile for test progress.
3. Look at the [campaign sheet](art/campaign-preview.png) and the [painted references](art/Bear-and-Pico/). The sheet shows the actual puzzle compositions in order.
4. For the first video test, try **Bark & Barker**. Make one short clip with MiniMax H3 using the local ComfyUI setup, then check it in the gallery and after a loss before producing the rest. Inspect the installed workflow and nodes on that machine. This checkout contains no ComfyUI workflow, model weights, credentials or finished clips.

**Prompt to resume with a coding assistant**

> Read README.md, js/ads.js and js/levels.js. Inspect the existing local ComfyUI setup with me. Help me produce the first MiniMax H3 rescue ad for Bear and Pico, using the original photos in art/references/ for likeness, the paintings for style and the Bark & Barker brief. Show me a test before batching. Preserve campaign mechanics and keep private inputs and credentials out of Git.

## Casting and look

- **Bear** is the bigger boy, a black-and-tan German shepherd with very tall upright ears, a dark muzzle and tan brows. He is goofy. Give him an earnest job and let his tongue, ears or enthusiasm betray him.
- **Pico** is the smaller boy. Fox-red coat, cream cheeks, muzzle and chest, small pale blaze, dark eyes, pointed ears. His side-eye makes a great punchline.
- Start with [Bear’s front view](art/references/bear/front.png) and [Pico’s front view](art/references/pico/front.png). Each folder has two more angles. Frame the dogs alone when preparing video inputs, especially in Bear’s standing photo where a person is visible at the edge.
- Use [Taishoken](art/Bear-and-Pico/taishoken.png) for the pair and [Divine Biscuit](art/Bear-and-Pico/creation-of-the-biscuit.png) for Bear's comedy. Keep their sizes and markings consistent across cuts.
- Aim for warm, tactile illustration with expressive faces and clear silhouettes. Keep the subject legible on a phone. Let the museum pieces borrow the brushwork of their respective paintings.

## Six fictional commercials

The existing names, copy and end tags live in [js/ads.js](js/ads.js). These shot ideas and filenames are suggestions. Start with a short portrait clip, roughly 6–10 seconds. Keep faces centered, use one clear gag, and add crisp captions in post so the joke works muted. The game supplies the countdown, close button and reward UI.

| Spot | Suggested action | File under ads/ |
| --- | --- | --- |
| Bark & Barker | Solemn Pico faces the camera from a law desk. Bear drops a leash on the evidence pile and it all slides off. End on “Denied a walk?” and the phone number from the script. | legal.mp4 |
| Teton Realty | Pico gives a Wyoming cabin tour. Bear proudly opens the door to a room filled with dog beds. | realty.mp4 |
| Elko After Dark | Bear pushes one stick across green felt. Pico slides back a comically large pile of sticks. | elko.mp4 |
| Flock & Co. | A fully decorated tree spins as the boys pull one strand. Cut to a pristine white tree and two very pleased dogs. | flock.mp4 |
| Eau de Chien | Slow-motion wet fur in luxury perfume lighting. Cut wide to the soaked couch and Pico's stare. | fragrance.mp4 |
| The Ribbon Outlet | Pico orders one ribbon. Bear opens a carton and an avalanche of tinsel buries the desk. | ribbon.mp4 |

The tree ads are opposing sales pitches. The actual tree was plain white. Even a little tinsel was “too much.”

### Wire in and test a clip

1. Export a browser-friendly MP4 (suggested H.264, yuv420p, AAC if using sound, fast start). Keep only the final compressed export in the repo. Keep raw renders, private references, workflow secrets and keys outside the served directory. Strip generation metadata before publishing.
2. Create `ads/` at the project root. Save `ads/legal.mp4` and add `src: 'ads/legal.mp4',` inside the existing Bark & Barker object in `spots`. Keep its copy for fallback. Commit the file and matching source change together.
3. With zero configured videos the six cards play for six seconds each. **Once one src is set, only entries with src appear in rotation and the gallery.** A video load error can fall back to a card. Verify actual motion, audio, framing, end and return on the phone.
4. Gallery playback is for preview. To test rewards, lose level 7 (Second Date), choose the watch option, and check that closing early gives no bonus. Finish the clip and claim the reward. The existing board should resume with extra brushes. Completed rewarded views advance the rotation in local storage.

## High-resolution reveals

**4 of 35 are wired.** The 31 open entries below use their pixel art until an illustration is added. The fifth painted file, `starry-tetons.png`, includes the dogs. Keep it as a style reference. Level 30 should be a landscape with **no dogs**.

Make square illustrations. The four existing ones are 1254 × 1254. Match the broad shapes and color placement of the corresponding puzzle so the crossfade feels intentional. The reveal can use full color. Save a clean web export under `art/Bear-and-Pico/` and add a `photo` path in the campaign's `LEVELS` array in [js/levels.js](js/levels.js). For Yarn this goes in the fourth argument, Sand the third and Sweep the fourth. Preserve existing notes, seeds and layouts. Check the map thumbnail and the win transition in [js/main.js](js/main.js).

| Level | Puzzle file stem | Reveal brief |
| --- | --- | --- |
| 1 | snow | A simple snowy white tree, entirely bare. No star, ornament or tinsel. |
| 2 | cider | Glowing apple cider, red apple, East Bay Blindwood inspiration. |
| 3 | flowers | One lush red rose surrounded by lavender. |
| 4 | tinsel | The extravagant counterproposal. Ornaments, top star and spiraling tinsel. |
| 5 | chaos | Two guilty faces tangled in Christmas decorations. |
| 6 | ramen | Ready · Taishoken ramen date. |
| 7 | spin | Private ping-pong room at SPIN SF. Tie score. |
| 8 | movie | The two dogs in theater seats, popcorn, a little heart on screen. |
| 9 | tower | Salesforce Tower towering absurdly high above the fog at sunset. |
| 10 | gothic-denim | Ready · American Gothic. |
| 11 | scream | Bear's exaggerated open-mouthed Scream on the bridge. |
| 12 | pearl | Pico looks over his shoulder in a blue wrap and pearl. |
| 13 | wave | Tiny boat with both dogs beneath the Great Wave. |
| 14 | thinker | Bear in a contemplative sculptural pose. |
| 15 | poker | Both dogs in sunglasses holding spectacularly bad hands. |
| 16 | delaware | Bear leads the crossing with Pico in the boat. |
| 17 | biscuit | Ready · Divine Biscuit. |
| 18 | nigiri | Chef's choice assortment of different nigiri on a dark tray. |
| 19 | chefs | Bear and Pico run the sushi counter. |
| 20 | mead | Golden mead jug and honey. |
| 21 | mill | Dogs at an apple press surrounded by apples. |
| 22 | lavender | Rows of lavender receding toward the sunset. |
| 23 | rose | One deep red rose against dark foliage. |
| 24 | drive | Dogs take a rented sedan on a fall road trip. |
| 25 | elko | Star Hotel, the Basque dinner stop in Elko, Nevada. |
| 26 | overnight | Both asleep in the sedan at a Nevada gas station under the moon. |
| 27 | burger | Culver's burger break. |
| 28 | cabin | Dogs facing a low wooden cabin with wide front windows in golden Wyoming sagebrush. |
| 29 | wine | Two glasses above Jackson Town Square, antler arch below. |
| 30 | tetons | Starry Night sky over the jagged Tetons. Landscape only. |
| 31 | spaghetti | Ready · One Last Noodle. |
| 32 | bow | Dogs at the bow of an ocean liner, ears in the wind. |
| 33 | swans | Dogs in a rowboat among swans and hanging trees. |
| 34 | winter | Snowy cabin glowing from within on Christmas night. |
| 35 | together | Both dogs from behind, leaning together before the sunset mountains. |

## Keep gameplay stable during art production

The main campaign lives in `LEVELS`. The separate `PROTOTYPES` array, older design notes and experimental pages are historical. Preserve the level order because progress uses indices. Yarn starts with five parking spots and Sand with four belt slots throughout. Harder boards use more colors and mechanics. Level 7 is deliberately challenging to introduce rescue ads. Yarn rescues add two spots, Sand gets magnet pails and Sweep gets extra brushes.

The PNGs under `art/puzzles/` are playable data. Never overwrite them with high-resolution exports. Palette order, obstacle coordinates and the precomputed four-slot Sand solutions in `js/pail-routes.js` depend on them. If changing gameplay later, recheck solvability. For a reveal-only change, leave the board and its settings alone.
