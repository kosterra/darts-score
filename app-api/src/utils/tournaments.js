import { createHmac, timingSafeEqual } from 'node:crypto';
import logger from '../models/logger.model.js';
import db from '../models/db.model.js';
import { preferenceOf } from '../rules/notifications.js';
import {
    EVENT_GAMES, FORMATS, GROUP_ROUND, gameOfEvent, INVITE_CHANNELS, MIN_PLAYERS, MAX_PLAYERS_CHOICES, SEEDINGS, advance, bracketMatches, cleanRules, drawBracket,
    drawGroups, groupMatches, groupSetupError, groupsDone, isDecided, knockoutDraw, knockoutOfGroups, presetById, retract, roundSizes, rulesError,
    suggestGroups,
} from '../rules/tournaments.js';
import { boardsView, fill, hold, moveTo, setBoards, tournamentItems } from '../rules/boards.js';
import { getSessionSecret } from './auth.utils.js';
import { storedOf } from './game.view.js';
import { clubRatings, ratingTallies } from './compare.js';
import { getAppUrl, isMailConfigured } from './mail.utils.js';
import { sendTemplateMail } from './mail.service.js';
import { dateIn, deliverQuietly, languageOf, unsubscribeToken } from './notify.js';
import { tr } from './translate.js';
import { untilSaved } from './retry.js';
import { shirtOf } from './shirts.js';
import { withMatchGames } from './match.games.js';
import { dayKeyIn, zoneOf } from '../rules/zones.js';
import { guestClubsOf } from './club.games.js';

/**
 * The tournaments of a club (knockout, see rules/tournaments.js): the
 * registration with its invitations, the draw, the matches as X01 games and
 * the winners moving on until the final. The rules of the bracket are shared
 * with the app; what happens around them is here.
 */

export const NAME_MAX = 80;
export const DESCRIPTION_MAX = 1000;
// how long before the end of the registration the members who did not answer are reminded
export const REMINDER_HOURS = 24;

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

// the name of a round by how many players are left in it, in English (translated on screen and in mails)
export const roundName = (size) => ({ 0: 'Group stage', 2: 'Final', 4: 'Semi-finals', 8: 'Quarter-finals' })[size] ?? `Last ${size}`;

// the rules of a round in words of a language: "Best of 5 legs", "First to 3 sets (Best of 5 legs)";
// in the other games the game and its settings ("Cricket, Cut-throat", "Elimination 301, Double Out")
export const rulesText = (rules, language = 'en', game = 'x01') => {
    if (game === 'cricket') return [tr(language, 'Cricket'), rules.variant !== 'Standard' && tr(language, rules.variant)].filter(Boolean).join(', ');
    if (game === 'clock') return [tr(language, 'Around the Clock'), rules.mode !== 'All' && tr(language, rules.mode)].filter(Boolean).join(', ');
    if (game === 'elimination') return `${tr(language, 'Elimination')} ${rules.targetScore}, ${[rules.gameInMode !== 'Straight In' && tr(language, rules.gameInMode), tr(language, rules.gameOutMode)].filter(Boolean).join(' / ')}`;
    const legs = tr(language, rules.legMode === 'First to' ? 'First to {{count}} legs' : 'Best of {{count}} legs', { count: rules.numberOfLegs });
    const text = rules.numberOfSets > 1
        ? `${tr(language, rules.setMode === 'First to' ? 'First to {{count}} sets' : 'Best of {{count}} sets', { count: rules.numberOfSets })} (${legs})`
        : legs;
    const special = rules.startingScore !== 501 || rules.legInMode !== 'Straight In' || rules.legOutMode !== 'Double Out';
    const clear = rules.twoClearLegs ? `, ${tr(language, 'two clear legs')}` : '';
    return special ? `${rules.startingScore} ${tr(language, rules.legInMode)} / ${tr(language, rules.legOutMode)}, ${text}${clear}` : `${text}${clear}`;
};

// the rounds of a tournament as lines of a mail, the first round first
const scheduleOf = (tournament, language) => tournament.rounds
    .filter(round => !round.skipped)
    .map(round => `• ${tr(language, roundName(round.size))}: ${round.date ? dateIn(language, round.date) : '–'}, ${rulesText(round.rules, language, gameOfEvent(tournament))}`)
    .join('\n');

// ---------------------------------------------------------------------------
// The links of the invitations: entering or declining with one click
// ---------------------------------------------------------------------------

const sign = (payload) => createHmac('sha256', `tournament:${getSessionSecret()}`).update(payload).digest('base64url');

export const replyToken = (tournamentId, playerId) => {
    const payload = Buffer.from(JSON.stringify([String(tournamentId), String(playerId)])).toString('base64url');
    return `${payload}.${sign(payload)}`;
};

// → { tournament, player } (ids) or null when the token is not one of ours
export const readReplyToken = (token) => {
    const [payload, signature] = String(token ?? '').split('.');
    if (!payload || !signature) return null;
    const expected = Buffer.from(sign(payload));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    try {
        const [tournament, player] = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        if (!db.mongoose.isValidObjectId(tournament) || !db.mongoose.isValidObjectId(player)) return null;
        return { tournament, player };
    } catch {
        return null;
    }
};

const replyLink = (tournament, playerId, answer) => `${getAppUrl()}/tournament-reply?token=${encodeURIComponent(replyToken(tournament._id, playerId))}&answer=${answer}`;

// ---------------------------------------------------------------------------
// Who may play
// ---------------------------------------------------------------------------

// the members of a club who can enter: its players, without guests and anonymised ones
export const eligibleMembers = (clubId) => db.player.find({ clubs: clubId, guest: { $ne: true }, anonymizedAt: null }, 'nickname firstname lastname user').lean();

export const countEligible = (clubId) => db.player.countDocuments({ clubs: clubId, guest: { $ne: true }, anonymizedAt: null });

export const entriesIn = (tournament) => (tournament.entries ?? []).filter(entry => entry.status === 'in');

/**
 * True when a club takes part in a tournament: it hosts it, or it is an invited
 * (shared) club. Used to let a participating club act on a shared match's game
 * even though the game is owned by the host club.
 */
