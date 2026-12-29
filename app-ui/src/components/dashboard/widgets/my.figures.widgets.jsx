import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Panel } from 'primereact/panel';
import { ProgressBar } from 'primereact/progressbar';
import { FaBullseye, FaCrosshairs, FaFire, FaStopwatch } from 'react-icons/fa6';

import StatsService from '../../../services/stats.service';
import { Lines } from '../../elements/skeletons';
import BadgeMedal from '../../badges/badge.medal';
import { NextUp } from '../../badges/player.badge.collection';
import { KpiChips, KpiHero, KpiRing } from '../../stats/players/kpi';
import AverageTrendChart from '../../stats/charts/average.trend.chart';
import DoublesChart from '../../stats/charts/doubles.chart';
import { averageLevelOf } from '../../../utils/average.levels';
import { GAME_COLORS } from '../../../utils/palette';
import { useMe } from './use.me';
import { usePlayerStats } from './use.player.stats';
import { locale, t } from '../../../utils/i18n';

// the latest badges shown
const LATEST = 5;
const formatNumber = (value) => new Intl.NumberFormat(locale()).format(value ?? 0);

// the way to the whole of it, in My statistics
const More = ({ to, label = t('My statistics') }) => (
    <Link to={to} className="d-inline-block fs-7 mt-3">
        {label} <i className="pi pi-arrow-right fs-8 ms-1" aria-hidden="true" />
    </Link>
);

/**
 * The user's badges: how many of all, the latest earned and the three they
 * are closest to (Show more for the rest), with the way to all of them.
 */
export const MyBadgesWidget = ({ widget }) => {
    const me = useMe();
    const [data, setData] = useState(undefined);
    useEffect(() => {
        if (!me?.id) return;
        StatsService.loadPlayerBadges(me.id).then(setData).catch(() => setData(null));
    }, [me?.id]);
    if (!me) return null;
    const badges = data?.badges ?? [];
    // the series of badges (180s, checkouts …), as the collection shows them
    const series = [];
    for (const badge of badges) {
        if (series.at(-1)?.[0].group !== badge.group) series.push([]);
        series.at(-1).push(badge);
    }
    const latest = badges.filter(badge => badge.earned).sort((a, b) => new Date(b.earned.earnedAt) - new Date(a.earned.earnedAt)).slice(0, LATEST);
    return (
        <Panel header={widget.title} className="h-100 dashboard-widget">
            {data === undefined
                ? <Lines count={3} />
                : !data
                    ? <p className="text-subtle fs-7 m-0">{t('The badges could not be loaded.')}</p>
                    : (
                        <div className="d-flex flex-column gap-3">
                            <div className="d-flex flex-wrap align-items-center column-gap-3 row-gap-2">
                                <span className="text-subtle fs-7">{data.earnedCount}{' '}{t('of')}{' '}{data.total}{' '}{t('collected')}</span>
                                <ProgressBar value={Math.round(data.earnedCount / Math.max(1, data.total) * 100)} showValue={false} className="flex-grow-1" style={{ height: '0.4rem', minWidth: '6rem' }} />
                            </div>
                            {latest.length > 0 &&
                                <div className="d-flex flex-wrap align-items-center gap-2" aria-label={t('Latest badges')}>
                                    {latest.map(badge => <BadgeMedal key={badge.id} badge={badge} size="sm" />)}
                                </div>}
                            <NextUp series={series} />
                            <More to={`/players/${me.id}#badges`} label={t('All badges')} />
                        </div>
                    )}
        </Panel>
    );
};

// the statistics of the user's own player, or the reason there are none
const useMyStats = () => {
    const me = useMe();
    return { me, stats: usePlayerStats(me?.id) };
};

/**
 * The user's X01 in figures, as in My statistics: the win rate, the 3-dart
 * average with its level, the checkout rate, and the 180s, the highest
 * checkout, the best leg and the first 9.
 */
export const MyX01Widget = ({ widget }) => {
    const { me, stats } = useMyStats();
    if (!me) return null;
    const { playedGames = {}, wonGames = {}, avg = {}, checkouts = {} } = stats ?? {};
    const x01 = stats?.kpis?.x01 ?? {};
    const color = GAME_COLORS.x01;
    const level = averageLevelOf(avg.overallX01);
    return (
        <Panel header={widget.title} className="h-100 dashboard-widget">
            {stats === undefined
                ? <Lines count={3} />
                : !(playedGames.x01 > 0)
                    ? <p className="text-subtle fs-7 m-0">{t('No X01 games in this club yet: your figures show here after your first ones.')}</p>
                    : (
                        <>
                            <div className="kpi-headline mb-3">
                                <KpiRing label={t('Win rate')} part={wonGames.x01} whole={playedGames.x01} color={color} detail={t('{{formatNumber}} of {{formatNumber2}} games', { formatNumber: formatNumber(wonGames.x01), formatNumber2: formatNumber(playedGames.x01) })} />
                                <KpiHero label={t('3-dart average')} value={avg.overallX01} color={color} detail={level && avg.overallX01 > 0 && <span style={{ color: level.color, fontWeight: 700 }}>{level.name}</span>} />
                                <KpiRing label={t('Checkout rate')} part={checkouts.hit} whole={checkouts.total} color={color} detail={t('{{formatNumber}} of {{formatNumber2}} attempts', { formatNumber: formatNumber(checkouts.hit), formatNumber2: formatNumber(checkouts.total) })} />
                            </div>
                            <KpiChips chips={[
                                { icon: FaFire, label: t('180s'), value: formatNumber(stats.num180s), color },
                                { icon: FaCrosshairs, label: t('Highest checkout'), value: checkouts.highest || null, color },
                                { icon: FaStopwatch, label: t('Best 501 leg'), value: x01.bestLeg ? t('{{bestLeg}} darts', { bestLeg: x01.bestLeg }) : null, color },
                                { icon: FaBullseye, label: t('First 9 average'), value: x01.firstNineAverage || null, color },
                            ]} />
                            <More to={`/players/${me.id}`} />
                        </>
                    )}
        </Panel>
    );
};

/**
 * The user's X01 average over time, as in My statistics.
 */
export const MyAverageWidget = ({ widget }) => {
    const { me, stats } = useMyStats();
    if (!me) return null;
    return (
        <Panel header={widget.title} className="h-100 dashboard-widget">
            {stats === undefined
                ? <Lines count={4} />
                : <AverageTrendChart data={stats.trend ?? []} players={[me]} overall={stats.avg?.overallX01} bare />}
        </Panel>
    );
};

/**
 * The doubles the user tries most and their checkout rates, as in My
 * statistics.
 */
export const MyDoublesWidget = ({ widget }) => {
    const { me, stats } = useMyStats();
    if (!me) return null;
    return (
        <Panel header={widget.title} className="h-100 dashboard-widget">
            {stats === undefined
                ? <Lines count={4} />
                : <DoublesChart ratesByPlayer={[stats.checkouts?.rates ?? []]} players={[me]} bare />}
        </Panel>
    );
};
