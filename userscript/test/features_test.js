// Node tests for the 2.7 features (pure logic, no browser, no engine needed).
const C = require('../chess-helper.user.js');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL', m); } };
const FEN = (s) => C.boardFromFen(s);
const L = (m, cp, mate) => ({move: m, cp: cp === undefined ? null : cp, mate: mate === undefined ? null : mate});

// ---- toggles exist (each new feature has a setting)
for (const k of ['tablebase', 'danger', 'safeMode', 'openingReplies', 'oppProfile', 'smartClock', 'evalBar', 'premoveHint', 'selfTest', 'siteAdapters']) {
    ok(Object.prototype.hasOwnProperty.call(C.settings || {}, k), 'setting exists: ' + k);
}

// ---- 1) tablebase
{
    ok(C.tablebaseText({category: 'win', dtz: 5}) === 'TB win in 3', 'win dtz 5 -> win in 3 moves');
    ok(C.tablebaseText({category: 'win', dtz: 1}) === 'TB win in 1', 'win dtz 1 -> win in 1');
    ok(C.tablebaseText({category: 'loss', dtz: -4}) === 'TB loss in 2', 'loss dtz -4 -> loss in 2');
    ok(C.tablebaseText({category: 'draw', dtz: 0}) === 'TB draw', 'draw');
    ok(C.tablebaseText({category: 'cursed-win', dtz: 10}) === 'TB draw' && C.tablebaseText({category: 'blessed-loss', dtz: -10}) === 'TB draw', 'cursed / blessed are draws');
    ok(C.tablebaseText(null) === '' && C.tablebaseText({}) === '', 'no data -> empty');
    ok(C.pieceCount(FEN('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1')) === 3, 'pieceCount 3');
    ok(C.pieceCount(C.START_BOARD) === 32, 'pieceCount start 32');
    (async () => {
        let asked = '';
        const r = await C.tablebaseLookup('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', (url) => { asked = url; return JSON.stringify({category: 'win', dtz: 3}); });
        ok(r.text === 'TB win in 2' && /tablebase\.lichess\.ovh\/standard\?fen=/.test(asked), 'tablebaseLookup asks the Lichess tablebase and formats it');
        let called = false;
        const r2 = await C.tablebaseLookup('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', () => { called = true; return '{}'; });
        ok(r2.text === '' && !called, 'more than 7 pieces: no tablebase request');
    })();
}

// ---- 2) danger check
{
    ok(C.attacksSquare(C.START_BOARD, C.sqFromName('e2'), C.sqFromName('e4')) === false, 'pawn e2 does not attack e4');
    ok(C.attacksSquare(C.START_BOARD, C.sqFromName('g1'), C.sqFromName('f3')) === true, 'knight g1 attacks f3');
    ok(C.attacksSquare(C.START_BOARD, C.sqFromName('f1'), C.sqFromName('b5')) === false, 'bishop f1 blocked at start');
    const hang = FEN('4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1');
    const dh = C.dangerTags(hang, 'w');
    ok(dh.danger && dh.tags.some((t) => /hanging Knight on e4/.test(t)), 'hanging knight flagged: ' + JSON.stringify(dh.tags));
    ok(/^Danger: /.test(dh.text), 'text starts with Danger:');
    const fork = FEN('7k/8/8/8/8/3n4/1R6/2Q4K w - - 0 1');
    const df = C.dangerTags(fork, 'w');
    ok(df.tags.some((t) => /^fork/.test(t)), 'fork flagged: ' + JSON.stringify(df.tags));
    const pin = FEN('4r2k/8/8/8/8/8/4N3/4K3 w - - 0 1');
    const dp = C.dangerTags(pin, 'w');
    ok(dp.tags.some((t) => /^pinned Knight on e2/.test(t)), 'pin flagged: ' + JSON.stringify(dp.tags));
    ok(C.pinnedToKing(pin, C.sqFromName('e2'), 'w') === true, 'pinnedToKing true');
    const dm = C.dangerTags(C.START_BOARD, 'w', {mate: -2, lines: [{mate: -2}]});
    ok(dm.tags.includes('mate in 2'), 'mate in 2 flagged from the engine mate: ' + JSON.stringify(dm.tags));
    ok(C.dangerTags(C.START_BOARD, 'w').danger === false, 'start position has no danger');
}

