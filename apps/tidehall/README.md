# Tidehall

[Sit down and play](https://bftsystems.github.io/StudioShelf/apps/tidehall/) · [Decks](https://bftsystems.github.io/StudioShelf/apps/tidehall/#decks) · [The open table](OPEN-TABLE.md)

Magic at a table in your browser: real card pictures, the full rules, and an opponent whenever you want one. Nothing to install and no account.

## Start a game

1. Choose who you play with: **The computer**, **Friends online** or **This device** (one screen, passed around).
2. Choose **Commander** or **60 cards**. Commander seats up to four.
3. Pick a deck with **Change deck**. There are over 180 ready-made Commander decks and over 600 with 60 cards, newest first.
4. **Deal the cards.**

**With friends.** Choose **Friends online → Open a table**, then send the link or tell them the code. They need nothing but a browser. Your browser runs the game for everyone, so keep the page open. If anyone loses the connection or reloads, they get their seat back. If your own page closes, open Tidehall again and choose **Carry on**; your friends reconnect by themselves.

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

Games are saved after every move on the device that runs them. Close the page and pick the game up later from the first page.

## Your own decks

**Decks → Bring in a deck** takes a list from Moxfield, Archidekt, MTG Arena or anywhere else: one card per line, with how many. Put `Commander` above your commander, or choose it afterwards. A printing such as `(LCC) 5` keeps its picture. Most of the time Moxfield blocks other sites from reading a link, so copy the list from its export.

The deck view tells you about cards outside your commander's colors, extra copies, bans in Commander and cards the rules cannot play yet. None of that stops you from playing. A card the rules do not know is replaced by a basic land for that game.

## What it knows

- **Pictures and wording** come from [Scryfall](https://scryfall.com) while you play, so new printings and changed wording show up by themselves. They are kept on your device after the first time.
- **Rules** are played by [Forge](https://github.com/Card-Forge/forge), compiled for the browser by [Manabrew](https://github.com/witchesofthehill/manabrew). Tidehall ships its release from August 31, 2026.
- **Cards**: 34,544, including the sets that came out after that release, up to December 30, 2026. The 137 it leaves out are listed with the reason in [engine/left-out.json](engine/left-out.json). Two thirds are sticker cards from Unfinity; most of the others are from the newest sets.
- A few mechanics from the newest sets are played with the closest older rules: Beam me up works like flashback with returning a creature as an extra cost, Empower puts loyalty counters on or makes the token, and Assimilate puts the creature onto your side as a Borg with a counter. "Can't be beamed up" has no effect.
- **Bans** come from Scryfall's current Commander legality.

The computer plays a sensible game but is not a master. Some combo decks are beyond it.

## What you need

- Chrome or Edge 119, Firefox 120, Safari 18.2 or newer. Older browsers can still join a friend's table.
- About 19 MB for the rules on the first visit. They are kept, and a game against the computer then works offline.
- A normal window. Private windows may block the storage that the rules need.

## Privacy and fair play

Online games connect the players' browsers directly. A public meeting service ([PeerJS](https://peerjs.com)) introduces them, and players can learn each other's network address. The host's browser knows every hand, because it runs the game. The other players are only sent what their seat may see. Play with people you trust.

Card names go to Scryfall to fetch pictures. Decks, settings and saved games stay in your browser.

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
| Online | `play/net.js` |
| Pictures and wording | `play/cards.js`, `face.js` |
| The rules themselves | `engine/` |

The rules engine is deterministic. The same seed and the same answers give the same game, so a take-back, a reload and a reconnect all replay the answers so far. On a computer with room for it, `shadow.js` keeps a second copy of a long game a few moves behind, so a take-back is quick there.

**Checks.** `node apps/tidehall/play/checks.mjs` tests the layout, the answer checks and the deck library, then plays short games with the real rules engine. With `--every-card` it also hands every card to the engine once. `node apps/tidehall/checks.mjs` covers the open table. Both need Node.js 22 or newer.

**Newer cards.** `tools/pack-engine.mjs` rebuilds the card data from a Forge checkout. It takes over every new card whose script uses only words this engine understands and lists the rest:

```sh
git clone https://github.com/Card-Forge/forge newest
git clone https://github.com/witchesofthehill/forge engine-forge && git -C engine-forge checkout 914f0162849b4ed701b0d7343fe719628c652c5c
node apps/tidehall/tools/pack-engine.mjs engine-forge newest
```

**A newer engine.** Take `forge.wasm` and its launcher from [@manabrew/forge-wasm](https://www.npmjs.com/package/@manabrew/forge-wasm), put them in `engine/` as `forge.bin` (gzip) and `forge.js`, then pack the cards again from the matching Forge commit. Run the checks: the questions the engine asks can change between releases.

**Ready-made decks** are in `lists.bin`. See [the open table](OPEN-TABLE.md#development) for how to refresh it.
