
    // ====================================================================== the main loop
    const tracker = new PositionTracker();
    const meter = new Meter();
    const seen = new Map();                                   // position -> how often it was seen (for "Avoid draws")
    const S = {
        job: 0, stableSig: '', stableCount: 0, actedSig: '', lastPos: '', mounted: false, closed: false, lastRd: null, lostSince: 0,
        everFound: false, expectBoard: null, expectAcc: null, mine: 'w', turn: null, guessed: false, trail: [], thinking: false, thinkMsg: ''
    };
    const sideName = (c) => (c === 'w' ? 'White' : 'Black');

    function debugLines() {
        const rd = S.lastRd;
        const out = [];
        out.push('Reader: ' + (rd ? rd.kind + ', board at the bottom: ' + sideName(rd.bottom) : 'no board') + ' · I am ' + sideName(S.mine) + ' · turn: ' + (S.turn ? sideName(S.turn) : '?') + (S.guessed ? ' (guessed)' : ''));
        out.push(SF_NAME + ': ' + (Engines.sf.note || 'not started yet'));
        out.push(PAT_NAME + ': ' + (Engines.pat.note || 'not started yet'));
        out.push('Accuracy of my moves so far: ' + (meter.n ? meter.mean().toFixed(1) + ' % over ' + meter.n + ' moves' : 'no move yet') + ' (Human-Like keeps it at ' + ACC.LOW + '-' + ACC.HIGH + ' %)');
        const pol = automove.policy();
        out.push('Auto move: ' + (settings.automove ? 'ON' : 'OFF') + ' · this page: ' + (pol.ok ? 'allowed (' + pol.why + ')' : 'not allowed. ' + pol.why));
        for (const l of automove.log.slice(-6)) out.push('  auto: ' + l);
        for (const t of S.trail) out.push('! ' + t);
        return out;
    }

    function updateDebug() {
        panel.setDebug(debugLines());
        if (S.thinking) {
            const n = Engines.sf.state === 'loading' ? Engines.sf.note : (Engines.pat.state === 'loading' ? Engines.pat.note : '');
            panel.setStatus(S.thinkMsg + (n ? '\n' + n : ''));
        }
    }
    Engines.onChange = updateDebug;

    function say(text, move, warn) {
        S.thinking = false;
        if (S.stopNote && Date.now() - S.stopNote.t < 30000) {                      // Auto move turned itself OFF a moment ago: the reason stays under every new message
            text = (text ? text + '\n' : '') + S.stopNote.text;
            warn = true;
        }
        S.lastText = text;
        S.lastMove = move;
        panel.setStatus(text, move, warn);
        updateDebug();
    }
    /** Adds a line about Auto move under the move that is already shown. */
    function sayAuto(line, warn) {
        if (S.lastText && S.lastText.indexOf(line) >= 0) return;
        S.lastText = (S.lastText ? S.lastText + '\n' : '') + line;
        panel.setStatus(S.lastText, S.lastMove, warn);
    }
    /** The "Auto move: played" line of a move that was played a moment ago (the new position is often shown before the check finishes). */
    const autoNoteText = () => (S.autoNote && Date.now() - S.autoNote.t < 20000 ? '\n' + S.autoNote.text : '');
    panel.autoPolicy = () => automove.policy();

    /**
     * Auto move: after a suggestion for MY turn it waits a moment (a human-like random time when Human-Like is on), checks that the page is
     * still one where Auto move is allowed and that the board is still the same, then plays the move and checks that the board really
     * changed. One try for each position; never two moves at the same time.
     */
    function maybeAutoMove(my, sig, ctx, res, mv, obs) {
        if (!settings.automove || !settings.enabled || S.closed) return;
        if (obs.turn !== S.mine) return;                                                       // never for the opponent's turn
        const pol = automove.policy();
        if (!pol.ok) {
            stopAuto('Auto move turned itself OFF: ' + pol.why);
            return;
        }
        if (S.guessed) {
            sayAuto('Auto move waits: I am not sure whose turn it is. Set "My piece" to White or Black.', true);
            return;
        }
        const key = sig + obs.turn;
        if (S.autoKey === key) return;
        if (S.autoBusy || automove.busy()) return;
        S.autoKey = key;
        const wait = settings.human ? 700 + Math.random() * 1500 : 150 + Math.random() * 250;
        sayAuto('Auto move: playing in ' + (wait / 1000).toFixed(1) + ' s…');
        setTimeout(async () => {
            if (my !== S.job || S.closed || !settings.automove || !settings.enabled) return;
            let rd = null;
            try { rd = readBoard(); } catch (e) { rd = null; }
            if (!rd || rd.board.join('') !== sig) {
                sayAuto('Auto move stopped: the board changed.', true);
                return;
            }
            const promo = res.move.length > 4 ? res.move[4] : '';
            const expected = applyUci(ctx.board, res.move);
            S.autoBusy = true;
            let r;
            try {
                r = await automove.play(rd, mv.from, mv.to, promo, expected, panel.host);
            } catch (e) {
                r = {ok: false, reason: 'Auto move failed: ' + errText(e)};
            }
            S.autoBusy = false;
            if (S.closed) return;
            if (r.refused) {
                stopAuto('Auto move turned itself OFF. ' + r.reason);
            } else if (r.ok) {
                // the page usually showed the new position already ("Waiting for the opponent"): the line is added under that text
                const line = 'Auto move: played (' + r.how + ').';
                S.autoNote = {t: Date.now(), text: line};
                const cur = S.lastRd;
                if (my === S.job || (cur && cur.board.join('') === expected.join(''))) sayAuto(line);
            } else if (my === S.job) {
                sayAuto('Auto move: ' + r.reason, true);
            }
            updateDebug();
        }, wait);
    }
    /** Turns Auto move OFF (the page is not one where it may play) and says why. */
    function stopAuto(text) {
        if (settings.automove) save('automove', false);
        S.stopNote = {t: Date.now(), text};
        S.job++;
        S.actedSig = '';
        S.forceAgain = true;
        panel.refresh();
        panel.setStatus(text, null, true);
    }

    function analyze(rd, obs) {
        const my = ++S.job;
        S.autoNote = null;
        S.thinking = true;
        S.thinkMsg = 'Thinking…';
        panel.setStatus(S.thinkMsg);
        const ctx = {
            fen: obs.fen, board: rd.board.slice(), turn: obs.turn, seen, meter,
            opts: {think: settings.thinkLevel, elo: eloNumber(), human: settings.human, aggressive: settings.aggressive, fastMate: settings.fastMate, avoidDraws: settings.avoidDraws}
        };
        const sig = rd.board.join('');
        decide(ctx).then((res) => {
            if (my !== S.job || S.closed) return;
            S.trail = res.trail || [];
            const mv = parseUci(res.move);
            const pc = mv ? ctx.board[mv.from] : '.';
            if (!mv || pc === '.' || colorOf(pc) !== obs.turn) {
                say('The engine answered with a move that does not fit the board (' + res.move + '). The page may have changed; trying again on the next move.', null, true);
                return;
            }
            const cur = S.lastRd;
            if (cur && cur.board.join('') === sig) overlay.show(cur.el, cur.flipped, mv.from, mv.to);
            S.expectBoard = applyUci(ctx.board, res.move);
            S.expectAcc = res.accuracy;
            const evalLine = evalText(res.cp, res.mate, obs.turn);
            say([res.note, evalLine, res.engine ? 'Engine: ' + res.engine : ''].filter(Boolean).join('\n') + (S.guessed ? '\n(Whose turn it is was guessed.)' : ''), describeMove(ctx.board, mv));
            maybeAutoMove(my, sig, ctx, res, mv, obs);
        }).catch((e) => {
            if (my !== S.job || S.closed) return;
            say('No answer: ' + errText(e), null, true);
        });
    }

    function onPosition(rd, fresh) {
        overlay.clear();
        S.job++;
        const obs = tracker.observe(rd.board, rd.last, rd.bottom);
        S.mine = settings.side === 'auto' ? rd.bottom : settings.side;
        if (!obs) {
            S.turn = null;
            say('Waiting: the position on the page does not look like a real position (a piece may be in the air).', null, true);
            return;
        }
        S.turn = obs.turn;
        S.guessed = obs.turnGuessed;
        const key = rd.board.join('') + obs.turn;
        if (fresh) {
            if (sameBoard(rd.board, START_BOARD)) {                    // a new game
                meter.reset();
                seen.clear();
                S.expectBoard = null;
            }
            if (S.expectBoard && sameBoard(S.expectBoard, rd.board) && S.expectAcc !== null && S.expectAcc !== undefined) meter.add(S.expectAcc);
            S.expectBoard = null;
            if (S.lastPos !== key) seen.set(key, (seen.get(key) || 0) + 1);
            S.lastPos = key;
        }
        if (!settings.enabled) {
            say('The helper is OFF.');
            return;
        }
        if (!settings.both && obs.turn !== S.mine) {
            say('Waiting for the opponent…\nYou play ' + sideName(S.mine) + ', it is ' + sideName(obs.turn) + "'s turn." + (obs.turnGuessed ? '\n(Whose turn it is was guessed. If that is wrong, set "My piece".)' : '') + autoNoteText());
            return;
        }
        analyze(rd, obs);
    }

    function tick() {
        if (S.closed) return;
        if (settings.automove) {
            const pol = automove.policy();
            if (!pol.ok) stopAuto('Auto move turned itself OFF: ' + pol.why);
        }
        S.polls = (S.polls || 0) + 1;
        let delayMs = S.everFound ? 150 : Math.min(8000, 1500 + S.polls * 400);          // a page without a board is looked at less and less often
        try {
            if (document.hidden) {
                delayMs = 1000;
            } else {
                const rd = readBoard();
                if (!rd) {
                    if (S.everFound) {
                        if (!S.lostSince) S.lostSince = Date.now();
                        if (Date.now() - S.lostSince > 1500 && overlay.shown()) overlay.clear();
                        if (Date.now() - S.lostSince > 6000) {
                            if (!S.notFoundShown) {
                                S.notFoundShown = true;
                                S.job++;
                                say('The board is not visible on this page right now.');
                            }
                            delayMs = 600;
                        }
                    }
                } else {
                    S.lostSince = 0;
                    S.notFoundShown = false;
                    if (!S.mounted && !boardIsSane(rd.board)) {                   // something that only looks like a board (an advert, a picture): stay hidden
                        setTimeout(tick, 3000);
                        return;
                    }
                    if (!S.mounted) {
                        S.mounted = true;
                        S.everFound = true;
                        panel.mount();
                        panel.setStatus('Board found. Starting the engine…');
                        Engines.get(settings.aggressive ? 'pat' : 'sf').catch(() => {});
                    }
                    S.lastRd = rd;
                    const sig = rd.board.join('') + (rd.flipped ? 'f' : 'n');
                    if (sig !== S.stableSig) {
                        S.stableSig = sig;
                        S.stableCount = 1;
                    } else {
                        S.stableCount++;
                    }
                    if (S.stableCount >= 2 && sig !== S.actedSig) {
                        const fresh = !S.forceAgain;
                        S.forceAgain = false;
                        S.actedSig = sig;
                        onPosition(rd, fresh);
                    }
                }
            }
        } catch (e) {
            panel.setStatus('A small error in the helper: ' + errText(e), null, true);
        }
        setTimeout(tick, delayMs);
    }

    panel.onChange = () => {                                         // a setting changed: look at the position again with the new setting
        S.actedSig = '';
        S.forceAgain = true;
        if (!settings.enabled) overlay.clear();
        if (settings.aggressive) Engines.get('pat').catch(() => {});
        updateDebug();
    };
    panel.onClose = () => {
        S.closed = true;
        S.job++;
        overlay.clear();
        overlay.host.remove();
        for (const k of ['sf', 'pat']) if (Engines[k].engine) Engines[k].engine.terminate();
    };

    try {
        if (window.__chessHelperDebug && typeof window.__chessHelperDebug === 'object') { window.__chessHelperDebug.readBoard = readBoard; window.__chessHelperDebug.automove = automove; }      // for the tests
    } catch (e) { /* not available */ }

    if (window.top !== window.self) {                                // inside a frame: only act when this frame holds a chess board
        setTimeout(tick, 2500);
    } else {
        setTimeout(tick, 1200);
    }
})();
