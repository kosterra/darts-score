import { describe, expect, it } from 'vitest';
import { returnPathOf } from './return.path';

describe('the page to come back to after logging in again', () => {
    it('is the page the session ended on, as the router knows it', () => {
        expect(returnPathOf({ pathname: '/games', search: '?type=x01', hash: '' })).toBe('/games?type=x01');
        expect(returnPathOf({ pathname: '/de/players/p1', search: '', hash: '#rating' })).toBe('/players/p1#rating');
        expect(returnPathOf({ pathname: '/de' })).toBe('/');
    });

    it('is never a page of logging in, which would leave the page empty', () => {
        expect(returnPathOf({ pathname: '/login' })).toBeNull();
        expect(returnPathOf({ pathname: '/de/login/' })).toBeNull();
        expect(returnPathOf({ pathname: '/register' })).toBeNull();
    });
});
