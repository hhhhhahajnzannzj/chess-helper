    // ====================================================================== the main loop
    const tracker = new PositionTracker();
    const meter = new Meter();
    const seen = new Map();                                   // position -> how often it was seen (for "Avoid draws")
    const S = {
        job: 0, stableSig: '', stableCount: 0, actedSig: '', lastPos: '', mounted: false, closed: false, lastRd: null, lostSince: 0,
        everFound: false, expectBoard: null, expectAcc: null, mine: 'w', turn: null, guessed: false, trail: [], thinking: false, thinkMsg: '',
        rating: {me: null, opp: null}, clocks: {me: null, opp: null}, result: null, resultSig: '', tPage: 0, tRating: 0,
        game: {positions: [], moves: []}, evals: new Map(), plies: [], pre: null, predLine: '', engineLine: '', hidden: false,
        review: null, reviewBusy: false, reviewCancel: false
    };
    const sideName = (c) => (c === 'w' ? 'White' : 'Black');
    const keyOf = (board, turn) => board.join('') + turn;
    const clockMe = () => (S.clocks.me !== null && S.clocks.me !== undefined ? S.clocks.me : null);
    const lowClock = (n) => clockMe() !== null && clockMe() < n;
    /** A search that is still running for a position nobody looks at any more is stopped. */
    function stopAll() {
        for (const k of ['sf', 'pat']) {
            const e = Engines[k].engine;
            if (e && e.abort) e.abort();
        }
    }
    const fmtNum = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n));
    /** "Stockfish 19 · depth 22 · 2.4M nodes · 1.3 s": the proof that a real search ran. */
    function engineText(info) {
        if (!info) return '';
        if (info.kind === 'cloud') return '⚠ ' + info.engine + ': an answer from a database, not a search on your device';
        const parts = [info.engine];
        if (info.depth) parts.push('depth ' + info.depth);
        if (info.nodes) parts.push(fmtNum(info.nodes) + ' nodes');
        if (info.nps) parts.push(fmtNum(info.nps) + ' n/s');
        if (info.ms) parts.push((info.ms / 1000).toFixed(1) + ' s');
        return parts.join(' · ');
    }
    const winLabel = (cp, mate) => {
        if (mate !== null && mate !== undefined) return mate > 0 ? 'M' + mate : '-M' + Math.abs(mate);
        if (cp === null || cp === undefined) return '';
        return Math.round(winPct(cp)) + '%';
    };
    const pickRating = () => eloNumber(S.rating.me);
    /** The first moves of a line in short notation (an approximation: "Nf3 Nc6 Bb5"; two pieces that can go to the same square are not told apart). */
    function lineText(board, pv, n) {
        const out = [];
        let b = board.slice();
        for (const u of (pv || []).slice(0, n || 6)) {
            const mv = parseUci(u);
            if (!mv || b[mv.from] === '.') break;
            const pc = b[mv.from], kind = pc.toLowerCase(), cap = b[mv.to] !== '.' || (kind === 'p' && fileOf(mv.from) !== fileOf(mv.to));
            let t;
            if (kind === 'k' && Math.abs(fileOf(mv.to) - fileOf(mv.from)) === 2) t = fileOf(mv.to) > fileOf(mv.from) ? 'O-O' : 'O-O-O';
            else t = (kind === 'p' ? (cap ? FILES[fileOf(mv.from)] : '') : kind.toUpperCase()) + (cap ? 'x' : '') + sqName(mv.to) + (mv.promo ? '=' + mv.promo.toUpperCase() : '');
            b = applyUci(b, u);
            const next = colorOf(pc) === 'w' ? 'b' : 'w';
            if (kingAttacked(b, next)) t += '+';
            out.push(t);
        }
        return out.join(' ');
    }
    const scoreOfGame = () => {
        const r = S.result;
        if (!r) return '';
        const w = r.winner === 'me' ? S.mine : r.winner === 'opp' ? other(S.mine) : (r.winner === 'w' || r.winner === 'b') ? r.winner : r.winner === 'draw' ? 'd' : null;
        return w === 'w' ? '1-0' : w === 'b' ? '0-1' : w === 'd' ? '½-½' : '';
    };

    function resultWords(r) {
        const who = r.winner === 'me' ? 'You won' : r.winner === 'opp' ? 'You lost' : r.winner === 'draw' ? 'Draw' : r.winner === 'w' ? 'White won' : r.winner === 'b' ? 'Black won' : 'Game over';
        const how = {checkmate: 'checkmate', resign: r.winner === 'me' ? 'the opponent gave up (resigned)' : r.winner === 'opp' ? 'you resigned' : 'resigned', timeout: 'on time', abandon: 'the game was abandoned', draw: '', over: ''}[r.how] || '';
        return {who, how, line: who + (how ? ' · ' + how : '')};
    }
    function debugLines() {
        const rd = S.lastRd;
        const out = [];
        out.push('Reader: ' + (rd ? rd.kind + ', board at the bottom: ' + sideName(rd.bottom) : 'no board') + ' · I am ' + sideName(S.mine) + ' · turn: ' + (S.turn ? sideName(S.turn) : '?') + (S.guessed ? ' (guessed)' : ''));
        out.push(SF_NAME + ': ' + (Engines.sf.note || 'not started yet'));
        out.push(PAT_NAME + ': ' + (Engines.pat.note || 'not started yet'));
        if (S.engineLine) out.push('Last search: ' + S.engineLine);
        out.push('Rating read from the page: me ' + (S.rating.me || '?') + ', opponent ' + (S.rating.opp || '?') + ' → plays like ' + (pickRating() || 'the default') + (settings.rating !== 'auto' ? ' (set by hand)' : ''));
        out.push('Clock: me ' + (S.clocks.me === null ? '?' : S.clocks.me.toFixed(0) + ' s') + ', opponent ' + (S.clocks.opp === null ? '?' : S.clocks.opp.toFixed(0) + ' s') + (lowClock(30) ? ' (low: faster thinking)' : ''));
        out.push('Game: ' + S.game.moves.length + ' moves recorded · ' + (S.result ? 'RESULT: ' + resultWords(S.result).line : 'running'));
        out.push('Accuracy of my moves so far: ' + (meter.n ? meter.mean().toFixed(1) + ' % over ' + meter.n + ' moves' : 'no move yet') + ' (Human-Like aims at ' + (meter.target ? meter.target.toFixed(0) : ACC.TARGET) + ' %, inside ' + ACC.LOW + '-' + ACC.HIGH + ' %)');
        if (S.pre) out.push('Prediction: ' + (S.pre.text || '…') + (S.pre.res ? ' → my answer is ready' : ' → preparing my answer'));
        const bs = gambits.stats();
        out.push('Book: ' + bs.lines + ' lines · ' + GAMBIT_NAMES[settings.gambit]);
        const pol = automove.policy();
        out.push('Auto move: ' + (settings.automove ? 'ON' : 'OFF') + ' · this page: ' + (pol.ok ? 'allowed (' + pol.why + ')' : (pol.ask ? 'asks first. ' : 'not allowed. ') + pol.why));
        for (const l of automove.log.slice(-6)) out.push('  auto: ' + l);
        for (const t of S.trail) out.push('! ' + t);
        return out;
    }

    function updateDebug() {
        panel.setDebug(debugLines());
        panel.setRatingLine(S.rating, pickRating());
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
    panel.attest = (yes) => automove.attest(yes);

    // ---------------------------------------------------------------- what the engine said about every position (for the icons, the review and the prediction)
    function storeEval(key, lines, depth) {
        if (!lines || !lines.length) return S.evals.get(key) || null;
        const l0 = lines[0], l1 = lines[1];
        if (l0.cp === null && l0.mate === null) return S.evals.get(key) || null;
        const ev = {win: winPct(lineScore(l0)), cp: l0.cp, mate: l0.mate, best: l0.move, second: l1 ? winPct(lineScore(l1)) : null, pv: (l0.pv || []).slice(0, 8), depth: l0.depth || depth || 0, over: null};
        const old = S.evals.get(key);
        if (!old || old.over || ev.depth >= old.depth - 3) S.evals.set(key, ev);
        return S.evals.get(key);
    }
    /** The rating of move i of the recorded game (needs the engine's opinion of both positions). */
    function classifyPly(i) {
        const g = S.game;
        if (i < 0 || i >= g.moves.length) return null;
        const p0 = g.positions[i], p1 = g.positions[i + 1];
        const e0 = S.evals.get(keyOf(p0.board, p0.turn)), e1 = S.evals.get(keyOf(p1.board, p1.turn));
        if (!e0 || !e1 || e0.over) return null;
        const mover = p0.turn, played = g.moves[i];
        const winBefore = e0.win, winAfter = e1.over ? (e1.over === 'mate' ? 100 : 50) : 100 - e1.win;
        let sacrifice = false;
        const p2 = g.positions[i + 2];
        if (p2) {
            const opp = other(mover);
            const d0 = materialOf(p0.board, mover) - materialOf(p0.board, opp), d2 = materialOf(p2.board, mover) - materialOf(p2.board, opp);
            sacrifice = d0 - d2 >= 2 && winAfter >= winBefore - 3;
        }
        const loss = Math.max(0, winBefore - winAfter);
        let cls = classifyMove({winBefore, winAfter, playedIsBest: e0.best === played, secondWin: e0.second, sacrifice});
        if (loss <= 8 && gambits.isBook(p1.board, p1.turn) && i < 24) cls = 'book';
        const accuracy = cls === 'book' ? Math.max(moveAccuracy(loss), 95) : moveAccuracy(loss);
        return (S.plies[i] = {n: i + 1, mover, move: played, fen: p0.fen, board: p0.board, best: e0.best, pv: e0.pv, winBefore, winAfter, loss, cls, accuracy, cp: e0.cp, mate: e0.mate});
    }
    function classifyLatest() {
        const n = S.game.moves.length;
        classifyPly(n - 2);
        classifyPly(n - 1);
    }
    /** The icon of the move that was just played goes next to the piece (top right corner of the square it stands on). */
    function refreshBadge() {
        const rd = S.lastRd, n = S.game.moves.length;
        if (!rd || !n || !settings.review || !settings.enabled || S.hidden) return;
        const p = S.plies[n - 1];
        const mv = p ? parseUci(p.move) : null;
        overlay.setBadges(rd.el, rd.flipped, p && mv ? [{sq: mv.to, cls: p.cls}] : []);
    }
    /** Remembers the position as part of the game that is being played (the Analysis game button reviews it). */
    function recordPosition(rd, obs) {
        const g = S.game, cur = {fen: obs.fen, board: rd.board.slice(), turn: obs.turn};
        if (sameBoard(rd.board, START_BOARD)) {                                  // a new game
            S.game = {positions: [cur], moves: []};
            S.plies = [];
            S.evals.clear();
            S.review = null;
            S.reviewCancel = true;
            panel.hideReview();
            return;
        }
        const last = g.positions[g.positions.length - 1];
        if (!last) {
            g.positions = [cur];
            return;
        }
        if (sameBoard(last.board, rd.board) && last.turn === obs.turn) return;
        const k = g.positions.findIndex((p) => sameBoard(p.board, rd.board) && p.turn === obs.turn);
        if (k >= 0) {                                                            // a step back in the game (analysis board, take-back)
            g.positions.length = k + 1;
            g.moves.length = k;
            S.plies.length = Math.min(S.plies.length, k);
            return;
        }
        const mv = inferMove(last.board, rd.board);
        const pm = mv ? parseUci(mv) : null;
        if (mv && pm && colorOf(last.board[pm.from]) === last.turn) {
            g.moves.push(mv);
            g.positions.push(cur);
        } else {                                                                 // a jump: another game, two moves at once. Start again from here.
            S.game = {positions: [cur], moves: []};
            S.plies = [];
            S.review = null;
            panel.hideReview();
        }
    }

    // ---------------------------------------------------------------- the end of the game
    function setResult(r, sig) {
        if (S.result && S.result.how === r.how && S.result.winner === r.winner) return;
        S.result = r;
        S.resultSig = sig || '';
        S.job++;
        stopAll();
        S.pre = null;
        overlay.clear();
        blocker.clear();
        const w = resultWords(r);
        say('GAME OVER: ' + w.line + '.\n' + (S.game.moves.length >= 2 ? 'Tap "Analysis game" to review it.' : ''));
    }
    function mateResult(turn, kind, rd) {
        const sig = rd ? rd.board.join('') : '';
        if (kind === 'mate') setResult({how: 'checkmate', winner: other(turn) === S.mine ? 'me' : 'opp', text: 'checkmate'}, sig);
        else setResult({how: 'draw', winner: 'draw', text: 'stalemate'}, sig);
    }
    /** The variant (Crazyhouse, Chess960, Horde, ...) of this page, from its title, address, game headline or board; null for normal chess. */
    function headlineText() {
        let out = '';
        try {
            for (const e of document.querySelectorAll('.game__meta, .setup, .round__app__meta, .variant-link, [class*="variant" i], [class*="game-mode" i]')) {
                out += ' ' + (e.textContent || '').slice(0, 120);
                if (out.length > 500) break;
            }
        } catch (e) { /* no headline */ }
        return out;
    }
    function detectVariant(rd) {
        if (S.variantIgnore === location.host + location.pathname) return null;
        const fb = variantFromBoard(rd.board);
        if (fb) S.variantSeen = fb;
        else if (sameBoard(rd.board, START_BOARD)) S.variantSeen = null;
        return S.variantText || S.variantSeen || null;
    }
    function checkVariantText() {
        const v = variantFromText(document.title + ' ' + location.pathname + ' ' + headlineText());
        if (v !== (S.variantText || null)) {
            S.variantText = v;
            if (S.lastRd && !S.closed) onPosition(S.lastRd, false);
        }
    }
    /** Ratings, clocks and the result box of the page. They cost a little, so they are looked at every so often. */
    function pageInfo(rd) {
        const now = Date.now();
        if (now - S.tPage < 700) return;
        S.tPage = now;
        if (now - (S.tVariant || 0) > 3000) { S.tVariant = now; checkVariantText(); }
        const meBottom = S.mine === rd.bottom;
        try {
            const c = readClocks(rd, meBottom);
            S.clocks = {me: c.me, opp: c.opp};
            if (!settings.hideDebug && now - (S.tDbgClock || 0) > 1500) { S.tDbgClock = now; updateDebug(); }
        } catch (e) { /* no clocks on this page */ }
        if (now - S.tRating > (S.rating.me ? 12000 : 2500)) {
            S.tRating = now;
            try {
                const r = readRatings(rd, meBottom);
                if (r.me !== S.rating.me || r.opp !== S.rating.opp) {
                    S.rating = {me: r.me, opp: r.opp};
                    updateDebug();
                }
            } catch (e) { /* no ratings on this page */ }
        }
        try {
            const res = readResult();
            if (res && !S.result) setResult(res, rd.board.join(''));
        } catch (e) { /* no result box */ }
    }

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
        const fast = lowClock(20);
        const wait = fast ? 80 : settings.human ? 700 + Math.random() * 1500 : 150 + Math.random() * 250;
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

    // ---------------------------------------------------------------- my turn
    const makeCtx = (fen, board, turn, cancelled, onInfo) => ({
        fen, board: board.slice(), turn, seen, meter, cancelled, onInfo,
        opts: {think: settings.thinkLevel, elo: pickRating(), human: settings.human, aggressive: settings.aggressive, fastMate: settings.fastMate, avoidDraws: settings.avoidDraws, gambit: settings.gambit, timeLeft: clockMe()}
    });
    const moveObj = (mv, kind, label, sub) => ({from: mv.from, to: mv.to, kind, label, sub});
    /** The squares that stay free while "Block other squares" is on: the two squares of the move (and the whole file when a pawn promotes). */
    function blockAllow(board, mv, uci) {
        const allow = [mv.from, mv.to];
        const pc = board[mv.from];
        if (uci.length > 4 || ((pc === 'P' || pc === 'p') && (rankOf(mv.to) === 7 || rankOf(mv.to) === 0))) for (let r = 0; r < 8; r++) allow.push(idx(fileOf(mv.to), r));
        return allow;
    }
    function applyBlocker(cur, board, mv, uci) {
        if (settings.block > 0 && settings.enabled && !S.guessed && !S.hidden && !S.result) blocker.show(cur.el, cur.flipped, blockAllow(board, mv, uci), settings.block);
        else blocker.clear();
    }

    /** Best / middle / worst move of the position: one more search over every legal move, shown a moment after the best move. */
    async function rankPass(my, obs, bestMove, res, bestObj) {
        if (!settings.three || lowClock(30)) return;
        const T = Math.max(250, Math.min(2200, Math.round(thinkTime(THINK_MS[settings.thinkLevel], clockMe()) * 0.6)));
        let r;
        try {
            r = await runEngines(['sf'], {fen: obs.fen, movetime: T, multipv: 64, cancelled: () => my !== S.job}, []);
        } catch (e) { return; }
        if (my !== S.job || S.closed) return;
        const lines = r.res.lines.filter((l) => l.cp !== null || l.mate !== null);
        if (lines.length < 2) return;
        const topWin = winPct(lineScore(lines[0]));
        const sub = (l) => 'acc ' + Math.round(moveAccuracy(Math.max(0, topWin - winPct(lineScore(l)))));
        const worst = lines[lines.length - 1];
        const midIdx = Math.floor(lines.length / 2);
        let mid = lines[midIdx];
        if (mid.move === worst.move || mid.move === bestMove) mid = lines.find((l, i) => i > 0 && i < lines.length - 1 && l.move !== bestMove && l.move !== worst.move && i >= midIdx - 1) || null;
        const cur = S.lastRd;
        if (!cur || cur.board.join('') !== bestObj.sig) return;
        const list = [bestObj.obj];
        if (mid && mid.move !== bestMove) {
            const m = parseUci(mid.move);
            if (m) list.push(moveObj(m, 'mid', winLabel(mid.cp, mid.mate), sub(mid)));
        }
        if (worst.move !== bestMove) {
            const m = parseUci(worst.move);
            if (m) list.push(moveObj(m, 'worst', winLabel(worst.cp, worst.mate), sub(worst)));
        }
        if (settings.block > 0 && blocker.active()) return;                         // while the other squares are blocked only the best move is shown
        overlay.show(cur.el, cur.flipped, list);
        refreshBadge();
        storeEval(keyOf(bestObj.board, obs.turn), r.res.lines, r.res.depth);
    }

    function analyze(rd, obs) {
        const my = ++S.job;
        S.autoNote = null;
        const key = keyOf(rd.board, obs.turn);
        const sig = rd.board.join('');
        const hit = S.pre && S.pre.key === key ? S.pre : null;                    // the opponent played what I expected: my answer is (nearly) ready
        if (!hit) {
            if (S.pre) S.pre.dead = true;
            S.pre = null;
            stopAll();
        }
        S.thinking = true;
        S.thinkMsg = hit ? 'Prediction was right: my answer is ready…' : 'Thinking…';
        panel.setStatus(S.thinkMsg);
        const ctx = makeCtx(obs.fen, rd.board, obs.turn, () => my !== S.job, (i) => {
            if (my !== S.job || !S.thinking) return;
            S.thinkMsg = 'Thinking… depth ' + i.depth + (i.nodes ? ' · ' + fmtNum(i.nodes) + ' nodes' : '') + (i.ms ? ' · ' + (i.ms / 1000).toFixed(1) + ' s' : '');
            panel.setStatus(S.thinkMsg);
        });
        const got = hit ? hit.promise.then((r) => r || decide(ctx)) : decide(ctx);
        got.then((res) => {
            if (my !== S.job || S.closed) return;
            if (res.gameOver) {
                mateResult(obs.turn, res.gameOver, rd);
                return;
            }
            S.trail = res.trail || [];
            const mv = parseUci(res.move);
            const pc = mv ? ctx.board[mv.from] : '.';
            if (!mv || pc === '.' || colorOf(pc) !== obs.turn) {
                say('The engine answered with a move that does not fit the board (' + res.move + '). The page may have changed; trying again on the next move.', null, true);
                return;
            }
            if (hit) S.pre = null;
            if (res.lines) storeEval(key, res.lines, res.info && res.info.depth);
            classifyLatest();
            const cur = S.lastRd;
            const bestObj = {obj: moveObj(mv, 'best', winLabel(res.cp, res.mate), res.accuracy !== null && res.accuracy !== undefined ? 'acc ' + Math.round(res.accuracy) : (res.kind === 'gambit' ? 'book' : 'best')), sig, board: ctx.board};
            if (cur && cur.board.join('') === sig) {
                overlay.show(cur.el, cur.flipped, [bestObj.obj]);
                applyBlocker(cur, ctx.board, mv, res.move);
                refreshBadge();
            }
            S.expectBoard = applyUci(ctx.board, res.move);
            S.expectAcc = res.accuracy;
            S.engineLine = engineText(res.info) + (hit ? ' (prepared while the opponent was thinking)' : '');
            const evalLine = evalText(res.cp, res.mate, obs.turn);
            const lineLine = settings.lineShown && res.pv && res.pv.length > 1 ? 'Line: ' + lineText(ctx.board, res.pv, 6) : '';
            say([res.note, evalLine, S.engineLine ? 'Engine: ' + S.engineLine : (res.engine ? 'Engine: ' + res.engine : ''), lineLine].filter(Boolean).join('\n') + (S.guessed ? '\n(Whose turn it is was guessed.)' : ''), describeMove(ctx.board, mv),
                !!(res.info && res.info.kind === 'cloud'));
            maybeAutoMove(my, sig, ctx, res, mv, obs);
            rankPass(my, obs, res.move, res, bestObj);
        }).catch((e) => {
            if (my !== S.job || S.closed || (e && e.cancelled)) return;
            say('No answer: ' + errText(e), null, true);
        });
    }

    // ---------------------------------------------------------------- the opponent's turn: rate my last move, predict the reply, prepare my answer
    async function watch(rd, obs) {
        const my = S.job;
        const key = keyOf(rd.board, obs.turn);
        if (!settings.enabled || S.guessed || lowClock(15) || (!settings.predict && !settings.review)) return;
        let ev = S.evals.get(key);
        if (!ev || ev.over || ev.depth < 10) {
            const T = Math.max(250, Math.min(1000, Math.round(thinkTime(THINK_MS[settings.thinkLevel], clockMe()) * 0.4)));
            let r;
            try {
                r = await runEngines(['sf', 'pat'], {fen: obs.fen, movetime: T, multipv: 3, cancelled: () => my !== S.job}, []);
            } catch (e) {
                if (e && e.gameOver && my === S.job) mateResult(obs.turn, kingAttacked(rd.board, obs.turn) ? 'mate' : 'stalemate', rd);
                return;
            }
            if (my !== S.job || S.closed) return;
            ev = storeEval(key, r.res.lines, r.res.depth);
            classifyLatest();
            refreshBadge();
        }
        if (!settings.predict || !ev || !ev.best || my !== S.job) return;
        const predMove = parseUci(ev.best);
        if (!predMove) return;
        const next = other(obs.turn);
        const pf = tracker.predictFen(rd.board, ev.best, next);
        const pkey = keyOf(pf.board, next);
        if (S.pre && S.pre.key === pkey) return;
        if (S.pre) S.pre.dead = true;
        const pre = {key: pkey, move: ev.best, dead: false, res: null, text: describeMove(rd.board, predMove)};
        S.pre = pre;
        const pctx = makeCtx(pf.fen, pf.board, next, () => pre.dead, null);
        pre.promise = decide(pctx).then((res) => {
            if (res && res.lines && !pre.dead) storeEval(pkey, res.lines, res.info && res.info.depth);
            pre.res = res;
            if (S.pre === pre && my === S.job) updateDebug();
            return res;
        }).catch(() => null);
        if (my === S.job) say(S.lastText || '', S.lastMove);
        S.predLine = 'Prediction: the opponent probably plays ' + pre.text.replace(/^Move the /, '') + '. My answer is being prepared in advance.';
        if (my === S.job) panel.setStatus(waitText(obs), null, false);
    }
    const waitText = (obs) => 'Waiting for the opponent…\nYou play ' + sideName(S.mine) + ', it is ' + sideName(obs.turn) + "'s turn." + (obs.turnGuessed ? '\n(Whose turn it is was guessed. If that is wrong, set "My piece".)' : '') +
        (S.predLine && S.pre ? '\n' + S.predLine : '') + autoNoteText();

    function onPosition(rd, fresh) {
        overlay.clear();
        blocker.clear();
        S.job++;
        const obs = tracker.observe(rd.board, rd.last, rd.bottom);
        S.mine = settings.side === 'auto' ? rd.bottom : settings.side;
        if (!obs) {
            S.turn = null;
            say('Waiting: the position on the page does not look like a real position (a piece may be in the air).', null, true);
            return;
        }
        const variant = detectVariant(rd);
        if (variant) {
            S.turn = obs.turn;
            S.thinking = false;
            say('This looks like ' + variant + '. My engines only know normal chess, so I do not suggest moves here: they could be illegal.\nVariants are not supported yet.');
            if (S.variantAsked !== variant) {
                S.variantAsked = variant;
                panel.ask('This page looks like ' + variant + '. Stockfish 19 and Patricia only play normal chess, so their moves can be wrong or illegal here.\n\nIf this is a normal game, you can make the helper work anyway.', 'It is normal chess: work anyway', () => {
                    S.variantIgnore = location.host + location.pathname;
                    if (S.lastRd) onPosition(S.lastRd, false);
                });
            }
            return;
        }
        S.variantAsked = null;
        S.turn = obs.turn;
        S.guessed = obs.turnGuessed;
        const key = rd.board.join('') + obs.turn;
        if (fresh) {
            if (sameBoard(rd.board, START_BOARD)) {                    // a new game
                meter.reset();
                seen.clear();
                S.expectBoard = null;
                S.result = null;
                S.pre = null;
            }
            if (S.result && S.resultSig && S.resultSig !== rd.board.join('')) S.result = null;       // the game goes on (a take-back) or it is another game
            if (S.expectBoard && sameBoard(S.expectBoard, rd.board) && S.expectAcc !== null && S.expectAcc !== undefined) meter.add(S.expectAcc);
            S.expectBoard = null;
            if (S.lastPos !== key) seen.set(key, (seen.get(key) || 0) + 1);
            S.lastPos = key;
            recordPosition(rd, obs);
            classifyLatest();
        }
        refreshBadge();
        if (S.result) {
            say('GAME OVER: ' + resultWords(S.result).line + '.' + (S.game.moves.length >= 2 ? '\nTap "Analysis game" to review it.' : ''));
            return;
        }
        if (!settings.enabled) {
            say('The helper is OFF.');
            return;
        }
        if (!settings.both && obs.turn !== S.mine) {
            if (S.pre && S.pre.dead) S.pre = null;
            say(waitText(obs));
            watch(rd, obs);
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
            siteArrows.set(settings.hideArrows && S.everFound);
            if (document.hidden) {
                delayMs = 1000;
            } else {
                const rd = readBoard();
                if (!rd) {
                    if (S.everFound) {
                        if (!S.lostSince) S.lostSince = Date.now();
                        if (Date.now() - S.lostSince > 1500) {
                            if (overlay.shown() || overlay.badgeShown()) overlay.clear();
                            if (blocker.active() || blocker.released()) blocker.clear();
                        }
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
                        Engines.get('sf').catch(() => {});
                    }
                    S.lastRd = rd;
                    pageInfo(rd);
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

    // ---------------------------------------------------------------- Analysis game
    async function startReview() {
        if (S.reviewBusy) return;
        const g = S.game;
        if (g.moves.length < 2) {
            panel.setStatus('Analysis game: play at least two moves first. The helper has recorded ' + g.moves.length + ' move' + (g.moves.length === 1 ? '' : 's') + ' of this game.', null, true);
            return;
        }
        S.reviewBusy = true;
        S.reviewCancel = false;
        const snapshot = {positions: g.positions.slice(), moves: g.moves.slice()};
        panel.reviewProgress(0, snapshot.moves.length + 1);
        try {
            const eng = await Engines.get('sf');
            const T = Math.max(250, Math.min(900, Math.round(THINK_MS[settings.thinkLevel] * 0.3)));
            const analyzeFn = async (fen, mpv, ms, pos) => {
                const r = await eng.analyze({fen, movetime: ms, multipv: mpv});
                if (r.none) return {over: kingAttacked(pos.board, pos.turn) ? 'mate' : 'stalemate'};
                return r;
            };
            const result = await reviewGame(snapshot, analyzeFn, {
                movetime: T, cancel: () => S.reviewCancel || S.closed,
                cached: (pos) => { const e = S.evals.get(keyOf(pos.board, pos.turn)); return e && !e.over && e.depth >= 12 && e.pv && e.pv.length ? e : null; },
                isBook: (pos, ply) => ply < 24 && gambits.isBook(pos.board, pos.turn),
                onProgress: (d, t) => panel.reviewProgress(d, t)
            });
            result.names = {me: S.mine};
            for (let i = 0; i < snapshot.positions.length; i++) {
                const p = snapshot.positions[i];
                const ev = result.evs[i];
                if (ev && !ev.over) S.evals.set(keyOf(p.board, p.turn), Object.assign({depth: 14}, ev));
            }
            S.review = result;
            panel.showReview(result, S.mine, scoreOfGame());
        } catch (e) {
            if (!(e && e.message === 'cancelled')) panel.setStatus('Analysis game failed: ' + errText(e), null, true);
            panel.hideReview();
        } finally {
            S.reviewBusy = false;
        }
    }
    panel.onReview = startReview;

    panel.onChange = () => {                                         // a setting changed: look at the position again with the new setting
        S.actedSig = '';
        S.forceAgain = true;
        if (S.pre) S.pre.dead = true;
        S.pre = null;
        blocker.clear();
        siteArrows.set(settings.hideArrows && S.everFound);
        if (!settings.enabled) overlay.clear();
        if (settings.aggressive) Engines.get('pat').catch(() => {});
        updateDebug();
    };
    panel.onClose = () => {
        S.closed = true;
        S.job++;
        S.reviewCancel = true;
        overlay.clear();
        overlay.host.remove();
        blocker.clear();
        blocker.host.remove();
        siteArrows.set(false);
        for (const k of ['sf', 'pat']) if (Engines[k].engine) Engines[k].engine.terminate();
    };
    // Alt+H hides or shows the whole helper (the window, the boxes and the blocker)
    window.addEventListener('keydown', (e) => {
        if (!(e.altKey && !e.ctrlKey && !e.metaKey && String(e.key).toLowerCase() === 'h') || S.closed || !S.mounted) return;
        S.hidden = !S.hidden;
        panel.host.style.display = S.hidden ? 'none' : '';
        overlay.host.style.display = S.hidden ? 'none' : '';
        if (S.hidden) blocker.clear();
        else { S.actedSig = ''; S.forceAgain = true; }
        e.preventDefault();
    }, true);

    try {
        if (window.__chessHelperDebug && typeof window.__chessHelperDebug === 'object') { window.__chessHelperDebug.readBoard = readBoard; window.__chessHelperDebug.automove = automove; window.__chessHelperDebug.state = S; }      // for the tests
    } catch (e) { /* not available */ }

    if (window.top !== window.self) {                                // inside a frame: only act when this frame holds a chess board
        setTimeout(tick, 2500);
    } else {
        setTimeout(tick, 1200);
    }
})();
