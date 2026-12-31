import logger from '../models/logger.model.js';
import { noteDeleted, noteFairPlay, checkLater } from '../utils/spam.guard.js';
import db from '../models/db.model.js';
import { hiddenTrainingPlayers, mayDeleteTrainingOf, seesTrainingsOf } from '../utils/training.privacy.js';
import { answerOf, storedOf } from '../utils/game.view.js';
import { checkPracticeGoals } from '../utils/practice.goals.js';
import { levelFilterOf, withPlayLevels } from '../utils/play.levels.js';

// the bot is no player of the club: it only lives in its trainings
export const BOT_ID = 'bot';
const Training = db.x01Training;

const humanOf = (players = []) => players.find(id => id !== BOT_ID);

// the player of a training, if it is in the club: player or a response sent. Like
// games, anyone of the club may start one for any of its players (e.g. a child on
// a parent's phone)
const loadPlayer = async (req, res, playerId) => {
    if (!db.mongoose.isValidObjectId(playerId)) {
        res.status(422).json({ errors: ['Choose a player of the club.'] });
        return null;
    }
    const player = await db.player.findOne({ _id: playerId, clubs: req.club._id });
    if (!player) {
        res.status(422).json({ errors: ['Choose a player of the club.'] });
        return null;
    }
    return player;
};

// how strong the bot plays, as the app worked it out from the player's statistics
const botOf = (bot = {}) => ({
    average: Math.min(130, Math.max(5, Number(bot.average) || 30)),
    checkoutRate: bot.checkoutRate == null ? null : Math.min(1, Math.max(0, Number(bot.checkoutRate) || 0)),
    basis: String(bot.basis ?? '').slice(0, 200),
});

const validPlayers = (players) => Array.isArray(players) && players.length === 2 && players.includes(BOT_ID) && humanOf(players);

/**
 * Starts an X01 training against the bot: the game of the X01 setup with the
 * players [player, 'bot'] (in either order) and the bot's strength.
 */
export const create = async (req, res) => {
    if (!validPlayers(req.body.players)) return res.status(422).json({ errors: ['A training is one player against the bot.'] });
    const player = await loadPlayer(req, res, humanOf(req.body.players));
    if (!player) return;
    try {
        const training = await Training.create({ ...withPlayLevels('x01Training', storedOf('x01training', req.body)), club: req.club._id, bot: botOf(req.body.bot) });
        logger.info(`${req.user.email} started an X01 training against the bot as "${player.nickname}"`);
        res.status(201).json(answerOf('x01training', training));
    } catch (err) {
        logger.error(err, 'Failed to start an X01 training');
        res.status(500).json({ message: 'The training could not be started.' });
    }
};

