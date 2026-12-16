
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
