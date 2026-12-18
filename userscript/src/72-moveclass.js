
    // ====================================================================== the rating of one move (the icon next to the piece)
    const REVIEW_CLASSES = ['brilliant', 'great', 'tricky', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];
    const REVIEW_LABELS = {brilliant: 'Brilliant', great: 'Great move', tricky: 'Tricky', best: 'Best', excellent: 'Excellent', good: 'Good', book: 'Book', inaccuracy: 'Inaccuracy', mistake: 'Mistake', miss: 'Miss', blunder: 'Blunder'};
    /** The colours of the review icons (the same ones chess.com uses) and of the three move colours on the board. */
    const REVIEW_COLORS = {brilliant: '#1baca6', great: '#5c8bb0', tricky: '#7b61e8', best: '#81b64c', excellent: '#96bc4b', good: '#96af8b', book: '#a88865', inaccuracy: '#f7c631', mistake: '#ffa459', miss: '#ff7769', blunder: '#fa412d'};
    const MOVE_COLORS = {best: '#22a7ff', mid: '#f5c518', worst: '#ff4d5e'};
    const REVIEW_MARKS = {brilliant: '!!', great: '!', tricky: '!?', best: '★', excellent: '👍', good: '✓', book: '📖', inaccuracy: '?!', mistake: '?', miss: '✕', blunder: '??'};

    /**
     * Rates one move.
     * @param i {winBefore, winAfter (both for the side that moved), playedIsBest, secondWin (win chance of the 2nd best move or null), sacrifice (bool)}
     */
    function classifyMove(i) {
        const loss = Math.max(0, i.winBefore - i.winAfter);
        // chess.com rates a move by the expected points it gives away: Best 0, Excellent up to 0.02, Good up to 0.05, Inaccuracy up to 0.10, Mistake up to 0.20, Blunder more.
        // The win chance here is in percent, so the limits are 2, 5, 10 and 20. (Their expected-points curve itself is not published: this one is an approximation.)
        if (i.playedIsBest || loss <= 0.05) {
            if (i.sacrifice && i.winAfter >= 45 && i.winBefore < 92) return 'brilliant';
            if (i.secondWin !== null && i.secondWin !== undefined && i.winBefore - i.secondWin >= 15 && i.winBefore < 97) return 'great';
            return 'best';
        }
        if (loss <= 2) return 'excellent';
        if (loss <= 5) return 'good';
        if (loss <= 10) return 'inaccuracy';
        if (loss > 20) return 'blunder';
        return i.winBefore >= 65 ? 'miss' : 'mistake';
    }

    // ---------------------------------------------------------------------- "Tricky": a good or inaccurate move that puts the opponent in a hard spot
    /**
     * chess.com (help page "How are moves classified"): a Tricky move is "a Good move or an Inaccuracy that puts your opponent in a hard spot": a sacrifice or a tactical
     * threat (a fork, a checkmate threat) that most players would not play, and not a retreat or a simple recapture. chess.com does not publish how it measures this, so the
     * script uses its own tests, all of them made with the engine:
     *   - the move is rated Good or Inaccuracy,
     *   - it is not a quiet retreat and not a simple recapture,
     *   - it is a sacrifice (it gives away material that is not won back at once) OR a threat (if the opponent passed, the mover would gain at least 10 % win chance: the Mistake limit of chess.com),
     *   - the opponent is in a hard spot: he has only one reply that keeps the game (the second best reply is at least 10 % worse for him, so it would be a Mistake).
     * @param i {cls, retreat, recapture, sacrifice (bool), threat (percent points or null), hardSpot (percent points between his best and second best reply, or null)}
     */
    function isTricky(i) {
        if (i.cls !== 'good' && i.cls !== 'inaccuracy') return false;
        if (i.retreat || i.recapture) return false;
        const tactic = !!i.sacrifice || (i.threat !== null && i.threat !== undefined && i.threat >= 10);
        const hard = i.hardSpot !== null && i.hardSpot !== undefined && i.hardSpot >= 10;
        return tactic && hard;
    }
    /** A quiet move of a piece back towards its own side without a capture or a check. */
    function isRetreat(board, uci, mover) {
        const mv = parseUci(uci);
        if (!mv || board[mv.from] === '.' || board[mv.from].toLowerCase() === 'p') return false;
        if (board[mv.to] !== '.' || givesCheck(board, uci)) return false;
        return mover === 'w' ? rankOf(mv.to) < rankOf(mv.from) : rankOf(mv.to) > rankOf(mv.from);
    }
    /** The move takes back on the square where the opponent has just taken. */
    function isRecapture(prevBoard, prevUci, board, uci) {
        const a = prevUci ? parseUci(prevUci) : null, b = parseUci(uci);
        return !!(a && b && prevBoard[a.to] !== '.' && b.to === a.to && board[b.to] !== '.');
    }
    /** The position after the move with the mover to move again (a "null move"): what would he threaten? Not possible when the opponent is in check. */
    function nullThreatFen(fenAfter, mover) {
        const f = String(fenAfter).split(' ');
        if (f.length < 4) return null;
        f[1] = mover;
        f[3] = '-';
        return f.join(' ');
    }
