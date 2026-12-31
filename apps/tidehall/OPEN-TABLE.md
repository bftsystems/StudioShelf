# The open table

The open table is the part of Tidehall without rules. You move the cards yourselves, as you would with paper cards. For games where the rules are played for you, use [Tidehall itself](README.md).

[Open the table](https://bftsystems.github.io/StudioShelf/apps/tidehall/open.html) · [Browse decks](https://bftsystems.github.io/StudioShelf/apps/tidehall/open.html#decks) · [Try Beacon Run](https://bftsystems.github.io/StudioShelf/apps/tidehall/open.html#beacon)

Play a shared card match on two devices. No webcam, tab sharing or second game site is required. Choose **Host online → Open lobby → Copy link**. Send the link privately and keep the host tab open. Your friend can choose a saved deck or import one in the lobby. Once everyone is ready, select **Start game**.

## Check a deck in the browser

Select a deck, paste an export or load a public Moxfield list. Open **View report** from Play or the lobby. In a deck preview, select **Details** if the report is collapsed. No installation or separate server is needed for this check.

- Tidehall compares names, available keyword labels and individual format flags against its offline Scryfall index. Search the report by card or label. It includes leaders, sideboards, tokens, planes and schemes. Only leaders, the main deck and sideboard receive format flags.
- Use **Refresh from Scryfall** for a current lookup. This sends distinct card names, including custom names, to Scryfall in batches. You can opt into automatic lookup of missing names on this device. Live details last for the tab. Offline checks still use the bundled snapshot. Your deck title, quantities, account details and source link are left out of these requests.
- **Needs review** can mean a missing record, an unfamiliar label, different keyword data, a card added since the snapshot or a format concern. **Save report** downloads a JSON file including all checked names. **Copy update request** lists flagged cards and issues for you to review and share. It does not post a message or change any code.
- The built-in table checks again when the host presses **Start game**. The host can review their own list, choose another deck or explicitly continue with Manual or Assisted turns. Online guests review their own lists. As with any Tidehall room, the host receives all decks to manage the game. Guest reports send an extra warning flag to the host without sharing details with other guests.

**Card effects remain manual.** Matching every name and label cannot verify deck legality, abilities or interactions. A card can have effects without keyword labels. Assisted turns handle untapping and drawing only. The separate Forge Web option below requires a host.

## Forge Web

[Host or play solo](https://bftsystems.github.io/StudioShelf/apps/tidehall/open.html#forge) · [Join a host](https://bftsystems.github.io/StudioShelf/apps/tidehall/open.html#forge-join) · [Download Tidehall Host](https://bftsystems.github.io/StudioShelf/downloads/Tidehall-Forge-Host.zip)

For an automated match, the host runs an installed copy of Forge Web. GitHub Pages serves the setup and deck tools. The browser changes to the host’s private address for gameplay. Forge supplies the client, rules, game state and AI. Tidehall provides the surrounding table controls. No webcam or tab sharing is required. The manual rooms remain independent.

1. Install Java 17 or newer. Run **forge-launcher.jar** from the [Forge daily snapshot](https://github.com/Card-Forge/forge/releases/tag/daily-snapshots) and install **Forge Web**. Close any running Forge Web server.
2. Extract the entire [host kit](../../downloads/Tidehall-Forge-Host.zip) separately. Drag the folder containing **forge-web.cmd** onto **Start-Tidehall.cmd**. On macOS or Linux, run `sh start-tidehall.sh "/path/to/Forge"` from the kit directory. See the [kit guide](host-kit/README.txt).
3. In Forge’s server window set a host password. Select a network adapter the other player can reach and choose **Copy link**. Across households, use a shared private network and select its IPv4 address. A home Wi-Fi address usually works only on that network. See [Forge network play](https://github.com/Card-Forge/forge/wiki/Network-Play). The kit adds no tunnel or firewall changes.
4. In **Forge Web → Host or play solo**, pick your deck, paste that link and choose **Open my table**. In the Forge lobby pick the format, host a match and configure seats. Add an AI player for practice. Forge controls available formats, cards and opponent types.
5. Use **Invite → Copy invite** in the private Tidehall bar. Share it only with the intended player. Your guest can open it directly or paste it into **Join a host** to bring a Tidehall deck. Only the host installs Forge. Both players need access to the host network throughout the match.
6. **My deck → Copy deck** transfers the selected list to your clipboard. Paste it in Forge’s deck importer, review the commander, sideboard and printings, then confirm. You can also save a .dck file from setup. Token lists and auxiliary decks stay in Tidehall. No deck is submitted automatically.

**Privacy.** Forge uses a link containing a join token and a server cookie. Anyone with the link and network access can connect. Use the console to reset the token after sharing, or stop the server. The host controls its Forge profile and may see imported decks. The setup page processes the pasted address in the browser. The private page clears the token and optional deck fragment from the address bar. A copied invite omits the deck. Clipboard services, browser history or logs may retain links. Use a trusted private connection because Forge uses HTTP by default.

**Compatibility.** This preview targets the Forge Web 2.0.17 snapshot layout. It adds a resource directory to the Java classpath for this run. The installed jar is unchanged. Starting Forge from its normal shortcut omits the Tidehall page. If you see a missing page, close the server and start it from the kit. Refreshing can discard the in-memory list and invite. Reopen setup with a new link to bring them back. Forge’s network play is a work in progress.

## Play directly in Tidehall

| Mode | Seats | Gameplay |
|---|---|---|
| Commander preset | 1–4 | Shared manual table with a leader area and per-opponent tracking |
| Standard preset | 1–2 | Shared manual table with a sideboard and a 60-card list filter |
| Beacon Run | 2–4 | An original race with humans, bots or a mix of both |

1. Select a format. Choose **Browse decks** to change the sample deck or **Import deck** to add your own.
2. For one device, choose **Play locally**. Open the lobby, add any additional players and assign decks. You can also start a solo playtest. Select **Pass turn** and hand the device to the next person before revealing their hand.
3. For multiple devices, choose **Host online**. Leave the host tab open. Use **Copy link**, or send the eight-character code to friends who can choose **Join a table**. Each guest picks a deck. The host sets the opening totals and starts the match.
4. Select a card to move it, turn it, mark it, place it face down or open its external reference. Drag onto the playmat to position it. **Library** offers a private peek, a searchable list and shuffle. **Tools** includes dice, redraws and additional draw controls. Select a life total for counters.
5. Agree on moves and resolve effects manually. Each player can move their cards at any time. **Log** includes chat. Use **Match options** to concede, declare a winner or return to the lobby.

### Assisted and manual turns

New local games default to **Assisted**. Passing untaps the incoming player's cards and draws one from their library. The opening hand stays as dealt. If cards remain on the stack, confirm the pass or finish resolving them first. The table logs empty libraries. These helpers leave costs, card effects, combat, exceptions and victory to the players.

The lobby lets the host select **Manual** to handle all actions by hand. Online rooms default to Manual. For local games, including existing saves, you can change this under **Match options**. Changing the setting never adds a draw mid-turn.

### On the playmat

- Your hand sits along the bottom. Your opponent’s lands are at the far edge. On a small screen, swipe across the opposing seats to see the rest of the group.
- Hover to enlarge a card, or tap to inspect. Under **External references**, **Full card & rulings** opens the external Scryfall reference for that printing when possible. Cards show their picture from Scryfall. Without a connection, and for tokens, the playmat uses 41 original illustrations with the card's name. Type, cost, stats and keyword tags appear where available. Tags are index entries and can describe mechanics mentioned by a card. Read the full reference to resolve an effect.
- Drag to place and stack cards freely on your half. Your friend sees the same arrangement with the front line facing them. **Table tools → Browse piles** lets you inspect overlapping cards. **Tidy into rows** lines up your own cards again. On touchscreens, hold briefly before dragging. Shift-click a card to play it or turn it sideways. Choose **Point here** to highlight a card, or **Choose target** and select a player or another battlefield card. The arrow is shared. Only the active player can change the turn marker.
- Press **D** to draw and **U** to untap. Over a card use **T** to play or tap, **G** for the graveyard, **H** for hand, **E** for exile, or **+** and **−** for counters.
- Manage effects, triggers, payment, legality and outcomes together. The app is independent of Wizards of the Coast and Moxfield.

If the room service is unreachable, select **Reconnect**. The host can also choose **Open Moxgate invite setup** and share the resulting two-player link. This starts a new match.

### Personal card faces and notes

From the home screen or **Table tools**, open **Card faces**. Select a card in a deck preview or your own hand to customize it directly.

- Choose a JPG, PNG or WebP image for a full face or for the illustration inside the Tidehall frame. For a batch, use the card names as filenames. Full faces can be enlarged in the inspector.
- Add your own text in the editor. To add text for several cards, select a JSON file containing an array such as `[{"name":"Sea Guide","text":"Move your ship one space."}]`. Text is for reading and cannot run code.
- Faces apply by name on this device, including across decks. They live in browser storage separately from deck exports. Choose **Reset face** to remove one. Clearing site data also removes saved faces.
- Use material you can share. To show a personal face to friends, select your face-up card in a public area and confirm **Show face to table**. Only this copy is sent. Other players can retain a copy. The room drops its temporary version once the card is hidden or moved to a private area.

### Find a rule at the table

Choose **Rules → Search my rules file** and open a plain-text or Markdown file of your own. Search by phrase or number without leaving the room. The text stays in memory in that tab until removed or reloaded. The reference does not update automatically or enforce game actions.

## Decks and references

- **Deck library** searches the [MTGJSON directory](https://mtgjson.com/downloads/all-decks/) by product, set code, category or leader. Select **All products** to include non-deck products such as packs, token-only collections and special releases. The December 29, 2026 snapshot contains 3,175 products, including 206 labeled Commander Deck. These counts include variants.
- Tidehall refreshes the directory when online. New entries fetch their lists on demand. Use the refresh icon in a deck preview to request the current individual list. The bundled snapshot stays available offline. The Standard filter compares names in 60-card main decks and their associated lists against the bundled format data. It cannot certify legality. Check current bans and rotation separately.
- **Import deck → Load URL** requests a public deck directly from Moxfield. Tidehall keeps names, quantities, sections, printing references and available factual attributes. No session credentials or API keys are supplied. Select a name to review it here. **Refresh from Moxfield** requests a new copy. The previous list remains available if that fails. Returning to a saved URL also offers **Use saved copy**. Moxfield can block third-party requests. If the request fails, open the link in your browser, export the deck as text and paste it under **Deck list** or open the exported file. Keep the URL in the URL box to retain the source. Use one name and quantity per line, with Deck, Commander and Sideboard headings. You can mark a leader with the crown button, then edit, save or export the list.
- **Card data** uses Scryfall keyword labels when available and prefers imported display fields for other attributes. Tidehall includes an offline Scryfall snapshot of 38,906 names from December 30, 2026 and 67 additional MTGJSON entries. The inspector shows costs, statistics, color identity, secondary faces, rarity and individual format status when available. Details are a snapshot. A reference printing can differ from the one in a deck. When you inspect a card with no type in either source, the browser attempts an exact-name lookup through the [Scryfall API](https://scryfall.com/docs/api/cards/collection). This sends the selected name, including custom names. Tokens, face-down cards and customized faces skip the lookup. Tidehall keeps only factual fields in memory. Cards with the same name share a reference printing in a deck.
- **Rules** checks the published effective date through [Academy Ruins](https://api.academyruins.com/docs) and links to the current official document. The separately dated PDF is a snapshot. The publisher’s [rules page](https://magic.wizards.com/en/rules), [Commander guide](https://magic.wizards.com/en/formats/commander), [Standard guide](https://magic.wizards.com/en/formats/standard) and [restrictions](https://magic.wizards.com/en/banned-restricted-list) are the authority. The full rules are not bundled. Card pictures are loaded from Scryfall while you play and are not part of the site.

## Play Beacon Run against bots

Select **Beacon Run → Play a bot** for a quick game. Choose the local or online lobby to combine players and bots. A bot uses its own hand and the public lanes. Easy chooses a random legal move. Normal compares immediate progress and scoring. Hard gives more weight to opposing threats.

Each turn, choose one signal and one of three lanes. Advance your marker according to the signal. Reaching eight lights a beacon, resets that lane for everyone and earns a star. Collect three stars to win.

## Optional external tools

The main menu keeps external services under **Optional external tools**. These modes have their own invitations and connections.

## Two players with Moxfield

Open [Play with Moxfield](https://bftsystems.github.io/StudioShelf/apps/tidehall/live.html) on two computers using desktop Chrome or Edge. This mode works with the playtester in your own browser. It needs no camera, microphone, deck export or Moxfield API key.

1. The host chooses Commander or Standard, enters a Moxfield deck URL and selects **Create table**. Once the room is ready, use **Copy invite** and send that link privately. Anyone with the link can join the open seat.
2. The other player opens the invitation, enters their own deck URL and selects **Join table**. You can leave the URL empty if you already have a playtester open.
3. Each player selects **Open playtester**. Moxfield opens in a separate window and provides the cards, art and text. If the browser blocks the window or the direct link fails, open the deck on Moxfield and choose **Playtest**. Arrange the windows side by side.
4. In Tidehall, choose **Select tab**. Select only the browser tab containing your playtester. Drag a rectangle over the public play area, keeping private zones outside. Check the highlighted area and select **Share highlighted area**. Both players do this separately.
5. Move cards in the playtester. In Tidehall, click either board to point, zoom or float the opponent's video, adjust life totals, chat and pass the turn. Use **Look up** to open an external Scryfall search. Resolve effects yourselves.

**Keep private information out of the crop.** Everything shown inside the selected rectangle is visible, including previews, menus and other pages opened in that tab. Use **Pause** or press Escape with Tidehall focused before searching a library, opening a private view, zooming or changing the page layout. The crop cannot detect a hand or a popup. Detected video size changes pause transmission. Review the crop before resuming. **Stop** ends tab capture.

The invite contains a room identifier, access key and format. Your deck URL is excluded. Moxfield loads the deck in the separate window. Tidehall sends the selected region as live video over WebRTC. It does not record video, store a copy of the deck in this mode or control the other site. The host must keep Tidehall open. Reloading the host page ends the room. Reconnect after a dropped connection and recheck the preview before sharing. Network restrictions may prevent WebRTC. Use the separate automated match route below if needed.

## Automated matches on Moxgate

1. Open [Commander](https://bftsystems.github.io/StudioShelf/apps/tidehall/open.html#duel=commander) or [Standard](https://bftsystems.github.io/StudioShelf/apps/tidehall/open.html#duel=standard). From the home screen choose a format and **Optional external tools → Moxgate invite**.
2. One person selects **Copy invite** and sends that link privately. The other opens it. Check the same eight characters appear after **Table**. Starting two new invites creates separate tables.
3. Pick a deck on each device. **Browse decks** shows precons and saved lists. **Import** accepts a public Moxfield URL, a pasted list or a file. **Review** lets you check the deck and assign commanders.
4. Both select **Enter table**. Each opens Moxgate in a new tab with the same table ID and only that player's list. If prompted, select **Confirm Deck**. Look for **Rules Enforced**. The guest selects **Ready**, then the host selects **Start game**. The first player to enter may become host.
5. If the room service times out, use **Reopen my seat** from the same browser and invite. Use **New invite** and send the replacement to both players for a fresh match. Anyone with the invite may take an open seat.

To play here instead, both players expand **More ways to play** on that same invite. One selects **Host here** and waits for Online. The other selects **Join here**. Both decks carry over to a fresh manual session. Game progress stays on the service where the game began.

## Practice and multiplayer options

- [Commander practice](https://bftsystems.github.io/StudioShelf/apps/tidehall/open.html#practice=commander) and [Standard practice](https://bftsystems.github.io/StudioShelf/apps/tidehall/open.html#practice=standard) let you choose both lists and request a defensive, balanced or aggressive opponent. Select **Start bot duel**. If Moxgate shows an open seat, select **Choose** there and pick an opponent. Use **Copy bot list** in Tidehall to paste your choice as a custom deck. Automatic seating and support for individual cards depend on the service.
- When Moxgate offers more chairs, the host can add bots. Check its [table options](https://www.moxgate.com/faq/) for Co-op vs AI. For a second way to play with two people and two bots, use **More ways to play → Copy my list**. Both players can import their lists into [MainTable](https://www.maintable.app/en/guides/decks/import-deck/). Use member accounts, create an automated four-seat Commander table, invite the second player by username, then [add bots to both open seats](https://www.maintable.app/en/mtg/pages/play/with-friends/).
- Moxgate runs the match and maintains its own rules engine. Tidehall requests strict mode. An unsupported list may cause a switch to Casual or stop a duel from launching. Check the lobby before starting. External services require internet access and may change independently.

### What gets shared

A Moxgate match invite contains a format and a random match ID. Your device builds the [Challenge Link](https://www.moxgate.com/developer/challenge-link/) locally. Entering Moxgate sends the selected card names and quantities in its URL, including commanders and sideboards. Practice sends both lists. Tidehall omits profile names, deck titles, source links and token or auxiliary lists. Share the Tidehall invite, since the outbound URL contains deck data and may appear in browser history. See [Moxgate privacy](https://www.moxgate.com/privacy) for game recording and AI training details. A recent invitation can be reopened in the same tab.

## Storage and connections

- A named deck and your most recent unfinished local match are stored in this browser. Starting another local match replaces that save. Export decks before clearing site data. A cover screen provides casual pass-and-play privacy on shared devices.
- Online play uses PeerJS cloud signaling and WebRTC. Participants can learn network addresses. In the built-in manual table, the host holds the full game state, including hands, and sends views that omit other players’ hidden cards. Play with trusted friends. It is unsuitable for competitive enforcement.
- If a guest loses connection, use **Reconnect** or open the same invite in the same tab while the host is still online. A disconnected player can be removed by the host. Closing or refreshing the host tab ends the online game. Some networks prevent WebRTC connections.
- The open table works offline after your first visit. Live catalogs, Moxfield, rules checks, external card lookups and multiplayer require a connection. See [credits and licenses](NOTICE.txt).

## Development

Serve the repository root over HTTP and open `/apps/tidehall/open.html`. No build step is required. The rules and deck previews run in the browser. The two-player live table requires HTTPS or localhost. `live-link.js` handles invitations and the peer connections. `live-share.js` sends a cropped video track only after approval. `room.js` sends authoritative snapshots from the host, while `engine.js` owns validation, player views and bot decisions.

Run `node apps/tidehall/checks.mjs` from the repository root using Node 22 or newer. The checks read the bundled data and use synthetic deck fixtures. They scan every bundled product, simulate Scryfall responses and test invitation and deck encoding offline without creating rooms. `challenge.js` encodes names and counts. `pairing.js` manages the invitation and outgoing link. To rebuild the directory, download the matching MTGJSON DeckList.json and AllDeckFiles.zip to a separate directory, then run `python apps/tidehall/pack.py /path/to/directory`. The packer writes product metadata, names, counts and format flags to `lists.bin`. It writes types, subtypes, colors, costs, stats and keyword tags to `traits.bin`. Then pipe the compressed Scryfall `oracle_cards` JSONL bulk feed into `python apps/tidehall/index-cards.py` to update the offline factual fields, and set the snapshot date in `deck-check.js`. The inspector and report share that date. The offline index defines the label vocabulary for comparison. A live lookup never adds a label to that baseline. Card images and full rules text are excluded from these files. Keep the raw archive outside the published site.
