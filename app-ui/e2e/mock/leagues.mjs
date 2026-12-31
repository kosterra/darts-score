import { shirtOf } from '../../../app-api/src/utils/shirts.js';
import { withMockChances } from './ratings.mjs';
import { levelsOf } from './tournaments.mjs';
// leagues for the mock API, with the real league rules and the API's match pattern
import { LEAGUE_MATCH_ID, leagueMatches, leagueTable, matchdayCount, matchdayDates, seasonOver } from '../../src/rules/leagues.js';

const DAY = 864e5;
const at = (days, hour = 19, minute = 30) => { const d = new Date(Date.now() + days * DAY); d.setHours(hour, minute, 0, 0); return d; };
const RULES = { startingScore: 501, legInMode: 'Straight In', legOutMode: 'Double Out', setMode: 'Best of', numberOfSets: 1, legMode: 'Best of', numberOfLegs: 5 };
let leagues = [];
let next = 1;

// for the calendar
export const allLeagues = () => leagues;

// a connected club and its players, for the leagues between clubs
const BRAVO = { id: 'c9', name: 'Bravo Darts Club', logo: '', country: 'CH' };
const BRAVO_PLAYERS = ['Bruno', 'Bea', 'Bix'].map((nickname, index) => ({ id: `b${index + 1}`, nickname, firstname: nickname, lastname: 'Bravo' }));

const viewOf = (league, players, me) => {
    const entries = league.entries ?? [];
    const shared = (league.invitedClubs ?? []).length > 0;
    const clubOf = (id) => entries.find(entry => entry.player === id)?.club ?? league.club;
    const named = [...players, ...BRAVO_PLAYERS];
    return {
        ...league,
        invitedClubs: league.invitedClubs ?? [],
        entries,
        shared,
        clubs: shared ? Object.fromEntries([{ id: 'c1', name: process.env.SHOWCASE_T ? 'Red Lion Darts' : 'Test Club' }, BRAVO].map(club => [club.id, { ...club, host: club.id === league.club }])) : {},
        // the chances on the open matches, from the club rating
        matches: withMockChances(league.matches ?? [], players.map(p => p.id)),
        names: Object.fromEntries(named.map(p => [p.id, { id: p.id, nickname: p.nickname, firstname: p.firstname, lastname: p.lastname, shirt: shirtOf(p), club: clubOf(p.id) }])),
        myPlayer: me,
    };
};

const start = (league) => {
    league.matches = leagueMatches(league.players, league.meetings);
    const days = matchdayCount(league.players.length, league.meetings);
    league.matchdays = matchdayDates(league.firstDay, league.everyDays, days).map((date, index) => ({ day: index + 1, date }));
    league.status = 'running';
    league.startedAt = new Date();
};

const finishIfOver = (league) => {
    if (!seasonOver(league.matches)) return;
    league.status = 'finished';
    league.finishedAt = new Date();
    league.winner = leagueTable(league.players, league.matches)[0].player;
};

export const seedLeagues = (players, scenario) => {
    leagues = [];
    const ids = players.map(p => p.id);
    // a league between clubs hosted by Bravo, this club invited and yet to enter its players
    if (scenario === 'shared-draft') {
        leagues.push({ id: `l${next++}`, club: BRAVO.id, status: 'draft', name: 'Lake League', description: 'Bravo against Test Club, home and away.', players: ['b1', 'b2', 'b3'], invitedClubs: ['c1'], entries: [], meetings: 2, everyDays: 14, firstDay: at(10), rules: RULES, matches: [], matchdays: [], winner: null });
    }
    // a league between clubs this club hosts, running: three of its players and two of Bravo's
    if (scenario === 'shared-running') {
        const league = { id: `l${next++}`, club: 'c1', name: 'Lake League', description: '', players: [...ids.slice(0, 3), 'b1', 'b2'], invitedClubs: [BRAVO.id], entries: [{ player: 'b1', club: BRAVO.id }, { player: 'b2', club: BRAVO.id }], meetings: 1, everyDays: 7, firstDay: at(-5), rules: RULES, matches: [], matchdays: [], winner: null };
        start(league);
        league.matches.filter(m => m.day === 1).forEach((m, i) => Object.assign(m, { status: 'done', winner: m.players[i % 2], score: { legs: i % 2 ? [1, 3] : [3, 2] }, game: `x${i}` }));
        leagues.push(league);
    }
    // a season of five running: the first matchday played, the second open
    if (scenario === 'running') {
        const league = { id: `l${next++}`, club: 'c1', name: 'Winter League', description: 'Tuesdays in the back room.', players: ids.slice(0, 5), meetings: 1, everyDays: 7, firstDay: at(-5), rules: RULES, matches: [], matchdays: [], winner: null };
        start(league);
        league.matches.filter(m => m.day === 1).forEach((m, i) => Object.assign(m, { status: 'done', winner: m.players[i % 2], score: { legs: i % 2 ? [1, 3] : [3, 2] }, game: `x${i}` }));
        leagues.push(league);
    }
    // a season of five over: every match played (one a walkover), with the levels the players played at
    if (scenario === 'finished') {
        const league = { id: `l${next++}`, club: 'c1', name: 'Winter League', description: 'Tuesdays in the back room.', players: ids.slice(0, 5), meetings: 1, everyDays: 7, firstDay: at(-30), rules: RULES, matches: [], matchdays: [], winner: null };
        start(league);
        const scores = [[3, 1], [2, 3], [3, 0], [3, 2], [1, 3]];
        league.matches.forEach((m, i) => Object.assign(m, i === league.matches.length - 1
            ? { status: 'walkover', winner: m.players[1], score: null, game: null }
            : { status: 'done', winner: m.players[scores[i % 5][0] > scores[i % 5][1] ? 0 : 1], score: { legs: scores[i % 5] }, game: `x${i}`, playLevels: levelsOf(m, ids) }));
        finishIfOver(league);
        leagues.push(league);
    }
};

