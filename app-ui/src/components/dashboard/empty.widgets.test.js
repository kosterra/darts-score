import { describe, expect, it } from 'vitest';
import dayjs from 'dayjs';
import { emptyWidgetIds, isEmptyWidget } from './empty.widgets';
import { resolveLayout } from './dashboard.widgets';

const today = dayjs('2026-12-29T12:00:00Z');
const none = { gameLog: [], records: {}, headToHead: { players: ['p1', 'p2'], wins: {} }, runningGames: [], recentGames: [], leaderboards: { mostWins: [] } };
const some = {
    gameLog: [{ at: '2026-12-20T19:00:00Z', type: 'x01', finished: true, points: 300, rounds: 6 }],
    records: { bestLeg: { value: 15 } },
    headToHead: { players: ['p1', 'p2'], wins: { p1: { p2: 1 } } },
    runningGames: [{ id: 'g1' }], recentGames: [{ id: 'g1' }], leaderboards: { mostWins: [{ player: 'p1', value: 1 }] },
};

describe('widgets with nothing to show yet', () => {
    const widgets = resolveLayout([
        'activityCalendar', 'whenWePlay', 'gamesPerMonth', 'clubForm', 'records', 'headToHead', 'runningGames', 'timeline', 'leaderMostWins', 'me', 'hallOfShame',
    ].map(id => ({ id })));

    it('are the ones drawn from the statistics, while there are no games', () => {
        expect(emptyWidgetIds(widgets, none, today)).toEqual(['activityCalendar', 'whenWePlay', 'gamesPerMonth', 'clubForm', 'records', 'headToHead', 'runningGames', 'timeline', 'leaderMostWins']);
    });

    it('show again once there is something', () => {
        expect(emptyWidgetIds(widgets, some, today)).toEqual([]);
    });

    it('never count widgets that load their own data, nor anything before the statistics are there', () => {
        expect(isEmptyWidget({ kind: 'me' }, none, today)).toBe(false);
        expect(emptyWidgetIds(widgets, null, today)).toEqual([]);
    });

    it('count old games only where the widget looks back that far', () => {
        const old = { ...none, gameLog: [{ at: '2025-01-10T19:00:00Z', type: 'x01', finished: true, points: 300, rounds: 6 }] };
        expect(emptyWidgetIds(widgets, old, today)).toEqual(['activityCalendar', 'gamesPerMonth', 'clubForm', 'records', 'headToHead', 'runningGames', 'timeline', 'leaderMostWins']);
    });
});