// ---- 3) Safe-Move mode
{
    const lines = [L('a2a3', 180), L('e2e4', 175), L('d2d4', 170)];
    ok(C.safePick(lines, []) && C.safePick(lines, []).move === 'a2a3', 'ahead: picks the best safe move');
    const trick = C.safePick(lines, [{move: 'a2a3'}]);
    ok(trick && trick.move === 'e2e4' && /not a trick/.test(trick.note), 'never picks a book trick when ahead: ' + (trick && trick.move));
    ok(C.safePick([L('a2a3', 20), L('e2e4', 10)], []) === null, 'not ahead: Safe-Move does not override');
    const mate = C.safePick([L('d1d8', null, 1), L('a2a3', 0)], []);
    ok(mate && mate.move === 'd1d8', 'a forced mate is ahead and safe');
    ok(C.safePick(lines, [{move: 'a2a3'}, {move: 'e2e4'}, {move: 'd2d4'}]) === null, 'all moves are tricks: no safe move');
    ok(C.safePick([], []) === null && C.safePick(null, null) === null, 'empty lines -> null');
}

// ---- 4) opening name + top replies
{
    const b = C.applyUci(C.applyUci(C.START_BOARD, 'e2e4'), 'e7e5');
    ok(C.shortMove(C.START_BOARD, 'e2e4') === 'e4' && C.shortMove(C.START_BOARD, 'g1f3') === 'Nf3', 'shortMove e4 / Nf3');
    ok(C.topReplies(b, [L('g1f3', 30), L('b1c3', 20), L('f1c4', 10)], 2).join(',') === 'Nf3,Nc3', 'topReplies: ' + C.topReplies(b, [L('g1f3', 30), L('b1c3', 20), L('f1c4', 10)], 2).join(','));
    const t = C.openingLineText(b, 'w', [L('g1f3', 30), L('b1c3', 20)], 'Italian Game');
    ok(/Opening: Italian Game/.test(t) && /Opponent top replies: Nf3, Nc3/.test(t), 'openingLineText: ' + t);
}

// ---- 5) opponent profile
{
    const p1 = C.opponentProfile([{cls: 'blunder', loss: 30}, {cls: 'best', loss: 0}, {cls: 'mistake', loss: 12}], [1.5, 2.0, 1.0]);
    ok(p1.blunders === 2 && p1.blunderRate === 67 && p1.avgMoveSec === 1.5 && p1.style === 'traps' && /→ traps/.test(p1.text), 'fast + blunders -> traps: ' + p1.text);
    const p2 = C.opponentProfile([{cls: 'best', loss: 0}, {cls: 'good', loss: 1}, {cls: 'best', loss: 0}], [20, 18, 25]);
    ok(p2.blunderRate === 0 && p2.style === 'solid' && /→ solid moves/.test(p2.text), 'slow + accurate -> solid: ' + p2.text);
    const p3 = C.opponentProfile([], []);
    ok(p3.moves === 0 && p3.blunderRate === 0 && p3.avgMoveSec === null && p3.style === 'solid', 'no data -> solid, no speed');
}