export const participatesInTournament = async (clubId, tournamentId) => {
    if (!db.mongoose.isValidObjectId(tournamentId)) return false;
    const tournament = await db.tournament.findById(tournamentId, 'club invitedClubs').lean();
    if (!tournament) return false;
    return [String(tournament.club), ...(tournament.invitedClubs ?? []).map(String)].includes(String(clubId));
};

/**
 * Players of other clubs a club met in its shared tournaments and leagues
 * (hosted or joined) and in casual games between clubs, among the given ids: with what the event page shows of them
 * already (names, picture, country, shirt), never more. → [{ id, … }]
 */
export const playersMetInSharedTournaments = async (clubId, ids) => {
    const wanted = [...new Set(ids.map(String))].filter(id => db.mongoose.isValidObjectId(id));
    if (!wanted.length) return [];
    const tournaments = await db.tournament.find({
        'invitedClubs.0': { $exists: true },
        $or: [{ club: clubId }, { invitedClubs: clubId }],
        'entries.player': { $in: wanted },
    }, 'entries.player entries.status').lean();
    // and in the leagues between clubs it hosted or was invited to, once they run
    const leagues = await db.league.find({
        'invitedClubs.0': { $exists: true },
        $or: [{ club: clubId }, { invitedClubs: clubId }],
        status: { $ne: 'draft' },
        players: { $in: wanted },
    }, 'players').lean();
    // and in the games between clubs it played or its players took part in (casual games too)
    const between = { 'guestClubs.0': { $exists: true }, $or: [{ club: clubId }, { guestClubs: clubId }], players: { $in: wanted } };
    const games = await Promise.all([db.x01, db.cricket, db.elimination, db.clock, db.rulesGame].map(model => model.find(between, 'players').limit(500).lean()));
    const met = new Set([
        ...tournaments.flatMap(tournament => tournament.entries.filter(entry => entry.status === 'in').map(entry => String(entry.player))),
        ...leagues.flatMap(league => league.players.map(String)),
        ...games.flat().flatMap(game => (game.players ?? []).map(String)),
    ].filter(id => wanted.includes(id)));
    if (!met.size) return [];
    const players = await db.player.find({ _id: { $in: [...met] } }, 'nickname firstname lastname profileImg country shirt bestLevel').lean();
    return players.map(player => ({
        id: String(player._id), nickname: player.nickname, firstname: player.firstname, lastname: player.lastname,
        profileImg: player.profileImg, country: player.country, shirt: shirtOf(player), otherClub: true,
    }));
};

// ---------------------------------------------------------------------------
// Setting up
// ---------------------------------------------------------------------------

/**
 * What an admin sent to set up a tournament, checked: { setup } or { error }.
 * stored: the tournament as it is (null for a new one); what may change
 * depends on how far it is (the rules and days of rounds already played stay).
 */
export const checkSetup = (body, stored = null) => {
    const status = stored?.status ?? 'draft';
    const early = ['draft', 'registration'].includes(status);
    const name = String(body.name ?? stored?.name ?? '').trim();
    if (!name) return { error: 'Give the tournament a name.' };
    if (name.length > NAME_MAX) return { error: `The name is at most ${NAME_MAX} characters.` };
    const description = String(body.description ?? stored?.description ?? '').trim();
    if (description.length > DESCRIPTION_MAX) return { error: `The description is at most ${DESCRIPTION_MAX} characters.` };
    const maxPlayers = early ? Number(body.maxPlayers ?? stored?.maxPlayers ?? 16) : stored.maxPlayers;
    if (!MAX_PLAYERS_CHOICES.includes(maxPlayers)) return { error: 'Choose how many players can play at most.' };
    // the bracket has room for everyone who entered already
    const entered = early && stored ? entriesIn(stored).length : 0;
    if (maxPlayers < entered) return { error: `${entered} players have entered already: choose at least that many places.` };
    const closesAt = early && body.closesAt ? new Date(body.closesAt) : new Date(stored?.closesAt ?? body.closesAt);
    if (Number.isNaN(closesAt.getTime())) return { error: 'Choose until when the members can enter.' };
    const format = early ? body.format ?? stored?.format ?? 'knockout' : stored.format ?? 'knockout';
    if (!FORMATS.includes(format)) return { error: 'Choose knockout, or groups and then knockout.' };
    // the game of every match: chosen before the registration closes, then it stays
    const game = early ? body.game ?? stored?.game ?? 'x01' : gameOfEvent(stored);
    if (!EVENT_GAMES.includes(game)) return { error: 'Choose the game.' };

    // groups + knockout: the group stage first, a round of its own
    const sizes = format === 'groups' ? [GROUP_ROUND, ...roundSizes(maxPlayers)] : roundSizes(maxPlayers);
    const sent = Array.isArray(body.rounds) ? body.rounds : stored?.rounds ?? [];
    const rounds = [];
    for (const size of sizes) {
        const given = sent.find(round => Number(round?.size) === size);
        const before = stored?.rounds?.find(round => round.size === size);
        // a round with a match started or decided keeps its rules and day
        const played = stored?.matches?.some(match => match.size === size && (match.status === 'running' || (isDecided(match) && !match.bye)));
        if (played) {
            rounds.push({ size, date: before.date, rules: before.rules, skipped: before.skipped ?? false });
            continue;
        }
        if (!given) return { error: 'Every round needs its rules.' };
        const problem = rulesError(given.rules, game);
        if (problem) return { error: problem };
        const date = given.date ? new Date(given.date) : null;
        if (date && Number.isNaN(date.getTime())) return { error: 'A day of a round is not a date.' };
        rounds.push({ size, date, rules: cleanRules(given.rules, game), skipped: before?.skipped ?? false });
    }
    const preset = body.preset === undefined ? stored?.preset ?? null : presetById(body.preset)?.id ?? null;
    const invite = body.invite === undefined || !early ? stored?.invite ?? 'mail' : body.invite;
    if (!INVITE_CHANNELS.includes(invite)) return { error: 'Choose how the members are invited.' };
    return { setup: { name, description, format, game, maxPlayers, closesAt, rounds, preset, invite } };
};

/**
 * Why the registration cannot open (or the dates not stay as they are once
 * it is open), or null: every round after the registration, each starting
 * after the one before (on a later day, or later the same day: a tournament
 * of one evening); the registration still to end.
 */
