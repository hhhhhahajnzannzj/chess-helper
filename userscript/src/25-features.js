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
