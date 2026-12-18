
    // ====================================================================== settings
    const DEFAULTS = {
        enabled: true, side: 'auto', thinkLevel: 2, rating: 'auto', human: false, aggressive: false, fastMate: true, avoidDraws: false, three: true, block: 0, lineShown: true, automove: false, gambit: 1, predict: true, hideArrows: true, icons: true, anEngine: 'lite', anTime: 5, anLines: 3, troll: 0,
        hideDebug: true, x: null, y: 60, collapsed: false, features: true, shown: {}
    };
    const THINK_MS = [200, 900, 2500, 7000];
    const THINK_NAMES = ['Instant', 'Fast', 'Normal', 'Deep'];
    const BLOCK_NAMES = ['OFF', 'On', 'Black'];
    const GAMBIT_NAMES = ['OFF', 'Traps', 'Troll Gambit'];
    // the analysis settings of chess.com (Settings > Engine > Analysis): the engine, the longest time for one position, the number of variations
    const AN_ENGINES = [['lite', 'Stockfish 19 Lite (1.6 MB)'], ['full', 'Stockfish 19 (95 MB)'], ['off', 'Engine off']];
    const AN_TIMES = [3, 5, 10, 20, 30, 0];                                  // seconds; 0 = unlimited (until the position changes)
    const anTimeName = (s) => (s ? s + ' s' : 'Unlimited');
    const RATING_CYCLE = ['auto', '800', '1200', '1600', '2000', '2400'];
    const SF_NAME = 'Stockfish 19', PAT_NAME = 'Patricia 5.1';
    const REPO = 'hhhhhahajnzannzj/chess-helper';
    // Stockfish 19 (the npm package "stockfish" 19.0.2, built by chess.com's Stockfish.js). The package is bigger than 150 MB, which the jsDelivr
    // limit may refuse, so unpkg and a copy of the lite build in this project's repository follow.
    const SF_FILES = [
        ['https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-lite-single.js', 'https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-lite-single.wasm'],
        ['https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-lite-single.js', 'https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-lite-single.wasm'],
        ['https://raw.githubusercontent.com/' + REPO + '/main/userscript/engines/stockfish-19-lite-single.js', 'https://raw.githubusercontent.com/' + REPO + '/main/userscript/engines/stockfish-19-lite-single.wasm'],
        ['https://raw.githubusercontent.com/' + REPO + '/userscript-2.3/userscript/engines/stockfish-19-lite-single.js', 'https://raw.githubusercontent.com/' + REPO + '/userscript-2.3/userscript/engines/stockfish-19-lite-single.wasm']
    ];
    const SF_FULL_FILES = [                                                      // the 95 MB build (single thread): only unpkg can serve a file this big
        ['https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-single.js', 'https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-single.wasm'],
        ['https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-single.js', 'https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-single.wasm']
    ];
    const PAT_FILES = [
        'https://raw.githubusercontent.com/' + REPO + '/main/userscript/engines/patricia-5.1.wasm',
        'https://cdn.jsdelivr.net/gh/' + REPO + '@main/userscript/engines/patricia-5.1.wasm',
        'https://raw.githubusercontent.com/' + REPO + '/human-like/userscript/engines/patricia-5.1.wasm',
        'https://cdn.jsdelivr.net/gh/' + REPO + '@human-like/userscript/engines/patricia-5.1.wasm',
        'https://raw.githubusercontent.com/' + REPO + '/userscript-2.3/userscript/engines/patricia-5.1.wasm'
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
    if (store.get('icons', null) === null) {                           // 2.2 called this setting "review"
        const oldIcons = store.get('review', null);
        if (typeof oldIcons === 'boolean') settings.icons = oldIcons;
    }
    if (!AN_ENGINES.some((x) => x[0] === settings.anEngine)) settings.anEngine = 'lite';
    if (!AN_TIMES.includes(settings.anTime)) settings.anTime = 5;
    settings.anLines = Math.max(1, Math.min(5, Math.round(settings.anLines) || 3));
    settings.troll = Math.max(0, Math.min(60, Math.round(settings.troll) || 0));
    settings.automove = false;                                         // Auto move starts OFF on every page (it is never remembered)
    const save = (k, v) => {
        settings[k] = v;
        if (k !== 'automove') store.set(k, v);
    };
    /** The rating the helper plays like: a rating picked by hand, or (auto) the one read from the page; 0 = unknown. */
    const eloNumber = (pageRating) => {
        const n = settings.rating === 'auto' ? Number(pageRating) : parseInt(settings.rating, 10);
        return Number.isFinite(n) && n >= ACC.ELO_MIN ? Math.min(n, ACC.ELO_MAX) : 0;
    };
