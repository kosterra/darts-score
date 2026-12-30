import { sidesOf } from '../rules/x01';
import { BOT_ID } from './x01.bot';
import { matchDartsOf } from './x01.match.darts';
import { t } from './i18n';

/**
 * What the card of an X01 win says besides the winner: { subtitle, detail }.
 * subtitle: the score of the two sides, "wins 3–1" (sets when more than one
 * could be played, else legs); more sides: the plain "wins the game".
 * detail: the checkout that won the match and which match dart it was, "40
 * checkout · match dart 4" (nothing for a leg a club's round limit decided).
 */
export const winCard = (game, legs, bySets) => {
    if (!game?.hasWinner) return {};
    const sides = sidesOf(game);
    const scoreOf = ([id]) => (bySets ? game.playerModels[id]?.setsWon : game.playerModels[id]?.legsWon?.game) ?? 0;
    const winner = sides.find(([id]) => game.playerModels[id]?.hasWonGame);
    const other = sides.find(side => side !== winner);
    const subtitle = winner && other && sides.length === 2 ? t('wins {{score}}', { score: `${scoreOf(winner)}–${scoreOf(other)}` }) : null;

    const last = legs.at(-1);
    const thrower = game.visits?.at(-1)?.player;
    const matchDart = thrower ? matchDartsOf(game)?.[thrower] : null;
    const detail = last?.checkout
        ? matchDart ? t('{{checkout}} checkout · match dart {{count}}', { checkout: last.checkout, count: matchDart }) : t('{{checkout}} checkout', { checkout: last.checkout })
        : null;
    return { subtitle, detail };
};

/**
 * A win against the bot worth a card of its own: the first one at all, or
 * the first against a bot this strong (its average); null otherwise.
 * trainings: the player's trainings (this one may be among them).
 */
export const botMilestone = (game, playerId, trainings = []) => {
    const strength = Number(game.bot?.average) || 0;
    const wins = trainings.filter(training => String(training.id ?? training._id) !== String(game.id)
        && training.players?.includes(BOT_ID)
        && training.playerModels?.[playerId]?.hasWonGame);
    if (!wins.length) return { title: t('First win against the bot!'), subtitle: t('beats the bot') };
    const before = Math.max(...wins.map(training => Number(training.bot?.average) || 0));
    if (strength > before) return { title: t('Best win against the bot!'), subtitle: t('beats a bot with a {{average}} average', { average: Math.round(strength) }) };
    return null;
};
