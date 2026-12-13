const C = require('../chess-helper.user.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const B = (fen) => { const b = []; for (const ch of fen.split(' ')[0]) { if (ch === '/') continue; if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) b.push('.'); else b.push(ch); } return b; };
// start position
let t = new C.PositionTracker();
let r = t.observe(C.START_BOARD.slice(), [], 'w');
ok(r.fen === 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'start fen ' + (r && r.fen));
// 1.e4
const b1 = B('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');
r = t.observe(b1, [C.sqFromName('e2'), C.sqFromName('e4')], 'w');
ok(r.turn === 'b' && r.fen.indexOf('e3') > 0, 'after e4 black, ep e3: ' + r.fen);
// 1...e5 : turn white, no ep? (ep square e6 is there)
const b2 = B('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR');
r = t.observe(b2, [C.sqFromName('e7'), C.sqFromName('e5')], 'w');
ok(r.turn === 'w' && /e6/.test(r.fen), 'after e5 white ' + r.fen);
// king moves lose rights
const b3 = B('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R');
r = t.observe(b3, [C.sqFromName('g1'), C.sqFromName('f3')], 'w');
ok(r.fen.split(' ')[2] === 'KQkq', 'rights kept ' + r.fen);
const b4 = B('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPPKPPP/RNBQ1B1R');
r = t.observe(b4, [], 'w');
ok(r.fen.split(' ')[2] === 'kq', 'white lost rights ' + r.fen);
// insane
ok(t.observe(B('8/8/8/8/8/8/8/8'), [], 'w') === null, 'empty');
ok(new C.PositionTracker().observe(B('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQ1BNR'), [], 'w') === null, 'no white king');
// a board where bottom is black, no last move: guesses
t = new C.PositionTracker();
r = t.observe(B('4k3/8/8/8/8/8/4P3/4K3'), [], 'b');
ok(r.turn === 'b' && r.turnGuessed, 'guess bottom side');
// check detection fixes turn: black king attacked by white rook => black to move
t = new C.PositionTracker();
r = t.observe(B('4k3/8/8/8/8/8/8/R3K3'), [], 'w');
ok(r.turn === 'w', 'no check');
t = new C.PositionTracker();
r = t.observe(B('R3k3/8/8/8/8/8/8/4K3'), [], 'w');
ok(r.turn === 'b' && r.turnGuessed, 'black in check => black to move ' + r.fen);
// uci
const m = C.parseUci('e7e8q'); ok(m.promo === 'q' && C.sqName(m.from) === 'e7' && C.sqName(m.to) === 'e8', 'uci');
ok(C.parseUci('(none)') === null, 'none');
const inf = C.parseInfo('info depth 10 seldepth 12 multipv 1 score cp 34 nodes 1 pv e2e4 e7e5');
ok(inf.cp === 34 && inf.pv[0] === 'e2e4', 'info');
ok(C.parseInfo('info string hello') === null, 'info string');
// kingAttacked basic
ok(C.kingAttacked(B('4k3/8/8/8/8/8/8/R3K3'), 'b') === false, 'a1 rook not attacking e8');
ok(C.kingAttacked(B('r3k3/8/8/8/8/8/8/4K3'), 'b') === false, 'own rook');
ok(C.kingAttacked(B('4k3/4R3/8/8/8/8/8/4K3'), 'b') === true, 'rook check');
ok(C.kingAttacked(B('4k3/3P4/8/8/8/8/8/4K3'), 'b') === true, 'pawn check');
ok(C.kingAttacked(B('4k3/8/3N4/8/8/8/8/4K3'), 'b') === true, 'knight check');
// take-back: the highlight (white piece on e4) wins over the diff (black "arrived" on e7)
t = new C.PositionTracker();
t.observe(B('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR'), [C.sqFromName('e7'), C.sqFromName('e5')], 'w');
r = t.observe(B('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR'), [C.sqFromName('e2'), C.sqFromName('e4')], 'w');
ok(r.turn === 'b' && !r.turnGuessed, 'take-back uses the highlight: ' + r.fen);
// without highlight the diff is used
t = new C.PositionTracker();
t.observe(B('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'), [], 'w');
r = t.observe(B('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR'), [], 'w');
ok(r.turn === 'b', 'diff gives Black to move');
// jump: castling memory is reset
t = new C.PositionTracker();
t.observe(B('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R'), [], 'w');
t.observe(B('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R4K1R'), [], 'w');             // white king moved: rights lost
r = t.observe(B('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R'), [], 'w');         // king back (take-back): jump/take-back resets? (only 2 squares changed, same piece count)
ok(r.fen.split(' ')[2] === 'kq', 'a king that was seen away loses the rights for good: ' + r.fen);
t = new C.PositionTracker();
t.observe(B('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R4K1R'), [], 'w');
r = t.observe(B('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R'), [], 'w');
ok(r.fen.split(' ')[2] === 'kq' || r.fen.split(' ')[2] === 'KQkq', 'sane rights ' + r.fen);
t = new C.PositionTracker();
t.observe(B('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R4K1R'), [], 'w');
r = t.observe(B('r3k2r/p6p/8/8/8/8/P6P/R3K2R'), [], 'w');                  // many squares changed = another position
ok(r.fen.split(' ')[2] === 'KQkq', 'a jump to another position gives back the rights: ' + r.fen);
ok(C.moverFromLast(B('4k3/8/8/8/4P3/8/8/4K3'), [C.sqFromName('e2'), C.sqFromName('e4')]) === 'w', 'moverFromLast');
ok(C.moverFromLast(B('4k3/8/8/8/4P3/8/8/4K3'), []) === null, 'moverFromLast none');
console.log('core tests', pass, 'passed', fail, 'failed');
process.exit(fail ? 1 : 0);