export const leagueMock = (req, res, path, json, send, { players, me }) => {
    if (!path.startsWith('/api/leagues')) return false;
    const view = (league, status = 200) => send(res, status, viewOf(league, players, me));
    if (path === '/api/leagues' && req.method === 'GET') return send(res, 200, { leagues: leagues.map(l => viewOf(l, players, me)) });
    if (path === '/api/leagues' && req.method === 'POST') {
        const league = { id: `l${next++}`, club: 'c1', status: 'draft', matches: [], matchdays: [], winner: null, ...json, firstDay: new Date(json.firstDay) };
        delete league.start;
        if (json.start) start(league);
        leagues.unshift(league);
        return view(league, 201);
    }
    const m = path.match(/^\/api\/leagues\/(l\d+)(\/.*)?$/);
    const league = m && leagues.find(x => x.id === m[1]);
    if (!league) return send(res, 404, { message: 'There is no such league.' });
    const rest = m[2] ?? '';
    if (!rest && req.method === 'GET') return view(league);
    if (!rest && req.method === 'PUT') { Object.assign(league, json); return view(league); }
    if (!rest && req.method === 'DELETE') { leagues = leagues.filter(x => x !== league); return send(res, 200, {}); }
    if (rest === '/start') { start(league); return view(league); }
    if (rest === '/club-players' && req.method === 'PUT') {
        // as the API: the invited club's players replace those it entered before
        const mine = new Set((league.entries ?? []).filter(entry => entry.club === 'c1').map(entry => entry.player));
        league.entries = [...(league.entries ?? []).filter(entry => entry.club !== 'c1'), ...json.players.map(player => ({ player, club: 'c1' }))];
        league.players = [...league.players.filter(id => !mine.has(id)), ...json.players];
        return view(league);
    }
    if (rest === '/cancel') { league.status = 'cancelled'; return view(league); }
    const day = rest.match(/^\/matchdays\/(\d+)\/date$/);
    if (day && league.status !== 'running') return send(res, 409, { message: 'The league is not running.' });
    if (day) { league.matchdays.find(d => d.day === Number(day[1])).date = new Date(json.date); return view(league); }
    const action = rest.match(/^\/matches\/([^/]+)\/(start|result|date)$/);
    if (action) {
        // as the API: nothing is started, moved or decided once the season is over
        if (league.status !== 'running') return send(res, 409, { message: 'The league is not running.' });
        if (!LEAGUE_MATCH_ID.test(action[1])) return send(res, 422, { message: 'Invalid match.' });
        const match = league.matches.find(x => x.id === action[1]);
        if (action[2] === 'start') { match.status = 'running'; match.game = 'x9'; return send(res, 201, { game: 'x9' }); }
        if (action[2] === 'date') { match.date = json.date ? new Date(json.date) : null; return view(league); }
        Object.assign(match, { status: 'walkover', winner: json.winner, score: null, game: null });
        finishIfOver(league);
        return view(league);
    }
    return send(res, 404, { message: 'unhandled league mock' });
};
