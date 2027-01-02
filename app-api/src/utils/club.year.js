import db from '../models/db.model.js';
import { knownInClub } from '../models/player.model.js';
import { viewOf } from './game.view.js';
import { daysInARow, reviewYears, weeksInARow, yearSpan } from './year.review.js';
import { dayKeyIn, zoneOf } from '../rules/zones.js';
import { countedPlayers, inClubGames } from './club.games.js';
import { x01Kpis } from './kpi.data.js';
import { boardKeyOf, trainingOf } from '../rules/trainings.js';

/**
 * "The club's year": what a club played in one calendar year, and its
 * awards, as a darts evening has them but over the whole year: whoever won
 * most, played most, threw the best average, the most 180s, the highest
 * checkout, came to the most club nights, and the wooden spoon in good
 * humour. The figures count every finished game; the awards leave friendly
 * games out (as the club's leaderboards) and go to members only.
 */

const GAME_TYPES = [
    { kind: 'x01', model: () => db.x01 },
    { kind: 'cricket', model: () => db.cricket },
    { kind: 'elimination', model: () => db.elimination },
    { kind: 'clock', model: () => db.clock },
    { kind: 'rules', model: () => db.rulesGame },
];
const round = (value, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;

// the best average only among those with some X01 games: at least this many, or a fifth of the busiest
export const AVERAGE_MIN_GAMES = 5;

/**
 * The awards from the rows of the members: [{ id, player, value }], each only
 * once someone has something to show.
 */
export const yearAwards = (rows) => {
    const played = rows.filter(row => row.games > 0);
    const best = (value, among = played) => [...among].filter(row => value(row) > 0).sort((a, b) => value(b) - value(a) || b.games - a.games)[0] ?? null;
    const awards = [];
    const add = (id, row, value) => { if (row) awards.push({ id, player: row.id, value: value(row) }); };
    const champion = best(row => row.wins);
    add('champion', champion, row => row.wins);
    add('mostGames', best(row => row.games), row => row.games);
    const enoughX01 = Math.max(AVERAGE_MIN_GAMES, Math.ceil(Math.max(0, ...played.map(row => row.x01Games)) / 5));
    add('average', best(row => (row.darts ? row.points / row.darts * 3 : 0), played.filter(row => row.x01Games >= enoughX01)), row => round(row.points / row.darts * 3, 2));
    add('oneEighties', best(row => row.oneEighties), row => row.oneEighties);
    add('checkout', best(row => row.highestCheckout), row => row.highestCheckout);
    add('clubNights', best(row => row.clubNights, rows), row => row.clubNights);
    // the best gain in average on the year before, with enough X01 games in both years
    add('improved', best(row => (row.improvement > 0 ? row.improvement : 0), played.filter(row => row.improvement != null)), row => round(row.improvement, 1));
    // the lowest win rate of those who played at least half as many games as the busiest
    const enough = Math.max(1, Math.ceil(Math.max(0, ...played.map(row => row.games)) / 2));
    const spoon = played.filter(row => row.games >= enough).sort((a, b) => a.wins / a.games - b.wins / b.games || a.wins - b.wins || b.games - a.games)[0];
    if (spoon && played.length > 2 && spoon.id !== champion?.id) awards.push({ id: 'woodenSpoon', player: spoon.id, value: spoon.wins });
    return awards;
};

// the finished games of the club in a span, as the figures need them
const gamesIn = (club, from, to) => Promise.all(GAME_TYPES.map(type => type.model().find(inClubGames({ gameIsRunning: false, hasWinner: true, createdAt: { $gte: from, $lt: to } }, club._id)).lean()
    .then(list => list.map(game => ({ kind: type.kind === 'rules' ? game.kind : type.kind, x01: type.kind === 'x01', friendly: Boolean(game.friendly), createdAt: game.createdAt, guestClubs: game.guestClubs, view: viewOf(type.kind === 'rules' ? game.kind : type.kind, game) })))))
    .then(found => found.flat());

// the X01 average of each member over a year's games (their own club's, not friendly): Map(id → { games, average })
const averagesOf = (games, known, members) => {
    const totals = new Map();
    for (const game of games) {
        if (!game.x01 || game.friendly) continue;
        for (const id of countedPlayers({ players: game.view.players, guestClubs: game.guestClubs }, known)) {
            if (!members.has(id)) continue;
            const model = game.view.playerModels?.[id] ?? {};
            const thrown = model.totalThrow?.game?.darts ?? 0;
            const entry = totals.get(id) ?? { games: 0, darts: 0, points: 0 };
            entry.games += 1;
            entry.darts += thrown;
            entry.points += (model.averages?.game?.overall ?? 0) * thrown / 3;
            totals.set(id, entry);
        }
    }
    return new Map([...totals].map(([id, entry]) => [id, { games: entry.games, average: entry.darts ? entry.points / entry.darts * 3 : null }]));
};

/**
 * The trainings of the club in a year: { total, players, mostTrained: { kind,
 * count }, records } — records: how often a club record of a rules training
 * was broken in the year (on the same board).
 */
const clubTrainings = async (club, from, to) => {
    const inYear = { club: club._id, createdAt: { $gte: from, $lt: to } };
    const [atc, bot, rules] = await Promise.all([
        db.atc.find(inYear, 'player.id createdAt').lean(),
        db.x01Training.find({ ...inYear, hasWinner: true }, 'players createdAt').lean(),
        db.rulesTraining.find(inYear, 'kind player.id createdAt').lean(),
    ]);
    const counts = new Map([['atc', atc.length], ['x01', bot.length]]);
    for (const entry of rules) counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1);
    const [kind, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
    const players = new Set([...atc.map(entry => String(entry.player?.id)), ...bot.flatMap(entry => (entry.players ?? []).filter(id => id !== 'bot').map(String)), ...rules.map(entry => String(entry.player?.id))]);

    let records = 0;
    await Promise.all([...new Set(rules.map(entry => entry.kind))].map(async (trained) => {
        const definition = trainingOf(trained);
        if (!definition) return;
        const better = (a, b) => (definition.higherIsBetter !== false ? a > b : a < b);
        const all = await db.rulesTraining.find({ club: club._id, kind: trained, createdAt: { $lt: to } }, 'score settings createdAt').sort({ createdAt: 1 }).lean();
        const bests = new Map();
        for (const entry of all) {
            if (!Number.isFinite(entry.score)) continue;
            const key = boardKeyOf(definition, entry.settings);
            const best = bests.get(key);
            if (best != null && better(entry.score, best) && entry.createdAt >= from) records += 1;
            if (best == null || better(entry.score, best)) bests.set(key, entry.score);
        }
    }));
    const dates = [...atc, ...bot, ...rules].map(entry => entry.createdAt).filter(Boolean);
    return { total: atc.length + bot.length + rules.length, players: players.size, mostTrained: count ? { kind, count } : null, records, dates };
};

/**
 * The year of a club: { year, years, games: { total, byType }, players, days,
 * darts, oneEighties, clubNights, awards: [{ id, player: { id, nickname }, value }],
 * moments: { nineDarters, bigFish, tonPlusFinishes, bullFinishes, highestCheckout },
 * streaks: { wins: { id, nickname, …, wins } | null, daysInARow, weeksInARow },
 * busiestMonth, busiestDay, rivalry: { players: [{ id, nickname, wins }], games },
 * trainings, previous: { year, games, players, days, oneEighties, trainings } | null }.
 */
export const clubYear = async (club, year, now = new Date()) => {
    const zone = zoneOf(club);
    const { from, to } = yearSpan(year, zone);
    const before = yearSpan(year - 1, zone);
    const [players, games, previousGames, firsts, trainings, previousTrainings] = await Promise.all([
        db.player.find(knownInClub(club._id), 'nickname firstname lastname profileImg guest').lean(),
        gamesIn(club, from, to),
        gamesIn(club, before.from, before.to),
        Promise.all(GAME_TYPES.map(type => type.model().findOne({ club: club._id, hasWinner: true }, 'createdAt').sort({ createdAt: 1 }).lean())),
        clubTrainings(club, from, to),
        clubTrainings(club, before.from, before.to),
    ]);
    const known = new Set(players.map(player => String(player._id)));
    const members = new Map(players.filter(player => !player.guest).map(player => [String(player._id), player]));
    const rows = new Map([...members.keys()].map(id => [id, { id, games: 0, wins: 0, x01Games: 0, points: 0, darts: 0, oneEighties: 0, highestCheckout: 0, clubNights: 0, improvement: null }]));

    // the figures of the club: every finished game
    const byType = {};
    const active = new Set();
    const days = new Set();
    const months = Array(12).fill(0);
    const perDay = new Map();
    const pairs = new Map();
    const moments = { nineDarters: 0, bigFish: 0, tonPlusFinishes: 0, bullFinishes: 0, highestCheckout: 0 };
    let darts = 0;
    let oneEighties = 0;
    // the longest run of wins of a member, in the order the games were played (games against someone)
    const runs = new Map();
    for (const game of [...games].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))) {
        const ids = countedPlayers({ players: game.view.players, guestClubs: game.guestClubs }, known);
        if (ids.length < 2) continue;
        for (const id of ids.filter(entry => members.has(entry))) {
            const run = runs.get(id) ?? { now: 0, best: 0 };
            run.now = game.view.playerModels?.[id]?.hasWonGame ? run.now + 1 : 0;
            run.best = Math.max(run.best, run.now);
            runs.set(id, run);
        }
    }
    for (const game of games) {
        byType[game.kind] = (byType[game.kind] ?? 0) + 1;
        const day = dayKeyIn(game.createdAt, zone);
        days.add(day);
        perDay.set(day, (perDay.get(day) ?? 0) + 1);
        months[Number(day.slice(5, 7)) - 1] += 1;
        // a match of a shared tournament: only the club's own players count
        const ids = countedPlayers({ players: game.view.players, guestClubs: game.guestClubs }, known);
        ids.forEach(id => active.add(id));
        // the rivalry: two members against each other (not partners in doubles)
        const sides = ids.filter(id => members.has(id));
        if (sides.length === 2 && !game.view.doubles) {
            const key = [...sides].sort().join('|');
            const pair = pairs.get(key) ?? { ids: [...sides].sort(), games: 0, wins: {} };
            pair.games += 1;
            for (const id of sides) if (game.view.playerModels?.[id]?.hasWonGame) pair.wins[id] = (pair.wins[id] ?? 0) + 1;
            pairs.set(key, pair);
        }
        for (const id of ids) {
            const model = game.view.playerModels?.[id] ?? {};
            const thrown = game.x01 ? model.totalThrow?.game?.darts ?? 0 : 0;
            const max = game.x01 ? model.scoreRanges?.game?.['180'] ?? 0 : 0;
            darts += thrown;
            oneEighties += max;
            if (game.x01) {
                for (const [score, times] of Object.entries(model.checkoutScores?.game ?? {})) {
                    const value = Number(score);
                    if (!Number.isFinite(value)) continue;
                    moments.highestCheckout = Math.max(moments.highestCheckout, value);
                    if (value === 170) moments.bigFish += Number(times) || 0;
                    if (value >= 100) moments.tonPlusFinishes += Number(times) || 0;
                }
                moments.bullFinishes += Number(model.checkout?.sections?.['25']?.hit) || 0;
                moments.nineDarters += x01Kpis([game.view], id).nineDarters;
            }
            // the awards: the club's own games among its members
            const row = rows.get(id);
            if (!row || game.friendly) continue;
            row.games += 1;
            // a win against someone (in doubles both partners won)
            if (model.hasWonGame && ids.length > 1) row.wins += 1;
            if (game.x01) {
                row.x01Games += 1;
                row.darts += thrown;
                row.points += (model.averages?.game?.overall ?? 0) * thrown / 3;
                row.oneEighties += max;
                row.highestCheckout = Math.max(row.highestCheckout, ...Object.keys(model.checkoutScores?.game ?? {}).map(Number).filter(Number.isFinite), 0);
            }
        }
    }

    // the most improved: the gain in average on the year before, with enough X01 games in both
    const thisYear = averagesOf(games, known, members);
    const then = averagesOf(previousGames, known, members);
    for (const [id, entry] of thisYear) {
        const earlier = then.get(id);
        if (entry.games >= AVERAGE_MIN_GAMES && earlier?.games >= AVERAGE_MIN_GAMES && entry.average != null && earlier.average != null) rows.get(id).improvement = entry.average - earlier.average;
    }

    // the club nights each member said they came to, up to today
    const today = dayKeyIn(now, zone);
    const attended = await db.attendance.find({ club: club._id, answer: 'yes', day: { $gte: `${year}-01-01`, $lte: `${year}-12-31` < today ? `${year}-12-31` : today } }, 'player day').lean();
    const nights = new Set();
    for (const entry of attended) {
        nights.add(entry.day);
        const row = rows.get(String(entry.player));
        if (row) row.clubNights += 1;
    }

    const busiest = months.indexOf(Math.max(...months));
    const [busiestDay, busiestDayGames] = [...perDay.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] ?? [];
    const rivalry = [...pairs.values()].sort((a, b) => b.games - a.games)[0];
    const nameOf = (id) => members.get(id)?.nickname ?? '?';
    // a member as the page shows one: the nickname, the names for the initials, the picture
    const personOf = (id) => ({ id, nickname: nameOf(id), firstname: members.get(id)?.firstname ?? '', lastname: members.get(id)?.lastname ?? '', profileImg: members.get(id)?.profileImg ?? null });
    // the longest runs: a member's wins in a row, the days and the weeks in a row at the board (games and trainings)
    const [winsId, winsRun] = [...runs.entries()].sort((a, b) => b[1].best - a[1].best || nameOf(a[0]).localeCompare(nameOf(b[0])))[0] ?? [];
    const inARow = daysInARow([...days]);
    const weeks = weeksInARow([...days, ...trainings.dates.map(date => dayKeyIn(date, zone))]);
    const previousPlayers = new Set(previousGames.flatMap(game => countedPlayers({ players: game.view.players, guestClubs: game.guestClubs }, known)));
    const first = firsts.filter(Boolean).map(game => game.createdAt).sort((a, b) => a - b)[0] ?? null;
    return {
        year,
        years: reviewYears(first, now),
        club: { id: String(club._id), name: club.name, logo: club.logo || null },
        games: { total: games.length, byType },
        players: active.size,
        days: days.size,
        darts,
        oneEighties,
        clubNights: nights.size,
        awards: yearAwards([...rows.values()]).map(award => ({ ...award, player: personOf(award.player) })),
        moments: { ...moments, highestCheckout: moments.highestCheckout || null },
        streaks: {
            wins: winsRun?.best > 1 ? { ...personOf(winsId), wins: winsRun.best } : null,
            daysInARow: inARow.days > 1 ? inARow : null,
            weeksInARow: weeks.weeks > 1 ? weeks : null,
        },
        busiestMonth: games.length ? { month: busiest + 1, games: months[busiest] } : null,
        busiestDay: busiestDay ? { day: busiestDay, games: busiestDayGames } : null,
        rivalry: rivalry && rivalry.games > 1 ? { games: rivalry.games, players: rivalry.ids.map(id => ({ ...personOf(id), wins: rivalry.wins[id] ?? 0 })) } : null,
        trainings: (({ dates: _dates, ...rest }) => rest)(trainings),
        previous: previousGames.length || previousTrainings.total ? {
            year: year - 1,
            games: previousGames.length,
            players: previousPlayers.size,
            days: new Set(previousGames.map(game => dayKeyIn(game.createdAt, zone))).size,
            oneEighties: previousGames.reduce((sum, game) => sum + (game.x01 ? countedPlayers({ players: game.view.players, guestClubs: game.guestClubs }, known)
                .reduce((inner, id) => inner + (game.view.playerModels?.[id]?.scoreRanges?.game?.['180'] ?? 0), 0) : 0), 0),
            trainings: previousTrainings.total,
        } : null,
    };
};
