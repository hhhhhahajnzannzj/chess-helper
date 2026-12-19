// Browser tests (Chromium via Playwright) on mock chess pages: real Stockfish 19 and real Patricia 5.1 in WebAssembly.
// Usage: node browser_test.js <folder with stockfish-19-lite-single.js/.wasm> <patricia-5.1.wasm>
const {chromium} = require('playwright');
const fs = require('fs');
const path = require('path');
const ONLY = process.env.ONLY || '';
const want = (name) => !ONLY || ONLY.split(',').includes(name);
const SFDIR = process.argv[2].replace(/\/?$/, '/'), PATWASM = process.argv[3];
const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'chess-helper.user.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok  ', m); } else { fail++; console.log('  FAIL', m); } };

const SHIM = `
window.GM_getValue = (k, d) => { try { const v = localStorage.getItem('gm_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
window.GM_setValue = (k, v) => localStorage.setItem('gm_' + k, JSON.stringify(v));
window.GM_xmlhttpRequest = (o) => { fetch(o.url).then(async (r) => { const resp = o.responseType === 'arraybuffer' ? await r.arrayBuffer() : await r.text(); o.onload && o.onload({status: r.status, response: resp, responseText: typeof resp === 'string' ? resp : ''}); }, () => o.onerror && o.onerror()); };
`;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const PIECES = {P: 'wp', N: 'wn', B: 'wb', R: 'wr', Q: 'wq', K: 'wk', p: 'bp', n: 'bn', b: 'bb', r: 'br', q: 'bq', k: 'bk'};
const sqIdx = (s) => 'abcdefgh'.indexOf(s[0]);

const CHESSCOM_HTML = `<!doctype html><html><body style="margin:0;background:#312e2b">
<div style="position:absolute;left:60px;top:40px"><wc-chess-board id="board" class="board" style="display:block;position:relative;width:480px;height:480px;background:#779556"></wc-chess-board></div>
<script>
window.setPos = function (fen, last, flipped) {
  const el = document.getElementById('board'); el.innerHTML = ''; el.classList.toggle('flipped', !!flipped);
  const map = ${JSON.stringify(PIECES)};
  let rank = 8;
  for (const row of fen.split(' ')[0].split('/')) { let f = 1;
    for (const ch of row) { if (/\\d/.test(ch)) { f += +ch; continue; }
      const d = document.createElement('div'); d.className = 'piece ' + map[ch] + ' square-' + f + rank; el.appendChild(d); f++; }
    rank--; }
  for (const sq of last || []) { const d = document.createElement('div'); d.className = 'highlight square-' + sq; el.appendChild(d); }
};
</script></body></html>`;

// a chess.com-like page whose board REACTS to the mouse / touch (for Auto move). mode: click | drag | touch | deaf; promo: show a chooser on the last rank
function playableHtml(mode, promo) {
    return CHESSCOM_HTML.replace('</body>', `<script>
(function () {
  const MODE = ${JSON.stringify(mode)}, PROMO = ${JSON.stringify(!!promo)};
  const orig = window.setPos;
  window.setPos = function (fen, last, flipped) { window.cur = {fen: fen, flipped: !!flipped}; orig(fen, last, flipped); };
  const el = document.getElementById('board');
  const grid = (fen) => fen.split(' ')[0].split('/').map((row) => { const r = []; for (const ch of row) { if (/\\d/.test(ch)) for (let i = 0; i < +ch; i++) r.push('.'); else r.push(ch); } return r; });
  const toFen = (g, turn) => g.map((r) => { let s = '', n = 0; for (const c of r) { if (c === '.') n++; else { if (n) { s += n; n = 0; } s += c; } } return n ? s + n : s; }).join('/') + ' ' + turn + ' - - 0 1';
  const xy = (e) => (e.changedTouches && e.changedTouches[0]) || e;
  const sqAt = (e) => { const p = xy(e), r = el.getBoundingClientRect(); const c = Math.floor((p.clientX - r.left) / 60), row = Math.floor((p.clientY - r.top) / 60); const fl = window.cur.flipped; return {f: fl ? 7 - c : c, rk: fl ? row + 1 : 8 - row}; };
  const turnOf = () => window.cur.fen.split(' ')[1];
  const mine = (ch) => ch !== '.' && (turnOf() === 'w') === (ch === ch.toUpperCase());
  const at = (s) => grid(window.cur.fen)[8 - s.rk][s.f];
  function doMove(from, to, promoLetter) {
    const g = grid(window.cur.fen); let p = g[8 - from.rk][from.f]; g[8 - from.rk][from.f] = '.';
    if (promoLetter) p = turnOf() === 'w' ? promoLetter.toUpperCase() : promoLetter.toLowerCase();
    g[8 - to.rk][to.f] = p; window.__moves = (window.__moves || 0) + 1; window.__last = [String.fromCharCode(97 + from.f) + from.rk, String.fromCharCode(97 + to.f) + to.rk];
    window.setPos(toFen(g, turnOf() === 'w' ? 'b' : 'w'), [String(from.f + 1) + from.rk, String(to.f + 1) + to.rk], window.cur.flipped);
  }
  function chooser(from, to) {
    const w = document.createElement('div'); w.className = 'promotion-window'; w.style.cssText = 'position:absolute;left:580px;top:60px;width:70px;background:#fff;padding:4px';
    for (const l of ['q', 'r', 'b', 'n']) { const d = document.createElement('div'); d.className = 'promotion-piece ' + (turnOf() === 'w' ? 'w' : 'b') + l; d.style.cssText = 'width:56px;height:56px;margin:2px;background:#468'; d.addEventListener('click', () => { w.remove(); window.__promo = l; doMove(from, to, l); }); w.appendChild(d); }
    document.body.appendChild(w);
  }
  function tryMove(from, to) {
    const p = at(from); if (!mine(p) || (from.f === to.f && from.rk === to.rk)) return;
    if (PROMO && p.toLowerCase() === 'p' && (to.rk === 8 || to.rk === 1)) { chooser(from, to); return; }
    doMove(from, to, null);
  }
  if (MODE === 'click' || MODE === 'touch') {
    let sel = null;
    const handler = (e) => { const s = sqAt(e); if (!sel) { if (mine(at(s))) sel = s; } else { const f = sel; sel = null; tryMove(f, s); } };
    el.addEventListener(MODE === 'click' ? 'click' : 'touchend', handler);
  }
  if (MODE === 'drag') {
    let d = null;
    el.addEventListener('mousedown', (e) => { d = sqAt(e); });
    document.addEventListener('mouseup', (e) => { if (!d) return; const f = d; d = null; const t = sqAt(e); if (f.f !== t.f || f.rk !== t.rk) tryMove(f, t); });
  }
})();
</script></body>`);
}

// a page with a different board, for "any chess website\"
function genericHtml(style) {
    return `<!doctype html><html><head><title>My chess club</title></head><body style="margin:0;font-family:sans-serif;background:#eee">
<h1 style="margin:8px 20px">Play chess online</h1><p style="margin:0 20px">Some text, a menu, a logo <img src="/img/king-size-bed.jpg" width="40" height="40"> and an advert.</p>
<div id="stage" style="position:relative;margin:20px"></div>
<script>
const STYLE = ${JSON.stringify(style)};
const sqIdx = (s) => 'abcdefgh'.indexOf(s[0]);
const glyph = {K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
const words = {p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'};
window.setPos = function (fen, flipped, lastSqs) {
  const stage = document.getElementById('stage'); stage.innerHTML = '';
  const rows = fen.split(' ')[0].split('/'); const cells = [];
  rows.forEach((row, r) => { let f = 0; for (const ch of row) { if (/\\d/.test(ch)) { f += +ch; continue; } cells.push([f, r, ch]); f++; } });
  const pos = (f, r) => { const x = flipped ? 7 - f : f, y = flipped ? 7 - r : r; return [x * 60, y * 60]; };
  if (STYLE === 'chessboardjs') {
    stage.innerHTML = '<div id="board" style="position:relative;width:480px;height:480px;border:0"></div>';
    const b = document.getElementById('board');
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) { const [x, y] = pos(f, r); const d = document.createElement('div'); d.className = 'square-55d63 ' + ((f + r) % 2 ? 'black-3c85d' : 'white-1e1d7'); d.setAttribute('data-square', 'abcdefgh'[f] + (8 - r)); d.style.cssText = 'position:absolute;width:60px;height:60px;left:' + x + 'px;top:' + y + 'px;background:' + ((f + r) % 2 ? '#b58863' : '#f0d9b5'); b.appendChild(d); }
    for (const sq of lastSqs || []) { const [x, y] = pos(sqIdx(sq), 8 - +sq[1]); const d = document.createElement('div'); d.className = 'highlight-square'; d.style.cssText = 'position:absolute;width:60px;height:60px;left:' + x + 'px;top:' + y + 'px;box-shadow:inset 0 0 3px 3px yellow'; b.appendChild(d); }
    for (const [f, r, ch] of cells) { const [x, y] = pos(f, r); const code = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase(); const i = document.createElement('img'); i.className = 'piece-417db'; i.setAttribute('data-piece', code); i.src = '/img/chesspieces/wikipedia/' + code + '.png'; i.style.cssText = 'position:absolute;width:60px;height:60px;left:' + x + 'px;top:' + y + 'px'; b.appendChild(i); }
  } else if (STYLE === 'bgdivs') {
    stage.innerHTML = '<div id="board" class="game-board' + (flipped ? ' is-flipped' : '') + '" style="position:relative;width:480px;height:480px;background:#6a8"></div>';
    const b = document.getElementById('board');
    for (const [f, r, ch] of cells) { const [x, y] = pos(f, r); const d = document.createElement('div'); d.className = 'chess-piece ' + (ch === ch.toUpperCase() ? 'white-' : 'black-') + words[ch.toLowerCase()]; d.style.cssText = 'position:absolute;width:60px;height:60px;transform:translate(' + x + 'px,' + y + 'px);background:url(/img/set/' + (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toLowerCase() + '.svg) center/contain no-repeat'; b.appendChild(d); }
  } else if (STYLE === 'labels') {                                   // pieces named only by an aria-label; the board has coordinates and is flipped by the page's own flag
    stage.innerHTML = '<div style="position:relative;width:520px;height:520px"><div id="board" style="position:absolute;left:20px;top:0;width:480px;height:480px;background:#cdb"></div></div>';
    const b = document.getElementById('board'), wrap = b.parentElement;
    for (let i = 0; i < 8; i++) { const n = document.createElement('span'); n.textContent = String(flipped ? i + 1 : 8 - i); n.style.cssText = 'position:absolute;left:4px;top:' + (i * 60 + 22) + 'px;font-size:12px'; wrap.appendChild(n);
      const l = document.createElement('span'); l.textContent = 'abcdefgh'[flipped ? 7 - i : i]; l.style.cssText = 'position:absolute;top:500px;left:' + (20 + i * 60 + 26) + 'px;font-size:12px'; wrap.appendChild(l); }
    for (const [f, r, ch] of cells) { const [x, y] = pos(f, r); const d = document.createElement('div'); d.setAttribute('role', 'img'); d.setAttribute('aria-label', (ch === ch.toUpperCase() ? 'white ' : 'black ') + words[ch.toLowerCase()]); d.style.cssText = 'position:absolute;width:56px;height:56px;left:' + (x + 2) + 'px;top:' + (y + 2) + 'px;background:#456;border-radius:50%'; b.appendChild(d); }
  } else if (STYLE === 'table') {
    let h = '<table id="board" style="border-collapse:collapse;width:480px;height:480px;table-layout:fixed">';
    const grid = Array.from({length: 8}, () => new Array(8).fill(''));
    for (const [f, r, ch] of cells) { const [x, y] = pos(f, r); grid[y / 60][x / 60] = glyph[ch]; }
    for (let y = 0; y < 8; y++) { h += '<tr>'; for (let x = 0; x < 8; x++) h += '<td style="width:60px;height:60px;text-align:center;font-size:44px;padding:0;background:' + ((x + y) % 2 ? '#b58863' : '#f0d9b5') + '">' + grid[y][x] + '</td>'; h += '</tr>'; }
    stage.innerHTML = h + '</table>';
  } else if (STYLE === 'nobard') {
    stage.innerHTML = '<div style="width:300px;height:300px;background:#ddd"><img src="/img/set/wk.svg" width="50" height="50"><img src="/img/set/bk.svg" width="50" height="50"></div>';
  }
};
</script></body></html>`;
}

