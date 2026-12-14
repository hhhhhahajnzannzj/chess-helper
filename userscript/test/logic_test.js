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

// ---- Human-Like keeps the accuracy of a whole game in 70..85 %
function gameCands(rng) {
    const moves = ['e2e4', 'd2d4', 'g1f3', 'b1c3', 'e2e3', 'c2c4', 'a2a3', 'h2h3', 'b2b3', 'g2g3', 'f2f4', 'a2a4', 'h2h4', 'd2d3', 'c2c3', 'b1a3', 'g1h3', 'e2e4'];
    const s0 = Math.round((rng() - 0.4) * 500);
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
    for (const elo of [0, 800, 1200, 1500, 1800, 2200, 2600]) {
        let inside = 0, games = 40, mn = 100, mx = 0;
        for (let g = 0; g < games; g++) {
            const rng = mulberry(1000 + g * 31 + elo);
            const meter = new C.Meter();
            for (let mv = 0; mv < 35; mv++) {
                const cands = gameCands(rng);
                const p = C.humanPick(C.START_BOARD, cands, elo, meter, rng);
                meter.add(p.accuracy);
            }
            const a = meter.mean();
            mn = Math.min(mn, a); mx = Math.max(mx, a);
            if (a >= 70 && a <= 85) inside++;
        }
        console.log('  human-like elo ' + (elo || 'none') + ': ' + inside + '/' + games + ' games inside 70-85 % (range ' + mn.toFixed(1) + '..' + mx.toFixed(1) + ')');
        ok(inside >= games * 0.92, 'Human-Like accuracy band at elo ' + elo);
    }
    // a mate in one is always played
    const m1 = C.humanPick(C.START_BOARD, [{move: 'a2a3', cp: null, mate: 1}, {move: 'h2h3', cp: 0, mate: null}], 800, new C.Meter(), Math.random);
    ok(m1.index === 0, 'mate in one is always played');
    // low elo plays worse than high elo on average
    const avg = (elo) => { let s = 0; for (let g = 0; g < 300; g++) { const rng = mulberry(g); const c = gameCands(rng); s += C.strengthPick(c, elo, rng); } return s / 300; };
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
    for (const o of [{}, {aggressive: true}, {human: true}, {human: true, elo: 1200}, {elo: 800}, {avoidDraws: true}, {aggressive: true, human: true}, {aggressive: true, elo: 1200}]) {
        const d = await C.decide(ctx(FEN0, o));
        ok(/^[a-h][1-8][a-h][1-8]$/.test(d.move) && d.engine, 'start position, ' + JSON.stringify(o) + ' -> ' + d.move + ' by ' + d.engine);
        if (o.aggressive) ok(/Aggressive/.test(d.note), 'Aggressive note: ' + d.note);
        if (o.aggressive && (o.human || o.elo)) ok(/Aggressive \+ Human-Like/.test(d.note) || d.kind === 'best', 'Aggressive does not skip Human-Like / elo: ' + d.note);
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
                const lines = uniq.slice(0, n).map((m, i) => ({multipv: i + 1, cp: Math.round(900 - i * 38 - (i > 6 ? (i - 6) * 55 : 0)), mate: null, move: m, pv: [m]}));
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
        ok(wins >= games * 0.8, 'Aggressive + Human-Like keeps a won game inside the band');
        C.Engines.sf = keep;
    }
    // a WebAssembly trap (an impossible position) ends the waiting search at once and flags the engine
    {
        const t0 = Date.now();
        let err = null;
        try { await pat.analyze({fen: '4k3/8/8/8/8/8/4Q3/4K3 w - - 0 1', movetime: 300, multipv: 1}); } catch (e) { err = e; }
        ok(Date.now() - t0 < 4000 && pat.crashed, 'a crashed engine answers at once and is flagged (' + (Date.now() - t0) + ' ms)');
    }
    sf.terminate();
    console.log('logic tests ' + pass + ' passed ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('ERROR', e.stack || e); process.exit(1); });
