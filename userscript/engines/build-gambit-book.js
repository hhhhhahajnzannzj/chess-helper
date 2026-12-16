// Builds the trap / gambit book of the userscript (src/38-gambits.js) with the real Stockfish 19 (lite, single thread, in Node).
//   NODE_PATH=<folder with node_modules/chess.js> node build-gambit-book.js <stockfish-19-lite-single.js> <shard> <shards> <out.json>
// Every move in the book was checked: it keeps the position within LOSS_MAX centipawns of the engine's best move, and the moves we choose
// beyond the hand-written seed lines are the ones that give the opponent the most natural-looking replies that lose (a "trap score").
const fs = require('fs');
const {spawn} = require('child_process');
const {Chess} = require('chess.js');
const C = require('../chess-helper.user.js');

const [SF, SHARD, SHARDS, OUT] = [process.argv[2], +process.argv[3] || 0, +process.argv[4] || 1, process.argv[5] || 'book.json'];
const LOSS_MAX = 110, MAXPLY = 18, ROOT_BUDGET = +process.env.ROOT_BUDGET || 26, MOVETIME = +process.env.MOVETIME || 110;

// [side that plays the gambit, name, moves in SAN]
const SEEDS = [
    ['w', 'Danish Gambit', 'e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2'],
    ['w', 'Goring Gambit', 'e4 e5 Nf3 Nc6 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2'],
    ['w', 'Smith-Morra Gambit', 'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6 Bc4 e6 O-O Nf6 Qe2 Be7 Rd1 e5'],
    ['w', 'Evans Gambit', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O d6 Qb3'],
    ['w', 'Max Lange Attack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d4 exd4 O-O Bc5 e5 d5 exf6 dxc4 Re1+ Be6 Ng5 Qd5'],
    ['w', 'Fried Liver Attack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3 Nb4 a3 Nxc2+ Kd1 Nxa1 d4'],
    ['w', 'Blackmar-Diemer Gambit', 'd4 d5 e4 dxe4 Nc3 Nf6 f3 exf3 Nxf3 e6 Bd3 c5 Bg5'],
    ['w', 'King\'s Gambit, Kieseritzky', 'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5 Nf6 Bc4 d5 exd5 Bd6 d4 Nh5'],
    ['w', 'King\'s Gambit, Muzio', 'e4 e5 f4 exf4 Nf3 g5 Bc4 g4 O-O gxf3 Qxf3'],
    ['w', 'Vienna, Frankenstein-Dracula', 'e4 e5 Nc3 Nf6 Bc4 Nxe4 Qh5 Nd6 Bb3 Nc6 Nb5 g6 Qf3 f5 Qd5 Qe7 Nxc7+ Kd8 Nxa8 b6'],
    ['w', 'Wing Gambit', 'e4 c5 b4 cxb4 a3 d5 exd5 Qxd5 Nf3 e5 Bb2 Nc6'],
    ['w', 'Legal Trap', 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#'],
    ['w', 'Scotch Gambit', 'e4 e5 Nf3 Nc6 d4 exd4 Bc4 Nf6 e5 d5 Bb5 Ne4 Nxd4 Bd7'],
    ['w', 'Center Game Gambit', 'e4 e5 d4 exd4 c3 dxc3 Bc4 cxb2 Bxb2 Bb4+ Nc3 Nf6 Qd2'],
    ['w', 'Elephant Trap watcher', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 e3 c6 Bd3 Be7'],
    ['w', 'Queen\'s Gambit trap', 'd4 d5 c4 dxc4 e3 b5 a4 c6 axb5 cxb5 Qf3'],
    ['w', 'Albin Counter trap', 'd4 d5 c4 e5 dxe5 d4 e3 Bb4+ Bd2 dxe3 Bxb4 exf2+ Ke2'],
    ['w', 'Morra, Siberian trap', 'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6 Bc4 Nf6 O-O Bg4 Qb3'],
    ['w', 'Italian Rousseau', 'e4 e5 Nf3 Nc6 Bc4 f5 d3 fxe4 dxe4 Nf6 Ng5 d5 exd5 Nxd5'],
    ['w', 'Ponziani trap', 'e4 e5 Nf3 Nc6 c3 d5 Qa4 f6 Nxe5 fxe5 Qh5+ Ke7 Qxe5+ Kf7 Bc4 Kg6'],
    ['b', 'Englund Gambit', 'd4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Bc3 Bb4 Qd2 Bxc3 Nxc3 Qxc3'],
    ['b', 'Englund, Hartlaub', 'd4 e5 dxe5 d6 exd6 Bxd6 Nf3 Nf6'],
    ['b', 'Budapest Gambit', 'd4 Nf6 c4 e5 dxe5 Ng4 Bf4 Nc6 Nf3 Bb4+ Nbd2 Qe7 e3 Ngxe5 Be2'],
    ['b', 'Albin Countergambit', 'd4 d5 c4 e5 dxe5 d4 Nf3 Nc6 g3 Be6 Nbd2 Qd7 Bg2 O-O-O'],
    ['b', 'Lasker Trap', 'd4 d5 c4 e5 dxe5 d4 e3 Bb4+ Bd2 dxe3 Bxb4 exf2+ Ke2 fxg1=N+ Rxg1 Bg4+ Nf3 Bxf3+'],
    ['b', 'Latvian Gambit', 'e4 e5 Nf3 f5 Nxe5 Qf6 d4 d6 Nc4 fxe4 Nc3 Qg6 Ne3 c6 Bc4 Be7'],
    ['b', 'Elephant Gambit', 'e4 e5 Nf3 d5 exd5 e4 Qe2 Nf6 d3 Bb4+ c3 exd3 Qxd3 Qxd5'],
    ['b', 'Marshall Attack', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5 exd5 Nxd5 Nxe5 Nxe5 Rxe5 c6 d3 Bd6 Re1 Qh4 g3 Qh3 Qf3 Bg4'],
    ['b', 'Benko Gambit', 'd4 Nf6 c4 c5 d5 b5 cxb5 a6 bxa6 Bxa6 Nc3 g6 e4 Bxf1 Kxf1 d6 g3 Bg7 Kg2 O-O'],
    ['b', 'Blackburne Shilling Gambit', 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#'],
    ['b', 'Elephant Trap', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5 Nxd5 Bxd8 Bb4+ Qd2 Bxd2+ Kxd2 Kxd8'],
    ['b', 'Fishing Pole Trap', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Ng4 h3 h5 d3 Bc5'],
    ['b', 'Stafford Gambit', 'e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6 dxc6 d3 Bc5 Be2 h5 O-O Bg4'],
    ['b', 'Siberian Trap', 'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6 Bc4 Nf6 O-O Bg4 Qb3 Bxf3 Bxf7+ Kd7'],
    ['b', 'Icelandic Gambit', 'e4 d5 exd5 Nf6 c4 e6 dxe6 Bxe6 Nc3 Bb4 Nf3 O-O'],
    ['b', 'Falkbeer Countergambit', 'e4 e5 f4 d5 exd5 e4 d3 Nf6 dxe4 Nxe4 Nf3 Bc5 Qe2 Bf5'],
    ['b', 'Schliemann Gambit', 'e4 e5 Nf3 Nc6 Bb5 f5 Nc3 fxe4 Nxe4 d5 Nxe5 dxe4 Nxc6 Qg5 Qe2 Nf6'],
    ['b', 'Traxler Counterattack', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 Bc5 Nxf7 Bxf2+ Kxf2 Nxe4+ Ke1 Qh4+ g3 Nxg3 Nxh8 Nxh1'],
    ['b', 'Poisoned Pawn Najdorf', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5 e6 f4 Qb6 Qd2 Qxb2 Rb1 Qa3'],
    ['b', 'Morra Siberian line', 'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6 Bc4 e6 O-O Nf6 Qe2 Be7'],
    ['b', 'Scandinavian Gambit', 'e4 d5 exd5 Nf6 d4 Nxd5 Nf3 g6 Bc4 Nb6 Bb3 Bg7'],
    ['b', 'Dutch Staunton trap', 'd4 f5 e4 fxe4 Nc3 Nf6 Bg5 e6 Nxe4 Be7 Bxf6 Bxf6 Nf3 O-O'],
];

class Sf {
    constructor() {
        const p = spawn('node', [SF], {stdio: ['pipe', 'pipe', 'ignore']});
        this.p = p;
        const t = {onLine() {}, post(l) { p.stdin.write(l + '\n'); }, terminate() { p.kill(); }};
        let buf = '';
        p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { t.onLine(buf.slice(0, i).replace(/\r$/, '')); buf = buf.slice(i + 1); } });
        this.e = new C.UciEngine('Stockfish 19', t);
        this.cache = new Map();
        this.calls = 0;
    }
    async init() { await this.e.init(); }
    async lines(fen, mpv, ms) {
        const k = fen + '|' + mpv;
        if (this.cache.has(k)) return this.cache.get(k);
        this.calls++;
        const r = await this.e.analyze({fen, movetime: ms || MOVETIME, multipv: mpv});
        const L = r.none ? [] : r.lines;
        this.cache.set(k, L);
        return L;
    }
}

const score = (l) => C.lineScore(l);
const uciOf = (m) => m.from + m.to + (m.promotion || '');
const play = (uciPath) => {
    const g = new Chess();
    for (const u of uciPath) g.move({from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4]});
    return g;
};
const kindOf = (loss) => (loss <= 30 ? 't' : loss <= 70 ? 'g' : 'x');

(async () => {
    const sf = new Sf();
    await sf.init();
    const leaves = new Set();
    const stats = {ours: 0, pruned: 0, nodes: 0};
    const myRoots = SEEDS.filter((_, i) => i % SHARDS === SHARD);
    for (const [side, name, san] of myRoots) {
        // the seed in UCI (it stops at the first illegal move)
        const seed = [];
        const g0 = new Chess();
        for (const s of san.split(' ')) {
            try { const m = g0.move(s); seed.push(uciOf(m)); } catch (e) { console.error('seed stops at', name, s); break; }
        }
        let budget = ROOT_BUDGET;
        const emit = (tokens) => { if (tokens.length) leaves.add(JSON.stringify({s: side, n: name, m: tokens.join(' ')})); };

        async function walk(path, tokens) {
            stats.nodes++;
            const g = play(path);
            const ply = path.length;
            if (g.isGameOver() || ply >= MAXPLY || budget <= 0) return emit(tokens);
            const fen = g.fen();
            const ours = g.turn() === side;
            const onSeed = ply < seed.length && path.every((m, i) => m === seed[i]);        // still on the hand-written line
            if (ours) {
                const L = await sf.lines(fen, 6);
                if (!L.length) return emit(tokens);
                const top = score(L[0]);
                if (top >= 300 && ply > 6) return emit(tokens);                         // clearly winning: the engine takes over
                let pick = null;
                if (onSeed) {                                                            // a move of the hand-written line
                    const u = seed[ply];
                    let sc = null;
                    const hit = L.find((l) => l.move === u);
                    if (hit) sc = score(hit);
                    else {
                        const g2 = play(path.concat([u]));
                        const c = await sf.lines(g2.fen(), 1);
                        sc = c.length ? -score(c[0]) : (g2.isCheckmate() ? 30000 : 0);
                    }
                    const loss = Math.max(0, top - sc);
                    if (loss > LOSS_MAX) { stats.pruned++; return emit(tokens); }
                    pick = {u, loss};
                } else {                                                                 // my own idea: the move that sets the most traps
                    const cands = L.filter((l) => top - score(l) <= LOSS_MAX).slice(0, 3);
                    let best = null;
                    for (const c of cands) {
                        const g2 = play(path.concat([c.move]));
                        let trap = 0;
                        if (!g2.isGameOver()) {
                            const R = await sf.lines(g2.fen(), 8, 80);
                            if (R.length > 1) {
                                const b0 = score(R[0]);
                                for (const r of R.slice(1)) {
                                    const gap = b0 - score(r);
                                    const mv = g2.moves({verbose: true}).find((m) => uciOf(m) === r.move);
                                    const natural = mv && (mv.captured || /[+#]/.test(mv.san)) ? 1 : 0.35;      // a human grabs a pawn or gives a check
                                    if (gap > 120) trap += Math.min(500, gap - 120) / 100 * natural;
                                }
                            }
                        }
                        const loss = Math.max(0, top - score(c));
                        const value = trap - loss / 25;
                        if (!best || value > best.value) best = {u: c.move, loss, value, trap};
                    }
                    if (!best) return emit(tokens);
                    pick = best;
                }
                budget--;
                stats.ours++;
                await walk(path.concat([pick.u]), tokens.concat([pick.u + ':' + kindOf(pick.loss)]));
            } else {                                                                     // the opponent: every sound reply
                const L = await sf.lines(fen, 4);
                if (!L.length) return emit(tokens);
                const top = score(L[0]);
                const n = ply < 6 ? 3 : ply < 12 ? 2 : 1;
                const replies = [];
                if (onSeed) replies.push(seed[ply]);
                for (const l of L) if (replies.length < n + (onSeed ? 1 : 0) && top - score(l) <= 80 && !replies.includes(l.move)) replies.push(l.move);
                if (!replies.length) return emit(tokens);
                for (const u of replies) await walk(path.concat([u]), tokens.concat([u]));
            }
        }
        await walk([], []);
        console.error('done', name, 'budget left', budget, 'analyses', sf.calls);
    }
    fs.writeFileSync(OUT, JSON.stringify({leaves: [...leaves].map((s) => JSON.parse(s)), stats}));
    console.error('shard', SHARD, 'leaves', leaves.size, stats);
    sf.e.terminate();
    process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
