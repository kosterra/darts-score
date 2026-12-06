import { describe, expect, it } from 'vitest';

import { aimFiguresOf, aimFindings, coachOf, doubleFiguresOf, doubleFindings, isDirected, missDirection, progressOf, sumFigures, x01Findings } from './coach';
import { tipOf, drillLine } from './coach.tips';
import { BOARD, CENTRE } from '../../utils/dartboard.geometry';

// a point on the board: in the wedge of a number, at a radius, turned by some degrees (positive: counter-clockwise)
const at = (number, radius, turn = 0) => {
    const angle = (90 - 18 * BOARD.indexOf(number) + turn) * Math.PI / 180;
    return [CENTRE + radius * Math.cos(angle), CENTRE - radius * Math.sin(angle)];
};
const point = ([x, y]) => ({ x, y });

// a training of Singles practice at the 20 in the Coach mode: [dart, position] in the order thrown
const singles = (darts, number = 20) => ({
    kind: 'singles',
    settings: { number, darts: darts.length, mode: 'coach' },
    darts: darts.map(([dart]) => dart),
    positions: darts.map(([, position]) => position),
});
const repeat = (count, entry) => Array.from({ length: count }, () => entry);
// the misses spread evenly through the hits, as they come in a training (not all at its end)
const spread = (hits, misses) => {
    const total = hits.length + misses.length;
    const at = new Set(misses.map((_, index) => Math.floor((index + 0.5) * total / misses.length)));
    const out = [];
    let hit = 0;
    let miss = 0;
    for (let index = 0; index < total; index += 1) out.push(at.has(index) && miss < misses.length ? misses[miss++] : hits[hit++] ?? misses[miss++]);
    return out;
};

const HIT = ['S20', at(20, 130)];
const LEFT = ['S5', at(20, 130, 14)];
const RIGHT = ['S1', at(20, 130, -14)];

describe('where a miss went', () => {
    it('beside the 20 is left or right, beyond its double too high', () => {
        expect(missDirection(point(at(20, 130, 14)), 20).x).toBeLessThan(0);
        expect(missDirection(point(at(20, 130, -14)), 20).x).toBeGreaterThan(0);
        expect(missDirection(point(at(20, 160)), 20).y).toBeGreaterThan(0);
        // in the single, or the treble inside it: on the line
        expect(missDirection(point(at(20, 130)), 20)).toBeNull();
        expect(missDirection(point(at(20, 96)), 20)).toBeNull();
    });

    it('at the 19 at the bottom the double is too low; at the 16 on the left the 8 is above', () => {
        expect(missDirection(point(at(19, 160)), 19).y).toBeLessThan(0);
        const towardsEight = missDirection(point(at(16, 130, -14)), 16);
        expect(Math.abs(towardsEight.y)).toBeGreaterThan(Math.abs(towardsEight.x));
        expect(towardsEight.y).toBeGreaterThan(0);
    });

    it('aiming at the treble, the outer single is too high and the inner one too low', () => {
        expect(missDirection(point(at(20, 130)), 20, 'treble').y).toBeGreaterThan(0);
        expect(missDirection(point(at(20, 60)), 20, 'treble').y).toBeLessThan(0);
        expect(missDirection(point(at(20, 96)), 20, 'treble')).toBeNull();
    });
});

