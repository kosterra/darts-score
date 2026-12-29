import { useEffect, useMemo, useState } from 'react';
import { Panel } from 'primereact/panel';

import StatsService from '../../../services/stats.service';
import { useAuth } from '../../../utils/auth.context';
import { useMyPlayers, playerInClub } from '../../../utils/use.my.players';
import { Lines } from '../../elements/skeletons';
import TimelineWidget from './timeline.widget';
import RecentTrainingsWidget from './recent.trainings.widget';
import { t } from '../../../utils/i18n';

// the user's player in the selected club (null: they do not play in it)
const useMe = () => {
    const { activeClub, isGlobalAdmin } = useAuth();
    return playerInClub(useMyPlayers(!isGlobalAdmin), activeClub?.id);
};

const Loading = ({ widget }) => <Panel header={widget.title} className="h-100 dashboard-widget"><Lines count={3} /></Panel>;

/**
 * The user's latest finished games in the club, as Recent games (a timeline
 * by day, the way to each game's statistics).
 */
export const MyGamesWidget = ({ widget }) => {
    const me = useMe();
    const [data, setData] = useState(null);
    useEffect(() => {
        if (!me?.id) return;
        StatsService.loadPlayerGames(me.id, 10).then(setData).catch(() => setData({ games: [], players: [] }));
    }, [me?.id]);
    const players = useMemo(() => new Map((data?.players ?? []).map(player => [player.id, player])), [data]);
    if (!me) return null;
    if (!data) return <Loading widget={widget} />;
    return <TimelineWidget widget={widget} games={data.games.filter(game => !game.running)} players={players} empty={t('You have not finished a game in this club yet.')} />;
};

/**
 * The user's latest trainings in the club, as Recent trainings, without their
 * name: the result, their places on the club's podium, the darts to open.
 */
export const MyTrainingsWidget = ({ widget }) => {
    const me = useMe();
    const [trainings, setTrainings] = useState(null);
    useEffect(() => {
        if (!me?.id) return;
        StatsService.loadPlayerTrainings(me.id).then(data => setTrainings(data.trainings ?? [])).catch(() => setTrainings([]));
    }, [me?.id]);
    if (!me) return null;
    if (!trainings) return <Loading widget={widget} />;
    return <RecentTrainingsWidget widget={widget} trainings={trainings} withPlayer={false} empty={t('No trainings yet. Your trainings show up here with their results.')} />;
};
