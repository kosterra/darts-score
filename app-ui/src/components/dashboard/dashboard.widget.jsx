import LeaderboardWidget from './widgets/leaderboard.widget';
import ClubKpisWidget from './widgets/club.kpis.widget';
import ActivityCalendarWidget from './widgets/activity.calendar.widget';
import WhenWePlayWidget from './widgets/when.we.play.widget';
import RecordsWidget from './widgets/records.widget';
import HeadToHeadWidget from './widgets/head.to.head.widget';
import GamesPerMonthWidget from './widgets/games.per.month.widget';
import ClubFormWidget from './widgets/club.form.widget';
import RunningGamesWidget from './widgets/running.games.widget';
import TimelineWidget from './widgets/timeline.widget';
import HallOfShameWidget from './widgets/hall.of.shame.widget';
import ClubGoalsWidget from './widgets/club.goals.widget';
import MeWidget from './widgets/me.widget';
import TrainingWidget from './widgets/training.widget';
import CoachWidget from './widgets/coach.widget';
import UpNextWidget from './widgets/up.next.widget';
import FavouritesWidget from './widgets/favourites.widget';
import PracticeGoalsWidget from './widgets/practice.goals.widget';
import ErrorBoundary from '../elements/error.boundary';
import { finishedGames } from './finished.games';
import RecentTrainingsWidget from './widgets/recent.trainings.widget';
import TrainingRecordsWidget from './widgets/training.records.widget';
import { MyGamesWidget, MyTrainingsWidget } from './widgets/my.recent.widgets';
import { MyFormWidget, MyHeadToHeadWidget, MyRatingWidget } from './widgets/my.stats.widgets';
import { MyAverageWidget, MyBadgesWidget, MyDoublesWidget, MyX01Widget } from './widgets/my.figures.widgets';
import { t } from '../../utils/i18n';

/**
 * One widget of a dashboard (My club or one's own Dashboard), drawn from the
 * club's statistics. stats: what StatsService.loadClubStats answers;
 * players: Map(id → player) of the club; shownIds: the widgets on the page
 * (a figure shown by one of them is not repeated by another).
 */
const WidgetContent = ({ widget, stats, players, shownIds }) => {
    const { totals } = stats;
    switch (widget.kind) {
        case 'upNext': return <UpNextWidget widget={widget} runningGames={stats.runningGames} players={players} />;
        case 'favourites': return <FavouritesWidget widget={widget} players={players} />;
        case 'totals': return <ClubKpisWidget widget={widget} kpis={stats.kpis} totals={totals} players={players} withRecords={Boolean(shownIds?.has('records'))} />;
        case 'activityCalendar': return <ActivityCalendarWidget widget={widget} gameLog={stats.gameLog} />;
        case 'whenWePlay': return <WhenWePlayWidget widget={widget} gameLog={stats.gameLog} />;
        case 'records': return <RecordsWidget widget={widget} records={stats.records} players={players} />;
        case 'headToHead': return <HeadToHeadWidget widget={widget} headToHead={stats.headToHead} players={players} />;
        case 'gamesPerMonth': return <GamesPerMonthWidget widget={widget} gameLog={stats.gameLog} />;
        case 'clubForm': return <ClubFormWidget widget={widget} gameLog={stats.gameLog} />;
        case 'runningGames': return <RunningGamesWidget widget={widget} games={stats.runningGames} total={totals.running} players={players} />;
        case 'hallOfShame': return <HallOfShameWidget widget={widget} />;
        case 'clubGoals': return <ClubGoalsWidget widget={widget} />;
        case 'me': return <MeWidget widget={widget} />;
        case 'training': return <TrainingWidget widget={widget} />;
        case 'coach': return <CoachWidget widget={widget} />;
        case 'practiceGoals': return <PracticeGoalsWidget widget={widget} />;
        case 'timeline': return <TimelineWidget widget={widget} games={finishedGames(stats)} players={players} />;
        case 'trainingRecords': return <TrainingRecordsWidget widget={widget} />;
        case 'recentTrainings': return <RecentTrainingsWidget widget={widget} trainings={stats.recentTrainings ?? []} players={players} />;
        case 'myGames': return <MyGamesWidget widget={widget} />;
        case 'myTrainings': return <MyTrainingsWidget widget={widget} />;
        case 'myHeadToHead': return <MyHeadToHeadWidget widget={widget} />;
        case 'myRating': return <MyRatingWidget widget={widget} />;
        case 'myForm': return <MyFormWidget widget={widget} />;
        case 'myX01': return <MyX01Widget widget={widget} />;
        case 'myBadges': return <MyBadgesWidget widget={widget} />;
        case 'myAverage': return <MyAverageWidget widget={widget} />;
        case 'myDoubles': return <MyDoublesWidget widget={widget} />;
        case 'leaderboard': return <LeaderboardWidget widget={widget} entries={stats.leaderboards[widget.board]} players={players} />;
        default: return null;
    }
};

// a widget that fails says so in its place; the others stay
const DashboardWidget = (props) => (
    <ErrorBoundary
        key={props.widget.id ?? props.widget.kind}
        fallback={() => (
            <div className="dashboard-widget-failed">
                <i className="pi pi-exclamation-circle" aria-hidden="true" />
                <span>{t('This part could not be shown. Reload the page; if it stays, tell the admins.')}</span>
            </div>
        )}
    >
        <WidgetContent {...props} />
    </ErrorBoundary>
);

export default DashboardWidget;
