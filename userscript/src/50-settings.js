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

