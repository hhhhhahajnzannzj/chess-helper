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

## Auto move (new in 2.1)

* The button "Auto move" is OFF at the start. When you tap it, the script asks first; it turns on only after you say yes.
* It plays the suggested move on the page by itself, **only on your own turn**: it clicks the piece, then the square. If the page ignores clicks it tries dragging the piece, then a touch tap. After each try it looks at the board again and counts the move as played only when the board really changed.
* With Human-Like ON it waits a random time of 0.7 to 2.2 seconds first. Without it, 0.15 to 0.4 seconds.
* It makes one try for each position. If the page does not accept the clicks, the window says so and you play the move yourself (the arrow still shows it).
* Promotion: it chooses the piece in the page's promotion box (queen when the engine says queen). If the box cannot be found it says so.
* It does nothing when it is not sure whose turn it is (set "My piece"), and the helper window must not cover the board squares (drag the window away).
* Fair play: use Auto move only against the computer, for practice or for analysis. Engine help or auto-play in a game against a person breaks the rules of chess websites and can get the account closed.
* Not tried on the live sites: sites can check for real touches and refuse clicks made by a script. If that happens the window says "The page did not accept the clicks".

## Human-Like with the Aggressive engine (fixed in 2.1)

Aggressive used to skip Human-Like completely, so the accuracy of the whole game stayed 90+. Now Aggressive + Human-Like (or Aggressive + elo) plays human-like moves with a bigger chance for Patricia's attacking move. When the game so far is above the 70-85 % band, the script looks at many more candidate moves and lets a few more of them go, so the accuracy comes back into the band. The meter in the window is the script's own (Lichess formula); chess.com's game review uses its own formula and can show a different number.
