#!/usr/bin/env node
// Builds userscript/chess-helper.user.js from the pieces in userscript/src (they are joined in file-name order).
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, 'src');
const parts = fs.readdirSync(dir).filter((f) => /^\d\d[a-z]?-.*\.(js|txt)$/.test(f)).sort();
let out = '';
for (const f of parts) {
    let s = fs.readFileSync(path.join(dir, f), 'utf8');
    if (f === '75-exports.js') {
        s += `    if (typeof module !== 'undefined' && module.exports) {           // Node tests
        module.exports = CORE;
        return;
    }
    if (window.__chessHelperRunning) return;
    window.__chessHelperRunning = true;
`;
    }
    out += s;
}
fs.writeFileSync(path.join(__dirname, 'chess-helper.user.js'), out);
console.log('built chess-helper.user.js from', parts.length, 'parts,', out.split('\n').length, 'lines');
