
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

