    // ====================================================================== "Block other squares": nothing but the box squares can be touched
    const blocker = (() => {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147482990;';
        let st = null;                          // {el, flipped, allow: Set(square), mode: 1 dim | 2 black, released}
        let down = null;                        // a gesture that started on an allowed square: {sq, x, y, t}
        let taps = [];                          // times of the latest taps on blocked squares (4 quick taps free the board)
        let downTimer = 0;
        let raf = 0, lastRect = '';
        let onFree = () => {};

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
            e.preventDefault();
            e.stopImmediatePropagation();
        };
        function synth(e, c) {                  // the same kind of event again, but at another point
            const base = {bubbles: true, cancelable: true, composed: true, view: window, clientX: c.x, clientY: c.y, screenX: c.x, screenY: c.y, button: e.button || 0, buttons: 0};
            let n = null;
            try {
                if (/^pointer/.test(e.type)) n = new PointerEvent(e.type, Object.assign(base, {pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary}));
                else if (/^mouse/.test(e.type)) n = new MouseEvent(e.type, base);
                else if (e.type === 'touchend' || e.type === 'touchcancel') {
                    const t0 = e.changedTouches && e.changedTouches[0];
                    const t = new Touch({identifier: t0 ? t0.identifier : 0, target: t0 ? t0.target : e.target, clientX: c.x, clientY: c.y, screenX: c.x, screenY: c.y});
                    n = new TouchEvent(e.type, {bubbles: true, cancelable: true, composed: true, changedTouches: [t], touches: [], targetTouches: []});
                }
            } catch (err) { n = null; }
            return n;
        }
        function onDown(e) {
            if (!st || st.released || e.__chh) return;
            const p = pointOf(e), sq = squareAt(p.x, p.y);
            if (sq < 0) return;
            if (st.allow.has(sq)) {
                if (e.type === 'pointerdown' || e.type === 'mousedown' || e.type === 'touchstart') down = {sq, x: p.x, y: p.y, t: Date.now(), sent: {}};
                return;
            }
            down = null;
            stop(e);                            // a touch on a blocked square: nothing happens
            if (e.type === 'pointerdown' || e.type === 'touchstart') {
                const now = Date.now();
                taps = taps.filter((t) => now - t < 1400);
                taps.push(now);
                if (taps.length >= 4) {
                    taps = [];
                    free();
                }
            }
        }
        function onUp(e) {
            if (!st || st.released || e.__chh) return;
            const p = pointOf(e);
            const d = down;
            if (blockedAt(p.x, p.y)) {
                stop(e);
                // a piece was picked up on the box square and dropped on a blocked one: the page gets the same release again, but at the box square, so the piece goes back.
                // A gesture ends with several events (pointerup, mouseup, touchend): each kind is sent once.
                if (d && !d.sent[e.type] && Date.now() - d.t < 60000) {
                    d.sent[e.type] = true;
                    const c = centreOf(d.sq);
                    const n = synth(e, c);
                    if (n) {
                        n.__chh = true;
                        const target = document.elementFromPoint(c.x, c.y) || document.body;
                        try { target.dispatchEvent(n); } catch (err) { /* the page keeps the piece in its hand: tapping the box square puts it down */ }
                    }
                }
            }
            if (d && (e.type === 'pointerup' || e.type === 'mouseup' || e.type === 'touchend' || e.type === 'pointercancel' || e.type === 'touchcancel')) {
                clearTimeout(downTimer);
                downTimer = setTimeout(() => { if (down === d) down = null; }, 400);        // the other release events of the same gesture still follow
            }
        }
        function onClick(e) {
            if (!st || st.released || e.__chh) return;
            const p = pointOf(e);
            if (blockedAt(p.x, p.y)) stop(e);
        }
        const opts = {capture: true, passive: false};
        for (const t of ['pointerdown', 'mousedown', 'touchstart']) window.addEventListener(t, onDown, opts);
        for (const t of ['pointerup', 'mouseup', 'touchend', 'pointercancel', 'touchcancel']) window.addEventListener(t, onUp, opts);
        for (const t of ['click', 'dblclick', 'auxclick', 'contextmenu']) window.addEventListener(t, onClick, opts);

        function free() {
            if (!st) return;
            st.released = true;
            host.textContent = '';
            onFree();
        }
        return {
            host,
            /** @param allow squares that stay free; promotion: the whole file of the target stays free (the piece chooser sits there) */
            show(el, flipped, allow, mode) {
                st = {el, flipped, allow: new Set(allow), mode, released: false};
                down = null;
                taps = [];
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
