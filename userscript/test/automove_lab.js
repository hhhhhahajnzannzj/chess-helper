// Auto move lab: drives automove.play() directly on REAL and mock boards (no engine needed).
// It uses the real Lichess board (the Chessground library) to show which clicks a real chess board accepts.
// Make the library folder once:   mkdir cg && cd cg && npm i chessground@9 esbuild &&
//   npx esbuild node_modules/chessground/dist/chessground.js --bundle --format=iife --global-name=CG --outfile=cg.bundle.js &&
//   echo 'window.Chessground=CG.Chessground;' >> cg.bundle.js && cp node_modules/chessground/assets/chessground.base.css cg.css
// Usage: node automove_lab.js <that folder>     (ONLY=cg | policy | timing | layout runs one part)
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const LIB = process.argv[2].replace(/\/?$/, '/');
const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'chess-helper.user.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ok  ', m); } else { fail++; console.log('  FAIL', m); } };
const SHIM = `window.__chessHelperDebug = {}; window.GM_getValue = (k, d) => d; window.GM_setValue = () => {}; window.GM_xmlhttpRequest = () => {};`;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const cgPage = (trust, orientation, extraStyle) => `<!doctype html><html><head><style>${fs.readFileSync(LIB + 'cg.css', 'utf8')}
body{margin:0;background:#161512} .main-board{position:absolute;left:80px;top:60px;${extraStyle || ''}} .cg-wrap{width:480px;height:480px;position:relative}
cg-board{background:#b58863}</style></head><body><div class="main-board"><div id="b" class="cg-wrap"></div></div>
<script>${fs.readFileSync(LIB + 'cg.bundle.js', 'utf8')}</script>
<script>window.__moves = []; window.cg = Chessground(document.getElementById('b'), {fen: ${JSON.stringify(START)}, orientation: ${JSON.stringify(orientation)},
  trustAllEvents: ${trust}, animation: {enabled: false}, movable: {free: true, color: 'both', events: {after: (o, d) => window.__moves.push(o + d)}},
  draggable: {enabled: true}, selectable: {enabled: true}});</script></body></html>`;
// a chess.com-like mock board: .piece .wp .square-XY. opts (window.__o): animMs (the page updates slowly), trustOnly, deaf, botMs (the computer answers), mode
const MOCK = (extra) => `<!doctype html><html><body style="margin:0;background:#222;height:1500px"><div id="wrap" style="position:absolute;left:80px;top:${(extra && extra.top) || 60}px"><wc-chess-board id="board" style="display:block;position:relative;width:480px;height:480px;background:#779556"></wc-chess-board></div>
<script>
window.__o = {animMs: 0, trustOnly: false, deaf: false, botMs: 0}; window.__moves = []; window.__downs = 0;
const el = document.getElementById('board');
const MAP = {P:'wp',N:'wn',B:'wb',R:'wr',Q:'wq',K:'wk',p:'bp',n:'bn',b:'bb',r:'br',q:'bq',k:'bk'};
const parse = (fen) => fen.split('/').map((r) => { const o = []; for (const c of r) { if (/\\d/.test(c)) for (let i = 0; i < +c; i++) o.push('.'); else o.push(c); } return o; });
let g = parse(${JSON.stringify(START)});
window.setGrid = (fen) => { g = parse(fen); draw(); };
function draw() { el.innerHTML = ''; for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) { const c = g[r][f]; if (c === '.') continue; const d = document.createElement('div'); d.className = 'piece ' + MAP[c] + ' square-' + (f + 1) + (8 - r); d.style.cssText = 'position:absolute;width:60px;height:60px;left:' + f * 60 + 'px;top:' + r * 60 + 'px'; el.appendChild(d); } }
draw();
let sel = null;
const sq = (e) => { const r = el.getBoundingClientRect(); return {f: Math.floor((e.clientX - r.left) / 60), r: Math.floor((e.clientY - r.top) / 60)}; };
const names = (a) => String.fromCharCode(97 + a.f) + (8 - a.r);
function apply(a, b) { g[b.r][b.f] = g[a.r][a.f]; g[a.r][a.f] = '.'; window.__moves.push(names(a) + names(b)); }
el.addEventListener('pointerdown', (e) => {
  window.__downs++;
  if (window.__o.deaf || (window.__o.trustOnly && !e.isTrusted)) return;
  const s = sq(e);
  if (sel && !(sel.f === s.f && sel.r === s.r)) {
    const a = sel; sel = null;
    setTimeout(() => { apply(a, s); draw();
      if (window.__o.botMs) setTimeout(() => { apply({f: 4, r: 1}, {f: 4, r: 3}); draw(); }, window.__o.botMs); }, window.__o.animMs);
  } else if (g[s.r][s.f] !== '.') sel = s;
});
</script></body></html>`;

