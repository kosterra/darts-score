import logger from '../models/logger.model.js';
import db from '../models/db.model.js';
import { knownInClub } from '../models/player.model.js';
import { clubGamesFilter } from '../utils/club.games.js';

// the games of every type; the rules engine's by their kind
const GAME_TYPES = [
    { type: 'x01', model: () => db.x01 },
    { type: 'cricket', model: () => db.cricket },
    { type: 'elimination', model: () => db.elimination },
    { type: 'clock', model: () => db.clock },
    { type: 'rules', model: () => db.rulesGame },
];

/**
 * Who leads each game of the club, from the finished games as
 * [{ type, kind, players, winners }]: the member with the most wins (then
 * the fewer games, then the one first in the list), as the leaderboards count
 * them: a game alone is no win and does not count. { [game]: { player, wins,
 * games } }, the rules games by their kind; games nobody has won are left out.
 */
export const leadersFrom = (games, memberIds) => {
    const tally = new Map();
    for (const game of games) {
        const key = game.type === 'rules' ? game.kind : game.type;
        if (!key || (game.players ?? []).length < 2) continue;
        if (!tally.has(key)) tally.set(key, new Map());
        const counts = tally.get(key);
        const winners = new Set((game.winners ?? []).map(String));
        for (const player of game.players.map(String)) {
            if (!memberIds.has(player)) continue;
            const entry = counts.get(player) ?? { player, wins: 0, games: 0 };
            entry.games += 1;
            if (winners.has(player)) entry.wins += 1;
            counts.set(player, entry);
        }
    }
    const leaders = {};
    for (const [key, counts] of tally) {
        const best = [...counts.values()].filter(entry => entry.wins > 0)
            .sort((a, b) => b.wins - a.wins || a.games - b.games)[0];
        if (best) leaders[key] = best;
    }
    return leaders;
};

// the finished ranked games of a type with only who played and who won (not the whole game)
const finishedGames = (type, model, club) => model().aggregate([
    { $match: { ...clubGamesFilter(club), hasWinner: true, friendly: { $ne: true }, 'players.1': { $exists: true } } },
    { $project: {
        _id: 0, kind: 1, players: 1,
        winners: { $map: {
            input: { $filter: { input: { $objectToArray: { $ifNull: ['$playerModels', {}] } }, cond: { $eq: ['$$this.v.hasWonGame', true] } } },
            in: '$$this.k',
        } },
    } },
]).then(games => games.map(game => ({ ...game, type })));

/**
 * The club's leader in every game, for the cards of All games: the member
 * with the most wins, without friendly games and games alone, as the
 * leaderboards. { leaders: { [game]: { wins, games, player: { id, nickname,
 * firstname, lastname, profileImg } } } }.
 */
export const getGameLeaders = async (req, res) => {
    try {
        const club = req.club._id;
        const [members, ...byType] = await Promise.all([
            // former members too, as on the leaderboards; guests do not lead
            db.player.find({ ...knownInClub(club), guest: { $ne: true } }, 'nickname firstname lastname profileImg').lean(),
            ...GAME_TYPES.map(({ type, model }) => finishedGames(type, model, club)),
        ]);
        const known = new Map(members.map(player => [String(player._id), player]));
        const leaders = leadersFrom(byType.flat(), new Set(known.keys()));
        for (const leader of Object.values(leaders)) {
            const player = known.get(leader.player);
            leader.player = { id: leader.player, nickname: player.nickname, firstname: player.firstname ?? '', lastname: player.lastname ?? '', profileImg: player.profileImg ?? '' };
        }
        res.json({ leaders });
    } catch (err) {
        logger.error(err, 'Failed to work out the game leaders');
        res.status(500).json({ message: 'The club leaders could not be loaded.' });
    }
};