export const scheduleError = ({ closesAt, rounds }, now = new Date()) => {
    if (new Date(closesAt) <= now) return 'The registration has to end in the future.';
    const playing = rounds.filter(round => !round.skipped);
    if (playing.some(round => !round.date)) return 'Choose the day of every round.';
    let previous = null;
    for (const round of playing) {
        const start = new Date(round.date).getTime();
        if (start < new Date(closesAt).getTime()) return 'Every round is played after the registration ends: move the rounds to later days, e.g. with One round a week.';
        if (previous !== null && start <= previous) return 'Every round starts after the one before: on a later day, or later on the same day.';
        previous = start;
    }
    return null;
};

// ---------------------------------------------------------------------------
// Telling people
// ---------------------------------------------------------------------------

const adminsOf = async (clubId) => (await db.club.findById(clubId, 'admins name').lean()) ?? { admins: [], name: '' };

// the accounts of players, by player id
const accountsOf = async (playerIds) => {
    const players = await db.player.find({ _id: { $in: playerIds.filter(Boolean) } }, 'user nickname').lean();
    return new Map(players.map(player => [String(player._id), player]));
};

// the club a player plays for in a tournament: the host, or their connected club in a shared one
const clubOfEntry = (tournament, playerId) => (tournament.entries ?? []).find(entry => String(entry.player) === String(playerId))?.club ?? tournament.club;

// notifications to the players (with a login) of a tournament, each in the club they play for
const tellPlayers = async (tournament, playerIds, notice) => {
    const players = await accountsOf(playerIds);
    await deliverQuietly([...players.values()].filter(player => player.user).map(player => ({
        user: player.user, club: clubOfEntry(tournament, player._id), link: `/tournaments/${tournament._id}`, ...(typeof notice === 'function' ? notice(player) : notice),
    })));
};

const tellAdmins = async (tournament, notice) => {
    const club = await adminsOf(tournament.club);
    await deliverQuietly((club.admins ?? []).map(admin => ({ user: admin, club: tournament.club, link: `/tournaments/${tournament._id}`, ...notice })));
};

/**
 * Invites (or reminds) entries, as the admins chose for the tournament:
 * 'mail' an account in the app and by the mail with the links to enter or
 * decline, as it chose, and a player without a login by that mail when their
 * club keeps an address for it with this topic; 'notification' only in the
 * app; 'banner' nobody (the dashboard shows it).
 * kind: 'invite' or 'reminder'. Resolves to how many were told.
 */
export const invite = async (tournament, entries, kind = 'invite') => {
    const channel = tournament.invite ?? 'mail';
    if (!entries.length || channel === 'banner') return 0;
    const mailing = channel === 'mail' && isMailConfigured();
    const club = await db.club.findById(tournament.club, 'name').lean();
    const players = await db.player.find({ _id: { $in: entries.map(entry => entry.player) } }, 'nickname firstname user').lean();
    const users = new Map((await db.user.find({ _id: { $in: players.map(player => player.user).filter(Boolean) }, blockedAt: null }, 'email firstname language notifications').lean())
        .map(user => [String(user._id), user]));
    const contacts = new Map((await db.playerContact.find({ player: { $in: players.filter(player => !player.user).map(player => player._id) }, unsubscribedAt: null, topics: 'tournamentInvites' }).lean())
        .map(contact => [String(contact.player), contact]));
    const template = kind === 'reminder' ? 'tournamentReminder' : 'tournamentInvite';
    const notice = kind === 'reminder'
        ? { kind: 'tournamentReminder', title: `Last day to enter ${tournament.name}`, body: 'The registration ends tomorrow. Enter or decline on the tournament page.' }
        : { kind: 'tournamentInvite', title: `You are invited to ${tournament.name}`, body: 'Enter or decline on the tournament page before the registration ends.' };
    let told = 0;
    for (const player of players) {
        const vars = (language) => ({
            club: club?.name ?? '', tournament: tournament.name, closes: dateIn(language, tournament.closesAt),
            schedule: scheduleOf(tournament, language), link: replyLink(tournament, player._id, 'in'), declineLink: replyLink(tournament, player._id, 'out'),
        });
        try {
            const user = player.user ? users.get(String(player.user)) : null;
            if (user) {
                const preference = preferenceOf(user.notifications, 'tournamentInvites');
                if (preference.inApp) await db.notification.create({ user: user._id, club: clubOfEntry(tournament, player._id), link: `/tournaments/${tournament._id}`, ...notice, inApp: true, mail: 'off' });
                if (preference.mail !== 'off' && mailing) {
                    const language = languageOf(user);
                    await sendTemplateMail(template, user.email, { firstname: user.firstname, ...vars(language), manageUrl: `${getAppUrl()}/profile#notifications` }, language);
                }
                if (preference.inApp || (preference.mail !== 'off' && mailing)) told += 1;
            } else if (contacts.has(String(player._id)) && mailing) {
                const contact = contacts.get(String(player._id));
                const language = contact.language ?? 'en';
                const token = unsubscribeToken('contact', contact._id, 'tournamentInvites');
                await sendTemplateMail(template, contact.email, { firstname: player.firstname, ...vars(language), unsubscribeUrl: `${getAppUrl()}/unsubscribe?token=${encodeURIComponent(token)}` }, language);
                told += 1;
            }
        } catch (err) {
            logger.warn(`Could not invite ${player.nickname} to the tournament ${tournament._id}: ${err.message}`);
        }
    }
    return told;
};

// ---------------------------------------------------------------------------
// The registration
// ---------------------------------------------------------------------------

/**
 * Opens the registration: every member who can play is invited. When it
 * ends within REMINDER_HOURS, the invitation is the reminder too.
 */
export const openRegistration = async (tournament, now = new Date()) => {
    const members = await eligibleMembers(tournament.club);
    const known = new Map((tournament.entries ?? []).map(entry => [String(entry.player), entry]));
    tournament.entries = members.map(member => known.get(String(member._id)) ?? { player: member._id, club: tournament.club, status: 'invited' });
    tournament.status = 'registration';
    const reminded = tournament.reminded ?? [];
    if (new Date(tournament.closesAt) - now <= REMINDER_HOURS * 60 * 60 * 1000 && !reminded.includes('registration')) tournament.reminded = [...reminded, 'registration'];
    await tournament.save();
    const told = await invite(tournament, tournament.entries.filter(entry => entry.status === 'invited'));
    logger.info(`Registration of the tournament ${tournament._id} opened, ${told} members invited`);
    return told;
};

