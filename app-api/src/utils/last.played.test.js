import { describe, expect, it } from 'vitest';
import { lastPlayed } from './last.played.js';

describe('lastPlayed', () => {
    it('names the start of the newest game of each kind, null for one never played', () => {
        const day = (n) => new Date(Date.UTC(2026, 11, n));
        const result = lastPlayed({
            x01Games: [{ createdAt: day(1) }, { createdAt: day(5) }],
            cricketGames: [],
            rulesGames: [{ kind: 'killer', createdAt: day(2) }, { kind: 'shanghai', createdAt: day(3) }, { kind: 'killer', createdAt: day(4) }, { kind: 'bobs27', createdAt: day(6) }],
        });
        expect(result).toEqual({ x01: day(5), cricket: null, elimination: null, clock: null, rules: { killer: day(4), shanghai: day(3) } });
    });
});
