
    // ====================================================================== the helper window (the same look and buttons as the app's floating window)
    const FEATURES = [
        ['power', 'Helper ON / OFF'], ['engine', 'Engine: Stockfish 19 / Patricia 5.1'], ['mate', 'Fast Checkmate 100%'], ['draws', 'Avoid draws'],
        ['human', 'Human-Like'], ['hidedebug', 'Hide debug'], ['rating', 'Rating (read from the page)'], ['think', 'Think time'],
        ['side', 'My piece'], ['both', 'Both sides'], ['auto', 'Auto move'], ['three', 'Best / Mid / Worst boxes'], ['block', 'Block other squares'],
        ['line', 'Show variations (analysis lines)'], ['gambit', 'Traps and gambits'], ['troll', 'Troll Gambit: up to move'], ['predict', 'Predict the opponent'], ['icons', 'Move icons'], ['arrows', 'Hide the site arrows'],
        ['anengine', 'Analysis engine'], ['antime', 'Analysis max time'], ['anlines', 'Analysis variations'], ['review', 'Analysis game'], ['howto', 'How to use']
    ];
    const HOW_TO = 'The window opens by itself when a chess board is on the page. Scroll this window if it is long.\n\n' +
        '• It reads the board, whose turn it is, the ratings and the clocks from the page. On YOUR turn the boxes and the arrow show the move; after you play it waits for your opponent.\n' +
        '• Blue = the best move, yellow = a middle move, red = the worst move. Each box has its win chance (or M3 = mate in 3) and "acc" = the accuracy of that move.\n' +
        '• Engine: Stockfish 19 (normal) or Patricia 5.1 (Aggressive: attacks and checks, but only when Stockfish rates the move safe). The line "Engine: ... depth ... nodes" shows the real search.\n' +
        '• Human-Like OFF: the real engine move, full strength. ON: a Stockfish-guided human: it plays like a person of YOUR rating (read from the page, or set it with the Rating button) and keeps the accuracy of the whole game between 70 and 85 %, without throwing the game away. If your opponent is rated higher than you, it plays 50 points below him instead (you 2000, he 2500: it plays like 2450). The line "Rating: ..." shows what it uses.\n' +
        '• Traps and gambits: Traps = sound moves from a book that set traps. Troll Gambit = sharp gambits and trap lines from the book. Type a number in the "troll" box next to Fast Checkmate to use the Troll book only up to that move number (empty or 0 = the whole book). Every book move is checked by the live engine first; no gambit is "unstoppable".\n' +
        '• Predict the opponent: while the opponent thinks, the engine guesses his move and prepares your answer, so it is shown at once when he plays it.\n' +
        '• Analysis game: rates every move of the game with Stockfish 19 (about 1 s per move). The card shows the accuracy of both sides and the number of each kind of move (also the new Tricky = a Good move or an Inaccuracy that puts the opponent in a hard spot). Next / Previous step through the key moments: the small board shows the position before the move, red arrow = the move played, blue arrow = the better move. Summary, Copy report, Close review.\n' +
        '• Move icons: after every move the icon (Brilliant, Great, Tricky, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, Blunder) sits next to the piece. A first, lighter icon appears within about half a second; it is replaced by the final rating when the next search is deep enough. The limits follow the chess.com help page; the exact chess.com formula is not published, so an icon can differ from chess.com sometimes.\n' +
        '• Analysis: "Show variations" lists the best lines of the engine. Analysis engine, Max time and Variations work like the settings of the chess.com analysis board (Stockfish 19 Lite or Stockfish 19 95 MB, 3 to 30 s or Unlimited, 1 to 5 lines). The 95 MB engine is downloaded once, after it asks you. Chess.com may use more threads than a userscript can, so its numbers can differ.\n' +
        '• Block other squares (On or Black): while moves are shown, every square except the box squares is covered and cannot be touched, so you cannot misclick. A piece dropped on a covered square goes back to where it came from, and the cover stays however often you try. It is gone only when you play one of the shown moves. Turn the button OFF, or press Alt+H, to free the board. (Lichess ignores moves that a script sends, so there the piece may not go back by itself.)\n' +
        '• Auto move: plays the suggested move on the board by itself. ONLY for offline boards, puzzles, analysis boards and games against the computer, never against a person. OFF at every start; it asks before it turns on.\n' +
        '• Think time: Instant, Fast, Normal, Deep. With little time on your clock it thinks faster by itself.\n' +
        '• Hide the site arrows: hides the green hint arrow of chess.com.\n' +
        '• Variants (Crazyhouse, Chess960, Horde, King of the Hill, Three-check, Antichess, Atomic, Racing Kings): the engines only know normal chess, so the helper says so instead of suggesting a move that could be illegal. If the page is really normal chess, tap "work anyway".\n' +
        '• ⚙ hides or shows the buttons, long-press ⚙ to choose which buttons are shown.\n' +
        'Fair play: use it for analysis, puzzles, practice and games against the computer.';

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
            '.rev{background:#262A36;border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:7px}.rev h3{all:unset;display:flex;align-items:center;gap:7px;font-size:14px;font-weight:700;color:#00E000}' +
            '.rev .grid{display:grid;grid-template-columns:1fr 66px 66px;align-items:center;row-gap:5px;font-size:13px}.rev .grid .h{font-weight:700;text-align:center;color:#fff}.rev .grid .lab{color:#9AA3B5}' +
            '.rev .grid .c{display:flex;align-items:center;justify-content:center;gap:6px;font-weight:800;font-size:14px}.rev .king{width:34px;height:34px;border-radius:50%;margin:auto;display:flex;align-items:center;justify-content:center;font-size:23px;border:2px solid #555B6B}' +
            '.rev .tile{background:#3C4150;border-radius:8px;padding:5px 0;text-align:center;font-size:17px;font-weight:800;color:#fff}.rev .rule{grid-column:1/4;height:1px;background:#3C4150;margin:2px 0}' +
            '.rev .txt{white-space:pre-wrap;font-size:12.5px;background:#2A3042;border-radius:8px;padding:6px}.rev .ctl{display:flex;gap:6px}.rev .ctl>*{flex:1}' +
            '.pbar{height:8px;border-radius:5px;background:#3C4150;overflow:hidden}.pbar i{display:block;height:100%;background:#00E000}.rev .sm{font-size:11px;color:#9aa4bd}' +
            '.pick{display:flex;flex-direction:column;gap:4px}.ask{background:#3b2f12;border:1px solid #c58b1c;border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px}.ask .t{white-space:pre-wrap;font-size:12px;color:#ffe3a3}</style>' +
            '<div class="card"><div class="bar" id="drag"><b id="title">♞  Chess Helper</b><button id="gear" title="Tap: hide / show the buttons. Long-press: choose the buttons">⚙</button><button id="min" title="Collapse">–</button><button id="close" title="Close">✕</button></div>' +
            '<div class="body" id="body"><div id="ask"></div><div class="status" id="status">Looking for a chess board…</div><div class="rate" id="rate" style="display:none"></div><div class="dbg" id="dbg"></div><div id="feat"></div><div id="rev"></div></div></div>';
        const $ = (id) => root.getElementById(id);
        const el = (tag, cls, text) => {
            const e = document.createElement(tag);
            if (cls) e.className = cls;
            if (text !== undefined) e.textContent = text;
            return e;
        };
        const api = {host, onChange() {}, onClose() {}, debugLines: [], engineInfo: () => ''};
        const shown = (k) => settings.shown[k] !== false;
        let howOpen = false, choosing = false;
        const reviewState = {busy: false, done: 0, total: 0, result: null, mine: 'w', score: '', idx: -1, list: []};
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
            if (!settings.features) return;
            if (shown('power')) f.appendChild(btn('Helper: ' + (settings.enabled ? 'ON' : 'OFF'), settings.enabled, () => { save('enabled', !settings.enabled); changed(); }));
            if (shown('engine')) {
                f.appendChild(btn(settings.aggressive ? 'Engine: AGGRESSIVE - Patricia 5.1 (tap for NORMAL: Stockfish 19)' : 'Engine: NORMAL - Stockfish 19 (tap for AGGRESSIVE: Patricia 5.1)',
                    settings.aggressive, () => { save('aggressive', !settings.aggressive); changed(); }));
            }
            let trollBox = null;
            if (shown('troll')) {
                trollBox = el('input');
                trollBox.type = 'text';
                trollBox.setAttribute('inputmode', 'numeric');
                trollBox.placeholder = 'troll: move #';
                trollBox.title = 'Troll Gambit: the book gambits and trap lines are used up to this move number. Empty = the whole book.';
                trollBox.value = settings.troll ? String(settings.troll) : '';
                for (const ev of ['keydown', 'keyup', 'keypress']) trollBox.addEventListener(ev, (e) => e.stopPropagation());       // the page must not take the keys
                trollBox.addEventListener('change', () => {
                    const n = Math.max(0, Math.min(60, parseInt(trollBox.value.replace(/[^0-9]/g, ''), 10) || 0));
                    save('troll', n);
                    if (n > 0 && settings.gambit < 2) save('gambit', 2);                       // a number here means: I want the Troll Gambit
                    changed();
                });
            }
            const r1 = row(shown('mate') && btn('Fast Checkmate 100%', settings.fastMate, () => { save('fastMate', !settings.fastMate); changed(); }), trollBox);
            if (r1) f.appendChild(r1);
            if (shown('draws')) f.appendChild(btn('Avoid draws', settings.avoidDraws, () => { save('avoidDraws', !settings.avoidDraws); changed(); }));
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
            if (shown('three')) f.appendChild(btn('Best / Mid / Worst boxes: ' + (settings.three ? 'ON' : 'OFF'), settings.three, () => { save('three', !settings.three); changed(); }));
            if (shown('block')) f.appendChild(btn('Block other squares: ' + BLOCK_NAMES[settings.block], settings.block > 0, () => { save('block', (settings.block + 1) % BLOCK_NAMES.length); changed(); }));
            if (shown('line')) f.appendChild(btn('Show variations: ' + (settings.lineShown ? 'ON' : 'OFF'), settings.lineShown, () => { save('lineShown', !settings.lineShown); changed(); }));
            if (shown('gambit')) f.appendChild(btn('Traps and gambits: ' + GAMBIT_NAMES[settings.gambit] + (settings.gambit === 2 && settings.troll ? ' (up to move ' + settings.troll + ')' : '') + ' (tap to change)', settings.gambit > 0, () => { save('gambit', (settings.gambit + 1) % GAMBIT_NAMES.length); changed(); }));
            const r4 = row(shown('predict') && btn('Predict opponent: ' + (settings.predict ? 'ON' : 'OFF'), settings.predict, () => { save('predict', !settings.predict); changed(); }),
                shown('icons') && btn('Move icons: ' + (settings.icons ? 'ON' : 'OFF'), settings.icons, () => { save('icons', !settings.icons); changed(); }));
            if (r4) f.appendChild(r4);
            if (shown('arrows')) f.appendChild(btn('Hide the site arrows: ' + (settings.hideArrows ? 'ON' : 'OFF'), settings.hideArrows, () => { save('hideArrows', !settings.hideArrows); changed(); }));
            if (shown('anengine') || shown('antime') || shown('anlines')) {
                f.appendChild(el('div', 'dbg', 'Analysis (set like chess.com: Settings > Engine > Analysis)'));
                if (shown('anengine')) {
                    const cur = AN_ENGINES.findIndex((x) => x[0] === settings.anEngine);
                    f.appendChild(btn('Analysis engine: ' + AN_ENGINES[cur][1], settings.anEngine !== 'off', () => {
                        const next = AN_ENGINES[(cur + 1) % AN_ENGINES.length][0];
                        if (next === 'full') {
                            api.ask('Stockfish 19 (95 MB) is the big build, the same size chess.com offers for analysis.\n\nIt downloads about 95 MB once (kept in this browser), needs a lot of memory and can make a phone slow or close the page. It runs on one thread, so it is slower than chess.com\'s multi-threaded one. If it cannot be loaded the helper goes back to Lite by itself.', 'Download and use it', () => { save('anEngine', 'full'); changed(); });
                            return;
                        }
                        save('anEngine', next);
                        changed();
                    }));
                }
                const r5 = row(shown('antime') && btn('Max time: ' + anTimeName(settings.anTime), false, () => { save('anTime', AN_TIMES[(AN_TIMES.indexOf(settings.anTime) + 1) % AN_TIMES.length]); changed(); }),
                    shown('anlines') && btn('Variations: ' + settings.anLines, false, () => { save('anLines', settings.anLines % 5 + 1); changed(); }));
                if (r5) f.appendChild(r5);
            }
            if (shown('review')) f.appendChild(btn(reviewState.busy ? 'Analysis game: reviewing… ' + reviewState.done + '/' + reviewState.total : 'Analysis game', reviewState.busy, () => { if (!reviewState.busy) api.onReview(); }));
            if (shown('howto')) {
                f.appendChild(btn('How to use', howOpen, () => { howOpen = !howOpen; buildFeatures(); }));
                if (howOpen) f.appendChild(el('div', 'how', HOW_TO));
            }
        }

        api.ask = (text, yesLabel, onYes) => {
            asking = {text, yesLabel, onYes};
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
        // ---------------------------------------------------------------- Analysis game: the review card (the same plan as the review of the app)
        const GLYPH = {k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟'};
        api.onReview = () => {};
        api.reviewProgress = (done, total) => {
            reviewState.busy = true;
            reviewState.done = done;
            reviewState.total = total;
            if (settings.collapsed) save('collapsed', false);
            api.refresh();
        };
        api.hideReview = () => {
            reviewState.busy = false;
            reviewState.result = null;
            reviewState.list = [];
            reviewState.idx = -1;
            api.refresh();
        };
        api.showReview = (result, mine, scoreText) => {
            reviewState.busy = false;
            reviewState.result = result;
            reviewState.mine = mine;
            reviewState.score = scoreText || '';
            reviewState.list = keyMoments(result);
            reviewState.idx = -1;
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
        /** The position BEFORE the move (as in the app), the move played in red and, for a bad move, the better move in blue. */
        function boardSvg(ply, flipped, showBetter) {
            const svg = svgEl('svg', {viewBox: '0 0 8 8'});
            svg.style.cssText = 'width:100%;max-width:280px;align-self:center;border-radius:4px;display:block';
            const cellOf = (i) => [flipped ? 7 - fileOf(i) : fileOf(i), flipped ? rankOf(i) : 7 - rankOf(i)];
            for (let i = 0; i < 64; i++) {
                const [x, y] = cellOf(i);
                svgEl('rect', {x, y, width: 1, height: 1, fill: (fileOf(i) + rankOf(i)) % 2 ? '#eeeed2' : '#769656'}, svg);
            }
            for (let i = 0; i < 64; i++) {
                const pc = ply.board[i];
                if (pc === '.') continue;
                const [x, y] = cellOf(i), white = pc === pc.toUpperCase();
                const t = svgEl('text', {x: x + 0.5, y: y + 0.77, 'text-anchor': 'middle', 'font-size': 0.82, fill: white ? '#fff' : '#1b1b1b', stroke: white ? '#1b1b1b' : '#fff', 'stroke-width': white ? 0.035 : 0.012, 'paint-order': 'stroke', 'font-family': '"Segoe UI Symbol","Noto Sans Symbols 2","DejaVu Sans",sans-serif'}, svg);
                t.textContent = GLYPH[pc.toLowerCase()];
            }
            const arrow = (m, col, w) => {
                const [fx, fy] = cellOf(m.from), [tx, ty] = cellOf(m.to);
                const x1 = fx + 0.5, y1 = fy + 0.5, x2 = tx + 0.5, y2 = ty + 0.5, len = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / len, uy = (y2 - y1) / len;
                const ex = x2 - ux * 0.34, ey = y2 - uy * 0.34;
                svgEl('line', {x1: x1 + ux * 0.2, y1: y1 + uy * 0.2, x2: ex, y2: ey, stroke: col, 'stroke-width': w, 'stroke-linecap': 'round', opacity: 0.88, 'data-arrow': col}, svg);
                svgEl('polygon', {points: [x2, y2, ex - uy * 0.26, ey + ux * 0.26, ex + uy * 0.26, ey - ux * 0.26].join(','), fill: col, opacity: 0.92}, svg);
            };
            const mv = parseUci(ply.move), bm = showBetter && ply.best && ply.best !== ply.move ? parseUci(ply.best) : null;
            if (bm) arrow(bm, '#2f6fd0', 0.13);
            arrow(mv, '#e0393e', 0.13);
            const [bx, by] = cellOf(mv.to);
            drawBadge(svg, ply.cls, bx + 0.83, by + 0.17, 0.2);
            return svg;
        }
        const momentText = (p) => {
            const num = Math.ceil(p.n / 2) + (p.mover === 'w' ? '.' : '...') + ' ' + shortMove(p.board, p.move) + REVIEW_MARKS[p.cls];
            let t = num + '   (' + (p.mover === 'w' ? 'White' : 'Black') + ')\n';
            const bad = !!REVIEW_BAD[p.cls];
            if (bad) {
                t += REVIEW_LABELS[p.cls] + ': this move gave away ' + p.loss.toFixed(0) + ' % win chance.\nRED arrow = the move played.';
                if (p.best && p.best !== p.move) t += '\nBLUE arrow = the better move: ' + shortMove(p.board, p.best);
            } else if (p.cls === 'brilliant') {
                t += 'Brilliant move! A real sacrifice that the analysis rates as the best or nearly the best move.\nRED arrow = the move played.';
            } else if (p.cls === 'great') {
                t += 'Great move: the only move that keeps the position; every other move was clearly worse.\nRED arrow = the move played.';
            } else {
                t += 'Tricky move: not the best (it gave away ' + p.loss.toFixed(0) + ' %), but it puts the opponent in a hard spot: a ' + (p.threat !== null && p.threat >= 10 ? 'threat of about ' + p.threat.toFixed(0) + ' % win chance' : 'sacrifice') +
                    ' and he has only one good reply.\nRED arrow = the move played.';
            }
            return t;
        };
        api.renderReview = () => {
            const box = $('rev');
            box.textContent = '';
            if (reviewState.busy) {
                const c = el('div', 'rev');
                c.appendChild(el('div', '', 'Analysis game: Stockfish 19 is rating every move… ' + reviewState.done + ' / ' + reviewState.total));
                const bar = el('div', 'pbar'), i = el('i');
                i.style.width = Math.round(100 * reviewState.done / Math.max(1, reviewState.total)) + '%';
                bar.appendChild(i);
                c.appendChild(bar);
                const stop = btn('Cancel', false, () => api.onReviewCancel());
                c.appendChild(stop);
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
            card.appendChild(h);
            const list = reviewState.list, idx = reviewState.idx;
            if (idx < 0) {
                // ---- the summary: the graph, the players, the accuracy and the grades
                const n = res.evs.length, W = 300, H = 56;
                const g = svgEl('svg', {viewBox: '0 0 ' + W + ' ' + H});
                g.style.cssText = 'width:100%;height:56px;display:block;border-radius:6px;background:#3a3a3a';
                const X = (i) => (n > 1 ? i * W / (n - 1) : 0), Y = (i) => H - whiteWin(res, i) / 100 * H;
                const pts = ['0,' + H];
                for (let i = 0; i < n; i++) pts.push(X(i).toFixed(1) + ',' + Y(i).toFixed(1));
                pts.push(W + ',' + H);
                svgEl('polygon', {points: pts.join(' '), fill: '#f0f0f0'}, g);
                svgEl('line', {x1: 0, y1: H / 2, x2: W, y2: H / 2, stroke: '#888', 'stroke-width': 0.6}, g);
                res.plies.forEach((p, i) => { if (REVIEW_KEY[p.cls]) svgEl('circle', {cx: X(i + 1), cy: Y(i + 1), r: 2.6, fill: REVIEW_COLORS[p.cls]}, g); });
                card.appendChild(g);
                const grid = el('div', 'grid');
                grid.appendChild(el('div', 'lab', 'Players'));
                grid.appendChild(el('div', 'h', 'White'));
                grid.appendChild(el('div', 'h', 'Black'));
                grid.appendChild(el('div', 'lab', reviewState.score || ''));
                for (const sd of ['w', 'b']) {
                    const k = el('div', 'king', GLYPH.k);
                    k.style.background = sd === 'w' ? '#F2F2F2' : '#1C1C1C';
                    k.style.color = sd === 'w' ? '#222' : '#fff';
                    grid.appendChild(k);
                }
                grid.appendChild(el('div', 'lab', 'Accuracy'));
                for (const sd of ['w', 'b']) grid.appendChild(el('div', 'tile', res.accuracy[sd] === null ? '-' : String(Math.round(res.accuracy[sd]))));
                grid.appendChild(el('div', 'rule'));
                for (const cls of REVIEW_CLASSES) {
                    const col = REVIEW_COLORS[cls];
                    grid.appendChild(el('div', 'lab', REVIEW_LABELS[cls]));
                    for (const sd of ['w', 'b']) {
                        const c = el('div', 'c');
                        const num = el('span', '', String(res.counts[sd][cls]));
                        num.style.color = res.counts[sd][cls] ? col : '#e8e8e8';
                        c.appendChild(num);
                        const ic = svgEl('svg', {viewBox: '0 0 24 24', width: 20, height: 20});
                        drawBadge(ic, cls, 12, 12, 10.5);
                        c.appendChild(ic);
                        grid.appendChild(c);
                    }
                }
                card.appendChild(grid);
                card.appendChild(el('div', 'sm', 'Game rating (an estimate): White ~' + (res.rating.w || '?') + ' · Black ~' + (res.rating.b || '?') + '. chess.com and Lichess use their own formulas, so their numbers can differ.'));
                card.appendChild(el('div', 'txt', list.length ? 'Tap Next to see the ' + list.length + ' key moment' + (list.length === 1 ? '' : 's') + '.' : 'No key moments: every move was close to the best.'));
            } else {
                const p = list[idx];
                card.appendChild(boardSvg(p, reviewState.mine === 'b', !!REVIEW_BAD[p.cls]));
                const t = el('div', 'txt', momentText(p));
                t.style.color = REVIEW_COLORS[p.cls];
                card.appendChild(t);
                card.appendChild(el('div', 'sm', 'Review: key moment ' + (idx + 1) + ' of ' + list.length + '. The board shows the position BEFORE the move.'));
            }
            const go = (d) => { if (list.length) { reviewState.idx = Math.max(-1, Math.min(list.length - 1, reviewState.idx + d)); api.renderReview(); } };
            const r1 = el('div', 'ctl');
            r1.appendChild(btn('◀ Previous', false, () => go(-1)));
            r1.appendChild(btn('Next ▶', false, () => go(1)));
            card.appendChild(r1);
            const r2 = el('div', 'ctl');
            r2.appendChild(btn('Summary', false, () => { reviewState.idx = -1; api.renderReview(); }));
            const copy = btn('Copy report', false, () => {
                const text = reviewReport(res, reviewState.score);
                const done = (ok) => { copy.textContent = ok ? 'Copied' : 'Copy failed'; setTimeout(() => { copy.textContent = 'Copy report'; }, 1500); };
                try { navigator.clipboard.writeText(text).then(() => done(true), () => done(false)); } catch (e) { done(false); }
            });
            r2.appendChild(copy);
            card.appendChild(r2);
            const r3 = el('div', 'ctl');
            const closeB = btn('Close review', false, () => api.hideReview());
            closeB.style.background = '#8A2B2B';
            r3.appendChild(closeB);
            card.appendChild(r3);
            box.appendChild(card);
        };
        api.onReviewCancel = () => {};
        api.setRatingLine = (rating, used, mine) => {
            const r = $('rate');
            if (!shown('rating')) { r.style.display = 'none'; return; }
            r.style.display = 'block';
            const have = rating && (rating.me || rating.opp);
            r.textContent = 'Rating: you ' + (rating && rating.me ? rating.me : '?') + ' · opponent ' + (rating && rating.opp ? rating.opp : '?') + (have ? ' (read from the page)' : ' (not shown on this page)') +
                '\nHuman-Like plays like: ' + (used || 'a default rating (1500)') + (used && mine && used > mine ? ' (opponent is stronger: 50 below him)' : '');
        };
        api.setStatus = (text, move, warn) => {
            const s = $('status');
            s.textContent = '';
            if (move) s.appendChild(el('div', 'move', move));
            s.appendChild(el('div', warn ? 'warn' : '', text || ''));
        };
        api.refresh = () => {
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

