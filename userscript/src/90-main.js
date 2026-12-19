    // ====================================================================== the main loop
    const tracker = new PositionTracker();
    const meter = new Meter();
    const seen = new Map();                                   // position -> how often it was seen (for "Avoid draws")
    const S = {
        job: 0, stableSig: '', stableCount: 0, actedSig: '', lastPos: '', mounted: false, closed: false, lastRd: null, lostSince: 0,
        everFound: false, expectBoard: null, expectAcc: null, mine: 'w', turn: null, guessed: false, trail: [], thinking: false, thinkMsg: '',
        rating: {me: null, opp: null}, clocks: {me: null, opp: null}, result: null, resultSig: '', tPage: 0, tRating: 0,
        game: {positions: [], moves: []}, evals: new Map(), plies: [], pre: null, predLine: '', engineLine: '', hidden: false,
        review: null, reviewBusy: false, reviewCancel: false, reviewRestart: false, reviewSig: '', reviewEvals: new Map(), trollT: 0,
        posAt: 0, curFen: '', soundKey: '',
        oppTimes: [], turnAt: 0, dangerLine: '', tbLine: '', openLine: '', oppLine: '', premoveLine: '', selfTestLine: '', oppStyle: '', selfTest: null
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
    /** Human-Like rating: a rating set by hand, or (auto) mine read from the page — raised to just below a higher-rated opponent. */
    const pickRating = () => effectiveElo(S.rating.me, S.rating.opp, settings.rating);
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
        out.push('Reader: ' + (rd ? (rd.adapter || rd.kind) + ', board at the bottom: ' + sideName(rd.bottom) : 'no board') + ' · I am ' + sideName(S.mine) + ' · turn: ' + (S.turn ? sideName(S.turn) : '?') + (S.guessed ? ' (guessed)' : ''));
        if (SITE_ADAPTER_ERRORS.length) out.push('Adapter errors: ' + SITE_ADAPTER_ERRORS.join(' | '));
        if (settings.oppProfile && S.oppLine) out.push(S.oppLine);
        if (S.selfTestLine) out.push(S.selfTestLine.replace(/\n/g, ' · '));
        out.push(SF_NAME + ': ' + (Engines.sf.note || 'not started yet'));
        if (Engines.sfFull.state !== 'idle') out.push(SF_FULL_NAME + ': ' + (Engines.sfFull.note || 'not started yet'));
        out.push(PAT_NAME + ': ' + (Engines.pat.note || 'not started yet'));
        if (S.engineLine) out.push('Last search: ' + S.engineLine);
        const adapt = S.rating.opp && S.rating.me && S.rating.opp > S.rating.me && settings.rating === 'auto' ? ' (opponent adapted)' : '';
        out.push('Rating read from the page: me ' + (S.rating.me || '?') + ', opponent ' + (S.rating.opp || '?') + ' → plays like ' + (pickRating() || 'the default') + adapt + (settings.rating !== 'auto' ? ' (set by hand)' : ''));
        out.push('Clock: me ' + (S.clocks.me === null ? '?' : S.clocks.me.toFixed(0) + ' s') + ', opponent ' + (S.clocks.opp === null ? '?' : S.clocks.opp.toFixed(0) + ' s') + (lowClock(30) ? ' (low: faster thinking)' : ''));
        out.push('Game: ' + S.game.moves.length + ' moves recorded · ' + (S.result ? 'RESULT: ' + resultWords(S.result).line : 'running'));
        out.push('Accuracy of my moves so far: ' + (meter.n ? meter.mean().toFixed(1) + ' % over ' + meter.n + ' moves' : 'no move yet') + ' (Human-Like aims at ' + (meter.target ? meter.target.toFixed(0) : ACC.TARGET) + ' %, inside ' + ACC.LOW + '-' + ACC.HIGH + ' %)');
        if (S.pre) out.push('Prediction: ' + (S.pre.text || '…') + (S.pre.res ? ' → my answer is ready' : ' → preparing my answer'));
        const bs = gambits.stats();
        out.push('Book: ' + bs.lines + ' lines (' + bs.curated + ' openings + ' + bs.custom + ' custom) · ' + GAMBIT_NAMES[settings.gambit] + (settings.gambit > 0 && settings.gambitName ? ' · opening: ' + settings.gambitName : '') +
            ' · Troll Gambit: ' + (settings.trollOn ? 'ON' + (settings.trollPick ? ' (custom T:' + settings.trollPick + ')' : (S.trollT > 0 ? ' (T:' + S.trollT + ')' : ' (not in the book)')) : 'OFF'));
        const pol = automove.policy();
        out.push('Auto move: ' + (settings.automove ? 'ON' : 'OFF') + ' · this page: ' + (pol.ok ? 'allowed (' + pol.why + ')' : (pol.ask ? 'asks first. ' : 'not allowed. ') + pol.why) + ' · delay ' + (settings.autoDelay ? (settings.autoDelay / 1000).toFixed(1) + ' s (exact)' : 'none') + ' · device: ' + deviceKind() + ' · site: ' + siteKind());
        out.push('Game Review: ' + REVIEW_ENGINE_NAMES[settings.reviewEngine] + ' · max time ' + (settings.reviewTime ? settings.reviewTime + ' s' : 'Unlimited (deep)') + ' · ' + settings.reviewVars + ' variation' + (settings.reviewVars === 1 ? '' : 's') + ' · sound: ' + (settings.sound ? 'ON' : 'OFF') + ' · opening: ' + (settings.opening ? 'ON' : 'OFF'));
        for (const l of automove.log.slice(-14)) out.push('  auto: ' + l);
        for (const t of S.trail) out.push('! ' + t);
        return out;
    }

    const featureInfoLines = () => [settings.tablebase && S.tbLine, settings.danger && S.dangerLine, settings.openingReplies && S.openLine,
        settings.oppProfile && S.oppLine, settings.premoveHint && S.premoveLine, S.selfTestLine].filter(Boolean);
    const refreshInfo = () => { try { panel.setInfoLines(featureInfoLines()); } catch (e) { /* no panel yet */ } };
    function updateOppProfile() {
        if (!settings.oppProfile) { S.oppLine = ''; S.oppStyle = ''; return; }
        try {
            const opp = other(S.mine);
            const prof = opponentProfile(S.plies.filter((p) => p && p.mover === opp), S.oppTimes);
            S.oppStyle = prof.style;
            S.oppLine = prof.text;
        } catch (e) { S.oppLine = ''; }
    }
    function updateDebug() {
        panel.setDebug(debugLines());
        panel.setRatingLine(S.rating, pickRating());
        refreshInfo();
        if (S.thinking) {
            const n = Engines.sf.state === 'loading' ? Engines.sf.note : (Engines.pat.state === 'loading' ? Engines.pat.note : '');
            panel.setStatus(S.thinkMsg + (n ? '\n' + n : ''));
        }
    }
    Engines.onChange = updateDebug;

    function say(text, move, warn) {
        S.thinking = false;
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

    // ---------------------------------------------------------------- small extras: turn sound
    let turnAudio = null;
    /** A short two-tone beep when it becomes your turn ("Turn sound"). */
    function playTurnSound() {
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            if (!turnAudio) turnAudio = new AC();
            if (turnAudio.state === 'suspended') turnAudio.resume();
            const t0 = turnAudio.currentTime;
            for (const [freq, at, dur] of [[880, 0, 0.11], [1175, 0.13, 0.16]]) {
                const o = turnAudio.createOscillator(), g = turnAudio.createGain();
                o.type = 'sine';
                o.frequency.value = freq;
                g.gain.setValueAtTime(0.0001, t0 + at);
                g.gain.exponentialRampToValueAtTime(0.16, t0 + at + 0.01);
                g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
                o.connect(g);
                g.connect(turnAudio.destination);
                o.start(t0 + at);
                o.stop(t0 + at + dur + 0.02);
            }
        } catch (e) { /* no sound is possible on this page */ }
    }
    // ---------------------------------------------------------------- what the engine said about every position (for the icons, the review and the prediction)
    function storeEval(key, lines, depth, src) {
        if (!lines || !lines.length) return S.evals.get(key) || null;
        const l0 = lines[0], l1 = lines[1];
        if (l0.cp === null && l0.mate === null) return S.evals.get(key) || null;
        const spread = l1 ? Math.max(0, winPct(lineScore(l0)) - winPct(lineScore(l1))) : null;
        const ev = {win: winPct(lineScore(l0)), cp: l0.cp, mate: l0.mate, best: l0.move, second: l1 ? winPct(lineScore(l1)) : null, spread, pv: (l0.pv || []).slice(0, 8), top: lines.slice(0, 3).map((l) => ({move: l.move, cp: l.cp, mate: l.mate})), depth: l0.depth || depth || 0, over: null, src: src || ''};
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
        let cls = classifyMove({winBefore, winAfter, playedIsBest: e0.best === played, secondWin: e0.second, sacrifice, afterSpread: e1 && !e1.over ? e1.spread : null});
        if (loss <= 8 && gambits.isBook(p1.board, p1.turn) && i < 24) cls = 'book';
        const accuracy = cls === 'book' ? Math.max(moveAccuracy(loss), 95) : moveAccuracy(loss);
        return (S.plies[i] = {n: i + 1, mover, move: played, fen: p0.fen, board: p0.board, best: e0.best, pv: e0.pv, winBefore, winAfter, loss, cls, accuracy, cp: e0.cp, mate: e0.mate});
    }
    function classifyLatest() {
        const n = S.game.moves.length;
        classifyPly(n - 2);
        classifyPly(n - 1);
    }
    /**
     * Fast move icon (Task 1): the badge of the move that was just played is worked out with a very short search (about a quarter of
     * a second in total) instead of waiting for the full think of the main analysis. Missing evaluations only: what is already known
     * at a usable depth is reused. The answer is drawn as soon as the short search is back.
     */
    async function fastRate() {
        if (!settings.review || !settings.enabled || S.hidden) return;
        const n = S.game.moves.length;
        if (n < 1) return;
        const i = n - 1;
        if (S.plies[i]) return;                                                    // already rated from an earlier search
        const p0 = S.game.positions[i], p1 = S.game.positions[i + 1];
        if (!p0 || !p1) return;
        const token = S.rateToken = (S.rateToken || 0) + 1;
        const getEv = async (pos, mpv, ms) => {
            const key = keyOf(pos.board, pos.turn);
            const hit = S.evals.get(key);
            if (hit && (hit.depth >= 6 || hit.over)) return hit;
            try {
                const r = await runEngines(['sf'], {fen: pos.fen, movetime: ms, multipv: mpv, cancelled: () => token !== S.rateToken || S.closed}, [], null);
                if (token !== S.rateToken || S.closed) return null;
                return storeEval(key, r.res.lines, r.res.depth, r.kind);
            } catch (e) { return null; }
        };
        // the position before the move is usually known already; the one after it gets the short look (2 lines are enough for Tricky)
        await getEv(p0, 2, 90);
        if (token !== S.rateToken || S.closed) return;
        await getEv(p1, 2, 70);
        if (token !== S.rateToken || S.closed) return;
        classifyLatest();
        refreshBadge();
        updateDebug();
    }
    /** The icon of the move that was just played goes next to the piece (top right corner of the square it stands on). */
    function refreshBadge() {
        const rd = S.lastRd, n = S.game.moves.length;
        if (!rd) { if (overlay.badgeShown()) overlay.clear(); return; }
        if (!n || !settings.review || !settings.enabled || S.hidden) {                  // the icon is switched off: take the old one off the board
            if (overlay.badgeShown()) overlay.setBadges(rd.el, rd.flipped, []);
            return;
        }
        const p = S.plies[n - 1];
        const mv = p ? parseUci(p.move) : null;
        overlay.setBadges(rd.el, rd.flipped, p && mv ? [{sq: mv.to, cls: p.cls}] : []);
    }
    /** Remembers the position as part of the game that is being played (the Game Review button reviews it). */
    function recordPosition(rd, obs) {
        const g = S.game, cur = {fen: obs.fen, board: rd.board.slice(), turn: obs.turn};
        if (sameBoard(rd.board, START_BOARD)) {                                  // a new game
            S.game = {positions: [cur], moves: []};
            S.plies = [];
            S.evals.clear();
            S.reviewEvals.clear();
            S.review = null;
            S.reviewCancel = true;
            S.reviewRestart = false;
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
            S.evals.clear();
            S.reviewEvals.clear();
            S.review = null;
            S.reviewCancel = true;
            S.reviewRestart = false;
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
        S.trollT = 0;
        overlay.clear();
        blocker.clear();
        panel.setTrollBox(null);
        const w = resultWords(r);
        say('GAME OVER: ' + w.line + '.\n' + (S.game.moves.length >= 2 ? 'Tap "Game Review" to review it.' : ''));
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
     * Auto move: after a suggestion for MY turn it waits a moment (a human-like random time when Human-Like is on), checks that the board
     * is still the same, then plays the move and checks that the board really changed. One try for each position; never two moves at
     * the same time.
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
        const delayMs = Math.max(0, Number(settings.autoDelay) || 0);
        // The chosen delay is the exact time from when the new position appeared: no extra random wait and nothing added for
        // Human-Like or low clock. The search was fitted inside it (autoThinkBudget), so what is left is what we wait here.
        const elapsed = S.posAt ? Math.max(0, Date.now() - S.posAt) : 0;
        const wait = fast ? Math.min(delayMs, 80) : autoWaitMs(delayMs, elapsed);
        sayAuto(wait > 0 ? 'Auto move: playing in ' + (wait / 1000).toFixed(1) + ' s…' : 'Auto move: playing now…');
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
        panel.refresh();
        panel.setStatus(text, null, true);
    }

    // ---------------------------------------------------------------- my turn
    const makeCtx = (fen, board, turn, cancelled, onInfo, extraOpts) => {
        const opts = {think: settings.thinkLevel, elo: pickRating(), human: settings.human, aggressive: settings.aggressive, fastMate: settings.fastMate, avoidDraws: settings.avoidDraws, gambit: settings.gambit, gambitName: settings.gambitName, trollOn: settings.trollOn, trollPick: settings.trollPick, three: settings.three, timeLeft: clockMe(), autoGuard: 0, safeMode: settings.safeMode, smartClock: settings.smartClock, oppProfile: settings.oppProfile, oppStyle: S.oppStyle || ''};
        if (extraOpts) Object.assign(opts, extraOpts);
        return {fen, board: board.slice(), turn, seen, meter, cancelled, onInfo, opts};
    };
    const moveObj = (mv, kind, label, sub) => ({from: mv.from, to: mv.to, kind, label, sub});
    /** The squares that stay free while "Block other squares" is on: the squares of every shown move (best, mid and worst), plus the
     *  whole file of a promoting pawn. */
    function blockAllow(board, ucis) {
        const allow = [];
        for (const uci of ucis || []) {
            const mv = parseUci(uci);
            if (!mv) continue;
            allow.push(mv.from, mv.to);
            const pc = board[mv.from];
            if (uci.length > 4 || ((pc === 'P' || pc === 'p') && (rankOf(mv.to) === 7 || rankOf(mv.to) === 0))) for (let r = 0; r < 8; r++) allow.push(idx(fileOf(mv.to), r));
        }
        return allow;
    }
    function applyBlocker(cur, board, ucis) {
        if (settings.block > 0 && settings.enabled && !S.guessed && !S.hidden && !S.result && ucis && ucis.length) blocker.show(cur.el, cur.flipped, blockAllow(board, ucis), settings.block, board.join(''));
        else if (blocker.active()) blocker.clear();
    }

    /**
     * The middle and the worst move of the position: taken from the lines the main search has already returned (with Best / Mid /
     * Worst boxes ON that search asks for every legal move), so all three boxes are drawn together with the best move.
     */
    function rankMoves(lines, bestMove) {
        const valid = (lines || []).filter((l) => l && l.move && (l.cp !== null || l.mate !== null));
        if (valid.length < 2) return [];
        const topWin = winPct(lineScore(valid[0]));
        const sub = (l) => 'acc ' + Math.round(moveAccuracy(Math.max(0, topWin - winPct(lineScore(l)))));
        const worst = valid[valid.length - 1];
        const midIdx = Math.floor(valid.length / 2);
        let mid = valid[midIdx];
        if (mid.move === worst.move || mid.move === bestMove) mid = valid.find((l, i) => i > 0 && i < valid.length - 1 && l.move !== bestMove && l.move !== worst.move && i >= midIdx - 1) || null;
        const out = [];
        if (mid && mid.move !== bestMove) {
            const m = parseUci(mid.move);
            if (m) out.push({uci: mid.move, obj: moveObj(m, 'mid', winLabel(mid.cp, mid.mate), sub(mid))});
        }
        if (worst.move !== bestMove) {
            const m = parseUci(worst.move);
            if (m) out.push({uci: worst.move, obj: moveObj(m, 'worst', winLabel(worst.cp, worst.mate), sub(worst))});
        }
        return out;
    }

    /** The top box "T:N": a typed custom move number (T:1..T:10000) when one is chosen, else the move number where the Troll
     *  Gambit starts from the position on the page (live, worked out again on every move). */
    function updateTrollBox(rd, turn) {
        const pick = Math.max(0, Number(settings.trollPick) || 0);
        if (settings.trollOn && pick > 0) {
            S.trollT = pick;
            panel.setTrollBox('T:' + pick);
            return;
        }
        let t = 0;
        if (settings.trollOn && rd && turn) {
            try { t = gambits.trollStartMove(rd.board, turn, S.mine); } catch (e) { t = 0; }
        }
        S.trollT = t;
        panel.setTrollBox(settings.trollOn && t > 0 ? 'T:' + t : null);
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
        const elapsed = S.posAt ? Math.max(0, Date.now() - S.posAt) : 0;
        const autoGuard = settings.automove && obs.turn === S.mine && !obs.turnGuessed && settings.autoDelay > 0 ? autoThinkBudget(settings.autoDelay, elapsed) : 0;
        const ctx = makeCtx(obs.fen, rd.board, obs.turn, () => my !== S.job, (i) => {
            if (my !== S.job || !S.thinking) return;
            S.thinkMsg = 'Thinking… depth ' + i.depth + (i.nodes ? ' · ' + fmtNum(i.nodes) + ' nodes' : '') + (i.ms ? ' · ' + (i.ms / 1000).toFixed(1) + ' s' : '');
            panel.setStatus(S.thinkMsg);
        }, {autoGuard});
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
            if (res.lines) storeEval(key, res.lines, res.info && res.info.depth, res.info && res.info.kind);
            classifyLatest();
            const cur = S.lastRd;
            const bestObj = {obj: moveObj(mv, 'best', winLabel(res.cp, res.mate), res.accuracy !== null && res.accuracy !== undefined ? 'acc ' + Math.round(res.accuracy) : (res.kind === 'gambit' ? 'book' : 'acc ' + Math.round(moveAccuracy(0)))), sig, board: ctx.board};
            // Best / Mid / Worst from the same search: the three boxes (and the squares left free by "Block other squares") are
            // drawn together with the best move, never a moment later.
            const ranks = settings.three && !lowClock(30) ? rankMoves(res.lines, res.move) : [];
            const shown = [bestObj.obj].concat(ranks.map((r) => r.obj));
            const shownUcis = [res.move].concat(ranks.map((r) => r.uci));
            if (settings.danger) {
                const dg = dangerTags(ctx.board, obs.turn, {lines: res.lines, mate: res.mate});
                S.dangerLine = dg.danger ? dg.text : '';
                if (cur && cur.board.join('') === sig) overlay.setDanger(dg.danger ? 'Danger: ' + dg.tags.slice(0, 2).join('; ') : null);
            } else { S.dangerLine = ''; overlay.setDanger(null); }
            if (settings.evalBar && cur && cur.board.join('') === sig) overlay.setEvalBar(evalBarModel(res.cp, res.mate, obs.turn));
            if (cur && cur.board.join('') === sig) {
                overlay.show(cur.el, cur.flipped, shown);
                applyBlocker(cur, ctx.board, shownUcis);
                refreshBadge();
            }
            S.expectBoard = applyUci(ctx.board, res.move);
            S.expectAcc = res.accuracy;
            S.engineLine = engineText(res.info) + (hit ? ' (prepared while the opponent was thinking)' : '');
            const evalLine = evalText(res.cp, res.mate, obs.turn);
            const lineLine = settings.lineShown && res.pv && res.pv.length > 1 ? 'Line: ' + lineText(ctx.board, res.pv, 6) : '';
            say([res.note, evalLine, S.engineLine ? 'Engine: ' + S.engineLine : (res.engine ? 'Engine: ' + res.engine : ''), lineLine].filter(Boolean).join('\n') + (S.guessed ? '\n(Whose turn it is was guessed.)' : ''), describeMove(ctx.board, mv),
                !!(res.info && res.info.kind === 'cloud'));
            if (settings.openingReplies) {
                try { S.openLine = openingLineText(ctx.board, obs.turn, [], gambits.openingName(ctx.board, obs.turn)); } catch (e) { S.openLine = ''; }
            } else S.openLine = '';
            updateOppProfile();
            refreshInfo();
            if (settings.tablebase && pieceCount(ctx.board) <= TB_MAX_PIECES) {
                tablebaseLookup(ctx.fen).then((r) => {
                    if (my !== S.job || S.closed || !r.text) return;
                    S.tbLine = 'Tablebase: ' + r.text;
                    refreshInfo();
                    const c2 = S.lastRd;
                    if (c2 && c2.board.join('') === sig && S.lastText && S.lastText.indexOf('Tablebase:') < 0) {
                        S.lastText += '\n' + S.tbLine;
                        panel.setStatus(S.lastText, S.lastMove, false);
                    }
                }).catch(() => {});
            }
            maybeAutoMove(my, sig, ctx, res, mv, obs);
        }).catch((e) => {
            if (my !== S.job || S.closed || (e && e.cancelled)) return;
            say('No answer: ' + errText(e), null, true);
        });
    }

    /** Premove hint: search our best answer to the opponent's top 2 moves; if it is the same move, show the hint. */
    async function premoveHintFor(my, rd, obs, lines) {
        try {
            const next = other(obs.turn);
            const top2 = lines.filter((l) => l && l.move).slice(0, 2);
            if (top2.length < 2) return;
            const answers = [];
            const pf0 = tracker.predictFen(rd.board, top2[0].move, next);
            const bFirst = pf0.board;
            for (const l of top2) {
                const pf = tracker.predictFen(rd.board, l.move, next);
                try {
                    const rr = await runEngines(['sf', 'pat'], {fen: pf.fen, movetime: 220, multipv: 1, cancelled: () => my !== S.job}, []);
                    answers.push(rr.res.best);
                } catch (e) { answers.push(null); }
            }
            if (my !== S.job || S.closed) return;
            if (sameBestReply(answers)) {
                const ansText = shortMove(bFirst, answers[0]) || answers[0];
                S.premoveLine = premoveHintText(topReplies(rd.board, top2, 2), ansText);
            } else S.premoveLine = '';
            refreshInfo();
        } catch (e) { /* no hint */ }
    }

    // ---------------------------------------------------------------- the opponent's turn: rate my last move, predict the reply, prepare my answer
    async function watch(rd, obs) {
        const my = S.job;
        const key = keyOf(rd.board, obs.turn);
        if (!settings.enabled || S.guessed || lowClock(15) || (!settings.predict && !settings.review)) return;
        let ev = S.evals.get(key);
        let rLines = null;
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
            rLines = r.res.lines;
            ev = storeEval(key, r.res.lines, r.res.depth, r.kind);
            classifyLatest();
            refreshBadge();
        }
        if (!rLines && ev && ev.top) rLines = ev.top;
        if (settings.evalBar && ev) overlay.setEvalBar(evalBarModel(ev.cp, ev.mate, obs.turn));
        if (settings.openingReplies) {
            try { S.openLine = openingLineText(rd.board, obs.turn, rLines || [], gambits.openingName(rd.board, obs.turn)); } catch (e) { S.openLine = ''; }
        } else S.openLine = '';
        updateOppProfile();
        refreshInfo();
        if (settings.premoveHint && rLines && rLines.length >= 2 && ev && ev.best) premoveHintFor(my, rd, obs, rLines);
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
            if (res && res.lines && !pre.dead) storeEval(pkey, res.lines, res.info && res.info.depth, res.info && res.info.kind);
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

    async function onPosition(rd, fresh) {
        overlay.clear();
        S.job++;
        stopAll();                                                      // an old search (e.g. the Best/Mid/Worst pass) must not hold the engine while the move icon is rated
        const obs = tracker.observe(rd.board, rd.last, rd.bottom);
        S.mine = settings.side === 'auto' ? rd.bottom : settings.side;
        if (!obs) {
            S.turn = null;
            say('Waiting: the position on the page does not look like a real position (a piece may be in the air).', null, true);
            return;
        }
        const sigNow = rd.board.join('');
        if (blocker.active() && blocker.sig() !== sigNow) blocker.clear();            // another position: the move was played (or the game changed)
        const variant = detectVariant(rd);
        if (variant) {
            blocker.clear();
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
        panel.clearAsk();                                                // a "this looks like a variant" question from an earlier page goes away
        if (fresh && S.turn && S.turn !== obs.turn) {
            if (S.turn === other(S.mine) && obs.turn === S.mine) S.oppTimes.push(Math.max(0, Math.min(600, (Date.now() - (S.turnAt || Date.now())) / 1000)));
            S.turnAt = Date.now();
        } else if (!S.turnAt) S.turnAt = Date.now();
        S.turn = obs.turn;
        S.guessed = obs.turnGuessed;
        S.curFen = obs.fen;
        S.tbLine = ''; S.dangerLine = ''; S.premoveLine = ''; S.openLine = '';
        overlay.setDanger(null);
        updateTrollBox(rd, obs.turn);
        try {
            const opName = settings.opening ? gambits.openingName(rd.board, obs.turn) : '';
            panel.setOpeningLine(opName ? 'Opening: ' + opName : '');
            if (settings.openingReplies) S.openLine = openingLineText(rd.board, obs.turn, [], opName);
        } catch (e) { panel.setOpeningLine(''); }
        const key = rd.board.join('') + obs.turn;
        if (fresh) {
            if (sameBoard(rd.board, START_BOARD)) {                    // a new game
                meter.reset();
                seen.clear();
                S.expectBoard = null;
                S.result = null;
                S.pre = null;
                S.soundKey = '';
            }
            if (settings.sound && obs.turn === S.mine && !obs.turnGuessed && S.soundKey !== key) {
                S.soundKey = key;
                playTurnSound();
            }
            if (S.result && S.resultSig && S.resultSig !== rd.board.join('')) S.result = null;       // the game goes on (a take-back) or it is another game
            if (S.expectBoard && sameBoard(S.expectBoard, rd.board) && S.expectAcc !== null && S.expectAcc !== undefined) meter.add(S.expectAcc);
            S.expectBoard = null;
            if (S.lastPos !== key) seen.set(key, (seen.get(key) || 0) + 1);
            S.lastPos = key;
            recordPosition(rd, obs);
            classifyLatest();
            updateOppProfile();
            refreshInfo();
        }
        refreshBadge();
        if (!S.result && settings.enabled && !S.hidden && settings.review) {
            const nm = S.game.moves.length;
            if (nm && !S.plies[nm - 1]) {
                // the move icon comes first (about 0.2 s), before the main analysis / prediction claims the engine
                await fastRate();
                if (S.lastRd && S.lastRd.board.join('') !== rd.board.join('')) return;  // the page moved on while the icon was rated
            }
        }
        if (S.result) {
            blocker.clear();
            say('GAME OVER: ' + resultWords(S.result).line + '.' + (S.game.moves.length >= 2 ? '\nTap "Game Review" to review it.' : ''));
            return;
        }
        if (!settings.enabled) {
            blocker.clear();
            say('The helper is OFF.');
            return;
        }
        if (!settings.both && obs.turn !== S.mine) {
            blocker.clear();
            if (S.pre && S.pre.dead) S.pre = null;
            say(waitText(obs));
            watch(rd, obs);
            return;
        }
        analyze(rd, obs);
    }

    function tick() {
        if (S.closed) return;
        if (blocker.active() && blocker.held()) {                    // a piece is being carried: the page may redraw the board, and nothing is decided until it is let go
            setTimeout(tick, 80);
            return;
        }
        S.polls = (S.polls || 0) + 1;
        let delayMs = S.everFound ? (settings.automove ? (settings.autoDelay > 0 && settings.autoDelay <= 300 ? 30 : 60) : 120) : Math.min(8000, 1500 + S.polls * 400);   // faster when Auto move is ON (the delay counts from the new position)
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
                    if (settings.automove) {
                        const pol = automove.policy();
                        if (!pol.ok) stopAuto('Auto move turned itself OFF: ' + pol.why);
                    }
                    pageInfo(rd);
                    const sig = rd.board.join('') + (rd.flipped ? 'f' : 'n');
                    if (sig !== S.stableSig) {
                        S.stableSig = sig;
                        S.stableCount = 1;
                        S.posAt = Date.now();                                     // the Auto move delay counts from this moment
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

    // ---------------------------------------------------------------- Game Review (chess.com style: engine, max time and variations from the settings)
    /** What a finished or running Game Review depends on: changing any of these resets it and starts it again with the new one. */
    const reviewSigNow = () => [settings.reviewEngine, settings.reviewTime, settings.reviewVars, settings.aggressive].join('|');
    /** Called when the engine (or the review settings) changed while a review is open: cancel it, clear the old result, start again. */
    function restartReviewForSettings() {
        S.reviewCancel = true;
        S.review = null;
        S.reviewRestart = false;
        for (const k of ['sf', 'sfFull']) {                              // stop the search of the old engine at once
            try { const e = Engines[k] && Engines[k].engine; if (e && e.abort) e.abort(); } catch (err) { /* not running */ }
        }
        panel.hideReview();
        if (settings.reviewEngine === 'off') {
            panel.setStatus('Game Review was reset because the engine changed. The review engine is OFF — choose Stockfish 19 Lite or Stockfish 19 (full) to review again.', null, true);
            return;
        }
        if (!S.game || S.game.moves.length < 2) return;
        panel.setStatus('Engine changed: the Game Review starts again with ' + (REVIEW_ENGINE_NAMES[settings.reviewEngine] || 'Stockfish 19') + '…');
        if (S.reviewBusy) { S.reviewRestart = true; return; }
        startReview();
    }
    async function startReview() {
        if (S.reviewBusy) return;
        const g = S.game;
        if (g.moves.length < 2) {
            panel.setStatus('Game Review: play at least two moves first. The helper has recorded ' + g.moves.length + ' move' + (g.moves.length === 1 ? '' : 's') + ' of this game.', null, true);
            return;
        }
        if (settings.reviewEngine === 'off') {
            panel.setStatus('Game Review: the analysis engine is OFF. Tap "Review engine" and choose Stockfish 19 Lite or Stockfish 19 (full).', null, true);
            return;
        }
        S.reviewBusy = true;
        S.reviewCancel = false;
        S.reviewSig = reviewSigNow();
        const snapshot = {positions: g.positions.slice(), moves: g.moves.slice()};
        panel.reviewProgress(0, snapshot.moves.length + 1);
        try {
            const engKind = settings.reviewEngine === 'full' ? 'sfFull' : 'sf';
            const eng = await Engines.get(engKind);
            if (S.reviewCancel || S.closed) throw new Error('cancelled');
            // chess.com's analysis settings: Max time (3/5/10/20/30 s) or Unlimited, and Number of variations (1-5).
            // Max time is the TOTAL budget for the whole review: every position gets a share of what is left of it.
            // Unlimited has no time limit: every move is searched to a fixed deep depth (20 Lite / 22 full), like chess.com's
            // unlimited analysis, and the answers are kept for this engine so a second review with it is instant.
            const secs = REVIEW_TIMES.indexOf(Number(settings.reviewTime)) >= 0 ? Number(settings.reviewTime) : 5;
            const totalMs = secs === 0 ? 0 : secs * 1000;
            const depth = secs === 0 ? (engKind === 'full' ? 22 : 20) : 0;
            const analyzeFn = async (fen, mpv, ms, pos, dep) => {
                const r = await eng.analyze({fen, movetime: ms, depth: dep || depth || 0, multipv: mpv, cancelled: () => S.reviewCancel || S.closed});
                if (r.none) return {over: kingAttacked(pos.board, pos.turn) ? 'mate' : 'stalemate'};
                return r;
            };
            const result = await reviewGame(snapshot, analyzeFn, {
                movetime: 300, totalMs, depth, variations: Number(settings.reviewVars) || 3, cancel: () => S.reviewCancel || S.closed,
                cached: (pos) => {
                    const k = keyOf(pos.board, pos.turn);
                    const need = depth || 12;                                          // Unlimited needs the deep depth, a timed review a usable one
                    const e = S.reviewEvals.get(engKind + '|' + k);                   // the same engine's earlier review of this position
                    if (e && !e.over && e.depth >= need && e.pv && e.pv.length) return e;
                    const live = S.evals.get(k);                                       // a live search of the SAME engine only (never another engine's)
                    return live && !live.over && live.depth >= need && live.pv && live.pv.length && live.src === engKind ? live : null;
                },
                isBook: (pos, ply) => ply < 24 && gambits.isBook(pos.board, pos.turn),
                onProgress: (d, t) => panel.reviewProgress(d, t)
            });
            result.names = {me: S.mine};
            result.engineLabel = REVIEW_ENGINE_NAMES[settings.reviewEngine] || 'Stockfish 19';
            for (let i = 0; i < snapshot.positions.length; i++) {
                const p = snapshot.positions[i];
                const ev = result.evs[i];
                if (ev && !ev.over) {
                    const k = keyOf(p.board, p.turn);
                    const stored = Object.assign({}, ev, {depth: ev.depth || depth || 14, src: engKind});
                    S.reviewEvals.set(engKind + '|' + k, stored);
                    S.evals.set(k, stored);
                }
            }
            S.review = result;
            panel.showReview(result, S.mine, scoreOfGame());
        } catch (e) {
            if (!(e && e.message === 'cancelled')) panel.setStatus('Game Review failed: ' + errText(e), null, true);
            panel.hideReview();
        } finally {
            S.reviewBusy = false;
            if (S.reviewRestart) {
                S.reviewRestart = false;
                if (settings.reviewEngine !== 'off' && !S.closed) startReview();
            }
        }
    }
    panel.onReview = startReview;
    /** One-click self-test: reader, engines and isolated adapters, PASS/FAIL. */
    async function runSelfTest() {
        const rows = [];
        let rd = null;
        try { rd = readBoard(); } catch (e) { rd = null; }
        rows.push({name: 'reader', pass: !!(rd && rd.board && rd.board.length === 64 && boardIsSane(rd.board)),
            detail: rd ? (rd.adapter || rd.kind) + ' board, ' + sideName(rd.bottom) + ' at the bottom' : 'no board read'});
        let engOk = false, engDetail = '';
        try {
            const eng = await Engines.get(settings.aggressive ? 'pat' : 'sf');
            const res = await eng.analyze({fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', movetime: 120, multipv: 1, cancelled: () => S.closed});
            engOk = !!(res && res.best && /^[a-h][1-8][a-h][1-8]/.test(res.best));
            engDetail = (eng.label || 'engine') + ' answered ' + (res && res.best);
        } catch (e) { engDetail = errText(e); }
        rows.push({name: 'engines', pass: engOk, detail: engDetail});
        const adOk = SITE_ADAPTERS.length >= 3 && SITE_ADAPTERS.every((a) => a && typeof a.read === 'function' && typeof a.match === 'function');
        let iso = null;
        try { iso = runAdapters([{id: 'broken', match: () => true, read() { throw new Error('test'); }}, {id: 'ok', match: () => true, read() { return {board: START_BOARD.slice()}; }}], 'selftest').rd; } catch (e) { iso = null; }
        rows.push({name: 'adapters', pass: adOk && !!(iso && iso.adapter === 'ok'), detail: SITE_ADAPTERS.map((a) => a.id).join(', ')});
        rows.push({name: 'settings', pass: parseTrollPick('T:42') === 42 && tablebaseText({category: 'draw'}) === 'TB draw', detail: 'helpers and settings'});
        S.selfTest = selfTestReport(rows);
        S.selfTestLine = S.selfTest.text;
        refreshInfo();
        panel.setStatus(S.selfTest.text, null, !S.selfTest.ok);
        updateDebug();
        try { if (window.__chessHelperDebug && typeof window.__chessHelperDebug === 'object') window.__chessHelperDebug.selfTest = S.selfTest; } catch (e) { /* debug only */ }
        return S.selfTest;
    }
    panel.onSelfTest = () => { runSelfTest().then(() => updateDebug(), (e) => panel.setStatus('Self-test failed: ' + errText(e), null, true)); };
    panel.autoPolicy = () => automove.policy();
    panel.attest = (yes) => automove.attest(yes);

    panel.onChange = () => {                                         // a setting changed: look at the position again with the new setting
        // Engine / review settings changed while a review is shown or running: reset it and start again with the new engine.
        const rsig = reviewSigNow();
        if (S.reviewSig && rsig !== S.reviewSig) {
            S.reviewSig = rsig;
            if (panel.reviewOpen()) restartReviewForSettings();
        } else {
            S.reviewSig = rsig;
        }
        S.actedSig = '';
        S.forceAgain = true;
        if (S.pre) S.pre.dead = true;
        S.pre = null;
        blocker.clear();
        if (!settings.trollOn) { S.trollT = 0; panel.setTrollBox(null); }
        siteArrows.set(settings.hideArrows && S.everFound);
        if (!settings.enabled) overlay.clear();
        else refreshBadge();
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
        refreshBadge();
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

