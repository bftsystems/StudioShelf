# Optional development files

The website is ready to upload. Most changes only require editing ../workbench.js, ../ui.css, ../home.js and ../catalog.js. The geometry worker is bundled for browser use. To rebuild the worker or the viewer libraries after editing geom.mjs, surface.mjs or lib.mjs, use Node.js with npm from this directory.

```sh
npm install
npm run build
```

Commit the rebuilt solid.js, vendor.js and v/manifold.wasm alongside the source changes. Keep node_modules out of the uploaded website. OCR, the terrain sample, icons and fonts are already bundled assets. See THIRD-PARTY.txt one level up for credits.
