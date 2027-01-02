import { chosenLabels, trainingOf } from '../../rules/trainings';
import { formatTrainingTime } from '../../utils/training.time';
import { relativeDay } from '../../utils/relative.time';
import { t, tn } from '../../utils/i18n';

/**
 * The trainings by what they train, in this order on All trainings. A
 * training that is in no group (a new one) goes into the last one.
 */
export const TRAINING_GROUPS = () => [
    { id: 'doubles', title: t('Doubles'), kinds: ['bobs27', 'doublesaround'] },
    { id: 'checkout', title: t('Checkout'), kinds: ['checkout121', 'randomcheckouts', 'catch40', 'ladder'] },
    { id: 'scoring', title: t('Scoring'), kinds: ['scoring', 'trebles'] },
    { id: 'accuracy', title: t('Accuracy'), kinds: ['singles', 'bulls', 'atc'] },
    { id: 'match', title: t('Match practice'), kinds: ['x01', 'shortleg'] },
];

// the cards ({ id, … }) in their groups, each group in its own order; groups without a card left out
export const groupTrainings = (cards) => {
    const groups = TRAINING_GROUPS();
    const known = new Set(groups.flatMap(group => group.kinds));
    const byId = new Map(cards.map(card => [card.id, card]));
    const grouped = groups.map(group => ({ ...group, cards: group.kinds.map(kind => byId.get(kind)).filter(Boolean) }));
    const rest = cards.filter(card => !known.has(card.id));
    grouped.at(-1).cards.push(...rest);
    return grouped.filter(group => group.cards.length);
};

const average = (value) => (value == null ? null : `${value.toFixed(1)} ${t('avg')}`);

/**
 * What the player did in a training, from trainingSummary of their
 * statistics: { count, last, best, lastAt } with the results as words
 * ("1:38.42", "34 darts", "52.3 avg", "1437 points"), count 0 when never.
 * Around the Clock: the latest attempt and the best of the same scoring
 * (time or darts); X01 against the bot: the averages of the finished games;
 * the others: those of the settings played most.
 */
export const trainingResult = (id, summary) => {
    if (!summary) return null;
    if (id === 'atc') {
        const { count = 0, last = null, fastest = null, fewestDarts = null, lastAt = null } = summary.atc ?? {};
        const darts = (value) => (value == null ? null : tn(value, '{{count}} dart', '{{count}} darts'));
        const byTime = last ? last.timeMs != null : Boolean(fastest);
        return {
            count,
            last: last ? (byTime ? formatTrainingTime(last.timeMs) : darts(last.darts)) : null,
            best: byTime ? (fastest ? formatTrainingTime(fastest.timeMs) : null) : darts(fewestDarts?.darts),
            lastAt,
        };
    }
    if (id === 'x01') {
        const { finished = 0, recent = [], bestAverage = null, lastAt = null } = summary.bot ?? {};
        return { count: finished, last: average(recent.at(-1)), best: average(bestAverage), lastAt };
    }
    const definition = trainingOf(id);
    const entry = summary.rules?.[id];
    if (!definition || !entry?.count) return { count: 0, last: null, best: null, lastAt: null };
    // a result without a figure ("–", e.g. nothing checked out) says nothing on the card
    const shown = (value) => {
        const text = value == null ? null : definition.format(value);
        return text === '–' ? null : text;
    };
    return {
        count: entry.count,
        last: shown(entry.latest?.at(-1)),
        best: shown(entry.best),
        lastAt: entry.lastAt ?? null,
    };
};

/**
 * How a player does in a game, from their statistics: { games, wins, lastAt }
 * (games 0 when never), null while unknown. X01, Cricket, Elimination and
 * Around the Clock by their id, the games of the rules engine by their kind.
 */
export const gameResult = (id, stats) => {
    if (!stats) return null;
    const { playedGames = {}, wonGames = {}, kpis = {}, lastPlayed = {} } = stats;
    if (['x01', 'cricket', 'elimination', 'clock'].includes(id)) {
        return { games: playedGames[id] ?? 0, wins: wonGames[id] ?? 0, lastAt: lastPlayed[id] ?? null };
    }
    const entry = kpis.rules?.[id];
    return { games: entry?.games ?? 0, wins: entry?.wins ?? 0, lastAt: lastPlayed.rules?.[id] ?? null };
};

/**
 * Who leads a game in the club (StatsService.loadGameLeaders): the most wins,
 * with the player for the small avatar and what its tooltip says; null when
 * nobody has won it yet.
 */
export const clubLeader = (id, leaders, playerId) => {
    const entry = leaders?.[id];
    if (!entry?.player) return null;
    const mine = Boolean(playerId) && entry.player.id === String(playerId);
    return {
        value: tn(entry.wins, '{{count}} win', '{{count}} wins'),
        player: entry.player,
        mine,
        hint: t('{{name}} · won {{wins}} of {{games}}', { name: mine ? t('You') : entry.player.nickname, wins: entry.wins, games: entry.games }),
    };
};

/**
 * The figures under a game's card, as the trainings' tiles: Won "5 of 12"
 * and the Win rate, the club's leader last (in gold, as the club's best of a
 * training), and a quiet line when last ("played yesterday", or Not played
 * yet). null while the player's statistics are unknown and nobody leads.
 */
