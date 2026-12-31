# Tidehall

[Sit down and play](https://bftsystems.github.io/StudioShelf/apps/tidehall/) · [Decks](https://bftsystems.github.io/StudioShelf/apps/tidehall/#decks) · [The open table](OPEN-TABLE.md)

Play with friends or computer opponents in your browser. Tidehall checks decks against its installed Forge rules engine. No account or local server required.

## Start a game

1. Choose who you play with: **The computer**, **Friends online** or **This device** (one screen, passed around).
2. Choose **Commander** for two to four players or **60 cards**, **Standard**, **Pioneer** or **Modern** for two.
3. Pick a deck with **Change deck**. There are over 180 ready-made Commander decks and over 600 with 60 cards, newest first.
4. Online guests press **Ready** after checking their decks. The host checks every seat again before **Deal the cards**. Selecting a different deck clears readiness.

**With friends.** Both players should refresh Tidehall first. The lobby protocol changed with this release. Choose **Friends online → Open a table**, then send the link or tell them the code. They need nothing but a browser. Your browser runs the game for everyone, so keep the page open. If anyone loses the connection or reloads, they get their seat back. If your own page closes, open Tidehall again and choose **Carry on**; your friends reconnect by themselves.

## Fix a blocked deck

1. Open **Change deck** or **Look inside**. A missing script, unrecognized name or known approximation blocks the deal, including in the sideboard and command zone. A failed check also blocks play.
2. Choose **Replace card**. Tidehall ranks up to five supported options by type, cost, colors, subtypes and keywords. A narrow card pool can yield fewer. Inspect a card before deciding. Suggestions do not guarantee the same effects or power level.
3. Choose a suggestion, enter your own search, or select **Choose another deck**. Each replacement changes one copy. Use **Undo** to go back.
4. Choose **Use changes** to try the revision without overwriting your saved list, or save it to **My decks**. Tidehall checks the revised deck again. It never fills missing slots with basic lands.

**Decks → Rules coverage** lets you look up excluded cards and missing mechanics. A passing check means the engine has a script and no known compatibility block. Interactions between cards can still have bugs.

## At the table

| | |
| --- | --- |
| **Glows gold** | You can use this card now. Click it or drag it onto the table. On a phone, tap it for a close look with its actions, or drag it up out of your hand. |
| **Glows green** | You can choose this card or player. Drop a spell on its target to do both at once. |
| **Read a card** | Point at it, or hold your finger on it. The close look has the current wording, the rulings and **Change art**. |
| **The big button** | Always says what happens next. The space bar presses it. |
| **Paying** | Lands are tapped for you. Tap them yourself first if it matters which. |
| **The curved arrow** | Takes back your last move. Online, the others are asked first. In a long game with several computers this can take a while on a phone, and Tidehall tells you how long. |

The game stops for you when you can answer a spell or an attack, and moves on when you cannot. **Menu → Where to stop** adds more stops, and **Stop at every chance to act** gives you full control. The same menu sets the pace of the other players and the card sounds.

If you are knocked out and only computers are left, the game ends for you there. With friends still in it, you can stay and watch.

- **Stack** shows pending effects in resolution order and their targets. Open a player’s life total for commander damage by source. The log supports search.
- **Menu → Playmat & portraits** lets you use your own images on this browser. You can turn mana and combat effects off. Motion-sensitive effects respect reduced motion.
- **Menu → Voice chat** is opt-in. Join to enable the microphone, mute yourself or individual players, and choose **Leave voice** to disconnect. Closing the panel leaves voice active.
- Hosts can select **Menu → Invite spectators**. Share the separate link only with trusted viewers. It shows the public board without player controls, hands, library contents, voice or chat. **Spectator controls → Stop sharing** revokes the link. Reloading the host also stops the broadcast.
- **Saved games & replays** lists games on the host device. Every new match has its own save. Delete requires confirmation. Select **Replay** to rebuild the public board from the game seed and recorded actions, then scrub or step through it. Replays require a compatible engine and exclude chat and audio. Browser storage can be cleared.

## Your own decks

**Decks → Bring in a deck** accepts a Moxfield URL, JSON export or text list. Put one quantity and card name per line under `Commander`, `Deck` or `Sideboard`. Set and collector numbers such as `(LCC) 5` preserve printing choices. If a site blocks a direct request, paste or open its export instead. Use **Export list** for a text backup.

**Build a deck** starts a new list. **Deck builder** edits an existing one. Filter by type, color, mana value, rarity or ownership. **Search Scryfall** runs a live query and shows matching supported results. Choose **Analysis** for the mana curve, color counts and estimated USD value of priced copies, **Opening hand** for sample draws, **Collection** for owned quantities or **Versions** to restore one of 12 previous edits. Collection counts and versions stay in this browser.

**Format checks.** Standard, Pioneer and Modern require current Scryfall legality (cached for at most a day), 60 or more main cards, up to 15 in the sideboard and copy limits across both sections. Rotation and bans follow that data. Offline or unverifiable lists cannot start these formats. The casual **60 cards** mode allows house rules. Commander gives deck-building warnings for size, duplicates, bans and colors. Compatibility blocks apply in every format. The editor preserves the sideboard. This release plays single games with the main deck and commanders. It does not run between-game sideboarding or support every effect that accesses a sideboard.

**Computer opponents.** Practice uses simple plays. Tactical adds blocking, target selection and spell priorities. These lightweight opponents use the engine’s legal prompts. Forge AI uses the engine’s own computer player. Strategy affects surprise deck selection and the lightweight opponents’ play style. It cannot change Forge’s internal decision logic.

## What it knows

- **Pictures and wording** come from [Scryfall](https://scryfall.com) while you play, so new printings and changed wording show up by themselves. They are kept on your device after the first time.
- **Rules** are played by [Forge](https://github.com/Card-Forge/forge), compiled for the browser by [Manabrew](https://github.com/witchesofthehill/manabrew). Tidehall ships its release from August 31, 2026.
- The bundled pack has 34,544 names. [Missing scripts](engine/left-out.json) and [known approximations](engine/adapted.json) are tracked separately. The latter include Beam me up, Empower and Assimilate. Both categories block play.
- New card images and text can arrive before engine support. Adding a new mechanic requires reviewing its scripts, rebuilding the pack and testing the result.

## What you need

- Chrome or Edge 119, Firefox 120, Safari 18.2 or newer. Older browsers can still join a friend's table.
- About 19 MB for the rules plus the card index. Open the deck checker while online to cache the files for casual offline games.
- A normal window. Private windows may block the storage that the rules need.

## Privacy and fair play

Online games connect the players' browsers directly. A public meeting service ([PeerJS](https://peerjs.com)) introduces them, and players can learn each other's network address. The host's browser knows every hand, because it runs the game. The other players are only sent what their seat may see. Play with people you trust.

Card names, printing requests and live searches go to Scryfall. Moxfield links request the corresponding deck from Moxfield. Guests share their chosen list with the host when ready. Deck storage, settings and match history are local. Voice uses WebRTC and requires microphone permission.

## Fan content

Tidehall is unofficial Fan Content permitted under the [Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy). Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC. It has to stay free.

The rules engine is free software under the AGPL and GPL, version 3 or later. Because Tidehall is shared together with it, this folder is offered under the [AGPL](LICENSE) as well. See [credits and licenses](NOTICE.txt) for the exact versions and their source.

## Development

There is no build step. Serve the repository root over HTTP and open `/apps/tidehall/`. The page reloads once on the first visit: the service worker has to add the two headers that let the rules share memory with their worker, which GitHub Pages cannot send.

| Part | Files |
| --- | --- |
| First page, decks, lobby | `play/app.js`, `library.js`, `decklib.js`, `home.css` |
| The table | `play/game.js` runs the screen, `table.js` draws it, `layout.js` works out where everything goes, `ask.js` puts questions to the player, `auto.js` decides which ones they never need to see, `story.js` writes the log, `over.js` holds the dialogs |
| Running a game | `play/host.js` keeps the list of answers, `engine.js` loads the rules, `worker.js` runs them, `answers.js` checks every answer, `danger.js` works out when a player was knocked out |
| Compatibility and editing | `play/compat.js`, `studio.js`, `studio.css` |
| Online and replay | `play/net.js`, `voice.js`, `viewer.js` |
| Board customization and bot decisions | `play/atmosphere.js`, `pilot.js` |
| Pictures and wording | `play/cards.js`, `face.js` |
| The rules themselves | `engine/` |

The rules engine is deterministic. The same seed and the same answers give the same game, so a take-back, a reload and a reconnect all replay the answers so far. On a computer with room for it, `shadow.js` keeps a second copy of a long game a few moves behind, so a take-back is quick there.

**Checks.** `node apps/tidehall/play/checks.mjs` tests the layout, the answer checks and the deck library, then plays short games with the real rules engine. With `--every-card` it also hands every card to the engine once. `node apps/tidehall/checks.mjs` covers the open table. Both need Node.js 22 or newer.

Run `node apps/tidehall/play/release-checks.mjs` for replacement, storage, format and spectator privacy checks. Use `node apps/tidehall/play/checks.mjs 1 --four` for a four-seat simulation and resume check. Add `--practice` or `--tactical` for alternative opponents and set `TIDEHALL_STEPS` for longer runs. The release audit (`node apps/tidehall/tools/set-audit.mjs`) compares recent paper releases to the local index. It reports gaps without downloading new rules or enabling unsupported cards.

**Newer cards.** `tools/pack-engine.mjs` rebuilds the card data from a Forge checkout. It takes over every new card whose script uses only words this engine understands and lists the rest:

```sh
git clone https://github.com/Card-Forge/forge newest
git clone https://github.com/witchesofthehill/forge engine-forge && git -C engine-forge checkout 914f0162849b4ed701b0d7343fe719628c652c5c
node apps/tidehall/tools/pack-engine.mjs engine-forge newest
```

**A newer engine.** Take `forge.wasm` and its launcher from [@manabrew/forge-wasm](https://www.npmjs.com/package/@manabrew/forge-wasm), put them in `engine/` as `forge.bin` (gzip) and `forge.js`, then pack the cards again from the matching Forge commit. Run the checks: the questions the engine asks can change between releases.

**Ready-made decks** are in `lists.bin`. See [the open table](OPEN-TABLE.md#development) for how to refresh it.
