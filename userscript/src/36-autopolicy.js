
    // ====================================================================== where Auto move is allowed
    /**
     * Auto move may only play on offline / local boards, against the computer (bots), in puzzles and on analysis boards. Never in a game
     * against a person: engine help or auto-play there breaks the rules of chess sites. Anything that is not recognised is refused.
     * @param f {protocol, hostname, pathname, opponent: {name, profileLink, botTitle} | null}
     * @returns {ok, kind: 'offline'|'bot'|'puzzle'|'analysis'|null, why}
     */
    function autoPolicy(f) {
        const host = String((f && f.hostname) || '').toLowerCase().replace(/^\[|\]$/g, '');
        const path = String((f && f.pathname) || '/');
        const yes = (kind, why) => ({ok: true, kind, why});
        const no = (why) => ({ok: false, kind: null, why});
        if (f && f.protocol === 'file:') return yes('offline', 'a file on this computer');
        if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.localhost')) return yes('offline', 'a local page');
        const on = (d) => host === d || host.endsWith('.' + d);
        if (on('chess.com')) {
            if (/^\/play\/computer(\/|$)/i.test(path)) return yes('bot', 'a game against the computer');
            if (/^\/(puzzles?|lessons?|drills?)(\/|$)/i.test(path)) return yes('puzzle', 'a puzzle or lesson page');
            if (/^\/(practice|analysis|explorer|library|learn)(\/|$)/i.test(path)) return yes('analysis', 'a practice or analysis page');
            return no('This chess.com page is not a game against the computer (/play/computer), a puzzle, a lesson, practice or analysis.');
        }
        if (on('lichess.org')) {
            if (/^\/(training|streak|storm|racer)(\/|$)/i.test(path)) return yes('puzzle', 'a puzzle page');
            if (/^\/(analysis|editor|practice|study|learn)(\/|$)/i.test(path)) return yes('analysis', 'an analysis, practice or study board');
            if (/^\/[A-Za-z0-9]{8}([A-Za-z0-9]{4})?(\/(white|black))?\/?$/.test(path)) {            // a game: only when the opponent is the computer or a BOT account
                const o = f && f.opponent;
                if (!o) return no('Lichess game: the opponent could not be read, so it is treated as a person.');
                if (o.botTitle) return yes('bot', 'a game against a BOT account');
                if (!o.profileLink && /stockfish|fairy|level\s*\d|\bai\b|computer/i.test(o.name || '')) return yes('bot', 'a game against the computer');
                return no('The opponent on this Lichess game looks like a person.');
            }
            return no('This Lichess page is not a game against the computer, a puzzle or an analysis board.');
        }
        return no('This website is not recognised as an offline board, a puzzle, an analysis board or a game against the computer.');
    }
