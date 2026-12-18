
    // ====================================================================== the rating of one move (the icon next to the piece)
    const REVIEW_CLASSES = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];
    const REVIEW_LABELS = {brilliant: 'Brilliant', great: 'Great move', best: 'Best', excellent: 'Excellent', good: 'Good', book: 'Book', inaccuracy: 'Inaccuracy', mistake: 'Mistake', miss: 'Miss', blunder: 'Blunder'};
    /** The colours of the review icons (the same ones chess.com uses) and of the three move colours on the board. */
    const REVIEW_COLORS = {brilliant: '#1baca6', great: '#5c8bb0', best: '#81b64c', excellent: '#96bc4b', good: '#96af8b', book: '#a88865', inaccuracy: '#f7c631', mistake: '#ffa459', miss: '#ff7769', blunder: '#fa412d'};
    const MOVE_COLORS = {best: '#22a7ff', mid: '#f5c518', worst: '#ff4d5e'};
    const REVIEW_MARKS = {brilliant: '!!', great: '!', best: '★', excellent: '👍', good: '✓', book: '📖', inaccuracy: '?!', mistake: '?', miss: '✕', blunder: '??'};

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