// ---- 6) smart clock
{
    ok(C.smartClockMs(2500, 5, {}) <= 80, 'under 10 s: instant (<= 80 ms): ' + C.smartClockMs(2500, 5, {}));
    ok(C.smartClockMs(2500, 0.2, {}) >= 30 && C.smartClockMs(2500, 0.2, {}) <= 80, 'almost no time: min 30 max 80 ms');
    ok(C.smartClockMs(2500, 300, {critical: true}) === 4500, 'critical move: more time (' + C.smartClockMs(2500, 300, {critical: true}) + ')');
    ok(C.smartClockMs(2500, 300, {}) === 2500, 'normal move: unchanged');
    const bullet = C.smartClockMs(2500, 20, {});
    ok(bullet > 40 && bullet < 500 && bullet === Math.floor(20000 / 45) - 60, 'bullet: anti-flag caps the time (' + bullet + ' ms)');
    ok(C.smartClockMs(900, 15, {bullet: true}) === Math.min(900, Math.floor(15000 / 45) - 60), 'bullet flag also caps');
    ok(C.smartClockMs(900, null, {critical: true}) === 900, 'unknown clock: base time');
}

// ---- 7) eval bar + mate counter
{
    const b1 = C.evalBarModel(120, null, 'w');
    ok(b1.whitePct > 50 && b1.label === '+1.2' && b1.blackPct === 100 - b1.whitePct, 'white +1.2: ' + JSON.stringify(b1));
    const b2 = C.evalBarModel(120, null, 'b');
    ok(b2.whitePct < 50 && b2.label === '-1.2', 'black +1.2 is white -1.2: ' + JSON.stringify(b2));
    const b3 = C.evalBarModel(null, 3, 'w');
    ok(b3.whitePct === 100 && b3.label === 'M3' && b3.mate === 3, 'mate counter M3: ' + JSON.stringify(b3));
    const b4 = C.evalBarModel(null, 2, 'b');
    ok(b4.whitePct === 0 && b4.label === '-M2', 'black mates in 2: ' + JSON.stringify(b4));
}

// ---- 8) premove hint
{
    ok(C.sameBestReply(['e2e4', 'e2e4']) === true && C.sameBestReply(['e2e4', 'd2d4']) === false && C.sameBestReply(['e2e4']) === false && C.sameBestReply(null) === false, 'sameBestReply');
    const h = C.premoveHintText(['Nf3', 'Nc3'], 'O-O');
    ok(h === 'Premove hint: O-O works against both Nf3 and Nc3', 'premoveHintText: ' + h);
    ok(C.premoveHintText(['Nf3'], 'O-O') === '' && C.premoveHintText(['Nf3', 'Nc3'], '') === '', 'needs 2 replies and an answer');
}

// ---- 9) self-test report
{
    const r1 = C.selfTestReport([{name: 'reader', pass: true, detail: 'chess.com'}, {name: 'engines', pass: true}]);
    ok(r1.ok && /^Self-test: PASS/.test(r1.text) && /PASS reader — chess.com/.test(r1.text), 'all pass: ' + JSON.stringify(r1.text));
    const r2 = C.selfTestReport([{name: 'reader', pass: true}, {name: 'engines', pass: false, detail: 'timeout'}]);
    ok(!r2.ok && /^Self-test: FAIL/.test(r2.text) && /FAIL engines — timeout/.test(r2.text), 'one fail: ' + JSON.stringify(r2.text));
    ok(!C.selfTestReport([]).ok, 'empty report is FAIL');
}

// ---- 10) isolated adapters
{
    const broken = {id: 'broken', match: () => true, read() { throw new Error('site changed'); }};
    const good = {id: 'good', match: (h) => h === 'good.example', read: () => ({board: C.START_BOARD.slice()})};
    const gen = {id: 'generic', match: () => true, read: () => ({board: C.START_BOARD.slice()})};
    const r1 = C.runAdapters([broken, good, gen], 'good.example');
    ok(r1.adapter === 'good' && r1.errors.length === 1 && /broken/.test(r1.errors[0]), 'a broken adapter does not break the next one: ' + JSON.stringify(r1.errors));
    const r2 = C.runAdapters([broken, good, gen], 'other.example');
    ok(r2.adapter === 'generic' && r2.errors.length === 1, 'falls back to generic when no site adapter matches');
    const r3 = C.runAdapters([broken, good, gen], 'good.example', {siteAdapters: false});
    ok(r3.adapter === 'generic', 'toggle OFF: generic reader only');
    const r4 = C.runAdapters([broken], 'x', {siteAdapters: false});
    ok(r4.rd === null && r4.errors.length === 0, 'generic missing -> null, no throw');
    ok(Array.isArray(C.SITE_ADAPTERS) && C.SITE_ADAPTERS.length >= 3, 'site adapters are separate modules');
}

