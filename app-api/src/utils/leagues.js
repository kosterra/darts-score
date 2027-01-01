import logger from '../models/logger.model.js';
import db from '../models/db.model.js';
import { MAX_LEAGUE_PLAYERS, MIN_LEAGUE_PLAYERS, dueOf, leagueMatches, leagueSetupError, leagueTable, matchdayCount, matchdayDates, seasonOver } from '../rules/leagues.js';
import { EVENT_GAMES, cleanRules, gameOfEvent, isDecided } from '../rules/tournaments.js';
import { matchGameOf, matchModelOf, scoreOf as matchScoreOf } from './tournaments.js';
import { deliverQuietly } from './notify.js';
import { untilSaved } from './retry.js';
import { dayKeyIn, zoneOf } from '../rules/zones.js';
import { shirtOf } from './shirts.js';
import { withMatchGames } from './match.games.js';
import { guestClubsOf } from './club.games.js';

/**
 * The leagues of a club (see rules/leagues.js): set up by its admins with
 * the players, how often they meet and the rules; started with the whole
 * season in matchdays; every match an X01 game (or decided by an admin), the
 * table worked out from them. The admins move matchdays and single matches.
 *
 * A league between clubs: the host invites connected clubs, whose admins
 * enter their own players while it is a draft (entries keeps the club of
 * each). The host's admins run it; the match games are stored with the host,
 * marked with the guest clubs (see club.games.js), and each club counts its
 * own players' results.
 */

export const NAME_MAX = 80;
export const DESCRIPTION_MAX = 1000;

const failure = (message, status) => Object.assign(new Error(message), { status });
// a day as every language of the app reads it: 10.11.2026
const dayText = (date) => {
    const at = new Date(date);
    return `${String(at.getDate()).padStart(2, '0')}.${String(at.getMonth() + 1).padStart(2, '0')}.${at.getFullYear()}`;
};

// ---------------------------------------------------------------------------
// Telling people
// ---------------------------------------------------------------------------

const accountsOf = async (playerIds) => {
    const players = await db.player.find({ _id: { $in: playerIds.filter(Boolean) } }, 'user nickname').lean();
    return new Map(players.map(player => [String(player._id), player]));
};

// the club a player plays for in the league: their club's entry, else the host
export const clubOfPlayer = (league, playerId) => String((league.entries ?? []).find(entry => String(entry.player) === String(playerId))?.club ?? league.club);

// the host and the invited clubs
export const clubsOfLeague = (league) => [String(league.club), ...(league.invitedClubs ?? []).map(String)];

/**
 * True when a club takes part in a league: it hosts it or is invited to it.
 * Lets a club of a league between clubs act on its match games, which are
 * stored with the host.
 */
export const participatesInLeague = async (clubId, leagueId) => {
    if (!db.mongoose.isValidObjectId(leagueId)) return false;
    const league = await db.league.findById(leagueId, 'club invitedClubs').lean();
    return Boolean(league) && clubsOfLeague(league).includes(String(clubId));
};

const tellPlayers = async (league, playerIds, notice) => {
    const players = await accountsOf(playerIds);
    await deliverQuietly([...players.values()].filter(player => player.user).map(player => ({
        user: player.user, club: clubOfPlayer(league, player._id), link: `/leagues/${league._id}`, ...(typeof notice === 'function' ? notice(player) : notice),
    })));
};

const tellAdmins = async (league, notice) => {
    const club = (await db.club.findById(league.club, 'admins').lean()) ?? { admins: [] };
    await deliverQuietly((club.admins ?? []).map(admin => ({ user: admin, club: league.club, link: `/leagues/${league._id}`, ...notice })));
};

/**
 * The admins of clubs just invited to a league hear of it, to enter their
 * players. clubIds: the newly invited ones.
 */
export const tellInvitedClubs = async (league, clubIds) => {
    if (!clubIds.length) return;
    const [host, clubs] = await Promise.all([
        db.club.findById(league.club, 'name').lean(),
        db.club.find({ _id: { $in: clubIds } }, 'admins').lean(),
    ]);
    await deliverQuietly(clubs.flatMap(club => (club.admins ?? []).map(admin => ({
        user: admin, club: club._id, link: `/leagues/${league._id}`,
        kind: 'leagueInvited', title: `${host?.name ?? '?'} invites you to ${league.name}`, body: 'Enter the players of your club on the league page.',
    }))));
};

