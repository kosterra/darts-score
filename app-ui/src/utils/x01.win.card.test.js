import { describe, expect, it } from 'vitest';
import { replayX01 } from '../rules/x01';
import { legsOf } from './x01.game.summary';
import { botMilestone, winCard } from './x01.win.card';

const settings = { startingScore: 101, legInMode: 'Straight In', legOutMode: 'Double Out', setMode: 'Best of', numberOfSets: 1, legMode: 'Best of', numberOfLegs: 1 };
const game = (visits) => replayX01({ ...settings, players: ['a', 'b'], visits: visits.map(([player, ...darts]) => ({ player, darts })) });

describe('the card of an X01 win', () => {
    it('gives the score, the checkout that won it and which match dart it was', () => {
        const played = game([['a', 'T20', '0', 'S1'], ['b', 'S1', 'S1', 'S1'], ['a', '0', 'D20']]);
        expect(winCard(played, legsOf(played), false)).toEqual({ subtitle: 'wins 1–0', detail: '40 checkout · match dart 2' });
    });

    it('says nothing of a game not won', () => {
        expect(winCard(game([['a', 'S1']]), [], false)).toEqual({});
    });
});

describe('a win against the bot worth a card', () => {
    const now = { id: 'now', bot: { average: 55 } };

    it('the first win at all', () => {
        expect(botMilestone(now, { wins: 0, best: null }).title).toBe('First win against the bot!');
    });

    it('the first against a bot that strong, and nothing against a weaker one', () => {
        expect(botMilestone(now, { wins: 3, best: 45 })).toEqual({ title: 'Best win against the bot!', subtitle: 'beats a bot with a 55 average' });
        expect(botMilestone(now, { wins: 1, best: 60 })).toBeNull();
        expect(botMilestone(now, null)).toBeNull();
    });
});
