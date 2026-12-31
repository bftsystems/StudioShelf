TIDEHALL HOST  |  Forge Web integration  |  Preview 1

Only the host needs Forge. This kit adds a Tidehall page beside your installed
Forge Web client. The server on your PC runs the match. Studio Shelf on GitHub
Pages handles setup and decks. Keep the kit and Forge installed separately.

HOST ON WINDOWS

1. Install Java 17 or newer. From the Forge daily snapshot page download
   forge-launcher.jar. Run it and select Forge Web. Install into a new folder
   if this is your first installation. Locate the folder with forge-web.cmd.
   https://github.com/Card-Forge/forge/releases/tag/daily-snapshots
   https://github.com/Card-Forge/forge/wiki/User-Guide

2. Close any other Forge Web server. Extract the entire Tidehall Host zip.
   Drag your Forge installation folder onto Start-Tidehall.cmd or run the
   script and enter the folder when prompted. Leave the server window open.
   The setup screen opens at
   https://bftsystems.github.io/StudioShelf/apps/tidehall/#forge

3. In Forge's server window, set a host password. Under local network, select
   the network adapter your guest can reach, then click Copy link.
   Paste it into the private link field on the Host or play solo tab of
   Tidehall. Choose Open my table. Host a game from the Forge lobby, select
   your format in Forge and set the seats. For solo play, add an AI opponent.

4. For a friend, choose Invite in the Tidehall bar. Check the address, then
   copy and send the link privately. The guest opens that link in a browser.
   You can use Focus to hide the bar during play. Show controls brings it back.

ACROSS HOUSEHOLDS

A home LAN address only works on that network. Use a private network that
connects the two devices. Each player must join it before the match. In
Forge's server console choose that network's IPv4 address before copying.
If the system asks, restrict network access to the intended private network.
The usual Forge Web port is TCP 36743. This kit does not configure routers,
change your firewall, create tunnels, or run a relay. Forge uses HTTP by
default. Keep access limited to trusted players on a trusted connection.
https://github.com/Card-Forge/forge/wiki/Network-Play

DECKS

In Tidehall, choose Commander or Standard. Use Browse decks or Import deck
to pick a saved deck, precon, public Moxfield URL or text list. If an import
site refuses the link, paste an exported list. Select Bring my deck to carry
the list into the private page. In the table bar choose My deck, Copy deck.
Open the deck importer in Forge, paste and check the list. You can also
save a .dck file and load it in Forge. Verify the commander, sideboard and
printing choices. Forge determines support for each format and card.

Guests can bring a list by opening the Join a host page and pasting the
private invite instead of opening it directly.
https://bftsystems.github.io/StudioShelf/apps/tidehall/#forge-join

PRIVACY AND TROUBLESHOOTING

- The invite grants access. Anyone with it and a route to the host may join.
  The host password protects the host seat. Reset the join token in Forge
  to invalidate old invitations. Close the server to stop hosting.
- The page removes the join query and optional deck fragment from the address
  bar. An invite omits the deck. Browsers, extensions, clipboard services or
  server logs may retain links. Only use a trusted host. The host runs Forge
  with its own profile and may see imported or saved decks.
- A missing page usually means the regular Forge shortcut started the server.
  Close it, start with this kit and copy a new network link. If you refreshed
  or reset the token, open setup again to recover the deck or Invite button.
  Keep the server open during reconnects. If needed, use the original Forge
  link directly or the manual Tidehall table.
- If Java cannot start, check java -version and JAVA_HOME. The folder must
  contain one forge-gui-web-*-jar-with-dependencies.jar and Forge resources.
- On macOS or Linux use a terminal in this kit's folder and run
  sh start-tidehall.sh "/path/to/Forge"
  Then open the setup page above. A graphical desktop is required.

The kit contains only launcher scripts, the Tidehall page and these notes.
It does not modify the Forge jar, include a game, distribute card data or
supply a hosted game server. Tested with the Forge Web HTTP/WebSocket code
and a simulated lobby. The full game, Windows launcher and inter-household
connection still require validation on real installations. Built for the
Forge Web 2.0.17 snapshot layout. A future Forge update could change it.
