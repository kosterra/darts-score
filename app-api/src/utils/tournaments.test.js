import { describe, expect, it, vi, beforeEach } from 'vitest';

// the club, its members and accounts, the games and what was told, in memory
let players = [];
let users = [];
let contacts = [];
let tallies = [];
let games = [];
// a tournament returned by db.tournament.findById, for the cross-club access tests
let sharedTournament = null;
let clubZone = null;
const notices = [];
const mails = [];
const created = [];
const badgesSynced = [];
const lean = (value) => ({ lean: async () => value });
const byIds = (list, ids) => list.filter(item => ids.map(String).includes(String(item._id)));
vi.mock('../models/logger.model.js', () => ({ default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock('../models/db.model.js', () => ({
    default: {
        mongoose: { isValidObjectId: (id) => /^[0-9a-f]{24}$/.test(String(id)) },
        player: {
            find: (query) => lean(query._id ? byIds(players, query._id.$in) : players.filter(player => !player.guest)),
            countDocuments: async () => players.filter(player => !player.guest).length,
            exists: async (query = {}) => players.some(player =>
                (query._id === undefined || String(player._id) === String(query._id))
                && (query.clubs === undefined || (player.clubs ?? ['club']).map(String).includes(String(query.clubs)))
                && (query.guest === undefined || !player.guest)),
            findById: async () => null,
        },
        tournament: { findById: () => lean(sharedTournament), find: () => lean([]) },
        league: { find: () => lean([]) },
        user: { find: (query) => lean(byIds(users, query._id.$in)) },
        playerContact: { find: () => lean(contacts) },
        notification: { create: async (doc) => { notices.push(doc); return doc; } },
        club: { findById: () => lean({ _id: 'club', name: 'Red Lion', admins: ['admin1'], timeZone: clubZone }) },
        clubTally: { find: () => lean(tallies) },
        x01: {
            create: async (doc) => { const game = { ...doc, _id: `game${games.length + 1}` }; games.push(game); created.push(game); return game; },
            findById: async (id) => games.find(game => game._id === String(id)) ?? null,
            // by ids (the match games), or [] for the games between clubs of the rating
            find: (query) => lean(query._id ? byIds(games, query._id.$in) : []),
            updateOne: async () => ({}),
        },
        cricket: { find: () => lean([]) },
        elimination: { find: () => lean([]) },
        clock: { find: () => lean([]) },
    },
}));
vi.mock('./notify.js', () => ({
    dateIn: (language, date) => new Date(date).toISOString().slice(0, 10),
    languageOf: (user) => user?.language ?? 'en',
    unsubscribeToken: () => 'unsub',
    deliverQuietly: async (list) => { notices.push(...list); return list; },
}));
vi.mock('./mail.service.js', () => ({ sendTemplateMail: async (id, to, vars, language) => { mails.push({ id, to, vars, language }); } }));
vi.mock('./mail.utils.js', () => ({ getAppUrl: () => 'https://oche.example.com', isMailConfigured: () => true }));
vi.mock('./badge.service.js', () => ({ syncPlayerBadges: async (player) => { badgesSynced.push(String(player._id)); } }));
vi.mock('./auth.utils.js', () => ({ getSessionSecret: () => 'secret' }));

const service = await import('./tournaments.js');
const { roundsOfPreset } = await import('../rules/tournaments.js');

const id = (n) => n.toString(16).padStart(24, '0');
const now = new Date(2026, 9, 24, 12, 0);
const later = (days) => new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

// a tournament as mongoose gives it, enough for the service
const tournamentDoc = (fields = {}) => {
    const doc = {
        _id: id(900), club: 'club', name: 'Autumn Cup', status: 'draft', maxPlayers: 16, closesAt: later(7),
        rounds: roundsOfPreset('clubClassic', 16).map((round, index) => ({ ...round, date: later(10 + index * 7) })),
        entries: [], matches: [], reminded: [], draw: {},
        ...fields,
    };
    doc.save = vi.fn(async () => doc);
    return doc;
};

beforeEach(() => {
    players = [1, 2, 3, 4, 5].map(n => ({ _id: id(n), nickname: `P${n}`, firstname: `First${n}`, user: n <= 3 ? id(100 + n) : null }));
    users = [1, 2, 3].map(n => ({ _id: id(100 + n), email: `p${n}@example.ch`, firstname: `First${n}`, language: n === 2 ? 'de' : 'en', notifications: n === 3 ? { tournamentInvites: { inApp: true, mail: 'off' } } : undefined }));
    contacts = [{ _id: 'contact4', player: id(4), email: 'p4@example.ch', language: 'fr', topics: ['tournamentInvites'] }];
    tallies = [];
    games = [];
    sharedTournament = null;
    clubZone = null;
    for (const list of [notices, mails, created, badgesSynced]) list.length = 0;
});

describe('setting up a tournament', () => {
    it('checks the name, the bracket and the rules of every round', () => {
        const rounds = roundsOfPreset('clubNight', 8);
        expect(service.checkSetup({ name: '', closesAt: later(3), maxPlayers: 8, rounds }).error).toMatch(/name/);
        expect(service.checkSetup({ name: 'Cup', closesAt: later(3), maxPlayers: 12, rounds }).error).toMatch(/at most/);
        expect(service.checkSetup({ name: 'Cup', closesAt: later(3), maxPlayers: 8, rounds: rounds.slice(1) }).error).toMatch(/Every round/);
        const even = rounds.map(round => (round.size === 2 ? { ...round, rules: { ...round.rules, numberOfLegs: 6 } } : round));
        expect(service.checkSetup({ name: 'Cup', closesAt: later(3), maxPlayers: 8, rounds: even }).error).toMatch(/even number/);
        expect(service.checkSetup({ name: 'Cup', closesAt: later(3), maxPlayers: 8, rounds, invite: 'pigeon' }).error).toMatch(/invited/);
        const { setup } = service.checkSetup({ name: ' Cup ', closesAt: later(3), maxPlayers: 8, rounds, preset: 'clubNight' });
        expect(setup).toMatchObject({ name: 'Cup', maxPlayers: 8, preset: 'clubNight', invite: 'mail' });
        expect(service.checkSetup({ name: 'Cup', closesAt: later(3), maxPlayers: 8, rounds, invite: 'banner' }).setup.invite).toBe('banner');
        expect(setup.rounds.map(round => round.size)).toEqual([8, 4, 2]);
    });

    it('keeps the name to 80 and the description to 1000 characters', () => {
        const rounds = roundsOfPreset('clubNight', 8);
        const body = { closesAt: later(3), maxPlayers: 8, rounds };
        expect(service.checkSetup({ ...body, name: 'C'.repeat(service.NAME_MAX) }).setup.name).toHaveLength(80);
        expect(service.checkSetup({ ...body, name: 'C'.repeat(service.NAME_MAX + 1) }).error).toMatch(/at most 80 characters/);
        expect(service.checkSetup({ ...body, name: ` ${'C'.repeat(service.NAME_MAX)} ` }).setup.name).toHaveLength(80);
        expect(service.checkSetup({ ...body, name: 'Cup', description: 'D'.repeat(service.DESCRIPTION_MAX) }).setup.description).toHaveLength(1000);
        expect(service.checkSetup({ ...body, name: 'Cup', description: 'D'.repeat(service.DESCRIPTION_MAX + 1) }).error).toMatch(/at most 1000 characters/);
        expect(service.checkSetup({ ...body, name: 'Cup' }).setup.description).toBe('');
    });

    it('wants every round after the registration, each after the one before', () => {
        const rounds = (days) => roundsOfPreset('clubNight', 8).map((round, index) => ({ ...round, date: days[index] === null ? null : later(days[index]) }));
        expect(service.scheduleError({ closesAt: later(-1), rounds: rounds([5, 6, 7]) }, now)).toMatch(/future/);
        expect(service.scheduleError({ closesAt: later(3), rounds: rounds([5, null, 7]) }, now)).toMatch(/day of every round/);
        expect(service.scheduleError({ closesAt: later(3), rounds: rounds([2, 6, 7]) }, now)).toMatch(/after the registration/);
        expect(service.scheduleError({ closesAt: later(3), rounds: rounds([5, 5, 7]) }, now)).toMatch(/after the one before/);
        expect(service.scheduleError({ closesAt: later(3), rounds: rounds([6, 5, 7]) }, now)).toMatch(/after the one before/);
        // a tournament of one evening: the rounds an hour apart on the same day
        expect(service.scheduleError({ closesAt: later(3), rounds: rounds([5, 5 + 1 / 24, 5 + 2 / 24]) }, now)).toBeNull();
        expect(service.scheduleError({ closesAt: later(3), rounds: rounds([5, 6, 7]) }, now)).toBeNull();
    });
});

describe('the registration', () => {
    it('invites every member: in the app and by mail as they chose, by mail to a player without a login whose club keeps an address', async () => {
        const tournament = tournamentDoc();
        await service.openRegistration(tournament);
        expect(tournament.status).toBe('registration');
        expect(tournament.entries.map(entry => entry.status)).toEqual(['invited', 'invited', 'invited', 'invited', 'invited']);
        expect(mails.map(mail => [mail.to, mail.language])).toEqual([['p1@example.ch', 'en'], ['p2@example.ch', 'de'], ['p4@example.ch', 'fr']]);
        expect(mails[0].vars.link).toContain('/tournament-reply?token=');
        expect(mails[0].vars.link).toMatch(/answer=in$/);
        expect(mails[0].vars.declineLink).toMatch(/answer=out$/);
        expect(mails[0].vars.schedule.split('\n')).toHaveLength(4);
        expect(notices.filter(notice => notice.kind === 'tournamentInvite')).toHaveLength(3);
    });

    it('invites only in the app, or not at all (the banner), as the admins chose', async () => {
        const inApp = tournamentDoc({ invite: 'notification' });
        await service.openRegistration(inApp);
        expect(mails).toEqual([]);
        expect(notices.filter(notice => notice.kind === 'tournamentInvite')).toHaveLength(3);
        notices.length = 0;
        const banner = tournamentDoc({ invite: 'banner' });
        await service.openRegistration(banner);
        expect(banner.status).toBe('registration');
        expect(banner.entries).toHaveLength(5);
        expect(mails).toEqual([]);
        expect(notices).toEqual([]);
        // the reminder follows the same choice
        await service.invite(banner, banner.entries, 'reminder');
        expect(mails).toEqual([]);
    });

    it('takes the answers until it is full, and only while it is open', async () => {
        const tournament = tournamentDoc({ status: 'registration', maxPlayers: 8 });
        tournament.entries = players.map(player => ({ player: player._id, status: 'invited' }));
        await service.answerEntry(tournament, id(1), 'in');
        await service.answerEntry(tournament, id(2), 'out');
        expect(service.entriesIn(tournament)).toHaveLength(1);
        // an admin adds a member who joined later
        players.push({ _id: id(6), nickname: 'P6', user: null });
        await service.answerEntry(tournament, id(6), 'in', { byAdmin: true });
        expect(service.entriesIn(tournament)).toHaveLength(2);
        tournament.maxPlayers = 2;
        await expect(service.answerEntry(tournament, id(3), 'in')).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/full/) });
        tournament.status = 'closed';
        await expect(service.answerEntry(tournament, id(3), 'out')).rejects.toMatchObject({ status: 409 });
        await expect(service.answerEntry(tournament, id(3), 'out', { byAdmin: true })).resolves.toBeTruthy();
    });

    it('takes no answer once the draw is held, not even from an admin, and only in or out', async () => {
        const tournament = tournamentDoc({ status: 'registration', maxPlayers: 8 });
        tournament.entries = players.map(player => ({ player: player._id, status: 'invited' }));
        await expect(service.answerEntry(tournament, id(1), 'maybe')).rejects.toMatchObject({ status: 422 });
        await expect(service.answerEntry(tournament, id(1), 'maybe', { byAdmin: true })).rejects.toMatchObject({ status: 422 });
        for (const status of ['drawn', 'running', 'finished', 'cancelled', 'draft']) {
            tournament.status = status;
            await expect(service.answerEntry(tournament, id(1), 'in')).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/closed/) });
            await expect(service.answerEntry(tournament, id(1), 'in', { byAdmin: true })).rejects.toMatchObject({ status: 409 });
        }
        expect(service.entriesIn(tournament)).toHaveLength(0);
        expect(tournament.save).not.toHaveBeenCalled();
    });

    it('lets a player already in say in again when the tournament is full', async () => {
        const tournament = tournamentDoc({ status: 'registration', maxPlayers: 2 });
        tournament.entries = players.slice(0, 3).map(player => ({ player: player._id, status: 'invited' }));
        await service.answerEntry(tournament, id(1), 'in');
        await service.answerEntry(tournament, id(2), 'in');
        await expect(service.answerEntry(tournament, id(1), 'in')).resolves.toMatchObject({ status: 'in' });
        await expect(service.answerEntry(tournament, id(3), 'in')).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/full/) });
        expect(service.entriesIn(tournament)).toHaveLength(2);
    });

    it('keeps room for everyone who entered: fewer places are refused, and so is a draw with more players than places', async () => {
        const rounds = roundsOfPreset('clubNight', 16);
        players = Array.from({ length: 10 }, (_, index) => ({ _id: id(index + 1), nickname: `P${index + 1}` }));
        const tournament = tournamentDoc({ status: 'registration', maxPlayers: 16, rounds });
        tournament.entries = players.map(player => ({ player: player._id, status: 'in' }));
        const smaller = service.checkSetup({ maxPlayers: 8, rounds: roundsOfPreset('clubNight', 8) }, tournament);
        expect(smaller.error).toBe('10 players have entered already: choose at least that many places.');
        expect(service.checkSetup({ maxPlayers: 16, rounds }, tournament).setup.maxPlayers).toBe(16);
        // set too small before this was checked: no bracket bigger than its rounds
        Object.assign(tournament, { status: 'closed', maxPlayers: 8, rounds: roundsOfPreset('clubNight', 8) });
        await expect(service.holdDraw(tournament, { random: () => 0.5 })).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/8 places/) });
        expect(tournament.status).toBe('closed');
        expect(tournament.save).not.toHaveBeenCalled();
    });

    it('answers with one-click links that cannot be forged', () => {
        const token = service.replyToken(id(900), id(4));
        expect(service.readReplyToken(token)).toEqual({ tournament: id(900), player: id(4) });
        const [payload] = token.split('.');
        expect(service.readReplyToken(`${payload}.forged`)).toBeNull();
        expect(service.readReplyToken('nonsense')).toBeNull();
        expect(service.readReplyToken(null)).toBeNull();
        // signed by us, but not with the ids of a tournament and a player
        expect(service.readReplyToken(service.replyToken('autumn-cup', id(4)))).toBeNull();
        expect(service.readReplyToken(service.replyToken(id(900), 'p4'))).toBeNull();
    });

    it('sends no reminder in the same hour as the invitation when the registration opens less than a day before its end', async () => {
        const db = (await import('../models/db.model.js')).default;
        const before = db.tournament;
        const tournament = tournamentDoc({ closesAt: later(20 / 24) });
        await service.openRegistration(tournament, now);
        expect(tournament.reminded).toEqual(['registration']);
        db.tournament = { find: async (query) => (query.status === 'registration' ? [tournament] : []) };
        mails.length = 0;
        await service.runTournamentJobs(now);
        expect(mails).toEqual([]);
        db.tournament = before;
        // a week before its end, the reminder comes the day before
        const early = tournamentDoc();
        await service.openRegistration(early, now);
        expect(early.reminded).toEqual([]);
    });

    it('closes at its end and tells the admins, also when too few entered', async () => {
        const tournament = tournamentDoc({ status: 'registration' });
        tournament.entries = players.slice(0, 3).map(player => ({ player: player._id, status: 'in' }));
        await service.closeRegistration(tournament);
        expect(tournament.status).toBe('closed');
        expect(notices.at(-1)).toMatchObject({ user: 'admin1', kind: 'tournamentClosed', title: 'Too few players for Autumn Cup: 3 of 4' });
    });
});

