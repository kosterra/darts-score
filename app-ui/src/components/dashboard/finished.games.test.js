import { describe, expect, it } from 'vitest';
import { finishedGames } from './finished.games';

describe('finishedGames', () => {
    it('keeps the finished games of the recent ones', () => {
        expect(finishedGames({ recentGames: [{ id: 'g1', running: true }, { id: 'g2' }] }).map(game => game.id)).toEqual(['g2']);
        expect(finishedGames(null)).toEqual([]);
    });
});
