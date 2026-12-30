import { describe, expect, it } from 'vitest';
import { checkoutProfile } from './checkout.profile.js';

const game = (sections, hit = {}) => ({ playerModels: { p1: { checkout: { sections }, hit } } });

describe('checkoutProfile', () => {
    it('learns up to three of the popular doubles a player hits best, once there are enough darts at doubles', () => {
        const profile = checkoutProfile([
            game({ 16: { hit: 12, total: 40 }, 20: { hit: 6, total: 30 }, 8: { hit: 5, total: 15 } }),
            game({ 16: { hit: 3, total: 10 }, 18: { hit: 4, total: 20 }, 10: { hit: 1, total: 16 } }),
        ], 'p1');
        expect(profile.doubleDarts).toBe(131);
        // D8 has the best rate, 5 of 15, but D16 hit 15 of 50: more darts count
        expect(profile.doubleOrder).toEqual(['D16', 'D8', 'D18']);
        expect(profile).toMatchObject({ favouriteDouble: 'D16', doubleSource: 'history', learnedDouble: 'D16' });
        expect(profile.doubles[0]).toEqual({ double: 'D16', hit: 15, total: 50, rate: 30, few: false });
    });

    it('does not let a double thrown seldom lead one thrown often', () => {
        // D7: 2 of 6, a lucky few; D3 often, but no popular double; D16 hit 30 of 120
        const profile = checkoutProfile([game({ 7: { hit: 2, total: 6 }, 3: { hit: 8, total: 20 }, 16: { hit: 30, total: 120 } })], 'p1');
        expect(profile.doubleOrder).toEqual(['D16']);
        expect(profile.doubles.map(entry => [entry.double, entry.few])).toEqual([['D3', false], ['D16', false], ['D7', true]]);
        // more darts beat a slightly better rate on few: 9 of 30 against 30 of 100 at an own rate of 30 %
        const pulled = checkoutProfile([game({ 20: { hit: 30, total: 100 }, 16: { hit: 6, total: 16 }, 18: { hit: 5, total: 40 } })], 'p1');
        expect(pulled.doubleOrder.slice(0, 2)).toEqual(['D16', 'D20']);
    });

    it('learns nothing from a few darts', () => {
        const profile = checkoutProfile([game({ 16: { hit: 8, total: 30 } })], 'p1');
        expect(profile).toMatchObject({ doubleOrder: [], favouriteDouble: null, doubleSource: null });
    });

    it('takes the double the player set alone, the games only as what they say', () => {
        const profile = checkoutProfile([game({ 16: { hit: 12, total: 40 }, 20: { hit: 2, total: 20 } })], 'p1', { favouriteDouble: 'D20' });
        expect(profile.doubleOrder).toEqual(['D20']);
        expect(profile.doubleSource).toBe('set');
        expect(profile.learnedDouble).toBe('D16');
    });

    it('takes the three favourite doubles in their order', () => {
        const games = [game({ 16: { hit: 12, total: 40 }, 20: { hit: 2, total: 20 } })];
        const profile = checkoutProfile(games, 'p1', { favouriteDouble: 'D18', secondDouble: 'D20', thirdDouble: 'D10' });
        expect(profile.doubleOrder).toEqual(['D18', 'D20', 'D10']);
        expect(profile).toMatchObject({ favouriteDouble: 'D18', favouriteDoubles: ['D18', 'D20', 'D10'], doubleSource: 'set' });
        // a third without a second, and a double twice, do not count
        expect(checkoutProfile(games, 'p1', { favouriteDouble: 'D18', secondDouble: 'auto', thirdDouble: 'D10' }).favouriteDoubles).toEqual(['D18']);
        expect(checkoutProfile(games, 'p1', { favouriteDouble: 'D18', secondDouble: 'D18', thirdDouble: 'D10' }).favouriteDoubles).toEqual(['D18', 'D10']);
    });

    it('learns the main treble from the hits in the 20 and the 19 bed', () => {
        expect(checkoutProfile([game({}, { T19: 20, S19: 40, T20: 5, S20: 20 })], 'p1').mainTreble).toBe('T19');
        expect(checkoutProfile([game({}, { T19: 15, S19: 25, T20: 10, S20: 30 })], 'p1').mainTreble).toBe('T20');
        expect(checkoutProfile([game({}, { T19: 5 })], 'p1')).toMatchObject({ mainTreble: null, trebleSource: null });
        expect(checkoutProfile([], 'p1', { mainTreble: 'T19' })).toMatchObject({ mainTreble: 'T19', trebleSource: 'set' });
    });
});
