
    // ====================================================================== settings
    const DEFAULTS = {
        enabled: true, side: 'auto', think: 1, elo: '', human: false, aggressive: false, fastMate: true, avoidDraws: false, automove: false,
        hideDebug: true, x: null, y: 60, collapsed: false, features: true, shown: {}
    };
    const THINK_MS = [500, 1200, 3500];
    const THINK_NAMES = ['Fast', 'Normal', 'Deep'];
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
    const save = (k, v) => {
        settings[k] = v;
        store.set(k, v);
    };
    /** The typed elo as a number (0 = none typed or off). */
    const eloNumber = () => {
        const n = parseInt(String(settings.elo).replace(/[^0-9]/g, ''), 10);
        return Number.isFinite(n) && n >= ACC.ELO_MIN ? Math.min(n, ACC.ELO_MAX) : 0;
    };

