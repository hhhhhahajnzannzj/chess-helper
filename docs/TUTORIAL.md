# Chess Helper - tutorial

This is the same tutorial that is **inside the app** (open it with **How to use** on the start screen; it is shown once on the first start, in English and Bahasa Indonesia).

## Welcome

Chess Helper is a floating chess board. YOU copy the moves of the game onto it, and on your turn it shows the best move: a BLUE box on the piece, a BLUE box on the square it goes to, and an arrow.  
  
It does not read your screen by itself and it does not play for you (on Android, the optional AI helper reads ONE picture of your screen, only when you tap its button; see page 15). Use it for practice and for games against the computer: most chess sites do not allow engine help in games against people.  
  
This tutorial takes about 3 minutes. Tap Next. Tap any picture to zoom it.

## 1. Download and install

1. Open the Releases page of the project and take the newest apk-number.  
2. Not sure which file? Choose ChessHelper-arm64.apk. Old 32-bit phones: arm32. If it says "App not installed as package appears to be invalid": download the file again (a cut-off download is invalid), uninstall the old Chess Helper first, and keep a few GB free.  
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
CYAN = a Brilliant move (a real piece sacrifice that the engine confirms), only when you switch Brilliant ideas on. Brilliant Rain draws every Brilliant move it finds in cyan, and sound tactics (forks, skewers) in a lighter blue.  
RED = the move you played, shown only in the Review.  
  
The status line under the board says the move in words, the evaluation (plus = White is better), the thinking time and depth. Hide debug hides all of that text, except "Checkmate in N moves!" and the checkmate alert.

![5. The colours](img/05-colours.svg)

## 6. The switches

Tap a switch to turn it on or off. The most useful:  
? Brilliant ideas: real sacrifices that are sound.  
? Hide debug: hides all the text, except a mate and the checkmate alert; never the box or the arrow.  
? Fast Checkmate: only real mates.  
? Aggressive: attacks with checks.  
? Eco mode: cooler phone.  
? Think time: longer = stronger.  
The risk check (every shown move is checked against the best move) is always on and has no switch.  
The gear at the top hides or shows buttons. Long-press the gear to choose which buttons you want to see.

![6. The switches](img/06-switches.svg)

## 7. Brilliant and Hide debug

Brilliant ideas: a Brilliant move is a REAL sacrifice (you give up a piece or more, and it is not forced) that the engine still rates about as good as its best move, in a position that was not already won. The piece must really stay lost: after the opponent's best reply and your best follow-up you are still a piece down (or it leads to a mate). It is shown in cyan with the idea. A fork or a skewer is a good tactic but not a sacrifice, so it is shown as "Tactic", never as Brilliant. When you play a Brilliant move, the Review marks it Brilliant too.  
  
Hide debug: hides all the status text. Only "Checkmate in N moves!" and the checkmate / game-over alert are still written (and real errors). The blue box and the arrow always stay on the board.  
  
Opponent mistake alert: when the opponent's last move gave you a big advantage, the status says MISTAKE or BLUNDER by the opponent (hidden by Hide debug).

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

Tap Review game. Stockfish rates every move of your game deeply (about a second a move), then you can browse it:  
? The big number at the top is the ACCURACY of White and of Black (names are White and Black).  
? Nine grades are counted for each side: Brilliant, Very Good, Best, Excellent, Good, Theoretical (opening book), Inaccuracy, Mistake, Blunder.  
? Next / Previous jump to every mistake and every Brilliant move.  
? RED arrow = the move that was played. BLUE arrow = the better move.  
? The same game always gives the same review. A move the helper showed you as Brilliant is Brilliant here too.  
? If Any move was used in the game, the review is not possible (it only understands real chess).  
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
2. Write your message and tap Done.  
3. The app asks "Send to GitHub?" Tap Yes: a GitHub page opens with your message already filled in. Press its green Create button (a GitHub account is needed). Tap No to go back and keep editing.  
Nothing is saved on your device. The app version and device model are added so a bug can be fixed. No name, no account data.

## 13. Something is wrong?

