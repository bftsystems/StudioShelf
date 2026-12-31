# Studio Shelf

[Open Studio Shelf](https://bftsystems.github.io/StudioShelf/) · [Windows AI download](https://bftsystems.github.io/StudioShelf/downloads/) · [All 42 tools](STUDIO-SHELF.md#tool-reference) · [Release notes](docs/RELEASE-NOTES.md)

Studio Shelf is a collection of 42 browser tools for making things. Draw a part from measurements, plan a room, turn an image into a 3D print or work with a recording. The website runs on GitHub Pages. No account or API key is required.

## Pick a project

| I want to… | Start here | Next step |
| --- | --- | --- |
| Play cards with friends | [Tidehall](https://bftsystems.github.io/StudioShelf/apps/tidehall/) | Host a shared table or [connect your own Forge Web server](https://bftsystems.github.io/StudioShelf/apps/tidehall/#forge) for automated play. [Guide](apps/tidehall/README.md) |
| Design a figurine | [Figure Studio](https://bftsystems.github.io/StudioShelf/apps/formcast/figures.html) | Import a render or generate one locally. Review the views and choose **Build in Formcast**. |
| Turn photos into a print | [Formcast](https://bftsystems.github.io/StudioShelf/apps/formcast/) | Check cutouts, set a physical dimension and export STL, 3MF or OBJ. |
| Make a fitted part | [Forge Studio](https://bftsystems.github.io/StudioShelf/workshop/index.html#forge) | Enter measurements and print a small fit test before making the full part. |
| Check a mesh | [Print Prep](https://bftsystems.github.io/StudioShelf/workshop/index.html#prep) | Inspect size, orientation, thin walls and bed fit. Split oversized parts. |
| Plan a room | [Roomwright](https://bftsystems.github.io/StudioShelf/workshop/index.html#room) | Set the room dimensions, place furniture and compare layouts in 3D. |
| Build shelving | [CabinetCraft](https://bftsystems.github.io/StudioShelf/workshop/index.html#cabinet) | Review the elevation, panel dimensions and cut plan. |
| Print with light | [Cylindrical Lithophane](https://bftsystems.github.io/StudioShelf/apps/cylindrical-lithophane/) or [Story Lantern](https://bftsystems.github.io/StudioShelf/apps/story-lantern/) | Preview the design, check dimensions and export. |
| Transcribe a recording | [Partwright](https://bftsystems.github.io/StudioShelf/apps/partwright/) | Import your audio and review the detected notes before exporting. |

## Make a figure

**Try the browser workflow first.** Open Figure Studio, load the example, check the view labels and choose **Build in Formcast**. Correct the cutouts, set the height and inspect the mesh from all sides. Export a copy before you change projects.

**Generate from text on Windows.** Install the [Windows companion](https://bftsystems.github.io/StudioShelf/downloads/) on an NVIDIA PC using the [step-by-step guide](docs/WINDOWS-AI.md). It uses SDXL to create reference art and Hunyuan3D-2mv to generate shape. These models are separate downloads. The public site can prepare the brief and pass it to the running companion on the same computer.

| Capability | Browser | Windows companion |
| --- | --- | --- |
| Describe a figure, import art, split a view sheet | Yes | Yes |
| Turn a description into new images | Transfer the brief to a PC | SDXL |
| Reconstruct from photos | Single outline, six standard sides or an orbit, with optional estimated depth | Browser tools plus generative 3D from front and optional right, back and left |
| Save a project or export a mesh | Yes | Yes, including the selected AI field in the project |

One photograph cannot reveal a hidden back surface. Models can invent details, change a pose or miss small features. Use measurements for critical fits and inspect the sliced layers before printing. See the [Formcast capture and export guide](apps/formcast/README.md).

## Projects and privacy

- Named Workshop drafts and favorites are local to the browser. Download a **.shelf** or **.formcast** project before switching devices, clearing storage or updating your local installation. The public site and the PC companion have separate storage.
- Formcast processes your photos on the device. The companion sends inputs to a local ComfyUI process. Keep it on loopback. Project files can contain working images, masks and mesh data. Keep projects, runtime files and weights out of the public repository.
- The Workshop can be installed from supported browsers. Let the first online load finish before working offline. External map tiles, optional model downloads, the Windows ZIP and some standalone tools may need a connection.

## Run and publish

From the repository root, start a local server and open [the catalog](http://127.0.0.1:8123/). On Windows, replace `python` with `py` if needed.

```sh
python -m http.server 8123 --bind 127.0.0.1
```

The checked-in website runs directly from the root of `main`. Keep links relative so the project works under `/StudioShelf/`. The root index loads the catalog in `workshop/`. The standalone tools live under `apps/`. The public Windows download uses the files in `downloads/`. Keep that directory together.

For this repository, push reviewed changes to `main`, then check [Pages build and deployment](https://github.com/bftsystems/StudioShelf/actions). Verify the [live catalog](https://bftsystems.github.io/StudioShelf/) in a fresh browser and test a project round trip. When changing offline assets, update the service worker cache name and URL list. See [development and testing](workshop/source/README.md) for the optional worker build.

## Documentation and credits

- [Workshop guide, units and limitations](STUDIO-SHELF.md)
- [Windows setup, model licenses and troubleshooting](docs/WINDOWS-AI.md)
- [Windows package verification and maintenance](downloads/README.md)
- [Partwright guide](apps/partwright/README.md)
- [Workshop dependencies](workshop/THIRD-PARTY.txt) and [terrain credits](workshop/TERRAIN-CREDITS.md)

Formcast includes its library and model notices in **About → Credits and licenses**.
