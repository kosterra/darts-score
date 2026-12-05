import { Panel } from 'primereact/panel';
import { FaFire, FaCrosshairs, FaStopwatch, FaFlagCheckered, FaBullseye, FaUsers, FaCalendarCheck, FaPlay } from 'react-icons/fa6';
import { FaArrowTrendUp, FaArrowTrendDown } from 'react-icons/fa6';
import { MdSportsCricket } from 'react-icons/md';
import { BiTargetLock } from 'react-icons/bi';
import { PiClockClockwiseBold } from 'react-icons/pi';
import { GiDart, GiDiceTarget } from 'react-icons/gi';

import { KpiRing, KpiHero, KpiChips } from '../../stats/players/kpi';
import { locale, t } from '../../../utils/i18n';
import { ACCENT, GAME_COLORS } from '../../../utils/palette';

const formatNumber = (value) => new Intl.NumberFormat(locale()).format(value ?? 0);
const GREEN = ACCENT.green;
const TYPE_COLORS = GAME_COLORS;

/**
 * The club in numbers: rates as rings, the average and this month's games as
 * big numbers, and counts and club records as chips. Only figures with a
 * value (no rings of 0 of 0, no chips of 0 or –); the club's records only
 * when the Club records widget is not on the page too (withRecords); the
 * first chips at once, the others behind "All figures".
 */
const ClubKpisWidget = ({ widget, kpis, totals, players, withRecords = false }) => {
    const nameOf = (id) => players.get(id)?.nickname ?? t('Unknown');
    const monthTrend = kpis.gamesThisMonth - kpis.gamesLastMonth;
    const TrendIcon = monthTrend >= 0 ? FaArrowTrendUp : FaArrowTrendDown;

    const headline = [
        kpis.gamesStarted > 0 && <KpiRing key="finished" label={t('Games finished')} part={kpis.gamesFinished} whole={kpis.gamesStarted} color={GREEN} detail={t('{{formatNumber}} of {{formatNumber2}} started', { formatNumber: formatNumber(kpis.gamesFinished), formatNumber2: formatNumber(kpis.gamesStarted) })} />,
        kpis.x01Average != null && <KpiHero key="average" label={t('Club X01 average')} value={kpis.x01Average} color={GREEN} />,
        (kpis.gamesThisMonth > 0 || kpis.gamesLastMonth > 0) && <KpiHero
            key="month"
            label={t('Games this month')}
            value={formatNumber(kpis.gamesThisMonth)}
            color={GREEN}
            detail={(
                <span className={monthTrend >= 0 ? 'text-success' : 'text-subtle'}>
                    <TrendIcon className="me-1" aria-hidden="true" />
                    {monthTrend === 0 ? t('as many as last month') : monthTrend > 0 ? t('{{count}} more than last month', { count: monthTrend }) : t('{{count}} fewer than last month', { count: Math.abs(monthTrend) })}
                </span>
            )}
        />,
        kpis.checkoutTotal > 0 && <KpiRing key="checkout" label={t('Checkout rate')} part={kpis.checkoutHit} whole={kpis.checkoutTotal} color={GREEN} detail={t('{{formatNumber}} of {{formatNumber2}} attempts', { formatNumber: formatNumber(kpis.checkoutHit), formatNumber2: formatNumber(kpis.checkoutTotal) })} />,
    ].filter(Boolean);

    // the chips in their order; those without a value are left out (KpiChips)
    const chips = [
        { icon: FaBullseye, label: t('X01 games'), value: formatNumber(totals.x01), color: TYPE_COLORS.x01 },
        { icon: MdSportsCricket, label: t('Cricket games'), value: formatNumber(totals.cricket), color: TYPE_COLORS.cricket },
        { icon: BiTargetLock, label: t('Elimination games'), value: formatNumber(totals.elimination), color: TYPE_COLORS.elimination },
        { icon: PiClockClockwiseBold, label: t('Around the Clock games'), value: formatNumber(totals.clock ?? 0), color: TYPE_COLORS.clock },
        { icon: GiDiceTarget, label: t('More games'), value: formatNumber(totals.rules ?? 0), color: TYPE_COLORS.rules },
        { icon: FaPlay, label: t('Running now'), value: formatNumber(totals.running), color: GREEN },
        { icon: FaUsers, label: t('Active this month'), value: t('{{formatNumber}} players', { formatNumber: formatNumber(kpis.activePlayersThisMonth) }), empty: !kpis.activePlayersThisMonth, color: GREEN },
        { icon: FaFire, label: t('180s'), value: formatNumber(kpis.num180s), color: GREEN },
        // the records of the club once on the page: here only without the Club records widget
        { icon: FaCrosshairs, label: kpis.highestCheckout ? t('Highest checkout · {{nameOf}}', { nameOf: nameOf(kpis.highestCheckout.player) }) : 'highestCheckout', value: kpis.highestCheckout?.value, empty: withRecords, color: GREEN },
        { icon: FaStopwatch, label: kpis.bestLeg ? t('Best 501 leg · {{nameOf}}', { nameOf: nameOf(kpis.bestLeg.player) }) : 'bestLeg', value: kpis.bestLeg ? t('{{value}} darts', { value: kpis.bestLeg.value }) : null, empty: withRecords, color: GREEN },
        { icon: FaFlagCheckered, label: t('Legs played'), value: formatNumber(kpis.legsPlayed), color: GREEN },
        { icon: GiDart, label: t('Darts thrown'), value: formatNumber(kpis.dartsThrown), color: GREEN },
        { icon: FaCalendarCheck, label: kpis.longestStreak ? t('Longest weekly streak · {{nameOf}}', { nameOf: nameOf(kpis.longestStreak.player) }) : 'longestStreak', value: kpis.longestStreak ? t('{{value}} weeks', { value: kpis.longestStreak.value }) : null, color: GREEN },
    ];
    const anyChip = chips.some(chip => !chip.empty && chip.value != null && chip.value !== '0');

    return (
        <Panel header={widget.title}>
            {!headline.length && !anyChip && <p className="text-faint fs-8 m-0">{t('No finished game yet: the figures start with the first one.')}</p>}
            {headline.length > 0 && <div className="kpi-headline mb-4">{headline}</div>}
            <KpiChips chips={chips} />
        </Panel>
    );
};

export default ClubKpisWidget;
