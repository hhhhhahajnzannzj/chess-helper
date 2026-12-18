# Chess Helper userscript (version 2.3)

Install `chess-helper.user.js` in Tampermonkey or Violentmonkey, then open any chess game, puzzle or analysis page. The helper window opens by itself when a chess board is on the page (it stays hidden on other pages).

* Reads the board and whose turn it is from the page (no screenshot, no AI, no manual board). chess.com and lichess.org have exact readers; other sites are read by recognising the pieces (image names, `data-piece`, class names, aria labels, background images or chess symbols) and laying them on the board's 8 x 8 grid. Boards drawn on a canvas cannot be read.
* **Stockfish 19** (lite, WebAssembly, from cdn.jsdelivr.net or unpkg.com, 2 MB) and **Patricia 5.1** (built for the browser by `engines/build-patricia-wasm.sh`, 6 MB, from this repository) run in your browser. Both are kept in the browser after the first download.
* On your turn: two blue boxes and an arrow on the site's board (the best move). Yellow = a middle move, red = the worst move, each with its win chance and its accuracy. After you move it waits for the opponent.
* Window: Engine NORMAL/AGGRESSIVE, Fast Checkmate 100%, Avoid draws, Human-Like, Hide debug, Rating (read from the page), Think time (Instant / Fast / Normal / Deep), My piece, Both sides, Auto move, Best / Mid / Worst boxes, Block other squares, Show best line, Traps and gambits (OFF / Traps / Troll Gambit), Predict the opponent, Move icons, Hide the site arrows, Show variations, Analysis engine / Max time / Variations (like the chess.com analysis settings), the troll box, How to use, gear. The window scrolls.
* If the page blocks Web Workers, Patricia runs in the page; if no engine can start, the Lichess cloud eval is asked. Hide debug OFF lists every engine's state and the reason of a failure.
* Never moves a piece for you.

Use it for analysis, puzzles, practice and games against the computer. chess.com and lichess forbid engine help in games against people.

## Files

* `src/*.js` + `build.js`: the script is built by `node build.js` (the pieces are joined in file-name order into `chess-helper.user.js`).
* `engines/`: `build-patricia-wasm.sh` (+ `patricia_patch.py`, `noexc.c`, `tbstub.c`) compile Patricia 5.1 (MIT, (c) Adam Kulju, see `../licenses/Patricia-MIT.txt`) to one-thread WebAssembly; `patricia-5.1.wasm` is the result.
* `test/`: `core_test.js` and `logic_test.js` (Node, with the real engines), `browser_test.js` (Chromium and Playwright on mock pages: chess.com-like, lichess-like, four other board styles, a page without a board, a page that forbids workers, no network).

Stockfish.js is GPL-3.0, (c) the Stockfish developers and Chess.com, LLC. This script is GPL-3.0-or-later.

Not tried on the live sites or in a real userscript manager.


## What is new in 2.3

Tested on mock pages with the real Stockfish 19 and Patricia 5.1 in Chromium. **None of it is tried on the live chess.com or lichess.org, in a real userscript manager or on a phone.**

* **Three moves together, clearer.** Blue = best, yellow = middle, red = worst, all from the same quick search over every legal move (about 0.6 s after a position appears in the tests). The labels are bigger: win chance (or `M3`) and `acc N`. With "Block other squares" the squares of all shown moves stay free.
* **Move icons in about 0.35 s.** A first, lighter icon is drawn from the quick search right after the move, and replaced by the final rating when the next position has been searched to depth 10. The limits come from the chess.com help page (Best 0, Excellent up to 2 %, Good up to 5 %, Inaccuracy up to 10 %, Mistake up to 20 %, Blunder above 20 % expected points). **Chess.com does not publish the formula that turns an evaluation into expected points**, so the script uses its own curve and an icon can differ from chess.com (for example Best vs Excellent on a move that is nearly as good).
* **Analysis game is deleted**, because it was not the same as the chess.com game review. In its place are chess.com's analysis-board settings: **Analysis engine** (Stockfish 19 Lite, Stockfish 19 about 95 MB, or Engine off), **Max time** (3, 5, 10, 20, 30 s, Unlimited) and **Variations** (1 to 5). "Show variations" lists the lines with the evaluation from White's point of view. The 95 MB engine is downloaded only after it asks you; if it cannot be loaded, the Lite engine is used and the window says so. Torch 4 is not offered (no browser build is available to this project). A userscript runs the single-thread build, chess.com probably uses more threads, so depth and numbers can differ from chess.com's analysis.
* **Troll Gambit box.** Next to "Fast Checkmate 100%" there is a "troll" box. A number N means: the Troll Gambit book is used only up to move number N of the game (empty or 0 = the whole book). Typing a number also switches Traps and gambits to Troll Gambit. The book and its checks are unchanged: every book move is checked by the live engine first and no gambit is unstoppable.
* **Human-Like against a stronger opponent.** If the opponent's rating (read from the page) is higher than yours, the helper plays like `opponent - 50`: you 2000 vs 2500 plays like 2450; 2000 vs 2040 stays 2000; with no rating of yours it uses `opponent - 50`. The Rating line shows the number and the reason.
* **Block other squares: fixes.** "Dim" is now "On". The four-tap escape is removed. While a piece is held (mouse, pen or finger) the cover stays, even if the page redraws the board; a piece released on a covered square is sent back to its starting square by replaying the release there; however often you drop on covered squares the cover stays; it disappears only after one of the shown moves is played, or with the OFF button or Alt+H. **Lichess ignores events that a script sends, so the "send back" cannot work there; chess.com was not tried.**
* **Engine sources.** A copy of Stockfish 19 Lite (GPL-3.0, from the `stockfish` npm package) is in `engines/` as a fallback; jsDelivr may refuse the 95 MB package, so unpkg is also used.

