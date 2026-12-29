import { activityCalendar, clubFormPerMonth, gamesPerMonth } from '../../utils/club.charts';

/**
 * Whether a widget of a dashboard has nothing to show yet, from the club's
 * statistics (what StatsService.loadClubStats answers). Such widgets are not
 * drawn as panels of their own outside arranging: one line names them, so a
 * new club's page is not a wall of "no games yet". Widgets that load their
 * own data (You, the coach, the goals …) are never counted as empty here.
 */
export const isEmptyWidget = (widget, stats, today) => {
    const gameLog = stats?.gameLog ?? [];
    switch (widget.kind) {
        case 'activityCalendar': return activityCalendar(gameLog, today).total === 0;
        // every game started counts, as the widget draws them
        case 'whenWePlay': return gameLog.length === 0;
        case 'gamesPerMonth': return gamesPerMonth(gameLog, today).every(month => Object.values(month).every(value => typeof value !== 'number' || value === 0));
        case 'clubForm': return clubFormPerMonth(gameLog, today).every(month => month.average == null);
        case 'records': return !Object.values(stats?.records ?? {}).some(Boolean);
        case 'headToHead': {
            const ids = stats?.headToHead?.players ?? [];
            const wins = stats?.headToHead?.wins ?? {};
            return ids.length < 2 || !ids.some(a => ids.some(b => (wins[a]?.[b] ?? 0) > 0));
        }
        case 'runningGames': return !(stats?.runningGames?.length);
        case 'timeline': return finishedGames(stats).length === 0;
        case 'recentTrainings': return !(stats?.recentTrainings?.length);
        case 'leaderboard': return !(stats?.leaderboards?.[widget.board]?.length);
        default: return false;
    }
};

// the games of Recent games: the finished ones (running games wait in Up next and in Running games)
export const finishedGames = (stats) => (stats?.recentGames ?? []).filter(game => !game.running);

// the ids of the widgets of a layout with nothing to show yet
export const emptyWidgetIds = (widgets, stats, today) => (stats ? widgets.filter(widget => isEmptyWidget(widget, stats, today)).map(widget => widget.id) : []);
