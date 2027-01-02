import { describe, expect, it, vi } from 'vitest';

const x01 = (id, at, visits) => ({ _id: id, players: ['p1', 'p2'], hasWinner: true, gameIsRunning: false, createdAt: new Date(at), updatedAt: new Date(at), startingScore: 301, legInMode: 'Straight In', legOutMode: 'Double Out', setMode: 'Best of', numberOfSets: 1, legMode: 'Best of', numberOfLegs: 1, visits });
const v = (player, ...darts) => ({ player, darts });
// p1 wins in March with a 180 and a 118 checkout, p2 wins in March and in July
const games = [
    x01('g1', '2026-03-10T19:00:00Z', [v('p1', 'T20', 'T20', 'T20'), v('p2', 'S1', 'S1', 'S1'), v('p1', 'S1', 'S1', 'S1'), v('p2', 'S1', 'S1', 'S1'), v('p1', 'T20', 'T18', 'D2')]),
    x01('g2', '2026-03-17T19:00:00Z', [v('p1', 'S1', 'S1', 'S1'), v('p2', 'T20', 'T20', 'T20'), v('p1', 'S1', 'S1', 'S1'), v('p2', 'T20', 'T11', 'D14')]),
    x01('g3', '2026-07-01T19:00:00Z', [v('p1', 'S1', 'S1', 'S1'), v('p2', 'T20', 'T20', 'T20'), v('p1', 'S1', 'S1', 'S1'), v('p2', 'T20', 'T11', 'D14')]),
];
const lean = (value) => ({ lean: async () => value, sort: () => ({ lean: async () => value }) });
const none = { find: () => lean([]) };
// the entries a where of the year review asks for: the span of createdAt, the player, the club and the kind
const inSpan = (entry, where) => (!where.createdAt?.$gte || entry.createdAt >= where.createdAt.$gte) && (!where.createdAt?.$lt || entry.createdAt < where.createdAt.$lt);
const matches = (entry, where) => inSpan(entry, where)
    && (!where['player.id'] || entry.player.id === where['player.id'])
    && (!where.club || entry.club === where.club) && (!where.kind || entry.kind === where.kind);
// Bob's 27 in the club: a best of 100 from 2025, 150 (a personal best) and 250 (a personal best and the club's record) in 2026;
// Catch 40 once, below Ben's
const rules = [
    { kind: 'bobs27', club: 'c1', player: { id: 'p1' }, score: 100, settings: {}, createdAt: new Date('2025-06-01T19:00:00Z') },
    { kind: 'bobs27', club: 'c1', player: { id: 'p1' }, score: 150, settings: {}, createdAt: new Date('2026-02-01T19:00:00Z') },
    { kind: 'bobs27', club: 'c1', player: { id: 'p2' }, score: 200, settings: {}, createdAt: new Date('2026-04-01T19:00:00Z') },
    { kind: 'bobs27', club: 'c1', player: { id: 'p1' }, score: 250, settings: {}, createdAt: new Date('2026-05-01T19:00:00Z') },
    { kind: 'catch40', club: 'c1', player: { id: 'p2' }, score: 30, settings: {}, createdAt: new Date('2026-05-01T19:00:00Z') },
    { kind: 'catch40', club: 'c1', player: { id: 'p1' }, score: 20, settings: {}, createdAt: new Date('2026-06-01T19:00:00Z') },
];
vi.mock('../models/db.model.js', () => ({
    default: {
        mongoose: { isValidObjectId: () => true },
        x01: { find: (where) => lean(games.filter(game => inSpan(game, where))) },
        cricket: none, elimination: none, clock: none, rulesGame: none,
        player: {
            findById: (id) => lean(id === 'p2' ? { nickname: 'Ben' } : { nickname: 'Anna', badges: [{ badge: 'max180-1', earnedAt: new Date('2026-03-10T19:30:00Z') }, { badge: 'old', earnedAt: new Date('2025-05-01T00:00:00Z') }] }),
            find: () => lean([{ _id: 'p2', nickname: 'Ben' }, { _id: 'p4', nickname: 'Dario' }]),
        },
        atc: { find: (where) => lean(where.createdAt.$lt.getUTCFullYear() === 2026 ? [{ createdAt: new Date('2026-01-12T19:00:00Z') }, { createdAt: new Date('2026-01-20T19:00:00Z') }] : []) },
        // one finished game against the bot, one left unfinished
        x01Training: { find: (where) => lean(where.createdAt.$lt.getUTCFullYear() === 2026 && where.hasWinner === true ? [{ createdAt: new Date('2026-01-28T19:00:00Z') }] : []) },
        rulesTraining: { find: (where) => lean(rules.filter(entry => matches(entry, where))) },
    },
}));

