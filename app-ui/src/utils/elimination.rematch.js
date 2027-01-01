import EliminationModels from '../models/elimination.models';
import { shufflePlayers } from './game.utils';
import { shuffleTeams } from './doubles';
import { teamsOf } from '../rules/x01';

/**
 * A new Elimination game with the settings and players of "game": in the
 * same order, the other way round (switchPlayers) or shuffled (shuffle).
 */
export const eliminationRematch = (game, { switchPlayers = false, shuffle = false } = {}) => {
    const players = switchPlayers ? [...game.players].reverse()
        // shuffled in doubles: the teams stay together
        : shuffle ? (teamsOf(game) ? shuffleTeams(game) : shufflePlayers(game.players))
        : [...game.players];
    return {
        ...EliminationModels.EliminationModel,
        targetScore: game.targetScore,
        gameInMode: game.gameInMode,
        gameOutMode: game.gameOutMode,
        // as many legs as the game had
        ...(Number(game.numberOfLegs) > 1 ? { numberOfLegs: Number(game.numberOfLegs) } : {}),
        flyingDarts: game.flyingDarts ?? 'players',
        // doubles stay doubles: the teams follow the new order (a1, b1, a2, b2)
        ...(game.doubles && players.length === 4 ? { doubles: true } : {}),
        numberOfPlayers: players.length,
        isSoloGame: players.length === 1,
        players,
        startingPlayer: players[0],
        currentPlayerTurn: players[0],
        playerModels: Object.fromEntries(players.map(player => [player, { ...EliminationModels.EliminationPlayerModel }])),
    };
};