// ---------------------------------------------------------------------------
// Setting up
// ---------------------------------------------------------------------------

/**
 * What an admin sent to set up a league, checked: { setup } or { error }.
 * Once it runs, only the name and description change (and the dates, on
 * their own way). The players have to be members of the club; in a league
 * between clubs (invitedClubs: the clubs invited, undefined to keep them)
 * these are the host's own, and the players the invited clubs entered stay
 * while their club is invited. Such a draft may still be short of players:
 * the others come from the invited clubs.
 */
export const checkSetup = async (body, clubId, stored = null, { invitedClubs } = {}) => {
    const name = String(body.name ?? stored?.name ?? '').trim();
    if (!name) return { error: 'Give the league a name.' };
    if (name.length > NAME_MAX) return { error: `The name is at most ${NAME_MAX} characters.` };
    const description = String(body.description ?? stored?.description ?? '').trim();
    if (description.length > DESCRIPTION_MAX) return { error: `The description is at most ${DESCRIPTION_MAX} characters.` };
    if (stored && stored.status !== 'draft') return { setup: { name, description } };

    const invited = (invitedClubs ?? stored?.invitedClubs ?? []).map(String);
    const entries = (stored?.entries ?? []).filter(entry => invited.includes(String(entry.club))).map(entry => ({ player: String(entry.player), club: entry.club }));
    const guests = new Set(entries.map(entry => entry.player));
    // the host's own players (the invited clubs' are theirs to change)
    const own = [...new Set((Array.isArray(body.players) ? body.players : stored?.players ?? []).map(String))].filter(id => !guests.has(id));
    const players = [...own, ...guests];
    const meetings = Number(body.meetings ?? stored?.meetings ?? 1);
    const everyDays = Number(body.everyDays ?? stored?.everyDays ?? 7);
    const firstDay = body.firstDay ? new Date(body.firstDay) : stored?.firstDay ?? null;
    const rules = body.rules ?? stored?.rules;
    // the game of every match (X01 by default)
    const game = body.game ?? stored?.game ?? 'x01';
    if (!EVENT_GAMES.includes(game)) return { error: 'Choose the game.' };
    // a league between clubs: the check of the players' number waits for the start
    const counted = invited.length && players.length < MIN_LEAGUE_PLAYERS ? [...players, ...Array.from({ length: MIN_LEAGUE_PLAYERS }, (_, index) => `open-${index}`)] : players;
    const problem = leagueSetupError({ players: counted, meetings, rules, first: firstDay, everyDays, game });
    if (problem) return { error: problem };
    if (!own.every(id => db.mongoose.isValidObjectId(id))) return { error: 'Only players of the club play in its league.' };
    const known = await db.player.countDocuments({ _id: { $in: own }, clubs: clubId });
    if (known !== own.length) return { error: 'Only players of the club play in its league.' };
    return { setup: { name, description, game, players, invitedClubs: invited, entries, meetings, everyDays, firstDay, rules: cleanRules(rules, game) } };
};

/**
 * The admin of an invited club enters its players into a league between
 * clubs while it is a draft: the list replaces the club's players before.
 * Members of that club only, none playing for another club already.
 */
export const setClubPlayers = async (league, clubId, playerIds) => {
    if (league.status !== 'draft') throw failure('The league has started already.', 409);
    const club = String(clubId);
    if (!(league.invitedClubs ?? []).map(String).includes(club)) throw failure('Your club is not invited to this league.', 403);
    const ids = [...new Set((Array.isArray(playerIds) ? playerIds : []).map(String))];
    if (!ids.every(id => db.mongoose.isValidObjectId(id))) throw failure('Only players of the club play in its league.', 422);
    const known = await db.player.countDocuments({ _id: { $in: ids }, clubs: clubId, guest: { $ne: true }, anonymizedAt: null });
    if (known !== ids.length) throw failure('Only players of the club play in its league.', 422);
    const before = new Set((league.entries ?? []).filter(entry => String(entry.club) === club).map(entry => String(entry.player)));
    const others = league.players.map(String).filter(id => !before.has(id));
    if (ids.some(id => others.includes(id))) throw failure('This player already plays in the league for another club.', 409);
    if (others.length + ids.length > MAX_LEAGUE_PLAYERS) throw failure(`A league has at most ${MAX_LEAGUE_PLAYERS} players.`, 422);
    league.entries = [
        ...(league.entries ?? []).filter(entry => String(entry.club) !== club).map(entry => ({ player: String(entry.player), club: entry.club })),
        ...ids.map(id => ({ player: id, club: clubId })),
    ];
    league.players = [...others, ...ids];
    await league.save();
    return league;
};

