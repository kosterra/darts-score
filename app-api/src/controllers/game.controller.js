import logger from '../models/logger.model.js';
import db from '../models/db.model.js';
import { createGameFilterQuery, findFilteredGames } from '../utils/game.utils.js';
import { removeWithBadges, syncGameBadges, syncTournamentGameBadges } from '../utils/badge.service.js';
import { noteCreated, noteDeleted, noteFairPlay, checkLater } from '../utils/spam.guard.js';
import { knownInClub } from '../models/player.model.js';
import { answerOf, hasRules, storedOf } from '../utils/game.view.js';
import { GAME_SETTINGS, RULES_KINDS, ruleViolations } from '../rules/club.rules.js';
import { gameOf } from '../rules/games.js';
import { withGameState } from '../rules/engine.js';
import { participatesInTournament, tournamentGameDeleted, tournamentGameFinished } from '../utils/tournaments.js';
import { leagueGameDeleted, leagueGameFinished, participatesInLeague } from '../utils/leagues.js';
import { checkGamePlayers } from '../utils/club.links.js';
import { boardGameDeleted, boardGameFinished } from '../utils/boards.js';
import { STALE_SAVE, saveConflict, unchangedFinish } from '../utils/game.saves.js';
import { levelFilterOf, levelKindOf, withPlayLevels } from '../utils/play.levels.js';
import { inClubGames } from '../utils/club.games.js';

/**
 * A game of the rules engine with its results worked out here from its visits,
 * by the app's rules: who is at the oche, whether it is over and per player
 * { score, rank, hasWonGame, darts }; what the app sent is not taken on trust.
 */
const withRulesResult = (changes) => {
    const definition = gameOf(changes.kind);
    if (!definition) return changes;
    const worked = withGameState(definition, changes);
    return { ...changes, currentPlayerTurn: worked.currentPlayerTurn, gameIsRunning: worked.gameIsRunning, hasWinner: worked.hasWinner, playerModels: worked.playerModels };
};

const DEFAULT_LIMIT = 100;

// what a game was set up with, and stays with: its settings, the handicap, doubles, whether it is
// friendly, and the tournament match it decides
const SET_UP = ['handicap', 'doubles', 'friendly', 'format', 'tournament', 'league', 'guestClubs'];
const keepSetUp = (game, stored, changes) => {
    const keys = RULES_KINDS.includes(game) ? ['settings', 'kind', ...SET_UP] : [...(GAME_SETTINGS[game] ?? []).map(setting => setting.key), ...SET_UP];
    const plain = typeof stored.toObject === 'function' ? stored.toObject() : stored;
    for (const key of keys) {
        if (key in plain) changes[key] = plain[key];
        else delete changes[key];
    }
    return changes;
};

/**
 * True when every given player id belongs to the club.
 */
export const playersBelongToClub = async (playerIds, clubId) => {
    const ids = [...new Set(playerIds)];
    if (!ids.every(id => db.mongoose.isValidObjectId(id))) return false;
    return await db.player.countDocuments({ _id: { $in: ids }, clubs: clubId }) === ids.length;
};

/**
 * True when every given player id is a member or a former member of the club:
 * the statistics of their games there stay available.
 */
export const playersKnownInClub = async (playerIds, clubId) => {
    const ids = [...new Set(playerIds)];
    if (!ids.every(id => db.mongoose.isValidObjectId(id))) return false;
    return await db.player.countDocuments({ _id: { $in: ids }, ...knownInClub(clubId) }) === ids.length;
};

/**
 * Factory that generates standard CRUD handlers for a game model. "type": the
 * game's rules (x01, cricket, …) when it is stored as visits: its results are
 * then worked out here from the visits, whatever the app sent.
 */
