import { t } from './i18n';

/**
 * Where the legs of a game of legs (Cricket, Elimination) begin, as indexes
 * of its visits: [0, 14, 31]. One leg, or a game from before legs, is [0].
 */
export const legStartsOf = (game) => {
    const starts = [0];
    for (const leg of game?.legs ?? []) starts.push(starts.at(-1) + (Number(leg?.visits) || 0));
    return starts;
};

// the number of legs a game is played over: 1 for a single game
export const legsOf = (game) => (Number(game?.numberOfLegs) > 1 ? Number(game.numberOfLegs) : 1);

// "round 4", or "leg 2, round 4" in a game of legs (visit: { leg, legTurn, turn })
export const roundLabel = (visit, legs) => legs > 1
    ? t('leg {{leg}}, round {{turn}}', { leg: visit.leg, turn: visit.legTurn ?? visit.turn })
    : t('round {{turn}}', { turn: visit.turn });

// "3 legs" under a player's score on the statistics page
export const legsWonLabel = (count) => t(count === 1 ? '{{count}} leg' : '{{count}} legs', { count });

// "1 leg", "Best of 3", … for the games played as Best of so many legs
export const legsLabel = (count) => (Number(count) > 1 ? t('Best of {{count}}', { count }) : t('1 leg'));
// for the summary of a setup: nothing for one leg, as games always were
export const legsSummary = (count) => (Number(count) > 1 ? t('Best of {{count}} legs', { count }) : null);
