import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import supertest from 'supertest';

// the app reads these at import; set them before importing it
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL ||= 'silent';
process.env.SESSION_SECRET ||= '0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.MFA_KEY ||= 'abcdef0123456789abcdef0123456789abcdef0123456789';

/**
 * Drives the real Express app (routes + middleware) against an in-memory
 * MongoDB, to guard the cross-club authorization of shared tournaments: the
 * connection flow, that only the host runs the tournament, that a club admin
 * manages only its own players, and that only a participating club can reach a
 * shared match's game. These are the boundaries the penetration test cares
 * about; the unit tests cover the logic underneath (see utils/tournaments.test.js).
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
    const mkPlayer = (nickname, clubId, user = null) =>
        db.player.create({ nickname, firstname: nickname, lastname: 'Player', clubs: [clubId], dateOfBirth: new Date('1990-05-15'), user });

    // eve has an account but no club, to probe the boundaries as an outsider
    const [alice, bob] = await Promise.all([mkUser('alice@test.local'), mkUser('bob@test.local'), mkUser('eve@test.local')]);
    const clubA = await db.club.create({ name: 'Alpha Darts Club', admins: [alice._id] });
    const clubB = await db.club.create({ name: 'Bravo Darts Club', admins: [bob._id] });
    const aPlayers = await Promise.all(['Ann', 'Amy', 'Abe', 'Ada'].map(n => mkPlayer(n, clubA._id)));
    const bPlayers = await Promise.all(['Ben', 'Bea', 'Bix'].map(n => mkPlayer(n, clubB._id)));

    const login = async (email) => {
        const res = await api().post('/api/auth/login').send({ email, password: 'Passw0rd!' });
        if (res.status !== 200) throw new Error(`login ${email} failed: ${res.status} ${JSON.stringify(res.body)}`);
        return res.headers['set-cookie'];
    };
    Object.assign(state, {
        alice: await login('alice@test.local'),
        bob: await login('bob@test.local'),
        eve: await login('eve@test.local'),
        clubA: String(clubA._id), clubB: String(clubB._id),
        aPlayers: aPlayers.map(p => String(p._id)), bPlayers: bPlayers.map(p => String(p._id)),
    });
}, 180000);

afterAll(async () => {
    await db?.mongoose.disconnect();
    await mongod?.stop();
});

// a request as a given identity, optionally in a given club
const as = (cookie, clubId) => {
    const attach = (req) => { req.set('Cookie', cookie); if (clubId) req.set('X-Club-Id', clubId); return req; };
    return {
        get: (path) => attach(api().get(path)),
        post: (path, body) => attach(api().post(path)).send(body ?? {}),
        put: (path, body) => attach(api().put(path)).send(body ?? {}),
        del: (path) => attach(api().delete(path)),
    };
};

describe('club connections', () => {
    it('only an admin of the club can ask another club to connect', async () => {
        const res = await as(state.eve).post(`/api/clubs/${state.clubA}/connections`, { clubId: state.clubB });
        expect(res.status).toBe(403);
    });

    it('the host asks, only the asked club decides, and both become connected', async () => {
        const asked = await as(state.alice).post(`/api/clubs/${state.clubA}/connections`, { clubId: state.clubB });
        expect(asked.status).toBe(201);
        state.linkId = asked.body.id;

        // the club that asked cannot accept its own request
        const selfAccept = await as(state.alice).put(`/api/clubs/${state.clubA}/connections/${state.linkId}`, { accept: true });
        expect(selfAccept.status).toBe(403);

        // B sees it as incoming and accepts
        const bList = await as(state.bob).get(`/api/clubs/${state.clubB}/connections`);
        expect(bList.body.find(l => l.incoming)?.club).toBe(state.clubA);
        const accept = await as(state.bob).put(`/api/clubs/${state.clubB}/connections/${state.linkId}`, { accept: true });
        expect(accept.status).toBe(200);
        expect(accept.body.status).toBe('accepted');
    });
});

describe('a shared tournament', () => {
    const round = (size) => ({ size, date: new Date(Date.now() + (16 - size) * DAY).toISOString(), rules: { startingScore: 501, legInMode: 'Straight In', legOutMode: 'Double Out', setMode: 'Best of', numberOfSets: 1, legMode: 'First to', numberOfLegs: 1 } });

    it('the host creates it and invites a connected club; the guest club sees it, an outsider cannot', async () => {
        const create = await as(state.alice, state.clubA).post('/api/tournaments', {
            name: 'Friendship Cup', maxPlayers: 8, closesAt: new Date(Date.now() + 3600000).toISOString(),
            format: 'knockout', invite: 'banner', invitedClubs: [state.clubB], open: true, rounds: [2, 4, 8].map(round),
        });
        expect(create.status).toBe(201);
        expect(create.body.shared).toBe(true);
        state.tId = create.body.id;

        const bList = await as(state.bob, state.clubB).get('/api/tournaments');
        expect(bList.body.tournaments.some(t => t.id === state.tId)).toBe(true);

        // Eve is not a member of either club: no access through club A's header
        const eve = await as(state.eve, state.clubA).get(`/api/tournaments/${state.tId}`);
        expect(eve.status).toBe(403);
    });

    it('each club admin enters only its own players, and cannot run the host\'s tournament', async () => {
        // host enters its players
        for (const p of state.aPlayers) {
            const r = await as(state.alice, state.clubA).put(`/api/tournaments/${state.tId}/entries/${p}`, { status: 'in' });
            expect(r.status).toBe(200);
        }
        // guest admin enters its own players
        for (const p of state.bPlayers) {
            const r = await as(state.bob, state.clubB).put(`/api/tournaments/${state.tId}/entries/${p}`, { status: 'in' });
            expect(r.status).toBe(200);
        }
        // guest admin cannot enter a host-club player
        const crossEnter = await as(state.bob, state.clubB).put(`/api/tournaments/${state.tId}/entries/${state.aPlayers[0]}`, { status: 'in' });
        expect(crossEnter.status).toBe(404);
        // guest admin cannot close the host's registration (host-only)
        const close = await as(state.bob, state.clubB).post(`/api/tournaments/${state.tId}/close`);
        expect(close.status).toBe(404);

        const view = await as(state.alice, state.clubA).get(`/api/tournaments/${state.tId}`);
        expect(view.body.counts.in).toBe(state.aPlayers.length + state.bPlayers.length);
    });

    it('a participating club can reach a shared match\'s game; an outsider and other clubs cannot', async () => {
        await as(state.alice, state.clubA).post(`/api/tournaments/${state.tId}/close`);
        const draw = await as(state.alice, state.clubA).post(`/api/tournaments/${state.tId}/draw`, { seeding: 'random' });
        expect(draw.status).toBe(200);
        // the draw mixes the clubs (entries from both are in the bracket)
        const clubOf = Object.fromEntries(draw.body.entries.map(e => [e.player, e.club]));
        expect(new Set(Object.values(clubOf)).size).toBe(2);
        // the game belongs to the shared tournament, so any participating club may load it,
        // whichever clubs the match's two players come from; pick the first playable match
        const match = draw.body.matches.find(m => m.status === 'ready' && m.players[0] && m.players[1]);
        expect(match).toBeTruthy();

        const start = await as(state.alice, state.clubA).post(`/api/tournaments/${state.tId}/matches/${match.id}/start`, { first: match.players[0] });
        expect(start.status).toBe(201);
        const gameId = start.body.game;

        // the guest club can load the host-owned game because it takes part
        const guest = await as(state.bob, state.clubB).get(`/api/games/x01/${gameId}`);
        expect(guest.status).toBe(200);

        // an outsider cannot (not a member of the club in the header)
        const outsider = await as(state.eve, state.clubB).get(`/api/games/x01/${gameId}`);
        expect(outsider.status).toBe(403);

        // a plain (non-tournament) game of club A is not reachable from club B
        const plain = await as(state.alice, state.clubA).post('/api/games/x01', {
            players: [state.aPlayers[0], state.aPlayers[1]], numberOfPlayers: 2, visits: [],
            startingScore: 501, legInMode: 'Straight In', legOutMode: 'Double Out', setMode: 'Best of', legMode: 'First to', numberOfSets: 1, numberOfLegs: 1,
        });
        expect(plain.status).toBe(201);
        const reach = await as(state.bob, state.clubB).get(`/api/games/x01/${plain.body._id ?? plain.body.id}`);
        expect(reach.status).toBe(404);
    });
});

describe('a league between clubs', () => {
    const ELIMINATION = { targetScore: 101, gameInMode: 'Straight In', gameOutMode: 'Straight Out' };
    const setup = () => ({ name: 'Two Clubs League', game: 'elimination', meetings: 1, everyDays: 7, firstDay: new Date(Date.now() + 7 * DAY).toISOString(), rules: ELIMINATION });

    it('the host invites a connected club, only clubs it is connected with, and may save it short of players', async () => {
        const stranger = await db.club.create({ name: 'Charlie Darts Club', admins: [] });
        const refused = await as(state.alice, state.clubA).post('/api/leagues', { ...setup(), players: state.aPlayers.slice(0, 2), invitedClubs: [String(stranger._id)] });
        expect(refused.status).toBe(422);

        const created = await as(state.alice, state.clubA).post('/api/leagues', { ...setup(), players: state.aPlayers.slice(0, 2), invitedClubs: [state.clubB] });
        expect(created.status).toBe(201);
        expect(created.body).toMatchObject({ shared: true, status: 'draft', invitedClubs: [state.clubB], players: state.aPlayers.slice(0, 2) });
        state.lId = created.body.id;
        // the invited club's admin hears of it and sees the draft; its members do not yet
        expect(await db.notification.exists({ kind: 'leagueInvited', club: state.clubB })).toBeTruthy();
        const bList = await as(state.bob, state.clubB).get('/api/leagues');
        expect(bList.body.leagues.map(league => league.id)).toContain(state.lId);
        // an outsider cannot reach it
        expect((await as(state.eve, state.clubB).get(`/api/leagues/${state.lId}`)).status).toBe(403);
    });

    it('the guest admin enters only its own players and cannot run the league; the host cannot start before', async () => {
        expect((await as(state.alice, state.clubA).post(`/api/leagues/${state.lId}/start`)).status).toBe(409);
        // another club's player, and the host using the guests' way
        expect((await as(state.bob, state.clubB).put(`/api/leagues/${state.lId}/club-players`, { players: [state.aPlayers[3]] })).status).toBe(422);
        expect((await as(state.alice, state.clubA).put(`/api/leagues/${state.lId}/club-players`, { players: [state.aPlayers[3]] })).status).toBe(409);
        const entered = await as(state.bob, state.clubB).put(`/api/leagues/${state.lId}/club-players`, { players: state.bPlayers.slice(0, 2) });
        expect(entered.status).toBe(200);
        expect(entered.body.players).toEqual([...state.aPlayers.slice(0, 2), ...state.bPlayers.slice(0, 2)]);
        expect(entered.body.names[state.bPlayers[0]].club).toBe(state.clubB);
        // the host's admin changes its own players; the guests' stay
        const changed = await as(state.alice, state.clubA).put(`/api/leagues/${state.lId}`, { ...setup(), players: state.aPlayers.slice(0, 1) });
        expect(changed.status).toBe(200);
        expect(changed.body.players).toEqual([state.aPlayers[0], ...state.bPlayers.slice(0, 2)]);
        // the guest admin cannot change, start or delete the host's league
        expect((await as(state.bob, state.clubB).put(`/api/leagues/${state.lId}`, { ...setup(), players: [] })).status).toBe(404);
        expect((await as(state.bob, state.clubB).post(`/api/leagues/${state.lId}/start`)).status).toBe(404);
        expect((await as(state.bob, state.clubB).del(`/api/leagues/${state.lId}`)).status).toBe(404);
        expect((await as(state.alice, state.clubA).post(`/api/leagues/${state.lId}/start`)).status).toBe(200);
    });

    it('a match between the clubs is played from the guest club and counts for each club\'s own player', async () => {
        const league = await db.league.findById(state.lId).lean();
        const match = league.matches.find(entry => entry.players.includes(state.aPlayers[0]));
        const started = await as(state.alice, state.clubA).post(`/api/leagues/${state.lId}/matches/${match.id}/start`, { first: state.bPlayers.find(id => match.players.includes(id)) });
        expect(started.status).toBe(201);
        const game = await db.elimination.findById(started.body.game).lean();
        expect(game.guestClubs.map(String)).toEqual([state.clubB]);
        const [b, a] = game.players;

        // the guest club plays it (the game stays the host's); an outsider cannot
        expect((await as(state.eve, state.clubB).get(`/api/games/elimination/${game._id}`)).status).toBe(403);
        const won = await as(state.bob, state.clubB).put(`/api/games/elimination/${game._id}`, {
            ...ELIMINATION, players: [b, a], numberOfPlayers: 2,
            visits: [{ player: b, darts: ['T20', 'S20', 'S20'] }, { player: a, darts: ['0', '0', '0'] }, { player: b, darts: ['S1', '', ''] }],
        });
        expect(won.status).toBe(200);
        expect(won.body.hasWinner).toBe(true);
        const after = await db.league.findById(state.lId).lean();
        expect(after.matches.find(entry => entry.id === match.id)).toMatchObject({ status: 'done', winner: b });
        // one tally per club, each with its own player only
        const tallies = await db.clubTally.find({ sourceId: String(game._id) }).lean();
        expect(Object.fromEntries(tallies.map(tally => [String(tally.club), tally.players.map(String)]))).toEqual({ [state.clubA]: [a], [state.clubB]: [b] });
        // a game of the league for the guest club's statistics
        expect((await as(state.bob, state.clubB).get(`/api/leagues/${state.lId}`)).body.matches.find(entry => entry.id === match.id).status).toBe('done');
    });
});

describe('a casual game between clubs', () => {
    const ELIMINATION = { targetScore: 101, gameInMode: 'Straight In', gameOutMode: 'Straight Out' };
    const game = (players, visits = []) => ({ ...ELIMINATION, players, numberOfPlayers: players.length, visits });

    it('takes a connected club\'s players only once that club shares them, and lists them with their club', async () => {
        const [b, a] = [state.bPlayers[0], state.aPlayers[0]];
        expect((await as(state.bob, state.clubB).post('/api/games/elimination', game([b, a]))).status).toBe(422);
        expect((await as(state.bob, state.clubB).get('/api/players/connected')).body).toEqual([]);
        // only club A's admin decides for club A
        expect((await as(state.bob, state.clubB).put(`/api/clubs/${state.clubA}/connections/${state.linkId}/share`, { share: true })).status).toBe(403);
        const shared = await as(state.alice).put(`/api/clubs/${state.clubA}/connections/${state.linkId}/share`, { share: true });
        expect(shared.status).toBe(200);
        expect(shared.body).toMatchObject({ sharesOurs: true, sharesTheirs: false });
        expect(await db.notification.exists({ kind: 'clubPlayersShared', club: state.clubB })).toBeTruthy();
        const listed = await as(state.bob, state.clubB).get('/api/players/connected?search=a');
        expect(listed.body.map(player => player.id).sort()).toEqual([...state.aPlayers].sort());
        expect(listed.body[0]).toMatchObject({ otherClub: true, club: { id: state.clubA, name: 'Alpha Darts Club' } });
        expect(listed.body[0].user).toBeUndefined();
        // sharing is one way: club A cannot add club B's players
        expect((await as(state.alice, state.clubA).post('/api/games/elimination', game([a, b]))).status).toBe(422);
    });

    it('is stored with the club that played it, seen and played on by the guest club, and counts each player for their club', async () => {
        const [b, a] = [state.bPlayers[0], state.aPlayers[0]];
        const created = await as(state.bob, state.clubB).post('/api/games/elimination', game([b, a]));
        expect(created.status).toBe(201);
        const id = created.body._id ?? created.body.id;
        const stored = await db.elimination.findById(id).lean();
        expect(String(stored.club)).toBe(state.clubB);
        expect(stored.guestClubs.map(String)).toEqual([state.clubA]);
        // club A sees it; an outsider does not
        expect((await as(state.alice, state.clubA).get(`/api/games/elimination/${id}`)).status).toBe(200);
        expect((await as(state.eve, state.clubA).get(`/api/games/elimination/${id}`)).status).toBe(403);
        const won = await as(state.alice, state.clubA).put(`/api/games/elimination/${id}`, game([b, a], [{ player: b, darts: ['T20', 'S20', 'S20'] }, { player: a, darts: ['0', '0', '0'] }, { player: b, darts: ['S1', '', ''] }]));
        expect(won.status).toBe(200);
        expect(won.body.hasWinner).toBe(true);
        const tallies = await db.clubTally.find({ sourceId: String(id) }).lean();
        expect(Object.fromEntries(tallies.map(tally => [String(tally.club), tally.players.map(String)]))).toEqual({ [state.clubA]: [a], [state.clubB]: [b] });
        // only the club that stored it deletes it
        expect((await as(state.alice, state.clubA).del(`/api/games/elimination/${id}`)).status).toBe(404);
        // the names of the other club's player for the game page
        const names = await as(state.alice, state.clubA).post('/api/players/find', { playerIds: [b, a] });
        expect(names.body.map(player => player.id).sort()).toEqual([a, b].sort());
    });

    it('takes no new players once the club stops sharing', async () => {
        await as(state.alice).put(`/api/clubs/${state.clubA}/connections/${state.linkId}/share`, { share: false });
        expect((await as(state.bob, state.clubB).post('/api/games/elimination', game([state.bPlayers[1], state.aPlayers[1]]))).status).toBe(422);
    });
});