describe('shared tournaments between connected clubs', () => {
    // a registration-open tournament hosted by clubA, with clubB invited; an entry per club
    const sharedDoc = () => {
        const tournament = tournamentDoc({ status: 'registration', club: 'clubA', invitedClubs: ['clubB'], maxPlayers: 16 });
        tournament.entries = [
            { player: id(1), club: 'clubA', status: 'in' },
            { player: id(2), club: 'clubB', status: 'in' },
        ];
        return tournament;
    };

    it('lets a club admin change only its own club\'s entries', async () => {
        const tournament = sharedDoc();
        // clubB's admin cannot take out clubA's player
        await expect(service.answerEntry(tournament, id(1), 'out', { byAdmin: true, club: 'clubB' }))
            .rejects.toMatchObject({ status: 404 });
        // clubA's admin can take out its own player
        await service.answerEntry(tournament, id(1), 'out', { byAdmin: true, club: 'clubA' });
        expect(tournament.entries.find(entry => entry.player === id(1)).status).toBe('out');
        // clubB's admin manages its own player
        await service.answerEntry(tournament, id(2), 'out', { byAdmin: true, club: 'clubB' });
        expect(tournament.entries.find(entry => entry.player === id(2)).status).toBe('out');
    });

    it('adds a new entry only for a player of the admin\'s own club, stamped with that club', async () => {
        const tournament = sharedDoc();
        players.push({ _id: id(7), nickname: 'P7', clubs: ['clubB'], user: null });
        // a player who is not a member of the admin's club is refused
        await expect(service.answerEntry(tournament, id(7), 'in', { byAdmin: true, club: 'clubA' }))
            .rejects.toMatchObject({ status: 404 });
        // a member of the admin's club is added, and the entry keeps that club
        await service.answerEntry(tournament, id(7), 'in', { byAdmin: true, club: 'clubB' });
        expect(tournament.entries.find(entry => entry.player === id(7))).toMatchObject({ club: 'clubB', status: 'in' });
    });

    it("tells each player in the club they play for, so the notice opens in that club", async () => {
        const tournament = sharedDoc();
        await service.cancelTournament(tournament);
        expect(notices.map(notice => [notice.user, notice.club])).toEqual([[id(101), 'clubA'], [id(102), 'clubB']]);
        // the invitation in the app too
        notices.length = 0;
        const invited = sharedDoc();
        invited.entries = invited.entries.map(entry => ({ ...entry, status: 'invited' }));
        await service.invite(invited, invited.entries, 'reminder');
        expect(notices.map(notice => [notice.user, notice.club])).toEqual([[id(101), 'clubA'], [id(102), 'clubB']]);
    });

    it('knows which clubs take part (host or invited), for cross-club game access', async () => {
        sharedTournament = { _id: id(900), club: 'clubA', invitedClubs: ['clubB'] };
        expect(await service.participatesInTournament('clubA', id(900))).toBe(true);
        expect(await service.participatesInTournament('clubB', id(900))).toBe(true);
        expect(await service.participatesInTournament('clubC', id(900))).toBe(false);
        sharedTournament = null;
        expect(await service.participatesInTournament('clubA', id(900))).toBe(false);
    });
});

