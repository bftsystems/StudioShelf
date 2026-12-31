# Studio Shelf v3

[Open the site](https://bftsystems.github.io/StudioShelf/) · [Get Formcast AI](https://bftsystems.github.io/StudioShelf/downloads/) · [Return to the README](../README.md)

## Tidehall update · December 2026

[Tidehall’s browser deck check](../apps/tidehall/README.md#check-a-deck-in-the-browser) scans selected and imported lists, then checks each seat before a built-in match. You can search keyword labels, refresh card information from Scryfall, copy an update request and switch decks when the check finds a problem. The report checks card data only. Players resolve card effects.

[Forge Web setup](../apps/tidehall/README.md#forge-web) connects Tidehall to a player-hosted Forge Web installation. The [host kit](../downloads/Tidehall-Forge-Host.zip) includes startup scripts and a private table page with deck transfer, invitation and focus controls. The host runs Forge and both players need a network route to that server. The existing manual and assisted tables remain available.

[Tidehall](../apps/tidehall/README.md) is the 42nd Studio Shelf tool. **Host online**, **Join a table** and **Play locally** open the built-in table. Room members can arrange and stack cards with a mouse or by touch, inspect cards, track counters and aim target arrows. The players resolve effects together. See the [table controls](../apps/tidehall/README.md#on-the-playmat).

New local games default to **Assisted** turns. Passing prepares the next seat by untapping and drawing a card. Local players can switch to Manual in match options. The offline Scryfall snapshot adds card attributes, alternate face details and format checks. The table leaves individual effects and combat to players.

The deck viewer now opens cards in place. Imports support more Moxfield response formats and can reopen a saved copy when a public URL fails. The playmat uses 41 original illustrations. **Card faces** accepts personal images and text. Choose a visible card to share its custom face with the room. **Rules** can search a personal text file in the current tab.

Tab sharing and Moxgate launches remain available under **Optional external tools**. Read the [setup and privacy notes](../apps/tidehall/README.md#two-players-with-moxfield) before sharing a browser tab.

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
