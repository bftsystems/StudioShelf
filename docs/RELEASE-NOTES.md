# Studio Shelf v3

[Open the site](https://bftsystems.github.io/StudioShelf/) · [Get Formcast AI](https://bftsystems.github.io/StudioShelf/downloads/) · [Return to the README](../README.md)

## Tidehall update · December 2026

The Games category brings Studio Shelf to 42 tools. [Tidehall](../apps/tidehall/README.md) prepares a shared invitation with separate decks for two players, or a bot duel. Moxgate opens in a new tab for rules enforcement. The same invitation also supports a direct manual table in Tidehall.

[Play with Moxfield](../apps/tidehall/live.html) connects two desktop browsers. Open each player's deck in Moxfield and share a selected region of each playtester tab. The private preview, pause control and resize check help keep hand areas out of view. [Read the setup and privacy notes](../apps/tidehall/README.md#two-players-with-moxfield) before sharing.

The built-in manual table opens with **Host online** and **Join a table**. Its shared playmat supports touch and mouse dragging, private hands, a turn marker, target arrows and enlarged card details. Moxfield imports use the public deck response when accessible. The playmat uses original illustrations and links to external card references. Read the [table controls](../apps/tidehall/README.md#on-the-playmat).

## What changed in the original v3 release

The catalog grew from 24 to 41 tools. Figure Studio connects a character brief, a reference board and the Formcast mesh editor. The optional Windows companion runs SDXL and Hunyuan3D-2mv locally. The web edition accepts images from other sources and can run a smaller relative-depth estimator on the device.

| Area | New tools |
| --- | --- |
| Character design and organizers | Figure Studio, Studio Shelf Assistant, ToolNest |
| Parts and printing | PartClone, JigSmith, MountMate, Gearbox Studio, PrintDoctor, Filament Manager |
| Rooms and furniture | FloorScan, FitCheck, ShelfStyler, CutSmart, Acoustic Studio |
| Electronics and art | CableCraft, PanelForge, PuzzleForge |

Formcast adds depth-assisted photo reconstruction and improved shape processing. Local AI tools support multiple seeds, a finer decode of a recent result and region edits between compatible candidates. The Workshop includes measurement and layout improvements, project handoffs, undo and redo, phone preview controls and offline caching. The three original standalone apps retain their existing workflows.

## Moving from the earlier release

Download important projects first. The new public address is [bftsystems.github.io/StudioShelf](https://bftsystems.github.io/StudioShelf/). Update bookmarks to use this path. If an old tab still shows the prior catalog, close it and reopen the new address. Keep verified weights and exported files when upgrading the Windows companion. Follow the [installation guide](WINDOWS-AI.md) and keep the previous folder until you can reopen your projects.

## What was tested

- Browser checks covered the catalog and tool routes, desktop and phone layouts, saved projects, handoffs, offline loading, OCR, part generation and export.
- Formcast tests included real browser depth inference, four-view project save and reopen, closed-mesh inspection and dimensional checks on synthetic inputs. A closed mesh can still need supports or repairs.
- The download page checked the complete ZIP against its published SHA-256. A deliberately damaged response was rejected and the retry produced the original bytes.
- On Linux CPU, ComfyUI loaded the bridge and validated the image and shape graphs. Test inputs stood in for full GPU inference during queue, refinement and regional-edit tests.

Windows startup, CUDA inference with the full generative checkpoints, optional COLMAP reconstruction and physical printing still need hardware testing. Output fidelity varies with the subject, input views and selected model. Room, electrical and material estimates require independent checks.
