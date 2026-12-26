import { describe, expect, it } from 'vitest';
import { trainingOf } from '../rules/trainings';
import { trainingStanding } from './training.standing';

const entry = (kind, player, score, daysAgo, settings = {}, playLevels = []) => ({
    kind, settings, score, player: { id: player }, createdAt: new Date(Date.UTC(2026, 11, 20 - daysAgo)).toISOString(), playLevels,
});
const level = (player, value) => [{ player, level: value }];

describe('where a player stands in a training, for the header', () => {
    it('the best in the training\'s direction, the usual result of the latest ten, the level played at most often', () => {
        const bobs = trainingOf('bobs27');
        const entries = [
            entry('bobs27', 'p1', 200, 1, {}, level('p1', 'pro')),
            entry('bobs27', 'p1', 350, 2, {}, level('p1', 'worldClass')),
            entry('bobs27', 'p1', 250, 3, {}, level('p1', 'pro')),
            entry('bobs27', 'p2', 900, 1, {}, level('p2', 'elite')),
        ];
        expect(trainingStanding(bobs, entries, 'p1', {})).toEqual({ attempts: 3, best: 350, usual: 267, level: 'pro' });
        // fewer darts are better in Doubles around the board
        const around = trainingOf('doublesaround');
        expect(trainingStanding(around, [entry('doublesaround', 'p1', 60, 1), entry('doublesaround', 'p1', 45, 2)], 'p1', {}).best).toBe(45);
    });

    it('only the attempts with the same settings count; none yet is the first attempt, not loaded yet nothing', () => {
        const trebles = trainingOf('trebles');
        const entries = [entry('trebles', 'p1', 40, 1, { number: 19, darts: 30 })];
        expect(trainingStanding(trebles, entries, 'p1', { number: 20, darts: 30 })).toEqual({ attempts: 0, best: null, usual: null, level: null });
        expect(trainingStanding(trebles, null, 'p1', { number: 20, darts: 30 })).toBeNull();
    });

    it('on a tie the newer level', () => {
        const bobs = trainingOf('bobs27');
        const entries = [entry('bobs27', 'p1', 300, 1, {}, level('p1', 'worldClass')), entry('bobs27', 'p1', 200, 2, {}, level('p1', 'pro'))];
        expect(trainingStanding(bobs, entries, 'p1', {}).level).toBe('worldClass');
    });
});
