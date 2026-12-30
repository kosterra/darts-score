import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import supertest from 'supertest';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL ||= 'silent';
process.env.SESSION_SECRET ||= '0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.MFA_KEY ||= 'abcdef0123456789abcdef0123456789abcdef0123456789';
process.env.BREACHED_PASSWORD_CHECK = 'off';

/**
 * The statistics of a shared tournament's matches across connected clubs:
 * the host stores the game, the clubs its players came from count it too (their
 * game list, head to head, club figures, the X01 statistics of the game) with the
 * other club's players only by name, while writing and deleting stay the host's.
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
    const [alice, bob] = await Promise.all(['alice', 'bob'].map(name => db.user.create({ email: `${name}@analytics.local`, firstname: name, lastname: 'Tester', passwordHash })));
    const clubA = await db.club.create({ name: 'Alpha Darts Club', admins: [alice._id] });
    const clubB = await db.club.create({ name: 'Bravo Darts Club', admins: [bob._id] });
    const pair = [clubA._id, clubB._id].sort((x, y) => String(x).localeCompare(String(y)));
    await db.clubLink.create({ clubs: pair, pair: pair.map(String).join('_'), requestedClub: clubA._id, requestedBy: alice._id, status: 'accepted', decidedBy: bob._id });
    const mk = (nickname, club) => db.player.create({ nickname, firstname: nickname, lastname: 'Player', clubs: [club._id], dateOfBirth: new Date('1990-05-15') });
    const aPlayers = await Promise.all(['Ann', 'Amy', 'Abe', 'Ada'].map(name => mk(name, clubA)));
    const bPlayers = await Promise.all(['Ben', 'Bea', 'Bix', 'Bo'].map(name => mk(name, clubB)));
    const stranger = await mk('Ava', clubA);
    const login = async (email) => (await api().post('/api/auth/login').send({ email, password: 'Passw0rd!' })).headers['set-cookie'];
    Object.assign(state, {
        alice: await login('alice@analytics.local'), bob: await login('bob@analytics.local'),
        clubA: String(clubA._id), clubB: String(clubB._id),
        a: aPlayers.map(p => String(p._id)), b: bPlayers.map(p => String(p._id)), stranger: String(stranger._id),
    });
}, 180000);

afterAll(async () => {
    await db?.mongoose.disconnect();
    await mongod?.stop();
});

const as = (cookie, clubId) => {
    const attach = (req) => req.set('Cookie', cookie).set('X-Club-Id', clubId);
    return {
        get: (path) => attach(api().get(path)),
        post: (path, body) => attach(api().post(path)).send(body ?? {}),
        put: (path, body) => attach(api().put(path)).send(body ?? {}),
        del: (path) => attach(api().delete(path)),
    };
};
const RULES = { startingScore: 501, legInMode: 'Straight In', legOutMode: 'Double Out', setMode: 'Best of', numberOfSets: 1, legMode: 'First to', numberOfLegs: 1 };

describe('a match of a shared tournament between two players of the guest club', () => {
    it('is stored by the host and marked with the guest club', async () => {
        const host = as(state.alice, state.clubA);
        const created = await host.post('/api/tournaments', {
            name: 'Friendship Cup', maxPlayers: 8, closesAt: new Date(Date.now() + 3600000).toISOString(), format: 'knockout', invite: 'banner',
            invitedClubs: [state.clubB], open: true, rounds: [2, 4, 8].map(size => ({ size, date: new Date(Date.now() + (16 - size) * DAY).toISOString(), rules: RULES })),
        });
        expect(created.status).toBe(201);
        state.tournament = created.body.id;
        for (const player of state.a) expect((await host.put(`/api/tournaments/${state.tournament}/entries/${player}`, { status: 'in' })).status).toBe(200);
        for (const player of state.b) expect((await as(state.bob, state.clubB).put(`/api/tournaments/${state.tournament}/entries/${player}`, { status: 'in' })).status).toBe(200);
        await host.post(`/api/tournaments/${state.tournament}/close`);
        expect((await host.post(`/api/tournaments/${state.tournament}/draw`, { seeding: 'random' })).status).toBe(200);

        // the draw is random: make the first match one between Ben and Bea
        const tournament = await db.tournament.findById(state.tournament);
        const matches = tournament.matches.map(match => match.toObject());
        const match = matches.find(entry => entry.status === 'ready');
        match.players = [state.b[0], state.b[1]];
        tournament.matches = matches;
        await tournament.save();
        state.match = match.id;

        const started = await host.post(`/api/tournaments/${state.tournament}/matches/${match.id}/start`, { first: state.b[0] });
        expect(started.status).toBe(201);
        state.game = String(started.body.game);
        const game = await db.x01.findById(state.game).lean();
        expect(String(game.club)).toBe(state.clubA);
        expect(game.guestClubs.map(String)).toEqual([state.clubB]);

        // Ben checks out 141 in nine darts and wins
        const won = await as(state.bob, state.clubB).put(`/api/games/x01/${state.game}`, {
            ...RULES, players: [state.b[0], state.b[1]], numberOfPlayers: 2,
            visits: [
                { player: state.b[0], darts: ['T20', 'T20', 'T20'] }, { player: state.b[1], darts: ['S1', 'S1', 'S1'] },
                { player: state.b[0], darts: ['T20', 'T20', 'T20'] }, { player: state.b[1], darts: ['S1', 'S1', 'S1'] },
                { player: state.b[0], darts: ['T20', 'T19', 'D12'] },
            ],
        });
        expect(won.status).toBe(200);
        expect(won.body.hasWinner).toBe(true);
    });

    it('counts in the guest club: its games, the X01 figures of both players together, the duel, the statistics of the game, the club figures and the profile in the club', async () => {
        const guest = as(state.bob, state.clubB);
        const listed = await guest.get('/api/games/x01');
        expect(listed.body.map(game => String(game._id ?? game.id))).toContain(state.game);

        const together = await guest.post('/api/stats/players/x01', { playerIds: [state.b[0], state.b[1]] });
        expect(together.status).toBe(200);
        expect(together.body.playedGames).toBe(1);

        const duel = await guest.post('/api/stats/compare/duel', { playerIds: [state.b[0], state.b[1]], type: 'x01' });
        expect(duel.status).toBe(200);
        expect(duel.body.playedGames).toBe(1);
        expect(duel.body.record.wins[state.b[0]]).toBe(1);

        expect((await guest.get(`/api/stats/games/x01/${state.game}`)).status).toBe(200);
        const games = await guest.get(`/api/stats/player/${state.b[0]}/games`);
        expect(games.body.games.map(game => String(game.id))).toContain(state.game);
        const club = await guest.get('/api/stats/club');
        expect(club.body.totals.x01).toBe(1);
        expect(club.body.records.highestCheckout).toMatchObject({ player: state.b[0], value: 141 });
        const profile = await guest.get(`/api/stats/player/${state.b[0]}?scope=club`);
        expect(profile.status).toBe(200);
        expect(JSON.stringify(profile.body)).toContain('141');
    });

    it('stays out of the host club\'s records, whose players it does not count', async () => {
        const club = await as(state.alice, state.clubA).get('/api/stats/club');
        expect(club.body.records.highestCheckout).toBeNull();
        expect(club.body.leaderboards).toBeTruthy();
    });

    it('is the host\'s to delete, not the guest club\'s', async () => {
        expect((await as(state.bob, state.clubB).del(`/api/games/x01/${state.game}`)).status).toBe(404);
        expect(await db.x01.exists({ _id: state.game })).toBeTruthy();
    });
});

describe('the names of the other club\'s players', () => {
    it('come for the players met in a shared tournament, with what its page shows; not for anyone else', async () => {
        const found = await as(state.bob, state.clubB).post('/api/players/find', { playerIds: [state.b[0], state.a[0], state.stranger] });
        expect(found.status).toBe(200);
        const byId = Object.fromEntries(found.body.map(player => [String(player.id ?? player._id), player]));
        expect(byId[state.b[0]]).toBeTruthy();
        expect(byId[state.a[0]]).toMatchObject({ nickname: 'Ann', otherClub: true });
        expect(byId[state.a[0]]).not.toHaveProperty('dateOfBirth');
        expect(byId[state.a[0]]).not.toHaveProperty('user');
        // Ava did not enter: club A's other members stay hidden
        expect(byId[state.stranger]).toBeUndefined();
    });
});

describe('the games played before', () => {
    it('are marked with their guest clubs by the migration', async () => {
        await db.x01.updateOne({ _id: state.game }, { $unset: { guestClubs: 1 } });
        await db.mongoose.connection.collection('migrations').deleteOne({ _id: '2026-12-shared-tournament-guest-clubs' });
        const { runMigrations } = await import('../../src/utils/migrations.js');
        await runMigrations({});
        const game = await db.x01.findById(state.game).lean();
        expect(game.guestClubs.map(String)).toEqual([state.clubB]);
    });
});