// ---- Analysis game extras: coach notes and engine lines (our own words)
{
    const board = C.applyUci(C.START_BOARD, 'f2f3');
    const n1 = C.coachNote({cls: 'blunder', loss: 44.3, move: 'g2g4', best: 'd1h5', board});
    ok(/^This sharply worsens your position\. Try /.test(n1), 'blunder coach note: ' + n1);
    const n2 = C.coachNote({cls: 'best', loss: 0, move: 'e2e4', board: C.START_BOARD});
    ok(/^You found the best move\./.test(n2), 'best coach note: ' + n2);
    ok(C.coachNote(null) === '', 'no ply -> no note');
    ok(C.pvLineText(C.START_BOARD, ['e2e4', 'e7e5', 'g1f3'], 3) === 'e4 e5 Nf3', 'pvLineText: ' + C.pvLineText(C.START_BOARD, ['e2e4', 'e7e5', 'g1f3'], 3));
}

// ---- accuracy blend (spec: weighted arithmetic mean + harmonic mean, Book excluded)
{
    const flat = [50, 50, 50, 50, 50, 50, 50, 50];
    ok(C.volatilityWeight(flat, 3) === 0.5, 'flat win% -> weight floor 0.5');
    const wild = [0, 100, 0, 100, 0, 100, 0, 100, 0, 100];
    ok(C.volatilityWeight(wild, 4) === 12, 'wild win% -> weight capped at 12');
    const ww = [50, 60, 55, 70, 40, 50, 65, 45, 30];
    const moves = [{accuracy: 100, cls: 'best', index: 0}, {accuracy: 80, cls: 'good', index: 1}, {accuracy: 20, cls: 'blunder', index: 2}, {accuracy: 99, cls: 'book', index: 3}];
    const ws = moves.filter((m) => m.cls !== 'book').map((m) => ({a: m.accuracy, w: C.volatilityWeight(ww, m.index)}));
    const weighted = ws.reduce((s2, x) => s2 + x.a * x.w, 0) / ws.reduce((s2, x) => s2 + x.w, 0);
    const harmonic = 3 / (1 / 100 + 1 / 80 + 1 / 20);
    const exp = (weighted + harmonic) / 2;
    const got = C.computeGameAccuracy(moves, ww);
    ok(Math.abs(got - exp) < 1e-9, 'blend = (weighted mean + harmonic mean)/2: ' + got + ' vs ' + exp);
    const noBook = C.computeGameAccuracy(moves.slice(0, 3), ww);
    ok(Math.abs(got - noBook) < 1e-9, 'Book moves are excluded from accuracy');
    ok(C.computeGameAccuracy([{accuracy: null, cls: 'book', index: 0}], ww) === null, 'only Book moves -> no accuracy');
    ok(Math.abs(C.computeGameAccuracy([{accuracy: 90, cls: 'best', index: 0}], ww) - 90) < 1e-9, 'one move -> its accuracy');
    ok(C.computeGameAccuracy([{accuracy: 0, cls: 'blunder', index: 0}, {accuracy: 90, cls: 'best', index: 1}], ww) < 50, 'a zero-accuracy move drives the harmonic mean to 0');
}