describe('the draw and the matches', () => {
    const closedWithFive = () => {
        const tournament = tournamentDoc({ status: 'closed' });
        tournament.entries = players.map(player => ({ player: player._id, status: 'in' }));
        return tournament;
    };

    it('builds the bracket seeded by the club rating, gives the byes to the first seeds and leaves out the rounds too big', async () => {
        // P5 beat everyone: the first seed
        tallies = [1, 2, 3, 4].map(n => ({ at: later(-n), players: [id(5), id(n)], winners: [id(5)] }));
        const tournament = closedWithFive();
        await service.holdDraw(tournament, { seeding: 'seeded', by: 'admin1', random: () => 0.5 });
        expect(tournament.status).toBe('drawn');
        expect(tournament.draw).toMatchObject({ size: 8, seeding: 'seeded' });
        expect(tournament.rounds.map(round => [round.size, round.skipped])).toEqual([[16, true], [8, false], [4, false], [2, false]]);
        expect(tournament.entries.find(entry => entry.player === id(5)).seed).toBe(1);
        const byes = tournament.matches.filter(match => match.bye);
        expect(byes).toHaveLength(3);
        expect(byes.map(match => match.winner)).toContain(id(5));
        // everyone with a login hears their first match
        expect(notices.filter(notice => notice.kind === 'tournamentDrawn')).toHaveLength(3);
    });

    it('starts a match as an X01 game with the rules of its round, and moves the winner on', async () => {
        const tournament = closedWithFive();
        await service.holdDraw(tournament, { random: () => 0.5 });
        const match = tournament.matches.find(entry => entry.status === 'ready' && entry.size === 8);
        const [a, b] = match.players;
        const game = await service.startMatch(tournament, match.id, { first: b });
        expect(game).toMatchObject({ club: 'club', friendly: false, tournament: { id: id(900), match: match.id }, players: [b, a], numberOfLegs: 7, legMode: 'Best of', startingScore: 501 });
        expect(tournament.status).toBe('running');
        expect(tournament.matches.find(entry => entry.id === match.id)).toMatchObject({ status: 'running', game: game._id });
        // starting again answers with the same game
        expect((await service.startMatch(tournament, match.id))._id).toBe(game._id);
    });

    it('lets the finished game decide the match, a walkover the next, and the final the tournament', async () => {
        const db = (await import('../models/db.model.js')).default;
        const tournament = closedWithFive();
        db.tournament = { findById: async () => tournament, find: () => lean([]) };
        await service.holdDraw(tournament, { random: () => 0.5 });
        const first = tournament.matches.find(entry => entry.status === 'ready' && entry.size === 8);
        const game = await service.startMatch(tournament, first.id);
        const [a, b] = first.players;
        await service.tournamentGameFinished(game, { playerModels: { [a]: { hasWonGame: false, legsWon: { game: 1 } }, [b]: { hasWonGame: true, legsWon: { game: 3 } } } });
        const decided = tournament.matches.find(entry => entry.id === first.id);
        expect(decided).toMatchObject({ status: 'done', winner: b, score: { legs: [1, 3] } });
        // legs only: no sets in the score
        expect(decided.score).toEqual({ legs: [1, 3] });
        // both semi-finals are ready now: their players hear it
        expect(tournament.matches.filter(entry => entry.size === 4).every(entry => entry.status === 'ready')).toBe(true);
        expect(notices.some(notice => notice.kind === 'tournamentMatch')).toBe(true);

        for (const semi of tournament.matches.filter(entry => entry.size === 4)) {
            await service.setResult(tournament, semi.id, semi.players[0], { by: 'admin1' });
        }
        const final = tournament.matches.find(entry => entry.size === 2);
        expect(final.status).toBe('ready');
        await service.setResult(tournament, final.id, final.players[1], { by: 'admin1' });
        expect(tournament.status).toBe('finished');
        expect(tournament.winner).toBe(final.players[1]);
        expect(notices.filter(notice => notice.kind === 'tournamentWon').length).toBeGreaterThan(0);
        // a result can no longer change once the next match was decided
        const semi = tournament.matches.find(entry => entry.size === 4);
        await expect(service.setResult(tournament, semi.id, semi.players[1])).rejects.toMatchObject({ status: 409 });
    });

    it('keeps the sets with the legs when a round is played in sets', async () => {
        const db = (await import('../models/db.model.js')).default;
        const tournament = closedWithFive();
        db.tournament = { findById: async () => tournament, find: () => lean([]) };
        await service.holdDraw(tournament, { random: () => 0.5 });
        const round = tournament.rounds.find(entry => entry.size === 8);
        round.rules = { ...round.rules, setMode: 'Best of', numberOfSets: 3 };
        const match = tournament.matches.find(entry => entry.status === 'ready' && entry.size === 8);
        const game = await service.startMatch(tournament, match.id);
        expect(game).toMatchObject({ numberOfSets: 3 });
        const [a, b] = match.players;
        await service.tournamentGameFinished(game, { playerModels: { [a]: { hasWonGame: true, legsWon: { game: 7 }, setsWon: 2 }, [b]: { hasWonGame: false, legsWon: { game: 5 }, setsWon: 1 } } });
        const decided = tournament.matches.find(entry => entry.id === match.id);
        expect(decided).toMatchObject({ status: 'done', winner: a });
        expect(decided.score).toEqual({ legs: [7, 5], sets: [2, 1] });
    });

    it('shows each match with the levels its game was played at, and the score so far of one going on', async () => {
        const db = (await import('../models/db.model.js')).default;
        const tournament = closedWithFive();
        db.tournament = { findById: async () => tournament, find: () => lean([]) };
        await service.holdDraw(tournament, { random: () => 0.5 });
        const played = tournament.matches.find(entry => entry.status === 'ready' && entry.size === 8);
        const game = await service.startMatch(tournament, played.id);
        const [a, b] = played.players;
        // the game as saved by the app: with the levels it was played at
        game.playLevels = [{ player: a, level: 'pro' }, { player: b, level: 'amateur' }];
        await service.tournamentGameFinished(game, { playerModels: { [a]: { hasWonGame: true, legsWon: { game: 4 } }, [b]: { hasWonGame: false, legsWon: { game: 2 } } } });
        // a semi-final going on
        const running = tournament.matches.find(entry => entry.status === 'ready' && entry.size === 4);
        const other = await service.startMatch(tournament, running.id);
        other.playerModels = { [running.players[0]]: { legsWon: { game: 1 } }, [running.players[1]]: { legsWon: { game: 2 } } };

        const view = await service.tournamentView(tournament, { games: true });
        expect(view.matches.find(entry => entry.id === played.id)).toMatchObject({ status: 'done', score: { legs: [4, 2] }, playLevels: [{ player: a, level: 'pro' }, { player: b, level: 'amateur' }] });
        expect(view.matches.find(entry => entry.id === running.id)).toMatchObject({ status: 'running', live: { legs: [1, 2] }, playLevels: [] });
        // the lists of tournaments do without
        expect((await service.tournamentView(tournament)).matches.find(entry => entry.id === played.id).playLevels).toBeUndefined();
    });

    it('lets a running match start again when its game is deleted', async () => {
        const db = (await import('../models/db.model.js')).default;
        const tournament = closedWithFive();
        db.tournament = { findById: async () => tournament, find: () => lean([]) };
        await service.holdDraw(tournament, { random: () => 0.5 });
        const match = tournament.matches.find(entry => entry.status === 'ready');
        const game = await service.startMatch(tournament, match.id);
        await service.tournamentGameDeleted(game);
        expect(tournament.matches.find(entry => entry.id === match.id)).toMatchObject({ status: 'ready', game: null });
    });

    it('refuses a draw with too few players, and a match whose players are not known', async () => {
        const tournament = tournamentDoc({ status: 'closed' });
        tournament.entries = players.slice(0, 3).map(player => ({ player: player._id, status: 'in' }));
        await expect(service.holdDraw(tournament)).rejects.toMatchObject({ status: 409 });
        const full = closedWithFive();
        await service.holdDraw(full, { random: () => 0.5 });
        await expect(service.startMatch(full, '2-0')).rejects.toMatchObject({ status: 409 });
    });
});

