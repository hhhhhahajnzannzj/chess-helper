# Chess Helper (Android and Windows PC)

A chess practice helper with a board you move by hand. You tap (or, on the PC, type) the moves of both sides; on your turn it
shows the best move with a BLUE box on the piece, a BLUE box on the target square and an arrow. It reads nothing from the screen.
Use it for practice and for games against the computer: most chess sites forbid engine help in games against people.

Third-party: Patricia (Adam Kulju, MIT license, `licenses/Patricia-MIT.txt`) for Aggressive mode.

**Engine: SuperChess** = the official, unmodified Stockfish 19 plus companion engines (Reckless, ShashChess, PlentyChess, Triumviratus; only the ones that could be built for the version you install).

## Downloads (Releases, newest `apk-<number>`)
| File | For |
|---|---|
| `ChessHelper-arm64.apk` | almost every phone (choose this if unsure) |
| `ChessHelper-arm32.apk` | old / 32-bit phones |
| `ChessHelper-arm64-allengines-lite.apk` | 64-bit phones, more engines (~330 MB) |
| `ChessHelper-arm64-allengines.apk` | 64-bit phones, all engines (~600 MB; some phones refuse such a big file) |
| `ChessHelper-arm32-allengines.apk` | 32-bit phones, SuperChess + ShashChess |
| `ChessHelper-Windows-portable.zip` / `ChessHelper-Setup.exe` | Windows PC (Java inside) |
| `ChessHelper-Windows-allengines.zip` | Windows PC with ShashChess and Reckless (AVX2) |

The iPhone/iPad version is no longer supported (removed).

## Features
No blunder (risk check) · Use best Gambit/Trap (~420 book lines) · **Alien Gambit** (the line from the "5 Alien Gambit traps" video, always a gambit) · Fast Checkmate · **Aggressive** (Patricia 5.1, an attacking engine, plus checks, then mate; adds no thinking time) · Counter Gambit/Trap · **Brilliant ideas** (forks and sound sacrifices, shown only when about as good as the best move) · **Hide debug** (hides the move; mate and Brilliant still show) · Think time (Instant to 30 s) · pondering · **Eco mode** (Stockfish only, fewer threads, cooler) · automatic cooling pause when the phone is hot or the battery low · thinking time/speed shown in every hint · My pieces · Board size.

**Tryna once lose** (Yes/No pop-up; the helper shows ~100 elo weak moves for one game and never wins, then returns to normal; **Cancel Lose** stops it) · **Copy game (PGN)** (paste into Lichess/Chess.com). Android and PC.

**Review game** (Stockfish rates every position; a browser with Previous/Next through every mistake and brilliant move, a red arrow for your move and a blue arrow for the better one, symbols ?? ? ?! !!, accuracy % per side; Android and PC) · **Edit board** (spawn, delete, change and move pieces, choose who moves, then continue from that position) · **opponent-mistake alert** · **Request** (bug / feature / idea / other, delivered to the project as a ready-filled GitHub issue) · PC **Copy diagnostics**.

Android: floating window, **Fix: board missing** button, **Copy diagnostics** button (a report to paste to support), daily update check (can be turned off), one fixed signing key so updates install over the old app.
PC: **keybinds** (Ctrl+K, "tap your key") and **typed moves** (`d5 to g6`, press M); Ctrl+9 = Eco, Ctrl+7 = Brilliant, Ctrl+8 = Hide debug, Ctrl+L = Tryna once lose, Ctrl+P = Copy PGN, Ctrl+E = Edit board, Ctrl+R = Review, Ctrl+H = tutorial.

**The tutorial is inside the app** (English and Bahasa Indonesia, with pictures; shown on the first start, and under **How to use** on the start screen). The same text with the pictures: [`docs/TUTORIAL.md`](docs/TUTORIAL.md).

More detail: `README.md` inside the source zip (`ZChessHelper-*.zip`). Android builds, Windows builds and the release are made by `.github/workflows/build.yml`.
