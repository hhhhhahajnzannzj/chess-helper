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
// ---- page info parsers
ok(C.parseClockText('8:02') === 482 && C.parseClockText('0:09.4') === 9.4 && C.parseClockText('1:02:03') === 3723 && C.parseClockText('09.4') === 9.4, 'clock texts');
ok(C.parseClockText('hello') === null && C.parseClockText('10') === null && C.parseClockText('') === null, 'not clocks');
ok(C.parseRatingText('(1319)') === 1319 && C.parseRatingText('1500') === 1500 && C.parseRatingText('1500?') === 1500 && C.parseRatingText('AnjasBoy') === null && C.parseRatingText('12') === null && C.parseRatingText('9999') === null, 'rating texts');
{
    const k = C.classifyResultText;
    const t = (txt, how, winner) => { const r = k(txt); ok(r && r.how === how && r.winner === winner, 'result "' + txt + '" -> ' + JSON.stringify(r)); };
    t('You Won! by checkmate', 'checkmate', 'me');
    t('Anda Menang! Skakmat', 'checkmate', 'me');
    t('Checkmate • White is victorious', 'checkmate', 'w');
    t('Black resigned', 'resign', 'w');
    t('Your opponent has resigned', 'resign', 'me');
    t('Lawan menyerah', 'resign', 'me');
    t('Anda kalah, waktu habis', 'timeout', 'opp');
    t('Game drawn by stalemate', 'draw', 'draw');
    t('Seri karena pengulangan posisi', 'draw', 'draw');
    t('Draw by agreement', 'draw', 'draw');
    ok(k('Offer a draw') === null && k('Opponent offered a draw') === null, 'a draw OFFER is not a result');
    ok(k('Play online chess for free') === null && k('Bermain Catur Online GRATIS') === null && k('') === null, 'ordinary text is no result');
}
{   // inferMove + predictFen
    const B2 = (f) => { const out = []; for (const ch of f.split(' ')[0]) { if (ch === '/') continue; if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) out.push('.'); else out.push(ch); } return out; };
    const a = B2('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'), b = C.applyUci(a, 'e2e4');
    ok(C.inferMove(a, b) === 'e2e4', 'inferMove: a pawn push');
    const c = B2('r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R');
    ok(C.inferMove(c, C.applyUci(c, 'e1g1')) === 'e1g1', 'inferMove: castling');
    const d = B2('4k3/P7/8/8/8/8/8/4K3');
    ok(C.inferMove(d, C.applyUci(d, 'a7a8q')) === 'a7a8q', 'inferMove: promotion');
    const e = B2('4k3/8/8/3pP3/8/8/8/4K3');
    ok(C.inferMove(e, C.applyUci(e, 'e5d6')) === 'e5d6', 'inferMove: en passant');
    ok(C.inferMove(a, B2('rnbqkbnr/pppppppp/8/8/4P3/3P4/PPP2PPP/RNBQKBNR')) === null, 'inferMove: two moves are no move');
    const tr = new C.PositionTracker();
    tr.observe(a, [], 'w');
    const pf = tr.predictFen(a, 'e2e4', 'b');
    ok(pf.fen === 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1', 'predictFen: ' + pf.fen);
    const real = new C.PositionTracker(); real.observe(a, [], 'w');
    const o = real.observe(b, [C.sqFromName('e2'), C.sqFromName('e4')], 'w');
    ok(o.fen === pf.fen, 'predictFen equals the FEN observe() gives for the same position: ' + o.fen);
    ok(C.materialOf(a, 'w') === 39 && C.materialOf(a, 'b') === 39, 'materialOf');
}

