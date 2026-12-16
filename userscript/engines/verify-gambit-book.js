#!/usr/bin/env node
// Replays every line of the traps and gambits book with a real rules engine (chess.js) and reports illegal moves.
// Usage: NODE_PATH=<folder with node_modules/chess.js> node engines/verify-gambit-book.js
const {Chess} = require('chess.js');
const C = require('../chess-helper.user.js');
let lines = 0, moves = 0, bad = 0, ends = {};
for (const [side, name, mv] of C.GAMBIT_DATA) {
    const g = new Chess();
    lines++;
    for (const tok of mv.split(' ')) {
        const uci = tok.split(':')[0];
        moves++;
        let m = null;
        try { m = g.move({from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4]}); } catch (e) { m = null; }
        if (!m) { bad++; console.log('ILLEGAL', name, mv, 'at', uci, 'in', g.fen()); break; }
    }
    ends[g.isCheckmate() ? 'checkmate' : g.isDraw() ? 'draw' : 'play'] = (ends[g.isCheckmate() ? 'checkmate' : g.isDraw() ? 'draw' : 'play'] || 0) + 1;
}
console.log('lines', lines, 'moves', moves, 'illegal', bad, 'how the lines end', JSON.stringify(ends));
process.exit(bad ? 1 : 0);
