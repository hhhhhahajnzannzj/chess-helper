
    // ====================================================================== settings
    const DEFAULTS = {
        enabled: true, side: 'auto', thinkLevel: 2, elo: '', human: false, aggressive: false, fastMate: true, avoidDraws: false, three: true, block: 0, lineShown: true, automove: false,
        hideDebug: true, x: null, y: 60, collapsed: false, features: true, shown: {}
    };
    const THINK_MS = [150, 500, 1200, 3500];
    const THINK_NAMES = ['Instant', 'Fast', 'Normal', 'Deep'];
    const BLOCK_NAMES = ['OFF', 'Dim', 'Black'];
    const SF_NAME = 'Stockfish 19', PAT_NAME = 'Patricia 5.1';
    const SF_FILES = [
        ['https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-lite-single.js', 'https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-lite-single.wasm'],
        ['https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-lite-single.js', 'https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-lite-single.wasm']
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
    settings.automove = false;                                         // Auto move starts OFF on every page (it is never remembered)
    const save = (k, v) => {
        settings[k] = v;
        if (k !== 'automove') store.set(k, v);
    };
    /** The typed elo as a number (0 = none typed or off). */
    const eloNumber = () => {
        const n = parseInt(String(settings.elo).replace(/[^0-9]/g, ''), 10);
        return Number.isFinite(n) && n >= ACC.ELO_MIN ? Math.min(n, ACC.ELO_MAX) : 0;
    };

