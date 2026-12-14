
    // ====================================================================== choosing the move
    const rnd = () => Math.random();
    const givesCheck = (board, uci) => {
        const mv = parseUci(uci);
        if (!mv) return false;
        const pc = board[mv.from];
        return pc !== '.' && kingAttacked(applyUci(board, uci), other(colorOf(pc)));
    };
    const toCand = (l) => ({move: l.move, cp: l.cp, mate: l.mate});
    const evalOf = (l) => (l ? {cp: l.cp, mate: l.mate} : {cp: null, mate: null});

    /**
     * Asks the engines in the order of the preference; the first one that answers wins. When the wanted engine cannot start, the
     * next one answers and the panel says so.
     */
    async function runEngines(order, req, trail) {
        const errors = [];
        for (const kind of order) {
            try {
                let eng;
                if (kind === 'cloud') eng = Engines.cloud;
                else eng = await Engines.get(kind);
                const r = Object.assign({}, req);
                if (eng.mainThread) r.movetime = Math.min(r.movetime, 900);          // in the page the page itself waits for the engine
                let res;
                try {
                    res = await eng.analyze(r);
                } finally {
                    if (eng.crashed && Engines[kind] && Engines[kind].engine === eng) Engines.retry(kind);       // a crashed engine is replaced by a fresh one next time
                }
                if (!res || !res.best) throw new Error('no move came back');
                if (errors.length) trail.push(errors.join(' | '));
                return {res, engine: eng.label, kind};
            } catch (e) {
                errors.push((kind === 'sf' ? SF_NAME : kind === 'pat' ? PAT_NAME : 'Lichess cloud') + ': ' + errText(e));
            }
        }
        throw new Error(errors.join(' | '));
    }

    /**
     * @param ctx {fen, board, turn, seen: Map(positionKey -> times), meter: Meter, opts: {...settings}}
     * @returns {move, kind, note, cp, mate, engine, accuracy}
     */
    async function decide(ctx) {
        const o = ctx.opts, board = ctx.board;
        const T = THINK_MS[Math.max(0, Math.min(2, o.think))];
        const elo = o.elo;
        const trail = [];
        const done = (move, kind, note, line, extra) => Object.assign({move, kind, note, cp: line ? line.cp : null, mate: line ? line.mate : null, accuracy: null, trail}, extra || {});

        // ---- Aggressive (Patricia 5.1): her attacking move, when Stockfish agrees it is safe; otherwise a healthy check; otherwise the best move
        const weakened = o.human || elo > 0;
        if (o.aggressive && !weakened) {
            let pat = null, sf = null;
            try {
                pat = await runEngines(['pat'], {fen: ctx.fen, movetime: Math.round(T * 0.6), multipv: 3}, trail);
            } catch (e) {
                trail.push('Aggressive mode: ' + errText(e));
            }
            if (pat) {
                const pm = pat.res.lines.map(toCand).filter((c) => c.mate > 0).sort((a, b) => a.mate - b.mate)[0];
                if (pm) return done(pm.move, 'mate', 'Aggressive: forced mate in ' + pm.mate + (pm.mate === 1 ? ' move!' : ' moves!'), pat.res.lines[0], {engine: pat.engine});
            }
            try {
                sf = await runEngines(pat ? ['sf'] : ['sf', 'cloud'], {fen: ctx.fen, movetime: T, multipv: 8}, trail);
            } catch (e) {
                if (!pat) throw e;
                trail.push('Stockfish 19 could not check it: ' + errText(e));
            }
            if (sf) {
                const lines = sf.res.lines, top = lineScore(lines[0]);
                const mate = lines.map(toCand).filter((c) => c.mate > 0).sort((a, b) => a.mate - b.mate)[0];
                if (mate) return done(mate.move, 'mate', 'Forced mate in ' + mate.mate + (mate.mate === 1 ? ' move!' : ' moves!'), lines[0], {engine: sf.engine});
                const tol = top >= 300 ? 60 : 100;
                if (pat) {
                    const hit = lines.findIndex((l) => l.move === pat.res.best && lineScore(l) >= top - tol);
                    if (hit >= 0) {
                        const same = hit === 0;
                        return done(lines[hit].move, 'attack', 'Aggressive: Patricia 5.1 attacks here' + (same ? ", and Stockfish 19 agrees it is the best move" : ', and Stockfish 19 rates it safe'),
                            lines[hit], {engine: PAT_NAME + ' + ' + SF_NAME});
                    }
                }
                const ck = lines.find((l) => lineScore(l) >= top - tol && givesCheck(board, l.move));
                if (ck) return done(ck.move, 'attack', 'Aggressive: a check that keeps the position healthy', ck, {engine: sf.engine});
                return done(lines[0].move, 'best', 'Aggressive: nothing safe to attack with, so the best move', lines[0], {engine: sf.engine});
            }
            const lines = pat.res.lines;                                                   // Stockfish is not available: Patricia alone
            const ck = lines.find((l) => givesCheck(board, l.move));
            const pick = ck || lines[0];
            return done(pick.move, ck ? 'attack' : 'best', 'Aggressive: Patricia 5.1 alone (Stockfish 19 could not start)', pick, {engine: PAT_NAME});
        }

        // ---- the normal, the elo and the Human-Like paths all start from the same list of candidate moves
        const weak = elo > 0 && elo < 1000;
        // Human-Like needs room to play less accurately: when the game so far is above the 70-85 % band it looks at many more moves
        const above = o.human && ctx.meter.n >= 3 && ctx.meter.mean() > ACC.HIGH - 4;
        const multipv = weakened ? (above ? 32 : (weak ? 24 : 16)) : (o.avoidDraws ? 4 : 3);
        let patMove = null;
        if (o.aggressive) {                                                              // Aggressive + Human-Like / elo: Patricia's attacking idea gets a bigger chance
            try {
                const pr = await runEngines(['pat'], {fen: ctx.fen, movetime: Math.round(T * 0.5), multipv: 3}, trail);
                const pm = pr.res.lines.map(toCand).filter((c) => c.mate > 0).sort((x, y) => x.mate - y.mate)[0];
                if (pm) return done(pm.move, 'mate', 'Aggressive: forced mate in ' + pm.mate + (pm.mate === 1 ? ' move!' : ' moves!'), pr.res.lines[0], {engine: pr.engine});
                patMove = pr.res.best;
            } catch (e) {
                trail.push('Aggressive mode: ' + errText(e));
            }
        }
        const got = await runEngines(['sf', 'pat', 'cloud'], {fen: ctx.fen, movetime: weakened ? Math.round(T * (above ? 1.6 : 1.3)) : T, multipv}, trail);
        const lines = got.res.lines;
        const cands = lines.map(toCand);
        const mateC = cands.filter((c) => c.mate > 0).sort((a, b) => a.mate - b.mate)[0];
        if ((o.fastMate || o.aggressive) && mateC) {
            return done(mateC.move, 'mate', 'Fast checkmate: forced mate in ' + mateC.mate + (mateC.mate === 1 ? ' move!' : ' moves!'), lines[cands.indexOf(mateC)], {engine: got.engine});
        }
        if (o.human) {
            const boost = o.aggressive ? (m) => (m === patMove ? 2.2 : 1) * (givesCheck(board, m) ? 1.3 : 1) : null;
            const p = humanPick(board, cands, elo, ctx.meter, rnd, boost);
            const l = lines[p.index];
            return done(l.move, p.index === 0 ? 'best' : 'human',
                (o.aggressive ? 'Aggressive + ' : '') + 'Human-Like' + (elo ? ' (elo ' + elo + ')' : '') + ': ' + (p.index === 0 ? 'the best move this time' : 'a move a person could play'),
                l, {engine: got.engine + (patMove ? ' + ' + PAT_NAME : ''), accuracy: p.accuracy});
        }
        if (elo > 0) {
            let i = strengthPick(cands, elo, rnd);
            if (o.aggressive && patMove) {                                                // Aggressive: Patricia's attacking move wins ties against the noisy pick
                const pi = lines.findIndex((l) => l.move === patMove);
                if (pi >= 0 && lineScore(lines[pi]) >= lineScore(lines[i]) - 40) i = pi;
            }
            return done(lines[i].move, i === 0 ? 'best' : 'human', (o.aggressive ? 'Aggressive + ' : '') + 'Elo ' + elo + ': ' + (i === 0 ? 'the best move this time' : 'a human-like slip at this elo'), lines[i], {engine: got.engine + (patMove ? ' + ' + PAT_NAME : '')});
        }
        let pick = 0, note = 'The best move';
        if (o.avoidDraws && lines.length > 1) {                                           // better, and the best move repeats an old position: play on
            const key = (m) => applyUci(board, m).join('') + other(ctx.turn);
            const top = lineScore(lines[0]);
            if ((ctx.seen.get(key(lines[0].move)) || 0) >= 1 && top >= 80) {
                const alt = lines.findIndex((l, i) => i > 0 && (ctx.seen.get(key(l.move)) || 0) === 0 && lineScore(l) >= top - 60);
                if (alt > 0) {
                    pick = alt;
                    note = 'Draw avoided: you are better, so it plays on for the win';
                }
            }
        }
        return done(lines[pick].move, 'best', note, lines[pick], {engine: got.engine});
    }