export const createGameController = (Model, gameName, type = null) => {
    const label = gameName;
    const toStore = (body) => (type && hasRules(type) ? storedOf(type, body) : body);
    // one game is answered with its legs and visits worked out; lists only with what is stored
    const answer = (doc) => (type && hasRules(type) ? answerOf(type, doc) : doc);
    // the level each player played at, worked out here (the rules games by their kind)
    const withLevels = (changes) => withPlayLevels(levelKindOf(type), changes);

    // Games are only ever read and changed within the request's club
    const inClub = (req) => ({ _id: req.params.id, club: req.club._id });
    const validId = (req) => db.mongoose.isValidObjectId(req.params.id);

    /**
     * The game the request may act on: one of the request's own club, or — for a
     * shared tournament or a league between clubs — a match game of an event the
     * request's club takes part in (the game itself is owned by the host club). Returns the document
     * or null. Everything else still stays strictly within the request's club.
     */
    const loadForRequest = async (req) => {
        if (!validId(req)) return null;
        const own = await Model.findOne(inClub(req));
        if (own) return own;
        const game = await Model.findById(req.params.id);
        if (game?.tournament?.id && await participatesInTournament(req.club._id, game.tournament.id)) return game;
        if (game?.league?.id && await participatesInLeague(req.club._id, game.league.id)) return game;
        // a casual game with players of a connected club: their club sees it and may play it on
        if (!game?.tournament?.id && !game?.league?.id && (game?.guestClubs ?? []).map(String).includes(String(req.club._id))) return game;
        return null;
    };

    const create = async (req, res) => {
        logger.debug(`Create ${label} game called`);
        try {
            // the club's members, and players of connected clubs that share them with it
            const { ok, guestClubs: playerClubs } = await checkGamePlayers(req.body.players, req.club._id);
            if (!ok) return res.status(422).json({ errors: ['All players must belong to the selected club.'] });
            // the club's own rules: its games, its locked settings, its handicap policy
            const problems = ruleViolations(type ?? req.body.kind, req.club.gameRules, req.body);
            if (problems.length) return res.status(422).json({ errors: problems });
            // a tournament or league match is only ever started by the tournament or league (see utils/tournaments.js)
            // eslint-disable-next-line no-unused-vars
            const { tournament, league, guestClubs, ...sent } = req.body;
            // with players of other clubs: marked with their clubs, which count it for their own players
            const doc = new Model(withLevels(withRulesResult({ ...toStore(sent), club: req.club._id, ...(playerClubs.length && { guestClubs: playerClubs }) })));
            const data = await doc.save();
            checkLater(() => noteCreated(req, 'game', { id: data._id, name: label, names: [] }));
            res.status(201).json(answer(data));
        } catch (err) {
            logger.error(err, `Failed to create ${label} game`);
            res.status(500).json({ message: err.message || `Error creating ${label} game.` });
        }
    };

    const findByFilters = async (req, res) => {
        logger.debug(`${label} findByFilters called`);
        try {
            const query = inClubGames(createGameFilterQuery(req.body), req.club._id);
            const data = await findFilteredGames(Model, query, req.body);
            res.json(data);
        } catch (err) {
            logger.error(err, `Failed to filter ${label} games`);
            res.status(500).json({ message: err.message || `Error filtering ${label} games.` });
        }
    };

    const findAll = async (req, res) => {
        logger.debug(`${label} findAll called`);
        const limit = Math.min(parseInt(req.query.limit) || DEFAULT_LIMIT, DEFAULT_LIMIT);
        const skip  = Math.max(parseInt(req.query.skip)  || 0, 0);
        try {
            // ?level (and ?player): only the games played at that level, by that player or anyone
            const data = await Model.find(inClubGames(levelFilterOf(req.query), req.club._id)).sort({ createdAt: -1 }).skip(skip).limit(limit);
            res.json(data);
        } catch (err) {
            logger.error(err, `Failed to load all ${label} games`);
            res.status(500).json({ message: err.message || `Error retrieving ${label} games.` });
        }
    };

    const findOne = async (req, res) => {
        logger.debug(`${label} findOne called`);
        const { id } = req.params;
        try {
            const data = await loadForRequest(req);
            if (!data) return res.status(404).json({ message: `${label} game not found (id=${id}).` });
            res.json(answer(data));
        } catch (err) {
            logger.error(err, `Failed to retrieve ${label} game id=${id}`);
            res.status(500).json({ message: `Error retrieving ${label} game (id=${id}).` });
        }
    };

    const update = async (req, res) => {
        logger.debug(`${label} update called`);
        const { id } = req.params;
        try {
            const stored = await loadForRequest(req);
            if (!stored) return res.status(404).json({ message: `${label} game not found (id=${id}).` });
            // a match of a tournament or a league is owned by the host club and keeps the
            // players it was started with; any other game must stay within the request's club
            const isTournamentGame = Boolean(stored.tournament?.id);
            // likewise a casual game with players of a connected club keeps its players
            const isEventGame = isTournamentGame || Boolean(stored.league?.id) || Boolean(stored.guestClubs?.length);
            if (!isEventGame && !(await playersBelongToClub(req.body.players, req.club._id))) {
                return res.status(422).json({ errors: ['All players must belong to the selected club.'] });
            }
            // what the app built on: the "updatedAt" of the state it last had from the server
            const { basedOn, ...body } = req.body ?? {};
            const kind = type ?? stored.kind;
            const before = stored.toObject();
            // a game keeps what it was set up with, also when the club's rules change meanwhile:
            // its visits are worked out by its own settings, never by those sent
            const sent = keepSetUp(kind, before, { ...body });
            if (isEventGame) sent.players = before.players;
            // Use $set explicitly to prevent MongoDB operator injection from req.body;
            // a game never moves to another club, so it keeps the club it was stored with
            const changes = withLevels(withRulesResult(keepSetUp(kind, before, { ...toStore(sent), club: stored.club })));
            // the timestamps are the server's: "last updated" of a finished game is when it was finished
            delete changes.createdAt;
            delete changes.updatedAt;
            // an older state (a tab left open, a device that was offline) does not replace a newer one,
            // and a finished game is not opened again: its tournament, league or board counted it
            const conflict = saveConflict(before, changes, basedOn);
            if (conflict) return res.status(409).json({ message: conflict });
            // a finished game sent again as it is (a save retried, another device) keeps its time:
            // its badges, goals and club tally do not see it as played again
            // only over the state just checked: a save from elsewhere at the same moment is not overwritten
            const data = await Model.findOneAndUpdate({ _id: stored._id, updatedAt: before.updatedAt ?? null }, { $set: changes }, { returnDocument: 'after', timestamps: !unchangedFinish(before, changes) });
            if (!data) {
                if (await Model.exists({ _id: stored._id })) return res.status(409).json({ message: STALE_SAVE });
                return res.status(404).json({ message: `${label} game not found (id=${id}).` });
            }
            // A finished game may have earned its players new badges
            if (data.hasWinner) {
                // a tournament game or a league game between clubs counts for each participating
                // club's own players; any other game counts within its own club
                if (isTournamentGame || data.guestClubs?.length) await syncTournamentGameBadges(data, type ?? data.kind);
                else await syncGameBadges(data.club, data, type ?? data.kind);
                checkLater(() => noteFairPlay(data.club, type ?? 'rules', data));
                // the winner of a tournament match goes on
                if (data.tournament?.id) await tournamentGameFinished(data, answer(data));
                // likewise a league match counts in its table
                if (data.league?.id) await leagueGameFinished(data, answer(data));
                // a club night on boards: its board is called again
                if (!data.tournament?.id && !data.league?.id) await boardGameFinished(data, answer(data));
            }
            res.json(answer(data));
        } catch (err) {
            logger.error(err, `Failed to update ${label} game id=${id}`);
            res.status(500).json({ message: `Error updating ${label} game (id=${id}).` });
        }
    };

    const del = async (req, res) => {
        logger.debug(`${label} delete called`);
        const { id } = req.params;
        try {
            const data = validId(req) ? await Model.findOne(inClub(req)) : null;
            if (!data) return res.status(404).json({ message: `${label} game not found (id=${id}).` });
            // the badges earned in it go along
            await removeWithBadges(Model.modelName, data);
            if (data.tournament?.id) await tournamentGameDeleted(data);
            if (data.league?.id) await leagueGameDeleted(data);
            if (!data.tournament?.id && !data.league?.id) await boardGameDeleted(data);
            checkLater(() => noteDeleted(req, 'game'));
            await db.deletionRequest.updateMany({ game: id, status: 'open' }, { status: 'deleted', decidedBy: req.user._id, decidedByName: `${req.user.firstname} ${req.user.lastname}`, decidedAt: new Date() });
            res.json({ message: `${label} game deleted successfully.` });
        } catch (err) {
            logger.error(err, `Failed to delete ${label} game id=${id}`);
            res.status(500).json({ message: `Error deleting ${label} game (id=${id}).` });
        }
    };

    return { create, findByFilters, findAll, findOne, update, delete: del };
};
