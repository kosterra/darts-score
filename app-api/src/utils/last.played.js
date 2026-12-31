import { RULES_GAMES } from './rules.kinds.js';

// the newest start of a list of games, oldest first as the profile loads them; null for none
const newest = (games) => games.at(-1)?.createdAt ?? null;

/**
 * When a player last played each kind of game (the start of the newest
 * finished game), for the cards of All games: { x01, cricket, elimination,
 * clock, rules: { [kind]: date } }, null (or no entry) for a kind never played.
 * The games come oldest first.
 */
export const lastPlayed = ({ x01Games = [], cricketGames = [], eliminationGames = [], clockGames = [], rulesGames = [] }) => {
    const rules = {};
    for (const game of rulesGames) {
        if (RULES_GAMES[game.kind]) rules[game.kind] = game.createdAt;
    }
    return {
        x01: newest(x01Games),
        cricket: newest(cricketGames),
        elimination: newest(eliminationGames),
        clock: newest(clockGames),
        rules,
    };
};
