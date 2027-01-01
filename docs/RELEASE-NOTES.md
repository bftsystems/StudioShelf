# Studio Shelf v3

[Open the site](https://bftsystems.github.io/StudioShelf/) · [Get Formcast AI](https://bftsystems.github.io/StudioShelf/downloads/) · [Return to the README](../README.md)

## Tidehall · January 2027

[Tidehall now has a home on Studio Shelf](../tidehall/). Open the table, invite friends, browse decks, check your collection or return to a saved game. Existing game links still work.

- Surprise opponents prefer decks without Forge AI warnings. You can still pick a specific deck.
- The log names spells and triggered abilities. Search by card name or ability text.
- Space advances the main action when a card has focus. Enter uses the card.
- Mouse previews stay beside the battlefield on wide screens. Choose **Menu → Card inspector** to switch to a floating preview or turn previews off.

## Photo boxes, lanterns and lamps · December 2026

[LithophaneGlow](../apps/cylindrical-lithophane/README.md), until now Cylindrical Lithophane Studio, prints more than cylinders.

- **Boxes** with one to four glowing sides. The other sides can be solid or left open. There are lanterns with 3, 5, 6 or 8 sides and flat panels too.
- **Panels that slide in.** A box or lantern can be a frame with a panel for each side. Print the frame once, and swap a photo later by printing one panel.
- **A photo per side, or one around.** Drag and zoom each photo into place and set its brightness and contrast. A cylinder can show up to six photos.
- **A lamp to go with it.** A base with a pocket or hole for an LED light and a slot for its cable, a lid with or without vents, and a stand for panels.
- **Your work stays.** Photos and settings are still there after a refresh, on this device only.
- The top rim now slopes at 45 degrees, so it prints without drooping. The relief can also go on the inside for a smooth outside.

## Tidehall plays by the rules · December 2026

[Tidehall](../apps/tidehall/README.md) is now a table where the rules are played for you. Pick a deck, pick an opponent and deal. It shows the real cards with their current wording, taps your lands, stops when you can answer, and plays the computer's turns.

- One to three computer opponents in Commander, or one with 60-card decks. Friends join with a link. One device can be passed around.
- Take a move back, close the page and carry on later. Online, everyone gets their seat back after a dropped connection.
- 34,544 cards, up to December 30, 2026. A deck view says which cards the rules cannot play yet.
- Works on phones in both directions, with touch, mouse or keyboard. After the first visit a game against the computer works offline.

The earlier table is now [the open table](../apps/tidehall/OPEN-TABLE.md). Its invitations and links keep working, and it shows card pictures too.

## Tidehall update · December 2026

[Tidehall’s browser deck check](../apps/tidehall/OPEN-TABLE.md#check-a-deck-in-the-browser) scans selected and imported lists, then checks each seat before a built-in match. You can search keyword labels, refresh card information from Scryfall, copy an update request and switch decks when the check finds a problem. The report checks card data only. Players resolve card effects.

[Forge Web setup](../apps/tidehall/OPEN-TABLE.md#forge-web) connects Tidehall to a player-hosted Forge Web installation. The [host kit](../downloads/Tidehall-Forge-Host.zip) includes startup scripts and a private table page with deck transfer, invitation and focus controls. The host runs Forge and both players need a network route to that server. The existing manual and assisted tables remain available.

[Tidehall](../apps/tidehall/OPEN-TABLE.md) is the 42nd Studio Shelf tool. **Host online**, **Join a table** and **Play locally** open the built-in table. Room members can arrange and stack cards with a mouse or by touch, inspect cards, track counters and aim target arrows. The players resolve effects together. See the [table controls](../apps/tidehall/OPEN-TABLE.md#on-the-playmat).

New local games default to **Assisted** turns. Passing prepares the next seat by untapping and drawing a card. Local players can switch to Manual in match options. The offline Scryfall snapshot adds card attributes, alternate face details and format checks. The table leaves individual effects and combat to players.

The deck viewer now opens cards in place. Imports support more Moxfield response formats and can reopen a saved copy when a public URL fails. The playmat uses 41 original illustrations. **Card faces** accepts personal images and text. Choose a visible card to share its custom face with the room. **Rules** can search a personal text file in the current tab.

Tab sharing and Moxgate launches remain available under **Optional external tools**. Read the [setup and privacy notes](../apps/tidehall/OPEN-TABLE.md#two-players-with-moxfield) before sharing a browser tab.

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
