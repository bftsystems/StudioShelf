# Formcast

A static photo-to-mesh tool for Studio Shelf. Photos, masks, geometry and exports stay in the browser. There is no server, build step, account or API key. Refreshing the page clears your working session.

## Get started

[Open Formcast](https://bftsystems.github.io/StudioShelf/apps/formcast/) · [Open Figure Studio](https://bftsystems.github.io/StudioShelf/apps/formcast/figures.html) · [Download the Windows companion](https://bftsystems.github.io/StudioShelf/downloads/) · [Windows setup](../../docs/WINDOWS-AI.md)

For self-hosting, follow the [repository guide](../../README.md). Serve the site over HTTP with the workshop and apps folders on the same origin so handoffs work.

## Version 3 · start here

Open Figure Studio for the quickest end-to-end test. The archivist is an example render created separately with an image generator. Split the four views, verify each angle, enter the height and choose **Build in Formcast**. This replaces the active set, so save previous work first.

### From description to print

1. Use the Windows AI companion on a compatible NVIDIA PC for text-to-image and generative 3D. In its Figure Studio, describe one figure including the pose, facial expression, costume and proportions. Start with a simple single front view or try a four-view sheet. Every generation uses the selected checkpoint. No API key is needed.
2. On the public site, **Open in Windows AI** passes the brief to the companion on the same computer via a URL fragment. It does not start software or run a job automatically. On a phone, save the brief and open that JSON file on the PC instead. You can also import images made elsewhere.
3. Review the board. A generated sheet can repeat the front, lose a prop, or change the pose. Move the column dividers, reassign incorrect angles and choose Skip for inconsistent panels. Retain a front view. Save useful renders before generating again.
4. After building, open Cutouts and correct any missing material. The browser preview intersects outlines or inflates a single image. Optional **Estimate AI depth** downloads and verifies [Depth Anything V2 Small](https://huggingface.co/onnx-community/depth-anything-v2-small) once, about 27 MB. Images stay on the device. The depth maps contribute surface detail but infer hidden shapes poorly. Studio → Save .formcast embeds the maps.
5. In Formcast AI, use **Generate with AI** for a sculpted candidate. Try several seeds and inspect the views. A high silhouette score measures outline agreement only. The brush replaces a region from a second candidate at the same resolution. It acts on the front projection through the chosen depth.
6. Check size, supports, foot contact and thin areas. Use Print Prep to add a base, inspect walls and prepare parts. Inspect the sliced layers and test-print a small version. STL carries triangle geometry only. Color in a reference will not appear in an STL.

## Studio controls

Use **Studio** to save or open an editable .formcast archive. It includes the working images, current masks and reconstruction settings. Keep private archives out of the public repository.

- Compare a mesh with each source. The inspector renders orthographic silhouettes scaled to the longest cutout edge. Orange highlights missing material, purple highlights extra material, and green indicates agreement. This overlap is an approximate outline check. Depth and physical accuracy require independent measurements.
- Edit weak masks or exclude a view and rebuild. The Opposite views control can ease disagreement between front/back, left/right and top/bottom pairs. Strict keeps the narrower intersection. Balance blends the distance fields. Wider outlines preserve more material but can fill voids. Ultra uses a 352-sample target and more memory.
- Snapshot stores up to four temporary mesh versions. Selecting one restores a mesh for comparison or export. Editing rebuilds from the active inputs. Save a project before switching tools.
- Estimated views render the current geometry from missing directions. They can reinforce errors in the original shape. Real side views carry more information.
- Print Prep opens a copy for wall checks, orientation, voxel repair, hollowing, lettering, sockets and tiling. Use Forge Studio for known dimensions. For generative reconstruction, open the .formcast project in the separate Windows companion.

## Capture a model

- Use the same object in a fixed pose with a plain contrasting backdrop. Keep it entirely in frame, leave a margin and minimize shadows. Step back and zoom to reduce perspective distortion.
- The first upload replaces the knight example. Upload a batch, add photos later, drop images or paste a screenshot. Use JPEG, PNG or WebP for consistent decoding. Convert HEIC to JPEG if your browser cannot open it.
- Start with front and right views. For six views, use filenames such as `front.jpg`, `right.jpg`, `back.jpg`, `left.jpg`, `top.jpg` and `bottom.jpg`. Check the assigned sides. Back and left are mirrored for projection automatically.
- Imagine facing the subject. Move to your right for the right view. Keep side photos upright. In the top view, the front edge goes at the bottom of the image. In the bottom view, the front edge goes at the top. The object's right edge stays on the right in both.
- For an orbit, start at front, photograph at even steps toward right and continue around without repeating the first frame. For example, use 12 photos at 30° steps. Select **Assign views → Even orbit**. Keep top and bottom separate from an orbit. More than six unlabeled images initially use an even orbit. You can also name an individual side view `45deg.jpg` or set its angle manually. This assumes a level camera.
- Choose **Cutouts** to check every outline. Select a photo to correct its direction, rotate or flip it, try an AI cutout, change its threshold, or paint the mask. Orange marks the retained area. Adjust alignment if the fitted silhouettes are offset. Extra photos help only when their angle and outline are correct.
- The app automatically fits the bounding box of each cutout. If the reconstruction loses an important feature, inspect or remove the view cutting it off. Opposite photos alone do not establish depth. Side and overhead views with different directions give more information.

## Choose a method

| Input | Method | Result |
| --- | --- | --- |
| Two or more aligned views | Multi-view | Intersects all silhouette projections. Rounded cross sections additionally fit an ellipse to each horizontal slice when front and side views exist. |
| One isolated object | Rounded solid | Estimates thickness from distance to the outline. |
| Logo, stencil or flat part | Extrude outline | Gives the silhouette a uniform thickness. |
| Photograph or grayscale height map | Photo relief | Converts brightness to height on a flat back. Choose Entire image in the editor for a rectangle. |
| Symmetric part or turned shape | Revolve profile | Spins the outer profile around its vertical centerline. Use a centered elevation. |

Single-image modes always use the first photo. For a part with square corners, turn off **Round cross sections** and lower **Smoothing**. Turn off **Keep largest piece** to retain separate shells, including disconnected lettering and enclosed void boundaries. The cleanup option counts vertices to choose the largest shell.

## Size and export

1. Start on Standard, then use Fine if more detail is needed. Draft, Standard and Fine sample approximately 96, 168 and 264 intervals along the longest dimension. Fine may be memory intensive. There is no fixed photo-count cap. Available device memory and processing time limit large batches.
2. Set a measured dimension in millimeters. Use the chain to link the axes or unlock them to enter each dimension independently. The initial size is an estimate scaled to 100 mm on the longest axis. For reliefs and extrusions, **Place back on bed** starts on, so Z controls thickness.
3. Drag to orbit, Shift-drag to pan, and scroll to zoom. On touch screens pinch or pan with two fingers. Select an axis to snap, or use the framing button to reset. The information icon opens the mesh report.
4. Choose STL, 3MF or OBJ with the arrow next to Export, then press Export. The 3MF file declares millimeters. Import STL and OBJ using millimeters. Exports are geometry only.
5. Inspect layers in your slicer, particularly first-layer contact, thin regions, bridges and supports. Measure critical fits and make a small test print first.

The browser starts with silhouette reconstruction. Optional AI cutouts separate the subject, and optional relative depth estimates add surface detail. The Windows companion supplies text-to-image and generative 3D. A single photograph cannot reveal a true back surface. Invisible recesses, painted details and exact internal geometry are not determined by a few silhouettes. A watertight edge check cannot guarantee printability, prevent every self-intersection or establish dimensional fit.

## Files

- `index.html` and `formcast.css` contain the interface, icons and local font.
- `formcast.js` handles image masks, camera controls, the viewer and application state.
- `geometry.js` and `export.js` define the mesh and file workers. The page instantiates them as browser Blob workers.
- `three.js` and `resources.js` provide local rendering, ZIP compression, the six synthetic example photos and license information.
- `cutout.js` contains the optional U²-NetP segmentation model and ONNX Runtime Web. The web version loads this file only when needed. The standalone version embeds it.

Full credits and third-party license notices are in **About → Credits and licenses**. Libraries include Three.js, fflate, Inter, Lucide, ONNX Runtime Web and U²-NetP.

## Validation

The browser tests covered project save and reopen, view assignment, real relative-depth inference, mesh export and the handoff to Print Prep. The six-view example and a four-view figure were checked for closed geometry. These checks do not measure resemblance to a real object. See [the release notes](../../docs/RELEASE-NOTES.md) for test scope and outstanding hardware checks.
