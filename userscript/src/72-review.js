
    // ====================================================================== game review ("Analysis game"): every move rated like chess.com does
    const REVIEW_CLASSES = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];
    const REVIEW_LABELS = {brilliant: 'Brilliant', great: 'Great move', best: 'Best', excellent: 'Excellent', good: 'Good', book: 'Book', inaccuracy: 'Inaccuracy', mistake: 'Mistake', miss: 'Miss', blunder: 'Blunder'};
    /** The colours of the review icons (the same ones chess.com uses) and of the three move colours on the board. */
    const REVIEW_COLORS = {brilliant: '#1baca6', great: '#5c8bb0', best: '#81b64c', excellent: '#96bc4b', good: '#96af8b', book: '#a88865', inaccuracy: '#f7c631', mistake: '#ffa459', miss: '#ff7769', blunder: '#fa412d'};
    const MOVE_COLORS = {best: '#22a7ff', mid: '#f5c518', worst: '#ff4d5e'};
    const REVIEW_MARKS = {brilliant: '!!', great: '!', best: '★', excellent: '👍', good: '✓', book: '📖', inaccuracy: '?!', mistake: '?', miss: '✕', blunder: '??'};

    /**
     * Rates one move.
     * @param i {winBefore, winAfter (both for the side that moved), playedIsBest, secondWin (win chance of the 2nd best move or null), sacrifice (bool)}
     */
    function classifyMove(i) {
        const loss = Math.max(0, i.winBefore - i.winAfter);
        if (i.playedIsBest || loss <= 0.5) {
            if (i.sacrifice && i.winAfter >= 45 && i.winBefore < 92) return 'brilliant';
            if (i.secondWin !== null && i.secondWin !== undefined && i.winBefore - i.secondWin >= 15 && i.winBefore < 97) return 'great';
            return 'best';
        }
        if (loss <= 2.5) return 'excellent';
        if (loss <= 5) return 'good';
        if (loss <= 10) return 'inaccuracy';
        if (loss > 20) return 'blunder';
        return i.winBefore >= 65 ? 'miss' : 'mistake';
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
     * @param opts       {movetime, onProgress(done, total), cancel(), cached(pos) -> an earlier evaluation or null, isBook(pos, ply)}
     */
    async function reviewGame(game, analyzeFn, opts) {
        const o = opts || {};
        const n = game.moves.length;
        const ev = [];                                                      // evaluation of every position (index 0..n)
        for (let i = 0; i <= n; i++) {
            if (o.cancel && o.cancel()) throw new Error('cancelled');
            const pos = game.positions[i];
            const hit = o.cached ? o.cached(pos) : null;                     // a position that was searched deeply while playing is not searched again
            if (hit) {
                ev.push({over: null, win: hit.win, cp: hit.cp, mate: hit.mate, best: hit.best, second: hit.second, pv: hit.pv || []});
                if (o.onProgress) o.onProgress(i + 1, n + 1);
                continue;
            }
            const r = await analyzeFn(pos.fen, 2, o.movetime || 300, pos);
            if (r && r.over) {
                ev.push({over: r.over, win: r.over === 'mate' ? 0 : 50, best: null, second: null, pv: []});
            } else {
                const lines = (r && r.lines) || [];
                const l0 = lines[0], l1 = lines[1];
                ev.push({
                    over: null, win: l0 ? winPct(lineScore(l0)) : 50, cp: l0 ? l0.cp : null, mate: l0 ? l0.mate : null,
                    best: l0 ? l0.move : null, second: l1 ? winPct(lineScore(l1)) : null, pv: l0 && l0.pv ? l0.pv.slice(0, 6) : []
                });
            }
            if (o.onProgress) o.onProgress(i + 1, n + 1);
        }
        const plies = [];
        const sums = {w: 0, b: 0}, cnt = {w: 0, b: 0};
        const counts = {w: {}, b: {}};
        for (const c of REVIEW_CLASSES) counts.w[c] = counts.b[c] = 0;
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
            let cls = classifyMove({winBefore, winAfter, playedIsBest: before.best === played, secondWin: before.second, sacrifice});
            if (o.isBook && o.isBook(game.positions[i + 1], i + 1) && loss <= 8) cls = 'book';
            const acc = cls === 'book' ? Math.max(moveAccuracy(loss), 95) : moveAccuracy(loss);
            sums[mover] += acc;
            cnt[mover]++;
            counts[mover][cls]++;
            plies.push({n: i + 1, mover, move: played, fen: game.positions[i].fen, board: game.positions[i].board, best: before.best, pv: before.pv,
                winBefore, winAfter, loss, cls, accuracy: acc, cp: before.cp, mate: before.mate});
        }
        const accuracy = {w: cnt.w ? sums.w / cnt.w : null, b: cnt.b ? sums.b / cnt.b : null};
        const rating = {w: accuracy.w === null ? null : ratingFromAccuracy(accuracy.w), b: accuracy.b === null ? null : ratingFromAccuracy(accuracy.b)};
        return {plies, accuracy, counts, rating, final: game.positions[n], finalOver: ev[n].over, evs: ev, positions: game.positions};
    }