/**
 * An answer to the invitation ('in' or 'out'), by the player or by an
 * admin for them (who may also add a member not asked yet). Throws an
 * Error with a status when it cannot be taken.
 */
export const answerEntry = async (tournament, playerId, status, { byAdmin = false, club = null } = {}) => {
    const open = tournament.status === 'registration' || (byAdmin && tournament.status === 'closed');
    if (!open) throw Object.assign(new Error('The registration is closed.'), { status: 409 });
    if (!['in', 'out'].includes(status)) throw Object.assign(new Error('Answer in or out.'), { status: 422 });
    const id = String(playerId);
    // the club the player plays for: the host, or a connected club in a shared tournament
    const entryClub = club ?? tournament.club;
    let entry = tournament.entries.find(item => String(item.player) === id);
    if (!entry) {
        // an admin adds a member of their own club who was not asked (joined later,
        // or a connected club's player in a shared tournament)
        const member = byAdmin && await db.player.exists({ _id: id, clubs: entryClub, guest: { $ne: true } });
        if (!member) throw Object.assign(new Error('This player is not a member of the club.'), { status: 404 });
        tournament.entries.push({ player: id, club: entryClub, status: 'invited' });
        entry = tournament.entries[tournament.entries.length - 1];
    } else if (club && String(entry.club ?? tournament.club) !== String(club)) {
        // in a shared tournament an admin only manages entries of their own club,
        // never another club's players (the entry already exists for them)
        throw Object.assign(new Error('This player is not a member of the club.'), { status: 404 });
    }
    if (status === 'in' && entry.status !== 'in' && entriesIn(tournament).length >= tournament.maxPlayers) {
        throw Object.assign(new Error(`The tournament is full: ${tournament.maxPlayers} players.`), { status: 409 });
    }
    entry.status = status;
    entry.answeredAt = new Date();
    entry.byAdmin = byAdmin;
    await tournament.save();
    return entry;
};

/**
 * Closes the registration (at its end, or earlier by an admin): the admins
 * hear how many entered, and to hold the draw or what to do with too few.
 */
export const closeRegistration = async (tournament) => {
    tournament.status = 'closed';
    await tournament.save();
    const count = entriesIn(tournament).length;
    await tellAdmins(tournament, count >= MIN_PLAYERS
        ? { kind: 'tournamentClosed', title: `Registration of ${tournament.name} closed: ${count} players`, body: 'Hold the draw on the tournament page.' }
        : { kind: 'tournamentClosed', title: `Too few players for ${tournament.name}: ${count} of ${MIN_PLAYERS}`, body: 'Extend the registration or cancel the tournament.' });
    return count;
};

// ---------------------------------------------------------------------------
// The draw
// ---------------------------------------------------------------------------

/**
 * Holds the draw: the bracket from the players who entered, seeded by the
 * club rating (the best quarter placed apart) or at random; byes to the
 * first seeds. Rounds the field is too small for are left out. The players
 * hear their first match.
 */
export const holdDraw = async (tournament, { seeding = 'seeded', by = null, random = Math.random, groupSize = null, advance: goOn = null } = {}) => {
    if (tournament.status !== 'closed') throw Object.assign(new Error('Close the registration first.'), { status: 409 });
    if (!SEEDINGS.includes(seeding)) throw Object.assign(new Error('Choose how the draw is held.'), { status: 422 });
    const players = entriesIn(tournament).map(entry => String(entry.player));
    if (players.length < MIN_PLAYERS) throw Object.assign(new Error(`A tournament needs at least ${MIN_PLAYERS} players.`), { status: 409 });
    // a bracket bigger than the rounds set up has rounds without rules
    if (players.length > tournament.maxPlayers) throw Object.assign(new Error(`The tournament has ${tournament.maxPlayers} places, more players have entered: take some out before the draw.`), { status: 409 });
    // the strongest first by the club rating (in a shared tournament, across every
    // club taking part); players without games in random order behind them
    const ratingClubs = [tournament.club, ...(tournament.invitedClubs ?? [])];
    const ratings = clubRatings(await ratingTallies(ratingClubs));
    const tiebreak = new Map(players.map(id => [id, random()]));
    const ranked = [...players].sort((a, b) => (ratings.get(b)?.rating ?? 0) - (ratings.get(a)?.rating ?? 0) || tiebreak.get(a) - tiebreak.get(b));
    if (tournament.format === 'groups') return drawWithGroups(tournament, ranked, { seeding, by, random, groupSize, advance: goOn });
    const draw = drawBracket(ranked, { seeding, random });
    const matches = bracketMatches(draw);
    const seeds = seeding === 'seeded' ? new Map(ranked.slice(0, Math.max(2, draw.size / 4)).map((id, index) => [id, index + 1])) : new Map();
    tournament.entries = tournament.entries.map(entry => ({ ...(entry.toObject?.() ?? entry), seed: seeds.get(String(entry.player)) ?? null }));
    tournament.matches = matches.map(match => ({ ...match, players: [...match.players] }));
    tournament.rounds = tournament.rounds.map(round => ({ ...(round.toObject?.() ?? round), skipped: round.size > draw.size }));
    tournament.draw = { at: new Date(), by, seeding, size: draw.size };
    tournament.status = 'drawn';
    const called = settleBoards(tournament);
    await tournament.save();
    logger.info(`Draw of the tournament ${tournament._id}: ${players.length} players, bracket of ${draw.size}, ${seeding}`);

    // each player hears their first match (or their bye)
    const names = await accountsOf(players);
    const firstOf = (playerId) => matches.find(match => match.players.includes(playerId) && match.size === draw.size);
    await tellPlayers(tournament, players, (player) => {
        const match = firstOf(String(player._id));
        const other = match?.players.find(id => id && id !== String(player._id));
        return {
            kind: 'tournamentDrawn',
            title: `The draw of ${tournament.name} is done`,
            body: match?.bye ? 'You have a bye into the next round.' : `Your first match: against ${names.get(other)?.nickname ?? '?'}`,
        };
    });
    await tellCalled(tournament, called);
    return tournament;
};

