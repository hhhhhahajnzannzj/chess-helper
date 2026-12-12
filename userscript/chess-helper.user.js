// ==UserScript==
// @name         Chess Helper - box and arrow on the board (no AI)
// @namespace    https://github.com/hhhhhahajnzannzj/chess-helper
// @version      1.0.0
// @description  Reads the board of the page itself (no screenshot, no AI), finds the best move with Stockfish and draws the blue boxes and the arrow on the board. The helper panel opens by itself.
// @author       Chess Helper
// @license      GPL-3.0-or-later
// @match        https://www.chess.com/*
// @match        https://lichess.org/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      cdn.jsdelivr.net
// @connect      lichess.org
// @downloadURL  https://raw.githubusercontent.com/hhhhhahajnzannzj/chess-helper/main/userscript/chess-helper.user.js
// @updateURL    https://raw.githubusercontent.com/hhhhhahajnzannzj/chess-helper/main/userscript/chess-helper.user.js
// ==/UserScript==

/*
 * Chess Helper for websites (chess.com and lichess.org).
 *
 *  - It reads the pieces from the page (the web page's own board), so nothing is screenshotted and no AI is used.
 *  - Stockfish 18 (lite, WebAssembly, single thread - the build chess.com sponsors) runs in your browser. It is downloaded once from
 *    cdn.jsdelivr.net (about 7 MB). If the browser forbids it, the script asks the free Lichess "cloud eval" instead (only
 *    positions that Lichess already knows).
 *  - On YOUR turn the BLUE box on the piece, the BLUE box on the square it goes to, and the arrow are drawn on the board.
 *  - It never moves a piece for you.
 *
 * Fair play: use it for analysis, puzzles, practice and games against the computer. chess.com and lichess forbid engine help in
 * games against other people.  Stockfish.js is GPL-3.0 (c) the Stockfish developers and Chess.com, LLC.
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

    const CORE = {START_BOARD, idx, fileOf, rankOf, sqName, sqFromName, colorOf, other, sameBoard, kingAttacked, moverOf, moverFromLast, boardIsSane,
        PositionTracker, boardToFen, parseUci, describeMove, evalText, parseInfo};

    if (typeof module !== 'undefined' && module.exports) {           // Node tests
        module.exports = CORE;
        return;
    }
    if (window.top !== window.self) return;                            // not inside the frames of the page
    if (window.__chessHelperRunning) return;
    window.__chessHelperRunning = true;

    // ====================================================================== settings
    const DEFAULTS = {enabled: true, both: false, think: 1, elo: 0, x: null, y: 60, collapsed: false};
    const THINK_MS = [600, 1500, 4000];
    const THINK_NAMES = ['Fast', 'Normal', 'Deep'];
    const ENGINE_JS = 'https://cdn.jsdelivr.net/npm/stockfish@18.0.7/bin/stockfish-18-lite-single.js';
    const ENGINE_WASM = 'https://cdn.jsdelivr.net/npm/stockfish@18.0.7/bin/stockfish-18-lite-single.wasm';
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
    for (const k of Object.keys(DEFAULTS)) settings[k] = store.get(k, DEFAULTS[k]);
    const save = (k, v) => {
        settings[k] = v;
        store.set(k, v);
    };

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
        return {board, last: last.length === 2 ? last : [], bottom: flipped ? 'b' : 'w', flipped, el, rect};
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
        return {board, last: last.length === 2 ? last : [], bottom: flipped ? 'b' : 'w', flipped, el: cb, rect};
    }

    function readBoard() {
        const h = location.hostname;
        try {
            if (h.endsWith('chess.com')) return readChessCom();
            if (h.endsWith('lichess.org')) return readLichess();
        } catch (e) { /* the page changed under us: try again on the next look */ }
        return null;
    }

    // ====================================================================== the engine
    function gmGet(url, type) {
        return new Promise((resolve, reject) => {
            if (typeof GM_xmlhttpRequest !== 'function') {
                fetch(url).then((r) => (type === 'text' ? r.text() : r.arrayBuffer())).then(resolve, reject);
                return;
            }
            GM_xmlhttpRequest({
                method: 'GET', url, responseType: type === 'text' ? 'text' : 'arraybuffer', timeout: 120000,
                onload: (r) => (r.status >= 200 && r.status < 300 ? resolve(r.response) : reject(new Error('HTTP ' + r.status))),
                onerror: () => reject(new Error('network error')),
                ontimeout: () => reject(new Error('timeout'))
            });
        });
    }

    /** One UCI engine in a Web Worker. Only one search runs at a time; a new request stops the old one. */
    class UciEngine {
        constructor(worker) {
            this.w = worker;
            this.lineHandlers = new Set();
            this.busy = null;
            this.next = null;
            this.optKey = '';
            worker.onmessage = (e) => {
                const line = typeof e.data === 'string' ? e.data : String(e.data);
                for (const h of [...this.lineHandlers]) h(line);
                this.onLine(line);
            };
        }

        send(c) {
            this.w.postMessage(c);
        }

        waitFor(token, ms) {
            return new Promise((resolve, reject) => {
                const t = setTimeout(() => {
                    this.lineHandlers.delete(h);
                    reject(new Error('the engine did not say "' + token + '"'));
                }, ms);
                const h = (line) => {
                    if (line.indexOf(token) === 0) {
                        clearTimeout(t);
                        this.lineHandlers.delete(h);
                        resolve(line);
                    }
                };
                this.lineHandlers.add(h);
            });
        }

        async handshake() {
            const u = this.waitFor('uciok', 25000);
            this.send('uci');
            await u;
            this.send('setoption name Threads value 1');
            this.send('setoption name Hash value 32');
            const r = this.waitFor('readyok', 25000);
            this.send('isready');
            await r;
        }

        options(elo) {
            const key = String(elo || 0);
            if (key === this.optKey) return;
            this.optKey = key;
            if (elo > 0) {
                this.send('setoption name UCI_LimitStrength value true');
                this.send('setoption name UCI_Elo value ' + Math.max(1320, Math.min(3190, elo)));
            } else {
                this.send('setoption name UCI_LimitStrength value false');
            }
        }

        /** @returns {Promise<{best, cp, mate, pv}|null>} null = replaced by a newer request */
        analyze(fen, movetime, elo) {
            return new Promise((resolve) => {
                const req = {fen, movetime, elo, resolve, info: null};
                if (this.busy) {
                    if (this.next) this.next.resolve(null);
                    this.next = req;
                    this.send('stop');
                    return;
                }
                this.start(req);
            });
        }

        start(req) {
            this.busy = req;
            this.options(req.elo);
            this.send('position fen ' + req.fen);
            this.send('go movetime ' + req.movetime);
        }

        onLine(line) {
            const req = this.busy;
            if (!req) return;
            if (line.indexOf('info ') === 0) {
                const inf = parseInfo(line);
                if (inf && inf.multipv === 1) req.info = inf;
            } else if (line.indexOf('bestmove') === 0) {
                this.busy = null;
                const best = line.split(/\s+/)[1];
                if (this.next) {
                    req.resolve(null);
                    const n = this.next;
                    this.next = null;
                    this.start(n);
                } else {
                    const inf = req.info || {};
                    req.resolve({best, cp: inf.cp === undefined ? null : inf.cp, mate: inf.mate === undefined ? null : inf.mate, pv: inf.pv || []});
                }
            }
        }
    }

    async function loadWorkerEngine(setStatus) {
        setStatus('Engine: downloading Stockfish 18 (about 7 MB, only the first time)…');
        const [js, wasm] = await Promise.all([gmGet(ENGINE_JS, 'text'), gmGet(ENGINE_WASM, 'arraybuffer')]);
        const jsUrl = URL.createObjectURL(new Blob([js], {type: 'text/javascript'}));
        const attempts = [
            () => URL.createObjectURL(new Blob([wasm], {type: 'application/wasm'})),     // the file we already have
            () => ENGINE_WASM                                                           // the worker downloads it itself
        ];
        let lastError = null;
        for (const mk of attempts) {
            let w = null;
            try {
                setStatus('Engine: starting…');
                w = new Worker(jsUrl + '#' + encodeURIComponent(mk()));
                const e = new UciEngine(w);
                await e.handshake();
                return e;
            } catch (err) {
                lastError = err;
                if (w) w.terminate();
            }
        }
        throw lastError || new Error('the engine could not start');
    }

    /** The Lichess cloud eval as a last resort (only positions that Lichess already has). */
    class CloudEngine {
        analyze(fen) {
            return new Promise((resolve, reject) => {
                const url = CLOUD_EVAL + '?multiPv=1&fen=' + encodeURIComponent(fen);
                const done = (status, text) => {
                    if (status === 404) return reject(new Error('Lichess has no stored evaluation for this position'));
                    if (status < 200 || status >= 300) return reject(new Error('Lichess answered ' + status));
                    try {
                        const j = JSON.parse(text);
                        const pv = j.pvs && j.pvs[0];
                        if (!pv || !pv.moves) return reject(new Error('no move in the answer'));
                        const moves = pv.moves.split(' ');
                        resolve({best: moves[0], cp: pv.cp === undefined ? null : pv.cp, mate: pv.mate === undefined ? null : pv.mate, pv: moves});
                    } catch (e) {
                        reject(e);
                    }
                };
                if (typeof GM_xmlhttpRequest === 'function') {
                    GM_xmlhttpRequest({method: 'GET', url, timeout: 15000, onload: (r) => done(r.status, r.responseText),
                        onerror: () => reject(new Error('network error')), ontimeout: () => reject(new Error('timeout'))});
                } else {
                    fetch(url).then((r) => r.text().then((t) => done(r.status, t)), reject);
                }
            });
        }
    }

    // ====================================================================== the overlay on the board (boxes + arrow)
    const SVGNS = 'http://www.w3.org/2000/svg';
    const overlay = (() => {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483000;';
        const svg = document.createElementNS(SVGNS, 'svg');
        svg.setAttribute('viewBox', '0 0 8 8');
        svg.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none;';
        host.appendChild(svg);
        let state = null;                                  // {el, flipped, from, to, important}
        const cell = (i, flipped) => {
            const f = fileOf(i), r = rankOf(i);
            return [flipped ? 7 - f : f, flipped ? r : 7 - r];
        };
        const mk = (name, attrs) => {
            const e = document.createElementNS(SVGNS, name);
            for (const k of Object.keys(attrs)) e.setAttribute(k, attrs[k]);
            return e;
        };
        function draw() {
            while (svg.firstChild) svg.removeChild(svg.firstChild);
            if (!state) return;
            const [fx, fy] = cell(state.from, state.flipped), [tx, ty] = cell(state.to, state.flipped);
            const blue = '#1e88e5';
            for (const [x, y] of [[fx, fy], [tx, ty]]) {
                svg.appendChild(mk('rect', {x: x + 0.04, y: y + 0.04, width: 0.92, height: 0.92, fill: 'rgba(30,136,229,0.28)', stroke: blue, 'stroke-width': 0.07, rx: 0.06}));
            }
            const x1 = fx + 0.5, y1 = fy + 0.5, x2 = tx + 0.5, y2 = ty + 0.5;
            const len = Math.hypot(x2 - x1, y2 - y1) || 1;
            const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
            const head = 0.34, back = 0.42;
            const ex = x2 - ux * back, ey = y2 - uy * back;
            svg.appendChild(mk('line', {x1: x1 + ux * 0.28, y1: y1 + uy * 0.28, x2: ex, y2: ey, stroke: blue, 'stroke-width': 0.17, 'stroke-linecap': 'round', opacity: 0.9}));
            const px = -uy, py = ux;
            svg.appendChild(mk('polygon', {points: [x2 - ux * 0.08, y2 - uy * 0.08, ex + px * head, ey + py * head, ex - px * head, ey - py * head].join(','), fill: blue, opacity: 0.95}));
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
        return {
            host,
            show(el, flipped, from, to) {
                state = {el, flipped, from, to};
                if (!host.isConnected) document.documentElement.appendChild(host);
                draw();
                place();
                if (!raf) raf = requestAnimationFrame(loop);
            },
            clear() {
                state = null;
                draw();
                place();
            },
            shown: () => !!state
        };
    })();

    // ====================================================================== the helper panel (opens by itself)
    const panel = (() => {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;z-index:2147483600;left:0;top:0;';
        const root = host.attachShadow({mode: 'open'});
        root.innerHTML = '<style>' +
            ':host{all:initial}.card{font:13px/1.35 system-ui,sans-serif;color:#e8ecf4;background:#232838;border:1px solid #3d4660;border-radius:12px;width:262px;box-shadow:0 6px 24px rgba(0,0,0,.45);overflow:hidden}' +
            '.head{display:flex;align-items:center;gap:6px;padding:8px 10px;background:#2d3550;cursor:grab;touch-action:none;user-select:none}' +
            '.head b{flex:1;font-size:14px}.head button{all:unset;cursor:pointer;padding:0 6px;font-size:16px}' +
            '.body{padding:9px 10px;display:flex;flex-direction:column;gap:7px}.status{white-space:pre-wrap;min-height:38px}.move{font-weight:700;color:#7cc4ff}' +
            '.row{display:flex;gap:6px}.row>*{flex:1}button.b,select,input{all:unset;box-sizing:border-box;background:#34405f;color:#fff;border-radius:8px;padding:6px 8px;text-align:center;cursor:pointer;min-width:0}' +
            'input{cursor:text;background:#1b1f2d;border:1px solid #3d4660}button.on{background:#1f6b35}.note{font-size:11px;color:#9aa4bd}</style>' +
            '<div class="card"><div class="head" id="drag"><span>♞</span><b>Chess Helper</b><button id="min" title="Hide / show">–</button></div>' +
            '<div class="body" id="body"><div class="status" id="status">Starting…</div>' +
            '<div class="row"><button class="b" id="power">Helper: ON</button><select id="show"><option value="0">Show: my side</option><option value="1">Show: both sides</option></select></div>' +
            '<div class="row"><select id="think"><option value="0">Think: Fast</option><option value="1">Think: Normal</option><option value="2">Think: Deep</option></select>' +
            '<input id="elo" type="number" min="0" max="3190" placeholder="Elo (0 = max)"><button class="b" id="setelo" style="flex:0 0 auto">Set</button></div>' +
            '<div class="note">Blue boxes + arrow on the board, on your turn. For analysis, puzzles, practice and games against the computer: the sites forbid engine help against people.</div></div></div>';
        const $ = (id) => root.getElementById(id);
        const api = {
            host,
            setStatus(text, move) {
                const s = $('status');
                s.textContent = '';
                if (move) {
                    const m = document.createElement('div');
                    m.className = 'move';
                    m.textContent = move;
                    s.appendChild(m);
                }
                s.appendChild(document.createTextNode(text || ''));
            },
            refresh() {
                $('power').textContent = 'Helper: ' + (settings.enabled ? 'ON' : 'OFF');
                $('power').className = 'b' + (settings.enabled ? ' on' : '');
                $('show').value = settings.both ? '1' : '0';
                $('think').value = String(settings.think);
                $('elo').value = settings.elo > 0 ? settings.elo : '';
                $('body').style.display = settings.collapsed ? 'none' : 'flex';
            },
            onChange: () => {}
        };
        function clampPos() {
            const w = window.innerWidth, h = window.innerHeight;
            const x = settings.x === null ? Math.max(0, w - 278) : settings.x;
            const y = settings.y;
            host.style.left = Math.max(0, Math.min(w - 60, x)) + 'px';
            host.style.top = Math.max(0, Math.min(h - 40, y)) + 'px';
        }
        let drag = null;
        $('drag').addEventListener('pointerdown', (e) => {
            if (e.target.id === 'min') return;
            drag = {dx: e.clientX - host.offsetLeft, dy: e.clientY - host.offsetTop};
            $('drag').setPointerCapture(e.pointerId);
        });
        $('drag').addEventListener('pointermove', (e) => {
            if (!drag) return;
            host.style.left = e.clientX - drag.dx + 'px';
            host.style.top = e.clientY - drag.dy + 'px';
        });
        $('drag').addEventListener('pointerup', () => {
            if (!drag) return;
            drag = null;
            save('x', host.offsetLeft);
            save('y', host.offsetTop);
            clampPos();
        });
        $('min').addEventListener('click', () => {
            save('collapsed', !settings.collapsed);
            api.refresh();
        });
        $('power').addEventListener('click', () => {
            save('enabled', !settings.enabled);
            api.refresh();
            api.onChange();
        });
        $('show').addEventListener('change', (e) => {
            save('both', e.target.value === '1');
            api.onChange();
        });
        $('think').addEventListener('change', (e) => {
            save('think', Number(e.target.value));
            api.onChange();
        });
        const setElo = () => {
            const v = Math.max(0, Math.min(3190, Math.round(Number($('elo').value) || 0)));
            save('elo', v);
            api.refresh();
            api.onChange();
        };
        $('setelo').addEventListener('click', setElo);
        $('elo').addEventListener('keydown', (e) => {
            e.stopPropagation();                              // typing here must not trigger the site's keyboard shortcuts
            if (e.key === 'Enter') setElo();
        });
        $('elo').addEventListener('keyup', (e) => e.stopPropagation());
        $('elo').addEventListener('keypress', (e) => e.stopPropagation());
        window.addEventListener('resize', clampPos);
        api.mount = () => {
            if (!host.isConnected) document.documentElement.appendChild(host);
            clampPos();
            api.refresh();
        };
        return api;
    })();

    // ====================================================================== the main loop
    let engine = null;                 // UciEngine or CloudEngine
    let engineState = 'idle';          // idle | loading | ready | failed
    let engineName = '';
    const tracker = new PositionTracker();
    let lastSig = null, stableCount = 0, shownFen = null, wantedFen = null, noBoardSince = 0;

    async function ensureEngine() {
        if (engineState !== 'idle') return;
        engineState = 'loading';
        try {
            engine = await loadWorkerEngine((t) => panel.setStatus(t));
            engineName = 'Stockfish 18';
            engineState = 'ready';
        } catch (err) {
            try {
                engine = new CloudEngine();
                engineName = 'Lichess cloud eval';
                engineState = 'ready';
                panel.setStatus('The engine could not start in this page (' + (err && err.message ? err.message : err) + '). Using the Lichess cloud eval instead (only known positions).');
            } catch (e2) {
                engineState = 'failed';
            }
        }
        lastSig = null;
    }

    function signature(rd) {
        return rd.board.join('') + '|' + (rd.flipped ? 'f' : 'n') + '|' + rd.last.join(',');
    }

    async function analyzeNow(rd, pos) {
        const fen = pos.fen;
        wantedFen = fen;
        panel.setStatus('thinking…');
        let res = null;
        try {
            res = await engine.analyze(fen, THINK_MS[settings.think] || 1500, settings.elo);
        } catch (err) {
            if (wantedFen === fen) panel.setStatus('No answer: ' + (err && err.message ? err.message : err));
            return;
        }
        if (!res || wantedFen !== fen) return;               // replaced by a newer position
        const mv = parseUci(res.best);
        if (!mv) {
            panel.setStatus('No move here (the game is over?).');
            return;
        }
        shownFen = fen;
        const tail = [evalText(res.cp, res.mate, pos.turn), engineName + (settings.elo > 0 ? ', elo ' + settings.elo : ''), pos.turnGuessed ? 'Turn was guessed: it follows the next move.' : '']
            .filter(Boolean).join('\n');
        panel.setStatus(tail, describeMove(rd.board, mv));
        overlay.show(rd.el, rd.flipped, mv.from, mv.to);
    }

    function tick() {
        try {
            if (!settings.enabled) {
                overlay.clear();
                shownFen = wantedFen = null;
                return;
            }
            const rd = readBoard();
            if (!rd) {
                if (overlay.shown()) overlay.clear();
                if (!noBoardSince) noBoardSince = Date.now();
                if (Date.now() - noBoardSince > 1500) panel.setStatus('Waiting for a board… open a game, a puzzle or the analysis page.');
                shownFen = wantedFen = null;
                lastSig = null;
                return;
            }
            noBoardSince = 0;
            const sig = signature(rd);
            if (sig !== lastSig) {                            // the board changed: the old arrow is wrong now
                lastSig = sig;
                stableCount = 0;
                if (overlay.shown()) overlay.clear();
                shownFen = wantedFen = null;
                return;
            }
            if (++stableCount !== 2) return;                  // act when the board has stayed the same for two looks
            if (engineState === 'idle') {
                ensureEngine();
                return;
            }
            if (engineState !== 'ready') {
                if (engineState === 'failed') panel.setStatus('The engine could not start.');
                return;
            }
            const pos = tracker.observe(rd.board, rd.last, rd.bottom);
            if (!pos) {
                panel.setStatus('This board cannot be read yet (a king is missing, or the position is impossible).');
                return;
            }
            const mine = pos.turn === rd.bottom;
            if (!mine && !settings.both) {
                panel.setStatus("Opponent's turn. The helper waits for their move.");
                return;
            }
            analyzeNow(rd, pos);
        } catch (e) {
            panel.setStatus('Helper error: ' + (e && e.message ? e.message : e));
        }
    }

    panel.onChange = () => {                                  // a setting changed: work the position out again
        lastSig = null;
        overlay.clear();
        shownFen = wantedFen = null;
    };
    panel.mount();
    panel.setStatus('Looking for the board…');
    setInterval(tick, 160);
})();
