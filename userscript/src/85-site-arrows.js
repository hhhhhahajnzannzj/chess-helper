    // ====================================================================== the site's own arrows (the green hint arrow of chess.com, the shapes of Lichess)
    const siteArrows = (() => {
        const css = 'wc-chess-board .arrows,wc-chess-board svg.arrows,wc-chess-board [class*="arrow" i],chess-board .arrows,.board .arrows,svg.arrows{display:none !important}';
        let node = null;
        return {
            set(on) {
                if (on && !node) {
                    node = document.createElement('style');
                    node.setAttribute('data-chh', 'hide-arrows');
                    node.textContent = css;
                    (document.head || document.documentElement).appendChild(node);
                } else if (!on && node) {
                    node.remove();
                    node = null;
                }
            },
            on: () => !!node
        };
    })();

