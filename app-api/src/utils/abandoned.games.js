import db from '../models/db.model.js';
import logger from '../models/logger.model.js';
import { removeWithBadges } from './badge.service.js';
import { boardGameDeleted } from './boards.js';

/**
 * Games left running are deleted on their own: KEEP_DAYS days after their last change; Up next on the
 * dashboard says in how many days from the start. A game already older when the rule came in (the
 * setting SINCE_KEY, noted at the first run) still gets WARN_DAYS days. Matches of a tournament or a league are not deleted: their admins decide.
 * The trainings kept on a device follow the same days (app-ui utils/unfinished.trainings.js).
 */
export const KEEP_DAYS = 30;
export const WARN_DAYS = 10;
const DAY = 24 * 60 * 60 * 1000;
const SINCE_KEY = 'autoDeleteSince';

// when the rule came in: noted the first time it is asked for
export const deletionSince = async (now = new Date()) => {
    const found = await db.setting.findOne({ key: SINCE_KEY }).lean();
    if (found?.value?.at) return new Date(found.value.at);
    await db.setting.updateOne({ key: SINCE_KEY }, { $setOnInsert: { value: { at: now.toISOString() } } }, { upsert: true });
    const noted = await db.setting.findOne({ key: SINCE_KEY }).lean();
    return new Date(noted?.value?.at ?? now);
};

// a competition's match is never deleted on its own
export const deletesOnItsOwn = (game) => Boolean(game.gameIsRunning) && !game.hasWinner && !game.tournament?.id && !game.league?.id;

// when a running game goes: KEEP_DAYS after its last change, WARN_DAYS after the rule came in at the earliest
export const deletesAt = (game, since) => {
    if (!deletesOnItsOwn(game)) return null;
    return new Date(Math.max(new Date(game.updatedAt).getTime() + KEEP_DAYS * DAY, new Date(since).getTime() + WARN_DAYS * DAY));
};

/**
 * Deletes the running games whose day has come, as a club admin's delete would (the badges earned in
 * them go too, a board frees its match, open deletion requests are closed). models: [{ type, model }].
 * Answers how many went.
 */
export const deleteAbandonedGames = async (models, now = new Date()) => {
    const since = await deletionSince(now);
    // nothing can be due before the rule had its WARN_DAYS days
    if (now.getTime() < since.getTime() + WARN_DAYS * DAY) return 0;
    let deleted = 0;
    for (const { type, model } of models) {
        const games = await model().find({
            gameIsRunning: true,
            updatedAt: { $lt: new Date(now.getTime() - KEEP_DAYS * DAY) },
            'tournament.id': null,
            'league.id': null,
        });
        for (const game of games) {
            if (!deletesOnItsOwn(game) || deletesAt(game, since) > now) continue;
            try {
                await removeWithBadges(model().modelName, game);
                await boardGameDeleted(game);
                await db.deletionRequest.updateMany({ game: String(game._id), status: 'open' }, { status: 'deleted', decidedByName: 'Legmate', decidedAt: now });
                deleted += 1;
            } catch (err) {
                logger.error(err, `Failed to delete the abandoned ${type} game id=${game._id}`);
            }
        }
    }
    if (deleted) logger.info(`Deleted ${deleted} games left running for ${KEEP_DAYS} days`);
    return deleted;
};
