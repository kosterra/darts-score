import { describe, expect, it } from 'vitest';

import { shameBadgesIn, shameHeldIn } from './shame.in.game';

const ids = (kind, options) => [...shameBadgesIn(kind, options)].sort();

describe('shame badges of a game', () => {
    it('X01 alone: only the visits, finishes and legs', () => {
        expect(ids('x01', { players: 1 })).toEqual(['bedAndBreakfast', 'bustMaster', 'madhouse', 'nothingDoing', 'stuckOnTheDouble']);
    });

    it('X01 against someone: the match and the losing streak too', () => {
        expect(ids('x01', { players: 2 })).toEqual(['bedAndBreakfast', 'bottledIt', 'bustMaster', 'coldSpell', 'madhouse', 'nothingDoing', 'stuckOnTheDouble', 'whitewashed']);
    });

    it('X01 straight out: nothing about the double', () => {
        expect(ids('x01', { players: 2, doubleOut: false })).not.toContain('stuckOnTheDouble');
    });

    it('three or more: the wooden spoon', () => {
        expect(ids('cricket', { players: 3 })).toEqual(['coldSpell', 'woodenSpoon']);
        expect(ids('cricket', { players: 2 })).toEqual(['coldSpell']);
    });

    it('the rules games: their own', () => {
        expect(ids('killer', { players: 3 })).toEqual(['coldSpell', 'firstBlood', 'friendlyFire', 'woodenSpoon']);
        expect(ids('shanghai', { players: 1 })).toEqual(['shanghaied']);
        expect(ids('golf', { players: 2 })).toEqual(['coldSpell', 'inTheRough']);
    });

    it('trainings: Bob\'s 27 its bust, the others none', () => {
        expect(ids('bobs27')).toEqual(['bobsBust']);
        expect(ids('catch40')).toEqual([]);
        expect(ids('scoring')).toEqual([]);
    });

    it('keeps the held badges of the game', () => {
        const held = [{ id: 'madhouse' }, { id: 'halfWit' }, { id: 'coldSpell' }];
        expect(shameHeldIn(held, 'x01', { players: 2 }).map(badge => badge.id)).toEqual(['madhouse', 'coldSpell']);
    });
});
