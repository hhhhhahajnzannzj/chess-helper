    // ====================================================================== Analysis game: every move of the game rated, like the review of chess.com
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
    const REVIEW_BAD = {inaccuracy: 1, mistake: 1, miss: 1, blunder: 1};
    const REVIEW_KEY = {brilliant: 1, great: 1, tricky: 1, inaccuracy: 1, mistake: 1, miss: 1, blunder: 1};

    /**
     * Reviews a whole game.
     * @param game       {positions: [{fen, board, turn}], moves: [uci]} (moves[i] leads from positions[i] to positions[i + 1])
     * @param analyzeFn  async (fen, multipv, movetime, pos) -> {lines:[{cp, mate, move, pv}]} (scores for the side to move) or {over: 'mate'|'stalemate'}
     * @param opts       {movetime, nullMs, onProgress(done, total), cancel(), cached(pos) -> an earlier evaluation or null, isBook(pos, ply)}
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
                ev.push({over: null, win: hit.win, cp: hit.cp, mate: hit.mate, best: hit.best, second: hit.second === undefined ? null : hit.second, pv: hit.pv || []});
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
            if (o.cancel && o.cancel()) throw new Error('cancelled');
            const mover = game.positions[i].turn, opp = other(mover);
            const before = ev[i], after = ev[i + 1];
            const winBefore = before.win;
            const winAfter = after.over === 'mate' ? 100 : (after.over === 'stalemate' ? 50 : 100 - after.win);       // the next position is scored for the other side
            const played = game.moves[i];
            const b0 = game.positions[i].board;
            let sacrifice = false, giveAway = false;
            if (i + 2 <= n) {                                                // material of the mover compared with the other side, before and after the reply
                const b2 = game.positions[i + 2].board;
                const d0 = materialOf(b0, mover) - materialOf(b0, opp), d2 = materialOf(b2, mover) - materialOf(b2, opp);
                sacrifice = d0 - d2 >= 2 && winAfter >= winBefore - 3;
                giveAway = d0 - d2 >= 2;
            }
            const loss = Math.max(0, winBefore - winAfter);
            let cls = classifyMove({winBefore, winAfter, playedIsBest: before.best === played, secondWin: before.second, sacrifice});
            if (o.isBook && o.isBook(game.positions[i + 1], i + 1) && loss <= 8) cls = 'book';
            let threat = null, hardSpot = null, tricky = false;
            if ((cls === 'good' || cls === 'inaccuracy') && !after.over) {
                const retreat = isRetreat(b0, played, mover);
                const recapture = i > 0 && isRecapture(game.positions[i - 1].board, game.moves[i - 1], b0, played);
                hardSpot = after.second !== null && after.second !== undefined ? after.win - after.second : null;
                if (!retreat && !recapture && hardSpot !== null && hardSpot >= 10) {
                    if (!giveAway && o.nullMs && !givesCheck(b0, played)) {                  // would the mover threaten something if the opponent passed?
                        const nf = nullThreatFen(game.positions[i + 1].fen, mover);
                        if (nf) {
                            const r = await analyzeFn(nf, 1, o.nullMs, game.positions[i + 1]);
                            const l0 = r && r.lines && r.lines[0];
                            if (l0) threat = winPct(lineScore(l0)) - winAfter;
                        }
                    }
                    tricky = isTricky({cls, retreat, recapture, sacrifice: giveAway, threat, hardSpot});
                }
                if (tricky) cls = 'tricky';
            }
            const acc = cls === 'book' ? Math.max(moveAccuracy(loss), 95) : moveAccuracy(loss);
            sums[mover] += acc;
            cnt[mover]++;
            counts[mover][cls]++;
            plies.push({n: i + 1, mover, move: played, fen: game.positions[i].fen, board: b0, best: before.best, pv: before.pv,
                winBefore, winAfter, loss, cls, accuracy: acc, cp: before.cp, mate: before.mate, threat, hardSpot});
        }
        const accuracy = {w: cnt.w ? sums.w / cnt.w : null, b: cnt.b ? sums.b / cnt.b : null};
        const rating = {w: accuracy.w === null ? null : ratingFromAccuracy(accuracy.w), b: accuracy.b === null ? null : ratingFromAccuracy(accuracy.b)};
        return {plies, accuracy, counts, rating, final: game.positions[n], finalOver: ev[n].over, evs: ev, positions: game.positions};
    }
    /** The moves that the review steps through: the bad ones and the special ones (Brilliant, Great, Tricky). */
    function keyMoments(res) {
        return res.plies.filter((p) => REVIEW_KEY[p.cls]);
    }
    /** The readable report ("Copy report"). */
    function reviewReport(res, scoreText) {
        const lines = ['Game review (Stockfish 19, the script\'s own review: chess.com and Lichess may rate a move differently)'];
        if (scoreText) lines.push('Result: ' + scoreText);
        const acc = (v) => (v === null ? '-' : v.toFixed(1));
        lines.push('Accuracy: White ' + acc(res.accuracy.w) + ' · Black ' + acc(res.accuracy.b));
        lines.push('Game rating (an estimate): White ~' + (res.rating.w || '?') + ' · Black ~' + (res.rating.b || '?'));
        for (const side of ['w', 'b']) lines.push((side === 'w' ? 'White: ' : 'Black: ') + REVIEW_CLASSES.map((c) => REVIEW_LABELS[c] + ' ' + res.counts[side][c]).join(' · '));
        const km = keyMoments(res);
        lines.push(km.length ? 'Key moments:' : 'No key moments: every move was close to the best.');
        for (const p of km) {
            const mark = REVIEW_MARKS[p.cls];
            let t = '  ' + Math.ceil(p.n / 2) + (p.mover === 'w' ? '.' : '...') + ' ' + shortMove(p.board, p.move) + mark + '  ' + REVIEW_LABELS[p.cls];
            if (REVIEW_BAD[p.cls]) t += ', gives away ' + p.loss.toFixed(0) + ' % win chance';
            if (REVIEW_BAD[p.cls] && p.best && p.best !== p.move) t += '; better: ' + shortMove(p.board, p.best);
            lines.push(t);
        }
        return lines.join('\n');
    }
    /** A short written form of a move (Nf3, exd5, O-O): without the check signs and without the "which piece" part, enough to read a list. */
    function shortMove(board, uci) {
        const mv = parseUci(uci);
        if (!mv) return uci;
        const pc = (board[mv.from] || 'p').toLowerCase();
        if (pc === 'k' && Math.abs(fileOf(mv.to) - fileOf(mv.from)) === 2) return fileOf(mv.to) > fileOf(mv.from) ? 'O-O' : 'O-O-O';
        const take = board[mv.to] !== '.' || (pc === 'p' && fileOf(mv.from) !== fileOf(mv.to));
        const target = sqName(mv.to) + (mv.promo ? '=' + mv.promo.toUpperCase() : '');
        if (pc === 'p') return (take ? sqName(mv.from)[0] + 'x' : '') + target;
        return pc.toUpperCase() + (take ? 'x' : '') + target;
    }