async function newPage(browser, host, html, opts = {}) {
    const ctx = await browser.newContext({viewport: {width: 1000, height: 700}, hasTouch: !!opts.hasTouch});
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    await ctx.route('**/*', async (route) => {
        const u = new URL(route.request().url());
        const cors = {'access-control-allow-origin': '*'};
        const sfFile = (f) => route.fulfill({status: 200, headers: {...cors, 'content-type': f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript'}, body: fs.readFileSync(SFDIR + f)});
        if (u.hostname === 'unpkg.com' && u.pathname.indexOf('/stockfish@19.0.2/bin/') === 0 && opts.sfFrom !== 'raw') {
            const f = u.pathname.split('/').pop();
            if (opts.blockCdn) return route.fulfill({status: 503, headers: cors, body: 'no'});
            if (opts.sfFrom === 'jsdelivr' || !fs.existsSync(SFDIR + f)) return route.fulfill({status: 404, headers: cors, body: ''});
            return sfFile(f);
        }
        if (u.hostname === 'raw.githubusercontent.com' && /\/engines\/stockfish-19-lite-single\.(js|wasm)$/.test(u.pathname) && opts.sfFrom === 'raw') return sfFile(u.pathname.split('/').pop());
        if (u.hostname === 'cdn.jsdelivr.net' && u.pathname.indexOf('/npm/stockfish') === 0) {
            if (opts.blockCdn || opts.sfFrom === 'raw' || opts.sfFrom === 'unpkg') return route.fulfill({status: opts.sfFrom ? 403 : 503, headers: cors, body: 'no'});
            const f = u.pathname.split('/').pop();
            if (!fs.existsSync(SFDIR + f)) return route.fulfill({status: 404, headers: cors, body: ''});
            return route.fulfill({status: 200, headers: {...cors, 'content-type': f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript'}, body: fs.readFileSync(SFDIR + f)});
        }
        if (u.pathname.endsWith('/patricia-5.1.wasm') && (u.hostname === 'raw.githubusercontent.com' || u.hostname === 'cdn.jsdelivr.net')) {
            if (opts.blockPatricia) return route.fulfill({status: 404, headers: cors, body: ''});
            return route.fulfill({status: 200, headers: {...cors, 'content-type': 'application/wasm'}, body: fs.readFileSync(PATWASM)});
        }
        if (u.hostname === 'tablebase.lichess.ovh' && u.pathname === '/standard') {
            return route.fulfill({status: 200, headers: {...cors, 'content-type': 'application/json'}, body: JSON.stringify({category: 'win', dtz: 5, checkmate: false, stalemate: false})});
        }
        if (u.hostname === 'lichess.org' && u.pathname.startsWith('/api/cloud-eval')) {
            return route.fulfill({status: 200, headers: {...cors, 'content-type': 'application/json'}, body: JSON.stringify({fen: u.searchParams.get('fen'), depth: 30, pvs: [{moves: 'e2e4 e7e5', cp: 20}]})});
        }
        if (u.hostname === host && u.pathname === (opts.path || '/')) {
            const headers = {'content-type': 'text/html; charset=utf-8'};
            if (opts.csp) headers['content-security-policy'] = opts.csp;
            return route.fulfill({status: 200, headers, body: html});
        }
        if (u.hostname === host && /\.(png|svg|jpg)$/.test(u.pathname)) return route.fulfill({status: 200, headers: {'content-type': 'image/svg+xml'}, body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'});
        return route.fulfill({status: 404, body: ''});
    });
    await page.addInitScript(SHIM);
    if (!opts.gambit) await page.addInitScript("try { if (localStorage.getItem('gm_gambit') === null) localStorage.setItem('gm_gambit', '0'); } catch (e) {}");
    await page.goto('https://' + host + (opts.path || '/'));
    return {ctx, page, errors};
}

const rootOf = (page) => page.evaluate(() => !![...document.querySelectorAll('div')].find((d) => d.shadowRoot));
const status = (page) => page.evaluate(() => { const h = [...document.querySelectorAll('div')].find((d) => d.shadowRoot); return h ? h.shadowRoot.getElementById('status').innerText : null; });
const mark = (page) => page.evaluate(() => { const h = [...document.querySelectorAll('div')].find((d) => d.shadowRoot); if (h) h.shadowRoot.getElementById('status').textContent = '~mark~'; });
async function waitStatus(page, re, ms = 60000) {
    const t0 = Date.now();
    let s = '';
    while (Date.now() - t0 < ms) { s = await status(page); if (s && re.test(s)) return s; await page.waitForTimeout(250); }
    return s;
}
const clickBtn = (page, label) => page.evaluate((l) => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; const b = [...r.querySelectorAll('button')].find((x) => x.textContent.indexOf(l) >= 0); if (!b) return false; b.click(); return true; }, label);
const btnText = (page, label) => page.evaluate((l) => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; const b = [...r.querySelectorAll('button')].find((x) => x.textContent.indexOf(l) >= 0); return b ? b.textContent + '|' + b.className : null; }, label);
const setRating = async (page, want) => { for (let k = 0; k < 8; k++) { const t = await btnText(page, 'Rating:'); if (t && t.indexOf(want) >= 0) return true; await clickBtn(page, 'Rating:'); await page.waitForTimeout(150); } return false; };
const debugText = (page) => page.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; return r.getElementById('dbg').textContent; });
const overlayInfo = (page, boardSel) => page.evaluate((sel) => {
    const svg = [...document.querySelectorAll('svg')].find((s) => s.getAttribute('viewBox') === '0 0 8 8');
    if (!svg) return null;
    const cell = (r) => [Math.floor(+r.getAttribute('x')), Math.floor(+r.getAttribute('y'))];
    const rects = [...svg.querySelectorAll('rect[data-box="best"]')].map(cell);
    const boxes = {};
    for (const r of svg.querySelectorAll('rect[data-box]')) (boxes[r.getAttribute('data-box')] = boxes[r.getAttribute('data-box')] || []).push(cell(r));
    const host = svg.parentElement.getBoundingClientRect(), b = document.querySelector(sel).getBoundingClientRect();
    return {rects, boxes, polygons: svg.querySelectorAll('polygon[data-arrow="best"]').length, allPolygons: svg.querySelectorAll('polygon').length,
        pills: [...svg.querySelectorAll('[data-pill]')].map((g) => g.getAttribute('data-pill') + ':' + g.textContent), badges: [...svg.querySelectorAll('[data-badge]')].map((g) => g.getAttribute('data-badge')),
        aligned: Math.abs(host.left - b.left) < 1.5 && Math.abs(host.top - b.top) < 1.5 && Math.abs(host.width - b.width) < 2.5};
}, boardSel);
const toSq = (cell, flipped) => { const [x, y] = cell; const f = flipped ? 7 - x : x, r = flipped ? y : 7 - y; return 'abcdefgh'[f] + (r + 1); };
const MV = /Move the (\w+) (\w\d) (?:takes|to) (\w\d)/;
const pieceAt = (fen, sq) => { const row = fen.split(' ')[0].split('/')[8 - +sq[1]]; let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { if (f === sqIdx(sq)) return ch; f++; } } return '.'; };

(async () => {
    const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH, args: ['--no-sandbox', '--disable-dev-shm-usage']} : {});
    try {
        let ctx, page, errors, s, ov, m;
        if (want('chesscom')) {
        // =============== chess.com mock, Stockfish 19
        console.log('chess.com mock: start position, White at the bottom');
        ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
        await page.evaluate((s) => window.eval(s), SCRIPT);
        await page.evaluate((f) => setPos(f, [], false), START);
        s = await waitStatus(page, /Move the/);
        ok(/Move the/.test(s), 'the engine answers: ' + JSON.stringify(s.split('\n')[0]));
        ok(/Stockfish 19/.test(s), 'Stockfish 19 is the engine');
        ov = await overlayInfo(page, '#board');
        ok(ov && ov.rects.length === 2 && ov.polygons === 1 && ov.aligned, 'two boxes and an arrow sit on the board');
        m = MV.exec(s);
        ok(m && toSq(ov.rects[0], false) === m[2] && toSq(ov.rects[1], false) === m[3], 'the boxes are on ' + (m && m[2] + '-' + m[3]));
        ok(await rootOf(page), 'the window opened by itself');
        // the opponent's turn
        console.log('chess.com mock: I play e4, opponent answers e5');
        await mark(page);
        await page.evaluate(() => setPos('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1', ['e2', 'e4'].map((x) => 'abcdefgh'.indexOf(x[0]) + 1 + x[1]), false));
        s = await waitStatus(page, /Waiting for the opponent/);
        ok(/Waiting for the opponent/.test(s), 'after my move it waits for the opponent');
        ov = await overlayInfo(page, '#board');
        ok(!ov || ov.rects.length === 0, 'the old arrow is gone');
        await mark(page);
        await page.evaluate(() => setPos('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2', ['e7', 'e5'].map((x) => 'abcdefgh'.indexOf(x[0]) + 1 + x[1]), false));
        s = await waitStatus(page, /Move the/);
        m = MV.exec(s);
        ok(m && 'PNBRQK'.includes(pieceAt('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2', m[2])), 'after the opponent moved I get a move from a White piece: ' + (m && m[2] + m[3]));
        // Black at the bottom
        console.log('chess.com mock: Black at the bottom');
        await mark(page);
        await page.evaluate(() => setPos('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1', ['52', '54'], true));
        s = await waitStatus(page, /Move the/);
        ov = await overlayInfo(page, '#board');
        m = MV.exec(s);
        ok(m && ov && toSq(ov.rects[0], true) === m[2] && toSq(ov.rects[1], true) === m[3] && 'pnbrqk'.includes(pieceAt('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1', m[2])), 'flipped: a Black move with boxes on ' + (m && m[2] + '-' + m[3]));

        // =============== the buttons
        console.log('the window buttons');
        ok(/NORMAL - Stockfish 19/.test(await btnText(page, 'Engine:')), 'engine button says NORMAL - Stockfish 19');
        ok(!(await btnText(page, 'ECO')), 'there is no Eco mode');
        await mark(page);
        await page.evaluate((f) => setPos(f, [], false), START);
        s = await waitStatus(page, /Move the/);
        await mark(page);
        await clickBtn(page, 'Engine:');
        ok(/AGGRESSIVE - Patricia 5.1/.test(await btnText(page, 'Engine:')), 'engine button switches to AGGRESSIVE - Patricia 5.1');
        s = await waitStatus(page, /Aggressive/, 90000);
        ok(/Aggressive/.test(s) && MV.test(s), 'Aggressive answers with Patricia: ' + JSON.stringify(s.split('\n').slice(0, 2)));
        await clickBtn(page, 'Engine:');                                                 // back to normal
        await mark(page);
        await clickBtn(page, 'Human-Like');
        ok(/on/.test((await btnText(page, 'Human-Like')).split('|')[1]), 'Human-Like is ON');
        s = await waitStatus(page, /Human-Like|best move this time/, 60000);
        ok(/Human-Like/.test(s) && MV.test(s), 'Human-Like answers: ' + JSON.stringify(s.split('\n').slice(0, 2)));
        await mark(page);
        ok(await setRating(page, '1600 (set by hand)'), 'the Rating button cycles to 1600');
        s = await waitStatus(page, /rating 1600/, 60000);
        ok(/rating 1600/.test(s), 'Human-Like plays like the chosen rating (rating 1600)');
        await mark(page);
        await clickBtn(page, 'Human-Like');                                              // OFF with a rating chosen: the rating is ignored, the real engine move
        s = await waitStatus(page, /The best move/, 60000);
        ok(/The best move/.test(s) && !/rating/.test(s), 'Human-Like OFF: the rating is ignored, the real engine move: ' + JSON.stringify(s.split('\n')[0]));
        ok(await setRating(page, 'AUTO'), 'the Rating button goes back to AUTO');
        await mark(page);
        s = await waitStatus(page, /The best move/, 60000);
        ok(/The best move/.test(s), 'rating AUTO and Human-Like off: the real engine move');
        ok(await page.evaluate(() => localStorage.getItem('gm_human') === 'false' && localStorage.getItem('gm_rating') === '"auto"'), 'settings are saved');
        ok(await page.evaluate(() => getComputedStyle([...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot.getElementById('dbg')).display === 'none'), 'debug is hidden by default');
        await clickBtn(page, 'Hide debug');
        const dbg = await debugText(page);
        ok(/Reader: chess.com/.test(dbg) && /Stockfish 19: ready/.test(dbg) && /Patricia 5.1: ready/.test(dbg), 'Hide debug OFF shows the reader and both engines: ' + JSON.stringify(dbg.split('\n').slice(0, 3)));
        await clickBtn(page, 'Helper:');
        await page.waitForTimeout(500);
        ov = await overlayInfo(page, '#board');
        ok(!ov || ov.rects.length === 0, 'helper OFF clears the boxes');
        ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
        await ctx.close();
        }

        // =============== any chess website
        for (const style of ['chessboardjs', 'bgdivs', 'labels', 'table']) {
            if (!want('generic:' + style)) continue;
            console.log('generic site, board style: ' + style);
            ({ctx, page, errors} = await newPage(browser, 'chess.example.org', genericHtml(style)));
            if (process.env.DEBUGPAGE) {
                page.on('console', (mm) => console.log('PAGE', mm.type(), mm.text()));
                await page.evaluate(() => { window.__chessHelperDebug = {}; });
            }
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate((f) => setPos(f, false, []), START);
            if (process.env.DEBUGPAGE) {
                await page.waitForTimeout(4000);
                console.log('DBG2', JSON.stringify(await page.evaluate(() => { const tds = [...document.querySelectorAll('td')]; const r = tds[0].getBoundingClientRect(); const tb = document.getElementById('board').getBoundingClientRect(); return {n: tds.length, td0: [r.width, r.height, tds[0].textContent], tb: [tb.width, tb.height], vw: innerWidth, y: tb.top}; })));
                console.log('DBG', JSON.stringify(await page.evaluate(() => { let rd = null, err = null; try { rd = window.__chessHelperDebug.readBoard && window.__chessHelperDebug.readBoard(); } catch (e) { err = String(e); } return {hidden: document.hidden, has: !!window.__chessHelperDebug.readBoard, read: rd ? rd.board.join('') : null, err}; })));
            }
            s = await waitStatus(page, /Move the/, 60000);
            ok(/Move the/.test(s), style + ': found the board and a move: ' + JSON.stringify(s.split('\n')[0]));
            const dbg2 = (await clickBtn(page, 'Hide debug'), await debugText(page));
            ok(/Reader: generic/.test(dbg2), style + ': read by the generic reader');
            const sel = style === 'chessboardjs' || style === 'bgdivs' || style === 'labels' || style === 'table' ? '#board' : '#stage';
            ov = await overlayInfo(page, sel);
            m = MV.exec(s);
            ok(m && ov && ov.rects.length === 2 && toSq(ov.rects[0], false) === m[2] && toSq(ov.rects[1], false) === m[3] && ov.aligned, style + ': boxes on the right squares (' + (m && m[2] + '-' + m[3]) + ')' + (m && ov && ov.rects.length === 2 && toSq(ov.rects[0], false) === m[2] && toSq(ov.rects[1], false) === m[3] && ov.aligned ? '' : ' DIAG ' + JSON.stringify({s: s && s.split('\n').slice(0, 3), ov})));
            // Black at the bottom, mid-game position after 1.d4: it is Black's turn
            await mark(page);
            await page.evaluate(() => setPos('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq d3 0 1', true, ['d2', 'd4']));
            s = await waitStatus(page, /Move the/, 60000);
            ov = await overlayInfo(page, sel);
            m = MV.exec(s);
            ok(m && ov && toSq(ov.rects[0], true) === m[2] && 'pnbrqk'.includes(pieceAt('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq d3 0 1', m[2])), style + ': board flipped, a Black move: ' + (m && m[2] + '-' + m[3]) + (m && ov && toSq(ov.rects[0], true) === m[2] && 'pnbrqk'.includes(pieceAt('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq d3 0 1', m[2])) ? '' : ' DIAG ' + JSON.stringify({s: s && s.split('\n').slice(0, 3), ov})));
            // I play ...d5, wait for the opponent
            await mark(page);
            await page.evaluate(() => setPos('rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq d6 0 2', true, ['d7', 'd5']));
            s = await waitStatus(page, /Waiting for the opponent/, 30000);
            ok(/Waiting for the opponent/.test(s), style + ': after my move it waits');
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, style + ': no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();
        }
        // =============== the new features: three colours, icons, prediction, blocker, review
        const preset = (pg, o) => pg.evaluate((o2) => { for (const k of Object.keys(o2)) localStorage.setItem('gm_' + k, JSON.stringify(o2[k])); }, o);
        const squareXY = (f, r, flipped) => ({x: 60 + ((flipped ? 7 - f : f) + 0.5) * 60, y: 40 + ((flipped ? r : 7 - r) + 0.5) * 60});
        const sqXY = (name, flipped) => squareXY('abcdefgh'.indexOf(name[0]), +name[1] - 1, flipped);
        // applies a plain move (no castling, no en passant, no promotion) to a FEN: enough for the lines the tests walk through
        const applySimple = (fen, from, to) => {
            const [pl, turn, cast] = fen.split(' ');
            const rows = pl.split('/').map((row) => { const out = []; for (const ch of row) { if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) out.push('.'); else out.push(ch); } return out; });
            const at = (sq) => rows[8 - +sq[1]]['abcdefgh'.indexOf(sq[0])];
            const put = (sq, v) => { rows[8 - +sq[1]]['abcdefgh'.indexOf(sq[0])] = v; };
            const pc = at(from); put(from, '.'); put(to, pc);
            const placed = rows.map((r) => r.join('').replace(/\.+/g, (d) => d.length)).join('/');
            return placed + ' ' + (turn === 'w' ? 'b' : 'w') + ' ' + cast + ' - 0 1';
        };
        const dataOf = (pg) => pg.evaluate(() => { const st = window.__chessHelperDebug && window.__chessHelperDebug.state; return st ? {pre: !!(st.pre && st.pre.key), preText: st.pre ? st.pre.text : null, games: st.game ? st.game.moves.length : -1, evals: st.evals ? st.evals.size : -1} : null; });

        if (want('three')) {
            console.log('Best / Mid / Worst boxes: blue, yellow, red');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            let t0 = Date.now();
            do { ov = await overlayInfo(page, '#board'); if (ov && ov.boxes.mid && ov.boxes.worst) break; await page.waitForTimeout(300); } while (Date.now() - t0 < 30000);
            ok(ov && ov.boxes.best && ov.boxes.mid && ov.boxes.worst, 'all three kinds are drawn: ' + JSON.stringify(ov && Object.keys(ov.boxes)));
            const cols = await page.evaluate(() => { const o = {}; for (const k of ['best', 'mid', 'worst']) { const r = document.querySelector('svg[viewBox="0 0 8 8"] rect[data-box="' + k + '"]'); o[k] = r ? r.getAttribute('stroke').toLowerCase() : null; } return o; });
            ok(cols.best === '#22a7ff' && cols.mid === '#f5c518' && cols.worst === '#ff4d5e', 'Best is blue, Mid is yellow, Worst is red: ' + JSON.stringify(cols));
            ok(ov && ov.pills.length === 3 && ov.pills.every((p) => /\d/.test(p.split(':')[1])), 'each box has a clear label with the win chance: ' + JSON.stringify(ov && ov.pills));
            ok(ov && ov.pills.some((p) => /acc \d+/.test(p)), 'the label carries the accuracy of the move');
            await clickBtn(page, 'Best / Mid / Worst boxes');
            await page.waitForTimeout(600);
            ov = await overlayInfo(page, '#board');
            ok(!ov || !ov.boxes.mid && !ov.boxes.worst, 'switched OFF: only the best move is left');
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();
        }

        if (want('icons')) {
            console.log('move icons beside the piece, prediction of the opponent');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
            await page.evaluate(() => { window.__chessHelperDebug = {}; });
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            m = MV.exec(s);
            // I play 1.f3 e5 and then the blunder 2.g4: Qh4 is mate
            const F1 = 'rnbqkbnr/pppppppp/8/8/8/5P2/PPPPP1PP/RNBQKBNR b KQkq - 0 1';
            await mark(page);
            await page.evaluate((f) => setPos(f, ['62', '63'], false), F1);
            s = await waitStatus(page, /Waiting for the opponent/, 30000);
            ok(/Waiting for the opponent/.test(s), 'after my move it waits for the opponent');
            let t0 = Date.now(), badge = null;
            do { ov = await overlayInfo(page, '#board'); if (ov && ov.badges.length) { badge = ov.badges[0]; break; } await page.waitForTimeout(300); } while (Date.now() - t0 < 40000);
            ok(['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'].includes(badge), '1.f3 gets an icon next to the piece: ' + badge);
            s = await waitStatus(page, /Prediction: the opponent probably plays/, 30000);                     // the icon is there at once (quick pass); the prediction follows from the longer search
            ok(/Prediction: the opponent probably plays/.test(s), 'the helper predicts the opponent: ' + JSON.stringify(s.split('\n').slice(2, 3)));
            const pm = /plays (\w+) (\w\d) (?:takes|to) (\w\d)/.exec(s);
            // the opponent plays what was predicted: the answer comes at once
            if (pm) {
                const F2 = applySimple(F1, pm[2], pm[3]);
                let tw = Date.now();
                while (Date.now() - tw < 30000 && !(await page.evaluate(() => { const st = window.__chessHelperDebug.state; return !!(st.pre && st.pre.res); }))) await page.waitForTimeout(250);
                ok(await page.evaluate(() => { const st = window.__chessHelperDebug.state; return !!(st.pre && st.pre.res); }), 'while the opponent thinks, my answer is prepared in advance (' + (Date.now() - tw) + ' ms)');
                await mark(page);
                const tPlay = Date.now();
                await page.evaluate(([f, a, b]) => setPos(f, [a, b].map((x) => 'abcdefgh'.indexOf(x[0]) + 1 + x[1]), false), [F2, pm[2], pm[3]]);
                s = await waitStatus(page, /Move the/, 30000);
                const dt = Date.now() - tPlay;
                ok(/Move the/.test(s) && /prepared while the opponent was thinking/.test(s) && dt < 1800, 'the predicted move was played: the answer is there at once (' + dt + ' ms, the page is read every few hundred ms): ' + JSON.stringify(s.split('\n').slice(0, 3)));
            } else ok(false, 'could not read the predicted move from the status');
            // a blunder
            await page.evaluate(() => setPos('rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', ['57', '55'], false));
            await waitStatus(page, /Move the/, 30000);
            await mark(page);
            await page.evaluate(() => setPos('rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', ['72', '74'], false));
            await waitStatus(page, /Waiting for the opponent/, 30000);
            t0 = Date.now(); badge = null;
            do { ov = await overlayInfo(page, '#board'); if (ov && ov.badges.length && ov.badges[0] !== 'best' && ov.badges[0] !== 'good' && ov.badges[0] !== 'excellent' && ov.badges[0] !== 'book') { badge = ov.badges[0]; break; } await page.waitForTimeout(300); } while (Date.now() - t0 < 40000);
            ok(badge === 'blunder' || badge === 'mistake' || badge === 'miss', '2.g4?? (Qh4 is mate) gets a bad-move icon: ' + badge);
            const iconPos = await page.evaluate(() => { const g = document.querySelector('svg[viewBox="0 0 8 8"] [data-badge]'); if (!g) return null; const r = g.getBoundingClientRect(), b = document.getElementById('board').getBoundingClientRect(); return {inside: r.left >= b.left && r.right <= b.right + 1 && r.top >= b.top - 1 && r.bottom <= b.bottom, col: Math.floor((r.left + r.width / 2 - b.left) / (b.width / 8)), row: Math.floor((r.top + r.height / 2 - b.top) / (b.height / 8))}; });
            ok(iconPos && iconPos.inside && iconPos.col === 6 && iconPos.row === 4, 'the icon sits on the g4 square (beside the piece): ' + JSON.stringify(iconPos));
            await clickBtn(page, 'Move icons');
            await page.waitForTimeout(500);
            ov = await overlayInfo(page, '#board');
            ok(!ov || ov.badges.length === 0, 'Move icons OFF removes the icon');
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();
        }

        if (want('blocker')) {
            for (const [mode, name] of [[1, 'On'], [2, 'Black']]) {
                console.log('Block other squares: ' + name);
                ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
                await preset(page, {block: mode, three: false});
                await page.evaluate(() => {
                    window.__ev = [];
                    const b = document.getElementById('board');
                    for (const t of ['mousedown', 'mouseup', 'click', 'pointerdown', 'pointerup']) document.addEventListener(t, (e) => window.__ev.push({t, x: e.clientX, y: e.clientY}), false);
                });
                await page.evaluate((s0) => window.eval(s0), SCRIPT);
                await page.evaluate((f) => setPos(f, [], false), START);
                s = await waitStatus(page, /Move the/, 60000);
                m = MV.exec(s);
                const from = m[2], to = m[3];
                await page.waitForTimeout(400);
                const blocks = await page.evaluate(() => [...document.querySelectorAll('[data-chh-block]')].map((d) => getComputedStyle(d).backgroundColor));
                ok(blocks.length === 62, name + ': 62 squares are covered, the two box squares are free (' + blocks.length + ')');
                ok(blocks.length && (mode === 2 ? /0\.97/.test(blocks[0]) : /0\.58/.test(blocks[0])), name + ': the cover is ' + (mode === 2 ? 'black' : 'on') + ': ' + blocks[0]);
                const clear = () => page.evaluate(() => { window.__ev.length = 0; });
                const evs = () => page.evaluate(() => window.__ev.slice());
                // a click on a blocked square: the page never hears it
                await clear();
                const blockedSq = from === 'a2' ? 'h7' : 'a2';
                await page.mouse.click(sqXY(blockedSq, false).x, sqXY(blockedSq, false).y);
                ok((await evs()).length === 0, name + ': a click on a blocked square (' + blockedSq + ') does nothing');
                await page.mouse.click(sqXY('d4', false).x, sqXY('d4', false).y);
                ok((await evs()).length === 0 || [from, to].includes('d4'), name + ': a click on the middle of the board does nothing');
                // a click on the box square goes through
                await clear();
                await page.mouse.click(sqXY(from, false).x, sqXY(from, false).y);
                ok((await evs()).filter((e) => e.t === 'click').length === 1, name + ': a click on the box square (' + from + ') reaches the page');
                // pick up on the box square, drop on a blocked square: the page gets the release back at the start square
                await clear();
                await page.mouse.move(sqXY(from, false).x, sqXY(from, false).y);
                await page.mouse.down();
                await page.mouse.move(sqXY(blockedSq, false).x, sqXY(blockedSq, false).y, {steps: 6});
                await page.mouse.up();
                const e2 = await evs();
                const up = e2.filter((e) => e.t === 'mouseup');
                const atFrom = (e) => Math.abs(e.x - sqXY(from, false).x) < 30 && Math.abs(e.y - sqXY(from, false).y) < 30;
                ok(up.length === 1 && atFrom(up[0]), name + ': dropped on a blocked square, the piece goes back to ' + from + ': ' + JSON.stringify(up));
                // drop on the box square: goes through
                await clear();
                await page.mouse.move(sqXY(from, false).x, sqXY(from, false).y);
                await page.mouse.down();
                await page.mouse.move(sqXY(to, false).x, sqXY(to, false).y, {steps: 6});
                await page.mouse.up();
                const up2 = (await evs()).filter((e) => e.t === 'mouseup');
                ok(up2.length === 1 && Math.abs(up2[0].x - sqXY(to, false).x) < 30 && Math.abs(up2[0].y - sqXY(to, false).y) < 30, name + ': dropped on the box square, it goes through');
                // the move is made on the page: the cover goes away
                await page.evaluate(([f, a, b]) => setPos(f, [a, b].map((x) => 'abcdefgh'.indexOf(x[0]) + 1 + x[1]), false), [applySimple(START, from, to), from, to]);
                await page.waitForTimeout(900);
                const left = await page.evaluate(() => document.querySelectorAll('[data-chh-block]').length);
                ok(left === 0, name + ': after the move the board is back to normal (' + left + ' covers left)');
                await clear();
                await page.mouse.click(sqXY(blockedSq, false).x, sqXY(blockedSq, false).y);
                ok((await evs()).length > 0, name + ': and every square can be clicked again');
                ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
                await ctx.close();
            }
            console.log('Block other squares: Black at the bottom, spamming blocked squares, Alt+H');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
            await preset(page, {block: 1, three: false});
            await page.evaluate(() => { window.__ev = []; for (const t of ['mousedown', 'click', 'pointerdown']) document.addEventListener(t, (e) => window.__ev.push({t, x: e.clientX, y: e.clientY}), false); });
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate(() => setPos('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1', ['52', '54'], true));
            s = await waitStatus(page, /Move the/, 60000);
            m = MV.exec(s);
            await page.waitForTimeout(400);
            let n62 = await page.evaluate(() => document.querySelectorAll('[data-chh-block]').length);
            ok(n62 === 62, 'flipped board: 62 squares covered (' + n62 + ')');
            const fromB = m[2], toB = m[3];
            await page.evaluate(() => { window.__ev.length = 0; });
            const bs = fromB === 'a7' ? 'h2' : 'a7';
            await page.mouse.click(sqXY(bs, true).x, sqXY(bs, true).y);
            ok((await page.evaluate(() => window.__ev.length)) === 0, 'flipped: a blocked square does nothing');
            await page.mouse.click(sqXY(toB, true).x, sqXY(toB, true).y);
            ok((await page.evaluate(() => window.__ev.filter((e) => e.t === 'click').length)) === 1, 'flipped: the box square ' + toB + ' reaches the page');
            await page.evaluate(() => { window.__ev.length = 0; });
            for (let k = 0; k < 12; k++) { await page.mouse.click(sqXY(bs, true).x, sqXY(bs, true).y); await page.waitForTimeout(60); }
            await page.waitForTimeout(500);
            n62 = await page.evaluate(() => document.querySelectorAll('[data-chh-block]').length);
            ok(n62 === 62, 'twelve quick taps on a blocked square do NOT free the board (' + n62 + ' covers)');
            ok((await page.evaluate(() => window.__ev.length)) === 0, 'and none of them reached the page');
            // Alt+H
            await page.evaluate((f) => setPos(f, ['52', '54'], true), 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1');
            await page.evaluate(() => setPos('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq d3 0 1', ['42', '44'], true));
            s = await waitStatus(page, /Move the/, 60000);
            await page.waitForTimeout(400);
            await page.keyboard.press('Alt+h');
            await page.waitForTimeout(400);
            n62 = await page.evaluate(() => document.querySelectorAll('[data-chh-block]').length);
            ok(n62 === 0 && !(await rootOf(page).then(async () => page.evaluate(() => { const h = [...document.querySelectorAll('div')].find((d) => d.shadowRoot); return h && h.style.display !== 'none'; }))), 'Alt+H hides the window and the cover');
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();
        }

        if (want('blocktouch')) {
            console.log('Block other squares: a finger carries a piece (touch events on the piece itself)');
            const TOUCH_HTML = CHESSCOM_HTML.replace('</body>', `<script>
window.__log = [];
const board = document.getElementById('board');
const note = (t, e, x, y) => window.__log.push({t, x, y, trusted: e.isTrusted, cls: (e.target.className || '').toString()});
// listeners only on the piece that is touched, like a page that keeps the gesture on its piece (pointer capture does the same for pointer events)
const wire = () => board.querySelectorAll('.piece').forEach((p) => {
  if (p.__w) return; p.__w = 1;
  for (const t of ['touchstart', 'touchmove', 'touchend']) p.addEventListener(t, (e) => { const q = (e.changedTouches && e.changedTouches[0]) || {}; note(t, e, q.clientX, q.clientY); });
  p.addEventListener('pointerdown', (e) => { try { p.setPointerCapture(e.pointerId); } catch (x) {} note('pointerdown', e, e.clientX, e.clientY); });
  for (const t of ['pointermove', 'pointerup', 'pointercancel']) p.addEventListener(t, (e) => note(t, e, e.clientX, e.clientY));
});
const place = () => board.querySelectorAll('.piece').forEach((p) => { const m = /square-(\\d)(\\d)/.exec(p.className); if (!m) return; const fl = board.classList.contains('flipped'); p.style.cssText = 'touch-action:none;position:absolute;width:60px;height:60px;left:' + ((fl ? 8 - +m[1] : +m[1] - 1) * 60) + 'px;top:' + ((fl ? +m[2] - 1 : 8 - +m[2]) * 60) + 'px;'; });
const orig = window.setPos; window.setPos = function () { orig.apply(null, arguments); place(); wire(); };
</script></body>`);
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', TOUCH_HTML, {hasTouch: true}));
            await preset(page, {block: 1, three: false});
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            m = MV.exec(s);
            const from = m[2], to = m[3], blockedSq = from === 'a2' ? 'h7' : 'a2';
            await page.waitForTimeout(500);
            const cdp = await ctx.newCDPSession(page);
            const touch = async (type, sq) => { const p = sqXY(sq, false); await cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x: p.x, y: p.y, id: 1}]}); };
            const covers = () => page.evaluate(() => document.querySelectorAll('[data-chh-block]').length);
            const log = () => page.evaluate(() => window.__log.slice());
            const near = (e, sq) => e && Math.abs(e.x - sqXY(sq, false).x) < 30 && Math.abs(e.y - sqXY(sq, false).y) < 30;
            ok(await covers() === 62, 'touch: 62 squares are covered');
            // a finger on a blocked square: nothing reaches the page, however often
            await page.evaluate(() => { window.__log.length = 0; });
            for (let k = 0; k < 8; k++) { await touch('touchStart', blockedSq); await touch('touchEnd', blockedSq); await page.waitForTimeout(50); }
            ok((await log()).length === 0 && await covers() === 62, 'touch: eight taps on a blocked square reach nothing and do not free the board');
            // pick up on the box square, carry to a blocked square, let go
            await page.evaluate(() => { window.__log.length = 0; });
            await touch('touchStart', from);
            for (let k = 1; k <= 4; k++) {
                const a = sqXY(from, false), b = sqXY(blockedSq, false);
                await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: a.x + (b.x - a.x) * k / 4, y: a.y + (b.y - a.y) * k / 4, id: 1}]});
            }
            await touch('touchEnd', blockedSq);
            await page.waitForTimeout(700);
            const L = await log();
            const ends = L.filter((e) => e.t === 'touchend'), ups = L.filter((e) => e.t === 'pointerup');
            ok(L.some((e) => e.t === 'touchstart' && /piece/.test(e.cls)), 'touch: the piece got the touchstart');
            ok(ends.length === 1 && !ends[0].trusted && near(ends[0], from), 'touch: the piece gets ONE touchend, at the box square ' + from + ' (not at the blocked one): ' + JSON.stringify(ends));
            ok(ups.length >= 1 && ups.every((e) => !e.trusted && near(e, from)), 'touch: the piece gets its pointerup at the box square: ' + JSON.stringify(ups));
            ok(await covers() === 62, 'touch: after a drop on a blocked square the cover is still there');
            // carry the piece for a while and let the page redraw the board under the finger (piece missing, then back): the cover stays
            await touch('touchStart', from);
            await page.evaluate(() => { document.getElementById('board').querySelector('.piece.square-52') && 0; });
            const weird = 'rnbqkbnr/pppppppp/8/8/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1';
            await page.evaluate((f) => setPos(f, [], false), weird);
            await page.waitForTimeout(1500);
            ok(await covers() === 62, 'touch: while the piece is held and the page redraws the board, the cover stays (' + await covers() + ')');
            await page.evaluate((f) => setPos(f, [], false), START);
            // let go on the box square: goes through to the page
            await page.evaluate(() => { window.__log.length = 0; });
            await touch('touchEnd', to);
            await page.waitForTimeout(300);
            ok((await log()).some((e) => e.t === 'touchend' && e.trusted), 'touch: let go on the box square ' + to + ': the real touchend reaches the page');
            await page.evaluate(([f, a, b]) => setPos(f, [a, b].map((x) => 'abcdefgh'.indexOf(x[0]) + 1 + x[1]), false), [applySimple(START, from, to), from, to]);
            await page.waitForTimeout(1200);
            ok(await covers() === 0, 'touch: the move was played: the cover is gone (' + await covers() + ')');
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();
        }

        if (want('analysis')) {
            console.log('three boxes together, instant icons, review settings like chess.com');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
            await preset(page, {reviewTime: 3, reviewVars: 3, three: true});
            await page.evaluate(() => { window.__chessHelperDebug = {}; });
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            let t0 = Date.now();
            do { ov = await overlayInfo(page, '#board'); if (ov && ov.boxes.best && ov.boxes.mid && ov.boxes.worst) break; await page.waitForTimeout(100); } while (Date.now() - t0 < 30000);
            ok(ov && ov.boxes.best && ov.boxes.mid && ov.boxes.worst, 'blue, yellow and red are all there');
            const F1 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1', F2 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2';
            await page.evaluate(([f]) => setPos(f, ['52', '54'], false), [F1]);
            await waitStatus(page, /Waiting for the opponent/, 30000);
            await page.evaluate(([f]) => setPos(f, ['57', '55'], false), [F2]);
            const tPos = Date.now();
            let tAll = null;
            do { ov = await overlayInfo(page, '#board'); if (ov && ov.boxes.best && ov.boxes.mid && ov.boxes.worst) { tAll = Date.now() - tPos; break; } await page.waitForTimeout(50); } while (Date.now() - tPos < 30000);
            ok(tAll !== null && tAll < 2500, 'all three moves are drawn ' + tAll + ' ms after the position appeared');
            ok(ov && ov.pills.length === 3 && ov.pills.every((p2) => /\d/.test(p2.split(':')[1])) && ov.pills.filter((p2) => /acc \d+/.test(p2)).length === 3, 'every box shows its win chance and its accuracy: ' + JSON.stringify(ov && ov.pills));
            ok(/Review engine: Stockfish 19 Lite/.test(await btnText(page, 'Review engine')), 'the review engine button names Stockfish 19 Lite');
            ok(/Review max time: 3 s/.test(await btnText(page, 'Review max time')) && /Review variations: 3/.test(await btnText(page, 'Review variations')), 'max time and variations are there');
            const seen = [];
            for (let k = 0; k < 6; k++) { await clickBtn(page, 'Review max time'); seen.push((await btnText(page, 'Review max time')).split('|')[0]); }
            const seenClean = seen.map((x) => x.replace(' (tap to change)', ''));
            ok(seenClean.join(',') === 'Review max time: 5 s for the whole game,Review max time: 10 s for the whole game,Review max time: 20 s for the whole game,Review max time: 30 s for the whole game,Review max time: Unlimited (deep, no time limit) for the whole game,Review max time: 3 s for the whole game', 'max time cycles 3, 5, 10, 20, 30 s, Unlimited: ' + seenClean.join(','));
            for (let k = 0; k < 5; k++) await clickBtn(page, 'Review variations');
            ok(/Review variations: 3/.test(await btnText(page, 'Review variations')), 'variations cycle 1..5 and back');
            await clickBtn(page, 'Review variations'); await clickBtn(page, 'Review variations');
            ok(/Review variations: 5/.test(await btnText(page, 'Review variations')), 'variations can be set to 5');
            await clickBtn(page, 'Review engine');
            ok(/Review engine: Stockfish 19 \(full\)/.test(await btnText(page, 'Review engine')), 'review engine cycles to the full build');
            await clickBtn(page, 'Review engine');
            ok(/Review engine: Engine off/.test(await btnText(page, 'Review engine')), 'review engine cycles to OFF');
            await clickBtn(page, 'Review engine');
            ok(/Review engine: Stockfish 19 Lite/.test(await btnText(page, 'Review engine')), 'review engine cycles back to Lite');
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();

            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
            await preset(page, {reviewTime: 3});
            await page.evaluate(() => { window.__chessHelperDebug = {}; });
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            await page.evaluate(([f]) => setPos(f, ['62', '63'], false), ['rnbqkbnr/pppppppp/8/8/8/5P2/PPPPP1PP/RNBQKBNR b KQkq - 0 1']);
            const tMove = Date.now();
            let badgeAt = null, kind = null;
            do { kind = await page.evaluate(() => { const g = document.querySelector('svg[viewBox="0 0 8 8"] [data-badge]'); return g ? g.getAttribute('data-badge') : null; }); if (kind) { badgeAt = Date.now() - tMove; break; } await page.waitForTimeout(50); } while (Date.now() - tMove < 10000);
            ok(kind && ['brilliant', 'great', 'tricky', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'].includes(kind), '1.f3 gets an icon beside the piece: ' + kind + ' (' + badgeAt + ' ms)');
            ok(badgeAt !== null && badgeAt < 1500, 'the icon arrives quickly (' + badgeAt + ' ms)');
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();
        }

        if (want('review')) {
            console.log('Game Review card: summary, accuracy, classes, better move, close/reopen');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
            await preset(page, {three: false, reviewTime: 3, reviewVars: 2, reviewEngine: 'lite'});
            await page.evaluate(() => { window.__chessHelperDebug = {}; });
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            await waitStatus(page, /Move the/, 60000);
            ok(/Game Review/.test(await btnText(page, 'Game Review')), 'there is a Game Review button');
            await clickBtn(page, 'Game Review');
            s = await waitStatus(page, /play at least two moves first/, 10000);
            ok(/play at least two moves first/.test(s), 'with no moves played it says so: ' + JSON.stringify(s.split('\n')[0]));
            const seq = [['rnbqkbnr/pppppppp/8/8/8/5P2/PPPPP1PP/RNBQKBNR b KQkq - 0 1', ['62', '63']], ['rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', ['57', '55']],
                ['rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', ['72', '74']]];
            const waitMoves = async (n) => {
                const t1 = Date.now();
                while (Date.now() - t1 < 40000) {
                    const k = await page.evaluate(() => { const st = window.__chessHelperDebug && window.__chessHelperDebug.state; return st && st.game ? st.game.moves.length : -1; });
                    if (k >= n) return k;
                    await page.waitForTimeout(200);
                }
                return -1;
            };
            for (let q = 0; q < seq.length; q++) {
                await page.evaluate(([f2, l]) => setPos(f2, l, false), seq[q]);
                ok((await waitMoves(q + 1)) === q + 1, 'the helper has recorded move ' + (q + 1) + ' of the game');
            }
            await waitStatus(page, /Move the|Waiting for the opponent/, 40000);
            const cardText = () => page.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; const c = r.querySelector('.rev'); return c ? c.innerText : null; });
            const cardHas = (sel) => page.evaluate((q) => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; return r.querySelectorAll(q).length; }, sel);
            await clickBtn(page, 'Game Review');
            let txt = null, t0 = Date.now();
            do { txt = await cardText(); if (txt && /Brilliant/.test(txt)) break; await page.waitForTimeout(500); } while (Date.now() - t0 < 90000);
            ok(txt && /Game review/.test(txt) && /White/.test(txt) && /Black/.test(txt), 'the Game review card is there after ' + (Date.now() - t0) + ' ms: ' + JSON.stringify(txt && txt.replace(/\s+/g, ' ').slice(0, 120)));
            for (const lab of ['Brilliant', 'Great', 'Tricky', 'Best', 'Excellent', 'Good', 'Book', 'Inaccuracy', 'Mistake', 'Miss', 'Blunder']) ok(txt && txt.indexOf(lab) >= 0, 'the table has the row ' + lab);
            ok((await cardHas('.rev .acc .box')) === 2, 'two accuracy boxes (White, Black)');
            ok((await cardHas('.rev .graph')) === 1, 'the eval graph is drawn');
            ok((await cardHas('.rev .ply')) >= 1, 'a move caption is shown');
            const dump = await page.evaluate(() => { const st = window.__chessHelperDebug && window.__chessHelperDebug.state; return st && st.review ? st.review.plies.map((p) => [p.n, p.move, p.cls, +p.loss.toFixed(1)]) : null; });
            ok(dump && dump.some((p) => p[1] === 'g2g4' && p[2] === 'blunder'), '2.g4?? is rated Blunder: ' + JSON.stringify(dump));
            const stats = await page.evaluate(() => { const st = window.__chessHelperDebug && window.__chessHelperDebug.state; const r = st && st.review; return r ? {w: r.accuracy.w, b: r.accuracy.b, bl: r.counts.w.blunder} : null; });
            ok(stats && stats.bl >= 1 && stats.w < stats.b, 'accuracy and counts are computed: ' + JSON.stringify(stats));
            ok(await cardHas('.rev button') >= 4, 'the card has control buttons');
            await page.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; const b = [...r.querySelectorAll('.rev button')].find((x) => x.textContent.indexOf('Next mistake') >= 0); if (b) b.click(); });
            await page.waitForTimeout(300);
            txt = await cardText();
            ok(/Blunder/.test(txt) && /Best move: /.test(txt) && /Played move: /.test(txt), 'Next mistake shows the blunder, the played move and the best move: ' + JSON.stringify((txt || '').replace(/\s+/g, ' ').slice(0, 220)));
            ok((await cardHas('.rev svg polygon[fill="#81b64c"]')) >= 1, 'the better move is drawn as a green arrow');
            const coachTxt = await page.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; const c = r.querySelector('.rev .coach'); return c ? c.innerText : ''; });
            ok((await cardHas('.rev .coach')) === 1 && /^(This sharply worsens your position\. Try |This allows your opponent to force mate in )/.test(coachTxt), 'our own coach note explains the blunder: ' + JSON.stringify(coachTxt));
            ok(/Estimated rating: White /.test(txt) && /Move breakdown/.test(txt) && /Accuracy/.test(txt) && /Evaluation/.test(txt) && /Eval graph/.test(txt) && /Coach note/.test(txt), 'the review card has the labels: Accuracy, Estimated rating, Move breakdown, Evaluation, Eval graph, Coach note');
            ok(/Opening: /.test(txt) && (/ECO [A-E]\d\d/.test(txt) || /Opening not recognized/.test(txt)), 'the Opening field has a name + ECO (or says not recognized): ' + JSON.stringify((txt.match(/Opening: [^\n]*/) || [''])[0]));
            ok((await cardHas('.rev button')) >= 7, 'the card has the review controls');
            await clickBtn(page, 'Retry move');
            await page.waitForTimeout(300);
            const retryTxt = await cardText();
            ok(/Try another move/.test(retryTxt) && /Back to review/.test(retryTxt), 'Retry move shows the position to try another move: ' + JSON.stringify((retryTxt || '').match(/Try another move[^\n]*/)));
            await clickBtn(page, 'Back to review');
            await page.waitForTimeout(300);
            ok(/Blunder/.test(await cardText()), 'Back to review returns to the move');
            await clickBtn(page, 'Hide best move');
            await page.waitForTimeout(300);
            ok((await cardHas('.rev svg polygon[fill="#81b64c"]')) === 0, 'Hide best move hides the best-move arrow');
            await clickBtn(page, 'Show best move');
            await page.waitForTimeout(300);
            ok((await cardHas('.rev svg polygon[fill="#81b64c"]')) >= 1, 'Show best move shows it again');
            const engLines = await page.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; const c = r.querySelector('.rev .lines'); return c ? c.innerText : ''; });
            ok(/Engine lines /.test(engLines) && /1\) /.test(engLines), 'engine lines from the open-source Stockfish are shown: ' + JSON.stringify(engLines.slice(0, 160)));
            const revTxt2 = await cardText();
            ok(/acc \d+%/.test(revTxt2), 'per-move accuracy is shown: ' + JSON.stringify((revTxt2.match(/acc \d+%/) || [''])[0]));
            ok(/Opening: /.test(revTxt2), 'opening name is shown in the review: ' + JSON.stringify((revTxt2.match(/Opening: [^\n]*/) || [''])[0]));
            const revBar = await page.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; const b = r.querySelector('.rev .ebar'); return b ? {w: b.querySelector('i').style.width, label: b.innerText} : null; });
            ok(revBar && /%$/.test(revBar.w) && parseInt(revBar.w, 10) >= 0, 'the review eval bar is shown: ' + JSON.stringify(revBar));
            await clickBtn(page, 'Coach notes + engine lines');
            await page.waitForTimeout(300);
            ok((await cardHas('.rev .coach')) === 0 && (await cardHas('.rev .lines')) === 0, 'Coach notes + engine lines OFF hides them');
            await clickBtn(page, 'Coach notes + engine lines');
            await page.waitForTimeout(300);
            await clickBtn(page, 'Review again');
            const tAgain = Date.now();
            let txtAgain = '';
            do { txtAgain = await cardText(); if (txtAgain && /Brilliant/.test(txtAgain)) break; await page.waitForTimeout(300); } while (Date.now() - tAgain < 30000);
            ok(/Brilliant/.test(txtAgain), 'Review again runs the review a second time');
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await page.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; const b = r.querySelector('.rev h3 button'); if (b) b.click(); });
            await page.waitForTimeout(300);
            ok((await cardText()) === null, 'close removes the card');
            await clickBtn(page, 'Game Review');
            t0 = Date.now();
            do { txt = await cardText(); if (txt && /Brilliant/.test(txt)) break; await page.waitForTimeout(500); } while (Date.now() - t0 < 90000);
            ok(txt && /Game review/.test(txt) && /Brilliant/.test(txt), 'the review can be run again');
            await mark(page);
            await page.evaluate((f) => setPos(f, [], false), START);
            await waitStatus(page, /Move the/, 60000);
            ok((await cardText()) === null, 'a new game closes the review');
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();
        }
        if (want('anoff')) {
            console.log('Review engine OFF (stored setting)');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
            await preset(page, {reviewEngine: 'off', three: true});
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            await page.waitForTimeout(1500);
            ov = await overlayInfo(page, '#board');
            ok(ov && ov.boxes.best && ov.boxes.mid && ov.boxes.worst, 'the live boxes still work with the review engine OFF');
            ok(/Engine off/.test(await btnText(page, 'Review engine')), 'the button says Review engine: Engine off');
            await clickBtn(page, 'Hide debug');
            await page.waitForTimeout(400);
            const dbgOff = await debugText(page);
            ok(/Game Review: Engine off/.test(dbgOff), 'the debug says the review engine is OFF: ' + JSON.stringify((dbgOff.match(/Game Review:[^\n]*/) || [''])[0]));
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();
        }

        if (want('rule')) {
            console.log('Human-Like plays 50 below a stronger opponent');
            const ratingsHtml = (me, opp) => CHESSCOM_HTML.replace('</body>', `<div style="position:absolute;left:60px;top:8px;font:14px sans-serif;color:#fff"><span class="user-tagline-username">Opponent</span> <span class="user-tagline-rating">(${opp})</span> <span class="clock-component clock-top">4:10</span></div>
<div style="position:absolute;left:60px;top:530px;font:14px sans-serif;color:#fff"><span class="user-tagline-username">Me</span> <span class="user-tagline-rating">(${me})</span> <span class="clock-component clock-bottom">5:00</span></div></body>`);
            for (const [me, opp, want2] of [[2000, 2500, 2450], [2000, 2040, 2000], [1500, 1200, 1500], [1000, 1800, 1750]]) {
                ({ctx, page, errors} = await newPage(browser, 'www.chess.com', ratingsHtml(me, opp)));
                await preset(page, {human: true});
                await page.evaluate((s0) => window.eval(s0), SCRIPT);
                await page.evaluate((f) => setPos(f, [], false), START);
                s = await waitStatus(page, new RegExp('rating ' + want2), 60000);
                ok(new RegExp('Human-Like \\(rating ' + want2 + '\\)').test(s), 'me ' + me + ' against ' + opp + ': Human-Like plays like ' + want2 + ': ' + JSON.stringify(s.split('\n').slice(0, 2)));
                await clickBtn(page, 'Hide debug');
                await page.waitForTimeout(400);
                const rate = await page.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot.getElementById('rate'); return r ? r.innerText : null; });
                ok(rate && new RegExp('plays like: ' + want2).test(rate) && (want2 > me ? /just below the higher-rated opponent/.test(rate) : !/just below the higher-rated opponent/.test(rate)), 'the window says so: ' + JSON.stringify(rate));
                await ctx.close();
            }
        }

        if (want('troll')) {
            console.log('the troll box (T:number 1-10000)');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            await waitStatus(page, /Move the/, 60000);
            const box = await page.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; const i = r.querySelector('input'); return i ? {ph: i.placeholder, v: i.value} : null; });
            ok(box && /T:number 1\u201310000/.test(box.ph) && box.v === '', 'there is a T:number box: ' + JSON.stringify(box));
            await page.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; const i = r.querySelector('input'); i.value = 'T:42'; i.dispatchEvent(new Event('change')); });
            await page.waitForTimeout(400);
            const st = await page.evaluate(() => ({pick: localStorage.getItem('gm_trollPick'), on: localStorage.getItem('gm_trollOn')}));
            ok(st.pick === '42', 'typing T:42 stores the custom move 42: ' + JSON.stringify(st));
            await clickBtn(page, 'Troll Gambit');
            await page.waitForTimeout(300);
            const onSt = await page.evaluate(() => localStorage.getItem('gm_trollOn'));
            const dbgT = await page.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; return r.getElementById('feat').innerText; });
            ok(onSt === 'true' && /T:42/.test(dbgT), 'Troll Gambit ON shows T:42: ' + JSON.stringify(dbgT.slice(0, 120)));
            await page.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; const i = r.querySelector('input'); i.value = 'abc99999'; i.dispatchEvent(new Event('change')); });
            await page.waitForTimeout(300);
            ok((await page.evaluate(() => localStorage.getItem('gm_trollPick'))) === '0', 'bad input clears the pick to 0');
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();
        }

        if (want('sources')) {
            console.log('Stockfish files: jsDelivr refuses, unpkg or the repository answers');
            for (const [from, label] of [['unpkg', 'unpkg'], ['raw', "the project's repository"]]) {
                ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML, {sfFrom: from}));
                await preset(page, {anEngine: 'lite'});
                await page.evaluate((s0) => window.eval(s0), SCRIPT);
                await page.evaluate((f) => setPos(f, [], false), START);
                s = await waitStatus(page, /Move the/, 60000);
                ok(/Engine: Stockfish 19/.test(s), 'jsDelivr refuses, ' + label + ' answers: Stockfish 19 runs: ' + JSON.stringify(s.split('\n').slice(-1)));
                await ctx.close();
            }
        }

        if (want('blockthree')) {
            console.log('Block other squares together with the three boxes');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
            await preset(page, {block: 2, three: true});
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            let t0 = Date.now(), info = null;
            do {
                info = await page.evaluate(() => {
                    const o = {}; for (const k of ['best', 'mid', 'worst']) o[k] = [...document.querySelectorAll('svg[viewBox="0 0 8 8"] rect[data-box="' + k + '"]')].length;
                    return {boxes: o, covers: document.querySelectorAll('[data-chh-block]').length};
                });
                if (info.boxes.best && info.boxes.mid && info.boxes.worst) break;
                await page.waitForTimeout(100);
            } while (Date.now() - t0 < 30000);
            await page.waitForTimeout(300);
            info.covers = await page.evaluate(() => document.querySelectorAll('[data-chh-block]').length);
            // best, mid and worst each have two squares; squares that two moves share are free once
            const squares = await page.evaluate(() => { const set = new Set(); for (const k of ['best', 'mid', 'worst']) for (const r of document.querySelectorAll('svg[viewBox="0 0 8 8"] rect[data-box="' + k + '"]')) set.add(r.getAttribute('x') + ',' + r.getAttribute('y')); return set.size; });
            ok(info.boxes.best && info.boxes.mid && info.boxes.worst, 'the three boxes are shown with the blocker on');
            ok(info.covers === 64 - squares && squares >= 4, 'every square of the three moves is free, all others are covered: ' + squares + ' free squares, ' + info.covers + ' covers');
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();
        }

        if (want('full')) {
            console.log('the 95 MB Stockfish 19 as the analysis engine');
            if (!fs.existsSync(SFDIR + 'stockfish-19-single.js') || !fs.existsSync(SFDIR + 'stockfish-19-single.wasm')) { console.log('  (the full build is not in ' + SFDIR + ': skipped)'); }
            else {
                ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
                await preset(page, {anEngine: 'full', anTime: 3});
                await page.evaluate((s0) => window.eval(s0), SCRIPT);
                await page.evaluate((f) => setPos(f, [], false), START);
                s = await waitStatus(page, /Move the/, 60000);
                await clickBtn(page, 'Hide debug');
                let t0 = Date.now(), d = '';
                do { d = await debugText(page); if (/Analysis engine \(Stockfish 19 \(95 MB\)\): ready/.test(d)) break; await page.waitForTimeout(1000); } while (Date.now() - t0 < 240000);
                ok(/Analysis engine \(Stockfish 19 \(95 MB\)\): ready/.test(d), 'the 95 MB engine starts (' + ((Date.now() - t0) / 1000).toFixed(0) + ' s): ' + JSON.stringify((d.match(/Analysis engine[^\n]*/) || [''])[0]));
                s = await waitStatus(page, /Stockfish 19 \(95 MB\) · depth \d+/, 60000);
                ok(/Stockfish 19 \(95 MB\) · depth \d+/.test(s) && /1\) [+\-M]/.test(s), 'the variations come from the 95 MB engine: ' + JSON.stringify(s.split('\n').slice(-4)));
                ov = await overlayInfo(page, '#board');
                ok(ov && ov.boxes.best && ov.boxes.mid && ov.boxes.worst, 'the three boxes work with the 95 MB engine');
                ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
                await ctx.close();
            }
        }

        if (want('readers')) {
            console.log('ratings, clocks and the result box of the page');
            const HTML = CHESSCOM_HTML.replace('</body>', `<div style="position:absolute;left:60px;top:8px;font:14px sans-serif;color:#fff"><span class="user-tagline-username">Opponent</span> <span class="user-tagline-rating">(1250)</span> <span id="ctop" class="clock-component clock-top">4:10</span></div>
<div style="position:absolute;left:60px;top:530px;font:14px sans-serif;color:#fff"><span class="user-tagline-username">Me</span> <span class="user-tagline-rating">(1319)</span> <span id="cbot" class="clock-component clock-bottom">5:00</span></div>
<div id="res" role="dialog" class="game-over-modal" style="display:none;position:absolute;left:600px;top:100px;width:300px;height:120px;background:#222;color:#fff;font:18px sans-serif"></div>
<script>window.showResult = (t) => { const r = document.getElementById('res'); r.textContent = t; r.style.display = 'block'; }; window.hideResult = () => { document.getElementById('res').style.display = 'none'; };</script></body>`);
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', HTML));
            await page.evaluate(() => { window.__chessHelperDebug = {}; });
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            await clickBtn(page, 'Hide debug');
            await page.waitForTimeout(3500);
            let dbg = await debugText(page);
            ok(/Rating read from the page: me 1319, opponent 1250 .* plays like 1319/.test(dbg), 'ratings are read from the page: ' + JSON.stringify((dbg.match(/Rating read[^\n]*/) || [''])[0]));
            ok(/Clock: me 300 s, opponent 250 s/.test(dbg), 'clocks are read: ' + JSON.stringify((dbg.match(/Clock:[^\n]*/) || [''])[0]));
            const rate = await page.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot.getElementById('rate'); return r ? r.innerText : null; });
            ok(rate && /you 1319/.test(rate) && /opponent 1250/.test(rate), 'the window shows both ratings: ' + JSON.stringify(rate));
            await mark(page);
            await clickBtn(page, 'Human-Like');
            s = await waitStatus(page, /rating 1319/, 60000);
            ok(/rating 1319/.test(s), 'Human-Like plays like the rating of the page (1319): ' + JSON.stringify(s.split('\n').slice(0, 2)));
            await clickBtn(page, 'Human-Like');
            // thinking time: a normal clock and a low clock (prediction OFF, so that no answer is ready in advance)
            await clickBtn(page, 'Predict opponent');
            ok(/OFF/.test(await btnText(page, 'Predict opponent')), 'prediction is OFF for the timing test');
            const F_e4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1', F_e5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2',
                F_nf3 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', F_nc6 = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
            const play = async (fen, last, re) => { await mark(page); await page.evaluate(([f, l]) => setPos(f, l, false), [fen, last]); return waitStatus(page, re, 60000); };
            await play(F_e4, ['52', '54'], /Waiting for the opponent/);                      // I play 1.e4
            let tA = Date.now();
            s = await play(F_e5, ['57', '55'], /Move the/);                                  // the opponent plays 1...e5, my clock is full
            const tNormal = (Date.now() - tA) / 1000;
            await play(F_nf3, ['71', '63'], /Waiting for the opponent/);                     // I play 2.Nf3
            await page.evaluate(() => { document.getElementById('cbot').textContent = '0:11'; });
            await page.waitForTimeout(2500);
            dbg = await debugText(page);
            ok(/Clock: me 11 s/.test(dbg) && /low: faster thinking/.test(dbg), 'a low clock is noticed: ' + JSON.stringify((dbg.match(/Clock:[^\n]*/) || [''])[0]));
            tA = Date.now();
            s = await play(F_nc6, ['28', '36'], /Move the/);                                 // the opponent plays 2...Nc6, I have 11 s
            const tLow = (Date.now() - tA) / 1000;
            ok(tLow < tNormal * 0.7 && tLow < 1.8, 'with a low clock it answers faster: ' + tNormal.toFixed(1) + ' s with a full clock, ' + tLow.toFixed(1) + ' s with 11 s left');
            // the result box
            for (const [text, re, label] of [['You Won! by checkmate', /GAME OVER: You won · checkmate/, 'checkmate: I won'], ['Your opponent has resigned', /GAME OVER: You won · the opponent gave up/, 'the opponent gave up'], ['Game drawn by repetition', /GAME OVER: Draw/, 'a draw'], ['You lost on time', /GAME OVER: You lost/, 'I lost on time']]) {
                await page.evaluate((t) => showResult(t), text);
                s = await waitStatus(page, re, 15000);
                ok(re.test(s), 'the result box "' + text + '" is read: ' + label);
                await page.evaluate(() => hideResult());
                await page.evaluate(() => setPos('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1', ['52', '54'], false));
                await page.waitForTimeout(700);
                await page.evaluate((f) => setPos(f, [], false), START);                      // a new game
                await waitStatus(page, /Move the/, 60000);
            }
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();
        }

        if (want('variant')) {
            console.log('a chess variant page');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML.replace('<body', '<head><title>Crazyhouse \u2022 5+3 \u2022 Anon vs Anon</title></head><body')));
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /looks like Crazyhouse/, 30000);
            ok(/looks like Crazyhouse/.test(s) && !MV.test(s), 'the helper says it is Crazyhouse and suggests no move: ' + JSON.stringify(s.split('\n')[0]));
            const q = await page.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; const a = r.getElementById('ask'); return a ? a.innerText : ''; });
            ok(/Crazyhouse/.test(q) && /work anyway/.test(q), 'the window asks if it is really normal chess: ' + JSON.stringify(q.slice(0, 60)));
            ov = await overlayInfo(page, '#board');
            ok(!ov || ov.rects.length === 0, 'no boxes on a variant board');
            await page.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; [...r.querySelectorAll('button')].find((b) => b.textContent.indexOf('work anyway') >= 0).click(); });
            s = await waitStatus(page, /Move the/, 60000);
            ok(MV.test(s), 'after "work anyway" it plays as normal chess: ' + JSON.stringify(s.split('\n')[0]));
            await ctx.close();
            console.log('a Chess960 start position');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate(() => setPos('bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w KQkq - 0 1', [], false));
            s = await waitStatus(page, /looks like Chess960/, 30000);
            ok(/looks like Chess960/.test(s) && !MV.test(s), 'a Chess960 start is recognised from the board: ' + JSON.stringify(s.split('\n')[0]));
            await ctx.close();
        }

        // =============== Auto move
        if (want('automove')) {
            const fenOf = (pg) => pg.evaluate(() => window.cur.fen);
            const movesOf = (pg) => pg.evaluate(() => window.__moves || 0);
            const clickExact = (pg, label) => pg.evaluate((l) => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; const b = [...r.querySelectorAll('button')].find((x) => x.textContent.trim() === l || x.textContent.trim().indexOf(l) === 0 && l.length > 3); if (!b) return false; b.click(); return true; }, label);
            const askText = (pg) => pg.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; const a = r.getElementById('ask'); return a ? a.innerText : ''; });
            const turnOnAuto = async (pg) => { await clickBtn(pg, 'Auto move'); if (!(await clickExact(pg, 'Turn Auto move ON')) && !(await clickExact(pg, 'Yes, it is the computer'))) throw new Error('no yes button in the window'); };

            console.log('Auto move: only against the computer, offline, in puzzles and on analysis boards');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', playableHtml('click'), {path: '/game/live/123456'}));
            const dl = [];
            page.on('dialog', async (d) => { dl.push(d.message()); await d.dismiss(); });
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            await clickBtn(page, 'Auto move');
            s = await status(page);
            ok(dl.length === 0 && /Auto move stays OFF/.test(s) && /OFF/.test(await btnText(page, 'Auto move:')), 'a live game on chess.com: Auto move refuses to turn on and asks nothing: ' + JSON.stringify(s.split('\n').slice(0, 2)));
            await page.waitForTimeout(1500);
            ok((await movesOf(page)) === 0, 'and plays nothing');
            await ctx.close();

            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', playableHtml('click'), {path: '/play/computer'}));
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            await turnOnAuto(page);
            ok(/ON/.test(await btnText(page, 'Auto move:')), 'on the computer page it turns on');
            await page.waitForTimeout(100);
            await page.evaluate(() => history.pushState(null, '', '/game/live/777'));                 // the site moves to a live game without reloading the page
            s = await waitStatus(page, /turned itself OFF/, 15000);
            ok(/turned itself OFF/.test(s) && /OFF/.test(await btnText(page, 'Auto move:')), 'the page turned into a live game: Auto move turns itself OFF: ' + JSON.stringify(s.split('\n').slice(0, 2)));
            const mv0 = await movesOf(page);
            await page.waitForTimeout(2500);
            ok((await movesOf(page)) === mv0, 'and plays nothing more');
            await ctx.close();

            console.log('Auto move: a chess.com page that is not a known computer address (the bot game of the user)');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', playableHtml('click'), {path: '/game/xyz/99'}));
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            await clickBtn(page, 'Auto move');
            const q2 = await askText(page);
            ok(/Is your opponent on this page the computer/.test(q2) && /OFF/.test(await btnText(page, 'Auto move:')), 'an unknown chess.com page does not reject: it asks "is the opponent the computer?" inside the window');
            await clickExact(page, 'Yes, it is the computer');
            ok(/ON/.test(await btnText(page, 'Auto move:')), 'with a yes, Auto move turns ON');
            s = await waitStatus(page, /Auto move: played/, 60000);
            ok((await movesOf(page)) === 1 && /Auto move: played/.test(s), 'and it plays the move: ' + JSON.stringify(s.split('\n').slice(-1)));
            await page.evaluate(() => history.pushState(null, '', '/game/xyz/100'));                       // another page address: the yes was for the old page only
            s = await waitStatus(page, /turned itself OFF/, 15000);
            ok(/OFF/.test(await btnText(page, 'Auto move:')), 'a new page address ends the yes: Auto move turns itself OFF');
            await ctx.close();

            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', playableHtml('click'), {path: '/game/xyz/99'}));
            await page.evaluate(() => { const d = document.createElement('div'); d.className = 'player-component player-top'; d.style.cssText = 'position:absolute;left:620px;top:10px'; d.textContent = 'Engine level 8 (1250)'; document.body.appendChild(d); });
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            await clickBtn(page, 'Auto move');
            const q3 = await askText(page);
            ok(/Auto move plays the suggested move/.test(q3) && !/Is your opponent/.test(q3), 'the opponent area says "Engine level 8": no question about the opponent, only the normal notice');
            await clickExact(page, 'Turn Auto move ON');
            s = await waitStatus(page, /Auto move: played/, 60000);
            ok((await movesOf(page)) === 1, 'a bot is recognised from the page text and Auto move plays: ' + JSON.stringify(s.split('\n').slice(-1)));
            await ctx.close();

            console.log('Auto move: it is OFF at the start and asks first');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', playableHtml('click'), {path: '/play/computer'}));
            const dialogs = [];
            page.on('dialog', async (d) => { dialogs.push(d.message()); await d.dismiss(); });
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            ok(/OFF/.test(await btnText(page, 'Auto move:')), 'Auto move button says OFF at the start');
            await page.waitForTimeout(2500);
            ok((await movesOf(page)) === 0, 'nothing is played while Auto move is OFF');
            await clickBtn(page, 'Auto move');
            const q1 = await askText(page);
            ok(dialogs.length === 0 && /against the computer/.test(q1) && /OFF/.test(await btnText(page, 'Auto move:')), 'turning it on asks first (inside the window, no page dialog): ' + JSON.stringify(q1.slice(0, 60)));
            await clickExact(page, 'No');
            ok((await askText(page)) === '' && /OFF/.test(await btnText(page, 'Auto move:')), 'saying no keeps it OFF and closes the question');
            page.removeAllListeners('dialog');
            await clickBtn(page, 'Hide debug');
            await turnOnAuto(page);
            ok(/ON/.test(await btnText(page, 'Auto move:')), 'Auto move is ON after yes');
            s = await waitStatus(page, /Auto move: played/, 60000);
            ok(/Auto move: played \(click\)/.test(s), 'click-click plays it: ' + JSON.stringify(s.split('\n').slice(-1)));
            const after = await fenOf(page), lastMv = await page.evaluate(() => window.__last);
            ok((await movesOf(page)) === 1 && lastMv && pieceAt(after, lastMv[1]) !== '.' && pieceAt(after, lastMv[0]) === '.', 'the board really has the move ' + (lastMv && lastMv.join('')) + ' (' + after.split(' ')[0] + ')');
            await page.waitForTimeout(3000);
            s = await status(page);
            ok((await movesOf(page)) === 1 && /Waiting for the opponent/.test(s), 'it waits for the opponent and plays nothing on the opponent\'s turn');
            // the opponent answers, it is my turn again and the next move is played too
            await page.evaluate(() => setPos('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2', ['57', '55'], false));
            for (let i = 0; i < 240 && (await movesOf(page)) < 2; i++) await page.waitForTimeout(250);
            ok((await movesOf(page)) === 2, 'my next turn: played again');
            const dbgA = await debugText(page);
            ok(/Auto move: ON · this page: allowed \(a game against the computer\)/.test(dbgA) && /auto: .*plan: [a-h][1-8][a-h][1-8] on a chess\.com board, White at the bottom/.test(dbgA) && /auto: .*click: sent/.test(dbgA), 'the debug lines show the page check and the log: ' + JSON.stringify(dbgA.split('\n').filter((l) => /auto/i.test(l)).slice(0, 3)).slice(0, 200));
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'Auto move: no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();

            console.log('Auto move: Black at the bottom (a flipped board)');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', playableHtml('click'), {path: '/play/computer'}));
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate(() => setPos('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1', ['52', '54'], true));
            s = await waitStatus(page, /Move the/, 60000);
            await turnOnAuto(page);
            s = await waitStatus(page, /Auto move: (played|The page)/, 60000);
            const fl = await page.evaluate(() => ({last: window.__last, moves: window.__moves, fen: window.cur.fen}));
            ok(/Auto move: played \(click\)/.test(s) && fl.moves === 1 && fl.last && /^[a-h][78]$/.test(fl.last[0]) && /^[a-h][3-6]$/.test(fl.last[1]) && fl.fen.split(' ')[1] === 'w', 'Black at the bottom: a Black move ' + (fl.last && fl.last.join('')) + ' was played, the board shows it: ' + fl.fen.split(' ')[0]);
            await ctx.close();

            console.log('Auto move: a page that only understands dragging');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', playableHtml('drag'), {path: '/play/computer'}));
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            await turnOnAuto(page);
            s = await waitStatus(page, /Auto move: (played|The page)/, 60000);
            ok(/Auto move: played \(drag\)/.test(s) && (await movesOf(page)) === 1, 'drag is used when clicking does nothing: ' + JSON.stringify(s.split('\n').slice(-1)));
            await ctx.close();

            console.log('Auto move: a phone page that only understands touch');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', playableHtml('touch'), {hasTouch: true, path: '/play/computer'}));
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            await turnOnAuto(page);
            s = await waitStatus(page, /Auto move: (played|The page)/, 60000);
            ok(/Auto move: played \(tap\)/.test(s) && (await movesOf(page)) === 1, 'a touch tap is used last: ' + JSON.stringify(s.split('\n').slice(-1)));
            await ctx.close();

            console.log('Auto move: a page that ignores everything');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', playableHtml('deaf'), {path: '/play/computer'}));
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            await turnOnAuto(page);
            s = await waitStatus(page, /Auto move: (played|The page)/, 60000);
            ok(/Auto move: The page did not accept the clicks/.test(s) && (await movesOf(page)) === 0, 'it says so and does not loop: ' + JSON.stringify(s.split('\n').slice(-1)));
            await page.waitForTimeout(3000);
            ok(/did not accept/.test(await status(page)), 'one try for each position');
            await ctx.close();

            console.log('Auto move: Human-Like uses the exact chosen delay; the helper window must not cover the board');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', playableHtml('click'), {path: '/play/computer'}));
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            await clickBtn(page, 'Human-Like');
            s = await waitStatus(page, /Human-Like/, 60000);
            await mark(page);
            await turnOnAuto(page);
            s = await waitStatus(page, /Auto move: (playing in|playing now)/, 60000);
            const sec = /playing in ([0-9.]+) s/.exec(s);
            ok(/Auto move: playing (now|in [0-9.]+ s)/.test(s) && (!sec || +sec[1] <= 0.4), 'Human-Like uses the exact short delay (<= 0.4 s), not a random human wait: ' + JSON.stringify(s.split('\n').slice(-1)));
            s = await waitStatus(page, /Auto move: played/, 60000);
            ok((await movesOf(page)) === 1, 'and then plays');
            await ctx.close();

            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', playableHtml('click'), {path: '/play/computer'}));
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            await page.evaluate(() => { const h = [...document.querySelectorAll('div')].find((d) => d.shadowRoot); h.style.left = '70px'; h.style.top = '30px'; });
            await turnOnAuto(page);
            s = await waitStatus(page, /Auto move: (played|The helper window)/, 60000);
            ok(/covers the board/.test(s) && (await movesOf(page)) === 0, 'a window on top of the board: nothing is clicked, and it says why: ' + JSON.stringify(s.split('\n').slice(-1)));
            await ctx.close();

            console.log('Auto move: promotion');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', playableHtml('click', true), {path: '/play/computer'}));
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate(() => setPos('8/4P1k1/8/8/8/8/8/4K3 w - - 0 1', ['88', '77'], false));
            s = await waitStatus(page, /Move the/, 60000);
            await turnOnAuto(page);
            s = await waitStatus(page, /Auto move: (played|The promotion|The page)/, 60000);
            const promoLetter = await page.evaluate(() => window.__promo || null);
            ok(/Auto move: played/.test(s) && promoLetter, 'the promotion piece is chosen in the chooser (' + promoLetter + '): ' + JSON.stringify(s.split('\n').slice(0, 2)));
            ok(/[QRBN]/.test((await fenOf(page)).split(' ')[0].split('/')[0]), 'the new piece is on the board: ' + (await fenOf(page)).split(' ')[0]);
            await ctx.close();
        }

        // =============== the 2.7 features on mock pages
        if (want('newfeatures')) {
            const infoText = (pg) => pg.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; const i = r.getElementById('info'); return i && i.style.display !== 'none' ? i.innerText : ''; });
            const waitInfo = async (pg, re, ms = 30000) => {
                const t1 = Date.now();
                let t = '';
                while (Date.now() - t1 < ms) { t = await infoText(pg); if (re.test(t)) return t; await pg.waitForTimeout(200); }
                return t;
            };
            const cardButtons = (pg) => pg.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; return [...r.querySelectorAll('button')].map((b) => b.textContent); });

            console.log('2.7 toggles are in the window, copy buttons are gone');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            await waitStatus(page, /Move the/, 60000);
            const btns = await cardButtons(page);
            const joined = btns.join(' | ');
            for (const lab of ['Tablebase:', 'Danger check:', 'Safe-Move mode:', 'Opening + replies:', 'Opponent profile:', 'Smart clock:', 'Eval bar:', 'Premove hint:', 'Self-test', 'Site adapters:', 'Coach notes + engine lines:'])
                ok(joined.indexOf(lab) >= 0, 'toggle/button present: ' + lab);
            ok(!/Copy FEN|Copy PGN|Copy report/.test(joined), 'the copy buttons are gone');
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();

            console.log('2.7 tablebase: TB win in N for 7 pieces or fewer');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
            await preset(page, {tablebase: true, three: false});
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
            s = await waitStatus(page, /Move the/, 60000);
            const tbInfo = await waitInfo(page, /Tablebase: TB win in 3/);
            ok(/Tablebase: TB win in 3/.test(tbInfo), 'tablebase result shows in the info line: ' + JSON.stringify(tbInfo));
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();

            console.log('2.7 danger check: red Danger tag before the move');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
            await preset(page, {danger: true, three: false});
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), '4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1');
            s = await waitStatus(page, /Move the/, 60000);
            const dg = await (async () => { const t1 = Date.now(); while (Date.now() - t1 < 15000) { const x = await page.evaluate(() => { const d = document.querySelector('[data-danger]'); return d && d.style.display !== 'none' ? d.innerText : null; }); if (x) return x; await page.waitForTimeout(150); } return null; })();
            ok(dg && /Danger/.test(dg) && /hanging/i.test(dg), 'the red Danger tag is shown: ' + JSON.stringify(dg));
            const dgInfo = await waitInfo(page, /hanging Knight on e4/, 10000);
            ok(/hanging Knight on e4/.test(dgInfo), 'the danger reason is in the info line: ' + JSON.stringify(dgInfo));
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();

            console.log('2.7 eval bar with a mate counter label');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
            await preset(page, {evalBar: true});
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            const eb = await (async () => { const t1 = Date.now(); while (Date.now() - t1 < 15000) { const x = await page.evaluate(() => { const b = document.querySelector('[data-evalbar]'); if (!b || b.style.display === 'none') return null; return {label: b.innerText, h: b.firstChild ? b.firstChild.style.height : ''}; }); if (x) return x; await page.waitForTimeout(150); } return null; })();
            ok(eb && /^[-+]/ .test(eb.label) && eb.h, 'the eval bar is shown with a label: ' + JSON.stringify(eb));
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();

            console.log('2.7 self-test button: one click PASS/FAIL');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
            await preset(page, {selfTest: true});
            await page.evaluate(() => { window.__chessHelperDebug = {}; });
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            await clickBtn(page, 'Self-test');
            s = await waitStatus(page, /Self-test: (PASS|FAIL)/, 30000);
            ok(/Self-test: PASS/.test(s) && /PASS reader/.test(s) && /PASS engines/.test(s) && /PASS adapters/.test(s), 'self-test says PASS for reader, engines and adapters: ' + JSON.stringify(s.slice(0, 200)));
            const stRes = await page.evaluate(() => window.__chessHelperDebug && window.__chessHelperDebug.selfTest);
            ok(stRes && stRes.ok === true && stRes.rows && stRes.rows.length === 4, 'the self-test result is stored: ' + JSON.stringify(stRes && stRes.rows && stRes.rows.map((r) => r.name + ':' + r.pass)));
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();

            console.log('2.7 opening + opponent replies, opponent profile');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
            await preset(page, {openingReplies: true, oppProfile: true, three: false, predict: true, review: true});
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            await waitStatus(page, /Move the/, 60000);
            await page.evaluate(([f]) => setPos(f, ['52', '54'], false), ['rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1']);
            await waitStatus(page, /Waiting for the opponent/, 30000);
            const opInfo = await waitInfo(page, /Opponent top replies:/, 20000);
            ok(/Opponent top replies:/.test(opInfo), 'opening name and/or top opponent replies are shown: ' + JSON.stringify(opInfo));
            ok(/Opponent profile:/.test(opInfo), 'the opponent profile line is shown: ' + JSON.stringify(opInfo));
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();

            console.log('2.7 site adapters toggle: separate modules vs generic only');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML));
            await preset(page, {siteAdapters: false});
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            await page.waitForTimeout(5000);
            const genRoot = await rootOf(page);
            ok(!genRoot, 'with site adapters OFF on a chess.com board the generic-only reader finds no board (no window): ' + genRoot);
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', genericHtml('chessboardjs')));
            await preset(page, {siteAdapters: true});
            await page.evaluate((s0) => window.eval(s0), SCRIPT);
            await page.evaluate((f) => setPos(f, false, []), START);
            s = await waitStatus(page, /Move the/, 60000);
            await clickBtn(page, 'Hide debug');
            await page.waitForTimeout(400);
            const adbg = await debugText(page);
            ok(/Reader: generic/.test(adbg), 'another site is read by the isolated generic adapter: ' + JSON.stringify((adbg.match(/Reader:[^\n]*/) || [''])[0]));
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, 'no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();
        }

        console.log('a page without a chess board');
        ({ctx, page, errors} = await newPage(browser, 'news.example.org', genericHtml('nobard')));
        await page.evaluate((s) => window.eval(s), SCRIPT);
        await page.evaluate((f) => setPos(f, false, []), START);
        await page.waitForTimeout(5000);
        ok(!(await rootOf(page)), 'no window and no engine on a page without a chess board');
        ok(!(await overlayInfo(page, '#stage')), 'no overlay on such a page');
        await ctx.close();

        // =============== the page forbids workers (the usual reason for "no answer")
        console.log('page security policy blocks workers: Patricia runs in the page, Stockfish is replaced');
        ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML, {csp: "default-src 'self' 'unsafe-inline' data: blob:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; worker-src 'self'; connect-src *"}));
        await page.evaluate((s) => window.eval(s), SCRIPT);
        await page.evaluate((f) => setPos(f, [], false), START);
        s = await waitStatus(page, /Move the/, 90000);
        ok(/Move the/.test(s) && /Patricia 5.1/.test(s), 'workers blocked: Patricia 5.1 answers instead: ' + JSON.stringify(s.split('\n').slice(0, 4)));
        await clickBtn(page, 'Hide debug');
        const d3 = await debugText(page);
        ok(/Stockfish 19: could not start/.test(d3) && /Patricia 5.1: ready \(in the page/.test(d3), 'the panel says why: ' + JSON.stringify(d3.split('\n').slice(1, 3)));
        await ctx.close();

        // =============== nothing can be downloaded: Lichess cloud
        console.log('engines cannot be downloaded: Lichess cloud');
        ({ctx, page, errors} = await newPage(browser, 'www.chess.com', CHESSCOM_HTML, {blockCdn: true, blockPatricia: true}));
        await page.evaluate((s) => window.eval(s), SCRIPT);
        await page.evaluate((f) => setPos(f, [], false), START);
        s = await waitStatus(page, /Move the/, 90000);
        ok(/Move the .* e2 to e4/.test(s) && /Lichess cloud/.test(s), 'cloud answer shown: ' + JSON.stringify(s.split('\n').slice(0, 3)));
        await clickBtn(page, 'Hide debug');
        const d4 = await debugText(page);
        ok(/Stockfish 19: could not start/.test(d4) && /Patricia 5.1: could not start/.test(d4), 'both failures are listed with reasons: ' + JSON.stringify(d4.split('\n').slice(1, 3)));
        await ctx.close();
    } finally {
        await browser.close();
    }
    console.log('\nbrowser tests: ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
