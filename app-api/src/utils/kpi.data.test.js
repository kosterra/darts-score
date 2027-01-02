import { describe, expect, it } from 'vitest';
import { x01Kpis, x01PointsScored, cricketKpis, eliminationKpis, clockKpis } from './kpi.data.js';

const visit = (playerId, scoreLeft, darts = ['S1', 'S1', 'S1']) => ({ playerId, scoreLeft, darts });

describe('x01Kpis', () => {
    const game = {
        startingScore: 501,
        allSetsThrows: {
            'set-1': {
                // a wins in 9 darts: 180, 180, 141
                'leg-1': [visit('a', 321), visit('b', 441), visit('a', 141), visit('b', 381), visit('a', 0)],
                // b wins; a busts once (stays on 101)
                'leg-2': [visit('b', 401), visit('a', 401), visit('b', 301), visit('a', 101), visit('b', 201), visit('a', 101), visit('b', 0, ['D20'])],
            },
        },
    };

    it('works out first 9, best leg, ton plus, highest visit and legs won', () => {
        expect(x01Kpis([game], 'a')).toEqual({
            firstNineAverage: round((180 + 180 + 141 + 100 + 300 + 0) / 6),
            bestLeg: 9,
            nineDarters: 1,
            tonPlus: 5,
            highestVisit: 300,
            legsWon: 1,
        });
    });

    it('counts a busted visit as 0 and only the darts of won 501 legs', () => {
        const kpis = x01Kpis([game], 'b');
        expect(kpis.legsWon).toBe(1);
        expect(kpis.bestLeg).toBe(10);
    });

    it('scores a handicap from the player\'s own starting score', () => {
        const handicap = {
            startingScore: 501,
            playerModels: { b: { startingScore: 301 } },
            allSetsThrows: { 'set-1': { 'leg-1': [visit('a', 401), visit('b', 241), visit('a', 301), visit('b', 0)] } },
        };
        const kpis = x01Kpis([handicap], 'b');
        expect(kpis.highestVisit).toBe(241);
        // a 301 leg is no best 501 leg
        expect(kpis.bestLeg).toBeNull();
        expect(kpis.legsWon).toBe(1);
    });

    it('is empty without games', () => {
        expect(x01Kpis([], 'a')).toEqual({ firstNineAverage: null, bestLeg: null, nineDarters: 0, tonPlus: 0, highestVisit: null, legsWon: 0 });
    });

    // a wins in 18 darts: 60, 60, 60, 100, 100, 121
    const longer = {
        startingScore: 501,
        allSetsThrows: {
            'set-1': {
                'leg-1': [
                    visit('a', 441), visit('b', 441), visit('a', 381), visit('b', 381), visit('a', 321), visit('b', 321),
                    visit('a', 221), visit('b', 221), visit('a', 121), visit('b', 121), visit('a', 0, ['T20', 'T11', 'D14']),
                ],
            },
        },
    };

    it('takes the first three visits of a leg for the first 9, not the whole leg', () => {
        expect(x01Kpis([longer], 'a')).toEqual({ firstNineAverage: 60, bestLeg: 18, nineDarters: 0, tonPlus: 3, highestVisit: 121, legsWon: 1 });
    });

    it('keeps the fewest darts of the won 501 legs as the best leg, whichever came first', () => {
        expect(x01Kpis([game, longer], 'a').bestLeg).toBe(9);
        expect(x01Kpis([longer, game], 'a').bestLeg).toBe(9);
        expect(x01Kpis([longer, game], 'a').legsWon).toBe(2);
    });
});

