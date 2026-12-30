import { Router } from 'express';
import { validate } from '../utils/validation.js';
import { validatePlayerIds } from '../validators/game.validators.js';
import { getPlayerRating, getPlayerStats } from '../controllers/player.stats.controller.js';
import { getX01Stats } from '../controllers/x01.stats.controller.js';
import { getPlayersX01Stats } from '../controllers/players.x01.stats.controller.js';
import { getHeadToHead } from '../controllers/head.to.head.controller.js';
import { getDuel, getOpponents, getRivals, getSideBySide } from '../controllers/compare.controller.js';
import { getClubStats, getGamesOverview, getPlayerGames, getPlayerTrainings, getPlayerLevels, getPlayersForm } from '../controllers/club.stats.controller.js';
import { getClubBadges, getClubOwnBadges, getClubShame, getPlayerBadges, getGameBadges } from '../controllers/badge.controller.js';
import { playersKnownInClub } from '../controllers/game.controller.js';
import db from '../models/db.model.js';
import * as FavouritesController from '../controllers/favourites.controller.js';
import { firstStepsOf } from '../utils/first.steps.js';
import { getClubYear, getYearReview } from '../controllers/year.review.controller.js';
import { getTrainingRecords } from '../controllers/training.records.controller.js';
import { getGameLeaders } from '../controllers/game.leaders.controller.js';
import { param } from 'express-validator';
import { inClubGames } from '../utils/club.games.js';

// Statistics are only given for players and games of the request's club,
// also for former members, whose games stay in the club
const playerInClub = async (req, res, next) => {
    if (!(await playersKnownInClub([req.params.id], req.club._id))) {
        return res.status(404).json({ message: 'Player not found.' });
    }
    next();
};

const playersInClub = async (req, res, next) => {
    if (!(await playersKnownInClub(req.body.playerIds, req.club._id))) {
        return res.status(404).json({ message: 'Player not found.' });
    }
    next();
};

const x01GameInClub = async (req, res, next) => {
    const { id } = req.params;
    // also a match its players played in a connected club's shared tournament
    const found = db.mongoose.isValidObjectId(id) && await db.x01.exists(inClubGames({ _id: id }, req.club._id));
    if (!found) return res.status(404).json({ message: 'X01 game not found.' });
    next();
};

export default (app) => {
    const router = Router();

    // Club dashboard: club facts, leaderboards and recent games
    router.get('/club', getClubStats);
    // "The club's year": the figures and awards of a year (?year)
    router.get('/club/year', getClubYear);
    // the games the user plays most lately, to start again with one tap
    router.get('/favourites', FavouritesController.list);
    // the club's best of every training, on the boards the cards of All trainings show
    router.get('/training-records', getTrainingRecords);
    // who leads each game of the club (the most wins), for the cards of All games
    router.get('/game-leaders', getGameLeaders);
    // the first steps of a new user in the club, ticked from what is there
    router.get('/first-steps', async (req, res) => res.json(await firstStepsOf(req.user, req.club)));
    router.post('/favourites/:id/start', param('id').matches(/^[A-Za-z0-9_-]{8,32}$/).withMessage('Invalid favourite.'), validate, FavouritesController.start);
    router.get('/games', getGamesOverview);
    router.get('/levels', getPlayerLevels);
    // Badges of a player, and the badges earned in one game
    router.get('/badges', getClubBadges);
    router.get('/shame', getClubShame);
    router.get('/club-badges', getClubOwnBadges);
    router.get('/badges/player/:id', playerInClub, getPlayerBadges);
    router.get('/badges/game/:type/:id', getGameBadges);
    // Retrieve stats for a player
    router.get('/player/:id', playerInClub, getPlayerStats);
    router.get('/player/:id/games', playerInClub, getPlayerGames);
    // a player's latest trainings (none for others while they keep them to themselves)
    router.get('/player/:id/trainings', playerInClub, getPlayerTrainings);
    // the club rating of a player over time, for the chart on their page
    router.get('/player/:id/rating', playerInClub, getPlayerRating);
    // "Your year in darts": a look back at a year (?year)
    router.get('/player/:id/year', playerInClub, getYearReview);
    // Retrieve stats for a x01 game
    router.get('/games/x01/:id', x01GameInClub, getX01Stats);
    // Retrieve X01 stats for multiple players
    router.post('/players/x01', validatePlayerIds, validate, playersInClub, getPlayersX01Stats);
    router.post('/players/headtohead', validatePlayerIds, validate, playersInClub, getHeadToHead);
    // the player comparison: the duel in any game, each player side by side, and who someone plays most
    router.post('/compare/duel', validatePlayerIds, validate, playersInClub, getDuel);
    router.post('/compare/side', validatePlayerIds, validate, playersInClub, getSideBySide);
    router.get('/compare/opponents/:id', playerInClub, getOpponents);
    router.get('/compare/rivals/:id', playerInClub, getRivals);
    // the current form of compared players, from their own latest games
    router.post('/players/form', validatePlayerIds, validate, playersInClub, getPlayersForm);

    app.use('/api/stats', router);
};
