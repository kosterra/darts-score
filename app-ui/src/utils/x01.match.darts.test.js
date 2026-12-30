import { describe, expect, it } from 'vitest';
import { replayX01 } from '../rules/x01';
import { matchDartsInVisit, matchDartsOf } from './x01.match.darts';

const settings = { startingScore: 101, legInMode: 'Straight In', legOutMode: 'Double Out', setMode: 'Best of', numberOfSets: 1, legMode: 'Best of', numberOfLegs: 1 };
const game = (visits, more = {}) => replayX01({ ...settings, ...more, players: ['a', 'b'], visits: visits.map(([player, ...darts]) => ({ player, darts })) });

describe('match darts', () => {
    it('counts each dart thrown at a one-dart finish that wins the match', () => {
        // a leaves 40: three darts at D20 (missed), then D20 with the fourth
        const played = game([['a', 'T20', '0', 'S1'], ['b', 'S1', 'S1', 'S1'], ['a', '0', '0', '0'], ['b', 'S1', 'S1', 'S1'], ['a', 'D20']]);
        expect(matchDartsOf(played)).toEqual({ a: 4, b: 0 });
    });

    it('counts no dart at a finish of two darts, and none after a bust', () => {
        // 61 left is no one-dart finish; at 40 a S20 leaves 20 (D10, still one), then S19 busts
        expect(matchDartsOf(game([['a', 'S20', 'S20', '0'], ['b', 'S1', 'S1', 'S1']]))).toEqual({ a: 0, b: 0 });
        const before = game([['a', 'T20', '0', 'S1'], ['b', 'S1', 'S1', 'S1']]);
        expect(matchDartsInVisit(before, 'a', ['S20', 'S19', 'D10'])).toBe(2);
    });

    it('only on the last leg of the match: a dart to win a leg that does not decide is none', () => {
        // best of 3 legs: a wins the first leg with D20 at 40 (no match dart), the second would win the match
        const played = game([['a', 'T20', '0', 'S1'], ['b', 'S1', 'S1', 'S1'], ['a', 'D20']], { numberOfLegs: 3 });
        expect(matchDartsOf(played)).toEqual({ a: 0, b: 0 });
    });

    it('gives null for a game without its visits', () => {
        expect(matchDartsOf({ players: ['a'], visits: [] })).toBeNull();
    });
});