/**
 * The draw of groups + knockout: the groups (the strongest spread over them,
 * or at random), each played round robin, and the bracket of the best of
 * each group set up empty; it is filled when the last group match is
 * decided. groupSize and advance as the admin chose them at the draw (the
 * app suggests groups of 4, the top 2 going on). The players hear their group.
 */
const drawWithGroups = async (tournament, ranked, { seeding, by, random, groupSize, advance: goOn }) => {
    const suggestion = suggestGroups(ranked.length);
    const size = Number(groupSize ?? suggestion.size);
    const advanceCount = Number(goOn ?? suggestion.advance);
    const problem = groupSetupError(ranked.length, size, advanceCount);
    if (problem) throw Object.assign(new Error(problem), { status: 422 });
    const knockout = knockoutOfGroups(ranked.length, size, advanceCount);
    if (knockout.size > tournament.maxPlayers) throw Object.assign(new Error('More players go on than the bracket has places.'), { status: 422 });
    const groups = drawGroups(ranked, { size, seeding, random });
    // the bracket waits for the groups: every match of it still without players
    const bracket = bracketMatches({ size: knockout.size, slots: Array(knockout.size).fill(null) });
    const matches = [...groupMatches(groups), ...bracket];
    tournament.entries = tournament.entries.map(entry => ({ ...(entry.toObject?.() ?? entry), seed: null }));
    tournament.matches = matches.map(match => ({ ...match, players: [...match.players] }));
    tournament.rounds = tournament.rounds.map(round => ({ ...(round.toObject?.() ?? round), skipped: round.size !== GROUP_ROUND && round.size > knockout.size }));
    tournament.draw = { at: new Date(), by, seeding, size: knockout.size, groups, groupSize: size, advance: advanceCount, knockoutAt: null };
    tournament.status = 'drawn';
    const called = settleBoards(tournament);
    await tournament.save();
    logger.info(`Draw of the tournament ${tournament._id}: ${ranked.length} players in ${groups.length} groups, ${advanceCount} of each go on to a bracket of ${knockout.size}`);

    // each player hears their group and who is in it
    const names = await accountsOf(ranked);
    await tellPlayers(tournament, ranked, (player) => {
        const group = groups.findIndex(members => members.includes(String(player._id)));
        const others = (groups[group] ?? []).filter(id => id !== String(player._id)).map(id => names.get(id)?.nickname ?? '?');
        return {
            kind: 'tournamentDrawn',
            title: `The draw of ${tournament.name} is done`,
            body: `Group ${String.fromCharCode(65 + group)}: against ${others.join(', ')}. The best ${advanceCount} of each group go on.`,
        };
    });
    await tellCalled(tournament, called);
    return tournament;
};

/**
 * The group stage is over: the best of each group go into the bracket
 * (winners against runners-up of another group, byes to the best winners),
 * and every player of the first round hears their match.
 */
const fillKnockout = async (tournament, matches) => {
    const groups = (tournament.draw.groups ?? []).map(members => [...members].map(String));
    const draw = knockoutDraw(groups, matches, tournament.draw.advance);
    const bracket = bracketMatches(draw);
    const next = [...matches.filter(match => match.group != null), ...bracket.map(match => ({ ...match, players: [...match.players] }))];
    tournament.draw.knockoutAt = new Date();
    const called = settleBoards(tournament, next);
    await tournament.save();
    logger.info(`The groups of the tournament ${tournament._id} are over: ${draw.slots.filter(Boolean).length} players in a bracket of ${draw.size}`);
    const players = draw.slots.filter(Boolean);
    const names = await accountsOf(players);
    const firstOf = (playerId) => bracket.find(match => match.size === draw.size && match.players.includes(playerId));
    // on boards the players hear their match when it is called to a board
    if (boardsOn(tournament)) return tellCalled(tournament, called);
    await tellPlayers(tournament, players, (player) => {
        const match = firstOf(String(player._id));
        const other = match?.players.find(id => id && id !== String(player._id));
        return {
            kind: 'tournamentMatch',
            title: `${tournament.name}: you are through to the ${roundName(draw.size)}`,
            body: match?.bye ? 'You have a bye into the next round.' : `Your match: against ${names.get(other)?.nickname ?? '?'}`,
        };
    });
};

// every group match is decided and the bracket is not filled yet
const knockoutDue = (tournament) => tournament.format === 'groups' && ['drawn', 'running'].includes(tournament.status)
    && (tournament.draw?.groups ?? []).length > 0 && !tournament.draw?.knockoutAt && groupsDone(tournament.matches ?? []);

/**
 * Fills the bracket once the group stage is over, and only once: a save
 * that lost a race reads the tournament again and finds it filled, or fills
 * it then. Whatever fails is logged (the hourly job tries again).
 */
const fillKnockoutWhenDue = async (tournament) => {
    try {
        await untilSaved(async (attempt) => {
            const current = attempt ? await db.tournament.findById(tournament._id) : tournament;
            if (!current || !knockoutDue(current)) return;
            await fillKnockout(current, plainMatches(current));
        });
    } catch (err) {
        logger.error(err, `Failed to fill the bracket of the tournament ${tournament._id} from its groups`);
    }
};

// ---------------------------------------------------------------------------
// The matches
// ---------------------------------------------------------------------------

const roundOf = (tournament, size) => tournament.rounds.find(round => round.size === size);
const plainMatches = (tournament) => tournament.matches.map(match => (typeof match.toObject === 'function' ? match.toObject() : { ...match })).map(match => ({ ...match, players: [...match.players] }));

// the games a match can be played in, by the game of the tournament or league
export const MATCH_MODELS = { x01: () => db.x01, cricket: () => db.cricket, elimination: () => db.elimination, clock: () => db.clock };
export const matchModelOf = (event) => MATCH_MODELS[gameOfEvent(event)]();

/**
 * A new game of a match with the rules of the tournament or league, the
 * players in the order they throw: an X01 game with its legs and sets, or one
 * game of Cricket, Elimination or Around the Clock. → what to store
 */
