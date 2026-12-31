import { useEffect } from 'react';

// how many live screens are open (a game and its board may both say so)
let open = 0;

/**
 * Marks the page while a game or a training is being played (html.is-playing):
 * on a phone the tab bar steps aside, so the board, the keypad and their bars
 * get the whole height. Used by the live headers of the games and trainings;
 * active false once it is over, so the bar is back on the result.
 */
const usePlaying = (active = true) => {
    useEffect(() => {
        if (!active) return undefined;
        open += 1;
        document.documentElement.classList.add('is-playing');
        return () => {
            open -= 1;
            if (open <= 0) {
                open = 0;
                document.documentElement.classList.remove('is-playing');
            }
        };
    }, [active]);
};

export default usePlaying;
