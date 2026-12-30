import { describe, expect, it } from 'vitest';
import { deletesAt, deletesOnItsOwn, KEEP_DAYS, WARN_DAYS } from './abandoned.games.js';

const DAY = 24 * 60 * 60 * 1000;
const at = (iso) => new Date(iso);

describe('a game left running', () => {
    it('goes 30 days after its last change', () => {
        const game = { gameIsRunning: true, hasWinner: false, updatedAt: at('2026-12-01T10:00:00Z') };
        expect(deletesAt(game, at('2026-01-01T00:00:00Z'))).toEqual(new Date(at('2026-12-01T10:00:00Z').getTime() + KEEP_DAYS * DAY));
    });

    it('gets 10 days when it was older already as the rule came in', () => {
        const game = { gameIsRunning: true, hasWinner: false, updatedAt: at('2026-10-01T10:00:00Z') };
        expect(deletesAt(game, at('2026-12-27T00:00:00Z'))).toEqual(new Date(at('2026-12-27T00:00:00Z').getTime() + WARN_DAYS * DAY));
    });

    it('is never deleted on its own when finished or a match of a tournament or a league', () => {
        const old = { gameIsRunning: true, hasWinner: false, updatedAt: at('2026-01-01T00:00:00Z') };
        expect(deletesOnItsOwn(old)).toBe(true);
        expect(deletesAt({ ...old, hasWinner: true }, at('2026-01-01'))).toBeNull();
        expect(deletesAt({ ...old, gameIsRunning: false }, at('2026-01-01'))).toBeNull();
        expect(deletesAt({ ...old, tournament: { id: 'abc' } }, at('2026-01-01'))).toBeNull();
        expect(deletesAt({ ...old, league: { id: 'abc' } }, at('2026-01-01'))).toBeNull();
    });
});
