# Super Chess (before: Chess Helper)

Two modes: **Floating Window** (a board over any app, Android and Windows) and **Website** (chess.com / lichess with the userscript inside; Android app browser, iPhone app, or any browser with Tampermonkey).

- Downloads: the newest release (`SuperChess-arm64.apk`, `SuperChess-arm32.apk`, `SuperChess-Windows-portable.zip`, `SuperChess-Setup.exe`, `SuperChess.ipa`, `SuperChess-userscript.txt`).
- Userscript (raw link): https://raw.githubusercontent.com/hhhhhahajnzannzj/chess-helper/main/userscript/chess-helper.user.js
- iPhone / iPad: [docs/IOS-GUIDE.md](docs/IOS-GUIDE.md) (download, sign, install).

---
## Android (Floating Window mode)

**Cannot install? ("App not installed as package appears to be invalid")** Every build is signed and checked (v1 + v2 signature, same key each time).
1. Download the file again if it is smaller than the size on the release page (a cut-off download is invalid), and take **SuperChess-arm64.apk** (64-bit phones) or **ChessHelper-arm32.apk** (older / 32-bit phones).
2. **Uninstall the old Chess Helper first**, then install. A phone refuses an older build over a newer one (apk-70 over apk-72) and refuses a build signed with another key.
3. Download again if the file size is smaller than the size on the release page; keep a few GB free; allow "Install unknown apps" for your browser / file manager.
4. Use the newest release (the number after `apk-` is the version).

