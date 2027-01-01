import CricketModels from '../models/cricket.models';
import { shufflePlayers } from './game.utils';
import { shuffleTeams } from './doubles';
import { teamsOf } from '../rules/x01';
import { variantOf } from './cricket.variants';

/**
 * A new Cricket game with the players of "game": in the same order, the
 * other way round (switchPlayers) or shuffled (shuffle).
 */
export const cricketRematch = (game, { switchPlayers = false, shuffle = false } = {}) => {
    const players = switchPlayers ? [...game.players].reverse()
        // shuffled in doubles: the teams stay together
        : shuffle ? (teamsOf(game) ? shuffleTeams(game) : shufflePlayers(game.players))
        : [...game.players];
    return {
        ...CricketModels.CricketGameModel,
        isSoloGame: players.length === 1,
        startingScore: game.startingScore,
        variant: variantOf(game),
        // as many legs as the game had
        ...(Number(game.numberOfLegs) > 1 ? { numberOfLegs: Number(game.numberOfLegs) } : {}),
        // the dart animation as the game had it, also when it was switched on or off for everyone
        flyingDarts: game.flyingDarts ?? 'players',
        // doubles stay doubles: the teams follow the new order (a1, b1, a2, b2)
        ...(game.doubles && players.length === 4 ? { doubles: true } : {}),
        numberOfPlayers: players.length,
        players,
        currentPlayerTurn: players[0],
        playerModels: Object.fromEntries(players.map(player => [player, {
            ...CricketModels.CricketPlayerModel,
            score: Number(game.startingScore),
        }])),
    };
};