describe('groups + knockout', () => {
    const closedGroups = (count) => {
        players = Array.from({ length: count }, (_, index) => ({ _id: id(index + 1), nickname: `P${index + 1}`, user: id(100 + index + 1) }));
        users = players.map(player => ({ _id: player.user, email: `${player.nickname}@example.ch`, language: 'en' }));
        const rounds = [{ size: 0, date: later(9), rules: roundsOfPreset('clubNight', 8)[0].rules }, ...roundsOfPreset('clubNight', 16).map((round, index) => ({ ...round, date: later(10 + index) }))];
        const tournament = tournamentDoc({ status: 'closed', format: 'groups', maxPlayers: 16, rounds });
        tournament.entries = players.map(player => ({ player: player._id, status: 'in' }));
        return tournament;
    };

    it('takes the format and the group stage as a round of its own at the setup', () => {
        const rounds = [{ size: 0, rules: roundsOfPreset('clubNight', 8)[0].rules }, ...roundsOfPreset('clubNight', 8)];
        const { setup } = service.checkSetup({ name: 'Groups Cup', format: 'groups', maxPlayers: 8, closesAt: later(7), rounds });
        expect(setup.format).toBe('groups');
        expect(setup.rounds.map(round => round.size)).toEqual([0, 8, 4, 2]);
        expect(service.checkSetup({ name: 'X', format: 'league', maxPlayers: 8, closesAt: later(7), rounds }).error).toMatch(/knockout/);
        expect(service.roundName(0)).toBe('Group stage');
    });

    it('draws the groups as the admin chose, plays them round robin and fills the bracket with the best', async () => {
        const db = (await import('../models/db.model.js')).default;
        const tournament = closedGroups(12);
        db.tournament = { findById: async () => tournament, find: () => lean([]) };
        // groups of 4, the top 2 go on: 3 groups, 6 players in a bracket of 8
        await service.holdDraw(tournament, { groupSize: 4, advance: 2, random: () => 0.5 });
        expect(tournament.draw).toMatchObject({ size: 8, groupSize: 4, advance: 2 });
        expect(tournament.draw.groups.map(group => group.length)).toEqual([4, 4, 4]);
        const groupMatches = tournament.matches.filter(match => match.group != null);
        expect(groupMatches).toHaveLength(18);
        expect(tournament.matches.filter(match => match.size === 8).every(match => match.status === 'waiting')).toBe(true);
        expect(tournament.rounds.find(round => round.size === 16).skipped).toBe(true);
        expect(tournament.rounds.find(round => round.size === 0).skipped).toBe(false);
        expect(notices.filter(notice => notice.kind === 'tournamentDrawn')[0].body).toMatch(/^Group [ABC]: against/);

        // a group match is played as a game with the rules of the group stage
        const first = groupMatches[0];
        const game = await service.startMatch(tournament, first.id);
        expect(game.numberOfLegs).toBe(3);
        const [a, b] = first.players;
        await service.tournamentGameFinished(game, { playerModels: { [a]: { hasWonGame: true, legsWon: { game: 2 } }, [b]: { hasWonGame: false, legsWon: { game: 1 } } } });
        expect(tournament.matches.find(match => match.id === first.id)).toMatchObject({ status: 'done', winner: a, score: { legs: [2, 1] } });
        expect(tournament.draw.knockoutAt).toBeFalsy();

        // the rest decided by the admin: the first of each pair wins
        for (const match of tournament.matches.filter(entry => entry.group != null && entry.status === 'ready')) {
            await service.setResult(tournament, match.id, match.players[0], { by: 'admin1' });
        }
        expect(tournament.draw.knockoutAt).toBeTruthy();
        const firstRound = tournament.matches.filter(match => match.size === 8);
        const placed = firstRound.flatMap(match => match.players).filter(Boolean);
        // 6 went on: two winners with a bye straight into the semi-finals, nobody against their own group
        expect(firstRound.filter(match => match.bye)).toHaveLength(2);
        const groupOf = (player) => tournament.draw.groups.findIndex(group => group.includes(player));
        for (const match of firstRound.filter(entry => !entry.bye)) expect(groupOf(match.players[0])).not.toBe(groupOf(match.players[1]));
        expect(new Set(placed).size).toBe(6);
        expect(notices.some(notice => notice.title?.includes('you are through to the Quarter-finals'))).toBe(true);
        // a group result stays once the bracket is drawn from it
        await expect(service.setResult(tournament, first.id, b)).rejects.toMatchObject({ status: 409 });
    });

    it('fills the bracket even when its save loses a race, and the hourly job fills one left empty', async () => {
        const db = (await import('../models/db.model.js')).default;
        const tournament = closedGroups(8);
        // what is stored: the tournament as its last save left it
        let stored = tournament;
        // the hourly job finds it running; the ratings of the draw find no games
        const find = (query) => Object.assign(Promise.resolve(query.status?.$in ? [stored] : []), { lean: async () => [] });
        db.tournament = { findById: async () => stored, find };
        await service.holdDraw(tournament, { groupSize: 4, advance: 2, random: () => 0.5 });
        const open = () => tournament.matches.filter(entry => entry.group != null && entry.status === 'ready');
        for (const match of open().slice(1)) await service.setResult(tournament, match.id, match.players[0]);
        const copy = (doc) => tournamentDoc({ ...doc, draw: { ...doc.draw }, matches: doc.matches.map(match => ({ ...match, players: [...match.players] })) });
        // the last group result is saved; filling the bracket then loses a race against another save
        tournament.save.mockImplementationOnce(async () => { stored = copy(tournament); return tournament; })
            .mockImplementationOnce(async () => { throw Object.assign(new Error('No matching document'), { name: 'VersionError' }); });
        await service.setResult(tournament, open()[0].id, open()[0].players[0]);
        expect(stored).not.toBe(tournament);
        expect(stored.draw.knockoutAt).toBeTruthy();
        expect(stored.matches.filter(match => match.size === 4).flatMap(match => match.players).filter(Boolean)).toHaveLength(4);

        // left empty (the server stopped between the two saves): the hourly job fills it
        const empty = copy(stored);
        empty.draw.knockoutAt = null;
        empty.matches = empty.matches.map(match => (match.group != null ? match : { ...match, players: [null, null], status: 'waiting', winner: null, bye: false }));
        stored = empty;
        await service.runTournamentJobs(later(1));
        expect(empty.draw.knockoutAt).toBeTruthy();
        expect(empty.matches.filter(match => match.size === 4).every(match => match.status === 'ready')).toBe(true);
    });

    it('refuses groups that cannot be played', async () => {
        const tournament = closedGroups(8);
        await expect(service.holdDraw(tournament, { groupSize: 4, advance: 4 })).rejects.toMatchObject({ status: 422 });
    });
});

