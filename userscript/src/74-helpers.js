    // ====================================================================== exact Auto move timing and small helpers
    /**
     * How long the Auto move still has to wait. The delay the person chose is the exact time from the moment the new position
     * appeared on the board (so it includes the search and the board check, never more): no random or Human-Like extra wait.
     */
    function autoWaitMs(delayMs, elapsedMs) {
        const d = Math.max(0, Number(delayMs) || 0);
        const e = Math.max(0, Number(elapsedMs) || 0);
        return Math.max(0, Math.round(d - e));
    }
    /** The engine search budget that fits inside the chosen Auto move delay (0 = no cap). */
    function autoThinkBudget(delayMs, elapsedMs) {
        const d = Number(delayMs) || 0;
        if (!(d > 0)) return 0;
        return Math.max(60, Math.round(d - Math.max(0, Number(elapsedMs) || 0)) - 30);
    }
    /** The number typed in the T: box: "T:123", "123", "troll 123" -> 1..10000; blank or anything else -> 0 (auto). */
    function parseTrollPick(text) {
        const m = /^\s*(?:t\s*:?\s*|troll\s*:?\s*)?(\d{1,5})\s*$/i.exec(String(text || ''));
        const n = m ? parseInt(m[1], 10) : 0;
        return n >= 1 && n <= 10000 ? n : 0;
    }
