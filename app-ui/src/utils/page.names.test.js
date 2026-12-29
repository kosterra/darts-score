import { describe, expect, it } from 'vitest';

import { namePage, noteLocation, previousOfKey } from './navigation.trail';
import { nameOfEntry } from './page.names';

const at = (key, pathname, search = '') => ({ key, pathname, search });

describe('the way back', () => {
    it('remembers the page before each entry, and a replaced entry keeps the one before it', () => {
        noteLocation(at('a', '/'), 'POP');
        noteLocation(at('b', '/players/p1'), 'PUSH');
        noteLocation(at('c', '/stats/games/x01/g1', '?tab=legs'), 'PUSH');
        noteLocation(at('c', '/stats/games/x01/g1', '?tab=legs'), 'PUSH'); // rendered again: nothing changes
        noteLocation(at('d', '/x01/g2'), 'REPLACE');
        expect(previousOfKey('b')).toEqual({ key: 'a', path: '/' });
        expect(previousOfKey('c')).toEqual({ key: 'b', path: '/players/p1' });
        expect(previousOfKey('d')).toEqual({ key: 'b', path: '/players/p1' });
        // going back adds nothing
        noteLocation(at('b', '/players/p1'), 'POP');
        expect(previousOfKey('b')).toEqual({ key: 'a', path: '/' });
    });

    it('names a page by the name it gave itself, else by its address; a running game has none', () => {
        namePage('p', 'Anna');
        expect(nameOfEntry({ key: 'p', path: '/players/p1' })).toBe('Anna');
        expect(nameOfEntry({ key: 'x', path: '/' })).toBe('Dashboard');
        expect(nameOfEntry({ key: 'x', path: '/games?type=x01' })).toBe('Games');
        expect(nameOfEntry({ key: 'x', path: '/tournaments/t1' })).toBe('Tournament');
        expect(nameOfEntry({ key: 'x', path: '/x01/g1' })).toBeNull();
        expect(nameOfEntry({ key: 'x', path: '/tournaments/t1/edit' })).toBeNull();
    });
});