async function open(browser, host, html, pathname) {
    const ctx = await browser.newContext({viewport: {width: 900, height: 700}});
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const pn = pathname || '/';
    await ctx.route('**/*', (route) => {
        const u = new URL(route.request().url());
        if (u.hostname === host && u.pathname === pn) return route.fulfill({status: 200, headers: {'content-type': 'text/html'}, body: html});
        return route.fulfill({status: 404, body: ''});
    });
    await page.addInitScript(SHIM);
    await page.goto('https://' + host + pn);
    await page.evaluate((s) => window.eval(s), SCRIPT);
    return {ctx, page, errors};
}
// plays e2 -> e4 (or e7 -> e5 for black at the bottom) with automove.play and reports what happened
const playE2E4 = (page, from, to) => page.evaluate(async ([from, to]) => {
    const D = window.__chessHelperDebug;
    const rd = D.readBoard();
    if (!rd) return {err: 'no board read'};
    const expected = rd.board.slice(); expected[to] = expected[from]; expected[from] = '.';
    const t0 = Date.now();
    const r = await D.automove.play(rd, from, to, '', expected, null);
    return {r, ms: Date.now() - t0, moves: window.__moves, flipped: rd.flipped};
}, [from, to]);
const E2 = 52, E4 = 36, E7 = 12, E5 = 28;
const CAPS = '<div class="ruser-top">Stockfish level 3</div>';
const HUMAN = '<div class="ruser-top"><a href="/@/someone">someone</a></div>';
const playOn = (page, from, to, o) => page.evaluate(async ([from, to, o]) => {
    const D = window.__chessHelperDebug;
    const rd = D.readBoard();
    if (!rd) return {err: 'no board read'};
    const expected = rd.board.slice(); expected[to] = expected[from]; expected[from] = '.';
    const avoid = o && o.avoidId ? document.getElementById(o.avoidId) : null;
    const t0 = Date.now();
    const r = await D.automove.play(rd, from, to, '', expected, avoid);
    return {r, ms: Date.now() - t0, moves: window.__moves, downs: window.__downs, flipped: rd.flipped, log: D.automove.log.slice()};
}, [from, to, o || null]);
const show = (res) => console.log('   ->', JSON.stringify({r: res.r, ms: res.ms, moves: res.moves, downs: res.downs}));