? Board not visible: open the Chess Helper app and tap "Fix: board missing".  
? Still nothing: allow "Display over other apps" and pop-up windows, and set battery to no restrictions.  
? "Feature not available" for Display over other apps: use "Use the board inside this app".  
? Phone hot: switch on Eco mode.  
? Ask for help: tap "Copy diagnostics" and paste it to the person who helps you (it has no moves and no account).  
  
You can open this tutorial again from the start screen: "How to use".

![13. Something is wrong?](img/11-troubleshooting.svg)

## 14. Brilliant Rain, Any move, Type your elo

Brilliant Rain: needs Brilliant ideas (turning Rain on turns Brilliant ideas on). It looks at EVERY legal move in the position (not only a few) and draws every real Brilliant move it finds in cyan, with sound tactics in lighter blue. In most positions there is NO Brilliant move, and then it says so: it never invents one. Because it rates every move, it thinks longer, so turning it on asks "This will make longer think, because is calculate many Briliant move. Are you sure to enable this?" (Yes / No).  
  
Any move: any piece can move to any square (not onto your own piece, and a king can never be captured). Turning it on asks "This will make any piece can move any square, are you sure to enable this?" (Yes / No). A jump that would leave your own king in check is refused. After such a move the game is not real chess any more, so the Review is not available for that game.  
  
Type your elo: a pop-up opens over the board (the app does not open) with a number pad. Type a number from 100 to 3000 and tap Done. The helper then shows moves like a player of that elo: 400 plays like a first-week beginner (it hangs pieces), 1200 like a club player, 2000 like a strong player. It can still win at any elo (it always takes a mate in one). It is an approximation, not an official rating. Every other feature keeps working with it. Tap it again and choose Turn off for full strength.  
  
Avoid draws (on by default): when the move to show would repeat a position, trade into a dead draw or stalemate, the helper shows the best move that does not, if it is no more than 80 cp worse. It cannot stop a draw the position or the opponent forces, and when you are clearly worse a draw is allowed (it is then a good result).

## 15. AI helper (optional, Android)

The AI helper reads the board from your screen, so you do not have to tap every move. It needs your own Google Gemini API key (free at aistudio.google.com/apikey). The AI does NOT play and does not make Stockfish stronger: it only reads where the pieces are. Chess Helper's engine then finds the move.  
  
1. On the start screen, paste your key into the box "Enter Gemini api key (Optional)" and tap "Save key and test it". When Google accepts the key, the "AI helper" switch unlocks. Turn it ON, then tap Start.  
2. In the floating window a new button appears: "AI: read the screen".  
3. Open your chess game and tap that button. The first time, Android asks to share your screen: allow it (choose the whole screen, or your chess app). The helper window hides for a moment so it does not cover the board.  
4. One picture of the screen goes to Gemini, the AI reads the board, and the engine shows the move: the BLUE boxes and the arrow appear on the floating board.  
  
Automatic mode: tap "AI auto-read" (with the local model it is called "Auto Read (Local Model)"). Android asks to share the screen once; when you allow it, auto-read is still OFF. Tap the button again to turn it ON (if My pieces is White it reads the board once right now; if My pieces is Black a box asks "Turn on this if your opponent move the piece!" with Enable / Disable, because White moves first). From then on you do not tap anything: the helper watches the board area of the screen about 7 times a second (free, no AI is used for it). When the squares that changed are exactly the squares of ONE legal move of your game, that move is played at once (instant, no waiting for the AI), and the AI checks the first such move and then every 5th one (few screenshots). If the move cannot be told for sure (a promotion, a recapture), the AI reads the board. The BLUE boxes and the arrow appear when it is your turn; on the opponent's turn it waits. The reading never edits your game: the same board changes nothing, one or two moves are ADDED to your game (the history stays), the start position starts a new game. A board that does not follow your game is read a second time, and only if it is the same again the game restarts from what the screen shows. Tap the button to pause (OFF) and again to continue (ON): the screen permission stays. Notes: put the helper window where it does not cover the game board; the first read of the whole screen takes a few seconds and later reads are faster (only the board is sent); it never calls the AI when nothing changed, and it waits longer after a useless read, so the free Gemini limit lasts. It always starts OFF when the helper starts.
  
