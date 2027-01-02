import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import supertest from 'supertest';

// the app reads these at import; set them before importing it
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL ||= 'silent';
process.env.SESSION_SECRET ||= '0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.MFA_KEY ||= 'abcdef0123456789abcdef0123456789abcdef0123456789';

/**
 * The club's latest trainings on its dashboard (recentTrainings of the club
 * statistics) through the real app: every kind, newest first, a game against
 * the bot only once finished, and the trainings of a player who keeps them to
 * themselves left out for the other members, shown to the club's admin.
 */

let mongod;
let db;
let app;
const state = {};
const api = () => supertest(app);
const DAY = 24 * 60 * 60 * 1000;

beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    db = (await import('../../src/models/db.model.js')).default;
    await db.mongoose.connect(mongod.getUri());
    app = (await import('../../index.js')).app;
    const { hashPassword } = await import('../../src/utils/auth.utils.js');

    const passwordHash = await hashPassword('Passw0rd!');
    const mkUser = (email) => db.user.create({ email, firstname: 'F', lastname: 'Tester', passwordHash });
    const [alice, carl] = await Promise.all([mkUser('alice@test.local'), mkUser('carl@test.local')]);
    const club = await db.club.create({ name: 'Training Darts Club', admins: [alice._id] });
    const mkPlayer = (nickname, extra = {}) => db.player.create({ nickname, firstname: nickname, lastname: 'Player', clubs: [club._id], dateOfBirth: new Date('1990-05-15'), ...extra });
    const [pat, pia] = await Promise.all([mkPlayer('Pat'), mkPlayer('Pia', { privateTrainings: true })]);
    await mkPlayer('Cal', { user: carl._id });
    const at = (days) => new Date(Date.now() - days * DAY);
    const ref = (player) => ({ id: String(player._id), nickname: player.nickname });

    await db.rulesTraining.create({ club: club._id, kind: 'bobs27', player: ref(pat), score: 210, createdAt: at(3) });
    await db.rulesTraining.create({ club: club._id, kind: 'bobs27', player: ref(pia), score: 400, createdAt: at(1) });
    // Singles practice for the podium: four of Pat's (more than three, so there is one), one of Pia's above them
    for (const [score, days] of [[50, 5], [40, 6], [30, 7], [20, 8]]) await db.rulesTraining.create({ club: club._id, kind: 'singles', player: ref(pat), score, createdAt: at(days) });
    await db.rulesTraining.create({ club: club._id, kind: 'singles', player: ref(pia), score: 60, createdAt: at(9) });
    await db.atc.create({ club: club._id, player: ref(pat), scoring: 'Time', timeMs: 9000, mode: 'All', createdAt: at(2) });
    await db.x01Training.collection.insertMany([
        { club: club._id, players: ['bot', String(pat._id)], hasWinner: true, createdAt: at(4), playerModels: { [String(pat._id)]: { hasWonGame: true, averages: { game: { overall: 48.26 } } } } },
        { club: club._id, players: ['bot', String(pat._id)], hasWinner: false, createdAt: at(0), playerModels: {} },
    ]);

    const login = async (email) => {
        const res = await api().post('/api/auth/login').send({ email, password: 'Passw0rd!' });
        if (res.status !== 200) throw new Error(`login ${email} failed: ${res.status} ${JSON.stringify(res.body)}`);
        return res.headers['set-cookie'];
    };
    Object.assign(state, { aliceUser: alice._id, alice: await login('alice@test.local'), carl: await login('carl@test.local'), club: String(club._id), pat: String(pat._id), pia: String(pia._id) });
}, 180000);

afterAll(async () => {
    await db?.mongoose.disconnect();
    await mongod?.stop();
});

const trainingsAs = async (cookie) => {
    const res = await api().get('/api/stats/club').set('Cookie', cookie).set('X-Club-Id', state.club);
    expect(res.status).toBe(200);
    return res.body.recentTrainings;
};

