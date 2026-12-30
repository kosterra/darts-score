import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import supertest from 'supertest';

// the app reads these at import; set them before importing it
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL ||= 'silent';
process.env.SESSION_SECRET ||= '0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.MFA_KEY ||= 'abcdef0123456789abcdef0123456789abcdef0123456789';

/**
 * The club's leader in every game (GET /api/stats/game-leaders) through the
 * real app and database: the most wins from the stored games, without
 * friendly games, running games, games alone, guests and other clubs.
 */

let mongod;
let db;
let app;
const state = {};
const api = () => supertest(app);

beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    db = (await import('../../src/models/db.model.js')).default;
    await db.mongoose.connect(mongod.getUri());
    app = (await import('../../index.js')).app;
    const { hashPassword } = await import('../../src/utils/auth.utils.js');

    const passwordHash = await hashPassword('Passw0rd!');
    const alice = await db.user.create({ email: 'alice@test.local', firstname: 'F', lastname: 'Tester', passwordHash });
    const club = await db.club.create({ name: 'Leaders Darts Club', admins: [alice._id] });
    const other = await db.club.create({ name: 'Other Darts Club', admins: [alice._id] });
    const mkPlayer = (nickname, extra = {}) => db.player.create({ nickname, firstname: nickname, lastname: 'Player', clubs: [club._id], dateOfBirth: new Date('1990-05-15'), ...extra });
    const [pat, pia, gus] = await Promise.all([mkPlayer('Pat'), mkPlayer('Pia'), mkPlayer('Gus', { guest: true })]);
    const [p, q, g] = [pat, pia, gus].map(player => String(player._id));
    const game = (players, winners, extra = {}) => ({
        club: club._id, players, hasWinner: true,
        playerModels: Object.fromEntries(players.map(id => [id, { hasWonGame: winners.includes(id) }])),
        ...extra,
    });
    await db.x01.collection.insertMany([
        game([p, q], [p]),
        game([p, q], [q]),
        game([p, q], [q]),
        // not counted: friendly, running, alone, another club
        game([p, q], [p], { friendly: true }),
        game([p, q], [], { hasWinner: false }),
        game([p], [p]),
        game([p, q], [p], { club: other._id }),
    ]);
    await db.cricket.collection.insertMany([game([g, p], [g]), game([g, p], [g])]);
    await db.rulesGame.collection.insertMany([game([p, q], [p], { kind: 'killer' })]);

    const res = await api().post('/api/auth/login').send({ email: 'alice@test.local', password: 'Passw0rd!' });
    if (res.status !== 200) throw new Error(`login failed: ${res.status}`);
    Object.assign(state, { cookie: res.headers['set-cookie'], club: String(club._id), pat: p, pia: q });
}, 180000);

afterAll(async () => {
    await db?.mongoose.disconnect();
    await mongod?.stop();
});

describe('the club leader of every game', () => {
    it('counts the ranked finished games of the club, members only, the rules games by kind', async () => {
        const res = await api().get('/api/stats/game-leaders').set('Cookie', state.cookie).set('X-Club-Id', state.club);
        expect(res.status).toBe(200);
        const { leaders } = res.body;
        expect(Object.keys(leaders).sort()).toEqual(['killer', 'x01']);
        expect(leaders.x01).toMatchObject({ wins: 2, games: 3, player: { id: state.pia, nickname: 'Pia', firstname: 'Pia', lastname: 'Player' } });
        expect(leaders.killer).toMatchObject({ wins: 1, games: 1, player: { id: state.pat } });
    });

    it('needs a login', async () => {
        const res = await api().get('/api/stats/game-leaders').set('X-Club-Id', state.club);
        expect(res.status).toBe(401);
    });
});