describe('on boards', () => {
    // eight players, each with a login, on two boards
    const closedWithEight = async () => {
        players = [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ _id: id(n), nickname: `P${n}`, firstname: `First${n}`, user: id(100 + n) }));
        users = players.map(player => ({ _id: player.user, email: `${player.nickname}@example.ch`, firstname: player.firstname, language: 'en' }));
        const db = (await import('../models/db.model.js')).default;
        const tournament = tournamentDoc({ status: 'closed', boards: { count: 2, out: [] } });
        tournament.entries = players.map(player => ({ player: player._id, status: 'in' }));
        db.tournament = { findById: async () => tournament, find: () => lean([]) };
        return tournament;
    };
    const called = () => notices.filter(notice => notice.kind === 'boardCalled');
    const onBoard = (tournament, board) => tournament.matches.find(match => match.board === board && ['ready', 'running'].includes(match.status));
    const win = (game, match, winner) => service.tournamentGameFinished(game, { playerModels: Object.fromEntries(match.players.map(player => [player, { hasWonGame: player === winner, legsWon: { game: player === winner ? 4 : 1 } }])) });

    it('calls the first matches of the draw to the boards, the others wait in the queue', async () => {
        const tournament = await closedWithEight();
        await service.holdDraw(tournament, { random: () => 0.5 });
        expect(onBoard(tournament, 1)).toMatchObject({ id: '8-0', status: 'ready' });
        expect(onBoard(tournament, 2)).toMatchObject({ id: '8-1' });
        expect(tournament.matches.filter(match => match.size === 8 && !match.board)).toHaveLength(2);
        expect(tournament.matches.filter(match => match.size === 8).every(match => match.readyAt)).toBe(true);
        // the four players on the boards hear their board, once
        expect(called()).toHaveLength(4);
        const nickname = (playerId) => players.find(player => player._id === playerId).nickname;
        const [a, b] = onBoard(tournament, 1).players;
        expect(called().find(notice => notice.user === id(100 + Number.parseInt(a, 16)))).toMatchObject({ title: `Your match: board 1, against ${nickname(b)}`, body: 'Autumn Cup', link: `/tournaments/${id(900)}` });
        const view = await service.tournamentView(tournament);
        expect(view.boardView).toMatchObject({ count: 2, boards: [{ number: 1, key: '8-0', status: 'called' }, { number: 2, key: '8-1', status: 'called' }], queue: ['8-2', '8-3'] });
    });

    it('frees the board of a finished game at once: the next match is called to it, without the old notice', async () => {
        const tournament = await closedWithEight();
        await service.holdDraw(tournament, { random: () => 0.5 });
        const first = onBoard(tournament, 1);
        const game = await service.startMatch(tournament, first.id);
        expect(onBoard(tournament, 1)).toMatchObject({ id: first.id, status: 'running' });
        notices.length = 0;
        await win(game, first, first.players[0]);
        expect(tournament.matches.find(match => match.id === first.id)).toMatchObject({ status: 'done', board: 1 });
        expect(onBoard(tournament, 1)).toMatchObject({ id: '8-2', status: 'ready' });
        expect(called()).toHaveLength(2);
        expect(notices.some(notice => notice.kind === 'tournamentMatch')).toBe(false);
        // a walkover frees the board too
        await service.setResult(tournament, '8-1', onBoard(tournament, 2).players[1]);
        expect(onBoard(tournament, 2)).toMatchObject({ id: '8-3' });
        // the semi-final waits for its second player and is not called
        expect(tournament.matches.find(match => match.id === '4-0')).toMatchObject({ status: 'ready', board: null });
    });

    it('reads the matches again when another game was saved at the same moment', async () => {
        const tournament = await closedWithEight();
        await service.holdDraw(tournament, { random: () => 0.5 });
        const first = onBoard(tournament, 1);
        const game = await service.startMatch(tournament, first.id);
        // the first read is out of date by the time it is saved
        const stale = tournamentDoc({ ...tournament, matches: tournament.matches.map(match => ({ ...match, players: [...match.players] })) });
        stale.save.mockImplementation(async () => { throw Object.assign(new Error('No matching document'), { name: 'VersionError' }); });
        const db = (await import('../models/db.model.js')).default;
        const reads = [stale, tournament];
        db.tournament = { findById: async () => reads.shift(), find: () => lean([]) };
        await win(game, first, first.players[1]);
        expect(stale.save).toHaveBeenCalled();
        expect(reads).toHaveLength(0);
        expect(tournament.matches.find(match => match.id === first.id)).toMatchObject({ status: 'done', winner: first.players[1] });
    });

    it('reads the matches again as often as it takes when several games finish at the same moment', async () => {
        const tournament = await closedWithEight();
        await service.holdDraw(tournament, { random: () => 0.5 });
        const first = onBoard(tournament, 1);
        const game = await service.startMatch(tournament, first.id);
        // three games were saved between each read and its save
        const stale = () => {
            const doc = tournamentDoc({ ...tournament, matches: tournament.matches.map(match => ({ ...match, players: [...match.players] })) });
            doc.save.mockImplementation(async () => { throw Object.assign(new Error('No matching document'), { name: 'VersionError' }); });
            return doc;
        };
        const reads = [stale(), stale(), stale(), tournament];
        const db = (await import('../models/db.model.js')).default;
        db.tournament = { findById: async () => reads.shift(), find: () => lean([]) };
        await win(game, first, first.players[0]);
        expect(reads).toHaveLength(0);
        expect(tournament.matches.find(match => match.id === first.id)).toMatchObject({ status: 'done', winner: first.players[0] });
    });

    it('tells the players once: a move or a swap sends no notice, a match held back makes room', async () => {
        const tournament = await closedWithEight();
        await service.holdDraw(tournament, { random: () => 0.5 });
        notices.length = 0;
        // 8-0 held back: board 1 takes 8-2, which hears it
        await service.holdMatch(tournament, '8-0', true);
        expect(tournament.matches.find(match => match.id === '8-0')).toMatchObject({ held: true, board: null, calledAt: null });
        expect(onBoard(tournament, 1).id).toBe('8-2');
        expect(called()).toHaveLength(2);
        // swapping the two boards: nobody hears it
        await service.moveMatch(tournament, '8-2', 2);
        expect(onBoard(tournament, 2).id).toBe('8-2');
        expect(onBoard(tournament, 1).id).toBe('8-1');
        expect(called()).toHaveLength(2);
        // a match from the queue put on a board hears it, the one there goes back
        await service.moveMatch(tournament, '8-3', 1);
        expect(onBoard(tournament, 1).id).toBe('8-3');
        expect(tournament.matches.find(match => match.id === '8-1')).toMatchObject({ board: null, calledAt: null });
        expect(called()).toHaveLength(4);
        await expect(service.moveMatch(tournament, '8-3', 3)).rejects.toMatchObject({ status: 409 });
        await expect(service.moveMatch(tournament, '2-0', 1)).rejects.toMatchObject({ status: 409 });
        await expect(service.holdMatch(tournament, '9-9', true)).rejects.toMatchObject({ status: 404 });
    });

    it('sets the boards: more boards call more matches, a board taken out sends its match back first', async () => {
        const tournament = await closedWithEight();
        await service.holdDraw(tournament, { random: () => 0.5 });
        await service.changeBoards(tournament, { count: 3 });
        expect(onBoard(tournament, 3).id).toBe('8-2');
        await service.changeBoards(tournament, { count: 3, out: [1] });
        expect(tournament.boards).toEqual({ count: 3, out: [1] });
        expect(onBoard(tournament, 1)).toBeUndefined();
        // 8-0 waited longest: it is called again as soon as a board is free
        expect(tournament.matches.find(match => match.id === '8-0')).toMatchObject({ board: null });
        await service.setResult(tournament, '8-1', onBoard(tournament, 2).players[0]);
        expect(onBoard(tournament, 2).id).toBe('8-0');
    });
});

