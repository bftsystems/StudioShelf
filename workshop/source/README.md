# Workshop development

The website runs as static files. Serve the repository root with `python -m http.server 8123 --bind 127.0.0.1` and open [the catalog](http://127.0.0.1:8123/). Avoid opening the HTML from disk because the geometry worker and WebAssembly need a web origin.

## Where to edit

- `workshop/catalog.js` defines tool IDs, titles, groups and destinations. Keep IDs stable for bookmarked projects.
- `workshop/home.js` handles the catalog. `workshop/workbench.js` handles tool forms, project storage and viewers. Shared styles are in `workshop/ui.css`.
- `geom.mjs` and `surface.mjs` implement worker operations. `lib.mjs` exposes browser libraries to the UI.
- Formcast and Figure Studio live in `apps/formcast`. The separate Windows package has its own interface and Python bridge.

## Rebuild the browser bundles

Run these commands from `workshop/source` with Node.js and npm when changing the worker or viewer libraries.

```sh
npm install
npm run build
```

Review changes to `workshop/solid.js`, `workshop/vendor.js` and `workshop/v/manifold.wasm` together with their sources. Keep node_modules out of the site. Check [third-party notices](../THIRD-PARTY.txt) after dependency changes.

## Before publishing

Update the cache name in the root sw.js when changing cached assets. Keep the URL list relative to the project root. Include each new offline asset and exclude the Windows ZIP and optional remote model weights. Check that every listed URL returns 200 before releasing. A missing file can prevent installation of the whole cache.

Test a narrow phone width and a desktop width. Start a new part, edit a dimension, undo, save and reopen a project. Pass a mesh to Print Prep, export it, then inspect dimensions and connected shells in a slicer. Verify an offline reload after a successful online service worker install. Check the public download in a fresh browser session.
