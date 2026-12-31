# Studio Shelf · GitHub Pages edition

This distribution opens with a searchable collection of 42 tools. The three original applications keep their own controls and export formats. The new work runs on the client. No account, server code, environment variables or API keys are required for the website.

## Version 3 · start here

Open [Figure Studio](https://bftsystems.github.io/StudioShelf/apps/formcast/figures.html) for the quickest browser test. See the [Windows setup guide](https://github.com/bftsystems/StudioShelf/blob/main/docs/WINDOWS-AI.md) for local generation. The archivist is an example render created separately with an image generator. Split the four views, verify each angle, enter the height and choose **Build in Formcast**. This replaces the active set, so save previous work first.

### From description to print

1. Use the Windows AI companion on a compatible NVIDIA PC for text-to-image and generative 3D. In its Figure Studio, describe one figure including the pose, facial expression, costume and proportions. Start with a simple single front view or try a four-view sheet. Every generation uses the selected checkpoint. No API key is needed.
2. On the public site, **Open in Windows AI** passes the brief to the companion on the same computer via a URL fragment. It does not start software or run a job automatically. On a phone, save the brief and open that JSON file on the PC instead. You can also import images made elsewhere.
3. Review the board. A generated sheet can repeat the front, lose a prop, or change the pose. Move the column dividers, reassign incorrect angles and choose Skip for inconsistent panels. Retain a front view. Save useful renders before generating again.
4. After building, open Cutouts and correct any missing material. The browser preview intersects outlines or inflates a single image. Optional **Estimate AI depth** downloads and verifies [Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small) once, about 27 MB. Images stay on the device. The depth maps contribute surface detail but infer hidden shapes poorly. Studio → Save .formcast embeds the maps.
5. In Formcast AI, use **Generate with AI** for a sculpted candidate. Try several seeds and inspect the views. A high silhouette score measures outline agreement only. The brush replaces a region from a second candidate at the same resolution. It acts on the front projection through the chosen depth.
6. Check size, supports, foot contact and thin areas. Use Print Prep to add a base, inspect walls and prepare parts. Inspect the sliced layers and test-print a small version. STL carries triangle geometry only. Color in a reference will not appear in an STL.

### Other ways to build

- **Studio Shelf Assistant** parses common drawer sizes and tools. The initial example makes three trays for six screwdrivers, two pairs of pliers and a meter. Check sample footprints against your actual tools. Adjust the rows to include other objects. All STL packages the parts and Quote all counts the full set. Single-part exports use the selected part.
- **Forge Studio** includes helical fasteners, flanged hardware, electronics cases, a gear rack, hinge, pulley, calibration set and [42 mm grid bins](https://gridfinity.xyz/specification/). Double-click a flat, axis-aligned face in WebGL to place a boss or pocket. Coordinates use the minimum corner. Select features in the sidebar to edit, suppress or remove them. Set the blank's corner radius and chamfer before adding features. Imported STL tools must be closed solids. Separate or disjoint pieces may appear as multiple shells. Confirm clearances with a test print.
- **PartClone** mirrors a traced half. **ToolNest** cuts negative pockets from a calibrated photograph. Both assume a flat reference plane. **JigSmith**, **MountMate**, **CableCraft** and **PanelForge** export printable solids. Check the 50 mm bar on every full-scale PDF. **PuzzleForge** splits a height map into interlocking relief pieces. **Gearbox Studio** exports a gear pair with a pitch-circle diagram. **Filament Manager** saves a weighed spool inventory and consumption log.
- **FloorScan** traces and scales a plan. **Roomwright** supports irregular outlines, two connected rooms, imported furniture, door zones and layout comparisons. The planner uses a sampled search with a user-selected objective. Sun direction, walking clearance and **FitCheck** are approximations. The cutaway omits two exterior wall directions for visibility. **Acoustic Studio** calculates ideal axial modes and first reflection points. **ShelfStyler** uses scaled display blocks.
- **CabinetCraft** adds frame and finish estimates, pin and hinge templates, a printable jig and assembly diagrams. **MeasureMate** accepts completed spacer cuts. **CutSmart** compares alternative sheet and board sizes. Allow for real stock, waste, clamping, hardware and changing wall dimensions.
- **PrintDoctor** shows photo contrast edges and checks symptoms and flow. The Windows companion can optionally consult a locally installed Ollama model for image review, floor boundaries or drawer dimensions. These suggestions need manual confirmation.

### Working locally

Workshop autosaves one draft per tool on the current origin. Use named copies and downloaded project backups before switching devices or clearing storage. Ctrl or Command with S saves. Z and Shift Z with the same modifier undo and redo outside text fields. Press ? for the guide. For phone edits, choose **Pin preview**. The three original stand-alone applications retain their separate controls. On supported browsers install the site from the browser menu after the first online load. External imagery, new model downloads and GPU services still require their respective connections.

## Run a local preview

Serve the website folder over HTTP. Windows users can substitute `py` for `python`. Open [the local catalog](http://127.0.0.1:8123/). Opening HTML files directly from disk can block workers, fonts and file requests. See [the main README](README.md) for GitHub Pages deployment.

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
| [Tidehall](apps/tidehall/README.md) | Check and repair a deck, play with friends or computer opponents in the browser, and replay saved matches. The [open table](apps/tidehall/OPEN-TABLE.md) has no rules and includes Beacon Run. |
| Figure Studio | Describe a figure or import a render. Split and label views before passing them to Formcast. |
| Studio Shelf Assistant | Describe a drawer and its contents. Confirm the dimensions before generating an organizer. |
| PartClone | Trace a flat part, mirror a broken side and check the replacement against a known length. |
| JigSmith | Set edge distances and hole spacing for drill templates and shelf pin guides. |
| FitCheck | Compare door, hallway and stair clearances in different orientations. Leave a handling margin. |
| ToolNest | Trace tools on a calibrated sheet and generate recessed pockets in a tray. |
| CutSmart | Compare stock sizes, prices and layouts with a realistic saw kerf. |
| MountMate | Lay out a mounting plate and print a hole pattern at actual size. |
| PrintDoctor | Compare a failure photo and reported symptoms. Try one correction at a time. |
| FloorScan | Calibrate a plan or photo and trace its boundary for Roomwright. |
| ShelfStyler | Use book, figure and frame dimensions to plan a display shelf. |
| CableCraft | Enter cable sizes and spacing to generate a bank of clips with mounting tabs. |
| Acoustic Studio | Compare speaker and listening positions, estimated modes and early reflections. |
| PanelForge | Position switches, gauges and controls on a simulator faceplate. |
| Gearbox Studio | Match gear pairs, review ratios and export the wheels. Check backlash with a test print. |
| PuzzleForge | Turn an image into interlocking relief tiles and inspect the fit. |
| Filament Manager | Track spools, log usage and compare remaining mass with a slicer estimate. |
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
| LithophaneGlow | Pick a box, lantern, cylinder or panel and choose which sides glow. Give each side its own photo or run one around, then drag and zoom it into place. Boxes and lanterns print in one piece or as a frame with slide-in panels, so a photo can be swapped later. Add a base for an LED light, a lid or a stand. Photos and settings stay on the device between visits. Print the shade or panels upright in white. See its [guide](apps/cylindrical-lithophane/README.md). |
| Story Lantern Studio and Partwright | These two existing applications use their original controls and export workflows. |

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
