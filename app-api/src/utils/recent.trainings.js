// the bot's id among the players of an X01 training (see controllers/x01.training.controller.js)
const BOT = 'bot';

/**
 * The club's latest trainings for its dashboard, newest first: Around the
 * Clock, X01 against the bot (finished ones only, as for the goals and the
 * badges) and the trainings of the rules engine, without the players who keep
 * their trainings to themselves (hidden: ids as strings).
 * → [{ id, kind ('atc', 'x01' or the rules kind), player, playedAt, … }]
 *   atc: { mode, timeMs | darts }; x01: { average, won }; rules: { score, settings }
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
            ...(entry.scoring === 'Darts' ? { darts: entry.darts ?? null } : { timeMs: entry.timeMs ?? null }),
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
        })),
    ];
    return entries
        .filter(entry => entry.player && !hide.has(entry.player))
        .sort((a, b) => new Date(b.playedAt) - new Date(a.playedAt))
        .slice(0, limit);
};
