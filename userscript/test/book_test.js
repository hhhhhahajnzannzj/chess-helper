// Verifies that the compressed 10,000 custom Troll Gambit lines decode to the exact original rows (lossless).
const crypto = require('crypto');
const C = require('../chess-helper.user.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL', m); } };
const rows = C.CUSTOM_TROLL_DATA || [];
ok(C.gambits.customCount() === 10000 && rows.length === 10000, '10,000 custom lines decode (' + rows.length + ')');
const counted = {w: 0, b: 0};
let good = true;
for (let i = 0; i < rows.length; i++) {
    const [side, name, moves, n] = rows[i];
    if (!/^[wb]$/.test(side) || n !== ++counted[side] || name !== 'Custom troll #' + n || !/^[a-h][1-8][a-h][1-8]/.test(moves)) { good = false; break; }
}
ok(good && counted.w + counted.b === 10000, 'each row has the original shape and numbering');
const sha = crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
ok(sha === '5cb7e790ae410243fb7296b11a39ead0750bfdc4fa5c5e472a063a3418de2626', 'decoded rows equal the original 2.6 data (sha256 ' + sha + ')');
ok(C.gambits.customInfo(1).moves === 'e2e4 e7e5:t g1f3 g8f6:t h2h4 f8e7:g e1e2 f6e4:g e2e1 d7d5:g f1c4 e7f8:g f3g1 c8g4:g', 'first custom line matches the original');
const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'chess-helper.user.js'), 'utf8');
ok(src.length < 700000, 'userscript is smaller than 700 KB after the lossless compression (' + src.length + ' B)');
console.log('book tests ' + pass + ' passed ' + fail + ' failed');
process.exit(fail ? 1 : 0);
