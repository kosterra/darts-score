import { describe, expect, it } from 'vitest';
import { recentTrainings } from './recent.trainings.js';

const at = (day) => new Date(`2026-12-${String(day).padStart(2, '0')}T10:00:00Z`);

describe('recentTrainings', () => {
    it('lists the latest trainings of every kind, newest first, without hidden players and unfinished bots', () => {
        const list = recentTrainings({
            atc: [{ _id: 'a1', player: { id: 'p1' }, createdAt: at(3), scoring: 'Darts', darts: 40, mode: 'All' }],
            bots: [
                { _id: 'b1', players: ['bot', 'p2'], hasWinner: true, createdAt: at(5), playerModels: { p2: { hasWonGame: true, averages: { game: { overall: 52.34 } } } } },
                { _id: 'b2', players: ['p1', 'bot'], hasWinner: false, createdAt: at(6), playerModels: {} },
            ],
            rules: [
                { _id: 'r1', kind: 'bobs27', player: { id: 'p3' }, createdAt: at(4), score: 210, settings: {} },
                { _id: 'r2', kind: 'scoring', player: { id: 'p4' }, createdAt: at(7), score: 60, settings: { darts: 30 } },
            ],
            hidden: ['p4'],
        });
        expect(list.map(entry => entry.id)).toEqual(['b1', 'r1', 'a1']);
        expect(list[0]).toMatchObject({ kind: 'x01', player: 'p2', average: 52.3, won: true });
        expect(list[2]).toMatchObject({ kind: 'atc', player: 'p1', darts: 40, mode: 'All' });
        expect(recentTrainings({ rules: [{ _id: 'r', kind: 'bobs27', player: { id: 'p' }, createdAt: at(1), score: 1 }], limit: 0 })).toEqual([]);
    });
});
