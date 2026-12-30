import logger from '../models/logger.model.js';
import db from '../models/db.model.js';
import { favouriteGamesOf, favouritePerGame, favouritesOf, startFavourite } from '../utils/favourites.js';

/**
 * The favourites of the user's player in the selected club, for their
 * dashboard, and starting one again.
 */

const myPlayer = (req) => db.player.findOne({ user: req.user._id, clubs: req.club._id }, '_id').lean();

export const list = async (req, res) => {
    try {
        const player = await myPlayer(req);
        if (!player) return res.json([]);
        // ?per=game: the favourite of every game the player plays (Play again on All games)
        if (req.query.per === 'game') {
            const games = favouritePerGame(await favouriteGamesOf(req.club._id, player._id));
            // the opponents by name, for the card to say whom Play again plays against
            const ids = [...new Set(games.flatMap(game => game.opponents))].filter(id => db.mongoose.isValidObjectId(id));
            const names = new Map((await db.player.find({ _id: { $in: ids } }, 'nickname').lean()).map(entry => [String(entry._id), entry.nickname]));
            return res.json(games.map(game => ({ ...game, opponentNames: game.opponents.map(id => names.get(id) ?? '') })));
        }
        res.json(await favouritesOf(req.club._id, player._id));
    } catch (err) {
        logger.error(err, 'Failed to load the favourites');
        res.status(500).json({ message: 'Could not load the favourites.' });
    }
};

// → { type, kind, id, path }: the new game
export const start = async (req, res) => {
    try {
        const player = await myPlayer(req);
        if (!player) return res.status(403).json({ message: 'You do not play in this club.' });
        res.status(201).json(await startFavourite(req.club, player._id, req.params.id));
    } catch (err) {
        if (err.status) return res.status(err.status).json({ message: err.message });
        logger.error(err, 'Failed to start a favourite');
        res.status(500).json({ message: 'Could not start the game.' });
    }
};
