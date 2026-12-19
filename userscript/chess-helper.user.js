// ==UserScript==
// @name         Chess Helper - best move on any chess website (no AI)
// @namespace    https://github.com/hhhhhahajnzannzj/chess-helper
// @version      2.7.0
// @description  Reads the board of the page (any chess website), finds the move with Stockfish 19 or Patricia 5.1 (Aggressive) in your browser and draws the boxes and the arrow on the board. Fast move icons (11 classes incl. Tricky), chess.com-style Game Review that restarts when the engine changes (Stockfish 19 Lite/full, total max time or Unlimited deep analysis, variations), Troll Gambit toggle with a live T:N box and 10,000 custom numbered Troll moves (T:1–T:10000), Traps and gambits, Human-Like (elo adapts to a higher-rated opponent), opponent prediction, block other squares, Auto move with site detection (chess.com / lichess.org / other) and an exact delay on any page, Turn sound, opening name, PC / Mobile layout. 2.7 adds 7-piece Lichess tablebase, Danger check, Safe-Move mode, opening + top replies, opponent profile, smart clock, live eval bar with mate counter, premove hint, self-test, isolated per-site adapter modules and Game Review coach notes/engine lines. The helper window opens by itself.
// @author       Chess Helper
// @license      GPL-3.0-or-later
// @match        *://*/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// @connect      cdn.jsdelivr.net
// @connect      unpkg.com
// @connect      raw.githubusercontent.com
// @connect      github.com
// @connect      lichess.org
// @connect      tablebase.lichess.ovh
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
 *  - On YOUR turn the blue boxes and the arrow show the move. With Auto move ON the helper also plays the suggested move on the
 *    board by itself, on any page that has a board (the switch is remembered on this browser). After your move it waits for your opponent.
 *  - It sends nothing about you anywhere. On a page without a chess board it does nothing.
 *
 * Use it at your own risk: the big chess sites forbid engine help and auto-play in games against other people, and can close the account.
 * Stockfish.js is GPL-3.0 (c) the Stockfish developers and Chess.com, LLC; Patricia is MIT (c) Adam Kulju.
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
        const c = Math.max(-1000, Math.min(1000, cp));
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

    /**
     * The rating Human-Like plays like. When the opponent's rating (read from the page) is higher than mine, it plays just below
     * the opponent's (enemy 2500, me 2000 -> 2450); otherwise like my own rating. 0 = not known.
     */
    function humanEloFor(me, opp) {
        const m = Number(me) >= ACC.ELO_MIN ? clampElo(Number(me)) : 0;
        const o = Number(opp) >= ACC.ELO_MIN ? clampElo(Number(opp)) : 0;
        if (o > 0 && (m === 0 || o > m)) return clampElo(Math.max(m, o - 50));
        return m;
    }

    /** The rating the helper plays like: a rating picked by hand wins; otherwise (auto) the page's ratings, adapted to the opponent. */
    function effectiveElo(me, opp, ratingSetting) {
        if (ratingSetting && ratingSetting !== 'auto') {
            const n = parseInt(ratingSetting, 10);
            return Number.isFinite(n) && n >= ACC.ELO_MIN ? Math.min(n, ACC.ELO_MAX) : 0;
        }
        return humanEloFor(me, opp);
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


    // ====================================================================== 2.7 features: pure helpers (also tested with Node)
    // 1) 7-piece Lichess tablebase: exact result as "TB win in N / TB draw / TB loss in N"
    const TB_URL = 'https://tablebase.lichess.ovh/standard';
    const TB_MAX_PIECES = 7;
    function pieceCount(board) {
        let n = 0;
        for (const ch of board || []) if (ch !== '.' && ch !== ' ') n++;
        return n;
    }
    /** Lichess tablebase JSON -> "TB win in N" / "TB loss in N" / "TB draw" (category is for the side to move). */
    function tablebaseText(json) {
        if (!json || !json.category) return '';
        const cat = String(json.category).toLowerCase();
        if (cat === 'draw' || cat === 'cursed-win' || cat === 'blessed-loss' || cat === 'unknown') return 'TB draw';
        const win = cat === 'win';
        if (!win && cat !== 'loss') return 'TB draw';
        const plies = Number.isFinite(Number(json.dtz)) ? Math.abs(Number(json.dtz)) : (Number.isFinite(Number(json.dtm)) ? Math.abs(Number(json.dtm)) : 0);
        const n = Math.max(1, Math.ceil(plies / 2));
        return win ? 'TB win in ' + n : 'TB loss in ' + n;
    }
    /** Asks the Lichess tablebase for a FEN (only 7 pieces or fewer). getText is injectable for tests. */
    async function tablebaseLookup(fen, getText) {
        if (pieceCount(boardFromFen(fen)) > TB_MAX_PIECES) return {text: '', json: null};
        const get = getText || ((url) => gmGet(url, 'text'));
        const raw = await get(TB_URL + '?fen=' + encodeURIComponent(fen));
        const json = typeof raw === 'string' ? JSON.parse(raw) : raw;
        return {text: tablebaseText(json), json};
    }
    /** A FEN's first field as a 64-square board (for the piece count and tests). */
    function boardFromFen(fen) {
        const b = [];
        for (const ch of String(fen || '').split(' ')[0]) {
            if (ch === '/') continue;
            if (/\d/.test(ch)) { for (let i = 0; i < +ch; i++) b.push('.'); }
            else b.push(ch);
        }
        return b;
    }

    // 2) Danger check: hanging piece, fork, pin or mate in 2 (red "Danger" tag)
    const PIECE_VALUE = {p: 1, n: 3, b: 3, r: 5, q: 9, k: 100};
    /** Does the piece on square `from` attack square `to` (ignoring legality/own king)? */
    function attacksSquare(board, from, to) {
        if (from === to || from < 0 || from > 63 || to < 0 || to > 63) return false;
        const pc = board[from];
        if (!pc || pc === '.') return false;
        const kind = pc.toLowerCase(), color = colorOf(pc);
        const ff = fileOf(from), fr = rankOf(from), tf = fileOf(to), tr = rankOf(to);
        const df = tf - ff, dr = tr - fr;
        if (kind === 'p') return tr === fr + (color === 'w' ? 1 : -1) && Math.abs(df) === 1;
        if (kind === 'n') return (Math.abs(df) === 1 && Math.abs(dr) === 2) || (Math.abs(df) === 2 && Math.abs(dr) === 1);
        if (kind === 'k') return Math.max(Math.abs(df), Math.abs(dr)) === 1;
        const slide = (sf, sr) => {
            let f = ff + sf, r = fr + sr;
            while (f >= 0 && f < 8 && r >= 0 && r < 8) {
                if (f === tf && r === tr) return true;
                if (board[idx(f, r)] !== '.') return false;
                f += sf;
                r += sr;
            }
            return false;
        };
        if ((kind === 'b' || kind === 'q') && Math.abs(df) === Math.abs(dr) && df !== 0) return slide(Math.sign(df), Math.sign(dr));
        if ((kind === 'r' || kind === 'q') && ((df === 0) !== (dr === 0))) return slide(Math.sign(df), Math.sign(dr));
        return false;
    }
    function attackersOf(board, sq, color) {
        const out = [];
        for (let i = 0; i < 64; i++) {
            const ch = board[i];
            if (ch !== '.' && colorOf(ch) === color && attacksSquare(board, i, sq)) out.push(i);
        }
        return out;
    }
    /** Is this piece pinned to its own king (taking it away would expose the king to check)? */
    function pinnedToKing(board, sq, color) {
        const pc = board[sq];
        if (!pc || pc === '.' || pc.toLowerCase() === 'k') return false;
        const b = board.slice();
        b[sq] = '.';
        return kingAttacked(b, color);
    }
    /**
     * Flags dangers for the side to move: a hanging piece, a fork, a pin, or mate in 2 (from the engine lines/mate when given).
     * @returns {danger, tags, text}
     */
    function dangerTags(board, turn, opts) {
        const o = opts || {};
        const opp = other(turn), tags = [];
        let worstHang = null;
        for (let i = 0; i < 64; i++) {
            const pc = board[i];
            if (!pc || pc === '.' || colorOf(pc) !== turn || pc.toLowerCase() === 'k') continue;
            const att = attackersOf(board, i, opp);
            if (!att.length) continue;
            const def = attackersOf(board, i, turn);
            const val = PIECE_VALUE[pc.toLowerCase()] || 0;
            const lowestAtt = Math.min(...att.map((a) => PIECE_VALUE[board[a].toLowerCase()] || 0));
            if ((!def.length || lowestAtt < val) && (!worstHang || val > worstHang.val)) worstHang = {sq: i, pc, val};
        }
        if (worstHang) tags.push('hanging ' + (PIECE_NAMES[worstHang.pc.toLowerCase()] || 'piece') + ' on ' + sqName(worstHang.sq));
        for (let i = 0; i < 64; i++) {
            const pc = board[i];
            if (!pc || pc === '.' || colorOf(pc) !== opp || pc.toLowerCase() === 'k') continue;
            const hits = [];
            for (let j = 0; j < 64; j++) {
                const q = board[j];
                if (!q || q === '.' || colorOf(q) !== turn || q.toLowerCase() === 'k') continue;
                if (attacksSquare(board, i, j)) hits.push({j, v: PIECE_VALUE[q.toLowerCase()] || 0});
            }
            if (hits.length >= 2 && hits.filter((h) => h.v >= 3).length >= 2) tags.push('fork: ' + sqName(i) + ' attacks ' + hits.map((h) => sqName(h.j)).join(', '));
        }
        for (let i = 0; i < 64; i++) {
            const pc = board[i];
            if (!pc || pc === '.' || colorOf(pc) !== turn || pc.toLowerCase() === 'k') continue;
            if (pinnedToKing(board, i, turn)) tags.push('pinned ' + (PIECE_NAMES[pc.toLowerCase()] || 'piece') + ' on ' + sqName(i));
        }
        let mateThreat = o.mate !== undefined && o.mate !== null ? o.mate : null;
        const lines = o.lines || [];
        if (mateThreat === null && lines.length) {
            const mates = lines.map((l) => l && l.mate).filter((m) => m !== null && m !== undefined);
            if (mates.length && mates.every((m) => m < 0 && Math.abs(m) <= 2)) mateThreat = -Math.max(...mates.map((m) => Math.abs(m)));
        }
        if (mateThreat !== null && mateThreat < 0 && Math.abs(mateThreat) <= 2) tags.push('mate in ' + Math.abs(mateThreat));
        return {danger: tags.length > 0, tags, text: tags.length ? 'Danger: ' + tags.slice(0, 3).join('; ') : ''};
    }

    // 3) Safe-Move mode: when ahead pick the lowest-risk move, never a trick/gambit
    function safePick(lines, bookCands, opts) {
        const o = opts || {};
        if (!lines || !lines.length) return null;
        const top = lineScore(lines[0]);
        const ahead = (lines[0].mate !== null && lines[0].mate !== undefined && lines[0].mate > 0) || top >= (o.minCp === undefined ? 150 : o.minCp);
        if (!ahead) return null;
        const book = new Set((bookCands || []).map((c) => c && c.move));
        const ok = lines.filter((l) => l && l.move && !book.has(l.move) && lineScore(l) >= top - 30);
        const pick = ok[0] || lines.find((l) => l && l.move && !book.has(l.move) && lineScore(l) > -MATE_SCORE + 200) || null;
        if (!pick) return null;
        return {move: pick.move, line: pick, cp: pick.cp, mate: pick.mate,
            note: 'Safe-Move: the lowest-risk move (you are ahead' + (pick.move === lines[0].move ? '' : ', not a trick') + ')'};
    }

    // 4) Opening name plus the top opponent replies
    /** Short notation of a move ("Nf3", "exd5", "O-O"): an approximation for display and tests. */
    function shortMove(board, uci) {
        const mv = parseUci(uci);
        if (!mv) return '';
        const pc = board[mv.from];
        if (!pc || pc === '.') return '';
        const kind = pc.toLowerCase();
        const cap = board[mv.to] !== '.' || (kind === 'p' && fileOf(mv.from) !== fileOf(mv.to));
        let t;
        if (kind === 'k' && Math.abs(fileOf(mv.to) - fileOf(mv.from)) === 2) t = fileOf(mv.to) > fileOf(mv.from) ? 'O-O' : 'O-O-O';
        else t = (kind === 'p' ? (cap ? FILES[fileOf(mv.from)] : '') : kind.toUpperCase()) + (cap ? 'x' : '') + sqName(mv.to) + (mv.promo ? '=' + mv.promo.toUpperCase() : '');
        if (kingAttacked(applyUci(board, uci), other(colorOf(pc)))) t += '+';
        return t;
    }
    function topReplies(board, lines, n) {
        const out = [];
        for (const l of (lines || [])) {
            if (out.length >= (n || 3)) break;
            if (!l || !l.move) continue;
            out.push(shortMove(board, l.move) || l.move);
        }
        return out;
    }
    function openingLineText(board, turn, lines, name) {
        const nm = name !== undefined ? name : (typeof gambits !== 'undefined' && gambits.openingName ? gambits.openingName(board, turn) : '');
        const reps = topReplies(board, lines, 2);
        const parts = [];
        if (nm) { const eco = openingEco(nm); parts.push('Opening: ' + nm + (eco ? ' (ECO ' + eco + ')' : '')); }
        if (reps.length) parts.push('Opponent top replies: ' + reps.join(', '));
        return parts.join(' · ');
    }

    // 5) Opponent profile: move speed and blunder rate this game -> traps or solid moves
    function opponentProfile(plies, times) {
        const list = (plies || []).filter((p) => p);
        const n = list.length;
        const bad = list.filter((p) => p.cls === 'blunder' || p.cls === 'mistake' || p.cls === 'miss' || (p.loss !== undefined && p.loss >= 10)).length;
        const rate = n ? Math.round(100 * bad / n) : 0;
        const ts = (times || []).filter((t) => Number.isFinite(t) && t >= 0);
        const avg = ts.length ? Math.round((ts.reduce((a, b) => a + b, 0) / ts.length) * 10) / 10 : null;
        const fast = avg !== null && avg <= 5;
        const style = (rate >= 20 || fast) ? 'traps' : 'solid';
        return {moves: n, blunders: bad, blunderRate: rate, avgMoveSec: avg, style,
            text: 'Opponent profile: ' + (avg === null ? 'speed not seen yet' : avg.toFixed(1) + ' s/move') + ' · blunder rate ' + rate + '% (' + bad + '/' + n + ') → ' + (style === 'traps' ? 'traps' : 'solid moves')};
    }

    // 6) Smart clock: more time on critical moves, instant under 10 s, anti-flag in bullet
    function smartClockMs(baseMs, timeLeft, opts) {
        const o = opts || {};
        const b = Math.max(40, Math.round(Number(baseMs) || 200));
        const tl = timeLeft === null || timeLeft === undefined ? null : Number(timeLeft);
        if (tl === null || !Number.isFinite(tl) || tl < 0) return b;
        if (tl < 10) return Math.max(30, Math.min(80, Math.floor(tl * 1000 / 6)));          // under 10 s: instant
        if (tl <= 60 || o.bullet) return Math.max(40, Math.min(b, Math.floor(tl * 1000 / 45) - 60));   // bullet: anti-flag
        if (o.critical) return Math.min(30000, Math.round(b * 1.8));                       // critical: more time
        if (o.easy) return Math.max(60, Math.round(b * 0.5));
        return b;
    }

    // 7) Live eval bar with a mate counter (always White's perspective; non-linear win% scaling; 100% only for forced mate)
    function evalBarModel(cp, mate, turn) {
        let whitePct = 50, label = '0.0';
        if (mate !== null && mate !== undefined) {
            const whiteMate = turn === 'w' ? mate : -mate;
            whitePct = whiteMate > 0 ? 100 : 0;
            label = (whiteMate > 0 ? 'M' : '-M') + Math.abs(whiteMate);
        } else if (cp !== null && cp !== undefined) {
            const whiteCp = turn === 'w' ? cp : -cp;
            whitePct = Math.max(2, Math.min(98, Math.round(winPct(whiteCp))));                 // non-linear; +10 pawns saturates below 100%, only mate reaches 100
            const pawns = whiteCp / 100;
            label = Math.abs(pawns) < 0.05 ? '0.0' : ((pawns > 0 ? '+' : '') + pawns.toFixed(1));
        }
        return {whitePct, blackPct: 100 - whitePct, label, mate: mate === null || mate === undefined ? null : mate};
    }

    // 8) Premove hint: same best reply for the opponent's top 2 moves
    function sameBestReply(answers) {
        return !!(answers && answers.length >= 2 && answers[0] && answers[0] === answers[1]);
    }
    function premoveHintText(replies, answerText) {
        if (!replies || replies.length < 2 || !answerText) return '';
        return 'Premove hint: ' + answerText + ' works against both ' + replies[0] + ' and ' + replies[1];
    }

    // 9) Self-test report
    function selfTestReport(results) {
        const rows = (results || []).map((r) => ({name: r.name, pass: !!r.pass, detail: r.detail || ''}));
        const ok = rows.length > 0 && rows.every((r) => r.pass);
        return {ok, rows, text: 'Self-test: ' + (ok ? 'PASS' : 'FAIL') + '\n' + rows.map((r) => (r.pass ? 'PASS' : 'FAIL') + ' ' + r.name + (r.detail ? ' — ' + r.detail : '')).join('\n')};
    }

    // Analysis game extras: plain-words coach notes and engine-line text (our own wording, no copied chess.com text)
    function coachNote(ply) {
        if (!ply) return '';
        const mv = ply.board && ply.move ? describeMove(ply.board, parseUci(ply.move)) : 'This move';
        const best = ply.best && ply.best !== ply.move && ply.board ? describeMove(ply.board, parseUci(ply.best)) : '';
        const hadMate = ply.hadMate !== null && ply.hadMate !== undefined && ply.hadMate > 0 ? ply.hadMate : null;
        const oppMate = ply.oppMate !== null && ply.oppMate !== undefined && ply.oppMate > 0 ? ply.oppMate : null;
        switch (ply.cls) {
            case 'brilliant': return 'A standout move. Replay the best reply to see why it works.' + (ply.sacrifice ? ' It gives up material, but the sacrifice works.' : '');
            case 'great': return 'You found a key move in a tricky position.';
            case 'tricky': return 'A tricky move: it leaves the opponent only one good reply.';
            case 'best': return 'You found the best move. ' + mv + ' was Stockfish\'s top choice.';
            case 'excellent': return 'Almost as strong as the engine\'s top choice.' + (best ? ' ' + best + ' does a little more.' : '');
            case 'good': return 'A solid move, though the engine found a stronger option.' + (best ? ' Instead of this move, ' + best + ' would have been stronger.' : '');
            case 'book': return mv + ' follows a known opening line.';
            case 'inaccuracy': return 'A small slip.' + (best ? ' ' + best + ' would have kept a better position.' : '');
            case 'mistake': return 'This makes your position noticeably worse.' + (best ? ' Compare it with ' + best + '.' : '');
            case 'miss': {
                if (hadMate) return 'You had a forced mate in ' + hadMate + (best ? ', starting with ' + best : '') + '.';
                return 'A missed chance: this move fails to punish the opponent\'s mistake.' + (best ? ' ' + best + ' kept the advantage.' : '');
            }
            case 'blunder': {
                if (oppMate) return 'This allows your opponent to force mate in ' + oppMate + '.';
                if (hadMate) return 'You had a forced mate in ' + hadMate + (best ? ', starting with ' + best : '') + '.';
                return 'This sharply worsens your position.' + (best ? ' Try ' + best + ' and compare what happens next.' : '');
            }
            default: return ((typeof REVIEW_LABELS !== 'undefined' && REVIEW_LABELS[ply.cls]) || 'Move rated') + '.';
        }
    }
    /** The first moves of an engine line in short notation: "Nf3 Nc6 Bb5". */
    function pvLineText(board, pv, n) {
        let b = board.slice(), out = [];
        for (const u of (pv || []).slice(0, n || 6)) {
            const s = shortMove(b, u);
            if (!s) break;
            out.push(s);
            b = applyUci(b, u);
        }
        return out.join(' ');
    }

    // Accuracy: Lichess/chess.com-style blend (weighted arithmetic mean + harmonic mean), Book moves excluded.
    /** Std-dev of White-perspective win% in a sliding window of up to 8 positions around move index `i`, floored at 0.5, capped at 12. */
    function volatilityWeight(whiteWins, i) {
        const arr = whiteWins || [];
        const a = Math.max(0, i - 3), b = Math.min(arr.length, i + 5);             // positions i-3 .. i+4 (8 positions, centred on the position before the move)
        const w = arr.slice(a, b);
        if (w.length < 2) return 0.5;
        const mean = w.reduce((x, y) => x + y, 0) / w.length;
        const sd = Math.sqrt(w.reduce((s, x) => s + (x - mean) * (x - mean), 0) / w.length);
        return Math.max(0.5, Math.min(12, sd));
    }
    /**
     * Per-side game accuracy: mean of (a) the volatility-weighted arithmetic mean of per-move accuracy and
     * (b) the harmonic mean of per-move accuracy. Moves with cls === 'book' or no accuracy are excluded.
     * @param moves [{accuracy, cls, index}] in game order; whiteWins positions 0..n from White's perspective (0..100)
     */
    function computeGameAccuracy(moves, whiteWins) {
        const list = (moves || []).filter((m) => m && m.cls !== 'book' && m.accuracy !== null && m.accuracy !== undefined && Number.isFinite(m.accuracy));
        if (!list.length) return null;
        let wsum = 0, wtot = 0;
        for (const m of list) {
            const w = volatilityWeight(whiteWins, m.index === undefined ? 0 : m.index);
            wsum += m.accuracy * w;
            wtot += w;
        }
        const weighted = wtot > 0 ? wsum / wtot : 0;
        let inv = 0, hasZero = false;
        for (const m of list) {
            if (m.accuracy <= 0) { hasZero = true; break; }
            inv += 1 / m.accuracy;
        }
        const harmonic = hasZero ? 0 : list.length / inv;
        return (weighted + harmonic) / 2;
    }

    // Opening ECO codes (approximate public ECO assignments for the book's openings; used only for display)
    const OPENING_ECO = [
        [/albin/i, 'D08'], [/benko/i, 'A57'], [/blackburne/i, 'C41'], [/blackmar/i, 'D00'], [/budapest/i, 'A52'],
        [/center game/i, 'C21'], [/danish/i, 'C21'], [/staunton/i, 'A82'], [/elephant/i, 'C40'], [/englund/i, 'A40'],
        [/evans/i, 'C51'], [/falkbeer/i, 'C31'], [/fishing pole/i, 'C41'], [/fried liver/i, 'C57'], [/goring/i, 'C44'],
        [/icelandic/i, 'B01'], [/italian/i, 'C50'], [/kieseritzky/i, 'C39'], [/muzio/i, 'C37'], [/lasker/i, 'D08'],
        [/latvian/i, 'C40'], [/legal/i, 'C41'], [/marshall/i, 'C89'], [/max lange/i, 'C56'], [/siberian/i, 'B21'],
        [/smith-morra/i, 'B21'], [/morra/i, 'B21'], [/poisoned pawn/i, 'B97'], [/ponziani/i, 'C44'], [/queen\'s gambit/i, 'D20'],
        [/scandinavian/i, 'B01'], [/schliemann/i, 'C63'], [/scotch/i, 'C45'], [/stafford/i, 'C40'], [/traxler/i, 'C57'],
        [/frankenstein/i, 'C27'], [/vienna/i, 'C27'], [/wing gambit/i, 'B20']
    ];
    function openingEco(name) {
        const s = String(name || '');
        if (!s) return '';
        for (const [re, eco] of OPENING_ECO) if (re.test(s)) return eco;
        return '';
    }
    // ====================================================================== per-site adapter: chess.com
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

    const chessComAdapter = {
        id: 'chess.com',
        match(host) { return /(^|\.)chess\.com$/.test(String(host || '').toLowerCase()); },
        read: readChessCom
    };
    // ====================================================================== per-site adapter: lichess.org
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

    const lichessAdapter = {
        id: 'lichess.org',
        match(host) { return /(^|\.)lichess\.org$/.test(String(host || '').toLowerCase()); },
        read: readLichess
    };
    // ====================================================================== per-site adapter: generic (any other chess website)
    // Find the pieces by what the page says about them, then lay them on an 8 x 8 grid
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

    const genericAdapter = {
        id: 'generic',
        match() { return true; },
        read: readGeneric
    };
    // ====================================================================== board reader registry (isolated per-site adapters)
    // Each site lives in its own adapter module (30a chess.com, 30b lichess.org, 30c generic). A change or an error in one
    // adapter cannot break another: every adapter call is wrapped, and the next matching adapter answers instead.
    const SITE_ADAPTERS = [chessComAdapter, lichessAdapter, genericAdapter];
    let SITE_ADAPTER_ERRORS = [];
    function runAdapters(adapters, host, opts) {
        const o = opts || {};
        const errors = [];
        const list = o.siteAdapters === false ? adapters.filter((a) => a.id === 'generic') : adapters;
        for (const a of list) {
            let matched = false;
            try { matched = a.match ? !!(a.match(host)) : true; } catch (e) { errors.push(a.id + ' match: ' + errText(e)); continue; }
            if (!matched) continue;
            try {
                const rd = a.read();
                if (rd) { rd.adapter = a.id; return {rd, adapter: a.id, errors}; }
            } catch (e) { errors.push(a.id + ': ' + errText(e)); }
        }
        return {rd: null, adapter: null, errors};
    }
    function readBoard() {
        let host = '';
        try { host = location.hostname; } catch (e) { /* no location */ }
        const r = runAdapters(SITE_ADAPTERS, host, {siteAdapters: settings.siteAdapters !== false});
        SITE_ADAPTER_ERRORS = r.errors;
        return r.rd;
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

    // <custom-troll> 10,000 custom Troll Gambit moves (T:1..T:10000), generated from the gambit book plus legal continuations.
    // Every line: side ('w'/'b') followed by UCI moves (:g marks a Troll Gambit move). 2.7 stores the same 10,000 lines compactly:
    // a dictionary of the distinct move tokens plus a bit-packed stream (1 bit side, 5 bits line length, 11 bits per token),
    // base64 text. It decodes to exactly the same rows as the old text (verified by test/book_test.js, which checks the sha256 of all 10,000 rows).
    const TROLL_TOKENS = 'a1a2 a1a2:g a1a3 a1a3:g a1a4 a1a4:g a1a5:g a1a6:g a1a7:g a1b1 a1b1:g a1c1 a1c1:g a1c3 a1d4:g a2a1 a2a3 a2a3:g a2a3:t a2a4 a2a4:g a2a4:t a2b3 a2b3:g a2c3:g a3a1 a3a1:g a3a2 a3a4 a3a4:g a3a5:g a3a6 a3a6:g a3a7:g a3b1 a3b1:g a3b2 a3b2:g a3b3:g a3b4 a3b4:g a3b5 a3b5:g a3c1 a3c1:g a3c2 a3c2:g a3c3:g a3c4 a3c4:g a3c5 a3c5:g a3d6 a3d6:g a3e3:g a3e7 a3e7:g a3f8 a3f8:g a3h3:g a4a2:g a4a3 a4a3:g a4a5 a4a5:g a4a6 a4a6:g a4a7 a4a7:g a4b2 a4b3 a4b3:g a4b4 a4b4:g a4b5 a4b5:g a4b6:g a4c2 a4c2:g a4c3 a4c3:g a4c4:g a4c5 a4c5:g a4c6 a4c6:g a4d1 a4d1:g a4d4 a4d4:g a4d7 a4d7:g a4e4 a4e4:g a4e8:g a5a1:g a5a2 a5a2:g a5a3 a5a3:g a5a4 a5a4:g a5a6 a5a6:g a5a7 a5a7:g a5b3 a5b4 a5b4:g a5b5 a5b5:g a5b6 a5b6:g a5c3 a5c3:g a5c4 a5c4:g a5c5 a5c5:g a5c6 a5c7 a5c7:g a5d2 a5d2:g a5d5 a5d5:g a5d8 a5d8:g a5e1:g a5e5:g a5f5 a5f5:g a5g5:g a5h5 a5h5:g a6a2:g a6a3 a6a3:g a6a4 a6a4:g a6a5 a6a5:g a6a7 a6a7:g a6a8:g a6b4 a6b4:g a6b5 a6b5:g a6b7 a6b7:g a6b8 a6b8:g a6c4 a6c4:g a6c5 a6c5:g a6c6 a6c6:g a6c7 a6c7:g a6c8 a6c8:g a6d3 a6d3:g a6d6 a6d6:g a6e2 a6e2:g a6e6 a6f1 a6f1:g a6g6 a7a5 a7a5:g a7a6 a7a6:g a7a6:t a7a8 a7a8:g a7b6 a7b6:g a7b7:g a7b8 a7c5:g a7c6 a7d4 a7d7:g a7e3 a8a2:g a8a4:g a8a5 a8a5:g a8a6 a8a6:g a8a7 a8a7:g a8b8 a8b8:g a8c8 a8c8:g b1a1 b1a3 b1a3:g b1b6 b1c1 b1c3 b1c3:g b1c3:t b1d2 b1d2:g b1e4:g b1f5:g b1g6 b2a1 b2a1:g b2a1q b2a1q:g b2a2 b2a3 b2a3:g b2b1q:g b2b3 b2b3:g b2b4 b2b4:g b2b5:g b2b6 b2c1 b2c1:g b2c1q b2c1q:g b2c3 b2c3:g b2c4 b2d2 b2d4 b2d4:g b2e5:g b2f6:g b2g7 b2g7:g b3a1:g b3a3 b3a3:g b3a4 b3a4:g b3b2 b3b4 b3b4:g b3b5 b3b5:g b3b6 b3b7 b3b7:g b3c1 b3c2 b3c2:g b3c3 b3c3:g b3c4 b3c4:g b3c5 b3c5:g b3d1 b3d1:g b3d2 b3d3 b3d3:g b3d5:g b3e3 b3e6:g b3f3 b3f7 b3f7:g b3g3 b3g3:g b3h3 b4a2 b4a2:g b4a3 b4a3:g b4a4:g b4a5 b4a5:g b4a6 b4a6:g b4b2 b4b2:g b4b3 b4b3:g b4b5 b4b5:g b4b6 b4b7:g b4c2 b4c2:g b4c3 b4c3:g b4c4 b4c5 b4c5:g b4c6 b4c6:g b4d2 b4d2:g b4d3 b4d3:g b4d4:g b4d5 b4d5:g b4d6 b4d6:g b4e1 b4e1:g b4e4:g b4e7 b4e7:g b4f4:g b4f8 b4f8:g b5a3 b5a3:g b5a4 b5a4:g b5a5:g b5a6 b5a6:g b5a7 b5a7:g b5b4 b5b4:g b5b6 b5b7 b5b7:g b5c3 b5c3:g b5c4 b5c4:g b5c6 b5c6:g b5c7 b5c7:g b5d3 b5d3:g b5d4 b5d6 b5d6:g b5d7 b5d7:g b5e2 b5e2:g b5e8:g b5f1 b5f1:g b5g5 b6a4:g b6a5 b6a5:g b6a6 b6a6:g b6b1 b6b2 b6b2:g b6b3:g b6b4 b6b4:g b6b5 b6b5:g b6c4 b6c5 b6c5:g b6c6 b6c6:g b6c7:g b6d4 b6d4:g b6d6 b6d6:g b6d8 b6d8:g b6e3 b6e6 b6e6:g b6f2 b6f2:g b6f6 b6h6 b6h6:g b7a6 b7a6:g b7a7:g b7a8:g b7b5 b7b5:g b7b5:t b7b6 b7b6:g b7b8 b7c6 b7c6:g b7c8 b7c8:g b7d5 b7e4 b7e4:g b7g2:g b8a6 b8a6:g b8a8 b8a8:g b8b7:g b8c6 b8c6:g b8c6:t b8c8 b8d6:g b8d7 b8d7:g b8e5 c1a3 c1a3:g c1b1 c1b1:g c1b2 c1b2:g c1c2 c1c2:g c1d1 c1d2 c1d2:g c1e1 c1e3 c1e3:g c1f4 c1f4:g c1g5 c1g5:g c1g5:t c1h6 c1h6:g c2a1:g c2a4 c2a4:g c2b1 c2b1:g c2b1q:g c2b2 c2b3 c2b3:g c2c1 c2c3 c2c3:g c2c3:t c2c4 c2c4:g c2c4:t c2c6:g c2d1 c2d1q c2d1q:g c2d2 c2d2:g c2d3 c2d3:g c2e2 c2e2:g c2e3 c2e3:g c2e4 c2e4:g c2f5 c2h7 c3a2 c3a2:g c3a3 c3a3:g c3a4 c3a4:g c3a5 c3a5:g c3b1 c3b1:g c3b2 c3b2:g c3b3 c3b4 c3b4:g c3b5 c3b5:g c3c1 c3c2 c3c2:g c3c4 c3c4:g c3c5:g c3c6 c3d1 c3d1:g c3d2 c3d2:g c3d3:g c3d4 c3d4:g c3d5 c3d5:g c3e2 c3e2:g c3e3 c3e3:g c3e4 c3e4:g c3f3 c3h3 c4a2 c4a2:g c4a3 c4a3:g c4a5 c4a6 c4a6:g c4b2 c4b2:g c4b3 c4b3:g c4b5 c4b5:g c4b6 c4c3 c4c3:g c4c5 c4c5:g c4d2:g c4d3 c4d3:g c4d4 c4d5 c4d5:g c4d6 c4d6:g c4e2 c4e2:g c4e5 c4e5:g c4e6 c4e6:g c4f1 c4f1:g c4f4 c4f7 c4f7:g c4g8 c4g8:g c5a3 c5a3:g c5a4 c5a6 c5a7 c5a7:g c5b3 c5b4 c5b4:g c5b6 c5b6:g c5b7:g c5c2 c5c3 c5c3:g c5c4 c5c4:g c5c6 c5c6:g c5d3 c5d3:g c5d4 c5d4:g c5d4:t c5d5 c5d5:g c5d6 c5d6:g c5e3 c5e3:g c5e4 c5e4:g c5e6 c5e7 c5e7:g c5f2 c5f2:g c5f8 c5f8:g c5g1 c5g1:g c5g5:g c6a4 c6a5 c6a5:g c6a7 c6a7:g c6b4 c6b4:g c6b5 c6b5:g c6b7 c6b7:g c6b8 c6b8:g c6c2 c6c3 c6c4:g c6c5 c6c5:g c6c7:g c6d4 c6d4:g c6d4:x c6d5 c6d5:g c6d6:g c6d7 c6d7:g c6d8 c6d8:g c6e5 c6e5:g c6e6 c6e6:g c6e7 c6e7:g c6f6 c6f6:g c6g2 c6h6:g c7a5 c7a5:g c7a8 c7b6 c7b6:g c7b8 c7c2 c7c3 c7c3:g c7c4 c7c4:g c7c5 c7c5:g c7c5:t c7c6 c7c6:g c7d5 c7d6 c7d6:g c7d8 c7d8:g c7e5 c7e5:g c7f4 c7f4:g c7g3 c7g3:g c7h2 c7h2:g c8a6 c8a6:g c8b7 c8b7:g c8d7 c8d7:g c8e6 c8e6:g c8f5 c8f5:g c8g4 c8g4:g c8h3 c8h3:g d1a4 d1a4:g d1a4:t d1b1 d1b1:g d1b3 d1b3:g d1c1 d1c1:g d1c2 d1c2:g d1c3 d1d2 d1d2:g d1d3 d1d3:g d1d4 d1d4:g d1d5 d1d5:g d1d6 d1d6:g d1d7 d1d7:g d1d8 d1d8:g d1d8:t d1e1 d1e1:g d1e2 d1e2:g d1f1:g d1f3 d1f3:g d1g1 d1g1:g d1g4 d1g4:g d1h5 d1h5:g d1h5:t d2a5 d2a5:g d2b1 d2b1:g d2b3 d2b3:g d2b4 d2b4:g d2c1 d2c1:g d2c1q d2c2 d2c2:g d2c3 d2c3:g d2c4 d2c4:g d2d1 d2d1:g d2d3 d2d3:g d2d3:t d2d4 d2d4:g d2d4:t d2d5 d2d6 d2d7 d2d7:g d2e1 d2e1:g d2e2 d2e2:g d2e3 d2e3:g d2e4 d2e4:g d2f1 d2f3 d2f3:g d2f4 d2f4:g d2g5 d2g5:g d2h6 d2h6:g d3a3 d3a6 d3a6:g d3b1 d3b1:g d3b2 d3b3 d3b3:g d3b5 d3b5:g d3c2 d3c2:g d3c3 d3c3:g d3c4 d3c4:g d3d1 d3d1:g d3d2 d3d2:g d3d4 d3d4:g d3d5:g d3d6 d3d7:g d3e2 d3e2:g d3e3 d3e3:g d3e4 d3e4:g d3e5 d3f1 d3f1:g d3f3 d3f3:g d3f4 d3f5 d3f5:g d3g3 d3g6 d3g6:g d3h3 d3h3:g d3h7 d3h7:g d4a4 d4a4:g d4a7 d4a7:g d4b2 d4b2:g d4b3 d4b3:g d4b4:g d4b5 d4b5:g d4b6 d4b6:g d4c2 d4c2:g d4c3 d4c3:g d4c3:t d4c4:g d4c5 d4c5:g d4c6 d4c6:g d4d1 d4d2 d4d2:g d4d3 d4d3:g d4d5 d4d5:g d4d6 d4d6:g d4d7 d4d7:g d4d8 d4e2 d4e2:g d4e3 d4e3:g d4e4 d4e4:g d4e5 d4e5:g d4e5:t d4e6 d4e6:g d4f2 d4f3 d4f3:g d4f4 d4f5 d4f5:g d4f6 d4f6:g d4g1 d4g4 d4g4:g d4g7:g d4h4 d4h4:g d4h8 d5a2 d5a2:g d5a5 d5a5:g d5b3 d5b3:g d5b4 d5b4:g d5b5 d5b5:g d5b6 d5b6:g d5b7 d5b7:g d5c3 d5c3:g d5c4 d5c4:g d5c5 d5c5:g d5c6 d5c6:g d5c7 d5c7:g d5d1:g d5d2 d5d2:g d5d3 d5d3:g d5d4 d5d4:g d5d4:t d5d6 d5d6:g d5d7:g d5e3 d5e3:g d5e4 d5e4:g d5e5 d5e5:g d5e6 d5e6:g d5e7 d5e7:g d5f3:g d5f4 d5f4:g d5f5 d5f5:g d5f6 d5f6:g d5f7 d5f7:g d5g2 d5g2:g d5g5 d5g5:g d5g8 d5g8:g d5h5 d5h5:g d6a3 d6a3:g d6a6 d6a6:g d6b4 d6b4:g d6b6 d6b6:g d6b8 d6b8:g d6c4 d6c5 d6c5:g d6c6 d6c6:g d6c7 d6c7:g d6d2:g d6d4 d6d4:g d6d5 d6d5:g d6d7 d6d7:g d6d8 d6d8:g d6e5 d6e5:g d6e6 d6e6:g d6e7 d6e7:g d6e8:g d6f4 d6f4:g d6f6 d6f6:g d6f7:g d6f8 d6f8:g d6g3 d6g3:g d6g6 d6g6:g d6h2 d6h2:g d6h6 d6h6:g d7a4 d7a4:g d7b5 d7b5:g d7b6 d7b6:g d7b8 d7b8:g d7c5 d7c5:g d7c6 d7c6:g d7c7 d7c7:g d7c8 d7c8:g d7d4 d7d4:g d7d5 d7d5:g d7d5:t d7d6 d7d6:g d7d6:t d7d8 d7d8:g d7e5 d7e5:g d7e6 d7e6:g d7e7 d7e7:g d7e8 d7e8:g d7f5 d7f5:g d7f6 d7f6:g d7f8 d7f8:g d7g4 d7g4:g d7h3 d7h3:g d8a5 d8a5:g d8b6 d8b6:g d8b8 d8b8:g d8c7 d8c7:g d8c8 d8c8:g d8d1 d8d1:g d8d2 d8d2:g d8d3 d8d3:g d8d4 d8d4:g d8d5 d8d5:g d8d6 d8d6:g d8d7 d8d7:g d8e6:g d8e7 d8e7:g d8e8 d8e8:g d8f6 d8f6:g d8f8 d8f8:g d8g5 d8g5:g d8h4 d8h4:g e1c1:g e1d1 e1d1:g e1d2 e1d2:g e1e2 e1e2:g e1e3:g e1e4 e1f1 e1f1:g e1f2 e1f2:g e1g1 e1g1:g e2a6 e2a6:g e2b5 e2b5:g e2c1 e2c2:g e2c3 e2c3:g e2c4 e2c4:g e2d1 e2d1:g e2d2 e2d2:g e2d3 e2d3:g e2d4 e2d4:g e2e1 e2e1:g e2e3 e2e3:g e2e3:t e2e4 e2e4:g e2e4:t e2e4:x e2e5 e2e6 e2e7 e2f1 e2f1:g e2f1q e2f2 e2f2:g e2f3 e2f3:g e2f4 e2f4:g e2g1 e2g1:g e2g3 e2g3:g e2g4 e2g4:g e2h5 e2h5:g e3a3 e3a3:g e3a7 e3a7:g e3b3 e3b6 e3c1 e3c1:g e3c2:g e3c3 e3c3:g e3c5 e3d1:g e3d2 e3d2:g e3d3:g e3d4 e3d4:g e3d5:g e3e2 e3e2:g e3e4 e3e4:g e3e6:g e3f1:g e3f2 e3f2:g e3f3 e3f3:g e3f4 e3f4:g e3g2:g e3g5 e3g5:g e3h6 e3h6:g e4a4 e4b7:g e4c3 e4c3:g e4c4:g e4c5 e4c5:g e4c6 e4d2 e4d2:g e4d3 e4d3:g e4d5 e4d5:g e4d5:t e4d6 e4d6:g e4e3 e4e3:g e4e5 e4e5:g e4e6 e4f2 e4f2:g e4f3 e4f3:g e4f4 e4f4:g e4f5 e4f5:g e4f6 e4f6:g e4g2 e4g3 e4g3:g e4g5 e4g5:g e4g6 e4g6:g e4h1 e4h4:g e4h7 e4h7:g e5c4 e5c4:g e5c6 e5c6:g e5c7 e5d3 e5d3:g e5d4 e5d4:g e5d4:t e5d5 e5d5:g e5d6 e5d6:g e5d7 e5d7:g e5e2:g e5e4 e5e4:g e5e4:t e5e6 e5e6:g e5e7 e5e7:g e5f3 e5f3:g e5f4 e5f4:g e5f5 e5f5:g e5f6 e5f6:g e5f7 e5f7:g e5g4 e5g4:g e5g6 e5g6:g e5g7 e5h2:g e5h5:g e6a2 e6a2:g e6a6 e6b3 e6b3:g e6b6:g e6c4 e6c4:g e6c6 e6c7 e6c7:g e6c8 e6c8:g e6d4:g e6d5 e6d5:g e6d6 e6d6:g e6d7 e6d7:g e6e5 e6e5:g e6e7 e6e8:g e6f5 e6f5:g e6f6:g e6f7 e6f7:g e6f8:g e6g4 e6g4:g e6g5 e6g6 e6g7 e6g8:g e6h3 e6h3:g e7a3 e7a3:g e7b4 e7b4:g e7c5 e7c5:g e7c6 e7c6:g e7c8:g e7d5 e7d5:g e7d6 e7d6:g e7d7:g e7d8 e7d8:g e7d8q:g e7e1:g e7e4 e7e4:g e7e5 e7e5:g e7e5:t e7e5:x e7e6 e7e6:g e7e6:t e7e8 e7e8:g e7f5 e7f5:g e7f6 e7f6:g e7f7 e7f7:g e7f8 e7f8:g e7g5 e7g5:g e7g6 e7g6:g e7g8 e7g8:g e7h4 e7h4:g e8c6:g e8d7 e8d7:g e8d8 e8d8:g e8e6:g e8e7 e8e7:g e8f7 e8f7:g e8f8 e8f8:g e8g8 e8g8:g f1a6 f1a6:g f1b5 f1b5:g f1c4 f1c4:g f1c4:t f1c4:x f1d1:g f1d3 f1d3:g f1e1 f1e1:g f1e2 f1e2:g f1f2:g f1g1 f1g1:g f1g2 f1g2:g f1h1:g f1h3 f1h3:g f2b6 f2c5:g f2d1 f2d3:g f2d4 f2d4:g f2e1 f2e1:g f2e2 f2e2:g f2e3 f2e3:g f2f1 f2f1:g f2f3 f2f3:g f2f3:t f2f4 f2f4:g f2f4:x f2g1:g f2g2 f2g2:g f2g3 f2g3:g f2g4 f2h1 f2h1:g f3a3 f3a3:g f3b3 f3b3:g f3b7:g f3c3 f3c3:g f3d1 f3d1:g f3d2 f3d2:g f3d3 f3d3:g f3d4 f3d4:g f3d5 f3d5:g f3e1 f3e1:g f3e2 f3e2:g f3e3 f3e3:g f3e4 f3e4:g f3e5 f3e5:g f3f1 f3f2 f3f2:g f3f4 f3f4:g f3f5 f3f5:g f3f6 f3f6:g f3f7 f3f7:g f3f8 f3g1 f3g1:g f3g2:g f3g3 f3g3:g f3g4 f3g4:g f3g5 f3g5:g f3g5:t f3h2 f3h2:g f3h3 f3h3:g f3h4 f3h4:g f3h5 f3h5:g f4b8 f4b8:g f4c1 f4c1:g f4c7 f4c7:g f4d2 f4d2:g f4d3 f4d3:g f4d4:g f4d6 f4d6:g f4e3 f4e3:g f4e5 f4e5:g f4e6 f4e6:g f4f2 f4f2:g f4f3 f4f3:g f4f5 f4f5:g f4f6 f4f6:g f4g2 f4g2:g f4g3 f4g3:g f4g5 f4g5:g f4g6 f4h2 f4h2:g f4h3 f4h5 f4h6 f4h6:g f5a5 f5b1 f5b1:g f5c2 f5c2:g f5c5 f5c5:g f5c8:g f5d3 f5d3:g f5d4 f5d5:g f5d6 f5d6:g f5d7 f5d7:g f5e3 f5e3:g f5e4 f5e4:g f5e4:t f5e5 f5e5:g f5e6 f5e6:g f5e7 f5f2 f5f2:g f5f3 f5f3:g f5f4 f5f4:g f5f6 f5f6:g f5f7:g f5g3 f5g3:g f5g4 f5g4:g f5g6 f5g6:g f5g7 f5h3 f5h3:g f5h4 f5h6:g f5h7 f6a1 f6a6 f6a6:g f6b2 f6b2:g f6b6:g f6c3 f6c3:g f6c6 f6c6:g f6d4 f6d4:g f6d5 f6d5:g f6d5:t f6d6 f6d6:g f6d7 f6d7:g f6d8 f6d8:g f6e4 f6e4:g f6e5 f6e5:g f6e6 f6e6:g f6e7 f6e7:g f6e8 f6e8:g f6f2 f6f2:g f6f3 f6f3:g f6f4 f6f4:g f6f5 f6f5:g f6f7 f6f7:g f6g4 f6g4:g f6g4:t f6g5 f6g5:g f6g6 f6g6:g f6g7 f6g7:g f6g8 f6g8:g f6h4 f6h4:g f6h5 f6h5:g f6h6 f6h6:g f6h7 f6h7:g f7b3 f7b3:g f7c4:g f7d5 f7d5:g f7d6 f7d6:g f7d8 f7d8:g f7e6 f7e6:g f7e7 f7e8 f7e8:g f7f3 f7f4 f7f5 f7f5:g f7f5:t f7f6 f7f6:g f7f8 f7g6 f7g6:g f7g8 f7g8:g f7h8 f7h8:g f8a3 f8a3:g f8b4 f8b4:g f8c5 f8c5:g f8d6 f8d6:g f8d6:t f8e7 f8e7:g f8e8 f8e8:g f8g7 f8g7:g f8g8 f8h6 f8h6:g f8h8 g1d4 g1e2 g1e2:g g1e3:g g1f1:g g1f3 g1f3:g g1f3:t g1h1 g1h1:g g1h2:g g1h3 g1h3:g g2e4 g2f1 g2f1:g g2f3 g2f3:g g2g3 g2g3:g g2g4 g2g4:g g2g6 g2h3 g2h3:g g3a3:g g3b3 g3b8 g3c3 g3c7 g3d6:g g3e2 g3e2:g g3e3 g3e3:g g3e4 g3e4:g g3e5 g3f1:g g3f2 g3f2:g g3f4 g3f4:g g3f5:g g3g2 g3g4 g3g4:g g3g5 g3h4 g3h4:g g4b4 g4c4:g g4c8 g4c8:g g4d1 g4d1:g g4d4:g g4d7 g4d7:g g4e2 g4e2:g g4e3 g4e3:g g4e4 g4e5 g4e5:g g4e6 g4e6:g g4f2 g4f2:g g4f3 g4f3:g g4f4 g4f4:g g4f5 g4f5:g g4f6 g4f6:g g4g3 g4g3:g g4g5 g4g5:g g4g6 g4g6:g g4g7 g4g7:g g4h2 g4h2:g g4h3 g4h3:g g4h4 g4h4:g g4h5 g4h5:g g4h6 g4h6:g g5a5 g5c1 g5c1:g g5c5 g5d2 g5d2:g g5d5 g5d8 g5d8:g g5e3 g5e3:g g5e4 g5e4:g g5e5 g5e5:g g5e6 g5e6:g g5e7 g5e7:g g5f3 g5f3:g g5f4 g5f4:g g5f5 g5f5:g g5f6 g5f6:g g5f7 g5f7:g g5g2 g5g2:g g5g3 g5g3:g g5g4 g5g4:g g5g6 g5g6:g g5g7 g5h3 g5h3:g g5h4 g5h4:g g5h5 g5h5:g g5h6 g5h6:g g5h7 g5h7:g g6b6 g6d3 g6e4 g6e4:g g6e5:g g6e6:g g6e7 g6f4 g6f5 g6f5:g g6f6:g g6f7 g6f8:g g6g3 g6g4 g6g5 g6g5:g g6h4 g6h5 g6h5:g g6h6:g g6h7:g g7b2 g7c3 g7d4 g7e5 g7e5:g g7f6 g7f6:g g7f7 g7f7:g g7f8 g7f8:g g7g5 g7g5:g g7g6 g7g6:g g7h6 g7h6:g g7h8 g7h8:g g8d5 g8d5:g g8e6 g8e7 g8e7:g g8f6 g8f6:g g8f6:t g8f7:g g8f8 g8h6 g8h6:g g8h8 g8h8:g h1e1:g h1f1 h1f1:g h1g1 h1g1:g h1h2 h1h2:g h1h3 h1h3:g h1h4 h1h6 h1h6:g h1h7 h1h7:g h2d6 h2d6:g h2f1 h2f1:g h2f3:g h2f4 h2g1 h2g2 h2g3 h2g3:g h2h3 h2h3:g h2h4 h2h4:g h3b3 h3c3:g h3c8 h3c8:g h3d3 h3d7 h3d7:g h3e3 h3e6 h3e6:g h3f1:g h3f2 h3f2:g h3f4 h3f4:g h3f5 h3f5:g h3g1 h3g1:g h3g2 h3g2:g h3g4 h3g4:g h3g5 h3g5:g h3h1:g h3h2 h3h2:g h3h4 h3h4:g h3h5:g h3h7:g h4d4:g h4d8 h4e1 h4e1:g h4e4 h4e4:g h4e7 h4e7:g h4f2 h4f2:g h4f3 h4f3:g h4f4 h4f4:g h4f5 h4f5:g h4f6 h4f6:g h4g2 h4g3 h4g3:g h4g4 h4g4:g h4g5 h4g5:g h4g6 h4g6:g h4h1 h4h1:g h4h2 h4h2:g h4h3 h4h3:g h4h5 h4h5:g h4h6 h4h6:g h4h7 h4h7:g h5a5:g h5b5 h5b5:g h5c5 h5c5:g h5d1 h5d1:g h5d5 h5d5:g h5e2 h5e2:g h5e5 h5e5:g h5e8:g h5f3 h5f3:g h5f4 h5f4:g h5f5 h5f5:g h5f6 h5f6:g h5f7 h5f7:g h5g3:g h5g4 h5g4:g h5g5 h5g5:g h5g6 h5g6:g h5g7 h5h2 h5h3 h5h3:g h5h4 h5h4:g h5h6 h5h6:g h5h7 h5h7:g h5h8 h5h8:g h6b6 h6b6:g h6c1 h6c1:g h6d2 h6d2:g h6d6 h6e3 h6e3:g h6e6 h6e6:g h6f4 h6f4:g h6f5 h6f5:g h6f6 h6f6:g h6f7 h6f8 h6f8:g h6g4 h6g4:g h6g5 h6g5:g h6g7 h6g7:g h6g8 h6g8:g h6h2 h6h3 h6h3:g h6h4:g h6h5 h6h5:g h7f5:g h7f6:g h7f7:g h7f8 h7g6 h7g6:g h7g7:g h7h2 h7h4:g h7h5 h7h5:g h7h6 h7h6:g h7h8 h7h8:g h8f6 h8f8 h8f8:g h8g8 h8g8:g h8h2 h8h2:g h8h3 h8h4 h8h5 h8h5:g h8h6 h8h6:g h8h7 h8h7:g'.split(' ');
    const TROLL_PACK = `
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
44j6qgQXrMdE6iw0MtVAJYAoVvTUUrM5d6GnIA==
`;
    const CUSTOM_TROLL_DATA = (() => {
        const b64 = TROLL_PACK.replace(/\s+/g, '');
        const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        let pos = 0;
        const get = (n) => {
            let v = 0;
            for (let k = 0; k < n; k++) {
                const bit = (bytes[pos >> 3] >> (7 - (pos & 7))) & 1;
                v = (v << 1) | bit;
                pos++;
            }
            return v;
        };
        const out = [];
        const count = {w: 0, b: 0};
        for (let i = 0; i < 10000; i++) {
            const side = get(1) ? 'b' : 'w';
            const len = get(5);
            const toks = [];
            for (let j = 0; j < len; j++) toks.push(TROLL_TOKENS[get(11)]);
            const n = ++count[side];
            out.push([side, 'Custom troll #' + n, toks.join(' '), n]);
        }
        return out;
    })();

    const gambits = (() => {
        let built = null;
        const KEY = (board, turn) => board.join('') + turn;
        /** "e2e4:t c7c5" -> [{uci: 'e2e4', kind: 't'}, {uci: 'c7c5', kind: ''}] */
        function parseMoves(moves) {
            const out = [];
            for (const tok of String(moves || '').split(' ')) {
                if (!tok) continue;
                const i = tok.indexOf(':');
                out.push({uci: i >= 0 ? tok.slice(0, i) : tok, kind: i >= 0 ? tok.slice(i + 1) : ''});
            }
            return out;
        }
        /** Adds one line to the book. Curated lines also fill the positions and the opening name; custom lines fill customMap. */
        function addLine(st, side, name, moves, n) {
            const custom = n > 0;
            st.lines++;
            if (!custom) st.curatedCount++;
            const toks = parseMoves(moves);
            const li = st.parsed.length;
            let board = START_BOARD.slice(), turn = 'w';
            for (let i = 0; i < toks.length; i++) {
                const tk = toks[i];
                const k = KEY(board, turn);
                if (!custom) {
                    st.posSet.add(k);
                    if (!st.nameAt.has(k)) st.nameAt.set(k, name);
                    let lst = st.pass.get(k);
                    if (!lst) st.pass.set(k, lst = []);
                    lst.push({line: li, at: i});
                }
                if (tk.kind && turn === side) {
                    const target = custom ? st.customMap : st.map;
                    let arr = target.get(k);
                    if (!arr) target.set(k, arr = []);
                    if (!arr.some((x) => x.move === tk.uci && x.name === name)) {      // the same move can belong to several openings: one entry for each
                        arr.push({move: tk.uci, name, kind: tk.kind, n: n || 0});
                        st.entries++;
                    }
                }
                board = applyUci(board, tk.uci);
                turn = other(turn);
            }
            if (!custom) {
                const end = KEY(board, turn);
                st.posSet.add(end);
                if (!st.nameAt.has(end)) st.nameAt.set(end, name);
                let lst = st.pass.get(end);
                if (!lst) st.pass.set(end, lst = []);
                lst.push({line: li, at: toks.length});
                st.parsed.push({side, name, toks});
            }
        }
        function build() {
            const st = {map: new Map(), customMap: new Map(), posSet: new Set(), nameAt: new Map(), pass: new Map(),
                parsed: [], lines: 0, curatedCount: 0, entries: 0, customBuilt: false};
            for (const [side, name, moves] of GAMBIT_DATA) addLine(st, side, name, moves, 0);
            built = st;
        }
        const ensure = () => { if (!built) build(); };
        /** The 10,000 custom moves are loaded only when the Troll Gambit needs them (so the normal book stays fast). */
        function ensureCustom() {
            ensure();
            if (built.customBuilt) return;
            built.customBuilt = true;
            for (const [side, name, moves, n] of CUSTOM_TROLL_DATA) addLine(built, side, name, moves, n);
        }
        const unique = (arr) => {
            const seen = new Set();
            const out = [];
            for (const x of arr) {
                if (seen.has(x.move)) continue;
                seen.add(x.move);
                out.push(x);
            }
            return out;
        };
        return {
            /** The curated book moves for the side to move; mode 1 (Traps) uses only the moves that cost next to nothing, mode 2 (Troll Gambit) all of them.
             *  `pick` = one opening name from names(): only the lines of that opening are used (empty = the whole book). */
            candidates(board, turn, mode, pick) {
                if (!mode) return [];
                ensure();
                let arr = built.map.get(KEY(board, turn)) || [];
                arr = unique(pick ? arr.filter((x) => x.name === pick) : arr);
                return mode >= 2 ? arr : arr.filter((x) => x.kind === 't');
            },
            /** The custom Troll Gambit moves (T:1..T:10000) for this position. n > 0: only the line numbered n; 0: any custom move. */
            customCandidates(board, turn, mode, n) {
                if (!mode) return [];
                ensureCustom();
                let arr = built.customMap.get(KEY(board, turn)) || [];
                if (n > 0) arr = arr.filter((x) => x.n === Number(n));
                return unique(arr);
            },
            /** Every curated opening in the book with the side that plays it, sorted by name: [{name, side: 'w' | 'b'}]. */
            names() {
                ensure();
                const seen = new Set(), out = [];
                for (const [side, name] of GAMBIT_DATA) {
                    if (seen.has(name)) continue;
                    seen.add(name);
                    out.push({name, side});
                }
                return out.sort((a, b) => a.name.localeCompare(b.name));
            },
            /** The curated opening name of this position, or '' when no opening line passes through it. */
            openingName(board, turn) {
                ensure();
                const k = KEY(board, turn);
                const passes = built.pass.get(k);
                if (passes && passes.length > 1) {                       // several book lines pass through here: the most common opening name wins
                    const counts = new Map();
                    for (const p of passes) {
                        const nm = built.parsed[p.line] && built.parsed[p.line].name;
                        if (nm) counts.set(nm, (counts.get(nm) || 0) + 1);
                    }
                    let best = '', bestN = 0;
                    for (const [nm, c] of counts) if (c > bestN || (c === bestN && nm.length > best.length)) { best = nm; bestN = c; }
                    if (best) return best;
                }
                return built.nameAt.get(k) || '';
            },
            isBook(board, turn) {
                ensure();
                return built.posSet.has(KEY(board, turn));
            },
            /**
             * The full move number (1 = the first White move) at which the Troll Gambit (a sharp g/x book move of `mySide`) will
             * start from this position, following the curated book lines that pass through it. 0 = the position is not in the opening book.
             * Live: the enemy's move changes which lines match, so the number is worked out again from the new position.
             * @param mySide the colour the Troll Gambit is played for ('w' or 'b')
             */
            trollStartMove(board, turn, mySide) {
                ensure();
                const passes = built.pass.get(KEY(board, turn));
                if (!passes) return 0;
                let best = 0, fallback = 0;
                for (const {line, at} of passes) {
                    const ln = built.parsed[line];
                    if (mySide && ln.side !== mySide) continue;
                    let found = 0;
                    for (let j = at; j < ln.toks.length; j++) {
                        const kd = ln.toks[j].kind;
                        if (kd === 'g' || kd === 'x') { found = Math.floor(j / 2) + 1; break; }
                    }
                    if (found) {
                        if (!best || found < best) best = found;
                    } else {
                        const here = Math.floor(at / 2) + 1;                         // no sharp move left in this line: the trap is now
                        if (!fallback || here < fallback) fallback = here;
                    }
                }
                return best || fallback || 0;
            },
            /** The custom move numbered n (1..10000). */
            customInfo(n) {
                ensure();
                const row = CUSTOM_TROLL_DATA[Number(n) - 1];
                return row ? {n: Number(n), side: row[0], name: row[1], moves: row[2]} : null;
            },
            customCount() { return CUSTOM_TROLL_DATA.length; },
            stats() {
                ensure();
                const b = built;
                return {
                    lines: GAMBIT_DATA.length + CUSTOM_TROLL_DATA.length,
                    entries: b ? b.entries : 0,
                    positions: b ? b.posSet.size : 0,
                    curated: GAMBIT_DATA.length,
                    custom: CUSTOM_TROLL_DATA.length,
                    customLoaded: !!(b && b.customBuilt)
                };
            }
        };
    })();

    /**
     * Picks a book move when the live engine agrees that it is safe: it must be in the engine's list of lines, at most `tol` worse than
     * the best line, and the position must not be lost. Never when the game is already won or lost, or when the clock is low.
     * @param lines the engine's lines (best first) of this position
     * @returns {move, line, name, kind} or null
     */
    function gambitChoice(board, turn, mode, lines, rnd, pick) {
        const cands = gambits.candidates(board, turn, mode, pick);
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
        enabled: true, side: 'auto', thinkLevel: 2, rating: 'auto', human: false, aggressive: false, fastMate: true, avoidDraws: false, three: true, block: 0, lineShown: true, automove: false, autoDelay: 300,
        gambit: 1, gambitName: '', trollOn: false, trollPick: 0, predict: true, hideArrows: true, review: true, reviewEngine: 'lite', reviewTime: 5, reviewVars: 3, deviceMode: 'auto',
        sound: false, opening: false,
        tablebase: false, danger: false, safeMode: false, openingReplies: false, oppProfile: false, smartClock: false, evalBar: false, premoveHint: false, selfTest: false,
        siteAdapters: true, coachNotes: true,
        hideDebug: true, x: null, y: 60, collapsed: false, features: true, shown: {}
    };
    const THINK_MS = [200, 900, 2500, 7000];
    const THINK_NAMES = ['Instant', 'Fast', 'Normal', 'Deep'];
    const BLOCK_NAMES = ['OFF', 'On', 'Black'];
    const GAMBIT_NAMES = ['OFF', 'Traps', 'Troll Gambit'];
    const RATING_CYCLE = ['auto', '800', '1200', '1600', '2000', '2400'];
    const AUTO_DELAYS = [0, 100, 200, 300, 500, 1000, 1500, 2000, 3000];
    const REVIEW_ENGINES = ['lite', 'full', 'off'];
    const REVIEW_ENGINE_NAMES = {lite: 'Stockfish 19 Lite', full: 'Stockfish 19 (full)', off: 'Engine off'};
    const REVIEW_TIMES = [3, 5, 10, 20, 30, 0];                       // 0 = unlimited (searches to depth 20)
    const REVIEW_VARS = [1, 2, 3, 4, 5];
    const DEVICE_MODES = ['auto', 'pc', 'mobile'];
    const SF_NAME = 'Stockfish 19', SF_FULL_NAME = 'Stockfish 19 (full)', PAT_NAME = 'Patricia 5.1';
    const SF_FILES = [                                                 // unpkg first: jsDelivr refuses the npm stockfish package (over its 150 MB package size limit)
        ['https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-lite-single.js', 'https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-lite-single.wasm'],
        ['https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-lite-single.js', 'https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-lite-single.wasm'],
        ['https://raw.githubusercontent.com/hhhhhahajnzannzj/chess-helper/main/userscript/engines/stockfish-19-lite-single.js', 'https://raw.githubusercontent.com/hhhhhahajnzannzj/chess-helper/main/userscript/engines/stockfish-19-lite-single.wasm']
    ];
    const SF_FULL_FILES = [                                            // the same full Stockfish 19 build chess.com offers (about 95 MB)
        ['https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-single.js', 'https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-single.wasm'],
        ['https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-single.js', 'https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-single.wasm']
    ];
    const REPO = 'hhhhhahajnzannzj/chess-helper';

    const PAT_FILES = [
        'https://raw.githubusercontent.com/' + REPO + '/main/userscript/engines/patricia-5.1.wasm',
        'https://cdn.jsdelivr.net/gh/' + REPO + '@main/userscript/engines/patricia-5.1.wasm',
        'https://raw.githubusercontent.com/' + REPO + '/human-like/userscript/engines/patricia-5.1.wasm',
        'https://cdn.jsdelivr.net/gh/' + REPO + '@human-like/userscript/engines/patricia-5.1.wasm'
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
    if (store.get('trollOn', null) === null && parseTrollStart(store.get('trollStart', '')) > 0) {   // 2.4 and older: a typed "troll:3" means the toggle is ON
        settings.trollOn = true;
        store.set('trollOn', true);
    }
    // Auto move is remembered like every other switch; it starts OFF only on the very first run.
    const save = (k, v) => {
        settings[k] = v;
        store.set(k, v);
    };
    /** "troll:3" (or "3", "troll 3") -> 3; blank or anything else -> 0. Kept only to read an old 2.4 setting (the toggle replaces it). */
    function parseTrollStart(text) {
        const m = /^\s*(?:troll\s*:?\s*)?(\d{1,3})\s*$/i.exec(String(text || ''));
        const n = m ? parseInt(m[1], 10) : 0;
        return n >= 1 && n <= 200 ? n : 0;
    }

    /** The chess website of this page: 'chess.com', 'lichess.org' or 'other' (from the address, or the board's own elements). */
    function detectSiteKind(host, chessComDom, lichessDom) {
        const h = String(host || '').toLowerCase();
        if (/(^|\.)chess\.com$/.test(h) || chessComDom) return 'chess.com';
        if (/(^|\.)lichess\.org$/.test(h) || lichessDom) return 'lichess.org';
        return 'other';
    }
    function siteKind() {
        let cc = false, li = false;
        try { cc = !!document.querySelector('wc-chess-board, chess-board'); } catch (e) { /* no document */ }
        try { li = !!document.querySelector('cg-board, .cg-wrap'); } catch (e) { /* no document */ }
        return detectSiteKind((typeof location !== 'undefined' && location.hostname) || '', cc, li);
    }

    /** "mobile" or "pc": phones and tablets get the mobile layout, computers the PC one. */
    function detectDevice(ua, coarse) {
        const s = String(ua || '');
        if (/Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile|Silk|Kindle|Windows Phone/i.test(s)) return 'mobile';
        if (coarse) return 'mobile';
        return 'pc';
    }
    function deviceKind() {
        if (settings.deviceMode === 'pc' || settings.deviceMode === 'mobile') return settings.deviceMode;
        let coarse = false;
        try {
            coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
                ((navigator.maxTouchPoints || 0) > 1 && /Macintosh/i.test(navigator.userAgent || ''));
        } catch (e) { /* no media query */ }
        return detectDevice((typeof navigator !== 'undefined' && navigator.userAgent) || '', coarse);
    }

    // ====================================================================== the engines (Stockfish 19 and Patricia 5.1 in WebAssembly)
    const unsafeWin = () => (typeof unsafeWindow !== 'undefined' && unsafeWindow) || window;
    const delay = (ms) => new Promise((r) => setTimeout(r, ms));
    const errText = (e) => String((e && (e.message || e.reason || e.type)) || e || 'unknown error').slice(0, 160);

    function gmGet(url, type, onProgress) {
        return new Promise((resolve, reject) => {
            const gm = typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest
                : (typeof GM !== 'undefined' && GM && typeof GM.xmlHttpRequest === 'function' ? GM.xmlHttpRequest : null);
            if (gm) {
                try {
                    gm({
                        method: 'GET', url, responseType: type === 'text' ? 'text' : 'arraybuffer', timeout: 120000,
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
    async function fetchFile(key, urls, type, onProgress) {
        const hit = await idbCache.get(key);
        if (hit && (type === 'text' ? typeof hit === 'string' && hit.length > 1000 : hit.byteLength > 100000)) return hit;
        const errors = [];
        for (const u of urls) {
            try {
                const data = await gmGet(u, type, onProgress);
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
        constructor(label, transport) {
            this.label = label;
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
            await this.setOption('Hash', 64);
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

        /** @param req {fen, movetime, depth, multipv, mate} -> {best, lines:[{multipv, cp, mate, pv, depth}], label} */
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
            const lines = new Map();
            let depthSeen = 0, nodes = 0, nps = 0;
            const t0 = Date.now();
            let lastInfo = 0;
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
                        depthSeen = Math.max(depthSeen, info.depth);
                        const mn = /\bnodes (\d+)/.exec(l), mp = /\bnps (\d+)/.exec(l);
                        if (mn && info.multipv === 1) nodes = Number(mn[1]);
                        if (mp && info.multipv === 1) nps = Number(mp[1]);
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
                const goCmd = req.mate ? 'go mate ' + req.mate : (req.depth ? 'go depth ' + Math.max(1, Math.min(60, Math.round(req.depth))) : 'go movetime ' + Math.max(10, Math.round(req.movetime || 1000)));
                this.t.post(goCmd);
                const guard = req.depth ? 900000 : ((req.movetime || 1000) + 12000);
                const best = await Promise.race([done, delay(guard).then(() => { throw new Error('the engine did not finish'); })]);
                let list = Array.from(lines.values()).sort((a, b) => a.multipv - b.multipv);
                const seenMove = new Set();
                list = list.filter((x) => { if (!x.move || seenMove.has(x.move)) return false; seenMove.add(x.move); return true; });       // the same move is never listed twice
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

    /** Stockfish 19 (single thread) from unpkg/jsDelivr inside a Web Worker: the lite build (about 2 MB) or the full build (about 95 MB). */
    async function startStockfishFiles(note, label, files, keys, sizeText) {
        const errors = [];
        note('Downloading ' + label + ' (' + sizeText + ')...');
        let js, wasm;
        const dl = [];
        for (const [jsUrl, wasmUrl] of files) {
            try {
                js = await fetchFile(keys[0], [jsUrl], 'text');
                wasm = await fetchFile(keys[1], [wasmUrl], 'bin', (p) => note('Downloading ' + label + '... ' + Math.round(p * 100) + ' %'));
                break;
            } catch (e) { dl.push(errText(e)); }
        }
        if (!js || !wasm) throw new Error(dl.join(' | '));
        const wasmUrl = URL.createObjectURL(new Blob([wasm], {type: 'application/wasm'}));
        const jsUrl = URL.createObjectURL(new Blob([js], {type: 'text/javascript'})) + '#' + encodeURIComponent(wasmUrl);
        for (const how of ['script', 'page']) {
            let w = null;
            try {
                note('Starting ' + label + ' (' + how + ' worker)...');
                w = await makeWorker(jsUrl, how);
                const eng = new UciEngine(label, workerTransport(w));
                await Promise.race([workerAlive(w, 25000).then(() => new Promise(() => {})), eng.init()]);
                eng.mode = how + ' worker';
                return eng;
            } catch (e) {
                errors.push(how + ' worker: ' + errText(e));
                try { if (w) w.terminate(); } catch (e2) { /* closed */ }
            }
        }
        throw new Error(errors.join(' | '));
    }
    const startStockfish = (note) => startStockfishFiles(note, SF_NAME, SF_FILES, ['sf19.js', 'sf19.wasm'], '2 MB');
    const startStockfishFull = (note) => startStockfishFiles(note, SF_FULL_NAME, SF_FULL_FILES, ['sf19full.js', 'sf19full.wasm'], '95 MB');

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
        sfFull: {state: 'idle', engine: null, error: '', note: '', promise: null},
        pat: {state: 'idle', engine: null, error: '', note: '', promise: null},
        cloud: new CloudEngine(),
        onChange() {},
        get(kind) {
            const slot = this[kind];
            if (slot.promise) return slot.promise;
            slot.state = 'loading';
            const note = (n) => { slot.note = n; this.onChange(); };
            slot.promise = (kind === 'sf' ? startStockfish(note) : kind === 'sfFull' ? startStockfishFull(note) : startPatricia(note)).then((eng) => {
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
        let rawT = thinkTime(THINK_MS[Math.max(0, Math.min(THINK_MS.length - 1, o.think))], o.timeLeft);
        if (o.smartClock) {
            let critical = false;
            try { critical = dangerTags(board, ctx.turn, {}).danger; } catch (e) { critical = false; }
            rawT = smartClockMs(rawT, o.timeLeft, {critical});
        }
        // Auto move ON with a chosen delay: the search is fitted inside that delay, so the move is played at the chosen speed
        // (the aggressive path runs two searches in a row, the Human-Like path one and a half, so they share the budget).
        let T = rawT;
        if (o.autoGuard > 0) {
            const share = o.aggressive ? 0.62 : (o.human ? 0.54 : 1);
            T = Math.max(50, Math.min(rawT, Math.floor(o.autoGuard * share)));
        }
        const human = o.human && !low;
        const elo = human ? o.elo : 0;
        // Troll Gambit toggle ON: the Troll Gambit book line is played (even with Traps and gambits OFF). The window's top box
        // shows the move number where the sharp gambit of the book line starts (gambits.trollStartMove).
        const trollOn = !!o.trollOn && !low;
        const trail = [];
        const sink = {};                                                     // the lines and the numbers (depth, nodes...) of the main analysis
        const rq = (r) => Object.assign({cancelled: ctx.cancelled, onInfo: ctx.onInfo}, r);
        const done = (move, kind, note, line, extra) => Object.assign({move, kind, note, cp: line ? line.cp : null, mate: line ? line.mate : null, pv: line && line.pv ? line.pv : null, accuracy: null, trail,
            lines: sink.lines || null, info: sink.info || null}, extra || {});

        // ---- Aggressive (Patricia 5.1): her attacking move, when Stockfish agrees it is safe; otherwise a healthy check; otherwise the best move
        if (o.aggressive && !human && !trollOn) {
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
                sf = await runEngines(pat ? ['sf'] : ['sf', 'cloud'], rq({fen: ctx.fen, movetime: T, multipv: Math.max(8, o.three && !low ? 64 : 0)}), trail, sink);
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
        let bookMode = trollOn ? 2 : o.gambit;
        if (!trollOn && o.oppProfile && o.oppStyle) {                                   // opponent profile: traps vs solid moves
            if (o.oppStyle === 'traps') bookMode = 2;
            else if (o.oppStyle === 'solid') bookMode = 0;
        }
        let bookCands = (bookMode && !low) ? gambits.candidates(board, ctx.turn, bookMode, o.gambitName) : [];
        // Troll Gambit ON + a custom move number typed in the T: box: play that custom move (T:N) when the board follows its line;
        // when the opponent left that line, the curated book (or any custom move) follows as the fallback.
        const customPick = trollOn && !low ? (Number(o.trollPick) || 0) : 0;
        if (customPick) {
            const cp = gambits.customCandidates(board, ctx.turn, 2, customPick);
            if (cp.length) bookCands = cp;
        }
        if (trollOn && !low && !bookCands.length) bookCands = gambits.customCandidates(board, ctx.turn, 2, 0);
        // with Best / Mid / Worst boxes ON, the same search asks for every legal move (multipv 64): the three boxes then come
        // back together with the best move (no second "rank" search that lags behind).
        const multipv = Math.max(bookCands.length ? 12 : 0, human ? 8 : (low ? 1 : (o.avoidDraws ? 4 : 3)), o.three && !low ? 64 : 0);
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
                const wide = await runEngines(['sf', 'pat'], rq({fen: ctx.fen, movetime: Math.round(T * 0.7), multipv: Math.max(20, o.three && !low ? 64 : 0)}), trail, sink);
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
        if (o.safeMode && !mateC) {                                                      // Safe-Move mode: when ahead, lowest risk, never a trick
            const sp = safePick(lines, bookCands);
            if (sp) return done(sp.move, 'best', sp.note, sp.line, {engine: got.engine});
        }
        if (trollOn && bookCands.length && !mateC) {                                       // the Troll Gambit box is active: play the trap line from the book
            const legal = bookCands.filter((c) => { const m = parseUci(c.move); return m && board[m.from] !== '.' && colorOf(board[m.from]) === ctx.turn; });
            if (legal.length) {
                const withLine = legal.map((c) => ({c, l: lines.find((x) => x.move === c.move)})).filter((x) => x.l && lineScore(x.l) > -MATE_SCORE + 200);
                const pool = withLine.length ? withLine : legal.map((c) => ({c, l: lines[0]}));
                const hit = pool[Math.floor(rnd() * pool.length)];
                return done(hit.c.move, 'gambit', 'Troll Gambit: ' + hit.c.name + ' — the trap line is on the board',
                    hit.l, {engine: got.engine, book: hit.c.name});
            }
        }
        if (bookCands.length && !mateC) {                                                  // a trap or a gambit from the book, when the live engine agrees it is safe
            const bk = gambitChoice(board, ctx.turn, bookMode, lines, rnd, o.gambitName);
            if (bk) {
                const same = lines[0] && lines[0].move === bk.move;                  // the book move is also the engine's first choice: nothing risky about it
                const what = same ? 'Book move' : (bk.kind === 't' ? 'Trap' : (bookMode >= 2 ? 'Troll Gambit' : 'Gambit'));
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


    // ====================================================================== game review ("Game Review"): every move rated like chess.com's Game Review
    // The 11 classes of chess.com's new Game Review (the new one is Tricky: a move that is not the engine's first choice but a trap).
    const REVIEW_CLASSES = ['brilliant', 'great', 'tricky', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];
    const REVIEW_LABELS = {brilliant: 'Brilliant', great: 'Great', tricky: 'Tricky', best: 'Best', excellent: 'Excellent', good: 'Good', book: 'Book', inaccuracy: 'Inaccuracy', mistake: 'Mistake', miss: 'Miss', blunder: 'Blunder'};
    /** The colours of the review icons (the same ones chess.com uses) and of the three move colours on the board. */
    const REVIEW_COLORS = {brilliant: '#26c2a3', great: '#749bbf', tricky: '#8d6ee8', best: '#81b64c', excellent: '#81b64c', good: '#95b776', book: '#d5a47d', inaccuracy: '#f7c631', mistake: '#ffa459', miss: '#ff7769', blunder: '#fa412d'};
    const MOVE_COLORS = {best: '#22a7ff', mid: '#f5c518', worst: '#ff4d5e'};
    const REVIEW_MARKS = {brilliant: '!!', great: '!', tricky: '!?', best: '★', excellent: '👍', good: '✓', book: '📖', inaccuracy: '?!', mistake: '?', miss: '✕', blunder: '??'};

    /**
     * Rates one move with the public Expected-Points rules (ΔE = win% lost, 0..100 for the side that moved).
     * Best ΔE≈0; Excellent <=2; Good <=5; Inaccuracy <=10; Mistake <=20; Blunder >20.
     * Brilliant = sound sacrifice, best/near-best, not losing, not already completely winning.
     * Great = only move (2nd best >= 10 win% worse). Miss = missed mate or failed to punish the opponent's Mistake/Blunder.
     * Tricky is our extra 11th label (a small-loss trap that leaves the opponent only one good reply).
     * @param i {winBefore, winAfter, playedIsBest, secondWin, sacrifice, afterSpread, missedMate, missedPunish}
     */
    function classifyMove(i) {
        const loss = Math.max(0, i.winBefore - i.winAfter);
        if (i.playedIsBest || loss <= 2) {
            if (i.sacrifice && i.winAfter >= 50 && i.winBefore < 90) return 'brilliant';
            if (i.secondWin !== null && i.secondWin !== undefined && i.winBefore - i.secondWin >= 10 && i.winBefore < 97) return 'great';
            if (i.playedIsBest || loss <= 0.5) return 'best';
            if (i.missedMate && i.winAfter >= 50) return 'miss';
            if (i.afterSpread !== null && i.afterSpread !== undefined && i.afterSpread >= 12 && loss <= 6 && i.winAfter >= 35) return 'tricky';
            return 'excellent';
        }
        if (i.missedMate && loss <= 10 && i.winAfter >= 50) return 'miss';
        if (i.afterSpread !== null && i.afterSpread !== undefined && i.afterSpread >= 12 && loss <= 6 && i.winAfter >= 35) return 'tricky';
        if (i.missedPunish && loss > 5 && loss <= 20 && i.winAfter >= 45) return 'miss';
        if (loss <= 5) return 'good';
        if (loss <= 10) return 'inaccuracy';
        if (loss <= 20) return 'mistake';
        return 'blunder';
    }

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

    /**
     * Reviews a whole game.
     * @param game       {positions: [{fen, board, turn}], moves: [uci]} (moves[i] leads from positions[i] to positions[i + 1])
     * @param analyzeFn  async (fen, multipv, movetime) -> {lines:[{cp, mate, move, pv}]} (scores for the side to move) or {over: 'mate'|'stalemate'}
     * @param opts       {movetime, totalMs (whole-game time budget; when set, every position gets a share of what is left, so the
     *                    review ends within it), depth, variations (number of lines, 1..5, like chess.com's "Number of variations"),
     *                    onProgress(done, total), cancel(), cached(pos) -> an earlier evaluation or null, isBook(pos, ply)}
     */
    async function reviewGame(game, analyzeFn, opts) {
        const o = opts || {};
        const n = game.moves.length;
        const variations = Math.max(1, Math.min(5, o.variations || 2));
        const spreadOf = (lines) => (lines && lines.length >= 2 ? Math.max(0, winPct(lineScore(lines[0])) - winPct(lineScore(lines[1]))) : null);
        const totalMs = o.totalMs && o.totalMs > 0 ? o.totalMs : 0;
        const t0 = Date.now();
        const cachedOf = (pos) => (o.cached ? o.cached(pos) : null);
        let todo = 0;                                                       // positions that still need a search (for sharing the budget)
        if (totalMs) for (let i = 0; i <= n; i++) if (!cachedOf(game.positions[i])) todo++;
        const ev = [];                                                      // evaluation of every position (index 0..n)
        for (let i = 0; i <= n; i++) {
            if (o.cancel && o.cancel()) throw new Error('cancelled');
            const pos = game.positions[i];
            const hit = cachedOf(pos);                                      // a position that was searched deeply while playing is not searched again
            if (hit) {
                ev.push({over: null, win: hit.win, cp: hit.cp, mate: hit.mate, best: hit.best, second: hit.second, pv: hit.pv || [], lines: hit.lines || (hit.best ? [{move: hit.best, cp: hit.cp, mate: hit.mate, pv: hit.pv || []}] : []), spread: hit.spread === undefined ? null : hit.spread, depth: hit.depth || 0});
                if (o.onProgress) o.onProgress(i + 1, n + 1);
                continue;
            }
            let ms = o.movetime || 300;
            if (totalMs) {
                const left = totalMs - (Date.now() - t0);
                ms = Math.max(10, Math.floor(left / Math.max(1, todo)));
                todo--;
            }
            const r = await analyzeFn(pos.fen, Math.max(variations, 2), ms, pos, o.depth || 0);
            if (r && r.over) {
                ev.push({over: r.over, win: r.over === 'mate' ? 0 : 50, best: null, second: null, pv: [], lines: [], spread: null, depth: 0});
            } else {
                const lines = (r && r.lines) || [];
                const l0 = lines[0], l1 = lines[1];
                ev.push({
                    over: null, win: l0 ? winPct(lineScore(l0)) : 50, cp: l0 ? l0.cp : null, mate: l0 ? l0.mate : null,
                    best: l0 ? l0.move : null, second: l1 ? winPct(lineScore(l1)) : null, pv: l0 && l0.pv ? l0.pv.slice(0, 6) : [],
                    lines: lines.slice(0, variations).map((l) => ({move: l.move, cp: l.cp, mate: l.mate, pv: (l.pv || []).slice(0, 6)})),
                    spread: spreadOf(lines), depth: (r && r.depth) || o.depth || 0
                });
            }
            if (o.onProgress) o.onProgress(i + 1, n + 1);
        }
        const plies = [];
        const counts = {w: {}, b: {}};
        for (const c of REVIEW_CLASSES) counts.w[c] = counts.b[c] = 0;
        const whiteWinOf = (e, idx) => {
            const t = game.positions[idx].turn;
            if (!e) return 50;
            if (e.over) return e.over === 'mate' ? (t === 'b' ? 100 : 0) : 50;
            return t === 'w' ? e.win : 100 - e.win;
        };
        const whiteWins = ev.map((e, idx) => whiteWinOf(e, idx));
        for (let i = 0; i < n; i++) {
            const mover = game.positions[i].turn;
            const before = ev[i], after = ev[i + 1];
            const winBefore = before.win;
            const winAfter = after.over === 'mate' ? 100 : (after.over === 'stalemate' ? 50 : 100 - after.win);       // the next position is scored for the other side
            const played = game.moves[i];
            let sacrifice = false;
            if (i + 2 <= n) {                                                // material of the mover compared with the other side, before and after the reply
                const b0 = game.positions[i].board, b2 = game.positions[i + 2].board, opp = mover === 'w' ? 'b' : 'w';
                const d0 = materialOf(b0, mover) - materialOf(b0, opp), d2 = materialOf(b2, mover) - materialOf(b2, opp);
                sacrifice = d0 - d2 >= 2 && winAfter >= winBefore - 3;
            }
            const loss = Math.max(0, winBefore - winAfter);
            const hadMate = before.mate !== null && before.mate !== undefined && before.mate > 0 ? before.mate : null;
            const oppMate = after.mate !== null && after.mate !== undefined && after.mate > 0 ? after.mate : null;
            const mateForMoverAfter = after.over === 'mate' || (after.mate !== null && after.mate !== undefined && after.mate < 0);
            const missedMate = hadMate !== null && !mateForMoverAfter;
            const prevOppCls = i > 0 ? plies[i - 1].cls : null;
            const missedPunish = prevOppCls === 'mistake' || prevOppCls === 'blunder' || prevOppCls === 'miss';
            let cls = classifyMove({winBefore, winAfter, playedIsBest: before.best === played, secondWin: before.second, sacrifice, afterSpread: after.spread, missedMate, missedPunish});
            if (o.isBook && o.isBook(game.positions[i + 1], i + 1) && loss <= 8) cls = 'book';
            const acc = cls === 'book' ? null : moveAccuracy(loss);        // Book moves are excluded from accuracy (both per-move and per-game)
            counts[mover][cls]++;
            plies.push({n: i + 1, index: i, mover, move: played, fen: game.positions[i].fen, board: game.positions[i].board, best: before.best, pv: before.pv, lines: before.lines || [],
                winBefore, winAfter, loss, cls, accuracy: acc, cp: before.cp, mate: before.mate, hadMate, oppMate, sacrifice});
        }
        const accuracy = {
            w: computeGameAccuracy(plies.filter((p) => p.mover === 'w'), whiteWins),
            b: computeGameAccuracy(plies.filter((p) => p.mover === 'b'), whiteWins)
        };
        const rating = {w: accuracy.w === null ? null : ratingFromAccuracy(accuracy.w), b: accuracy.b === null ? null : ratingFromAccuracy(accuracy.b)};

        return {plies, accuracy, counts, rating, final: game.positions[n], finalOver: ev[n].over, evs: ev, positions: game.positions};
    }
    // ====================================================================== exact Auto move timing and small helpers
    /**
     * How long the Auto move still has to wait. The delay the person chose is the exact time from the moment the new position
     * appeared on the board (so it includes the search and the board check, never more): no random or Human-Like extra wait.
     */
    function autoWaitMs(delayMs, elapsedMs) {
        const d = Math.max(0, Number(delayMs) || 0);
        const e = Math.max(0, Number(elapsedMs) || 0);
        return Math.max(0, Math.round(d - e));
    }
    /** The engine search budget that fits inside the chosen Auto move delay (0 = no cap). */
    function autoThinkBudget(delayMs, elapsedMs) {
        const d = Number(delayMs) || 0;
        if (!(d > 0)) return 0;
        return Math.max(60, Math.round(d - Math.max(0, Number(elapsedMs) || 0)) - 30);
    }
    /** The number typed in the T: box: "T:123", "123", "troll 123" -> 1..10000; blank or anything else -> 0 (auto). */
    function parseTrollPick(text) {
        const m = /^\s*(?:t\s*:?\s*|troll\s*:?\s*)?(\d{1,5})\s*$/i.exec(String(text || ''));
        const n = m ? parseInt(m[1], 10) : 0;
        return n >= 1 && n <= 10000 ? n : 0;
    }
    const CORE = {START_BOARD, idx, fileOf, rankOf, sqName, sqFromName, colorOf, other, sameBoard, kingAttacked, moverOf, moverFromLast, boardIsSane,
        PositionTracker, inferMove, materialOf, boardToFen, parseClockText, parseRatingText, variantFromText, variantFromBoard, classifyResultText, parseUci, describeMove, evalText, parseInfo, applyUci, naturalness,
        winPct, moveAccuracy, lossCap, safeLimits, thinkTime, blurOf, sigmaOf, humanPick, strengthPick, Meter, lineScore, ACC, MATE_SCORE,
        humanEloFor, effectiveElo, parseTrollStart, parseTrollPick, autoWaitMs, autoThinkBudget, detectDevice, detectSiteKind,
        pieceCount, boardFromFen, tablebaseText, tablebaseLookup, attacksSquare, attackersOf, pinnedToKing, dangerTags, safePick,
        shortMove, topReplies, openingLineText, opponentProfile, smartClockMs, evalBarModel, sameBestReply, premoveHintText, selfTestReport,
        runAdapters, SITE_ADAPTERS, readChessCom, readLichess, readGeneric, readBoard, coachNote, pvLineText, volatilityWeight, computeGameAccuracy, openingEco,
        gambits, gambitChoice, GAMBIT_DATA, CUSTOM_TROLL_DATA, reviewGame, classifyMove, ratingFromAccuracy, REVIEW_CLASSES, REVIEW_LABELS, REVIEW_MARKS, REVIEW_COLORS, MOVE_COLORS, pieceFromText, autoPolicy, makePatricia, UciEngine, decide, Engines, givesCheck, setSettings: (o) => Object.assign(settings, o), settings};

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
    /**
     * Draws the icon of a move class into `parent`, centred on cx, cy with the radius r.
     * The chess.com Game Review badges are flat coloured circles with a bold white glyph (no outline): the new Tricky one is
     * the purple "!?" disc, the same set shown in the 9388.jpg screenshot.
     */
    function drawBadge(parent, cls, cx, cy, r) {
        const col = REVIEW_COLORS[cls] || '#888';
        const g = svgEl('g', {'data-badge': cls}, parent);
        svgEl('circle', {cx, cy, r, fill: col}, g);
        const u = r / 10;                                                 // the sign is drawn in a 20 x 20 box around the centre
        const t = (txt, size) => {
            const e = svgEl('text', {x: cx, y: cy + size * 0.36, 'text-anchor': 'middle', 'font-size': size, 'font-weight': 800, 'font-family': 'system-ui,Arial,sans-serif', fill: '#fff'}, g);
            e.textContent = txt;
        };
        const path = (d, sc) => svgEl('path', {d, fill: '#fff', transform: 'translate(' + (cx - 12 * sc) + ',' + (cy - 12 * sc) + ') scale(' + sc + ')'}, g);
        switch (cls) {
            case 'brilliant': t('!!', u * 11); break;
            case 'great': t('!', u * 13); break;
            case 'tricky': t('!?', u * 10.5); break;                      // the new chess.com classification: a trap move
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
        let lastRect = null;
        const bar = document.createElement('div');
        bar.setAttribute('data-evalbar', '1');
        bar.style.cssText = 'position:fixed;width:14px;border-radius:3px;overflow:hidden;background:#1b1b1b;border:1px solid #cfd6e6;z-index:2147483000;pointer-events:none;display:none;box-sizing:border-box';
        const barFill = document.createElement('div');
        barFill.style.cssText = 'position:absolute;left:0;right:0;bottom:0;background:#f4f4f4;height:50%';
        const barLabel = document.createElement('div');
        barLabel.style.cssText = 'position:absolute;left:0;right:0;bottom:2px;text-align:center;font:800 9px/1 system-ui,Arial,sans-serif;color:#111;text-shadow:0 0 2px #fff';
        bar.appendChild(barFill);
        bar.appendChild(barLabel);
        const dangerEl = document.createElement('div');
        dangerEl.setAttribute('data-danger', '1');
        dangerEl.style.cssText = 'position:fixed;background:#d32f2f;color:#fff;font:800 12px/1.2 system-ui,Arial,sans-serif;padding:4px 8px;border-radius:6px;z-index:2147483001;pointer-events:none;display:none;box-shadow:0 2px 8px rgba(0,0,0,.4)';
        dangerEl.textContent = 'Danger';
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
            if (m.label) {                                  // the label: a dark box on top of the destination square, big enough to read
                const py0 = Math.min(Math.max(ty + 0.02 + stacked * 0.44, 0.02), 7.52);
                const g = svgEl('g', {'data-pill': m.kind}, svg);
                svgEl('rect', {x: tx + 0.03, y: py0, width: 0.94, height: m.sub ? 0.42 : 0.3, rx: 0.08, fill: '#0b0f16', 'fill-opacity': 0.94, stroke: col, 'stroke-width': 0.045}, g);
                const t1 = svgEl('text', {x: tx + 0.5, y: py0 + 0.24, 'text-anchor': 'middle', 'font-size': 0.25, 'font-weight': 800, 'font-family': 'system-ui,Arial,sans-serif', fill: col}, g);
                t1.textContent = m.label;
                if (m.sub) {
                    const t2 = svgEl('text', {x: tx + 0.5, y: py0 + 0.38, 'text-anchor': 'middle', 'font-size': 0.115, 'font-weight': 700, 'font-family': 'system-ui,Arial,sans-serif', fill: '#e6ebf5'}, g);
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
                drawBadge(svg, b.cls, x + 0.83, y + 0.17, 0.19);
            }
        }
        function place() {
            if (!state || !state.el.isConnected) {
                host.style.width = host.style.height = '0';
                if (!lastRect) { bar.style.display = 'none'; dangerEl.style.display = 'none'; }
                else positionExtras(lastRect);
                return;
            }
            const r = state.el.getBoundingClientRect();
            lastRect = {left: r.left, top: r.top, width: r.width, height: r.height};
            host.style.left = r.left + 'px';
            host.style.top = r.top + 'px';
            host.style.width = r.width + 'px';
            host.style.height = r.height + 'px';
            positionExtras(lastRect);
        }
        function positionExtras(r) {
            bar.style.left = (r.left - 22) + 'px';
            bar.style.top = r.top + 'px';
            bar.style.height = r.height + 'px';
            dangerEl.style.left = r.left + 'px';
            dangerEl.style.top = Math.max(0, r.top - 28) + 'px';
        }
        let raf = 0;
        function loop() {
            place();
            raf = state ? requestAnimationFrame(loop) : 0;
        }
        const start = () => {
            if (!host.isConnected) document.documentElement.appendChild(host);
            if (!bar.isConnected) document.documentElement.appendChild(bar);
            if (!dangerEl.isConnected) document.documentElement.appendChild(dangerEl);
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
                dangerEl.style.display = 'none';
                bar.style.display = 'none';
                place();
            },
            /** Red "Danger" tag above the board (text from dangerTags().text). */
            setDanger(text) {
                if (!text) { dangerEl.style.display = 'none'; return; }
                if (!dangerEl.isConnected) document.documentElement.appendChild(dangerEl);
                dangerEl.textContent = text.length > 70 ? text.slice(0, 67) + '…' : text;
                dangerEl.style.display = 'block';
                if (lastRect) positionExtras(lastRect);
            },
            /** Live eval bar beside the board with a mate counter label. */
            setEvalBar(model) {
                if (!model) { bar.style.display = 'none'; return; }
                if (!bar.isConnected) document.documentElement.appendChild(bar);
                barFill.style.height = Math.max(0, Math.min(100, model.whitePct)) + '%';
                barLabel.textContent = model.label || '';
                barLabel.style.color = model.whitePct >= 50 ? '#111' : '#fff';
                barLabel.style.textShadow = model.whitePct >= 50 ? '0 0 2px #fff' : '0 0 2px #000';
                barLabel.style.bottom = model.whitePct >= 50 ? '2px' : 'auto';
                barLabel.style.top = model.whitePct >= 50 ? 'auto' : '2px';
                bar.style.display = 'block';
                if (lastRect) positionExtras(lastRect);
            },
            evalBarShown: () => bar.style.display === 'block',
            dangerShown: () => dangerEl.style.display === 'block',
            shown: () => !!state && state.moves.length > 0,
            badgeShown: () => !!state && state.badges.length > 0
        };
    })();

    // ====================================================================== Auto move: plays the suggested move on the page by itself (opt-in, remembered across pages)
    // It works on every page where the helper finds a board (no page restriction). The website is detected first (chess.com,
    // lichess.org or another chess site) because each site handles input differently:
    //   - chess.com: the board's own game object (wc-chess-board.game.move) first; then the board's pointerdown/pointerup at the
    //     square centres (the way the site itself reads a click); then mouse / pointer / touch events.
    //   - lichess.org: the board (Chessground) refuses every event a script makes (its input starts with "if (!e.isTrusted) return"),
    //     so the move goes through the page's own connection first (the WebSocket JSON message {"t":"move","d":{"u":...}} that the
    //     page itself sends), then through a socket object on the page, then clicks as a last try.
    //   - other sites: mouse click, board click, drag, touch tap, with full pointer / mouse / touch event sequences.
    // After every try it looks at the board again and only counts the move as played when the board really changed. One move is
    // never sent twice.
    const automove = (() => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const T0 = Date.now();
        const logLines = [];
        /** One line of the Auto move log (shown in the helper window when "Hide debug" is off, and in the browser console as "debug"). */
        const alog = (m) => {
            logLines.push(((Date.now() - T0) / 1000).toFixed(1) + 's ' + m);
            if (logLines.length > 60) logLines.shift();
            try { console.debug('[Chess Helper] auto move: ' + m); } catch (e) { /* no console */ }
        };
        let busy = false;
        let lastTry = {key: '', t: 0};

        // ---- is this page one where Auto move may play? (autoPolicy: never in a game against a person)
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

        // ---- capture the page's WebSocket objects (document-start): Lichess moves are sent as JSON on its own socket.
        // It is the page's real WebSocket (wrapped transparently: prototype and statics are kept), so everything else works as before.
        const WS_HOOK = (() => {
            try {
                const W = unsafeWin();
                if (!W || W.__chhWsHook) return W ? W.__chhWsHook : null;
                const Orig = W.WebSocket;
                if (!Orig) return null;
                const list = [];
                const Patched = function (url, protocols) {
                    const ws = protocols === undefined ? new Orig(url) : new Orig(url, protocols);
                    list.push({ws, url: String(url || (ws && ws.url) || '')});
                    if (list.length > 24) list.shift();
                    return ws;
                };
                Patched.prototype = Orig.prototype;
                for (const k of ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED']) { try { Patched[k] = Orig[k]; } catch (e) { /* static */ } }
                W.WebSocket = Patched;
                const hook = {list, orig: Orig};
                W.__chhWsHook = hook;
                return hook;
            } catch (e) { return null; }
        })();
        const wsHook = () => {
            try { const W = unsafeWin(); return (W && W.__chhWsHook) || WS_HOOK; } catch (e) { return WS_HOOK; }
        };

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

        // ---- the events a real mouse / finger makes: pointer + mouse (+ touch), with every field a board may look at
        function mouseInit(x, y, buttons, extra) {
            return Object.assign({bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: x, screenY: y,
                pageX: x + (window.scrollX || 0), pageY: y + (window.scrollY || 0), button: 0, buttons}, extra || {});
        }
        function addOffsets(ev, target, x, y) {
            try {
                const r = target && target.getBoundingClientRect ? target.getBoundingClientRect() : null;
                const ox = r ? x - r.left : x, oy = r ? y - r.top : y;
                if (Object.defineProperty) { Object.defineProperty(ev, 'offsetX', {value: ox}); Object.defineProperty(ev, 'offsetY', {value: oy}); }
            } catch (e) { /* offsets are a bonus */ }
        }
        function fireMouse(target, type, x, y, buttons) {
            const ev = new MouseEvent(type, mouseInit(x, y, buttons, type === 'click' || type === 'dblclick' ? {detail: 1} : {}));
            addOffsets(ev, target, x, y);
            target.dispatchEvent(ev);
        }
        function firePointer(target, type, x, y, buttons, ptype) {
            if (typeof PointerEvent !== 'function') return;
            const ev = new PointerEvent(type, mouseInit(x, y, buttons, {pointerId: 1, pointerType: ptype || 'mouse', isPrimary: true, width: 1, height: 1,
                pressure: buttons ? 0.5 : 0, button: type === 'pointermove' ? -1 : 0}));
            addOffsets(ev, target, x, y);
            target.dispatchEvent(ev);
        }
        const hover = (t, x, y) => {
            firePointer(t, 'pointerover', x, y, 0); firePointer(t, 'pointerenter', x, y, 0);
            fireMouse(t, 'mouseover', x, y, 0); fireMouse(t, 'mouseenter', x, y, 0);
            firePointer(t, 'pointermove', x, y, 0); fireMouse(t, 'mousemove', x, y, 0);
        };
        const down = (t, x, y) => { firePointer(t, 'pointerdown', x, y, 1); fireMouse(t, 'mousedown', x, y, 1); };
        const up = (t, x, y) => {
            firePointer(t, 'pointerup', x, y, 0);
            fireMouse(t, 'mouseup', x, y, 0);
            // some boards listen on the document or the window instead of the square itself
            try { document.dispatchEvent(new PointerEvent('pointerup', mouseInit(x, y, 0, {pointerId: 1, pointerType: 'mouse', isPrimary: true}))); } catch (e) { /* no PointerEvent */ }
            document.dispatchEvent(new MouseEvent('mouseup', mouseInit(x, y, 0)));
        };
        const move = (t, x, y, buttons) => { firePointer(t, 'pointermove', x, y, buttons); fireMouse(t, 'mousemove', x, y, buttons); };

        async function clickOn(t, pt) {
            if (!t) return false;
            hover(t, pt.x, pt.y);
            down(t, pt.x, pt.y);
            await sleep(40 + Math.random() * 40);
            up(t, pt.x, pt.y);
            fireMouse(t, 'click', pt.x, pt.y, 0);
            return true;
        }
        async function clickAt(pt, avoid) {
            return clickOn(targetAt(pt.x, pt.y, avoid), pt);
        }
        async function boardClickAt(pt, boardEl) {
            return clickOn(boardEl, pt);
        }

        async function dragAt(a, b, avoid, boardEl) {
            const t1 = boardEl ? boardEl : playerTarget(a, avoid, boardEl);
            if (!t1) return false;
            hover(t1, a.x, a.y);
            down(t1, a.x, a.y);
            await sleep(60);
            const steps = 6;
            for (let i = 1; i <= steps; i++) {
                const x = a.x + (b.x - a.x) * i / steps, y = a.y + (b.y - a.y) * i / steps;
                const t = boardEl ? boardEl : (playerTarget({x, y}, avoid, boardEl) || t1);
                move(t, x, y, 1);
                try { document.dispatchEvent(new PointerEvent('pointermove', mouseInit(x, y, 1, {pointerId: 1, pointerType: 'mouse', isPrimary: true}))); } catch (e) { /* no PointerEvent */ }
                document.dispatchEvent(new MouseEvent('mousemove', mouseInit(x, y, 1)));        // pages that listen on the document (chessground)
                await sleep(25);
            }
            const t2 = boardEl ? boardEl : (playerTarget(b, avoid, boardEl) || t1);
            up(t2, b.x, b.y);
            try { document.dispatchEvent(new PointerEvent('pointerup', mouseInit(b.x, b.y, 0, {pointerId: 1, pointerType: 'mouse', isPrimary: true}))); } catch (e) { /* no PointerEvent */ }
            document.dispatchEvent(new MouseEvent('mouseup', mouseInit(b.x, b.y, 0)));
            return true;
        }

        function touchPoint(t, x, y) {
            return new Touch({identifier: 7, target: t, clientX: x, clientY: y, pageX: x + window.scrollX, pageY: y + window.scrollY, screenX: x, screenY: y});
        }
        async function tapOn(t, pt) {
            if (!t || typeof Touch !== 'function' || typeof TouchEvent !== 'function') return false;
            const tp = touchPoint(t, pt.x, pt.y);
            const init = (touches, changed) => ({bubbles: true, cancelable: true, composed: true, view: window, touches, targetTouches: touches, changedTouches: changed});
            hover(t, pt.x, pt.y);
            t.dispatchEvent(new TouchEvent('touchstart', init([tp], [tp])));
            firePointer(t, 'pointerdown', pt.x, pt.y, 1, 'touch');
            await sleep(50);
            t.dispatchEvent(new TouchEvent('touchend', init([], [tp])));
            try { document.dispatchEvent(new TouchEvent('touchend', init([], [tp]))); } catch (e) { /* no touch here */ }
            firePointer(t, 'pointerup', pt.x, pt.y, 0, 'touch');
            return true;
        }
        async function tapAt(pt, avoid) {
            return tapOn(targetAt(pt.x, pt.y, avoid), pt);
        }

        /** Like targetAt, but with a board element as the fallback when a square's own element is missing. */
        function playerTarget(pt, avoid, boardEl) {
            return targetAt(pt.x, pt.y, avoid) || boardEl || null;
        }

        // ---- site-specific ways to move a piece ---------------------------------------------------------------
        // chess.com: the board element is a web component with its own game object (game.move); when that is missing the site
        // reads pointerdown / pointerup on the board element at the square coordinates (the same events its own input handler uses).
        function chessComGame(rd) {
            const els = [];
            if (rd && rd.el) els.push(rd.el);
            try { for (const e of document.querySelectorAll('wc-chess-board, chess-board')) els.push(e); } catch (e) { /* no board element */ }
            for (const el0 of els) {
                let el = el0;
                for (let k = 0; k < 2 && el; k++) {
                    let g = null;
                    try { g = el.game; } catch (e) { g = null; }
                    if (g && typeof g.move === 'function') return {el, game: g};
                    try { el = el0.wrappedJSObject || null; } catch (e) { el = null; }
                    if (k === 0 && el === el0) el = null;
                }
            }
            return null;
        }
        function chessComApiMove(rd, from, to, promo) {
            const found = chessComGame(rd);
            if (!found) return false;
            const g = found.game;
            const uci = sqName(from) + sqName(to) + (promo || '');
            const obj = {from: sqName(from), to: sqName(to), animate: false, userGenerated: true};
            if (promo) obj.promotion = promo;
            const simple = /^\/(play\/computer|analysis)/.test(location.pathname || '');
            const tries = simple ? [() => g.move(uci), () => g.move(obj)] : [() => g.move(obj), () => g.move(uci)];
            for (const fn of tries) {
                try {
                    const r = fn();
                    if (r === false) continue;
                    alog('chess.com board API: game.move(' + (simple ? uci : 'from ' + obj.from + ' to ' + obj.to) + ')');
                    return true;
                } catch (e) { alog('chess.com board API threw: ' + errText(e)); }
            }
            return false;
        }
        /** chess.com's own input: pointerdown at the piece square, pointerup at the destination square, on the board element itself. */
        async function chessComPointerMove(el, a, b) {
            if (!el) return false;
            firePointer(el, 'pointerdown', a.x, a.y, 1, 'mouse');
            await sleep(35 + Math.random() * 45);
            firePointer(el, 'pointerup', b.x, b.y, 0, 'mouse');
            return true;
        }

        // Lichess: the page's own connection. The socket message is the JSON the page itself sends for a move.
        const pageObjects = () => {
            const W = unsafeWin(), out = [];
            for (const k of ['site', 'lichess', 'lichessRound', 'round', 'chessground']) {
                try { if (W && W[k]) out.push(W[k]); } catch (e) { /* not readable */ }
            }
            return out;
        };
        let ackSeq = Math.floor(Math.random() * 400000) + 1000;
        function lichessRawSend(uci) {
            const cands = [];
            const hook = wsHook();
            if (hook && hook.list) for (const rec of hook.list.slice()) if (rec && rec.ws && rec.ws.readyState === 1) cands.push({ws: rec.ws, url: rec.url || rec.ws.url || ''});
            for (const o of pageObjects()) {
                try { if (o && o.socket && o.socket.ws && o.socket.ws.readyState === 1) cands.push({ws: o.socket.ws, url: o.socket.ws.url || ''}); } catch (e) { /* skip */ }
            }
            for (const c of cands) {
                if (!/lichess|\/socket\//i.test(c.url)) continue;
                try {
                    c.ws.send(JSON.stringify({t: 'move', d: {u: uci, a: ackSeq++}}));
                    alog('connection: move sent on the page WebSocket (' + c.url.replace(/^wss?:\/\//, '').split('?')[0] + ')');
                    return true;
                } catch (e) { alog('websocket send failed: ' + errText(e)); }
            }
            return false;
        }
        function lichessSocketSend(from, to, promo) {
            const uci = sqName(from) + sqName(to) + (promo || '');
            if (lichessRawSend(uci)) return true;
            for (const o of pageObjects()) {
                // a round controller with a move function of its own (it uses the page's own state and sign)
                try {
                    if (typeof o.pluginMove === 'function') { o.pluginMove(sqName(from), sqName(to), promo || undefined); alog('connection: sent through the page board controller'); return true; }
                    if (typeof o.sendMove === 'function') { o.sendMove(sqName(from), sqName(to), promo || undefined, {premove: false}); alog('connection: sent through the page controller'); return true; }
                } catch (e) { alog('page controller threw: ' + errText(e)); }
                // the page's socket object (site.socket.send in older Lichess pages and in stand-ins)
                try {
                    if (o && o.socket && typeof o.socket.send === 'function') {
                        const s = o.socket;
                        const sign = s._sign || (s.ackable && s.ackable._sign) || o._sign || '';
                        const opts = {ackable: true};
                        if (sign) opts.sign = sign;
                        s.send('move', {u: uci}, opts);
                        alog('connection: sent through the page socket' + (sign ? '' : ' (no sign known)'));
                        return true;
                    }
                } catch (e) { alog('page socket threw: ' + errText(e)); }
            }
            return false;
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
                return {ok: false, refused: true, reason: pol.why};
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
                return await playInner(rd, from, to, promo, expected, avoid, before);
            } catch (e) {
                alog('error: ' + errText(e));
                return {ok: false, reason: 'Auto move failed: ' + errText(e)};
            } finally {
                busy = false;
                lastTry.t = Date.now();
            }
        }

        async function playInner(rd, from, to, promo, expected, avoid, before) {
            await ensureVisible(rd);
            const site = siteKind();
            const a = squareCentre(rd, from), b = squareCentre(rd, to);
            alog('site: ' + site + ' (' + rd.kind + ' board)');
            alog('plan: ' + sqName(from) + sqName(to) + (promo || '') + ' on a ' + rd.kind + ' board, ' + (rd.flipped ? 'Black' : 'White') + ' at the bottom; centres (' + Math.round(a.x) + ',' + Math.round(a.y) + ') -> (' + Math.round(b.x) + ',' + Math.round(b.y) + ')');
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

            // the ways to play the move, in the order that fits this website
            const clickTry = {name: 'click', run: async () => {
                if (!(await clickAt(a, avoid))) return false;
                await sleep(120 + Math.random() * 120);
                if (await moved()) return 'moved';
                return clickAt(b, avoid);
            }};
            const boardClickTry = {name: 'board-click', run: async () => {
                if (!rd.el) return false;
                await boardClickAt(a, rd.el);
                await sleep(120 + Math.random() * 120);
                if (await moved()) return 'moved';
                return boardClickAt(b, rd.el);
            }};
            const dragTry = {name: 'drag', run: async () => dragAt(a, b, avoid)};
            const boardDragTry = {name: 'board-drag', run: async () => dragAt(a, b, avoid, rd.el)};
            const tapTry = {name: 'tap', run: async () => {
                if (!(await tapAt(a, avoid))) return false;
                await sleep(150);
                if (await moved()) return 'moved';
                return tapAt(b, avoid);
            }};
            const boardTapTry = {name: 'board-tap', run: async () => {
                if (!rd.el) return false;
                await tapOn(rd.el, a);
                await sleep(150);
                if (await moved()) return 'moved';
                return tapOn(rd.el, b);
            }};
            const connectionTry = {name: 'connection', wait: 2500, run: async () => lichessSocketSend(from, to, promo)};
            const chessApiTry = {name: 'chess.com board API', wait: 3000, run: async () => chessComApiMove(rd, from, to, promo), noPromoClick: true};
            const chessPointerTry = {name: 'chess.com pointer', run: async () => chessComPointerMove(rd.el, a, b)};
            const boardPointerTry = {name: 'board-pointer', run: async () => chessComPointerMove(rd.el, a, b)};

            const mobile = deviceKind() === 'mobile';
            const attempts = [];
            if (site === 'lichess.org') {
                attempts.push(connectionTry, clickTry, dragTry, tapTry, boardPointerTry);
            } else if (site === 'chess.com') {
                attempts.push(chessApiTry, chessPointerTry, clickTry, boardClickTry);
                if (mobile) attempts.push(tapTry, dragTry, boardTapTry, boardDragTry);
                else attempts.push(dragTry, tapTry, boardDragTry, boardTapTry);
            } else {
                if (mobile) attempts.push(tapTry, boardTapTry, clickTry, boardClickTry, dragTry, boardDragTry);
                else attempts.push(clickTry, boardClickTry, dragTry, boardDragTry, tapTry, boardTapTry, boardPointerTry);
            }

            let first = true;
            for (const at of attempts) {
                const polNow = policy();
                if (!polNow.ok) {
                    alog('refused mid-move: ' + polNow.why);
                    return {ok: false, refused: true, reason: polNow.why};
                }
                const name = at.name;
                if (!first && (await moved())) {                                // a slow page: the board changed already, so no more clicks
                    alog('before "' + name + '": the board has changed already');
                    return {ok: true, how: 'the board changed'};
                }
                first = false;
                let sent = false;
                try {
                    sent = await at.run();
                } catch (e) {
                    alog(name + ' threw: ' + errText(e));
                    sent = false;
                }
                alog(name + ': ' + (sent === 'moved' ? 'the board changed while it was running' : sent ? 'sent' : 'could not be sent'));
                if (sent === 'moved') return {ok: true, how: 'the board changed'};
                if (!sent) continue;
                if (promo && !at.noPromoClick) {
                    await sleep(260);
                    const got = await choosePromotion(promo, avoid);
                    alog('promotion chooser: ' + (got === null ? 'not found' : 'clicked'));
                    if (got === null && promo !== 'q') return {ok: false, reason: 'The promotion piece could not be chosen on this page. Pick it yourself.'};
                }
                const res = await waitChange(before, expected, at.wait || 1600);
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

        return {play, squareCentre, targetAt, log: logLines, busy: () => busy, site: siteKind, policy, attest};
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
        ['side', 'My piece'], ['both', 'Both sides'], ['auto', 'Auto move'], ['delay', 'Auto move delay'], ['three', 'Best / Mid / Worst boxes'], ['block', 'Block other squares'],
        ['line', 'Show best line'], ['gambit', 'Traps and gambits'], ['troll', 'Troll Gambit'], ['predict', 'Predict the opponent'], ['icons', 'Move icons'], ['arrows', 'Hide the site arrows'],
        ['sound', 'Turn sound'], ['opening', 'Show opening'],
        ['tablebase', 'Tablebase (7-piece)'], ['danger', 'Danger check'], ['safemove', 'Safe-Move mode'], ['openingplus', 'Opening + opponent replies'],
        ['oppprof', 'Opponent profile'], ['smartclock', 'Smart clock'], ['evalbar', 'Eval bar + mate counter'], ['premove', 'Premove hint'],
        ['selftest', 'Self-test button'], ['adapters', 'Site adapter modules'], ['coach', 'Coach notes + engine lines'],
        ['revset', 'Game Review settings'], ['review', 'Game Review'], ['device', 'Device (PC / Mobile)'], ['howto', 'How to use']
    ];
    const HOW_TO = 'The window opens by itself when a chess board is on the page. Scroll this window if it is long.\n\n' +
        '• It reads the board, whose turn it is, the ratings and the clocks from the page. On YOUR turn the boxes and the arrow show the move; after you play it waits for your opponent.\n' +
        '• Blue = the best move, yellow = a middle move, red = the worst move. Each box has its win chance (or M3 = mate in 3) and "acc" = the accuracy of that move.\n' +
        '• Engine: Stockfish 19 (normal) or Patricia 5.1 (Aggressive: attacks and checks, but only when Stockfish rates the move safe). The line "Engine: ... depth ... nodes" shows the real search.\n' +
        '• Human-Like OFF: the real engine move, full strength. ON: a Stockfish-guided human of your rating. When the opponent\'s rating on the page is higher than yours it plays just below the opponent (enemy 2500, you 2000 = plays like 2450). The accuracy of the whole game stays between 70 and 85 %.\n' +
        '• Traps and gambits: Traps = sound moves from a book that set traps. Troll Gambit = sharp gambits and trap lines from the book. Every book move is checked by the live engine first. "Opening" picks one opening from the book.\n' +
        '• Troll Gambit: a toggle button (ON / OFF). When it is ON it plays a Troll Gambit book line or trap, e.g. the Smith-Morra Siberian Trap. Besides the openings, the book has 10,000 custom Troll Gambit moves (T:1–T:10000; the number counts the custom moves for your colour). Type T:number in the box under the button (blank = auto) to play that custom move; the top box then shows T:N. Blank: the top box shows "T:N" where N is the move number at which the Troll Gambit will start, worked out again from the book lines for the position on the board (when the opponent plays a different move the number changes).\n' +
        '• Predict the opponent: while the opponent thinks, the engine guesses his move and prepares your answer, so it is shown at once when he plays it.\n' +
        '• Move icons: within about half a second after a move Stockfish rates it and the icon sits next to the piece: Brilliant, Great, Tricky (!?), Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, Blunder.\n' +
        '• Tricky (!?): not the engine\'s first choice, but a trap: the opponent has only one good reply, and the natural reply loses.\n' +
        '• Game Review (chess.com style, the Analysis game): reviews the whole game with our own code and the open-source Stockfish 19 WASM engine in the browser. Set the analysis engine (Stockfish 19 Lite, Stockfish 19 full, Engine off), Max time (3/5/10/20/30 s or Unlimited) and Number of variations (1–5). Max time is the total time for the whole review, not for each move; Unlimited has no time limit and searches every move to a deep fixed depth (20 with Lite, 22 with full), like chess.com\'s unlimited analysis. It shows the 11 move classes, accuracy boxes, an eval graph, engine lines and plain-words coach notes for each move, and a board you can step through move by move. Changing the engine (or max time / variations) while a review is shown or running resets the review and starts it again with the new engine; the answers are cached per engine.\n' +
        '• Block other squares (On or Black): while moves are shown, every square except the box squares is covered and cannot be touched, so you cannot misclick. A piece dropped on a covered square goes back to where it came from, and the cover stays however often you try. It is gone only when you play one of the shown moves. Turn the button OFF, or press Alt+H, to free the board. (Lichess ignores moves that a script sends, so there the piece may not go back by itself.)\n' +
        '• Auto move: plays the suggested move on the board by itself, on any page with a board. It detects the website (chess.com, lichess.org or another chess site) and moves the piece the way that site accepts it (the board\'s own move on chess.com, the page\'s own connection on Lichess, mouse / pointer / touch events elsewhere). Tap the button to turn it ON or OFF; the switch is remembered on this browser. Delay (0 / 0.1 / 0.2 / 0.3 / 0.5 / 1 / 1.5 / 2 / 3 s) is the exact time from the new position appearing on the board to the move being played: the search is fitted inside it and no random or Human-Like extra time is added.\n' +
        '• Turn sound: a short two-tone beep when it becomes your turn (tap to turn it ON or OFF).\n' +
        '• Show opening: shows the name of the opening from the book when the position is in it.\n' +
        '• Tablebase (7 pieces or fewer): asks the Lichess tablebase for the exact result and shows it as "TB win in N" / "TB draw" / "TB loss in N".\n' +
        '• Danger check: before a move is shown, a red "Danger" tag flags a hanging piece, a fork, a pin or mate in 2.\n' +
        '• Safe-Move mode: when you are ahead it picks the lowest-risk move and never a trick or a gambit.\n' +
        '• Opening + opponent replies: shows the opening name and the opponent\'s top 2 replies.\n' +
        '• Opponent profile: shows the opponent\'s move speed and blunder rate this game, then plays traps against a fast or blunder-prone opponent, or solid moves against a solid one.\n' +
        '• Smart clock: more time on critical moves, instant under 10 s, anti-flag mode in bullet.\n' +
        '• Eval bar: a live evaluation bar beside the board with a mate counter (+M3 / -M2).\n' +
        '• Premove hint: when your best reply is the same against the opponent\'s top 2 moves, it says so.\n' +
        '• Self-test: one click PASS/FAIL for the reader, the engines and the adapters.\n' +
        '• Site adapter modules: chess.com, lichess.org and the generic reader are separate modules, so one site change or error breaks only that adapter; OFF = generic reader only.\n' +
        '• Move labels: select a move to see how it compares with Stockfish\'s top choice from the same position.\n' +
        '• Accuracy: compare White\'s and Black\'s accuracy to see how closely each side\'s moves matched the engine\'s recommendations. Accuracy isn\'t the chance of winning; Book moves are left out.\n' +
        '• Eval bar: see who stands better in the current position. + favors White, − favors Black, and M3 means the favored side can force mate in three.\n' +
        '• Eval graph: select a point on the graph to jump to that position. Look for big swings to find turning points.\n' +
        '• Best-move arrow: select a move to see the arrow for Stockfish\'s top choice from before that move was played.\n' +
        '• Opening name: check the Opening field to see the last opening name matched in the moves played.\n' +
        '• Coach comments: read the note under the selected move to see what it kept, missed, or gave up.\n' +
        '• Retry: select Retry move on a reviewed move to see that position again and try another move; your original game stays unchanged.\n' +
        '• Device: a PC or laptop gets the PC layout, a phone gets the mobile layout (bigger buttons, touch first).\n' +
        '• Think time: Instant, Fast, Normal, Deep. With little time on your clock it thinks faster by itself.\n' +
        '• Hide the site arrows: hides the green hint arrow of chess.com.\n' +
        '• Variants (Crazyhouse, Chess960, Horde, King of the Hill, Three-check, Antichess, Atomic, Racing Kings): the engines only know normal chess, so the helper says so instead of suggesting a move that could be illegal. If the page is really normal chess, tap "work anyway".\n' +
        '• ⚙ hides or shows the buttons, long-press ⚙ to choose which buttons are shown.';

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
            '.pick{display:flex;flex-direction:column;gap:4px}.ask{background:#3b2f12;border:1px solid #c58b1c;border-radius:10px;padding:8px;display:flex;flex-direction:column;gap:6px}.ask .t{white-space:pre-wrap;font-size:12px;color:#ffe3a3}' +
            '.tbox{margin-bottom:7px;padding:9px 10px;border-radius:9px;background:#132a1b;border:1px solid #2f8f55;color:#9ff0b1;font:800 20px/1.1 system-ui,Arial,sans-serif;text-align:center;letter-spacing:.5px}' +
            '.opening{font-size:11.5px;color:#9fd2ff;background:#161a24;border-radius:6px;padding:5px 7px}' +
            '.card.mobile{width:min(300px,96vw)}.card.mobile button.b,.card.mobile input{padding:10px 8px;font-size:13.5px}.card.mobile .status{font-size:14px}' +
            // chess.com-style Game Review card (colours from the 9388.jpg screenshot: dark #262421 / #312e2b, green #81b64c)
            '.rev{background:#262421;color:#fff;font:600 13px/1.3 system-ui,Arial,sans-serif;border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:7px}' +
            '.rev h3{display:flex;align-items:center;gap:6px;margin:0;font-size:15px;font-weight:800;color:#fff}' +
            '.rev h3 .sp{flex:1}.rev h3 button{all:unset;cursor:pointer;padding:2px 8px;font-size:15px;color:#c3c2c1}' +
            '.rev .pbar{height:6px;background:#3d3a37;border-radius:3px;overflow:hidden}.rev .pbar i{display:block;height:100%;background:#81b64c}' +
            '.rev .acc{display:grid;grid-template-columns:1fr 54px 54px;gap:8px;align-items:center;padding-bottom:7px;border-bottom:1px solid #3d3a37}' +
            '.rev .acc .box{text-align:center;font-size:17px;font-weight:900;border-radius:5px;padding:5px 0}.rev .acc .box small{display:block;font-size:9.5px;font-weight:700;opacity:.75;margin-top:1px}' +
            '.rev .acc .box.w{background:#fff;color:#262421}.rev .acc .box.b{background:#403d39;color:#fff}.rev .acc .mid{font-size:11px;color:#9a9a97;text-align:center}' +
            '.rev .tbl{padding:2px 0;border-bottom:1px solid #3d3a37}' +
            '.rev .tr{display:grid;grid-template-columns:1fr 44px 30px 44px;align-items:center;height:25px}' +
            '.rev .tr .l{font-weight:700;font-size:12.5px}.rev .tr .n{text-align:center;font-size:15px;font-weight:900}.rev .tr .ic{display:flex;justify-content:center}.rev .tr.zero{opacity:.55}' +
            '.rev .graph{display:block;width:100%;height:62px;background:#3d3a37;border-radius:4px;cursor:pointer}' +
            '.rev .ply{white-space:pre-wrap;font-size:12px;font-weight:700;line-height:1.35;display:flex;align-items:center;gap:5px;background:#312e2b;border-radius:5px;padding:6px 8px}' +
            '.rev .ply .ev{margin-left:auto;font-size:11px;font-weight:600;color:#c3c2c1}' +
            '.rev .ctl{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}' +
            '.rev .ctl button{all:unset;box-sizing:border-box;background:#3d3a37;color:#fff;border-radius:5px;height:30px;font:800 15px/1 system-ui,sans-serif;cursor:pointer;text-align:center;box-shadow:0 2px 0 #1e1c1a}' +
            '.rev .ctl button:active{transform:translateY(1px);box-shadow:none}' +
            '.rev .next{all:unset;box-sizing:border-box;background:#81b64c;color:#fff;border-radius:5px;height:32px;font:800 14px/1 system-ui,sans-serif;cursor:pointer;text-align:center;box-shadow:0 3px 0 #45753c}' +
            '.rev .board{position:relative;width:100%;max-width:270px;align-self:center}.rev .board svg{display:block;width:100%;border-radius:4px}' +
            '.rev .note{font-size:10.5px;color:#9a9a97}.rev .ebar{height:12px;border-radius:6px;background:#1b1b1b;position:relative;overflow:hidden}.rev .ebar i{display:block;height:100%;background:#f4f4f4}.rev .ebar span{position:absolute;left:50%;top:0;transform:translateX(-50%);font:800 9px/12px system-ui,Arial,sans-serif;color:#81b64c;text-shadow:0 0 2px #000}.rev .coach{background:#312e2b;border-left:3px solid #81b64c;padding:6px 8px;border-radius:4px;font-size:11.5px;line-height:1.35;color:#e8e6e3}.rev .lines{background:#312e2b;border-radius:5px;padding:6px 8px;font-size:11px;line-height:1.4;color:#c9c7c3}.rev .lines b{color:#fff;font-weight:800;display:block;margin-bottom:2px}.rev .lines div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
            '</style>' +
            '<div class="card" id="card"><div class="bar" id="drag"><b id="title">♞  Chess Helper</b><button id="gear" title="Tap: hide / show the buttons. Long-press: choose the buttons">⚙</button><button id="min" title="Collapse">–</button><button id="close" title="Close">✕</button></div>' +
            '<div class="body" id="body"><div class="tbox" id="tbox" style="display:none"></div><div class="opening" id="opening" style="display:none"></div><div class="opening" id="info" style="display:none"></div><div id="ask"></div><div class="status" id="status">Looking for a chess board…</div><div class="rate" id="rate" style="display:none"></div><div class="dbg" id="dbg"></div><div id="feat"></div><div id="rev"></div></div></div>';
        const $ = (id) => root.getElementById(id);
        const el = (tag, cls, text) => {
            const e = document.createElement(tag);
            if (cls) e.className = cls;
            if (text !== undefined) e.textContent = text;
            return e;
        };
        const api = {host, onChange() {}, onClose() {}, onReview() {}, onSelfTest() {}, debugLines: [], engineInfo: () => ''};
        const reviewState = {busy: false, done: 0, total: 0, result: null, mine: 'w', score: '', ply: 0, showBest: true, retry: false};
        const shown = (k) => settings.shown[k] !== false;
        let howOpen = false, choosing = false, pickingGambit = false;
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
            if (pickingGambit) {
                const p = el('div', 'pick');
                p.appendChild(el('div', 'dbg', 'Choose the opening to play from the book (W = White plays it, B = Black plays it):'));
                p.appendChild(btn('Any opening (the whole book)', !settings.gambitName, () => { save('gambitName', ''); pickingGambit = false; changed(); }));
                for (const {name, side} of gambits.names()) {
                    p.appendChild(btn(name + ' (' + (side === 'w' ? 'W' : 'B') + ')', settings.gambitName === name, () => {
                        save('gambitName', name);
                        pickingGambit = false;
                        changed();
                    }));
                }
                p.appendChild(btn('Cancel', false, () => { pickingGambit = false; buildFeatures(); }));
                f.appendChild(p);
                return;
            }
            if (!settings.features) return;
            if (shown('power')) f.appendChild(btn('Helper: ' + (settings.enabled ? 'ON' : 'OFF'), settings.enabled, () => { save('enabled', !settings.enabled); changed(); }));
            if (shown('engine')) {
                f.appendChild(btn(settings.aggressive ? 'Engine: AGGRESSIVE - Patricia 5.1 (tap for NORMAL: Stockfish 19)' : 'Engine: NORMAL - Stockfish 19 (tap for AGGRESSIVE: Patricia 5.1)',
                    settings.aggressive, () => { save('aggressive', !settings.aggressive); changed(); }));
            }
            const r1 = row(shown('mate') && btn('Fast Checkmate 100%', settings.fastMate, () => { save('fastMate', !settings.fastMate); changed(); }),
                shown('draws') && btn('Avoid draws', settings.avoidDraws, () => { save('avoidDraws', !settings.avoidDraws); changed(); }));
            if (r1) f.appendChild(r1);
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
            if (shown('delay')) {
                const di = Math.max(0, AUTO_DELAYS.indexOf(Number(settings.autoDelay)));
                f.appendChild(btn('Auto move delay: ' + (settings.autoDelay ? (settings.autoDelay / 1000).toFixed(1) + ' s' : 'none') + ' (tap to change)', false,
                    () => { save('autoDelay', AUTO_DELAYS[(di + 1) % AUTO_DELAYS.length]); changed(); }));
            }
            if (shown('three')) f.appendChild(btn('Best / Mid / Worst boxes: ' + (settings.three ? 'ON' : 'OFF'), settings.three, () => { save('three', !settings.three); changed(); }));
            if (shown('block')) f.appendChild(btn('Block other squares: ' + BLOCK_NAMES[settings.block], settings.block > 0, () => { save('block', (settings.block + 1) % BLOCK_NAMES.length); changed(); }));
            if (shown('line')) f.appendChild(btn('Show best line: ' + (settings.lineShown ? 'ON' : 'OFF'), settings.lineShown, () => { save('lineShown', !settings.lineShown); changed(); }));
            if (shown('gambit')) {
                f.appendChild(btn('Traps and gambits: ' + GAMBIT_NAMES[settings.gambit] + ' (tap to change)', settings.gambit > 0, () => { save('gambit', (settings.gambit + 1) % GAMBIT_NAMES.length); changed(); }));
                if (settings.gambit > 0) {
                    f.appendChild(btn('Opening: ' + (settings.gambitName || 'Any opening') + ' (tap to choose)', !!settings.gambitName, () => {
                        pickingGambit = !pickingGambit;
                        buildFeatures();
                    }));
                }
            }
            if (shown('troll')) {                                     // the Troll Gambit toggle (ON / OFF); the T:N box at the top shows where the gambit starts
                f.appendChild(btn('Troll Gambit: ' + (settings.trollOn ? 'ON' : 'OFF'), settings.trollOn, () => {
                    save('trollOn', !settings.trollOn);
                    changed();
                }));
                const tp = el('input', '', '');
                tp.type = 'text';
                tp.placeholder = 'T:number 1\u201310000 (blank = auto)';
                tp.value = settings.trollPick ? 'T:' + settings.trollPick : '';
                tp.addEventListener('change', () => {
                    save('trollPick', parseTrollPick(tp.value));
                    changed();
                });
                f.appendChild(tp);
                const tpText = settings.trollOn
                    ? (settings.trollPick
                        ? 'T:' + settings.trollPick + ' — plays custom Troll Gambit move #' + settings.trollPick + ' while the board follows its line (top box T:' + settings.trollPick + ').'
                        : 'Troll Gambit is ON: plays the book trap line (the top box T:N shows the move where the gambit starts). Type T:number for one of the 10,000 custom moves.')
                    : 'Troll Gambit is OFF.';
                f.appendChild(el('div', 'dbg', tpText));
            }
            const r4 = row(shown('predict') && btn('Predict opponent: ' + (settings.predict ? 'ON' : 'OFF'), settings.predict, () => { save('predict', !settings.predict); changed(); }),
                shown('icons') && btn('Move icons: ' + (settings.review ? 'ON' : 'OFF'), settings.review, () => { save('review', !settings.review); changed(); }));
            if (r4) f.appendChild(r4);
            if (shown('arrows')) f.appendChild(btn('Hide the site arrows: ' + (settings.hideArrows ? 'ON' : 'OFF'), settings.hideArrows, () => { save('hideArrows', !settings.hideArrows); changed(); }));
            const r5 = row(shown('sound') && btn('Turn sound: ' + (settings.sound ? 'ON' : 'OFF'), settings.sound, () => { save('sound', !settings.sound); changed(); }),
                shown('opening') && btn('Show opening: ' + (settings.opening ? 'ON' : 'OFF'), settings.opening, () => { save('opening', !settings.opening); changed(); }));
            if (r5) f.appendChild(r5);
            const t1 = row(shown('tablebase') && btn('Tablebase: ' + (settings.tablebase ? 'ON' : 'OFF'), settings.tablebase, () => { save('tablebase', !settings.tablebase); changed(); }),
                shown('danger') && btn('Danger check: ' + (settings.danger ? 'ON' : 'OFF'), settings.danger, () => { save('danger', !settings.danger); changed(); }));
            if (t1) f.appendChild(t1);
            const t2 = row(shown('safemove') && btn('Safe-Move mode: ' + (settings.safeMode ? 'ON' : 'OFF'), settings.safeMode, () => { save('safeMode', !settings.safeMode); changed(); }),
                shown('openingplus') && btn('Opening + replies: ' + (settings.openingReplies ? 'ON' : 'OFF'), settings.openingReplies, () => { save('openingReplies', !settings.openingReplies); changed(); }));
            if (t2) f.appendChild(t2);
            const t3 = row(shown('oppprof') && btn('Opponent profile: ' + (settings.oppProfile ? 'ON' : 'OFF'), settings.oppProfile, () => { save('oppProfile', !settings.oppProfile); changed(); }),
                shown('smartclock') && btn('Smart clock: ' + (settings.smartClock ? 'ON' : 'OFF'), settings.smartClock, () => { save('smartClock', !settings.smartClock); changed(); }));
            if (t3) f.appendChild(t3);
            const t4 = row(shown('evalbar') && btn('Eval bar: ' + (settings.evalBar ? 'ON' : 'OFF'), settings.evalBar, () => { save('evalBar', !settings.evalBar); changed(); }),
                shown('premove') && btn('Premove hint: ' + (settings.premoveHint ? 'ON' : 'OFF'), settings.premoveHint, () => { save('premoveHint', !settings.premoveHint); changed(); }));
            if (t4) f.appendChild(t4);
            const t5 = row(shown('selftest') && btn('Self-test', false, () => { if (api.onSelfTest) api.onSelfTest(); }),
                shown('adapters') && btn('Site adapters: ' + (settings.siteAdapters ? 'ON (separate modules)' : 'OFF (generic only)'), settings.siteAdapters, () => { save('siteAdapters', !settings.siteAdapters); changed(); }));
            if (t5) f.appendChild(t5);
            if (shown('coach')) f.appendChild(btn('Coach notes + engine lines: ' + (settings.coachNotes ? 'ON' : 'OFF'), settings.coachNotes, () => { save('coachNotes', !settings.coachNotes); changed(); }));
            if (shown('revset')) {                                    // the chess.com Game Review settings: engine, max time, variations
                const ei = Math.max(0, REVIEW_ENGINES.indexOf(settings.reviewEngine));
                f.appendChild(btn('Review engine: ' + REVIEW_ENGINE_NAMES[settings.reviewEngine] + ' (tap to change)', settings.reviewEngine !== 'off', () => {
                    save('reviewEngine', REVIEW_ENGINES[(ei + 1) % REVIEW_ENGINES.length]); changed();
                }));
                const ti = Math.max(0, REVIEW_TIMES.indexOf(Number(settings.reviewTime)));
                f.appendChild(btn('Review max time: ' + (settings.reviewTime ? settings.reviewTime + ' s' : 'Unlimited (deep, no time limit)') + ' for the whole game (tap to change)', false, () => {
                    save('reviewTime', REVIEW_TIMES[(ti + 1) % REVIEW_TIMES.length]); changed();
                }));
                const vi = Math.max(0, REVIEW_VARS.indexOf(Number(settings.reviewVars)));
                f.appendChild(btn('Review variations: ' + settings.reviewVars + ' (tap to change)', false, () => {
                    save('reviewVars', REVIEW_VARS[(vi + 1) % REVIEW_VARS.length]); changed();
                }));
            }
            if (shown('review')) f.appendChild(btn(reviewState.busy ? 'Game Review: reviewing… ' + reviewState.done + '/' + reviewState.total : 'Game Review', reviewState.busy, () => { if (!reviewState.busy) api.onReview(); }));
            if (shown('device')) {
                const dv = settings.deviceMode === 'auto' ? 'Auto (' + deviceKind() + ' layout)' : settings.deviceMode === 'mobile' ? 'Mobile' : 'PC / laptop';
                f.appendChild(btn('Device: ' + dv + ' (tap to change)', settings.deviceMode !== 'auto', () => {
                    save('deviceMode', DEVICE_MODES[(Math.max(0, DEVICE_MODES.indexOf(settings.deviceMode)) + 1) % DEVICE_MODES.length]);
                    changed();
                }));
            }
            if (shown('howto')) {
                f.appendChild(btn('How to use', howOpen, () => { howOpen = !howOpen; buildFeatures(); }));
                if (howOpen) f.appendChild(el('div', 'how', HOW_TO));
            }
        }

        api.ask = (text, yesLabel, onYes) => {
            asking = {text, yesLabel, onYes};
            api.renderAsk();
        };
        api.clearAsk = () => {
            if (!asking) return;
            asking = null;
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
        // ---------------------------------------------------------------- Game Review: the review card (chess.com style)
        const GLYPH = {k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟'};
        const MISTAKES = {mistake: 1, miss: 1, blunder: 1};
        api.reviewProgress = (done, total) => {
            reviewState.busy = true;
            reviewState.done = done;
            reviewState.total = total;
            if (settings.collapsed) { save('collapsed', false); }
            api.refresh();
        };
        api.hideReview = () => {
            reviewState.busy = false;
            reviewState.result = null;
            reviewState.retry = false;
            api.refresh();
        };
        api.showReview = (result, mine, scoreText) => {
            reviewState.busy = false;
            reviewState.result = result;
            reviewState.mine = mine;
            reviewState.score = scoreText || '';
            reviewState.ply = 0;
            reviewState.showBest = true;
            reviewState.retry = false;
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
        function boardSvg(ply, flipped) {
            const svg = svgEl('svg', {viewBox: '0 0 8 8'});
            svg.style.cssText = 'width:100%;max-width:280px;align-self:center;border-radius:4px;display:block';
            const retry = !!reviewState.retry;
            const after = retry ? ply.board.slice() : applyUci(ply.board, ply.move);
            const cellOf = (i) => [flipped ? 7 - fileOf(i) : fileOf(i), flipped ? rankOf(i) : 7 - rankOf(i)];
            for (let i = 0; i < 64; i++) {
                const [x, y] = cellOf(i);
                svgEl('rect', {x, y, width: 1, height: 1, fill: (fileOf(i) + rankOf(i)) % 2 ? '#eeeed2' : '#769656'}, svg);
            }
            const mv = parseUci(ply.move), bm = ply.best ? parseUci(ply.best) : null;
            const bestIsPlayed = bm && bm.from === mv.from && bm.to === mv.to;
            if (!retry) for (const sq of [mv.from, mv.to]) { const [x, y] = cellOf(sq); svgEl('rect', {x, y, width: 1, height: 1, fill: 'rgba(255,235,59,0.45)'}, svg); }
            for (let i = 0; i < 64; i++) {
                const pc = after[i];
                if (pc === '.') continue;
                const [x, y] = cellOf(i), white = pc === pc.toUpperCase();
                const t = svgEl('text', {x: x + 0.5, y: y + 0.77, 'text-anchor': 'middle', 'font-size': 0.82, fill: white ? '#fff' : '#1b1b1b', stroke: white ? '#1b1b1b' : '#fff', 'stroke-width': white ? 0.035 : 0.012, 'paint-order': 'stroke', 'font-family': '"Segoe UI Symbol","Noto Sans Symbols 2","DejaVu Sans",sans-serif'}, svg);
                t.textContent = GLYPH[pc.toLowerCase()];
            }
            const arrow = (m, col, w) => {
                const [fx, fy] = cellOf(m.from), [tx, ty] = cellOf(m.to);
                const x1 = fx + 0.5, y1 = fy + 0.5, x2 = tx + 0.5, y2 = ty + 0.5, len = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / len, uy = (y2 - y1) / len;
                const ex = x2 - ux * 0.34, ey = y2 - uy * 0.34;
                svgEl('line', {x1: x1 + ux * 0.2, y1: y1 + uy * 0.2, x2: ex, y2: ey, stroke: col, 'stroke-width': w, 'stroke-linecap': 'round', opacity: 0.85}, svg);
                svgEl('polygon', {points: [x2, y2, ex - uy * 0.26, ey + ux * 0.26, ex + uy * 0.26, ey - ux * 0.26].join(','), fill: col, opacity: 0.9}, svg);
            };
            if (bm && (reviewState.showBest || retry)) arrow(bm, retry ? '#81b64c' : (bestIsPlayed ? '#22a7ff' : '#81b64c'), 0.12);
            if (!retry) {
                const [bx, by] = cellOf(mv.to);
                drawBadge(svg, ply.cls, bx + 0.83, by + 0.17, 0.2);
            }
            return svg;
        }
        const reviewEngineLabel = () => REVIEW_ENGINE_NAMES[settings.reviewEngine] || 'Stockfish 19 Lite';
        api.renderReview = () => {
            const box = $('rev');
            box.textContent = '';
            if (reviewState.busy) {
                const c = el('div', 'rev');
                const h = el('h3');
                const star = svgEl('svg', {viewBox: '0 0 24 24', width: 20, height: 20});
                drawBadge(star, 'best', 12, 12, 11);
                h.appendChild(star);
                h.appendChild(document.createTextNode('Game review'));
                c.appendChild(h);
                c.appendChild(el('div', '', 'Analyzing… ' + reviewEngineLabel() + ' · ' + reviewState.done + ' / ' + reviewState.total +
                    ' · Max time ' + (settings.reviewTime ? settings.reviewTime + ' s for the whole game' : 'Unlimited') + ' · ' + settings.reviewVars + ' variation' + (settings.reviewVars === 1 ? '' : 's')));
                const bar = el('div', 'pbar'), i = el('i');
                i.style.width = Math.round(100 * reviewState.done / Math.max(1, reviewState.total)) + '%';
                bar.appendChild(i);
                c.appendChild(bar);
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
            const sp = el('span', 'sp');
            h.appendChild(sp);
            const close = el('button', '', '✕');
            close.addEventListener('click', () => api.hideReview());
            h.appendChild(close);
            card.appendChild(h);
            // the accuracy boxes (white on the left, black on the right)
            card.appendChild(el('div', 'note', 'Accuracy'));
            const acc = el('div', 'acc');
            const mk = (cls, v, label) => { const d = el('div', 'box ' + cls, v === null ? '–' : v.toFixed(1)); d.appendChild(el('small', '', label)); return d; };
            acc.appendChild(mk('w', res.accuracy.w, reviewState.mine === 'w' ? 'White (you)' : 'White'));
            acc.appendChild(el('div', 'mid', reviewState.score || 'vs'));
            acc.appendChild(mk('b', res.accuracy.b, reviewState.mine === 'b' ? 'Black (you)' : 'Black'));
            card.appendChild(acc);
            const rw = res.rating && res.rating.w !== null && res.rating.w !== undefined ? res.rating.w : '–';
            const rb = res.rating && res.rating.b !== null && res.rating.b !== undefined ? res.rating.b : '–';
            card.appendChild(el('div', 'note ratings', 'Estimated rating: White ' + rw + ' · Black ' + rb));
            const selPlyIdx = Math.max(0, Math.min(res.plies.length - 1, reviewState.ply));
            const selPos0 = res.positions && res.positions[selPlyIdx] ? res.positions[selPlyIdx] : null;
            let openName = '';
            try { openName = selPos0 ? gambits.openingName(selPos0.board, selPos0.turn) : ''; } catch (e) { openName = ''; }
            const openEco = openName ? openingEco(openName) : '';
            card.appendChild(el('div', 'note opening-rev', openName ? 'Opening: ' + openName + (openEco ? ' (ECO ' + openEco + ')' : '') : 'Opening: Opening not recognized'));
            // the eval bar of the selected position (White's perspective, non-linear win%, 100% only for forced mate)
            card.appendChild(el('div', 'note', 'Evaluation'));
            const selPly0 = res.plies[selPlyIdx];
            const eb = el('div', 'ebar');
            eb.setAttribute('data-rev-eval', '1');
            const ebFill = el('i');
            const ebPct = whiteWin(res, Math.max(0, Math.min(res.evs.length - 1, reviewState.ply)));
            ebFill.style.width = Math.max(0, Math.min(100, ebPct)) + '%';
            eb.appendChild(ebFill);
            if (selPly0) {
                const mdl = evalBarModel(selPly0.cp, selPly0.mate, selPly0.mover);
                eb.appendChild(el('span', '', mdl.label || ''));
            }
            card.appendChild(eb);
            // the eval graph: White's advantage fills from the bottom up
            card.appendChild(el('div', 'note', 'Eval graph'));
            const n = res.evs.length, W = 280, H = 60;
            const g = svgEl('svg', {class: 'graph', viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'none'});
            const X = (i) => (n > 1 ? i * W / (n - 1) : 0), Y = (i) => H - Math.max(0, Math.min(100, whiteWin(res, i))) / 100 * H;
            const line = [];
            for (let i = 0; i < n; i++) line.push(X(i).toFixed(1) + ',' + Y(i).toFixed(1));
            svgEl('polygon', {points: '0,' + H + ' ' + line.join(' ') + ' ' + W + ',' + H, fill: '#f0f0f0'}, g);
            svgEl('line', {x1: 0, y1: H / 2, x2: W, y2: H / 2, stroke: '#7a7774', 'stroke-width': 0.6}, g);
            res.plies.forEach((p, i) => {
                if (MISTAKES[p.cls] || p.cls === 'inaccuracy' || p.cls === 'tricky' || p.cls === 'brilliant' || p.cls === 'great') {
                    svgEl('circle', {cx: X(i + 1), cy: Y(i + 1), r: 2.5, fill: REVIEW_COLORS[p.cls], stroke: '#262421', 'stroke-width': 0.7}, g);
                }
            });
            const sel = Math.max(0, Math.min(res.plies.length - 1, reviewState.ply));
            svgEl('line', {x1: X(sel + 1), y1: 0, x2: X(sel + 1), y2: H, stroke: '#81b64c', 'stroke-width': 1.5}, g);
            g.addEventListener('click', (e) => {
                const r = g.getBoundingClientRect();
                reviewState.ply = Math.max(0, Math.min(res.plies.length - 1, Math.round((e.clientX - r.left) / r.width * (n - 1)) - 1));
                api.renderReview();
            });
            card.appendChild(g);
            card.appendChild(el('div', 'note', 'Move breakdown'));
            // the skills table: White count | class icon + label | Black count
            const tbl = el('div', 'tbl');
            for (const cls of REVIEW_CLASSES) {
                const col = REVIEW_COLORS[cls];
                const nw = res.counts.w[cls] | 0, nb = res.counts.b[cls] | 0;
                const tr = el('div', 'tr' + (nw || nb ? '' : ' zero'));
                tr.appendChild(el('div', 'l', REVIEW_LABELS[cls]));
                const n1 = el('div', 'n', String(nw)), n2 = el('div', 'n', String(nb));
                n1.style.color = n2.style.color = col;
                tr.appendChild(n1);
                const ic = el('div', 'ic');
                const isv = svgEl('svg', {viewBox: '0 0 24 24', width: 22, height: 22});
                drawBadge(isv, cls, 12, 12, 12);
                ic.appendChild(isv);
                tr.appendChild(ic);
                tr.appendChild(n2);
                tbl.appendChild(tr);
            }
            card.appendChild(tbl);
            card.appendChild(el('div', 'note', 'Analysed with ' + (res.engineLabel || reviewEngineLabel()) + ' · ' + (settings.reviewTime ? settings.reviewTime + ' s max for the whole game' : 'Unlimited (deep)') + ' · ' + (settings.reviewVars || 3) + ' variation' + (Number(settings.reviewVars) === 1 ? '' : 's') + '. Game rating (estimate): White ~' + (res.rating.w || '?') + ' · Black ~' + (res.rating.b || '?') + '. chess.com uses its own CAPS2 formula, so its numbers can differ a little.'));
            // the board, the move caption and the controls
            if (res.plies.length) {
                const p = res.plies[sel];
                const bw = el('div', 'board');
                bw.appendChild(boardSvg(p, reviewState.mine === 'b'));
                card.appendChild(bw);
                const who = p.mover === 'w' ? 'White' : 'Black';
                const mvText = describeMove(p.board, parseUci(p.move));
                const bestText = p.best ? describeMove(p.board, parseUci(p.best)) : '';
                const num = Math.ceil(p.n / 2) + (p.mover === 'w' ? '.' : '...');
                let t = num + ' ' + who + ' · ' + REVIEW_LABELS[p.cls] + ' — ' + mvText + (p.loss >= 1 ? ' (−' + p.loss.toFixed(0) + ' % win chance)' : '') + (p.accuracy !== null && p.accuracy !== undefined ? ' · acc ' + Math.round(p.accuracy) + '%' : '');
                const info = el('div', 'ply');
                const bi = svgEl('svg', {viewBox: '0 0 24 24', width: 18, height: 18});
                drawBadge(bi, p.cls, 12, 12, 12);
                info.appendChild(bi);
                const txt = el('span', '', t);
                txt.style.color = REVIEW_COLORS[p.cls];
                info.appendChild(txt);
                if (p.cp !== null || p.mate !== null) {
                    const mdl = evalBarModel(p.cp, p.mate, p.mover);
                    info.appendChild(el('span', 'ev', mdl.label || ''));
                }
                card.appendChild(info);
                card.appendChild(el('div', 'note mvnote', 'Played move: ' + mvText + (bestText ? ' · Best move: ' + bestText : '')));
                if (reviewState.retry) {
                    card.appendChild(el('div', 'coach', 'Try another move from this position. The green arrow shows Stockfish\'s top choice (' + (bestText || mvText) + '). Your original game stays unchanged.'));
                    const backRev = el('button', 'next', 'Back to review');
                    backRev.addEventListener('click', () => { reviewState.retry = false; api.renderReview(); });
                    card.appendChild(backRev);
                } else if (settings.coachNotes) {
                    card.appendChild(el('div', 'note', 'Coach note'));
                    card.appendChild(el('div', 'coach', coachNote(p)));
                    const lines = (p.lines && p.lines.length ? p.lines : (p.pv && p.pv.length ? [{move: p.best, cp: p.cp, mate: p.mate, pv: p.pv}] : [])).slice(0, 3);
                    if (lines.length) {
                        const box = el('div', 'lines');
                        box.appendChild(el('b', '', 'Engine lines (' + (res.engineLabel || reviewEngineLabel()) + ')'));
                        lines.forEach((ln, i) => {
                            const pv = pvLineText(p.board, ln.pv, 8) || describeMove(p.board, parseUci(ln.move));
                            const ev = (ln.cp !== null && ln.cp !== undefined) || (ln.mate !== null && ln.mate !== undefined) ? evalBarModel(ln.cp, ln.mate, p.mover).label : '';
                            box.appendChild(el('div', '', (i + 1) + ') ' + pv + (ev ? '  ' + ev : '')));
                        });
                        card.appendChild(box);
                    }
                }
                const go = (k) => { reviewState.ply = Math.max(0, Math.min(res.plies.length - 1, k)); reviewState.retry = false; api.renderReview(); };
                const ctl = el('div', 'ctl');
                for (const [lab, fn] of [['⏮', () => go(0)], ['◀', () => go(sel - 1)], ['▶', () => go(sel + 1)], ['⏭', () => go(res.plies.length - 1)]]) {
                    const b = el('button', '', lab);
                    b.addEventListener('click', fn);
                    ctl.appendChild(b);
                }
                card.appendChild(ctl);
                const nm = el('button', 'next', 'Next mistake or blunder');
                nm.addEventListener('click', () => {
                    let k = res.plies.findIndex((q, i) => i > sel && MISTAKES[q.cls]);
                    if (k < 0) k = res.plies.findIndex((q) => MISTAKES[q.cls]);
                    if (k >= 0) go(k);
                });
                card.appendChild(nm);
                const sb = el('button', 'next', reviewState.showBest ? 'Hide best move' : 'Show best move');
                sb.addEventListener('click', () => { reviewState.showBest = !reviewState.showBest; api.renderReview(); });
                card.appendChild(sb);
                if (!reviewState.retry && p.cls !== 'best' && p.cls !== 'book') {
                    const rt = el('button', 'next', 'Retry move');
                    rt.addEventListener('click', () => { reviewState.retry = true; reviewState.showBest = true; api.renderReview(); });
                    card.appendChild(rt);
                }
                const again = el('button', 'next', 'Review again');
                again.addEventListener('click', () => { if (api.onReview) api.onReview(); });
                card.appendChild(again);
                const bg = el('button', 'next', 'Back to game');
                bg.addEventListener('click', () => api.hideReview());
                card.appendChild(bg);
            }
            box.appendChild(card);
        };
        api.setTrollBox = (text) => {
            const b = $('tbox');
            if (!b) return;
            if (text) {
                b.style.display = 'block';
                b.textContent = text;
            } else {
                b.style.display = 'none';
                b.textContent = '';
            }
        };
        api.reviewOpen = () => reviewState.busy || !!reviewState.result;
        api.setInfoLines = (lines) => {
            const box = $('info');
            if (!box) return;
            const txt = (lines || []).filter(Boolean).join('\n');
            if (txt) {
                box.style.display = 'block';
                box.textContent = txt;
            } else {
                box.style.display = 'none';
                box.textContent = '';
            }
        };
        api.setOpeningLine = (text) => {
            const o = $('opening');
            if (!o) return;
            if (text) {
                o.style.display = 'block';
                o.textContent = text;
            } else {
                o.style.display = 'none';
                o.textContent = '';
            }
        };
        api.setRatingLine = (rating, used) => {
            const r = $('rate');
            if (!shown('rating')) { r.style.display = 'none'; return; }
            r.style.display = 'block';
            const have = rating && (rating.me || rating.opp);
            const usedN = Number(used) || 0;
            const adapt = have && rating.opp && rating.me && rating.opp > rating.me && usedN > rating.me ? ' (just below the higher-rated opponent)' : '';
            r.textContent = 'Rating: you ' + (rating && rating.me ? rating.me : '?') + ' · opponent ' + (rating && rating.opp ? rating.opp : '?') + (have ? ' (read from the page)' : ' (not shown on this page)') +
                '\nHuman-Like plays like: ' + (used || 'a default rating (1500)') + adapt;
        };
        api.setStatus = (text, move, warn) => {
            const s = $('status');
            s.textContent = '';
            if (move) s.appendChild(el('div', 'move', move));
            s.appendChild(el('div', warn ? 'warn' : '', text || ''));
        };
        api.refresh = () => {
            const card = $('card');
            const mobile = deviceKind() === 'mobile';
            if (card) card.classList.toggle('mobile', mobile);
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
        game: {positions: [], moves: []}, evals: new Map(), plies: [], pre: null, predLine: '', engineLine: '', hidden: false,
        review: null, reviewBusy: false, reviewCancel: false, reviewRestart: false, reviewSig: '', reviewEvals: new Map(), trollT: 0,
        posAt: 0, curFen: '', soundKey: '',
        oppTimes: [], turnAt: 0, dangerLine: '', tbLine: '', openLine: '', oppLine: '', premoveLine: '', selfTestLine: '', oppStyle: '', selfTest: null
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
    /** Human-Like rating: a rating set by hand, or (auto) mine read from the page — raised to just below a higher-rated opponent. */
    const pickRating = () => effectiveElo(S.rating.me, S.rating.opp, settings.rating);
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
    const scoreOfGame = () => {
        const r = S.result;
        if (!r) return '';
        const w = r.winner === 'me' ? S.mine : r.winner === 'opp' ? other(S.mine) : (r.winner === 'w' || r.winner === 'b') ? r.winner : r.winner === 'draw' ? 'd' : null;
        return w === 'w' ? '1-0' : w === 'b' ? '0-1' : w === 'd' ? '½-½' : '';
    };

    function resultWords(r) {
        const who = r.winner === 'me' ? 'You won' : r.winner === 'opp' ? 'You lost' : r.winner === 'draw' ? 'Draw' : r.winner === 'w' ? 'White won' : r.winner === 'b' ? 'Black won' : 'Game over';
        const how = {checkmate: 'checkmate', resign: r.winner === 'me' ? 'the opponent gave up (resigned)' : r.winner === 'opp' ? 'you resigned' : 'resigned', timeout: 'on time', abandon: 'the game was abandoned', draw: '', over: ''}[r.how] || '';
        return {who, how, line: who + (how ? ' · ' + how : '')};
    }
    function debugLines() {
        const rd = S.lastRd;
        const out = [];
        out.push('Reader: ' + (rd ? (rd.adapter || rd.kind) + ', board at the bottom: ' + sideName(rd.bottom) : 'no board') + ' · I am ' + sideName(S.mine) + ' · turn: ' + (S.turn ? sideName(S.turn) : '?') + (S.guessed ? ' (guessed)' : ''));
        if (SITE_ADAPTER_ERRORS.length) out.push('Adapter errors: ' + SITE_ADAPTER_ERRORS.join(' | '));
        if (settings.oppProfile && S.oppLine) out.push(S.oppLine);
        if (S.selfTestLine) out.push(S.selfTestLine.replace(/\n/g, ' · '));
        out.push(SF_NAME + ': ' + (Engines.sf.note || 'not started yet'));
        if (Engines.sfFull.state !== 'idle') out.push(SF_FULL_NAME + ': ' + (Engines.sfFull.note || 'not started yet'));
        out.push(PAT_NAME + ': ' + (Engines.pat.note || 'not started yet'));
        if (S.engineLine) out.push('Last search: ' + S.engineLine);
        const adapt = S.rating.opp && S.rating.me && S.rating.opp > S.rating.me && settings.rating === 'auto' ? ' (opponent adapted)' : '';
        out.push('Rating read from the page: me ' + (S.rating.me || '?') + ', opponent ' + (S.rating.opp || '?') + ' → plays like ' + (pickRating() || 'the default') + adapt + (settings.rating !== 'auto' ? ' (set by hand)' : ''));
        out.push('Clock: me ' + (S.clocks.me === null ? '?' : S.clocks.me.toFixed(0) + ' s') + ', opponent ' + (S.clocks.opp === null ? '?' : S.clocks.opp.toFixed(0) + ' s') + (lowClock(30) ? ' (low: faster thinking)' : ''));
        out.push('Game: ' + S.game.moves.length + ' moves recorded · ' + (S.result ? 'RESULT: ' + resultWords(S.result).line : 'running'));
        out.push('Accuracy of my moves so far: ' + (meter.n ? meter.mean().toFixed(1) + ' % over ' + meter.n + ' moves' : 'no move yet') + ' (Human-Like aims at ' + (meter.target ? meter.target.toFixed(0) : ACC.TARGET) + ' %, inside ' + ACC.LOW + '-' + ACC.HIGH + ' %)');
        if (S.pre) out.push('Prediction: ' + (S.pre.text || '…') + (S.pre.res ? ' → my answer is ready' : ' → preparing my answer'));
        const bs = gambits.stats();
        out.push('Book: ' + bs.lines + ' lines (' + bs.curated + ' openings + ' + bs.custom + ' custom) · ' + GAMBIT_NAMES[settings.gambit] + (settings.gambit > 0 && settings.gambitName ? ' · opening: ' + settings.gambitName : '') +
            ' · Troll Gambit: ' + (settings.trollOn ? 'ON' + (settings.trollPick ? ' (custom T:' + settings.trollPick + ')' : (S.trollT > 0 ? ' (T:' + S.trollT + ')' : ' (not in the book)')) : 'OFF'));
        const pol = automove.policy();
        out.push('Auto move: ' + (settings.automove ? 'ON' : 'OFF') + ' · this page: ' + (pol.ok ? 'allowed (' + pol.why + ')' : (pol.ask ? 'asks first. ' : 'not allowed. ') + pol.why) + ' · delay ' + (settings.autoDelay ? (settings.autoDelay / 1000).toFixed(1) + ' s (exact)' : 'none') + ' · device: ' + deviceKind() + ' · site: ' + siteKind());
        out.push('Game Review: ' + REVIEW_ENGINE_NAMES[settings.reviewEngine] + ' · max time ' + (settings.reviewTime ? settings.reviewTime + ' s' : 'Unlimited (deep)') + ' · ' + settings.reviewVars + ' variation' + (settings.reviewVars === 1 ? '' : 's') + ' · sound: ' + (settings.sound ? 'ON' : 'OFF') + ' · opening: ' + (settings.opening ? 'ON' : 'OFF'));
        for (const l of automove.log.slice(-14)) out.push('  auto: ' + l);
        for (const t of S.trail) out.push('! ' + t);
        return out;
    }

    const featureInfoLines = () => [settings.tablebase && S.tbLine, settings.danger && S.dangerLine, settings.openingReplies && S.openLine,
        settings.oppProfile && S.oppLine, settings.premoveHint && S.premoveLine, S.selfTestLine].filter(Boolean);
    const refreshInfo = () => { try { panel.setInfoLines(featureInfoLines()); } catch (e) { /* no panel yet */ } };
    function updateOppProfile() {
        if (!settings.oppProfile) { S.oppLine = ''; S.oppStyle = ''; return; }
        try {
            const opp = other(S.mine);
            const prof = opponentProfile(S.plies.filter((p) => p && p.mover === opp), S.oppTimes);
            S.oppStyle = prof.style;
            S.oppLine = prof.text;
        } catch (e) { S.oppLine = ''; }
    }
    function updateDebug() {
        panel.setDebug(debugLines());
        panel.setRatingLine(S.rating, pickRating());
        refreshInfo();
        if (S.thinking) {
            const n = Engines.sf.state === 'loading' ? Engines.sf.note : (Engines.pat.state === 'loading' ? Engines.pat.note : '');
            panel.setStatus(S.thinkMsg + (n ? '\n' + n : ''));
        }
    }
    Engines.onChange = updateDebug;

    function say(text, move, warn) {
        S.thinking = false;
        S.lastText = text;
        S.lastMove = move;
        panel.setStatus(text, move, warn);
        updateDebug();
    }
    /** Adds a line about Auto move under the move that is already shown. */
    function sayAuto(line, warn) {
        if (S.lastText && S.lastText.indexOf(line) >= 0) return;
        S.lastText = (S.lastText ? S.lastText + '\n' : '') + line;
        panel.setStatus(S.lastText, S.lastMove, warn);
    }
    /** The "Auto move: played" line of a move that was played a moment ago (the new position is often shown before the check finishes). */
    const autoNoteText = () => (S.autoNote && Date.now() - S.autoNote.t < 20000 ? '\n' + S.autoNote.text : '');

    // ---------------------------------------------------------------- small extras: turn sound
    let turnAudio = null;
    /** A short two-tone beep when it becomes your turn ("Turn sound"). */
    function playTurnSound() {
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            if (!turnAudio) turnAudio = new AC();
            if (turnAudio.state === 'suspended') turnAudio.resume();
            const t0 = turnAudio.currentTime;
            for (const [freq, at, dur] of [[880, 0, 0.11], [1175, 0.13, 0.16]]) {
                const o = turnAudio.createOscillator(), g = turnAudio.createGain();
                o.type = 'sine';
                o.frequency.value = freq;
                g.gain.setValueAtTime(0.0001, t0 + at);
                g.gain.exponentialRampToValueAtTime(0.16, t0 + at + 0.01);
                g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
                o.connect(g);
                g.connect(turnAudio.destination);
                o.start(t0 + at);
                o.stop(t0 + at + dur + 0.02);
            }
        } catch (e) { /* no sound is possible on this page */ }
    }
    // ---------------------------------------------------------------- what the engine said about every position (for the icons, the review and the prediction)
    function storeEval(key, lines, depth, src) {
        if (!lines || !lines.length) return S.evals.get(key) || null;
        const l0 = lines[0], l1 = lines[1];
        if (l0.cp === null && l0.mate === null) return S.evals.get(key) || null;
        const spread = l1 ? Math.max(0, winPct(lineScore(l0)) - winPct(lineScore(l1))) : null;
        const ev = {win: winPct(lineScore(l0)), cp: l0.cp, mate: l0.mate, best: l0.move, second: l1 ? winPct(lineScore(l1)) : null, spread, pv: (l0.pv || []).slice(0, 8), top: lines.slice(0, 3).map((l) => ({move: l.move, cp: l.cp, mate: l.mate})), depth: l0.depth || depth || 0, over: null, src: src || ''};
        const old = S.evals.get(key);
        if (!old || old.over || ev.depth >= old.depth - 3) S.evals.set(key, ev);
        return S.evals.get(key);
    }
    /** The rating of move i of the recorded game (needs the engine's opinion of both positions). */
    function classifyPly(i) {
        const g = S.game;
        if (i < 0 || i >= g.moves.length) return null;
        const p0 = g.positions[i], p1 = g.positions[i + 1];
        const e0 = S.evals.get(keyOf(p0.board, p0.turn)), e1 = S.evals.get(keyOf(p1.board, p1.turn));
        if (!e0 || !e1 || e0.over) return null;
        const mover = p0.turn, played = g.moves[i];
        const winBefore = e0.win, winAfter = e1.over ? (e1.over === 'mate' ? 100 : 50) : 100 - e1.win;
        let sacrifice = false;
        const p2 = g.positions[i + 2];
        if (p2) {
            const opp = other(mover);
            const d0 = materialOf(p0.board, mover) - materialOf(p0.board, opp), d2 = materialOf(p2.board, mover) - materialOf(p2.board, opp);
            sacrifice = d0 - d2 >= 2 && winAfter >= winBefore - 3;
        }
        const loss = Math.max(0, winBefore - winAfter);
        let cls = classifyMove({winBefore, winAfter, playedIsBest: e0.best === played, secondWin: e0.second, sacrifice, afterSpread: e1 && !e1.over ? e1.spread : null});
        if (loss <= 8 && gambits.isBook(p1.board, p1.turn) && i < 24) cls = 'book';
        const accuracy = cls === 'book' ? Math.max(moveAccuracy(loss), 95) : moveAccuracy(loss);
        return (S.plies[i] = {n: i + 1, mover, move: played, fen: p0.fen, board: p0.board, best: e0.best, pv: e0.pv, winBefore, winAfter, loss, cls, accuracy, cp: e0.cp, mate: e0.mate});
    }
    function classifyLatest() {
        const n = S.game.moves.length;
        classifyPly(n - 2);
        classifyPly(n - 1);
    }
    /**
     * Fast move icon (Task 1): the badge of the move that was just played is worked out with a very short search (about a quarter of
     * a second in total) instead of waiting for the full think of the main analysis. Missing evaluations only: what is already known
     * at a usable depth is reused. The answer is drawn as soon as the short search is back.
     */
    async function fastRate() {
        if (!settings.review || !settings.enabled || S.hidden) return;
        const n = S.game.moves.length;
        if (n < 1) return;
        const i = n - 1;
        if (S.plies[i]) return;                                                    // already rated from an earlier search
        const p0 = S.game.positions[i], p1 = S.game.positions[i + 1];
        if (!p0 || !p1) return;
        const token = S.rateToken = (S.rateToken || 0) + 1;
        const getEv = async (pos, mpv, ms) => {
            const key = keyOf(pos.board, pos.turn);
            const hit = S.evals.get(key);
            if (hit && (hit.depth >= 6 || hit.over)) return hit;
            try {
                const r = await runEngines(['sf'], {fen: pos.fen, movetime: ms, multipv: mpv, cancelled: () => token !== S.rateToken || S.closed}, [], null);
                if (token !== S.rateToken || S.closed) return null;
                return storeEval(key, r.res.lines, r.res.depth, r.kind);
            } catch (e) { return null; }
        };
        // the position before the move is usually known already; the one after it gets the short look (2 lines are enough for Tricky)
        await getEv(p0, 2, 90);
        if (token !== S.rateToken || S.closed) return;
        await getEv(p1, 2, 70);
        if (token !== S.rateToken || S.closed) return;
        classifyLatest();
        refreshBadge();
        updateDebug();
    }
    /** The icon of the move that was just played goes next to the piece (top right corner of the square it stands on). */
    function refreshBadge() {
        const rd = S.lastRd, n = S.game.moves.length;
        if (!rd) { if (overlay.badgeShown()) overlay.clear(); return; }
        if (!n || !settings.review || !settings.enabled || S.hidden) {                  // the icon is switched off: take the old one off the board
            if (overlay.badgeShown()) overlay.setBadges(rd.el, rd.flipped, []);
            return;
        }
        const p = S.plies[n - 1];
        const mv = p ? parseUci(p.move) : null;
        overlay.setBadges(rd.el, rd.flipped, p && mv ? [{sq: mv.to, cls: p.cls}] : []);
    }
    /** Remembers the position as part of the game that is being played (the Game Review button reviews it). */
    function recordPosition(rd, obs) {
        const g = S.game, cur = {fen: obs.fen, board: rd.board.slice(), turn: obs.turn};
        if (sameBoard(rd.board, START_BOARD)) {                                  // a new game
            S.game = {positions: [cur], moves: []};
            S.plies = [];
            S.evals.clear();
            S.reviewEvals.clear();
            S.review = null;
            S.reviewCancel = true;
            S.reviewRestart = false;
            panel.hideReview();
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
            S.evals.clear();
            S.reviewEvals.clear();
            S.review = null;
            S.reviewCancel = true;
            S.reviewRestart = false;
            panel.hideReview();
        }
    }

    // ---------------------------------------------------------------- the end of the game
    function setResult(r, sig) {
        if (S.result && S.result.how === r.how && S.result.winner === r.winner) return;
        S.result = r;
        S.resultSig = sig || '';
        S.job++;
        stopAll();
        S.pre = null;
        S.trollT = 0;
        overlay.clear();
        blocker.clear();
        panel.setTrollBox(null);
        const w = resultWords(r);
        say('GAME OVER: ' + w.line + '.\n' + (S.game.moves.length >= 2 ? 'Tap "Game Review" to review it.' : ''));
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
     * Auto move: after a suggestion for MY turn it waits a moment (a human-like random time when Human-Like is on), checks that the board
     * is still the same, then plays the move and checks that the board really changed. One try for each position; never two moves at
     * the same time.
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
        const delayMs = Math.max(0, Number(settings.autoDelay) || 0);
        // The chosen delay is the exact time from when the new position appeared: no extra random wait and nothing added for
        // Human-Like or low clock. The search was fitted inside it (autoThinkBudget), so what is left is what we wait here.
        const elapsed = S.posAt ? Math.max(0, Date.now() - S.posAt) : 0;
        const wait = fast ? Math.min(delayMs, 80) : autoWaitMs(delayMs, elapsed);
        sayAuto(wait > 0 ? 'Auto move: playing in ' + (wait / 1000).toFixed(1) + ' s…' : 'Auto move: playing now…');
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
        panel.refresh();
        panel.setStatus(text, null, true);
    }

    // ---------------------------------------------------------------- my turn
    const makeCtx = (fen, board, turn, cancelled, onInfo, extraOpts) => {
        const opts = {think: settings.thinkLevel, elo: pickRating(), human: settings.human, aggressive: settings.aggressive, fastMate: settings.fastMate, avoidDraws: settings.avoidDraws, gambit: settings.gambit, gambitName: settings.gambitName, trollOn: settings.trollOn, trollPick: settings.trollPick, three: settings.three, timeLeft: clockMe(), autoGuard: 0, safeMode: settings.safeMode, smartClock: settings.smartClock, oppProfile: settings.oppProfile, oppStyle: S.oppStyle || ''};
        if (extraOpts) Object.assign(opts, extraOpts);
        return {fen, board: board.slice(), turn, seen, meter, cancelled, onInfo, opts};
    };
    const moveObj = (mv, kind, label, sub) => ({from: mv.from, to: mv.to, kind, label, sub});
    /** The squares that stay free while "Block other squares" is on: the squares of every shown move (best, mid and worst), plus the
     *  whole file of a promoting pawn. */
    function blockAllow(board, ucis) {
        const allow = [];
        for (const uci of ucis || []) {
            const mv = parseUci(uci);
            if (!mv) continue;
            allow.push(mv.from, mv.to);
            const pc = board[mv.from];
            if (uci.length > 4 || ((pc === 'P' || pc === 'p') && (rankOf(mv.to) === 7 || rankOf(mv.to) === 0))) for (let r = 0; r < 8; r++) allow.push(idx(fileOf(mv.to), r));
        }
        return allow;
    }
    function applyBlocker(cur, board, ucis) {
        if (settings.block > 0 && settings.enabled && !S.guessed && !S.hidden && !S.result && ucis && ucis.length) blocker.show(cur.el, cur.flipped, blockAllow(board, ucis), settings.block, board.join(''));
        else if (blocker.active()) blocker.clear();
    }

    /**
     * The middle and the worst move of the position: taken from the lines the main search has already returned (with Best / Mid /
     * Worst boxes ON that search asks for every legal move), so all three boxes are drawn together with the best move.
     */
    function rankMoves(lines, bestMove) {
        const valid = (lines || []).filter((l) => l && l.move && (l.cp !== null || l.mate !== null));
        if (valid.length < 2) return [];
        const topWin = winPct(lineScore(valid[0]));
        const sub = (l) => 'acc ' + Math.round(moveAccuracy(Math.max(0, topWin - winPct(lineScore(l)))));
        const worst = valid[valid.length - 1];
        const midIdx = Math.floor(valid.length / 2);
        let mid = valid[midIdx];
        if (mid.move === worst.move || mid.move === bestMove) mid = valid.find((l, i) => i > 0 && i < valid.length - 1 && l.move !== bestMove && l.move !== worst.move && i >= midIdx - 1) || null;
        const out = [];
        if (mid && mid.move !== bestMove) {
            const m = parseUci(mid.move);
            if (m) out.push({uci: mid.move, obj: moveObj(m, 'mid', winLabel(mid.cp, mid.mate), sub(mid))});
        }
        if (worst.move !== bestMove) {
            const m = parseUci(worst.move);
            if (m) out.push({uci: worst.move, obj: moveObj(m, 'worst', winLabel(worst.cp, worst.mate), sub(worst))});
        }
        return out;
    }

    /** The top box "T:N": a typed custom move number (T:1..T:10000) when one is chosen, else the move number where the Troll
     *  Gambit starts from the position on the page (live, worked out again on every move). */
    function updateTrollBox(rd, turn) {
        const pick = Math.max(0, Number(settings.trollPick) || 0);
        if (settings.trollOn && pick > 0) {
            S.trollT = pick;
            panel.setTrollBox('T:' + pick);
            return;
        }
        let t = 0;
        if (settings.trollOn && rd && turn) {
            try { t = gambits.trollStartMove(rd.board, turn, S.mine); } catch (e) { t = 0; }
        }
        S.trollT = t;
        panel.setTrollBox(settings.trollOn && t > 0 ? 'T:' + t : null);
    }

    function analyze(rd, obs) {
        const my = ++S.job;
        S.autoNote = null;
        const key = keyOf(rd.board, obs.turn);
        const sig = rd.board.join('');
        const hit = S.pre && S.pre.key === key ? S.pre : null;                    // the opponent played what I expected: my answer is (nearly) ready
        if (!hit) {
            if (S.pre) S.pre.dead = true;
            S.pre = null;
            stopAll();
        }
        S.thinking = true;
        S.thinkMsg = hit ? 'Prediction was right: my answer is ready…' : 'Thinking…';
        panel.setStatus(S.thinkMsg);
        const elapsed = S.posAt ? Math.max(0, Date.now() - S.posAt) : 0;
        const autoGuard = settings.automove && obs.turn === S.mine && !obs.turnGuessed && settings.autoDelay > 0 ? autoThinkBudget(settings.autoDelay, elapsed) : 0;
        const ctx = makeCtx(obs.fen, rd.board, obs.turn, () => my !== S.job, (i) => {
            if (my !== S.job || !S.thinking) return;
            S.thinkMsg = 'Thinking… depth ' + i.depth + (i.nodes ? ' · ' + fmtNum(i.nodes) + ' nodes' : '') + (i.ms ? ' · ' + (i.ms / 1000).toFixed(1) + ' s' : '');
            panel.setStatus(S.thinkMsg);
        }, {autoGuard});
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
            if (res.lines) storeEval(key, res.lines, res.info && res.info.depth, res.info && res.info.kind);
            classifyLatest();
            const cur = S.lastRd;
            const bestObj = {obj: moveObj(mv, 'best', winLabel(res.cp, res.mate), res.accuracy !== null && res.accuracy !== undefined ? 'acc ' + Math.round(res.accuracy) : (res.kind === 'gambit' ? 'book' : 'acc ' + Math.round(moveAccuracy(0)))), sig, board: ctx.board};
            // Best / Mid / Worst from the same search: the three boxes (and the squares left free by "Block other squares") are
            // drawn together with the best move, never a moment later.
            const ranks = settings.three && !lowClock(30) ? rankMoves(res.lines, res.move) : [];
            const shown = [bestObj.obj].concat(ranks.map((r) => r.obj));
            const shownUcis = [res.move].concat(ranks.map((r) => r.uci));
            if (settings.danger) {
                const dg = dangerTags(ctx.board, obs.turn, {lines: res.lines, mate: res.mate});
                S.dangerLine = dg.danger ? dg.text : '';
                if (cur && cur.board.join('') === sig) overlay.setDanger(dg.danger ? 'Danger: ' + dg.tags.slice(0, 2).join('; ') : null);
            } else { S.dangerLine = ''; overlay.setDanger(null); }
            if (settings.evalBar && cur && cur.board.join('') === sig) overlay.setEvalBar(evalBarModel(res.cp, res.mate, obs.turn));
            if (cur && cur.board.join('') === sig) {
                overlay.show(cur.el, cur.flipped, shown);
                applyBlocker(cur, ctx.board, shownUcis);
                refreshBadge();
            }
            S.expectBoard = applyUci(ctx.board, res.move);
            S.expectAcc = res.accuracy;
            S.engineLine = engineText(res.info) + (hit ? ' (prepared while the opponent was thinking)' : '');
            const evalLine = evalText(res.cp, res.mate, obs.turn);
            const lineLine = settings.lineShown && res.pv && res.pv.length > 1 ? 'Line: ' + lineText(ctx.board, res.pv, 6) : '';
            say([res.note, evalLine, S.engineLine ? 'Engine: ' + S.engineLine : (res.engine ? 'Engine: ' + res.engine : ''), lineLine].filter(Boolean).join('\n') + (S.guessed ? '\n(Whose turn it is was guessed.)' : ''), describeMove(ctx.board, mv),
                !!(res.info && res.info.kind === 'cloud'));
            if (settings.openingReplies) {
                try { S.openLine = openingLineText(ctx.board, obs.turn, [], gambits.openingName(ctx.board, obs.turn)); } catch (e) { S.openLine = ''; }
            } else S.openLine = '';
            updateOppProfile();
            refreshInfo();
            if (settings.tablebase && pieceCount(ctx.board) <= TB_MAX_PIECES) {
                tablebaseLookup(ctx.fen).then((r) => {
                    if (my !== S.job || S.closed || !r.text) return;
                    S.tbLine = 'Tablebase: ' + r.text;
                    refreshInfo();
                    const c2 = S.lastRd;
                    if (c2 && c2.board.join('') === sig && S.lastText && S.lastText.indexOf('Tablebase:') < 0) {
                        S.lastText += '\n' + S.tbLine;
                        panel.setStatus(S.lastText, S.lastMove, false);
                    }
                }).catch(() => {});
            }
            maybeAutoMove(my, sig, ctx, res, mv, obs);
        }).catch((e) => {
            if (my !== S.job || S.closed || (e && e.cancelled)) return;
            say('No answer: ' + errText(e), null, true);
        });
    }

    /** Premove hint: search our best answer to the opponent's top 2 moves; if it is the same move, show the hint. */
    async function premoveHintFor(my, rd, obs, lines) {
        try {
            const next = other(obs.turn);
            const top2 = lines.filter((l) => l && l.move).slice(0, 2);
            if (top2.length < 2) return;
            const answers = [];
            const pf0 = tracker.predictFen(rd.board, top2[0].move, next);
            const bFirst = pf0.board;
            for (const l of top2) {
                const pf = tracker.predictFen(rd.board, l.move, next);
                try {
                    const rr = await runEngines(['sf', 'pat'], {fen: pf.fen, movetime: 220, multipv: 1, cancelled: () => my !== S.job}, []);
                    answers.push(rr.res.best);
                } catch (e) { answers.push(null); }
            }
            if (my !== S.job || S.closed) return;
            if (sameBestReply(answers)) {
                const ansText = shortMove(bFirst, answers[0]) || answers[0];
                S.premoveLine = premoveHintText(topReplies(rd.board, top2, 2), ansText);
            } else S.premoveLine = '';
            refreshInfo();
        } catch (e) { /* no hint */ }
    }

    // ---------------------------------------------------------------- the opponent's turn: rate my last move, predict the reply, prepare my answer
    async function watch(rd, obs) {
        const my = S.job;
        const key = keyOf(rd.board, obs.turn);
        if (!settings.enabled || S.guessed || lowClock(15) || (!settings.predict && !settings.review)) return;
        let ev = S.evals.get(key);
        let rLines = null;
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
            rLines = r.res.lines;
            ev = storeEval(key, r.res.lines, r.res.depth, r.kind);
            classifyLatest();
            refreshBadge();
        }
        if (!rLines && ev && ev.top) rLines = ev.top;
        if (settings.evalBar && ev) overlay.setEvalBar(evalBarModel(ev.cp, ev.mate, obs.turn));
        if (settings.openingReplies) {
            try { S.openLine = openingLineText(rd.board, obs.turn, rLines || [], gambits.openingName(rd.board, obs.turn)); } catch (e) { S.openLine = ''; }
        } else S.openLine = '';
        updateOppProfile();
        refreshInfo();
        if (settings.premoveHint && rLines && rLines.length >= 2 && ev && ev.best) premoveHintFor(my, rd, obs, rLines);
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
            if (res && res.lines && !pre.dead) storeEval(pkey, res.lines, res.info && res.info.depth, res.info && res.info.kind);
            pre.res = res;
            if (S.pre === pre && my === S.job) updateDebug();
            return res;
        }).catch(() => null);
        if (my === S.job) say(S.lastText || '', S.lastMove);
        S.predLine = 'Prediction: the opponent probably plays ' + pre.text.replace(/^Move the /, '') + '. My answer is being prepared in advance.';
        if (my === S.job) panel.setStatus(waitText(obs), null, false);
    }
    const waitText = (obs) => 'Waiting for the opponent…\nYou play ' + sideName(S.mine) + ', it is ' + sideName(obs.turn) + "'s turn." + (obs.turnGuessed ? '\n(Whose turn it is was guessed. If that is wrong, set "My piece".)' : '') +
        (S.predLine && S.pre ? '\n' + S.predLine : '') + autoNoteText();

    async function onPosition(rd, fresh) {
        overlay.clear();
        S.job++;
        stopAll();                                                      // an old search (e.g. the Best/Mid/Worst pass) must not hold the engine while the move icon is rated
        const obs = tracker.observe(rd.board, rd.last, rd.bottom);
        S.mine = settings.side === 'auto' ? rd.bottom : settings.side;
        if (!obs) {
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
        panel.clearAsk();                                                // a "this looks like a variant" question from an earlier page goes away
        if (fresh && S.turn && S.turn !== obs.turn) {
            if (S.turn === other(S.mine) && obs.turn === S.mine) S.oppTimes.push(Math.max(0, Math.min(600, (Date.now() - (S.turnAt || Date.now())) / 1000)));
            S.turnAt = Date.now();
        } else if (!S.turnAt) S.turnAt = Date.now();
        S.turn = obs.turn;
        S.guessed = obs.turnGuessed;
        S.curFen = obs.fen;
        S.tbLine = ''; S.dangerLine = ''; S.premoveLine = ''; S.openLine = '';
        overlay.setDanger(null);
        updateTrollBox(rd, obs.turn);
        try {
            const opName = settings.opening ? gambits.openingName(rd.board, obs.turn) : '';
            panel.setOpeningLine(opName ? 'Opening: ' + opName : '');
            if (settings.openingReplies) S.openLine = openingLineText(rd.board, obs.turn, [], opName);
        } catch (e) { panel.setOpeningLine(''); }
        const key = rd.board.join('') + obs.turn;
        if (fresh) {
            if (sameBoard(rd.board, START_BOARD)) {                    // a new game
                meter.reset();
                seen.clear();
                S.expectBoard = null;
                S.result = null;
                S.pre = null;
                S.soundKey = '';
            }
            if (settings.sound && obs.turn === S.mine && !obs.turnGuessed && S.soundKey !== key) {
                S.soundKey = key;
                playTurnSound();
            }
            if (S.result && S.resultSig && S.resultSig !== rd.board.join('')) S.result = null;       // the game goes on (a take-back) or it is another game
            if (S.expectBoard && sameBoard(S.expectBoard, rd.board) && S.expectAcc !== null && S.expectAcc !== undefined) meter.add(S.expectAcc);
            S.expectBoard = null;
            if (S.lastPos !== key) seen.set(key, (seen.get(key) || 0) + 1);
            S.lastPos = key;
            recordPosition(rd, obs);
            classifyLatest();
            updateOppProfile();
            refreshInfo();
        }
        refreshBadge();
        if (!S.result && settings.enabled && !S.hidden && settings.review) {
            const nm = S.game.moves.length;
            if (nm && !S.plies[nm - 1]) {
                // the move icon comes first (about 0.2 s), before the main analysis / prediction claims the engine
                await fastRate();
                if (S.lastRd && S.lastRd.board.join('') !== rd.board.join('')) return;  // the page moved on while the icon was rated
            }
        }
        if (S.result) {
            blocker.clear();
            say('GAME OVER: ' + resultWords(S.result).line + '.' + (S.game.moves.length >= 2 ? '\nTap "Game Review" to review it.' : ''));
            return;
        }
        if (!settings.enabled) {
            blocker.clear();
            say('The helper is OFF.');
            return;
        }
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
        S.polls = (S.polls || 0) + 1;
        let delayMs = S.everFound ? (settings.automove ? (settings.autoDelay > 0 && settings.autoDelay <= 300 ? 30 : 60) : 120) : Math.min(8000, 1500 + S.polls * 400);   // faster when Auto move is ON (the delay counts from the new position)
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
                    if (settings.automove) {
                        const pol = automove.policy();
                        if (!pol.ok) stopAuto('Auto move turned itself OFF: ' + pol.why);
                    }
                    pageInfo(rd);
                    const sig = rd.board.join('') + (rd.flipped ? 'f' : 'n');
                    if (sig !== S.stableSig) {
                        S.stableSig = sig;
                        S.stableCount = 1;
                        S.posAt = Date.now();                                     // the Auto move delay counts from this moment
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

    // ---------------------------------------------------------------- Game Review (chess.com style: engine, max time and variations from the settings)
    /** What a finished or running Game Review depends on: changing any of these resets it and starts it again with the new one. */
    const reviewSigNow = () => [settings.reviewEngine, settings.reviewTime, settings.reviewVars, settings.aggressive].join('|');
    /** Called when the engine (or the review settings) changed while a review is open: cancel it, clear the old result, start again. */
    function restartReviewForSettings() {
        S.reviewCancel = true;
        S.review = null;
        S.reviewRestart = false;
        for (const k of ['sf', 'sfFull']) {                              // stop the search of the old engine at once
            try { const e = Engines[k] && Engines[k].engine; if (e && e.abort) e.abort(); } catch (err) { /* not running */ }
        }
        panel.hideReview();
        if (settings.reviewEngine === 'off') {
            panel.setStatus('Game Review was reset because the engine changed. The review engine is OFF — choose Stockfish 19 Lite or Stockfish 19 (full) to review again.', null, true);
            return;
        }
        if (!S.game || S.game.moves.length < 2) return;
        panel.setStatus('Engine changed: the Game Review starts again with ' + (REVIEW_ENGINE_NAMES[settings.reviewEngine] || 'Stockfish 19') + '…');
        if (S.reviewBusy) { S.reviewRestart = true; return; }
        startReview();
    }
    async function startReview() {
        if (S.reviewBusy) return;
        const g = S.game;
        if (g.moves.length < 2) {
            panel.setStatus('Game Review: play at least two moves first. The helper has recorded ' + g.moves.length + ' move' + (g.moves.length === 1 ? '' : 's') + ' of this game.', null, true);
            return;
        }
        if (settings.reviewEngine === 'off') {
            panel.setStatus('Game Review: the analysis engine is OFF. Tap "Review engine" and choose Stockfish 19 Lite or Stockfish 19 (full).', null, true);
            return;
        }
        S.reviewBusy = true;
        S.reviewCancel = false;
        S.reviewSig = reviewSigNow();
        const snapshot = {positions: g.positions.slice(), moves: g.moves.slice()};
        panel.reviewProgress(0, snapshot.moves.length + 1);
        try {
            const engKind = settings.reviewEngine === 'full' ? 'sfFull' : 'sf';
            const eng = await Engines.get(engKind);
            if (S.reviewCancel || S.closed) throw new Error('cancelled');
            // chess.com's analysis settings: Max time (3/5/10/20/30 s) or Unlimited, and Number of variations (1-5).
            // Max time is the TOTAL budget for the whole review: every position gets a share of what is left of it.
            // Unlimited has no time limit: every move is searched to a fixed deep depth (20 Lite / 22 full), like chess.com's
            // unlimited analysis, and the answers are kept for this engine so a second review with it is instant.
            const secs = REVIEW_TIMES.indexOf(Number(settings.reviewTime)) >= 0 ? Number(settings.reviewTime) : 5;
            const totalMs = secs === 0 ? 0 : secs * 1000;
            const depth = secs === 0 ? (engKind === 'full' ? 22 : 20) : 0;
            const analyzeFn = async (fen, mpv, ms, pos, dep) => {
                const r = await eng.analyze({fen, movetime: ms, depth: dep || depth || 0, multipv: mpv, cancelled: () => S.reviewCancel || S.closed});
                if (r.none) return {over: kingAttacked(pos.board, pos.turn) ? 'mate' : 'stalemate'};
                return r;
            };
            const result = await reviewGame(snapshot, analyzeFn, {
                movetime: 300, totalMs, depth, variations: Number(settings.reviewVars) || 3, cancel: () => S.reviewCancel || S.closed,
                cached: (pos) => {
                    const k = keyOf(pos.board, pos.turn);
                    const need = depth || 12;                                          // Unlimited needs the deep depth, a timed review a usable one
                    const e = S.reviewEvals.get(engKind + '|' + k);                   // the same engine's earlier review of this position
                    if (e && !e.over && e.depth >= need && e.pv && e.pv.length) return e;
                    const live = S.evals.get(k);                                       // a live search of the SAME engine only (never another engine's)
                    return live && !live.over && live.depth >= need && live.pv && live.pv.length && live.src === engKind ? live : null;
                },
                isBook: (pos, ply) => ply < 24 && gambits.isBook(pos.board, pos.turn),
                onProgress: (d, t) => panel.reviewProgress(d, t)
            });
            result.names = {me: S.mine};
            result.engineLabel = REVIEW_ENGINE_NAMES[settings.reviewEngine] || 'Stockfish 19';
            for (let i = 0; i < snapshot.positions.length; i++) {
                const p = snapshot.positions[i];
                const ev = result.evs[i];
                if (ev && !ev.over) {
                    const k = keyOf(p.board, p.turn);
                    const stored = Object.assign({}, ev, {depth: ev.depth || depth || 14, src: engKind});
                    S.reviewEvals.set(engKind + '|' + k, stored);
                    S.evals.set(k, stored);
                }
            }
            S.review = result;
            panel.showReview(result, S.mine, scoreOfGame());
        } catch (e) {
            if (!(e && e.message === 'cancelled')) panel.setStatus('Game Review failed: ' + errText(e), null, true);
            panel.hideReview();
        } finally {
            S.reviewBusy = false;
            if (S.reviewRestart) {
                S.reviewRestart = false;
                if (settings.reviewEngine !== 'off' && !S.closed) startReview();
            }
        }
    }
    panel.onReview = startReview;
    /** One-click self-test: reader, engines and isolated adapters, PASS/FAIL. */
    async function runSelfTest() {
        const rows = [];
        let rd = null;
        try { rd = readBoard(); } catch (e) { rd = null; }
        rows.push({name: 'reader', pass: !!(rd && rd.board && rd.board.length === 64 && boardIsSane(rd.board)),
            detail: rd ? (rd.adapter || rd.kind) + ' board, ' + sideName(rd.bottom) + ' at the bottom' : 'no board read'});
        let engOk = false, engDetail = '';
        try {
            const eng = await Engines.get(settings.aggressive ? 'pat' : 'sf');
            const res = await eng.analyze({fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', movetime: 120, multipv: 1, cancelled: () => S.closed});
            engOk = !!(res && res.best && /^[a-h][1-8][a-h][1-8]/.test(res.best));
            engDetail = (eng.label || 'engine') + ' answered ' + (res && res.best);
        } catch (e) { engDetail = errText(e); }
        rows.push({name: 'engines', pass: engOk, detail: engDetail});
        const adOk = SITE_ADAPTERS.length >= 3 && SITE_ADAPTERS.every((a) => a && typeof a.read === 'function' && typeof a.match === 'function');
        let iso = null;
        try { iso = runAdapters([{id: 'broken', match: () => true, read() { throw new Error('test'); }}, {id: 'ok', match: () => true, read() { return {board: START_BOARD.slice()}; }}], 'selftest').rd; } catch (e) { iso = null; }
        rows.push({name: 'adapters', pass: adOk && !!(iso && iso.adapter === 'ok'), detail: SITE_ADAPTERS.map((a) => a.id).join(', ')});
        rows.push({name: 'settings', pass: parseTrollPick('T:42') === 42 && tablebaseText({category: 'draw'}) === 'TB draw', detail: 'helpers and settings'});
        S.selfTest = selfTestReport(rows);
        S.selfTestLine = S.selfTest.text;
        refreshInfo();
        panel.setStatus(S.selfTest.text, null, !S.selfTest.ok);
        updateDebug();
        try { if (window.__chessHelperDebug && typeof window.__chessHelperDebug === 'object') window.__chessHelperDebug.selfTest = S.selfTest; } catch (e) { /* debug only */ }
        return S.selfTest;
    }
    panel.onSelfTest = () => { runSelfTest().then(() => updateDebug(), (e) => panel.setStatus('Self-test failed: ' + errText(e), null, true)); };
    panel.autoPolicy = () => automove.policy();
    panel.attest = (yes) => automove.attest(yes);

    panel.onChange = () => {                                         // a setting changed: look at the position again with the new setting
        // Engine / review settings changed while a review is shown or running: reset it and start again with the new engine.
        const rsig = reviewSigNow();
        if (S.reviewSig && rsig !== S.reviewSig) {
            S.reviewSig = rsig;
            if (panel.reviewOpen()) restartReviewForSettings();
        } else {
            S.reviewSig = rsig;
        }
        S.actedSig = '';
        S.forceAgain = true;
        if (S.pre) S.pre.dead = true;
        S.pre = null;
        blocker.clear();
        if (!settings.trollOn) { S.trollT = 0; panel.setTrollBox(null); }
        siteArrows.set(settings.hideArrows && S.everFound);
        if (!settings.enabled) overlay.clear();
        else refreshBadge();
        if (settings.aggressive) Engines.get('pat').catch(() => {});
        updateDebug();
    };
    panel.onClose = () => {
        S.closed = true;
        S.job++;
        S.reviewCancel = true;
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
        refreshBadge();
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

