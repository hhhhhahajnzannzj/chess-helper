// ==UserScript==
// @name         Chess Helper - best move on any chess website (no AI)
// @namespace    https://github.com/hhhhhahajnzannzj/chess-helper
// @version      2.3.0
// @description  Reads the board of the page (any chess website), finds the move with Stockfish 19 or Patricia 5.1 (Aggressive) in your browser and draws the boxes and the arrow on the board. Best / mid / worst boxes, move icons, Analysis game (review like the app, with Tricky), analysis settings like chess.com, traps and gambits (Troll Gambit with a move limit), Human-Like (plays below a stronger opponent), opponent prediction, block other squares, optional Auto move. The helper window opens by itself.
// @author       Chess Helper
// @license      GPL-3.0-or-later
// @match        *://*/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// @connect      cdn.jsdelivr.net
// @connect      unpkg.com
// @connect      raw.githubusercontent.com
// @connect      github.com
// @connect      lichess.org
// @downloadURL  https://raw.githubusercontent.com/hhhhhahajnzannzj/chess-helper/main/userscript/chess-helper.user.js
// @updateURL    https://raw.githubusercontent.com/hhhhhahajnzannzj/chess-helper/main/userscript/chess-helper.user.js
// ==/UserScript==

/*
 * Chess Helper for websites.
 *
 *  - It reads the pieces from the page itself (the web page's own board), so nothing is screenshotted and no AI is used. It works
 *    on chess.com and lichess.org and on other chess websites whose board is made of HTML/SVG pieces (not a canvas picture).
 *  - Stockfish 19 (lite, WebAssembly, one thread, the build Chess.com sponsors) and Patricia 5.1 (built for the browser from
 *    this project's repository) run IN YOUR BROWSER. They are downloaded once and kept in the browser.
 *  - On YOUR turn the blue boxes and the arrow show the move. After you play it, the helper waits for your opponent.
 *  - It never moves a piece for you and sends nothing about you anywhere. On a page without a chess board it does nothing.
 *
 * Fair play: use it for analysis, puzzles, practice and games against the computer. The big chess sites forbid engine help in
 * games against other people.  Stockfish.js is GPL-3.0 (c) the Stockfish developers and Chess.com, LLC; Patricia is MIT (c) Adam Kulju.
 */
