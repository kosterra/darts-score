import { describe, expect, it } from 'vitest';
import { podiumPlace, rankConditions, recentTrainings } from './recent.trainings.js';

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

    it('compares a training with the same kind and board', () => {
        expect(rankConditions({ kind: 'atc', mode: 'All', darts: 40 }, {})).toEqual({ board: { mode: { $in: ['All', null] }, scoring: 'Darts', darts: { $ne: null } }, better: { darts: { $lt: 40 } } });
        expect(rankConditions({ kind: 'atc', mode: 'Double', timeMs: 9000 }, {}).better).toEqual({ timeMs: { $lt: 9000 } });
        expect(rankConditions({ kind: 'x01', average: 50 }, {})).toBeNull();
        expect(rankConditions({ kind: 'doublesaround', score: 40 }, { boardCondition: {}, higherIsBetter: false })).toEqual({ board: { kind: 'doublesaround' }, better: { score: { $lt: 40 } } });
        expect(rankConditions({ kind: 'bobs27', score: 85 }, { boardCondition: { 'settings.x': 1 }, higherIsBetter: true })).toEqual({ board: { kind: 'bobs27', 'settings.x': 1 }, better: { score: { $gt: 85 } } });
    });

    it('puts the best three on the podium once there are more than three', () => {
        expect(podiumPlace(4, 0)).toBe(1);
        expect(podiumPlace(10, 2)).toBe(3);
        expect(podiumPlace(10, 3)).toBeNull();
        expect(podiumPlace(3, 0)).toBeNull();
    });
});