export const gameFigures = (result, leader = null, now = Date.now()) => {
    const lead = leader && [{ key: 'club', label: t('Club leader'), value: leader.value, player: leader.player, mine: leader.mine, hint: leader.hint }];
    if (!result) return lead ? { tiles: lead, meta: null } : null;
    if (!result.games) return { tiles: lead || [], meta: t('Not played yet') };
    const when = result.lastAt ? relativeDay(result.lastAt, now) : null;
    return {
        tiles: [
            { key: 'won', label: t('Won'), value: t('{{wins}} of {{games}}', { wins: result.wins, games: result.games }) },
            { key: 'rate', label: t('Win rate'), value: `${Math.round(result.wins / result.games * 100)} %` },
            ...(lead || []),
        ],
        meta: when ? t('played {{when}}', { when: when.charAt(0).toLocaleLowerCase() + when.slice(1) }) : null,
    };
};

// whether a favourite (StatsService.loadFavourites) is of the game of a card: X01, … by type, the rules games by kind
export const favouriteOf = (favourites, id) => (favourites ?? []).find(entry => (entry.type === 'rules' ? entry.kind === id : entry.type === id)) ?? null;

/**
 * What the club's records are asked for, from the player's summary: each
 * training on the board the player trains most (?boards=kind/key,…), Around
 * the Clock in the mode and scoring of the latest attempt (?atc=Double/Time).
 */
export const recordsQuery = (summary) => ({
    boards: Object.entries(summary?.rules ?? {})
        .filter(([, entry]) => entry?.board && typeof entry.board === 'object')
        .map(([kind, entry]) => `${kind}/${Object.entries(entry.board).map(([key, value]) => `${key}:${value}`).join('|')}`)
        .join(','),
    atc: summary?.atc?.last ? `${summary.atc.last.mode ?? 'All'}/${summary.atc.last.timeMs != null ? 'Time' : 'Darts'}` : 'All/Time',
});

// the club's best of a training: { value, nickname, player, at, mine } ("1,437 points", "Ben", who holds it since when), null without one
export const clubBest = (id, records, playerId) => {
    if (!records) return null;
    let record = null;
    let value = null;
    if (id === 'atc') {
        record = records.atc;
        value = record && (record.scoring === 'Darts' ? tn(record.value, '{{count}} dart', '{{count}} darts') : formatTrainingTime(record.value));
    } else if (id === 'x01') {
        record = records.bot;
        value = record && average(record.average);
    } else {
        record = records.rules?.[id];
        value = record && (trainingOf(id)?.format(record.score) ?? String(record.score));
    }
    if (!record || value == null) return null;
    return { value, nickname: record.player?.nickname ?? '', player: record.player ?? null, at: record.createdAt ?? null, mine: Boolean(playerId) && record.player?.id === String(playerId) };
};

/**
 * The figures under a training's card, as tiles: last (when it is not the
 * best), best and the club's best with who holds it as a small avatar (the
 * name on hover; the user's own is their Club record), and
 * a quiet line how often and when ("trained 9 times · yesterday", or Not
 * trained yet). null while the player's statistics are unknown.
 */
export const trainingFigures = (result, club = null, now = Date.now()) => {
    if (!result) return null;
    const tiles = [
        result.last != null && result.last !== result.best && { key: 'last', label: t('Last'), value: result.last },
        result.best != null && { key: 'best', label: t('Best'), value: result.best },
        club && { key: 'club', label: club.mine ? t('Club record') : t('Club best'), value: club.value, player: club.player, at: club.at, mine: club.mine },
    ].filter(Boolean);
    if (!result.count) return { tiles, meta: t('Not trained yet') };
    const when = result.lastAt ? relativeDay(result.lastAt, now) : null;
    return { tiles, meta: [tn(result.count, 'trained once', 'trained {{count}} times'), when && when.charAt(0).toLocaleLowerCase() + when.slice(1)].filter(Boolean).join(' · ') };
};

// the settings a training starts with, as its options' defaults (the board the club's record is on)
const defaultSettings = (definition) => Object.fromEntries((definition?.options ?? []).map(option => [option.key, option.default]));

/**
 * The club's record of every training for the dashboard, in the order of All
 * trainings: [{ kind, value, player, at, mine, board, podium: [{ value, player, at, mine }] }] from the records of
 * StatsService.loadTrainingRecords (the default settings, Around the Clock
 * against the clock over all numbers); board: what it was played on ("3 legs").
 * Trainings nobody has a record in are left out.
 */
export const trainingRecordRows = (records, playerId) => TRAINING_GROUPS()
    .flatMap(group => group.kinds)
    .map(kind => {
        const best = clubBest(kind, records, playerId);
        if (!best) return null;
        const definition = trainingOf(kind);
        const board = kind === 'atc' ? t('fastest · {{mode}}', { mode: t(records.atc.mode ?? 'All') })
            : definition ? chosenLabels(definition, defaultSettings(definition)).join(' · ') || null : null;
        // the best three players (?podium=1), each as the record itself; without a podium the record alone
        const record = kind === 'atc' ? records.atc : kind === 'x01' ? records.bot : records.rules?.[kind];
        const places = record.podium?.length ? record.podium : [record];
        const podium = places.map(place => clubBest(kind, kind === 'atc' ? { atc: { ...place, scoring: record.scoring } } : kind === 'x01' ? { bot: place } : { rules: { [kind]: place } }, playerId)).filter(Boolean);
        return { kind, ...best, board, podium };
    })
    .filter(Boolean);

