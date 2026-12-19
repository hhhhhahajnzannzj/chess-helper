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