(function () {
    'use strict';

    // ====================================================================== pure logic (also tested with Node)
    // Board = array of 64 characters, index 0 = a8 ... 63 = h1 (row 0 = rank 8). Upper case = White, lower case = Black, '.' = empty.
    const FILES = 'abcdefgh';
    const START_BOARD = 'rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR'.split('');
    const PIECE_NAMES = {p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King'};

    const idx = (file, rank) => (7 - rank) * 8 + file;                 // file 0..7 (a..h), rank 0..7 (1..8)
    const fileOf = (i) => i % 8;
    const rankOf = (i) => 7 - Math.floor(i / 8);
    const sqName = (i) => FILES[fileOf(i)] + (rankOf(i) + 1);
    const sqFromName = (s) => idx(FILES.indexOf(s[0]), Number(s[1]) - 1);
    const colorOf = (ch) => (ch === '.' ? null : (ch === ch.toUpperCase() ? 'w' : 'b'));
    const other = (c) => (c === 'w' ? 'b' : 'w');
    const sameBoard = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);

    /** Is the king of this colour attacked? (used to find out whose turn it is, and to refuse impossible boards) */
    function kingAttacked(board, color) {
        const king = color === 'w' ? 'K' : 'k';
        const k = board.indexOf(king);
        if (k < 0) return false;
        const kf = fileOf(k), kr = rankOf(k);
        const enemy = (ch, set) => ch !== '.' && colorOf(ch) !== color && set.indexOf(ch.toLowerCase()) >= 0;
        // pawns: a White king is attacked by Black pawns above it (rank + 1), a Black king by White pawns below it
        const pr = color === 'w' ? kr + 1 : kr - 1;
        for (const df of [-1, 1]) {
            const f = kf + df;
            if (f >= 0 && f < 8 && pr >= 0 && pr < 8 && enemy(board[idx(f, pr)], 'p')) return true;
        }
        for (const [df, dr] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) {
            const f = kf + df, r = kr + dr;
            if (f >= 0 && f < 8 && r >= 0 && r < 8 && enemy(board[idx(f, r)], 'n')) return true;
        }
        for (let df = -1; df <= 1; df++) {
            for (let dr = -1; dr <= 1; dr++) {
                if (!df && !dr) continue;
                const f = kf + df, r = kr + dr;
                if (f >= 0 && f < 8 && r >= 0 && r < 8 && enemy(board[idx(f, r)], 'k')) return true;
            }
        }
        const rays = [[1, 0, 'rq'], [-1, 0, 'rq'], [0, 1, 'rq'], [0, -1, 'rq'], [1, 1, 'bq'], [1, -1, 'bq'], [-1, 1, 'bq'], [-1, -1, 'bq']];
        for (const [df, dr, set] of rays) {
            let f = kf + df, r = kr + dr;
            while (f >= 0 && f < 8 && r >= 0 && r < 8) {
                const ch = board[idx(f, r)];
                if (ch !== '.') {
                    if (enemy(ch, set)) return true;
                    break;
                }
                f += df;
                r += dr;
            }
        }
        return false;
    }

    /** The colour of the pieces that ARRIVED on a square between two boards (= the side that just moved), or null when unclear. */
    function moverOf(prev, cur) {
        let w = false, b = false;
        for (let i = 0; i < 64; i++) {
            if (cur[i] !== '.' && cur[i] !== prev[i]) {
                if (colorOf(cur[i]) === 'w') w = true;
                else b = true;
            }
        }
        return w === b ? null : (w ? 'w' : 'b');
    }

    /** The colour that just moved according to the highlighted last-move squares (exactly one of them holds a piece), or null. */
    function moverFromLast(board, last) {
        if (!last || last.length !== 2) return null;
        const occupied = last.filter((i) => board[i] !== '.');
        return occupied.length === 1 ? colorOf(board[occupied[0]]) : null;
    }

    function boardIsSane(board) {
        let wk = 0, bk = 0, n = 0;
        for (const ch of board) {
            if (ch === 'K') wk++;
            else if (ch === 'k') bk++;
            if (ch !== '.') n++;
        }
        if (wk !== 1 || bk !== 1 || n > 32) return false;
        for (let f = 0; f < 8; f++) {
            for (const r of [0, 7]) {
                const ch = board[idx(f, r)];
                if (ch === 'P' || ch === 'p') return false;
            }
        }
        return true;
    }

    /**
     * Follows the game from board to board: whose turn it is, which castlings are still possible, the en passant square.
     * (a page shows pieces only, so this is worked out from what was seen.)
     */
    class PositionTracker {
        constructor() {
            this.reset();
        }

        reset() {
            this.prev = null;
            this.turn = null;
            this.turnGuessed = false;
            this.lost = {K: false, Q: false, k: false, q: false};
            this.ep = '-';
        }

        /**
         * The FEN of a position that is predicted (after `uci` was played from `board`): the same castling and en-passant fields that
         * observe() will produce when the page really shows it. Nothing is changed.
         */
        predictFen(board, uci, turn) {
            const after = applyUci(board, uci);
            const need = {K: [60, 'K', 63, 'R'], Q: [60, 'K', 56, 'R'], k: [4, 'k', 7, 'r'], q: [4, 'k', 0, 'r']};
            let rights = '';
            for (const key of ['K', 'Q', 'k', 'q']) {
                const [ki, kc, ri, rc] = need[key];
                if (!this.lost[key] && after[ki] === kc && after[ri] === rc) rights += key;
            }
            let ep = '-';
            const mv = parseUci(uci);
            if (mv) {
                const pc = after[mv.to];
                if ((pc === 'P' || pc === 'p') && fileOf(mv.from) === fileOf(mv.to) && Math.abs(rankOf(mv.from) - rankOf(mv.to)) === 2) {
                    if ((pc === 'P') === (turn === 'b')) ep = sqName(idx(fileOf(mv.from), (rankOf(mv.from) + rankOf(mv.to)) / 2));
                }
            }
            return {fen: boardToFen(after, turn, rights, ep), board: after};
        }

        /**
         * @param board  the 64 characters
         * @param last   indexes of the squares the page highlights as the last move (may be empty)
         * @param bottom the colour at the bottom of the screen ('w' or 'b')
         * @returns {fen, turn, turnGuessed} or null when the board is impossible
         */
        observe(board, last, bottom) {
            if (!boardIsSane(board)) return null;
            const atStart = sameBoard(board, START_BOARD);
            if (atStart) {
                this.reset();
                this.turn = 'w';
            } else if (this.prev && !sameBoard(this.prev, board)) {
                let changed = 0, before = 0, after = 0;
                for (let i = 0; i < 64; i++) {
                    if (this.prev[i] !== board[i]) changed++;
                    if (this.prev[i] !== '.') before++;
                    if (board[i] !== '.') after++;
                }
                if (changed > 4 || after > before) {            // a jump in the move list, a take-back or another game: forget the old castling memory
                    this.lost = {K: false, Q: false, k: false, q: false};
                    this.ep = '-';
                }
                const mover = moverOf(this.prev, board);
                this.turn = mover ? other(mover) : null;
                this.turnGuessed = false;
            }
            // the page's own "last move" squares are the best clue: the piece that stands on one of them has just moved
            const hint = moverFromLast(board, last);
            if (hint) {
                this.turn = other(hint);
                this.turnGuessed = false;
            }
            if (!this.turn) {
                this.turn = bottom || 'w';                      // no clue at all: assume it is the turn of the side at the bottom
                this.turnGuessed = true;
            }
            if (kingAttacked(board, other(this.turn))) {        // the side that is NOT to move cannot be in check: the turn was wrong
                if (kingAttacked(board, this.turn)) return null;
                this.turn = other(this.turn);
                this.turnGuessed = true;
            }
            // castling rights: gone for good as soon as a king or a rook was seen away from its home square
            const need = {K: [60, 'K', 63, 'R'], Q: [60, 'K', 56, 'R'], k: [4, 'k', 7, 'r'], q: [4, 'k', 0, 'r']};
            let rights = '';
            for (const key of ['K', 'Q', 'k', 'q']) {
                const [ki, kc, ri, rc] = need[key];
                if (board[ki] !== kc || board[ri] !== rc) this.lost[key] = true;
                if (!this.lost[key]) rights += key;
            }
            // en passant: the last move was a pawn that went two squares
            this.ep = '-';
            if (last && last.length === 2) {
                for (const [a, b] of [[last[0], last[1]], [last[1], last[0]]]) {
                    const pc = board[b];
                    if ((pc === 'P' || pc === 'p') && fileOf(a) === fileOf(b) && Math.abs(rankOf(a) - rankOf(b)) === 2 && board[a] === '.') {
                        const mid = idx(fileOf(a), (rankOf(a) + rankOf(b)) / 2);
                        if ((pc === 'P') === (this.turn === 'b')) this.ep = sqName(mid);
                    }
                }
            }
            this.prev = board.slice();
            return {fen: boardToFen(board, this.turn, rights, this.ep), turn: this.turn, turnGuessed: this.turnGuessed};
        }
    }

    /**
     * The move (UCI) that turns `prev` into `cur`, or null when it was not exactly one move (a jump, a take-back, another game).
     */
    function inferMove(prev, cur) {
        const mover = moverOf(prev, cur);
        if (!mover) return null;
        const froms = [], tos = [];
        for (let i = 0; i < 64; i++) {
            if (prev[i] !== '.' && colorOf(prev[i]) === mover && prev[i] !== cur[i]) froms.push(i);
            if (cur[i] !== '.' && colorOf(cur[i]) === mover && cur[i] !== prev[i]) tos.push(i);
        }
        for (const f of froms) {
            for (const t of tos) {
                if (f === t) continue;
                const pc = prev[f];
                let promo = '';
                if ((pc === 'P' || pc === 'p') && (rankOf(t) === 7 || rankOf(t) === 0) && cur[t].toLowerCase() !== 'p') promo = cur[t].toLowerCase();
                const uci = sqName(f) + sqName(t) + promo;
                if (sameBoard(applyUci(prev, uci), cur)) return uci;
            }
        }
        return null;
    }

    const PIECE_POINTS = {p: 1, n: 3, b: 3, r: 5, q: 9, k: 0};
    /** Material of one colour in pawns (for the "brilliant" check of the game review). */
    function materialOf(board, color) {
        let m = 0;
        for (const c of board) if (c !== '.' && colorOf(c) === color) m += PIECE_POINTS[c.toLowerCase()] || 0;
        return m;
    }

    function boardToFen(board, turn, rights, ep) {
        const rows = [];
        for (let r = 0; r < 8; r++) {
            let s = '', empty = 0;
            for (let f = 0; f < 8; f++) {
                const ch = board[r * 8 + f];
                if (ch === '.') {
                    empty++;
                } else {
                    if (empty) s += empty;
                    empty = 0;
                    s += ch;
                }
            }
            if (empty) s += empty;
            rows.push(s);
        }
        return rows.join('/') + ' ' + turn + ' ' + (rights || '-') + ' ' + (ep || '-') + ' 0 1';
    }

    /** "e2e4" / "e7e8q" -> {from, to, promo} */
    function parseUci(m) {
        if (!m || m.length < 4 || m === '(none)' || m === '0000') return null;
        return {from: sqFromName(m.slice(0, 2)), to: sqFromName(m.slice(2, 4)), promo: m[4] || ''};
    }

    function describeMove(board, mv) {
        const pc = board[mv.from];
        const name = PIECE_NAMES[(pc || 'p').toLowerCase()] || 'Piece';
        const take = board[mv.to] !== '.' ? ' takes' : ' to';
        return 'Move the ' + name + ' ' + sqName(mv.from) + take + ' ' + sqName(mv.to) + (mv.promo ? ' (becomes ' + (PIECE_NAMES[mv.promo] || mv.promo) + ')' : '');
    }

    function evalText(cp, mate, turn) {
        if (mate !== null && mate !== undefined) {
            const m = Math.abs(mate);
            return (mate > 0 ? 'Checkmate in ' : 'You get mated in ') + m + (m === 1 ? ' move' : ' moves');
        }
        if (cp === null || cp === undefined) return '';
        const v = cp / 100;
        return 'Eval ' + (v >= 0 ? '+' : '') + v.toFixed(2) + ' for the side to move';
    }

    /** Parses one UCI "info" line: {cp, mate, pv[]} or null */
    function parseInfo(line) {
        if (line.indexOf('info ') !== 0 || line.indexOf(' score ') < 0) return null;
        const t = line.split(/\s+/);
        const out = {cp: null, mate: null, pv: [], multipv: 1};
        for (let i = 0; i < t.length; i++) {
            if (t[i] === 'multipv') out.multipv = Number(t[i + 1]);
            else if (t[i] === 'cp') out.cp = Number(t[i + 1]);
            else if (t[i] === 'mate') out.mate = Number(t[i + 1]);
            else if (t[i] === 'pv') {
                out.pv = t.slice(i + 1);
                break;
            }
        }
        return out;
    }

    /** A move on a board: returns the new board (castling and en passant are handled). Used to rate moves, never to play them. */
    function applyUci(board, uci) {
        const mv = parseUci(uci);
        if (!mv) return board.slice();
        const b = board.slice();
        const pc = b[mv.from];
        const isPawn = pc === 'P' || pc === 'p', isKing = pc === 'K' || pc === 'k';
        if (isPawn && fileOf(mv.from) !== fileOf(mv.to) && b[mv.to] === '.') b[idx(fileOf(mv.to), rankOf(mv.from))] = '.';      // en passant
        if (isKing && Math.abs(fileOf(mv.to) - fileOf(mv.from)) === 2) {                                                         // castling: the rook jumps too
            const rank = rankOf(mv.from), kingSide = fileOf(mv.to) > fileOf(mv.from);
            b[idx(kingSide ? 5 : 3, rank)] = b[idx(kingSide ? 7 : 0, rank)];
            b[idx(kingSide ? 7 : 0, rank)] = '.';
        }
        b[mv.to] = mv.promo ? (colorOf(pc) === 'w' ? mv.promo.toUpperCase() : mv.promo.toLowerCase()) : pc;
        b[mv.from] = '.';
        return b;
    }

    /** How "natural" a move looks to a person: captures, castling, promotions and checks are a little more likely (see HumanLike). */
    function naturalness(board, uci) {
        let p = 1.0;
        try {
            const mv = parseUci(uci);
            if (!mv) return p;
            const pc = board[mv.from];
            const isPawn = pc === 'P' || pc === 'p';
            if (board[mv.to] !== '.' || (isPawn && fileOf(mv.from) !== fileOf(mv.to))) p *= 1.35;
            if ((pc === 'K' || pc === 'k') && Math.abs(fileOf(mv.to) - fileOf(mv.from)) === 2) p *= 1.2;
            if (mv.promo) p *= 1.3;
            if (kingAttacked(applyUci(board, uci), other(colorOf(pc)))) p *= 1.25;
        } catch (e) { /* a damaged move: no preference */ }
        return p;
    }


    // ====================================================================== Human-Like and "Type your elo" (a port of the app's HumanLike / Strength)
    const Rng = {
        gauss(rnd) {
            let u = 0, v = 0;
            while (u === 0) u = rnd();
            while (v === 0) v = rnd();
            return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
        }
    };
    const MATE_SCORE = 30000;
    const ACC = {TARGET: 77.5, LOW: 70, HIGH: 85, DEFAULT_ELO: 1500, ELO_MIN: 100, ELO_MAX: 3000, ELO_FULL: 2700};

    /** The score of an engine line in centipawns from the mover's view; a mate counts as +-(30000 - moves). */
    function lineScore(l) {
        if (l.mate !== null && l.mate !== undefined) return l.mate > 0 ? MATE_SCORE - l.mate : -MATE_SCORE + Math.abs(l.mate);
        return l.cp === null || l.cp === undefined ? 0 : l.cp;
    }

    /** Lichess win chance (0..100) of a score in centipawns. */
    function winPct(cp) {
        const c = Math.max(-1500, Math.min(1500, cp));
        return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
    }

    /** Lichess accuracy (0..100) of a move that lost this many points of win chance. */
    function moveAccuracy(winLoss) {
        const a = 103.1668 * Math.exp(-0.04354 * Math.max(0, winLoss)) - 3.1669;
        return Math.max(0, Math.min(100, a));
    }

    /**
     * How much a Human-Like slip may cost. The accuracy is only given away when the game is already clearly won: in an equal or a worse
     * position every move is played (almost) as well as it can be, so a piece is never thrown away. Win chances are in percent points.
     */
    function safeLimits(elo, bestWin, bestCp) {
        const k = elo <= 1000 ? 1.0 : elo >= 2400 ? 0.7 : 1.0 - 0.3 * (elo - 1000) / 1400;      // a stronger rating slips a little less
        let cap, floor;
        if (bestWin >= 85) { cap = 16; floor = 72; }
        else if (bestWin >= 75) { cap = 11; floor = 64; }
        else if (bestWin >= 60) { cap = 7; floor = 0; }
        else if (bestWin >= 45) { cap = 4.5; floor = 0; }
        else { cap = 2.5; floor = 0; }
        return {cap: cap * k, floor, cp: bestCp > 500 ? 250 : 120};
    }

    function clampElo(e) {
        return Math.max(ACC.ELO_MIN, Math.min(ACC.ELO_MAX, e));
    }

    /** The noise (centipawns) the typed elo adds to every move's score. */
    function sigmaOf(elo) {
        if (elo >= ACC.ELO_FULL) return 0;
        return 12 + 380 * Math.exp(-(elo - 400) / 520.0);
    }

    function randomChance(elo) {
        if (elo >= 1000) return 0;
        return Math.max(0, (1000 - elo) / 600.0 * 0.30);
    }

    function lossCap(elo) {
        if (elo <= 600) return 75;
        if (elo >= 2600) return 24;
        const t = [[600, 75], [1000, 62], [1400, 48], [1800, 38], [2200, 30], [2600, 24]];
        for (let i = 1; i < t.length; i++) {
            if (elo <= t[i][0]) {
                const f = (elo - t[i - 1][0]) / (t[i][0] - t[i - 1][0]);
                return t[i - 1][1] + f * (t[i][1] - t[i - 1][1]);
            }
        }
        return 24;
    }

    function blurOf(elo) {
        return Math.max(0.5, sigmaOf(Math.min(elo, ACC.ELO_FULL)) / 22.0);
    }

    /** Remembers the accuracy of the moves chosen so far in this game. */
    class Meter {
        constructor() {
            this.reset();
        }

        reset() {
            this.sum = 0;
            this.n = 0;
            this.target = ACC.LOW + 1 + Math.random() * 6;                            // every game has its own form (71..77 % aimed; what is reached is a little higher), so it does not always end at the same number
        }

        add(a) {
            this.sum += a;
            this.n++;
        }

        mean() {
            return this.n === 0 ? (this.target || ACC.TARGET) : this.sum / this.n;
        }
    }

    /**
     * "Type your elo" alone (Human-Like OFF): a noisy pick, the lower the elo the bigger the noise.
     * @param cands [{move, cp, mate}] best first
     * @returns index into cands
     */
    function strengthPick(cands, elo, rnd) {
        const n = cands.length;
        if (n <= 1 || elo >= ACC.ELO_FULL) return 0;
        const sc = cands.map(lineScore);
        if (sc[0] >= MATE_SCORE - 1) return 0;                          // a mate in one is always played
        const rc = randomChance(elo);
        if (rc > 0 && rnd() < rc) {
            const i = Math.floor(rnd() * n);
            if (sc[i] > -MATE_SCORE + 200) return i;
        }
        const sg = sigmaOf(elo), cap = elo < 1600 ? 1500 : 3000;
        let best = 0, bestV = -1e18;
        for (let i = 0; i < n; i++) {
            const s = Math.max(-cap, Math.min(cap, sc[i]));
            const v = s + Rng.gauss(rnd) * sg;
            if (v > bestV) {
                bestV = v;
                best = i;
            }
        }
        return best;
    }

    /** The expected accuracy when a move is picked with the weight prior * exp(-slip * beta) (a negative beta even prefers the bigger slips). */
    function expectedAcc(ok, seen, prior, acc, beta) {
        let s = 0, a = 0;
        for (let i = 0; i < ok.length; i++) {
            if (!ok[i]) continue;
            const w = prior[i] * Math.exp(-seen[i] * beta);
            s += w;
            a += w * acc[i];
        }
        return s <= 0 ? 100 : a / s;
    }

    /**
     * Human-Like: picks a move that a person of this elo could play, and keeps the accuracy of the whole game between 70 and 85 %.
     * @param board  the 64-character board (to know captures and checks)
     * @param cands  [{move, cp, mate}] best first (the engine's MultiPV lines)
     * @param elo    the typed elo (0 = none typed: the default profile is used)
     * @param meter  accuracy of this game so far (read only here)
     * @param boost  optional function(move) -> factor that makes a move more likely (Aggressive uses it)
     * @returns {index, accuracy}
     */
    function humanPick(board, cands, elo, meter, rnd, boost) {
        const n = cands.length;
        if (n <= 1) return {index: 0, accuracy: 100};
        const e = elo <= 0 ? ACC.DEFAULT_ELO : clampElo(elo);
        const sc = cands.map(lineScore);
        if (sc[0] >= MATE_SCORE - 1) return {index: 0, accuracy: 100};
        const best = winPct(sc[0]);
        const loss = [], acc = [], seen = [], prior = [], ok = [];
        const bl = blurOf(e);
        const safe = safeLimits(e, best, sc[0]);
        let okCount = 0;
        for (let i = 0; i < n; i++) {
            loss[i] = Math.max(0, best - winPct(sc[i]));
            acc[i] = moveAccuracy(loss[i]);
            // a slip is allowed only when it keeps the game: small win-chance loss, no real material loss, never a mate against us
            ok[i] = i === 0 || (loss[i] <= safe.cap && winPct(sc[i]) >= safe.floor && sc[0] - sc[i] <= safe.cp && sc[i] > -MATE_SCORE + 200);
            if (ok[i]) okCount++;
            seen[i] = Math.max(0, loss[i] + (i === 0 ? 0 : Rng.gauss(rnd) * bl));
            prior[i] = naturalness(board, cands[i].move) * (boost ? boost(cands[i].move) : 1);
        }
        if (okCount < 2) return {index: 0, accuracy: acc[0]};
        const gain = Math.min(8.0, 0.15 * meter.n);
        const tgt = meter.target || ACC.TARGET;
        let steer = tgt + gain * (tgt - meter.mean());                        // behind the target: play more accurately
        steer = Math.max(52, Math.min(99.5, steer));                         // only a short correction goes low: the target of the game itself is 74-81 %
        // find the weight that gives the wanted accuracy (the accuracy grows with beta)
        const BMIN = -0.3, BMAX = 4;
        let beta;
        if (steer >= expectedAcc(ok, seen, prior, acc, BMAX)) beta = BMAX;
        else if (steer <= expectedAcc(ok, seen, prior, acc, BMIN)) beta = BMIN;
        else {
            let lo = BMIN, hi = BMAX;
            for (let k = 0; k < 45; k++) {
                const mid = (lo + hi) / 2;
                if (expectedAcc(ok, seen, prior, acc, mid) < steer) lo = mid;
                else hi = mid;
            }
            beta = (lo + hi) / 2;
        }
        let total = 0;
        const w = [];
        for (let i = 0; i < n; i++) {
            w[i] = ok[i] ? prior[i] * Math.exp(-seen[i] * beta) : 0;
            total += w[i];
        }
        let pick = 0;
        if (total > 0) {
            let x = rnd() * total;
            for (let i = 0; i < n; i++) {
                x -= w[i];
                if (x <= 0 && w[i] > 0) {
                    pick = i;
                    break;
                }
            }
        }
        return {index: pick, accuracy: acc[pick]};
    }


    // ====================================================================== reading the board from the page
    function visible(rect) {
        return rect.width >= 120 && rect.height >= 120 && rect.bottom > 0 && rect.right > 0;
    }

    function readChessCom() {
        const el = document.querySelector('wc-chess-board, chess-board');
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        if (!visible(rect)) return null;
        const board = new Array(64).fill('.');
        let count = 0;
        for (const p of el.querySelectorAll('.piece')) {
            let code = null, sq = null;
            for (const c of p.classList) {
                if (/^[wb][pnbrqk]$/.test(c)) code = c;
                else {
                    const m = /^square-([1-8])([1-8])$/.exec(c);
                    if (m) sq = [Number(m[1]) - 1, Number(m[2]) - 1];
                }
            }
            if (!code || !sq) continue;
            board[idx(sq[0], sq[1])] = code[0] === 'w' ? code[1].toUpperCase() : code[1];
            count++;
        }
        if (count < 2) return null;
        const last = [];
        for (const h of el.querySelectorAll('.highlight')) {
            for (const c of h.classList) {
                const m = /^square-([1-8])([1-8])$/.exec(c);
                if (m) last.push(idx(Number(m[1]) - 1, Number(m[2]) - 1));
            }
        }
        const flipped = el.classList.contains('flipped');
        return {board, last: last.length === 2 ? last : [], bottom: flipped ? 'b' : 'w', flipped, el, rect, kind: 'chess.com'};
    }

    function readLichess() {
        let cb = document.querySelector('.main-board cg-board');
        if (!cb) {
            let best = null, bw = 0;
            for (const c of document.querySelectorAll('cg-board')) {
                const w = c.getBoundingClientRect().width;
                if (w > bw) {
                    bw = w;
                    best = c;
                }
            }
            cb = best;
        }
        if (!cb) return null;
        const rect = cb.getBoundingClientRect();
        if (!visible(rect)) return null;
        const wrap = cb.closest('.cg-wrap');
        const flipped = !!(wrap && wrap.classList.contains('orientation-black'));
        const cw = rect.width / 8, chh = rect.height / 8;
        const toIdx = (el) => {
            const r = el.getBoundingClientRect();
            const c = Math.floor((r.left + r.width / 2 - rect.left) / cw);
            const rw = Math.floor((r.top + r.height / 2 - rect.top) / chh);
            if (c < 0 || c > 7 || rw < 0 || rw > 7) return -1;
            return flipped ? (7 - rw) * 8 + (7 - c) : rw * 8 + c;
        };
        const board = new Array(64).fill('.');
        const roles = {pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k'};
        let count = 0;
        for (const p of cb.querySelectorAll('piece')) {
            const cl = p.classList;
            if (cl.contains('ghost') || cl.contains('dragging') || cl.contains('anim') || cl.contains('fading')) return null;   // a piece is moving: wait
            const white = cl.contains('white'), black = cl.contains('black');
            let role = null;
            for (const c of cl) if (roles[c]) role = roles[c];
            if (!role || white === black) continue;
            const i = toIdx(p);
            if (i < 0) continue;
            board[i] = white ? role.toUpperCase() : role;
            count++;
        }
        if (count < 2) return null;
        const last = [];
        for (const s of cb.querySelectorAll('square.last-move')) {
            const i = toIdx(s);
            if (i >= 0) last.push(i);
        }
        return {board, last: last.length === 2 ? last : [], bottom: flipped ? 'b' : 'w', flipped, el: cb, rect, kind: 'lichess'};
    }

    // ---- any other chess website: find the pieces by what the page says about them, then lay them on an 8 x 8 grid
    const PIECE_SELECTOR = [
        '[data-piece]', '[data-pc]', '[data-figure]', '[data-chess-piece]', '[data-role]', 'piece', 'chess-piece', 'img[alt]', 'img[src]',
        '[class*="piece" i]', '[class*="figure" i]', '[class*="chessman" i]', '[class*="pawn" i]', '[class*="knight" i]',
        '[class*="bishop" i]', '[class*="rook" i]', '[class*="queen" i]', '[class*="king" i]',
        '.wp,.wn,.wb,.wr,.wq,.wk,.bp,.bn,.bb,.br,.bq,.bk', 'svg[aria-label]', '[aria-label*="pawn" i],[aria-label*="knight" i],[aria-label*="bishop" i],[aria-label*="rook" i],[aria-label*="queen" i],[aria-label*="king" i]'
    ].join(',');
    const GLYPHS = {'♔': 'K', '♕': 'Q', '♖': 'R', '♗': 'B', '♘': 'N', '♙': 'P', '♚': 'k', '♛': 'q', '♜': 'r', '♝': 'b', '♞': 'n', '♟': 'p'};
    const WORD_TYPE = {pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k', horse: 'n'};

    /** "wP", "white-knight", "Chess_qdt45.svg", "bk", "P" ... -> 'P' (White pawn) / 'n' (Black knight), or null */
    function pieceFromText(str) {
        if (!str) return null;
        const s = String(str);
        if (s.length > 160) return null;
        let m = /(^|[\s\/_.\-:])(white|black|light|dark)[\s_\-]?(pawn|knight|bishop|rook|queen|king)(?![a-z])/i.exec(s)
            || /(^|[\s\/_.\-:])(pawn|knight|bishop|rook|queen|king)[\s_\-]?(white|black)(?![a-z])/i.exec(s);
        if (m) {
            const a = m[2].toLowerCase(), b = m[3].toLowerCase();
            const colorWord = WORD_TYPE[a] ? b : a, typeWord = WORD_TYPE[a] ? a : b;
            const white = colorWord === 'white' || colorWord === 'light';
            const t = WORD_TYPE[typeWord];
            return white ? t.toUpperCase() : t;
        }
        m = /Chess_([kqrbnp])([ld])t\d*/i.exec(s);                                                  // the Wikipedia piece set
        if (m) return m[2].toLowerCase() === 'l' ? m[1].toUpperCase() : m[1].toLowerCase();
        m = /(^|[\s\/_.\-:])([wb])[\s_\-]?([pnbrqk])(?![a-z])/i.exec(s);                          // wP, w-p, bK, piece-wn
        if (m && (m[2] === m[2].toLowerCase() || m[3] === m[3].toUpperCase() || /^[WB][PNBRQK]$/.test(m[2] + m[3]))) {
            return m[2].toLowerCase() === 'w' ? m[3].toUpperCase() : m[3].toLowerCase();
        }
        m = /^[\s]*([pnbrqkPNBRQK])[\s]*$/.exec(s);                                                  // a FEN letter on its own
        if (m) return m[1];
        return null;
    }

    function pieceOfElement(el) {
        const attrs = ['data-piece', 'data-pc', 'data-figure', 'data-chess-piece', 'data-role', 'aria-label', 'alt', 'title'];
        const role = el.getAttribute && el.getAttribute('data-role');
        const colorAttr = el.getAttribute && (el.getAttribute('data-color') || el.getAttribute('data-side') || el.getAttribute('data-player'));
        if (role && colorAttr) {
            const t = WORD_TYPE[String(role).toLowerCase()] || (/^[pnbrqk]$/i.test(role) ? role.toLowerCase() : null);
            const c = String(colorAttr).toLowerCase();
            if (t && (c === 'white' || c === 'w' || c === 'black' || c === 'b')) return c[0] === 'w' ? t.toUpperCase() : t;
        }
        for (const a of attrs) {
            const v = el.getAttribute && el.getAttribute(a);
            const p = v ? pieceFromText(v) : null;
            if (p) return p;
        }
        let cls = '';
        if (typeof el.className === 'string') cls = el.className;
        else if (el.className && typeof el.className.baseVal === 'string') cls = el.className.baseVal;
        if (cls) {
            for (const tok of cls.split(/\s+/)) {
                const p = pieceFromText(tok);
                if (p && tok.length > 1) return p;
            }
            const p2 = pieceFromText(cls.replace(/\s+/g, ' '));
            if (p2 && /piece|figure|chessman/i.test(cls)) return p2;
        }
        const src = el.currentSrc || (el.getAttribute && (el.getAttribute('src') || el.getAttribute('href') || el.getAttribute('xlink:href')));
        if (src) {
            const file = String(src).split('?')[0].split('#')[0].split('/').slice(-2).join('/');
            const p = pieceFromText(file);
            if (p) return p;
        }
        try {
            const bg = getComputedStyle(el).backgroundImage;
            if (bg && bg !== 'none') {
                const mm = /url\(["']?([^"')]+)/.exec(bg);
                if (mm) {
                    const p = pieceFromText(mm[1].split('?')[0].split('/').slice(-2).join('/'));
                    if (p) return p;
                }
            }
        } catch (e) { /* ignore */ }
        const txt = el.children && el.children.length === 0 ? (el.textContent || '').trim() : '';
        if (txt.length === 1 && GLYPHS[txt]) return GLYPHS[txt];
        return null;
    }

    const genericState = {container: null, flipMemory: null};

    function squareish(r) {
        return r.width >= 120 && Math.abs(r.width - r.height) <= Math.max(6, r.width * 0.04);
    }

    function genericCandidates(root) {
        const out = [];
        let list;
        try {
            list = root.querySelectorAll(PIECE_SELECTOR);
        } catch (e) {
            return out;
        }
        let looked = 0;
        for (const el of list) {
            if (++looked > 700) break;                                              // a huge page: look at the first few hundred matches only
            const r = el.getBoundingClientRect();
            if (r.width < 12 || r.height < 12 || r.width > 260 || r.height > 260) continue;
            const ratio = r.width / r.height;
            if (ratio < 0.6 || ratio > 1.6) continue;
            if (r.bottom <= 0 || r.right <= 0) continue;
            const pc = pieceOfElement(el);
            if (!pc) continue;
            out.push({el, rect: r, pc});
        }
        // text glyph boards (a table of unicode pieces) when nothing else was found
        if (out.length < 4) {
            try {
                const walker = document.createTreeWalker(root === document ? document.body : root, NodeFilter.SHOW_TEXT);
                let n, seen = 0;
                while ((n = walker.nextNode()) && seen < 400) {
                    const t = n.nodeValue && n.nodeValue.trim();
                    if (t && t.length === 1 && GLYPHS[t] && n.parentElement) {
                        const el = n.parentElement, r = el.getBoundingClientRect();
                        if (r.width >= 12 && r.height >= 12) out.push({el, rect: r, pc: GLYPHS[t]});
                        seen++;
                    }
                }
            } catch (e) { /* ignore */ }
        }
        return out;
    }

    /** The smallest near-square element that holds most of the pieces = the board. */
    function findBoardContainer(cands) {
        const score = new Map();
        for (const c of cands) {
            let a = c.el.parentElement, depth = 0;
            while (a && depth < 8) {
                const r = a.getBoundingClientRect();
                if (squareish(r) && r.width <= 1400) score.set(a, (score.get(a) || 0) + 1);
                a = a.parentElement;
                depth++;
            }
        }
        let best = null, bestCount = 0;
        for (const [el, n] of score) {
            if (n > bestCount || (n === bestCount && best && el.getBoundingClientRect().width < best.getBoundingClientRect().width)) {
                best = el;
                bestCount = n;
            }
        }
        return bestCount >= 2 ? best : null;
    }

    const FLIP_RE = /(^|[\s_\-])(flipped|is-flipped|flip|reversed|rotated|orientation[\s_\-]?black|black[\s_\-]?(bottom|side|orientation|perspective)|bottom[\s_\-]?black|player[\s_\-]?black|view[\s_\-]?black)($|[\s_\-])/i;

    function orientationHints(container) {
        let a = container, d = 0;
        while (a && d < 5) {
            const cls = typeof a.className === 'string' ? a.className : '';
            if (FLIP_RE.test(cls)) return true;
            for (const name of ['data-orientation', 'orientation', 'data-flipped', 'data-flip', 'data-side', 'data-perspective', 'data-color']) {
                const v = a.getAttribute && a.getAttribute(name);
                if (v !== null && v !== undefined && /^(black|b|true|1|flipped|reversed)$/i.test(String(v))) return true;
            }
            a = a.parentElement;
            d++;
        }
        return false;
    }

    /** true when the files run h..a / ranks 1..8 downwards (from the coordinate labels), false for the normal view, null when there are none */
    function orientationFromLabels(container, rect) {
        const found = {};
        const pad = rect.width * 0.12;
        const area = container.parentElement || container;
        let list;
        try {
            list = area.querySelectorAll('*');
        } catch (e) {
            return null;
        }
        let n = 0;
        for (const el of list) {
            if (++n > 700) break;
            if (el.children.length > 0) continue;
            const t = (el.textContent || '').trim();
            if (!/^([1-8]|[a-h])$/.test(t)) continue;
            const r = el.getBoundingClientRect();
            if (r.left < rect.left - pad || r.right > rect.right + pad || r.top < rect.top - pad || r.bottom > rect.bottom + pad) continue;
            if (!(t in found)) found[t] = {x: r.left + r.width / 2, y: r.top + r.height / 2};
        }
        if (found['1'] && found['8'] && Math.abs(found['1'].y - found['8'].y) > rect.height * 0.4) return found['1'].y < found['8'].y;
        if (found['a'] && found['h'] && Math.abs(found['a'].x - found['h'].x) > rect.width * 0.4) return found['a'].x > found['h'].x;
        return null;
    }

    function lastMoveCells(container, rect, cell, toIdx, exclude) {
        const cells = new Set();
        let list;
        try {
            list = container.querySelectorAll('[class*="last" i],[class*="highlight" i],[class*="hl" i],[class*="from" i],[class*="move" i],[class*="mark" i]');
        } catch (e) {
            return [];
        }
        let n = 0;
        for (const el of list) {
            if (++n > 300) break;
            if (exclude.has(el)) continue;
            const r = el.getBoundingClientRect();
            if (r.width < cell * 0.8 || r.width > cell * 1.25 || r.height < cell * 0.8 || r.height > cell * 1.25) continue;
            const cls = typeof el.className === 'string' ? el.className : '';
            if (!/(last|high|hl|from|to\b|move|mark)/i.test(cls)) continue;
            const i = toIdx(r);
            if (i >= 0) cells.add(i);
        }
        return cells.size === 2 ? Array.from(cells) : [];
    }

    function readGeneric() {
        let cands;
        const cached = genericState.container;
        if (cached && cached.isConnected) {
            cands = genericCandidates(cached);
            if (cands.length < 2) {
                genericState.container = null;
                return null;
            }
        } else {
            genericState.container = null;
            cands = genericCandidates(document);
            if (cands.length < 4) return null;
        }
        const container = cached && cached.isConnected ? cached : findBoardContainer(cands);
        if (!container) return null;
        const rect = container.getBoundingClientRect();
        if (!squareish(rect)) {
            genericState.container = null;
            return null;
        }
        genericState.container = container;
        const cell = rect.width / 8;
        // 1) place every piece on a cell; refuse while one is between two cells (a move animation) or two pieces share a cell
        const grid = new Array(64).fill(null);
        let count = 0, wSum = 0, wN = 0, bSum = 0, bN = 0;
        const pieceEls = new Set();
        for (const c of cands) {
            if (!container.contains(c.el)) continue;
            const cx = c.rect.left + c.rect.width / 2, cy = c.rect.top + c.rect.height / 2;
            const col = Math.floor((cx - rect.left) / cell), row = Math.floor((cy - rect.top) / cell);
            if (col < 0 || col > 7 || row < 0 || row > 7) continue;
            const dx = (cx - rect.left) / cell - col - 0.5, dy = (cy - rect.top) / cell - row - 0.5;
            if (Math.abs(dx) > 0.3 || Math.abs(dy) > 0.3) return null;               // still moving
            const at = row * 8 + col;
            if (grid[at] && grid[at] !== c.pc) return null;                           // two different pieces on one square: a ghost or an animation
            if (!grid[at]) {
                grid[at] = c.pc;
                count++;
                if (c.pc === c.pc.toUpperCase()) { wSum += row; wN++; } else { bSum += row; bN++; }
            }
            pieceEls.add(c.el);
        }
        if (count < 2) return null;
        // 2) which colour is at the bottom?
        let flipped = orientationFromLabels(container, rect);
        if (flipped === null) {
            if (orientationHints(container)) flipped = true;
            else if (wN && bN) {
                const diff = wSum / wN - bSum / bN;                                       // White pieces sit lower on the screen (bigger row number) in the normal view
                if (Math.abs(diff) >= 1.0 || genericState.flipMemory === null) {
                    genericState.flipMemory = diff < 0;
                }
                flipped = genericState.flipMemory;
            } else {
                flipped = genericState.flipMemory === null ? false : genericState.flipMemory;
            }
        } else {
            genericState.flipMemory = flipped;
        }
        const board = new Array(64).fill('.');
        for (let at = 0; at < 64; at++) {
            if (!grid[at]) continue;
            board[flipped ? 63 - at : at] = grid[at];
        }
        const toIdx = (r) => {
            const col = Math.floor((r.left + r.width / 2 - rect.left) / cell), row = Math.floor((r.top + r.height / 2 - rect.top) / cell);
            if (col < 0 || col > 7 || row < 0 || row > 7) return -1;
            return flipped ? 63 - (row * 8 + col) : row * 8 + col;
        };
        const last = lastMoveCells(container, rect, cell, toIdx, pieceEls);
        return {board, last, bottom: flipped ? 'b' : 'w', flipped, el: container, rect, kind: 'generic'};
    }

    function readBoard() {
        const h = location.hostname;
        try {
            let rd = null;
            if (h.endsWith('chess.com')) rd = readChessCom();
            else if (h.endsWith('lichess.org')) rd = readLichess();
            if (rd) return rd;
            return readGeneric();
        } catch (e) { /* the page changed under us: try again on the next look */ }
        return null;
    }


    // ====================================================================== what the page shows besides the board: ratings, clocks, the result of the game
    /** "8:02" / "0:09.4" / "1:02:03" / "09.4" -> seconds, or null. */
    function parseClockText(text) {
        const t = String(text || '').trim();
        let m = /^(\d{1,2}):(\d{2}):(\d{2})(?:[.,](\d))?$/.exec(t);
        if (m) return +m[1] * 3600 + +m[2] * 60 + +m[3] + (m[4] ? +m[4] / 10 : 0);
        m = /^(\d{1,3}):(\d{2})(?:[.,](\d{1,2}))?$/.exec(t);
        if (m) return +m[1] * 60 + +m[2] + (m[3] ? +('0.' + m[3]) : 0);
        m = /^(\d{1,2})[.,](\d)$/.exec(t);
        if (m) return +m[1] + +m[2] / 10;
        return null;
    }

    /** "(1319)" / "1319" / "1319?" / "1319 ▲" -> 1319, or null (only 100..3500 counts as a rating). */
    function parseRatingText(text) {
        const t = String(text || '').trim();
        if (t.length > 14) return null;
        const m = /^\(?\s*(\d{3,4})\s*\)?[?+*\s▲▼↑↓+-]*\d{0,3}$/.exec(t);
        if (!m) return null;
        const n = +m[1];
        return n >= 100 && n <= 3500 ? n : null;
    }

    /**
     * The result of the game from the text of a "game over" box (English and Indonesian words).
     * @returns {how, winner} or null. winner: 'me' | 'opp' | 'w' | 'b' | 'draw' | null (unknown); how: checkmate | resign | timeout | draw | abandon | over
     */
    function classifyResultText(text) {
        const t = String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
        if (!t || t.length > 600) return null;
        if (/(offer|offered|tawar|tawaran)/.test(t) && !/(drawn|game (is )?a draw|agreed|disepakati|berakhir seri)/.test(t)) return null;
        let how = null, winner = null;
        const has = (re) => re.test(t);
        if (has(/checkmate|skakmat|skak mat|mated/)) how = 'checkmate';
        if (has(/ran out of time|on time|time ?out|out of time|waktu habis|kehabisan waktu|habis waktu/)) how = how || 'timeout';
        if (has(/resign|menyerah|gave up/)) how = 'resign';
        if (has(/abandon|aborted|ditinggalkan|dibatalkan/)) how = how || 'abandon';
        if (has(/\bdraw(n)?\b|stalemate|repetition|insufficient|\bseri\b|remis|kebuntuan|fifty|50[- ]move/)) {
            how = how && how !== 'abandon' ? how : 'draw';
            if (how === 'draw') winner = 'draw';
        }
        if (winner !== 'draw') {
            if (has(/opponent (has )?resigned|lawan (telah )?menyerah|your opponent (has )?(left|abandon)/)) winner = 'me';
            else if (has(/you (have )?resigned|anda (telah )?menyerah|kamu (telah )?menyerah/)) winner = 'opp';
            else if (has(/you (won|win)\b|you are victorious|you have won|anda menang|kamu menang|anda memenangkan/)) winner = 'me';
            else if (has(/you (lost|lose)\b|you were checkmated|anda kalah|kamu kalah|you ran out of time|you have lost/)) winner = 'opp';
            else if (has(/white (is )?victorious|white (won|wins)|putih menang|1-0/)) winner = 'w';
            else if (has(/black (is )?victorious|black (won|wins)|hitam menang|0-1/)) winner = 'b';
            else if (has(/white resigned|putih menyerah|white ran out|white left/)) winner = 'b';
            else if (has(/black resigned|hitam menyerah|black ran out|black left/)) winner = 'w';
            else if (has(/\bwon\b|\bwins\b|victor|menang/)) winner = null;
        }
        if (!how && !winner) return null;
        return {how: how || 'over', winner};
    }

    const _visible = (e) => {
        const r = e.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return null;
        try {
            const cs = getComputedStyle(e);
            if (cs.display === 'none' || cs.visibility === 'hidden') return null;
        } catch (err) { /* keep it */ }
        return r;
    };

    /**
     * Numbers next to the board. `rd.el` is the board element. Returns the value of the player at the bottom and the one at the top
     * (null when not found). `pick` turns an element's text into a number or null.
     */
    function _pagePair(rd, selector, pick) {
        const b = rd.el.getBoundingClientRect();
        const cy = (b.top + b.bottom) / 2;
        let bottom = null, top = null, bd = 1e9, td = 1e9;
        let nodes;
        try { nodes = document.querySelectorAll(selector); } catch (e) { return {bottom: null, top: null}; }
        for (const e of nodes) {
            if (e.children.length > 4) continue;
            const text = e.textContent;
            if (!text || text.length > 16) continue;
            const v = pick(text);
            if (v === null) continue;
            const r = _visible(e);
            if (!r) continue;
            const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
            if (x < b.left - 120 || x > b.right + 520) continue;
            if (y >= cy) {
                const d = Math.abs(y - b.bottom);
                if (y <= b.bottom + 200 && d < bd) { bd = d; bottom = v; }
            } else {
                const d = Math.abs(y - b.top);
                if (y >= b.top - 200 && d < td) { td = d; top = v; }
            }
        }
        return {bottom, top};
    }

    /** {me, opp}: the ratings of the two players; "me" is the side the helper plays. */
    function readRatings(rd, meAtBottom) {
        const p = _pagePair(rd, '[class*="rating" i], [data-cy*="rating" i], rating, [class*="tagline" i] span, [class*="user-link" i] + *', parseRatingText);
        return meAtBottom ? {me: p.bottom, opp: p.top} : {me: p.top, opp: p.bottom};
    }

    /** {me, opp}: the seconds left on the two clocks (null when the page shows no clock). */
    function readClocks(rd, meAtBottom) {
        const p = _pagePair(rd, '[class*="clock" i], [data-cy*="clock" i], [class*="timer" i], time, [class*="time" i]', parseClockText);
        return meAtBottom ? {me: p.bottom, opp: p.top} : {me: p.top, opp: p.bottom};
    }

    /** The result box of the page, when the game is over: {how, winner, text} or null. */
    function readResult() {
        let nodes;
        try {
            nodes = document.querySelectorAll('[class*="game-over" i], [class*="gameover" i], [class*="game-result" i], [data-cy*="game-over" i], [class*="board-modal" i], [class*="result" i], .status, [role="dialog"], [class*="modal" i]');
        } catch (e) { return null; }
        let n = 0;
        for (const e of nodes) {
            if (++n > 80) break;
            const text = e.innerText;
            if (!text || text.length > 500) continue;
            if (!_visible(e)) continue;
            const c = classifyResultText(text);
            if (c) return Object.assign({text: text.replace(/\s+/g, ' ').trim().slice(0, 120)}, c);
        }
        return null;
    }

    // ====================================================================== chess variants (the engine only knows normal chess)
    const VARIANT_WORDS = [[/crazyhouse|bughouse|chess ?house/i, 'Crazyhouse'], [/chess ?960|fischer ?random|freestyle chess/i, 'Chess960'], [/king of the hill/i, 'King of the Hill'],
        [/three[- ]check|3[- ]check/i, 'Three-check'], [/anti-?chess|losing chess|suicide chess/i, 'Antichess'], [/\batomic\b/i, 'Atomic'], [/\bhorde\b/i, 'Horde'], [/racing kings/i, 'Racing Kings']];
    /** The variant named in a page title, an address or a game headline, or null. */
    function variantFromText(text) {
        const t = String(text || '');
        for (const [re, name] of VARIANT_WORDS) if (re.test(t)) return name;
        return null;
    }
    /** The variant a board position gives away, or null: a Horde board (more than 8 white pawns) or a Chess960 start (the usual pieces on the first rows, but not in the usual order). */
    function variantFromBoard(board) {
        let wp = 0;
        for (const c of board) if (c === 'P') wp++;
        if (wp > 8) return 'Horde';
        const row = (r) => board.slice(r * 8, r * 8 + 8).join('');
        if (row(1) === 'pppppppp' && row(6) === 'PPPPPPPP' && board.slice(16, 48).every((c) => c === '.')) {
            const black = row(0), white = row(7);
            const sorted = (x) => x.split('').sort().join('');
            if (white === black.toUpperCase() && sorted(white) === sorted('RNBQKBNR') && white !== 'RNBQKBNR' && white.indexOf('R') < white.indexOf('K') && white.lastIndexOf('R') > white.indexOf('K')) return 'Chess960';
        }
        return null;
    }
    // ====================================================================== where Auto move is allowed
    /**
     * Auto move may only play on offline / local boards, against the computer (bots), in puzzles and on analysis boards. Never in a game
     * against a person: engine help or auto-play there breaks the rules of chess sites.
     *
     *  - known game-against-a-person pages (chess.com live / daily games, Lichess games against a person): refused, nothing can change that
     *  - known computer / puzzle / analysis / offline pages: allowed at once
     *  - a page that is not recognised (another URL of a bot game, another website, an unreadable opponent): `ask` is set, so the window asks the
     *    person "is your opponent the computer?" once; with a yes (`attested`) it is allowed for that page only
     * @param f {protocol, hostname, pathname, attested, opponent: {name, profileLink, botTitle, botWord} | null}
     * @returns {ok, kind: 'offline'|'bot'|'puzzle'|'analysis'|null, why, ask}
     */
    function autoPolicy(f) {
        const host = String((f && f.hostname) || '').toLowerCase().replace(/^\[|\]$/g, '');
        const path = String((f && f.pathname) || '/');
        const attested = !!(f && f.attested);
        const o = (f && f.opponent) || null;
        const yes = (kind, why) => ({ok: true, kind, why});
        const no = (why) => ({ok: false, kind: null, why});
        const maybe = (why) => (attested ? yes('bot', 'you said the opponent on this page is the computer') : {ok: false, kind: null, ask: true, why});
        if (f && f.protocol === 'file:') return yes('offline', 'a file on this computer');
        if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.localhost')) return yes('offline', 'a local page');
        const on = (d) => host === d || host.endsWith('.' + d);
        const botByName = !!(o && o.botWord && !o.profileLink);                 // the opponent's name area says bot / engine / computer and is not a profile link
        if (on('chess.com')) {
            if (/^\/(game\/(live|daily|archive)|live|daily|play\/online|events|arena|tournament|club\/match)(\/|$)/i.test(path)) return no('This chess.com page is a game against a person (live or daily), a tournament or a match.');
            if (/^\/(play\/computer|game\/computer|computer|play\/bots?|bots?)(\/|$)/i.test(path)) return yes('bot', 'a game against the computer');
            if (/^\/(puzzles?|lessons?|drills?)(\/|$)/i.test(path)) return yes('puzzle', 'a puzzle or lesson page');
            if (/^\/(practice|analysis|explorer|library|learn)(\/|$)/i.test(path)) return yes('analysis', 'a practice or analysis page');
            if (botByName) return yes('bot', 'the opponent is a bot or engine (' + (o.name || '').slice(0, 40) + ')');
            return maybe('This chess.com page is not one that is known to be a game against the computer.');
        }
        if (on('lichess.org')) {
            if (/^\/(training|streak|storm|racer)(\/|$)/i.test(path)) return yes('puzzle', 'a puzzle page');
            if (/^\/(analysis|editor|practice|study|learn)(\/|$)/i.test(path)) return yes('analysis', 'an analysis, practice or study board');
            if (/^\/[A-Za-z0-9]{8}([A-Za-z0-9]{4})?(\/(white|black))?\/?$/.test(path)) {            // a game: only when the opponent is the computer or a BOT account
                if (!o) return maybe('Lichess game: the opponent could not be read.');
                if (o.botTitle) return yes('bot', 'a game against a BOT account');
                if (!o.profileLink && /stockfish|fairy|level\s*\d|\bai\b|computer/i.test(o.name || '')) return yes('bot', 'a game against the computer');
                return no('The opponent on this Lichess game looks like a person.');
            }
            return maybe('This Lichess page is not a game against the computer, a puzzle or an analysis board.');
        }
        if (botByName) return yes('bot', 'the opponent is a bot or engine (' + (o.name || '').slice(0, 40) + ')');
        return maybe('This website is not recognised as an offline board, a puzzle, an analysis board or a game against the computer.');
    }

    // ====================================================================== traps and gambits (the "Troll Gambit" book)
    /**
     * Every line: [side that plays the gambit, name, moves]. Our moves carry a letter: t = at most 0.30 pawns worse than the engine's best
     * move when the book was made, g = at most 0.70, x = at most 1.10. The opponent's moves are plain. Made with the real Stockfish 19 by
     * engines/build-gambit-book.js; every move is checked again with the live engine before it is played.
     */
    // <book>
    const GAMBIT_DATA = [
        ["w","Albin Counter trap","d2d4:t c7c6"],
        ["w","Albin Counter trap","d2d4:t d7d5 c2c4:t c7c6"],
        ["w","Albin Counter trap","d2d4:t d7d5 c2c4:t d5c4"],
        ["w","Albin Counter trap","d2d4:t d7d5 c2c4:t e7e5 d4e5:t d5c4 d1d8:t e8d8 g1f3:t b8c6 c1f4:t c6b4 b1a3:t a7a6 e1c1:t"],
        ["w","Albin Counter trap","d2d4:t d7d5 c2c4:t e7e5 d4e5:t d5c4 d1d8:t e8d8 g1f3:t b8c6 c1f4:t c8e6"],
        ["w","Albin Counter trap","d2d4:t d7d5 c2c4:t e7e5 d4e5:t d5c4 d1d8:t e8d8 g1f3:t c8e6"],
        ["w","Albin Counter trap","d2d4:t d7d5 c2c4:t e7e5 d4e5:t d5d4 e2e3:g b8c6 e3d4:g d8d4 d1d4:t c6d4 f1d3:t d4c6 c1f4:t c6b4 d3e4:t f7f5"],
        ["w","Albin Counter trap","d2d4:t d7d5 c2c4:t e7e5 d4e5:t d5d4 e2e3:g b8c6 e3d4:g f8b4 b1c3:t d8d4 d1d4:t c6d4 f1d3:t c8e6 c1e3:t e8c8"],
        ["w","Albin Counter trap","d2d4:t d7d5 c2c4:t e7e5 d4e5:t d5d4 e2e3:g f8b4 c1d2:t b4c5 g1f3:t b8c6 e3d4:t c5d4 f3d4:g d8d4 d2c3:t d4d1"],
        ["w","Albin Counter trap","d2d4:t d7d5 c2c4:t e7e5 d4e5:t d5d4 e2e3:g f8b4 c1d2:t b4c5 g1f3:t d4e3 f2e3:t g8h6 b2b4:t c5e7 f1e2:t b8d7"],
        ["w","Albin Counter trap","d2d4:t d7d5 c2c4:t e7e5 d4e5:t d5d4 e2e3:g f8b4 c1d2:t d4e3"],
        ["w","Albin Counter trap","d2d4:t d7d5 c2c4:t e7e5 d4e5:t f8b4"],
        ["w","Albin Counter trap","d2d4:t d7d5 c2c4:t e7e5 d4e5:t g8e7"],
        ["w","Albin Counter trap","d2d4:t d7d5 c2c4:t e7e6"],
        ["w","Albin Counter trap","d2d4:t e7e6"],
        ["w","Albin Counter trap","d2d4:t g8f6"],
        ["b","Albin Countergambit","d2d4 d7d5:t c1f4"],
        ["b","Albin Countergambit","d2d4 d7d5:t c2c4 e7e5:g b1c3"],
        ["b","Albin Countergambit","d2d4 d7d5:t c2c4 e7e5:g c4d5"],
        ["b","Albin Countergambit","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t a2a3"],
        ["b","Albin Countergambit","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t b1d2"],
        ["b","Albin Countergambit","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t g1f3 b8c6:t b1d2 g8e7:t a2a3 e7g6:t"],
        ["b","Albin Countergambit","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t g1f3 b8c6:t b1d2 g8e7:t d2b3 e7f5:t e2e4 d4e3:t d1d8 c6d8:t f2e3 d8c6:t"],
        ["b","Albin Countergambit","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t g1f3 b8c6:t e2e3"],
        ["b","Albin Countergambit","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t g1f3 b8c6:t g2g3 c8e6:x b1d2 d8d7:t a2a3 g8e7:t b2b4 e7g6:t c1b2 f8e7:t"],
        ["b","Albin Countergambit","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t g1f3 b8c6:t g2g3 c8e6:x b1d2 d8d7:t f1g2 e8c8:t e1g1 e6h3:t g2h3 d7h3:t"],
        ["b","Albin Countergambit","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t g1f3 b8c6:t g2g3 c8e6:x b2b3 f7f6:t e5f6 f8b4:g c1d2 d8f6:t a2a3 b4d6:t"],
        ["b","Albin Countergambit","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t g1f3 b8c6:t g2g3 c8e6:x f1g2 f7f6:t e1g1 f6e5:t d1b3 e6c8:t e2e3 f8e7:t"],
        ["b","Albin Countergambit","d2d4 d7d5:t c2c4 e7e5:g e2e3"],
        ["b","Albin Countergambit","d2d4 d7d5:t e2e3"],
        ["b","Albin Countergambit","d2d4 d7d5:t g1f3"],
        ["b","Albin Countergambit","e2e3"],
        ["b","Albin Countergambit","e2e4"],
        ["b","Albin Countergambit","g1f3"],
        ["b","Benko Gambit","c2c4"],
        ["b","Benko Gambit","d2d4 g8f6:t c1f4"],
        ["b","Benko Gambit","d2d4 g8f6:t c2c4 c7c5:g d4c5"],
        ["b","Benko Gambit","d2d4 g8f6:t c2c4 c7c5:g d4d5 b7b5:t c1g5"],
        ["b","Benko Gambit","d2d4 g8f6:t c2c4 c7c5:g d4d5 b7b5:t c4b5 a7a6:t b5a6 c8a6:t b1c3 g7g6:t a2a4 d8a5:t c1d2 f8g7:t e2e4 a6f1:t"],
        ["b","Benko Gambit","d2d4 g8f6:t c2c4 c7c5:g d4d5 b7b5:t c4b5 a7a6:t b5a6 c8a6:t b1c3 g7g6:t e2e4 a6f1:t e1f1 d7d6:t g2g3 f8g7:t"],
        ["b","Benko Gambit","d2d4 g8f6:t c2c4 c7c5:g d4d5 b7b5:t c4b5 a7a6:t b5a6 c8a6:t b1c3 g7g6:t e2e4 a6f1:t e1f1 d7d6:t h2h3 b8d7:t"],
        ["b","Benko Gambit","d2d4 g8f6:t c2c4 c7c5:g d4d5 b7b5:t c4b5 a7a6:t b5a6 c8a6:t e2e3 a6f1:t e1f1 e7e6:t b1c3 f6d5:t c3d5 e6d5:t"],
        ["b","Benko Gambit","d2d4 g8f6:t c2c4 c7c5:g d4d5 b7b5:t c4b5 a7a6:t b5a6 c8a6:t g2g3 g7g6:t b1c3 f8g7:t g1h3 d8b6:t f1g2 e8g8:t"],
        ["b","Benko Gambit","d2d4 g8f6:t c2c4 c7c5:g d4d5 b7b5:t c4b5 a7a6:t b5b6 c8b7:t a2a4"],
        ["b","Benko Gambit","d2d4 g8f6:t c2c4 c7c5:g d4d5 b7b5:t c4b5 a7a6:t b5b6 c8b7:t b1c3 e7e6:t e2e4 e6d5:t e4d5 d7d6:t g2g4 h7h6:t"],
        ["b","Benko Gambit","d2d4 g8f6:t c2c4 c7c5:g d4d5 b7b5:t c4b5 a7a6:t e2e3"],
        ["b","Benko Gambit","d2d4 g8f6:t c2c4 c7c5:g d4d5 b7b5:t g2g4"],
        ["b","Benko Gambit","d2d4 g8f6:t c2c4 c7c5:g e2e3"],
        ["b","Benko Gambit","d2d4 g8f6:t c2c4 c7c5:g g1f3"],
        ["b","Benko Gambit","d2d4 g8f6:t e2e3"],
        ["b","Benko Gambit","d2d4 g8f6:t g1f3"],
        ["b","Benko Gambit","e2e4"],
        ["b","Benko Gambit","g1f3"],
        ["b","Blackburne Shilling Gambit","d2d4"],
        ["b","Blackburne Shilling Gambit","e2e3"],
        ["b","Blackburne Shilling Gambit","e2e4 e7e5:t b1c3"],
        ["b","Blackburne Shilling Gambit","e2e4 e7e5:t d1h5"],
        ["b","Blackburne Shilling Gambit","e2e4 e7e5:t d2d4"],
        ["b","Blackburne Shilling Gambit","e2e4 e7e5:t g1f3 b8c6:t d2d4"],
        ["b","Blackburne Shilling Gambit","e2e4 e7e5:t g1f3 b8c6:t f1b5"],
        ["b","Blackburne Shilling Gambit","e2e4 e7e5:t g1f3 b8c6:t f1c4 c6d4:x e1g1"],
        ["b","Blackburne Shilling Gambit","e2e4 e7e5:t g1f3 b8c6:t f1c4 c6d4:x f3d4 e5d4:t d1e2 g7g6:t d2d3 f8g7:t e1g1 g8e7:t"],
        ["b","Blackburne Shilling Gambit","e2e4 e7e5:t g1f3 b8c6:t f1c4 c6d4:x f3d4 e5d4:t d1e2 g7g6:t e1g1 f8g7:t f2f4 g8e7:t f4f5 d7d5:t c4b3 g6f5:t"],
        ["b","Blackburne Shilling Gambit","e2e4 e7e5:t g1f3 b8c6:t f1c4 c6d4:x f3d4 e5d4:t e1g1 g8f6:t d2d3 d7d5:t e4d5 c8g4:t f2f3 g4d7:t f1e1 f8e7:t"],
        ["b","Blackburne Shilling Gambit","e2e4 e7e5:t g1f3 b8c6:t f1c4 c6d4:x f3d4 e5d4:t e1g1 g8f6:t f1e1 d7d6:t c2c3 f8e7:t c3d4 d6d5:t e4d5 f6d5:t"],
        ["b","Blackburne Shilling Gambit","e2e4 e7e5:t g1f3 b8c6:t f1c4 c6d4:x f3e5 d8g5:t c4f7 e8d8:t e1g1 g5e5:t d2d3 g8h6:t f7d5 c7c6:t c2c3 d4f3:t"],
        ["b","Blackburne Shilling Gambit","e2e4 e7e5:t g1f3 b8c6:t f1c4 c6d4:x f3e5 d8g5:t e5f7"],
        ["b","Blackburne Shilling Gambit","g1f3"],
        ["w","Blackmar-Diemer Gambit","d2d4:t c7c6"],
        ["w","Blackmar-Diemer Gambit","d2d4:t d7d5 e2e4:x d5e4 b1c3:t c8f5"],
        ["w","Blackmar-Diemer Gambit","d2d4:t d7d5 e2e4:x d5e4 b1c3:t e7e5"],
        ["w","Blackmar-Diemer Gambit","d2d4:t d7d5 e2e4:x d5e4 b1c3:t f7f5"],
        ["w","Blackmar-Diemer Gambit","d2d4:t d7d5 e2e4:x d5e4 b1c3:t g8f6 f2f3:t c7c6"],
        ["w","Blackmar-Diemer Gambit","d2d4:t d7d5 e2e4:x d5e4 b1c3:t g8f6 f2f3:t c8f5"],
        ["w","Blackmar-Diemer Gambit","d2d4:t d7d5 e2e4:x d5e4 b1c3:t g8f6 f2f3:t e4f3 g1f3:t c7c6 f1d3:t c8g4 h2h3:t g4f3 d1f3:t d8d4 c1e3:t"],
        ["w","Blackmar-Diemer Gambit","d2d4:t d7d5 e2e4:x d5e4 b1c3:t g8f6 f2f3:t e4f3 g1f3:t c7c6 f1d3:t g7g6"],
        ["w","Blackmar-Diemer Gambit","d2d4:t d7d5 e2e4:x d5e4 b1c3:t g8f6 f2f3:t e4f3 g1f3:t e7e6 f1d3:t b8c6 a2a3:t a7a6 c1e3:t f8e7 h2h3:t e8g8"],
        ["w","Blackmar-Diemer Gambit","d2d4:t d7d5 e2e4:x d5e4 b1c3:t g8f6 f2f3:t e4f3 g1f3:t e7e6 f1d3:t c7c5 c1g5:t c5d4 g5f6:x d8f6 c3e4:t f6e7"],
        ["w","Blackmar-Diemer Gambit","d2d4:t d7d5 e2e4:x d5e4 b1c3:t g8f6 f2f3:t e4f3 g1f3:t e7e6 f1d3:t f8e7 a2a3:t e8g8 d1e2:t b8c6 c1e3:t f6d5"],
        ["w","Blackmar-Diemer Gambit","d2d4:t d7d5 e2e4:x d5e4 b1c3:t g8f6 f2f3:t e4f3 g1f3:t g7g6 f1c4:t b8c6 d4d5:t c6a5 c4e2:t b7b6 c1f4:t f8g7"],
        ["w","Blackmar-Diemer Gambit","d2d4:t d7d5 e2e4:x d5e4 b1c3:t g8f6 f2f3:t e4f3 g1f3:t g7g6 f1c4:t f8g7 c1g5:t e8g8 e1g1:t c8g4 d1d3:t b8c6"],
        ["w","Blackmar-Diemer Gambit","d2d4:t e7e6"],
        ["w","Blackmar-Diemer Gambit","d2d4:t g8f6"],
        ["b","Budapest Gambit","c2c4"],
        ["b","Budapest Gambit","d2d4 g8f6:t c1f4"],
        ["b","Budapest Gambit","d2d4 g8f6:t c2c4 e7e5:g d4e5 f6g4:t c1f4 b8c6:t b1c3 g7g5:t f4c1"],
        ["b","Budapest Gambit","d2d4 g8f6:t c2c4 e7e5:g d4e5 f6g4:t c1f4 b8c6:t b1c3 g7g5:t f4g3 g4e5:t e2e3 d7d6:t h2h4 g5g4:t"],
        ["b","Budapest Gambit","d2d4 g8f6:t c2c4 e7e5:g d4e5 f6g4:t c1f4 b8c6:t e2e3"],
        ["b","Budapest Gambit","d2d4 g8f6:t c2c4 e7e5:g d4e5 f6g4:t c1f4 b8c6:t g1f3 f8b4:t b1c3 b4c3:t b2c3 d8e7:t d1d5 f7f6:t e5f6 g4f6:t"],
        ["b","Budapest Gambit","d2d4 g8f6:t c2c4 e7e5:g d4e5 f6g4:t c1f4 b8c6:t g1f3 f8b4:t b1d2 d8e7:t a2a3 b4d2:g d1d2 e8g8:t d2d5 f8e8:t"],
        ["b","Budapest Gambit","d2d4 g8f6:t c2c4 e7e5:g d4e5 f6g4:t c1f4 b8c6:t g1f3 f8b4:t b1d2 d8e7:t e2e3 g4e5:t f1e2 e5f3:t e2f3 c6e5:t"],
        ["b","Budapest Gambit","d2d4 g8f6:t c2c4 e7e5:g d4e5 f6g4:t c1f4 b8c6:t g1f3 f8b4:t b1d2 d8e7:t e2e3 g4e5:t f3e5 c6e5:t f1e2 d7d6:t"],
        ["b","Budapest Gambit","d2d4 g8f6:t c2c4 e7e5:g d4e5 f6g4:t c1f4 b8c6:t g1f3 f8b4:t f4d2 b4c5:t e2e3 e8g8:t b1c3 f8e8:t c3d5 c6e5:t"],
        ["b","Budapest Gambit","d2d4 g8f6:t c2c4 e7e5:g d4e5 f6g4:t e2e3"],
        ["b","Budapest Gambit","d2d4 g8f6:t c2c4 e7e5:g d4e5 f6g4:t g1f3"],
        ["b","Budapest Gambit","d2d4 g8f6:t e2e3"],
        ["b","Budapest Gambit","d2d4 g8f6:t g1f3"],
        ["b","Budapest Gambit","e2e4"],
        ["b","Budapest Gambit","g1f3"],
        ["w","Center Game Gambit","e2e4:t c7c5"],
        ["w","Center Game Gambit","e2e4:t c7c6"],
        ["w","Center Game Gambit","e2e4:t e7e5 d2d4:t b8c6"],
        ["w","Center Game Gambit","e2e4:t e7e5 d2d4:t d7d6"],
        ["w","Center Game Gambit","e2e4:t e7e5 d2d4:t d8h4"],
        ["w","Center Game Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d4c3 f1c4:g c3b2 c1b2:t d7d5 d1d5:g d8d5 e4d5:t b8d7 g1f3:t d7b6 c4b5:t c8d7"],
        ["w","Center Game Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d4c3 f1c4:g c3b2 c1b2:t d7d5 d1d5:g f8b4 b1d2:t d8d5 e4d5:t g8f6 b2f6:t g7f6"],
        ["w","Center Game Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d4c3 f1c4:g c3b2 c1b2:t f8b4 b1c3:t b8c6 d1b3:t d8e7 e1c1:t c6a5 c4f7:t e8f8"],
        ["w","Center Game Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d4c3 f1c4:g c3b2 c1b2:t f8b4 b1c3:t d8e7 g1e2:t g8f6 e4e5:t e7e5 e1g1:t e8g8"],
        ["w","Center Game Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d4c3 f1c4:g c3b2 c1b2:t f8b4 b1c3:t g8f6"],
        ["w","Center Game Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d4c3 f1c4:g c3b2 c1b2:t g8f6 e4e5:t d7d5 e5f6:t f8b4 b2c3:t b4c3 b1c3:t"],
        ["w","Center Game Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d4c3 f1c4:g c3b2 c1b2:t g8f6 e4e5:t f8b4 e1f1:x d7d5 e5f6:t d5c4 d1e2:g c8e6"],
        ["w","Center Game Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d4c3 f1c4:g d7d5"],
        ["w","Center Game Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d4c3 f1c4:g f8b4"],
        ["w","Center Game Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d7d5"],
        ["w","Center Game Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d8e7"],
        ["w","Center Game Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t g8f6"],
        ["w","Center Game Gambit","e2e4:t e7e6"],
        ["w","Danish Gambit","e2e4:t c7c5"],
        ["w","Danish Gambit","e2e4:t c7c6"],
        ["w","Danish Gambit","e2e4:t e7e5 d2d4:t d7d6"],
        ["w","Danish Gambit","e2e4:t e7e5 d2d4:t d8e7"],
        ["w","Danish Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d4c3 f1c4:g c3b2 c1b2:t f8b4 b1c3:t b8c6 d1b3:t d8e7 e1c1:t g8f6 c3d5:t f6d5"],
        ["w","Danish Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d4c3 f1c4:g c3b2 c1b2:t f8b4 b1c3:t g8f6 e4e5:t d7d5 e5f6:t d8f6 c4b5:t c7c6"],
        ["w","Danish Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d4c3 f1c4:g c3b2 c1b2:t g8f6 e4e5:t f6e4 b1c3:t e4c3 d1f3:g d8e7 b2c3:t b8c6"],
        ["w","Danish Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d4c3 f1c4:g c3b2 c1b2:t g8f6 e4e5:t f8b4 b2c3:t b4c3 b1c3:t d7d5 e5f6:t d5c4"],
        ["w","Danish Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d4c3 f1c4:g d7d5 d1d5:g c8e6"],
        ["w","Danish Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d4c3 f1c4:g d7d5 d1d5:g d8d5 e4d5:t c3b2 c1b2:t g8f6 b2f6:t g7f6 g1f3:t c8g4"],
        ["w","Danish Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d4c3 f1c4:g d7d5 d1d5:g d8d5 e4d5:t c3c2 b1c3:t c8f5 g1f3:t"],
        ["w","Danish Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d4c3 f1c4:g f8c5"],
        ["w","Danish Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d7d5"],
        ["w","Danish Gambit","e2e4:t e7e5 d2d4:t e5d4 c2c3:t d8e7"],
        ["w","Danish Gambit","e2e4:t e7e6"],
        ["b","Dutch Staunton trap","d2d4 f7f5:g c2c4"],
        ["b","Dutch Staunton trap","d2d4 f7f5:g e2e4 f5e4:t b1c3 g8f6:t c1f4"],
        ["b","Dutch Staunton trap","d2d4 f7f5:g e2e4 f5e4:t b1c3 g8f6:t c1g5 e7e6:g c3e4 f8e7:t e4f6 e7f6:t g5e3 b8c6:t c2c3 e6e5:t d4e5 c6e5:t"],
        ["b","Dutch Staunton trap","d2d4 f7f5:g e2e4 f5e4:t b1c3 g8f6:t c1g5 e7e6:g c3e4 f8e7:t e4g3 e8g8:t g1f3 c7c5:t d4c5 h7h6:t g5f6 e7f6:t"],
        ["b","Dutch Staunton trap","d2d4 f7f5:g e2e4 f5e4:t b1c3 g8f6:t c1g5 e7e6:g c3e4 f8e7:t g5f6 e7f6:t d1h5 g7g6:t h5h6 b7b6:t g1f3 c8b7:t"],
        ["b","Dutch Staunton trap","d2d4 f7f5:g e2e4 f5e4:t b1c3 g8f6:t c1g5 e7e6:g c3e4 f8e7:t g5f6 e7f6:t g1f3 e8g8:t d1d2 d7d5:t e4f6 d8f6:t"],
        ["b","Dutch Staunton trap","d2d4 f7f5:g e2e4 f5e4:t b1c3 g8f6:t c1g5 e7e6:g f2f3 h7h6:t g5f6 d8f6:t f3e4 f8b4:t g1f3 c7c5:t a2a3 b4c3:g"],
        ["b","Dutch Staunton trap","d2d4 f7f5:g e2e4 f5e4:t b1c3 g8f6:t c1g5 e7e6:g g5f6 d8f6:t"],
        ["b","Dutch Staunton trap","d2d4 f7f5:g e2e4 f5e4:t b1c3 g8f6:t f2f3"],
        ["b","Dutch Staunton trap","d2d4 f7f5:g e2e4 f5e4:t c1f4"],
        ["b","Dutch Staunton trap","d2d4 f7f5:g e2e4 f5e4:t c1g5"],
        ["b","Dutch Staunton trap","d2d4 f7f5:g e2e4 f5e4:t f2f3"],
        ["b","Dutch Staunton trap","d2d4 f7f5:g g1f3"],
        ["b","Dutch Staunton trap","d2d4 f7f5:g g2g3"],
        ["b","Dutch Staunton trap","e2e3"],
        ["b","Dutch Staunton trap","e2e4"],
        ["b","Dutch Staunton trap","g1f3"],
        ["b","Elephant Gambit","c2c4"],
        ["b","Elephant Gambit","d2d4"],
        ["b","Elephant Gambit","e2e4 e7e5:t b1c3"],
        ["b","Elephant Gambit","e2e4 e7e5:t d2d4"],
        ["b","Elephant Gambit","e2e4 e7e5:t f1e2"],
        ["b","Elephant Gambit","e2e4 e7e5:t g1f3 d7d5:g d2d4"],
        ["b","Elephant Gambit","e2e4 e7e5:t g1f3 d7d5:g e4d5 e5e4:t d1e2 g8f6:t b1c3 f8e7:t c3e4 f6d5:t c2c4 d5f4:t e2e3 f4e6:t d2d4 f7f5:t"],
        ["b","Elephant Gambit","e2e4 e7e5:t g1f3 d7d5:g e4d5 e5e4:t d1e2 g8f6:t b1c3 f8e7:t d5d6 e4f3:x d6e7 d8e7:t e2e7 e8e7:t d2d3 b8c6:t"],
        ["b","Elephant Gambit","e2e4 e7e5:t g1f3 d7d5:g e4d5 e5e4:t d1e2 g8f6:t d2d3 f8b4:x c2c3 e8g8:t d3e4 b4c5:t c1g5 c7c6:t d5c6 b8c6:t"],
        ["b","Elephant Gambit","e2e4 e7e5:t g1f3 d7d5:g e4d5 e5e4:t d1e2 g8f6:t f3g5 d8d5:g d2d3 f8b4:t c2c3 e8g8:t c3b4 e4d3:t e2d3 f8e8:t"],
        ["b","Elephant Gambit","e2e4 e7e5:t g1f3 d7d5:g e4d5 e5e4:t d1e2 g8f6:t f3g5 d8d5:g h2h4 b8c6:t b1c3 d5e5:t g5e4 c6d4:t"],
        ["b","Elephant Gambit","e2e4 e7e5:t g1f3 d7d5:g e4d5 e5e4:t f3d4"],
        ["b","Elephant Gambit","e2e4 e7e5:t g1f3 d7d5:g e4d5 e5e4:t f3e5"],
        ["b","Elephant Gambit","e2e4 e7e5:t g1f3 d7d5:g f3e5"],
        ["b","Elephant Gambit","g1f3"],
        ["w","Elephant Trap watcher","d2d4:t c7c6"],
        ["w","Elephant Trap watcher","d2d4:t d7d5 c2c4:t c7c6"],
        ["w","Elephant Trap watcher","d2d4:t d7d5 c2c4:t d5c4"],
        ["w","Elephant Trap watcher","d2d4:t d7d5 c2c4:t e7e6 b1c3:t a7a6"],
        ["w","Elephant Trap watcher","d2d4:t d7d5 c2c4:t e7e6 b1c3:t c7c6"],
        ["w","Elephant Trap watcher","d2d4:t d7d5 c2c4:t e7e6 b1c3:t f8b4"],
        ["w","Elephant Trap watcher","d2d4:t d7d5 c2c4:t e7e6 b1c3:t g8f6 c1g5:t b8d7 c4d5:t d7b6 g5f6:x d8f6 d5e6:t"],
        ["w","Elephant Trap watcher","d2d4:t d7d5 c2c4:t e7e6 b1c3:t g8f6 c1g5:t b8d7 c4d5:t e6d5 e2e3:t c7c6 f1d3:t f8d6 d1c2:t h7h6 g5f6:x d7f6"],
        ["w","Elephant Trap watcher","d2d4:t d7d5 c2c4:t e7e6 b1c3:t g8f6 c1g5:t b8d7 c4d5:t e6d5 e2e3:t c7c6 f1d3:t f8e7 h2h3:t f6e4 g5e7:t d8e7"],
        ["w","Elephant Trap watcher","d2d4:t d7d5 c2c4:t e7e6 b1c3:t g8f6 c1g5:t b8d7 c4d5:t e6d5 e2e3:t f8e7 g5f4:t a7a6 g1f3:t b7b5 a2a3:t e8g8"],
        ["w","Elephant Trap watcher","d2d4:t d7d5 c2c4:t e7e6 b1c3:t g8f6 c1g5:t b8d7 c4d5:t e6d5 e2e3:t h7h6 g5f6:g d7f6 g1f3:t f8d6 f1d3:t c7c6"],
        ["w","Elephant Trap watcher","d2d4:t d7d5 c2c4:t e7e6 b1c3:t g8f6 c1g5:t b8d7 c4d5:t h7h6 g5f6:t d7f6 d5e6:t c8e6 g1f3:t c7c6 d1c2:t f8d6"],
        ["w","Elephant Trap watcher","d2d4:t d7d5 c2c4:t e7e6 b1c3:t g8f6 c1g5:t b8d7 c4d5:t h7h6 g5f6:t d8f6 d5e6:t f6e6 g1f3:t f8b4 e2e3:t e8g8"],
        ["w","Elephant Trap watcher","d2d4:t d7d5 c2c4:t e7e6 b1c3:t g8f6 c1g5:t d5c4"],
        ["w","Elephant Trap watcher","d2d4:t d7d5 c2c4:t e7e6 b1c3:t g8f6 c1g5:t f8e7"],
        ["w","Elephant Trap watcher","d2d4:t d7d5 c2c4:t g8f6"],
        ["w","Elephant Trap watcher","d2d4:t e7e6"],
        ["w","Elephant Trap watcher","d2d4:t g8f6"],
        ["b","Elephant Trap","c2c4"],
        ["b","Elephant Trap","d2d4 d7d5:t c1f4"],
        ["b","Elephant Trap","d2d4 d7d5:t c2c4 e7e6:t b1c3 g8f6:t c1g5 b8d7:t c4d5 e6d5:t c3d5"],
        ["b","Elephant Trap","d2d4 d7d5:t c2c4 e7e6:t b1c3 g8f6:t c1g5 b8d7:t c4d5 e6d5:t d1c2 h7h6:t c3d5 c7c6:t g5f6 d7f6:t d5f6 d8f6:t"],
        ["b","Elephant Trap","d2d4 d7d5:t c2c4 e7e6:t b1c3 g8f6:t c1g5 b8d7:t c4d5 e6d5:t e2e3 h7h6:t g5f4 c7c6:t f1d3 f8b4:t h2h3 e8g8:t"],
        ["b","Elephant Trap","d2d4 d7d5:t c2c4 e7e6:t b1c3 g8f6:t c1g5 b8d7:t e2e3 c7c6:t a2a3 h7h6:t g5h4 f8e7:t d1c2 b7b6:t c4d5 f6d5:g"],
        ["b","Elephant Trap","d2d4 d7d5:t c2c4 e7e6:t b1c3 g8f6:t c1g5 b8d7:t e2e3 c7c6:t c4d5 e6d5:t f1d3 h7h6:t g5f4 f8b4:t h2h3 e8g8:t"],
        ["b","Elephant Trap","d2d4 d7d5:t c2c4 e7e6:t b1c3 g8f6:t c1g5 b8d7:t g1f3 h7h6:t g5f6"],
        ["b","Elephant Trap","d2d4 d7d5:t c2c4 e7e6:t b1c3 g8f6:t c1g5 b8d7:t g1f3 h7h6:t g5h4 d5c4:t e2e3 a7a6:t a2a4 f8e7:t"],
        ["b","Elephant Trap","d2d4 d7d5:t c2c4 e7e6:t b1c3 g8f6:t c4d5"],
        ["b","Elephant Trap","d2d4 d7d5:t c2c4 e7e6:t b1c3 g8f6:t g1f3"],
        ["b","Elephant Trap","d2d4 d7d5:t c2c4 e7e6:t c4d5"],
        ["b","Elephant Trap","d2d4 d7d5:t c2c4 e7e6:t g1f3"],
        ["b","Elephant Trap","d2d4 d7d5:t e2e3"],
        ["b","Elephant Trap","d2d4 d7d5:t g1f3"],
        ["b","Elephant Trap","e2e4"],
        ["b","Elephant Trap","g1f3"],
        ["b","Englund Gambit","c2c4"],
        ["b","Englund Gambit","d2d4 e7e5:x d4e5 b8c6:t b1c3"],
        ["b","Englund Gambit","d2d4 e7e5:x d4e5 b8c6:t c1f4"],
        ["b","Englund Gambit","d2d4 e7e5:x d4e5 b8c6:t e2e4"],
        ["b","Englund Gambit","d2d4 e7e5:x d4e5 b8c6:t g1f3 d8e7:g b1c3 c6e5:t c1f4"],
        ["b","Englund Gambit","d2d4 e7e5:x d4e5 b8c6:t g1f3 d8e7:g b1c3 c6e5:t e2e4 c7c6:t c1e3 e5g4:t"],
        ["b","Englund Gambit","d2d4 e7e5:x d4e5 b8c6:t g1f3 d8e7:g b1c3 c6e5:t e2e4 c7c6:t f3e5 e7e5:t f2f4 e5e7:t f1e2 f7f5:t e4e5 d7d6:t"],
        ["b","Englund Gambit","d2d4 e7e5:x d4e5 b8c6:t g1f3 d8e7:g c1f4 e7b4:t f4d2 b4b2:t b1c3 f8b4:t a1b1 b2c3:x d2c3 b4c3:t f3d2 d7d6:t"],
        ["b","Englund Gambit","d2d4 e7e5:x d4e5 b8c6:t g1f3 d8e7:g c1f4 e7b4:t f4d2 b4b2:t d2c3"],
        ["b","Englund Gambit","d2d4 e7e5:x d4e5 b8c6:t g1f3 d8e7:g c1g5 f7f6:t e5f6 g7f6:x g5e3 b7b6:t b1c3 c8b7:t c3d5 e7d6:t e3f4 c6e5:t"],
        ["b","Englund Gambit","d2d4 e7e5:x d4e5 b8c6:t g1f3 d8e7:g c1g5 f7f6:t e5f6 g7f6:x g5f4 e7b4:t f4d2 b4b2:t b1c3 f8b4:t a1b1 b2a3:t"],
        ["b","Englund Gambit","e2e4"],
        ["b","Englund Gambit","g1f3"],
        ["b","Englund, Hartlaub","d2d4 e7e5:x d4e5 d7d6:t c1f4"],
        ["b","Englund, Hartlaub","d2d4 e7e5:x d4e5 d7d6:t e5d6 f8d6:t b1c3 d8e7:t c3d5 e7d8:t g1f3 c7c6:t d5e3 g8f6:t"],
        ["b","Englund, Hartlaub","d2d4 e7e5:x d4e5 d7d6:t e5d6 f8d6:t b1c3 d8e7:t c3d5 e7d8:t g2g3"],
        ["b","Englund, Hartlaub","d2d4 e7e5:x d4e5 d7d6:t e5d6 f8d6:t b1c3 d8e7:t g1f3"],
        ["b","Englund, Hartlaub","d2d4 e7e5:x d4e5 d7d6:t e5d6 f8d6:t e2e4"],
        ["b","Englund, Hartlaub","d2d4 e7e5:x d4e5 d7d6:t e5d6 f8d6:t g1f3 g8f6:t b1c3 b8c6:t c1g5 h7h6:t g5h4 c8e6:t e2e3 g7g5:t h4g3 d6g3:g"],
        ["b","Englund, Hartlaub","d2d4 e7e5:x d4e5 d7d6:t e5d6 f8d6:t g1f3 g8f6:t b1c3 b8c6:t c3b5 e8g8:t b5d6 c7d6:t e2e3 f8e8:t f1e2 d6d5:t"],
        ["b","Englund, Hartlaub","d2d4 e7e5:x d4e5 d7d6:t e5d6 f8d6:t g1f3 g8f6:t c1g5 h7h6:t g5f6 d8f6:t d1d4 f6d4:t f3d4 c7c5:t d4b3 c8f5:t"],
        ["b","Englund, Hartlaub","d2d4 e7e5:x d4e5 d7d6:t e5d6 f8d6:t g1f3 g8f6:t c1g5 h7h6:t g5h4 d8e7:t e2e3 b8c6:t f1b5 g7g5:t h4g3 d6g3:t"],
        ["b","Englund, Hartlaub","d2d4 e7e5:x d4e5 d7d6:t f2f4"],
        ["b","Englund, Hartlaub","d2d4 e7e5:x d4e5 d7d6:t g1f3"],
        ["b","Englund, Hartlaub","e2e3"],
        ["b","Englund, Hartlaub","e2e4"],
        ["b","Englund, Hartlaub","g1f3"],
        ["w","Evans Gambit","e2e4:t c7c5"],
        ["w","Evans Gambit","e2e4:t c7c6"],
        ["w","Evans Gambit","e2e4:t e7e5 g1f3:t b8c6 f1c4:t d7d6"],
        ["w","Evans Gambit","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8c5 b2b4:g c5b4 c2c3:t b4a5 d2d4:t a5b6 f3e5:t c6e5 d4e5:t g8e7 d1h5:t d7d5"],
        ["w","Evans Gambit","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8c5 b2b4:g c5b4 c2c3:t b4a5 d2d4:t b7b5 c4b5:t c6d4 f3d4:t e5d4 d1d4:t d8f6"],
        ["w","Evans Gambit","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8c5 b2b4:g c5b4 c2c3:t b4a5 d2d4:t e5d4 e1g1:t d7d6 d1b3:t d8e7 e4e5:t d6e5"],
        ["w","Evans Gambit","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8c5 b2b4:g c5b4 c2c3:t b4a5 d2d4:t e5d4 e1g1:t g8f6 e4e5:t d7d5 e5f6:t d5c4"],
        ["w","Evans Gambit","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8c5 b2b4:g c5b4 c2c3:t b4d6 d2d4:t g8f6 f3g5:t"],
        ["w","Evans Gambit","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8c5 b2b4:g c5b4 c2c3:t b4d6 d2d4:t h7h6"],
        ["w","Evans Gambit","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8c5 b2b4:g c5b4 c2c3:t b4e7 d2d4:t c6a5 c4e2:t d7d6 d1a4:t c7c6 d4e5:t d6e5"],
        ["w","Evans Gambit","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8c5 b2b4:g c5b4 c2c3:t b4e7 d2d4:t e5d4 d1b3:t c6a5 c4f7:t e8f8 b3a4:t f8f7"],
        ["w","Evans Gambit","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8c5 b2b4:g c5e7"],
        ["w","Evans Gambit","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8c5 b2b4:g c6b4"],
        ["w","Evans Gambit","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8e7"],
        ["w","Evans Gambit","e2e4:t e7e5 g1f3:t b8c6 f1c4:t g8f6"],
        ["w","Evans Gambit","e2e4:t e7e5 g1f3:t d7d5"],
        ["w","Evans Gambit","e2e4:t e7e5 g1f3:t d7d6"],
        ["w","Evans Gambit","e2e4:t e7e5 g1f3:t g8f6"],
        ["w","Evans Gambit","e2e4:t e7e6"],
        ["b","Falkbeer Countergambit","d2d4"],
        ["b","Falkbeer Countergambit","e2e3"],
        ["b","Falkbeer Countergambit","e2e4 e7e5:t b1c3"],
        ["b","Falkbeer Countergambit","e2e4 e7e5:t d2d4"],
        ["b","Falkbeer Countergambit","e2e4 e7e5:t f2f4 d7d5:g d2d3"],
        ["b","Falkbeer Countergambit","e2e4 e7e5:t f2f4 d7d5:g e4d5 e5e4:g b1c3"],
        ["b","Falkbeer Countergambit","e2e4 e7e5:t f2f4 d7d5:g e4d5 e5e4:g d2d3 g8f6:t b1c3"],
        ["b","Falkbeer Countergambit","e2e4 e7e5:t f2f4 d7d5:g e4d5 e5e4:g d2d3 g8f6:t d1e2 c8g4:t e2e3 f6d5:t"],
        ["b","Falkbeer Countergambit","e2e4 e7e5:t f2f4 d7d5:g e4d5 e5e4:g d2d3 g8f6:t d1e2 c8g4:t g1f3 d8e7:g d3e4 f6e4:t b1d2 e4d2:t e2e7 f8e7:t"],
        ["b","Falkbeer Countergambit","e2e4 e7e5:t f2f4 d7d5:g e4d5 e5e4:g d2d3 g8f6:t d3e4 f6e4:t c1e3 d8h4:t g2g3 e4g3:t g1f3 h4h5:t h2g3 h5h1:t"],
        ["b","Falkbeer Countergambit","e2e4 e7e5:t f2f4 d7d5:g e4d5 e5e4:g d2d3 g8f6:t d3e4 f6e4:t d1e2 d8d5:t b1d2 f7f5:t d2e4 f5e4:t c1e3 c8e6:t"],
        ["b","Falkbeer Countergambit","e2e4 e7e5:t f2f4 d7d5:g e4d5 e5e4:g d2d3 g8f6:t d3e4 f6e4:t g1f3 f8c5:t d1e2 c8f5:t b1c3 d8e7:t c1e3 c5e3:t"],
        ["b","Falkbeer Countergambit","e2e4 e7e5:t f2f4 d7d5:g e4d5 e5e4:g d2d3 g8f6:t d3e4 f6e4:t g1f3 f8c5:t f1d3 e4f2:t d1e2 d8e7:t e2e7 e8e7:t"],
        ["b","Falkbeer Countergambit","e2e4 e7e5:t f2f4 d7d5:g e4d5 e5e4:g f1c4"],
        ["b","Falkbeer Countergambit","e2e4 e7e5:t f2f4 d7d5:g g1f3"],
        ["b","Falkbeer Countergambit","e2e4 e7e5:t g1f3"],
        ["b","Falkbeer Countergambit","g1f3"],
        ["b","Fishing Pole Trap","d2d4"],
        ["b","Fishing Pole Trap","e2e3"],
        ["b","Fishing Pole Trap","e2e4 e7e5:t b1c3"],
        ["b","Fishing Pole Trap","e2e4 e7e5:t d1h5"],
        ["b","Fishing Pole Trap","e2e4 e7e5:t d2d4"],
        ["b","Fishing Pole Trap","e2e4 e7e5:t g1f3 b8c6:t d2d4"],
        ["b","Fishing Pole Trap","e2e4 e7e5:t g1f3 b8c6:t f1b5 g8f6:t b5c6 d7c6:t b1c3"],
        ["b","Fishing Pole Trap","e2e4 e7e5:t g1f3 b8c6:t f1b5 g8f6:t b5c6 d7c6:t d2d3 f8b4:t b1c3"],
        ["b","Fishing Pole Trap","e2e4 e7e5:t g1f3 b8c6:t f1b5 g8f6:t b5c6 d7c6:t d2d3 f8b4:t b1d2 f6d7:t a2a3 b4d6:t"],
        ["b","Fishing Pole Trap","e2e4 e7e5:t g1f3 b8c6:t f1b5 g8f6:t d2d3 f8c5:t b5c6 d7c6:t a2a4 e8g8:t e1g1 f8e8:t b1a3 f6d7:t a3c4 b7b6:t"],
        ["b","Fishing Pole Trap","e2e4 e7e5:t g1f3 b8c6:t f1b5 g8f6:t d2d3 f8c5:t b5c6 d7c6:t c1g5 d8d6:t g5d2 c8e6:t e1g1 e8c8:t d1e1 e6g4:t"],
        ["b","Fishing Pole Trap","e2e4 e7e5:t g1f3 b8c6:t f1b5 g8f6:t d2d3 f8c5:t c2c3 e8g8:t b1d2 f8e8:t a2a4 a7a6:t b5c4 d7d5:t e4d5 f6d5:t"],
        ["b","Fishing Pole Trap","e2e4 e7e5:t g1f3 b8c6:t f1b5 g8f6:t d2d3 f8c5:t c2c3 e8g8:t e1g1 d7d5:t e4d5 d8d5:t b5c4 d5d6:t b2b4 c5b6:t"],
        ["b","Fishing Pole Trap","e2e4 e7e5:t g1f3 b8c6:t f1b5 g8f6:t e1g1"],
        ["b","Fishing Pole Trap","e2e4 e7e5:t g1f3 b8c6:t f1c4"],
        ["b","Fishing Pole Trap","g1f3"],
        ["w","Fried Liver Attack","e2e4:t c7c5"],
        ["w","Fried Liver Attack","e2e4:t c7c6"],
        ["w","Fried Liver Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t d7d6"],
        ["w","Fried Liver Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8c5"],
        ["w","Fried Liver Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8e7 d2d4:t d7d6 d4d5:t c6b4"],
        ["w","Fried Liver Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8e7 d2d4:t d7d6 d4d5:t c6b8 c4d3:t a7a5"],
        ["w","Fried Liver Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8e7 d2d4:t d7d6 d4d5:t c6b8 c4d3:t b8d7 c2c4:t"],
        ["w","Fried Liver Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8e7 d2d4:t e5d4"],
        ["w","Fried Liver Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t g8f6 f3g5:t d7d5 e4d5:t b7b5 c4b5:t d8d5 b5c6:t d5c6 d1f3:t c6c2 f3a8:t c2c1"],
        ["w","Fried Liver Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t g8f6 f3g5:t d7d5 e4d5:t c6d4 c2c3:t b7b5 c3d4:t b5c4 d4e5:t d8d5 e5f6:g d5g5"],
        ["w","Fried Liver Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t g8f6 f3g5:t d7d5 e4d5:t c6d4 c2c3:t h7h6 g5f7:t e8f7 c3d4:t e5d4 d5d6:g f7g6"],
        ["w","Fried Liver Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t g8f6 f3g5:t d7d5 e4d5:t f6d5 g5f7:t e8f7 d1f3:t f7e6 b1c3:t c6b4"],
        ["w","Fried Liver Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t g8f6 f3g5:t d7d5 e4d5:t f6d5 g5f7:t e8f7 d1f3:t f7e6 b1c3:t c6d4 c4d5:t e6d7"],
        ["w","Fried Liver Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t g8f6 f3g5:t d7d5 e4d5:t f6d5 g5f7:t e8f7 d1f3:t f7e8 c4d5:t d8f6 d5c6:t f6c6"],
        ["w","Fried Liver Attack","e2e4:t e7e5 g1f3:t d7d5"],
        ["w","Fried Liver Attack","e2e4:t e7e5 g1f3:t d7d6"],
        ["w","Fried Liver Attack","e2e4:t e7e5 g1f3:t g8f6"],
        ["w","Fried Liver Attack","e2e4:t e7e6"],
        ["w","Goring Gambit","e2e4:t c7c5"],
        ["w","Goring Gambit","e2e4:t c7c6"],
        ["w","Goring Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t c6d4"],
        ["w","Goring Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t d7d5"],
        ["w","Goring Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 c2c3:g d4c3 f1c4:t c3b2 c1b2:t f8b4 b1c3:t g8f6 e1g1:t b4c3 b2c3:t e8g8"],
        ["w","Goring Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 c2c3:g d4c3 f1c4:t c3b2 c1b2:t g8f6 e1g1:t f8e7 f3g5:g e8g8 e4e5:t d7d5"],
        ["w","Goring Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 c2c3:g d4c3 f1c4:t c3c2 d1c2:t d7d6 e1g1:t c8e6 c4e6:t f7e6 f3g5:t"],
        ["w","Goring Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 c2c3:g d4c3 f1c4:t c3c2 d1c2:t g8f6 e4e5:t d7d5 c4b5:t f6d7 b5c6:t b7c6"],
        ["w","Goring Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 c2c3:g d4c3 f1c4:t f8b4 e1g1:t c3b2 c1b2:t g8f6 f3g5:t e8g8 e4e5:t c6e5"],
        ["w","Goring Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 c2c3:g d4c3 f1c4:t f8b4 e1g1:t g8f6 e4e5:t c3b2 c1b2:t f6h5 d1d5:t e8g8"],
        ["w","Goring Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 c2c3:g d7d5"],
        ["w","Goring Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 c2c3:g g8f6"],
        ["w","Goring Gambit","e2e4:t e7e5 g1f3:t d7d5"],
        ["w","Goring Gambit","e2e4:t e7e5 g1f3:t d7d6"],
        ["w","Goring Gambit","e2e4:t e7e5 g1f3:t g8f6"],
        ["w","Goring Gambit","e2e4:t e7e6"],
        ["b","Icelandic Gambit","c2c4"],
        ["b","Icelandic Gambit","d2d4"],
        ["b","Icelandic Gambit","e2e4 d7d5:g d2d3"],
        ["b","Icelandic Gambit","e2e4 d7d5:g e4d5 g8f6:t c2c4 e7e6:g b1c3"],
        ["b","Icelandic Gambit","e2e4 d7d5:g e4d5 g8f6:t c2c4 e7e6:g d5e6 c8e6:t b1c3 f8b4:t d2d3 b8c6:t g1f3 b4c3:g b2c3 d8e7:t c1e3 f6g4:t"],
        ["b","Icelandic Gambit","e2e4 d7d5:g e4d5 g8f6:t c2c4 e7e6:g d5e6 c8e6:t b1c3 f8b4:t f1e2 d8e7:t g1f3 b4c3:g b2c3 e6c4:t d2d3 c4a6:t"],
        ["b","Icelandic Gambit","e2e4 d7d5:g e4d5 g8f6:t c2c4 e7e6:g d5e6 c8e6:t b1c3 f8b4:t g1f3 e8g8:g f1e2 c7c5:t e1g1 b8c6:t a2a3 b4c3:t"],
        ["b","Icelandic Gambit","e2e4 d7d5:g e4d5 g8f6:t c2c4 e7e6:g d5e6 c8e6:t f1e2"],
        ["b","Icelandic Gambit","e2e4 d7d5:g e4d5 g8f6:t c2c4 e7e6:g d5e6 c8e6:t g1f3 c7c5:t b1c3 b8c6:t f1e2 d8d7:t d2d3 h7h6:t c1e3 f6g4:t"],
        ["b","Icelandic Gambit","e2e4 d7d5:g e4d5 g8f6:t c2c4 e7e6:g d5e6 c8e6:t g1f3 c7c5:t f1e2 b8c6:t b1c3 d8d7:t d2d3 h7h6:t c1e3 f6g4:t"],
        ["b","Icelandic Gambit","e2e4 d7d5:g e4d5 g8f6:t c2c4 e7e6:g g1f3"],
        ["b","Icelandic Gambit","e2e4 d7d5:g e4d5 g8f6:t d2d4"],
        ["b","Icelandic Gambit","e2e4 d7d5:g e4d5 g8f6:t f1b5"],
        ["b","Icelandic Gambit","e2e4 d7d5:g e4d5 g8f6:t g1f3"],
        ["b","Icelandic Gambit","e2e4 d7d5:g e4e5"],
        ["b","Icelandic Gambit","g1f3"],
        ["w","Italian Rousseau","e2e4:t c7c5"],
        ["w","Italian Rousseau","e2e4:t c7c6"],
        ["w","Italian Rousseau","e2e4:t e7e5 g1f3:t b8c6 f1c4:t d7d6"],
        ["w","Italian Rousseau","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f7f5 d2d3:t f5e4 d3e4:t d7d6 f3g5:t d8e7"],
        ["w","Italian Rousseau","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f7f5 d2d3:t f5e4 d3e4:t d7d6 f3g5:t g8h6 e1g1:t c8g4 f2f3:t f8e7 f3g4:t e7g5"],
        ["w","Italian Rousseau","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f7f5 d2d3:t f5e4 d3e4:t d8f6 e1g1:t f6d6 c1d2:t f8e7 b1c3:t d6g6 c3d5:t e7d8"],
        ["w","Italian Rousseau","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f7f5 d2d3:t f5e4 d3e4:t d8f6 e1g1:t h7h6 b1c3:t g8e7 c3d5:t e7d5 e4d5:t c6e7"],
        ["w","Italian Rousseau","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f7f5 d2d3:t f5e4 d3e4:t g8f6 f3g5:t d7d5 e4d5:t c6a5 c4b5:g c7c6 d5c6:t d8d1"],
        ["w","Italian Rousseau","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f7f5 d2d3:t f5e4 d3e4:t g8f6 f3g5:t d7d5 e4d5:t f6d5"],
        ["w","Italian Rousseau","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f7f5 d2d3:t f5e4 d3e4:t g8f6 f3g5:t f8c5 g5f7:g c5f2 e1f2:t f6e4 f2e3:t d8h4"],
        ["w","Italian Rousseau","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f7f5 d2d3:t f8e7 a2a4:t a7a6"],
        ["w","Italian Rousseau","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f7f5 d2d3:t f8e7 a2a4:t d7d6 a4a5:t a7a6 b1c3:t"],
        ["w","Italian Rousseau","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f7f5 d2d3:t f8e7 a2a4:t d7d6 a4a5:t f5f4"],
        ["w","Italian Rousseau","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f7f5 d2d3:t g8f6"],
        ["w","Italian Rousseau","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8c5"],
        ["w","Italian Rousseau","e2e4:t e7e5 g1f3:t b8c6 f1c4:t g8f6"],
        ["w","Italian Rousseau","e2e4:t e7e5 g1f3:t d7d5"],
        ["w","Italian Rousseau","e2e4:t e7e5 g1f3:t d7d6"],
        ["w","Italian Rousseau","e2e4:t e7e5 g1f3:t g8f6"],
        ["w","Italian Rousseau","e2e4:t e7e6"],
        ["w","King's Gambit, Kieseritzky","e2e4:t c7c5"],
        ["w","King's Gambit, Kieseritzky","e2e4:t c7c6"],
        ["w","King's Gambit, Kieseritzky","e2e4:t e7e5 f2f4:g b8c6"],
        ["w","King's Gambit, Kieseritzky","e2e4:t e7e5 f2f4:g d7d5"],
        ["w","King's Gambit, Kieseritzky","e2e4:t e7e5 f2f4:g d7d6"],
        ["w","King's Gambit, Kieseritzky","e2e4:t e7e5 f2f4:g e5f4 g1f3:t d7d5"],
        ["w","King's Gambit, Kieseritzky","e2e4:t e7e5 f2f4:g e5f4 g1f3:t f8e7"],
        ["w","King's Gambit, Kieseritzky","e2e4:t e7e5 f2f4:g e5f4 g1f3:t g7g5 h2h4:g d7d5"],
        ["w","King's Gambit, Kieseritzky","e2e4:t e7e5 f2f4:g e5f4 g1f3:t g7g5 h2h4:g g5g4 f3e5:t d8e7 d2d4:t d7d6 e5g4:t e7e4 d1e2:t e4e2 f1e2:t h7h5"],
        ["w","King's Gambit, Kieseritzky","e2e4:t e7e5 f2f4:g e5f4 g1f3:t g7g5 h2h4:g g5g4 f3e5:t d8e7 d2d4:t g8f6 f1c4:t d7d5 e4d5:t b8d7 c1f4:t d7e5"],
        ["w","King's Gambit, Kieseritzky","e2e4:t e7e5 f2f4:g e5f4 g1f3:t g7g5 h2h4:g g5g4 f3e5:t f8g7 d2d4:t d7d6 e5f7:g e8f7 f1c4:g f7e8 b1c3:t"],
        ["w","King's Gambit, Kieseritzky","e2e4:t e7e5 f2f4:g e5f4 g1f3:t g7g5 h2h4:g g5g4 f3e5:t f8g7 d2d4:t g8f6"],
        ["w","King's Gambit, Kieseritzky","e2e4:t e7e5 f2f4:g e5f4 g1f3:t g7g5 h2h4:g g5g4 f3e5:t g8f6 f1c4:t b8c6 d2d4:t d7d5 e4d5:t c6e5 d4e5:t d8e7"],
        ["w","King's Gambit, Kieseritzky","e2e4:t e7e5 f2f4:g e5f4 g1f3:t g7g5 h2h4:g g5g4 f3e5:t g8f6 f1c4:t d7d5 e4d5:t f8d6 d2d4:t e8g8 c1f4:t f6h5"],
        ["w","King's Gambit, Kieseritzky","e2e4:t e7e5 f2f4:g e5f4 g1f3:t g7g5 h2h4:g g5g4 f3e5:t g8f6 f1c4:t d7d5 e4d5:t f8d6 d2d4:t f6h5 e1g1:t e8g8"],
        ["w","King's Gambit, Kieseritzky","e2e4:t e7e5 f2f4:g e5f4 g1f3:t g7g5 h2h4:g g5g4 f3e5:t g8f6 f1c4:t d7d5 e4d5:t f8g7 d2d4:t e8g8 c1f4:t f6d5"],
        ["w","King's Gambit, Kieseritzky","e2e4:t e7e5 f2f4:g e5f4 g1f3:t g8f6"],
        ["w","King's Gambit, Kieseritzky","e2e4:t e7e6"],
        ["w","King's Gambit, Muzio","e2e4:t c7c5"],
        ["w","King's Gambit, Muzio","e2e4:t c7c6"],
        ["w","King's Gambit, Muzio","e2e4:t e7e5 f2f4:x b8c6"],
        ["w","King's Gambit, Muzio","e2e4:t e7e5 f2f4:x d7d5"],
        ["w","King's Gambit, Muzio","e2e4:t e7e5 f2f4:x d7d6"],
        ["w","King's Gambit, Muzio","e2e4:t e7e5 f2f4:x e5f4 g1f3:t d7d5"],
        ["w","King's Gambit, Muzio","e2e4:t e7e5 f2f4:x e5f4 g1f3:t d7d6"],
        ["w","King's Gambit, Muzio","e2e4:t e7e5 f2f4:x e5f4 g1f3:t f8e7"],
        ["w","King's Gambit, Muzio","e2e4:t e7e5 f2f4:x e5f4 g1f3:t g7g5 f1c4:x b8c6 d2d4:t f8g7 h2h4:t h7h6 h4g5:g h6g5 h1h8:t g7h8 e4e5:t d7d5"],
        ["w","King's Gambit, Muzio","e2e4:t e7e5 f2f4:x e5f4 g1f3:t g7g5 f1c4:x b8c6 d2d4:t g5g4 c1f4:g g4f3 d1f3:t d8h4 f4g3:x h4f6 f3f6:t g8f6"],
        ["w","King's Gambit, Muzio","e2e4:t e7e5 f2f4:x e5f4 g1f3:t g7g5 f1c4:x f8g7 b1c3:t"],
        ["w","King's Gambit, Muzio","e2e4:t e7e5 f2f4:x e5f4 g1f3:t g7g5 f1c4:x g5g4 e1g1:t d7d5 e4d5:t f8g7 d1e2:t g8e7 f3e5:t e8g8 b1c3:t c7c6"],
        ["w","King's Gambit, Muzio","e2e4:t e7e5 f2f4:x e5f4 g1f3:t g7g5 f1c4:x g5g4 e1g1:t d7d5 e4d5:t g4f3 d1f3:t f8d6 d2d4:t g8e7 c1f4:t d6f4"],
        ["w","King's Gambit, Muzio","e2e4:t e7e5 f2f4:x e5f4 g1f3:t g7g5 f1c4:x g5g4 e1g1:t g4f3 d1f3:t d8f6 d2d3:t b8c6 c1f4:t d7d6 b1c3:t f6g7"],
        ["w","King's Gambit, Muzio","e2e4:t e7e6"],
        ["b","Lasker Trap","c2c4"],
        ["b","Lasker Trap","d2d4 d7d5:t c1f4"],
        ["b","Lasker Trap","d2d4 d7d5:t c2c4 e7e5:g b1c3"],
        ["b","Lasker Trap","d2d4 d7d5:t c2c4 e7e5:g c4d5"],
        ["b","Lasker Trap","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t b1d2"],
        ["b","Lasker Trap","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t e2e3 f8b4:t b1d2 d4e3:t f2e3 d8h4:t g2g3 h4e4:t g1f3 b8c6:t a2a3 b4d2:t"],
        ["b","Lasker Trap","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t e2e3 f8b4:t c1d2 d4e3:t d2b4"],
        ["b","Lasker Trap","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t e2e3 f8b4:t c1d2 d4e3:t f2e3 b4d2:t d1d2 d8d2:t b1d2 b8c6:t g1f3 c8d7:t"],
        ["b","Lasker Trap","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t e2e3 f8b4:t e1e2 c8e6:t b2b3 c7c5:t a2a3 b4a5:t b3b4 e6c4:x e2e1 c4f1:t"],
        ["b","Lasker Trap","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t e2e3 f8b4:t e1e2 c8e6:t d1d3 b8c6:t g1f3 d4e3:t c1e3 d8d3:t e2d3 e8c8:t"],
        ["b","Lasker Trap","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t g2g3 b8c6:t b1d2"],
        ["b","Lasker Trap","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t g2g3 b8c6:t g1f3 f8b4:g b1d2 a7a5:t"],
        ["b","Lasker Trap","d2d4 d7d5:t c2c4 e7e5:g d4e5 d5d4:t g2g3 b8c6:t g1f3 f8b4:g c1d2"],
        ["b","Lasker Trap","d2d4 d7d5:t e2e3"],
        ["b","Lasker Trap","d2d4 d7d5:t g1f3"],
        ["b","Lasker Trap","e2e4"],
        ["b","Lasker Trap","g1f3"],
        ["b","Latvian Gambit","d2d4"],
        ["b","Latvian Gambit","e2e3"],
        ["b","Latvian Gambit","e2e4 e7e5:t b1c3 g8f6:t d2d4"],
        ["b","Latvian Gambit","e2e4 e7e5:t b1c3 g8f6:t f1c4"],
        ["b","Latvian Gambit","e2e4 e7e5:t b1c3 g8f6:t g1f3 b8c6:t d2d4 e5d4:t c3d5"],
        ["b","Latvian Gambit","e2e4 e7e5:t b1c3 g8f6:t g1f3 b8c6:t d2d4 e5d4:t f3d4 f8b4:t d4c6 b4c3:x b2c3 b7c6:t f1d3 e8g8:t e1g1 f8e8:t"],
        ["b","Latvian Gambit","e2e4 e7e5:t b1c3 g8f6:t g1f3 b8c6:t d2d4 e5d4:t f3d4 f8b4:t f2f3 e8g8:t d4c6 b4c3:t"],
        ["b","Latvian Gambit","e2e4 e7e5:t b1c3 g8f6:t g1f3 b8c6:t f1b5 c6d4:t f3d4 e5d4:t c3d5 f6d5:t e4d5 d8e7:t d1e2 a7a6:t b5d3 e7e2:t"],
        ["b","Latvian Gambit","e2e4 e7e5:t b1c3 g8f6:t g1f3 b8c6:t f1b5 c6d4:t f3d4 e5d4:t e4e5 d4c3:t e5f6 c3d2:g c1d2 d8f6:t e1g1 f6d6:t"],
        ["b","Latvian Gambit","e2e4 e7e5:t b1c3 g8f6:t g1f3 b8c6:t f1b5 c6d4:t f3e5 d8e7:t e5f3 d4b5:t c3b5 e7e4:t e1f1 e4c4:t d1e2 c4e2:t"],
        ["b","Latvian Gambit","e2e4 e7e5:t d1h5"],
        ["b","Latvian Gambit","e2e4 e7e5:t d2d4"],
        ["b","Latvian Gambit","e2e4 e7e5:t g1f3"],
        ["b","Latvian Gambit","g1f3"],
        ["w","Legal Trap","e2e4:t c7c5"],
        ["w","Legal Trap","e2e4:t c7c6"],
        ["w","Legal Trap","e2e4:t e7e5 g1f3:t b8c6"],
        ["w","Legal Trap","e2e4:t e7e5 g1f3:t d7d5"],
        ["w","Legal Trap","e2e4:t e7e5 g1f3:t d7d6 f1c4:t b8c6"],
        ["w","Legal Trap","e2e4:t e7e5 g1f3:t d7d6 f1c4:t c8g4 b1c3:t b8c6 h2h3:t g4e6"],
        ["w","Legal Trap","e2e4:t e7e5 g1f3:t d7d6 f1c4:t c8g4 b1c3:t b8c6 h2h3:t g4f3 d1f3:t d8d7 c3e2:t g8f6 e1g1:t"],
        ["w","Legal Trap","e2e4:t e7e5 g1f3:t d7d6 f1c4:t c8g4 b1c3:t b8c6 h2h3:t g4f3 d1f3:t g8f6 c3d5:t c6d4 d5f6:t d8f6 f3f6:t g7f6"],
        ["w","Legal Trap","e2e4:t e7e5 g1f3:t d7d6 f1c4:t c8g4 b1c3:t g7g6 f3e5:t d6e5 d1g4:t b8c6 d2d3:t c6d4 g4g3:t f8d6 e1d1:t g8f6"],
        ["w","Legal Trap","e2e4:t e7e5 g1f3:t d7d6 f1c4:t c8g4 b1c3:t g7g6 f3e5:t d6e5 d1g4:t g8f6 g4f3:t d8e7 c3d5:t f6d5 c4d5:t c7c6"],
        ["w","Legal Trap","e2e4:t e7e5 g1f3:t d7d6 f1c4:t c8g4 b1c3:t g7g6 f3e5:t g4d1"],
        ["w","Legal Trap","e2e4:t e7e5 g1f3:t d7d6 f1c4:t c8g4 b1c3:t g7g6 f3e5:t g4e6 c4e6:t d6e5 e6d5:t c7c6 d5b3:t g8f6 f2f4:t f6h5"],
        ["w","Legal Trap","e2e4:t e7e5 g1f3:t d7d6 f1c4:t c8g4 b1c3:t g7g6 f3e5:t g4e6 c4e6:t f7e6 e5f3:t g8f6 d2d4:t f8g7 f3g5:t d8e7"],
        ["w","Legal Trap","e2e4:t e7e5 g1f3:t d7d6 f1c4:t c8g4 b1c3:t g8f6"],
        ["w","Legal Trap","e2e4:t e7e5 g1f3:t d7d6 f1c4:t f8e7"],
        ["w","Legal Trap","e2e4:t e7e5 g1f3:t d7d6 f1c4:t g8f6"],
        ["w","Legal Trap","e2e4:t e7e5 g1f3:t g8f6"],
        ["w","Legal Trap","e2e4:t e7e6"],
        ["b","Marshall Attack","d2d4"],
        ["b","Marshall Attack","e2e3"],
        ["b","Marshall Attack","e2e4 e7e5:t b1c3"],
        ["b","Marshall Attack","e2e4 e7e5:t d1h5"],
        ["b","Marshall Attack","e2e4 e7e5:t d2d4"],
        ["b","Marshall Attack","e2e4 e7e5:t g1f3 b8c6:t d2d4"],
        ["b","Marshall Attack","e2e4 e7e5:t g1f3 b8c6:t f1b5 a7a6:t b5a4 g8f6:t b1c3"],
        ["b","Marshall Attack","e2e4 e7e5:t g1f3 b8c6:t f1b5 a7a6:t b5a4 g8f6:t d2d4 c6d4:t f3d4 e5d4:t e4e5 f6e4:t d1d4 e4c5:t b1c3 b7b5:t"],
        ["b","Marshall Attack","e2e4 e7e5:t g1f3 b8c6:t f1b5 a7a6:t b5a4 g8f6:t d2d4 c6d4:t f3e5 d8e7:t"],
        ["b","Marshall Attack","e2e4 e7e5:t g1f3 b8c6:t f1b5 a7a6:t b5a4 g8f6:t e1g1 f8e7:t b1c3 b7b5:t a4b3 d7d6:t c3d5 c6a5:t d5e7 d8e7:t"],
        ["b","Marshall Attack","e2e4 e7e5:t g1f3 b8c6:t f1b5 a7a6:t b5a4 g8f6:t e1g1 f8e7:t d2d4 c6d4:t f3d4 e5d4:t e4e5 f6e4:t d1g4 e4g5:t"],
        ["b","Marshall Attack","e2e4 e7e5:t g1f3 b8c6:t f1b5 a7a6:t b5a4 g8f6:t e1g1 f8e7:t f1e1 b7b5:t a4b3 e8g8:t c2c3 d7d5:t d2d4 d5e4:t"],
        ["b","Marshall Attack","e2e4 e7e5:t g1f3 b8c6:t f1b5 a7a6:t b5a4 g8f6:t e1g1 f8e7:t f1e1 b7b5:t a4b3 e8g8:t c2c3 d7d5:t e4d5 f6d5:t"],
        ["b","Marshall Attack","e2e4 e7e5:t g1f3 b8c6:t f1b5 a7a6:t b5a4 g8f6:t e1g1 f8e7:t f1e1 b7b5:t a4b3 e8g8:t d2d4 c6d4:t f3d4 e5d4:t"],
        ["b","Marshall Attack","e2e4 e7e5:t g1f3 b8c6:t f1b5 a7a6:t b5c4"],
        ["b","Marshall Attack","e2e4 e7e5:t g1f3 b8c6:t f1b5 a7a6:t b5c6"],
        ["b","Marshall Attack","e2e4 e7e5:t g1f3 b8c6:t f1c4"],
        ["b","Marshall Attack","g1f3"],
        ["w","Max Lange Attack","e2e4:t c7c5"],
        ["w","Max Lange Attack","e2e4:t c7c6"],
        ["w","Max Lange Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t d7d6"],
        ["w","Max Lange Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8c5"],
        ["w","Max Lange Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t f8e7"],
        ["w","Max Lange Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t g8f6 d2d4:g d7d6 f3g5:t d6d5 e4d5:t"],
        ["w","Max Lange Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t g8f6 d2d4:g e5d4 e1g1:t f6e4 f1e1:t d7d5 c4d5:t d8d5 b1c3:t d5c4 f3d2:t c4a6"],
        ["w","Max Lange Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t g8f6 d2d4:g e5d4 e1g1:t f8c5 e4e5:t d7d5 e5f6:t d5c4 f1e1:t c8e6 f3g5:t d8d5"],
        ["w","Max Lange Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t g8f6 d2d4:g e5d4 e1g1:t f8c5 e4e5:t d7d5 e5f6:t d5c4 f1e1:t c8e6 f3g5:t g7g6"],
        ["w","Max Lange Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t g8f6 d2d4:g e5d4 e1g1:t f8c5 e4e5:t d7d5 e5f6:t d5c4 f1e1:t e8f8 c1g5:t g7f6"],
        ["w","Max Lange Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t g8f6 d2d4:g e5d4 e1g1:t f8c5 e4e5:t f6g4 c2c3:t d4d3 c1f4:t d7d6 f4g5:g d8d7"],
        ["w","Max Lange Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t g8f6 d2d4:g e5d4 e1g1:t f8e7 f3d4:t c6d4 d1d4:t d7d6 c1f4:t e8g8 b1c3:t f6d7"],
        ["w","Max Lange Attack","e2e4:t e7e5 g1f3:t b8c6 f1c4:t g8f6 d2d4:g e5d4 e1g1:t f8e7 f3d4:t d7d6 d4c6:t b7c6 b1c3:t a7a5 b2b3:t a5a4"],
        ["w","Max Lange Attack","e2e4:t e7e5 g1f3:t d7d5"],
        ["w","Max Lange Attack","e2e4:t e7e5 g1f3:t d7d6"],
        ["w","Max Lange Attack","e2e4:t e7e5 g1f3:t g8f6"],
        ["w","Max Lange Attack","e2e4:t e7e6"],
        ["b","Morra Siberian line","d2d4"],
        ["b","Morra Siberian line","e2e3"],
        ["b","Morra Siberian line","e2e4 c7c5:t b1c3"],
        ["b","Morra Siberian line","e2e4 c7c5:t d2d4 c5d4:t c2c3 d4c3:t b1c3 b8c6:t f1c4 e7e6:t d1e2"],
        ["b","Morra Siberian line","e2e4 c7c5:t d2d4 c5d4:t c2c3 d4c3:t b1c3 b8c6:t f1c4 e7e6:t g1f3 d7d6:t d1e2 f8e7:t e1g1 g8f6:t"],
        ["b","Morra Siberian line","e2e4 c7c5:t d2d4 c5d4:t c2c3 d4c3:t b1c3 b8c6:t f1e2"],
        ["b","Morra Siberian line","e2e4 c7c5:t d2d4 c5d4:t c2c3 d4c3:t b1c3 b8c6:t g1f3 d7d6:t d1b3 e7e6:t c1f4 g8f6:t e1c1 f6h5:t f4e3 c8d7:t"],
        ["b","Morra Siberian line","e2e4 c7c5:t d2d4 c5d4:t c2c3 d4c3:t b1c3 b8c6:t g1f3 d7d6:t f1b5 e7e5:t d1d5 g8f6:t b5c6 b7c6:t d5c6 c8d7:t"],
        ["b","Morra Siberian line","e2e4 c7c5:t d2d4 c5d4:t c2c3 d4c3:t b1c3 b8c6:t g1f3 d7d6:t f1c4 e7e6:t d1e2 f8e7:t e1g1 g8f6:t f1d1 e6e5:t"],
        ["b","Morra Siberian line","e2e4 c7c5:t d2d4 c5d4:t c2c3 d4c3:t b1c3 b8c6:t g1f3 d7d6:t f1c4 e7e6:t e1g1 g8f6:t d1e2 f8e7:t f1d1 e6e5:t"],
        ["b","Morra Siberian line","e2e4 c7c5:t d2d4 c5d4:t c2c3 d4c3:t b1c3 b8c6:t g1f3 d7d6:t f1c4 e7e6:t e1g1 g8f6:t h2h3 f8e7:t d1e2 e8g8:t"],
        ["b","Morra Siberian line","e2e4 c7c5:t d2d4 c5d4:t c2c3 d4c3:t g1f3"],
        ["b","Morra Siberian line","e2e4 c7c5:t d2d4 c5d4:t d1d4"],
        ["b","Morra Siberian line","e2e4 c7c5:t d2d4 c5d4:t g1e2"],
        ["b","Morra Siberian line","e2e4 c7c5:t d2d4 c5d4:t g1f3"],
        ["b","Morra Siberian line","e2e4 c7c5:t f1e2"],
        ["b","Morra Siberian line","e2e4 c7c5:t g1f3"],
        ["b","Morra Siberian line","g1f3"],
        ["w","Morra, Siberian trap","e2e4:t c7c5 d2d4:t c5d4 c2c3:g d4c3 b1c3:t b8c6 g1f3:t d7d6 f1c4:t a7a6 e1g1:t e7e6 d1e2:t f8e7 f1d1:t c8d7"],
        ["w","Morra, Siberian trap","e2e4:t c7c5 d2d4:t c5d4 c2c3:g d4c3 b1c3:t b8c6 g1f3:t d7d6 f1c4:t e7e6 d1e2:t f8e7 e1g1:t g8f6 f1d1:t e6e5"],
        ["w","Morra, Siberian trap","e2e4:t c7c5 d2d4:t c5d4 c2c3:g d4c3 b1c3:t b8c6 g1f3:t d7d6 f1c4:t g8f6 e1g1:g c8g4 d1b3:t g4e6 c4e6:t f7e6"],
        ["w","Morra, Siberian trap","e2e4:t c7c5 d2d4:t c5d4 c2c3:g d4c3 b1c3:t b8c6 g1f3:t d7d6 f1c4:t g8f6 e1g1:g e7e6 d1e2:t f8e7 f1d1:t e6e5"],
        ["w","Morra, Siberian trap","e2e4:t c7c5 d2d4:t c5d4 c2c3:g d4c3 b1c3:t b8c6 g1f3:t e7e6 f1e2:t d7d6 e1g1:t f8e7 d1b3:t g8f6 f1d1:t d8c7"],
        ["w","Morra, Siberian trap","e2e4:t c7c5 d2d4:t c5d4 c2c3:g d4c3 b1c3:t b8c6 g1f3:t e7e6 f1e2:t f8e7 d1a4:t d7d6 e4e5:t d6e5 f3e5:t c8d7"],
        ["w","Morra, Siberian trap","e2e4:t c7c5 d2d4:t c5d4 c2c3:g d4c3 b1c3:t b8c6 g1f3:t g8f6 e4e5:t f6g4 d1e2:t"],
        ["w","Morra, Siberian trap","e2e4:t c7c5 d2d4:t c5d4 c2c3:g d4c3 b1c3:t d7d6"],
        ["w","Morra, Siberian trap","e2e4:t c7c5 d2d4:t c5d4 c2c3:g d4c3 b1c3:t e7e6"],
        ["w","Morra, Siberian trap","e2e4:t c7c5 d2d4:t c5d4 c2c3:g d7d5"],
        ["w","Morra, Siberian trap","e2e4:t c7c5 d2d4:t c5d4 c2c3:g g8f6"],
        ["w","Morra, Siberian trap","e2e4:t c7c5 d2d4:t e7e6"],
        ["w","Morra, Siberian trap","e2e4:t c7c6"],
        ["w","Morra, Siberian trap","e2e4:t e7e5"],
        ["w","Morra, Siberian trap","e2e4:t e7e6"],
        ["b","Poisoned Pawn Najdorf","c2c4"],
        ["b","Poisoned Pawn Najdorf","d2d4"],
        ["b","Poisoned Pawn Najdorf","e2e4 c7c5:t b1c3"],
        ["b","Poisoned Pawn Najdorf","e2e4 c7c5:t f1e2"],
        ["b","Poisoned Pawn Najdorf","e2e4 c7c5:t g1e2"],
        ["b","Poisoned Pawn Najdorf","e2e4 c7c5:t g1f3 d7d6:t a2a4"],
        ["b","Poisoned Pawn Najdorf","e2e4 c7c5:t g1f3 d7d6:t b1a3"],
        ["b","Poisoned Pawn Najdorf","e2e4 c7c5:t g1f3 d7d6:t b1c3"],
        ["b","Poisoned Pawn Najdorf","e2e4 c7c5:t g1f3 d7d6:t d2d4 c5d4:t d1d4"],
        ["b","Poisoned Pawn Najdorf","e2e4 c7c5:t g1f3 d7d6:t d2d4 c5d4:t f1b5"],
        ["b","Poisoned Pawn Najdorf","e2e4 c7c5:t g1f3 d7d6:t d2d4 c5d4:t f3d4 g8f6:t b1c3 a7a6:t c1e3 e7e5:t d4b3 f6g4:t f1c4 g4e3:t f2e3 f8e7:t"],
        ["b","Poisoned Pawn Najdorf","e2e4 c7c5:t g1f3 d7d6:t d2d4 c5d4:t f3d4 g8f6:t b1c3 a7a6:t c1g5 e7e6:t d1d2 b7b5:t f2f3 h7h6:t g5e3 c8b7:t"],
        ["b","Poisoned Pawn Najdorf","e2e4 c7c5:t g1f3 d7d6:t d2d4 c5d4:t f3d4 g8f6:t b1c3 a7a6:t c1g5 e7e6:t f2f4 d8b6:t d1d2 b6b2:t a1b1 b2a3:t"],
        ["b","Poisoned Pawn Najdorf","e2e4 c7c5:t g1f3 d7d6:t d2d4 c5d4:t f3d4 g8f6:t b1c3 a7a6:t c1g5 e7e6:t f2f4 d8b6:t g5f6 g7f6:t d1d2 b6b2:t"],
        ["b","Poisoned Pawn Najdorf","e2e4 c7c5:t g1f3 d7d6:t d2d4 c5d4:t f3d4 g8f6:t b1c3 a7a6:t f1e2 e7e5:t d4b3 f8e7:t c1e3 c8e6:t c3d5 f6d5:t"],
        ["b","Poisoned Pawn Najdorf","e2e4 c7c5:t g1f3 d7d6:t d2d4 c5d4:t f3d4 g8f6:t f1b5"],
        ["b","Poisoned Pawn Najdorf","e2e4 c7c5:t g1f3 d7d6:t d2d4 c5d4:t f3d4 g8f6:t f1d3 b8c6:t c1e3"],
        ["b","Poisoned Pawn Najdorf","e2e4 c7c5:t g1f3 d7d6:t d2d4 c5d4:t f3d4 g8f6:t f1d3 b8c6:t d4c6 b7c6:t e1g1 g7g6:t b2b3 f8g7:t"],
        ["b","Poisoned Pawn Najdorf","g1f3"],
        ["w","Ponziani trap","e2e4:t c7c5"],
        ["w","Ponziani trap","e2e4:t c7c6"],
        ["w","Ponziani trap","e2e4:t e7e5 g1f3:t b8c6 c2c3:g d7d5 d1a4:t c8d7 e4d5:t c6d4 a4d1:t d4f3 d1f3:t g8f6 f1c4:t e5e4 f3e2:t f8d6"],
        ["w","Ponziani trap","e2e4:t e7e5 g1f3:t b8c6 c2c3:g d7d5 d1a4:t f7f6"],
        ["w","Ponziani trap","e2e4:t e7e5 g1f3:t b8c6 c2c3:g d7d5 d1a4:t g8f6 f3e5:t f6e4 e5c6:t b7c6 a4c6:t c8d7 c6d5:t e4f6 d5f3:t f8d6"],
        ["w","Ponziani trap","e2e4:t e7e5 g1f3:t b8c6 c2c3:g d7d5 d1a4:t g8f6 f3e5:t f6e4 e5c6:t d8d7 d2d3:t e4f6 g2g3:t f8d6 f1g2:t e8g8"],
        ["w","Ponziani trap","e2e4:t e7e5 g1f3:t b8c6 c2c3:g d7d5 d1a4:t g8f6 f3e5:t f8d6 e5c6:t b7c6 d2d4:t f6e4 a4c6:t c8d7 c6d5:t e8g8"],
        ["w","Ponziani trap","e2e4:t e7e5 g1f3:t b8c6 c2c3:g f7f5"],
        ["w","Ponziani trap","e2e4:t e7e5 g1f3:t b8c6 c2c3:g g8e7"],
        ["w","Ponziani trap","e2e4:t e7e5 g1f3:t b8c6 c2c3:g g8f6 d2d4:t e5d4"],
        ["w","Ponziani trap","e2e4:t e7e5 g1f3:t b8c6 c2c3:g g8f6 d2d4:t f6e4 f1d3:t d7d5 f3e5:t c6e5"],
        ["w","Ponziani trap","e2e4:t e7e5 g1f3:t b8c6 c2c3:g g8f6 d2d4:t f6e4 f1d3:t d7d5 f3e5:t d8f6 d3e4:g d5e4 e5c6:t"],
        ["w","Ponziani trap","e2e4:t e7e5 g1f3:t b8c6 c2c3:g g8f6 d2d4:t f6e4 f1d3:t f7f5"],
        ["w","Ponziani trap","e2e4:t e7e5 g1f3:t d7d5"],
        ["w","Ponziani trap","e2e4:t e7e5 g1f3:t d7d6"],
        ["w","Ponziani trap","e2e4:t e7e5 g1f3:t g8f6"],
        ["w","Ponziani trap","e2e4:t e7e6"],
        ["w","Queen's Gambit trap","d2d4:t c7c6"],
        ["w","Queen's Gambit trap","d2d4:t d7d5 c2c4:t c7c5"],
        ["w","Queen's Gambit trap","d2d4:t d7d5 c2c4:t c7c6"],
        ["w","Queen's Gambit trap","d2d4:t d7d5 c2c4:t d5c4 e2e3:t b7b5 a2a4:t a7a6"],
        ["w","Queen's Gambit trap","d2d4:t d7d5 c2c4:t d5c4 e2e3:t b7b5 a2a4:t b5b4 d1f3:t c7c6 f1c4:t e7e6 g1e2:t g8f6 e1g1:t f8e7 e3e4:t e8g8"],
        ["w","Queen's Gambit trap","d2d4:t d7d5 c2c4:t d5c4 e2e3:t b7b5 a2a4:t b5b4 d1f3:t c7c6 f1c4:t g8f6 g1e2:t e7e6 e3e4:t"],
        ["w","Queen's Gambit trap","d2d4:t d7d5 c2c4:t d5c4 e2e3:t b7b5 a2a4:t c7c6 a4b5:t c6b5"],
        ["w","Queen's Gambit trap","d2d4:t d7d5 c2c4:t d5c4 e2e3:t b7b5 a2a4:t c7c6 a4b5:t e7e6 f1c4:t f8e7 g1f3:t g8f6 d1e2:t c8b7 c1d2:t e8g8"],
        ["w","Queen's Gambit trap","d2d4:t d7d5 c2c4:t d5c4 e2e3:t b7b5 a2a4:t c7c6 a4b5:t e7e6 f1c4:t g8f6 g1f3:t f8e7 d1e2:t c8b7 c1d2:t e8g8"],
        ["w","Queen's Gambit trap","d2d4:t d7d5 c2c4:t d5c4 e2e3:t b7b5 a2a4:t c7c6 a4b5:t g8f6 f1c4:t c8d7 b5c6:t d7c6 g1f3:t e7e6 e1g1:t b8d7"],
        ["w","Queen's Gambit trap","d2d4:t d7d5 c2c4:t d5c4 e2e3:t b7b5 a2a4:t c7c6 a4b5:t g8f6 f1c4:t e7e6 g1f3:t f8e7 e1g1:t c8b7 d1e2:t e8g8"],
        ["w","Queen's Gambit trap","d2d4:t d7d5 c2c4:t d5c4 e2e3:t c7c5"],
        ["w","Queen's Gambit trap","d2d4:t d7d5 c2c4:t d5c4 e2e3:t e7e6"],
        ["w","Queen's Gambit trap","d2d4:t d7d5 c2c4:t d5c4 e2e3:t g8f6"],
        ["w","Queen's Gambit trap","d2d4:t d7d5 c2c4:t e7e6"],
        ["w","Queen's Gambit trap","d2d4:t e7e6"],
        ["w","Queen's Gambit trap","d2d4:t g8f6"],
        ["b","Scandinavian Gambit","c2c4"],
        ["b","Scandinavian Gambit","d2d4"],
        ["b","Scandinavian Gambit","e2e4 d7d5:g d2d3"],
        ["b","Scandinavian Gambit","e2e4 d7d5:g e4d5 g8f6:t d2d4 f6d5:t c2c4"],
        ["b","Scandinavian Gambit","e2e4 d7d5:g e4d5 g8f6:t d2d4 f6d5:t f1e2"],
        ["b","Scandinavian Gambit","e2e4 d7d5:g e4d5 g8f6:t d2d4 f6d5:t g1f3 g7g6:t c2c4 d5b6:t b1c3 f8g7:t h2h3 c7c5:t d4d5 e7e6:t c1e3 e8g8:t"],
        ["b","Scandinavian Gambit","e2e4 d7d5:g e4d5 g8f6:t d2d4 f6d5:t g1f3 g7g6:t c2c4 d5b6:t c4c5 b6d5:t f1c4 f8g7:t b1c3 c7c6:t e1g1 c8e6:t"],
        ["b","Scandinavian Gambit","e2e4 d7d5:g e4d5 g8f6:t d2d4 f6d5:t g1f3 g7g6:t f1c4 d5b6:t c4b3 f8g7:t a2a4 a7a5:t e1g1 c7c5:t d4c5 d8d1:t"],
        ["b","Scandinavian Gambit","e2e4 d7d5:g e4d5 g8f6:t d2d4 f6d5:t g1f3 g7g6:t f1c4 d5b6:t c4b5 c7c6:t b5e2 f8g7:t e1g1 e8g8:t a2a4 c8f5:t"],
        ["b","Scandinavian Gambit","e2e4 d7d5:g e4d5 g8f6:t d2d4 f6d5:t g1f3 g7g6:t f1c4 d5b6:t c4d3 f8g7:t e1g1 b8c6:t c2c3 e8g8:t a2a4 e7e5:t"],
        ["b","Scandinavian Gambit","e2e4 d7d5:g e4d5 g8f6:t d2d4 f6d5:t g1f3 g7g6:t h2h3"],
        ["b","Scandinavian Gambit","e2e4 d7d5:g e4d5 g8f6:t f1b5"],
        ["b","Scandinavian Gambit","e2e4 d7d5:g e4d5 g8f6:t f1e2"],
        ["b","Scandinavian Gambit","e2e4 d7d5:g e4d5 g8f6:t g1f3"],
        ["b","Scandinavian Gambit","e2e4 d7d5:g e4e5"],
        ["b","Scandinavian Gambit","g1f3"],
        ["b","Schliemann Gambit","c2c4"],
        ["b","Schliemann Gambit","d2d4"],
        ["b","Schliemann Gambit","e2e4 e7e5:t b1c3"],
        ["b","Schliemann Gambit","e2e4 e7e5:t d2d4"],
        ["b","Schliemann Gambit","e2e4 e7e5:t f1e2"],
        ["b","Schliemann Gambit","e2e4 e7e5:t g1f3 b8c6:t b1c3"],
        ["b","Schliemann Gambit","e2e4 e7e5:t g1f3 b8c6:t d2d4"],
        ["b","Schliemann Gambit","e2e4 e7e5:t g1f3 b8c6:t f1b5 f7f5:t b1c3 f5e4:t b5c6 d7c6:g c3e4 c8f5:t e4g3 f5g4:t d1e2 f8d6:t h2h3 g4f3:t"],
        ["b","Schliemann Gambit","e2e4 e7e5:t g1f3 b8c6:t f1b5 f7f5:t b1c3 f5e4:t c3e4 d7d5:t e4c3 c8g4:t h2h3 g4f3:t d1f3 g8f6:t e1g1 f8e7:t"],
        ["b","Schliemann Gambit","e2e4 e7e5:t g1f3 b8c6:t f1b5 f7f5:t b1c3 f5e4:t c3e4 d7d5:t e4g3 e5e4:t f3e5 d8d6:t b5c6 b7c6:t d2d4 g8f6:t"],
        ["b","Schliemann Gambit","e2e4 e7e5:t g1f3 b8c6:t f1b5 f7f5:t b1c3 f5e4:t c3e4 d7d5:t f3e5 d5e4:t e5c6 d8g5:t c6d4 c7c6:t b5f1 g5e5:t"],
        ["b","Schliemann Gambit","e2e4 e7e5:t g1f3 b8c6:t f1b5 f7f5:t b1c3 f5e4:t c3e4 d7d5:t f3e5 d5e4:t e5c6 d8g5:t d1e2 g8f6:t f2f4 g5h4:g"],
        ["b","Schliemann Gambit","e2e4 e7e5:t g1f3 b8c6:t f1b5 f7f5:t b5c6"],
        ["b","Schliemann Gambit","e2e4 e7e5:t g1f3 b8c6:t f1b5 f7f5:t d2d4 f5e4:t b5c6"],
        ["b","Schliemann Gambit","e2e4 e7e5:t g1f3 b8c6:t f1b5 f7f5:t d2d4 f5e4:t f3e5 c6e5:t"],
        ["b","Schliemann Gambit","g1f3"],
        ["w","Scotch Gambit","e2e4:t c7c5"],
        ["w","Scotch Gambit","e2e4:t c7c6"],
        ["w","Scotch Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t c6d4"],
        ["w","Scotch Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t d7d5"],
        ["w","Scotch Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t d7d6"],
        ["w","Scotch Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 f1c4:t d7d6"],
        ["w","Scotch Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 f1c4:t f8b4"],
        ["w","Scotch Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 f1c4:t g8f6 e4e5:t d7d5 c4b5:t f6d7 e1g1:t f8e7 b5c6:t b7c6 f3d4:t d7e5"],
        ["w","Scotch Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 f1c4:t g8f6 e4e5:t d7d5 c4b5:t f6e4 f3d4:t c8d7 b5c6:t b7c6 b1d2:g e4f2"],
        ["w","Scotch Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 f1c4:t g8f6 e4e5:t d7d5 c4b5:t f6e4 f3d4:t f8c5 d4c6:t c5f2 e1f1:t d8h4"],
        ["w","Scotch Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 f1c4:t g8f6 e4e5:t d7d5 c4b5:t f6g8 f3d4:t g8e7 c1g5:t c8d7 b5c6:t b7c6"],
        ["w","Scotch Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 f1c4:t g8f6 e4e5:t f6e4 c4d5:t e4c5 e1g1:t f8e7 f3d4:t e8g8 d5c6:g d7c6"],
        ["w","Scotch Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 f1c4:t g8f6 e4e5:t f6e4 c4d5:t f8b4 c2c3:t d4c3 e1g1:t c3b2 c1b2:t e4c5"],
        ["w","Scotch Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 f1c4:t g8f6 e4e5:t f6g4 e1g1:t d7d6 c1g5:t"],
        ["w","Scotch Gambit","e2e4:t e7e5 g1f3:t b8c6 d2d4:t e5d4 f1c4:t g8f6 e4e5:t f6g4 e1g1:t f8b4"],
        ["w","Scotch Gambit","e2e4:t e7e5 g1f3:t d7d5"],
        ["w","Scotch Gambit","e2e4:t e7e5 g1f3:t d7d6"],
        ["w","Scotch Gambit","e2e4:t e7e5 g1f3:t g8f6"],
        ["w","Scotch Gambit","e2e4:t e7e6"],
        ["b","Siberian Trap","d2d4"],
        ["b","Siberian Trap","e2e3"],
        ["b","Siberian Trap","e2e4 c7c5:t b1c3"],
        ["b","Siberian Trap","e2e4 c7c5:t d2d4 c5d4:t c2c3 d4c3:t b1c3 b8c6:t f1c4 e7e6:t d1e2 g8e7:t c1e3 a7a6:t a2a4 e7g6:t f2f4 d8a5:t"],
        ["b","Siberian Trap","e2e4 c7c5:t d2d4 c5d4:t c2c3 d4c3:t b1c3 b8c6:t f1c4 e7e6:t g1f3 d7d6:t d1e2 f8e7:t e1g1 g8f6:t f1d1 e6e5:t"],
        ["b","Siberian Trap","e2e4 c7c5:t d2d4 c5d4:t c2c3 d4c3:t b1c3 b8c6:t f1e2"],
        ["b","Siberian Trap","e2e4 c7c5:t d2d4 c5d4:t c2c3 d4c3:t b1c3 b8c6:t g1f3 d7d6:t d1b3 e7e6:t c1f4 g8f6:t e1c1 f6h5:t f4e3 c8d7:t"],
        ["b","Siberian Trap","e2e4 c7c5:t d2d4 c5d4:t c2c3 d4c3:t b1c3 b8c6:t g1f3 d7d6:t f1b5 e7e5:t d1d5 g8f6:t b5c6 b7c6:t d5c6 c8d7:t"],
        ["b","Siberian Trap","e2e4 c7c5:t d2d4 c5d4:t c2c3 d4c3:t b1c3 b8c6:t g1f3 d7d6:t f1c4 g8f6:t e1g1"],
        ["b","Siberian Trap","e2e4 c7c5:t d2d4 c5d4:t c2c3 d4c3:t b1c3 b8c6:t g1f3 d7d6:t f1c4 g8f6:t e4e5 d6e5:g d1d8 e8d8:t f3g5 d8e8:x"],
        ["b","Siberian Trap","e2e4 c7c5:t d2d4 c5d4:t c2c3 d4c3:t g1f3"],
        ["b","Siberian Trap","e2e4 c7c5:t d2d4 c5d4:t d1d4"],
        ["b","Siberian Trap","e2e4 c7c5:t d2d4 c5d4:t g1e2"],
        ["b","Siberian Trap","e2e4 c7c5:t d2d4 c5d4:t g1f3"],
        ["b","Siberian Trap","e2e4 c7c5:t f1e2"],
        ["b","Siberian Trap","e2e4 c7c5:t g1f3"],
        ["b","Siberian Trap","g1f3"],
        ["w","Smith-Morra Gambit","e2e4:t c7c5 d2d4:t c5d4 c2c3:t d4c3 b1c3:t b8c6 g1f3:t d7d6 f1c4:t a7a6 e1g1:t g8f6 c4d5:t c8d7 c1f4:t e7e6"],
        ["w","Smith-Morra Gambit","e2e4:t c7c5 d2d4:t c5d4 c2c3:t d4c3 b1c3:t b8c6 g1f3:t d7d6 f1c4:t e7e6 e1g1:t f8e7 d1e2:t g8f6 f1d1:t e6e5"],
        ["w","Smith-Morra Gambit","e2e4:t c7c5 d2d4:t c5d4 c2c3:t d4c3 b1c3:t b8c6 g1f3:t d7d6 f1c4:t e7e6 e1g1:t g8f6 d1e2:t f8e7 f1d1:t c8d7"],
        ["w","Smith-Morra Gambit","e2e4:t c7c5 d2d4:t c5d4 c2c3:t d4c3 b1c3:t b8c6 g1f3:t d7d6 f1c4:t e7e6 e1g1:t g8f6 d1e2:t f8e7 f1d1:t e6e5"],
        ["w","Smith-Morra Gambit","e2e4:t c7c5 d2d4:t c5d4 c2c3:t d4c3 b1c3:t b8c6 g1f3:t d7d6 f1c4:t e7e6 e1g1:t g8f6 d1e2:t h7h6 f1d1:t c8d7"],
        ["w","Smith-Morra Gambit","e2e4:t c7c5 d2d4:t c5d4 c2c3:t d4c3 b1c3:t b8c6 g1f3:t d7d6 f1c4:t g8f6 e4e5:t f6g4 e5e6:t c8e6 c4e6:t f7e6"],
        ["w","Smith-Morra Gambit","e2e4:t c7c5 d2d4:t c5d4 c2c3:t d4c3 b1c3:t b8c6 g1f3:t e7e6 f1e2:t d7d6 b2b4:t a7a6 a1b1:t f8e7 a2a4:t g8f6"],
        ["w","Smith-Morra Gambit","e2e4:t c7c5 d2d4:t c5d4 c2c3:t d4c3 b1c3:t b8c6 g1f3:t e7e6 f1e2:t f8e7 c1f4:t d7d6 e4e5:t d6e5 f3e5:t g8f6"],
        ["w","Smith-Morra Gambit","e2e4:t c7c5 d2d4:t c5d4 c2c3:t d4c3 b1c3:t b8c6 g1f3:t g8f6 e4e5:t"],
        ["w","Smith-Morra Gambit","e2e4:t c7c5 d2d4:t c5d4 c2c3:t d4c3 b1c3:t d7d6"],
        ["w","Smith-Morra Gambit","e2e4:t c7c5 d2d4:t c5d4 c2c3:t d4c3 b1c3:t e7e6"],
        ["w","Smith-Morra Gambit","e2e4:t c7c5 d2d4:t c5d4 c2c3:t d7d5"],
        ["w","Smith-Morra Gambit","e2e4:t c7c5 d2d4:t c5d4 c2c3:t e7e5"],
        ["w","Smith-Morra Gambit","e2e4:t c7c5 d2d4:t c5d4 c2c3:t g8f6"],
        ["w","Smith-Morra Gambit","e2e4:t c7c5 d2d4:t d7d5"],
        ["w","Smith-Morra Gambit","e2e4:t c7c5 d2d4:t e7e6"],
        ["w","Smith-Morra Gambit","e2e4:t c7c6"],
        ["w","Smith-Morra Gambit","e2e4:t e7e6"],
        ["b","Stafford Gambit","c2c4"],
        ["b","Stafford Gambit","d2d4"],
        ["b","Stafford Gambit","e2e4 e7e5:t b1c3"],
        ["b","Stafford Gambit","e2e4 e7e5:t d2d4"],
        ["b","Stafford Gambit","e2e4 e7e5:t f1e2"],
        ["b","Stafford Gambit","e2e4 e7e5:t g1f3 g8f6:t b1c3"],
        ["b","Stafford Gambit","e2e4 e7e5:t g1f3 g8f6:t d2d4 e5d4:t e4e5 f6e4:t d1d4 d7d5:t c1e3 c7c5:t f1b5 b8c6:t d4d3 a7a6:t b5c6 b7c6:t"],
        ["b","Stafford Gambit","e2e4 e7e5:t g1f3 g8f6:t d2d4 e5d4:t e4e5 f6e4:t d1d4 d7d5:t e5d6 e4d6:t d4f4 b8c6:t b1c3 c8f5:t f1b5 d8e7:t"],
        ["b","Stafford Gambit","e2e4 e7e5:t g1f3 g8f6:t d2d4 e5d4:t e4e5 f6e4:t f3d4 f8c5:t c1e3 d7d6:t d1d3 d6e5:t d4b5 c5e3:t d3e3 f7f5:t"],
        ["b","Stafford Gambit","e2e4 e7e5:t g1f3 g8f6:t d2d4 e5d4:t e4e5 f6e4:t f3d4 f8c5:t d1g4 e4f2:x g4g7 h8f8:t b1c3 d8h4:t d4f3 h4g4:g"],
        ["b","Stafford Gambit","e2e4 e7e5:t g1f3 g8f6:t d2d4 e5d4:t f1d3 f8b4:g b1d2 d7d5:t e1g1 b4d2:t f3d2 d5e4:g"],
        ["b","Stafford Gambit","e2e4 e7e5:t g1f3 g8f6:t d2d4 e5d4:t f1d3 f8b4:g b1d2 d7d5:t e4e5"],
        ["b","Stafford Gambit","e2e4 e7e5:t g1f3 g8f6:t d2d4 e5d4:t f1d3 f8b4:g c1d2"],
        ["b","Stafford Gambit","e2e4 e7e5:t g1f3 g8f6:t f1e2"],
        ["b","Stafford Gambit","e2e4 e7e5:t g1f3 g8f6:t f3e5"],
        ["b","Stafford Gambit","g1f3"],
        ["b","Traxler Counterattack","d2d4"],
        ["b","Traxler Counterattack","e2e3"],
        ["b","Traxler Counterattack","e2e4 e7e5:t b1c3"],
        ["b","Traxler Counterattack","e2e4 e7e5:t d1h5"],
        ["b","Traxler Counterattack","e2e4 e7e5:t d2d4"],
        ["b","Traxler Counterattack","e2e4 e7e5:t g1f3 b8c6:t d2d4"],
        ["b","Traxler Counterattack","e2e4 e7e5:t g1f3 b8c6:t f1b5"],
        ["b","Traxler Counterattack","e2e4 e7e5:t g1f3 b8c6:t f1c4 g8f6:t d2d3"],
        ["b","Traxler Counterattack","e2e4 e7e5:t g1f3 b8c6:t f1c4 g8f6:t d2d4"],
        ["b","Traxler Counterattack","e2e4 e7e5:t g1f3 b8c6:t f1c4 g8f6:t f3g5 f8c5:x c4f7 e8e7:t f7b3 d8e8:t d2d3 d7d6:t g5f3 a7a5:t b3a4 e8g6:t"],
        ["b","Traxler Counterattack","e2e4 e7e5:t g1f3 b8c6:t f1c4 g8f6:t f3g5 f8c5:x c4f7 e8e7:t f7c4 d8e8:t c2c3 h7h6:t g5f3 f6e4:t d2d4 e5d4:t"],
        ["b","Traxler Counterattack","e2e4 e7e5:t g1f3 b8c6:t f1c4 g8f6:t f3g5 f8c5:x d2d4 d7d5:t c4d5 f6d5:g d4c5 d5b4:t a2a3 b4a6:t"],
        ["b","Traxler Counterattack","e2e4 e7e5:t g1f3 b8c6:t f1c4 g8f6:t f3g5 f8c5:x d2d4 d7d5:t d4c5"],
        ["b","Traxler Counterattack","e2e4 e7e5:t g1f3 b8c6:t f1c4 g8f6:t f3g5 f8c5:x g5f7 c5f2:t e1f1 d8e7:t f7h8 d7d5:t e4d5 c8g4:g c4e2 g4e2:t"],
        ["b","Traxler Counterattack","e2e4 e7e5:t g1f3 b8c6:t f1c4 g8f6:t f3g5 f8c5:x g5f7 c5f2:t e1f2 f6e4:t f2e1"],
        ["b","Traxler Counterattack","e2e4 e7e5:t g1f3 b8c6:t f1c4 g8f6:t f3g5 f8c5:x g5f7 c5f2:t e1f2 f6e4:t f2g1 d8h4:t g2g3 h4f6:x d1e1 c6d4:t"],
        ["b","Traxler Counterattack","g1f3"],
        ["w","Vienna, Frankenstein-Dracula","e2e4:t c7c5"],
        ["w","Vienna, Frankenstein-Dracula","e2e4:t c7c6"],
        ["w","Vienna, Frankenstein-Dracula","e2e4:t e7e5 b1c3:t d7d6"],
        ["w","Vienna, Frankenstein-Dracula","e2e4:t e7e5 b1c3:t f8c5"],
        ["w","Vienna, Frankenstein-Dracula","e2e4:t e7e5 b1c3:t g8f6 f1c4:t b8c6 d2d3:t c6a5 a2a3:t a5c4 d3c4:t d7d6 f2f4:t c8e6 d1e2:t e5f4 c1f4:t g7g6"],
        ["w","Vienna, Frankenstein-Dracula","e2e4:t e7e5 b1c3:t g8f6 f1c4:t b8c6 d2d3:t c6a5 a2a3:t a5c4 d3c4:t f8c5 f2f4:t d7d6 g1f3:t c8g4 f4e5:t d6e5"],
        ["w","Vienna, Frankenstein-Dracula","e2e4:t e7e5 b1c3:t g8f6 f1c4:t b8c6 d2d3:t c6a5 a2a3:t d7d6 c4a2:t a5c6 f2f4:t c8e6 a2e6:t f7e6 f4e5:t d6e5"],
        ["w","Vienna, Frankenstein-Dracula","e2e4:t e7e5 b1c3:t g8f6 f1c4:t b8c6 d2d3:t c6a5 a2a3:t d7d6 c4a2:t c8e6 c3d5:t a5c6 f2f4:t e5f4 c1f4:t c6e5"],
        ["w","Vienna, Frankenstein-Dracula","e2e4:t e7e5 b1c3:t g8f6 f1c4:t b8c6 d2d3:t f8b4 g1e2:t c6a5 a2a3:t"],
        ["w","Vienna, Frankenstein-Dracula","e2e4:t e7e5 b1c3:t g8f6 f1c4:t b8c6 d2d3:t f8b4 g1e2:t d7d5 e4d5:t f6d5 c4d5:t d8d5 e1g1:t d5d7 a2a3:t b4d6"],
        ["w","Vienna, Frankenstein-Dracula","e2e4:t e7e5 b1c3:t g8f6 f1c4:t f6e4 d1h5:t e4d6"],
        ["w","Vienna, Frankenstein-Dracula","e2e4:t e7e5 b1c3:t g8f6 f1c4:t f8b4"],
        ["w","Vienna, Frankenstein-Dracula","e2e4:t e7e5 b1c3:t g8f6 f1c4:t f8c5"],
        ["w","Vienna, Frankenstein-Dracula","e2e4:t e7e6"],
        ["w","Wing Gambit","e2e4:t c7c5 b2b4:g b7b6"],
        ["w","Wing Gambit","e2e4:t c7c5 b2b4:g c5b4 a2a3:t d7d5 e4d5:t d8d5 g1f3:t d5a5 c1b2:t b8c6 a3b4:t a5b4 b2c3:t b4b6 b1a3:t"],
        ["w","Wing Gambit","e2e4:t c7c5 b2b4:g c5b4 a2a3:t d7d5 e4d5:t d8d5 g1f3:t d5a5 c1b2:t g8f6"],
        ["w","Wing Gambit","e2e4:t c7c5 b2b4:g c5b4 a2a3:t d7d5 e4d5:t d8d5 g1f3:t e7e5 c1b2:t b8c6 c2c4:t d5e6 f1d3:t g8f6 e1g1:t f8c5"],
        ["w","Wing Gambit","e2e4:t c7c5 b2b4:g c5b4 a2a3:t d7d5 e4d5:t d8d5 g1f3:t e7e5 c1b2:t c8g4 f1e2:t b8c6 h2h3:t g4f5 e1g1:t g8f6"],
        ["w","Wing Gambit","e2e4:t c7c5 b2b4:g c5b4 a2a3:t d7d5 e4d5:t d8d5 g1f3:t e7e5 c1b2:t g8f6 a3b4:t f8b4 b1c3:g b4c3 d2c3:t d5d1"],
        ["w","Wing Gambit","e2e4:t c7c5 b2b4:g c5b4 a2a3:t d7d5 e4d5:t d8d5 g1f3:t e7e6 c1b2:t b8c6 a3b4:t d5e4 f1e2:t e4b4 b2c3:t b4f4"],
        ["w","Wing Gambit","e2e4:t c7c5 b2b4:g c5b4 a2a3:t d7d5 e4d5:t d8d5 g1f3:t e7e6 c1b2:t g8f6 f1e2:t d5d8 e1g1:t b8c6 d2d4:t f8d6"],
        ["w","Wing Gambit","e2e4:t c7c5 b2b4:g c5b4 a2a3:t d7d5 e4d5:t e7e5"],
        ["w","Wing Gambit","e2e4:t c7c5 b2b4:g c5b4 a2a3:t d7d5 e4d5:t g8f6"],
        ["w","Wing Gambit","e2e4:t c7c5 b2b4:g c5b4 a2a3:t e7e5"],
        ["w","Wing Gambit","e2e4:t c7c5 b2b4:g c5b4 a2a3:t e7e6"],
        ["w","Wing Gambit","e2e4:t c7c5 b2b4:g c5b4 a2a3:t g8f6"],
        ["w","Wing Gambit","e2e4:t c7c5 b2b4:g d7d5"],
        ["w","Wing Gambit","e2e4:t c7c5 b2b4:g e7e5"],
        ["w","Wing Gambit","e2e4:t c7c6"],
        ["w","Wing Gambit","e2e4:t e7e6"]
    ];
    // </book>

    const gambits = (() => {
        let map = null, posSet = null, lines = 0, entries = 0;
        const KEY = (board, turn) => board.join('') + turn;
        function build() {
            map = new Map();
            posSet = new Set();
            for (const [side, name, moves] of GAMBIT_DATA) {
                lines++;
                let board = START_BOARD.slice(), turn = 'w', ply = 0;
                for (const tok of moves.split(' ')) {
                    const [uci, kind] = tok.split(':');
                    const k = KEY(board, turn);
                    posSet.add(k);
                    if (kind && turn === side) {
                        let arr = map.get(k);
                        if (!arr) map.set(k, arr = []);
                        if (!arr.some((x) => x.move === uci)) {
                            arr.push({move: uci, name, kind, ply});
                            entries++;
                        }
                    }
                    board = applyUci(board, uci);
                    turn = other(turn);
                    ply++;
                }
                posSet.add(KEY(board, turn));
            }
        }
        const ensure = () => { if (!map) build(); };
        return {
            /**
             * The book moves for the side to move; mode 1 (Traps) uses only the moves that cost next to nothing, mode 2 (Troll Gambit) all of them.
             * @param maxMove for the Troll Gambit: only moves that stand at move number `maxMove` or earlier (0 = no limit)
             */
            candidates(board, turn, mode, maxMove) {
                if (!mode) return [];
                ensure();
                let arr = map.get(KEY(board, turn)) || [];
                if (mode >= 2 && maxMove > 0) arr = arr.filter((x) => Math.floor(x.ply / 2) + 1 <= maxMove);
                return mode >= 2 ? arr.slice() : arr.filter((x) => x.kind === 't');
            },
            isBook(board, turn) {
                ensure();
                return posSet.has(KEY(board, turn));
            },
            stats() {
                ensure();
                return {lines, entries, positions: posSet.size};
            }
        };
    })();

    /**
     * Picks a book move when the live engine agrees that it is safe: it must be in the engine's list of lines, at most `tol` worse than
     * the best line, and the position must not be lost. Never when the game is already won or lost, or when the clock is low.
     * @param lines the engine's lines (best first) of this position
     * @returns {move, line, name, kind} or null
     */
    function gambitChoice(board, turn, mode, lines, rnd, maxMove) {
        const cands = gambits.candidates(board, turn, mode, maxMove);
        if (!cands.length || !lines || !lines.length) return null;
        const top = lineScore(lines[0]);
        if (top >= 400 || top <= -200) return null;
        const tol = mode >= 2 ? 110 : 30, floor = mode >= 2 ? -120 : -60;
        const ok = [];
        for (const c of cands) {
            const l = lines.find((x) => x.move === c.move);
            if (!l) continue;
            const sc = lineScore(l);
            if (top - sc <= tol && sc >= floor) ok.push({move: c.move, line: l, name: c.name, kind: c.kind, sc});
        }
        if (!ok.length) return null;
        return ok[Math.floor((rnd || Math.random)() * ok.length)];
    }

    // ====================================================================== Patricia 5.1 host (WebAssembly "reactor" module)
    /**
     * Runs the Patricia WebAssembly module (built by userscript/engines/build-patricia-wasm.sh). Self-contained on purpose: its text is
     * also put into a Web Worker, so it must not use anything from the outside.
     * @param bytes ArrayBuffer of patricia-5.1.wasm
     * @param emit  called with every line the engine prints
     * @returns Promise of {send(lines)}: gives the engine UCI lines and returns after it has answered them (a "go" is answered
     *          completely before send() returns, the search runs inside it)
     */
    function makePatricia(bytes, emit) {
        let mem = null;
        const stdin = [];
        let cur = null, curPos = 0;
        let outBuf = '';
        const te = new TextEncoder(), td = new TextDecoder();
        const view = () => new DataView(mem.buffer);
        const wasi = {
            environ_sizes_get(a, b) { const v = view(); v.setUint32(a, 0, true); v.setUint32(b, 0, true); return 0; },
            environ_get() { return 0; },
            clock_time_get(id, prec, out) { const t = BigInt(Math.round((typeof performance !== 'undefined' ? performance.timeOrigin + performance.now() : Date.now()) * 1e6)); view().setBigUint64(out, t, true); return 0; },
            fd_close() { return 0; },
            fd_fdstat_get(fd, out) { const v = view(); v.setUint8(out, fd <= 2 ? 2 : 4); v.setUint16(out + 2, 0, true); v.setBigUint64(out + 8, 0n, true); v.setBigUint64(out + 16, 0n, true); return 0; },
            fd_seek() { return 70; },
            fd_read(fd, iovs, n, nread) {
                const v = view(); let total = 0;
                if (fd !== 0) { v.setUint32(nread, 0, true); return 0; }
                for (let i = 0; i < n; i++) {
                    const ptr = v.getUint32(iovs + i * 8, true), len = v.getUint32(iovs + i * 8 + 4, true);
                    let got = 0;
                    while (got < len) {
                        if (!cur || curPos >= cur.length) { cur = stdin.length ? stdin.shift() : null; curPos = 0; if (!cur) break; }
                        const k = Math.min(len - got, cur.length - curPos);
                        new Uint8Array(mem.buffer, ptr + got, k).set(cur.subarray(curPos, curPos + k));
                        got += k; curPos += k;
                    }
                    total += got;
                    if (got < len) break;
                }
                v.setUint32(nread, total, true);
                return 0;                                   // 0 bytes = end of input: the UCI loop returns
            },
            fd_write(fd, iovs, n, nwritten) {
                const v = view(); let total = 0;
                for (let i = 0; i < n; i++) {
                    const ptr = v.getUint32(iovs + i * 8, true), len = v.getUint32(iovs + i * 8 + 4, true);
                    if (fd === 1 || fd === 2) outBuf += td.decode(new Uint8Array(mem.buffer, ptr, len));
                    total += len;
                }
                v.setUint32(nwritten, total, true);
                let p;
                while ((p = outBuf.indexOf('\n')) >= 0) { const line = outBuf.slice(0, p).replace(/\r$/, ''); outBuf = outBuf.slice(p + 1); if (line) emit(line); }
                return 0;
            },
            proc_exit(code) { throw new Error('the engine stopped (' + code + ')'); },
            random_get(ptr, len) { const a = new Uint8Array(mem.buffer, ptr, len); for (let i = 0; i < len; i++) a[i] = (Math.random() * 256) | 0; return 0; }
        };
        return WebAssembly.instantiate(bytes, {wasi_snapshot_preview1: wasi}).then((r) => {
            const ex = r.instance.exports;
            mem = ex.memory;
            if (ex._initialize) ex._initialize();
            ex.patricia_init();
            return {
                send(lines) {
                    for (const l of lines) stdin.push(te.encode(l + '\n'));
                    ex.patricia_run();
                    if (outBuf) { emit(outBuf); outBuf = ''; }
                }
            };
        });
    }


    // ====================================================================== settings
    const DEFAULTS = {
        enabled: true, side: 'auto', thinkLevel: 2, rating: 'auto', human: false, aggressive: false, fastMate: true, avoidDraws: false, three: true, block: 0, lineShown: true, automove: false, gambit: 1, predict: true, hideArrows: true, icons: true, anEngine: 'lite', anTime: 5, anLines: 3, troll: 0,
        hideDebug: true, x: null, y: 60, collapsed: false, features: true, shown: {}
    };
    const THINK_MS = [200, 900, 2500, 7000];
    const THINK_NAMES = ['Instant', 'Fast', 'Normal', 'Deep'];
    const BLOCK_NAMES = ['OFF', 'On', 'Black'];
    const GAMBIT_NAMES = ['OFF', 'Traps', 'Troll Gambit'];
    // the analysis settings of chess.com (Settings > Engine > Analysis): the engine, the longest time for one position, the number of variations
    const AN_ENGINES = [['lite', 'Stockfish 19 Lite (1.6 MB)'], ['full', 'Stockfish 19 (95 MB)'], ['off', 'Engine off']];
    const AN_TIMES = [3, 5, 10, 20, 30, 0];                                  // seconds; 0 = unlimited (until the position changes)
    const anTimeName = (s) => (s ? s + ' s' : 'Unlimited');
    const RATING_CYCLE = ['auto', '800', '1200', '1600', '2000', '2400'];
    const SF_NAME = 'Stockfish 19', PAT_NAME = 'Patricia 5.1';
    const REPO = 'hhhhhahajnzannzj/chess-helper';
    // Stockfish 19 (the npm package "stockfish" 19.0.2, built by chess.com's Stockfish.js). The package is bigger than 150 MB, which the jsDelivr
    // limit may refuse, so unpkg and a copy of the lite build in this project's repository follow.
    const SF_FILES = [
        ['https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-lite-single.js', 'https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-lite-single.wasm'],
        ['https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-lite-single.js', 'https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-lite-single.wasm'],
        ['https://raw.githubusercontent.com/' + REPO + '/main/userscript/engines/stockfish-19-lite-single.js', 'https://raw.githubusercontent.com/' + REPO + '/main/userscript/engines/stockfish-19-lite-single.wasm'],
        ['https://raw.githubusercontent.com/' + REPO + '/userscript-2.3/userscript/engines/stockfish-19-lite-single.js', 'https://raw.githubusercontent.com/' + REPO + '/userscript-2.3/userscript/engines/stockfish-19-lite-single.wasm']
    ];
    const SF_FULL_FILES = [                                                      // the 95 MB build (single thread): only unpkg can serve a file this big
        ['https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-single.js', 'https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-single.wasm'],
        ['https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-single.js', 'https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-single.wasm']
    ];
    const PAT_FILES = [
        'https://raw.githubusercontent.com/' + REPO + '/main/userscript/engines/patricia-5.1.wasm',
        'https://cdn.jsdelivr.net/gh/' + REPO + '@main/userscript/engines/patricia-5.1.wasm',
        'https://raw.githubusercontent.com/' + REPO + '/human-like/userscript/engines/patricia-5.1.wasm',
        'https://cdn.jsdelivr.net/gh/' + REPO + '@human-like/userscript/engines/patricia-5.1.wasm',
        'https://raw.githubusercontent.com/' + REPO + '/userscript-2.3/userscript/engines/patricia-5.1.wasm'
    ];
    const CLOUD_EVAL = 'https://lichess.org/api/cloud-eval';

    const store = {
        get(k, d) {
            try {
                if (typeof GM_getValue === 'function') return GM_getValue(k, d);
            } catch (e) { /* use the page storage */ }
            try {
                const v = localStorage.getItem('chess-helper-' + k);
                return v === null ? d : JSON.parse(v);
            } catch (e) {
                return d;
            }
        },
        set(k, v) {
            try {
                if (typeof GM_setValue === 'function') {
                    GM_setValue(k, v);
                    return;
                }
            } catch (e) { /* use the page storage */ }
            try {
                localStorage.setItem('chess-helper-' + k, JSON.stringify(v));
            } catch (e) { /* nothing to do */ }
        }
    };
    const settings = {};
    for (const k of Object.keys(DEFAULTS)) {
        let v = store.get(k, DEFAULTS[k]);
        if (typeof v !== typeof DEFAULTS[k] && DEFAULTS[k] !== null) v = DEFAULTS[k];
        settings[k] = v;
    }
    if (store.get('thinkLevel', null) === null) {                       // from version 2.1 and older: Fast/Normal/Deep were 0/1/2, Instant is new at 0
        const old = store.get('think', null);
        if (typeof old === 'number' && old >= 0 && old <= 2) settings.thinkLevel = old + 1;
    }
    if (store.get('icons', null) === null) {                           // 2.2 called this setting "review"
        const oldIcons = store.get('review', null);
        if (typeof oldIcons === 'boolean') settings.icons = oldIcons;
    }
    if (!AN_ENGINES.some((x) => x[0] === settings.anEngine)) settings.anEngine = 'lite';
    if (!AN_TIMES.includes(settings.anTime)) settings.anTime = 5;
    settings.anLines = Math.max(1, Math.min(5, Math.round(settings.anLines) || 3));
    settings.troll = Math.max(0, Math.min(60, Math.round(settings.troll) || 0));
    settings.automove = false;                                         // Auto move starts OFF on every page (it is never remembered)
    const save = (k, v) => {
        settings[k] = v;
        if (k !== 'automove') store.set(k, v);
    };
    /** The rating the helper plays like: a rating picked by hand, or (auto) the one read from the page; 0 = unknown. */
    const eloNumber = (pageRating) => {
        const n = settings.rating === 'auto' ? Number(pageRating) : parseInt(settings.rating, 10);
        return Number.isFinite(n) && n >= ACC.ELO_MIN ? Math.min(n, ACC.ELO_MAX) : 0;
    };

    // ====================================================================== the engines (Stockfish 19 and Patricia 5.1 in WebAssembly)
    const unsafeWin = () => (typeof unsafeWindow !== 'undefined' && unsafeWindow) || window;
    const delay = (ms) => new Promise((r) => setTimeout(r, ms));
    const errText = (e) => String((e && (e.message || e.reason || e.type)) || e || 'unknown error').slice(0, 160);

    function gmGet(url, type, onProgress, timeoutMs) {
        return new Promise((resolve, reject) => {
            const gm = typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest
                : (typeof GM !== 'undefined' && GM && typeof GM.xmlHttpRequest === 'function' ? GM.xmlHttpRequest : null);
            if (gm) {
                try {
                    gm({
                        method: 'GET', url, responseType: type === 'text' ? 'text' : 'arraybuffer', timeout: timeoutMs || 120000,
                        onprogress: (p) => { if (onProgress && p && p.lengthComputable) onProgress(p.loaded / p.total); },
                        onload: (r) => (r.status >= 200 && r.status < 300 && r.response ? resolve(r.response) : reject(new Error('HTTP ' + r.status + ' from ' + new URL(url).host))),
                        onerror: () => reject(new Error('network error (' + new URL(url).host + ')')),
                        ontimeout: () => reject(new Error('timeout (' + new URL(url).host + ')'))
                    });
                    return;
                } catch (e) { /* fall through to fetch */ }
            }
            fetch(url).then((r) => (r.ok ? (type === 'text' ? r.text() : r.arrayBuffer()) : Promise.reject(new Error('HTTP ' + r.status)))).then(resolve, reject);
        });
    }

    // the downloaded engine files are kept in the browser (IndexedDB of this site) so they are fetched only once per site
    const idbCache = {
        open() {
            return new Promise((resolve, reject) => {
                try {
                    const rq = indexedDB.open('chess-helper-cache', 1);
                    rq.onupgradeneeded = () => rq.result.createObjectStore('f');
                    rq.onsuccess = () => resolve(rq.result);
                    rq.onerror = () => reject(rq.error);
                } catch (e) { reject(e); }
            });
        },
        async get(key) {
            try {
                const db = await this.open();
                return await new Promise((resolve) => {
                    const rq = db.transaction('f').objectStore('f').get(key);
                    rq.onsuccess = () => resolve(rq.result || null);
                    rq.onerror = () => resolve(null);
                });
            } catch (e) { return null; }
        },
        async put(key, val) {
            try {
                const db = await this.open();
                await new Promise((resolve) => {
                    const tx = db.transaction('f', 'readwrite');
                    tx.objectStore('f').put(val, key);
                    tx.oncomplete = () => resolve();
                    tx.onerror = () => resolve();
                });
            } catch (e) { /* the cache is optional */ }
        }
    };

    /** Downloads one file from the first host that answers (with a cache). */
    async function fetchFile(key, urls, type, onProgress, timeoutMs) {
        const hit = await idbCache.get(key);
        if (hit && (type === 'text' ? typeof hit === 'string' && hit.length > 1000 : hit.byteLength > 100000)) return hit;
        const errors = [];
        for (const u of urls) {
            try {
                const data = await gmGet(u, type, onProgress, timeoutMs);
                if (type !== 'text' && !(data && data.byteLength > 100000)) throw new Error('empty answer from ' + new URL(u).host);
                idbCache.put(key, data);
                return data;
            } catch (e) {
                errors.push(errText(e));
            }
        }
        throw new Error('download failed: ' + errors.join('; '));
    }

    /** A UCI engine behind a "transport" {post(line), terminate(), onLine}. Analyses run one after the other. */
    class UciEngine {
        constructor(label, transport, hashMb) {
            this.label = label;
            this.hash = hashMb || 64;
            this.t = transport;
            this.waiters = [];
            this.cur = null;
            this.chain = Promise.resolve();
            this.opts = {};
            this.t.onLine = (l) => this._line(String(l));
        }

        _line(l) {
            if (l.indexOf('id name ') === 0 && !this.idName) this.idName = l.slice(8).trim();        // what the engine calls itself: shown in the debug as proof of what runs
            if (this.cur) this.cur(l);
            for (const w of this.waiters.slice()) {
                if (w.pred(l)) {
                    this.waiters.splice(this.waiters.indexOf(w), 1);
                    clearTimeout(w.timer);
                    w.resolve(l);
                }
            }
        }

        waitFor(pred, ms, what) {
            return new Promise((resolve, reject) => {
                const w = {pred, resolve};
                w.timer = setTimeout(() => {
                    this.waiters.splice(this.waiters.indexOf(w), 1);
                    reject(new Error('no answer to "' + what + '" within ' + Math.round(ms / 1000) + ' s'));
                }, ms);
                this.waiters.push(w);
            });
        }

        async init() {
            const ok = this.waitFor((l) => l === 'uciok', 20000, 'uci');
            this.t.post('uci');
            await ok;
            await this.setOption('Hash', this.hash);
            const ready = this.waitFor((l) => l === 'readyok', 20000, 'isready');
            this.t.post('isready');
            await ready;
        }

        async setOption(name, value) {
            if (this.opts[name] === value) return;
            this.opts[name] = value;
            this.t.post('setoption name ' + name + ' value ' + value);
        }

        get crashed() {
            return !!this.t.crashed;
        }

        abort() {
            if (this.cur) this.t.post('stop');
        }

        /** @param req {fen, movetime, multipv, mate} -> {best, lines:[{multipv, cp, mate, pv, depth}], label} */
        analyze(req) {
            const run = () => {
                if (req.cancelled && req.cancelled()) {                       // the position is no longer the one that was asked about: nothing is started
                    const e = new Error('cancelled');
                    e.cancelled = true;
                    return Promise.reject(e);
                }
                return this._analyze(req);
            };
            this.chain = this.chain.then(run, run);
            return this.chain;
        }

        async _analyze(req) {
            const lines = new Map(), byMove = new Map();
            let depthSeen = 0, nodes = 0, nps = 0;
            const t0 = Date.now();
            let lastInfo = 0, lastLines = 0;
            const done = new Promise((resolve) => {
                this.cur = (l) => {
                    if (l.indexOf('info ') === 0) {
                        const info = parseInfo(l);
                        if (!info || !info.pv.length) return;
                        const bound = / (lowerbound|upperbound)( |$)/.test(l);
                        const m = /\bdepth (\d+)/.exec(l);
                        info.depth = m ? Number(m[1]) : 0;
                        info.move = info.pv[0];
                        const old = lines.get(info.multipv);
                        if (bound && old) return;
                        lines.set(info.multipv, info);
                        const om = byMove.get(info.move);
                        if (!om || info.depth >= om.depth) byMove.set(info.move, info);
                        depthSeen = Math.max(depthSeen, info.depth);
                        const mn = /\bnodes (\d+)/.exec(l), mp = /\bnps (\d+)/.exec(l);
                        if (mn && info.multipv === 1) nodes = Number(mn[1]);
                        if (mp && info.multipv === 1) nps = Number(mp[1]);
                        if (req.onLines && Date.now() - lastLines > 400 && lines.size) {                // live lines of a long analysis
                            lastLines = Date.now();
                            try { req.onLines(Array.from(lines.values()).sort((a, b) => a.multipv - b.multipv), {depth: depthSeen, nodes, nps, ms: Date.now() - t0}); } catch (e) { /* optional */ }
                        }
                        if (req.onInfo && info.multipv === 1 && Date.now() - lastInfo > 150) {          // live progress: the best move so far and the depth
                            lastInfo = Date.now();
                            try { req.onInfo({depth: info.depth, nodes, nps, ms: Date.now() - t0, move: info.move, cp: info.cp, mate: info.mate}); } catch (e) { /* the progress is optional */ }
                        }
                    } else if (l.indexOf('bestmove') === 0) {
                        resolve(l.split(/\s+/)[1]);
                    }
                };
            });
            try {
                await this.setOption('MultiPV', Math.max(1, req.multipv || 1));
                this.t.post('position fen ' + req.fen);
                this.t.post('go ' + (req.mate ? 'mate ' + req.mate + ' ' : '') + 'movetime ' + Math.max(50, Math.round(req.movetime || 1000)));
                const best = await Promise.race([done, delay((req.movetime || 1000) + 12000).then(() => { throw new Error('the engine did not finish'); })]);
                let list = Array.from(lines.values()).sort((a, b) => a.multipv - b.multipv);
                if (list.length > 1 || (req.multipv || 1) > 1) {        // a depth that was not finished leaves older lines under the ranks the new ones took: every move keeps its deepest line (the lines of the deepest depth first, in their rank)
                    const maxD = Math.max(...list.map((l) => l.depth));
                    const all = Array.from(byMove.values());
                    list = all.filter((l) => l.depth === maxD).sort((a, b) => a.multipv - b.multipv).concat(all.filter((l) => l.depth < maxD).sort((a, b) => lineScore(b) - lineScore(a)));
                    list = list.slice(0, Math.max(1, req.multipv || 1));
                }
                const mv = best && best !== '(none)' && best !== '0000' ? best : (list[0] ? list[0].move : null);
                const ms = Date.now() - t0;
                if (!mv) return {best: null, none: true, lines: [], label: this.label, depth: depthSeen, nodes, nps, ms};       // no legal move: checkmate or stalemate
                if (!list.length) list = [{multipv: 1, cp: null, mate: null, pv: [mv], move: mv, depth: 0}];   // an engine that sent no info line: the move alone
                return {best: mv, lines: list, label: this.label, depth: depthSeen, nodes, nps: nps || (ms > 0 ? Math.round(nodes * 1000 / ms) : 0), ms};
            } catch (e) {
                this.t.post('stop');
                throw e;
            } finally {
                this.cur = null;
            }
        }

        terminate() {
            try { this.t.terminate(); } catch (e) { /* closed */ }
        }
    }

    /** A Web Worker as a transport. Plain text messages are engine lines; objects are control messages of our own workers. */
    function workerTransport(worker, wrapCommand) {
        const t = {
            onLine() {},
            post(cmd) { worker.postMessage(wrapCommand ? wrapCommand(cmd) : cmd); },
            terminate() { try { worker.terminate(); } catch (e) { /* closed */ } }
        };
        worker.addEventListener('message', (e) => {
            if (typeof e.data === 'string') t.onLine(e.data);
            else if (e.data && e.data.t === 'error') {                           // the engine crashed (a WebAssembly trap): finish the waiting search at once
                t.crashed = true;
                t.onLine('info string error ' + e.data.m);
                t.onLine('bestmove (none)');
            }
        });
        worker.addEventListener('error', () => {
            t.crashed = true;
            t.onLine('bestmove (none)');
        });
        return t;
    }

    /** Waits until a Worker either says something or fails (a page's security policy shows up as an "error" event). */
    function workerAlive(worker, ms) {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => resolve(), ms);
            worker.addEventListener('error', (e) => { clearTimeout(timer); reject(new Error('the page blocked the worker (' + errText(e) + ')')); }, {once: true});
        });
    }

    async function makeWorker(url, how) {
        if (how === 'page') {
            const W = unsafeWin().Worker;
            if (!W) throw new Error('no Worker in the page');
            return new W(url);
        }
        return new Worker(url);
    }

    /**
     * Stockfish 19 (single thread) inside a Web Worker: the lite build (1.6 MB) or the full build (95 MB, the big network).
     * @param variant 'lite' | 'full'
     */
    async function startStockfish(note, variant, hashMb) {
        const full = variant === 'full';
        const files = full ? SF_FULL_FILES : SF_FILES;
        const kJs = full ? 'sf19full.js' : 'sf19.js', kWasm = full ? 'sf19full.wasm' : 'sf19.wasm';
        const what = full ? 'Stockfish 19 (95 MB)' : 'Stockfish 19';
        const errors = [];
        note('Downloading ' + what + (full ? ' (95 MB, once: it can take a minute)' : ' (2 MB)') + '...');
        let js, wasm;
        const dl = [];
        for (const [jsUrl, wasmUrl] of files) {
            try {
                js = await fetchFile(kJs, [jsUrl], 'text');
                wasm = await fetchFile(kWasm, [wasmUrl], 'bin', (p) => note('Downloading ' + what + '... ' + Math.round(p * 100) + ' %'), full ? 900000 : 120000);
                break;
            } catch (e) { dl.push(errText(e)); js = wasm = null; }
        }
        if (!js || !wasm) throw new Error(dl.join(' | '));
        const wasmUrl = URL.createObjectURL(new Blob([wasm], {type: 'application/wasm'}));
        const jsUrl = URL.createObjectURL(new Blob([js], {type: 'text/javascript'})) + '#' + encodeURIComponent(wasmUrl);
        for (const how of ['script', 'page']) {
            let w = null;
            try {
                note('Starting ' + what + ' (' + how + ' worker)...');
                w = await makeWorker(jsUrl, how);
                const eng = new UciEngine(full ? 'Stockfish 19 (full)' : (variant === 'lite' ? SF_NAME : what), workerTransport(w), hashMb);
                await Promise.race([workerAlive(w, full ? 60000 : 25000).then(() => new Promise(() => {})), eng.init()]);
                eng.mode = how + ' worker';
                eng.variant = full ? 'full' : 'lite';
                return eng;
            } catch (e) {
                errors.push(how + ' worker: ' + errText(e));
                try { if (w) w.terminate(); } catch (e2) { /* closed */ }
            }
        }
        throw new Error(errors.join(' | '));
    }

    function patriciaWorkerSource() {
        return makePatricia.toString() + '\n' +
            'var P = null;\n' +
            'self.onmessage = function (e) {\n' +
            '  var d = e.data;\n' +
            '  if (d.t === "init") {\n' +
            '    makePatricia(d.bytes, function (l) { self.postMessage(l); }).then(function (p) { P = p; self.postMessage({t: "ready"}); })\n' +
            '      .catch(function (err) { self.postMessage({t: "error", m: String((err && err.message) || err)}); });\n' +
            '  } else if (d.t === "send") {\n' +
            '    try { P.send(d.lines); } catch (err) { self.postMessage({t: "error", m: String((err && err.message) || err)}); }\n' +
            '  }\n' +
            '};\n';
    }

    /** Patricia 5.1 from this project's repository: first in a Web Worker, and when the page forbids that, straight in the page. */
    async function startPatricia(note) {
        note('Downloading Patricia 5.1 (6 MB, once)...');
        const bytes = await fetchFile('patricia-5.1.wasm', PAT_FILES, 'bin', (p) => note('Downloading Patricia 5.1... ' + Math.round(p * 100) + ' %'));
        const errors = [];
        const src = patriciaWorkerSource();
        for (const how of ['script', 'page']) {
            let w = null;
            try {
                note('Starting Patricia 5.1 (' + how + ' worker)...');
                const url = URL.createObjectURL(new Blob([src], {type: 'text/javascript'}));
                w = await makeWorker(url, how);
                const ready = new Promise((resolve, reject) => {
                    const timer = setTimeout(() => reject(new Error('no answer within 20 s')), 20000);
                    w.addEventListener('message', (e) => {
                        if (e.data && e.data.t === 'ready') { clearTimeout(timer); resolve(); }
                        else if (e.data && e.data.t === 'error') { clearTimeout(timer); reject(new Error(e.data.m)); }
                    });
                    w.addEventListener('error', (e) => { clearTimeout(timer); reject(new Error('the page blocked the worker (' + errText(e) + ')')); });
                });
                const copy = bytes.slice(0);
                w.postMessage({t: 'init', bytes: copy}, [copy]);
                await ready;
                const eng = new UciEngine(PAT_NAME, workerTransport(w, (cmd) => ({t: 'send', lines: [cmd]})));
                await eng.init();
                eng.mode = how + ' worker';
                return eng;
            } catch (e) {
                errors.push(how + ' worker: ' + errText(e));
                try { if (w) w.terminate(); } catch (e2) { /* closed */ }
            }
        }
        try {                                                                  // no worker allowed: run it in the page (the page is busy while it thinks)
            note('Starting Patricia 5.1 (in the page)...');
            let host = null;
            const tr = {
                onLine() {},
                post(cmd) {
                    setTimeout(() => {
                        try {
                            host.send([cmd]);
                        } catch (e) {                                          // a WebAssembly trap: the engine is gone, a new one starts next time
                            tr.crashed = true;
                            tr.onLine('info string error ' + errText(e));
                            tr.onLine('bestmove (none)');
                        }
                    }, 0);
                },
                terminate() {}
            };
            host = await makePatricia(bytes, (l) => tr.onLine(l));
            const eng = new UciEngine(PAT_NAME, tr);
            await eng.init();
            eng.mode = 'in the page (it can freeze the page for a second)';
            eng.mainThread = true;
            return eng;
        } catch (e) {
            errors.push('in the page: ' + errText(e));
        }
        throw new Error(errors.join(' | '));
    }

    /** Lichess cloud evaluation: the last resort. It only knows positions that were analysed before. */
    class CloudEngine {
        constructor() {
            this.label = 'Lichess cloud';
            this.mode = 'cloud';
        }

        async analyze(req) {
            const url = CLOUD_EVAL + '?fen=' + encodeURIComponent(req.fen) + '&multiPv=' + Math.max(1, Math.min(5, req.multipv || 1));
            const txt = await gmGet(url, 'text');
            const j = JSON.parse(typeof txt === 'string' ? txt : new TextDecoder().decode(txt));
            if (!j || !j.pvs || !j.pvs.length) throw new Error('Lichess has no stored evaluation for this position');
            const lines = j.pvs.map((p, i) => {
                const mv = String(p.moves || '').split(' ');
                return {multipv: i + 1, cp: p.mate !== undefined ? null : p.cp, mate: p.mate !== undefined ? p.mate : null, pv: mv, move: mv[0], depth: j.depth || 0};
            });
            return {best: lines[0].move, lines, label: this.label, depth: j.depth || 0};
        }

        abort() {}
    }

    /** Starts every engine at most once; remembers why one failed (the panel shows it). */
    const Engines = {
        sf: {state: 'idle', engine: null, error: '', note: '', promise: null},
        pat: {state: 'idle', engine: null, error: '', note: '', promise: null},
        an: {state: 'idle', engine: null, error: '', note: '', promise: null, variant: ''},        // the analysis engine: a second Stockfish, set up like chess.com's analysis
        cloud: new CloudEngine(),
        onChange() {},
        get(kind) {
            const slot = this[kind];
            if (slot.promise) return slot.promise;
            slot.state = 'loading';
            const note = (n) => { slot.note = n; this.onChange(); };
            const starting = kind === 'pat' ? startPatricia(note) : kind === 'an' ? startStockfish(note, slot.variant || 'lite', 32) : startStockfish(note, 'lite', 64);
            slot.promise = starting.then((eng) => {
                slot.state = 'ready';
                slot.engine = eng;
                slot.note = 'ready (' + eng.mode + ')' + (eng.idName ? ' · the engine says: "' + eng.idName + '"' : '');
                this.onChange();
                return eng;
            }, (e) => {
                slot.state = 'failed';
                slot.error = errText(e);
                slot.note = 'could not start: ' + slot.error;
                this.onChange();
                throw e;
            });
            slot.promise.catch(() => {});
            return slot.promise;
        },
        /** The analysis engine for the engine that is chosen in the settings ('lite' or 'full'; 'off' gives null). A changed choice starts the other build. */
        analysis(variant) {
            if (variant === 'off') return Promise.resolve(null);
            const slot = this.an;
            if (slot.variant !== variant) {
                if (slot.engine) slot.engine.terminate();
                slot.state = 'idle';
                slot.engine = null;
                slot.promise = null;
                slot.error = '';
                slot.variant = variant;
            }
            return this.get('an');
        },
        retry(kind) {
            const slot = this[kind];
            if (slot.engine) slot.engine.terminate();
            slot.state = 'idle';
            slot.engine = null;
            slot.promise = null;
            slot.error = '';
        }
    };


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


    // ====================================================================== the rating of one move (the icon next to the piece)
    const REVIEW_CLASSES = ['brilliant', 'great', 'tricky', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];
    const REVIEW_LABELS = {brilliant: 'Brilliant', great: 'Great move', tricky: 'Tricky', best: 'Best', excellent: 'Excellent', good: 'Good', book: 'Book', inaccuracy: 'Inaccuracy', mistake: 'Mistake', miss: 'Miss', blunder: 'Blunder'};
    /** The colours of the review icons (the same ones chess.com uses) and of the three move colours on the board. */
    const REVIEW_COLORS = {brilliant: '#1baca6', great: '#5c8bb0', tricky: '#7b61e8', best: '#81b64c', excellent: '#96bc4b', good: '#96af8b', book: '#a88865', inaccuracy: '#f7c631', mistake: '#ffa459', miss: '#ff7769', blunder: '#fa412d'};
    const MOVE_COLORS = {best: '#22a7ff', mid: '#f5c518', worst: '#ff4d5e'};
    const REVIEW_MARKS = {brilliant: '!!', great: '!', tricky: '!?', best: '★', excellent: '👍', good: '✓', book: '📖', inaccuracy: '?!', mistake: '?', miss: '✕', blunder: '??'};

    /**
     * Rates one move.
     * @param i {winBefore, winAfter (both for the side that moved), playedIsBest, secondWin (win chance of the 2nd best move or null), sacrifice (bool)}
     */
    function classifyMove(i) {
        const loss = Math.max(0, i.winBefore - i.winAfter);
        // chess.com rates a move by the expected points it gives away: Best 0, Excellent up to 0.02, Good up to 0.05, Inaccuracy up to 0.10, Mistake up to 0.20, Blunder more.
        // The win chance here is in percent, so the limits are 2, 5, 10 and 20. (Their expected-points curve itself is not published: this one is an approximation.)
        if (i.playedIsBest || loss <= 0.05) {
            if (i.sacrifice && i.winAfter >= 45 && i.winBefore < 92) return 'brilliant';
            if (i.secondWin !== null && i.secondWin !== undefined && i.winBefore - i.secondWin >= 15 && i.winBefore < 97) return 'great';
            return 'best';
        }
        if (loss <= 2) return 'excellent';
        if (loss <= 5) return 'good';
        if (loss <= 10) return 'inaccuracy';
        if (loss > 20) return 'blunder';
        return i.winBefore >= 65 ? 'miss' : 'mistake';
    }

    // ---------------------------------------------------------------------- "Tricky": a good or inaccurate move that puts the opponent in a hard spot
    /**
     * chess.com (help page "How are moves classified"): a Tricky move is "a Good move or an Inaccuracy that puts your opponent in a hard spot": a sacrifice or a tactical
     * threat (a fork, a checkmate threat) that most players would not play, and not a retreat or a simple recapture. chess.com does not publish how it measures this, so the
     * script uses its own tests, all of them made with the engine:
     *   - the move is rated Good or Inaccuracy,
     *   - it is not a quiet retreat and not a simple recapture,
     *   - it is a sacrifice (it gives away material that is not won back at once) OR a threat (if the opponent passed, the mover would gain at least 10 % win chance: the Mistake limit of chess.com),
     *   - the opponent is in a hard spot: he has only one reply that keeps the game (the second best reply is at least 10 % worse for him, so it would be a Mistake).
     * @param i {cls, retreat, recapture, sacrifice (bool), threat (percent points or null), hardSpot (percent points between his best and second best reply, or null)}
     */
    function isTricky(i) {
        if (i.cls !== 'good' && i.cls !== 'inaccuracy') return false;
        if (i.retreat || i.recapture) return false;
        const tactic = !!i.sacrifice || (i.threat !== null && i.threat !== undefined && i.threat >= 10);
        const hard = i.hardSpot !== null && i.hardSpot !== undefined && i.hardSpot >= 10;
        return tactic && hard;
    }
    /** A quiet move of a piece back towards its own side without a capture or a check. */
    function isRetreat(board, uci, mover) {
        const mv = parseUci(uci);
        if (!mv || board[mv.from] === '.' || board[mv.from].toLowerCase() === 'p') return false;
        if (board[mv.to] !== '.' || givesCheck(board, uci)) return false;
        return mover === 'w' ? rankOf(mv.to) < rankOf(mv.from) : rankOf(mv.to) > rankOf(mv.from);
    }
    /** The move takes back on the square where the opponent has just taken. */
    function isRecapture(prevBoard, prevUci, board, uci) {
        const a = prevUci ? parseUci(prevUci) : null, b = parseUci(uci);
        return !!(a && b && prevBoard[a.to] !== '.' && b.to === a.to && board[b.to] !== '.');
    }
    /** The position after the move with the mover to move again (a "null move"): what would he threaten? Not possible when the opponent is in check. */
    function nullThreatFen(fenAfter, mover) {
        const f = String(fenAfter).split(' ');
        if (f.length < 4) return null;
        f[1] = mover;
        f[3] = '-';
        return f.join(' ');
    }
    // ====================================================================== Analysis game: every move of the game rated, like the review of chess.com
    /** A rough "game rating" from the accuracy (only an estimate: the real sites use their own tables). */
    function ratingFromAccuracy(acc) {
        const t = [[100, 3000], [95, 2600], [90, 2300], [85, 2000], [80, 1700], [75, 1450], [70, 1200], [60, 800], [50, 500], [0, 100]];
        for (let i = 1; i < t.length; i++) {
            if (acc >= t[i][0]) {
                const f = (acc - t[i][0]) / (t[i - 1][0] - t[i][0]);
                return Math.round((t[i][1] + f * (t[i - 1][1] - t[i][1])) / 50) * 50;
            }
        }
        return 100;
    }
    const REVIEW_BAD = {inaccuracy: 1, mistake: 1, miss: 1, blunder: 1};
    const REVIEW_KEY = {brilliant: 1, great: 1, tricky: 1, inaccuracy: 1, mistake: 1, miss: 1, blunder: 1};

    /**
     * Reviews a whole game.
     * @param game       {positions: [{fen, board, turn}], moves: [uci]} (moves[i] leads from positions[i] to positions[i + 1])
     * @param analyzeFn  async (fen, multipv, movetime, pos) -> {lines:[{cp, mate, move, pv}]} (scores for the side to move) or {over: 'mate'|'stalemate'}
     * @param opts       {movetime, nullMs, onProgress(done, total), cancel(), cached(pos) -> an earlier evaluation or null, isBook(pos, ply)}
     */
    async function reviewGame(game, analyzeFn, opts) {
        const o = opts || {};
        const n = game.moves.length;
        const ev = [];                                                      // evaluation of every position (index 0..n)
        for (let i = 0; i <= n; i++) {
            if (o.cancel && o.cancel()) throw new Error('cancelled');
            const pos = game.positions[i];
            const hit = o.cached ? o.cached(pos) : null;                     // a position that was searched deeply while playing is not searched again
            if (hit) {
                ev.push({over: null, win: hit.win, cp: hit.cp, mate: hit.mate, best: hit.best, second: hit.second === undefined ? null : hit.second, pv: hit.pv || []});
                if (o.onProgress) o.onProgress(i + 1, n + 1);
                continue;
            }
            const r = await analyzeFn(pos.fen, 2, o.movetime || 300, pos);
            if (r && r.over) {
                ev.push({over: r.over, win: r.over === 'mate' ? 0 : 50, best: null, second: null, pv: []});
            } else {
                const lines = (r && r.lines) || [];
                const l0 = lines[0], l1 = lines[1];
                ev.push({
                    over: null, win: l0 ? winPct(lineScore(l0)) : 50, cp: l0 ? l0.cp : null, mate: l0 ? l0.mate : null,
                    best: l0 ? l0.move : null, second: l1 ? winPct(lineScore(l1)) : null, pv: l0 && l0.pv ? l0.pv.slice(0, 6) : []
                });
            }
            if (o.onProgress) o.onProgress(i + 1, n + 1);
        }
        const plies = [];
        const sums = {w: 0, b: 0}, cnt = {w: 0, b: 0};
        const counts = {w: {}, b: {}};
        for (const c of REVIEW_CLASSES) counts.w[c] = counts.b[c] = 0;
        for (let i = 0; i < n; i++) {
            if (o.cancel && o.cancel()) throw new Error('cancelled');
            const mover = game.positions[i].turn, opp = other(mover);
            const before = ev[i], after = ev[i + 1];
            const winBefore = before.win;
            const winAfter = after.over === 'mate' ? 100 : (after.over === 'stalemate' ? 50 : 100 - after.win);       // the next position is scored for the other side
            const played = game.moves[i];
            const b0 = game.positions[i].board;
            let sacrifice = false, giveAway = false;
            if (i + 2 <= n) {                                                // material of the mover compared with the other side, before and after the reply
                const b2 = game.positions[i + 2].board;
                const d0 = materialOf(b0, mover) - materialOf(b0, opp), d2 = materialOf(b2, mover) - materialOf(b2, opp);
                sacrifice = d0 - d2 >= 2 && winAfter >= winBefore - 3;
                giveAway = d0 - d2 >= 2;
            }
            const loss = Math.max(0, winBefore - winAfter);
            let cls = classifyMove({winBefore, winAfter, playedIsBest: before.best === played, secondWin: before.second, sacrifice});
            if (o.isBook && o.isBook(game.positions[i + 1], i + 1) && loss <= 8) cls = 'book';
            let threat = null, hardSpot = null, tricky = false;
            if ((cls === 'good' || cls === 'inaccuracy') && !after.over) {
                const retreat = isRetreat(b0, played, mover);
                const recapture = i > 0 && isRecapture(game.positions[i - 1].board, game.moves[i - 1], b0, played);
                hardSpot = after.second !== null && after.second !== undefined ? after.win - after.second : null;
                if (!retreat && !recapture && hardSpot !== null && hardSpot >= 10) {
                    if (!giveAway && o.nullMs && !givesCheck(b0, played)) {                  // would the mover threaten something if the opponent passed?
                        const nf = nullThreatFen(game.positions[i + 1].fen, mover);
                        if (nf) {
                            const r = await analyzeFn(nf, 1, o.nullMs, game.positions[i + 1]);
                            const l0 = r && r.lines && r.lines[0];
                            if (l0) threat = winPct(lineScore(l0)) - winAfter;
                        }
                    }
                    tricky = isTricky({cls, retreat, recapture, sacrifice: giveAway, threat, hardSpot});
                }
                if (tricky) cls = 'tricky';
            }
            const acc = cls === 'book' ? Math.max(moveAccuracy(loss), 95) : moveAccuracy(loss);
            sums[mover] += acc;
            cnt[mover]++;
            counts[mover][cls]++;
            plies.push({n: i + 1, mover, move: played, fen: game.positions[i].fen, board: b0, best: before.best, pv: before.pv,
                winBefore, winAfter, loss, cls, accuracy: acc, cp: before.cp, mate: before.mate, threat, hardSpot});
        }
        const accuracy = {w: cnt.w ? sums.w / cnt.w : null, b: cnt.b ? sums.b / cnt.b : null};
        const rating = {w: accuracy.w === null ? null : ratingFromAccuracy(accuracy.w), b: accuracy.b === null ? null : ratingFromAccuracy(accuracy.b)};
        return {plies, accuracy, counts, rating, final: game.positions[n], finalOver: ev[n].over, evs: ev, positions: game.positions};
    }
    /** The moves that the review steps through: the bad ones and the special ones (Brilliant, Great, Tricky). */
    function keyMoments(res) {
        return res.plies.filter((p) => REVIEW_KEY[p.cls]);
    }
    /** The readable report ("Copy report"). */
    function reviewReport(res, scoreText) {
        const lines = ['Game review (Stockfish 19, the script\'s own review: chess.com and Lichess may rate a move differently)'];
        if (scoreText) lines.push('Result: ' + scoreText);
        const acc = (v) => (v === null ? '-' : v.toFixed(1));
        lines.push('Accuracy: White ' + acc(res.accuracy.w) + ' · Black ' + acc(res.accuracy.b));
        lines.push('Game rating (an estimate): White ~' + (res.rating.w || '?') + ' · Black ~' + (res.rating.b || '?'));
        for (const side of ['w', 'b']) lines.push((side === 'w' ? 'White: ' : 'Black: ') + REVIEW_CLASSES.map((c) => REVIEW_LABELS[c] + ' ' + res.counts[side][c]).join(' · '));
        const km = keyMoments(res);
        lines.push(km.length ? 'Key moments:' : 'No key moments: every move was close to the best.');
        for (const p of km) {
            const mark = REVIEW_MARKS[p.cls];
            let t = '  ' + Math.ceil(p.n / 2) + (p.mover === 'w' ? '.' : '...') + ' ' + shortMove(p.board, p.move) + mark + '  ' + REVIEW_LABELS[p.cls];
            if (REVIEW_BAD[p.cls]) t += ', gives away ' + p.loss.toFixed(0) + ' % win chance';
            if (REVIEW_BAD[p.cls] && p.best && p.best !== p.move) t += '; better: ' + shortMove(p.board, p.best);
            lines.push(t);
        }
        return lines.join('\n');
    }
    /** A short written form of a move (Nf3, exd5, O-O): without the check signs and without the "which piece" part, enough to read a list. */
    function shortMove(board, uci) {
        const mv = parseUci(uci);
        if (!mv) return uci;
        const pc = (board[mv.from] || 'p').toLowerCase();
        if (pc === 'k' && Math.abs(fileOf(mv.to) - fileOf(mv.from)) === 2) return fileOf(mv.to) > fileOf(mv.from) ? 'O-O' : 'O-O-O';
        const take = board[mv.to] !== '.' || (pc === 'p' && fileOf(mv.from) !== fileOf(mv.to));
        const target = sqName(mv.to) + (mv.promo ? '=' + mv.promo.toUpperCase() : '');
        if (pc === 'p') return (take ? sqName(mv.from)[0] + 'x' : '') + target;
        return pc.toUpperCase() + (take ? 'x' : '') + target;
    }

    const CORE = {START_BOARD, idx, fileOf, rankOf, sqName, sqFromName, colorOf, other, sameBoard, kingAttacked, moverOf, moverFromLast, boardIsSane,
        PositionTracker, inferMove, materialOf, boardToFen, parseClockText, parseRatingText, variantFromText, variantFromBoard, classifyResultText, parseUci, describeMove, evalText, parseInfo, applyUci, naturalness,
        winPct, moveAccuracy, lossCap, safeLimits, thinkTime, blurOf, sigmaOf, humanPick, strengthPick, Meter, lineScore, ACC, MATE_SCORE,
        autoPolicy, gambits, gambitChoice, GAMBIT_DATA, classifyMove, isTricky, isRetreat, isRecapture, nullThreatFen, reviewGame, ratingFromAccuracy, keyMoments, reviewReport, shortMove, REVIEW_CLASSES, REVIEW_LABELS, REVIEW_MARKS, pieceFromText, makePatricia, UciEngine, decide, Engines, givesCheck, setSettings: (o) => Object.assign(settings, o), settings};

    if (typeof module !== 'undefined' && module.exports) {           // Node tests
        module.exports = CORE;
        return;
    }
    if (window.__chessHelperRunning) return;
    window.__chessHelperRunning = true;
    // ====================================================================== the overlay on the board (three moves, labels, review icons)
    const SVGNS = 'http://www.w3.org/2000/svg';
    const svgEl = (name, attrs, parent) => {
        const e = document.createElementNS(SVGNS, name);
        for (const k of Object.keys(attrs || {})) e.setAttribute(k, attrs[k]);
        if (parent) parent.appendChild(e);
        return e;
    };
    /** Draws the icon of a move class (a coloured disc with a sign) into `parent`, centred on cx, cy with the radius r. */
    function drawBadge(parent, cls, cx, cy, r) {
        const col = REVIEW_COLORS[cls] || '#888';
        const g = svgEl('g', {'data-badge': cls}, parent);
        svgEl('circle', {cx, cy, r, fill: col, stroke: '#ffffff', 'stroke-width': r * 0.16}, g);
        const u = r / 10;                                                 // the sign is drawn in a 20 x 20 box around the centre
        const t = (txt, size) => {
            const e = svgEl('text', {x: cx, y: cy + size * 0.36, 'text-anchor': 'middle', 'font-size': size, 'font-weight': 800, 'font-family': 'system-ui,Arial,sans-serif', fill: '#fff'}, g);
            e.textContent = txt;
        };
        const path = (d, sc) => svgEl('path', {d, fill: '#fff', transform: 'translate(' + (cx - 12 * sc) + ',' + (cy - 12 * sc) + ') scale(' + sc + ')'}, g);
        switch (cls) {
            case 'brilliant': t('!!', u * 11); break;
            case 'great': t('!', u * 13); break;
            case 'tricky': t('!?', u * 11); break;
            case 'best': {
                const pts = [];
                for (let i = 0; i < 10; i++) {
                    const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? u * 3.6 : u * 8;
                    pts.push((cx + Math.cos(a) * rr).toFixed(3) + ',' + (cy + Math.sin(a) * rr + u * 0.5).toFixed(3));
                }
                svgEl('polygon', {points: pts.join(' '), fill: '#fff'}, g);
                break;
            }
            case 'excellent': path('M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z', u * 0.62); break;
            case 'good': path('M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z', u * 0.72); break;
            case 'book': path('M12 6C10 4.5 7 4 3.5 4v13c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2V4C17 4 14 4.5 12 6zm-.7 1.9v8.4c-1.5-.8-3.2-1.2-5.8-1.4V6.2c2.4.2 4.3.7 5.8 1.7zm1.4 0c1.5-1 3.4-1.5 5.8-1.7v8.7c-2.6.2-4.3.6-5.8 1.4z', u * 0.72); break;
            case 'inaccuracy': t('?!', u * 11); break;
            case 'mistake': t('?', u * 13); break;
            case 'miss': {
                svgEl('path', {d: 'M' + (cx - u * 4.5) + ',' + (cy - u * 4.5) + 'L' + (cx + u * 4.5) + ',' + (cy + u * 4.5) + 'M' + (cx + u * 4.5) + ',' + (cy - u * 4.5) + 'L' + (cx - u * 4.5) + ',' + (cy + u * 4.5), stroke: '#fff', 'stroke-width': u * 2.4, 'stroke-linecap': 'round', fill: 'none'}, g);
                break;
            }
            case 'blunder': t('??', u * 11); break;
            default: t('•', u * 10);
        }
        return g;
    }

    const overlay = (() => {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483000;';
        const svg = svgEl('svg', {viewBox: '0 0 8 8'});
        svg.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none;';
        host.appendChild(svg);
        let state = null;                                  // {el, flipped, moves: [{from, to, kind, label, sub}], badges: [{sq, cls}]}
        const cell = (i, flipped) => {
            const f = fileOf(i), r = rankOf(i);
            return [flipped ? 7 - f : f, flipped ? r : 7 - r];
        };
        const ORDER = ['worst', 'mid', 'best'];             // the best move is drawn last, on top
        function drawMove(m, stacked) {
            const col = MOVE_COLORS[m.kind] || MOVE_COLORS.best;
            const main = m.kind === 'best';
            const [fx, fy] = cell(m.from, state.flipped), [tx, ty] = cell(m.to, state.flipped);
            for (const [x, y] of [[fx, fy], [tx, ty]]) {
                svgEl('rect', {x: x + 0.04, y: y + 0.04, width: 0.92, height: 0.92, fill: col, 'fill-opacity': main ? 0.28 : 0.2, stroke: col, 'stroke-width': main ? 0.07 : 0.05, rx: 0.06, 'data-box': m.kind}, svg);
            }
            const x1 = fx + 0.5, y1 = fy + 0.5, x2 = tx + 0.5, y2 = ty + 0.5;
            const len = Math.hypot(x2 - x1, y2 - y1) || 1;
            const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
            const head = main ? 0.34 : 0.28, back = main ? 0.42 : 0.36;
            const ex = x2 - ux * back, ey = y2 - uy * back;
            svgEl('line', {x1: x1 + ux * 0.28, y1: y1 + uy * 0.28, x2: ex, y2: ey, stroke: col, 'stroke-width': main ? 0.17 : 0.13, 'stroke-linecap': 'round', opacity: main ? 0.92 : 0.82, 'data-line': m.kind}, svg);
            const px = -uy, py = ux;
            svgEl('polygon', {points: [x2 - ux * 0.08, y2 - uy * 0.08, ex + px * head, ey + py * head, ex - px * head, ey - py * head].join(','), fill: col, opacity: main ? 0.96 : 0.86, 'data-arrow': m.kind}, svg);
            if (m.label) {                                  // the label: a dark box next to the destination square, big enough to read on a phone
                const w = 1.4, h = m.sub ? 0.7 : 0.42;
                const px0 = Math.min(Math.max(tx + 0.5 - w / 2, 0.02), 8 - w - 0.02);
                let py0 = ty - h - 0.02 - stacked * (h + 0.03);                 // above the square when there is room, else below it
                if (py0 < 0.02) py0 = Math.min(ty + 1.02 + stacked * (h + 0.03), 8 - h - 0.02);
                const g = svgEl('g', {'data-pill': m.kind}, svg);
                svgEl('rect', {x: px0, y: py0, width: w, height: h, rx: 0.1, fill: '#0b0f16', 'fill-opacity': 0.95, stroke: col, 'stroke-width': 0.06}, g);
                const t1 = svgEl('text', {x: px0 + w / 2, y: py0 + (m.sub ? 0.32 : 0.31), 'text-anchor': 'middle', 'font-size': 0.31, 'font-weight': 800, 'font-family': 'system-ui,Arial,sans-serif', fill: col}, g);
                t1.textContent = m.label;
                if (m.sub) {
                    const t2 = svgEl('text', {x: px0 + w / 2, y: py0 + 0.58, 'text-anchor': 'middle', 'font-size': 0.21, 'font-weight': 700, 'font-family': 'system-ui,Arial,sans-serif', fill: '#e6ebf5'}, g);
                    t2.textContent = m.sub;
                }
            }
        }
        function draw() {
            while (svg.firstChild) svg.removeChild(svg.firstChild);
            if (!state) return;
            const seenTo = {};
            for (const k of ORDER) {
                for (const m of state.moves) {
                    if (m.kind !== k) continue;
                    const n = seenTo[m.to] || 0;
                    seenTo[m.to] = n + 1;
                    drawMove(m, n);
                }
            }
            for (const b of state.badges) {                  // the icon of the move that was just played, beside the piece (top right corner of its square)
                const [x, y] = cell(b.sq, state.flipped);
                const g = drawBadge(svg, b.cls, x + 0.83, y + 0.17, 0.19);
                if (b.prov) g.setAttribute('opacity', '0.75');                   // provisional: from the quick pass, the long analysis may still change it
                g.setAttribute('data-prov', b.prov ? '1' : '0');
            }
        }
        function place() {
            if (!state || !state.el.isConnected) {
                host.style.width = host.style.height = '0';
                return;
            }
            const r = state.el.getBoundingClientRect();
            host.style.left = r.left + 'px';
            host.style.top = r.top + 'px';
            host.style.width = r.width + 'px';
            host.style.height = r.height + 'px';
        }
        let raf = 0;
        function loop() {
            place();
            raf = state ? requestAnimationFrame(loop) : 0;
        }
        const start = () => {
            if (!host.isConnected) document.documentElement.appendChild(host);
            draw();
            place();
            if (!raf) raf = requestAnimationFrame(loop);
        };
        return {
            host,
            /** @param moves [{from, to, kind: 'best'|'mid'|'worst', label, sub}] */
            show(el, flipped, moves) {
                state = {el, flipped, moves: moves || [], badges: state && state.el === el ? state.badges : []};
                start();
            },
            /** @param badges [{sq, cls}] review icons; the board element and side come from the moves that were shown (or from `el`). */
            setBadges(el, flipped, badges) {
                state = {el, flipped, moves: state && state.el === el ? state.moves : [], badges: badges || []};
                start();
            },
            clear() {
                state = null;
                draw();
                place();
            },
            shown: () => !!state && state.moves.length > 0,
            badgeShown: () => !!state && state.badges.length > 0
        };
    })();

    // ====================================================================== Auto move: plays the suggested move on the page by itself (opt-in, OFF at every start)
    // ONLY for offline boards, puzzles, analysis boards and games against the computer (autoPolicy); never against a person.
    // It sends the same mouse / pointer / touch events a finger would: "click the piece, click the square", then "drag the piece", then a touch tap.
    // On a Lichess game against the computer it can also send the move through the page's own connection. After every try it looks at the
    // board again and only counts the move as played when the board really changed. One move is never sent twice.
    const automove = (() => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const T0 = Date.now();
        const logLines = [];
        /** One line of the Auto move log (shown in the helper window when "Hide debug" is off, and in the browser console as "debug"). */
        const alog = (m) => {
            logLines.push(((Date.now() - T0) / 1000).toFixed(1) + 's ' + m);
            if (logLines.length > 40) logLines.shift();
            try { console.debug('[Chess Helper] auto move: ' + m); } catch (e) { /* no console */ }
        };
        let busy = false;
        let lastTry = {key: '', t: 0};

        // ---- is this page one where Auto move may play?
        function opponentFacts() {
            let top = null;
            try {
                top = document.querySelector('.ruser-top, .player-component.player-top, #board-layout-player-top, [class*="player-top" i], .board-layout-top, [data-player="top"]');
            } catch (e) { top = null; }
            if (!top) return null;
            const text = (top.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120);
            const ut = top.querySelector('.utitle, [class*="title" i]');
            return {
                name: text, botWord: /\b(bots?|engine|computer|stockfish|komputer|lawan bot|level\s*\d+)\b/i.test(text),
                profileLink: !!top.querySelector('a[href*="/@/"], a[href*="/member/"]'),
                botTitle: !!(ut && /^bot$/i.test((ut.textContent || '').trim()))
            };
        }
        let attestedKey = '';
        const pageKey = () => location.hostname + location.pathname;
        /** The person said: the opponent on THIS page is the computer. Only for this page; it ends when the page address changes. */
        function attest(yes) {
            attestedKey = yes ? pageKey() : '';
        }
        function policy() {
            try {
                return autoPolicy({protocol: location.protocol, hostname: location.hostname, pathname: location.pathname, attested: !!attestedKey && attestedKey === pageKey(), opponent: opponentFacts()});
            } catch (e) {
                return {ok: false, kind: null, why: 'The page could not be checked (' + errText(e) + ').'};
            }
        }

        // ---- where the squares are on the screen
        const squareCentre = (rd, idx) => {
            const rect = rd.el.getBoundingClientRect();
            const f = fileOf(idx), r = rankOf(idx);
            const col = rd.flipped ? 7 - f : f, row = rd.flipped ? r : 7 - r;
            return {x: rect.left + (col + 0.5) * rect.width / 8, y: rect.top + (row + 0.5) * rect.height / 8};
        };
        /** A board that is partly outside the window cannot be clicked: scroll it into view first. */
        async function ensureVisible(rd) {
            const r = rd.el.getBoundingClientRect();
            const vw = window.innerWidth || document.documentElement.clientWidth, vh = window.innerHeight || document.documentElement.clientHeight;
            if (r.top >= 0 && r.left >= 0 && r.bottom <= vh && r.right <= vw) return;
            alog('the board is partly outside the window: scrolling it into view');
            try { rd.el.scrollIntoView({block: 'center', inline: 'center'}); } catch (e) { alog('scroll failed: ' + errText(e)); }
            await sleep(200);
        }

        /** The element a finger would hit at this point. null when the helper window (or nothing) is there. A "blocker" layer of this script is looked through. */
        function targetAt(x, y, avoid) {
            let list;
            try { list = document.elementsFromPoint(x, y); } catch (e) { list = []; }
            for (const e of list) {
                if (e.hasAttribute && e.hasAttribute('data-chh-block')) continue;
                if (avoid && (e === avoid || avoid.contains(e))) return null;
                return e;
            }
            return null;
        }

        function mouseInit(x, y, buttons, extra) {
            return Object.assign({bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: x, screenY: y, button: 0, buttons}, extra || {});
        }
        function fireMouse(target, type, x, y, buttons) {
            target.dispatchEvent(new MouseEvent(type, mouseInit(x, y, buttons, type === 'click' ? {detail: 1} : {})));
        }
        function firePointer(target, type, x, y, buttons) {
            if (typeof PointerEvent !== 'function') return;
            target.dispatchEvent(new PointerEvent(type, mouseInit(x, y, buttons, {pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1, pressure: buttons ? 0.5 : 0})));
        }
        const down = (t, x, y) => { firePointer(t, 'pointerdown', x, y, 1); fireMouse(t, 'mousedown', x, y, 1); };
        const up = (t, x, y) => { firePointer(t, 'pointerup', x, y, 0); fireMouse(t, 'mouseup', x, y, 0); };
        const move = (t, x, y, buttons) => { firePointer(t, 'pointermove', x, y, buttons); fireMouse(t, 'mousemove', x, y, buttons); };

        async function clickAt(pt, avoid) {
            const t = targetAt(pt.x, pt.y, avoid);
            if (!t) return false;
            move(t, pt.x, pt.y, 0);
            down(t, pt.x, pt.y);
            await sleep(40 + Math.random() * 40);
            up(t, pt.x, pt.y);
            fireMouse(t, 'click', pt.x, pt.y, 0);
            return true;
        }

        async function dragAt(a, b, avoid) {
            const t1 = targetAt(a.x, a.y, avoid);
            if (!t1) return false;
            move(t1, a.x, a.y, 0);
            down(t1, a.x, a.y);
            await sleep(60);
            const steps = 6;
            for (let i = 1; i <= steps; i++) {
                const x = a.x + (b.x - a.x) * i / steps, y = a.y + (b.y - a.y) * i / steps;
                const t = targetAt(x, y, avoid) || t1;
                move(t, x, y, 1);
                document.dispatchEvent(new MouseEvent('mousemove', mouseInit(x, y, 1)));        // pages that listen on the document (chessground)
                await sleep(25);
            }
            const t2 = targetAt(b.x, b.y, avoid);
            if (!t2) return false;
            up(t2, b.x, b.y);
            document.dispatchEvent(new MouseEvent('mouseup', mouseInit(b.x, b.y, 0)));
            return true;
        }

        function touchPoint(t, x, y) {
            return new Touch({identifier: 7, target: t, clientX: x, clientY: y, pageX: x + window.scrollX, pageY: y + window.scrollY, screenX: x, screenY: y});
        }
        async function tapAt(pt, avoid) {
            if (typeof Touch !== 'function' || typeof TouchEvent !== 'function') return false;
            const t = targetAt(pt.x, pt.y, avoid);
            if (!t) return false;
            const tp = touchPoint(t, pt.x, pt.y);
            const init = (touches, changed) => ({bubbles: true, cancelable: true, composed: true, view: window, touches, targetTouches: touches, changedTouches: changed});
            t.dispatchEvent(new TouchEvent('touchstart', init([tp], [tp])));
            await sleep(50);
            t.dispatchEvent(new TouchEvent('touchend', init([], [tp])));
            return true;
        }

        /** Lichess: the move through the page's own connection (the board itself ignores clicks that a script makes). Only used on a game against the computer. */
        function lichessSocket() {
            const W = unsafeWin();
            for (const k of ['site', 'lichess']) {
                const o = W[k];
                if (o && o.socket && typeof o.socket.send === 'function') return o.socket;
            }
            return null;
        }

        /** Looks for a visible promotion chooser and clicks the wanted piece. null = no chooser found. */
        async function choosePromotion(letter, avoid) {
            const want = letter.toLowerCase();
            const nodes = Array.from(document.querySelectorAll('[class*="promotion" i] *, [id*="promotion" i] *, [class*="promo" i] *'));
            for (const n of nodes) {
                const r = n.getBoundingClientRect();
                if (r.width < 16 || r.height < 16 || r.bottom < 0 || r.right < 0) continue;
                const txt = [n.className && n.className.baseVal === undefined ? n.className : '', n.getAttribute('data-role'), n.getAttribute('data-piece'), n.getAttribute('aria-label'), n.getAttribute('alt'), n.getAttribute('title')].filter(Boolean).join(' ');
                const pc = pieceFromText(txt);
                if (pc && pc.toLowerCase() === want) {
                    const pt = {x: r.left + r.width / 2, y: r.top + r.height / 2};
                    if (await clickAt(pt, avoid)) return true;
                }
            }
            return null;
        }

        const stringOf = (b) => b.join('');
        const readNow = () => {
            try { const r = readBoard(); return r ? stringOf(r.board) : null; } catch (e) { return null; }
        };
        /** The board as a string once it stands still (the page animates, a read in the middle of a move gives nothing). null = no stable read in time. */
        async function stableBoard(ms) {
            const t0 = Date.now();
            let last = null;
            while (Date.now() - t0 < ms) {
                const s = readNow();
                if (s !== null && s === last) return s;
                last = s;
                await sleep(90);
            }
            return null;
        }
        /** Waits for the board to show the expected position, or any other new position (a computer opponent may answer at once). */
        async function waitChange(before, expected, ms) {
            const want = stringOf(expected);
            const t0 = Date.now();
            let other = null, otherCount = 0;
            while (Date.now() - t0 < ms) {
                await sleep(100);
                const s = readNow();
                if (s === null) continue;
                if (s === want) return 'expected';
                if (s !== before) {
                    if (s === other) otherCount++; else { other = s; otherCount = 1; }
                    if (otherCount >= 3) return 'changed';
                } else {
                    other = null;
                    otherCount = 0;
                }
            }
            return null;
        }

        /**
         * Plays from -> to. Returns {ok, how} or {ok:false, reason}.
         * @param rd        the board as it is now
         * @param promo     'q' / 'r' / 'b' / 'n' or '' (no promotion)
         * @param expected  the board after the move
         * @param avoid     an element that must not be clicked (our own window)
         */
        async function play(rd, from, to, promo, expected, avoid) {
            const pol = policy();
            if (!pol.ok) {
                alog('refused: ' + pol.why);
                return {ok: false, refused: true, reason: 'Auto move is only for offline boards, puzzles, analysis boards and games against the computer. ' + pol.why};
            }
            if (busy) {
                alog('refused: a move is being played');
                return {ok: false, busy: true, reason: 'Auto move is busy with another move.'};
            }
            const before = stringOf(rd.board);
            const key = before + '|' + from + '|' + to;
            if (lastTry.key === key && Date.now() - lastTry.t < 5000) {
                alog('refused: the same move on the same position was just sent');
                return {ok: false, duplicate: true, reason: 'This move was just sent; it is not sent twice.'};
            }
            busy = true;
            lastTry = {key, t: Date.now()};
            try {
                return await playInner(rd, from, to, promo, expected, avoid, before, pol);
            } catch (e) {
                alog('error: ' + errText(e));
                return {ok: false, reason: 'Auto move failed: ' + errText(e)};
            } finally {
                busy = false;
                lastTry.t = Date.now();
            }
        }

        async function playInner(rd, from, to, promo, expected, avoid, before, pol) {
            await ensureVisible(rd);
            const a = squareCentre(rd, from), b = squareCentre(rd, to);
            alog('plan: ' + sqName(from) + sqName(to) + (promo || '') + ' on a ' + rd.kind + ' board, ' + (rd.flipped ? 'Black' : 'White') + ' at the bottom; centres (' + Math.round(a.x) + ',' + Math.round(a.y) + ') -> (' + Math.round(b.x) + ',' + Math.round(b.y) + '); page kind: ' + pol.kind);
            const ta = targetAt(a.x, a.y, avoid), tb = targetAt(b.x, b.y, avoid);
            if (!ta || !tb) {
                alog('the squares are covered: from=' + (ta ? ta.tagName : 'nothing') + ', to=' + (tb ? tb.tagName : 'nothing'));
                return {ok: false, reason: 'The helper window (or something else) covers the board. Drag the window away from the board.'};
            }
            alog('targets: from=' + ta.tagName.toLowerCase() + (ta.className && typeof ta.className === 'string' ? '.' + ta.className.split(/\s+/)[0] : '') + ', to=' + tb.tagName.toLowerCase());
            /** true when the board is no longer the one this move was made for (the opponent or the person moved) */
            const moved = async () => {
                const s = readNow();
                if (s !== null && s !== before) return true;
                if (s === null) {
                    const st = await stableBoard(1200);
                    return st !== null && st !== before;
                }
                return false;
            };
            const uci = sqName(from) + sqName(to) + (promo || '');
            const attempts = [];
            if (rd.kind === 'lichess' && pol.kind === 'bot' && lichessSocket()) {
                attempts.push(['connection', async () => { lichessSocket().send('move', {u: uci}, {ackable: true}); return true; }]);
            }
            attempts.push(['click', async () => {
                if (!(await clickAt(a, avoid))) return false;
                await sleep(120 + Math.random() * 120);
                if (await moved()) return 'moved';
                return clickAt(b, avoid);
            }]);
            attempts.push(['drag', async () => dragAt(a, b, avoid)]);
            attempts.push(['tap', async () => {
                if (!(await tapAt(a, avoid))) return false;
                await sleep(150);
                if (await moved()) return 'moved';
                return tapAt(b, avoid);
            }]);
            let first = true;
            for (const [name, run] of attempts) {
                if (!first && (await moved())) {                                // a slow page: the board changed already, so no more clicks
                    alog('before "' + name + '": the board has changed already');
                    return {ok: true, how: 'the board changed'};
                }
                first = false;
                let sent = false;
                try {
                    sent = await run();
                } catch (e) {
                    alog(name + ' threw: ' + errText(e));
                    sent = false;
                }
                alog(name + ': ' + (sent === 'moved' ? 'the board changed while it was running' : sent ? 'sent' : 'could not be sent'));
                if (sent === 'moved') return {ok: true, how: 'the board changed'};
                if (!sent) continue;
                if (promo) {
                    await sleep(260);
                    const got = await choosePromotion(promo, avoid);
                    alog('promotion chooser: ' + (got === null ? 'not found' : 'clicked'));
                    if (got === null && promo !== 'q') return {ok: false, reason: 'The promotion piece could not be chosen on this page. Pick it yourself.'};
                }
                const res = await waitChange(before, expected, name === 'connection' ? 2500 : 1600);
                alog(name + ': the board ' + (res === 'expected' ? 'shows the move' : res === 'changed' ? 'changed (the opponent may have answered)' : 'did not change'));
                if (res === 'expected') return {ok: true, how: name};
                if (res === 'changed') return {ok: true, how: name + ', the board changed'};
            }
            const last = await stableBoard(1500);                               // the very last look: a slow page may have played it
            if (last !== null && last !== before) {
                alog('final look: the board has changed');
                return {ok: true, how: 'the board changed'};
            }
            alog('failed: the board never changed');
            return {ok: false, reason: rd.kind === 'lichess'
                ? 'Lichess only accepts real mouse or finger input, so it ignored the clicks made by a script. Play the move yourself (the arrow shows it).'
                : 'The page did not accept the clicks (it may only accept real mouse or finger input). Play the move yourself (the arrow shows it).'};
        }

        return {play, policy, attest, squareCentre, targetAt, log: logLines, busy: () => busy};
    })();
    // ====================================================================== "Block other squares": nothing but the box squares can be touched
    const blocker = (() => {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147482990;';
        let st = null;                          // {el, flipped, allow: Set(square), mode: 1 on | 2 black, released, sig}
        let down = null;                        // a gesture that started on an allowed square: {sq, x, y, t, target, sent}
        let downTimer = 0;
        let raf = 0, lastRect = '';
        let onFree = () => {};
        // a finger or mouse button is down somewhere on the page (the page may change the board while a piece is carried: the helper must not react to that)
        const press = {down: false, since: 0, upAt: 0};

        const rect = () => st && st.el.isConnected ? st.el.getBoundingClientRect() : null;
        /** The square (0..63) under a screen point, or -1. */
        function squareAt(x, y) {
            const r = rect();
            if (!r || r.width <= 0 || x < r.left || x >= r.right || y < r.top || y >= r.bottom) return -1;
            const col = Math.min(7, Math.floor((x - r.left) / (r.width / 8))), row = Math.min(7, Math.floor((y - r.top) / (r.height / 8)));
            return idx(st.flipped ? 7 - col : col, st.flipped ? row : 7 - row);
        }
        function centreOf(sq) {
            const r = rect();
            const f = fileOf(sq), rk = rankOf(sq), col = st.flipped ? 7 - f : f, row = st.flipped ? rk : 7 - rk;
            return {x: r.left + (col + 0.5) * r.width / 8, y: r.top + (row + 0.5) * r.height / 8};
        }
        const blockedAt = (x, y) => {
            if (!st || st.released) return false;
            const sq = squareAt(x, y);
            return sq >= 0 && !st.allow.has(sq);
        };
        const pointOf = (e) => {
            const t = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]) || e;
            return {x: t.clientX, y: t.clientY};
        };

        function build() {
            host.textContent = '';
            if (!st) return;
            const col = st.mode === 2 ? 'rgba(0,0,0,0.97)' : 'rgba(0,0,0,0.58)';
            for (let sq = 0; sq < 64; sq++) {
                if (st.allow.has(sq)) continue;
                const f = fileOf(sq), rk = rankOf(sq), c = st.flipped ? 7 - f : f, row = st.flipped ? rk : 7 - rk;
                const d = document.createElement('div');
                d.setAttribute('data-chh-block', '1');
                d.style.cssText = 'position:absolute;pointer-events:auto;touch-action:none;cursor:not-allowed;left:' + c * 12.5 + '%;top:' + row * 12.5 + '%;width:12.5%;height:12.5%;background:' + col + ';';
                host.appendChild(d);
            }
        }
        function place() {
            const r = rect();
            if (!r) {
                host.style.width = host.style.height = '0';
                return;
            }
            const key = [r.left, r.top, r.width, r.height].join(',');
            if (key === lastRect) return;
            lastRect = key;
            host.style.left = r.left + 'px';
            host.style.top = r.top + 'px';
            host.style.width = r.width + 'px';
            host.style.height = r.height + 'px';
        }
        function loop() {
            place();
            raf = st ? requestAnimationFrame(loop) : 0;
        }

        // ---- the events: decided by where the pointer is, not by what the page's hit test says
        const stop = (e) => {
            if (e.cancelable) e.preventDefault();                       // (a touch that is already scrolling cannot be cancelled: the page is still not told about it)
            e.stopImmediatePropagation();
        };
        /** A copy of event `e` (of kind `type`) at another point. Returns null when the browser cannot build it. */
        function synth(e, type, c) {
            const base = {bubbles: true, cancelable: true, composed: true, view: window, clientX: c.x, clientY: c.y, screenX: c.x, screenY: c.y, button: e.button || 0};
            try {
                if (/^pointer/.test(type)) return new PointerEvent(type, Object.assign(base, {pointerId: e.pointerId || 1, pointerType: e.pointerType || 'mouse', isPrimary: e.isPrimary !== false, buttons: type === 'pointermove' ? 1 : 0}));
                if (/^mouse/.test(type)) return new MouseEvent(type, Object.assign(base, {buttons: type === 'mousemove' ? 1 : 0}));
                if (type === 'touchend' || type === 'touchmove' || type === 'touchcancel') {
                    const t0 = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]);
                    const tgt = (down && down.target) || (t0 && t0.target) || e.target;
                    const t = new Touch({identifier: t0 ? t0.identifier : 0, target: tgt, clientX: c.x, clientY: c.y, screenX: c.x, screenY: c.y, pageX: c.x + window.scrollX, pageY: c.y + window.scrollY});
                    return new TouchEvent(type, {bubbles: true, cancelable: true, composed: true, view: window, changedTouches: [t], touches: type === 'touchmove' ? [t] : [], targetTouches: type === 'touchmove' ? [t] : []});
                }
            } catch (err) { /* this kind of event cannot be built here */ }
            return null;
        }
        const innermost = (e) => {
            try {
                const path = e.composedPath && e.composedPath();
                if (path && path.length && path[0] && path[0].dispatchEvent) return path[0];
            } catch (err) { /* use the plain target */ }
            return e.target;
        };
        const DOWN_TYPES = {pointerdown: 1, mousedown: 1, touchstart: 1};
        const UP_TYPES = {pointerup: 1, mouseup: 1, touchend: 1, pointercancel: 1, touchcancel: 1};
        function onDown(e) {
            if (e.__chh || !DOWN_TYPES[e.type]) return;
            press.down = true;
            press.since = Date.now();
            if (!st || st.released) return;
            const p = pointOf(e), sq = squareAt(p.x, p.y);
            if (sq < 0) return;
            if (st.allow.has(sq)) {
                down = {sq, x: p.x, y: p.y, t: Date.now(), sent: {}, target: innermost(e)};
                return;
            }
            down = null;
            stop(e);                            // a touch on a blocked square: nothing happens, however often it is tried
        }
        function onUp(e) {
            if (e.__chh || !UP_TYPES[e.type]) return;
            press.down = false;
            press.upAt = Date.now();
            if (!st || st.released) return;
            const p = pointOf(e);
            const d = down;
            if (blockedAt(p.x, p.y)) {
                stop(e);
                // A piece was picked up on a box square and dropped on a blocked one. The page never hears about the drop: instead it gets the same
                // gesture again, but ending on the box square it started from (first a move there, then the release), sent to the element the gesture
                // began on, so that the piece goes back. A gesture ends with several events (pointerup, mouseup, touchend): each kind is replayed once.
                if (d && !d.sent[e.type] && Date.now() - d.t < 120000) {
                    d.sent[e.type] = true;
                    const c = centreOf(d.sq);
                    const kinds = /^pointer/.test(e.type) ? ['pointermove', e.type] : /^touch/.test(e.type) ? ['touchmove', e.type] : ['mousemove', e.type];
                    const target = (d.target && d.target.isConnected ? d.target : null) || document.elementFromPoint(c.x, c.y) || document.body;
                    for (const kind of kinds) {
                        const n = synth(e, kind, c);
                        if (!n) continue;
                        n.__chh = true;
                        try { target.dispatchEvent(n); } catch (err) { /* the page keeps the piece in its hand: tapping the box square puts it down */ }
                    }
                }
            }
            if (d) {
                clearTimeout(downTimer);
                downTimer = setTimeout(() => { if (down === d) down = null; }, 500);        // the other release events of the same gesture still follow
            }
        }
        function onClick(e) {
            if (!st || st.released || e.__chh) return;
            const p = pointOf(e);
            if (blockedAt(p.x, p.y)) stop(e);
        }
        const opts = {capture: true, passive: false};
        for (const t of Object.keys(DOWN_TYPES)) window.addEventListener(t, onDown, opts);
        for (const t of Object.keys(UP_TYPES)) window.addEventListener(t, onUp, opts);
        window.addEventListener('blur', () => { press.down = false; press.upAt = Date.now(); });
        for (const t of ['click', 'dblclick', 'auxclick', 'contextmenu']) window.addEventListener(t, onClick, opts);

        function free() {
            if (!st) return;
            st.released = true;
            host.textContent = '';
            onFree();
        }
        const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
        return {
            host,
            /**
             * @param allow squares that stay free (the squares of every move that is shown; a promotion frees the whole file of the target)
             * @param sig   the position the blocker belongs to. Showing it again for the same position keeps the gesture that is going on.
             */
            show(el, flipped, allow, mode, sig) {
                const set = new Set(allow);
                if (st && !st.released && st.el === el && st.flipped === flipped && st.mode === mode && st.sig === sig && sameSet(st.allow, set)) return;
                const same = !!st && !st.released && st.sig === sig && st.el === el;       // the same position: only the free squares change
                st = {el, flipped, allow: set, mode, released: false, sig};
                if (!same) down = null;
                lastRect = '';
                build();
                if (!host.isConnected) document.documentElement.appendChild(host);
                place();
                if (!raf) raf = requestAnimationFrame(loop);
            },
            clear() {
                st = null;
                clearTimeout(downTimer);
                down = null;
                host.textContent = '';
                host.style.width = host.style.height = '0';
            },
            active: () => !!st && !st.released,
            released: () => !!st && st.released,
            sig: () => (st ? st.sig : null),
            /** A finger or the mouse button is down on the page, or was a moment ago. */
            held() {
                const now = Date.now();
                if (press.down) return now - press.since < 20000;
                return now - press.upAt < 450;
            },
            free,
            set onFree(f) { onFree = f; },
            blockedAt, squareAt
        };
    })();

    // ====================================================================== the site's own arrows (the green hint arrow of chess.com, the shapes of Lichess)
    const siteArrows = (() => {
        const css = 'wc-chess-board .arrows,wc-chess-board svg.arrows,wc-chess-board [class*="arrow" i],chess-board .arrows,.board .arrows,svg.arrows{display:none !important}';
        let node = null;
        return {
            set(on) {
                if (on && !node) {
                    node = document.createElement('style');
                    node.setAttribute('data-chh', 'hide-arrows');
                    node.textContent = css;
                    (document.head || document.documentElement).appendChild(node);
                } else if (!on && node) {
                    node.remove();
                    node = null;
                }
            },
            on: () => !!node
        };
    })();

    // ====================================================================== the helper window (the same look and buttons as the app's floating window)
    const FEATURES = [
        ['power', 'Helper ON / OFF'], ['engine', 'Engine: Stockfish 19 / Patricia 5.1'], ['mate', 'Fast Checkmate 100%'], ['draws', 'Avoid draws'],
        ['human', 'Human-Like'], ['hidedebug', 'Hide debug'], ['rating', 'Rating (read from the page)'], ['think', 'Think time'],
        ['side', 'My piece'], ['both', 'Both sides'], ['auto', 'Auto move'], ['three', 'Best / Mid / Worst boxes'], ['block', 'Block other squares'],
        ['line', 'Show variations (analysis lines)'], ['gambit', 'Traps and gambits'], ['troll', 'Troll Gambit: up to move'], ['predict', 'Predict the opponent'], ['icons', 'Move icons'], ['arrows', 'Hide the site arrows'],
        ['anengine', 'Analysis engine'], ['antime', 'Analysis max time'], ['anlines', 'Analysis variations'], ['review', 'Analysis game'], ['howto', 'How to use']
    ];
    const HOW_TO = 'The window opens by itself when a chess board is on the page. Scroll this window if it is long.\n\n' +
        '• It reads the board, whose turn it is, the ratings and the clocks from the page. On YOUR turn the boxes and the arrow show the move; after you play it waits for your opponent.\n' +
        '• Blue = the best move, yellow = a middle move, red = the worst move. Each box has its win chance (or M3 = mate in 3) and "acc" = the accuracy of that move.\n' +
        '• Engine: Stockfish 19 (normal) or Patricia 5.1 (Aggressive: attacks and checks, but only when Stockfish rates the move safe). The line "Engine: ... depth ... nodes" shows the real search.\n' +
        '• Human-Like OFF: the real engine move, full strength. ON: a Stockfish-guided human: it plays like a person of YOUR rating (read from the page, or set it with the Rating button) and keeps the accuracy of the whole game between 70 and 85 %, without throwing the game away. If your opponent is rated higher than you, it plays 50 points below him instead (you 2000, he 2500: it plays like 2450). The line "Rating: ..." shows what it uses.\n' +
        '• Traps and gambits: Traps = sound moves from a book that set traps. Troll Gambit = sharp gambits and trap lines from the book. Type a number in the "troll" box next to Fast Checkmate to use the Troll book only up to that move number (empty or 0 = the whole book). Every book move is checked by the live engine first; no gambit is "unstoppable".\n' +
        '• Predict the opponent: while the opponent thinks, the engine guesses his move and prepares your answer, so it is shown at once when he plays it.\n' +
        '• Analysis game: rates every move of the game with Stockfish 19 (about 1 s per move). The card shows the accuracy of both sides and the number of each kind of move (also the new Tricky = a Good move or an Inaccuracy that puts the opponent in a hard spot). Next / Previous step through the key moments: the small board shows the position before the move, red arrow = the move played, blue arrow = the better move. Summary, Copy report, Close review.\n' +
        '• Move icons: after every move the icon (Brilliant, Great, Tricky, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, Blunder) sits next to the piece. A first, lighter icon appears within about half a second; it is replaced by the final rating when the next search is deep enough. The limits follow the chess.com help page; the exact chess.com formula is not published, so an icon can differ from chess.com sometimes.\n' +
        '• Analysis: "Show variations" lists the best lines of the engine. Analysis engine, Max time and Variations work like the settings of the chess.com analysis board (Stockfish 19 Lite or Stockfish 19 95 MB, 3 to 30 s or Unlimited, 1 to 5 lines). The 95 MB engine is downloaded once, after it asks you. Chess.com may use more threads than a userscript can, so its numbers can differ.\n' +
        '• Block other squares (On or Black): while moves are shown, every square except the box squares is covered and cannot be touched, so you cannot misclick. A piece dropped on a covered square goes back to where it came from, and the cover stays however often you try. It is gone only when you play one of the shown moves. Turn the button OFF, or press Alt+H, to free the board. (Lichess ignores moves that a script sends, so there the piece may not go back by itself.)\n' +
        '• Auto move: plays the suggested move on the board by itself. ONLY for offline boards, puzzles, analysis boards and games against the computer, never against a person. OFF at every start; it asks before it turns on.\n' +
        '• Think time: Instant, Fast, Normal, Deep. With little time on your clock it thinks faster by itself.\n' +
        '• Hide the site arrows: hides the green hint arrow of chess.com.\n' +
        '• Variants (Crazyhouse, Chess960, Horde, King of the Hill, Three-check, Antichess, Atomic, Racing Kings): the engines only know normal chess, so the helper says so instead of suggesting a move that could be illegal. If the page is really normal chess, tap "work anyway".\n' +
        '• ⚙ hides or shows the buttons, long-press ⚙ to choose which buttons are shown.\n' +
        'Fair play: use it for analysis, puzzles, practice and games against the computer.';

    const AUTO_NOTICE = 'Auto move plays the suggested move on the board by itself (it clicks the piece and the square).\n\n' +
        'It works ONLY on offline boards, puzzles, analysis boards and games against the computer. Help from an engine, or auto-play, in a game against a person breaks the rules of chess sites and can get the account closed.';

    const panel = (() => {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;z-index:2147483600;left:0;top:0;';
        const root = host.attachShadow({mode: 'open'});
        root.innerHTML = '<style>' +
            ':host{all:initial}.card{font:13px/1.35 system-ui,sans-serif;color:#e8ecf4;background:#1F2430;border-radius:14px;width:min(300px,92vw);box-shadow:0 6px 26px rgba(0,0,0,.55);overflow:hidden}' +
            '.bar{display:flex;align-items:center;gap:4px;padding:6px 8px;background:#11151C;cursor:grab;touch-action:none;user-select:none}' +
            '.bar b{flex:1;font-size:15px;color:#00E000;white-space:nowrap}.bar button{all:unset;cursor:pointer;padding:2px 9px;font-size:17px;color:#cfd6e6}' +
            '.body{padding:8px 9px 10px;display:flex;flex-direction:column;gap:6px;max-height:min(76vh,640px);overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}' +
            '.status{white-space:pre-wrap;min-height:34px;font-size:13px}.move{font-weight:700;color:#7cc4ff;font-size:14px}' +
            '.dbg{white-space:pre-wrap;font-size:11px;color:#9aa4bd}.warn{color:#ffb74d}' +
            '.row{display:flex;gap:6px}.row>*{flex:1;min-width:0}' +
            'button.b,input{all:unset;box-sizing:border-box;background:#323A4D;color:#fff;border-radius:8px;padding:7px 8px;text-align:center;cursor:pointer;min-width:0;font-size:12.5px}' +
            'button.b.on{background:#1B4A24}input{cursor:text;background:#161a24;border:1px solid #3d4660;text-align:left}' +
            '.how{white-space:pre-wrap;font-size:12px;color:#cdd5e6;background:#161a24;border-radius:8px;padding:8px;max-height:260px;overflow-y:auto;overscroll-behavior:contain}.rate{font-size:12px;color:#9fd2ff;background:#161a24;border-radius:8px;padding:6px 8px}' +
            '.rev{background:#262A36;border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:7px}.rev h3{all:unset;display:flex;align-items:center;gap:7px;font-size:14px;font-weight:700;color:#00E000}' +
            '.rev .grid{display:grid;grid-template-columns:1fr 66px 66px;align-items:center;row-gap:5px;font-size:13px}.rev .grid .h{font-weight:700;text-align:center;color:#fff}.rev .grid .lab{color:#9AA3B5}' +
            '.rev .grid .c{display:flex;align-items:center;justify-content:center;gap:6px;font-weight:800;font-size:14px}.rev .king{width:34px;height:34px;border-radius:50%;margin:auto;display:flex;align-items:center;justify-content:center;font-size:23px;border:2px solid #555B6B}' +
            '.rev .tile{background:#3C4150;border-radius:8px;padding:5px 0;text-align:center;font-size:17px;font-weight:800;color:#fff}.rev .rule{grid-column:1/4;height:1px;background:#3C4150;margin:2px 0}' +
            '.rev .txt{white-space:pre-wrap;font-size:12.5px;background:#2A3042;border-radius:8px;padding:6px}.rev .ctl{display:flex;gap:6px}.rev .ctl>*{flex:1}' +
            '.pbar{height:8px;border-radius:5px;background:#3C4150;overflow:hidden}.pbar i{display:block;height:100%;background:#00E000}.rev .sm{font-size:11px;color:#9aa4bd}' +
            '.pick{display:flex;flex-direction:column;gap:4px}.ask{background:#3b2f12;border:1px solid #c58b1c;border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px}.ask .t{white-space:pre-wrap;font-size:12px;color:#ffe3a3}</style>' +
            '<div class="card"><div class="bar" id="drag"><b id="title">♞  Chess Helper</b><button id="gear" title="Tap: hide / show the buttons. Long-press: choose the buttons">⚙</button><button id="min" title="Collapse">–</button><button id="close" title="Close">✕</button></div>' +
            '<div class="body" id="body"><div id="ask"></div><div class="status" id="status">Looking for a chess board…</div><div class="rate" id="rate" style="display:none"></div><div class="dbg" id="dbg"></div><div id="feat"></div><div id="rev"></div></div></div>';
        const $ = (id) => root.getElementById(id);
        const el = (tag, cls, text) => {
            const e = document.createElement(tag);
            if (cls) e.className = cls;
            if (text !== undefined) e.textContent = text;
            return e;
        };
        const api = {host, onChange() {}, onClose() {}, debugLines: [], engineInfo: () => ''};
        const shown = (k) => settings.shown[k] !== false;
        let howOpen = false, choosing = false;
        const reviewState = {busy: false, done: 0, total: 0, result: null, mine: 'w', score: '', idx: -1, list: []};
        let asking = null;                                  // {text, yesLabel, onYes}: a question shown inside the window (a page dialog may be blocked)

        const btn = (label, on, fn) => {
            const b = el('button', 'b' + (on ? ' on' : ''), label);
            b.addEventListener('click', fn);
            return b;
        };
        const row = (...items) => {
            const r = el('div', 'row');
            for (const i of items) if (i) r.appendChild(i);
            return r.childNodes.length ? r : null;
        };
        const changed = () => {
            api.refresh();
            api.onChange();
        };

        function buildFeatures() {
            const f = $('feat');
            f.textContent = '';
            f.style.cssText = 'display:flex;flex-direction:column;gap:6px';
            if (choosing) {
                const p = el('div', 'pick');
                p.appendChild(el('div', 'dbg', 'Choose the buttons that are shown:'));
                for (const [k, name] of FEATURES) {
                    p.appendChild(btn(name + ': ' + (shown(k) ? 'SHOWN' : 'HIDDEN'), shown(k), () => {
                        const m = Object.assign({}, settings.shown);
                        m[k] = !shown(k);
                        save('shown', m);
                        buildFeatures();
                    }));
                }
                p.appendChild(btn('Done', false, () => {
                    choosing = false;
                    api.refresh();
                }));
                f.appendChild(p);
                return;
            }
            if (!settings.features) return;
            if (shown('power')) f.appendChild(btn('Helper: ' + (settings.enabled ? 'ON' : 'OFF'), settings.enabled, () => { save('enabled', !settings.enabled); changed(); }));
            if (shown('engine')) {
                f.appendChild(btn(settings.aggressive ? 'Engine: AGGRESSIVE - Patricia 5.1 (tap for NORMAL: Stockfish 19)' : 'Engine: NORMAL - Stockfish 19 (tap for AGGRESSIVE: Patricia 5.1)',
                    settings.aggressive, () => { save('aggressive', !settings.aggressive); changed(); }));
            }
            let trollBox = null;
            if (shown('troll')) {
                trollBox = el('input');
                trollBox.type = 'text';
                trollBox.setAttribute('inputmode', 'numeric');
                trollBox.placeholder = 'troll: move #';
                trollBox.title = 'Troll Gambit: the book gambits and trap lines are used up to this move number. Empty = the whole book.';
                trollBox.value = settings.troll ? String(settings.troll) : '';
                for (const ev of ['keydown', 'keyup', 'keypress']) trollBox.addEventListener(ev, (e) => e.stopPropagation());       // the page must not take the keys
                trollBox.addEventListener('change', () => {
                    const n = Math.max(0, Math.min(60, parseInt(trollBox.value.replace(/[^0-9]/g, ''), 10) || 0));
                    save('troll', n);
                    if (n > 0 && settings.gambit < 2) save('gambit', 2);                       // a number here means: I want the Troll Gambit
                    changed();
                });
            }
            const r1 = row(shown('mate') && btn('Fast Checkmate 100%', settings.fastMate, () => { save('fastMate', !settings.fastMate); changed(); }), trollBox);
            if (r1) f.appendChild(r1);
            if (shown('draws')) f.appendChild(btn('Avoid draws', settings.avoidDraws, () => { save('avoidDraws', !settings.avoidDraws); changed(); }));
            const r2 = row(shown('human') && btn('Human-Like', settings.human, () => { save('human', !settings.human); changed(); }),
                shown('hidedebug') && btn('Hide debug', settings.hideDebug, () => { save('hideDebug', !settings.hideDebug); changed(); }));
            if (r2) f.appendChild(r2);
            const sideName = {auto: 'Auto', w: 'White', b: 'Black'};
            const r3 = row(shown('think') && btn('Think time: ' + THINK_NAMES[settings.thinkLevel], false, () => { save('thinkLevel', (settings.thinkLevel + 1) % THINK_NAMES.length); changed(); }),
                shown('side') && btn('My piece: ' + sideName[settings.side], false, () => { save('side', settings.side === 'auto' ? 'w' : settings.side === 'w' ? 'b' : 'auto'); changed(); }));
            if (r3) f.appendChild(r3);
            if (shown('rating')) {
                const idx = RATING_CYCLE.indexOf(settings.rating);
                f.appendChild(btn('Rating: ' + (settings.rating === 'auto' ? 'AUTO (read from the page)' : settings.rating + ' (set by hand)') + ' · tap to change', settings.rating !== 'auto',
                    () => { save('rating', RATING_CYCLE[(idx + 1) % RATING_CYCLE.length]); changed(); }));
            }
            if (shown('both')) f.appendChild(btn('Both sides: ' + (settings.both ? 'ON (show every turn)' : 'OFF (my turn only)'), settings.both, () => { save('both', !settings.both); changed(); }));
            if (shown('auto')) {
                f.appendChild(btn('Auto move: ' + (settings.automove ? 'ON (plays my moves)' : 'OFF'), settings.automove, () => {
                    if (settings.automove) {
                        save('automove', false);
                        changed();
                        return;
                    }
                    const pol = api.autoPolicy ? api.autoPolicy() : {ok: false, why: 'Not available.'};
                    if (!pol.ok && !pol.ask) {                                           // a game against a person: never
                        api.setStatus('Auto move stays OFF.\n' + pol.why + '\nIt works only on offline boards, puzzles, analysis boards and games against the computer.', null, true);
                        return;
                    }
                    if (!pol.ok) {                                                       // not recognised: the person says what it is
                        api.ask(pol.why + '\n\nIs your opponent on this page the computer (a bot or an engine), or is this an offline board or a puzzle?\n\nAuto move must never be used against a person: it breaks the rules of chess sites and can get an account closed.',
                            'Yes, it is the computer / offline', () => {
                                if (api.attest) api.attest(true);
                                save('automove', true);
                                changed();
                            });
                        return;
                    }
                    api.ask(AUTO_NOTICE, 'Turn Auto move ON', () => {
                        save('automove', true);
                        changed();
                    });
                }));
            }
            if (shown('three')) f.appendChild(btn('Best / Mid / Worst boxes: ' + (settings.three ? 'ON' : 'OFF'), settings.three, () => { save('three', !settings.three); changed(); }));
            if (shown('block')) f.appendChild(btn('Block other squares: ' + BLOCK_NAMES[settings.block], settings.block > 0, () => { save('block', (settings.block + 1) % BLOCK_NAMES.length); changed(); }));
            if (shown('line')) f.appendChild(btn('Show variations: ' + (settings.lineShown ? 'ON' : 'OFF'), settings.lineShown, () => { save('lineShown', !settings.lineShown); changed(); }));
            if (shown('gambit')) f.appendChild(btn('Traps and gambits: ' + GAMBIT_NAMES[settings.gambit] + (settings.gambit === 2 && settings.troll ? ' (up to move ' + settings.troll + ')' : '') + ' (tap to change)', settings.gambit > 0, () => { save('gambit', (settings.gambit + 1) % GAMBIT_NAMES.length); changed(); }));
            const r4 = row(shown('predict') && btn('Predict opponent: ' + (settings.predict ? 'ON' : 'OFF'), settings.predict, () => { save('predict', !settings.predict); changed(); }),
                shown('icons') && btn('Move icons: ' + (settings.icons ? 'ON' : 'OFF'), settings.icons, () => { save('icons', !settings.icons); changed(); }));
            if (r4) f.appendChild(r4);
            if (shown('arrows')) f.appendChild(btn('Hide the site arrows: ' + (settings.hideArrows ? 'ON' : 'OFF'), settings.hideArrows, () => { save('hideArrows', !settings.hideArrows); changed(); }));
            if (shown('anengine') || shown('antime') || shown('anlines')) {
                f.appendChild(el('div', 'dbg', 'Analysis (set like chess.com: Settings > Engine > Analysis)'));
                if (shown('anengine')) {
                    const cur = AN_ENGINES.findIndex((x) => x[0] === settings.anEngine);
                    f.appendChild(btn('Analysis engine: ' + AN_ENGINES[cur][1], settings.anEngine !== 'off', () => {
                        const next = AN_ENGINES[(cur + 1) % AN_ENGINES.length][0];
                        if (next === 'full') {
                            api.ask('Stockfish 19 (95 MB) is the big build, the same size chess.com offers for analysis.\n\nIt downloads about 95 MB once (kept in this browser), needs a lot of memory and can make a phone slow or close the page. It runs on one thread, so it is slower than chess.com\'s multi-threaded one. If it cannot be loaded the helper goes back to Lite by itself.', 'Download and use it', () => { save('anEngine', 'full'); changed(); });
                            return;
                        }
                        save('anEngine', next);
                        changed();
                    }));
                }
                const r5 = row(shown('antime') && btn('Max time: ' + anTimeName(settings.anTime), false, () => { save('anTime', AN_TIMES[(AN_TIMES.indexOf(settings.anTime) + 1) % AN_TIMES.length]); changed(); }),
                    shown('anlines') && btn('Variations: ' + settings.anLines, false, () => { save('anLines', settings.anLines % 5 + 1); changed(); }));
                if (r5) f.appendChild(r5);
            }
            if (shown('review')) f.appendChild(btn(reviewState.busy ? 'Analysis game: reviewing… ' + reviewState.done + '/' + reviewState.total : 'Analysis game', reviewState.busy, () => { if (!reviewState.busy) api.onReview(); }));
            if (shown('howto')) {
                f.appendChild(btn('How to use', howOpen, () => { howOpen = !howOpen; buildFeatures(); }));
                if (howOpen) f.appendChild(el('div', 'how', HOW_TO));
            }
        }

        api.ask = (text, yesLabel, onYes) => {
            asking = {text, yesLabel, onYes};
            api.renderAsk();
        };
        api.renderAsk = () => {
            const box = $('ask');
            box.textContent = '';
            if (!asking) return;
            const d = el('div', 'ask');
            d.appendChild(el('div', 't', asking.text));
            const a = asking;
            d.appendChild(row(btn(a.yesLabel, true, () => { asking = null; api.renderAsk(); a.onYes(); }), btn('No', false, () => { asking = null; api.renderAsk(); })));
            box.appendChild(d);
            if (settings.collapsed) { save('collapsed', false); api.refresh(); }
        };
        // ---------------------------------------------------------------- Analysis game: the review card (the same plan as the review of the app)
        const GLYPH = {k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟'};
        api.onReview = () => {};
        api.reviewProgress = (done, total) => {
            reviewState.busy = true;
            reviewState.done = done;
            reviewState.total = total;
            if (settings.collapsed) save('collapsed', false);
            api.refresh();
        };
        api.hideReview = () => {
            reviewState.busy = false;
            reviewState.result = null;
            reviewState.list = [];
            reviewState.idx = -1;
            api.refresh();
        };
        api.showReview = (result, mine, scoreText) => {
            reviewState.busy = false;
            reviewState.result = result;
            reviewState.mine = mine;
            reviewState.score = scoreText || '';
            reviewState.list = keyMoments(result);
            reviewState.idx = -1;
            if (settings.collapsed) save('collapsed', false);
            api.refresh();
            try { $('rev').scrollIntoView({block: 'nearest'}); } catch (e) { /* not important */ }
        };
        const whiteWin = (res, i) => {
            const ev = res.evs[i], t = res.positions[i].turn;
            if (!ev) return 50;
            if (ev.over) return ev.over === 'mate' ? (t === 'b' ? 100 : 0) : 50;
            return t === 'w' ? ev.win : 100 - ev.win;
        };
        /** The position BEFORE the move (as in the app), the move played in red and, for a bad move, the better move in blue. */
        function boardSvg(ply, flipped, showBetter) {
            const svg = svgEl('svg', {viewBox: '0 0 8 8'});
            svg.style.cssText = 'width:100%;max-width:280px;align-self:center;border-radius:4px;display:block';
            const cellOf = (i) => [flipped ? 7 - fileOf(i) : fileOf(i), flipped ? rankOf(i) : 7 - rankOf(i)];
            for (let i = 0; i < 64; i++) {
                const [x, y] = cellOf(i);
                svgEl('rect', {x, y, width: 1, height: 1, fill: (fileOf(i) + rankOf(i)) % 2 ? '#eeeed2' : '#769656'}, svg);
            }
            for (let i = 0; i < 64; i++) {
                const pc = ply.board[i];
                if (pc === '.') continue;
                const [x, y] = cellOf(i), white = pc === pc.toUpperCase();
                const t = svgEl('text', {x: x + 0.5, y: y + 0.77, 'text-anchor': 'middle', 'font-size': 0.82, fill: white ? '#fff' : '#1b1b1b', stroke: white ? '#1b1b1b' : '#fff', 'stroke-width': white ? 0.035 : 0.012, 'paint-order': 'stroke', 'font-family': '"Segoe UI Symbol","Noto Sans Symbols 2","DejaVu Sans",sans-serif'}, svg);
                t.textContent = GLYPH[pc.toLowerCase()];
            }
            const arrow = (m, col, w) => {
                const [fx, fy] = cellOf(m.from), [tx, ty] = cellOf(m.to);
                const x1 = fx + 0.5, y1 = fy + 0.5, x2 = tx + 0.5, y2 = ty + 0.5, len = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / len, uy = (y2 - y1) / len;
                const ex = x2 - ux * 0.34, ey = y2 - uy * 0.34;
                svgEl('line', {x1: x1 + ux * 0.2, y1: y1 + uy * 0.2, x2: ex, y2: ey, stroke: col, 'stroke-width': w, 'stroke-linecap': 'round', opacity: 0.88, 'data-arrow': col}, svg);
                svgEl('polygon', {points: [x2, y2, ex - uy * 0.26, ey + ux * 0.26, ex + uy * 0.26, ey - ux * 0.26].join(','), fill: col, opacity: 0.92}, svg);
            };
            const mv = parseUci(ply.move), bm = showBetter && ply.best && ply.best !== ply.move ? parseUci(ply.best) : null;
            if (bm) arrow(bm, '#2f6fd0', 0.13);
            arrow(mv, '#e0393e', 0.13);
            const [bx, by] = cellOf(mv.to);
            drawBadge(svg, ply.cls, bx + 0.83, by + 0.17, 0.2);
            return svg;
        }
        const momentText = (p) => {
            const num = Math.ceil(p.n / 2) + (p.mover === 'w' ? '.' : '...') + ' ' + shortMove(p.board, p.move) + REVIEW_MARKS[p.cls];
            let t = num + '   (' + (p.mover === 'w' ? 'White' : 'Black') + ')\n';
            const bad = !!REVIEW_BAD[p.cls];
            if (bad) {
                t += REVIEW_LABELS[p.cls] + ': this move gave away ' + p.loss.toFixed(0) + ' % win chance.\nRED arrow = the move played.';
                if (p.best && p.best !== p.move) t += '\nBLUE arrow = the better move: ' + shortMove(p.board, p.best);
            } else if (p.cls === 'brilliant') {
                t += 'Brilliant move! A real sacrifice that the analysis rates as the best or nearly the best move.\nRED arrow = the move played.';
            } else if (p.cls === 'great') {
                t += 'Great move: the only move that keeps the position; every other move was clearly worse.\nRED arrow = the move played.';
            } else {
                t += 'Tricky move: not the best (it gave away ' + p.loss.toFixed(0) + ' %), but it puts the opponent in a hard spot: a ' + (p.threat !== null && p.threat >= 10 ? 'threat of about ' + p.threat.toFixed(0) + ' % win chance' : 'sacrifice') +
                    ' and he has only one good reply.\nRED arrow = the move played.';
            }
            return t;
        };
        api.renderReview = () => {
            const box = $('rev');
            box.textContent = '';
            if (reviewState.busy) {
                const c = el('div', 'rev');
                c.appendChild(el('div', '', 'Analysis game: Stockfish 19 is rating every move… ' + reviewState.done + ' / ' + reviewState.total));
                const bar = el('div', 'pbar'), i = el('i');
                i.style.width = Math.round(100 * reviewState.done / Math.max(1, reviewState.total)) + '%';
                bar.appendChild(i);
                c.appendChild(bar);
                const stop = btn('Cancel', false, () => api.onReviewCancel());
                c.appendChild(stop);
                box.appendChild(c);
                return;
            }
            const res = reviewState.result;
            if (!res) return;
            const card = el('div', 'rev');
            const h = el('h3');
            const star = svgEl('svg', {viewBox: '0 0 24 24', width: 22, height: 22});
            drawBadge(star, 'best', 12, 12, 11);
            h.appendChild(star);
            h.appendChild(document.createTextNode('Game review'));
            card.appendChild(h);
            const list = reviewState.list, idx = reviewState.idx;
            if (idx < 0) {
                // ---- the summary: the graph, the players, the accuracy and the grades
                const n = res.evs.length, W = 300, H = 56;
                const g = svgEl('svg', {viewBox: '0 0 ' + W + ' ' + H});
                g.style.cssText = 'width:100%;height:56px;display:block;border-radius:6px;background:#3a3a3a';
                const X = (i) => (n > 1 ? i * W / (n - 1) : 0), Y = (i) => H - whiteWin(res, i) / 100 * H;
                const pts = ['0,' + H];
                for (let i = 0; i < n; i++) pts.push(X(i).toFixed(1) + ',' + Y(i).toFixed(1));
                pts.push(W + ',' + H);
                svgEl('polygon', {points: pts.join(' '), fill: '#f0f0f0'}, g);
                svgEl('line', {x1: 0, y1: H / 2, x2: W, y2: H / 2, stroke: '#888', 'stroke-width': 0.6}, g);
                res.plies.forEach((p, i) => { if (REVIEW_KEY[p.cls]) svgEl('circle', {cx: X(i + 1), cy: Y(i + 1), r: 2.6, fill: REVIEW_COLORS[p.cls]}, g); });
                card.appendChild(g);
                const grid = el('div', 'grid');
                grid.appendChild(el('div', 'lab', 'Players'));
                grid.appendChild(el('div', 'h', 'White'));
                grid.appendChild(el('div', 'h', 'Black'));
                grid.appendChild(el('div', 'lab', reviewState.score || ''));
                for (const sd of ['w', 'b']) {
                    const k = el('div', 'king', GLYPH.k);
                    k.style.background = sd === 'w' ? '#F2F2F2' : '#1C1C1C';
                    k.style.color = sd === 'w' ? '#222' : '#fff';
                    grid.appendChild(k);
                }
                grid.appendChild(el('div', 'lab', 'Accuracy'));
                for (const sd of ['w', 'b']) grid.appendChild(el('div', 'tile', res.accuracy[sd] === null ? '-' : String(Math.round(res.accuracy[sd]))));
                grid.appendChild(el('div', 'rule'));
                for (const cls of REVIEW_CLASSES) {
                    const col = REVIEW_COLORS[cls];
                    grid.appendChild(el('div', 'lab', REVIEW_LABELS[cls]));
                    for (const sd of ['w', 'b']) {
                        const c = el('div', 'c');
                        const num = el('span', '', String(res.counts[sd][cls]));
                        num.style.color = res.counts[sd][cls] ? col : '#e8e8e8';
                        c.appendChild(num);
                        const ic = svgEl('svg', {viewBox: '0 0 24 24', width: 20, height: 20});
                        drawBadge(ic, cls, 12, 12, 10.5);
                        c.appendChild(ic);
                        grid.appendChild(c);
                    }
                }
                card.appendChild(grid);
                card.appendChild(el('div', 'sm', 'Game rating (an estimate): White ~' + (res.rating.w || '?') + ' · Black ~' + (res.rating.b || '?') + '. chess.com and Lichess use their own formulas, so their numbers can differ.'));
                card.appendChild(el('div', 'txt', list.length ? 'Tap Next to see the ' + list.length + ' key moment' + (list.length === 1 ? '' : 's') + '.' : 'No key moments: every move was close to the best.'));
            } else {
                const p = list[idx];
                card.appendChild(boardSvg(p, reviewState.mine === 'b', !!REVIEW_BAD[p.cls]));
                const t = el('div', 'txt', momentText(p));
                t.style.color = REVIEW_COLORS[p.cls];
                card.appendChild(t);
                card.appendChild(el('div', 'sm', 'Review: key moment ' + (idx + 1) + ' of ' + list.length + '. The board shows the position BEFORE the move.'));
            }
            const go = (d) => { if (list.length) { reviewState.idx = Math.max(-1, Math.min(list.length - 1, reviewState.idx + d)); api.renderReview(); } };
            const r1 = el('div', 'ctl');
            r1.appendChild(btn('◀ Previous', false, () => go(-1)));
            r1.appendChild(btn('Next ▶', false, () => go(1)));
            card.appendChild(r1);
            const r2 = el('div', 'ctl');
            r2.appendChild(btn('Summary', false, () => { reviewState.idx = -1; api.renderReview(); }));
            const copy = btn('Copy report', false, () => {
                const text = reviewReport(res, reviewState.score);
                const done = (ok) => { copy.textContent = ok ? 'Copied' : 'Copy failed'; setTimeout(() => { copy.textContent = 'Copy report'; }, 1500); };
                try { navigator.clipboard.writeText(text).then(() => done(true), () => done(false)); } catch (e) { done(false); }
            });
            r2.appendChild(copy);
            card.appendChild(r2);
            const r3 = el('div', 'ctl');
            const closeB = btn('Close review', false, () => api.hideReview());
            closeB.style.background = '#8A2B2B';
            r3.appendChild(closeB);
            card.appendChild(r3);
            box.appendChild(card);
        };
        api.onReviewCancel = () => {};
        api.setRatingLine = (rating, used, mine) => {
            const r = $('rate');
            if (!shown('rating')) { r.style.display = 'none'; return; }
            r.style.display = 'block';
            const have = rating && (rating.me || rating.opp);
            r.textContent = 'Rating: you ' + (rating && rating.me ? rating.me : '?') + ' · opponent ' + (rating && rating.opp ? rating.opp : '?') + (have ? ' (read from the page)' : ' (not shown on this page)') +
                '\nHuman-Like plays like: ' + (used || 'a default rating (1500)') + (used && mine && used > mine ? ' (opponent is stronger: 50 below him)' : '');
        };
        api.setStatus = (text, move, warn) => {
            const s = $('status');
            s.textContent = '';
            if (move) s.appendChild(el('div', 'move', move));
            s.appendChild(el('div', warn ? 'warn' : '', text || ''));
        };
        api.refresh = () => {
            $('body').style.display = settings.collapsed ? 'none' : 'flex';
            buildFeatures();
            const d = $('dbg');
            d.style.display = settings.hideDebug ? 'none' : 'block';
            d.textContent = api.debugLines.join('\n');
            api.renderReview();
        };
        api.setDebug = (lines) => {
            api.debugLines = lines;
            const d = $('dbg');
            if (!settings.hideDebug) d.textContent = lines.join('\n');
        };

        function clampPos() {
            const w = window.innerWidth, h = window.innerHeight;
            const x = settings.x === null ? Math.max(0, w - 316) : settings.x;
            host.style.left = Math.max(0, Math.min(w - 60, x)) + 'px';
            host.style.top = Math.max(0, Math.min(h - 40, settings.y)) + 'px';
        }
        let drag = null;
        const bar = $('drag');
        bar.addEventListener('pointerdown', (e) => {
            if (e.target.tagName === 'BUTTON') return;
            drag = {dx: e.clientX - host.offsetLeft, dy: e.clientY - host.offsetTop};
            bar.setPointerCapture(e.pointerId);
        });
        bar.addEventListener('pointermove', (e) => {
            if (!drag) return;
            host.style.left = e.clientX - drag.dx + 'px';
            host.style.top = e.clientY - drag.dy + 'px';
        });
        bar.addEventListener('pointerup', () => {
            if (!drag) return;
            drag = null;
            save('x', host.offsetLeft);
            save('y', host.offsetTop);
            clampPos();
        });
        $('min').addEventListener('click', () => { save('collapsed', !settings.collapsed); api.refresh(); });
        let pressTimer = 0, longPressed = false;
        const gear = $('gear');
        gear.addEventListener('pointerdown', () => {
            longPressed = false;
            pressTimer = setTimeout(() => { longPressed = true; choosing = true; if (settings.collapsed) save('collapsed', false); api.refresh(); }, 600);
        });
        const cancelPress = () => clearTimeout(pressTimer);
        gear.addEventListener('pointerup', cancelPress);
        gear.addEventListener('pointerleave', cancelPress);
        gear.addEventListener('click', () => {
            if (longPressed) return;
            choosing = false;
            save('features', !settings.features);
            api.refresh();
        });
        $('close').addEventListener('click', () => {
            let ok = true;
            try { ok = window.confirm('Close Chess Helper on this page? (It comes back when you reload the page.)'); } catch (e) { /* no dialogs here */ }
            if (!ok) return;
            host.remove();
            api.onClose();
        });
        window.addEventListener('resize', clampPos);
        api.mount = () => {
            if (!host.isConnected) document.documentElement.appendChild(host);
            clampPos();
            api.refresh();
        };
        return api;
    })();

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
