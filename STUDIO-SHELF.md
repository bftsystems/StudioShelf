# Studio Shelf · GitHub Pages edition

This distribution opens with a searchable collection of 24 tools. Three existing applications are included unchanged from the public home repository snapshot. The new work runs on the client. No account, server code, environment variables or API keys are required for the website.

## Install on bftsystems/home

1. Extract the archive on your computer. Keep a backup of your current home page or use a Git branch.
2. In the root of your Pages publishing folder, replace the home page with the supplied `index.html`. Add the entire `workshop` directory and the `apps/formcast` directory. Keep your existing `apps/partwright`, `apps/story-lantern` and `apps/cylindrical-lithophane` folders. The three copies in this distribution also allow a fresh installation. If those folders have changed since the snapshot, favor your newer copies.
3. Commit the extracted files to the branch that serves your site. Keep the previous root scripts and any custom-domain settings. The new page uses relative paths. The Windows AI package stays on the PC.
4. After the Pages deployment, open [Studio Shelf](https://bftsystems.github.io/home/) and try [Forge Studio](https://bftsystems.github.io/home/workshop/index.html#forge) and [Formcast](https://bftsystems.github.io/home/apps/formcast/). If the old page persists, refresh the browser cache.

For a local preview, run the following command in the extracted website folder and open [the local website](http://127.0.0.1:8123/). Windows users can substitute `py` for `python`. Double-clicking the HTML from disk blocks some workers, fonts and file requests.

```sh
python -m http.server 8123 --bind 127.0.0.1
```

## First projects to try

- **Fit a drawer.** Enter the inside width and depth in Forge Studio. Subtract a little space for removal. Choose the number of cells. Download All STL to get both the bin and its lid. Confirm the gap with a short sample before printing a full build.
- **Recreate a part.** For flat profiles choose TraceForge, put the part on paper of a known size, take a straight overhead photo, select all four paper corners and tune the threshold. Use a second measured length to check the result. Model round parts directly with the measured presets. For curved decorative objects, start with Formcast.
- **Plan a library.** CabinetCraft starts with four 33-inch bays. Edit the panel schedule and sheet dimensions. Place the measured case in Roomwright, add windows and a door zone, then move items in plan view. Walk inside in 3D with WASD or the arrow buttons. The sample furniture is illustrative.
- **Divide 11¾ inches into five pieces.** MeasureMate shows the exact 2.35 inches and cumulative tape marks. A sixteenth-inch tape gives three cuts at 2⅜ inches alternating with two at 2 5/16 inches. Saw kerf requires additional stock.
- **Check a print.** Open the sample in Formcast. Use Studio → Compare with photos. Save a .formcast file, then send the mesh to Print Prep. Use a known dimension, inspect the orange areas, and check every layer in your slicer.

## Tool reference

| Tool | What to do |
| --- | --- |
| Formcast | Build from an isolated silhouette, a turned profile, a relief, standard side views or an evenly spaced orbit. Save masks, inspect projections and transfer an STL to Print Prep. See the guide in the app folder. |
| Forge Studio | Generate bins, lids, spacers, knobs, adapters, brackets, bookends, gears, clips, enclosures, drill plates, stencils and blanks. A radial gap is applied on both sides. Hole and fit coupons include four sizes. Gears use sampled 20° involutes. |
| Print Prep | Read STL, 3MF, OBJ, binary glTF and triangulated PLY. Choose the original measured axis, compare six orientations, simplify, voxelize, hollow, add a through drain, base, lettering or a socket and divide an oversized body into tiles. Use a custom bed for brim margins. |
| TraceForge | Rectify a known four-corner rectangle. Dark foreground preserves internal voids. Adjust offset for clearance, then extrude or cut a recessed insert. |
| MoldMaker | Cut a solid master from a tray or pair of keyed blocks. Adjust the seam and sprue location. Inspect release direction, vents and undercuts manually. |
| Terrain Studio | The initial Boise elevation data is bundled. Use latitude, longitude and zoom to request other AWS Terrarium tiles. A grayscale image also works. The height span is rescaled to your elevation setting. Keep the plate square for uniform map scale. |
| PrintCost | Enter slicer mass or estimate from volume and plastic fraction. Include setup labor, production time, failure rate, power, waste, quantity and desired gross margin. |
| Roomwright | Drag in a rectangular room, enter exact positions, rotate furniture and change paint, flooring and brightness. Attach photos as surface textures or a cropped plan as an underlay. The 3D view is a cutaway, with two walls left open. Door rectangles reserve space. Material estimates exclude the ceiling. |
| MeasureMate | Mark cumulative positions, place shelves and frame hooks, estimate stud centers, calculate miters or stair geometry, nest sheets, plan board cuts and print full-size drill templates. |
| CabinetCraft | Generate elevations, a 3D assembly, panel dimensions and sheet maps. Bay dimensions are external. Back panels and overlay doors share the specified thickness. Add fasteners and joinery allowances separately. |
| Blueprint Studio | Trace lines, circles and rectangles on an optional sketch. Click two reference points and enter their real distance to set scale. A single calibration assumes an undistorted image. |
| BoxFit | Compare three greedy packing orders, with optional side rotations. Read each item's placement and oriented size. Packed volume does not guarantee support or loading access. |
| ShelfSense | Rotate spine text horizontally. Read English text locally and review each title before adding it. Keep your library in a saved project and download the filtered CSV. |
| LightLab | Compare parallel and continuous loads, strip length, current, allowance and copper-lead voltage loss. The diagram shows feed paths only. |
| CircuitBench | Explore a DC load, LED series resistor, loaded divider, parallel network or four-band code. Values are idealized. Verify design and component ratings independently. |
| PatternSmith | Create seeded Voronoi, honeycomb, round or square cutouts and export the profile or panel. |
| LineForge | Threshold or detect edges, remove small islands and join disconnected black regions. Review thin bridges and increase their width if needed. |
| ShadowBox Studio | Separate a scene by tone. Export the layers, sleeve and reusable spacer. Print the spacer quantity in its filename. Check the fit before assembly. |
| Relief Studio | Turn brightness into a triangular height field with adjustable backing, smoothing, gamma and inversion. |
| Vocal Studio | Allow the microphone on HTTPS or localhost. Watch cents, hold time and stable range. Audio stays local. Export a pitch log for the session. |
| Rhythm Studio | Select a meter and subdivision. Tap steps to change rests and accents. Tap while stopped to set tempo. Tap during playback to measure offset from the nearest active beat. |
| Cylindrical Lithophane Studio, Story Lantern Studio and Partwright | These three existing applications use their original controls and export workflows. |

## Projects, units and limits

- The new Workshop tools save named copies to browser storage on this site. Use Save → Download file for a portable .shelf backup before changing tools or clearing site data. Large embedded photos or meshes may exceed storage limits. Favorites are device-specific. Microphone streams and live tap sessions are temporary.
- Formcast has its own .formcast project format. It embeds the working photos, masks and current settings. The local AI edition also saves its selected field. Snapshots and the server's latent cache are temporary. Save before a handoff. A sent mesh or room item is an independent copy.
- Keep private projects off a public GitHub repository. Terrain requests outside the bundled area send tile indices. The English OCR engine, WASM geometry library and UI assets are included. Terrain sources and required notices are in workshop/TERRAIN-CREDITS.md.
- Workshop dimensions are stored in millimeters. Enter fractions such as 2 3/8 in inch mode. STL, OBJ and PLY assume millimeters, GLB assumes meters and 3MF includes units. Use known dimensions to set scale after a scan. PDF templates use US Letter paper. Choose actual size, measure the 50 mm check bar and trim to the printed page frames.
- STL, 3MF and OBJ export the current piece. ZIP collects separate STL files. Faceted STEP is available for a single closed shell under 40,000 triangles. These are planar B-rep faces without parametric feature history. SVG outlines are provided for applicable profiles. Printed parts can shrink, warp or bind. Model output has not been physically test-printed.
- Splitting applies to the main solid on a rectangular grid. Auxiliary parts such as lids and mold halves may need separate prep. Pins are added only where a probe fits. Check every tile, its orientation and any trapped cavities. Raised labels need a flat surface. Hollowing and repair use finite voxels and may erase small details. Overhang and wall colors are sampling aids.
- Estimating materials, packing, circuit loads and construction geometry involves simplifying assumptions. These utilities provide preliminary design information. They do not certify structural strength, electrical safety or building-code compliance.
- For large meshes, use a desktop browser. If WebGL 2 is off, the simplified CPU preview supports orbiting. Full walkthroughs and textures require WebGL 2.

## Editing the code

The catalog and home illustrations are in workshop/catalog.js and home.js. The readable tool code is in workshop/workbench.js. Interface styles live in ui.css. The worker source and its optional rebuild script are in workshop/source. The built files already ship with the site. The web and Windows photo applications have separate folders and do not require an API key.