describe('the reminder of a round', () => {
    it("tells the admins on the day of the next round on the club's clock", async () => {
        const db = (await import('../models/db.model.js')).default;
        const before = db.tournament;
        const rules = roundsOfPreset('clubClassic', 4)[0].rules;
        const tournament = tournamentDoc({
            status: 'running', maxPlayers: 4,
            // the final at 22:00 on 3.11. in New York: 4.11. in Zurich
            rounds: [{ size: 4, date: new Date('2026-10-27T23:00:00Z'), rules, skipped: false }, { size: 2, date: new Date('2026-11-04T03:00:00Z'), rules, skipped: false }],
            matches: [{ id: 'sf1', size: 4, status: 'ready', players: [id(1), id(2)] }],
        });
        db.tournament = { find: async (query) => (query.status?.$in ? [tournament] : []) };
        // 15:00 on 3.11. in New York, 21:00 in Zurich
        const at = new Date('2026-11-03T20:00:00Z');
        await service.runTournamentJobs(at);
        expect(notices).toEqual([]);
        clubZone = 'America/New_York';
        await service.runTournamentJobs(at);
        expect(notices.map(notice => [notice.kind, notice.title])).toEqual([['tournamentOverdue', 'Autumn Cup: 1 matches of the Semi-finals not played yet']]);
        db.tournament = before;
    });
});