export const matchGameOf = (event, rules, players) => {
    const game = gameOfEvent(event);
    return storedOf(game, {
        ...cleanRules(rules, game),
        isSoloGame: false,
        numberOfPlayers: players.length,
        players,
        currentPlayerTurn: players[0],
        ...(game === 'x01' ? { startingPlayerSet: players[0], startingPlayerLeg: players[0] } : {}),
        visits: [],
    });
};

/**
 * Starts a match as a game of the tournament (X01 by default) with the rules
 * of its round, the given player throwing first. A match already running
 * answers with its game. → the game
 */
export const startMatch = async (tournament, matchKey, { first = null } = {}) => {
    if (!['drawn', 'running'].includes(tournament.status)) throw Object.assign(new Error('The tournament is not running.'), { status: 409 });
    const matches = plainMatches(tournament);
    const match = matches.find(entry => entry.id === matchKey);
    if (!match) throw Object.assign(new Error('There is no such match.'), { status: 404 });
    if (match.status === 'running' && match.game) {
        const running = await matchModelOf(tournament).findById(match.game);
        if (running) return running;
    }
    if (match.status !== 'ready') throw Object.assign(new Error(isDecided(match) ? 'This match is decided.' : 'The players of this match are not known yet.'), { status: 409 });
    const [a, b] = match.players;
    const players = first === b ? [b, a] : [a, b];
    const { rules } = roundOf(tournament, match.size);
    const stored = matchGameOf(tournament, rules, players);
    const guestClubs = guestClubsOf(tournament, players);
    const game = await matchModelOf(tournament).create({ ...stored, club: tournament.club, ...(guestClubs.length && { guestClubs }), friendly: false, tournament: { id: tournament._id, match: match.id } });
    match.status = 'running';
    match.game = game._id;
    tournament.matches = matches;
    tournament.status = 'running';
    await tournament.save();
    return game;
};

// what a decided game shows in the bracket: sets (when played in sets) and legs, in the order of the
// match's players; a game of Cricket, Elimination or Around the Clock only its winner (no score)
export const scoreOf = (view, match, rules, game = 'x01') => {
    const models = view?.playerModels ?? {};
    // Cricket, Elimination and Around the Clock: the legs when played over legs, else only the winner
    if (game !== 'x01') return Number(rules.numberOfLegs) > 1 ? { legs: match.players.map(id => models[id]?.legsWon ?? 0) } : null;
    const score = { legs: match.players.map(id => models[id]?.legsWon?.game ?? 0) };
    if (rules.numberOfSets > 1) score.sets = match.players.map(id => models[id]?.setsWon ?? 0);
    return score;
};

/**
 * Decides a match and moves its winner on: the next match is ready once both
 * players are known (they hear it), and the final decides the tournament.
 */
const decide = async (tournament, matches, match, winner, extra = {}) => {
    const byId = new Map(matches.map(entry => [entry.id, entry]));
    Object.assign(match, { winner, decidedAt: new Date(), ...extra });
    // a match of a group: the table counts it; the last one fills the bracket
    if (match.group != null) {
        if (tournament.status === 'drawn') tournament.status = 'running';
        const called = settleBoards(tournament, matches);
        await tournament.save();
        await tellCalled(tournament, called);
        await fillKnockoutWhenDue(tournament);
        return;
    }
    const next = advance(byId, match);
    if (!next) {
        tournament.status = 'finished';
        tournament.winner = winner;
        tournament.finishedAt = new Date();
    }
    // its board is free at once: the next match in the queue is called to it
    const called = settleBoards(tournament, matches);
    await tournament.save();
    await tellCalled(tournament, called);
    // on boards the players hear their next match when it is called to a board
    if (next?.status === 'ready' && !boardsOn(tournament)) {
        const names = await accountsOf(next.players);
        await tellPlayers(tournament, next.players, (player) => ({
            kind: 'tournamentMatch',
            title: `Your next match in ${tournament.name}: against ${names.get(next.players.find(id => id !== String(player._id)))?.nickname ?? '?'}`,
            body: roundName(next.size),
        }));
    }
    if (!next) await finished(tournament);
};

// the end of a tournament: everyone who played hears who won, the winner and the runner-up get their badges
const finished = async (tournament) => {
    const players = entriesIn(tournament).map(entry => String(entry.player));
    const names = await accountsOf([tournament.winner]);
    await tellPlayers(tournament, players, { kind: 'tournamentWon', title: `${names.get(tournament.winner)?.nickname ?? '?'} wins ${tournament.name}` });
    logger.info(`Tournament ${tournament._id} won by ${tournament.winner}`);
    const final = tournament.matches.find(match => match.size === 2);
    const { syncPlayerBadges } = await import('./badge.service.js');
    for (const id of final?.players ?? []) {
        const player = id && await db.player.findById(id);
        if (player) await syncPlayerBadges(player, { notify: true }).catch(err => logger.warn(`Could not update the badges of ${id}: ${err.message}`));
    }
    // the clubs' badges for tournaments played to the final: the host and the clubs it invited
    const { syncClubsAfterEnd } = await import('./club.badge.service.js');
    await syncClubsAfterEnd([tournament.club, ...(tournament.invitedClubs ?? [])]);
};

/**
 * A tournament game is over: its match is decided by it.
 * view: the game with its results worked out (answerOf).
 */
export const tournamentGameFinished = async (game, view) => {
    try {
        // games finishing at once all save the matches: those that lost the race read them again
        await untilSaved(async () => {
            const tournament = await db.tournament.findById(game.tournament.id);
            if (!tournament || !['drawn', 'running'].includes(tournament.status)) return;
            const matches = plainMatches(tournament);
            const match = matches.find(entry => entry.id === game.tournament.match);
            if (!match || String(match.game) !== String(game._id)) return;
            // decided already: the bracket after the groups may still have to be filled
            if (isDecided(match)) return fillKnockoutWhenDue(tournament);
            const winner = match.players.find(id => view?.playerModels?.[id]?.hasWonGame);
            if (!winner) return;
            await decide(tournament, matches, match, winner, { status: 'done', score: scoreOf(view, match, roundOf(tournament, match.size).rules, gameOfEvent(tournament)) });
        });
    } catch (err) {
        logger.error(err, `Failed to move on the winner of the tournament game ${game._id}`);
    }
};

