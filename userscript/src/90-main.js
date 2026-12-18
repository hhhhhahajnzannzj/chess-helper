    // ====================================================================== the main loop
    const tracker = new PositionTracker();
    const meter = new Meter();
    const seen = new Map();                                   // position -> how often it was seen (for "Avoid draws")
    const S = {
        job: 0, stableSig: '', stableCount: 0, actedSig: '', lastPos: '', mounted: false, closed: false, lastRd: null, lostSince: 0,
        everFound: false, expectBoard: null, expectAcc: null, mine: 'w', turn: null, guessed: false, trail: [], thinking: false, thinkMsg: '',
        rating: {me: null, opp: null}, clocks: {me: null, opp: null}, result: null, resultSig: '', tPage: 0, tRating: 0,
        game: {positions: [], moves: []}, evals: new Map(), plies: [], tricky: new Map(), review: null, reviewBusy: false, reviewCancel: false, pre: null, predLine: '', engineLine: '', hidden: false,
        anJob: 0, an: {key: '', anKey: '', running: false, done: false, job: 0}, view: null, varText: '', live: null, anInfo: null, anNote: '', curKey: '', curBoard: null, curTurn: null, lastWarn: false, three: null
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
    /**
     * The rating Human-Like plays like: mine; but against a stronger opponent it plays 50 below him (me 2000 against 2500: it plays like 2450).
     * Never below my own rating. With no rating of mine it follows the opponent (50 below him).
     */
    function playRating() {
        const mine = eloNumber(S.rating.me);
        const o = Number(S.rating.opp);
        const opp = Number.isFinite(o) && o >= ACC.ELO_MIN ? Math.min(o, ACC.ELO_MAX) : 0;
        if (opp && opp > mine) return Math.max(mine, Math.min(ACC.ELO_MAX, opp - 50));
        return mine;
    }
    const pickRating = playRating;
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
        out.push('Analysis engine (' + anName() + '): ' + (settings.anEngine === 'off' ? 'OFF: no boxes for the mid and worst move, no instant icons' : (Engines.an.note || (wantAnalysis() ? 'not started yet' : 'not needed with these settings'))) + (S.anNote ? ' · ' + S.anNote : ''));
        if (S.anInfo && settings.anEngine !== 'off') out.push('Analysis: quick pass depth ' + (S.anInfo.quickDepth || '?') + ' (' + (S.anInfo.moves || 0) + ' moves rated in ' + (S.anInfo.quickMs || '?') + ' ms) · long analysis: ' + S.anInfo.state + (S.anInfo.deepDepth ? ', depth ' + S.anInfo.deepDepth : '') + ' · max ' + anTimeName(settings.anTime) + ', ' + settings.anLines + ' variation(s)');
        if (settings.three) out.push('Three moves: ' + (S.three ? S.three.state + (S.three.n ? ' (' + S.three.n + ' legal moves rated)' : '') : 'not yet'));
        {
            const n = S.game.moves.length, p = n ? S.plies[n - 1] : null;
            if (settings.icons && p) out.push('Icon of the last move: ' + REVIEW_LABELS[p.cls] + ' (' + (p.prov ? 'provisional, from the quick pass' : 'final') + ', depth ' + (p.depth || '?') + ', ' + p.loss.toFixed(1) + ' % win chance given away)');
        }
        if (S.engineLine) out.push('Last search: ' + S.engineLine);
        out.push('Rating read from the page: me ' + (S.rating.me || '?') + ', opponent ' + (S.rating.opp || '?') + ' → plays like ' + (pickRating() || 'the default') + (settings.rating !== 'auto' ? ' (my rating set by hand)' : '') + (pickRating() && pickRating() > eloNumber(S.rating.me) ? ' (the opponent is stronger: 50 below him)' : ''));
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
        panel.setRatingLine(S.rating, pickRating(), eloNumber(S.rating.me));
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
        S.lastWarn = !!warn;
        panel.setStatus(text + (S.varText ? '\n\n' + S.varText : ''), move, warn);
        updateDebug();
    }
    /** Adds a line about Auto move under the move that is already shown. */
    function sayAuto(line, warn) {
        if (S.lastText && S.lastText.indexOf(line) >= 0) return;
        S.lastText = (S.lastText ? S.lastText + '\n' : '') + line;
        S.lastWarn = !!warn;
        panel.setStatus(S.lastText + (S.varText ? '\n\n' + S.varText : ''), S.lastMove, warn);
    }
    /** The "Auto move: played" line of a move that was played a moment ago (the new position is often shown before the check finishes). */
    const autoNoteText = () => (S.autoNote && Date.now() - S.autoNote.t < 20000 ? '\n' + S.autoNote.text : '');
    panel.autoPolicy = () => automove.policy();
    panel.attest = (yes) => automove.attest(yes);

    // ---------------------------------------------------------------- what the engine said about every position (for the icons, the three moves and the prediction)
    const goodLines = (lines) => (lines || []).filter((l) => l && (l.cp !== null && l.cp !== undefined || l.mate !== null && l.mate !== undefined));
    const topFields = (l0, l1, depth) => ({win: winPct(lineScore(l0)), cp: l0.cp, mate: l0.mate, best: l0.move, second: l1 ? winPct(lineScore(l1)) : null, pv: (l0.pv || []).slice(0, 8), depth: l0.depth || depth || 0, over: null});
    /** A search of the position (any depth): it replaces the top move and the score when it is not much shallower than what is known. Keeps the other parts. */
    function storeEval(key, lines, depth) {
        const g = goodLines(lines);
        if (!g.length) return S.evals.get(key) || null;
        const f = topFields(g[0], g[1], depth);
        const old = S.evals.get(key);
        if (!old || old.over || f.depth >= old.depth - 3) S.evals.set(key, Object.assign({}, old && !old.over ? old : {}, f));
        return S.evals.get(key);
    }
    /** The quick pass over every legal move: how good each one is (for the three boxes and the icon of the move that is played next). */
    function storeQuick(key, lines, depth) {
        const g = goodLines(lines);
        if (!g.length) return S.evals.get(key) || null;
        const moves = new Map();
        for (const l of g) if (!moves.has(l.move)) moves.set(l.move, {win: winPct(lineScore(l)), cp: l.cp, mate: l.mate});
        const q = {moves, quickTop: winPct(lineScore(g[0])), quickBest: g[0].move, quickDepth: g[0].depth || depth || 0};
        const old = S.evals.get(key);
        const base = old && !old.over ? old : null;
        const f = !base || q.quickDepth >= base.depth ? topFields(g[0], g[1], depth) : {};
        S.evals.set(key, Object.assign({}, base || {}, f, q));
        return S.evals.get(key);
    }
    /** The long analysis of the analysis settings (max time, variations): the deepest score, and the lines that are shown. */
    function storeDeep(key, lines, depth, anKey) {
        const g = goodLines(lines);
        if (!g.length) return S.evals.get(key) || null;
        const old = S.evals.get(key) || {};
        const f = topFields(g[0], g[1], depth);
        const keep = old.over ? {} : old;
        const ev = Object.assign({}, keep, (!keep.depth || f.depth >= keep.depth - 1) ? f : {}, {lines: g.slice(0, 5).map((l) => ({move: l.move, pv: l.pv || [l.move], cp: l.cp, mate: l.mate, depth: l.depth || depth || 0})), deepKey: anKey, deepDepth: f.depth});
        S.evals.set(key, ev);
        return ev;
    }
    /** The rating of move i of the recorded game, from what the engine said about both positions. Provisional while only the quick pass knows the move. */
    function classifyPly(i) {
        const g = S.game;
        if (i < 0 || i >= g.moves.length) return null;
        const p0 = g.positions[i], p1 = g.positions[i + 1];
        const e0 = S.evals.get(keyOf(p0.board, p0.turn)), e1 = S.evals.get(keyOf(p1.board, p1.turn));
        if (!e0 || e0.over) return null;
        const mover = p0.turn, played = g.moves[i];
        let winBefore, winAfter, best, second, prov = false, depth = 0;
        if (e1 && (e1.over || e1.depth >= 10 || !(e0.moves && e0.moves.has(played)))) {                // the position after the move was searched: the usual way
            winBefore = e0.win;
            winAfter = e1.over ? (e1.over === 'mate' ? 100 : 50) : 100 - e1.win;
            best = e0.best;
            second = e0.second;
            depth = e1.over ? e0.depth : Math.min(e0.depth, e1.depth);
        } else if (e0.moves && e0.moves.has(played)) {                                                  // not yet: the quick pass already rated every legal move, so the icon is there at once
            winBefore = e0.quickTop;
            winAfter = e0.moves.get(played).win;
            best = e0.quickBest;
            second = null;
            prov = true;
            depth = e0.quickDepth;
        } else {
            return null;
        }
        let sacrifice = false;
        const p2 = g.positions[i + 2];
        if (p2) {
            const opp = other(mover);
            const d0 = materialOf(p0.board, mover) - materialOf(p0.board, opp), d2 = materialOf(p2.board, mover) - materialOf(p2.board, opp);
            sacrifice = d0 - d2 >= 2 && winAfter >= winBefore - 3;
        }
        const loss = Math.max(0, winBefore - winAfter);
        let cls = classifyMove({winBefore, winAfter, playedIsBest: best === played, secondWin: second, sacrifice});
        if (loss <= 8 && gambits.isBook(p1.board, p1.turn) && i < 24) cls = 'book';
        if (!prov && (cls === 'good' || cls === 'inaccuracy') && e1 && !e1.over) cls = trickyCheck(i, cls, e1, winAfter);
        const accuracy = cls === 'book' ? Math.max(moveAccuracy(loss), 95) : moveAccuracy(loss);
        const old = S.plies[i];
        if (old && !old.prov && prov) return old;                                                       // a final rating is never replaced by a provisional one
        return (S.plies[i] = {n: i + 1, mover, move: played, fen: p0.fen, board: p0.board, best, pv: e0.pv, winBefore, winAfter, loss, cls, accuracy, cp: e0.cp, mate: e0.mate, prov, depth});
    }
    /** The win chance gap between the opponent's best and second best reply (percent points), from the quick pass or from a search with two lines. */
    function replyGap(e) {
        if (e.moves && e.moves.size > 1) {
            const w = [...e.moves.values()].map((x) => x.win).sort((a, b) => b - a);
            return w[0] - w[1];
        }
        return e.second !== null && e.second !== undefined ? e.win - e.second : null;
    }
    /**
     * Is this good or inaccurate move Tricky (see isTricky)? The cheap tests are made here at once; the threat test (what would the mover do if the opponent passed?)
     * needs one short search by the analysis engine, which runs in the background and upgrades the icon when it is done.
     */
    function trickyCheck(i, cls, e1, winAfter) {
        const g = S.game, p0 = g.positions[i], p1 = g.positions[i + 1], p2 = g.positions[i + 2], played = g.moves[i], mover = p0.turn;
        const retreat = isRetreat(p0.board, played, mover);
        const recapture = i > 0 && isRecapture(g.positions[i - 1].board, g.moves[i - 1], p0.board, played);
        const gap = replyGap(e1);
        if (retreat || recapture || gap === null || gap < 10) return cls;
        let giveAway = false;
        if (p2) {
            const opp = other(mover);
            giveAway = (materialOf(p0.board, mover) - materialOf(p0.board, opp)) - (materialOf(p2.board, mover) - materialOf(p2.board, opp)) >= 2;
        }
        let rec = S.tricky.get(i);
        if (!rec && !giveAway && !givesCheck(p0.board, played) && settings.icons) {
            rec = {state: 'pending', threat: null};
            S.tricky.set(i, rec);
            trickyThreat(i, rec, g, p1.fen, mover, winAfter);
        }
        const threat = rec && rec.state === 'done' ? rec.threat : null;
        return isTricky({cls, retreat, recapture, sacrifice: giveAway, threat, hardSpot: gap}) ? 'tricky' : cls;
    }
    /** One short search of the position after the move with the mover to move again: how much would he gain if the opponent passed? */
    async function trickyThreat(i, rec, g, fenAfter, mover, winAfter) {
        const gone = () => S.game !== g || S.closed;
        try {
            const eng = Engines.an.state === 'ready' ? Engines.an.engine : null;
            const nf = nullThreatFen(fenAfter, mover);
            if (!eng || !nf) { rec.state = 'failed'; return; }
            const r = await eng.analyze({fen: nf, movetime: 300, multipv: 1, cancelled: gone});
            if (gone()) return;
            const l0 = r && r.lines && r.lines[0];
            if (!l0 || (r.depth || 0) < 8) { rec.state = 'failed'; return; }          // a search that was stopped early says nothing
            rec.threat = winPct(lineScore(l0)) - winAfter;
            rec.state = 'done';
            classifyPly(i);
            refreshBadge();
            updateDebug();
        } catch (e) {
            rec.state = 'failed';
        }
    }
    function classifyLatest() {
        const n = S.game.moves.length;
        classifyPly(n - 2);
        classifyPly(n - 1);
    }
    /** The icon of the move that was just played goes next to the piece (top right corner of the square it stands on). */
    function refreshBadge() {
        const rd = S.lastRd, n = S.game.moves.length;
        if (!rd || !n || !settings.icons || !settings.enabled || S.hidden) return;
        const p = S.plies[n - 1];
        const mv = p ? parseUci(p.move) : null;
        overlay.setBadges(rd.el, rd.flipped, p && mv ? [{sq: mv.to, cls: p.cls, prov: p.prov}] : []);
    }
    /** Remembers the position as part of the game that is being played (the icons need the moves). */
    function recordPosition(rd, obs) {
        const g = S.game, cur = {fen: obs.fen, board: rd.board.slice(), turn: obs.turn};
        if (sameBoard(rd.board, START_BOARD)) {                                  // a new game
            S.game = {positions: [cur], moves: []};
            S.plies = [];
            S.tricky = new Map();
            S.evals.clear();
            forgetReview();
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
            S.tricky = new Map();
            forgetReview();
        }
    }
    /** A review belongs to one game: a new game (or a jump to another one) closes it. */
    function forgetReview() {
        S.review = null;
        S.reviewCancel = true;
        panel.hideReview();
    }

    // ---------------------------------------------------------------- the end of the game
    function setResult(r, sig) {
        if (S.result && S.result.how === r.how && S.result.winner === r.winner) return;
        S.result = r;
        S.resultSig = sig || '';
        S.job++;
        stopAll();
        S.pre = null;
        S.view = null;
        overlay.clear();
        blocker.clear();
        const w = resultWords(r);
        say('GAME OVER: ' + w.line + '.' + (S.game.moves.length >= 2 ? '\nTap "Analysis game" to review it.' : ''));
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
        opts: {think: settings.thinkLevel, elo: pickRating(), human: settings.human, aggressive: settings.aggressive, fastMate: settings.fastMate, avoidDraws: settings.avoidDraws, gambit: settings.gambit, troll: settings.troll, timeLeft: clockMe()}
    });
    const moveObj = (mv, kind, label, sub) => ({from: mv.from, to: mv.to, kind, label, sub});
    /** The squares that stay free while "Block other squares" is on: the two squares of a move (and the whole file when a pawn promotes). */
    function blockAllow(board, mv) {
        const allow = [mv.from, mv.to];
        const pc = board[mv.from];
        if ((pc === 'P' || pc === 'p') && (rankOf(mv.to) === 7 || rankOf(mv.to) === 0)) for (let r = 0; r < 8; r++) allow.push(idx(fileOf(mv.to), r));
        return allow;
    }
    /** Every square of every move that is shown stays free; all other squares are blocked (only for my own turn, and never when the turn is only guessed). */
    function applyBlocker(rd, board, list) {
        const v = S.view;
        if (settings.block > 0 && settings.enabled && v && v.mine && !S.guessed && !S.hidden && !S.result && list.length) {
            const allow = new Set();
            for (const m of list) for (const sq of blockAllow(board, m)) allow.add(sq);
            blocker.show(rd.el, rd.flipped, Array.from(allow), settings.block, v.sig);
        } else if (blocker.active()) {
            blocker.clear();
        }
    }

    const sortedMoves = (map) => Array.from(map.entries()).sort((x, y) => y[1].win - x[1].win || (y[1].cp || 0) - (x[1].cp || 0));
    /**
     * Draws what is known about the position of my turn: the best move (blue; the move the helper recommends), a middle move (yellow) and the
     * worst move (red), all from the same quick pass over every legal move, so that their percentages and accuracies can be compared.
     */
    function renderMoves() {
        const v = S.view, rd = S.lastRd;
        if (!v || !rd || rd.board.join('') !== v.sig || S.hidden || !settings.enabled || S.result) return;
        const ev = S.evals.get(v.key);
        const map = ev && ev.moves ? ev.moves : null;
        const best = v.decide ? v.decide.move : (ev && ev.quickBest) || null;
        const bm = best ? parseUci(best) : null;
        if (!bm) return;
        const top = ev && ev.quickTop !== undefined ? ev.quickTop : null;
        const accOf = (win) => (top === null ? '' : 'acc ' + Math.round(moveAccuracy(Math.max(0, top - win))));
        const be = map ? map.get(best) : null;
        let label = '', sub = '';
        if (be) {
            label = winLabel(be.cp, be.mate);
            sub = accOf(be.win);
        } else if (v.decide) {
            label = winLabel(v.decide.cp, v.decide.mate);
            sub = v.decide.accuracy !== null && v.decide.accuracy !== undefined ? 'acc ' + Math.round(v.decide.accuracy) : (v.decide.kind === 'gambit' ? 'book' : 'best');
        }
        const list = [moveObj(bm, 'best', label, sub)];
        S.three = {state: 'off', n: map ? map.size : 0};
        if (settings.three && map && map.size >= 2) {
            const rest = sortedMoves(map).filter((e) => e[0] !== best);
            if (rest.length) {
                const w = rest[rest.length - 1];
                const midI = Math.floor((rest.length - 1) / 2);
                const m = rest.length >= 2 ? rest[midI] : null;
                if (m && m[0] !== w[0]) {
                    const mm = parseUci(m[0]);
                    if (mm) list.push(moveObj(mm, 'mid', winLabel(m[1].cp, m[1].mate), accOf(m[1].win)));
                }
                const wm = parseUci(w[0]);
                if (wm) list.push(moveObj(wm, 'worst', winLabel(w[1].cp, w[1].mate), accOf(w[1].win)));
            }
            S.three = {state: list.length >= 3 ? 'shown' : 'few', n: map.size};
        } else if (settings.three) {
            S.three = {state: !wantAnalysis() ? 'no analysis' : 'waiting', n: 0};
        }
        overlay.show(rd.el, rd.flipped, list);
        refreshBadge();
        applyBlocker(rd, v.board, list);
    }

    // ---------------------------------------------------------------- the analysis engine: a quick look at every legal move, then the long analysis of the settings
    const QUICK_MS = 350;
    const REVIEW_MS = 1000, REVIEW_NULL_MS = 400;                 // the Analysis game: about 1 s per position, 0.4 s for the Tricky check
    const anKeyOf = () => settings.anEngine + ':' + settings.anTime + ':' + settings.anLines;
    const anName = () => (settings.anEngine === 'full' ? 'Stockfish 19 (95 MB)' : 'Stockfish 19 Lite');
    const wantAnalysis = () => settings.enabled && !S.reviewBusy && settings.anEngine !== 'off' && (settings.three || settings.icons || settings.predict || settings.lineShown);
    function abortAnalysis() {
        const e = Engines.an.engine;
        if (e && e.abort) e.abort();
    }
    /** The lines of the long analysis as text, white's point of view like chess.com: "1) +0.45  e4 e5 Nf3". */
    function variationsBlock() {
        const key = S.curKey;
        if (!settings.lineShown || !key || !S.curBoard || !S.curTurn || settings.anEngine === 'off') return '';
        const live = S.live && S.live.key === key ? S.live : null;
        const ev = S.evals.get(key);
        const lines = live ? live.lines : (ev && ev.lines);
        if (!lines || !lines.length) return '';
        const sign = S.curTurn === 'w' ? 1 : -1;
        const rows = lines.slice(0, settings.anLines).map((l, i) => {
            const sc = l.mate !== null && l.mate !== undefined ? (l.mate * sign > 0 ? 'M' + Math.abs(l.mate) : '-M' + Math.abs(l.mate)) : ((l.cp * sign >= 0 ? '+' : '') + (l.cp * sign / 100).toFixed(2));
            return (i + 1) + ') ' + sc + '  ' + lineText(S.curBoard, l.pv, 6);
        });
        const depth = live ? live.depth : (ev && ev.deepDepth) || 0;
        return anName() + ' · depth ' + depth + (live && live.running ? ' · analysing…' : '') + ' · ' + settings.anLines + ' variation' + (settings.anLines > 1 ? 's' : '') + ' · max ' + anTimeName(settings.anTime) + '\n' + rows.join('\n');
    }
    function refreshStatus() {
        if (S.thinking || !S.lastText) return;
        if (S.lastRd && S.curBoard && S.lastRd.board.join('') !== S.curBoard.join('')) return;     // the page shows another position than the text is about: the old text is not shown again
        panel.setStatus(S.lastText + (S.varText ? '\n\n' + S.varText : ''), S.lastMove, S.lastWarn);
    }
    let varTimer = 0;
    function updateVariations() {
        if (varTimer) return;
        varTimer = setTimeout(() => {                                                        // at most a few times a second
            varTimer = 0;
            const txt = variationsBlock();
            if (txt !== S.varText) {
                S.varText = txt;
                refreshStatus();
            }
        }, 250);
    }
    function afterQuick(key) {
        classifyLatest();
        refreshBadge();
        if (S.view && S.view.key === key) renderMoves();
        updateVariations();
        updateDebug();
    }
    function afterDeep(key) {
        classifyLatest();
        refreshBadge();
        updateVariations();
        updateDebug();
    }
    function startAnalysis(rd, obs) {
        const key = keyOf(rd.board, obs.turn), an = S.an;
        if (!wantAnalysis()) {
            S.anJob++;
            abortAnalysis();
            an.key = key;
            an.running = false;
            return;
        }
        const anKey = anKeyOf();
        if (an.key === key && an.anKey === anKey && (an.running || an.done)) return;       // the same position and the same settings: it is already being looked at
        S.anJob++;
        abortAnalysis();
        const aj = S.anJob;
        Object.assign(an, {key, anKey, running: true, done: false, job: aj});
        runAnalysis(rd.board.slice(), obs.fen, obs.turn, key, anKey, aj).catch((e) => {
            S.anNote = 'analysis: ' + errText(e);
        }).then(() => {
            if (an.job === aj) {
                an.running = false;
                an.done = true;
            }
            updateDebug();
        });
    }
    async function runAnalysis(board, fen, turn, key, anKey, aj) {
        const cancelled = () => aj !== S.anJob || S.closed;
        let eng;
        try {
            eng = await Engines.analysis(settings.anEngine);
        } catch (e) {
            if (cancelled()) return;
            S.anNote = anName() + ' could not start: ' + errText(e);
            if (settings.anEngine === 'full') {                                                  // the big build is not reachable: the small one does the work
                save('anEngine', 'lite');
                panel.refresh();
                say((S.lastText ? S.lastText + '\n' : '') + 'The 95 MB Stockfish 19 could not be loaded (' + errText(e) + '). The analysis uses Stockfish 19 Lite instead.', S.lastMove, true);
                S.an.key = '';
                if (S.lastRd && !S.closed) setTimeout(() => { if (S.lastRd) onPosition(S.lastRd, false); }, 0);
            }
            return;
        }
        if (!eng || cancelled()) return;
        S.anNote = '';
        let ev = S.evals.get(key);
        if (!(ev && ev.moves)) {
            let r;
            try {
                r = await eng.analyze({fen, movetime: lowClock(8) ? 200 : (settings.thinkLevel === 0 ? 250 : QUICK_MS), multipv: 128, cancelled});
            } catch (e) {
                if (!(e && e.cancelled)) S.anNote = 'quick pass: ' + errText(e);
                return;
            }
            if (r.none) {                                                                         // no legal move: the game is over here
                S.evals.set(key, {over: kingAttacked(board, turn) ? 'mate' : 'stalemate', win: 0, depth: 99, best: null, second: null, pv: [], moves: null});
                if (!cancelled()) afterQuick(key);
                return;
            }
            ev = storeQuick(key, r.lines, r.depth);
            S.anInfo = {quickDepth: r.depth, quickMs: r.ms, moves: ev && ev.moves ? ev.moves.size : 0, deepDepth: 0, state: 'quick done'};
            if (!cancelled()) afterQuick(key);
        }
        if (cancelled() || !ev || lowClock(15)) return;
        if (ev.deepKey === anKey) return;                                                         // the same long analysis was done before for this position
        const ms = settings.anTime ? settings.anTime * 1000 : 600000;                              // unlimited: until the position changes
        S.anInfo = Object.assign(S.anInfo || {}, {state: 'analysing'});
        let r2;
        try {
            r2 = await eng.analyze({
                fen, movetime: ms, multipv: settings.anLines, cancelled,
                onLines: (lines, info) => {
                    if (cancelled()) return;
                    S.live = {key, lines: goodLines(lines).map((l) => ({move: l.move, pv: l.pv || [l.move], cp: l.cp, mate: l.mate, depth: l.depth})), depth: info.depth, running: true};
                    if (S.anInfo) S.anInfo.deepDepth = info.depth;
                    updateVariations();
                }
            });
        } catch (e) {
            if (!(e && e.cancelled)) S.anNote = 'analysis: ' + errText(e);
            return;
        }
        const stopped = cancelled();                                                              // the position changed (or the page closed) before the time was over
        const ev2 = storeDeep(key, r2.lines, r2.depth, stopped ? 'partial' : anKey);              // what was found is kept: it improves the rating of the move that was just played
        if (S.live && S.live.key === key) S.live = null;
        S.anInfo = Object.assign(S.anInfo || {}, {deepDepth: r2.depth, deepMs: r2.ms, state: stopped ? 'stopped by the next position' : 'finished'});
        if (ev2 && !S.closed) afterDeep(key);
    }

    function analyze(rd, obs) {
        const my = ++S.job;
        S.autoNote = null;
        const key = keyOf(rd.board, obs.turn);
        const sig = rd.board.join('');
        S.view = {sig, key, board: rd.board.slice(), turn: obs.turn, mine: obs.turn === S.mine, decide: null};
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
        // the boxes do not wait for the long think: as soon as the quick pass has rated the legal moves they are drawn (the best move is provisional until the engine answers)
        const known = S.evals.get(key);
        if (known && known.moves) renderMoves();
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
            if (S.view && S.view.key === key) S.view.decide = {move: res.move, cp: res.cp, mate: res.mate, accuracy: res.accuracy, kind: res.kind};
            renderMoves();
            S.expectBoard = applyUci(ctx.board, res.move);
            S.expectAcc = res.accuracy;
            S.engineLine = engineText(res.info) + (hit ? ' (prepared while the opponent was thinking)' : '');
            const evalLine = evalText(res.cp, res.mate, obs.turn);
            say([res.note, evalLine, S.engineLine ? 'Engine: ' + S.engineLine : (res.engine ? 'Engine: ' + res.engine : '')].filter(Boolean).join('\n') + (S.guessed ? '\n(Whose turn it is was guessed.)' : ''), describeMove(ctx.board, mv),
                !!(res.info && res.info.kind === 'cloud'));
            updateVariations();
            maybeAutoMove(my, sig, ctx, res, mv, obs);
        }).catch((e) => {
            if (my !== S.job || S.closed || (e && e.cancelled)) return;
            say('No answer: ' + errText(e), null, true);
        });
    }

    // ---------------------------------------------------------------- the opponent's turn: rate my last move, predict the reply, prepare my answer
    async function watch(rd, obs) {
        const my = S.job;
        const key = keyOf(rd.board, obs.turn);
        if (!settings.enabled || S.guessed || lowClock(15) || (!settings.predict && !settings.icons)) return;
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
        if (my === S.job) say(waitText(obs));
    }
    const waitText = (obs) => 'Waiting for the opponent…\nYou play ' + sideName(S.mine) + ', it is ' + sideName(obs.turn) + "'s turn." + (obs.turnGuessed ? '\n(Whose turn it is was guessed. If that is wrong, set "My piece".)' : '') +
        (S.predLine && S.pre ? '\n' + S.predLine : '') + autoNoteText();

    function onPosition(rd, fresh) {
        overlay.clear();
        S.job++;
        S.view = null;
        const obs = tracker.observe(rd.board, rd.last, rd.bottom);
        S.mine = settings.side === 'auto' ? rd.bottom : settings.side;
        if (!obs) {                                                  // a piece in the air, or a page that is changing: the blocked squares stay as they are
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
        S.turn = obs.turn;
        S.guessed = obs.turnGuessed;
        const key = rd.board.join('') + obs.turn;
        S.curKey = key;
        S.curBoard = rd.board.slice();
        S.curTurn = obs.turn;
        if (S.live && S.live.key !== key) S.live = null;
        S.varText = '';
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
            blocker.clear();
            say('GAME OVER: ' + resultWords(S.result).line + '.' + (S.game.moves.length >= 2 ? '\nTap "Analysis game" to review it.' : ''));
            return;
        }
        if (!settings.enabled) {
            blocker.clear();
            say('The helper is OFF.');
            return;
        }
        startAnalysis(rd, obs);                                    // the analysis engine looks at every position, mine or the opponent's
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
    // ---------------------------------------------------------------- Analysis game
    const scoreOfGame = () => (S.result ? resultWords(S.result).line : '');
    async function startReview() {
        if (S.reviewBusy) return;
        const g = S.game;
        if (g.moves.length < 2) {
            panel.setStatus('Analysis game: play at least two moves first. The helper has recorded ' + g.moves.length + ' move' + (g.moves.length === 1 ? '' : 's') + ' of this game.', null, true);
            return;
        }
        S.reviewBusy = true;
        S.reviewCancel = false;
        S.anJob++;                                                  // the live analysis stops: the review needs the analysis engine
        abortAnalysis();
        const snapshot = {positions: g.positions.slice(), moves: g.moves.slice()};
        panel.reviewProgress(0, snapshot.moves.length + 1);
        try {
            let eng = null, name = 'Stockfish 19 Lite';
            if (settings.anEngine !== 'off') {
                try {
                    eng = await Engines.analysis(settings.anEngine);
                    name = anName();
                } catch (e) { eng = null; }
            }
            if (!eng) eng = await Engines.get('sf');
            const cancel = () => S.reviewCancel || S.closed;
            const analyzeFn = async (fen, mpv, ms, pos) => {
                const r = await eng.analyze({fen, movetime: ms, multipv: mpv, cancelled: cancel});
                if (r.none) return {over: kingAttacked(pos.board, pos.turn) ? 'mate' : 'stalemate'};
                return r;
            };
            const result = await reviewGame(snapshot, analyzeFn, {
                movetime: REVIEW_MS, nullMs: REVIEW_NULL_MS, cancel,
                cached: (pos) => { const e = S.evals.get(keyOf(pos.board, pos.turn)); return e && !e.over && e.depth >= 12 && e.pv && e.pv.length && e.second !== null && e.second !== undefined ? e : null; },
                isBook: (pos, ply) => ply < 24 && gambits.isBook(pos.board, pos.turn),
                onProgress: (d, t) => panel.reviewProgress(d, t)
            });
            result.engineName = name;
            S.review = result;
            panel.showReview(result, S.mine, scoreOfGame());
        } catch (e) {
            if (!(e && (e.message === 'cancelled' || e.cancelled))) panel.setStatus('Analysis game failed: ' + errText(e), null, true);
            panel.hideReview();
        } finally {
            S.reviewBusy = false;
            S.an.key = '';
            if (S.lastRd && !S.closed) setTimeout(() => { if (S.lastRd) onPosition(S.lastRd, false); }, 0);
        }
    }
    panel.onReview = startReview;
    panel.onReviewCancel = () => { S.reviewCancel = true; };

    panel.onClose = () => {
        S.closed = true;
        S.reviewCancel = true;
        S.job++;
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