describe('x01Kpis in doubles and with a round limit', () => {
    // a1 and a2 against b1 and b2: a1 checks out the team's leg
    const doubles = {
        startingScore: 501,
        doubles: true,
        players: ['a1', 'b1', 'a2', 'b2'],
        allSetsThrows: { 'set-1': { 'leg-1': [visit('a1', 321), visit('b1', 441), visit('a2', 141), visit('b2', 381), visit('a1', 0)] } },
    };

    it('counts the leg the partner checked out as won, but as no best leg', () => {
        expect(x01Kpis([doubles], 'a2')).toMatchObject({ legsWon: 1, bestLeg: null });
        // the darts of the leg were the team's: no best leg of a1's own either
        expect(x01Kpis([doubles], 'a1')).toMatchObject({ legsWon: 1, bestLeg: null });
        expect(x01Kpis([doubles], 'b1').legsWon).toBe(0);
    });

    it('gives a leg decided by the round limit to the one with the fewest points left', () => {
        const limited = {
            startingScore: 501,
            roundLimit: 2,
            players: ['a', 'b'],
            allSetsThrows: { 'set-1': { 'leg-1': [visit('a', 441), visit('b', 401), visit('a', 381), visit('b', 341)] } },
        };
        expect(x01Kpis([limited], 'b')).toMatchObject({ legsWon: 1, bestLeg: null });
        expect(x01Kpis([limited], 'a').legsWon).toBe(0);
    });
});

describe('x01PointsScored', () => {
    it('adds up every leg of every set, without busts', () => {
        const games = [{
            startingScore: 501,
            allSetsThrows: {
                // 501 in leg 1; leg 2: 100, then a bust that stays on 401; set 2: 40
                'set-1': { 'leg-1': [visit('a', 321), visit('b', 441), visit('a', 141), visit('b', 381), visit('a', 0)], 'leg-2': [visit('a', 401), visit('b', 0), visit('a', 401)] },
                'set-2': { 'leg-1': [visit('a', 461), visit('b', 0)] },
            },
        }];
        expect(x01PointsScored(games, 'a')).toBe(501 + 100 + 40);
        expect(x01PointsScored([], 'a')).toBe(0);
    });
});

function round(value) { return Math.round(value * 10) / 10; }

describe('cricketKpis', () => {
    it('counts marks on 15–20 and the bull per round', () => {
        const games = [
            { playerModels: { a: { hit: { T20: 2, S25: 1, D25: 1, T5: 3 }, totalThrow: { game: { rounds: 3 } }, score: 40 } } },
            { playerModels: { a: { hit: { S20: 3 }, totalThrow: { game: { rounds: 3 } }, score: 20 } } },
        ];
        expect(cricketKpis(games, 'a')).toEqual({ marksPerRound: 2, bestMarksPerRound: 3, averagePoints: 30 });
    });
});

describe('eliminationKpis', () => {
    it('has games, wins and visits', () => {
        const games = [
            { playerModels: { a: { hasWonGame: true } }, allThrows: [{ playerId: 'a', roundScore: 60, darts: ['S20', 'S20', 'S20'] }, { playerId: 'b', roundScore: 5, darts: ['S5'] }, { playerId: 'a', roundScore: 100, darts: ['T20', 'D20'] }] },
            { playerModels: { a: { hasWonGame: false } } },
        ];
        expect(eliminationKpis(games, 'a')).toEqual({ games: 2, wins: 1, averageVisit: 80, bestVisit: 100, dartsThrown: 5 });
    });
});

describe('clockKpis', () => {
    const game = (darts, hits, finished, won) => ({ playerModels: { p1: { darts, hits, finished, hasWonGame: won } } });

    it('counts wins, the fewest darts of a finished game and the hit rate', () => {
        const kpis = clockKpis([game(30, 21, true, true), game(24, 21, true, false), game(27, 15, false, false)], 'p1');
        expect(kpis).toMatchObject({ games: 3, wins: 1, fewestDarts: 24, averageDarts: 27, dartsThrown: 81 });
        expect(kpis.hitRate).toBe(70.4);
    });

    it('has no figures without games', () => {
        expect(clockKpis([], 'p1')).toMatchObject({ games: 0, wins: 0, fewestDarts: null, hitRate: null });
    });
});
