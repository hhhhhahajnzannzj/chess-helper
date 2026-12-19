    // ====================================================================== Auto move: plays the suggested move on the page by itself (opt-in, remembered across pages)
    // It works on every page where the helper finds a board (no page restriction). The website is detected first (chess.com,
    // lichess.org or another chess site) because each site handles input differently:
    //   - chess.com: the board's own game object (wc-chess-board.game.move) first; then the board's pointerdown/pointerup at the
    //     square centres (the way the site itself reads a click); then mouse / pointer / touch events.
    //   - lichess.org: the board (Chessground) refuses every event a script makes (its input starts with "if (!e.isTrusted) return"),
    //     so the move goes through the page's own connection first (the WebSocket JSON message {"t":"move","d":{"u":...}} that the
    //     page itself sends), then through a socket object on the page, then clicks as a last try.
    //   - other sites: mouse click, board click, drag, touch tap, with full pointer / mouse / touch event sequences.
    // After every try it looks at the board again and only counts the move as played when the board really changed. One move is
    // never sent twice.
    const automove = (() => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const T0 = Date.now();
        const logLines = [];
        /** One line of the Auto move log (shown in the helper window when "Hide debug" is off, and in the browser console as "debug"). */
        const alog = (m) => {
            logLines.push(((Date.now() - T0) / 1000).toFixed(1) + 's ' + m);
            if (logLines.length > 60) logLines.shift();
            try { console.debug('[Chess Helper] auto move: ' + m); } catch (e) { /* no console */ }
        };
        let busy = false;
        let lastTry = {key: '', t: 0};

        // ---- is this page one where Auto move may play? (autoPolicy: never in a game against a person)
        function opponentFacts() {
            let top = null;
            try {
                top = document.querySelector('.ruser-top, .player-component.player-top, #board-layout-player-top, [class*="player-top" i], .board-layout-top, [data-player="top"]');
            } catch (e) { top = null; }
            if (!top) return null;
            const text = (top.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120);
            const ut = top.querySelector('.utitle, [class*="title" i]');
            return {
                name: text, botWord: /\b(bots?|engine|computer|stockfish|komputer|lawan bot|level\s*\d+)\b/i.test(text),
                profileLink: !!top.querySelector('a[href*="/@/"], a[href*="/member/"]'),
                botTitle: !!(ut && /^bot$/i.test((ut.textContent || '').trim()))
            };
        }
        let attestedKey = '';
        const pageKey = () => location.hostname + location.pathname;
        /** The person said: the opponent on THIS page is the computer. Only for this page; it ends when the page address changes. */
        function attest(yes) {
            attestedKey = yes ? pageKey() : '';
        }
        function policy() {
            try {
                return autoPolicy({protocol: location.protocol, hostname: location.hostname, pathname: location.pathname, attested: !!attestedKey && attestedKey === pageKey(), opponent: opponentFacts()});
            } catch (e) {
                return {ok: false, kind: null, why: 'The page could not be checked (' + errText(e) + ').'};
            }
        }

        // ---- capture the page's WebSocket objects (document-start): Lichess moves are sent as JSON on its own socket.
        // It is the page's real WebSocket (wrapped transparently: prototype and statics are kept), so everything else works as before.
        const WS_HOOK = (() => {
            try {
                const W = unsafeWin();
                if (!W || W.__chhWsHook) return W ? W.__chhWsHook : null;
                const Orig = W.WebSocket;
                if (!Orig) return null;
                const list = [];
                const Patched = function (url, protocols) {
                    const ws = protocols === undefined ? new Orig(url) : new Orig(url, protocols);
                    list.push({ws, url: String(url || (ws && ws.url) || '')});
                    if (list.length > 24) list.shift();
                    return ws;
                };
                Patched.prototype = Orig.prototype;
                for (const k of ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED']) { try { Patched[k] = Orig[k]; } catch (e) { /* static */ } }
                W.WebSocket = Patched;
                const hook = {list, orig: Orig};
                W.__chhWsHook = hook;
                return hook;
            } catch (e) { return null; }
        })();
        const wsHook = () => {
            try { const W = unsafeWin(); return (W && W.__chhWsHook) || WS_HOOK; } catch (e) { return WS_HOOK; }
        };

        // ---- where the squares are on the screen
        const squareCentre = (rd, idx) => {
            const rect = rd.el.getBoundingClientRect();
            const f = fileOf(idx), r = rankOf(idx);
            const col = rd.flipped ? 7 - f : f, row = rd.flipped ? r : 7 - r;
            return {x: rect.left + (col + 0.5) * rect.width / 8, y: rect.top + (row + 0.5) * rect.height / 8};
        };
        /** A board that is partly outside the window cannot be clicked: scroll it into view first. */
        async function ensureVisible(rd) {
            const r = rd.el.getBoundingClientRect();
            const vw = window.innerWidth || document.documentElement.clientWidth, vh = window.innerHeight || document.documentElement.clientHeight;
            if (r.top >= 0 && r.left >= 0 && r.bottom <= vh && r.right <= vw) return;
            alog('the board is partly outside the window: scrolling it into view');
            try { rd.el.scrollIntoView({block: 'center', inline: 'center'}); } catch (e) { alog('scroll failed: ' + errText(e)); }
            await sleep(200);
        }

        /** The element a finger would hit at this point. null when the helper window (or nothing) is there. A "blocker" layer of this script is looked through. */
        function targetAt(x, y, avoid) {
            let list;
            try { list = document.elementsFromPoint(x, y); } catch (e) { list = []; }
            for (const e of list) {
                if (e.hasAttribute && e.hasAttribute('data-chh-block')) continue;
                if (avoid && (e === avoid || avoid.contains(e))) return null;
                return e;
            }
            return null;
        }

        // ---- the events a real mouse / finger makes: pointer + mouse (+ touch), with every field a board may look at
        function mouseInit(x, y, buttons, extra) {
            return Object.assign({bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: x, screenY: y,
                pageX: x + (window.scrollX || 0), pageY: y + (window.scrollY || 0), button: 0, buttons}, extra || {});
        }
        function addOffsets(ev, target, x, y) {
            try {
                const r = target && target.getBoundingClientRect ? target.getBoundingClientRect() : null;
                const ox = r ? x - r.left : x, oy = r ? y - r.top : y;
                if (Object.defineProperty) { Object.defineProperty(ev, 'offsetX', {value: ox}); Object.defineProperty(ev, 'offsetY', {value: oy}); }
            } catch (e) { /* offsets are a bonus */ }
        }
        function fireMouse(target, type, x, y, buttons) {
            const ev = new MouseEvent(type, mouseInit(x, y, buttons, type === 'click' || type === 'dblclick' ? {detail: 1} : {}));
            addOffsets(ev, target, x, y);
            target.dispatchEvent(ev);
        }
        function firePointer(target, type, x, y, buttons, ptype) {
            if (typeof PointerEvent !== 'function') return;
            const ev = new PointerEvent(type, mouseInit(x, y, buttons, {pointerId: 1, pointerType: ptype || 'mouse', isPrimary: true, width: 1, height: 1,
                pressure: buttons ? 0.5 : 0, button: type === 'pointermove' ? -1 : 0}));
            addOffsets(ev, target, x, y);
            target.dispatchEvent(ev);
        }
        const hover = (t, x, y) => {
            firePointer(t, 'pointerover', x, y, 0); firePointer(t, 'pointerenter', x, y, 0);
            fireMouse(t, 'mouseover', x, y, 0); fireMouse(t, 'mouseenter', x, y, 0);
            firePointer(t, 'pointermove', x, y, 0); fireMouse(t, 'mousemove', x, y, 0);
        };
        const down = (t, x, y) => { firePointer(t, 'pointerdown', x, y, 1); fireMouse(t, 'mousedown', x, y, 1); };
        const up = (t, x, y) => {
            firePointer(t, 'pointerup', x, y, 0);
            fireMouse(t, 'mouseup', x, y, 0);
            // some boards listen on the document or the window instead of the square itself
            try { document.dispatchEvent(new PointerEvent('pointerup', mouseInit(x, y, 0, {pointerId: 1, pointerType: 'mouse', isPrimary: true}))); } catch (e) { /* no PointerEvent */ }
            document.dispatchEvent(new MouseEvent('mouseup', mouseInit(x, y, 0)));
        };
        const move = (t, x, y, buttons) => { firePointer(t, 'pointermove', x, y, buttons); fireMouse(t, 'mousemove', x, y, buttons); };

        async function clickOn(t, pt) {
            if (!t) return false;
            hover(t, pt.x, pt.y);
            down(t, pt.x, pt.y);
            await sleep(40 + Math.random() * 40);
            up(t, pt.x, pt.y);
            fireMouse(t, 'click', pt.x, pt.y, 0);
            return true;
        }
        async function clickAt(pt, avoid) {
            return clickOn(targetAt(pt.x, pt.y, avoid), pt);
        }
        async function boardClickAt(pt, boardEl) {
            return clickOn(boardEl, pt);
        }

        async function dragAt(a, b, avoid, boardEl) {
            const t1 = boardEl ? boardEl : playerTarget(a, avoid, boardEl);
            if (!t1) return false;
            hover(t1, a.x, a.y);
            down(t1, a.x, a.y);
            await sleep(60);
            const steps = 6;
            for (let i = 1; i <= steps; i++) {
                const x = a.x + (b.x - a.x) * i / steps, y = a.y + (b.y - a.y) * i / steps;
                const t = boardEl ? boardEl : (playerTarget({x, y}, avoid, boardEl) || t1);
                move(t, x, y, 1);
                try { document.dispatchEvent(new PointerEvent('pointermove', mouseInit(x, y, 1, {pointerId: 1, pointerType: 'mouse', isPrimary: true}))); } catch (e) { /* no PointerEvent */ }
                document.dispatchEvent(new MouseEvent('mousemove', mouseInit(x, y, 1)));        // pages that listen on the document (chessground)
                await sleep(25);
            }
            const t2 = boardEl ? boardEl : (playerTarget(b, avoid, boardEl) || t1);
            up(t2, b.x, b.y);
            try { document.dispatchEvent(new PointerEvent('pointerup', mouseInit(b.x, b.y, 0, {pointerId: 1, pointerType: 'mouse', isPrimary: true}))); } catch (e) { /* no PointerEvent */ }
            document.dispatchEvent(new MouseEvent('mouseup', mouseInit(b.x, b.y, 0)));
            return true;
        }

        function touchPoint(t, x, y) {
            return new Touch({identifier: 7, target: t, clientX: x, clientY: y, pageX: x + window.scrollX, pageY: y + window.scrollY, screenX: x, screenY: y});
        }
        async function tapOn(t, pt) {
            if (!t || typeof Touch !== 'function' || typeof TouchEvent !== 'function') return false;
            const tp = touchPoint(t, pt.x, pt.y);
            const init = (touches, changed) => ({bubbles: true, cancelable: true, composed: true, view: window, touches, targetTouches: touches, changedTouches: changed});
            hover(t, pt.x, pt.y);
            t.dispatchEvent(new TouchEvent('touchstart', init([tp], [tp])));
            firePointer(t, 'pointerdown', pt.x, pt.y, 1, 'touch');
            await sleep(50);
            t.dispatchEvent(new TouchEvent('touchend', init([], [tp])));
            try { document.dispatchEvent(new TouchEvent('touchend', init([], [tp]))); } catch (e) { /* no touch here */ }
            firePointer(t, 'pointerup', pt.x, pt.y, 0, 'touch');
            return true;
        }
        async function tapAt(pt, avoid) {
            return tapOn(targetAt(pt.x, pt.y, avoid), pt);
        }

        /** Like targetAt, but with a board element as the fallback when a square's own element is missing. */
        function playerTarget(pt, avoid, boardEl) {
            return targetAt(pt.x, pt.y, avoid) || boardEl || null;
        }

        // ---- site-specific ways to move a piece ---------------------------------------------------------------
        // chess.com: the board element is a web component with its own game object (game.move); when that is missing the site
        // reads pointerdown / pointerup on the board element at the square coordinates (the same events its own input handler uses).
        function chessComGame(rd) {
            const els = [];
            if (rd && rd.el) els.push(rd.el);
            try { for (const e of document.querySelectorAll('wc-chess-board, chess-board')) els.push(e); } catch (e) { /* no board element */ }
            for (const el0 of els) {
                let el = el0;
                for (let k = 0; k < 2 && el; k++) {
                    let g = null;
                    try { g = el.game; } catch (e) { g = null; }
                    if (g && typeof g.move === 'function') return {el, game: g};
                    try { el = el0.wrappedJSObject || null; } catch (e) { el = null; }
                    if (k === 0 && el === el0) el = null;
                }
            }
            return null;
        }
        function chessComApiMove(rd, from, to, promo) {
            const found = chessComGame(rd);
            if (!found) return false;
            const g = found.game;
            const uci = sqName(from) + sqName(to) + (promo || '');
            const obj = {from: sqName(from), to: sqName(to), animate: false, userGenerated: true};
            if (promo) obj.promotion = promo;
            const simple = /^\/(play\/computer|analysis)/.test(location.pathname || '');
            const tries = simple ? [() => g.move(uci), () => g.move(obj)] : [() => g.move(obj), () => g.move(uci)];
            for (const fn of tries) {
                try {
                    const r = fn();
                    if (r === false) continue;
                    alog('chess.com board API: game.move(' + (simple ? uci : 'from ' + obj.from + ' to ' + obj.to) + ')');
                    return true;
                } catch (e) { alog('chess.com board API threw: ' + errText(e)); }
            }
            return false;
        }
        /** chess.com's own input: pointerdown at the piece square, pointerup at the destination square, on the board element itself. */
        async function chessComPointerMove(el, a, b) {
            if (!el) return false;
            firePointer(el, 'pointerdown', a.x, a.y, 1, 'mouse');
            await sleep(35 + Math.random() * 45);
            firePointer(el, 'pointerup', b.x, b.y, 0, 'mouse');
            return true;
        }

        // Lichess: the page's own connection. The socket message is the JSON the page itself sends for a move.
        const pageObjects = () => {
            const W = unsafeWin(), out = [];
            for (const k of ['site', 'lichess', 'lichessRound', 'round', 'chessground']) {
                try { if (W && W[k]) out.push(W[k]); } catch (e) { /* not readable */ }
            }
            return out;
        };
        let ackSeq = Math.floor(Math.random() * 400000) + 1000;
        function lichessRawSend(uci) {
            const cands = [];
            const hook = wsHook();
            if (hook && hook.list) for (const rec of hook.list.slice()) if (rec && rec.ws && rec.ws.readyState === 1) cands.push({ws: rec.ws, url: rec.url || rec.ws.url || ''});
            for (const o of pageObjects()) {
                try { if (o && o.socket && o.socket.ws && o.socket.ws.readyState === 1) cands.push({ws: o.socket.ws, url: o.socket.ws.url || ''}); } catch (e) { /* skip */ }
            }
            for (const c of cands) {
                if (!/lichess|\/socket\//i.test(c.url)) continue;
                try {
                    c.ws.send(JSON.stringify({t: 'move', d: {u: uci, a: ackSeq++}}));
                    alog('connection: move sent on the page WebSocket (' + c.url.replace(/^wss?:\/\//, '').split('?')[0] + ')');
                    return true;
                } catch (e) { alog('websocket send failed: ' + errText(e)); }
            }
            return false;
        }
        function lichessSocketSend(from, to, promo) {
            const uci = sqName(from) + sqName(to) + (promo || '');
            if (lichessRawSend(uci)) return true;
            for (const o of pageObjects()) {
                // a round controller with a move function of its own (it uses the page's own state and sign)
                try {
                    if (typeof o.pluginMove === 'function') { o.pluginMove(sqName(from), sqName(to), promo || undefined); alog('connection: sent through the page board controller'); return true; }
                    if (typeof o.sendMove === 'function') { o.sendMove(sqName(from), sqName(to), promo || undefined, {premove: false}); alog('connection: sent through the page controller'); return true; }
                } catch (e) { alog('page controller threw: ' + errText(e)); }
                // the page's socket object (site.socket.send in older Lichess pages and in stand-ins)
                try {
                    if (o && o.socket && typeof o.socket.send === 'function') {
                        const s = o.socket;
                        const sign = s._sign || (s.ackable && s.ackable._sign) || o._sign || '';
                        const opts = {ackable: true};
                        if (sign) opts.sign = sign;
                        s.send('move', {u: uci}, opts);
                        alog('connection: sent through the page socket' + (sign ? '' : ' (no sign known)'));
                        return true;
                    }
                } catch (e) { alog('page socket threw: ' + errText(e)); }
            }
            return false;
        }

        /** Looks for a visible promotion chooser and clicks the wanted piece. null = no chooser found. */
        async function choosePromotion(letter, avoid) {
            const want = letter.toLowerCase();
            const nodes = Array.from(document.querySelectorAll('[class*="promotion" i] *, [id*="promotion" i] *, [class*="promo" i] *'));
            for (const n of nodes) {
                const r = n.getBoundingClientRect();
                if (r.width < 16 || r.height < 16 || r.bottom < 0 || r.right < 0) continue;
                const txt = [n.className && n.className.baseVal === undefined ? n.className : '', n.getAttribute('data-role'), n.getAttribute('data-piece'), n.getAttribute('aria-label'), n.getAttribute('alt'), n.getAttribute('title')].filter(Boolean).join(' ');
                const pc = pieceFromText(txt);
                if (pc && pc.toLowerCase() === want) {
                    const pt = {x: r.left + r.width / 2, y: r.top + r.height / 2};
                    if (await clickAt(pt, avoid)) return true;
                }
            }
            return null;
        }

        const stringOf = (b) => b.join('');
        const readNow = () => {
            try { const r = readBoard(); return r ? stringOf(r.board) : null; } catch (e) { return null; }
        };
        /** The board as a string once it stands still (the page animates, a read in the middle of a move gives nothing). null = no stable read in time. */
        async function stableBoard(ms) {
            const t0 = Date.now();
            let last = null;
            while (Date.now() - t0 < ms) {
                const s = readNow();
                if (s !== null && s === last) return s;
                last = s;
                await sleep(90);
            }
            return null;
        }
        /** Waits for the board to show the expected position, or any other new position (a computer opponent may answer at once). */
        async function waitChange(before, expected, ms) {
            const want = stringOf(expected);
            const t0 = Date.now();
            let other = null, otherCount = 0;
            while (Date.now() - t0 < ms) {
                await sleep(100);
                const s = readNow();
                if (s === null) continue;
                if (s === want) return 'expected';
                if (s !== before) {
                    if (s === other) otherCount++; else { other = s; otherCount = 1; }
                    if (otherCount >= 3) return 'changed';
                } else {
                    other = null;
                    otherCount = 0;
                }
            }
            return null;
        }

        /**
         * Plays from -> to. Returns {ok, how} or {ok:false, reason}.
         * @param rd        the board as it is now
         * @param promo     'q' / 'r' / 'b' / 'n' or '' (no promotion)
         * @param expected  the board after the move
         * @param avoid     an element that must not be clicked (our own window)
         */
        async function play(rd, from, to, promo, expected, avoid) {
            const pol = policy();
            if (!pol.ok) {
                alog('refused: ' + pol.why);
                return {ok: false, refused: true, reason: pol.why};
            }
            if (busy) {
                alog('refused: a move is being played');
                return {ok: false, busy: true, reason: 'Auto move is busy with another move.'};
            }
            const before = stringOf(rd.board);
            const key = before + '|' + from + '|' + to;
            if (lastTry.key === key && Date.now() - lastTry.t < 5000) {
                alog('refused: the same move on the same position was just sent');
                return {ok: false, duplicate: true, reason: 'This move was just sent; it is not sent twice.'};
            }
            busy = true;
            lastTry = {key, t: Date.now()};
            try {
                return await playInner(rd, from, to, promo, expected, avoid, before);
            } catch (e) {
                alog('error: ' + errText(e));
                return {ok: false, reason: 'Auto move failed: ' + errText(e)};
            } finally {
                busy = false;
                lastTry.t = Date.now();
            }
        }

        async function playInner(rd, from, to, promo, expected, avoid, before) {
            await ensureVisible(rd);
            const site = siteKind();
            const a = squareCentre(rd, from), b = squareCentre(rd, to);
            alog('site: ' + site + ' (' + rd.kind + ' board)');
            alog('plan: ' + sqName(from) + sqName(to) + (promo || '') + ' on a ' + rd.kind + ' board, ' + (rd.flipped ? 'Black' : 'White') + ' at the bottom; centres (' + Math.round(a.x) + ',' + Math.round(a.y) + ') -> (' + Math.round(b.x) + ',' + Math.round(b.y) + ')');
            const ta = targetAt(a.x, a.y, avoid), tb = targetAt(b.x, b.y, avoid);
            if (!ta || !tb) {
                alog('the squares are covered: from=' + (ta ? ta.tagName : 'nothing') + ', to=' + (tb ? tb.tagName : 'nothing'));
                return {ok: false, reason: 'The helper window (or something else) covers the board. Drag the window away from the board.'};
            }
            alog('targets: from=' + ta.tagName.toLowerCase() + (ta.className && typeof ta.className === 'string' ? '.' + ta.className.split(/\s+/)[0] : '') + ', to=' + tb.tagName.toLowerCase());
            /** true when the board is no longer the one this move was made for (the opponent or the person moved) */
            const moved = async () => {
                const s = readNow();
                if (s !== null && s !== before) return true;
                if (s === null) {
                    const st = await stableBoard(1200);
                    return st !== null && st !== before;
                }
                return false;
            };
            const uci = sqName(from) + sqName(to) + (promo || '');

            // the ways to play the move, in the order that fits this website
            const clickTry = {name: 'click', run: async () => {
                if (!(await clickAt(a, avoid))) return false;
                await sleep(120 + Math.random() * 120);
                if (await moved()) return 'moved';
                return clickAt(b, avoid);
            }};
            const boardClickTry = {name: 'board-click', run: async () => {
                if (!rd.el) return false;
                await boardClickAt(a, rd.el);
                await sleep(120 + Math.random() * 120);
                if (await moved()) return 'moved';
                return boardClickAt(b, rd.el);
            }};
            const dragTry = {name: 'drag', run: async () => dragAt(a, b, avoid)};
            const boardDragTry = {name: 'board-drag', run: async () => dragAt(a, b, avoid, rd.el)};
            const tapTry = {name: 'tap', run: async () => {
                if (!(await tapAt(a, avoid))) return false;
                await sleep(150);
                if (await moved()) return 'moved';
                return tapAt(b, avoid);
            }};
            const boardTapTry = {name: 'board-tap', run: async () => {
                if (!rd.el) return false;
                await tapOn(rd.el, a);
                await sleep(150);
                if (await moved()) return 'moved';
                return tapOn(rd.el, b);
            }};
            const connectionTry = {name: 'connection', wait: 2500, run: async () => lichessSocketSend(from, to, promo)};
            const chessApiTry = {name: 'chess.com board API', wait: 3000, run: async () => chessComApiMove(rd, from, to, promo), noPromoClick: true};
            const chessPointerTry = {name: 'chess.com pointer', run: async () => chessComPointerMove(rd.el, a, b)};
            const boardPointerTry = {name: 'board-pointer', run: async () => chessComPointerMove(rd.el, a, b)};

            const mobile = deviceKind() === 'mobile';
            const attempts = [];
            if (site === 'lichess.org') {
                attempts.push(connectionTry, clickTry, dragTry, tapTry, boardPointerTry);
            } else if (site === 'chess.com') {
                attempts.push(chessApiTry, chessPointerTry, clickTry, boardClickTry);
                if (mobile) attempts.push(tapTry, dragTry, boardTapTry, boardDragTry);
                else attempts.push(dragTry, tapTry, boardDragTry, boardTapTry);
            } else {
                if (mobile) attempts.push(tapTry, boardTapTry, clickTry, boardClickTry, dragTry, boardDragTry);
                else attempts.push(clickTry, boardClickTry, dragTry, boardDragTry, tapTry, boardTapTry, boardPointerTry);
            }

            let first = true;
            for (const at of attempts) {
                const polNow = policy();
                if (!polNow.ok) {
                    alog('refused mid-move: ' + polNow.why);
                    return {ok: false, refused: true, reason: polNow.why};
                }
                const name = at.name;
                if (!first && (await moved())) {                                // a slow page: the board changed already, so no more clicks
                    alog('before "' + name + '": the board has changed already');
                    return {ok: true, how: 'the board changed'};
                }
                first = false;
                let sent = false;
                try {
                    sent = await at.run();
                } catch (e) {
                    alog(name + ' threw: ' + errText(e));
                    sent = false;
                }
                alog(name + ': ' + (sent === 'moved' ? 'the board changed while it was running' : sent ? 'sent' : 'could not be sent'));
                if (sent === 'moved') return {ok: true, how: 'the board changed'};
                if (!sent) continue;
                if (promo && !at.noPromoClick) {
                    await sleep(260);
                    const got = await choosePromotion(promo, avoid);
                    alog('promotion chooser: ' + (got === null ? 'not found' : 'clicked'));
                    if (got === null && promo !== 'q') return {ok: false, reason: 'The promotion piece could not be chosen on this page. Pick it yourself.'};
                }
                const res = await waitChange(before, expected, at.wait || 1600);
                alog(name + ': the board ' + (res === 'expected' ? 'shows the move' : res === 'changed' ? 'changed (the opponent may have answered)' : 'did not change'));
                if (res === 'expected') return {ok: true, how: name};
                if (res === 'changed') return {ok: true, how: name + ', the board changed'};
            }
            const last = await stableBoard(1500);                               // the very last look: a slow page may have played it
            if (last !== null && last !== before) {
                alog('final look: the board has changed');
                return {ok: true, how: 'the board changed'};
            }
            alog('failed: the board never changed');
            return {ok: false, reason: rd.kind === 'lichess'
                ? 'Lichess only accepts real mouse or finger input, so it ignored the clicks made by a script. Play the move yourself (the arrow shows it).'
                : 'The page did not accept the clicks (it may only accept real mouse or finger input). Play the move yourself (the arrow shows it).'};
        }

        return {play, squareCentre, targetAt, log: logLines, busy: () => busy, site: siteKind, policy, attest};
    })();