A floating chess board. You tap the moves (yours and the opponent's) on it, and on your turn it shows the best
move on its own board with a BLUE box on the piece, a BLUE box on the target square and an ARROW.
It does not capture the screen and has no accounts. By default the only internet use is the optional daily
"is there a newer build?" check against this GitHub repository (can be turned off); nothing about your games is ever sent.
**Optional AI helper (Android):** if you paste your own Google Gemini API key on the start screen, an "AI helper" switch unlocks. With it on,
the floating window has a button "AI: read the screen". Tap it with your chess game on the screen (Android asks once to share the screen; the helper
window hides for a moment): ONE picture of the screen is sent to Google Gemini (only then), the AI reads where the pieces are, and the engine shows
the move with the box and the arrow. Long-press the button to read a gallery screenshot instead.
**AI auto-read** (a second button, off by default) watches the board area of the screen for free and asks the AI only when a piece moved,
so the move appears by itself; it needs the screen-sharing permission and the helper window must not cover the game board. The AI only reads the board: it does not play and does
not make the engine stronger. Screen sharing ends when the helper is closed, with Stop in its notification, or after 10 minutes without use. The key is
kept on the phone in its own settings file (it is not part of "Copy diagnostics").

Window controls: Done (plays the shown move for you), Undo move, New game, Think (Instant or 1-30 s, 3 s at the start, no cap), Automatic Done (Off, 1-5 s), Auto Save (the game
survives closing), a risk check that is always on (every shown move is checked
against the best move; there is no switch), Aggressive (plays a check whenever one is rated near the best move, then the mate; off by default), Alien Gambit (the line from the "5 Alien Gambit traps" video, 3.Nd2 ... 6.Nxf7 Kxf7 7.Nf3; when on it always comes first: as White it plays the Caro-Kann knight sacrifice on f7, and when the opponent leaves that line it plays another real gambit; as Black it meets it with 4...Bf5; off by default),
Use best Gambit/Trap (~420 book lines incl. 38 extra traps/gambits/tricks, move-checked), Counter Gambit/Trap (recognises a gambit/trap from the
opponent's moves), Fast Checkmate 100% (complete mate search; shown mates are always real; deep quiet mates can be
missed within the time limit), SuperChess (the one engine: Stockfish 19 plus companion engines, always on), Brilliant ideas (a Brilliant move is a REAL sacrifice of a piece or more, not forced, that stays lost after the opponent's best reply and your best follow-up (or leads to a mate), that the engine still rates within 25 cp of its best move, in a position that was not already clearly won (+2 pawns); forks and skewers are shown as "Tactic"), Brilliant Rain (asks "This will make longer think, because is calculate many Briliant move. Are you sure to enable this?" Yes/No first; looks at every legal move and shows every real Brilliant one; most positions have none and it says so), Any move (any piece to any square after a Yes/No question; a king is never captured; the Review is not available afterwards), Type your elo (a pop-up over the board with a number pad: the engine plays like that elo, 400 = first-week beginner, it can still win; an approximation; all other features keep working), Hide debug (hides ALL status text except "Checkmate in N moves!" and the checkmate / game-over alert and real errors; the box and the arrow always stay), Edit board (spawn/delete/change/move pieces with no limit on how many, choose who moves, Apply starts the game from that position), Review browser (Previous/Next through every mistake, red arrow = played, blue arrow = better; the same game always gives the same review, and moves the helper showed as Brilliant are Brilliant there too), opponent-mistake alert, Request (Bug/Feature/Idea/Other: write it, press Done, the app asks "Send to GitHub?" and opens a ready-filled GitHub issue page; nothing is saved on the device), in-app tutorial (English + Bahasa Indonesia, with pictures you can tap to zoom), "Use the board inside this app" for phones that block Display over other apps, My pieces, Board size.
The gear in the title bar hides/shows all feature buttons (long-press: choose which); the X asks "Are you sure to close?".

Pondering: while you wait, the engine predicts the opponent's likely replies (shown as "Likely reply") and prepares its
answers, so the next hint can be instant.

Engine: the real Stockfish 19 (built from the official source in the GitHub workflow, shipped as libstockfish.so,
run through UCI). Fallback when it cannot start: a built-in Java engine, iterative deepening with transposition table, null-move and late-move reductions, killer/history ordering,
repetition awareness and an evaluation with pawn structure, king shelter, mobility and endgame mop-up.

SuperChess: the one engine of the app. Its core is the official, unmodified Stockfish 19 (the workflow checks that no source file
was changed and prints the commit). The optional companion engine Reckless (64-bit phones, when its build worked) runs next to it at low priority. There is no switch:
it is always on. How many run at once depends on the phone's memory. The engines' own source code is not patched; the improvements
are in the app's own layer (repetition rule, tolerances, mate preference, time use).
New game and My pieces ask before they clear the game.
The agents take a faster forced mate when one finds it and break near-ties; none overrules a clearly better move. The workflow builds Reckless for it (64-bit phones with the
dot-product instructions only; if that build fails the APK is simply made without it). To add your own engine: put an
Android build of it (a UCI program built for Android, not a .so library) in `engines/arm64/` or `engines/arm32/` in the
repository; the workflow packs it as `libeng_<name>.so` and the app uses it as the second engine. Programs that were
not built for Android will not start, and the app then goes on without them.

APKs: `SuperChess-arm64.apk` (almost every phone since 2017, choose this if unsure) and `ChessHelper-arm32.apk` (older/low-end phones or 32-bit Android). If an APK says "App not installed as package appears to be invalid" (reported on a Redmi 14C), download the file again (a cut-off download is invalid), uninstall the old Chess Helper first and keep a few GB free. Android only: **Android 5.0 and newer** (the app also works on Android 5, 6 and 7; the engines are built for Android 5 first, and if an engine cannot start on an old phone the built-in engine plays instead; Android 4 is not possible because the engines need Android 5). There is no iPhone version. The start screen says which one is installed. Both packages contain the official Stockfish 19 (Normal) and Patricia 5.1 (Aggressive). An optional engine is simply left out when its build fails.

Build: upload the zip to a GitHub repo; the Actions workflow builds both APKs and publishes them under Releases.
Use for practice and games against the computer; most chess sites forbid engine help in games against people.

PC version (Windows): the `desktop/` folder holds the same helper as a normal window (Java Swing, the same engine core). The
workflow builds Stockfish for Windows, bundles a Java runtime and publishes `ChessHelper-Windows-portable.zip` (unzip, run
ChessHelper.exe) and, when it can be built, `ChessHelper-Setup.exe`. To add another engine on PC, drop its .exe into the
`engines` folder next to the program, named `agent_<name>.exe`. 

PC keybinds and typed moves: press **Ctrl+K** (or the "Keybinds…" button) to see every action with its key. "Set" opens a small window
that says "Tap your key"; press the key (or a combination such as Ctrl+Shift+A), Esc cancels. A key belongs to one action, so giving it
to another action takes it away from the first (the window tells you). "Reset all to default" restores the defaults. Defaults: Enter = Done,
Backspace = Undo, Ctrl+N = New game, M = type a board move, Ctrl+2..8 = the switches (Gambit, Alien, Fast Checkmate, Aggressive,
Counter, Brilliant, Hide debug), Ctrl+9 = Eco mode, Ctrl+E = Edit board, Ctrl+R = Review, Ctrl+H = tutorial, Ctrl+L = Tryna once lose / Cancel Lose, Ctrl+Up/Down = think time, Ctrl+T = always on top, Ctrl+K = this window. The keys work while the Chess Helper window is the active
window (a program cannot see keys pressed in other windows without a system-wide keyboard hook, and this one installs none).
The "Board:" box takes a move as text instead of a click: `d5 g6`, `d5 to g6`, `Board: d5 (move to) g6`, a promotion as `e7 e8 q`. It works for
either side (type the opponent's move too) and refuses illegal moves. While you type in the box, letters, Enter and Backspace are normal typing keys.


## Website script (Tampermonkey / Violentmonkey, no AI)

`userscript/chess-helper.user.js` (version 2) shows the best move on **any chess website** whose board is made of HTML or SVG pieces (chess.com and lichess.org have their own exact readers; other sites are read by looking at the pieces on the page). No screenshot and no AI: it reads the board and who has to move from the page itself, so there is no manual board. The helper window opens by itself when a board is on the page, and does nothing on pages without a board.

- Engines (in your browser, nothing is sent anywhere): **Stockfish 19** (normal) and **Patricia 5.1** (Aggressive). They are downloaded once (about 2 MB and 6 MB) and kept in the browser.
- On YOUR turn the blue boxes and the arrow are drawn on the site's own board. After you play, it waits for your opponent; when the opponent has moved it thinks again.
- The window looks like the app's floating window: Engine NORMAL / AGGRESSIVE, Fast Checkmate 100%, Avoid draws, Human-Like, Hide debug, Rating (read from the page), Think time, My piece (Auto / White / Black), Both sides, Auto move, How to use, and the gear (tap: hide or show the buttons, long-press: choose them). There is no Eco mode.
- **Version 2.6 (userscript, release 100):** Block Square from 2.3 (the newer square blocker: only the shown move squares can be touched); exact Auto move delay (0 / 0.1 / 0.2 / 0.3 / 0.5 / 1 / 1.5 / 2 / 3 s, no extra wait); Game Review restarts when the engine / max time / variations change, with Unlimited deep analysis (depth 20 Lite / 22 full, cached per engine); Turn sound, Show opening, Copy FEN, Copy PGN; Copy report in Game Review; 10,000 custom T:N Troll Gambit lines (type T:number). Details in userscript/README.md.
- **Version 2.3 (userscript):** the Analysis game is back in the layout of the app's review with the new Tricky rating (purple !?); analysis settings like chess.com (engine, max time, variations); move icons in about 0.35 s; the troll box (Troll Gambit up to move N); Human-Like plays 50 below a stronger opponent; the square blocker keeps the cover while a piece is held and after drops on covered squares. Details in userscript/README.md.
- **Version 2.2:** Best / Mid / Worst boxes (blue / yellow / red), move icons, Analysis game, opponent prediction, rating and clocks read from the page, Block other squares, Troll Gambit and Traps book, Instant think time, variant detection. Details in userscript/README.md. The Android app and the Windows app do not have these yet.
- **Auto move** (OFF at every start, asks before it turns on): plays the suggested move on the page by itself on your own turn (click, then drag, then touch). Only on offline boards, puzzles, analysis boards and games against the computer; it refuses every other page, and never plays in a game against a person. Lichess ignores clicks that a script makes (see userscript/README.md).
- **Human-Like** ON: plays like a person and keeps the accuracy of the whole game between 70 and 85 %. It plays like a person of your rating, read from the page (or set with the Rating button); against a stronger opponent it plays 50 below him. It also works with the Aggressive engine. OFF: the real engine move. ("Type your elo" alone, with Human-Like OFF, plays a weaker engine at that elo.)
- Aggressive: Patricia's attacking move when Stockfish rates it safe, otherwise a check that keeps the position healthy, and a forced mate always wins.
- If the page forbids Web Workers, Patricia runs inside the page (the page can freeze for about a second); if no engine can start, it asks the free Lichess cloud eval (known positions only). The window (Hide debug OFF) says exactly why an engine could not start.
- Install (needs a userscript manager; on an Android phone use a browser that supports them, for example Firefox for Android with Tampermonkey or Violentmonkey): open the raw link and press Install: https://raw.githubusercontent.com/hhhhhahajnzannzj/chess-helper/main/userscript/chess-helper.user.js (until the pull request is merged use `human-like` in place of `main`).
- Not in the website script yet: Gambit / Trap, Alien Gambit, Brilliant ideas / rain, Counter, Tryna once lose, Review game (they need the app's opening books and move generator).
- Limits: boards drawn on a canvas (a picture) cannot be read; it was tested on mock pages, not on the live sites.
- Fair play: use it for analysis, puzzles, practice and games against the computer. The sites forbid engine help in games against people.

## API Model Hub, local model and Windows AI

• Auto-read (Android): "AI auto-read" (named "Auto Read (Local Model)" when the local model is ON, and then the cloud AI helper is disabled) starts OFF, also after you allow screen sharing; tap it to turn it ON (My pieces White: it reads once at turn-on; My pieces Black: a box "Turn on this if your opponent move the piece!" with Enable / Disable), tap again to pause (the permission stays). It follows the game: a move whose changed squares match exactly one legal move is played at once without an AI call and checked by the AI now and then (the first such move, then every 5th, to keep screenshots few); the AI never silently replaces a running game (same board = nothing, new moves are added, only the start position is a new game). The local model runs in its own process (`:vision`), so a crash there cannot close the app.
• Human-Like (Android and Windows): plays like a human of the elo typed in "Type your elo", with the whole-game accuracy kept between 75% and 80% (about 77%); needs the elo first.

• API Model Hub (start screen, the button under the AI helper): add providers with their own keys: Google Gemini, OpenAI, Anthropic, OpenRouter, Cloudflare Workers AI, Ollama or any compatible service. Pick FREE (only free models), PAID (only paid models you set up) or BOTH (free first). ONE-KEY uses a single key; MULTI-KEY uses several keys and switches by itself when one hits a rate limit, a usage limit or an outage. A key that is wrong, or a provider without billing, is not retried; a busy model rests for a while and the next eligible one answers. The status line names the model that answered. Free limits are the provider's own: nothing here makes them unlimited. Keys are encrypted on the phone and are never shown or logged.
• Local model: "Use Local Model (Recommended for offline use, but requires a large download)" asks "Are you sure about downloading a local model?" (Model: Qwen3-VL 2B, with its real size read from the server) and then downloads it in the background with a notification. It continues after the app is closed or the network drops, can be paused, and only a complete, verified file counts as installed. For long downloads set the phone's battery usage for Chess Helper to "Unrestricted" (Phone settings > Apps > Chess Helper > Battery): Chess Helper cannot change that setting itself. The on-phone runtime is optional in a build (64-bit APK); when it is not inside, the setting says so and nothing is downloaded. Reading on the phone is slower than the cloud and may be less accurate. If a cloud provider is also set up and the local model fails, the cloud one answers and the status line says so.
• Windows: the PC app has the same API Model Hub (button "API Model Hub..."), "AI: read the screen" and "AI auto-read" (main screen: put the helper window beside the game). Keys are encrypted in your user folder (.chesshelper); Windows' own secure store is not used. For a model on the PC, add Ollama (for example qwen3-vl:2b) as a provider: the PC app has no built-in model download.

## Aggressive and Patricia
Aggressive uses **Patricia 5.1** (https://github.com/Adam-Kulju/Patricia, MIT license, copyright Adam Kulju; the license text is in `licenses/Patricia-MIT.txt`),
an engine built to attack (sacrifices, initiative). She is built into every APK and Windows zip (`libeng_patricia.so` on Android, `patricia.exe` and `patricia-sse.exe` for
older PCs) and she is NOT one of the companion engines: she only thinks while the Aggressive switch is on, beside Stockfish at the same moment, so Aggressive adds no
waiting time. The choice, in this order: a forced mate; Patricia's move when Stockfish's own list also contains it within about 1 pawn of its best move (30 centipawns less when
you are already clearly winning: 60 instead of 100); a safe check; otherwise the best move. The hint says which of these happened. Stockfish keeps the last word, so Patricia
cannot make you blunder; the price is that you play a little less than the most accurate move. Not used on a hot phone (see Cooling) or if her build failed.

## Tryna once lose
- **Tryna once lose** (Android window button; PC button or Ctrl+L): the pop-up says "The engine refuses to win and plays like a 100 elo player (once). Are you sure? Yes / No".
  Yes starts a new game, and from then on the helper shows weak moves on purpose: every legal move is rated, and the move is drawn from the weakest 40% (the worse, the
  likelier). It never plays a checkmate or a stalemate, so the game is not won or drawn by accident. When the game has been lost (the helper's side is checkmated) the mode
  switches itself off and everything is normal again. If the game ends some other way (a draw, or the opponent resigns) it stays on for the next game. **Cancel Lose**
  (the same button while it is on, no question asked) stops it at once and the helper plays for the win again. Simulated games: 26 of 26 lost, no accidental mate.
  All other switches (Aggressive, Alien, ...) are paused while it is on.

## Game review (Android and PC) and PC diagnostics
- **Review game (find mistakes)** (Android window button; PC button): after a game (or in the middle of one) Stockfish rates every position deeply (Android 1 s, PC 1.5 s per position, two lines) and grades every move with the win-percentage it gave away (Lichess curve): **Brilliant** (a real sacrifice that is best or nearly best), **Very Good** (the only move that keeps the position), **Best**, **Excellent**, **Good**, **Theoretical** (opening book), **Inaccuracy**, **Mistake**, **Blunder**. The card looks like the chess.com one: the sides are called White and Black, the big number at the top is the **Accuracy** (no estimated elo), then the nine rows with the counts for each side and a king icon each. Next / Previous browse the key moments (red arrow = played, blue arrow = better). Every rated position is remembered, so the same game gives the same review again. Needs the game from the start and a running Stockfish; a game in which Any move was used cannot be reviewed.
- **Copy diagnostics** (PC button): a report for support: system, Java, screen, whether Stockfish / companions / Patricia started, the engine folder and file sizes, switches. No game moves.

## Brilliant Rain, Any move, Type your elo
- **Brilliant Rain** (switch; needs Brilliant ideas, turning Rain on turns Brilliant ideas on, turning Brilliant ideas off turns Rain off): every legal move (20 to 50, rarely more than 100) is rated and tested; every move that is a real, sound sacrifice is drawn in cyan (the best first), sound forks and skewers in a lighter blue. In most positions there is no Brilliant move and the status says "no real Brilliant move here (N moves checked)": it never makes one up. In 239 test positions it found 3.
- **Any move** (switch): asking "This will make any piece can move any square, are you sure to enable this?" (Yes / No). With it on, a tap on any square that does not hold your own piece moves the selected piece there (castling, en passant and promotion still work as chess). A king is never captured, a jump that leaves your own king in check is refused, and a pawn reaching the last row asks what it becomes. After a non-chess move the game cannot be reviewed and the saved game keeps the position instead of the moves.
- **Type your elo** (button; a pop-up over the board on Android with a number pad, a dialog on PC): type 100 to 3000 and press Done. Only the plain engine move is replaced by a human-like one: all legal moves are rated and a noisy pick is made (noise from about 390 cp at 400 elo down to about 20 cp at 2400, and a random move 30% of the time at 400). Mates in one are always played, so it can still win (400 elo beat a random mover 6 of 6). Test (built-in engine, 99 positions): average loss 124 cp at 400, 99 at 800, 38 at 1200, 11 at 2000, and 15 / 6 / 0 / 0 moves losing more than 3 pawns. It is an approximation, not a calibrated rating. Nothing is locked: gambits, mates, Brilliant, Aggressive and the others keep working (their moves are not replaced). "Turn off" goes back to full strength.
- **Avoid draws** (switch, on by default; Android and PC; request #8): when the move to show would repeat a position that already came up in this game, trade into a dead draw (kings and at most one minor piece) or stalemate the opponent, every legal move is rated (up to about half the think time) and the best move that does not do that is shown, if it is no more than 80 cp worse than the best one; the note says so. It is not used when the engine says you are clearly worse (150 cp or more: a draw is then a good result), nor in Tryna once lose. It cannot stop a draw that the position or the opponent forces, and if every good move repeats, the best move is shown with a note.

## Eco mode, cooling and thinking time
- **Eco mode (one engine, cooler)** (Android and PC): only the real Stockfish thinks, with half the threads; the companion engines are closed (they hold their
  networks in memory and take processor time) and the background guessing of your next move only looks at the single most likely reply. Stockfish itself is not
  made weaker; turning Eco off brings the companion engines back. On the PC, Ctrl+9 toggles it.
- **Cooling (Android, automatic)**: when the battery reports 42 C or more (or Android's thermal status is "moderate"), or the battery is at 15% or less and not
  charging, the companion engines and the background guessing pause by themselves and the hint says so. Stockfish keeps thinking.
- **Thinking time**: the last line of every hint shows how long the move took, the depth and, when Stockfish reported it, the speed in million positions per second.
  That speed is set by the processor of the phone or PC; it cannot be raised by the app.

## Fix & update (Android)
* The start screen has "Fix: board missing" (puts the floating window back at the top-left, small board, board shown), a shortcut to the phone's app settings, and "Check for updates" (GitHub, once a day, can be turned off; it opens the release page and never installs anything by itself).
* "Copy diagnostics" copies a plain-text report to the clipboard for support (phone model, Android version, the CPU types it can run, whether "Display over other apps" is on, which engine files are in the app and which engines started, the cooling state and the saved switches/window position). It holds no account, no location and no game moves (`saved_moves` is left out). When a fan says "the board is gone", ask for this text: it shows at once if the permission is off, the engine files are missing or the window position is off-screen.
* The window can no longer be dragged out of reach, it follows the phone when it is turned, and the "–" button shows ▢ while the board is hidden.
* Every build uses one fixed signing key (`app/chesshelper.keystore`, the password is in `app/build.gradle`). Anyone can read it, which is fine for a sideloaded practice app but it means these builds are not protected against a look-alike update: only install updates from your own GitHub release page. Builds from before this one used a different key and must be uninstalled once.

---
## What changed (Super Chess 3)
- **Start page:** the APK, the IPA and the EXE open `app-start/index.html` first; its Start button opens the app.
- **Floating window (Android and Windows):** the userscript itself over any chess app. The board is found and read from the screen automatically (no setup). Any position is read straight away with built-in piece shapes (cburnett and merida, GPLv2+; chessnut, Apache 2.0; the Checkmate app; from lichess: rhosgfx, CC0; fantasy, spatial and celtic by Maurizio Monge, MIT; kiwen-suwi by neverRare, totoy by Kosal Sen and papercut by Nikolay Anzarov, all CC BY 4.0). For other piece styles, open a new game once so the pieces are learned; after that they are remembered. After a board has been read, moves are followed by the moved piece's own picture. The best, middle and worst moves are drawn on the real board as arrows with their win chance or mate. Auto move reads the last-move highlight to know whose turn it is. A position is analysed once, after the opponent moves. `userscript/src` is older than `userscript/chess-helper.user.js`: do not run `build.js`.
- **SuperHuman-like (userscript 2.11):** 20-45 % of the moves are blunders (20+ win-chance points lost) with 70-80 % average accuracy, against an opponent who also makes mistakes. A strong opponent wins after the first blunders, and a lost position has nothing left to blunder.
- **Brilliant Mode:** checks every legal move for a sacrifice that still holds, then verifies it by searching the position after it. Works with Stockfish or Patricia selected.
- **Tricky Mode:** a sound move where the natural reply is a mistake; it records which bait the opponent takes. Only one of Brilliant and Tricky can be on. Tests: `node userscript/test/modes_test.js`.
- **Windows:** the installer and the portable zip are for Windows 10 and 11. The app opens the start page, then a mode page (Floating Window / Website; Website needs Tampermonkey). The installer (Inno Setup, per user, no administrator prompt) is installed and driven on a Windows machine by CI before a release (`.github/windows/test.ps1`). Uninstall an older SuperChess first.
- **Under other windows:** squares hidden behind a floating window are remembered and followed. A tap or click goes to whatever is on top, so keep other apps' windows off the board when using Auto move (SuperChess's own window steps aside).
- **License:** GPL-3.0-or-later, see `LICENSE` and `NOTICE.md`.
