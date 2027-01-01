import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import supertest from 'supertest';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL ||= 'silent';
process.env.SESSION_SECRET ||= '0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.MFA_KEY ||= 'abcdef0123456789abcdef0123456789abcdef0123456789';
process.env.BREACHED_PASSWORD_CHECK = 'off';

/**
 * Tournaments and leagues in another game than X01 through the real app and
 * database: the game is chosen once with its settings, a match is one game
 * of it (started by the league, decided by its winner, no legs), and the
 * rules are checked by the game.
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
    const alice = await db.user.create({ email: 'alice@events.local', firstname: 'Alice', lastname: 'Tester', passwordHash });
    const club = await db.club.create({ name: 'Events Darts Club', admins: [alice._id] });
    const players = await Promise.all(['Ann', 'Ben', 'Cat', 'Dan'].map(name => db.player.create({ nickname: name, firstname: name, lastname: 'Player', clubs: [club._id], dateOfBirth: new Date('1990-05-15') })));
    const login = await api().post('/api/auth/login').send({ email: 'alice@events.local', password: 'Passw0rd!' });
    if (login.status !== 200) throw new Error(`login failed: ${login.status} ${JSON.stringify(login.body)}`);
    Object.assign(state, { club, cookie: login.headers['set-cookie'], players: players.slice(0, 3).map(player => String(player._id)) });
}, 180000);

afterAll(async () => {
    await db?.mongoose.disconnect();
    await mongod?.stop();
});

const as = (method, path, body) => api()[method](path).set('Cookie', state.cookie).set('X-Club-Id', String(state.club._id)).send(body ?? {});
const ELIMINATION = { targetScore: 101, gameInMode: 'Straight In', gameOutMode: 'Straight Out' };

describe('a league of Elimination', () => {
    it('plays a match as one game of Elimination and counts its winner in the table', async () => {
        const firstDay = new Date(Date.now() + 7 * 24 * 3600e3).toISOString();
        const created = await as('post', '/api/leagues', { name: 'Elimination League', game: 'elimination', players: state.players, meetings: 1, everyDays: 7, firstDay, rules: { ...ELIMINATION, startingScore: 501 } });
        expect(created.status).toBe(201);
        const id = created.body.id ?? created.body._id;
        const stored = await db.league.findById(id).lean();
        // only the settings of the game are kept
        expect(stored.game).toBe('elimination');
        expect(stored.rules).toEqual(ELIMINATION);
        expect((await as('post', `/api/leagues/${id}/start`)).status).toBe(200);

        const league = await db.league.findById(id).lean();
        const match = league.matches.find(entry => entry.players.length === 2 && entry.players.every(Boolean));
        const [a, b] = match.players;
        const started = await as('post', `/api/leagues/${id}/matches/${match.id}/start`, { first: a });
        expect(started.status).toBe(201);
        const game = await db.elimination.findById(started.body.game).lean();
        expect(game).toMatchObject({ targetScore: 101, gameOutMode: 'Straight Out', players: [a, b], league: { match: match.id } });

        // a plays to 101 and wins: the match is decided, without legs
        const won = await as('put', `/api/games/elimination/${game._id}`, {
            ...ELIMINATION, players: [a, b], numberOfPlayers: 2,
            visits: [{ player: a, darts: ['T20', 'S20', 'S20'] }, { player: b, darts: ['0', '0', '0'] }, { player: a, darts: ['S1', '', ''] }],
        });
        expect(won.status).toBe(200);
        expect(won.body.hasWinner).toBe(true);
        const after = await db.league.findById(id).lean();
        const decided = after.matches.find(entry => entry.id === match.id);
        expect(decided).toMatchObject({ status: 'done', winner: a, score: null });
    });

    it('refuses rules that are not the game\'s', async () => {
        const firstDay = new Date(Date.now() + 7 * 24 * 3600e3).toISOString();
        const res = await as('post', '/api/leagues', { name: 'Broken League', game: 'cricket', players: state.players, meetings: 1, everyDays: 7, firstDay, rules: ELIMINATION });
        expect(res.status).toBe(422);
        expect(JSON.stringify(res.body)).toContain('Choose the variant of Cricket.');
    });
});

describe('a tournament of Cricket', () => {
    it('keeps the variant and the legs of every round and the game', async () => {
        const closesAt = new Date(Date.now() + 2 * 24 * 3600e3).toISOString();
        const created = await as('post', '/api/tournaments', { name: 'Cricket Cup', game: 'cricket', format: 'knockout', maxPlayers: 8, closesAt, rounds: [8, 4, 2].map(size => ({ size, date: null, rules: { variant: 'Cut-throat', numberOfLegs: 5 } })), invite: 'banner' });
        expect(created.status).toBe(201);
        const stored = await db.tournament.findById(created.body.id ?? created.body._id).lean();
        expect(stored.game).toBe('cricket');
        expect(stored.rounds.map(round => round.rules)).toEqual([8, 4, 2].map(() => ({ variant: 'Cut-throat', numberOfLegs: 5 })));
    });

    it('refuses a number of legs that is not Best of 1, 3, 5, 7, 9 or 11', async () => {
        const closesAt = new Date(Date.now() + 2 * 24 * 3600e3).toISOString();
        const res = await as('post', '/api/tournaments', { name: 'Even Cup', game: 'cricket', format: 'knockout', maxPlayers: 8, closesAt, rounds: [8, 4, 2].map(size => ({ size, date: null, rules: { variant: 'Standard', numberOfLegs: 4 } })), invite: 'banner' });
        expect(res.status).toBe(422);
        expect(JSON.stringify(res.body)).toContain('Choose Best of 1, 3, 5, 7, 9 or 11 legs.');
    });
});
