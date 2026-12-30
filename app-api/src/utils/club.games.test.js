import { describe, expect, it } from 'vitest';
import { clubGamesFilter, countedPlayers, guestClubsOf, inClubGames, ownView } from './club.games.js';

describe('the games a club counts', () => {
    it('are its own and the shared matches its players played for it', () => {
        expect(clubGamesFilter('c1')).toEqual({ $or: [{ club: 'c1' }, { guestClubs: 'c1' }] });
        expect(inClubGames({ players: 'p1' }, 'c1')).toEqual({ players: 'p1', $and: [{ $or: [{ club: 'c1' }, { guestClubs: 'c1' }] }] });
        // an $or of the query stays as it is, the clubs come beside it
        expect(inClubGames({ $or: [{ a: 1 }], $and: [{ b: 2 }] }, 'c1')).toEqual({ $or: [{ a: 1 }], $and: [{ b: 2 }, { $or: [{ club: 'c1' }, { guestClubs: 'c1' }] }] });
        expect(inClubGames(null, 'c1')).toEqual({ $and: [{ $or: [{ club: 'c1' }, { guestClubs: 'c1' }] }] });
    });

    it('know the guest clubs of a match from the entries', () => {
        const tournament = { club: 'host', entries: [{ player: 'a', club: 'host' }, { player: 'b', club: 'guest' }, { player: 'c', club: 'other' }, { player: 'd', club: 'guest' }] };
        expect(guestClubsOf(tournament, ['a', 'b'])).toEqual(['guest']);
        expect(guestClubsOf(tournament, ['b', 'd'])).toEqual(['guest']);
        expect(guestClubsOf(tournament, ['b', 'c'])).toEqual(['guest', 'other']);
        expect(guestClubsOf(tournament, ['a'])).toEqual([]);
    });

    it('count only the club\'s own players in a shared match', () => {
        const known = new Set(['a', 'g']);
        expect(countedPlayers({ players: ['a', 'x'] }, known)).toEqual(['a', 'x']);
        expect(countedPlayers({ players: ['a', 'x'], guestClubs: ['c2'] }, known)).toEqual(['a']);
        expect(ownView({ players: ['a', 'x'], guestClubs: ['c2'], id: 1 }, known)).toEqual({ players: ['a'], guestClubs: ['c2'], id: 1 });
        const own = { players: ['a', 'x'] };
        expect(ownView(own, known)).toBe(own);
    });
});
