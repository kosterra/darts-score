import logger from '../models/logger.model.js';
import db from '../models/db.model.js';
import { RULES_TRAININGS } from '../utils/rules.kinds.js';
import { boardCondition } from '../utils/rules.stats.js';
import { hiddenTrainingPlayers } from '../utils/training.privacy.js';

const BOT_ID = 'bot';
const ATC_MODES = ['All', 'Single', 'Double', 'Triple'];

/**
 * The settings of a board key ("attempts:20|darts:9", '' for the default
 * board) as boardOf reads them; null for a key that is not one.
 */
export const settingsOfKey = (key) => {
    if (typeof key !== 'string' || key.length > 200 || !/^[\w.:|-]*$/.test(key)) return null;
    if (!key) return {};
    const entries = key.split('|').map(part => part.split(':'));
    return entries.every(entry => entry.length === 2 && entry[0]) ? Object.fromEntries(entries) : null;
};

/**
 * Which board of every training the cards ask for: ?boards=kind/key,kind/key
 * ({ kind: settings }); kinds left out (or unknown keys) get the default board.
 */
export const boardsOf = (query) => {
    const asked = {};
    for (const entry of String(query ?? '').split(',').slice(0, 50)) {
        const at = entry.indexOf('/');
        if (at < 0) continue;
        const kind = entry.slice(0, at);
        const settings = settingsOfKey(entry.slice(at + 1));
        if (RULES_TRAININGS[kind] && settings) asked[kind] = settings;
    }
    return Object.fromEntries(Object.keys(RULES_TRAININGS).map(kind => [kind, asked[kind] ?? {}]));
};

const holderOf = (entry) => ({ id: String(entry.player?.id ?? ''), nickname: entry.player?.nickname ?? '' });

/**
 * The club's best of every training, for the cards of All trainings, on the
 * board the card shows (?boards, see boardsOf): { rules: { [kind]: { score,
 * player, createdAt } }, atc, bot }. Around the Clock in the mode and scoring
 * asked for (?atc=Double/Time or …/Darts): { scoring, value, player }; the bot:
 * the best average against it. Trainings of players who keep them to
 * themselves stay out, as on the scoreboards. Each holder as { id, nickname,
 * firstname, lastname, profileImg }.
 */
export const getTrainingRecords = async (req, res) => {
    try {
        const club = req.club._id;
        const hidden = await hiddenTrainingPlayers(req);
        const visible = hidden.length ? { 'player.id': { $nin: hidden } } : {};

        const rules = {};
        await Promise.all(Object.entries(boardsOf(req.query.boards)).map(async ([kind, settings]) => {
            const higher = RULES_TRAININGS[kind].higherIsBetter !== false;
            const best = await db.rulesTraining.findOne({ club, kind, ...visible, ...boardCondition(kind, settings) }, 'score player createdAt')
                .sort({ score: higher ? -1 : 1, createdAt: 1 }).lean();
            if (best && Number.isFinite(best.score) && best.score > 0) rules[kind] = { score: best.score, player: holderOf(best), createdAt: best.createdAt };
        }));

        // Around the Clock: the same mode and scoring as the latest attempt on the card
        const [mode, scoring] = String(req.query.atc ?? '').split('/');
        let atc = null;
        if (ATC_MODES.includes(mode)) {
            const darts = scoring === 'Darts';
            const field = darts ? 'darts' : 'timeMs';
            const best = await db.atc.findOne({ club, mode, ...visible, ...(darts ? { scoring: 'Darts' } : { scoring: { $ne: 'Darts' } }), [field]: { $gt: 0 } }, `${field} player createdAt`)
                .sort({ [field]: 1, createdAt: 1 }).lean();
            if (best) atc = { mode, scoring: darts ? 'Darts' : 'Time', value: best[field], player: holderOf(best), createdAt: best.createdAt };
        }

        // the bot: the best average of a finished game against it
        let bot = null;
        const games = await db.x01Training.find({ club, hasWinner: true }, 'players playerModels createdAt').lean();
        for (const game of games) {
            const playerId = (game.players ?? []).find(id => id !== BOT_ID);
            if (!playerId || hidden.includes(String(playerId))) continue;
            const average = Number(game.playerModels?.[playerId]?.averages?.game?.overall ?? 0);
            if (average > 0 && (!bot || average > bot.average)) bot = { average: Math.round(average * 10) / 10, playerId: String(playerId), createdAt: game.createdAt };
        }
        if (bot) {
            const holder = db.mongoose.isValidObjectId(bot.playerId) ? await db.player.findById(bot.playerId, 'nickname').lean() : null;
            bot = { average: bot.average, player: { id: bot.playerId, nickname: holder?.nickname ?? '' }, createdAt: bot.createdAt };
        }

        // who holds each record as they are now: nickname and picture, for the small avatar on the card
        const holders = [...Object.values(rules), atc, bot].filter(Boolean).map(record => record.player);
        const ids = [...new Set(holders.map(holder => holder.id))].filter(id => db.mongoose.isValidObjectId(id));
        const known = new Map((await db.player.find({ _id: { $in: ids } }, 'nickname firstname lastname profileImg').lean()).map(player => [String(player._id), player]));
        for (const holder of holders) {
            const player = known.get(holder.id);
            if (player) Object.assign(holder, { nickname: player.nickname, firstname: player.firstname ?? '', lastname: player.lastname ?? '', profileImg: player.profileImg ?? '' });
        }

        res.json({ rules, atc, bot });
    } catch (err) {
        logger.error(err, 'Failed to work out the training records');
        res.status(500).json({ message: 'The club records could not be loaded.' });
    }
};
