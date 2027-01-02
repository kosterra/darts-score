import { legsInOrder, thrownDarts } from './badges.js';
import { legScores, legWinnerOf, partnersOf } from '../rules/x01.js';
import { startingScoreOf } from './x01.rules.js';
import { withView } from './game.view.js';

// Key figures of a player per game type, for the statistics page.

const model = (game, playerId) => game.playerModels?.[playerId] ?? {};
const round = (value, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;
const average = (values) => values.length ? round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
const max = (values) => values.length ? Math.max(...values) : null;
const min = (values) => values.length ? Math.min(...values) : null;

/**
 * The player's visits in one X01 leg with what each really scored: the
 * points it took off, so a busted visit scores 0.
 */
export const legVisits = (game, leg, playerId) => legScores(game, leg)
    // (in doubles from the team's score, which the partner's visits take off too)
    .filter(({ visit }) => visit?.playerId === playerId)
    .map(({ visit, taken }) => ({ score: taken, darts: thrownDarts(visit.darts).length }));

/**
 * The points a player scored in X01 over every leg of the games: what their
 * visits took off, so a bust scores nothing.
 */
export const x01PointsScored = (x01Games, playerId) => x01Games
    .flatMap(game => legsInOrder(game).flatMap(leg => legVisits(game, leg, playerId)))
    .reduce((sum, visit) => sum + visit.score, 0);

/**
 * X01: average of the first three visits of a leg ("first 9"), the fewest
 * darts for a won 501 leg, visits of 100 or more, the highest visit and legs won.
 * In doubles a leg the partner won is won too; its darts are the team's, so
 * it is no best leg of the player's.
 */
export const x01Kpis = (x01Games, playerId) => {
    const firstNine = [];
    const visits = [];
    const best501Legs = [];
    let legsWon = 0;

    for (const game of x01Games) {
        const team = [playerId, ...partnersOf(game, playerId)];
        for (const leg of legsInOrder(game)) {
            const own = legVisits(game, leg, playerId);
            firstNine.push(...own.slice(0, 3).map(visit => visit.score));
            visits.push(...own.map(visit => visit.score));
            // the winner as the rules count it (a club's round limit decides some legs without a checkout)
            if (!team.includes(legWinnerOf(game, leg))) continue;
            legsWon += 1;
            const checkedOut = leg.some(visit => visit?.playerId === playerId && Number(visit?.scoreLeft) === 0);
            if (checkedOut && team.length === 1 && startingScoreOf(game, playerId) === 501) best501Legs.push(own.reduce((sum, visit) => sum + visit.darts, 0));
        }
    }

    return {
        firstNineAverage: average(firstNine),
        bestLeg: min(best501Legs.filter(darts => darts > 0)),
        // the 501 legs checked out in nine darts or fewer
        nineDarters: best501Legs.filter(darts => darts > 0 && darts <= 9).length,
        tonPlus: visits.filter(score => score >= 100).length,
        highestVisit: max(visits),
        legsWon,
    };
};

const CRICKET_SECTIONS = new Set([15, 16, 17, 18, 19, 20, 25]);
const MULTIPLIER = { S: 1, D: 2, T: 3 };

// marks of one Cricket game from its hits ({ T20: 2, S25: 1, … }); only 15–20 and the bull count
export const cricketMarks = (hits = {}) => Object.entries(hits).reduce((sum, [dart, count]) => {
    const section = Number(dart.slice(1));
    return CRICKET_SECTIONS.has(section) ? sum + (MULTIPLIER[dart[0]] ?? 0) * Number(count || 0) : sum;
}, 0);

/**
 * Cricket: marks per round overall and in the best game, and the average points.
 */
export const cricketKpis = (cricketGames, playerId) => {
    let marks = 0;
    let rounds = 0;
    const perGame = [];
    const points = [];
    for (const game of cricketGames) {
        const playerModel = model(game, playerId);
        const gameMarks = cricketMarks(playerModel.hit);
        const gameRounds = Number(playerModel.totalThrow?.game?.rounds ?? 0);
        if (gameRounds > 0) {
            marks += gameMarks;
            rounds += gameRounds;
            perGame.push(gameMarks / gameRounds);
        }
        if (playerModel.score != null) points.push(Number(playerModel.score));
    }
    return {
        marksPerRound: rounds ? round(marks / rounds, 2) : null,
        bestMarksPerRound: perGame.length ? round(Math.max(...perGame), 2) : null,
        averagePoints: average(points),
    };
};

/**
 * Around the Clock: games and wins, the fewest darts of a finished game, the
 * darts on average, the hit rate and darts thrown.
 */
export const clockKpis = (clockGames, playerId) => {
    const models = clockGames.map(game => model(game, playerId));
    const finished = models.filter(entry => entry.finished && entry.darts);
    const darts = models.reduce((sum, entry) => sum + (entry.darts ?? 0), 0);
    const hits = models.reduce((sum, entry) => sum + (entry.hits ?? 0), 0);
    return {
        games: clockGames.length,
        wins: models.filter(entry => entry.hasWonGame === true).length,
        fewestDarts: finished.length ? Math.min(...finished.map(entry => entry.darts)) : null,
        averageDarts: average(finished.map(entry => entry.darts)),
        hitRate: darts ? Math.round(hits / darts * 1000) / 10 : null,
        dartsThrown: darts,
    };
};

/**
 * Elimination: games and wins, the average and best visit, and darts thrown.
 */
export const eliminationKpis = (eliminationGames, playerId) => {
    const visits = eliminationGames.flatMap(game =>
        (withView('elimination', game).allThrows ?? []).filter(visit => visit?.playerId === playerId));
    const scores = visits.map(visit => Number(visit.roundScore ?? 0));
    return {
        games: eliminationGames.length,
        wins: eliminationGames.filter(game => model(game, playerId).hasWonGame === true).length,
        averageVisit: average(scores),
        bestVisit: max(scores),
        dartsThrown: visits.reduce((sum, visit) => sum + thrownDarts(visit.darts).length, 0),
    };
};
