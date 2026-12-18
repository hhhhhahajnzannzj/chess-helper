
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
    async function runEngines(order, req, trail, sink) {
        const errors = [];
        for (const kind of order) {
            try {
                if (req.cancelled && req.cancelled()) {
                    const c = new Error('cancelled');
                    c.cancelled = true;
                    throw c;
                }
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
                if (res && res.none) {
                    const g = new Error('the position has no legal move');
                    g.gameOver = true;
                    throw g;
                }
                if (!res || !res.best) throw new Error('no move came back');
                if (errors.length) trail.push(errors.join(' | '));
                if (sink) {                                                              // what the person sees: which engine, how deep, how many nodes
                    sink.lines = res.lines;
                    sink.info = {engine: eng.label, kind, depth: res.depth, nodes: res.nodes, nps: res.nps, ms: res.ms};
                }
                return {res, engine: eng.label, kind};
            } catch (e) {
                if (e && (e.gameOver || e.cancelled)) throw e;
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
        try {
            return await decideInner(ctx);
        } catch (e) {
            if (e && e.gameOver) return {move: null, gameOver: kingAttacked(ctx.board, ctx.turn) ? 'mate' : 'stalemate', kind: 'over', note: '', cp: null, mate: null, pv: null, accuracy: null, trail: []};
            throw e;
        }
    }

    /** The think time after the clock: the less time is left, the less the engine thinks (null = the clock is not known). */
    function thinkTime(base, timeLeft) {
        if (timeLeft === null || timeLeft === undefined || !(timeLeft >= 0)) return base;
        return Math.max(80, Math.min(base, Math.round(timeLeft * 1000 / 35)));
    }

    async function decideInner(ctx) {
        const o = ctx.opts, board = ctx.board;
        const low = o.timeLeft !== null && o.timeLeft !== undefined && o.timeLeft < 8;             // almost no time: the best move, as fast as possible
        const T = thinkTime(THINK_MS[Math.max(0, Math.min(THINK_MS.length - 1, o.think))], o.timeLeft);
        const human = o.human && !low;
        const elo = human ? o.elo : 0;
        const trail = [];
        const sink = {};                                                     // the lines and the numbers (depth, nodes...) of the main analysis
        const rq = (r) => Object.assign({cancelled: ctx.cancelled, onInfo: ctx.onInfo}, r);
        const done = (move, kind, note, line, extra) => Object.assign({move, kind, note, cp: line ? line.cp : null, mate: line ? line.mate : null, pv: line && line.pv ? line.pv : null, accuracy: null, trail,
            lines: sink.lines || null, info: sink.info || null}, extra || {});

        // ---- Aggressive (Patricia 5.1): her attacking move, when Stockfish agrees it is safe; otherwise a healthy check; otherwise the best move
        if (o.aggressive && !human) {
            let pat = null, sf = null;
            try {
                pat = await runEngines(['pat'], rq({fen: ctx.fen, movetime: Math.round(T * 0.6), multipv: 3}), trail);
            } catch (e) {
                trail.push('Aggressive mode: ' + errText(e));
            }
            if (pat) {
                const pm = pat.res.lines.map(toCand).filter((c) => c.mate > 0).sort((a, b) => a.mate - b.mate)[0];
                if (pm) return done(pm.move, 'mate', 'Aggressive: forced mate in ' + pm.mate + (pm.mate === 1 ? ' move!' : ' moves!'), pat.res.lines[0], {engine: pat.engine});
            }
            try {
                sf = await runEngines(pat ? ['sf'] : ['sf', 'cloud'], rq({fen: ctx.fen, movetime: T, multipv: 8}), trail, sink);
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

        // ---- the normal and the Human-Like paths start from the same list of candidate moves
        const bookCands = (o.gambit && !low) ? gambits.candidates(board, ctx.turn, o.gambit, o.troll || 0) : [];
        const multipv = Math.max(bookCands.length ? 12 : 0, human ? 8 : (low ? 1 : (o.avoidDraws ? 4 : 3)));
        let patMove = null;
        if (o.aggressive && !low) {                                                      // Aggressive + Human-Like: Patricia's attacking idea gets a bigger chance
            try {
                const pr = await runEngines(['pat'], rq({fen: ctx.fen, movetime: Math.round(T * 0.5), multipv: 3}), trail);
                const pm = pr.res.lines.map(toCand).filter((c) => c.mate > 0).sort((x, y) => x.mate - y.mate)[0];
                if (pm) return done(pm.move, 'mate', 'Aggressive: forced mate in ' + pm.mate + (pm.mate === 1 ? ' move!' : ' moves!'), pr.res.lines[0], {engine: pr.engine});
                patMove = pr.res.best;
            } catch (e) {
                if (e && e.gameOver) throw e;
                trail.push('Aggressive mode: ' + errText(e));
            }
        }
        const got = await runEngines(['sf', 'pat', 'cloud'], rq({fen: ctx.fen, movetime: human ? Math.round(T * 1.15) : T, multipv}), trail, sink);
        let lines = got.res.lines;
        let cands = lines.map(toCand);
        if (human && lines.length >= 3 && winPct(lineScore(lines[0])) >= 78 && ctx.meter.n >= 2 && ctx.meter.mean() > ACC.HIGH - 3) {
            try {                                                                      // clearly winning and too accurate so far: a wider list has room for a bigger (still safe) slip
                const wide = await runEngines(['sf', 'pat'], rq({fen: ctx.fen, movetime: Math.round(T * 0.7), multipv: 20}), trail, sink);
                if (wide.res.lines.length > lines.length) {
                    lines = wide.res.lines;
                    cands = lines.map(toCand);
                }
            } catch (e) {
                if (e && e.gameOver) throw e;
            }
        }
        const mateC = cands.filter((c) => c.mate > 0).sort((a, b) => a.mate - b.mate)[0];
        if ((o.fastMate || o.aggressive) && mateC) {
            return done(mateC.move, 'mate', 'Fast checkmate: forced mate in ' + mateC.mate + (mateC.mate === 1 ? ' move!' : ' moves!'), lines[cands.indexOf(mateC)], {engine: got.engine});
        }
        if (bookCands.length && !mateC) {                                                  // a trap or a gambit from the book, when the live engine agrees it is safe
            const bk = gambitChoice(board, ctx.turn, o.gambit, lines, rnd, o.troll || 0);
            if (bk) {
                const same = lines[0] && lines[0].move === bk.move;                  // the book move is also the engine's first choice: nothing risky about it
                const what = same ? 'Book move' : (bk.kind === 't' ? 'Trap' : (o.gambit >= 2 ? 'Troll Gambit' : 'Gambit'));
                return done(bk.move, 'gambit', what + ': ' + bk.name + (same ? ' (also the best move)' : bk.kind === 't' ? ' (a sound move that sets a trap)' : ' (a pawn or a little more for fast play; the engine checked it)'),
                    bk.line, {engine: got.engine, book: bk.name});
            }
        }
        if (human) {
            const boost = o.aggressive ? (m) => (m === patMove ? 2.2 : 1) * (givesCheck(board, m) ? 1.3 : 1) : null;
            const p = humanPick(board, cands, elo, ctx.meter, rnd, boost);
            const l = lines[p.index] || lines[0];
            return done(l.move, p.index === 0 ? 'best' : 'human',
                (o.aggressive ? 'Aggressive + ' : '') + 'Human-Like' + (elo ? ' (rating ' + elo + ')' : '') + ': ' + (p.index === 0 ? 'the best move this time' : 'a small slip that does not cost the game'),
                l, {engine: got.engine + (patMove ? ' + ' + PAT_NAME : ''), accuracy: p.accuracy});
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
        if (low && o.human) note = 'Low clock: the best move, as fast as possible';
        return done(lines[pick].move, 'best', note, lines[pick], {engine: got.engine});
    }

