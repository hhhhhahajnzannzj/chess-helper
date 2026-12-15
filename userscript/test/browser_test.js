// Browser tests (Chromium via Playwright) on mock chess pages: real Stockfish 19 and real Patricia 5.1 in WebAssembly.
// Usage: node browser_test.js <folder with stockfish-19-lite-single.js/.wasm> <patricia-5.1.wasm>
const {chromium} = require('playwright');
const fs = require('fs');
const path = require('path');
const ONLY = process.env.ONLY || '';
const want = (name) => !ONLY || ONLY === name;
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
        if (u.hostname === 'cdn.jsdelivr.net' && u.pathname.indexOf('/npm/stockfish') === 0) {
            if (opts.blockCdn) return route.fulfill({status: 503, headers: cors, body: 'no'});
            const f = u.pathname.split('/').pop();
            if (!fs.existsSync(SFDIR + f)) return route.fulfill({status: 404, headers: cors, body: ''});
            return route.fulfill({status: 200, headers: {...cors, 'content-type': f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript'}, body: fs.readFileSync(SFDIR + f)});
        }
        if (u.pathname.endsWith('/patricia-5.1.wasm') && (u.hostname === 'raw.githubusercontent.com' || u.hostname === 'cdn.jsdelivr.net')) {
            if (opts.blockPatricia) return route.fulfill({status: 404, headers: cors, body: ''});
            return route.fulfill({status: 200, headers: {...cors, 'content-type': 'application/wasm'}, body: fs.readFileSync(PATWASM)});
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
const typeElo = (page, v) => page.evaluate((val) => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; const i = r.querySelector('input'); i.value = val; i.dispatchEvent(new Event('change')); }, v);
const debugText = (page) => page.evaluate(() => { const r = [...document.querySelectorAll('div')].find((d) => d.shadowRoot).shadowRoot; return r.getElementById('dbg').textContent; });
const overlayInfo = (page, boardSel) => page.evaluate((sel) => {
    const svg = [...document.querySelectorAll('svg')].find((s) => s.getAttribute('viewBox') === '0 0 8 8');
    if (!svg) return null;
    const rects = [...svg.querySelectorAll('rect')].map((r) => [Math.floor(+r.getAttribute('x')), Math.floor(+r.getAttribute('y'))]);
    const host = svg.parentElement.getBoundingClientRect(), b = document.querySelector(sel).getBoundingClientRect();
    return {rects, polygons: svg.querySelectorAll('polygon').length, aligned: Math.abs(host.left - b.left) < 1.5 && Math.abs(host.top - b.top) < 1.5 && Math.abs(host.width - b.width) < 2.5};
}, boardSel);
const toSq = (cell, flipped) => { const [x, y] = cell; const f = flipped ? 7 - x : x, r = flipped ? y : 7 - y; return 'abcdefgh'[f] + (r + 1); };
const MV = /Move the (\w+) (\w\d) (?:takes|to) (\w\d)/;
const pieceAt = (fen, sq) => { const row = fen.split(' ')[0].split('/')[8 - +sq[1]]; let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { if (f === sqIdx(sq)) return ch; f++; } } return '.'; };

(async () => {
    const browser = await chromium.launch();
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
        await typeElo(page, '1400');
        s = await waitStatus(page, /rating 1400/, 60000);
        ok(/rating 1400/.test(s), 'Human-Like uses the typed elo (rating 1400)');
        await mark(page);
        await clickBtn(page, 'Human-Like');                                              // OFF with elo 1400: the elo is ignored, the real engine move
        s = await waitStatus(page, /The best move/, 60000);
        ok(/The best move/.test(s) && !/rating/.test(s), 'Human-Like OFF: the typed elo is ignored, the real engine move: ' + JSON.stringify(s.split('\n')[0]));
        await typeElo(page, '');                                                          // elo empty + Human-Like off = the real engine
        await mark(page);
        s = await waitStatus(page, /The best move/, 60000);
        ok(/The best move/.test(s), 'elo empty and Human-Like off: the real engine move');
        ok(await page.evaluate(() => localStorage.getItem('gm_human') === 'false' && localStorage.getItem('gm_elo') === '""'), 'settings are saved');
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
            ok(m && ov && ov.rects.length === 2 && toSq(ov.rects[0], false) === m[2] && toSq(ov.rects[1], false) === m[3] && ov.aligned, style + ': boxes on the right squares (' + (m && m[2] + '-' + m[3]) + ')');
            // Black at the bottom, mid-game position after 1.d4: it is Black's turn
            await mark(page);
            await page.evaluate(() => setPos('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq d3 0 1', true, ['d2', 'd4']));
            s = await waitStatus(page, /Move the/, 60000);
            ov = await overlayInfo(page, sel);
            m = MV.exec(s);
            ok(m && ov && toSq(ov.rects[0], true) === m[2] && 'pnbrqk'.includes(pieceAt('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq d3 0 1', m[2])), style + ': board flipped, a Black move: ' + (m && m[2] + '-' + m[3]));
            // I play ...d5, wait for the opponent
            await mark(page);
            await page.evaluate(() => setPos('rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq d6 0 2', true, ['d7', 'd5']));
            s = await waitStatus(page, /Waiting for the opponent/, 30000);
            ok(/Waiting for the opponent/.test(s), style + ': after my move it waits');
            ok(errors.filter((e) => !/favicon|404/.test(e)).length === 0, style + ': no page errors ' + JSON.stringify(errors.slice(0, 3)));
            await ctx.close();
        }
        // =============== Auto move
        if (want('automove')) {
            const fenOf = (pg) => pg.evaluate(() => window.cur.fen);
            const movesOf = (pg) => pg.evaluate(() => window.__moves || 0);
            const turnOnAuto = async (pg) => { pg.once('dialog', (d) => d.accept()); await clickBtn(pg, 'Auto move'); };

            console.log('Auto move: only against the computer, offline, in puzzles and on analysis boards');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', playableHtml('click'), {path: '/game/live/123456'}));
            const dl = [];
            page.on('dialog', async (d) => { dl.push(d.message()); await d.dismiss(); });
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            await clickBtn(page, 'Auto move');
            s = await status(page);
            ok(dl.length === 0 && /Auto move stays OFF/.test(s) && /OFF/.test(await btnText(page, 'Auto move')), 'a live game on chess.com: Auto move refuses to turn on and asks nothing: ' + JSON.stringify(s.split('\n').slice(0, 2)));
            await page.waitForTimeout(1500);
            ok((await movesOf(page)) === 0, 'and plays nothing');
            await ctx.close();

            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', playableHtml('click'), {path: '/play/computer'}));
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            await turnOnAuto(page);
            ok(/ON/.test(await btnText(page, 'Auto move')), 'on the computer page it turns on');
            await page.waitForTimeout(100);
            await page.evaluate(() => history.pushState(null, '', '/game/live/777'));                 // the site moves to a live game without reloading the page
            s = await waitStatus(page, /turned itself OFF/, 15000);
            ok(/turned itself OFF/.test(s) && /OFF/.test(await btnText(page, 'Auto move')), 'the page turned into a live game: Auto move turns itself OFF: ' + JSON.stringify(s.split('\n').slice(0, 2)));
            const mv0 = await movesOf(page);
            await page.waitForTimeout(2500);
            ok((await movesOf(page)) === mv0, 'and plays nothing more');
            await ctx.close();

            console.log('Auto move: it is OFF at the start and asks first');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', playableHtml('click'), {path: '/play/computer'}));
            const dialogs = [];
            page.on('dialog', async (d) => { dialogs.push(d.message()); await d.dismiss(); });
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            ok(/OFF/.test(await btnText(page, 'Auto move')), 'Auto move button says OFF at the start');
            await page.waitForTimeout(2500);
            ok((await movesOf(page)) === 0, 'nothing is played while Auto move is OFF');
            await clickBtn(page, 'Auto move');
            ok(dialogs.length === 1 && /against the computer/.test(dialogs[0]) && /OFF/.test(await btnText(page, 'Auto move')), 'turning it on asks first, and saying no keeps it OFF');
            page.removeAllListeners('dialog');
            await clickBtn(page, 'Hide debug');
            await turnOnAuto(page);
            ok(/ON/.test(await btnText(page, 'Auto move')), 'Auto move is ON after yes');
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

            console.log('Auto move: Human-Like waits a human time; the helper window must not cover the board');
            ({ctx, page, errors} = await newPage(browser, 'www.chess.com', playableHtml('click'), {path: '/play/computer'}));
            await page.evaluate((s) => window.eval(s), SCRIPT);
            await page.evaluate((f) => setPos(f, [], false), START);
            s = await waitStatus(page, /Move the/, 60000);
            await clickBtn(page, 'Human-Like');
            s = await waitStatus(page, /Human-Like/, 60000);
            await mark(page);
            await turnOnAuto(page);
            s = await waitStatus(page, /Auto move: playing in/, 60000);
            const sec = /playing in ([0-9.]+) s/.exec(s);
            ok(sec && +sec[1] >= 0.7 && +sec[1] <= 2.3, 'Human-Like waits ' + (sec && sec[1]) + ' s before it plays');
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