(async () => {
    const browser = await chromium.launch();
    const only = process.env.ONLY || '';
    const want = (n) => !only || only === n;
    let o, res;

    if (want('cg')) {
        console.log('1. REAL Chessground (the Lichess board), game against the computer, default settings');
        o = await open(browser, 'lichess.org', cgPage(false, 'white').replace('<div class="main-board">', CAPS + '<div class="main-board">'), '/abcd1234');
        res = await playOn(o.page, E2, E4); show(res);
        ok(res.r && !res.r.ok && res.moves.length === 0 && /Lichess only accepts real mouse or finger input/.test(res.r.reason), 'REPRODUCED: the real board ignores script-made clicks, and the message says so');
        ok(res.log.some((l) => /click: sent/.test(l)) && res.log.some((l) => /plan: e2e4 on a lichess board, White at the bottom/.test(l)), 'the log has the plan and the tries');
        await o.ctx.close();

        console.log('2. same real board, the page connection available (a stand-in for the Lichess socket)');
        o = await open(browser, 'lichess.org', cgPage(false, 'white').replace('<div class="main-board">', CAPS + '<div class="main-board">'), '/abcd1234');
        await o.page.evaluate(() => { window.__sent = []; window.site = {socket: {send(t, d) { window.__sent.push([t, d]); window.cg.move(d.u.slice(0, 2), d.u.slice(2, 4)); window.__moves.push(d.u); }}}; });
        res = await playOn(o.page, E2, E4); show(res);
        ok(res.r && res.r.ok && res.r.how === 'connection' && res.moves.join() === 'e2e4', 'the move goes through the connection and the board shows it');
        const sent = await o.page.evaluate(() => window.__sent);
        ok(sent.length === 1 && sent[0][0] === 'move' && sent[0][1].u === 'e2e4', 'exactly one "move" message with e2e4: ' + JSON.stringify(sent));
        await o.ctx.close();

        console.log('3. the real board, trust check switched off (proves coordinates, orientation and click timing are right)');
        for (const [orient, from, to, name] of [['white', E2, E4, 'e2e4'], ['black', E7, E5, 'e7e5']]) {
            o = await open(browser, 'lichess.org', cgPage(true, orient).replace('<div class="main-board">', CAPS + '<div class="main-board">'), '/abcd1234');
            res = await playOn(o.page, from, to); show(res);
            ok(res.r && res.r.ok && res.moves.join() === name && res.flipped === (orient === 'black'), orient + ' at the bottom: ' + name + ' played (' + (res.r && res.r.how) + ')');
            await o.ctx.close();
        }
    }

    if (want('policy')) {
        console.log('4. pages where Auto move must refuse (no click may be sent)');
        const cases = [
            ['www.chess.com', '/game/live/123456', 'a live game on chess.com'],
            ['www.chess.com', '/play/online', 'chess.com play online'],
            ['example.org', '/', 'an unknown website'],
            ['lichess.org', '/abcd1234', 'a Lichess game against a person']
        ];
        for (const [host, pn, name] of cases) {
            o = await open(browser, host, host === 'lichess.org' ? cgPage(true, 'white').replace('<div class="main-board">', HUMAN + '<div class="main-board">') : MOCK(), pn);
            res = await playOn(o.page, E2, E4); show(res);
            ok(res.r && !res.r.ok && res.r.refused && !res.downs && res.moves.length === 0, name + ': refused, nothing was clicked');
            await o.ctx.close();
        }
        console.log('5. pages where it may play');
        for (const [host, pn, name] of [['www.chess.com', '/play/computer', 'chess.com against the computer'], ['www.chess.com', '/puzzles/rated', 'chess.com puzzles'], ['localhost', '/', 'a local page'], ['lichess.org', '/training', 'Lichess puzzles']]) {
            o = await open(browser, host, host === 'lichess.org' ? cgPage(true, 'white') : MOCK(), pn);
            res = await playOn(o.page, E2, E4); show(res);
            ok(res.r && res.r.ok && res.moves.join().indexOf('e2e4') === 0, name + ': played (' + (res.r && res.r.how) + ')');
            await o.ctx.close();
        }
    }

    if (want('timing')) {
        console.log('6. timing, double moves and a changing board');
        o = await open(browser, 'www.chess.com', MOCK(), '/play/computer');
        await o.page.evaluate(() => { window.__o.animMs = 1300; });
        res = await playOn(o.page, E2, E4); show(res);
        ok(res.r && res.r.ok && res.moves.length === 1 && res.downs === 2, 'a slow page (1.3 s): one move, exactly 2 clicks, no extra tries');
        await o.ctx.close();

        o = await open(browser, 'www.chess.com', MOCK(), '/play/computer');
        await o.page.evaluate(() => { window.__o.botMs = 30; });
        res = await playOn(o.page, E2, E4); show(res);
        ok(res.r && res.r.ok && /changed/.test(res.r.how) && res.moves.join() === 'e2e4,e7e5' && res.downs === 2, 'the computer answers before the first look: my move counts as played (' + res.r.how + '), 2 clicks only, moves ' + res.moves.join());
        await o.ctx.close();

        o = await open(browser, 'www.chess.com', MOCK(), '/play/computer');
        const both = await o.page.evaluate(async () => {
            const D = window.__chessHelperDebug, rd = D.readBoard();
            const exp = rd.board.slice(); exp[36] = exp[52]; exp[52] = '.';
            const a = D.automove.play(rd, 52, 36, '', exp, null), b = D.automove.play(rd, 52, 36, '', exp, null);
            const ra = await a, rb = await b;
            return {ra, rb, moves: window.__moves, downs: window.__downs};
        });
        console.log('   ->', JSON.stringify(both));
        ok(both.ra.ok && !both.rb.ok && both.rb.busy && both.moves.length === 1 && both.downs === 2, 'two calls at the same time: one plays, the other is refused (busy), one move');
        await o.ctx.close();

        o = await open(browser, 'www.chess.com', MOCK(), '/play/computer');
        await o.page.evaluate(() => { window.__o.deaf = true; });
        res = await playOn(o.page, E2, E4);
        const d1 = res.downs;
        const again = await playOn(o.page, E2, E4); show(again);
        ok(!res.r.ok && /did not accept the clicks/.test(res.r.reason), 'a page that ignores everything: a clear message (' + res.r.reason.slice(0, 40) + '...)');
        ok(again.r.duplicate && again.downs === d1, 'the same move right after a failure is not sent again');
        await o.ctx.close();

        o = await open(browser, 'www.chess.com', MOCK(), '/play/computer');
        const mid = await o.page.evaluate(async () => {
            const D = window.__chessHelperDebug, rd = D.readBoard();
            const exp = rd.board.slice(); exp[36] = exp[52]; exp[52] = '.';
            setTimeout(() => window.setGrid('rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR'), 90);        // somebody else plays d2d4 while Auto move waits between its two clicks
            const r = await D.automove.play(rd, 52, 36, '', exp, null);
            return {r, moves: window.__moves, downs: window.__downs};
        });
        console.log('   ->', JSON.stringify(mid));
        ok(mid.r.ok && mid.downs === 1 && mid.moves.length === 0, 'the board changed between the two clicks: the second click is NOT sent (1 click, no move by Auto move)');
        await o.ctx.close();
    }

    if (want('layout')) {
        console.log('7. layout: a board that is partly below the window, covered squares, a blocker layer');
        o = await open(browser, 'www.chess.com', MOCK({top: 400}), '/play/computer');
        const y0 = await o.page.evaluate(() => window.scrollY);
        res = await playOn(o.page, E2, E4); show(res);
        const y1 = await o.page.evaluate(() => window.scrollY);
        ok(res.r && res.r.ok && y1 > y0 && res.moves.join() === 'e2e4', 'a half-hidden board is scrolled into view (' + y0 + ' -> ' + y1 + ') and the move is played');
        await o.ctx.close();

        o = await open(browser, 'www.chess.com', MOCK(), '/play/computer');
        await o.page.evaluate(() => { const d = document.createElement('div'); d.id = 'cover'; d.style.cssText = 'position:fixed;left:80px;top:60px;width:480px;height:480px;background:rgba(0,0,0,.4)'; document.body.appendChild(d); });
        res = await playOn(o.page, E2, E4, {avoidId: 'cover'}); show(res);
        ok(!res.r.ok && /covers the board/.test(res.r.reason) && res.downs === 0, 'the helper window over the board: it says so and clicks nothing');
        await o.ctx.close();

        o = await open(browser, 'www.chess.com', MOCK(), '/play/computer');
        await o.page.evaluate(() => { const d = document.createElement('div'); d.setAttribute('data-chh-block', '1'); d.style.cssText = 'position:fixed;left:80px;top:60px;width:480px;height:480px;background:rgba(0,0,0,.6);z-index:99999'; document.body.appendChild(d); });
        res = await playOn(o.page, E2, E4); show(res);
        ok(res.r.ok && res.moves.join() === 'e2e4', 'the script\'s own blocker layer does not stop Auto move (it clicks through it)');
        await o.ctx.close();
    }

    await browser.close();
    console.log(pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})();
