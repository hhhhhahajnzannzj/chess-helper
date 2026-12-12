# Chess Helper userscript

Install `chess-helper.user.js` in Tampermonkey or Violentmonkey, then open a game, a puzzle or the analysis page on chess.com or lichess.org. The helper panel opens by itself.

* Reads the board from the page (no screenshot, no AI).
* Runs Stockfish 18 (lite, WebAssembly) in the browser. The files come from cdn.jsdelivr.net, about 7 MB, once.
* Draws two blue boxes and an arrow on the site's board on your turn.
* Fallback: the Lichess cloud eval (known positions only) when the browser blocks the engine.
* Never moves a piece for you.

Use it for analysis, puzzles, practice and games against the computer. chess.com and lichess forbid engine help in games against people.

Stockfish.js is GPL-3.0, (c) the Stockfish developers and Chess.com, LLC. This script is GPL-3.0-or-later.

Tests: `core_test.js`-style checks of the position logic run in Node (`require` the file), and the page behaviour was checked in Chromium on mock chess.com and lichess pages. It has not been tried on the live sites.