Good to know:  
• The picture is sent to Google Gemini only when you tap the button. Nothing is sent by itself and Chess Helper keeps no picture. Your key stays on this phone (Remove key deletes it). Google's free limits apply; when one model is busy the next one is tried.  
• Screen sharing stays on so you can tap again without the question. It ends when you close the helper, when you tap Stop in its notification, or after 10 minutes without use.  
• One tap on "AI: read the screen" follows your game too: the same board changes nothing, new moves are added and the history stays. Only the very first reading of a game that is already running (or a board that does not follow your game, which opens in Edit board first) sets the starting position.  
• Crash safety: the on-phone model runs in its own process, so even if it crashes or Android closes it for memory, Chess Helper keeps running and starts it again on the next read.  
• When the Local Model is ON, the cloud "AI helper" is disabled (switched off in the app) and only the local model reads.
• The AI can make mistakes (it can swap a bishop and a knight). When the position is illegal or has too many pieces, the board opens in Edit board so you can fix it, then press Apply. In the app you can turn "Apply the AI's board at once" off to always check first.  
• If the AI cannot tell which side is at the bottom it uses your "My pieces" setting and says so. If a king would be in check it changes the side to move for you.  
• Long-press the button to read a screenshot from your gallery instead. A game that blocks screenshots cannot be read. With the board inside the app (phones that block floating windows) the button reads a screenshot.  
• Use it for practice and games against the computer. Most chess sites do not allow engine help in games against people.  
  
**More ways to read the board:**  
• API Model Hub (start screen, the button under the AI helper): add providers with their own keys: Google Gemini, OpenAI, Anthropic, OpenRouter, Cloudflare Workers AI, Ollama or any compatible service. Pick FREE (only free models), PAID (only paid models you set up) or BOTH (free first). ONE-KEY uses a single key; MULTI-KEY uses several keys and switches by itself when one hits a rate limit, a usage limit or an outage. A key that is wrong, or a provider without billing, is not retried; a busy model rests for a while and the next eligible one answers. The status line names the model that answered. Free limits are the provider's own: nothing here makes them unlimited. Keys are encrypted on the phone and are never shown or logged.  
• Local model: "Use Local Model (Recommended for offline use, but requires a large download)" asks "Are you sure about downloading a local model?" (Model: Qwen3-VL 2B, with its real size read from the server) and then downloads it in the background with a notification. It continues after the app is closed or the network drops, can be paused, and only a complete, verified file counts as installed. For long downloads set the phone's battery usage for Chess Helper to "Unrestricted" (Phone settings > Apps > Chess Helper > Battery): Chess Helper cannot change that setting itself. The on-phone runtime is optional in a build (64-bit APK); when it is not inside, the setting says so and nothing is downloaded. Reading on the phone is slower than the cloud and may be less accurate. If a cloud provider is also set up and the local model fails, the cloud one answers and the status line says so.  
• Windows: the PC app has the same API Model Hub (button "API Model Hub..."), "AI: read the screen" and "AI auto-read" (main screen: put the helper window beside the game). Keys are encrypted in your user folder (.chesshelper); Windows' own secure store is not used. For a model on the PC, add Ollama (for example qwen3-vl:2b) as a provider: the PC app has no built-in model download.

## 16. Human-Like

Human-Like makes the helper play like a human of YOUR elo. First tap "Type your elo" and type your elo; Human-Like needs it (if you tap Human-Like first, the elo pop-up opens and Human-Like switches on when you save the elo). Then the shown moves are the ones a player of that elo would play: mostly good, sometimes a natural inaccuracy, never a crazy blunder into a mate, and a mate in one is always played. The helper keeps the average accuracy of the whole game between 75% and 80% (it steers towards the middle, about 77%) whatever the elo: a higher elo makes fewer and smaller mistakes, a lower elo more and bigger ones, but the average stays in that band. Accuracy here is measured with the helper's own engine (the same win-chance formula Lichess uses), so another site may show a slightly different number; it is an approximation, not an official rating. The count starts again with every new game or new position. Tap Human-Like again to turn it off; "Turn off" in the elo pop-up turns both off.