/**
 * Starts the season: every match in its matchday, the matchdays a week (or
 * two) apart from the first; every player hears the start and their first
 * match.
 */
export const startLeague = async (league) => {
    if (league.status !== 'draft') throw failure('The league has started already.', 409);
    // between clubs: every invited club plays with at least one player
    const entered = new Set((league.entries ?? []).map(entry => String(entry.club)));
    if ((league.invitedClubs ?? []).some(club => !entered.has(String(club)))) throw failure('Every invited club has to enter its players first.', 409);
    const problem = leagueSetupError({ players: league.players, meetings: league.meetings, rules: league.rules, first: league.firstDay, everyDays: league.everyDays, game: gameOfEvent(league) });
    if (problem) throw failure(problem, 422);
    const players = league.players.map(String);
    const matches = leagueMatches(players, league.meetings);
    const days = matchdayCount(players.length, league.meetings);
    league.matches = matches;
    // on the club's clock: the matchdays keep their time when the clocks change
    const club = await db.club.findById(league.club, 'timeZone').lean();
    league.matchdays = matchdayDates(league.firstDay, league.everyDays, days, zoneOf(club)).map((date, index) => ({ day: index + 1, date }));
    league.status = 'running';
    league.startedAt = new Date();
    await league.save();
    logger.info(`League ${league._id} started: ${players.length} players, ${matches.length} matches on ${days} matchdays`);

    const names = await accountsOf(players);
    const firstOf = (playerId) => matches.filter(match => match.players.includes(playerId)).sort((a, b) => a.day - b.day)[0];
    await tellPlayers(league, players, (player) => {
        const first = firstOf(String(player._id));
        const other = first?.players.find(id => id !== String(player._id));
        return {
            kind: 'leagueStarted',
            title: `${league.name} has started`,
            body: first ? `Your first match: against ${names.get(other)?.nickname ?? '?'}, matchday ${first.day}` : '',
        };
    });
    return league;
};

// ---------------------------------------------------------------------------
// The matches
// ---------------------------------------------------------------------------

const plainMatches = (league) => league.matches.map(match => (typeof match.toObject === 'function' ? match.toObject() : { ...match })).map(match => ({ ...match, players: [...match.players] }));

/**
 * Starts a match as a game of the league (X01 by default) with its rules, the
 * given player throwing first. A match already running answers with its game.
 */
export const startMatch = async (league, matchKey, { first = null } = {}) => {
    if (league.status !== 'running') throw failure('The league is not running.', 409);
    const matches = plainMatches(league);
    const match = matches.find(entry => entry.id === matchKey);
    if (!match) throw failure('There is no such match.', 404);
    if (match.status === 'running' && match.game) {
        const running = await matchModelOf(league).findById(match.game);
        if (running) return running;
    }
    if (match.status !== 'ready') throw failure('This match is decided.', 409);
    const [a, b] = match.players;
    const players = first === b ? [b, a] : [a, b];
    const stored = matchGameOf(league, league.rules, players);
    // between clubs: stored with the host, marked with the clubs of the other players
    const guestClubs = guestClubsOf(league, players);
    const game = await matchModelOf(league).create({ ...stored, club: league.club, ...(guestClubs.length && { guestClubs }), friendly: false, league: { id: league._id, match: match.id } });
    match.status = 'running';
    match.game = game._id;
    league.matches = matches;
    await league.save();
    return game;
};

// legs (and sets) of a decided X01 game, in the order of the match's players; the legs of the other games
// when played over legs, else null
const scoreOf = (view, match, rules, game = 'x01') => matchScoreOf(view, match, rules ?? {}, game);

// a match decided: the table counts it; the last one ends the season with its winner
const decide = async (league, matches, match, winner, extra = {}) => {
    Object.assign(match, { winner, decidedAt: new Date(), ...extra });
    league.matches = matches;
    const over = seasonOver(matches);
    if (over) {
        league.status = 'finished';
        league.finishedAt = new Date();
        league.winner = leagueTable(league.players.map(String), matches)[0]?.player ?? null;
    }
    await league.save();
    if (over) {
        const names = await accountsOf([league.winner]);
        await tellPlayers(league, league.players.map(String), { kind: 'leagueWon', title: `${names.get(league.winner)?.nickname ?? '?'} wins ${league.name}` });
        logger.info(`League ${league._id} won by ${league.winner}`);
        // the clubs' badges for league seasons played to the end: the host and the clubs it invited
        const { syncClubsAfterEnd } = await import('./club.badge.service.js');
        await syncClubsAfterEnd(clubsOfLeague(league));
    }
};

