
    // ====================================================================== Auto move: plays the suggested move on the page by itself (opt-in, OFF at every start)
    // ONLY for offline boards, puzzles, analysis boards and games against the computer (autoPolicy); never against a person.
    // It sends the same mouse / pointer / touch events a finger would: "click the piece, click the square", then "drag the piece", then a touch tap.
    // On a Lichess game against the computer it can also send the move through the page's own connection. After every try it looks at the
    // board again and only counts the move as played when the board really changed. One move is never sent twice.
    const automove = (() => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const T0 = Date.now();
        const logLines = [];
        /** One line of the Auto move log (shown in the helper window when "Hide debug" is off, and in the browser console as "debug"). */
        const alog = (m) => {
            logLines.push(((Date.now() - T0) / 1000).toFixed(1) + 's ' + m);
            if (logLines.length > 40) logLines.shift();
            try { console.debug('[Chess Helper] auto move: ' + m); } catch (e) { /* no console */ }
        };
        let busy = false;
        let lastTry = {key: '', t: 0};

        // ---- is this page one where Auto move may play?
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

        function mouseInit(x, y, buttons, extra) {
            return Object.assign({bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: x, screenY: y, button: 0, buttons}, extra || {});
        }
        function fireMouse(target, type, x, y, buttons) {
            target.dispatchEvent(new MouseEvent(type, mouseInit(x, y, buttons, type === 'click' ? {detail: 1} : {})));
        }
        function firePointer(target, type, x, y, buttons) {
            if (typeof PointerEvent !== 'function') return;
            target.dispatchEvent(new PointerEvent(type, mouseInit(x, y, buttons, {pointerId: 1, pointerType: 'mouse', isPrimary: true, width: 1, height: 1, pressure: buttons ? 0.5 : 0})));
        }
        const down = (t, x, y) => { firePointer(t, 'pointerdown', x, y, 1); fireMouse(t, 'mousedown', x, y, 1); };
        const up = (t, x, y) => { firePointer(t, 'pointerup', x, y, 0); fireMouse(t, 'mouseup', x, y, 0); };
        const move = (t, x, y, buttons) => { firePointer(t, 'pointermove', x, y, buttons); fireMouse(t, 'mousemove', x, y, buttons); };

        async function clickAt(pt, avoid) {
            const t = targetAt(pt.x, pt.y, avoid);
            if (!t) return false;
            move(t, pt.x, pt.y, 0);
            down(t, pt.x, pt.y);
            await sleep(40 + Math.random() * 40);
            up(t, pt.x, pt.y);
            fireMouse(t, 'click', pt.x, pt.y, 0);
            return true;
        }

        async function dragAt(a, b, avoid) {
            const t1 = targetAt(a.x, a.y, avoid);
            if (!t1) return false;
            move(t1, a.x, a.y, 0);
            down(t1, a.x, a.y);
            await sleep(60);
            const steps = 6;
            for (let i = 1; i <= steps; i++) {
                const x = a.x + (b.x - a.x) * i / steps, y = a.y + (b.y - a.y) * i / steps;
                const t = targetAt(x, y, avoid) || t1;
                move(t, x, y, 1);
                document.dispatchEvent(new MouseEvent('mousemove', mouseInit(x, y, 1)));        // pages that listen on the document (chessground)
                await sleep(25);
            }
            const t2 = targetAt(b.x, b.y, avoid);
            if (!t2) return false;
            up(t2, b.x, b.y);
            document.dispatchEvent(new MouseEvent('mouseup', mouseInit(b.x, b.y, 0)));
            return true;
        }

        function touchPoint(t, x, y) {
            return new Touch({identifier: 7, target: t, clientX: x, clientY: y, pageX: x + window.scrollX, pageY: y + window.scrollY, screenX: x, screenY: y});
        }
        async function tapAt(pt, avoid) {
            if (typeof Touch !== 'function' || typeof TouchEvent !== 'function') return false;
            const t = targetAt(pt.x, pt.y, avoid);
            if (!t) return false;
            const tp = touchPoint(t, pt.x, pt.y);
            const init = (touches, changed) => ({bubbles: true, cancelable: true, composed: true, view: window, touches, targetTouches: touches, changedTouches: changed});
            t.dispatchEvent(new TouchEvent('touchstart', init([tp], [tp])));
            await sleep(50);
            t.dispatchEvent(new TouchEvent('touchend', init([], [tp])));
            return true;
        }

        /** Lichess: the move through the page's own connection (the board itself ignores clicks that a script makes). Only used on a game against the computer. */
        function lichessSocket() {
            const W = unsafeWin();
            for (const k of ['site', 'lichess']) {
                const o = W[k];
                if (o && o.socket && typeof o.socket.send === 'function') return o.socket;
            }
            return null;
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
                return {ok: false, refused: true, reason: 'Auto move is only for offline boards, puzzles, analysis boards and games against the computer. ' + pol.why};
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
                return await playInner(rd, from, to, promo, expected, avoid, before, pol);
            } catch (e) {
                alog('error: ' + errText(e));
                return {ok: false, reason: 'Auto move failed: ' + errText(e)};
            } finally {
                busy = false;
                lastTry.t = Date.now();
            }
        }

        async function playInner(rd, from, to, promo, expected, avoid, before, pol) {
            await ensureVisible(rd);
            const a = squareCentre(rd, from), b = squareCentre(rd, to);
            alog('plan: ' + sqName(from) + sqName(to) + (promo || '') + ' on a ' + rd.kind + ' board, ' + (rd.flipped ? 'Black' : 'White') + ' at the bottom; centres (' + Math.round(a.x) + ',' + Math.round(a.y) + ') -> (' + Math.round(b.x) + ',' + Math.round(b.y) + '); page kind: ' + pol.kind);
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
            const attempts = [];
            if (rd.kind === 'lichess' && pol.kind === 'bot' && lichessSocket()) {
                attempts.push(['connection', async () => { lichessSocket().send('move', {u: uci}, {ackable: true}); return true; }]);
            }
            attempts.push(['click', async () => {
                if (!(await clickAt(a, avoid))) return false;
                await sleep(120 + Math.random() * 120);
                if (await moved()) return 'moved';
                return clickAt(b, avoid);
            }]);
            attempts.push(['drag', async () => dragAt(a, b, avoid)]);
            attempts.push(['tap', async () => {
                if (!(await tapAt(a, avoid))) return false;
                await sleep(150);
                if (await moved()) return 'moved';
                return tapAt(b, avoid);
            }]);
            let first = true;
            for (const [name, run] of attempts) {
                if (!first && (await moved())) {                                // a slow page: the board changed already, so no more clicks
                    alog('before "' + name + '": the board has changed already');
                    return {ok: true, how: 'the board changed'};
                }
                first = false;
                let sent = false;
                try {
                    sent = await run();
                } catch (e) {
                    alog(name + ' threw: ' + errText(e));
                    sent = false;
                }
                alog(name + ': ' + (sent === 'moved' ? 'the board changed while it was running' : sent ? 'sent' : 'could not be sent'));
                if (sent === 'moved') return {ok: true, how: 'the board changed'};
                if (!sent) continue;
                if (promo) {
                    await sleep(260);
                    const got = await choosePromotion(promo, avoid);
                    alog('promotion chooser: ' + (got === null ? 'not found' : 'clicked'));
                    if (got === null && promo !== 'q') return {ok: false, reason: 'The promotion piece could not be chosen on this page. Pick it yourself.'};
                }
                const res = await waitChange(before, expected, name === 'connection' ? 2500 : 1600);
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

        return {play, policy, attest, squareCentre, targetAt, log: logLines, busy: () => busy};
    })();
