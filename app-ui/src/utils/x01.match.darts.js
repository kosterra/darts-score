import { dartPoints, isBust, newX01State, nextLegWinsMatch, outModeOf, x01SettingsOf, x01Visit } from '../rules/x01';
import { checkoutRoutes } from './checkout.routes';

// one leg (and in sets one set) from the match: the next leg won wins it (also with two clear legs)
export const onTheBrinkOfMatch = (game, playerId) => nextLegWinsMatch(game, playerId);

// a finish of one dart (D20, the bull …) by the player's out mode
const oneDartFinish = (left, outMode) => checkoutRoutes(left, { dartsLeft: 1, outMode }).length > 0;

/**
 * The match darts among the darts of a visit: each dart thrown with a finish
 * of one dart left that would win the match. game: the game before the visit
 * (playerModels as they were); darts as entered. Stops at a bust or a finish.
 */
export const matchDartsInVisit = (game, playerId, darts) => {
    const model = game.playerModels?.[playerId];
    if (!model || !onTheBrinkOfMatch(game, playerId)) return 0;
    const outMode = outModeOf(game, playerId);
    const thrown = [];
    let left = model.score;
    let count = 0;
    for (const dart of darts.filter(entry => entry != null && String(entry).trim() !== '')) {
        if (oneDartFinish(left, outMode)) count += 1;
        thrown.push(String(dart));
        left -= dartPoints(String(dart), game.bull);
        if (left <= 0 || isBust(left, thrown, outMode)) break;
    }
    return count;
};

const known = new WeakMap();

/**
 * How many match darts every player threw in the game, from its visits
 * replayed one by one: { [playerId]: count }. null for a game without its
 * visits (from an older version of the app).
 */
export const matchDartsOf = (game) => {
    if (!game?.visits?.length || !game.players?.length) return null;
    if (known.has(game)) return known.get(game);
    const state = newX01State(x01SettingsOf(game), game.players);
    const counts = Object.fromEntries(game.players.map(id => [id, 0]));
    for (const visit of game.visits) {
        if (state.hasWinner) break;
        const id = state.currentPlayerTurn;
        counts[id] += matchDartsInVisit(state, id, visit.darts ?? []);
        x01Visit(state, visit.darts ?? []);
    }
    known.set(game, counts);
    return counts;
};
