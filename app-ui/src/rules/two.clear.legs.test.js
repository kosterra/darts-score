import { describe, expect, it } from 'vitest';
import { nextLegWinsMatch, replayX01, suddenDeathLeg, twoClearNow } from './x01';

// two clear legs: the deciding set (or the match without sets) is won two legs
// ahead; level two legs past the target, one sudden-death leg decides

const visit = (player, ...darts) => ({ player, darts });
const settingsOf = (settings) => ({
    startingScore: 101, legInMode: 'Straight In', legOutMode: 'Double Out',
    setMode: 'First to', numberOfSets: 1, legMode: 'First to', numberOfLegs: 3, twoClearLegs: true, ...settings,
});
const play = (settings, visits, players = ['a', 'b']) => replayX01({ players, visits, ...settingsOf(settings) });

// the visits of legs won by the given players in turn (101: T20 S1 D20 in one visit)
const legs = (settings, winners, players = ['a', 'b']) => winners.reduce((visits, winner) => {
    const current = play(settings, visits, players).currentPlayerTurn;
    return current === winner
        ? [...visits, visit(winner, 'T20', 'S1', 'D20')]
        : [...visits, visit(current, '0', '0', '0'), visit(winner, 'T20', 'S1', 'D20')];
}, []);
const after = (settings, winners) => play(settings, legs(settings, winners));

describe('X01 with two clear legs', () => {
    it('does not end first to 3 at 3–2, but at 4–2', () => {
        expect(after({ twoClearLegs: false }, ['a', 'b', 'a', 'b', 'a']).hasWinner).toBe(true);
        const three = after({}, ['a', 'b', 'a', 'b', 'a']);
        expect(three.hasWinner).toBe(false);
        expect(three.currentSetLeg).toBe(6);
        expect(after({}, ['a', 'b', 'a', 'b', 'a', 'a']).playerModels.a.hasWonGame).toBe(true);
    });

    it('ends at 3–0 and 3–1, as those are two clear', () => {
        expect(after({}, ['a', 'a', 'a']).hasWinner).toBe(true);
        expect(after({}, ['a', 'b', 'a', 'a']).hasWinner).toBe(true);
    });

    it('plays one sudden-death leg at 5–5', () => {
        const level = ['a', 'b', 'a', 'b', 'a', 'b', 'a', 'b', 'a', 'b'];
        const atFive = after({}, level);
        expect(atFive.hasWinner).toBe(false);
        expect(suddenDeathLeg(atFive)).toBe(true);
        expect(nextLegWinsMatch(atFive, 'b')).toBe(true);
        const decided = after({}, [...level, 'b']);
        expect(decided.playerModels.b.hasWonGame).toBe(true);
        expect(decided.playerModels.b.legsWon.game).toBe(6);
        // at 4–4 there is no sudden death yet, and a leg does not win the match
        const atFour = after({}, level.slice(0, 8));
        expect(suddenDeathLeg(atFour)).toBe(false);
        expect(nextLegWinsMatch(atFour, 'a')).toBe(false);
    });

    it('applies only to the deciding set of a match over sets', () => {
        const settings = { numberOfSets: 2, numberOfLegs: 2 };
        // the first set: 2–1 is enough, no one is one set from the match yet
        const first = after(settings, ['a', 'b', 'a']);
        expect(first.playerModels.a.setsWon).toBe(1);
        expect(twoClearNow(first)).toBe(false);
        // b takes the second set: 1–1 in sets, the third set needs two clear
        const level = after(settings, ['a', 'b', 'a', 'b', 'b']);
        expect(level.playerModels.b.setsWon).toBe(1);
        expect(twoClearNow(level)).toBe(true);
        expect(after(settings, ['a', 'b', 'a', 'b', 'b', 'a', 'b', 'a']).hasWinner).toBe(false);
        expect(after(settings, ['a', 'b', 'a', 'b', 'b', 'a', 'b', 'a', 'a']).playerModels.a.hasWonGame).toBe(true);
    });

    it('goes to sudden death at 3–3 in a match of first to 1 leg', () => {
        expect(after({ numberOfLegs: 1 }, ['a']).hasWinner).toBe(false);
        expect(after({ numberOfLegs: 1 }, ['a', 'a']).hasWinner).toBe(true);
        const level = after({ numberOfLegs: 1 }, ['a', 'b', 'a', 'b', 'a', 'b']);
        expect(suddenDeathLeg(level)).toBe(true);
        expect(after({ numberOfLegs: 1 }, ['a', 'b', 'a', 'b', 'a', 'b', 'a']).hasWinner).toBe(true);
    });

    it('is left out with three players', () => {
        const three = play({}, [visit('a', 'T20', 'S1', 'D20'), visit('b', 'T20', 'S1', 'D20'), visit('c', 'T20', 'S1', 'D20')], ['a', 'b', 'c']);
        expect(twoClearNow(three)).toBe(false);
    });
});
