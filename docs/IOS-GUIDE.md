# Super Chess on iPhone / iPad: download, sign, install

The IPA is **unsigned** (Apple only lets a signed app run). You sign it yourself with your own Apple ID; the tools below do it for you. The app has two things only: the **Website** (chess.com / lichess with the Super Chess userscript and Stockfish 19 built in) and an **Update** button.

## 1. Download the IPA
1. On the iPhone open <https://github.com/hhhhhahajnzannzj/chess-helper/releases/latest> in Safari.
2. Tap **SuperChess.ipa** (under Assets). Safari saves it in Files > Downloads. (A computer works too: download it there.)
3. If Safari renames it to `.zip`, rename it back to `SuperChess.ipa`.

## 2. Pick one way to sign and install

| Way | Needs | Lasts | Best for |
|---|---|---|---|
| **Sideloadly** | Windows or Mac, USB cable, free Apple ID | 7 days, then sign again | simplest |
| **AltStore** | Windows or Mac running AltServer, same Wi-Fi, free Apple ID | 7 days, refreshes itself while AltServer is on | no cable after setup |
| **SideStore** | like AltStore, refreshes on the phone | 7 days, automatic | no computer after setup |
| **TrollStore** | iOS version that supports it (check the TrollStore page) | permanent, no Apple ID | only if your iOS is supported |
| **Paid Apple Developer account** (99 USD/year) | Xcode or Sideloadly | 1 year | longest with an official account |

Free Apple IDs: at most 3 sideloaded apps at once, 7 days each.

### Sideloadly (Windows / Mac)
1. Install Sideloadly from sideloadly.io (on Windows also install iTunes and iCloud from apple.com, not the Microsoft Store versions).
2. Plug in the iPhone, tap **Trust** on the phone.
3. Drag `SuperChess.ipa` into Sideloadly, type your Apple ID, press **Start**, enter the password (use an app-specific password if asked).
4. On the iPhone: **Settings > Privacy & Security > Developer Mode > On**, restart, confirm.
5. **Settings > General > VPN & Device Management** > your Apple ID > **Trust**.
6. Open **Super Chess**. After 7 days press Start again in Sideloadly (your settings stay).

### AltStore
1. Install AltServer on the computer (altstore.io), install the AltStore app on the iPhone through it.
2. In AltStore open **My Apps > +** and pick `SuperChess.ipa` from Files.
3. Do steps 4 and 5 of Sideloadly (Developer Mode, Trust). Keep AltServer running on the same Wi-Fi so the app refreshes itself.

### TrollStore
Only if your iOS version and device are on the TrollStore supported list. Install TrollStore, open the IPA with it, tap **Install**. No Apple ID, no expiry.

## 3. Use it
- Buttons on top: **chess.com**, **lichess**, **Reload**, **Update**.
- The Super Chess window appears on the chess page. Settings are kept between launches.
- **Update** downloads the newest userscript (restart the app to use it) and tells you if a newer app is out (then open the download page and sign the new IPA the same way; it installs over the old one).

## 4. Problems
- *"Unable to install" / "untrusted developer":* do the Developer Mode and Trust steps.
- *App closes after 7 days:* it expired; sign it again.
- *The engine does not start:* press **Reload**; the first start loads Stockfish (about 7 MB) and needs a few seconds. If it still fails, the userscript falls back to downloading the engine, which some pages block.
- *Without the IPA:* the same script works in Safari with the free **Userscripts** app (App Store, by quoid): enable it in Settings > Apps > Safari > Extensions, create a new script, paste `SuperChess-userscript.txt`. There the engine runs inside the page, so it can be blocked by the site's security policy.

Use the helper against bots, for practice and analysis. Engine help against people is cheating and chess sites close accounts for it. Auto move is limited by the script to bot, offline and puzzle games.
