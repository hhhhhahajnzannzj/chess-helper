    // ====================================================================== the overlay on the board (three moves, labels, review icons)
    const SVGNS = 'http://www.w3.org/2000/svg';
    const svgEl = (name, attrs, parent) => {
        const e = document.createElementNS(SVGNS, name);
        for (const k of Object.keys(attrs || {})) e.setAttribute(k, attrs[k]);
        if (parent) parent.appendChild(e);
        return e;
    };
    /**
     * Draws the icon of a move class into `parent`, centred on cx, cy with the radius r.
     * The chess.com Game Review badges are flat coloured circles with a bold white glyph (no outline): the new Tricky one is
     * the purple "!?" disc, the same set shown in the 9388.jpg screenshot.
     */
    function drawBadge(parent, cls, cx, cy, r) {
        const col = REVIEW_COLORS[cls] || '#888';
        const g = svgEl('g', {'data-badge': cls}, parent);
        svgEl('circle', {cx, cy, r, fill: col}, g);
        const u = r / 10;                                                 // the sign is drawn in a 20 x 20 box around the centre
        const t = (txt, size) => {
            const e = svgEl('text', {x: cx, y: cy + size * 0.36, 'text-anchor': 'middle', 'font-size': size, 'font-weight': 800, 'font-family': 'system-ui,Arial,sans-serif', fill: '#fff'}, g);
            e.textContent = txt;
        };
        const path = (d, sc) => svgEl('path', {d, fill: '#fff', transform: 'translate(' + (cx - 12 * sc) + ',' + (cy - 12 * sc) + ') scale(' + sc + ')'}, g);
        switch (cls) {
            case 'brilliant': t('!!', u * 11); break;
            case 'great': t('!', u * 13); break;
            case 'tricky': t('!?', u * 10.5); break;                      // the new chess.com classification: a trap move
            case 'best': {
                const pts = [];
                for (let i = 0; i < 10; i++) {
                    const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? u * 3.6 : u * 8;
                    pts.push((cx + Math.cos(a) * rr).toFixed(3) + ',' + (cy + Math.sin(a) * rr + u * 0.5).toFixed(3));
                }
                svgEl('polygon', {points: pts.join(' '), fill: '#fff'}, g);
                break;
            }
            case 'excellent': path('M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z', u * 0.62); break;
            case 'good': path('M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z', u * 0.72); break;
            case 'book': path('M12 6C10 4.5 7 4 3.5 4v13c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2V4C17 4 14 4.5 12 6zm-.7 1.9v8.4c-1.5-.8-3.2-1.2-5.8-1.4V6.2c2.4.2 4.3.7 5.8 1.7zm1.4 0c1.5-1 3.4-1.5 5.8-1.7v8.7c-2.6.2-4.3.6-5.8 1.4z', u * 0.72); break;
            case 'inaccuracy': t('?!', u * 11); break;
            case 'mistake': t('?', u * 13); break;
            case 'miss': {
                svgEl('path', {d: 'M' + (cx - u * 4.5) + ',' + (cy - u * 4.5) + 'L' + (cx + u * 4.5) + ',' + (cy + u * 4.5) + 'M' + (cx + u * 4.5) + ',' + (cy - u * 4.5) + 'L' + (cx - u * 4.5) + ',' + (cy + u * 4.5), stroke: '#fff', 'stroke-width': u * 2.4, 'stroke-linecap': 'round', fill: 'none'}, g);
                break;
            }
            case 'blunder': t('??', u * 11); break;
            default: t('•', u * 10);
        }
        return g;
    }

    const overlay = (() => {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483000;';
        const svg = svgEl('svg', {viewBox: '0 0 8 8'});
        svg.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none;';
        host.appendChild(svg);
        let state = null;                                  // {el, flipped, moves: [{from, to, kind, label, sub}], badges: [{sq, cls}]}
        let lastRect = null;
        const bar = document.createElement('div');
        bar.setAttribute('data-evalbar', '1');
        bar.style.cssText = 'position:fixed;width:14px;border-radius:3px;overflow:hidden;background:#1b1b1b;border:1px solid #cfd6e6;z-index:2147483000;pointer-events:none;display:none;box-sizing:border-box';
        const barFill = document.createElement('div');
        barFill.style.cssText = 'position:absolute;left:0;right:0;bottom:0;background:#f4f4f4;height:50%';
        const barLabel = document.createElement('div');
        barLabel.style.cssText = 'position:absolute;left:0;right:0;bottom:2px;text-align:center;font:800 9px/1 system-ui,Arial,sans-serif;color:#111;text-shadow:0 0 2px #fff';
        bar.appendChild(barFill);
        bar.appendChild(barLabel);
        const dangerEl = document.createElement('div');
        dangerEl.setAttribute('data-danger', '1');
        dangerEl.style.cssText = 'position:fixed;background:#d32f2f;color:#fff;font:800 12px/1.2 system-ui,Arial,sans-serif;padding:4px 8px;border-radius:6px;z-index:2147483001;pointer-events:none;display:none;box-shadow:0 2px 8px rgba(0,0,0,.4)';
        dangerEl.textContent = 'Danger';
        const cell = (i, flipped) => {
            const f = fileOf(i), r = rankOf(i);
            return [flipped ? 7 - f : f, flipped ? r : 7 - r];
        };
        const ORDER = ['worst', 'mid', 'best'];             // the best move is drawn last, on top
        function drawMove(m, stacked) {
            const col = MOVE_COLORS[m.kind] || MOVE_COLORS.best;
            const main = m.kind === 'best';
            const [fx, fy] = cell(m.from, state.flipped), [tx, ty] = cell(m.to, state.flipped);
            for (const [x, y] of [[fx, fy], [tx, ty]]) {
                svgEl('rect', {x: x + 0.04, y: y + 0.04, width: 0.92, height: 0.92, fill: col, 'fill-opacity': main ? 0.28 : 0.2, stroke: col, 'stroke-width': main ? 0.07 : 0.05, rx: 0.06, 'data-box': m.kind}, svg);
            }
            const x1 = fx + 0.5, y1 = fy + 0.5, x2 = tx + 0.5, y2 = ty + 0.5;
            const len = Math.hypot(x2 - x1, y2 - y1) || 1;
            const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
            const head = main ? 0.34 : 0.28, back = main ? 0.42 : 0.36;
            const ex = x2 - ux * back, ey = y2 - uy * back;
            svgEl('line', {x1: x1 + ux * 0.28, y1: y1 + uy * 0.28, x2: ex, y2: ey, stroke: col, 'stroke-width': main ? 0.17 : 0.13, 'stroke-linecap': 'round', opacity: main ? 0.92 : 0.82, 'data-line': m.kind}, svg);
            const px = -uy, py = ux;
            svgEl('polygon', {points: [x2 - ux * 0.08, y2 - uy * 0.08, ex + px * head, ey + py * head, ex - px * head, ey - py * head].join(','), fill: col, opacity: main ? 0.96 : 0.86, 'data-arrow': m.kind}, svg);
            if (m.label) {                                  // the label: a dark box on top of the destination square, big enough to read
                const py0 = Math.min(Math.max(ty + 0.02 + stacked * 0.44, 0.02), 7.52);
                const g = svgEl('g', {'data-pill': m.kind}, svg);
                svgEl('rect', {x: tx + 0.03, y: py0, width: 0.94, height: m.sub ? 0.42 : 0.3, rx: 0.08, fill: '#0b0f16', 'fill-opacity': 0.94, stroke: col, 'stroke-width': 0.045}, g);
                const t1 = svgEl('text', {x: tx + 0.5, y: py0 + 0.24, 'text-anchor': 'middle', 'font-size': 0.25, 'font-weight': 800, 'font-family': 'system-ui,Arial,sans-serif', fill: col}, g);
                t1.textContent = m.label;
                if (m.sub) {
                    const t2 = svgEl('text', {x: tx + 0.5, y: py0 + 0.38, 'text-anchor': 'middle', 'font-size': 0.115, 'font-weight': 700, 'font-family': 'system-ui,Arial,sans-serif', fill: '#e6ebf5'}, g);
                    t2.textContent = m.sub;
                }
            }
        }
        function draw() {
            while (svg.firstChild) svg.removeChild(svg.firstChild);
            if (!state) return;
            const seenTo = {};
            for (const k of ORDER) {
                for (const m of state.moves) {
                    if (m.kind !== k) continue;
                    const n = seenTo[m.to] || 0;
                    seenTo[m.to] = n + 1;
                    drawMove(m, n);
                }
            }
            for (const b of state.badges) {                  // the icon of the move that was just played, beside the piece (top right corner of its square)
                const [x, y] = cell(b.sq, state.flipped);
                drawBadge(svg, b.cls, x + 0.83, y + 0.17, 0.19);
            }
        }
        function place() {
            if (!state || !state.el.isConnected) {
                host.style.width = host.style.height = '0';
                if (!lastRect) { bar.style.display = 'none'; dangerEl.style.display = 'none'; }
                else positionExtras(lastRect);
                return;
            }
            const r = state.el.getBoundingClientRect();
            lastRect = {left: r.left, top: r.top, width: r.width, height: r.height};
            host.style.left = r.left + 'px';
            host.style.top = r.top + 'px';
            host.style.width = r.width + 'px';
            host.style.height = r.height + 'px';
            positionExtras(lastRect);
        }
        function positionExtras(r) {
            bar.style.left = (r.left - 22) + 'px';
            bar.style.top = r.top + 'px';
            bar.style.height = r.height + 'px';
            dangerEl.style.left = r.left + 'px';
            dangerEl.style.top = Math.max(0, r.top - 28) + 'px';
        }
        let raf = 0;
        function loop() {
            place();
            raf = state ? requestAnimationFrame(loop) : 0;
        }
        const start = () => {
            if (!host.isConnected) document.documentElement.appendChild(host);
            if (!bar.isConnected) document.documentElement.appendChild(bar);
            if (!dangerEl.isConnected) document.documentElement.appendChild(dangerEl);
            draw();
            place();
            if (!raf) raf = requestAnimationFrame(loop);
        };
        return {
            host,
            /** @param moves [{from, to, kind: 'best'|'mid'|'worst', label, sub}] */
            show(el, flipped, moves) {
                state = {el, flipped, moves: moves || [], badges: state && state.el === el ? state.badges : []};
                start();
            },
            /** @param badges [{sq, cls}] review icons; the board element and side come from the moves that were shown (or from `el`). */
            setBadges(el, flipped, badges) {
                state = {el, flipped, moves: state && state.el === el ? state.moves : [], badges: badges || []};
                start();
            },
            clear() {
                state = null;
                draw();
                dangerEl.style.display = 'none';
                bar.style.display = 'none';
                place();
            },
            /** Red "Danger" tag above the board (text from dangerTags().text). */
            setDanger(text) {
                if (!text) { dangerEl.style.display = 'none'; return; }
                if (!dangerEl.isConnected) document.documentElement.appendChild(dangerEl);
                dangerEl.textContent = text.length > 70 ? text.slice(0, 67) + '…' : text;
                dangerEl.style.display = 'block';
                if (lastRect) positionExtras(lastRect);
            },
            /** Live eval bar beside the board with a mate counter label. */
            setEvalBar(model) {
                if (!model) { bar.style.display = 'none'; return; }
                if (!bar.isConnected) document.documentElement.appendChild(bar);
                barFill.style.height = Math.max(0, Math.min(100, model.whitePct)) + '%';
                barLabel.textContent = model.label || '';
                barLabel.style.color = model.whitePct >= 50 ? '#111' : '#fff';
                barLabel.style.textShadow = model.whitePct >= 50 ? '0 0 2px #fff' : '0 0 2px #000';
                barLabel.style.bottom = model.whitePct >= 50 ? '2px' : 'auto';
                barLabel.style.top = model.whitePct >= 50 ? 'auto' : '2px';
                bar.style.display = 'block';
                if (lastRect) positionExtras(lastRect);
            },
            evalBarShown: () => bar.style.display === 'block',
            dangerShown: () => dangerEl.style.display === 'block',
            shown: () => !!state && state.moves.length > 0,
            badgeShown: () => !!state && state.badges.length > 0
        };
    })();

