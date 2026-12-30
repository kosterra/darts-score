import { describe, expect, it } from 'vitest';
import { replayCricket } from './cricket';
import { replayElimination } from './elimination';

// Cricket and Elimination in doubles: a1 and a2 against b1 and b2, throwing a1, b1, a2, b2

const visit = (player, ...darts) => ({ player, darts });
const PLAYERS = ['a1', 'b1', 'a2', 'b2'];
const miss = (player) => visit(player, '0', '0', '0');
const cricket = (visits, settings = {}) => replayCricket({ players: PLAYERS, visits, doubles: true, variant: 'Standard', ...settings });
const elimination = (visits, settings = {}) => replayElimination({ players: PLAYERS, visits, doubles: true, targetScore: 101, gameInMode: 'Straight In', gameOutMode: 'Straight Out', ...settings });
const winners = (game) => PLAYERS.filter(id => game.playerModels[id].hasWonGame);

describe('Cricket doubles', () => {
    it('shares the marks and score of a team, while each keeps their own darts and hits', () => {
        const game = cricket([visit('a1', 'T20', 'T20', '0'), miss('b1'), visit('a2', 'S19', '0', '0')]);
        expect(game.doubles).toBe(true);
        expect(game.playerModels.a2.sectionHit['20']).toBe(6);
        expect(game.playerModels.a1.sectionHit['19']).toBe(1);
        expect(game.playerModels.a1.score).toBe(60);
        expect(game.playerModels.a2.score).toBe(60);
        expect(game.playerModels.b1.sectionHit['20']).toBe(0);
        expect(game.playerModels.a1.hit).toEqual({ T20: 2, Missed: 1 });
        expect(game.playerModels.a2.totalThrow.game).toEqual({ darts: 3, rounds: 1 });
        expect(game.currentPlayerTurn).toBe('b2');
    });

    it('scores on a number only while the other team has it open, never on the partner', () => {
        // a closes 20; b2 closes it too; a scores no more on it
        const game = cricket([visit('a1', 'T20', '0', '0'), miss('b1'), visit('a2', 'S20', '0', '0'), visit('b2', 'T20', '0', '0'), visit('a1', 'T20', '0', '0')]);
        expect(game.playerModels.a1.score).toBe(20);
        expect(game.playerModels.b1.sectionHit['20']).toBe(3);
    });

    it('gives the points of cut-throat to both players of the other team', () => {
        const game = cricket([visit('a1', 'T20', 'T20', '0')], { variant: 'Cut-throat' });
        expect(game.playerModels.b1.score).toBe(60);
        expect(game.playerModels.b2.score).toBe(60);
        expect(game.playerModels.a2.score).toBe(0);
    });

    it('lets both partners win once their team has closed everything', () => {
        const close = ['T15', 'T16', 'T17', 'T18', 'T19', 'T20', 'D25', 'S25'];
        const visits = [];
        // the a team closes three numbers a visit (two players), the b team misses
        const darts = [...close, '0'];
        const order = ['a1', 'b1', 'a2', 'b2'];
        let at = 0;
        for (let turn = 0; at < darts.length; turn += 1) {
            const player = order[turn % 4];
            if (player.startsWith('a')) { visits.push(visit(player, ...darts.slice(at, at + 3))); at += 3; } else visits.push(miss(player));
        }
        const game = cricket(visits);
        expect(game.hasWinner).toBe(true);
        expect(winners(game)).toEqual(['a1', 'a2']);
    });

    it('decides a round limit team against team', () => {
        const game = cricket([visit('a1', 'S20', '0', '0'), miss('b1'), miss('a2'), miss('b2')], { roundLimit: 1 });
        expect(game.hasWinner).toBe(true);
        expect(winners(game)).toEqual(['a1', 'a2']);
    });

    it('plays every player alone without doubles, or with fewer than four', () => {
        expect(replayCricket({ players: PLAYERS, visits: [visit('a1', 'T20', '0', '0')] }).playerModels.a2.sectionHit['20']).toBe(0);
        const three = replayCricket({ players: ['a', 'b', 'c'], doubles: true, visits: [visit('a', 'T20', 'S20', '0'), miss('b'), miss('c')], roundLimit: 1 });
        expect(three.playerModels.c.sectionHit['20']).toBe(0);
        expect(['a', 'b', 'c'].filter(id => three.playerModels[id].hasWonGame)).toEqual(['a']);
    });
});

describe('Elimination doubles', () => {
    it('shares the score of a team, while each keeps their own figures', () => {
        const game = elimination([visit('a1', 'T20', '0', '0'), visit('b1', 'S20', '0', '0'), visit('a2', 'S1', '0', '0')]);
        expect(game.doubles).toBe(true);
        expect(game.playerModels.a1.score).toBe(61);
        expect(game.playerModels.a2.score).toBe(61);
        expect(game.playerModels.b2.score).toBe(20);
        expect(game.playerModels.a1.bestThreeDarts).toBe(60);
        expect(game.playerModels.a2.bestThreeDarts).toBe(1);
    });

    it('sends both players of the other team back to 0, never the partner', () => {
        // b reaches 20; a1 lands on 20 with its first dart: b goes back; a1 then on 40, a2 alone
        const game = elimination([miss('a1'), visit('b1', 'S20', '0', '0'), visit('a2', 'S20', '0', '0')]);
        expect(game.playerModels.b1.score).toBe(0);
        expect(game.playerModels.b2.score).toBe(0);
        expect(game.playerModels.a1.score).toBe(20);
    });

    it('lets both partners win', () => {
        const game = elimination([visit('a1', 'T20', 'T20', '0'), miss('b1'), visit('a2', 'S1', '0', '0')], { targetScore: 121 });
        expect(game.hasWinner).toBe(true);
        expect(winners(game)).toEqual(['a1', 'a2']);
    });
});
