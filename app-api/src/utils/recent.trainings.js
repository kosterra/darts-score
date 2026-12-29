// the bot's id among the players of an X01 training (see controllers/x01.training.controller.js)
const BOT = 'bot';

/**
 * The club's latest trainings for its dashboard, newest first: Around the
 * Clock, X01 against the bot (finished ones only, as for the goals and the
 * badges) and the trainings of the rules engine, without the players who keep
 * their trainings to themselves (hidden: ids as strings).
 * → [{ id, kind ('atc', 'x01' or the rules kind), player, playedAt, … }]
 *   atc: { mode, timeMs | darts (with dartsPerTarget) }; x01: { average, won }; rules: { score, settings, darts, result }
 */
export const recentTrainings = ({ atc = [], bots = [], rules = [], hidden = [], limit = 10 }) => {
    const hide = new Set(hidden.map(String));
    const entries = [
        ...atc.map(entry => ({
            id: String(entry._id),
            kind: 'atc',
            player: entry.player?.id ? String(entry.player.id) : null,
            playedAt: entry.createdAt,
            mode: entry.mode ?? 'All',
            ...(entry.scoring === 'Darts'
                ? { darts: entry.darts ?? null, ...(entry.dartsPerTarget?.length && { dartsPerTarget: entry.dartsPerTarget }) }
                : { timeMs: entry.timeMs ?? null }),
        })),
        ...bots.filter(training => training.hasWinner).map(training => {
            const player = (training.players ?? []).find(id => id !== BOT) ?? null;
            const model = training.playerModels?.[player] ?? {};
            const average = Number(model.averages?.game?.overall ?? 0);
            return {
                id: String(training._id),
                kind: 'x01',
                player: player ? String(player) : null,
                playedAt: training.createdAt,
                average: average > 0 ? Math.round(average * 10) / 10 : null,
                won: Boolean(model.hasWonGame),
            };
        }),
        ...rules.map(entry => ({
            id: String(entry._id),
            kind: entry.kind,
            player: entry.player?.id ? String(entry.player.id) : null,
            playedAt: entry.createdAt,
            score: entry.score,
            settings: entry.settings ?? {},
            // its darts and result, for what the opened training shows
            darts: entry.darts ?? [],
            ...(entry.result && { result: entry.result }),
        })),
    ];
    return entries
        .filter(entry => entry.player && !hide.has(entry.player))
        .sort((a, b) => new Date(b.playedAt) - new Date(a.playedAt))
        .slice(0, limit);
};

// a podium needs more than three on it: otherwise every training would be on it
export const MIN_FOR_PODIUM = 4;

/**
 * Where a training stands among the club's trainings of the same kind and
 * board, as conditions for the database: { board, better } (board: the
 * trainings it is compared with, better: those of them with a better result),
 * or null for a training without a ranking (X01 against the bot, whose bots
 * differ). Around the Clock compares the same mode and scoring; the trainings
 * of the rules engine the same settings (boardCondition).
 */
export const rankConditions = (entry, { boardCondition, higherIsBetter }) => {
    if (entry.kind === 'atc') {
        const mode = entry.mode === 'All' ? { mode: { $in: ['All', null] } } : { mode: entry.mode };
        if (entry.darts != null) return { board: { ...mode, scoring: 'Darts', darts: { $ne: null } }, better: { darts: { $lt: entry.darts } } };
        if (entry.timeMs != null) return { board: { ...mode, scoring: { $ne: 'Darts' }, timeMs: { $ne: null } }, better: { timeMs: { $lt: entry.timeMs } } };
        return null;
    }
    if (entry.kind === 'x01' || entry.score == null || higherIsBetter == null) return null;
    return { board: { kind: entry.kind, ...boardCondition }, better: { score: higherIsBetter ? { $gt: entry.score } : { $lt: entry.score } } };
};

// the place on the club's podium (1 to 3) from the number of trainings on the board and of better ones; null off it
export const podiumPlace = (total, better) => (total >= MIN_FOR_PODIUM && better < 3 ? better + 1 : null);