## What is new in 2.2

All of this is tested on mock pages with the real Stockfish 19 and Patricia 5.1; **none of it is tried on the live sites or in a real userscript manager**.

* **Best / Mid / Worst boxes.** One more search over every legal move: blue = best, yellow = the middle one, red = the worst. Each box has a dark label with the win chance (or `M3` = mate in 3) and `acc N` = the accuracy of that move.
* **Move icons.** After each move Stockfish rates it (Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, Blunder) and the icon is drawn at the corner of the piece's square. The evaluations come from the searches the helper does anyway, so this costs nothing extra.
* **Analysis game** (removed again in 2.3, see above).
* **Predict the opponent.** While the opponent thinks, the engine guesses his move and prepares your answer. If he plays it, the answer is there almost at once (256 ms in the test, against 2.5 s of thinking). The window says "Prediction: the opponent probably plays ...".
* **Rating is read from the page.** The "Type your elo" box is gone. Human-Like plays like your rating (the Rating button can set 800 ... 2400 by hand). **Clocks** are read too: with little time left the helper thinks faster (2.8 s -> 0.8 s in the test).
* **Result box.** Checkmate, resignation (also "the opponent gave up"), draw and time-out are read from the page and shown as GAME OVER.
* **Block other squares** (OFF / On / Black). While a move is shown, every square except the box squares is covered and cannot be touched (clicks, drags and touches); see 2.3 for how a dropped piece is handled. Alt+H hides the whole helper. When the helper is not sure whose turn it is, it does not block.
* **Hide the site arrows** hides the green hint arrow of chess.com.
* **Think time: Instant** (0.2 s) as well as Fast, Normal and Deep.
* **Human-Like.** OFF = the real engine move, full strength. ON = a Stockfish-guided human of your rating; the whole-game accuracy is aimed at 71-77 % and lands between 70 and 85 % (not "always low": a game that is going well is not thrown away).
* **Traps and gambits / Troll Gambit.** A book of 701 lines (989 moves, about 2,200 positions, 42 named openings such as Englund, Blackmar-Diemer, Danish, Latvian, Elephant, Fried Liver) generated with Stockfish 19 by `engines/build-gambit-book.js`. *Traps* plays only book moves that cost next to nothing (at most 0.30 pawns); *Troll Gambit* also plays sharper gambit moves (at most 1.10 pawns worse). Every book move is checked by the live engine before it is played: never when you are already winning by 4 pawns or more, never when you are losing, never a move worse than -1.2. **No gambit is unstoppable:** a strong player or engine can refute these lines; the book only picks sound-looking tricky lines to give them chances to go wrong. `engines/verify-gambit-book.js` replays the book with chess.js (all 6,469 moves legal).
* **Variants.** Crazyhouse, Chess960, King of the Hill, Three-check, Antichess, Atomic, Horde and Racing Kings are recognised (page title, address, game headline, Chess960 and Horde boards); the helper then says that its engines only know normal chess and suggests no move. "It is normal chess: work anyway" overrides it. **Playing variants is not supported** (the ready-made Fairy-Stockfish build needs threads, which a normal page does not allow, and my own one-thread build is unfinished).
* **Honest engine line.** "Engine: Stockfish 19 · depth 18 · 1.2M nodes · 0.9 s" shows the real search; with "Hide debug" OFF the window shows what the engine calls itself ("id name"). If no engine can start and the answer comes from the Lichess cloud database, the window says so with a warning (that answer is instant because it is not a search).
* **Auto move** can be turned on in the window: it asks "is your opponent the computer?" inside the window (no browser pop-up), refuses games against people, and works on bot games, puzzles and offline boards.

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