describe('the words of a round', () => {
    it('name the rounds and their rules', () => {
        expect([2, 4, 8, 16].map(service.roundName)).toEqual(['Final', 'Semi-finals', 'Quarter-finals', 'Last 16']);
        expect(service.rulesText({ startingScore: 501, legInMode: 'Straight In', legOutMode: 'Double Out', setMode: 'Best of', numberOfSets: 1, legMode: 'Best of', numberOfLegs: 5 })).toBe('Best of 5 legs');
        expect(service.rulesText({ startingScore: 501, legInMode: 'Straight In', legOutMode: 'Double Out', setMode: 'First to', numberOfSets: 3, legMode: 'Best of', numberOfLegs: 5 })).toBe('First to 3 sets (Best of 5 legs)');
        expect(service.rulesText({ startingScore: 301, legInMode: 'Double In', legOutMode: 'Double Out', setMode: 'Best of', numberOfSets: 1, legMode: 'First to', numberOfLegs: 3 })).toBe('301 Double In / Double Out, First to 3 legs');
        expect(service.rulesText({ startingScore: 501, legInMode: 'Straight In', legOutMode: 'Double Out', setMode: 'Best of', numberOfSets: 1, legMode: 'First to', numberOfLegs: 10, twoClearLegs: true })).toBe('First to 10 legs, two clear legs');
        // a match game of such a round plays by it
        expect(service.matchGameOf({}, { startingScore: 501, legInMode: 'Straight In', legOutMode: 'Double Out', setMode: 'Best of', numberOfSets: 1, legMode: 'First to', numberOfLegs: 10, twoClearLegs: true }, ['a', 'b']).twoClearLegs).toBe(true);
    });
});

