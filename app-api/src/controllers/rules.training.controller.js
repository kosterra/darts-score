import logger from '../models/logger.model.js';
import db from '../models/db.model.js';
import { syncPlayerBadges } from '../utils/badge.service.js';
import { clubBadgeView, syncClubAfterTraining } from '../utils/club.badge.service.js';
import { noteCreated, noteDeleted, noteFairPlay, checkLater } from '../utils/spam.guard.js';
import { hiddenTrainingPlayers, mayDeleteTrainingOf } from '../utils/training.privacy.js';
import { RULES_TRAININGS } from '../utils/rules.kinds.js';
import { withPlayers } from './atc.controller.js';
import { boardLabels, trainingOf } from '../rules/trainings.js';
import { replayTraining } from '../rules/engine.js';
import { levelFilterOf, withPlayLevels } from '../utils/play.levels.js';
import { noteTrainingRecords } from '../utils/player.notices.js';
import { practiceGoalsAfterTraining } from '../utils/practice.goals.js';
import { boardCondition } from '../utils/rules.stats.js';

// a start time the app sent: in the past and at most a day ago, or none
const startedAtOf = (value) => {
    const date = value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return null;
    const age = Date.now() - date.getTime();
    return age >= 0 && age <= 24 * 60 * 60 * 1000 ? date : null;
};

const Training = db.rulesTraining;

/**
 * Saves a training once it is over. The answer also says whether it beat the
 * player's best in this kind with the same settings (see boardOf) and which
 * badges it earned, so the app can celebrate.
 */
export const create = async (req, res) => {
    logger.debug('rules training create called');
    try {
        const playerId = req.body.player?.id;
        const player = db.mongoose.isValidObjectId(playerId)
            ? await db.player.findOne({ _id: playerId, clubs: req.club._id })
            : null;
        if (!player) return res.status(400).json({ message: 'The player is not a member of this club.' });

        const { kind } = req.body;
        const higher = RULES_TRAININGS[kind].higherIsBetter;
        // the result follows from the darts, by the app's rules: what the app sent is not taken on trust
        const replayed = replayTraining(trainingOf(kind), { settings: req.body.settings ?? {}, darts: req.body.darts ?? [] });
        if (!replayed.done) return res.status(422).json({ errors: ['The training is not finished: its darts do not end it.'] });
        if (Number(req.body.score) !== replayed.result.score) {
            logger.warn(`Training ${kind} of player ${playerId}: the app sent the score ${req.body.score}, the darts give ${replayed.result.score}`);
        }
        // the bests of the same board: 140 in 20 attempts of 121 Checkout is no record over 130 in 10
        const board = boardCondition(kind, replayed.settings);
        const previousBest = await Training.findOne({ club: req.club._id, kind, 'player.id': playerId, ...board }).sort({ score: higher ? -1 : 1 }).lean();
        const clubBest = await Training.findOne({ club: req.club._id, kind, ...board }).sort({ score: higher ? -1 : 1, createdAt: 1 }).lean();
        const data = await new Training(withPlayLevels('rulesTraining', {
            club: req.club._id,
            kind,
            settings: req.body.settings ?? {},
            darts: (req.body.darts ?? []).slice(0, replayed.thrown),
            // where the darts landed, only from the Coach mode (one for each dart kept)
            ...(trainingOf(kind).coachMode && replayed.settings.mode === 'coach' && Array.isArray(req.body.positions) && {
                positions: req.body.positions.slice(0, replayed.thrown).map(point => (Array.isArray(point) ? point.map(value => Math.round(value * 10) / 10) : null)),
            }),
            score: replayed.result.score,
            result: replayed.result,
            startedAt: startedAtOf(req.body.startedAt),
            player: { id: String(player._id), nickname: player.nickname },
        })).save();
        checkLater(() => noteCreated(req, 'training', { id: data._id, name: RULES_TRAININGS[kind].title, names: [] }));
        checkLater(() => noteFairPlay(req.club._id, 'rulesTraining', data));
        checkLater(() => noteTrainingRecords({
            req, player, title: RULES_TRAININGS[kind].title, board: boardLabels(trainingOf(kind), replayed.settings), score: data.score, previousBest, clubBest,
            better: (a, b) => (higher ? a > b : a < b), link: `/training/${kind}`,
        }));

        let newBadges = [];
        if (!player.guest) {
            ({ newBadges } = await syncPlayerBadges(player, { notify: true }).catch(err => {
                logger.error(err, 'Failed to update badges after a training');
                return { newBadges: [] };
            }));
        }
        const better = previousBest && (higher ? data.score > previousBest.score : data.score < previousBest.score);
        res.status(201).json({
            ...(await withPlayers([data.toJSON()]))[0],
            isRecord: Boolean(better),
            previousBest: previousBest?.score ?? null,
            newBadges,
            // the club's badges this training tipped
            clubBadges: (await syncClubAfterTraining(req.club._id)).map(clubBadgeView).filter(Boolean),
            // how far the player's own weekly goals are, when they saved it themselves
            ...(await practiceGoalsAfterTraining(req, player, kind)),
        });
    } catch (err) {
        logger.error(err, 'Failed to create a training');
        res.status(500).json({ message: 'The training could not be saved.' });
    }
};

/**
 * The trainings of the club, of one kind (?kind=bobs27), newest first. The
 * trainings of players who keep them to themselves stay out. ?player: only
 * that player's (the coach looks at one's own), ?limit: only the newest so many.
 */
export const findByQuery = async (req, res) => {
    try {
        // ?level: only those played at that level
        const condition = { ...levelFilterOf(req.query), club: req.club._id };
        if (req.query.kind) condition.kind = String(req.query.kind);
        const hidden = await hiddenTrainingPlayers(req);
        const player = typeof req.query.player === 'string' && db.mongoose.isValidObjectId(req.query.player) ? req.query.player : null;
        if (player && hidden.includes(player)) return res.json([]);
        if (player) condition['player.id'] = player;
        else if (hidden.length) condition['player.id'] = { $nin: hidden };
        const limit = Math.min(1000, Math.max(1, Number.parseInt(req.query.limit, 10) || 1000));
        const data = await Training.find(condition).sort({ createdAt: -1 }).limit(limit);
        res.json(await withPlayers(data.map(entry => entry.toJSON())));
    } catch (err) {
        logger.error(err, 'Failed to load trainings');
        res.status(500).json({ message: 'The trainings could not be loaded.' });
    }
};

export const del = async (req, res) => {
    const { id } = req.params;
    try {
        const entry = db.mongoose.isValidObjectId(id) ? await Training.findOne({ _id: id, club: req.club._id }) : null;
        if (!entry) return res.status(404).json({ message: 'Training not found.' });
        if (!(await mayDeleteTrainingOf(req, entry.player?.id))) return res.status(403).json({ message: 'Only the player or a club admin can delete a training.' });
        await entry.deleteOne();
        checkLater(() => noteDeleted(req, 'training'));
        const player = db.mongoose.isValidObjectId(entry.player?.id) ? await db.player.findById(entry.player.id) : null;
        if (player) {
            player.badges = player.badges.filter(badge => badge.sourceId !== String(entry._id));
            await player.save();
            await syncPlayerBadges(player);
        }
        res.json({ message: 'Training deleted.' });
    } catch (err) {
        logger.error(err, `Failed to delete training id=${id}`);
        res.status(500).json({ message: 'The training could not be deleted.' });
    }
};
