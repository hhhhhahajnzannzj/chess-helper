# Chess Helper userscript (version 2)

Install `chess-helper.user.js` in Tampermonkey or Violentmonkey, then open any chess game, puzzle or analysis page. The helper window opens by itself when a chess board is on the page (it stays hidden on other pages).

* Reads the board and whose turn it is from the page (no screenshot, no AI, no manual board). chess.com and lichess.org have exact readers; other sites are read by recognising the pieces (image names, `data-piece`, class names, aria labels, background images or chess symbols) and laying them on the board's 8 x 8 grid. Boards drawn on a canvas cannot be read.
* **Stockfish 19** (lite, WebAssembly, from cdn.jsdelivr.net or unpkg.com, 2 MB) and **Patricia 5.1** (built for the browser by `engines/build-patricia-wasm.sh`, 6 MB, from this repository) run in your browser. Both are kept in the browser after the first download.
* On your turn: two blue boxes and an arrow on the site's board. After you move it waits for the opponent.
* Window: Engine NORMAL/AGGRESSIVE, Fast Checkmate 100%, Avoid draws, Human-Like (accuracy of the whole game 70-85 %, with the typed elo if there is one), Hide debug, Type your elo, Think time, My piece, Both sides, How to use, gear.
* If the page blocks Web Workers, Patricia runs in the page; if no engine can start, the Lichess cloud eval is asked. Hide debug OFF lists every engine's state and the reason of a failure.
* Never moves a piece for you.

Use it for analysis, puzzles, practice and games against the computer. chess.com and lichess forbid engine help in games against people.

## Files

* `src/*.js` + `build.js`: the script is built by `node build.js` (the pieces are joined in file-name order into `chess-helper.user.js`).
* `engines/`: `build-patricia-wasm.sh` (+ `patricia_patch.py`, `noexc.c`, `tbstub.c`) compile Patricia 5.1 (MIT, (c) Adam Kulju, see `../licenses/Patricia-MIT.txt`) to one-thread WebAssembly; `patricia-5.1.wasm` is the result.
* `test/`: `core_test.js` and `logic_test.js` (Node, with the real engines), `browser_test.js` (Chromium and Playwright on mock pages: chess.com-like, lichess-like, four other board styles, a page without a board, a page that forbids workers, no network).

Stockfish.js is GPL-3.0, (c) the Stockfish developers and Chess.com, LLC. This script is GPL-3.0-or-later.

Not tried on the live sites or in a real userscript manager.