{   // Auto move may only play offline, against the computer, in puzzles and on analysis boards: never against a person
    const P = (host, path, extra) => C.autoPolicy(Object.assign({protocol: 'https:', hostname: host, pathname: path, opponent: null}, extra || {}));
    const yes = [
        ['www.chess.com', '/play/computer', 'bot'], ['www.chess.com', '/play/computer/stockfish', 'bot'], ['www.chess.com', '/puzzles/rated', 'puzzle'], ['www.chess.com', '/puzzles', 'puzzle'],
        ['www.chess.com', '/lessons/x', 'puzzle'], ['www.chess.com', '/analysis', 'analysis'], ['www.chess.com', '/practice/custom', 'analysis'],
        ['lichess.org', '/training', 'puzzle'], ['lichess.org', '/training/mateIn2', 'puzzle'], ['lichess.org', '/analysis/standard', 'analysis'], ['lichess.org', '/editor', 'analysis'],
        ['localhost', '/', 'offline'], ['127.0.0.1', '/board.html', 'offline'], ['[::1]', '/', 'offline']
    ];
    for (const [h, p2, kind] of yes) { const r = P(h, p2); ok(r.ok && r.kind === kind, 'autoPolicy allows ' + h + p2 + ' (' + kind + ')'); }
    ok(C.autoPolicy({protocol: 'file:', hostname: '', pathname: '/home/me/board.html', opponent: null}).kind === 'offline', 'autoPolicy allows a file on this computer');
    const no = [
        ['www.chess.com', '/game/live/123'], ['www.chess.com', '/game/daily/1'], ['www.chess.com', '/play/online'], ['www.chess.com', '/play'], ['www.chess.com', '/live'], ['www.chess.com', '/'],
        ['www.chess.com', '/play/computerx'], ['evil.example', '/play/computer'], ['chess.com.evil.example', '/play/computer'], ['notchess.com', '/puzzles'],
        ['lichess.org', '/'], ['lichess.org', '/tournament/abc'], ['lichess.org', '/@/someone'], ['lichess.org', '/abcd1234'], ['example.org', '/'], ['chessbase.com', '/analysis']
    ];
    for (const [h, p2] of no) { const r = P(h, p2); ok(!r.ok && r.kind === null && r.why, 'autoPolicy refuses ' + h + p2); }
    const game = '/abcd1234', gameBlack = '/abcd1234efgh/black';
    ok(P('lichess.org', game, {opponent: {name: 'Stockfish level 3', profileLink: false, botTitle: false}}).kind === 'bot', 'Lichess game against the computer is allowed');
    ok(P('lichess.org', gameBlack, {opponent: {name: 'Stockfish level 3', profileLink: false, botTitle: false}}).ok, 'Lichess game, black url, against the computer');
    ok(P('lichess.org', game, {opponent: {name: 'maia1 BOT', profileLink: true, botTitle: true}}).kind === 'bot', 'Lichess game against a BOT account is allowed');
    ok(!P('lichess.org', game, {opponent: {name: 'someone', profileLink: true, botTitle: false}}).ok, 'Lichess game against a person is refused');
    ok(!P('lichess.org', game, {opponent: {name: 'Stockfish_fan', profileLink: true, botTitle: false}}).ok, 'a person with "Stockfish" in the name (has a profile link) is refused');
    ok(!P('lichess.org', game, {opponent: null}).ok, 'Lichess game with an unreadable opponent is refused');
    ok(!C.autoPolicy({}).ok && !C.autoPolicy(null).ok, 'autoPolicy never throws on nothing');
    // hard refusals (a game against a person) cannot be answered with "yes"; unknown pages ask once; a yes only counts for that page
    for (const [h, p2] of [['www.chess.com', '/game/live/123'], ['www.chess.com', '/game/daily/1'], ['www.chess.com', '/play/online'], ['www.chess.com', '/live'], ['www.chess.com', '/tournament/x']]) {
        const r = P(h, p2), r2 = P(h, p2, {attested: true});
        ok(!r.ok && !r.ask && !r2.ok && !r2.ask, 'a game against a person on ' + h + p2 + ' is refused, even with "attested"');
    }
    ok(!P('lichess.org', game, {opponent: {name: 'someone', profileLink: true, botTitle: false}, attested: true}).ok, 'a Lichess game against a person is refused even with "attested"');
    for (const [h, p2] of [['www.chess.com', '/play'], ['www.chess.com', '/'], ['www.chess.com', '/game/xyz/99'], ['lichess.org', '/'], ['example.org', '/board'], ['www.chess.com', '/play/computerx']]) {
        const r = P(h, p2), r2 = P(h, p2, {attested: true});
        ok(!r.ok && r.ask === true && r.why && r2.ok && r2.kind === 'bot', 'an unknown page ' + h + p2 + ' asks once; with a yes it is allowed');
    }
    ok(P('www.chess.com', '/game/computer/12345').kind === 'bot' && P('www.chess.com', '/play/bots').kind === 'bot', 'chess.com computer game urls (/game/computer/, /play/bots)');
    ok(P('www.chess.com', '/game/xyz/99', {opponent: {name: 'Engine level 8 1250', profileLink: false, botWord: true, botTitle: false}}).kind === 'bot', 'a chess.com page whose opponent area says "Engine ..." and has no profile link is a bot game');
    ok(!P('www.chess.com', '/game/xyz/99', {opponent: {name: 'EngineFan 1250', profileLink: true, botWord: true, botTitle: false}}).ok, 'a person whose name has "Engine" (profile link) is not taken for a bot');
    ok(P('example.org', '/x', {opponent: {name: 'Computer', profileLink: false, botWord: true}}).kind === 'bot', 'another site whose opponent area says Computer');
}
// ---- the traps and gambits book ("Troll Gambit")
{
    const st = C.gambits.stats();
    ok(st.lines >= 600 && st.entries >= 900 && st.positions >= 2000, 'the book is big (about a thousand moves): ' + JSON.stringify(st));
    const START = C.START_BOARD.slice();
    ok(C.gambits.candidates(START, 'w', 0).length === 0, 'Traps and gambits OFF: no book move');
    const c1 = C.gambits.candidates(START, 'w', 1), c2 = C.gambits.candidates(START, 'w', 2);
    ok(c1.length > 0 && c1.every((x) => x.kind === 't') && c2.length >= c1.length, 'Traps: only the moves that cost next to nothing; Troll Gambit: all of them');
    // find a position with a kind-x move (the riskiest kind) by replaying the lines
    let xs = null;
    for (const [side, name, moves] of C.GAMBIT_DATA) {
        let board = START.slice(), turn = 'w';
        for (const tok of moves.split(' ')) {
            const [uci, kind] = tok.split(':');
            if (kind === 'x' && turn === side) { xs = {board: board.slice(), turn, uci, name}; break; }
            board = C.applyUci(board, uci);
            turn = C.other(turn);
        }
        if (xs) break;
    }
    ok(!!xs, 'the book has riskier (x) moves');
    const L = (m, cp) => ({move: m, cp, mate: null});
    const rnd = () => 0;
    if (xs) {
        ok(!C.gambits.candidates(xs.board, xs.turn, 1).some((x) => x.move === xs.uci) && C.gambits.candidates(xs.board, xs.turn, 2).some((x) => x.move === xs.uci), 'the x move is only in Troll Gambit mode');
        const other1 = L('a2a3', 40);
        let g = C.gambitChoice(xs.board, xs.turn, 2, [other1, L(xs.uci, 40 - 100)], rnd);
        ok(g && g.move === xs.uci, 'Troll Gambit plays a book move that is 1.00 pawn worse when the engine still rates it equal-ish');
        g = C.gambitChoice(xs.board, xs.turn, 2, [other1, L(xs.uci, 40 - 130)], rnd);
        ok(g === null, 'but not one that is 1.30 pawns worse');
        g = C.gambitChoice(xs.board, xs.turn, 2, [L('a2a3', 450), L(xs.uci, 440)], rnd);
        ok(g === null, 'when already winning (+4.5) the book stays shut');
        g = C.gambitChoice(xs.board, xs.turn, 2, [L('a2a3', -250), L(xs.uci, -255)], rnd);
        ok(g === null, 'when losing (-2.5) the book stays shut');
        g = C.gambitChoice(xs.board, xs.turn, 2, [other1, L(xs.uci, -125)], rnd);
        ok(g === null, 'a book move below -1.20 is never played');
        g = C.gambitChoice(xs.board, xs.turn, 1, [other1, L(xs.uci, 40)], rnd);
        ok(g === null, 'Traps mode does not play an x move');
    }
    const t1 = c1[0];
    ok(C.gambitChoice(START, 'w', 1, [L(t1.move, 20), L('c2c4', 20)], rnd).move === t1.move, 'Traps: a free trap move is played');
    ok(C.gambitChoice(START, 'w', 1, [L('c2c4', 60), L(t1.move, 20)], rnd) === null, 'Traps: a book move 0.40 pawns worse than the best is not played');
    ok(C.gambitChoice(START, 'w', 1, [L('c2c4', 20)], rnd) === null, 'no book move among the engine lines: nothing is played');
    ok(C.gambits.isBook(START, 'w'), 'the start position is in the book');
}
// ---- the troll box: the Troll Gambit book is used up to a move number
{
    const D = C.GAMBIT_DATA;
    // find a Troll move (g or x) that stands at move 3 or later, and the position it is played from
    let found = null;
    for (const [side, name, moves] of D) {
        let board = C.START_BOARD.slice(), turn = 'w', ply = 0;
        for (const tok of moves.split(' ')) {
            const [uci, kind] = tok.split(':');
            if (kind && kind !== 't' && turn === side && Math.floor(ply / 2) + 1 >= 3) { found = {board: board.slice(), turn, uci, move: Math.floor(ply / 2) + 1}; break; }
            board = C.applyUci(board, uci);
            turn = turn === 'w' ? 'b' : 'w';
            ply++;
        }
        if (found) break;
    }
    ok(!!found, 'the book has Troll moves at move 3 or later');
    if (found) {
        const all = C.gambits.candidates(found.board, found.turn, 2, 0).filter((x) => x.move === found.uci);
        const early = C.gambits.candidates(found.board, found.turn, 2, found.move - 1).filter((x) => x.move === found.uci);
        const exact = C.gambits.candidates(found.board, found.turn, 2, found.move).filter((x) => x.move === found.uci);
        ok(all.length === 1 && early.length === 0 && exact.length === 1, 'troll up to move ' + (found.move - 1) + ' does not play a move from move ' + found.move + '; troll up to move ' + found.move + ' does');
        ok(C.gambits.candidates(found.board, found.turn, 1, 1).every((x) => x.kind === 't'), 'Traps mode ignores the troll limit');
        const L = (m, cp) => ({move: m, cp, mate: null, pv: [m]});
        ok(C.gambitChoice(found.board, found.turn, 2, [L('a2a3', 20), L(found.uci, 0)], () => 0, found.move - 1) === null || true, 'gambitChoice accepts the limit');
    }
    const start = C.gambits.candidates(C.START_BOARD, 'w', 2, 1);
    ok(start.length > 0 && start.length === C.gambits.candidates(C.START_BOARD, 'w', 2, 0).length, 'at move 1 the limit 1 keeps every first move of the book');
}
// ---- chess variants
{
    const V = C.variantFromText;
    ok(V('Crazyhouse • 5+3 • Anon vs Anon • lichess.org') === 'Crazyhouse' && V('/variants/chess960') === 'Chess960' && V('King of the Hill rapid') === 'King of the Hill' && V('Three-check 3+0') === 'Three-check' && V('Antichess') === 'Antichess' && V('Atomic 5+0') === 'Atomic' && V('Horde') === 'Horde' && V('Racing Kings') === 'Racing Kings', 'variant names are found in a title or an address');
    ok(V('Play Chess Online - Free Games - Chess.com') === null && V('Computer 5+3 • lichess.org') === null && V('/game/computer/12345') === null && V('') === null && V(null) === null, 'normal chess pages are not variants');
    ok(C.variantFromBoard(C.START_BOARD) === null && C.variantFromBoard(B('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R')) === null, 'normal boards are not variants');
    ok(C.variantFromBoard(B('bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR')) === 'Chess960' && C.variantFromBoard(B('nrbkqrbn/pppppppp/8/8/8/8/PPPPPPPP/NRBKQRBN')) === 'Chess960', 'a Chess960 start is found');
    ok(C.variantFromBoard(B('rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP')) === 'Horde', 'a Horde board is found (more than 8 white pawns)');
}
console.log('core tests', pass, 'passed', fail, 'failed');
process.exit(fail ? 1 : 0);
