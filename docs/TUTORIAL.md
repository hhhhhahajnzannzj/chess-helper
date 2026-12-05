# Chess Helper - tutorial

This is the same tutorial that is **inside the app** (open it with **How to use** on the start screen; it is shown once on the first start, in English and Bahasa Indonesia).

## Welcome

Chess Helper is a floating chess board. YOU copy the moves of the game onto it, and on your turn it shows the best move: a BLUE box on the piece, a BLUE box on the square it goes to, and an arrow.  
  
It does not read your screen and it does not play for you. Use it for practice and for games against the computer: most chess sites do not allow engine help in games against people.  
  
This tutorial takes about 3 minutes. Tap Next. Tap any picture to zoom it.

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
  
Your phone says "Feature not available" for Display over other apps? Some phones switch it off because it slows them down, and no app can turn it on again. Tap "Use the board inside this app" instead: the same board opens inside Chess Helper. Put it next to your chess game with split screen if your phone has that, or switch between the two apps.

![2. Start the helper](img/03-helper-window.svg)

## 2. Start the helper (PC)

1. Run ChessHelper.exe (or the installer's shortcut). The window has the board on the left and the buttons on the right.  
2. Keep the window next to your chess game. "Always on top" keeps it visible.  
3. Click the pieces on the board, or press M and type a move like d5 to g6.

![2. Start the helper (PC)](img/09-pc-window.svg)

## 3. How to play (read this)

5 easy steps:  
  
1. Look at YOUR pieces in your chess game. White or Black? On the floating board, scroll down and tap "My pieces" until it shows your colour.  
  
2. The opponent moves in your chess game. Copy that move: on the floating board, tap the same piece, then the same square.  
  
3. Wait a moment. The helper thinks and shows your move.  
  
4. You see a blue box on the piece, a blue box on the square and an arrow. Make that same move in your chess game. Then tap Done, so the floating board has your move too.  
  
5. Repeat until you win!  
  
If you are f*cking dumb, don't use this sh*t. My patience is f*cking low. End.

![3. How to play (read this)](img/13-quick-steps.svg)

## 4. The buttons while you play

? Done: puts the shown move on the floating board (you can also tap the move yourself).  
? Undo move: takes back the last move. You tapped wrong? Use this.  
? New game: starts again (it asks first).  
? Turn the helper on at the START of the game: it counts the moves from the starting position (or use Edit board for another position).  
? A pawn reaches the last row? A chooser asks what it becomes.

![4. The buttons while you play](img/04-how-a-game-goes.svg)

## 5. The colours

BLUE = the move to play.  
CYAN = a Brilliant idea (a fork, a skewer or a sound sacrifice), only when you switch Brilliant ideas on.  
RED = the move you played, shown only in the Review.  
  
The status line under the board says the move in words, the evaluation (plus = White is better), the thinking time and depth. Hide debug can hide that line.

![5. The colours](img/05-colours.svg)

## 6. The switches

Tap a switch to turn it on or off. The most useful:  
? Brilliant ideas: forks, skewers and sound sacrifices.  
? Hide debug: hides the text, never the box or the arrow.  
? Fast Checkmate: only real mates.  
? Aggressive: attacks with checks.  
? Eco mode: cooler phone.  
? Think time: longer = stronger.  
The risk check (every shown move is checked against the best move) is always on and has no switch.  
The gear at the top hides or shows buttons. Long-press the gear to choose which buttons you want to see.

![6. The switches](img/06-switches.svg)

## 7. Brilliant and Hide debug

Brilliant ideas: when a FORK (one piece attacks two things at once), a SKEWER (a strong piece must move and the piece behind it is lost) or a sound sacrifice is about as good as the engine's best move, the helper shows it in cyan and says what the idea is. It never shows a risky idea. When you play it, the Review marks that move Brilliant too.  
  
Hide debug: hides the status text only (the line under the board). The blue box and the arrow always stay on the board. These are still written: a forced mate, a Brilliant move, game over, the Review.  
  
Opponent mistake alert: when the opponent's last move gave you a big advantage, the status says MISTAKE or BLUNDER by the opponent.

## 8. Edit board

Use it to continue from any position (a puzzle, or a game you joined in the middle).  
1. Tap Edit board.  
2. Pick a piece (top row = white, bottom row = black) and tap squares to spawn it. There is no limit on how many.  
3. Tap a piece with another piece to change it. Tap the same piece again, or use Delete, to remove it.  
4. Move: tap a piece, then its new square.  
5. Choose who moves next. Each side needs exactly one king, no pawns on the first or last row.  
6. Apply starts the game from that position. Cancel keeps your old game.

![8. Edit board](img/12-edit-board.svg)

## 9. Review game

Tap Review game. Stockfish rates every move of your game, then you can browse it:  
? Next / Previous jump to every mistake and every brilliant move.  
? RED arrow = the move that was played. BLUE arrow = the better move.  
? Symbols: !! brilliant, ?! inaccuracy, ? mistake, ?? blunder.  
? Summary shows accuracy and the counts for both sides.  
? The same game always gives the same review, however many times you open it. A move the helper showed you as Brilliant is Brilliant here too.  
? Nothing is copied by itself. Copy report copies the text if you want it. Close review goes back to your game.

![9. Review game](img/08-review.svg)

## 10. Tryna once lose

For one game the helper shows weak moves (about 100 elo) and never wins. It asks "Are you sure?" first. After the loss it switches itself off. Tap Cancel Lose at any time to go back to normal. Handy to practise, or to let a weaker friend win.

![10. Tryna once lose](img/07-tryna-once-lose.svg)

## 11. Windows PC

The PC version has the same switches. You can type moves: press M, write d5 to g6 and press Enter. Keys: Ctrl+K shows and changes every key. Enter = Done, Backspace = Undo, Ctrl+N = New game.

![11. Windows PC](img/09-pc-window.svg)

![11. Windows PC](img/10-pc-keys.svg)

## 12. Send a request

Found a bug, want a new feature, or have an idea? Tap "Request" on the start screen (PC: the Request button).  
1. Choose Bug, Feature, Idea or Other.  
2. Write your message and tap Send. It is saved on your device.  
3. Tap "Deliver to the admin": a page opens with your message already filled in. Press its green Create button (a GitHub account is needed). That is how the admin receives it, and the request is then visible on the project's GitHub page.  
The app version and device model are added so a bug can be fixed. No name, no account data.

## 13. Something is wrong?

? Board not visible: open the Chess Helper app and tap "Fix: board missing".  
? Still nothing: allow "Display over other apps" and pop-up windows, and set battery to no restrictions.  
? "Feature not available" for Display over other apps: use "Use the board inside this app".  
? Phone hot: switch on Eco mode.  
? Ask for help: tap "Copy diagnostics" and paste it to the person who helps you (it has no moves and no account).  
  
You can open this tutorial again from the start screen: "How to use".

![13. Something is wrong?](img/11-troubleshooting.svg)