/**
 * A tournament game was deleted: a running match can be started again; a
 * decided one keeps its result (the bracket has moved on), without the game.
 */
export const tournamentGameDeleted = async (game) => {
    try {
        await untilSaved(async () => {
            const tournament = await db.tournament.findById(game.tournament.id);
            if (!tournament) return;
            const matches = plainMatches(tournament);
            const match = matches.find(entry => entry.id === game.tournament.match && String(entry.game) === String(game._id));
            if (!match) return;
            // on boards it stays on its board, called again
            if (match.status === 'running') match.status = 'ready';
            match.game = null;
            settleBoards(tournament, matches);
            await tournament.save();
        });
    } catch (err) {
        logger.error(err, `Failed to take the deleted game ${game._id} out of its tournament`);
    }
};

/**
 * An admin decides a match without (or instead of) a game: a walkover, or a
 * result agreed elsewhere. A match already decided can be changed as long as
 * the next one has not started.
 */
export const setResult = async (tournament, matchKey, winner, { by = null } = {}) => {
    if (!['drawn', 'running'].includes(tournament.status)) throw Object.assign(new Error('The tournament is not running.'), { status: 409 });
    const matches = plainMatches(tournament);
    const byId = new Map(matches.map(entry => [entry.id, entry]));
    const match = byId.get(matchKey);
    if (!match || match.bye) throw Object.assign(new Error('There is no such match.'), { status: 404 });
    if (!match.players.includes(String(winner))) throw Object.assign(new Error('The winner has to be a player of the match.'), { status: 422 });
    if (!match.players[0] || !match.players[1]) throw Object.assign(new Error('The players of this match are not known yet.'), { status: 409 });
    if (match.group != null && tournament.draw?.knockoutAt) throw Object.assign(new Error('The knockout stage is drawn from the groups: this result stays.'), { status: 409 });
    if (match.group == null && isDecided(match) && !retract(byId, match)) throw Object.assign(new Error('The next match has started: this result stays.'), { status: 409 });
    if (match.status === 'running' && match.game) {
        // the game that was started is no longer the one that decides it
        await matchModelOf(tournament).updateOne({ _id: match.game }, { $unset: { tournament: '' } });
        match.game = null;
    }
    if (tournament.status === 'drawn') tournament.status = 'running';
    await decide(tournament, matches, match, String(winner), { status: 'walkover', score: null, decidedBy: by });
    return tournament;
};

/**
 * Cancels a tournament: whoever was invited or entered hears it.
 */
export const cancelTournament = async (tournament) => {
    const told = tournament.status !== 'draft';
    tournament.status = 'cancelled';
    await tournament.save();
    if (told) {
        await tellPlayers(tournament, tournament.entries.filter(entry => entry.status !== 'out').map(entry => String(entry.player)), {
            kind: 'tournamentCancelled', title: `${tournament.name} is cancelled`,
        });
    }
};

// ---------------------------------------------------------------------------
// Boards: the matches called to free boards and played side by side
// ---------------------------------------------------------------------------

const boardsOn = (tournament) => (tournament.boards?.count ?? 0) > 0;

// the notice of a match called to a board (also for club nights, see utils/boards.js)
export const boardCalledTitle = (board, name) => `Your match: board ${board}, against ${name}`;

/**
 * Changes of boards (from rules/boards.js) on the matches: a match not
 * started that leaves its board is no longer called (it hears its next
 * board); one getting a board for the first time is called.
 * → the matches called now
 */
const applyBoardChanges = (matches, changes, now = new Date()) => {
    const called = new Set();
    for (const { key, ...fields } of changes) {
        const match = matches.find(entry => entry.id === key);
        if (!match) continue;
        if ('held' in fields) match.held = fields.held;
        if (!('board' in fields)) continue;
        match.board = fields.board;
        if (!fields.board && match.status === 'ready') {
            match.calledAt = null;
            called.delete(match);
        } else if (fields.board && !match.calledAt) {
            match.calledAt = now;
            called.add(match);
        }
    }
    return [...called];
};

/**
 * Before the matches are saved: since when each match is ready, a match
 * whose players are no longer known leaves its board, and the free boards
 * are filled from the queue. Puts the matches on the tournament.
 * → the matches called now (their players hear it after the save)
 */
const settleBoards = (tournament, matches = plainMatches(tournament), now = new Date()) => {
    for (const match of matches) {
        if (['ready', 'running'].includes(match.status) && !match.readyAt) match.readyAt = now;
        if (match.status === 'waiting') Object.assign(match, { readyAt: null, board: null, calledAt: null, held: false });
    }
    tournament.matches = matches;
    if (!boardsOn(tournament) || !['drawn', 'running'].includes(tournament.status)) return [];
    const called = applyBoardChanges(matches, fill(tournament.boards, tournamentItems({ matches })), now);
    tournament.matches = matches;
    return called;
};

// the players of matches called to a board hear which board, and against whom
const tellCalled = async (tournament, called) => {
    if (!called.length) return;
    const names = await accountsOf(called.flatMap(match => match.players));
    for (const match of called) {
        await tellPlayers(tournament, match.players, (player) => ({
            kind: 'boardCalled',
            title: boardCalledTitle(match.board, names.get(match.players.find(id => id !== String(player._id)))?.nickname ?? '?'),
            body: tournament.name,
        }));
    }
};

const notOver = (tournament) => {
    if (['finished', 'cancelled'].includes(tournament.status)) throw Object.assign(new Error('This tournament is over.'), { status: 409 });
};

/**
 * An admin sets the boards: how many, and those taken out. A match called
 * to a board that goes is queued again (first); a game going on finishes.
 */
export const changeBoards = async (tournament, { count, out = tournament.boards?.out ?? [] }) => {
    notOver(tournament);
    const matches = plainMatches(tournament);
    const { boards, changes } = setBoards(tournamentItems({ matches }), { count, out });
    tournament.boards = boards;
    const live = ['drawn', 'running'].includes(tournament.status);
    const called = live ? applyBoardChanges(matches, changes) : [];
    called.push(...settleBoards(tournament, matches).filter(match => !called.includes(match)));
    await tournament.save();
    await tellCalled(tournament, called.filter(match => match.board));
    return tournament;
};

