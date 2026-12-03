# Chess Helper - full tutorial

Everything you need, from the download to the advanced switches. Android first, then Windows, then iPhone.

**Contents**
1. [Read this first](#1-read-this-first)
2. [Which file to download](#2-which-file-to-download)
3. [Android: install and start](#3-android-install-and-start)
4. [Android: the helper window](#4-android-the-helper-window)
5. [How a game goes](#5-how-a-game-goes)
6. [The blue, yellow and red boxes](#6-the-blue-yellow-and-red-boxes)
7. [All the switches](#7-all-the-switches)
8. [Tryna once lose](#8-tryna-once-lose)
9. [Copy game (PGN) and Review game](#9-copy-game-pgn-and-review-game)
10. [Windows PC](#10-windows-pc)
11. [iPhone / iPad](#11-iphone--ipad)
12. [Troubleshooting](#12-troubleshooting)
13. [Questions people ask](#13-questions-people-ask)
14. [Small glossary](#14-small-glossary)

---

## 1. Read this first

Chess Helper is a **practice helper with a board you move by hand**. You tap the moves of both sides on its board, and on your turn it shows the best move: a blue box on the piece, a blue box on the target square and an arrow between them.

- It **reads nothing from the screen** and does not connect to any chess site. It only knows the moves you tap.
- Use it for practice, for studying, for games against the computer and for analysing games afterwards. **Most chess sites forbid engine help in games against people.** Do not use it there.
- The engine is called **SuperChess**: the real, unmodified Stockfish 19 plus extra engines in the bigger builds. It is a strong helper, not a promise of a win.
- Nothing is sent anywhere: no account, no server, no internet needed to play.

## 2. Which file to download

![Which file do I download?](img/01-which-file.svg)

Go to the **Releases** page of the repository and open the newest `apk-<number>` release.

| You have | Download |
|---|---|
| Android phone (not sure? this one) | `ChessHelper-arm64.apk` |
| Old 32-bit Android phone | `ChessHelper-arm32.apk` |
| Android phone, you want more engines | `ChessHelper-arm64-allengines-lite.apk` (~330 MB) or `ChessHelper-arm64-allengines.apk` (~600 MB, some phones refuse such a big file) |
| Windows PC | `ChessHelper-Setup.exe` (installer) or `ChessHelper-Windows-portable.zip` (unzip and run) |
| Windows PC, more engines (needs AVX2) | `ChessHelper-Windows-allengines.zip` |
| iPhone / iPad | the unsigned IPA from the **iOS** workflow (see [section 11](#11-iphone--ipad)) |

All Android files are signed with the same key, so a new version installs over the old one and keeps your settings. (Builds older than `apk-53` have to be uninstalled once.)

## 3. Android: install and start

![Install and start on Android](img/02-install-android.svg)

1. **Install the APK.** Android asks whether this source may install apps: allow it, tap Install, then open the app.
2. **Allow "Display over other apps".** The app shows a step for it; tap it, switch the permission on, go back. This is what lets the board float on top of other apps.
3. Tap **▶ Start Chess Helper.** The helper board appears on top of whatever you are doing. **■ Stop** closes it.

Xiaomi, Oppo, Vivo and some other phones also hide pop-up windows or stop background apps. In the app tap **"Open this app's phone settings"** and allow pop-ups and unrestricted battery use. If the board ever disappears, see [Troubleshooting](#12-troubleshooting).

The app also checks once a day whether a newer version exists (you can turn that off) and opens the release page when you tap the update button.

## 4. Android: the helper window

![The helper window on Android](img/03-helper-window.svg)

1. **Title bar**: drag it to move the window. **⚙** shows or hides features (a hidden feature keeps its setting), **–** hides the board (the symbol becomes ▢; tap it to show the board again), **✕** closes the helper (it asks first).
2. **The helper board**: tap a piece, then the square it goes to. Do it for your moves **and** the opponent's.
3. **Blue boxes and arrow**: the move to play.
4. **Status line**: the move in words, the evaluation (positive = White is better), how long it thought, the depth and the speed in million positions per second.
5. **Done ✔**: puts the shown move on the helper board for you (you can also just tap it).
6. **Undo move / New game**: New game asks "Are you sure?" first. So do *My pieces* and *Change side*.
7. **Switches**: tap to turn on or off (section 7).
8. **Tools**: Tryna once lose, Copy game (PGN), Review game.

More controls further down: **Choose your mode** (Bullet, Blitz, Rapid, Daily: sets a fitting think time), **Think** (Instant to 30 s), **Automatic Done** (off, or 1-5 s after a move is shown), **Auto Save** (the game comes back when you restart the helper), **My pieces** (White or Black) and **Board size**.

## 5. How a game goes

![How a game goes](img/04-how-a-game-goes.svg)

1. Set **My pieces** to the colour you play.
2. Tap every move on the helper board: first the piece, then the target square. When a pawn reaches the last row a chooser asks Queen, Rook, Bishop or Knight.
3. On your turn the helper thinks and shows the move.
4. Make that move in your game (against the computer, or for practice).
5. Mirror it on the helper board (tap it or press **Done ✔**), then tap the opponent's reply when it comes.

Wrong tap? **Undo move.** Whole game wrong? **New game.**

While the opponent is thinking the helper already works on your next move ("pondering"), so the next hint is often ready as soon as you tap the reply.

## 6. The blue, yellow and red boxes

![The coloured boxes](img/05-colours.svg)

- **Blue** is the best move. It is always shown on your turn.
- **Yellow** is a middle-quality move, shown only with **Mid move (yellow)** on.
- **Red** is the worst move, shown only with **Worst move (red)** on. **Never play it.** It is there to see what to avoid.

## 7. All the switches

![The switches in one page](img/06-switches.svg)

**Safe and simple (recommended start):** No blunder on, Think 3 s, everything else off.

- **No blunder (Risk check).** "Risk" means *checking* risk: every move shown is compared with the engine's best move. If a gambit or special move does not hold up, the best move is shown instead. It lowers the risk; it cannot make a loss impossible.
- **Use best Gambit/Trap.** Plays gambits and traps from a built-in book (about 420 lines). If one is refuted, or the opponent leaves the book, it tries another that fits, otherwise the best move.
- **Alien Gambit.** The Caro-Kann knight sacrifice from the "5 Alien Gambit traps" video: 1.e4 c6 2.d4 d5 3.Nd2 dxe4 4.Nxe4 Nf6 5.Ng5 h6 6.Nxf7 Kxf7 7.Nf3, then Ne5+ (also against 7...Bg4 and 7...Bf5). Engines rate it as risky for White: it can win quick games but it is not sound, so it is off by default. If the opponent leaves the line, it plays another real gambit.
- **Fast Checkmate 100%.** A complete mate search: every mate it shows is real. It finds forced mates up to 4 moves (3 on Instant); a very deep quiet mate can still be missed.
- **Aggressive.** Plays a checking move whenever one is rated within about a pawn of the best, chasing the king check after check, and takes any forced mate. Patricia 5.1 (an attacking engine) thinks beside Stockfish at the same time; her move is played when Stockfish agrees it is safe. It can give up a little accuracy, so it is off by default.
- **Eco mode.** Only Stockfish thinks, with fewer threads, and the extra engines are closed. The phone stays cooler and the hint comes faster. It does **not** make Stockfish weaker.
- **Counter Gambit/Trap.** When the opponent's moves match a known gambit or trap (at least 3 moves, and only when the match is specific) it says which one and plays the most accurate answer.
- **Worst / Mid move.** The red and yellow suggestions of section 6.
- **Think time.** Instant (about 0.15 s) up to 30 s. A longer time is stronger.

Recipes:

| I want | Use |
|---|---|
| The safest, plainest help | No blunder on, Think 3-5 s |
| Faster answers in bullet | Think Instant, Eco on |
| A cool phone | Eco on (it also pauses extra engines by itself when hot, see [section 13](#13-questions-people-ask)) |
| Attack and fast mates | Aggressive + Fast Checkmate |
| Practise gambits and traps | Use best Gambit/Trap, optionally Alien Gambit and Counter Gambit |
| See what to avoid | Worst move (red) |

## 8. Tryna once lose

![Tryna once lose](img/07-tryna-once-lose.svg)

For one game the engine refuses to win and plays like a 100 elo beginner.

1. Tap **Tryna once lose**. The pop-up asks: *The engine refuses to win and plays like a 100 elo player (once). Are you sure?* **Yes** or **No**.
2. **Yes** starts a new game. From now on the helper shows weak moves on purpose, chosen from the weakest 40% of the legal moves, and it never plays a checkmate or a stalemate, so it cannot win or draw by accident.
3. When the game is lost (your side is checkmated), the mode switches itself off and everything is normal again.
4. **Cancel Lose** (the same button while the mode is on) stops it at once, with no question, and the helper plays for the win again.

If the game ends some other way (a draw, or the opponent resigns), the mode stays on for the next game; tap Cancel Lose to stop it. While it is on, the other special switches (Aggressive, Alien, ...) are paused. It is on Android and Windows (Ctrl+L), not on iPhone.

## 9. Copy game (PGN) and Review game

**Copy game (PGN)** puts the whole game on the clipboard in standard chess notation (with check and mate marks, castling, promotion, en passant). Paste it into Lichess or Chess.com to analyse it there. Windows: Ctrl+P.

![Game review](img/08-review.svg)

**Review game (find mistakes)** lets Stockfish rate every position of your game and compare each move with its best move (about 5-10 seconds for a normal game). You get, for each side:

- an **accuracy** percentage (the Lichess win-percentage formula),
- the average loss in **centipawns** (100 = one pawn),
- how many **blunders, mistakes and inaccuracies** (3 / 1.5 / 0.7 pawns or more lost),
- the biggest mistakes with the move that was better.

On Android the short version appears in the helper window and the full report is copied to the clipboard; on Windows a window opens with a Copy button. Tap again while it runs to cancel. It needs the game from the start (not a game you joined in the middle) and a running Stockfish. A mate counts as 10 pawns and positions that are already clearly won or lost are not counted against you.

## 10. Windows PC

![The Windows window](img/09-pc-window.svg)

Install `ChessHelper-Setup.exe` or unzip the portable zip and start it (Java is inside). The window has the same board, blue boxes and switches as the phone, plus:

- **Typed moves.** Press **M** (or click the Board box) and type a move: `d5 g6`, `d5 to g6`, `d5-g6`, or with promotion `e7 e8 q`. Press Enter or **Play**. Either side's move works; illegal moves are refused.
- **Keybinds.** Press **Ctrl+K** or click **Keybinds…** to set your own keys: click **Set**, then "Tap your key". A key can belong to only one action.
- **Copy diagnostics**: a report for support (system, Java, engines found, switches; no moves).

![PC keys](img/10-pc-keys.svg)

The keys work while the Chess Helper window is active. There is no system-wide key hook, on purpose.

## 11. iPhone / iPad

The iPhone app has its own board with picture-in-picture and Stockfish 17. It is built by the **iOS** workflow on GitHub as an **unsigned IPA** (Actions → iOS workflow → the newest run → Artifacts; artifacts expire after 14 days). Apple only runs signed apps, so you need a sideloading tool such as AltStore or Sideloadly with your own Apple ID. The iPhone app does not have Aggressive, Eco, Tryna once lose, Copy PGN or Review.

## 12. Troubleshooting

![Troubleshooting](img/11-troubleshooting.svg)

- **The board is gone.** Open the Chess Helper app and tap **Fix: board missing (reset the window)**. Still nothing: allow *Display over other apps* and pop-ups, and set battery to unrestricted (**Open this app's phone settings**).
- **Ask for help.** Tap **Copy diagnostics** (Android start screen, or the PC button) and paste the text. It lists the phone, Android version, permission on/off, which engines started, the engine files and your switches. It never contains your moves or an account.
- **The phone gets hot.** Switch on **Eco mode**. The app also pauses the extra engines by itself.
- **The app will not install over the old one.** Builds older than `apk-53` used a different key: uninstall once, then install.
- **A big APK will not install.** Use `arm64-allengines-lite` or the plain `arm64` file.

## 13. Questions people ask

**Why does the thinking not feel instant?** A phone searches roughly 1-3 million positions per second. "Instant" thinks about 0.15 s; longer times are stronger. Eco mode, a lower think time and pondering (it already thinks while the opponent moves) make hints faster. Searching "5 million positions per millisecond" is not possible on any phone or PC.

**Is there an engine stronger than Stockfish inside?** No. SuperChess is the real Stockfish 19 (unmodified) plus extra engines that break ties and find mates. It is a very strong helper, but no promise of a win.

**What does the cooling pause do?** When the phone reports it is hot (about 42 °C or more) or the battery is 15% or less and not charging, the extra engines and the background guessing pause by themselves and the hint says so. Stockfish keeps thinking.

**What is Patricia?** An attacking chess engine by Adam Kulju (MIT license), used by Aggressive mode. Credits and license are in the repository (`licenses/Patricia-MIT.txt`).

**Is my game uploaded?** No. Nothing leaves your phone or PC. The only network use is the optional daily check for a newer version.

## 14. Small glossary

- **Evaluation / centipawns (cp):** the engine's score; 100 cp is about one pawn; positive = White is better.
- **Depth:** how many moves ahead the engine looked.
- **Positions per second (nodes/s):** the engine's speed.
- **Gambit:** an opening where a pawn or piece is given up for activity. **Trap:** a line that punishes a natural but wrong reply.
- **Pondering:** thinking about your next move while the opponent is still thinking.
- **Blunder / mistake / inaccuracy:** a move that loses 3 / 1.5 / 0.7 pawns or more compared with the best move.
- **PGN:** the standard text format for a chess game.
