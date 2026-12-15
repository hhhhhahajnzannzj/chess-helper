# Chess Helper userscript (version 2)

Install `chess-helper.user.js` in Tampermonkey or Violentmonkey, then open any chess game, puzzle or analysis page. The helper window opens by itself when a chess board is on the page (it stays hidden on other pages).

* Reads the board and whose turn it is from the page (no screenshot, no AI, no manual board). chess.com and lichess.org have exact readers; other sites are read by recognising the pieces (image names, `data-piece`, class names, aria labels, background images or chess symbols) and laying them on the board's 8 x 8 grid. Boards drawn on a canvas cannot be read.
* **Stockfish 19** (lite, WebAssembly, from cdn.jsdelivr.net or unpkg.com, 2 MB) and **Patricia 5.1** (built for the browser by `engines/build-patricia-wasm.sh`, 6 MB, from this repository) run in your browser. Both are kept in the browser after the first download.
* On your turn: two blue boxes and an arrow on the site's board. After you move it waits for the opponent.
* Window: Engine NORMAL/AGGRESSIVE, Fast Checkmate 100%, Avoid draws, Human-Like (accuracy of the whole game 70-85 %, with the typed elo if there is one), Hide debug, Type your elo, Think time, My piece, Both sides, Auto move, How to use, gear.
* If the page blocks Web Workers, Patricia runs in the page; if no engine can start, the Lichess cloud eval is asked. Hide debug OFF lists every engine's state and the reason of a failure.
* Never moves a piece for you.

Use it for analysis, puzzles, practice and games against the computer. chess.com and lichess forbid engine help in games against people.

## Files

* `src/*.js` + `build.js`: the script is built by `node build.js` (the pieces are joined in file-name order into `chess-helper.user.js`).
* `engines/`: `build-patricia-wasm.sh` (+ `patricia_patch.py`, `noexc.c`, `tbstub.c`) compile Patricia 5.1 (MIT, (c) Adam Kulju, see `../licenses/Patricia-MIT.txt`) to one-thread WebAssembly; `patricia-5.1.wasm` is the result.
* `test/`: `core_test.js` and `logic_test.js` (Node, with the real engines), `browser_test.js` (Chromium and Playwright on mock pages: chess.com-like, lichess-like, four other board styles, a page without a board, a page that forbids workers, no network).

Stockfish.js is GPL-3.0, (c) the Stockfish developers and Chess.com, LLC. This script is GPL-3.0-or-later.

Not tried on the live sites or in a real userscript manager.

## Auto move (back in 2.2, with a page check)

* **Only where it is allowed.** Auto move plays only on offline / local boards (`file:` pages, `localhost`), chess.com games against the computer (`/play/computer`), puzzles, lessons, practice and analysis pages, Lichess puzzles and analysis boards, and Lichess games against the computer or a BOT account. On every other page, including every game against a person, it refuses: the button does not turn on, and if the page changes to such a game while it is ON (single-page sites) it turns itself OFF and says why. A page that is not recognised is refused.
* The button "Auto move" is OFF at the start, and OFF again on every page load (it is never remembered). When you tap it, the script asks first; it turns on only after you say yes.
* It plays the suggested move by itself, **only on your own turn**: it clicks the piece, then the square. If the page ignores clicks it tries dragging the piece, then a touch tap. After each try it looks at the board again and counts the move as played only when the board really changed (or when the computer has answered already).
* One move is never sent twice: only one move is played at a time, the same move on the same position is not sent again within 5 seconds, and if the board changes between the two clicks (the opponent or you moved) the second click is not sent.
* A board that is partly outside the window is scrolled into view first. The helper window must not cover the board squares (drag the window away); the script's own "block" layer is clicked through.
* With Human-Like ON it waits a random time of 0.7 to 2.2 seconds first. Without it, 0.15 to 0.4 seconds.
* Debug log: with "Hide debug" OFF the window shows the page check and the last lines of the Auto move log (the plan, the squares it clicks, which way was tried, what the board did). The same lines go to the browser console as "debug" messages.
* Promotion: it chooses the piece in the page's promotion box (queen when the engine says queen). If the box cannot be found it says so.
* It does nothing when it is not sure whose turn it is (set "My piece").
* **Why clicks failed on Lichess (the exact cause).** The Lichess board (the Chessground library) throws away every mouse or touch event that a script makes: its input code starts with `if (!(s.trustAllEvents || e.isTrusted)) return;` (chessground `drag.ts`), and a script can only make events with `isTrusted = false`. With that check switched off the same clicks play correctly for White and for Black at the bottom, so the coordinates, orientation and timing are right. A userscript cannot create real (trusted) input. On a Lichess game against the computer Auto move therefore first tries the page's own connection (`site.socket` / `lichess.socket`, the "move" message). This path is **not verified on the real Lichess** (it is tested only against a stand-in). On Lichess puzzles and analysis boards the clicks stay ignored: the arrow is shown, you play the move.
* Chess.com: the clicks are made as a finger would make them; not verified on the live site (it may also refuse them).
* Fair play: use Auto move only offline, in puzzles and against the computer. Engine help or auto-play in a game against a person breaks the rules of chess websites and can get the account closed.

## Human-Like with the Aggressive engine (fixed in 2.1)

Aggressive used to skip Human-Like completely, so the accuracy of the whole game stayed 90+. Now Aggressive + Human-Like (or Aggressive + elo) plays human-like moves with a bigger chance for Patricia's attacking move. When the game so far is above the 70-85 % band, the script looks at many more candidate moves and lets a few more of them go, so the accuracy comes back into the band. The meter in the window is the script's own (Lichess formula); chess.com's game review uses its own formula and can show a different number.