/**
 * A league game is over: its match is decided by it.
 */
export const leagueGameFinished = async (game, view) => {
    try {
        // games finishing at once all save the matches: those that lost the race read them again
        await untilSaved(async () => {
            const league = await db.league.findById(game.league.id);
            if (!league || league.status !== 'running') return;
            const matches = plainMatches(league);
            const match = matches.find(entry => entry.id === game.league.match);
            if (!match || isDecided(match) || String(match.game) !== String(game._id)) return;
            const winner = match.players.find(id => view?.playerModels?.[id]?.hasWonGame);
            if (!winner) return;
            await decide(league, matches, match, winner, { status: 'done', score: scoreOf(view, match, league.rules, gameOfEvent(league)) });
        });
    } catch (err) {
        logger.error(err, `Failed to count the league game ${game._id}`);
    }
};

/**
 * A league game was deleted: a running match can be started again; a
 * decided one keeps its result, without the game.
 */
export const leagueGameDeleted = async (game) => {
    try {
        await untilSaved(async () => {
            const league = await db.league.findById(game.league.id);
            if (!league) return;
            const matches = plainMatches(league);
            const match = matches.find(entry => entry.id === game.league.match && String(entry.game) === String(game._id));
            if (!match) return;
            if (match.status === 'running') match.status = 'ready';
            match.game = null;
            league.matches = matches;
            await league.save();
        });
    } catch (err) {
        logger.error(err, `Failed to take the deleted game ${game._id} out of its league`);
    }
};

/**
 * An admin decides a match without (or instead of) a game: a walkover, or a
 * result played elsewhere. While the season runs it can be changed.
 */
export const setResult = async (league, matchKey, winner, { by = null } = {}) => {
    if (league.status !== 'running') throw failure('The league is not running.', 409);
    const matches = plainMatches(league);
    const match = matches.find(entry => entry.id === matchKey);
    if (!match) throw failure('There is no such match.', 404);
    if (!match.players.includes(String(winner))) throw failure('The winner has to be a player of the match.', 422);
    if (match.status === 'running' && match.game) {
        await matchModelOf(league).updateOne({ _id: match.game }, { $unset: { league: '' } });
        match.game = null;
    }
    await decide(league, matches, match, String(winner), { status: 'walkover', score: null, decidedBy: by });
    return league;
};

/**
 * An admin moves a matchday: its matches without a date of their own are
 * then due on the new day; their players hear it, and the admins are
 * reminded again if it is not played by then.
 */
export const moveMatchday = async (league, day, date) => {
    if (league.status !== 'running') throw failure('The league is not running.', 409);
    const when = new Date(date);
    if (Number.isNaN(when.getTime())) throw failure('Choose a day.', 422);
    const matchday = league.matchdays.find(entry => entry.day === Number(day));
    if (!matchday) throw failure('There is no such matchday.', 404);
    league.matchdays = league.matchdays.map(entry => ({ day: entry.day, date: entry.day === Number(day) ? when : entry.date }));
    league.reminded = league.reminded.filter(key => key !== `overdue:${Number(day)}`);
    await league.save();
    const players = [...new Set(league.matches.filter(match => match.day === Number(day) && !match.date && !isDecided(match)).flatMap(match => match.players))];
    await tellPlayers(league, players, { kind: 'leagueMoved', title: `${league.name}: matchday ${day} moved`, body: `Now due on ${dayText(when)}` });
    return league;
};

/**
 * An admin moves a single match (null: back to its matchday's day); its
 * players hear it, and the admins are reminded again if it is not played by
 * then.
 */
export const moveMatch = async (league, matchKey, date) => {
    if (league.status !== 'running') throw failure('The league is not running.', 409);
    const matches = plainMatches(league);
    const match = matches.find(entry => entry.id === matchKey);
    if (!match) throw failure('There is no such match.', 404);
    if (isDecided(match)) throw failure('This match is decided.', 409);
    const when = date ? new Date(date) : null;
    if (when && Number.isNaN(when.getTime())) throw failure('Choose a day.', 422);
    match.date = when;
    league.matches = matches;
    league.reminded = league.reminded.filter(key => key !== `overdueMatch:${matchKey}`);
    await league.save();
    const due = dueOf(league, match);
    await tellPlayers(league, match.players, { kind: 'leagueMoved', title: `${league.name}: your match moved`, body: due ? `Now due on ${dayText(due)}` : '' });
    return league;
};