// ---- classification rules aligned with the public Expected-Points spec (11 labels kept)
{
    const cls = (o) => C.classifyMove(Object.assign({winBefore: 50, winAfter: 50, playedIsBest: false, secondWin: null, sacrifice: false, afterSpread: null, missedMate: false, missedPunish: false}, o));
    ok(cls({playedIsBest: true}) === 'best' && cls({winAfter: 49.6}) === 'best', 'Best: top choice or ΔE≈0');
    ok(cls({winAfter: 48.0}) === 'excellent' && cls({winAfter: 47.9}) === 'good', 'Excellent <=2, Good <=5');
    ok(cls({winAfter: 44.9}) === 'inaccuracy' && cls({winAfter: 39.9}) === 'mistake' && cls({winAfter: 29.9}) === 'blunder', 'Inaccuracy <=10, Mistake <=20, Blunder >20');
    ok(cls({winBefore: 70, winAfter: 68.5, playedIsBest: true, sacrifice: true}) === 'brilliant', 'Brilliant: sound sacrifice, near-best, not losing, not already winning');
    ok(cls({winBefore: 70, winAfter: 40, playedIsBest: false, sacrifice: true}) !== 'brilliant', 'a losing sacrifice is not Brilliant');
    ok(cls({winBefore: 93, winAfter: 93, playedIsBest: true, sacrifice: true}) !== 'brilliant', 'already completely winning -> not Brilliant');
    ok(cls({playedIsBest: true, secondWin: 40}) === 'great' && cls({playedIsBest: true, secondWin: 45}) === 'best', 'Great: only-move when 2nd best is >=10 win% worse');
    ok(cls({winBefore: 60, winAfter: 52, missedPunish: true}) === 'miss', 'Miss: fails to punish an opponent mistake while keeping a playable eval');
    ok(cls({winBefore: 60, winAfter: 57, missedMate: true}) === 'miss', 'Miss: missed forced mate while still playable');
    ok(cls({winBefore: 60, winAfter: 20, missedMate: true}) === 'blunder', 'mate to lost is still Blunder');
    ok(C.REVIEW_CLASSES.length === 11 && C.REVIEW_CLASSES.includes('tricky'), '11 labels kept');
}

// ---- opening ECO + GPT coach templates
{
    ok(C.openingEco('Italian Rousseau') === 'C50' && C.openingEco('Albin Countergambit') === 'D08' && C.openingEco('Unknown Opening') === '', 'openingEco maps known names');
    const board = C.applyUci(C.START_BOARD, 'f2f3');
    ok(/^A standout move\./.test(C.coachNote({cls: 'brilliant', sacrifice: true, board, move: 'g2g4'})), 'Brilliant coach template');
    ok(/^You found a key move/.test(C.coachNote({cls: 'great', board, move: 'g2g4'})), 'Great coach template');
    ok(/^This allows your opponent to force mate in 3\./.test(C.coachNote({cls: 'blunder', board, move: 'g2g4', oppMate: 3})), 'mate-specific blunder note');
    ok(/^You had a forced mate in 2, starting with /.test(C.coachNote({cls: 'miss', board, move: 'g2g4', best: 'd1h5', hadMate: 2})), 'missed-mate note');
    ok(/^A small slip\./.test(C.coachNote({cls: 'inaccuracy', board, move: 'g2g4', best: 'd1h5'})), 'Inaccuracy coach template');
    ok(/^This makes your position noticeably worse\./.test(C.coachNote({cls: 'mistake', board, move: 'g2g4', best: 'd1h5'})), 'Mistake coach template');
    const how = require('fs').readFileSync(require('path').join(__dirname, '..', 'chess-helper.user.js'), 'utf8');
    for (const line of ['Move labels:', 'Accuracy:', 'Eval bar:', 'Eval graph:', 'Best-move arrow:', 'Opening name:', 'Coach comments:', 'Retry:']) ok(how.indexOf(line) >= 0, 'How to use has: ' + line);
}

// ---- copy feature removed (buttons / helpers gone)
{
    const s = require('fs').readFileSync(require('path').join(__dirname, '..', 'chess-helper.user.js'), 'utf8');
    ok(!/Copy FEN|Copy PGN|Copy report|copyTextToClipboard/.test(s), 'the copy feature is fully removed');
}

setTimeout(() => { console.log('feature tests ' + pass + ' passed ' + fail + ' failed'); process.exit(fail ? 1 : 0); }, 50);
