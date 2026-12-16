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

