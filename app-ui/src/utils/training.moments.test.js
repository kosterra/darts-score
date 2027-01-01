import { describe, it, expect } from 'vitest';
import { trainingVisitMoment, trainingVisitTon } from './training.moments';
import { trainingOf } from '../rules/trainings';

const T = (kind) => trainingOf(kind);

describe('trainingVisitMoment', () => {
    it('celebrates a 180 in Shortest leg and Scoring once the visit is complete', () => {
        expect(trainingVisitMoment(T('shortleg'), { settings: { legs: 3 }, darts: ['T20', 'T20'] })).toBeNull();
        expect(trainingVisitMoment(T('shortleg'), { settings: { legs: 3 }, darts: ['T20', 'T20', 'T20'] })).toEqual({ kind: 'oneEighty' });
        expect(trainingVisitMoment(T('scoring'), { settings: { darts: 30 }, darts: ['T20', 'T20', 'T20'] })).toEqual({ kind: 'oneEighty' });
    });

    it('celebrates a nine-darter and a high finish in Shortest leg, not a bust', () => {
        const nine = ['T20', 'T20', 'T20', 'T20', 'T20', 'T20', 'T20', 'T19', 'D12'];
        expect(trainingVisitMoment(T('shortleg'), { settings: { legs: 3 }, darts: nine })).toEqual({ kind: 'nineDarter' });
        // 141 after six darts: T20 T20 T20 busts
        expect(trainingVisitMoment(T('shortleg'), { settings: { legs: 3 }, darts: [...nine.slice(0, 6), 'T20', 'T20', 'T20'] })).toBeNull();
        // 141, then S1 S1 S1 leaves 138, checked out T20 T18 D12 in the 12th dart
        expect(trainingVisitMoment(T('shortleg'), { settings: { legs: 3 }, darts: [...nine.slice(0, 6), 'S1', 'S1', 'S1', 'T20', 'T18', 'D12'] })).toEqual({ kind: 'checkout', checkout: 138 });
    });

    it('celebrates a checkout of 100 or more in 121 Checkout', () => {
        expect(trainingVisitMoment(T('checkout121'), { settings: {}, darts: ['T20', 'S11', 'D25'] })).toEqual({ kind: 'bull', checkout: 121 });
    });

    it('has nothing for Hit and Miss', () => {
        expect(trainingVisitMoment(T('bobs27'), { settings: {}, darts: ['H', 'H', 'H'] })).toBeNull();
    });
});

describe('trainingVisitTon', () => {
    it('knows a ton of 100 to 179 once the visit is complete', () => {
        expect(trainingVisitTon(T('scoring'), { settings: { darts: 30 }, darts: ['T20', 'T20'] })).toBeNull();
        expect(trainingVisitTon(T('scoring'), { settings: { darts: 30 }, darts: ['T20', 'T20', 'S20'] })).toBe(140);
        expect(trainingVisitTon(T('shortleg'), { settings: { legs: 3 }, darts: ['T20', 'S20', 'S20'] })).toBe(100);
        expect(trainingVisitTon(T('scoring'), { settings: { darts: 30 }, darts: ['T20', 'S20', 'S19'] })).toBeNull();
        // a 180 has its own celebration
        expect(trainingVisitTon(T('scoring'), { settings: { darts: 30 }, darts: ['T20', 'T20', 'T20'] })).toBeNull();
    });

    it('has no ton in a bust', () => {
        // 141 after six darts: T20 T19 S25 (142) busts
        const six = ['T20', 'T20', 'T20', 'T20', 'T20', 'T20'];
        expect(trainingVisitTon(T('shortleg'), { settings: { legs: 3 }, darts: [...six, 'T20', 'T19', 'S25'] })).toBeNull();
        expect(trainingVisitTon(T('shortleg'), { settings: { legs: 3 }, darts: [...six, 'T20', 'T20', 'T1'] })).toBe(123);
        expect(trainingVisitTon(T('bobs27'), { settings: {}, darts: ['H', 'H', 'H'] })).toBeNull();
    });
});
