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
