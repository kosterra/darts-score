import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import supertest from 'supertest';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL ||= 'silent';
process.env.SESSION_SECRET ||= '0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.MFA_KEY ||= 'abcdef0123456789abcdef0123456789abcdef0123456789';
process.env.BREACHED_PASSWORD_CHECK = 'off';

/**
 * Cricket and Elimination in doubles through the real app and database: two
 * teams of two (the first and third against the second and fourth), worked
 * out on the server from the visits, both partners winning; the club's
 * leaders and favourites count the team.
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
    const alice = await db.user.create({ email: 'alice@doubles.local', firstname: 'Alice', lastname: 'Tester', passwordHash });
    const club = await db.club.create({ name: 'Doubles Darts Club', admins: [alice._id] });
    const players = await Promise.all(['Ann', 'Ben', 'Cat', 'Dan'].map(name => db.player.create({ nickname: name, firstname: name, lastname: 'Player', clubs: [club._id], dateOfBirth: new Date('1990-05-15') })));
    await db.player.updateOne({ _id: players[0]._id }, { user: alice._id });
    const login = await api().post('/api/auth/login').send({ email: 'alice@doubles.local', password: 'Passw0rd!' });
    if (login.status !== 200) throw new Error(`login failed: ${login.status} ${JSON.stringify(login.body)}`);
    Object.assign(state, { club, cookie: login.headers['set-cookie'], players: players.map(player => String(player._id)) });
}, 180000);

afterAll(async () => {
    await db?.mongoose.disconnect();
    await mongod?.stop();
});

const post = (path, body) => api().post(path).set('Cookie', state.cookie).set('X-Club-Id', String(state.club._id)).send(body);
const miss = (player) => ({ player, darts: ['0', '0', '0'] });

describe('doubles in Cricket and Elimination', () => {
    it('works out an Elimination game of two teams on the server, both partners winning', async () => {
        const [a1, b1, a2, b2] = state.players;
        const res = await post('/api/games/elimination', {
            targetScore: 121, gameInMode: 'Straight In', gameOutMode: 'Straight Out', players: state.players, numberOfPlayers: 4, doubles: true,
            visits: [{ player: a1, darts: ['T20', 'T20', '0'] }, miss(b1), { player: a2, darts: ['S1', '', ''] }],
        });
        expect(res.status).toBe(201);
        const stored = await db.elimination.findById(res.body.id ?? res.body._id).lean();
        expect(stored.doubles).toBe(true);
        expect(stored.hasWinner).toBe(true);
        expect([a1, b1, a2, b2].filter(id => stored.playerModels[id].hasWonGame)).toEqual([a1, a2]);
    });

    it('shares the marks of a Cricket team, worked out on the server', async () => {
        const [a1, b1, a2] = state.players;
        const res = await post('/api/games/cricket', {
            variant: 'Standard', players: state.players, numberOfPlayers: 4, doubles: true,
            visits: [{ player: a1, darts: ['T20', 'S20', '0'] }, miss(b1), { player: a2, darts: ['S19', '0', '0'] }],
        });
        expect(res.status).toBe(201);
        const stored = await db.cricket.findById(res.body.id ?? res.body._id).lean();
        expect(stored.doubles).toBe(true);
        expect(stored.playerModels[a2].sectionHit['20']).toBe(4);
        expect(stored.playerModels[a1].score).toBe(20);
        expect(stored.playerModels[b1].sectionHit['20']).toBe(0);
    });

    it('refuses doubles without four players', async () => {
        const res = await post('/api/games/cricket', { variant: 'Standard', players: state.players.slice(0, 3), numberOfPlayers: 3, doubles: true, visits: [] });
        expect(res.status).toBe(422);
        expect(JSON.stringify(res.body)).toContain('Doubles are played by four players.');
    });

    it('keeps the partners in the favourites, as doubles', async () => {
        const res = await api().get('/api/stats/favourites').set('Cookie', state.cookie).set('X-Club-Id', String(state.club._id));
        expect(res.status).toBe(200);
        const elimination = res.body.find(entry => entry.type === 'elimination');
        expect(elimination?.settings.doubles).toBe(true);
    });
});
