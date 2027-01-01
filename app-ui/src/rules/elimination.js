/**
 * Elimination for the rules engine: up to the target score, landing on an
 * opponent's score sends them back to 0, with the out mode of the game.
 *
 * Doubles (game.doubles, four players): two teams of two as in X01, the first
 * and third against the second and fourth; partners share one score (landing
 * on the other team's score sends both back to 0), each keeps their own
 * darts and figures; both partners win.
 *
 * Legs (game.numberOfLegs, Best of): reaching the target wins a leg; then
 * every score goes back to 0 and the next player starts the next leg. The
 * darts and figures count over all legs.
 *
 * No texts and no React here: the API keeps a copy of this file.
 */
import { DARTS_PER_VISIT, legCountOf, legsToWin, replayGame } from './engine.js';
import { partnersOf } from './x01.js';

export const ELIMINATION_SETTINGS = ['targetScore', 'gameInMode', 'gameOutMode'];

const filled = (dart) => dart && String(dart).trim() !== '';

export const dartScore = (dart) => {
    if (!dart || String(dart).trim() === '' || Number(dart) === 0) return 0;
    let score = Number(String(dart).slice(1));
    if (/^t/i.test(dart)) score *= 3;
    if (/^d/i.test(dart)) score *= 2;
    return score;
};

export const scoreRangeLabel = (score) => {
    if (score === 0) return '0';
    if (score === 180) return '180';
    if (score >= 1 && score <= 40) return '1-40';
    if (score >= 41 && score <= 60) return '41-60';
    if (score >= 61 && score <= 80) return '61-80';
    if (score >= 81 && score <= 100) return '81-100';
    if (score >= 101 && score <= 120) return '101-120';
    if (score >= 121 && score <= 140) return '121-140';
    if (score >= 141 && score <= 160) return '141-160';
    if (score >= 161 && score <= 180) return '161-180';
    return null;
};

export const newEliminationPlayer = () => ({
    hasWonGame: false,
    score: 0,
    totalThrow: { darts: 0, rounds: 0 },
    bestThreeDarts: 0,
    scoreRanges: {},
    hit: {},
    legsWon: 0,
});

export const newEliminationState = (settings, players) => ({
    ...Object.fromEntries(ELIMINATION_SETTINGS.map(key => [key, settings[key]])),
    ...(settings.doubles && players.length === 4 ? { doubles: true } : {}),
    numberOfPlayers: players.length,
    isSoloGame: players.length === 1,
    gameIsRunning: true,
    hasWinner: false,
    numberOfLegs: legCountOf(settings),
    // the leg played and the legs played: [{ winner, visits }]
    currentLeg: 1,
    legStart: 0,
    legs: [],
    players: [...players],
    startingPlayer: players.includes(settings.starter) ? settings.starter : players[0] ?? '',
    currentPlayerTurn: players.includes(settings.starter) ? settings.starter : players[0] ?? '',
    currentThrow: ['', '', ''],
    allThrows: [],
    playerModels: Object.fromEntries(players.map(id => [id, newEliminationPlayer()])),
});

/**
 * A dart as the in mode of the game lets it count (double in, master in):
 * until the player has scored, only a double (or with master in also a
 * treble) opens, and the darts after it in the same visit count. index: the
 * dart's place in the visit. → the dart, or '0' when it does not count
 */
export const eliminationInDart = (game, currentThrow, index, dart) => {
    const mode = game.gameInMode;
    if (mode !== 'Double In' && mode !== 'Master In') return dart;
    // the score before this dart: of the visits before, and of the darts before it in this one
    const before = (game.playerModels?.[game.currentPlayerTurn]?.score ?? 0)
        + (currentThrow ?? []).slice(0, index).reduce((sum, earlier) => sum + dartScore(earlier), 0);
    if (before !== 0) return dart;
    const opens = mode === 'Double In' ? /^d/i.test(dart) : /^[dt]/i.test(dart);
    return opens ? dart : '0';
};

/**
 * What the darts of a visit do, dart by dart: { busted, winner, score (the
 * thrower's after the visit), roundScore, eliminations (players sent back to 0) }.
 */
export const eliminationVisitOutcome = (game, currentThrow) => {
    const playerId = game.currentPlayerTurn;
    const target = game.targetScore;
    const outMode = game.gameOutMode;
    const scores = Object.fromEntries(Object.keys(game.playerModels).map(id => [id, game.playerModels[id]?.score ?? 0]));
    let running = scores[playerId] ?? 0;
    let roundScore = 0;
    const eliminations = [];
    // in doubles the partner shares the score: never sent back by their own team
    const team = [playerId, ...partnersOf(game, playerId)];
    for (const dart of currentThrow) {
        if (!filled(dart)) continue;
        const points = dartScore(dart);
        const projected = running + points;
        let bust = false;
        if (projected > target) bust = true;
        else if (projected === target) {
            if (outMode === 'Double Out' && !/^d/i.test(dart)) bust = true;
            if (outMode === 'Master Out' && !/^[dt]/i.test(dart)) bust = true;
        } else if ((outMode === 'Double Out' || outMode === 'Master Out') && projected === target - 1) {
            // one short cannot be finished on a double (or a treble)
            bust = true;
        }
        if (bust) return { busted: true, winner: false, score: scores[playerId] ?? 0, roundScore: 0, eliminations: [] };
        game.players.filter(id => !team.includes(id)).forEach(id => {
            if (scores[id] === projected && projected > 0) {
                eliminations.push(id);
                scores[id] = 0;
            }
        });
        running = projected;
        roundScore += points;
        scores[playerId] = running;
        if (running === target) return { busted: false, winner: true, score: running, roundScore, eliminations };
    }
    return { busted: false, winner: false, score: running, roundScore, eliminations };
};

