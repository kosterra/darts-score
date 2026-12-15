import { describe, expect, it } from 'vitest';
import { curveLength, hitRatePoints, usualHitRate } from './hit.rate';
import { BULLS, DOUBLES_AROUND, SCORING, SINGLES, TREBLES } from '../rules/trainings';

describe('hitRatePoints', () => {
    it('the treble rate after every dart: only a treble of the number is a hit', () => {
        const rates = hitRatePoints(TREBLES, ['T20', 'S20', 'T19', 'T20'], { number: 20, darts: 30 }).map(point => point.score);
        expect(rates).toEqual([100, 50, 33.3, 50]);
    });

    it('the bullseye and the outer bull both hit the bull', () => {
        expect(hitRatePoints(BULLS, ['D25', 'S25', '0', '0'], { darts: 30 }).map(point => point.score)).toEqual([100, 100, 66.7, 50]);
    });

    it('a hit-or-miss training: H is a hit', () => {
        expect(hitRatePoints(DOUBLES_AROUND, ['M', 'M', 'H'], {}).map(point => point.score)).toEqual([0, 0, 33.3]);
    });

    it('below the usual rate amber, at or above it green; the first visit and without a usual rate green', () => {
        const darts = ['0', '0', 'T20', '0', 'T20', 'T20'];
        expect(hitRatePoints(TREBLES, darts, { number: 20 }, 40).map(point => point.risk)).toEqual(['safe', 'safe', 'warn', 'warn', 'safe', 'safe']);
        expect(hitRatePoints(TREBLES, darts, { number: 20 }).every(point => point.risk === 'safe')).toBe(true);
    });
});

describe('usualHitRate', () => {
    const entry = (player, darts, createdAt, settings = { number: 20, darts: 30 }) => ({ player: { id: player }, darts, settings, createdAt });

    it('the average of the player\'s latest ten attempts with the same settings', () => {
        const entries = [
            entry('p1', ['T20', '0'], '2026-01-01'),
            entry('p1', ['T20', 'T20', '0', '0'], '2026-01-02'),
            // another player, another treble: not counted
            entry('p2', ['T20'], '2026-01-03'),
            entry('p1', ['T19'], '2026-01-04', { number: 19, darts: 30 }),
            // older than the ten latest: not counted
            ...Array.from({ length: 9 }, (_, index) => entry('p1', ['0'], `2025-0${index + 1}-01`)),
        ];
        // 50 %, 50 % and eight older ones at 0 %
        expect(usualHitRate(TREBLES, entries, 'p1', { number: 20, darts: 30 })).toBe(10);
    });

    it('none without an attempt', () => {
        expect(usualHitRate(BULLS, [], 'p1', { darts: 30 })).toBeNull();
        expect(usualHitRate(BULLS, null, 'p1', { darts: 30 })).toBeNull();
    });
});

describe('the single rate of Singles practice at Random', () => {
    it('each dart against the single of its visit', () => {
        const settings = { number: 'random', darts: 30, targets: [5, 17, 3, 5, 17, 3, 5, 17, 3, 5] };
        expect(hitRatePoints(SINGLES, ['S5', 'S5', 'S5', 'S17', 'S5', 'S17'], settings).map(point => point.score)).toEqual([100, 100, 100, 100, 80, 83.3]);
    });
});

describe('the average curve of Scoring', () => {
    it('the 3-dart average after every visit, the first visit green, below the usual average amber', () => {
        const darts = ['T20', 'S20', 'S20', 'S5', 'S1', 'S20', 'T20', 'T20', 'S20'];
        expect(hitRatePoints(SCORING, darts, { darts: 30 }).map(point => point.score)).toEqual([100, 63, 88.7]);
        expect(hitRatePoints(SCORING, [...darts, 'T20'], { darts: 30 })).toHaveLength(3);
        expect(hitRatePoints(SCORING, darts, { darts: 30 }, 70).map(point => point.risk)).toEqual(['safe', 'warn', 'safe']);
    });

    it('one step per visit: 30 darts are ten visits, nine steps', () => {
        expect(curveLength(SCORING, { darts: 30 })).toBe(9);
        expect(curveLength(SCORING, { darts: 99 })).toBe(32);
        expect(curveLength(TREBLES, { darts: 30 })).toBe(29);
    });

    it('the usual average: the averages the latest attempts ended at', () => {
        const entries = [
            { player: { id: 'p1' }, settings: { darts: 30 }, darts: Array(30).fill('S20'), createdAt: '2026-12-01' },
            { player: { id: 'p1' }, settings: { darts: 30, mode: 'coach' }, darts: Array(30).fill('T20'), createdAt: '2026-12-02' },
        ];
        expect(usualHitRate(SCORING, entries, 'p1', { darts: 30 })).toBe(120);
    });
});
