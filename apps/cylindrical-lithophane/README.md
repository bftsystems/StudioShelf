# Lithophane Studio

Turn photos into something that glows: a box, a lantern, a cylinder or a flat panel for a 3D printer. [Open it](https://bftsystems.github.io/StudioShelf/apps/cylindrical-lithophane/index.html).

## Make one

1. **Pick a shape** and its size.
2. **Choose the sides.** Tap a side in the small plan or in the 3D preview. Each one can be a photo, solid or open. Open sides have to be next to each other so the shade stays in one piece.
3. **Add your photos.** Give every side its own, or run one photo around the whole shape. Drag to move it, pinch or scroll to zoom.
4. **Make it a lamp**, if you like. The base has a pocket or a hole for the light, a slot for its cable and a lip that holds the shade. The lid drops into the top. A panel gets a stand.
5. **Download.** One part comes as an STL file, several come together in a ZIP.

Your photos and settings stay on this device. **Start over** clears them.

## Print it

- Print the shade standing up in white, with 100% infill and layers of 0.12 mm or less. The rim slopes at 45 degrees, so it needs no supports.
- The base, lid and stand lie flat on the bed and can be any color.
- The parts have a gap of 0.3 mm. If they come out tight, raise **Fit gap**.
- Use an LED light that stays cool. No candles or hot bulbs: printed plastic softens and can burn.

The weights assume solid PLA. The shapes have been checked as files, but nothing here has been test-printed.

## For developers

No build step. `shapes.js` makes the solids and files, `view.js` draws them, `studio.js` runs the page and `sample.js` draws the sample picture. `node apps/cylindrical-lithophane/checks.mjs` builds about 250 parts and checks that each is one sealed solid of the right size.