const { reviewYears, yearReview } = await import('./year.review.js');

describe('your year in darts', () => {
    it('counts the games, the wins, the X01 records, the busiest month and the rival', async () => {
        const review = await yearReview('p1', 2026);
        expect(review.games).toMatchObject({ total: 3, together: 3, wins: 1, winRate: 33, byType: { x01: 3 } });
        expect(review.x01).toMatchObject({ games: 3, oneEighties: 1, highestCheckout: 118 });
        expect(review.x01.bestGame.game).toBe('g1');
        expect(review.days).toBe(3);
        expect(review.busiestMonth).toEqual({ month: 3, games: 2 });
        expect(review.opponent).toMatchObject({ id: 'p2', nickname: 'Ben', games: 3, wins: 1, losses: 2 });
        expect(review.beaten).toMatchObject({ id: 'p2', wins: 1 });
        expect(review.nemesis).toMatchObject({ id: 'p2', losses: 2 });
        expect(review.streaks).toEqual({ wins: 1, bestDay: { day: '2026-03-10', games: 1 }, daysInARow: null, weeksInARow: { weeks: 3, from: '2026-01-12' } });
        expect(review.moments).toMatchObject({ bigFish: 0, tonPlusFinishes: 1 });
        // the trainings: 2 Around the Clock (as many as Bob's 27, the first counted), 1 against the bot, 3 of the rules; two personal bests, the record of Bob's 27
        expect(review.trainings).toBe(6);
        expect(review.training).toEqual({ total: 6, mostTrained: { kind: 'atc', count: 2 }, personalBests: 2, clubRecords: ['bobs27'] });
        // nothing played in 2025, but a training: the year before to compare with
        expect(review.previous).toMatchObject({ year: 2025, games: 0, trainings: 1, average: null });
        expect(review.badges.count).toBe(1);
        expect(review.badges.latest[0]).toMatchObject({ id: 'max180-1', earnedAt: new Date('2026-03-10T19:30:00Z') });
    });

    it('takes no partner of doubles as the rival', async () => {
        // p1 and p3 against p4 and p5 four times, against p6 and p7 once: p1 and p3 check out 301 together
        const doubles = (id, opponents = ['p4', 'p5']) => ({
            ...x01(id, '2026-09-01T19:00:00Z', [v('p1', 'T20', 'T20', 'T20'), v(opponents[0], 'S1', 'S1', 'S1'), v('p3', 'T20', 'T11', 'D14')]),
            doubles: true,
            players: ['p1', opponents[0], 'p3', opponents[1]],
        });
        const added = [...['d1', 'd2', 'd3', 'd4'].map(id => doubles(id)), doubles('d5', ['p6', 'p7'])];
        games.push(...added);
        try {
            const review = await yearReview('p1', 2026);
            expect(review.games).toMatchObject({ total: 8, wins: 6 });
            expect(review.opponent).toMatchObject({ id: 'p4', games: 4, wins: 4 });
        } finally {
            games.splice(games.length - added.length, added.length);
        }
    });

    it('finds the most days in a row', async () => {
        const { daysInARow } = await import('./year.review.js');
        expect(daysInARow(['2026-03-01', '2026-03-02', '2026-03-02', '2026-03-05', '2026-03-06', '2026-03-07'])).toEqual({ days: 3, from: '2026-03-05' });
        expect(daysInARow([])).toEqual({ days: 0, from: null });
    });

    it('counts the weeks in a row, Monday to Sunday', async () => {
        const { weeksInARow } = await import('./year.review.js');
        // 2026-03-01 is a Sunday: the 1st and the 2nd are two weeks; a gap of a week breaks the run
        expect(weeksInARow(['2026-03-01', '2026-03-02', '2026-03-08', '2026-03-16', '2026-03-31', '2026-04-06', '2026-04-13'])).toEqual({ weeks: 3, from: '2026-03-31' });
        expect(weeksInARow(['2026-03-02', '2026-03-08'])).toEqual({ weeks: 1, from: '2026-03-02' });
        expect(weeksInARow([])).toEqual({ weeks: 0, from: null });
    });

    it('has a year to look back at from the first game on', () => {
        expect(reviewYears(new Date('2024-06-01'), new Date('2026-12-01'))).toEqual([2026, 2025, 2024]);
        expect(reviewYears(null)).toEqual([]);
    });
});
