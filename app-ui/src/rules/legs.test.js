import { describe, expect, it } from 'vitest';
import { legCountOf, legsToWin } from './engine';
import { replayCricket } from './cricket';
import { replayElimination } from './elimination';
import { replayClockGame } from './clock';

// Cricket: everything closed in three visits; "rest" visits of the other player in between
const closeAll = (player, other) => [
    { player, darts: ['T20', 'T19', 'T18'] }, { player: other, darts: ['0', '0', '0'] },
    { player, darts: ['T17', 'T16', 'T15'] }, { player: other, darts: ['0', '0', '0'] },
    { player, darts: ['D25', 'S25', '0'] },
];

describe('legs of Cricket, Elimination and Around the Clock', () => {
    it('counts Best of as the legs that win it', () => {
        expect([1, 3, 5, 7].map(legsToWin)).toEqual([1, 2, 3, 4]);
        expect(legCountOf({})).toBe(1);
        expect(legCountOf({ numberOfLegs: 4 })).toBe(1);
        expect(legCountOf({ numberOfLegs: 5 })).toBe(5);
    });

    it('plays Cricket over legs, the next player starting each leg', () => {
        const stored = { players: ['a', 'b'], variant: 'Standard', numberOfLegs: 3, visits: [...closeAll('a', 'b')] };
        let game = replayCricket(stored);
        expect(game.hasWinner).toBe(false);
        expect(game.playerModels.a.legsWon).toBe(1);
        expect(game.currentLeg).toBe(2);
        expect(game.currentPlayerTurn).toBe('b');
        // every number opens again in the new leg
        expect(game.playerModels.a.sectionHit['20']).toBe(0);
        game = replayCricket({ ...stored, visits: [...closeAll('a', 'b'), ...closeAll('b', 'a')] });
        expect([game.playerModels.a.legsWon, game.playerModels.b.legsWon, game.currentPlayerTurn]).toEqual([1, 1, 'a']);
        game = replayCricket({ ...stored, visits: [...closeAll('a', 'b'), ...closeAll('b', 'a'), ...closeAll('a', 'b')] });
        expect(game.hasWinner).toBe(true);
        expect(game.playerModels.a.hasWonGame).toBe(true);
        expect(game.playerModels.b.hasWonGame).toBe(false);
        expect(game.legs.map(leg => leg.winner)).toEqual(['a', 'b', 'a']);
        // the marks of the figures count over all legs
        expect(game.playerModels.a.hit.T20).toBe(2);
    });

    it('keeps a game of one leg as it always was', () => {
        const game = replayCricket({ players: ['a', 'b'], variant: 'Standard', visits: closeAll('a', 'b') });
        expect(game.hasWinner).toBe(true);
        expect(game.numberOfLegs).toBe(1);
        expect(game.playerModels.a.legsWon).toBe(1);
    });

    it('plays Elimination over legs, the scores back to 0', () => {
        const finish = (player) => ({ player, darts: ['T20', 'D20', 'S1'] });
        const stored = { players: ['a', 'b'], targetScore: 101, gameInMode: 'Straight In', gameOutMode: 'Straight Out', numberOfLegs: 3 };
        let game = replayElimination({ ...stored, visits: [finish('a')] });
        expect([game.hasWinner, game.playerModels.a.legsWon, game.playerModels.a.score, game.currentPlayerTurn]).toEqual([false, 1, 0, 'b']);
        game = replayElimination({ ...stored, visits: [finish('a'), finish('b'), finish('a')] });
        expect(game.hasWinner).toBe(true);
        expect(game.playerModels.a.hasWonGame).toBe(true);
        expect(game.playerModels.a.totalThrow.darts).toBe(6);
    });

    it('plays Around the Clock over legs, a level leg again', () => {
        // 21 targets: seven visits of three hits; a player who misses throws "0"
        const run = (player) => Array.from({ length: 7 }, (_, index) => ({ player, darts: [1, 2, 3].map(step => {
            const number = index * 3 + step;
            return number === 21 ? 'S25' : `S${number}`;
        }) }));
        const miss = (player) => ({ player, darts: ['0', '0', '0'] });
        const leg = (winner, loser) => run(winner).flatMap(visit => [visit, miss(loser)]);
        const stored = { players: ['a', 'b'], mode: 'All', numberOfLegs: 3 };
        let game = replayClockGame({ ...stored, visits: leg('a', 'b') });
        expect(game.hasWinner).toBe(false);
        expect(game.playerModels.a.legsWon).toBe(1);
        expect(game.currentPlayerTurn).toBe('b');
        // level: both done in as many darts, the leg is played again
        const level = run('b').flatMap((visit, index) => [visit, run('a')[index]]);
        game = replayClockGame({ ...stored, visits: [...leg('a', 'b'), ...level] });
        expect(game.legs.map(entry => entry.winner)).toEqual(['a', null]);
        expect(game.currentLeg).toBe(3);
        game = replayClockGame({ ...stored, visits: [...leg('a', 'b'), ...leg('b', 'a'), ...leg('a', 'b')] });
        expect(game.hasWinner).toBe(true);
        expect(game.playerModels.a.hasWonGame).toBe(true);
        expect(game.playerModels.b.hasWonGame).toBe(false);
    });
});
