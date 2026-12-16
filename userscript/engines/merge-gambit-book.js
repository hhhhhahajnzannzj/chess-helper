// Merges the shards of build-gambit-book.js into src/38-gambits.js.   node merge-gambit-book.js <book0.json> [book1.json ...]
const fs = require('fs');
const path = require('path');
const target = path.join(__dirname, '..', 'src', '38-gambits.js');
const rows = new Map();
for (const f of process.argv.slice(2)) {
    for (const l of JSON.parse(fs.readFileSync(f, 'utf8')).leaves) rows.set(l.s + '|' + l.n + '|' + l.m, [l.s, l.n, l.m]);
}
// a line that is only the beginning of a longer line of the same gambit is dropped (the longer one has all its moves)
const all = [...rows.values()].sort((a, b) => (a[1] + a[2] < b[1] + b[2] ? -1 : 1));
const keep = all.filter((r, i) => !all.some((o, j) => j !== i && o[0] === r[0] && o[1] === r[1] && o[2].length > r[2].length && o[2].startsWith(r[2] + ' ')));
let src = fs.readFileSync(target, 'utf8');
const body = 'const GAMBIT_DATA = [\n' + keep.map((r) => '        ' + JSON.stringify(r)).join(',\n') + '\n    ];';
src = src.replace(/const GAMBIT_DATA = \[[\s\S]*?\n?    \];|const GAMBIT_DATA = \[\];/, body);
fs.writeFileSync(target, src);
console.log('lines', keep.length, 'bytes', body.length);
