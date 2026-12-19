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


