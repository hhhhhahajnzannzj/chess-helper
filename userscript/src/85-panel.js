
    // ====================================================================== the helper window (the same look and buttons as the app's floating window)
    const FEATURES = [
        ['power', 'Helper ON / OFF'], ['engine', 'Engine: Stockfish 19 / Patricia 5.1'], ['mate', 'Fast Checkmate 100%'], ['draws', 'Avoid draws'],
        ['human', 'Human-Like'], ['hidedebug', 'Hide debug'], ['rating', 'Rating (read from the page)'], ['think', 'Think time'],
        ['side', 'My piece'], ['both', 'Both sides'], ['auto', 'Auto move'], ['three', 'Best / Mid / Worst boxes'], ['block', 'Block other squares'],
        ['line', 'Show best line'], ['gambit', 'Traps and gambits'], ['predict', 'Predict the opponent'], ['icons', 'Move icons'], ['arrows', 'Hide the site arrows'],
        ['review', 'Analysis game'], ['howto', 'How to use']
    ];
    const HOW_TO = 'The window opens by itself when a chess board is on the page. Scroll this window if it is long.\n\n' +
        '• It reads the board, whose turn it is, the ratings and the clocks from the page. On YOUR turn the boxes and the arrow show the move; after you play it waits for your opponent.\n' +
        '• Blue = the best move, yellow = a middle move, red = the worst move. Each box has its win chance (or M3 = mate in 3) and "acc" = the accuracy of that move.\n' +
        '• Engine: Stockfish 19 (normal) or Patricia 5.1 (Aggressive: attacks and checks, but only when Stockfish rates the move safe). The line "Engine: ... depth ... nodes" shows the real search.\n' +
        '• Human-Like OFF: the real engine move, full strength. ON: a Stockfish-guided human: it plays like a person of YOUR rating (read from the page, or set it with the Rating button) and keeps the accuracy of the whole game between 70 and 85 %, without throwing the game away.\n' +
        '• Traps and gambits: Traps = sound moves from a book that set traps. Troll Gambit = sharp gambits and trap lines from the book. Every book move is checked by the live engine first; no gambit is "unstoppable".\n' +
        '• Predict the opponent: while the opponent thinks, the engine guesses his move and prepares your answer, so it is shown at once when he plays it.\n' +
        '• Move icons: after every move Stockfish rates it (Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, Blunder) and the icon sits next to the piece.\n' +
        '• Analysis game: reviews the whole game with Stockfish 19: accuracy of both sides, the number of each kind of move, a graph and a board you can step through.\n' +
        '• Block other squares: while a move is shown, every square except the box squares is dimmed or black and cannot be touched, so you cannot misclick. It is free again when the board changes. Tap the blocked area 4 times quickly, or turn it OFF, to free it. Alt+H hides or shows the whole helper.\n' +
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
        const api = {host, onChange() {}, onClose() {}, onReview() {}, debugLines: [], engineInfo: () => ''};
        const reviewState = {busy: false, done: 0, total: 0, result: null, mine: 'w', score: '', ply: 0};
        const shown = (k) => settings.shown[k] !== false;
        let howOpen = false, choosing = false;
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
            if (shown('three')) f.appendChild(btn('Best / Mid / Worst boxes: ' + (settings.three ? 'ON' : 'OFF'), settings.three, () => { save('three', !settings.three); changed(); }));
            if (shown('block')) f.appendChild(btn('Block other squares: ' + BLOCK_NAMES[settings.block], settings.block > 0, () => { save('block', (settings.block + 1) % BLOCK_NAMES.length); changed(); }));
            if (shown('line')) f.appendChild(btn('Show best line: ' + (settings.lineShown ? 'ON' : 'OFF'), settings.lineShown, () => { save('lineShown', !settings.lineShown); changed(); }));
            if (shown('gambit')) f.appendChild(btn('Traps and gambits: ' + GAMBIT_NAMES[settings.gambit] + ' (tap to change)', settings.gambit > 0, () => { save('gambit', (settings.gambit + 1) % GAMBIT_NAMES.length); changed(); }));
            const r4 = row(shown('predict') && btn('Predict opponent: ' + (settings.predict ? 'ON' : 'OFF'), settings.predict, () => { save('predict', !settings.predict); changed(); }),
                shown('icons') && btn('Move icons: ' + (settings.review ? 'ON' : 'OFF'), settings.review, () => { save('review', !settings.review); changed(); }));
            if (r4) f.appendChild(r4);
            if (shown('arrows')) f.appendChild(btn('Hide the site arrows: ' + (settings.hideArrows ? 'ON' : 'OFF'), settings.hideArrows, () => { save('hideArrows', !settings.hideArrows); changed(); }));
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
        // ---------------------------------------------------------------- Analysis game: the review card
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
            api.refresh();
        };
        api.showReview = (result, mine, scoreText) => {
            reviewState.busy = false;
            reviewState.result = result;
            reviewState.mine = mine;
            reviewState.score = scoreText || '';
            reviewState.ply = 0;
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
            const after = applyUci(ply.board, ply.move);
            const cellOf = (i) => [flipped ? 7 - fileOf(i) : fileOf(i), flipped ? rankOf(i) : 7 - rankOf(i)];
            for (let i = 0; i < 64; i++) {
                const [x, y] = cellOf(i);
                svgEl('rect', {x, y, width: 1, height: 1, fill: (fileOf(i) + rankOf(i)) % 2 ? '#eeeed2' : '#769656'}, svg);
            }
            const mv = parseUci(ply.move), bm = ply.best && ply.best !== ply.move ? parseUci(ply.best) : null;
            for (const sq of [mv.from, mv.to]) { const [x, y] = cellOf(sq); svgEl('rect', {x, y, width: 1, height: 1, fill: 'rgba(255,235,59,0.45)'}, svg); }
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
            if (bm) arrow(bm, '#81b64c', 0.12);
            const [bx, by] = cellOf(mv.to);
            drawBadge(svg, ply.cls, bx + 0.83, by + 0.17, 0.2);
            return svg;
        }
        api.renderReview = () => {
            const box = $('rev');
            box.textContent = '';
            if (reviewState.busy) {
                const c = el('div', 'rev');
                c.appendChild(el('div', '', 'Analysis game: Stockfish 19 is reviewing every move… ' + reviewState.done + ' / ' + reviewState.total));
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
            const star = svgEl('svg', {viewBox: '0 0 24 24', width: 24, height: 24});
            drawBadge(star, 'best', 12, 12, 11);
            h.appendChild(star);
            h.appendChild(document.createTextNode('Game Review'));
            const close = el('button', 'b', '✕');
            close.style.cssText = 'margin-left:auto;padding:2px 9px;flex:0 0 auto';
            close.addEventListener('click', () => api.hideReview());
            h.appendChild(close);
            card.appendChild(h);
            // the graph
            const n = res.evs.length, W = 300, H = 56;
            const g = svgEl('svg', {viewBox: '0 0 ' + W + ' ' + H});
            g.style.cssText = 'width:100%;height:56px;display:block;border-radius:6px;background:#3a3a3a;cursor:pointer';
            const X = (i) => (n > 1 ? i * W / (n - 1) : 0), Y = (i) => H - whiteWin(res, i) / 100 * H;
            const pts = ['0,' + H];
            for (let i = 0; i < n; i++) pts.push(X(i).toFixed(1) + ',' + Y(i).toFixed(1));
            pts.push(W + ',' + H);
            svgEl('polygon', {points: pts.join(' '), fill: '#f0f0f0'}, g);
            svgEl('line', {x1: 0, y1: H / 2, x2: W, y2: H / 2, stroke: '#888', 'stroke-width': 0.6}, g);
            res.plies.forEach((p, i) => { if (MISTAKES[p.cls] || p.cls === 'inaccuracy' || p.cls === 'brilliant' || p.cls === 'great') svgEl('circle', {cx: X(i + 1), cy: Y(i + 1), r: 2.6, fill: REVIEW_COLORS[p.cls]}, g); });
            const sel = Math.max(0, Math.min(res.plies.length - 1, reviewState.ply));
            svgEl('line', {x1: X(sel + 1), y1: 0, x2: X(sel + 1), y2: H, stroke: '#81b64c', 'stroke-width': 1.6}, g);
            g.addEventListener('click', (e) => {
                const r = g.getBoundingClientRect();
                reviewState.ply = Math.max(0, Math.min(res.plies.length - 1, Math.round((e.clientX - r.left) / r.width * (n - 1)) - 1));
                api.renderReview();
            });
            card.appendChild(g);
            // the accuracy boxes
            const acc = el('div', 'acc');
            const mk = (cls, v, label) => { const d = el('div', 'box ' + cls, v === null ? '–' : v.toFixed(1)); d.appendChild(el('small', '', label)); return d; };
            acc.appendChild(mk('w', res.accuracy.w, 'White · Accuracy'));
            acc.appendChild(el('div', 'mid', reviewState.score || 'vs'));
            acc.appendChild(mk('b', res.accuracy.b, 'Black · Accuracy'));
            card.appendChild(acc);
            card.appendChild(el('div', 'dbg', 'Game rating (an estimate): White ~' + (res.rating.w || '?') + ' · Black ~' + (res.rating.b || '?') + '. chess.com and Lichess use their own formulas, so their numbers can differ.'));
            // the table
            const tbl = el('div', 'tbl');
            for (const cls of REVIEW_CLASSES) {
                const col = REVIEW_COLORS[cls];
                const nw = el('div', 'n', String(res.counts.w[cls])), nb = el('div', 'n', String(res.counts.b[cls]));
                nw.style.color = nb.style.color = col;
                const lab = el('div', 'l');
                lab.style.color = col;
                const ic = svgEl('svg', {viewBox: '0 0 24 24', width: 20, height: 20});
                drawBadge(ic, cls, 12, 12, 10.5);
                lab.appendChild(ic);
                lab.appendChild(document.createTextNode(REVIEW_LABELS[cls]));
                tbl.appendChild(nw);
                tbl.appendChild(lab);
                tbl.appendChild(nb);
            }
            card.appendChild(tbl);
            // the board and the steps
            if (res.plies.length) {
                const p = res.plies[sel];
                card.appendChild(boardSvg(p, reviewState.mine === 'b'));
                const who = p.mover === 'w' ? 'White' : 'Black';
                const mvText = describeMove(p.board, parseUci(p.move));
                let t = Math.ceil(p.n / 2) + (p.mover === 'w' ? '.' : '...') + ' ' + who + ' · ' + REVIEW_LABELS[p.cls] + (p.loss >= 1 ? ' (−' + p.loss.toFixed(0) + ' % win chance)' : '') + '\n' + mvText;
                if (p.best && p.best !== p.move && p.cls !== 'book') t += '\nBetter: ' + describeMove(p.board, parseUci(p.best)) + ' (green arrow)';
                const info = el('div', 'ply', t);
                info.style.color = REVIEW_COLORS[p.cls];
                card.appendChild(info);
                const go = (k) => { reviewState.ply = Math.max(0, Math.min(res.plies.length - 1, k)); api.renderReview(); };
                const ctl = el('div', 'ctl');
                for (const [lab, fn] of [['⏮', () => go(0)], ['◀', () => go(sel - 1)], ['▶', () => go(sel + 1)], ['⏭', () => go(res.plies.length - 1)]]) {
                    const b = el('button', 'b', lab);
                    b.addEventListener('click', fn);
                    ctl.appendChild(b);
                }
                card.appendChild(ctl);
                const nm = el('button', 'b', 'Next mistake or blunder');
                nm.addEventListener('click', () => {
                    let k = res.plies.findIndex((q, i) => i > sel && MISTAKES[q.cls]);
                    if (k < 0) k = res.plies.findIndex((q) => MISTAKES[q.cls]);
                    if (k >= 0) go(k);
                });
                card.appendChild(nm);
            }
            box.appendChild(card);
        };
        api.setRatingLine = (rating, used) => {
            const r = $('rate');
            if (!shown('rating')) { r.style.display = 'none'; return; }
            r.style.display = 'block';
            const have = rating && (rating.me || rating.opp);
            r.textContent = 'Rating: you ' + (rating && rating.me ? rating.me : '?') + ' · opponent ' + (rating && rating.opp ? rating.opp : '?') + (have ? ' (read from the page)' : ' (not shown on this page)') +
                '\nHuman-Like plays like: ' + (used || 'a default rating (1500)');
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

