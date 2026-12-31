import { describe, expect, it } from 'vitest';
import { leadersFrom } from './game.leaders.controller.js';

const members = new Set(['a', 'b', 'c']);

describe('leadersFrom', () => {
    it('names the member with the most wins in each game, the rules games by kind', () => {
        const leaders = leadersFrom([
            { type: 'x01', players: ['a', 'b'], winners: ['a'] },
            { type: 'x01', players: ['a', 'b'], winners: ['b'] },
            { type: 'x01', players: ['b', 'c'], winners: ['b'] },
            { type: 'rules', kind: 'killer', players: ['a', 'c'], winners: ['c'] },
        ], members);
        expect(leaders).toEqual({
            x01: { player: 'b', wins: 2, games: 3 },
            killer: { player: 'c', wins: 1, games: 1 },
        });
    });

    it('puts the fewer games first on equal wins', () => {
        const leaders = leadersFrom([
            { type: 'cricket', players: ['a', 'b'], winners: ['a'] },
            { type: 'cricket', players: ['a', 'b'], winners: ['b'] },
            { type: 'cricket', players: ['b', 'c'], winners: ['c'] },
        ], members);
        expect(leaders.cricket).toEqual({ player: 'c', wins: 1, games: 1 });
    });

    it('leaves out games alone, guests and games nobody won', () => {
        const leaders = leadersFrom([
            { type: 'clock', players: ['a'], winners: ['a'] },
            { type: 'elimination', players: ['guest', 'a'], winners: ['guest'] },
        ], members);
        expect(leaders).toEqual({});
    });

    it('counts both partners of a pair that won', () => {
        const leaders = leadersFrom([{ type: 'x01', players: ['a', 'b', 'c', 'guest'], winners: ['a', 'c'] }], members);
        expect(leaders.x01).toEqual({ player: 'a', wins: 1, games: 1 });
    });
});