/**
 * The game after one visit of the player at the oche. Changes "game" itself.
 */
export const eliminationVisit = (game, darts) => {
    const playerId = game.currentPlayerTurn;
    const currentThrow = [...darts, '', '', ''].slice(0, DARTS_PER_VISIT).map(dart => (dart == null ? '' : String(dart)));
    const model = game.playerModels[playerId];
    const count = currentThrow.filter(filled).length;
    const outcome = eliminationVisitOutcome(game, currentThrow);
    const totalThrow = { darts: (model.totalThrow?.darts ?? 0) + count, rounds: (model.totalThrow?.rounds ?? 0) + 1 };
    const next = () => { game.currentPlayerTurn = game.players[(game.players.indexOf(playerId) + 1) % game.players.length]; };

    if (outcome.busted) {
        // a bust is a visit too: its darts count
        game.playerModels[playerId] = { ...model, totalThrow };
        game.allThrows = [...game.allThrows, { darts: currentThrow, playerId, roundScore: 0, scoreLeft: Math.max(game.targetScore - (model.score ?? 0), 0), bust: true }];
        game.currentThrow = ['', '', ''];
        next();
        return game;
    }
    outcome.eliminations.forEach(id => { game.playerModels[id] = { ...game.playerModels[id], score: 0 }; });
    const label = scoreRangeLabel(outcome.roundScore);
    game.playerModels[playerId] = {
        ...model,
        score: outcome.score,
        totalThrow,
        bestThreeDarts: Math.max(model.bestThreeDarts ?? 0, outcome.roundScore),
        scoreRanges: label ? { ...(model.scoreRanges ?? {}), [label]: (model.scoreRanges?.[label] ?? 0) + 1 } : (model.scoreRanges ?? {}),
    };
    // doubles: the team's score is one
    for (const partner of partnersOf(game, playerId)) game.playerModels[partner] = { ...game.playerModels[partner], score: outcome.score };
    game.allThrows = [...game.allThrows, { darts: currentThrow, playerId, roundScore: outcome.roundScore, scoreLeft: Math.max(game.targetScore - outcome.score, 0) }];
    game.currentThrow = ['', '', ''];
    if (outcome.winner) {
        const team = [playerId, ...partnersOf(game, playerId)];
        team.forEach(id => { game.playerModels[id].legsWon = (game.playerModels[id].legsWon ?? 0) + 1; });
        game.legs = [...(game.legs ?? []), { winner: playerId, visits: game.allThrows.length - (game.legStart ?? 0) }];
        if (game.playerModels[playerId].legsWon >= legsToWin(game.numberOfLegs)) {
            Object.assign(game, { gameIsRunning: false, hasWinner: true });
            team.forEach(id => { game.playerModels[id].hasWonGame = true; });
            return game;
        }
        // the next leg: every score back to 0, the next player starts
        for (const id of game.players) game.playerModels[id] = { ...game.playerModels[id], score: 0 };
        const starter = game.players[(game.players.indexOf(game.startingPlayer) + 1) % game.players.length];
        Object.assign(game, { startingPlayer: starter, currentPlayerTurn: starter, legStart: game.allThrows.length, currentLeg: (game.currentLeg ?? 1) + 1 });
        return game;
    }
    next();
    return game;
};

export const ELIMINATION = {
    id: 'elimination',
    minPlayers: 1,
    maxPlayers: 4,
    // a replay applies each visit to its own state
    inPlace: true,
    init: (settings, players) => newEliminationState(settings, players),
    visit: (state, id, darts) => eliminationVisit(state, darts.map(dart => dart.field ?? dart)),
    current: (state) => (state.hasWinner ? null : state.currentPlayerTurn),
    over: (state) => state.hasWinner,
    playerOf: (state, id) => state.playerModels[id],
    score: (player) => player.score ?? 0,
};

export const eliminationSettingsOf = (game) => ({
    ...Object.fromEntries(ELIMINATION_SETTINGS.map(key => [key, game[key]])),
    numberOfLegs: legCountOf(game),
    ...(game.doubles ? { doubles: true } : {}),
    ...(game.starter ? { starter: game.starter } : {}),
});

// the whole game from what is stored ({ targetScore, …, players, visits })
export const replayElimination = (stored) => {
    const { state } = replayGame(ELIMINATION, { players: stored.players, settings: eliminationSettingsOf(stored), visits: stored.visits ?? [] });
    const keep = Object.fromEntries(Object.entries(stored).filter(([key]) => !(key in state)));
    return { ...keep, ...state, visits: stored.visits ?? [] };
};
