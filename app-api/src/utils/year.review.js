import db from '../models/db.model.js';
import { viewOf } from './game.view.js';
import { x01Kpis } from './kpi.data.js';
import { getBadge } from './badges.js';
import { partnersOf } from '../rules/x01.js';
import { DEFAULT_TIME_ZONE, dayKeyIn, partsIn, yearIn, yearSpanIn } from '../rules/zones.js';
import { AVERAGE_BANDS, playLevel } from '../rules/levels.play.js';
import { boardKeyOf, trainingOf } from '../rules/trainings.js';

/**
 * "Your year in darts": what a player did in one calendar year, in all their
 * clubs, for the look back each December (and any year after it). Only
 * finished games count; friendly ones too, as they were played.
 */

const GAME_TYPES = [
    { kind: 'x01', model: () => db.x01 },
    { kind: 'cricket', model: () => db.cricket },
    { kind: 'elimination', model: () => db.elimination },
    { kind: 'clock', model: () => db.clock },
    { kind: 'rules', model: () => db.rulesGame },
];
// a player as the pages show one: the nickname, the names for the initials, the picture
const pictureOf = (player) => ({ nickname: player?.nickname ?? '?', firstname: player?.firstname ?? '', lastname: player?.lastname ?? '', profileImg: player?.profileImg ?? null });
// the badges of the year shown by name, the newest first
const LATEST_BADGES = 12;
const round = (value, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;

// the year as instants: from New Year's midnight to the next, on the clock of a zone (a club's, else the default)
export const yearSpan = (year, zone = DEFAULT_TIME_ZONE) => yearSpanIn(year, zone);

// the years with a look back: from the first finished game to this one
export const reviewYears = (firstGameAt, now = new Date()) => {
    if (!firstGameAt) return [];
    const first = yearIn(firstGameAt);
    const current = yearIn(now);
    return Array.from({ length: current - first + 1 }, (_, index) => current - index);
};

// the finished games of a player in a span, oldest first, with their kind
const gamesOf = async (id, from, to) => {
    const where = { players: id, gameIsRunning: false, hasWinner: true, createdAt: { $gte: from, $lt: to } };
    const found = await Promise.all(GAME_TYPES.map(type => type.model().find(where).lean()
        .then(list => list.map(game => ({ ...viewOf(type.kind === 'rules' ? game.kind : type.kind, game), kind: type.kind === 'rules' ? game.kind : type.kind, createdAt: game.createdAt, _id: game._id })))));
    return found.flat().sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
};

// the darts and the points of X01 games, for an average over all darts
const x01Totals = (x01, id) => {
    let points = 0;
    let darts = 0;
    for (const game of x01) {
        const model = game.playerModels?.[id] ?? {};
        const thrown = model.totalThrow?.game?.darts ?? 0;
        darts += thrown;
        points += (model.averages?.game?.overall ?? 0) * thrown / 3;
    }
    return { points, darts, average: darts ? round(points / darts * 3, 2) : null };
};

// the longest run of true in a list
const longestRun = (flags) => {
    let best = 0;
    let run = 0;
    for (const flag of flags) {
        run = flag ? run + 1 : 0;
        best = Math.max(best, run);
    }
    return best;
};

// the most days in a row among day keys ("2026-10-14"): { days, from } (the first day of the run)
export const daysInARow = (keys) => {
    const sorted = [...new Set(keys)].sort();
    let best = { days: 0, from: null };
    let run = 0;
    let start = null;
    let before = null;
    for (const key of sorted) {
        const day = Date.parse(`${key}T00:00:00Z`);
        run = before != null && day - before === 864e5 ? run + 1 : 1;
        if (run === 1) start = key;
        if (run > best.days) best = { days: run, from: start };
        before = day;
    }
    return best;
};

// the most weeks in a row (Monday to Sunday) with a day among day keys: { weeks, from } (the first day of the run)
export const weeksInARow = (keys) => {
    const weekOf = (key) => Math.floor((Date.parse(`${key}T00:00:00Z`) / 864e5 + 3) / 7);
    const sorted = [...new Set(keys)].sort();
    let best = { weeks: 0, from: null };
    let run = 0;
    let start = null;
    let before = null;
    for (const key of sorted) {
        const week = weekOf(key);
        if (week === before) continue;
        run = before != null && week - before === 1 ? run + 1 : 1;
        if (run === 1) start = key;
        if (run > best.weeks) best = { weeks: run, from: start };
        before = week;
    }
    return best;
};

/**
 * The trainings of a player in the year: { total, mostTrained: { kind, count },
 * personalBests, clubRecords: [kind] } — the personal bests set in the year
 * (beating an earlier best on the same board), and the club records the player
 * held at the end of it (the best on a board of a training in a club).
 */
const trainingsOf = async (id, from, to) => {
    const trainingWhere = { createdAt: { $gte: from, $lt: to } };
    const [atc, bot, rules] = await Promise.all([
        db.atc.find({ ...trainingWhere, 'player.id': id }, 'createdAt').lean(),
        // only the finished ones against the bot are trainings
        db.x01Training.find({ ...trainingWhere, players: id, hasWinner: true }, 'createdAt').lean(),
        db.rulesTraining.find({ ...trainingWhere, 'player.id': id }, 'kind club createdAt').lean(),
    ]);
    const counts = new Map([['atc', atc.length], ['x01', bot.length]]);
    for (const entry of rules) counts.set(entry.kind, (counts.get(entry.kind) ?? 0) + 1);
    const [kind, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];

    // every rules training of a kind in a club trained in the year, up to its end: the player's bests and the club's
    let personalBests = 0;
    const clubRecords = new Set();
    const pairs = new Map(rules.map(entry => [`${entry.club}|${entry.kind}`, entry]));
    await Promise.all([...pairs.values()].map(async ({ club, kind: trained }) => {
        const definition = trainingOf(trained);
        if (!definition) return;
        const higher = definition.higherIsBetter !== false;
        const better = (a, b) => (higher ? a > b : a < b);
        const all = await db.rulesTraining.find({ club, kind: trained, createdAt: { $lt: to } }, 'score settings player.id createdAt').sort({ createdAt: 1 }).lean();
        const boards = new Map();
        for (const entry of all) {
            if (!Number.isFinite(entry.score)) continue;
            const key = boardKeyOf(definition, entry.settings);
            const board = boards.get(key) ?? { best: null, own: null };
            const mine = String(entry.player?.id) === id;
            if (mine) {
                if (board.own != null && better(entry.score, board.own) && entry.createdAt >= from) personalBests += 1;
                if (board.own == null || better(entry.score, board.own)) board.own = entry.score;
            }
            if (board.best == null || better(entry.score, board.best.score)) board.best = { score: entry.score, mine };
            boards.set(key, board);
        }
        if ([...boards.values()].some(board => board.best?.mine)) clubRecords.add(trained);
    }));
    const dates = [...atc, ...bot, ...rules].map(entry => entry.createdAt).filter(Boolean);
    return { total: atc.length + bot.length + rules.length, mostTrained: count ? { kind, count } : null, personalBests, clubRecords: [...clubRecords], dates };
};

// the start level and the end level of the year: the X01 average of its first and its last games (up to ten each)
const levelsOf = (x01, id) => {
    if (x01.length < 4) return null;
    const size = Math.min(10, Math.floor(x01.length / 2));
    const levelOf = (games) => playLevel(x01Totals(games, id).average, { bands: AVERAGE_BANDS });
    const start = levelOf(x01.slice(0, size));
    const end = levelOf(x01.slice(-size));
    return start && end ? { start, end } : null;
};

/**
 * The look back of a player at a year: { year, games, x01, days, busiestMonth,
 * opponent, beaten, nemesis, streaks, moments, doubles, levels, trainings,
 * badges, previous } — counts, records, the rival most played, the one
 * beaten most and the one lost to most, the longest runs, the finishes to
 * remember, the favourite double, the level at the start and the end, and
 * the year before to compare with.
 */
export const yearReview = async (playerId, year) => {
    const id = String(playerId);
    const { from, to } = yearSpan(year);
    const before = yearSpan(year - 1);
    const [games, previousGames, trainings, previousTrainings] = await Promise.all([
        gamesOf(id, from, to),
        gamesOf(id, before.from, before.to),
        trainingsOf(id, from, to),
        trainingsOf(id, before.from, before.to),
    ]);
    const won = (game) => game.playerModels?.[id]?.hasWonGame === true;
    const togetherOf = (list) => list.filter(game => (game.players ?? []).length > 1);

    // the games per type, the wins
    const byType = {};
    for (const game of games) byType[game.kind] = (byType[game.kind] ?? 0) + 1;
    const together = togetherOf(games);
    const wins = together.filter(won).length;

    // X01: the average over all darts, the best game, the 180s and the highest checkout; the finishes
    const x01 = games.filter(game => game.kind === 'x01');
    let oneEighties = 0;
    let highestCheckout = 0;
    let bestGame = null;
    let bigFish = 0;
    let tonPlusFinishes = 0;
    let bullFinishes = 0;
    const doubles = new Map();
    let checkoutHits = 0;
    let checkoutDarts = 0;
    for (const game of x01) {
        const model = game.playerModels?.[id] ?? {};
        const thrown = model.totalThrow?.game?.darts ?? 0;
        const average = model.averages?.game?.overall ?? 0;
        oneEighties += model.scoreRanges?.game?.['180'] ?? 0;
        for (const [score, times] of Object.entries(model.checkoutScores?.game ?? {})) {
            const value = Number(score);
            if (!Number.isFinite(value)) continue;
            highestCheckout = Math.max(highestCheckout, value);
            if (value === 170) bigFish += Number(times) || 0;
            if (value >= 100) tonPlusFinishes += Number(times) || 0;
        }
        bullFinishes += Number(model.checkout?.sections?.['25']?.hit) || 0;
        checkoutHits += Number(model.checkout?.game?.hit) || 0;
        checkoutDarts += Number(model.checkout?.game?.total) || 0;
        for (const [section, figures] of Object.entries(model.checkout?.sections ?? {})) {
            const entry = doubles.get(section) ?? { hit: 0, total: 0 };
            entry.hit += Number(figures?.hit) || 0;
            entry.total += Number(figures?.total) || 0;
            doubles.set(section, entry);
        }
        if (thrown >= 9 && (!bestGame || average > bestGame.average)) bestGame = { average: round(average, 2), game: String(game._id), at: game.createdAt };
    }
    const { average, darts } = x01Totals(x01, id);
    const kpis = x01.length ? x01Kpis(x01, id) : null;
    // the double hit most (the better rate first when level)
    const [favouriteSection, favourite] = [...doubles.entries()].filter(([, entry]) => entry.hit > 0)
        .sort((a, b) => b[1].hit - a[1].hit || b[1].hit / b[1].total - a[1].hit / a[1].total)[0] ?? [];

    // the days with a game, the month with the most, the busiest day, the most days in a row
    const dayKeys = games.map(game => dayKeyIn(game.createdAt));
    const days = new Set(dayKeys);
    const months = Array(12).fill(0);
    for (const game of games) months[partsIn(game.createdAt).month - 1] += 1;
    const busiest = months.indexOf(Math.max(...months));
    const perDay = new Map();
    for (const key of dayKeys) perDay.set(key, (perDay.get(key) ?? 0) + 1);
    const [bestDayKey, bestDayGames] = [...perDay.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] ?? [];
    const inARow = daysInARow(dayKeys);
    // the weeks in a row at the board, games and trainings alike (as the weekly streak of the badges)
    const weeks = weeksInARow([...dayKeys, ...trainings.dates.map(date => dayKeyIn(date))]);

    // the rival: the one played most against, and how it went (in doubles the partner played with, not against);
    // the one beaten most and the one lost to most
    const rivals = new Map();
    for (const game of together) {
        const team = [id, ...partnersOf(game, id)];
        for (const other of (game.players ?? []).map(String).filter(entry => !team.includes(entry))) {
            const entry = rivals.get(other) ?? { player: other, games: 0, wins: 0, losses: 0 };
            entry.games += 1;
            if (won(game)) entry.wins += 1;
            else if (game.playerModels?.[other]?.hasWonGame === true) entry.losses += 1;
            rivals.set(other, entry);
        }
    }
    const list = [...rivals.values()];
    const rival = [...list].sort((a, b) => b.games - a.games || b.wins - a.wins)[0] ?? null;
    const beaten = [...list].filter(entry => entry.wins > 0).sort((a, b) => b.wins - a.wins || a.games - b.games)[0] ?? null;
    const nemesis = [...list].filter(entry => entry.losses > 0).sort((a, b) => b.losses - a.losses || a.games - b.games)[0] ?? null;
    const named = new Map((await db.player.find({ _id: { $in: [...new Set([rival, beaten, nemesis].filter(Boolean).map(entry => entry.player))].filter(entry => db.mongoose.isValidObjectId(entry)) } }, 'nickname firstname lastname profileImg').lean())
        .map(player => [String(player._id), player]));
    const opponentOf = (entry) => entry && { ...pictureOf(named.get(entry.player)), id: entry.player, games: entry.games, wins: entry.wins, losses: entry.losses };

    // the badges earned in the year
    const player = await db.player.findById(id, 'nickname firstname lastname profileImg badges').lean();
    const badges = (player?.badges ?? []).filter(badge => getBadge(badge.badge) && badge.earnedAt >= from && badge.earnedAt < to)
        .sort((a, b) => new Date(a.earnedAt) - new Date(b.earnedAt));

    // the year before, to compare with: null when nothing was played or trained in it
    const previousTogether = togetherOf(previousGames);
    const previousWins = previousTogether.filter(won).length;
    const previousX01 = previousGames.filter(game => game.kind === 'x01');
    const previous = previousGames.length || previousTrainings.total ? {
        year: year - 1,
        games: previousGames.length,
        wins: previousWins,
        winRate: previousTogether.length ? Math.round(previousWins / previousTogether.length * 100) : null,
        average: x01Totals(previousX01, id).average,
        oneEighties: previousX01.reduce((sum, game) => sum + (game.playerModels?.[id]?.scoreRanges?.game?.['180'] ?? 0), 0),
        days: new Set(previousGames.map(game => dayKeyIn(game.createdAt))).size,
        trainings: previousTrainings.total,
    } : null;

    return {
        year,
        player: { ...pictureOf(player), id },
        games: { total: games.length, together: together.length, wins, winRate: together.length ? Math.round(wins / together.length * 100) : 0, byType },
        x01: x01.length ? {
            games: x01.length,
            average,
            bestGame,
            darts,
            oneEighties,
            tonPlus: kpis.tonPlus,
            highestCheckout: highestCheckout || null,
            bestLeg: kpis.bestLeg || null,
            checkoutRate: checkoutDarts ? round(checkoutHits / checkoutDarts * 100) : null,
        } : null,
        days: days.size,
        busiestMonth: games.length ? { month: busiest + 1, games: months[busiest] } : null,
        firstGameAt: games[0]?.createdAt ?? null,
        opponent: opponentOf(rival),
        beaten: opponentOf(beaten),
        nemesis: opponentOf(nemesis),
        streaks: {
            wins: longestRun(together.map(won)),
            bestDay: bestDayKey ? { day: bestDayKey, games: bestDayGames } : null,
            daysInARow: inARow.days > 1 ? inARow : null,
            weeksInARow: weeks.weeks > 1 ? weeks : null,
        },
        moments: { nineDarters: kpis?.nineDarters ?? 0, bigFish, tonPlusFinishes, bullFinishes },
        doubles: favourite ? { double: favouriteSection === '25' ? 'Bull' : `D${favouriteSection}`, hit: favourite.hit, total: favourite.total, rate: round(favourite.hit / favourite.total * 100) } : null,
        levels: levelsOf(x01, id),
        trainings: trainings.total,
        training: (({ dates: _dates, ...rest }) => rest)(trainings),
        badges: { count: badges.length, latest: badges.slice(-LATEST_BADGES).reverse().map(badge => {
            const { id: badgeId, group, title, description, tier, tiers } = getBadge(badge.badge);
            return { id: badgeId, group, title, description, tier, tiers, earnedAt: badge.earnedAt };
        }) },
        previous,
    };
};
