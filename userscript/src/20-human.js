
    // ====================================================================== Human-Like and "Type your elo" (a port of the app's HumanLike / Strength)
    const Rng = {
        gauss(rnd) {
            let u = 0, v = 0;
            while (u === 0) u = rnd();
            while (v === 0) v = rnd();
            return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
        }
    };
    const MATE_SCORE = 30000;
    const ACC = {TARGET: 77.5, LOW: 70, HIGH: 85, DEFAULT_ELO: 1500, ELO_MIN: 100, ELO_MAX: 3000, ELO_FULL: 2700};

    /** The score of an engine line in centipawns from the mover's view; a mate counts as +-(30000 - moves). */
    function lineScore(l) {
        if (l.mate !== null && l.mate !== undefined) return l.mate > 0 ? MATE_SCORE - l.mate : -MATE_SCORE + Math.abs(l.mate);
        return l.cp === null || l.cp === undefined ? 0 : l.cp;
    }

    /** Lichess win chance (0..100) of a score in centipawns. */
    function winPct(cp) {
        const c = Math.max(-1500, Math.min(1500, cp));
        return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
    }

    /** Lichess accuracy (0..100) of a move that lost this many points of win chance. */
    function moveAccuracy(winLoss) {
        const a = 103.1668 * Math.exp(-0.04354 * Math.max(0, winLoss)) - 3.1669;
        return Math.max(0, Math.min(100, a));
    }

    function clampElo(e) {
        return Math.max(ACC.ELO_MIN, Math.min(ACC.ELO_MAX, e));
    }

    /** The noise (centipawns) the typed elo adds to every move's score. */
    function sigmaOf(elo) {
        if (elo >= ACC.ELO_FULL) return 0;
        return 12 + 380 * Math.exp(-(elo - 400) / 520.0);
    }

    function randomChance(elo) {
        if (elo >= 1000) return 0;
        return Math.max(0, (1000 - elo) / 600.0 * 0.30);
    }

    function lossCap(elo) {
        if (elo <= 600) return 75;
        if (elo >= 2600) return 24;
        const t = [[600, 75], [1000, 62], [1400, 48], [1800, 38], [2200, 30], [2600, 24]];
        for (let i = 1; i < t.length; i++) {
            if (elo <= t[i][0]) {
                const f = (elo - t[i - 1][0]) / (t[i][0] - t[i - 1][0]);
                return t[i - 1][1] + f * (t[i][1] - t[i - 1][1]);
            }
        }
        return 24;
    }

    function blurOf(elo) {
        return Math.max(0.5, sigmaOf(Math.min(elo, ACC.ELO_FULL)) / 22.0);
    }

    /** Remembers the accuracy of the moves chosen so far in this game. */
    class Meter {
        constructor() {
            this.reset();
        }

        reset() {
            this.sum = 0;
            this.n = 0;
        }

        add(a) {
            this.sum += a;
            this.n++;
        }

        mean() {
            return this.n === 0 ? ACC.TARGET : this.sum / this.n;
        }
    }

    /**
     * "Type your elo" alone (Human-Like OFF): a noisy pick, the lower the elo the bigger the noise.
     * @param cands [{move, cp, mate}] best first
     * @returns index into cands
     */
    function strengthPick(cands, elo, rnd) {
        const n = cands.length;
        if (n <= 1 || elo >= ACC.ELO_FULL) return 0;
        const sc = cands.map(lineScore);
        if (sc[0] >= MATE_SCORE - 1) return 0;                          // a mate in one is always played
        const rc = randomChance(elo);
        if (rc > 0 && rnd() < rc) {
            const i = Math.floor(rnd() * n);
            if (sc[i] > -MATE_SCORE + 200) return i;
        }
        const sg = sigmaOf(elo), cap = elo < 1600 ? 1500 : 3000;
        let best = 0, bestV = -1e18;
        for (let i = 0; i < n; i++) {
            const s = Math.max(-cap, Math.min(cap, sc[i]));
            const v = s + Rng.gauss(rnd) * sg;
            if (v > bestV) {
                bestV = v;
                best = i;
            }
        }
        return best;
    }

    function expectedAcc(ok, seen, prior, acc, t) {
        let s = 0, a = 0;
        for (let i = 0; i < ok.length; i++) {
            if (!ok[i]) continue;
            const w = prior[i] * Math.exp(-seen[i] / t);
            s += w;
            a += w * acc[i];
        }
        return s <= 0 ? 100 : a / s;
    }

    /**
     * Human-Like: picks a move that a person of this elo could play, and keeps the accuracy of the whole game between 70 and 85 %.
     * @param board  the 64-character board (to know captures and checks)
     * @param cands  [{move, cp, mate}] best first (the engine's MultiPV lines)
     * @param elo    the typed elo (0 = none typed: the default profile is used)
     * @param meter  accuracy of this game so far (read only here)
     * @param boost  optional function(move) -> factor that makes a move more likely (Aggressive uses it)
     * @returns {index, accuracy}
     */
    function humanPick(board, cands, elo, meter, rnd, boost) {
        const n = cands.length;
        if (n <= 1) return {index: 0, accuracy: 100};
        const e = elo <= 0 ? ACC.DEFAULT_ELO : clampElo(elo);
        const sc = cands.map(lineScore);
        if (sc[0] >= MATE_SCORE - 1) return {index: 0, accuracy: 100};
        const best = winPct(sc[0]);
        const loss = [], acc = [], seen = [], prior = [], ok = [];
        let cap = lossCap(e);
        const bl = blurOf(e);
        const over = meter.n >= 3 ? meter.mean() - ACC.TARGET : 0;
        if (over > 6) cap = Math.min(85, cap * (1 + over / 20));          // far above the band (a won game): even a strong player has to let some of it go
        let okCount = 0;
        for (let i = 0; i < n; i++) {
            loss[i] = Math.max(0, best - winPct(sc[i]));
            acc[i] = moveAccuracy(loss[i]);
            ok[i] = i === 0 || (loss[i] <= cap && sc[i] > -MATE_SCORE + 200);
            if (ok[i]) okCount++;
            seen[i] = Math.max(0, loss[i] + (i === 0 ? 0 : Rng.gauss(rnd) * bl));
            prior[i] = naturalness(board, cands[i].move) * (boost ? boost(cands[i].move) : 1);
        }
        if (okCount < 2) return {index: 0, accuracy: acc[0]};
        const gain = Math.min(8.0, 0.15 * meter.n);
        let steer = ACC.TARGET + gain * (ACC.TARGET - meter.mean());          // behind the target: play more accurately
        steer = Math.max(52, Math.min(99.5, steer));
        let lo = Math.log(0.25), hi = Math.log(600), t;
        const hiE = expectedAcc(ok, seen, prior, acc, Math.exp(lo));
        const loE = expectedAcc(ok, seen, prior, acc, Math.exp(hi));
        if (steer >= hiE) t = Math.exp(lo);
        else if (steer <= loE) t = Math.exp(hi);
        else {
            for (let k = 0; k < 40; k++) {
                const mid = (lo + hi) / 2;
                if (expectedAcc(ok, seen, prior, acc, Math.exp(mid)) > steer) lo = mid;
                else hi = mid;
            }
            t = Math.exp((lo + hi) / 2);
        }
        let total = 0;
        const w = [];
        for (let i = 0; i < n; i++) {
            w[i] = ok[i] ? prior[i] * Math.exp(-seen[i] / t) : 0;
            total += w[i];
        }
        let pick = 0;
        if (total > 0) {
            let x = rnd() * total;
            for (let i = 0; i < n; i++) {
                x -= w[i];
                if (x <= 0 && w[i] > 0) {
                    pick = i;
                    break;
                }
            }
        }
        return {index: pick, accuracy: acc[pick]};
    }

