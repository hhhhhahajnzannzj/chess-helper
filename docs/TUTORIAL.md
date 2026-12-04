# Chess Helper - tutorial

This is the same tutorial that is **inside the app** (open it with **How to use** on the start screen; it is shown once on the first start, in English and Bahasa Indonesia).

## Welcome

Chess Helper is a floating chess board. YOU tap the moves of both players on it, and on your turn it shows the best move: a BLUE box on the piece, a BLUE box on the square it goes to, and an arrow.  
  
It does not read your screen and it does not play for you. Use it for practice and for games against the computer: most chess sites do not allow engine help in games against people.  
  
This tutorial takes about 3 minutes. Tap Next.

## 1. Download and install

1. Open the Releases page of the project and take the newest apk-number.  
2. Not sure which file? Choose ChessHelper-arm64.apk. Old 32-bit phones: arm32.  
3. Open the downloaded file and allow "install unknown apps" if Android asks.  
4. New versions install over the old one, your settings stay.

![1. Download and install](img/01-which-file.svg)

![1. Download and install](img/02-install-android.svg)

## 2. Start the helper

1. Open Chess Helper. Tap the first button and allow "Display over other apps".  
2. Tap Start Chess Helper. A small window with a board floats on top of everything.  
3. Open your chess game. Drag the helper by its title bar. The dash makes it small, the cross closes it (it asks first).  
4. Choose "My pieces": White or Black, the side YOU play.

![2. Start the helper](img/03-helper-window.svg)

## 2. Start the helper (PC)

1. Run ChessHelper.exe (or the installer's shortcut). The window has the board on the left and the buttons on the right.  
2. Choose "My pieces": White or Black, the side YOU play.  
3. Keep the window next to your chess game. "Always on top" keeps it visible.  
4. Press M and type a move like d5 to g6, or just click the board.

![2. Start the helper (PC)](img/09-pc-window.svg)

## 3. How a game goes

1. Tap every move on the helper board, for the opponent AND for you: first the piece, then its new square.  
2. On your turn the helper thinks and shows the move: blue boxes and an arrow.  
3. Make that move in your game, then tap Done (or tap the move yourself) so the helper board stays the same as the real game.  
4. Wrong tap? Use Undo move. A new game starts with New game.  
  
Turn it on at the START of the game: it counts the moves from the starting position (or use Edit board for another position).

![3. How a game goes](img/04-how-a-game-goes.svg)

## 4. The colours

BLUE = the move to play.  
CYAN = a Brilliant idea (a fork or a sound sacrifice), only when you switch Brilliant ideas on.  
RED = the move you played, shown only in the Review.  
  
The status line under the board says the move in words, the evaluation (plus = White is better), the thinking time and depth.

![4. The colours](img/05-colours.svg)

## 5. The switches

Tap a switch to turn it on or off. The most useful:  
? No blunder: checks every shown move. On by default.  
? Brilliant ideas: forks and sound sacrifices.  
? Hide debug: hides the move so the screen stays clean.  
? Fast Checkmate: only real mates.  
? Aggressive: attacks with checks.  
? Eco mode: cooler phone.  
? Think time: longer = stronger.  
The gear at the top hides or shows buttons. Long-press the gear to choose which buttons you want to see.

![5. The switches](img/06-switches.svg)

## 6. Brilliant and Hide debug

Brilliant ideas: when a FORK (one piece attacks two things at once, for example a knight attacking king and rook) or a sound sacrifice is about as good as the engine's best move, the helper shows it and says "Brilliant" in the note. It never shows a risky idea.  
  
Hide debug: the move, the box, the arrow and the move text are hidden, so nothing disturbs your screen. These are still shown: a forced mate, a Brilliant move, the Review and the checkmate message.  
  
Opponent mistake alert: when the opponent's last move gave you a big advantage, the status says MISTAKE or BLUNDER by the opponent.

## 7. Edit board

Use it to continue from any position (a puzzle, or a game you joined in the middle).  
1. Tap Edit board.  
2. Pick a piece (top row = white, bottom row = black) and tap squares to spawn it.  
3. Tap a piece with another piece to change it. Tap the same piece again, or use Delete, to remove it.  
4. Move: tap a piece, then its new square.  
5. Choose who moves next. Each side needs exactly one king.  
6. Apply starts the game from that position. Cancel keeps your old game.

![7. Edit board](img/12-edit-board.svg)

## 8. Review game

Tap Review game. Stockfish rates your whole game, then you can browse it:  
? Next / Previous jump to every mistake and every brilliant move.  
? RED arrow = the move that was played. BLUE arrow = the better move.  
? Symbols: !! brilliant, ?! inaccuracy, ? mistake, ?? blunder.  
? Summary shows accuracy and the counts for both sides.  
? Copy report copies the text. Close review goes back to your game.

![8. Review game](img/08-review.svg)

## 9. Tryna once lose

For one game the helper shows weak moves (about 100 elo) and never wins. It asks "Are you sure?" first. After the loss it switches itself off. Tap Cancel Lose at any time to go back to normal. Handy to practise, or to let a weaker friend win.

![9. Tryna once lose](img/07-tryna-once-lose.svg)

## 10. Windows PC

The PC version has the same switches. You can type moves: press M, write d5 to g6 and press Enter. Keys: Ctrl+K shows and changes every key. Enter = Done, Backspace = Undo, Ctrl+N = New game.

![10. Windows PC](img/09-pc-window.svg)

![10. Windows PC](img/10-pc-keys.svg)

## 11. Send a request

Found a bug, want a new feature, or have an idea? Tap "Request" on the start screen (PC: the Request button).  
1. Choose Bug, Feature, Idea or Other.  
2. Write your message and tap Send. It is saved on your device.  
3. Tap "Deliver to the admin": a page opens with your message already filled in. Press its green Create button (a GitHub account is needed).  
The app version and device model are added so a bug can be fixed. No name, no account data.

## 12. Something is wrong?

? Board not visible: open the Chess Helper app and tap "Fix: board missing".  
? Still nothing: allow "Display over other apps" and pop-up windows, and set battery to no restrictions.  
? Phone hot: switch on Eco mode.  
? Ask for help: tap "Copy diagnostics" and paste it to the person who helps you (it has no moves and no account).  
  
You can open this tutorial again from the start screen: "How to use".

![12. Something is wrong?](img/11-troubleshooting.svg)

