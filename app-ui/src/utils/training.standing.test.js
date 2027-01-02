import { describe, expect, it } from 'vitest';
import { trainingOf } from '../rules/trainings';
import { trainingStanding, usualFigure, usualMove } from './training.standing';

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

    it('the usual result is the mean of the scores: darts as darts (not the hit rate of the curve), a rate to one decimal', () => {
        const around = trainingOf('doublesaround');
        const withDarts = (score, daysAgo) => ({ ...entry('doublesaround', 'p1', score, daysAgo), darts: Array.from({ length: score }, (_, index) => (index % 2 ? 'H' : 'M')) });
        expect(trainingStanding(around, [withDarts(40, 1), withDarts(45, 2)], 'p1', {}).usual).toBe(43);
        const trebles = trainingOf('trebles');
        const settings = { number: 20, darts: 30 };
        expect(trainingStanding(trebles, [entry('trebles', 'p1', 40, 1, settings), entry('trebles', 'p1', 43, 2, settings), entry('trebles', 'p1', 37, 3, settings)], 'p1', settings).usual).toBe(40);
        expect(trainingStanding(trebles, [entry('trebles', 'p1', 40, 1, settings), entry('trebles', 'p1', 43, 2, settings)], 'p1', settings).usual).toBe(41.5);
    });

    it('on a tie the newer level', () => {
        const bobs = trainingOf('bobs27');
        const entries = [entry('bobs27', 'p1', 300, 1, {}, level('p1', 'worldClass')), entry('bobs27', 'p1', 200, 2, {}, level('p1', 'pro'))];
        expect(trainingStanding(bobs, entries, 'p1', {}).level).toBe('worldClass');
    });
});

describe('how the usual result moved with an attempt, for the result', () => {
    const finished = (kind, score, entries) => ({ player: { id: 'p1' }, settings: {}, result: { score }, darts: [], entries });

    it('up and better when it rose, in the training\'s own direction', () => {
        const bobs = trainingOf('bobs27');
        expect(usualMove(bobs, finished('bobs27', 400, [entry('bobs27', 'p1', 300, 1), entry('bobs27', 'p1', 200, 2)]))).toEqual({ value: 300, move: '50', better: true });
        expect(usualMove(bobs, finished('bobs27', 100, [entry('bobs27', 'p1', 300, 1)]))).toEqual({ value: 200, move: '100', better: false });
        // fewer darts are better: the usual result going down is the arrow up
        const around = trainingOf('doublesaround');
        expect(usualMove(around, finished('doublesaround', 50, [entry('doublesaround', 'p1', 60, 1)]))).toEqual({ value: 55, move: '5', better: true });
    });

    it('no arrow when it stayed, nothing without an attempt before', () => {
        const bobs = trainingOf('bobs27');
        expect(usualMove(bobs, finished('bobs27', 300, [entry('bobs27', 'p1', 300, 1)])).move).toBeNull();
        expect(usualMove(bobs, finished('bobs27', 300, []))).toBeNull();
        expect(usualMove(bobs, finished('bobs27', 300, [entry('bobs27', 'p2', 300, 1)]))).toBeNull();
    });
});

describe('the usual value of a figure of the result', () => {
    it('the mean over the latest attempts with the same settings that have it', () => {
        const short = trainingOf('shortleg');
        const average = short.over.kpis[0].of;
        const withResult = (player, result, daysAgo, settings = { legs: 3 }) => ({ ...entry('shortleg', player, 20, daysAgo, settings), result });
        const entries = [
            withResult('p1', { average: 50 }, 1),
            withResult('p1', { average: 40 }, 2),
            // an older result without the figure, another board and another player do not count
            withResult('p1', {}, 3),
            withResult('p1', { average: 90 }, 4, { legs: 10 }),
            withResult('p2', { average: 99 }, 1),
        ];
        expect(usualFigure(short, entries, 'p1', { legs: 3 }, average)).toBe(45);
        expect(usualFigure(short, entries, 'p3', { legs: 3 }, average)).toBeNull();
        expect(usualFigure(short, null, 'p1', { legs: 3 }, average)).toBeNull();
        // the checkout rate as a share of the darts at a double
        expect(short.over.kpis[2].of({ doubles: 3, atDouble: 12 })).toBe(25);
        expect(short.over.facts({ bestCheckout: 40, bestVisit: 100, tons: [1, 0, 0], busts: 0 }).map(([label]) => label)).toEqual(['Highest checkout', 'Highest visit', '100+']);
    });
});
