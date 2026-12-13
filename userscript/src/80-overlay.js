
    // ====================================================================== the overlay on the board (boxes + arrow)
    const SVGNS = 'http://www.w3.org/2000/svg';
    const overlay = (() => {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483000;';
        const svg = document.createElementNS(SVGNS, 'svg');
        svg.setAttribute('viewBox', '0 0 8 8');
        svg.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none;';
        host.appendChild(svg);
        let state = null;                                  // {el, flipped, from, to, important}
        const cell = (i, flipped) => {
            const f = fileOf(i), r = rankOf(i);
            return [flipped ? 7 - f : f, flipped ? r : 7 - r];
        };
        const mk = (name, attrs) => {
            const e = document.createElementNS(SVGNS, name);
            for (const k of Object.keys(attrs)) e.setAttribute(k, attrs[k]);
            return e;
        };
        function draw() {
            while (svg.firstChild) svg.removeChild(svg.firstChild);
            if (!state) return;
            const [fx, fy] = cell(state.from, state.flipped), [tx, ty] = cell(state.to, state.flipped);
            const blue = '#1e88e5';
            for (const [x, y] of [[fx, fy], [tx, ty]]) {
                svg.appendChild(mk('rect', {x: x + 0.04, y: y + 0.04, width: 0.92, height: 0.92, fill: 'rgba(30,136,229,0.28)', stroke: blue, 'stroke-width': 0.07, rx: 0.06}));
            }
            const x1 = fx + 0.5, y1 = fy + 0.5, x2 = tx + 0.5, y2 = ty + 0.5;
            const len = Math.hypot(x2 - x1, y2 - y1) || 1;
            const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
            const head = 0.34, back = 0.42;
            const ex = x2 - ux * back, ey = y2 - uy * back;
            svg.appendChild(mk('line', {x1: x1 + ux * 0.28, y1: y1 + uy * 0.28, x2: ex, y2: ey, stroke: blue, 'stroke-width': 0.17, 'stroke-linecap': 'round', opacity: 0.9}));
            const px = -uy, py = ux;
            svg.appendChild(mk('polygon', {points: [x2 - ux * 0.08, y2 - uy * 0.08, ex + px * head, ey + py * head, ex - px * head, ey - py * head].join(','), fill: blue, opacity: 0.95}));
        }
        function place() {
            if (!state || !state.el.isConnected) {
                host.style.width = host.style.height = '0';
                return;
            }
            const r = state.el.getBoundingClientRect();
            host.style.left = r.left + 'px';
            host.style.top = r.top + 'px';
            host.style.width = r.width + 'px';
            host.style.height = r.height + 'px';
        }
        let raf = 0;
        function loop() {
            place();
            raf = state ? requestAnimationFrame(loop) : 0;
        }
        return {
            host,
            show(el, flipped, from, to) {
                state = {el, flipped, from, to};
                if (!host.isConnected) document.documentElement.appendChild(host);
                draw();
                place();
                if (!raf) raf = requestAnimationFrame(loop);
            },
            clear() {
                state = null;
                draw();
                place();
            },
            shown: () => !!state
        };
    })();

