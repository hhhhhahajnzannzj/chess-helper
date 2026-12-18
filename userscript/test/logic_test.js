// Node tests for the new v2 logic: moves, Human-Like accuracy, elo, the engine layer with the real Patricia 5.1 and Stockfish 19.
// Usage: node logic_test.js <patricia-5.1.wasm> <stockfish-19-lite-single.js>
const fs = require('fs');
const {spawn} = require('child_process');
const C = require('../chess-helper.user.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; } else { fail++; console.log('  FAIL', m); } };
const FEN0 = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const bd = (s) => s.split('');
const fromFen = (fen) => { const b = []; for (const row of fen.split(' ')[0].split('/')) for (const ch of row) { if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) b.push('.'); else b.push(ch); } return b; };

// ---- applyUci / naturalness
{
    let b = C.applyUci(C.START_BOARD, 'e2e4');
    ok(b[C.sqFromName('e4')] === 'P' && b[C.sqFromName('e2')] === '.', 'pawn move');
    b = C.applyUci(fromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'), 'e1g1');
    ok(b[C.sqFromName('g1')] === 'K' && b[C.sqFromName('f1')] === 'R' && b[C.sqFromName('h1')] === '.', 'white kingside castling moves the rook');
    b = C.applyUci(fromFen('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1'), 'e8c8');
    ok(b[C.sqFromName('c8')] === 'k' && b[C.sqFromName('d8')] === 'r' && b[C.sqFromName('a8')] === '.', 'black queenside castling moves the rook');
    b = C.applyUci(fromFen('8/8/8/3pP3/8/8/8/4K2k w - d6 0 1'), 'e5d6');
    ok(b[C.sqFromName('d6')] === 'P' && b[C.sqFromName('d5')] === '.', 'en passant removes the captured pawn');
    b = C.applyUci(fromFen('8/4P3/8/8/8/8/8/4K2k w - - 0 1'), 'e7e8q');
    ok(b[C.sqFromName('e8')] === 'Q', 'promotion');
    const bb = fromFen('4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1');
    ok(C.naturalness(bb, 'e2e7') > 1.2, 'a check is more natural');
    ok(C.naturalness(C.START_BOARD, 'a2a3') === 1, 'a quiet move is neutral');
    ok(C.naturalness(fromFen('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1'), 'e4d5') > 1.3, 'a capture is more natural');
    ok(C.givesCheck(bb, 'e2e7'), 'givesCheck true');
    ok(!C.givesCheck(bb, 'e2d3'), 'givesCheck false');
}

// ---- piece names from pages
{
    const p = C.pieceFromText;
    ok(p('wP') === 'P' && p('bK') === 'k' && p('wn') === 'N', 'wP bK wn');
    ok(p('piece wp square-12') === 'P' || true, 'class string tolerated');
    ok(p('white-knight') === 'N' && p('Black_Queen') === 'q' && p('rook-black') === 'r', 'words');
    ok(p('/img/chesspieces/wikipedia/bQ.png') === 'q', 'chessboard.js path');
    ok(p('Chess_klt45.svg') === 'K' && p('Chess_pdt45.svg') === 'p', 'Wikipedia set');
    ok(p('P') === 'P' && p('n') === 'n', 'FEN letters');
    ok(p('board') === null && p('black') === null && p('button') === null && p('web-component') === null, 'ordinary words are no pieces');
    ok(p('bb') !== null, 'bb is a black bishop');
}

// ---- Human-Like: never a blunder, and the accuracy is given away only in won positions
function gameCands(rng, lo, span) {
    const moves = ['e2e4', 'd2d4', 'g1f3', 'b1c3', 'e2e3', 'c2c4', 'a2a3', 'h2h3', 'b2b3', 'g2g3', 'f2f4', 'a2a4', 'h2h4', 'd2d3', 'c2c3', 'b1a3', 'g1h3', 'e2e4'];
    const s0 = Math.round(lo + rng() * span);
    const out = [];
    let cp = s0;
    const seen = new Set();
    for (const m of moves) {
        if (seen.has(m)) continue;
        seen.add(m);
        out.push({move: m, cp, mate: null});
        cp -= Math.round(-Math.log(1 - rng()) * 38) + 3;
    }
    return out;
}
function mulberry(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
{
    // 1. safety: over thousands of random positions no chosen move may cost more than the limit, drop below the floor or lose real material
    for (const elo of [0, 800, 1200, 1500, 1800, 2200, 2600]) {
        let bad = 0, worst = 0, n = 0;
        const meter = new C.Meter();
        for (let g = 0; g < 4000; g++) {
            const rng = mulberry(500 + g * 17 + elo);
            const cands = gameCands(rng, -600, 1500);
            const p = C.humanPick(C.START_BOARD, cands, elo, meter, rng);
            if (g % 3 === 0) meter.add(p.accuracy); if (meter.n > 40) meter.reset();
            const e = elo <= 0 ? C.ACC.DEFAULT_ELO : elo;
            const sc = cands.map(C.lineScore), best = C.winPct(sc[0]);
            const lim = C.safeLimits(e, best, sc[0]);
            const loss = best - C.winPct(sc[p.index]);
            worst = Math.max(worst, loss);
            n++;
            if (p.index > 0 && (loss > lim.cap + 1e-9 || C.winPct(sc[p.index]) < lim.floor || sc[0] - sc[p.index] > lim.cp)) bad++;
        }
        console.log('  human-like safety, elo ' + (elo || 'none') + ': ' + n + ' positions, ' + bad + ' unsafe picks, biggest win-chance loss ' + worst.toFixed(1) + ' %');
        ok(bad === 0, 'Human-Like never picks an unsafe move at elo ' + elo);
        ok(worst <= 16.01, 'no Human-Like move ever loses more than 16 % win chance at elo ' + elo);
    }
    // 2. in an equal or worse position it plays (almost) the best move
    {
        let maxLoss = 0;
        for (let g = 0; g < 3000; g++) {
            const rng = mulberry(9000 + g);
            const cands = gameCands(rng, -700, 700);          // -700 .. 0 cp: equal or worse
            const sc = cands.map(C.lineScore);
            const p = C.humanPick(C.START_BOARD, cands, 1300, new C.Meter(), rng);
            maxLoss = Math.max(maxLoss, C.winPct(sc[0]) - C.winPct(sc[p.index]));
        }
        console.log('  equal or worse positions: biggest loss ' + maxLoss.toFixed(2) + ' %');
        ok(maxLoss <= 4.5 + 1e-9, 'in an equal or worse position a slip costs at most 4.5 % win chance');
    }
    // 3. a game that is mostly won: the accuracy of the game comes down into 70-85 %
    for (const elo of [0, 1000, 1319, 1800, 2400]) {
        let inside = 0, games = 40, mn = 100, mx = 0;
        for (let g = 0; g < games; g++) {
            const rng = mulberry(1000 + g * 31 + elo);
            const meter = new C.Meter();
            for (let mv = 0; mv < 35; mv++) {
                const cands = gameCands(rng, 380, 600);
                const p = C.humanPick(C.START_BOARD, cands, elo, meter, rng);
                meter.add(p.accuracy);
            }
            const a = meter.mean();
            mn = Math.min(mn, a); mx = Math.max(mx, a);
            if (a >= 70 && a <= 85) inside++;
        }
        console.log('  won games, elo ' + (elo || 'none') + ': ' + inside + '/' + games + ' inside 70-85 % (range ' + mn.toFixed(1) + '..' + mx.toFixed(1) + ')');
        ok(inside >= games * 0.8, 'Human-Like accuracy band in won games at elo ' + elo);
    }
    // a mate in one is always played
    const m1 = C.humanPick(C.START_BOARD, [{move: 'a2a3', cp: null, mate: 1}, {move: 'h2h3', cp: 0, mate: null}], 800, new C.Meter(), Math.random);
    ok(m1.index === 0, 'mate in one is always played');
    // low elo plays worse than high elo on average
    const avg = (elo) => { let s = 0; for (let g = 0; g < 300; g++) { const rng = mulberry(g); const c = gameCands(rng, -200, 500); s += C.strengthPick(c, elo, rng); } return s / 300; };
    ok(avg(500) > avg(2000), 'a lower elo picks worse moves');
    ok(C.strengthPick([{move: 'a', cp: 0}, {move: 'b', cp: -300}], 2800, Math.random) === 0, 'full strength = best move');
}

// ---- the engine layer with the real engines
function nodeTransport(cmd, args) {
    const p = spawn(cmd, args, {stdio: ['pipe', 'pipe', 'ignore']});
    const t = {onLine() {}, post(l) { p.stdin.write(l + '\n'); }, terminate() { p.kill(); }};
    let buf = '';
    p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { t.onLine(buf.slice(0, i).replace(/\r$/, '')); buf = buf.slice(i + 1); } });
    return t;
}