const boardAction = async (tournament, matchKey, decide) => {
    if (!['drawn', 'running'].includes(tournament.status)) throw Object.assign(new Error('The tournament is not running.'), { status: 409 });
    const matches = plainMatches(tournament);
    if (!matches.some(match => match.id === matchKey)) throw Object.assign(new Error('There is no such match.'), { status: 404 });
    const { changes, error } = decide(tournament.boards ?? { count: 0, out: [] }, tournamentItems({ matches }));
    if (error) throw Object.assign(new Error(error), { status: 409 });
    const called = applyBoardChanges(matches, changes);
    called.push(...settleBoards(tournament, matches).filter(match => !called.includes(match)));
    await tournament.save();
    await tellCalled(tournament, called.filter(match => match.board));
    return tournament;
};

// an admin moves a match to a board (or swaps it with the match there); only a match new on a board hears it
export const moveMatch = (tournament, matchKey, board) => boardAction(tournament, matchKey, (boards, items) => moveTo(boards, items, matchKey, board));

// an admin holds a match back (a player is not there) or lets it into the queue again
export const holdMatch = (tournament, matchKey, held) => boardAction(tournament, matchKey, (boards, items) => hold(boards, items, matchKey, Boolean(held)));

// ---------------------------------------------------------------------------
// For the app
// ---------------------------------------------------------------------------

/**
 * A tournament as the app shows it: with the names of its players, the
 * entry of the player asking, and the counts of the registration. games:
 * each match with what its game says (the levels played at, the score of
 * one going on; see match.games.js), for the page of one tournament.
 */
export const tournamentView = async (tournament, { playerId = null, games = false } = {}) => {
    const plainJson = typeof tournament.toJSON === 'function' ? tournament.toJSON() : tournament;
    const json = games ? { ...plainJson, matches: await withMatchGames(plainJson.matches ?? [], gameOfEvent(plainJson)) } : plainJson;
    const ids = [...new Set([
        ...(json.entries ?? []).map(entry => String(entry.player)),
        ...(json.matches ?? []).flatMap(match => match.players).filter(Boolean),
    ])];
    const players = await db.player.find({ _id: { $in: ids } }, 'nickname firstname lastname profileImg country shirt bestLevel notifiedLevel').lean();
    const entries = json.entries ?? [];
    // which club each player plays for in this tournament (from their entry)
    const clubOfPlayer = new Map(entries.map(entry => [String(entry.player), entry.club ? String(entry.club) : String(json.club)]));
    // the clubs taking part: the host and any invited (shared) clubs, with their names
    const invitedIds = (json.invitedClubs ?? []).map(String);
    const shared = invitedIds.length > 0;
    const clubIds = [...new Set([String(json.club), ...invitedIds])];
    const clubDocs = shared ? await db.club.find({ _id: { $in: clubIds } }, 'name logo country').lean() : [];
    const clubs = Object.fromEntries(clubDocs.map(club => [String(club._id), {
        id: String(club._id), name: club.name, logo: club.logo ?? '', country: club.country ?? '', host: String(club._id) === String(json.club),
    }]));
    const boards = { count: json.boards?.count ?? 0, out: json.boards?.out ?? [] };
    return {
        ...json,
        boards,
        // the boards with the match on each, the queue and the matches held back (see rules/boards.js)
        boardView: boardsView(boards, tournamentItems(json)),
        shared,
        clubs,
        players: Object.fromEntries(players.map(player => [String(player._id), {
            id: String(player._id), nickname: player.nickname, firstname: player.firstname, lastname: player.lastname, profileImg: player.profileImg, country: player.country,
            club: clubOfPlayer.get(String(player._id)) ?? String(json.club),
            // for the walk-on before a match
            shirt: shirtOf(player),
        }])),
        counts: {
            in: entries.filter(entry => entry.status === 'in').length,
            out: entries.filter(entry => entry.status === 'out').length,
            invited: entries.filter(entry => entry.status === 'invited').length,
        },
        me: playerId ? entries.find(entry => String(entry.player) === String(playerId)) ?? null : null,
        myPlayer: playerId ? String(playerId) : null,
    };
};

// ---------------------------------------------------------------------------
// Once an hour
// ---------------------------------------------------------------------------

/**
 * The registrations that end, the reminders a day before, and the admins
 * told when a round starts with matches of the round before not played.
 */
export const runTournamentJobs = async (now = new Date()) => {
    const open = await db.tournament.find({ status: 'registration' });
    for (const tournament of open) {
        try {
            if (new Date(tournament.closesAt) <= now) {
                await closeRegistration(tournament);
            } else if (new Date(tournament.closesAt) - now <= REMINDER_HOURS * 60 * 60 * 1000 && !tournament.reminded.includes('registration')) {
                tournament.reminded.push('registration');
                await tournament.save();
                await invite(tournament, tournament.entries.filter(entry => entry.status === 'invited'), 'reminder');
            }
        } catch (err) {
            logger.error(err, `The registration job of the tournament ${tournament._id} failed`);
        }
    }

    const running = await db.tournament.find({ status: { $in: ['drawn', 'running'] } });
    for (const tournament of running) {
        try {
            // a bracket after the groups that was not filled (its save failed)
            if (knockoutDue(tournament)) await fillKnockoutWhenDue(tournament);
            const playing = tournament.rounds.filter(round => !round.skipped && round.date);
            // the days on the host club's clock
            const zone = zoneOf(await db.club.findById(tournament.club, 'timeZone').lean());
            const today = dayKeyIn(now, zone);
            for (let index = 1; index < playing.length; index += 1) {
                const round = playing[index];
                const key = `overdue:${round.size}`;
                if (dayKeyIn(round.date, zone) > today || tournament.reminded.includes(key)) continue;
                const before = playing[index - 1].size;
                const open = tournament.matches.filter(match => match.size === before && !isDecided(match)).length;
                if (!open) continue;
                tournament.reminded.push(key);
                await tournament.save();
                await tellAdmins(tournament, {
                    kind: 'tournamentOverdue',
                    title: `${tournament.name}: ${open} matches of the ${roundName(before)} not played yet`,
                    body: 'The next round starts today. Start them, or decide them on the tournament page.',
                });
            }
        } catch (err) {
            logger.error(err, `The round job of the tournament ${tournament._id} failed`);
        }
    }
};