describe('another game than X01', () => {
    it('names the game and its settings in the rules of a round', () => {
        expect(service.rulesText({ variant: 'Standard' }, 'en', 'cricket')).toBe('Cricket');
        expect(service.rulesText({ variant: 'Cut-throat' }, 'en', 'cricket')).toBe('Cricket, Cut-throat');
        expect(service.rulesText({ mode: 'Double' }, 'en', 'clock')).toBe('Around the Clock, Double');
        expect(service.rulesText({ targetScore: 301, gameInMode: 'Straight In', gameOutMode: 'Double Out' }, 'en', 'elimination')).toBe('Elimination 301, Double Out');
        expect(service.rulesText({ targetScore: 501, gameInMode: 'Double In', gameOutMode: 'Straight Out' }, 'en', 'elimination')).toBe('Elimination 501, Double In / Straight Out');
    });

    it('starts a match with only the settings of the game, its legs too', () => {
        const cricket = service.matchGameOf({ game: 'cricket' }, { variant: 'No-score', numberOfLegs: 5, numberOfSets: 3 }, ['a', 'b']);
        expect(cricket).toMatchObject({ variant: 'No-score', numberOfLegs: 5, players: ['a', 'b'], currentPlayerTurn: 'a', numberOfPlayers: 2 });
        expect(cricket).not.toHaveProperty('numberOfSets');
        expect(cricket).not.toHaveProperty('startingPlayerLeg');
        const elimination = service.matchGameOf({ game: 'elimination' }, { targetScore: 101, gameInMode: 'Straight In', gameOutMode: 'Straight Out' }, ['b', 'a']);
        expect(elimination).toMatchObject({ targetScore: 101, players: ['b', 'a'], currentPlayerTurn: 'b' });
    });

    it('has no score of legs', () => {
        expect(service.scoreOf({ playerModels: { a: { legsWon: { game: 1 } } } }, { players: ['a', 'b'] }, {}, 'cricket')).toBeNull();
        // played over legs: the legs each won
        expect(service.scoreOf({ playerModels: { a: { legsWon: 2 }, b: { legsWon: 1 } } }, { players: ['a', 'b'] }, { numberOfLegs: 3 }, 'cricket')).toEqual({ legs: [2, 1] });
        expect(service.scoreOf({ playerModels: { a: { legsWon: { game: 1 } } } }, { players: ['a', 'b'] }, { numberOfSets: 1 })).toEqual({ legs: [1, 0] });
    });
});