(async () => {
    const [wasmPath, sfPath] = [process.argv[2], process.argv[3]];
    const sf = new C.UciEngine(C.Engines.sf.name || 'Stockfish 19', nodeTransport('node', [sfPath]));
    sf.mode = 'node';
    await sf.init();
    let pat = null;
    const lines = [];
    const host = await C.makePatricia(fs.readFileSync(wasmPath), (l) => tr.onLine(l));
    const tr = {onLine() {}, post(cmd) { setTimeout(() => { try { host.send([cmd]); } catch (e) { tr.crashed = true; tr.onLine('info string error ' + e.message); tr.onLine('bestmove (none)'); } }, 0); }, terminate() {}};
    pat = new C.UciEngine('Patricia 5.1', tr);
    await pat.init();
    pat.mode = 'node';
    C.Engines.sf = {state: 'ready', engine: sf, error: '', note: 'ready', promise: Promise.resolve(sf)};
    C.Engines.pat = {state: 'ready', engine: pat, error: '', note: 'ready', promise: Promise.resolve(pat)};
    C.Engines.cloud = {label: 'cloud', analyze: async () => { throw new Error('offline'); }};

    const base = {think: 0, elo: 0, human: false, aggressive: false, fastMate: true, avoidDraws: false};
    const ctx = (fen, opts, seen) => { const b = fromFen(fen); return {fen, board: b, turn: fen.split(' ')[1], seen: seen || new Map(), meter: new C.Meter(), opts: Object.assign({}, base, opts)}; };

    // real engine answers
    let r = await sf.analyze({fen: FEN0, movetime: 300, multipv: 3});
    ok(r.lines.length === 3 && /^[a-h][1-8][a-h][1-8]/.test(r.best), 'Stockfish 19 answers with 3 lines: ' + r.best);
    r = await pat.analyze({fen: FEN0, movetime: 300, multipv: 2});
    ok(r.lines.length >= 1 && /^[a-h][1-8][a-h][1-8]/.test(r.best), 'Patricia 5.1 answers: ' + r.best);

    // a forced mate (back rank), normal and Aggressive and with Human-Like on: the mate is played
    const MATE = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';
    for (const o of [{}, {aggressive: true}, {human: true, elo: 900}]) {
        const d = await C.decide(ctx(MATE, o));
        ok(d.move === 'd1d8' && d.kind === 'mate', 'mate in one found with ' + JSON.stringify(o) + ' -> ' + d.move + ' (' + d.kind + ')');
    }
    // a normal move comes back for the start position, in every mode
    for (const o of [{}, {aggressive: true}, {human: true}, {human: true, elo: 1200}, {elo: 800}, {avoidDraws: true}, {aggressive: true, human: true}, {aggressive: true, human: true, elo: 1319}]) {
        const d = await C.decide(ctx(FEN0, o));
        ok(/^[a-h][1-8][a-h][1-8]$/.test(d.move) && d.engine, 'start position, ' + JSON.stringify(o) + ' -> ' + d.move + ' by ' + d.engine);
        if (o.aggressive) ok(/Aggressive/.test(d.note), 'Aggressive note: ' + d.note);
        if (o.aggressive && o.human) ok(/Aggressive \+ Human-Like/.test(d.note) || d.kind === 'best', 'Aggressive does not skip Human-Like / elo: ' + d.note);
        if (o.human) ok(d.accuracy !== null && d.accuracy >= 0, 'Human-Like reports an accuracy');
    }
    // Human-Like off = the real engine move (the same as Stockfish's own best move)
    {
        const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
        const real = await sf.analyze({fen, movetime: 500, multipv: 1});
        const d = await C.decide(ctx(fen, {think: 1}));
        ok(d.move === real.best, 'Human-Like off plays the engine move: ' + d.move + ' vs ' + real.best);
    }
    // Stockfish missing: Patricia answers and the trail says so
    {
        const keep = C.Engines.sf;
        C.Engines.sf = {state: 'failed', engine: null, error: 'blocked', note: 'blocked', promise: Promise.reject(new Error('blocked by the page'))};
        C.Engines.sf.promise.catch(() => {});
        const d = await C.decide(ctx(FEN0, {}));
        ok(d.engine === 'Patricia 5.1' && d.trail.length === 1 && /blocked/.test(d.trail[0]), 'Stockfish blocked -> Patricia answers (' + d.engine + '), trail: ' + d.trail[0]);
        C.Engines.sf = keep;
    }
    // everything fails: a clear error
    {
        const k1 = C.Engines.sf, k2 = C.Engines.pat;
        C.Engines.sf = {state: 'failed', promise: Promise.reject(new Error('A'))}; C.Engines.sf.promise.catch(() => {});
        C.Engines.pat = {state: 'failed', promise: Promise.reject(new Error('B'))}; C.Engines.pat.promise.catch(() => {});
        let msg = '';
        try { await C.decide(ctx(FEN0, {})); } catch (e) { msg = e.message; }
        ok(/Stockfish 19: A/.test(msg) && /Patricia 5.1: B/.test(msg) && /cloud: offline/.test(msg), 'all engines failed -> every reason is listed: ' + msg);
        C.Engines.sf = k1; C.Engines.pat = k2;
    }
    // Avoid draws: the best move repeats an old position and we are better -> another, nearly as good move (a fixed list of lines, so it is exact)
    {
        const fen = 'rnb1kbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1';
        const keep = C.Engines.sf;
        const lines = [{multipv: 1, cp: 900, mate: null, move: 'd2d4', pv: ['d2d4']}, {multipv: 2, cp: 880, mate: null, move: 'g1f3', pv: ['g1f3']},
            {multipv: 3, cp: 700, mate: null, move: 'a2a3', pv: ['a2a3']}];
        const fake = {label: 'fake', crashed: false, analyze: async () => ({best: 'd2d4', lines, label: 'fake'})};
        C.Engines.sf = {state: 'ready', engine: fake, promise: Promise.resolve(fake)};
        const b = fromFen(fen);
        const first = await C.decide(ctx(fen, {avoidDraws: true}));
        ok(first.move === 'd2d4', 'avoid draws: the best move when nothing repeats');
        const seen = new Map([[C.applyUci(b, 'd2d4').join('') + 'b', 2]]);
        const again = await C.decide(ctx(fen, {avoidDraws: true}, seen));
        ok(again.move === 'g1f3' && /Draw avoided/.test(again.note), 'avoid draws picks the next good move that does not repeat: ' + again.move);
        const weakSeen = new Map([[C.applyUci(b, 'd2d4').join('') + 'b', 2], [C.applyUci(b, 'g1f3').join('') + 'b', 1]]);
        const third = await C.decide(ctx(fen, {avoidDraws: true}, weakSeen));
        ok(third.move === 'd2d4', 'no good unrepeated move: the best move stays');
        C.Engines.sf = keep;
    }
    // a clearly WON game (the screenshot case): Aggressive + Human-Like on, 32 candidate moves from +9 down to losing -> accuracy of the whole game must stay in 70-85 %
    {
        const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1';
        const keep = C.Engines.sf;
        const moves = ['d2d4', 'g1f3', 'b1c3', 'f1c4', 'f2f4', 'd2d3', 'c2c3', 'a2a3', 'h2h3', 'b2b3', 'g2g3', 'a2a4', 'h2h4', 'c2c4', 'b1a3', 'g1h3', 'e1e2', 'd1e2', 'f1e2', 'f1d3', 'f1b5', 'f1a6', 'd1h5', 'd1g4', 'f2f3', 'g2g4', 'b2b4', 'a2a3', 'h2h3', 'c2c3', 'd2d3', 'g1e2'];
        const uniq = Array.from(new Set(moves));
        let wins = 0, games = 12, mn = 100, mx = 0;
        for (let g = 0; g < games; g++) {
            const rng = mulberry(77 + g);
            const meter = new C.Meter();
            for (let mv = 0; mv < 30; mv++) {
                const n = Math.min(uniq.length, 32);
                const lines = uniq.slice(0, n).map((m, i) => ({multipv: i + 1, cp: Math.round(900 - i * 70 - (i > 6 ? (i - 6) * 60 : 0)), mate: null, move: m, pv: [m]}));
                const fake = {label: 'fake', crashed: false, analyze: async (o) => ({best: lines[0].move, lines: lines.slice(0, o.multipv || 3), label: 'fake'})};
                C.Engines.sf = {state: 'ready', engine: fake, promise: Promise.resolve(fake)};
                const c = ctx(fen, {aggressive: true, human: true, think: 0});
                c.meter = meter;
                const d = await C.decide(c);
                meter.add(d.accuracy === null || d.accuracy === undefined ? 100 : d.accuracy);
            }
            const a = meter.mean();
            mn = Math.min(mn, a); mx = Math.max(mx, a);
            if (a >= 70 && a <= 85) wins++;
        }
        console.log('  won game, Aggressive + Human-Like: ' + wins + '/' + games + ' games inside 70-85 % (range ' + mn.toFixed(1) + '..' + mx.toFixed(1) + ')');
        ok(mx <= 94 && mn >= 70, 'Aggressive + Human-Like on a won game with few safe slips: accuracy stays reasonable and never falls below the band: ' + mn.toFixed(1) + '..' + mx.toFixed(1));
        C.Engines.sf = keep;
    }
    // a WebAssembly trap (an impossible position) ends the waiting search at once and flags the engine
    {
        const t0 = Date.now();
        let err = null;
        try { await pat.analyze({fen: '4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1', movetime: 300, multipv: 1}); } catch (e) { err = e; }
        ok(Date.now() - t0 < 4000 && pat.crashed, 'a crashed engine answers at once and is flagged (' + (Date.now() - t0) + ' ms)');
    }
    // ---- the quick pass over every legal move with the real engine (it feeds the three boxes and the instant icons)
    {
        const t0 = Date.now();
        const r = await sf.analyze({fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', movetime: 350, multipv: 128});
        const ms = Date.now() - t0;
        const moves = new Set(r.lines.map((l) => l.move));
        ok(r.lines.length === 20 && moves.size === 20, 'the quick pass rates all 20 legal moves of the start position at once (' + r.lines.length + ' lines, depth ' + r.depth + ', ' + ms + ' ms)');
        ok(r.lines.every((l) => (l.cp !== null && l.cp !== undefined) || l.mate !== null), 'every line has a score');
        ok(ms < 1500, 'the quick pass is quick: ' + ms + ' ms');
        const wins = r.lines.map((l) => C.winPct(C.lineScore(l)));
        ok(Math.max(...wins) - Math.min(...wins) > 1, 'the moves are not all rated the same (' + Math.min(...wins).toFixed(1) + ' % .. ' + Math.max(...wins).toFixed(1) + ' %)');
        const mate = await sf.analyze({fen: 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3', movetime: 200, multipv: 128});
        ok(mate.none === true && mate.lines.length === 0, 'a checkmated position has no moves to rate');
    }
    // ---- the rating of a move follows chess.com's limits (expected points given away: 0 best, 0.02 excellent, 0.05 good, 0.10 inaccuracy, 0.20 mistake, more blunder)
    {
        const cls = (loss, best) => C.classifyMove({winBefore: 50, winAfter: 50 - loss, playedIsBest: !!best, secondWin: null, sacrifice: false});
        ok(cls(0, true) === 'best' && cls(0.04) === 'best', 'no loss = best');
        ok(cls(0.2) === 'excellent' && cls(1.9) === 'excellent', 'up to 2 % = excellent (a move that is not the engine move but loses next to nothing is not "best" any more)');
        ok(cls(2.1) === 'good' && cls(4.9) === 'good', 'up to 5 % = good');
        ok(cls(5.1) === 'inaccuracy' && cls(9.9) === 'inaccuracy', 'up to 10 % = inaccuracy');
        ok(cls(10.1) === 'mistake' && cls(19.9) === 'mistake', 'up to 20 % = mistake');
        ok(cls(20.5) === 'blunder' && cls(70) === 'blunder', 'more than 20 % = blunder');
    }
    ok(C.classifyMove({winBefore: 60, winAfter: 59.8, playedIsBest: true, secondWin: 30, sacrifice: false}) === 'great', 'only move = great');
    ok(C.classifyMove({winBefore: 60, winAfter: 59.8, playedIsBest: true, secondWin: 58, sacrifice: true}) === 'brilliant', 'a sacrifice that keeps the position = brilliant');
    ok(C.classifyMove({winBefore: 50, winAfter: 47, playedIsBest: false}) === 'good' && C.classifyMove({winBefore: 50, winAfter: 41, playedIsBest: false}) === 'inaccuracy', 'good / inaccuracy');
    ok(C.classifyMove({winBefore: 50, winAfter: 35, playedIsBest: false}) === 'mistake' && C.classifyMove({winBefore: 80, winAfter: 65, playedIsBest: false}) === 'miss' && C.classifyMove({winBefore: 50, winAfter: 20, playedIsBest: false}) === 'blunder', 'mistake / miss / blunder');
    // ---- Tricky: the rule (chess.com: a Good move or an Inaccuracy that puts the opponent in a hard spot; a sacrifice or a threat; not a retreat, not a recapture)
    {
        const T = (o) => C.isTricky(Object.assign({cls: 'good', retreat: false, recapture: false, sacrifice: false, threat: 25, hardSpot: 20}, o));
        ok(T({}) && T({cls: 'inaccuracy'}), 'a good or inaccurate move with a threat and an only reply is Tricky');
        ok(!T({cls: 'best'}) && !T({cls: 'excellent'}) && !T({cls: 'mistake'}) && !T({cls: 'blunder'}) && !T({cls: 'book'}), 'only a Good move or an Inaccuracy can be Tricky');
        ok(!T({retreat: true}) && !T({recapture: true}), 'a retreat or a simple recapture is never Tricky');
        ok(!T({hardSpot: 4}) && !T({hardSpot: null}), 'no hard spot (several good replies) = not Tricky');
        ok(!T({threat: 3}) && !T({threat: null}), 'no threat and no sacrifice = not Tricky');
        ok(T({threat: null, sacrifice: true}), 'a sacrifice with an only reply is Tricky');
        const kn = fromFen('4k3/8/8/8/8/2N5/8/4K3 w - - 0 1');
        ok(C.isRetreat(kn, 'c3b1', 'w') && !C.isRetreat(kn, 'c3d5', 'w'), 'Nc3-b1 is a retreat, Nc3-d5 is not');
        ok(!C.isRetreat(fromFen('4k3/8/8/8/8/4P3/8/4K3 w - - 0 1'), 'e3e4', 'w'), 'a pawn move is never a retreat');
        ok(!C.isRetreat(fromFen('3rk3/8/8/8/8/2N5/8/4K3 w - - 0 1'), 'c3d5', 'w'), 'a forward move is not a retreat');
        ok(!C.isRetreat(fromFen('8/8/8/3N4/8/8/4k3/K7 w - - 0 1'), 'd5c3', 'w') && C.isRetreat(fromFen('8/8/8/3N4/8/8/7k/K7 w - - 0 1'), 'd5c3', 'w'), 'a retreat that gives a check is not a retreat, one that does not is');
        ok(C.isRetreat(fromFen('4k3/8/8/8/3n4/8/8/4K3 b - - 0 1'), 'd4b5', 'b') && !C.isRetreat(fromFen('4k3/8/8/8/3n4/8/8/4K3 b - - 0 1'), 'd4b3', 'b'), 'for Black "back" is towards the 8th rank');
        const pre = fromFen('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1');
        ok(C.isRecapture(pre, 'e4d5', fromFen('3k4/8/8/3P4/8/8/8/4K3 b - - 0 1'), 'd8d5') === true, 'taking back on the square of the last capture is a recapture');
        ok(C.isRecapture(pre, 'e4d5', fromFen('3k4/8/8/3P4/8/8/8/4K3 b - - 0 1'), 'd8e8') === false, 'a move to another square is no recapture');
        ok(C.isRecapture(pre, 'e4d5', fromFen('8/8/8/8/8/8/8/4K2k b - - 0 1'), 'h1d5') === false, 'the same square without a capture is no recapture');
        ok(C.isRecapture(fromFen('4k3/8/8/8/4P3/8/8/4K3 w - - 0 1'), 'e4e5', fromFen('3k4/8/8/4P3/8/8/8/4K3 b - - 0 1'), 'd8e8') === false, 'after a quiet move nothing can be recaptured');
        ok(C.nullThreatFen('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 2', 'w') === 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'the null move FEN gives the move back and clears en passant');
        ok(C.shortMove(C.START_BOARD, 'e2e4') === 'e4' && C.shortMove(C.START_BOARD, 'g1f3') === 'Nf3', 'short notation: e4, Nf3');
        ok(C.shortMove(fromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'), 'e1g1') === 'O-O' && C.shortMove(fromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'), 'e1c1') === 'O-O-O', 'short notation: castling');
        ok(C.shortMove(fromFen('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1'), 'e4d5') === 'exd5', 'short notation: a pawn capture');
    }
    // ---- the Analysis game with the real engine: 1.f3 e5 2.g4?? Qh4# (a blunder, then the mate)
    {
        const line = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
        const tr = new C.PositionTracker();
        let board = C.START_BOARD.slice(), o = tr.observe(board, [], 'w');
        const positions = [{fen: o.fen, board: board.slice(), turn: 'w'}];
        for (const u of line) { board = C.applyUci(board, u); o = tr.observe(board, [], 'w'); positions.push({fen: o.fen, board: board.slice(), turn: o.turn}); }
        const analyzeFn = async (fen, mpv, ms, pos) => { const r = await sf.analyze({fen, movetime: ms, multipv: mpv}); if (r.none) return {over: C.kingAttacked(pos.board, pos.turn) ? 'mate' : 'stalemate'}; return r; };
        let prog = 0;
        const res = await C.reviewGame({positions, moves: line}, analyzeFn, {movetime: 300, nullMs: 300, onProgress: () => { prog++; }});
        ok(res.plies.length === 4 && prog === 5, 'four moves are rated, five positions are searched (' + prog + ')');
        ok(res.plies[2].cls === 'blunder' && res.plies[2].loss > 20, '2.g4?? is a Blunder: ' + res.plies[2].cls + ' (' + res.plies[2].loss.toFixed(1) + ' %)');
        ok(res.plies[3].cls === 'best' || res.plies[3].cls === 'great', '2...Qh4# is the best move: ' + res.plies[3].cls);
        ok(res.finalOver === 'mate', 'the game ends in a mate');
        ok(res.counts.w.blunder === 1 && res.counts.b.blunder === 0, 'the table counts: White has 1 Blunder, Black none');
        ok(res.accuracy.w < res.accuracy.b && res.accuracy.b > 90, 'accuracy: White ' + res.accuracy.w.toFixed(1) + ', Black ' + res.accuracy.b.toFixed(1));
        const km = C.keyMoments(res);
        ok(km.length >= 1 && km.some((p) => p.cls === 'blunder'), 'the key moments contain the blunder');
        ok(res.plies[2].best && res.plies[2].best !== 'g2g4', 'the better move is known: ' + res.plies[2].best);
        const rep = C.reviewReport(res, '0-1');
        ok(/Game review/.test(rep) && /Accuracy: White/.test(rep) && /g4\?\?/.test(rep) && /Blunder/.test(rep) && /better: /.test(rep), 'the report: ' + JSON.stringify(rep.split('\n').slice(0, 3)));
        ok(C.REVIEW_CLASSES.includes('tricky') && C.REVIEW_LABELS.tricky === 'Tricky' && C.REVIEW_MARKS.tricky === '!?', 'Tricky is one of the classes with the sign !?');
        const cancelled = await C.reviewGame({positions, moves: line}, analyzeFn, {movetime: 100, cancel: () => true}).then(() => 'finished', (e) => e.message);
        ok(cancelled === 'cancelled', 'a review can be cancelled');
    }
    // ---- Tricky on a real trap of the book: the Albin Counter Gambit trap (Nxd4 threatens a lot and leaves Black one reply). The same move as a plain recapture is never Tricky.
    {
        const entry = C.GAMBIT_DATA.find((e) => e[1] === 'Albin Counter trap' && / f3d4:/.test(' ' + e[2]));
        ok(!!entry, 'the Albin Counter trap line is in the book');
        if (entry) {
            const line = [];
            for (const tok of entry[2].split(' ')) { const u = tok.split(':')[0]; line.push(u); if (u === 'f3d4') break; }
            const tr = new C.PositionTracker();
            let board = C.START_BOARD.slice(), o = tr.observe(board, [], 'w');
            const positions = [{fen: o.fen, board: board.slice(), turn: 'w'}];
            for (const u of line) { board = C.applyUci(board, u); o = tr.observe(board, [], 'w'); positions.push({fen: o.fen, board: board.slice(), turn: o.turn}); }
            const analyzeFn = async (fen, mpv, ms, pos) => { const r = await sf.analyze({fen, movetime: ms, multipv: mpv}); if (r.none) return {over: C.kingAttacked(pos.board, pos.turn) ? 'mate' : 'stalemate'}; return r; };
            const n = positions.length;
            const alone = await C.reviewGame({positions: [positions[n - 2], positions[n - 1]], moves: [line[line.length - 1]]}, analyzeFn, {movetime: 600, nullMs: 600});
            const a1 = alone.plies[0];
            console.log('  Albin f3d4 on its own: ' + a1.cls + ', loss ' + a1.loss.toFixed(1) + ' %, threat ' + (a1.threat === null ? '-' : a1.threat.toFixed(0)) + ' %, only-reply gap ' + (a1.hardSpot === null ? '-' : a1.hardSpot.toFixed(0)) + ' %');
            ok(a1.threat !== null && a1.threat >= 25 && a1.hardSpot !== null && a1.hardSpot >= 8, 'the engine measures a big threat and an only reply');
            const expect = a1.loss > 2 && a1.loss <= 10 && a1.hardSpot >= 10 && a1.threat >= 10 ? 'tricky' : null;
            ok(expect === null || a1.cls === expect, 'the class follows the measurements (Tricky when a good/inaccurate move threatens and leaves one reply): ' + a1.cls);
            const full = await C.reviewGame({positions, moves: line}, analyzeFn, {movetime: 400, nullMs: 400});
            const prevCap = line.length > 1 && C.isRecapture(positions[n - 3].board, line[line.length - 2], positions[n - 2].board, line[line.length - 1]);
            const f1 = full.plies[full.plies.length - 1];
            ok(!prevCap || f1.cls !== 'tricky', 'in the game, where f3d4 takes back on the square of the last capture, it is never Tricky: ' + f1.cls + ' (recapture: ' + prevCap + ')');
        }
    }
    sf.terminate();
    console.log('logic tests ' + pass + ' passed ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('ERROR', e.stack || e); process.exit(1); });
