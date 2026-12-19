    // ====================================================================== game review ("Game Review"): every move rated like chess.com's Game Review
    // The 11 classes of chess.com's new Game Review (the new one is Tricky: a move that is not the engine's first choice but a trap).
    const REVIEW_CLASSES = ['brilliant', 'great', 'tricky', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];
    const REVIEW_LABELS = {brilliant: 'Brilliant', great: 'Great', tricky: 'Tricky', best: 'Best', excellent: 'Excellent', good: 'Good', book: 'Book', inaccuracy: 'Inaccuracy', mistake: 'Mistake', miss: 'Miss', blunder: 'Blunder'};
    /** The colours of the review icons (the same ones chess.com uses) and of the three move colours on the board. */
    const REVIEW_COLORS = {brilliant: '#26c2a3', great: '#749bbf', tricky: '#8d6ee8', best: '#81b64c', excellent: '#81b64c', good: '#95b776', book: '#d5a47d', inaccuracy: '#f7c631', mistake: '#ffa459', miss: '#ff7769', blunder: '#fa412d'};
    const MOVE_COLORS = {best: '#22a7ff', mid: '#f5c518', worst: '#ff4d5e'};
    const REVIEW_MARKS = {brilliant: '!!', great: '!', tricky: '!?', best: '★', excellent: '👍', good: '✓', book: '📖', inaccuracy: '?!', mistake: '?', miss: '✕', blunder: '??'};

    /**
     * Rates one move with the public Expected-Points rules (ΔE = win% lost, 0..100 for the side that moved).
     * Best ΔE≈0; Excellent <=2; Good <=5; Inaccuracy <=10; Mistake <=20; Blunder >20.
     * Brilliant = sound sacrifice, best/near-best, not losing, not already completely winning.
     * Great = only move (2nd best >= 10 win% worse). Miss = missed mate or failed to punish the opponent's Mistake/Blunder.
     * Tricky is our extra 11th label (a small-loss trap that leaves the opponent only one good reply).
     * @param i {winBefore, winAfter, playedIsBest, secondWin, sacrifice, afterSpread, missedMate, missedPunish}
     */
    function classifyMove(i) {
        const loss = Math.max(0, i.winBefore - i.winAfter);
        if (i.playedIsBest || loss <= 2) {
            if (i.sacrifice && i.winAfter >= 50 && i.winBefore < 90) return 'brilliant';
            if (i.secondWin !== null && i.secondWin !== undefined && i.winBefore - i.secondWin >= 10 && i.winBefore < 97) return 'great';
            if (i.playedIsBest || loss <= 0.5) return 'best';
            if (i.missedMate && i.winAfter >= 50) return 'miss';
            if (i.afterSpread !== null && i.afterSpread !== undefined && i.afterSpread >= 12 && loss <= 6 && i.winAfter >= 35) return 'tricky';
            return 'excellent';
        }
        if (i.missedMate && loss <= 10 && i.winAfter >= 50) return 'miss';
        if (i.afterSpread !== null && i.afterSpread !== undefined && i.afterSpread >= 12 && loss <= 6 && i.winAfter >= 35) return 'tricky';
        if (i.missedPunish && loss > 5 && loss <= 20 && i.winAfter >= 45) return 'miss';
        if (loss <= 5) return 'good';
        if (loss <= 10) return 'inaccuracy';
        if (loss <= 20) return 'mistake';
        return 'blunder';
    }

    /** A rough "game rating" from the accuracy (only an estimate: the real sites use their own tables). */
    function ratingFromAccuracy(acc) {
        const t = [[100, 3000], [95, 2600], [90, 2300], [85, 2000], [80, 1700], [75, 1450], [70, 1200], [60, 800], [50, 500], [0, 100]];
        for (let i = 1; i < t.length; i++) {
            if (acc >= t[i][0]) {
                const f = (acc - t[i][0]) / (t[i - 1][0] - t[i][0]);
                return Math.round((t[i][1] + f * (t[i - 1][1] - t[i][1])) / 50) * 50;
            }
        }
        return 100;
    }

    /**
     * Reviews a whole game.
     * @param game       {positions: [{fen, board, turn}], moves: [uci]} (moves[i] leads from positions[i] to positions[i + 1])
     * @param analyzeFn  async (fen, multipv, movetime) -> {lines:[{cp, mate, move, pv}]} (scores for the side to move) or {over: 'mate'|'stalemate'}
     * @param opts       {movetime, totalMs (whole-game time budget; when set, every position gets a share of what is left, so the
     *                    review ends within it), depth, variations (number of lines, 1..5, like chess.com's "Number of variations"),
     *                    onProgress(done, total), cancel(), cached(pos) -> an earlier evaluation or null, isBook(pos, ply)}
     */
    async function reviewGame(game, analyzeFn, opts) {
        const o = opts || {};
        const n = game.moves.length;
        const variations = Math.max(1, Math.min(5, o.variations || 2));
        const spreadOf = (lines) => (lines && lines.length >= 2 ? Math.max(0, winPct(lineScore(lines[0])) - winPct(lineScore(lines[1]))) : null);
        const totalMs = o.totalMs && o.totalMs > 0 ? o.totalMs : 0;
        const t0 = Date.now();
        const cachedOf = (pos) => (o.cached ? o.cached(pos) : null);
        let todo = 0;                                                       // positions that still need a search (for sharing the budget)
        if (totalMs) for (let i = 0; i <= n; i++) if (!cachedOf(game.positions[i])) todo++;
        const ev = [];                                                      // evaluation of every position (index 0..n)
        for (let i = 0; i <= n; i++) {
            if (o.cancel && o.cancel()) throw new Error('cancelled');
            const pos = game.positions[i];
            const hit = cachedOf(pos);                                      // a position that was searched deeply while playing is not searched again
            if (hit) {
                ev.push({over: null, win: hit.win, cp: hit.cp, mate: hit.mate, best: hit.best, second: hit.second, pv: hit.pv || [], lines: hit.lines || (hit.best ? [{move: hit.best, cp: hit.cp, mate: hit.mate, pv: hit.pv || []}] : []), spread: hit.spread === undefined ? null : hit.spread, depth: hit.depth || 0});
                if (o.onProgress) o.onProgress(i + 1, n + 1);
                continue;
            }
            let ms = o.movetime || 300;
            if (totalMs) {
                const left = totalMs - (Date.now() - t0);
                ms = Math.max(10, Math.floor(left / Math.max(1, todo)));
                todo--;
            }
            const r = await analyzeFn(pos.fen, Math.max(variations, 2), ms, pos, o.depth || 0);
            if (r && r.over) {
                ev.push({over: r.over, win: r.over === 'mate' ? 0 : 50, best: null, second: null, pv: [], lines: [], spread: null, depth: 0});
            } else {
                const lines = (r && r.lines) || [];
                const l0 = lines[0], l1 = lines[1];
                ev.push({
                    over: null, win: l0 ? winPct(lineScore(l0)) : 50, cp: l0 ? l0.cp : null, mate: l0 ? l0.mate : null,
                    best: l0 ? l0.move : null, second: l1 ? winPct(lineScore(l1)) : null, pv: l0 && l0.pv ? l0.pv.slice(0, 6) : [],
                    lines: lines.slice(0, variations).map((l) => ({move: l.move, cp: l.cp, mate: l.mate, pv: (l.pv || []).slice(0, 6)})),
                    spread: spreadOf(lines), depth: (r && r.depth) || o.depth || 0
                });
            }
            if (o.onProgress) o.onProgress(i + 1, n + 1);
        }
        const plies = [];
        const counts = {w: {}, b: {}};
        for (const c of REVIEW_CLASSES) counts.w[c] = counts.b[c] = 0;
        const whiteWinOf = (e, idx) => {
            const t = game.positions[idx].turn;
            if (!e) return 50;
            if (e.over) return e.over === 'mate' ? (t === 'b' ? 100 : 0) : 50;
            return t === 'w' ? e.win : 100 - e.win;
        };
        const whiteWins = ev.map((e, idx) => whiteWinOf(e, idx));
        for (let i = 0; i < n; i++) {
            const mover = game.positions[i].turn;
            const before = ev[i], after = ev[i + 1];
            const winBefore = before.win;
            const winAfter = after.over === 'mate' ? 100 : (after.over === 'stalemate' ? 50 : 100 - after.win);       // the next position is scored for the other side
            const played = game.moves[i];
            let sacrifice = false;
            if (i + 2 <= n) {                                                // material of the mover compared with the other side, before and after the reply
                const b0 = game.positions[i].board, b2 = game.positions[i + 2].board, opp = mover === 'w' ? 'b' : 'w';
                const d0 = materialOf(b0, mover) - materialOf(b0, opp), d2 = materialOf(b2, mover) - materialOf(b2, opp);
                sacrifice = d0 - d2 >= 2 && winAfter >= winBefore - 3;
            }
            const loss = Math.max(0, winBefore - winAfter);
            const hadMate = before.mate !== null && before.mate !== undefined && before.mate > 0 ? before.mate : null;
            const oppMate = after.mate !== null && after.mate !== undefined && after.mate > 0 ? after.mate : null;
            const mateForMoverAfter = after.over === 'mate' || (after.mate !== null && after.mate !== undefined && after.mate < 0);
            const missedMate = hadMate !== null && !mateForMoverAfter;
            const prevOppCls = i > 0 ? plies[i - 1].cls : null;
            const missedPunish = prevOppCls === 'mistake' || prevOppCls === 'blunder' || prevOppCls === 'miss';
            let cls = classifyMove({winBefore, winAfter, playedIsBest: before.best === played, secondWin: before.second, sacrifice, afterSpread: after.spread, missedMate, missedPunish});
            if (o.isBook && o.isBook(game.positions[i + 1], i + 1) && loss <= 8) cls = 'book';
            const acc = cls === 'book' ? null : moveAccuracy(loss);        // Book moves are excluded from accuracy (both per-move and per-game)
            counts[mover][cls]++;
            plies.push({n: i + 1, index: i, mover, move: played, fen: game.positions[i].fen, board: game.positions[i].board, best: before.best, pv: before.pv, lines: before.lines || [],
                winBefore, winAfter, loss, cls, accuracy: acc, cp: before.cp, mate: before.mate, hadMate, oppMate, sacrifice});
        }
        const accuracy = {
            w: computeGameAccuracy(plies.filter((p) => p.mover === 'w'), whiteWins),
            b: computeGameAccuracy(plies.filter((p) => p.mover === 'b'), whiteWins)
        };
        const rating = {w: accuracy.w === null ? null : ratingFromAccuracy(accuracy.w), b: accuracy.b === null ? null : ratingFromAccuracy(accuracy.b)};

        return {plies, accuracy, counts, rating, final: game.positions[n], finalOver: ev[n].over, evs: ev, positions: game.positions};
    }
