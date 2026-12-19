    // ====================================================================== the helper window (the same look and buttons as the app's floating window)
    const FEATURES = [
        ['power', 'Helper ON / OFF'], ['engine', 'Engine: Stockfish 19 / Patricia 5.1'], ['mate', 'Fast Checkmate 100%'], ['draws', 'Avoid draws'],
        ['human', 'Human-Like'], ['hidedebug', 'Hide debug'], ['rating', 'Rating (read from the page)'], ['think', 'Think time'],
        ['side', 'My piece'], ['both', 'Both sides'], ['auto', 'Auto move'], ['delay', 'Auto move delay'], ['three', 'Best / Mid / Worst boxes'], ['block', 'Block other squares'],
        ['line', 'Show best line'], ['gambit', 'Traps and gambits'], ['troll', 'Troll Gambit'], ['predict', 'Predict the opponent'], ['icons', 'Move icons'], ['arrows', 'Hide the site arrows'],
        ['sound', 'Turn sound'], ['opening', 'Show opening'],
        ['tablebase', 'Tablebase (7-piece)'], ['danger', 'Danger check'], ['safemove', 'Safe-Move mode'], ['openingplus', 'Opening + opponent replies'],
        ['oppprof', 'Opponent profile'], ['smartclock', 'Smart clock'], ['evalbar', 'Eval bar + mate counter'], ['premove', 'Premove hint'],
        ['selftest', 'Self-test button'], ['adapters', 'Site adapter modules'], ['coach', 'Coach notes + engine lines'],
        ['revset', 'Game Review settings'], ['review', 'Game Review'], ['device', 'Device (PC / Mobile)'], ['howto', 'How to use']
    ];
    const HOW_TO = 'The window opens by itself when a chess board is on the page. Scroll this window if it is long.\n\n' +
        '• It reads the board, whose turn it is, the ratings and the clocks from the page. On YOUR turn the boxes and the arrow show the move; after you play it waits for your opponent.\n' +
        '• Blue = the best move, yellow = a middle move, red = the worst move. Each box has its win chance (or M3 = mate in 3) and "acc" = the accuracy of that move.\n' +
        '• Engine: Stockfish 19 (normal) or Patricia 5.1 (Aggressive: attacks and checks, but only when Stockfish rates the move safe). The line "Engine: ... depth ... nodes" shows the real search.\n' +
        '• Human-Like OFF: the real engine move, full strength. ON: a Stockfish-guided human of your rating. When the opponent\'s rating on the page is higher than yours it plays just below the opponent (enemy 2500, you 2000 = plays like 2450). The accuracy of the whole game stays between 70 and 85 %.\n' +
        '• Traps and gambits: Traps = sound moves from a book that set traps. Troll Gambit = sharp gambits and trap lines from the book. Every book move is checked by the live engine first. "Opening" picks one opening from the book.\n' +
        '• Troll Gambit: a toggle button (ON / OFF). When it is ON it plays a Troll Gambit book line or trap, e.g. the Smith-Morra Siberian Trap. Besides the openings, the book has 10,000 custom Troll Gambit moves (T:1–T:10000; the number counts the custom moves for your colour). Type T:number in the box under the button (blank = auto) to play that custom move; the top box then shows T:N. Blank: the top box shows "T:N" where N is the move number at which the Troll Gambit will start, worked out again from the book lines for the position on the board (when the opponent plays a different move the number changes).\n' +
        '• Predict the opponent: while the opponent thinks, the engine guesses his move and prepares your answer, so it is shown at once when he plays it.\n' +
        '• Move icons: within about half a second after a move Stockfish rates it and the icon sits next to the piece: Brilliant, Great, Tricky (!?), Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, Blunder.\n' +
        '• Tricky (!?): not the engine\'s first choice, but a trap: the opponent has only one good reply, and the natural reply loses.\n' +
        '• Game Review (chess.com style, the Analysis game): reviews the whole game with our own code and the open-source Stockfish 19 WASM engine in the browser. Set the analysis engine (Stockfish 19 Lite, Stockfish 19 full, Engine off), Max time (3/5/10/20/30 s or Unlimited) and Number of variations (1–5). Max time is the total time for the whole review, not for each move; Unlimited has no time limit and searches every move to a deep fixed depth (20 with Lite, 22 with full), like chess.com\'s unlimited analysis. It shows the 11 move classes, accuracy boxes, an eval graph, engine lines and plain-words coach notes for each move, and a board you can step through move by move. Changing the engine (or max time / variations) while a review is shown or running resets the review and starts it again with the new engine; the answers are cached per engine.\n' +
        '• Block other squares (On or Black): while moves are shown, every square except the box squares is covered and cannot be touched, so you cannot misclick. A piece dropped on a covered square goes back to where it came from, and the cover stays however often you try. It is gone only when you play one of the shown moves. Turn the button OFF, or press Alt+H, to free the board. (Lichess ignores moves that a script sends, so there the piece may not go back by itself.)\n' +
        '• Auto move: plays the suggested move on the board by itself, on any page with a board. It detects the website (chess.com, lichess.org or another chess site) and moves the piece the way that site accepts it (the board\'s own move on chess.com, the page\'s own connection on Lichess, mouse / pointer / touch events elsewhere). Tap the button to turn it ON or OFF; the switch is remembered on this browser. Delay (0 / 0.1 / 0.2 / 0.3 / 0.5 / 1 / 1.5 / 2 / 3 s) is the exact time from the new position appearing on the board to the move being played: the search is fitted inside it and no random or Human-Like extra time is added.\n' +
        '• Turn sound: a short two-tone beep when it becomes your turn (tap to turn it ON or OFF).\n' +
        '• Show opening: shows the name of the opening from the book when the position is in it.\n' +
        '• Tablebase (7 pieces or fewer): asks the Lichess tablebase for the exact result and shows it as "TB win in N" / "TB draw" / "TB loss in N".\n' +
        '• Danger check: before a move is shown, a red "Danger" tag flags a hanging piece, a fork, a pin or mate in 2.\n' +
        '• Safe-Move mode: when you are ahead it picks the lowest-risk move and never a trick or a gambit.\n' +
        '• Opening + opponent replies: shows the opening name and the opponent\'s top 2 replies.\n' +
        '• Opponent profile: shows the opponent\'s move speed and blunder rate this game, then plays traps against a fast or blunder-prone opponent, or solid moves against a solid one.\n' +
        '• Smart clock: more time on critical moves, instant under 10 s, anti-flag mode in bullet.\n' +
        '• Eval bar: a live evaluation bar beside the board with a mate counter (+M3 / -M2).\n' +
        '• Premove hint: when your best reply is the same against the opponent\'s top 2 moves, it says so.\n' +
        '• Self-test: one click PASS/FAIL for the reader, the engines and the adapters.\n' +
        '• Site adapter modules: chess.com, lichess.org and the generic reader are separate modules, so one site change or error breaks only that adapter; OFF = generic reader only.\n' +
        '• Move labels: select a move to see how it compares with Stockfish\'s top choice from the same position.\n' +
        '• Accuracy: compare White\'s and Black\'s accuracy to see how closely each side\'s moves matched the engine\'s recommendations. Accuracy isn\'t the chance of winning; Book moves are left out.\n' +
        '• Eval bar: see who stands better in the current position. + favors White, − favors Black, and M3 means the favored side can force mate in three.\n' +
        '• Eval graph: select a point on the graph to jump to that position. Look for big swings to find turning points.\n' +
        '• Best-move arrow: select a move to see the arrow for Stockfish\'s top choice from before that move was played.\n' +
        '• Opening name: check the Opening field to see the last opening name matched in the moves played.\n' +
        '• Coach comments: read the note under the selected move to see what it kept, missed, or gave up.\n' +
        '• Retry: select Retry move on a reviewed move to see that position again and try another move; your original game stays unchanged.\n' +
        '• Device: a PC or laptop gets the PC layout, a phone gets the mobile layout (bigger buttons, touch first).\n' +
        '• Think time: Instant, Fast, Normal, Deep. With little time on your clock it thinks faster by itself.\n' +
        '• Hide the site arrows: hides the green hint arrow of chess.com.\n' +
        '• Variants (Crazyhouse, Chess960, Horde, King of the Hill, Three-check, Antichess, Atomic, Racing Kings): the engines only know normal chess, so the helper says so instead of suggesting a move that could be illegal. If the page is really normal chess, tap "work anyway".\n' +
        '• ⚙ hides or shows the buttons, long-press ⚙ to choose which buttons are shown.';

    const AUTO_NOTICE = 'Auto move plays the suggested move on the board by itself (it clicks the piece and the square).\n\n' +
        'It works ONLY on offline boards, puzzles, analysis boards and games against the computer. Help from an engine, or auto-play, in a game against a person breaks the rules of chess sites and can get the account closed.';

    const panel = (() => {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;z-index:2147483600;left:0;top:0;';
        const root = host.attachShadow({mode: 'open'});
        root.innerHTML = '<style>' +
            ':host{all:initial}.card{font:13px/1.35 system-ui,sans-serif;color:#e8ecf4;background:#1F2430;border-radius:14px;width:min(300px,92vw);box-shadow:0 6px 26px rgba(0,0,0,.55);overflow:hidden}' +
            '.bar{display:flex;align-items:center;gap:4px;padding:6px 8px;background:#11151C;cursor:grab;touch-action:none;user-select:none}' +
            '.bar b{flex:1;font-size:15px;color:#00E000;white-space:nowrap}.bar button{all:unset;cursor:pointer;padding:2px 9px;font-size:17px;color:#cfd6e6}' +
            '.body{padding:8px 9px 10px;display:flex;flex-direction:column;gap:6px;max-height:min(76vh,640px);overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}' +
            '.status{white-space:pre-wrap;min-height:34px;font-size:13px}.move{font-weight:700;color:#7cc4ff;font-size:14px}' +
            '.dbg{white-space:pre-wrap;font-size:11px;color:#9aa4bd}.warn{color:#ffb74d}' +
            '.row{display:flex;gap:6px}.row>*{flex:1;min-width:0}' +
            'button.b,input{all:unset;box-sizing:border-box;background:#323A4D;color:#fff;border-radius:8px;padding:7px 8px;text-align:center;cursor:pointer;min-width:0;font-size:12.5px}' +
            'button.b.on{background:#1B4A24}input{cursor:text;background:#161a24;border:1px solid #3d4660;text-align:left}' +
            '.how{white-space:pre-wrap;font-size:12px;color:#cdd5e6;background:#161a24;border-radius:8px;padding:8px;max-height:260px;overflow-y:auto;overscroll-behavior:contain}.rate{font-size:12px;color:#9fd2ff;background:#161a24;border-radius:8px;padding:6px 8px}' +
            '.pick{display:flex;flex-direction:column;gap:4px}.ask{background:#3b2f12;border:1px solid #c58b1c;border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px}.ask .t{white-space:pre-wrap;font-size:12px;color:#ffe3a3}' +
            '.tbox{margin-bottom:7px;padding:9px 10px;border-radius:9px;background:#132a1b;border:1px solid #2f8f55;color:#9ff0b1;font:800 20px/1.1 system-ui,Arial,sans-serif;text-align:center;letter-spacing:.5px}' +
            '.opening{font-size:11.5px;color:#9fd2ff;background:#161a24;border-radius:6px;padding:5px 7px}' +
            '.card.mobile{width:min(300px,96vw)}.card.mobile button.b,.card.mobile input{padding:10px 8px;font-size:13.5px}.card.mobile .status{font-size:14px}' +
            // chess.com-style Game Review card (colours from the 9388.jpg screenshot: dark #262421 / #312e2b, green #81b64c)
            '.rev{background:#262421;color:#fff;font:600 13px/1.3 system-ui,Arial,sans-serif;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:7px}' +
            '.rev h3{display:flex;align-items:center;gap:6px;margin:0;font-size:15px;font-weight:800;color:#fff}' +
            '.rev h3 .sp{flex:1}.rev h3 button{all:unset;cursor:pointer;padding:2px 8px;font-size:15px;color:#c3c2c1}' +
            '.rev .pbar{height:6px;background:#3d3a37;border-radius:3px;overflow:hidden}.rev .pbar i{display:block;height:100%;background:#81b64c}' +
            '.rev .acc{display:grid;grid-template-columns:1fr 54px 54px;gap:8px;align-items:center;padding-bottom:7px;border-bottom:1px solid #3d3a37}' +
            '.rev .acc .box{text-align:center;font-size:17px;font-weight:900;border-radius:5px;padding:5px 0}.rev .acc .box small{display:block;font-size:9.5px;font-weight:700;opacity:.75;margin-top:1px}' +
            '.rev .acc .box.w{background:#fff;color:#262421}.rev .acc .box.b{background:#403d39;color:#fff}.rev .acc .mid{font-size:11px;color:#9a9a97;text-align:center}' +
            '.rev .tbl{padding:2px 0;border-bottom:1px solid #3d3a37}' +
            '.rev .tr{display:grid;grid-template-columns:1fr 44px 30px 44px;align-items:center;height:25px}' +
            '.rev .tr .l{font-weight:700;font-size:12.5px}.rev .tr .n{text-align:center;font-size:15px;font-weight:900}.rev .tr .ic{display:flex;justify-content:center}.rev .tr.zero{opacity:.55}' +
            '.rev .graph{display:block;width:100%;height:62px;background:#3d3a37;border-radius:4px;cursor:pointer}' +
            '.rev .ply{white-space:pre-wrap;font-size:12px;font-weight:700;line-height:1.35;display:flex;align-items:center;gap:5px;background:#312e2b;border-radius:5px;padding:6px 8px}' +
            '.rev .ply .ev{margin-left:auto;font-size:11px;font-weight:600;color:#c3c2c1}' +
            '.rev .ctl{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}' +
            '.rev .ctl button{all:unset;box-sizing:border-box;background:#3d3a37;color:#fff;border-radius:5px;height:30px;font:800 15px/1 system-ui,sans-serif;cursor:pointer;text-align:center;box-shadow:0 2px 0 #1e1c1a}' +
            '.rev .ctl button:active{transform:translateY(1px);box-shadow:none}' +
            '.rev .next{all:unset;box-sizing:border-box;background:#81b64c;color:#fff;border-radius:5px;height:32px;font:800 14px/1 system-ui,sans-serif;cursor:pointer;text-align:center;box-shadow:0 3px 0 #45753c}' +
            '.rev .board{position:relative;width:100%;max-width:270px;align-self:center}.rev .board svg{display:block;width:100%;border-radius:4px}' +
            '.rev .note{font-size:10.5px;color:#9a9a97}.rev .ebar{height:12px;border-radius:6px;background:#1b1b1b;position:relative;overflow:hidden}.rev .ebar i{display:block;height:100%;background:#f4f4f4}.rev .ebar span{position:absolute;left:50%;top:0;transform:translateX(-50%);font:800 9px/12px system-ui,Arial,sans-serif;color:#81b64c;text-shadow:0 0 2px #000}.rev .coach{background:#312e2b;border-left:3px solid #81b64c;padding:6px 8px;border-radius:4px;font-size:11.5px;line-height:1.35;color:#e8e6e3}.rev .lines{background:#312e2b;border-radius:5px;padding:6px 8px;font-size:11px;line-height:1.4;color:#c9c7c3}.rev .lines b{color:#fff;font-weight:800;display:block;margin-bottom:2px}.rev .lines div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
            '</style>' +
            '<div class="card" id="card"><div class="bar" id="drag"><b id="title">♞  Chess Helper</b><button id="gear" title="Tap: hide / show the buttons. Long-press: choose the buttons">⚙</button><button id="min" title="Collapse">–</button><button id="close" title="Close">✕</button></div>' +
            '<div class="body" id="body"><div class="tbox" id="tbox" style="display:none"></div><div class="opening" id="opening" style="display:none"></div><div class="opening" id="info" style="display:none"></div><div id="ask"></div><div class="status" id="status">Looking for a chess board…</div><div class="rate" id="rate" style="display:none"></div><div class="dbg" id="dbg"></div><div id="feat"></div><div id="rev"></div></div></div>';
        const $ = (id) => root.getElementById(id);
        const el = (tag, cls, text) => {
            const e = document.createElement(tag);
            if (cls) e.className = cls;
            if (text !== undefined) e.textContent = text;
            return e;
        };
        const api = {host, onChange() {}, onClose() {}, onReview() {}, onSelfTest() {}, debugLines: [], engineInfo: () => ''};
        const reviewState = {busy: false, done: 0, total: 0, result: null, mine: 'w', score: '', ply: 0, showBest: true, retry: false};
        const shown = (k) => settings.shown[k] !== false;
        let howOpen = false, choosing = false, pickingGambit = false;
        let asking = null;                                  // {text, yesLabel, onYes}: a question shown inside the window (a page dialog may be blocked)

        const btn = (label, on, fn) => {
            const b = el('button', 'b' + (on ? ' on' : ''), label);
            b.addEventListener('click', fn);
            return b;
        };
        const row = (...items) => {
            const r = el('div', 'row');
            for (const i of items) if (i) r.appendChild(i);
            return r.childNodes.length ? r : null;
        };
        const changed = () => {
            api.refresh();
            api.onChange();
        };

        function buildFeatures() {
            const f = $('feat');
            f.textContent = '';
            f.style.cssText = 'display:flex;flex-direction:column;gap:6px';
            if (choosing) {
                const p = el('div', 'pick');
                p.appendChild(el('div', 'dbg', 'Choose the buttons that are shown:'));
                for (const [k, name] of FEATURES) {
                    p.appendChild(btn(name + ': ' + (shown(k) ? 'SHOWN' : 'HIDDEN'), shown(k), () => {
                        const m = Object.assign({}, settings.shown);
                        m[k] = !shown(k);
                        save('shown', m);
                        buildFeatures();
                    }));
                }
                p.appendChild(btn('Done', false, () => {
                    choosing = false;
                    api.refresh();
                }));
                f.appendChild(p);
                return;
            }
            if (pickingGambit) {
                const p = el('div', 'pick');
                p.appendChild(el('div', 'dbg', 'Choose the opening to play from the book (W = White plays it, B = Black plays it):'));
                p.appendChild(btn('Any opening (the whole book)', !settings.gambitName, () => { save('gambitName', ''); pickingGambit = false; changed(); }));
                for (const {name, side} of gambits.names()) {
                    p.appendChild(btn(name + ' (' + (side === 'w' ? 'W' : 'B') + ')', settings.gambitName === name, () => {
                        save('gambitName', name);
                        pickingGambit = false;
                        changed();
                    }));
                }
                p.appendChild(btn('Cancel', false, () => { pickingGambit = false; buildFeatures(); }));
                f.appendChild(p);
                return;
            }
            if (!settings.features) return;
            if (shown('power')) f.appendChild(btn('Helper: ' + (settings.enabled ? 'ON' : 'OFF'), settings.enabled, () => { save('enabled', !settings.enabled); changed(); }));
            if (shown('engine')) {
                f.appendChild(btn(settings.aggressive ? 'Engine: AGGRESSIVE - Patricia 5.1 (tap for NORMAL: Stockfish 19)' : 'Engine: NORMAL - Stockfish 19 (tap for AGGRESSIVE: Patricia 5.1)',
                    settings.aggressive, () => { save('aggressive', !settings.aggressive); changed(); }));
            }
            const r1 = row(shown('mate') && btn('Fast Checkmate 100%', settings.fastMate, () => { save('fastMate', !settings.fastMate); changed(); }),
                shown('draws') && btn('Avoid draws', settings.avoidDraws, () => { save('avoidDraws', !settings.avoidDraws); changed(); }));
            if (r1) f.appendChild(r1);
            const r2 = row(shown('human') && btn('Human-Like', settings.human, () => { save('human', !settings.human); changed(); }),
                shown('hidedebug') && btn('Hide debug', settings.hideDebug, () => { save('hideDebug', !settings.hideDebug); changed(); }));
            if (r2) f.appendChild(r2);
            const sideName = {auto: 'Auto', w: 'White', b: 'Black'};
            const r3 = row(shown('think') && btn('Think time: ' + THINK_NAMES[settings.thinkLevel], false, () => { save('thinkLevel', (settings.thinkLevel + 1) % THINK_NAMES.length); changed(); }),
                shown('side') && btn('My piece: ' + sideName[settings.side], false, () => { save('side', settings.side === 'auto' ? 'w' : settings.side === 'w' ? 'b' : 'auto'); changed(); }));
            if (r3) f.appendChild(r3);
            if (shown('rating')) {
                const idx = RATING_CYCLE.indexOf(settings.rating);
                f.appendChild(btn('Rating: ' + (settings.rating === 'auto' ? 'AUTO (read from the page)' : settings.rating + ' (set by hand)') + ' · tap to change', settings.rating !== 'auto',
                    () => { save('rating', RATING_CYCLE[(idx + 1) % RATING_CYCLE.length]); changed(); }));
            }
            if (shown('both')) f.appendChild(btn('Both sides: ' + (settings.both ? 'ON (show every turn)' : 'OFF (my turn only)'), settings.both, () => { save('both', !settings.both); changed(); }));
            if (shown('auto')) {
                f.appendChild(btn('Auto move: ' + (settings.automove ? 'ON (plays my moves)' : 'OFF'), settings.automove, () => {
                    if (settings.automove) {
                        save('automove', false);
                        changed();
                        return;
                    }
                    const pol = api.autoPolicy ? api.autoPolicy() : {ok: false, why: 'Not available.'};
                    if (!pol.ok && !pol.ask) {                                           // a game against a person: never
                        api.setStatus('Auto move stays OFF.\n' + pol.why + '\nIt works only on offline boards, puzzles, analysis boards and games against the computer.', null, true);
                        return;
                    }
                    if (!pol.ok) {                                                       // not recognised: the person says what it is
                        api.ask(pol.why + '\n\nIs your opponent on this page the computer (a bot or an engine), or is this an offline board or a puzzle?\n\nAuto move must never be used against a person: it breaks the rules of chess sites and can get an account closed.',
                            'Yes, it is the computer / offline', () => {
                                if (api.attest) api.attest(true);
                                save('automove', true);
                                changed();
                            });
                        return;
                    }
                    api.ask(AUTO_NOTICE, 'Turn Auto move ON', () => {
                        save('automove', true);
                        changed();
                    });
                }));
            }
            if (shown('delay')) {
                const di = Math.max(0, AUTO_DELAYS.indexOf(Number(settings.autoDelay)));
                f.appendChild(btn('Auto move delay: ' + (settings.autoDelay ? (settings.autoDelay / 1000).toFixed(1) + ' s' : 'none') + ' (tap to change)', false,
                    () => { save('autoDelay', AUTO_DELAYS[(di + 1) % AUTO_DELAYS.length]); changed(); }));
            }
            if (shown('three')) f.appendChild(btn('Best / Mid / Worst boxes: ' + (settings.three ? 'ON' : 'OFF'), settings.three, () => { save('three', !settings.three); changed(); }));
            if (shown('block')) f.appendChild(btn('Block other squares: ' + BLOCK_NAMES[settings.block], settings.block > 0, () => { save('block', (settings.block + 1) % BLOCK_NAMES.length); changed(); }));
            if (shown('line')) f.appendChild(btn('Show best line: ' + (settings.lineShown ? 'ON' : 'OFF'), settings.lineShown, () => { save('lineShown', !settings.lineShown); changed(); }));
            if (shown('gambit')) {
                f.appendChild(btn('Traps and gambits: ' + GAMBIT_NAMES[settings.gambit] + ' (tap to change)', settings.gambit > 0, () => { save('gambit', (settings.gambit + 1) % GAMBIT_NAMES.length); changed(); }));
                if (settings.gambit > 0) {
                    f.appendChild(btn('Opening: ' + (settings.gambitName || 'Any opening') + ' (tap to choose)', !!settings.gambitName, () => {
                        pickingGambit = !pickingGambit;
                        buildFeatures();
                    }));
                }
            }
            if (shown('troll')) {                                     // the Troll Gambit toggle (ON / OFF); the T:N box at the top shows where the gambit starts
                f.appendChild(btn('Troll Gambit: ' + (settings.trollOn ? 'ON' : 'OFF'), settings.trollOn, () => {
                    save('trollOn', !settings.trollOn);
                    changed();
                }));
                const tp = el('input', '', '');
                tp.type = 'text';
                tp.placeholder = 'T:number 1\u201310000 (blank = auto)';
                tp.value = settings.trollPick ? 'T:' + settings.trollPick : '';
                tp.addEventListener('change', () => {
                    save('trollPick', parseTrollPick(tp.value));
                    changed();
                });
                f.appendChild(tp);
                const tpText = settings.trollOn
                    ? (settings.trollPick
                        ? 'T:' + settings.trollPick + ' — plays custom Troll Gambit move #' + settings.trollPick + ' while the board follows its line (top box T:' + settings.trollPick + ').'
                        : 'Troll Gambit is ON: plays the book trap line (the top box T:N shows the move where the gambit starts). Type T:number for one of the 10,000 custom moves.')
                    : 'Troll Gambit is OFF.';
                f.appendChild(el('div', 'dbg', tpText));
            }
            const r4 = row(shown('predict') && btn('Predict opponent: ' + (settings.predict ? 'ON' : 'OFF'), settings.predict, () => { save('predict', !settings.predict); changed(); }),
                shown('icons') && btn('Move icons: ' + (settings.review ? 'ON' : 'OFF'), settings.review, () => { save('review', !settings.review); changed(); }));
            if (r4) f.appendChild(r4);
            if (shown('arrows')) f.appendChild(btn('Hide the site arrows: ' + (settings.hideArrows ? 'ON' : 'OFF'), settings.hideArrows, () => { save('hideArrows', !settings.hideArrows); changed(); }));
            const r5 = row(shown('sound') && btn('Turn sound: ' + (settings.sound ? 'ON' : 'OFF'), settings.sound, () => { save('sound', !settings.sound); changed(); }),
                shown('opening') && btn('Show opening: ' + (settings.opening ? 'ON' : 'OFF'), settings.opening, () => { save('opening', !settings.opening); changed(); }));
            if (r5) f.appendChild(r5);
            const t1 = row(shown('tablebase') && btn('Tablebase: ' + (settings.tablebase ? 'ON' : 'OFF'), settings.tablebase, () => { save('tablebase', !settings.tablebase); changed(); }),
                shown('danger') && btn('Danger check: ' + (settings.danger ? 'ON' : 'OFF'), settings.danger, () => { save('danger', !settings.danger); changed(); }));
            if (t1) f.appendChild(t1);
            const t2 = row(shown('safemove') && btn('Safe-Move mode: ' + (settings.safeMode ? 'ON' : 'OFF'), settings.safeMode, () => { save('safeMode', !settings.safeMode); changed(); }),
                shown('openingplus') && btn('Opening + replies: ' + (settings.openingReplies ? 'ON' : 'OFF'), settings.openingReplies, () => { save('openingReplies', !settings.openingReplies); changed(); }));
            if (t2) f.appendChild(t2);
            const t3 = row(shown('oppprof') && btn('Opponent profile: ' + (settings.oppProfile ? 'ON' : 'OFF'), settings.oppProfile, () => { save('oppProfile', !settings.oppProfile); changed(); }),
                shown('smartclock') && btn('Smart clock: ' + (settings.smartClock ? 'ON' : 'OFF'), settings.smartClock, () => { save('smartClock', !settings.smartClock); changed(); }));
            if (t3) f.appendChild(t3);
            const t4 = row(shown('evalbar') && btn('Eval bar: ' + (settings.evalBar ? 'ON' : 'OFF'), settings.evalBar, () => { save('evalBar', !settings.evalBar); changed(); }),
                shown('premove') && btn('Premove hint: ' + (settings.premoveHint ? 'ON' : 'OFF'), settings.premoveHint, () => { save('premoveHint', !settings.premoveHint); changed(); }));
            if (t4) f.appendChild(t4);
            const t5 = row(shown('selftest') && btn('Self-test', false, () => { if (api.onSelfTest) api.onSelfTest(); }),
                shown('adapters') && btn('Site adapters: ' + (settings.siteAdapters ? 'ON (separate modules)' : 'OFF (generic only)'), settings.siteAdapters, () => { save('siteAdapters', !settings.siteAdapters); changed(); }));
            if (t5) f.appendChild(t5);
            if (shown('coach')) f.appendChild(btn('Coach notes + engine lines: ' + (settings.coachNotes ? 'ON' : 'OFF'), settings.coachNotes, () => { save('coachNotes', !settings.coachNotes); changed(); }));
            if (shown('revset')) {                                    // the chess.com Game Review settings: engine, max time, variations
                const ei = Math.max(0, REVIEW_ENGINES.indexOf(settings.reviewEngine));
                f.appendChild(btn('Review engine: ' + REVIEW_ENGINE_NAMES[settings.reviewEngine] + ' (tap to change)', settings.reviewEngine !== 'off', () => {
                    save('reviewEngine', REVIEW_ENGINES[(ei + 1) % REVIEW_ENGINES.length]); changed();
                }));
                const ti = Math.max(0, REVIEW_TIMES.indexOf(Number(settings.reviewTime)));
                f.appendChild(btn('Review max time: ' + (settings.reviewTime ? settings.reviewTime + ' s' : 'Unlimited (deep, no time limit)') + ' for the whole game (tap to change)', false, () => {
                    save('reviewTime', REVIEW_TIMES[(ti + 1) % REVIEW_TIMES.length]); changed();
                }));
                const vi = Math.max(0, REVIEW_VARS.indexOf(Number(settings.reviewVars)));
                f.appendChild(btn('Review variations: ' + settings.reviewVars + ' (tap to change)', false, () => {
                    save('reviewVars', REVIEW_VARS[(vi + 1) % REVIEW_VARS.length]); changed();
                }));
            }
            if (shown('review')) f.appendChild(btn(reviewState.busy ? 'Game Review: reviewing… ' + reviewState.done + '/' + reviewState.total : 'Game Review', reviewState.busy, () => { if (!reviewState.busy) api.onReview(); }));
            if (shown('device')) {
                const dv = settings.deviceMode === 'auto' ? 'Auto (' + deviceKind() + ' layout)' : settings.deviceMode === 'mobile' ? 'Mobile' : 'PC / laptop';
                f.appendChild(btn('Device: ' + dv + ' (tap to change)', settings.deviceMode !== 'auto', () => {
                    save('deviceMode', DEVICE_MODES[(Math.max(0, DEVICE_MODES.indexOf(settings.deviceMode)) + 1) % DEVICE_MODES.length]);
                    changed();
                }));
            }
            if (shown('howto')) {
                f.appendChild(btn('How to use', howOpen, () => { howOpen = !howOpen; buildFeatures(); }));
                if (howOpen) f.appendChild(el('div', 'how', HOW_TO));
            }
        }

        api.ask = (text, yesLabel, onYes) => {
            asking = {text, yesLabel, onYes};
            api.renderAsk();
        };
        api.clearAsk = () => {
            if (!asking) return;
            asking = null;
            api.renderAsk();
        };
        api.renderAsk = () => {
            const box = $('ask');
            box.textContent = '';
            if (!asking) return;
            const d = el('div', 'ask');
            d.appendChild(el('div', 't', asking.text));
            const a = asking;
            d.appendChild(row(btn(a.yesLabel, true, () => { asking = null; api.renderAsk(); a.onYes(); }), btn('No', false, () => { asking = null; api.renderAsk(); })));
            box.appendChild(d);
            if (settings.collapsed) { save('collapsed', false); api.refresh(); }
        };
        // ---------------------------------------------------------------- Game Review: the review card (chess.com style)
        const GLYPH = {k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟'};
        const MISTAKES = {mistake: 1, miss: 1, blunder: 1};
        api.reviewProgress = (done, total) => {
            reviewState.busy = true;
            reviewState.done = done;
            reviewState.total = total;
            if (settings.collapsed) { save('collapsed', false); }
            api.refresh();
        };
        api.hideReview = () => {
            reviewState.busy = false;
            reviewState.result = null;
            reviewState.retry = false;
            api.refresh();
        };
        api.showReview = (result, mine, scoreText) => {
            reviewState.busy = false;
            reviewState.result = result;
            reviewState.mine = mine;
            reviewState.score = scoreText || '';
            reviewState.ply = 0;
            reviewState.showBest = true;
            reviewState.retry = false;
            if (settings.collapsed) save('collapsed', false);
            api.refresh();
            try { $('rev').scrollIntoView({block: 'nearest'}); } catch (e) { /* not important */ }
        };
        const whiteWin = (res, i) => {
            const ev = res.evs[i], t = res.positions[i].turn;
            if (!ev) return 50;
            if (ev.over) return ev.over === 'mate' ? (t === 'b' ? 100 : 0) : 50;
            return t === 'w' ? ev.win : 100 - ev.win;
        };
        function boardSvg(ply, flipped) {
            const svg = svgEl('svg', {viewBox: '0 0 8 8'});
            svg.style.cssText = 'width:100%;max-width:280px;align-self:center;border-radius:4px;display:block';
            const retry = !!reviewState.retry;
            const after = retry ? ply.board.slice() : applyUci(ply.board, ply.move);
            const cellOf = (i) => [flipped ? 7 - fileOf(i) : fileOf(i), flipped ? rankOf(i) : 7 - rankOf(i)];
            for (let i = 0; i < 64; i++) {
                const [x, y] = cellOf(i);
                svgEl('rect', {x, y, width: 1, height: 1, fill: (fileOf(i) + rankOf(i)) % 2 ? '#eeeed2' : '#769656'}, svg);
            }
            const mv = parseUci(ply.move), bm = ply.best ? parseUci(ply.best) : null;
            const bestIsPlayed = bm && bm.from === mv.from && bm.to === mv.to;
            if (!retry) for (const sq of [mv.from, mv.to]) { const [x, y] = cellOf(sq); svgEl('rect', {x, y, width: 1, height: 1, fill: 'rgba(255,235,59,0.45)'}, svg); }
            for (let i = 0; i < 64; i++) {
                const pc = after[i];
                if (pc === '.') continue;
                const [x, y] = cellOf(i), white = pc === pc.toUpperCase();
                const t = svgEl('text', {x: x + 0.5, y: y + 0.77, 'text-anchor': 'middle', 'font-size': 0.82, fill: white ? '#fff' : '#1b1b1b', stroke: white ? '#1b1b1b' : '#fff', 'stroke-width': white ? 0.035 : 0.012, 'paint-order': 'stroke', 'font-family': '"Segoe UI Symbol","Noto Sans Symbols 2","DejaVu Sans",sans-serif'}, svg);
                t.textContent = GLYPH[pc.toLowerCase()];
            }
            const arrow = (m, col, w) => {
                const [fx, fy] = cellOf(m.from), [tx, ty] = cellOf(m.to);
                const x1 = fx + 0.5, y1 = fy + 0.5, x2 = tx + 0.5, y2 = ty + 0.5, len = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / len, uy = (y2 - y1) / len;
                const ex = x2 - ux * 0.34, ey = y2 - uy * 0.34;
                svgEl('line', {x1: x1 + ux * 0.2, y1: y1 + uy * 0.2, x2: ex, y2: ey, stroke: col, 'stroke-width': w, 'stroke-linecap': 'round', opacity: 0.85}, svg);
                svgEl('polygon', {points: [x2, y2, ex - uy * 0.26, ey + ux * 0.26, ex + uy * 0.26, ey - ux * 0.26].join(','), fill: col, opacity: 0.9}, svg);
            };
            if (bm && (reviewState.showBest || retry)) arrow(bm, retry ? '#81b64c' : (bestIsPlayed ? '#22a7ff' : '#81b64c'), 0.12);
            if (!retry) {
                const [bx, by] = cellOf(mv.to);
                drawBadge(svg, ply.cls, bx + 0.83, by + 0.17, 0.2);
            }
            return svg;
        }
        const reviewEngineLabel = () => REVIEW_ENGINE_NAMES[settings.reviewEngine] || 'Stockfish 19 Lite';
        api.renderReview = () => {
            const box = $('rev');
            box.textContent = '';
            if (reviewState.busy) {
                const c = el('div', 'rev');
                const h = el('h3');
                const star = svgEl('svg', {viewBox: '0 0 24 24', width: 20, height: 20});
                drawBadge(star, 'best', 12, 12, 11);
                h.appendChild(star);
                h.appendChild(document.createTextNode('Game review'));
                c.appendChild(h);
                c.appendChild(el('div', '', 'Analyzing… ' + reviewEngineLabel() + ' · ' + reviewState.done + ' / ' + reviewState.total +
                    ' · Max time ' + (settings.reviewTime ? settings.reviewTime + ' s for the whole game' : 'Unlimited') + ' · ' + settings.reviewVars + ' variation' + (settings.reviewVars === 1 ? '' : 's')));
                const bar = el('div', 'pbar'), i = el('i');
                i.style.width = Math.round(100 * reviewState.done / Math.max(1, reviewState.total)) + '%';
                bar.appendChild(i);
                c.appendChild(bar);
                box.appendChild(c);
                return;
            }
            const res = reviewState.result;
            if (!res) return;
            const card = el('div', 'rev');
            const h = el('h3');
            const star = svgEl('svg', {viewBox: '0 0 24 24', width: 22, height: 22});
            drawBadge(star, 'best', 12, 12, 11);
            h.appendChild(star);
            h.appendChild(document.createTextNode('Game review'));
            const sp = el('span', 'sp');
            h.appendChild(sp);
            const close = el('button', '', '✕');
            close.addEventListener('click', () => api.hideReview());
            h.appendChild(close);
            card.appendChild(h);
            // the accuracy boxes (white on the left, black on the right)
            card.appendChild(el('div', 'note', 'Accuracy'));
            const acc = el('div', 'acc');
            const mk = (cls, v, label) => { const d = el('div', 'box ' + cls, v === null ? '–' : v.toFixed(1)); d.appendChild(el('small', '', label)); return d; };
            acc.appendChild(mk('w', res.accuracy.w, reviewState.mine === 'w' ? 'White (you)' : 'White'));
            acc.appendChild(el('div', 'mid', reviewState.score || 'vs'));
            acc.appendChild(mk('b', res.accuracy.b, reviewState.mine === 'b' ? 'Black (you)' : 'Black'));
            card.appendChild(acc);
            const rw = res.rating && res.rating.w !== null && res.rating.w !== undefined ? res.rating.w : '–';
            const rb = res.rating && res.rating.b !== null && res.rating.b !== undefined ? res.rating.b : '–';
            card.appendChild(el('div', 'note ratings', 'Estimated rating: White ' + rw + ' · Black ' + rb));
            const selPlyIdx = Math.max(0, Math.min(res.plies.length - 1, reviewState.ply));
            const selPos0 = res.positions && res.positions[selPlyIdx] ? res.positions[selPlyIdx] : null;
            let openName = '';
            try { openName = selPos0 ? gambits.openingName(selPos0.board, selPos0.turn) : ''; } catch (e) { openName = ''; }
            const openEco = openName ? openingEco(openName) : '';
            card.appendChild(el('div', 'note opening-rev', openName ? 'Opening: ' + openName + (openEco ? ' (ECO ' + openEco + ')' : '') : 'Opening: Opening not recognized'));
            // the eval bar of the selected position (White's perspective, non-linear win%, 100% only for forced mate)
            card.appendChild(el('div', 'note', 'Evaluation'));
            const selPly0 = res.plies[selPlyIdx];
            const eb = el('div', 'ebar');
            eb.setAttribute('data-rev-eval', '1');
            const ebFill = el('i');
            const ebPct = whiteWin(res, Math.max(0, Math.min(res.evs.length - 1, reviewState.ply)));
            ebFill.style.width = Math.max(0, Math.min(100, ebPct)) + '%';
            eb.appendChild(ebFill);
            if (selPly0) {
                const mdl = evalBarModel(selPly0.cp, selPly0.mate, selPly0.mover);
                eb.appendChild(el('span', '', mdl.label || ''));
            }
            card.appendChild(eb);
            // the eval graph: White's advantage fills from the bottom up
            card.appendChild(el('div', 'note', 'Eval graph'));
            const n = res.evs.length, W = 280, H = 60;
            const g = svgEl('svg', {class: 'graph', viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'none'});
            const X = (i) => (n > 1 ? i * W / (n - 1) : 0), Y = (i) => H - Math.max(0, Math.min(100, whiteWin(res, i))) / 100 * H;
            const line = [];
            for (let i = 0; i < n; i++) line.push(X(i).toFixed(1) + ',' + Y(i).toFixed(1));
            svgEl('polygon', {points: '0,' + H + ' ' + line.join(' ') + ' ' + W + ',' + H, fill: '#f0f0f0'}, g);
            svgEl('line', {x1: 0, y1: H / 2, x2: W, y2: H / 2, stroke: '#7a7774', 'stroke-width': 0.6}, g);
            res.plies.forEach((p, i) => {
                if (MISTAKES[p.cls] || p.cls === 'inaccuracy' || p.cls === 'tricky' || p.cls === 'brilliant' || p.cls === 'great') {
                    svgEl('circle', {cx: X(i + 1), cy: Y(i + 1), r: 2.5, fill: REVIEW_COLORS[p.cls], stroke: '#262421', 'stroke-width': 0.7}, g);
                }
            });
            const sel = Math.max(0, Math.min(res.plies.length - 1, reviewState.ply));
            svgEl('line', {x1: X(sel + 1), y1: 0, x2: X(sel + 1), y2: H, stroke: '#81b64c', 'stroke-width': 1.5}, g);
            g.addEventListener('click', (e) => {
                const r = g.getBoundingClientRect();
                reviewState.ply = Math.max(0, Math.min(res.plies.length - 1, Math.round((e.clientX - r.left) / r.width * (n - 1)) - 1));
                api.renderReview();
            });
            card.appendChild(g);
            card.appendChild(el('div', 'note', 'Move breakdown'));
            // the skills table: White count | class icon + label | Black count
            const tbl = el('div', 'tbl');
            for (const cls of REVIEW_CLASSES) {
                const col = REVIEW_COLORS[cls];
                const nw = res.counts.w[cls] | 0, nb = res.counts.b[cls] | 0;
                const tr = el('div', 'tr' + (nw || nb ? '' : ' zero'));
                tr.appendChild(el('div', 'l', REVIEW_LABELS[cls]));
                const n1 = el('div', 'n', String(nw)), n2 = el('div', 'n', String(nb));
                n1.style.color = n2.style.color = col;
                tr.appendChild(n1);
                const ic = el('div', 'ic');
                const isv = svgEl('svg', {viewBox: '0 0 24 24', width: 22, height: 22});
                drawBadge(isv, cls, 12, 12, 12);
                ic.appendChild(isv);
                tr.appendChild(ic);
                tr.appendChild(n2);
                tbl.appendChild(tr);
            }
            card.appendChild(tbl);
            card.appendChild(el('div', 'note', 'Analysed with ' + (res.engineLabel || reviewEngineLabel()) + ' · ' + (settings.reviewTime ? settings.reviewTime + ' s max for the whole game' : 'Unlimited (deep)') + ' · ' + (settings.reviewVars || 3) + ' variation' + (Number(settings.reviewVars) === 1 ? '' : 's') + '. Game rating (estimate): White ~' + (res.rating.w || '?') + ' · Black ~' + (res.rating.b || '?') + '. chess.com uses its own CAPS2 formula, so its numbers can differ a little.'));
            // the board, the move caption and the controls
            if (res.plies.length) {
                const p = res.plies[sel];
                const bw = el('div', 'board');
                bw.appendChild(boardSvg(p, reviewState.mine === 'b'));
                card.appendChild(bw);
                const who = p.mover === 'w' ? 'White' : 'Black';
                const mvText = describeMove(p.board, parseUci(p.move));
                const bestText = p.best ? describeMove(p.board, parseUci(p.best)) : '';
                const num = Math.ceil(p.n / 2) + (p.mover === 'w' ? '.' : '...');
                let t = num + ' ' + who + ' · ' + REVIEW_LABELS[p.cls] + ' — ' + mvText + (p.loss >= 1 ? ' (−' + p.loss.toFixed(0) + ' % win chance)' : '') + (p.accuracy !== null && p.accuracy !== undefined ? ' · acc ' + Math.round(p.accuracy) + '%' : '');
                const info = el('div', 'ply');
                const bi = svgEl('svg', {viewBox: '0 0 24 24', width: 18, height: 18});
                drawBadge(bi, p.cls, 12, 12, 12);
                info.appendChild(bi);
                const txt = el('span', '', t);
                txt.style.color = REVIEW_COLORS[p.cls];
                info.appendChild(txt);
                if (p.cp !== null || p.mate !== null) {
                    const mdl = evalBarModel(p.cp, p.mate, p.mover);
                    info.appendChild(el('span', 'ev', mdl.label || ''));
                }
                card.appendChild(info);
                card.appendChild(el('div', 'note mvnote', 'Played move: ' + mvText + (bestText ? ' · Best move: ' + bestText : '')));
                if (reviewState.retry) {
                    card.appendChild(el('div', 'coach', 'Try another move from this position. The green arrow shows Stockfish\'s top choice (' + (bestText || mvText) + '). Your original game stays unchanged.'));
                    const backRev = el('button', 'next', 'Back to review');
                    backRev.addEventListener('click', () => { reviewState.retry = false; api.renderReview(); });
                    card.appendChild(backRev);
                } else if (settings.coachNotes) {
                    card.appendChild(el('div', 'note', 'Coach note'));
                    card.appendChild(el('div', 'coach', coachNote(p)));
                    const lines = (p.lines && p.lines.length ? p.lines : (p.pv && p.pv.length ? [{move: p.best, cp: p.cp, mate: p.mate, pv: p.pv}] : [])).slice(0, 3);
                    if (lines.length) {
                        const box = el('div', 'lines');
                        box.appendChild(el('b', '', 'Engine lines (' + (res.engineLabel || reviewEngineLabel()) + ')'));
                        lines.forEach((ln, i) => {
                            const pv = pvLineText(p.board, ln.pv, 8) || describeMove(p.board, parseUci(ln.move));
                            const ev = (ln.cp !== null && ln.cp !== undefined) || (ln.mate !== null && ln.mate !== undefined) ? evalBarModel(ln.cp, ln.mate, p.mover).label : '';
                            box.appendChild(el('div', '', (i + 1) + ') ' + pv + (ev ? '  ' + ev : '')));
                        });
                        card.appendChild(box);
                    }
                }
                const go = (k) => { reviewState.ply = Math.max(0, Math.min(res.plies.length - 1, k)); reviewState.retry = false; api.renderReview(); };
                const ctl = el('div', 'ctl');
                for (const [lab, fn] of [['⏮', () => go(0)], ['◀', () => go(sel - 1)], ['▶', () => go(sel + 1)], ['⏭', () => go(res.plies.length - 1)]]) {
                    const b = el('button', '', lab);
                    b.addEventListener('click', fn);
                    ctl.appendChild(b);
                }
                card.appendChild(ctl);
                const nm = el('button', 'next', 'Next mistake or blunder');
                nm.addEventListener('click', () => {
                    let k = res.plies.findIndex((q, i) => i > sel && MISTAKES[q.cls]);
                    if (k < 0) k = res.plies.findIndex((q) => MISTAKES[q.cls]);
                    if (k >= 0) go(k);
                });
                card.appendChild(nm);
                const sb = el('button', 'next', reviewState.showBest ? 'Hide best move' : 'Show best move');
                sb.addEventListener('click', () => { reviewState.showBest = !reviewState.showBest; api.renderReview(); });
                card.appendChild(sb);
                if (!reviewState.retry && p.cls !== 'best' && p.cls !== 'book') {
                    const rt = el('button', 'next', 'Retry move');
                    rt.addEventListener('click', () => { reviewState.retry = true; reviewState.showBest = true; api.renderReview(); });
                    card.appendChild(rt);
                }
                const again = el('button', 'next', 'Review again');
                again.addEventListener('click', () => { if (api.onReview) api.onReview(); });
                card.appendChild(again);
                const bg = el('button', 'next', 'Back to game');
                bg.addEventListener('click', () => api.hideReview());
                card.appendChild(bg);
            }
            box.appendChild(card);
        };
        api.setTrollBox = (text) => {
            const b = $('tbox');
            if (!b) return;
            if (text) {
                b.style.display = 'block';
                b.textContent = text;
            } else {
                b.style.display = 'none';
                b.textContent = '';
            }
        };
        api.reviewOpen = () => reviewState.busy || !!reviewState.result;
        api.setInfoLines = (lines) => {
            const box = $('info');
            if (!box) return;
            const txt = (lines || []).filter(Boolean).join('\n');
            if (txt) {
                box.style.display = 'block';
                box.textContent = txt;
            } else {
                box.style.display = 'none';
                box.textContent = '';
            }
        };
        api.setOpeningLine = (text) => {
            const o = $('opening');
            if (!o) return;
            if (text) {
                o.style.display = 'block';
                o.textContent = text;
            } else {
                o.style.display = 'none';
                o.textContent = '';
            }
        };
        api.setRatingLine = (rating, used) => {
            const r = $('rate');
            if (!shown('rating')) { r.style.display = 'none'; return; }
            r.style.display = 'block';
            const have = rating && (rating.me || rating.opp);
            const usedN = Number(used) || 0;
            const adapt = have && rating.opp && rating.me && rating.opp > rating.me && usedN > rating.me ? ' (just below the higher-rated opponent)' : '';
            r.textContent = 'Rating: you ' + (rating && rating.me ? rating.me : '?') + ' · opponent ' + (rating && rating.opp ? rating.opp : '?') + (have ? ' (read from the page)' : ' (not shown on this page)') +
                '\nHuman-Like plays like: ' + (used || 'a default rating (1500)') + adapt;
        };
        api.setStatus = (text, move, warn) => {
            const s = $('status');
            s.textContent = '';
            if (move) s.appendChild(el('div', 'move', move));
            s.appendChild(el('div', warn ? 'warn' : '', text || ''));
        };
        api.refresh = () => {
            const card = $('card');
            const mobile = deviceKind() === 'mobile';
            if (card) card.classList.toggle('mobile', mobile);
            $('body').style.display = settings.collapsed ? 'none' : 'flex';
            buildFeatures();
            const d = $('dbg');
            d.style.display = settings.hideDebug ? 'none' : 'block';
            d.textContent = api.debugLines.join('\n');
            api.renderReview();
        };
        api.setDebug = (lines) => {
            api.debugLines = lines;
            const d = $('dbg');
            if (!settings.hideDebug) d.textContent = lines.join('\n');
        };

        function clampPos() {
            const w = window.innerWidth, h = window.innerHeight;
            const x = settings.x === null ? Math.max(0, w - 316) : settings.x;
            host.style.left = Math.max(0, Math.min(w - 60, x)) + 'px';
            host.style.top = Math.max(0, Math.min(h - 40, settings.y)) + 'px';
        }
        let drag = null;
        const bar = $('drag');
        bar.addEventListener('pointerdown', (e) => {
            if (e.target.tagName === 'BUTTON') return;
            drag = {dx: e.clientX - host.offsetLeft, dy: e.clientY - host.offsetTop};
            bar.setPointerCapture(e.pointerId);
        });
        bar.addEventListener('pointermove', (e) => {
            if (!drag) return;
            host.style.left = e.clientX - drag.dx + 'px';
            host.style.top = e.clientY - drag.dy + 'px';
        });
        bar.addEventListener('pointerup', () => {
            if (!drag) return;
            drag = null;
            save('x', host.offsetLeft);
            save('y', host.offsetTop);
            clampPos();
        });
        $('min').addEventListener('click', () => { save('collapsed', !settings.collapsed); api.refresh(); });
        let pressTimer = 0, longPressed = false;
        const gear = $('gear');
        gear.addEventListener('pointerdown', () => {
            longPressed = false;
            pressTimer = setTimeout(() => { longPressed = true; choosing = true; if (settings.collapsed) save('collapsed', false); api.refresh(); }, 600);
        });
        const cancelPress = () => clearTimeout(pressTimer);
        gear.addEventListener('pointerup', cancelPress);
        gear.addEventListener('pointerleave', cancelPress);
        gear.addEventListener('click', () => {
            if (longPressed) return;
            choosing = false;
            save('features', !settings.features);
            api.refresh();
        });
        $('close').addEventListener('click', () => {
            let ok = true;
            try { ok = window.confirm('Close Chess Helper on this page? (It comes back when you reload the page.)'); } catch (e) { /* no dialogs here */ }
            if (!ok) return;
            host.remove();
            api.onClose();
        });
        window.addEventListener('resize', clampPos);
        api.mount = () => {
            if (!host.isConnected) document.documentElement.appendChild(host);
            clampPos();
            api.refresh();
        };
        return api;
    })();

