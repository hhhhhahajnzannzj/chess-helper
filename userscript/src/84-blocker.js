    // ====================================================================== "Block other squares": nothing but the box squares can be touched
    const blocker = (() => {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147482990;';
        let st = null;                          // {el, flipped, allow: Set(square), mode: 1 on | 2 black, released, sig}
        let down = null;                        // a gesture that started on an allowed square: {sq, x, y, t, target, sent}
        let downTimer = 0;
        let raf = 0, lastRect = '';
        let onFree = () => {};
        // a finger or mouse button is down somewhere on the page (the page may change the board while a piece is carried: the helper must not react to that)
        const press = {down: false, since: 0, upAt: 0};

        const rect = () => st && st.el.isConnected ? st.el.getBoundingClientRect() : null;
        /** The square (0..63) under a screen point, or -1. */
        function squareAt(x, y) {
            const r = rect();
            if (!r || r.width <= 0 || x < r.left || x >= r.right || y < r.top || y >= r.bottom) return -1;
            const col = Math.min(7, Math.floor((x - r.left) / (r.width / 8))), row = Math.min(7, Math.floor((y - r.top) / (r.height / 8)));
            return idx(st.flipped ? 7 - col : col, st.flipped ? row : 7 - row);
        }
        function centreOf(sq) {
            const r = rect();
            const f = fileOf(sq), rk = rankOf(sq), col = st.flipped ? 7 - f : f, row = st.flipped ? rk : 7 - rk;
            return {x: r.left + (col + 0.5) * r.width / 8, y: r.top + (row + 0.5) * r.height / 8};
        }
        const blockedAt = (x, y) => {
            if (!st || st.released) return false;
            const sq = squareAt(x, y);
            return sq >= 0 && !st.allow.has(sq);
        };
        const pointOf = (e) => {
            const t = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]) || e;
            return {x: t.clientX, y: t.clientY};
        };

        function build() {
            host.textContent = '';
            if (!st) return;
            const col = st.mode === 2 ? 'rgba(0,0,0,0.97)' : 'rgba(0,0,0,0.58)';
            for (let sq = 0; sq < 64; sq++) {
                if (st.allow.has(sq)) continue;
                const f = fileOf(sq), rk = rankOf(sq), c = st.flipped ? 7 - f : f, row = st.flipped ? rk : 7 - rk;
                const d = document.createElement('div');
                d.setAttribute('data-chh-block', '1');
                d.style.cssText = 'position:absolute;pointer-events:auto;touch-action:none;cursor:not-allowed;left:' + c * 12.5 + '%;top:' + row * 12.5 + '%;width:12.5%;height:12.5%;background:' + col + ';';
                host.appendChild(d);
            }
        }
        function place() {
            const r = rect();
            if (!r) {
                host.style.width = host.style.height = '0';
                return;
            }
            const key = [r.left, r.top, r.width, r.height].join(',');
            if (key === lastRect) return;
            lastRect = key;
            host.style.left = r.left + 'px';
            host.style.top = r.top + 'px';
            host.style.width = r.width + 'px';
            host.style.height = r.height + 'px';
        }
        function loop() {
            place();
            raf = st ? requestAnimationFrame(loop) : 0;
        }

        // ---- the events: decided by where the pointer is, not by what the page's hit test says
        const stop = (e) => {
            if (e.cancelable) e.preventDefault();                       // (a touch that is already scrolling cannot be cancelled: the page is still not told about it)
            e.stopImmediatePropagation();
        };
        /** A copy of event `e` (of kind `type`) at another point. Returns null when the browser cannot build it. */
        function synth(e, type, c) {
            const base = {bubbles: true, cancelable: true, composed: true, view: window, clientX: c.x, clientY: c.y, screenX: c.x, screenY: c.y, button: e.button || 0};
            try {
                if (/^pointer/.test(type)) return new PointerEvent(type, Object.assign(base, {pointerId: e.pointerId || 1, pointerType: e.pointerType || 'mouse', isPrimary: e.isPrimary !== false, buttons: type === 'pointermove' ? 1 : 0}));
                if (/^mouse/.test(type)) return new MouseEvent(type, Object.assign(base, {buttons: type === 'mousemove' ? 1 : 0}));
                if (type === 'touchend' || type === 'touchmove' || type === 'touchcancel') {
                    const t0 = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]);
                    const tgt = (down && down.target) || (t0 && t0.target) || e.target;
                    const t = new Touch({identifier: t0 ? t0.identifier : 0, target: tgt, clientX: c.x, clientY: c.y, screenX: c.x, screenY: c.y, pageX: c.x + window.scrollX, pageY: c.y + window.scrollY});
                    return new TouchEvent(type, {bubbles: true, cancelable: true, composed: true, view: window, changedTouches: [t], touches: type === 'touchmove' ? [t] : [], targetTouches: type === 'touchmove' ? [t] : []});
                }
            } catch (err) { /* this kind of event cannot be built here */ }
            return null;
        }
        const innermost = (e) => {
            try {
                const path = e.composedPath && e.composedPath();
                if (path && path.length && path[0] && path[0].dispatchEvent) return path[0];
            } catch (err) { /* use the plain target */ }
            return e.target;
        };
        const DOWN_TYPES = {pointerdown: 1, mousedown: 1, touchstart: 1};
        const UP_TYPES = {pointerup: 1, mouseup: 1, touchend: 1, pointercancel: 1, touchcancel: 1};
        function onDown(e) {
            if (e.__chh || !DOWN_TYPES[e.type]) return;
            press.down = true;
            press.since = Date.now();
            if (!st || st.released) return;
            const p = pointOf(e), sq = squareAt(p.x, p.y);
            if (sq < 0) return;
            if (st.allow.has(sq)) {
                down = {sq, x: p.x, y: p.y, t: Date.now(), sent: {}, target: innermost(e)};
                return;
            }
            down = null;
            stop(e);                            // a touch on a blocked square: nothing happens, however often it is tried
        }
        function onUp(e) {
            if (e.__chh || !UP_TYPES[e.type]) return;
            press.down = false;
            press.upAt = Date.now();
            if (!st || st.released) return;
            const p = pointOf(e);
            const d = down;
            if (blockedAt(p.x, p.y)) {
                stop(e);
                // A piece was picked up on a box square and dropped on a blocked one. The page never hears about the drop: instead it gets the same
                // gesture again, but ending on the box square it started from (first a move there, then the release), sent to the element the gesture
                // began on, so that the piece goes back. A gesture ends with several events (pointerup, mouseup, touchend): each kind is replayed once.
                if (d && !d.sent[e.type] && Date.now() - d.t < 120000) {
                    d.sent[e.type] = true;
                    const c = centreOf(d.sq);
                    const kinds = /^pointer/.test(e.type) ? ['pointermove', e.type] : /^touch/.test(e.type) ? ['touchmove', e.type] : ['mousemove', e.type];
                    const target = (d.target && d.target.isConnected ? d.target : null) || document.elementFromPoint(c.x, c.y) || document.body;
                    for (const kind of kinds) {
                        const n = synth(e, kind, c);
                        if (!n) continue;
                        n.__chh = true;
                        try { target.dispatchEvent(n); } catch (err) { /* the page keeps the piece in its hand: tapping the box square puts it down */ }
                    }
                }
            }
            if (d) {
                clearTimeout(downTimer);
                downTimer = setTimeout(() => { if (down === d) down = null; }, 500);        // the other release events of the same gesture still follow
            }
        }
        function onClick(e) {
            if (!st || st.released || e.__chh) return;
            const p = pointOf(e);
            if (blockedAt(p.x, p.y)) stop(e);
        }
        const opts = {capture: true, passive: false};
        for (const t of Object.keys(DOWN_TYPES)) window.addEventListener(t, onDown, opts);
        for (const t of Object.keys(UP_TYPES)) window.addEventListener(t, onUp, opts);
        window.addEventListener('blur', () => { press.down = false; press.upAt = Date.now(); });
        for (const t of ['click', 'dblclick', 'auxclick', 'contextmenu']) window.addEventListener(t, onClick, opts);

        function free() {
            if (!st) return;
            st.released = true;
            host.textContent = '';
            onFree();
        }
        const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
        return {
            host,
            /**
             * @param allow squares that stay free (the squares of every move that is shown; a promotion frees the whole file of the target)
             * @param sig   the position the blocker belongs to. Showing it again for the same position keeps the gesture that is going on.
             */
            show(el, flipped, allow, mode, sig) {
                const set = new Set(allow);
                if (st && !st.released && st.el === el && st.flipped === flipped && st.mode === mode && st.sig === sig && sameSet(st.allow, set)) return;
                const same = !!st && !st.released && st.sig === sig && st.el === el;       // the same position: only the free squares change
                st = {el, flipped, allow: set, mode, released: false, sig};
                if (!same) down = null;
                lastRect = '';
                build();
                if (!host.isConnected) document.documentElement.appendChild(host);
                place();
                if (!raf) raf = requestAnimationFrame(loop);
            },
            clear() {
                st = null;
                clearTimeout(downTimer);
                down = null;
                host.textContent = '';
                host.style.width = host.style.height = '0';
            },
            active: () => !!st && !st.released,
            released: () => !!st && st.released,
            sig: () => (st ? st.sig : null),
            /** A finger or the mouse button is down on the page, or was a moment ago. */
            held() {
                const now = Date.now();
                if (press.down) return now - press.since < 20000;
                return now - press.upAt < 450;
            },
            free,
            set onFree(f) { onFree = f; },
            blockedAt, squareAt
        };
    })();

    // ====================================================================== the site's own arrows (the green hint arrow of chess.com, the shapes of Lichess)
    const siteArrows = (() => {
        const css = 'wc-chess-board .arrows,wc-chess-board svg.arrows,wc-chess-board [class*="arrow" i],chess-board .arrows,.board .arrows,svg.arrows{display:none !important}';
        let node = null;
        return {
            set(on) {
                if (on && !node) {
                    node = document.createElement('style');
                    node.setAttribute('data-chh', 'hide-arrows');
                    node.textContent = css;
                    (document.head || document.documentElement).appendChild(node);
                } else if (!on && node) {
                    node.remove();
                    node = null;
                }
            },
            on: () => !!node
        };
    })();
