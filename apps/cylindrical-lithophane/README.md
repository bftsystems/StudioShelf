# LithophaneGlow

Turn photos into something that glows: a box, a lantern, a cylinder or a flat panel for a 3D printer. [Open it](https://bftsystems.github.io/StudioShelf/apps/cylindrical-lithophane/index.html).

## Make one

1. **Pick a shape** and its size. A box or lantern can be **one piece** or a frame with **slide-in panels**.
2. **Choose the sides.** Tap a side in the small plan or in the 3D preview. Each one can be a photo, solid or open. In one piece, open sides have to be next to each other. With slide-in panels any side can be open.
3. **Add your photos.** Give every side its own, or run one photo around the whole shape. Drag to move it, pinch or scroll to zoom.
4. **Make it a lamp**, if you like. The base has a pocket or a hole for the light, a slot for its cable and a lip that holds the shade. The lid drops into the top. A panel gets a stand.
5. **Download.** One part comes as an STL file, several come together in a ZIP.

Your photos and settings stay on this device. **Start over** clears them.

## Slide-in panels

The frame has a grooved post at every corner. The panels drop in from above, and the top ring or lid keeps them there. **Take it apart**, the first button on the preview, shows how it goes together.

To swap a photo, lift off the top, pull out that panel and print a new one. It fits as long as the sizes, the thickest wall, the frame and the fit gap are the same as before. The file names carry the size of the lamp, for example `Beach-box-100x100x120-front-panel.stl`.

## Print it

- Print the shade or the panels standing up in white, with 100% infill and layers of 0.12 mm or less. The rim slopes at 45 degrees, so it needs no supports. Panels are thin, so give them a brim.
- The frame, top ring, base, lid and stand can be any color. They come the right way up and need no supports either.
- The parts have a gap of 0.3 mm. If they come out tight, raise **Fit gap**.
- Use an LED light that stays cool. No candles or hot bulbs: printed plastic softens and can burn.

The weights assume solid PLA. The shapes have been checked as files, but nothing here has been test-printed.

## For developers

No build step. `shapes.js` makes the solids and files, `view.js` draws them, `studio.js` runs the page and `sample.js` draws the sample picture. `node apps/cylindrical-lithophane/checks.mjs` builds about 450 parts and checks that each is one sealed solid of the right size, and that slide-in panels go in and stay in without touching the frame.