describe('the club\'s recent trainings', () => {
    it('lists every kind newest first, the bot only once finished, without a private player for a member', async () => {
        const list = (await trainingsAs(state.carl)).filter(entry => entry.kind !== 'singles');
        expect(list.map(entry => [entry.kind, entry.player])).toEqual([['atc', state.pat], ['bobs27', state.pat], ['x01', state.pat]]);
        expect(list[0]).toMatchObject({ mode: 'All', timeMs: 9000 });
        expect(list[1]).toMatchObject({ score: 210 });
        expect(list[2]).toMatchObject({ average: 48.3, won: true });
    });

    it('shows the private player\'s trainings to the club\'s admin', async () => {
        const list = (await trainingsAs(state.alice)).filter(entry => entry.kind !== 'singles');
        expect(list[0]).toMatchObject({ kind: 'bobs27', player: state.pia, score: 400 });
        expect(list).toHaveLength(4);
    });

    it('places the best three of a board on the club\'s podium, among the trainings the user may see', async () => {
        const places = (list) => list.filter(entry => entry.kind === 'singles').map(entry => [entry.score, entry.place ?? null]);
        // a member: Pia's 60 is not there, Pat's 50 is the best
        expect(places(await trainingsAs(state.carl))).toEqual([[50, 1], [40, 2], [30, 3], [20, null]]);
        // the admin: Pia's 60 on top
        expect(places(await trainingsAs(state.alice))).toEqual([[50, 2], [40, 3], [30, null], [20, null], [60, 1]]);
        // Bob's 27 has two trainings: no podium yet
        expect((await trainingsAs(state.alice)).filter(entry => entry.kind === 'bobs27').every(entry => entry.place == null)).toBe(true);
    });

    it('tells the same points apart by the training\'s own tiebreak, as its scoreboard (Bob\'s 27: further on the board)', async () => {
        const club = await db.club.create({ name: 'Tiebreak Darts Club', admins: [state.aliceUser] });
        const bo = await db.player.create({ nickname: 'Bo', firstname: 'Bo', lastname: 'Player', clubs: [club._id], dateOfBirth: new Date('1990-05-15') });
        const ref = { id: String(bo._id), nickname: 'Bo' };
        // four runs out with 0 points, at different doubles, and one through with 120
        for (const [score, reached, hours] of [[0, 3, 1], [0, 7, 2], [0, 5, 3], [0, 2, 4], [120, 21, 5]]) {
            await db.rulesTraining.create({ club: club._id, kind: 'bobs27', player: ref, score, result: { score, reached, hits: reached, peak: 27, failed: score === 0 }, createdAt: new Date(Date.now() - hours * 3600000) });
        }
        const res = await api().get('/api/stats/club').set('Cookie', state.alice).set('X-Club-Id', String(club._id));
        expect(res.status).toBe(200);
        expect(res.body.recentTrainings.map(entry => [entry.result.reached, entry.place ?? null])).toEqual([[3, null], [7, 2], [5, 3], [2, null], [21, 1]]);
    });

    it('gives the club\'s best of every training on the board asked for, without a private player for a member', async () => {
        const records = async (cookie, query = '') => {
            const res = await api().get(`/api/stats/training-records${query}`).set('Cookie', cookie).set('X-Club-Id', state.club);
            expect(res.status).toBe(200);
            return res.body;
        };
        // 121 Checkout on two boards: 9 darts (the default) and 6 darts, only for this test
        const ref = { id: state.pat, nickname: 'Pat' };
        const extra = await db.rulesTraining.create([
            { club: state.club, kind: 'checkout121', player: ref, score: 130, settings: { attempts: 10, darts: 9 } },
            { club: state.club, kind: 'checkout121', player: ref, score: 125, settings: { attempts: 10, darts: 6 } },
        ]);
        try {
            const member = await records(state.carl, '?atc=All/Time');
            // Bob's 27: Pia's 400 stays hidden from a member, Pat's 210 is the best
            expect(member.rules.bobs27).toMatchObject({ score: 210, player: { id: state.pat, nickname: 'Pat', firstname: 'Pat', lastname: 'Player' } });
            expect(member.rules.singles.score).toBe(50);
            expect(member.rules.checkout121.score).toBe(130);
            expect(member.rules.catch40).toBeUndefined();
            expect(member.atc).toMatchObject({ mode: 'All', scoring: 'Time', value: 9000, player: { nickname: 'Pat' } });
            expect(member.bot).toMatchObject({ average: 48.3, player: { id: state.pat, nickname: 'Pat' } });
            // the 6-darts board of 121 Checkout; no Around the Clock without a mode; the admin sees Pia's
            expect((await records(state.carl, '?boards=checkout121/attempts:10|darts:6')).rules.checkout121.score).toBe(125);
            expect((await records(state.carl)).atc).toBeNull();
            expect((await records(state.alice)).rules.bobs27).toMatchObject({ score: 400, player: { nickname: 'Pia' } });
            // a board key that is none is the default board
            expect((await records(state.carl, '?boards=checkout121/$where')).rules.checkout121.score).toBe(130);
            // the podium (the dashboard): the best three players with their best, the record first, each player once
            const podium = await records(state.alice, '?podium=1&atc=All/Time');
            expect(podium.rules.bobs27.podium[0]).toMatchObject({ score: 400, player: { nickname: 'Pia' } });
            expect(podium.rules.bobs27.score).toBe(400);
            expect(podium.rules.checkout121.podium).toEqual([expect.objectContaining({ score: 130, player: expect.objectContaining({ nickname: 'Pat', firstname: 'Pat' }) })]);
            for (const record of [...Object.values(podium.rules), podium.atc, podium.bot]) {
                const ids = record.podium.map(place => place.player.id);
                expect(new Set(ids).size).toBe(ids.length);
                expect(record.podium.length).toBeLessThanOrEqual(3);
            }
            expect(podium.bot.podium[0]).toMatchObject({ average: 48.3 });
            expect(member.rules.bobs27.podium).toBeUndefined();
            // the club's year: only the attempts of that year; a year long past has none, a year that is none is all of them
            const thisYear = new Date().getFullYear();
            const past = await records(state.alice, '?podium=1&atc=All/Time&year=2001');
            expect(past.rules).toEqual({});
            expect(past.atc).toBeNull();
            expect(past.bot).toBeNull();
            expect((await records(state.alice, `?podium=1&year=${thisYear}`)).rules.checkout121.score).toBe(130);
            expect((await records(state.alice, '?year=$gt')).rules.bobs27.score).toBe(400);
        } finally {
            await db.rulesTraining.deleteMany({ _id: { $in: extra.map(entry => entry._id) } });
        }
    });

    it('lists one player\'s latest trainings, none of a private player for another member', async () => {
        const of = async (cookie, player) => {
            const res = await api().get(`/api/stats/player/${player}/trainings`).set('Cookie', cookie).set('X-Club-Id', state.club);
            expect(res.status).toBe(200);
            return res.body.trainings;
        };
        const pat = await of(state.carl, state.pat);
        expect(pat.every(entry => entry.player === state.pat)).toBe(true);
        expect(pat.map(entry => entry.kind)).toEqual(['atc', 'bobs27', 'x01', 'singles', 'singles', 'singles', 'singles']);
        expect(pat.find(entry => entry.score === 50)).toMatchObject({ place: 1 });
        expect(await of(state.carl, state.pia)).toEqual([]);
        expect((await of(state.alice, state.pia)).map(entry => entry.kind)).toEqual(['bobs27', 'singles']);
    });
});

