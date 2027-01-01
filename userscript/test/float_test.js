// The float page alone: the card is the window, its size is sent, and Human-Like off switches the trap book off.
const {chromium} = require('playwright');
const fs = require('fs'), http = require('http'), path = require('path');
const R = path.join(__dirname, '../..') + '/';
const files = {'/float.html': R + 'app-start/float.html', '/chess-helper.user.js': R + 'userscript/chess-helper.user.js'};
for (const f of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm', 'patricia-5.1.wasm']) files['/engines/' + f] = R + 'userscript/engines/' + f;
let board = null, msg = 'Looking for a chess board on the screen.'; const cmds = [];
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  if (u.pathname === '/api/state') return r.end(JSON.stringify({board, flip: false, last: [], x: 0, y: 100, size: 400, msg, texts: []}));
  if (u.pathname === '/api/cmd') { cmds.push([u.searchParams.get('c'), u.searchParams.get('a')]); return r.end(); }
  const f = files[u.pathname]; if (!f) { r.statusCode = 404; return r.end(); }
  r.setHeader('Content-Type', f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'text/javascript' : 'application/wasm'); r.end(fs.readFileSync(f));
});
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? '  ok  ' : '  FAIL', m); };
srv.listen(0, '127.0.0.1', async () => {
  const b = await chromium.launch(), p = await b.newPage({viewport: {width: 360, height: 760}});
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('http://127.0.0.1:' + srv.address().port + '/float.html?t=x');
  await p.waitForTimeout(2500);
  const root = (fn, arg) => p.evaluate(([src, a]) => new Function('r', 'a', src)([...document.body.children].find((e) => e.shadowRoot).shadowRoot, a), [fn, arg]);
  ok((await root("return r.getElementById('status').textContent")).includes('Looking for a chess board'), 'the reader message is in the card');
  const size = cmds.filter((c) => c[0] === 'size').pop();
  const card = await root("const c = r.getElementById('card').getBoundingClientRect(); return [c.x, c.y, c.width, c.height]");
  ok(size && card[0] === 0 && card[1] === 0 && size[1].split(',')[0] === String(Math.ceil(card[2])), 'card at the corner, size sent: ' + (size && size[1]) + ' card ' + card);
  ok(await p.evaluate(() => document.body.innerText.trim() === ''), 'nothing outside the card');
  board = 'rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR';
  const t0 = Date.now(); while (Date.now() - t0 < 40000 && !cmds.some((c) => c[0] === 'marks' && c[1])) await p.waitForTimeout(300);
  ok(cmds.some((c) => c[0] === 'marks' && c[1]), 'a move is shown once the board appears');
  const press = (re) => root("const x = [...r.querySelectorAll('button')].find((e) => new RegExp(a).test(e.textContent)); x.click(); return [...r.querySelectorAll('button')].map((e) => e.textContent).find((t) => /^Traps and gambits/.test(t))", re);
  ok(/Traps$|Traps \(/.test(await press('^Human-Like')) , 'Human-Like on leaves the book alone');
  ok(/OFF/.test(await press('^Human-Like')), 'Human-Like off: the book goes off too');
  await press('^Traps and gambits'); await press('^SuperHuman');
  ok(/OFF/.test(await press('^SuperHuman')), 'SuperHuman-like off: the book goes off too');
  cmds.length = 0; await p.mouse.move(60, 14); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(200);
  ok(cmds.some((c) => c[0] === 'drag'), 'pressing the title bar asks for a drag');
  ok(!errors.length, 'no page errors ' + errors.join(' | '));
  await b.close(); srv.close(); process.exit(bad ? 1 : 0);
});