describe('the coach of Singles and Treble practice', () => {
    it('counts the misses by side from where they landed', () => {
        const figures = aimFiguresOf(singles(spread(repeat(20, HIT), [...repeat(6, LEFT), ...repeat(4, RIGHT)])));
        expect(figures).toMatchObject({ darts: 30, hits: 20, placed: 30, sides: { left: 6, right: 4, high: 0, low: 0 }, unknown: 0 });
        expect(isDirected(figures)).toBe(true);
    });

    it('darts to both sides: the throw does not stay in one line', () => {
        const [focus] = aimFindings(aimFiguresOf(singles(spread(repeat(20, HIT), [...repeat(5, LEFT), ...repeat(5, RIGHT)]))));
        expect(focus).toMatchObject({ id: 'lateralScatter', metric: 'lateral', params: { left: 5, right: 5, number: 20 } });
        expect(focus.drill).toEqual({ kind: 'singles', settings: { number: 20, darts: 60, mode: 'coach' } });
        expect(tipOf(focus).finding).toBe('33 % of your darts landed beside the 20: 5 on the left, 5 on the right.');
        expect(drillLine(focus.drill)).toBe('Singles practice · 20 · 60 darts · Coach');
    });

    it('darts to one side: the line', () => {
        const [focus] = aimFindings(aimFiguresOf(singles(spread(repeat(21, HIT), [...repeat(8, LEFT), RIGHT]))));
        expect(focus.id).toBe('pullLeft');
    });

    it('nothing stands out: the next step is the treble', () => {
        const [focus] = aimFindings(aimFiguresOf(singles(repeat(30, HIT))));
        expect(focus.id).toBe('steady');
        expect(focus.drill.kind).toBe('trebles');
    });

    it('the buttons (the Simple mode) do not say where a miss went: play in the Coach mode', () => {
        const simple = { kind: 'singles', settings: { number: 20, darts: 30 }, darts: spread(repeat(24, 'S20'), repeat(6, '0')) };
        const figures = aimFiguresOf(simple);
        expect(isDirected(figures)).toBe(false);
        expect(aimFindings(figures)[0].id).toBe('needDirections');
    });

    it('the third dart of a visit, from either mode', () => {
        const darts = [];
        for (let visit = 0; visit < 10; visit += 1) darts.push('S20', 'S20', visit < 7 ? '0' : 'S20');
        const [focus] = aimFindings(aimFiguresOf({ kind: 'singles', settings: { number: 20, darts: 30 }, darts }));
        expect(focus).toMatchObject({ id: 'thirdDart', params: { first: 1, third: 0.3 } });
    });

    it('too few darts say nothing', () => {
        expect(aimFindings(aimFiguresOf(singles(repeat(12, LEFT))))).toEqual([]);
    });

    it('got better: the first trainings against the last', () => {
        const history = [8, 7, 7, 4, 3, 3].map(left => aimFiguresOf(singles(spread(repeat(30 - left, HIT), repeat(left, LEFT)))));
        const progress = progressOf('left', history);
        expect(progress.better).toBe(true);
        expect(progress.count).toBe(6);
        expect(progressOf('left', history.slice(0, 3))).toBeNull();
        expect(sumFigures(history).darts).toBe(180);
    });
});

describe('the coach of the doubles and of X01', () => {
    it('the hit rate on each double over Bob\'s 27 and Doubles around the board', () => {
        // Bob's 27: a hit with the first dart at the even doubles, none at the odd ones (a high start keeps it going)
        const darts = [];
        for (let number = 1; number <= 21; number += 1) darts.push(...(number % 2 === 0 ? ['H', 'M', 'M'] : ['M', 'M', 'M']));
        const perDouble = doubleFiguresOf([{ kind: 'bobs27', settings: {}, darts }, { kind: 'bobs27', settings: {}, darts }]);
        expect(perDouble.find(entry => entry.number === 2)).toMatchObject({ darts: 6, hits: 2 });
        const doubles = doubleFiguresOf(Array.from({ length: 2 }, () => ({ kind: 'doublesaround', settings: {}, darts: Array.from({ length: 21 }, (_, index) => (index % 2 ? ['M', 'M', 'H'] : ['H'])).flat() })));
        const [finding] = doubleFindings(doubles);
        expect(finding.id).toBe('doubles');
        expect(finding.params.worst).toHaveLength(3);
    });

    it('X01 against the bot: a low checkout rate, the finishing far behind the scoring', () => {
        expect(x01Findings({ finished: 10, checkout: { rate: 15, hit: 6, total: 40 }, scoring: 60, finishing: 30 }).map(finding => finding.id)).toEqual(['checkouts', 'finishing']);
        expect(x01Findings({ finished: 10, checkout: { rate: 40, hit: 16, total: 40 }, scoring: 60, finishing: 50 })).toEqual([]);
    });

    it('the dashboard: the biggest thing first, the others after it', () => {
        const coach = coachOf({
            aim: [singles(spread(repeat(20, HIT), [...repeat(5, LEFT), ...repeat(5, RIGHT)]))],
            bot: { finished: 10, checkout: { rate: 20, hit: 8, total: 40 }, scoring: 50, finishing: 40 },
        });
        expect(coach.focus.id).toBe('lateralScatter');
        expect(coach.others.map(finding => finding.id)).toEqual(['checkouts']);
        expect(coachOf({}).empty).toBe(true);
    });
});
