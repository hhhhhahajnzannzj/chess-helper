// A probe (not a pass/fail test): how often does the Tricky rule fire on the trap and gambit moves of the book?
// Usage: node tricky_probe.js <stockfish-19-lite-single.js> [first N moves per kind]
const {spawn} = require('child_process');
const C = require('../chess-helper.user.js');
function nodeTransport(cmd, args) {
    const p = spawn(cmd, args, {stdio: ['pipe', 'pipe', 'ignore']});
    const t = {onLine() {}, post(l) { p.stdin.write(l + '\n'); }, terminate() { p.kill(); }};
    let buf = '';
    p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { t.onLine(buf.slice(0, i).replace(/\r$/, '')); buf = buf.slice(i + 1); } });
    return t;
}
(async () => {
    const sf = new C.UciEngine('Stockfish 19', nodeTransport('node', [process.argv[2]]));
    sf.mode = 'node';
    await sf.init();
    const N = +process.argv[3] || 60;
    const analyzeFn = async (fen, mpv, ms, pos) => {
        const r = await sf.analyze({fen, movetime: ms, multipv: mpv});
        if (r.none) return {over: C.kingAttacked(pos.board, pos.turn) ? 'mate' : 'stalemate'};
        return r;
    };
    const picked = {x: [], g: []};
    for (const [side, name, moves] of C.GAMBIT_DATA) {
        const tr = new C.PositionTracker();
        let board = C.START_BOARD.slice(), obs = tr.observe(board, [], 'w'), turn = 'w';
        let prev = {fen: obs.fen, board: board.slice(), turn};
        for (const tok of moves.split(' ')) {
            const [uci, kind] = tok.split(':');
            const nb = C.applyUci(board, uci);
            const nt = turn === 'w' ? 'b' : 'w';
            const o2 = tr.observe(nb, [], 'w');
            const cur = {fen: o2.fen, board: nb.slice(), turn: o2.turn};
            if ((kind === 'x' || kind === 'g') && picked[kind].length < N) picked[kind].push({name, uci, from: prev, to: cur, turn});
            board = nb; turn = nt; prev = cur;
        }
    }
    const tally = {};
    const rows = [];
    for (const kind of ['x', 'g']) {
        for (const it of picked[kind]) {
            const res = await C.reviewGame({positions: [it.from, it.to], moves: [it.uci]}, analyzeFn, {movetime: 300, nullMs: 300});
            const p = res.plies[0];
            tally[kind + ':' + p.cls] = (tally[kind + ':' + p.cls] || 0) + 1;
            if (p.cls === 'tricky' || (process.env.ALL && p.cls !== 'best')) rows.push([kind, p.cls, it.name, it.uci, 'loss ' + p.loss.toFixed(1), 'threat ' + (p.threat === null ? '-' : p.threat.toFixed(0)), 'hard ' + (p.hardSpot === null ? '-' : p.hardSpot.toFixed(0))].join(' | '));
        }
    }
    console.log(JSON.stringify(tally, null, 1));
    console.log(rows.join('\n'));
    sf.terminate();
    process.exit(0);
})().catch((e) => { console.log('ERROR', e.stack || e); process.exit(1); });