export const findOne = async (req, res) => {
    if (!db.mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Not found.' });
    const training = await Training.findOne({ _id: req.params.id, club: req.club._id });
    // a player who keeps their trainings to themselves: not for the others
    if (!training || !(await seesTrainingsOf(req, humanOf(training.players)))) return res.status(404).json({ message: 'Not found.' });
    res.json(answerOf('x01training', training));
};

/**
 * Trainings with the player who trained, as the lists show them: player
 * { id, nickname, firstname, lastname, profileImg, user }.
 */
export const withHumans = async (trainings) => {
    const ids = [...new Set(trainings.map(training => humanOf(training.players)))].filter(id => db.mongoose.isValidObjectId(id));
    const players = new Map((await db.player.find({ _id: { $in: ids } }, 'nickname firstname lastname profileImg user').lean())
        .map(({ _id, ...player }) => [String(_id), { id: String(_id), ...player, user: player.user ? String(player.user) : null }]));
    return trainings.map(training => {
        const plain = typeof training.toJSON === 'function' ? training.toJSON() : training;
        const id = humanOf(plain.players);
        return { ...plain, player: players.get(id) ?? { id, nickname: 'Deleted player' } };
    });
};

// after every visit, like a game; only within the club, and the players and the bot stay.
// Like the games it is a plain update: the app sends back the whole training, with
// fields of the database (version, timestamps) that must not be written back
export const update = async (req, res) => {
    if (!db.mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Not found.' });
    const training = await Training.findOne({ _id: req.params.id, club: req.club._id }, 'players bot hasWinner');
    if (!training) return res.status(404).json({ message: 'Not found.' });
    const player = await loadPlayer(req, res, humanOf(training.players));
    if (!player) return;
    // eslint-disable-next-line no-unused-vars
    const { players, bot, club, _id, id, __v, createdAt, updatedAt, ...sent } = req.body;
    // the results follow from the visits, worked out here; the players stay
    // eslint-disable-next-line no-unused-vars
    const { players: same, ...changes } = withPlayLevels('x01Training', storedOf('x01training', { ...sent, players: training.players }));
    try {
        // a finished training sent again keeps the time it was finished (for the weekly goals)
        const finishedBefore = Boolean(training.hasWinner) && Boolean(changes.hasWinner);
        const saved = await Training.findOneAndUpdate({ _id: training._id }, { $set: changes }, { returnDocument: 'after', timestamps: !finishedBefore });
        if (saved?.hasWinner) {
            checkLater(() => noteFairPlay(req.club._id, 'x01training', saved));
            // a finished training counts for the player's weekly goals
            if (player.user && !player.guest) await checkPracticeGoals(player.user, { training: 'bot' });
        }
        res.json(answerOf('x01training', saved));
    } catch (err) {
        logger.error(err, `Failed to save the X01 training ${req.params.id}`);
        res.status(500).json({ message: 'The training could not be saved.' });
    }
};

/**
 * The trainings of the club, newest first, with who trained: of one player
 * (?player=id, the last 50) or of everyone. Players who keep their trainings
 * to themselves are left out for the others.
 */
export const findByPlayer = async (req, res) => {
    const hidden = await hiddenTrainingPlayers(req);
    const playerId = String(req.query.player ?? '');
    // ?level: only those played at that level
    const level = levelFilterOf(req.query);
    if (playerId) {
        if (!db.mongoose.isValidObjectId(playerId) || hidden.includes(playerId)) return res.json([]);
        const trainings = await Training.find({ ...level, club: req.club._id, players: playerId }).sort({ createdAt: -1 }).limit(50);
        return res.json(await withHumans(trainings));
    }
    const trainings = await Training.find({ ...level, club: req.club._id, ...(hidden.length && { players: { $nin: hidden } }) }).sort({ createdAt: -1 });
    res.json(await withHumans(trainings));
};

/**
 * The player's wins against the bot besides this training, for the card of a
 * win: { wins, best } (best: the highest average of a bot beaten, null without
 * a win). All of the player's trainings in the club count, not only the newest.
 */
export const botWins = async (req, res) => {
    if (!db.mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Not found.' });
    const training = await Training.findOne({ _id: req.params.id, club: req.club._id }, 'players');
    const playerId = training && humanOf(training.players);
    if (!playerId || !db.mongoose.isValidObjectId(playerId) || !(await seesTrainingsOf(req, playerId))) return res.status(404).json({ message: 'Not found.' });
    const won = { club: req.club._id, players: playerId, _id: { $ne: training._id }, hasWinner: true, [`playerModels.${playerId}.hasWonGame`]: true };
    const [wins, strongest] = await Promise.all([
        Training.countDocuments(won),
        Training.findOne(won, 'bot.average').sort({ 'bot.average': -1 }).lean(),
    ]);
    res.json({ wins, best: wins ? Number(strongest?.bot?.average) || 0 : null });
};

export const remove = async (req, res) => {
    if (!db.mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Not found.' });
    const training = await Training.findOne({ _id: req.params.id, club: req.club._id });
    if (!training) return res.status(404).json({ message: 'Not found.' });
    // deleting is for the player themselves and the club admins
    if (!(await mayDeleteTrainingOf(req, humanOf(training.players)))) {
        return res.status(403).json({ message: 'Only the player or a club admin can delete a training.' });
    }
    await training.deleteOne();
    checkLater(() => noteDeleted(req, 'training'));
    res.json({ message: 'Deleted.' });
};