describe('the wins against the bot for the card of a win', () => {
    it('counts every other win of the player, not only the newest 50, with the strongest bot beaten', async () => {
        const club = await db.club.create({ name: 'Bot Darts Club', admins: [state.aliceUser] });
        const player = await db.player.create({ nickname: 'Bo', firstname: 'Bo', lastname: 'Player', clubs: [club._id], dateOfBirth: new Date('1990-05-15') });
        const id = String(player._id);
        const training = (average, won, days) => ({ club: club._id, players: [id, 'bot'], bot: { average }, hasWinner: true, createdAt: new Date(Date.now() - days * DAY), playerModels: { [id]: { hasWonGame: won } } });
        // an old win against a strong bot behind 55 newer ones against weaker bots, a loss against a stronger one
        const { insertedIds } = await db.x01Training.collection.insertMany([
            training(80, true, 200), training(95, false, 150),
            ...Array.from({ length: 55 }, (_, index) => training(40, true, 100 - index)),
            training(85, true, 0),
        ]);
        const ask = (trainingId) => api().get(`/api/training/x01/${trainingId}/bot-wins`).set('Cookie', state.alice).set('X-Club-Id', String(club._id));
        const latest = await ask(String(insertedIds[57]));
        expect(latest.status).toBe(200);
        expect(latest.body).toEqual({ wins: 56, best: 80 });
        // another club's training is not found
        expect((await api().get(`/api/training/x01/${insertedIds[57]}/bot-wins`).set('Cookie', state.alice).set('X-Club-Id', state.club)).status).toBe(404);
    });
});
