    // ====================================================================== board reader registry (isolated per-site adapters)
    // Each site lives in its own adapter module (30a chess.com, 30b lichess.org, 30c generic). A change or an error in one
    // adapter cannot break another: every adapter call is wrapped, and the next matching adapter answers instead.
    const SITE_ADAPTERS = [chessComAdapter, lichessAdapter, genericAdapter];
    let SITE_ADAPTER_ERRORS = [];
    function runAdapters(adapters, host, opts) {
        const o = opts || {};
        const errors = [];
        const list = o.siteAdapters === false ? adapters.filter((a) => a.id === 'generic') : adapters;
        for (const a of list) {
            let matched = false;
            try { matched = a.match ? !!(a.match(host)) : true; } catch (e) { errors.push(a.id + ' match: ' + errText(e)); continue; }
            if (!matched) continue;
            try {
                const rd = a.read();
                if (rd) { rd.adapter = a.id; return {rd, adapter: a.id, errors}; }
            } catch (e) { errors.push(a.id + ': ' + errText(e)); }
        }
        return {rd: null, adapter: null, errors};
    }
    function readBoard() {
        let host = '';
        try { host = location.hostname; } catch (e) { /* no location */ }
        const r = runAdapters(SITE_ADAPTERS, host, {siteAdapters: settings.siteAdapters !== false});
        SITE_ADAPTER_ERRORS = r.errors;
        return r.rd;
    }