export const cancelLeague = async (league) => {
    const told = league.status === 'running';
    league.status = 'cancelled';
    await league.save();
    if (told) await tellPlayers(league, league.players.map(String), { kind: 'leagueMoved', title: `${league.name} is cancelled` });
};

// ---------------------------------------------------------------------------
// For the app
// ---------------------------------------------------------------------------

/**
 * A league as the app shows it: with the names of its players and which of
 * them is the one asking. games: each match with what its game says (the
 * levels played at, the score of one going on; see match.games.js), for the
 * page of one league.
 */
export const leagueView = async (league, { playerId = null, games = false } = {}) => {
    const plainJson = typeof league.toJSON === 'function' ? league.toJSON() : league;
    const json = games ? { ...plainJson, matches: await withMatchGames(plainJson.matches ?? [], gameOfEvent(plainJson)) } : plainJson;
    const players = await db.player.find({ _id: { $in: (json.players ?? []).map(String) } }, 'nickname firstname lastname profileImg country shirt').lean();
    // a league between clubs: the clubs taking part with their names, and each player's club
    const shared = (json.invitedClubs ?? []).length > 0;
    const clubDocs = shared ? await db.club.find({ _id: { $in: clubsOfLeague(json) } }, 'name logo country').lean() : [];
    return {
        ...json,
        players: (json.players ?? []).map(String),
        invitedClubs: (json.invitedClubs ?? []).map(String),
        entries: (json.entries ?? []).map(entry => ({ player: String(entry.player), club: String(entry.club) })),
        shared,
        clubs: Object.fromEntries(clubDocs.map(club => [String(club._id), {
            id: String(club._id), name: club.name, logo: club.logo ?? '', country: club.country ?? '', host: String(club._id) === String(json.club),
        }])),
        names: Object.fromEntries(players.map(player => [String(player._id), {
            id: String(player._id), nickname: player.nickname, firstname: player.firstname, lastname: player.lastname, profileImg: player.profileImg, country: player.country, shirt: shirtOf(player),
            club: clubOfPlayer(json, player._id),
        }])),
        myPlayer: playerId ? String(playerId) : null,
    };
};

// ---------------------------------------------------------------------------
// Once an hour
// ---------------------------------------------------------------------------

/**
 * The admins hear once of a matchday that is over with matches not played,
 * and once of the matches moved to a day of their own that is over (each
 * again when moved). The days are the club's.
 */
export const runLeagueJobs = async (now = new Date()) => {
    const running = await db.league.find({ status: 'running' });
    for (const league of running) {
        try {
            const zone = zoneOf(await db.club.findById(league.club, 'timeZone').lean());
            const today = dayKeyIn(now, zone);
            const over = (date) => dayKeyIn(date, zone) < today;
            for (const matchday of league.matchdays) {
                const key = `overdue:${matchday.day}`;
                if (!over(matchday.date) || league.reminded.includes(key)) continue;
                const open = league.matches.filter(match => match.day === matchday.day && !match.date && !isDecided(match)).length;
                if (!open) continue;
                league.reminded.push(key);
                await league.save();
                await tellAdmins(league, {
                    kind: 'leagueOverdue',
                    title: `${league.name}: ${open} matches of matchday ${matchday.day} not played`,
                    body: 'Start them, move them to another day, or decide them on the league page.',
                });
            }
            const moved = league.matches.filter(match => match.date && over(match.date) && !isDecided(match) && !league.reminded.includes(`overdueMatch:${match.id}`));
            if (moved.length) {
                league.reminded.push(...moved.map(match => `overdueMatch:${match.id}`));
                await league.save();
                await tellAdmins(league, {
                    kind: 'leagueOverdue',
                    title: moved.length === 1 ? `${league.name}: a moved match not played` : `${league.name}: ${moved.length} moved matches not played`,
                    body: 'Start them, move them to another day, or decide them on the league page.',
                });
            }
        } catch (err) {
            logger.error(err, `The job of the league ${league._id} failed`);
        }
    }
};

