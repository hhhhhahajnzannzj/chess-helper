
    // ====================================================================== Auto move: plays the suggested move on the page by itself (opt-in, OFF by default)
    // It sends the same mouse / pointer / touch events a finger would: first "click the piece, click the square", then "drag the piece",
    // then a touch tap. After each try it looks at the board again and only counts it as played when the board really changed.
    const automove = (() => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

        const squareCentre = (rd, idx) => {
            const rect = rd.el.getBoundingClientRect();
            const f = fileOf(idx), r = rankOf(idx);
            const col = rd.flipped ? 7 - f : f, row = rd.flipped ? r : 7 - r;
            return {x: rect.left + (col + 0.5) * rect.width / 8, y: rect.top + (row + 0.5) * rect.height / 8};
        };

        /** The element a finger would hit at this point (nothing when the helper window or an overlay covers it). */
        function targetAt(x, y, avoid) {
            const e = document.elementFromPoint(x, y);
            if (!e) return null;
            if (avoid && (e === avoid || avoid.contains(e))) return null;
            return e;
        }

        function mouseInit(x, y, buttons, extra) {
            return Object.assign({bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, screenX: x, screenY: y, button: 0, buttons}, extra || {});
        }
        function fireMouse(target, type, x, y, buttons) {
            target.dispatchEvent(new MouseEvent(type, mouseInit(x, y, buttons)));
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
        /** Waits until the board shows the expected position (the page animates, so it may take a moment). */
        async function boardIs(expected, ms) {
            const want = stringOf(expected);
            const t0 = Date.now();
            while (Date.now() - t0 < ms) {
                await sleep(110);
                let r = null;
                try { r = readBoard(); } catch (e) { r = null; }
                if (r && stringOf(r.board) === want) return true;
            }
            return false;
        }

        /**
         * Plays from -> to. Returns {ok, how} or {ok:false, reason}.
         * @param rd        the board as it is now
         * @param promo     'q' / 'r' / 'b' / 'n' or '' (no promotion)
         * @param expected  the board after the move
         * @param avoid     an element that must not be clicked (our own window)
         */
        async function play(rd, from, to, promo, expected, avoid) {
            const a = squareCentre(rd, from), b = squareCentre(rd, to);
            if (!targetAt(a.x, a.y, avoid) || !targetAt(b.x, b.y, avoid)) {
                return {ok: false, reason: 'The helper window (or something else) covers the board. Drag the window away from the board.'};
            }
            const attempts = [
                ['click', async () => (await clickAt(a, avoid)) && (await sleep(120 + Math.random() * 120), await clickAt(b, avoid))],
                ['drag', async () => dragAt(a, b, avoid)],
                ['tap', async () => (await tapAt(a, avoid)) && (await sleep(150), await tapAt(b, avoid))]
            ];
            const before = stringOf(rd.board);
            let first = true;
            for (const [name, run] of attempts) {
                if (!first) {                                                  // a slow page: the board may have changed already, so no more clicks
                    let now = null;
                    try { now = readBoard(); } catch (e) { now = null; }
                    if (now && stringOf(now.board) !== before) return {ok: true, how: 'the board changed'};
                }
                first = false;
                let sent = false;
                try {
                    sent = await run();
                } catch (e) {
                    sent = false;
                }
                if (!sent) continue;
                if (promo) {
                    await sleep(260);
                    const got = await choosePromotion(promo, avoid);
                    if (got === null && promo !== 'q') return {ok: false, reason: 'The promotion piece could not be chosen on this page. Pick it yourself.'};
                }
                if (await boardIs(expected, 1100)) return {ok: true, how: name};
            }
            return {ok: false, reason: 'The page did not accept the clicks. Play the move yourself (the arrow shows it).'};
        }

        return {play, squareCentre, targetAt};
    })();
