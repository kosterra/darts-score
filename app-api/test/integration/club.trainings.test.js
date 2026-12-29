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
    Object.assign(state, { alice: await login('alice@test.local'), carl: await login('carl@test.local'), club: String(club._id), pat: String(pat._id), pia: String(pia._id) });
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
        const list = await trainingsAs(state.carl);
        expect(list.map(entry => [entry.kind, entry.player])).toEqual([['atc', state.pat], ['bobs27', state.pat], ['x01', state.pat]]);
        expect(list[0]).toMatchObject({ mode: 'All', timeMs: 9000 });
        expect(list[1]).toMatchObject({ score: 210 });
        expect(list[2]).toMatchObject({ average: 48.3, won: true });
    });

    it('shows the private player\'s trainings to the club\'s admin', async () => {
        const list = await trainingsAs(state.alice);
        expect(list[0]).toMatchObject({ kind: 'bobs27', player: state.pia, score: 400 });
        expect(list).toHaveLength(4);
    });
});
