import { useState } from 'react';
import { Button } from 'primereact/button';
import { Panel } from 'primereact/panel';
import { FaFire, FaCrosshairs, FaStopwatch, FaFlagCheckered, FaBullseye, FaUsers, FaCalendarCheck, FaPlay } from 'react-icons/fa6';
import { FaArrowTrendUp, FaArrowTrendDown } from 'react-icons/fa6';
import { MdSportsCricket } from 'react-icons/md';
import { BiTargetLock } from 'react-icons/bi';
import { PiClockClockwiseBold } from 'react-icons/pi';
import { GiDart, GiDiceTarget } from 'react-icons/gi';

import { KpiRing, KpiHero, KpiChip } from '../../stats/players/kpi';
import { locale, t } from '../../../utils/i18n';
import { ACCENT, GAME_COLORS } from '../../../utils/palette';

const formatNumber = (value) => new Intl.NumberFormat(locale()).format(value ?? 0);
const GREEN = ACCENT.green;
const TYPE_COLORS = GAME_COLORS;

// the chips shown before "All figures": the first row or two on a phone
const FIRST_CHIPS = 6;

/**
 * The club in numbers: rates as rings, the average and this month's games as
 * big numbers, and counts and club records as chips. Only figures with a
 * value (no rings of 0 of 0, no chips of 0 or –); the club's records only
 * when the Club records widget is not on the page too (withRecords); the
 * first chips at once, the others behind "All figures".
 */
const ClubKpisWidget = ({ widget, kpis, totals, players, withRecords = false }) => {
    const [allChips, setAllChips] = useState(false);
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

    // [count or record (0 or null: not shown), the chip]
    const chips = [
        [totals.x01, { icon: FaBullseye, label: t('X01 games'), value: formatNumber(totals.x01), color: TYPE_COLORS.x01 }],
        [totals.cricket, { icon: MdSportsCricket, label: t('Cricket games'), value: formatNumber(totals.cricket), color: TYPE_COLORS.cricket }],
        [totals.elimination, { icon: BiTargetLock, label: t('Elimination games'), value: formatNumber(totals.elimination), color: TYPE_COLORS.elimination }],
        [totals.clock, { icon: PiClockClockwiseBold, label: t('Around the Clock games'), value: formatNumber(totals.clock ?? 0), color: TYPE_COLORS.clock }],
        [totals.rules, { icon: GiDiceTarget, label: t('More games'), value: formatNumber(totals.rules ?? 0), color: TYPE_COLORS.rules }],
        [totals.running, { icon: FaPlay, label: t('Running now'), value: formatNumber(totals.running), color: GREEN }],
        [kpis.activePlayersThisMonth, { icon: FaUsers, label: t('Active this month'), value: t('{{formatNumber}} players', { formatNumber: formatNumber(kpis.activePlayersThisMonth) }), color: GREEN }],
        [kpis.num180s, { icon: FaFire, label: t('180s'), value: formatNumber(kpis.num180s), color: GREEN }],
        // the records of the club once on the page: here only without the Club records widget
        [!withRecords && kpis.highestCheckout, { icon: FaCrosshairs, label: kpis.highestCheckout ? t('Highest checkout · {{nameOf}}', { nameOf: nameOf(kpis.highestCheckout.player) }) : '', value: kpis.highestCheckout?.value, color: GREEN }],
        [!withRecords && kpis.bestLeg, { icon: FaStopwatch, label: kpis.bestLeg ? t('Best 501 leg · {{nameOf}}', { nameOf: nameOf(kpis.bestLeg.player) }) : '', value: kpis.bestLeg ? t('{{value}} darts', { value: kpis.bestLeg.value }) : null, color: GREEN }],
        [kpis.legsPlayed, { icon: FaFlagCheckered, label: t('Legs played'), value: formatNumber(kpis.legsPlayed), color: GREEN }],
        [kpis.dartsThrown, { icon: GiDart, label: t('Darts thrown'), value: formatNumber(kpis.dartsThrown), color: GREEN }],
        [kpis.longestStreak, { icon: FaCalendarCheck, label: kpis.longestStreak ? t('Longest weekly streak · {{nameOf}}', { nameOf: nameOf(kpis.longestStreak.player) }) : '', value: kpis.longestStreak ? t('{{value}} weeks', { value: kpis.longestStreak.value }) : null, color: GREEN }],
    ].filter(([shown]) => Boolean(shown)).map(([, chip]) => chip);
    const shownChips = allChips ? chips : chips.slice(0, FIRST_CHIPS);

    return (
        <Panel header={widget.title}>
            {!headline.length && !chips.length && <p className="text-faint fs-8 m-0">{t('No finished game yet: the figures start with the first one.')}</p>}
            {headline.length > 0 && <div className="kpi-headline mb-4">{headline}</div>}
            {chips.length > 0 &&
                <div className="kpi-chips">
                    {shownChips.map(chip => <KpiChip key={chip.label} {...chip} />)}
                </div>}
            {chips.length > FIRST_CHIPS &&
                <div className="d-flex justify-content-center mt-3">
                    <Button
                        type="button"
                        size="small"
                        text
                        icon={allChips ? 'pi pi-chevron-up' : 'pi pi-chevron-down'}
                        label={allChips ? t('Fewer figures') : t('All figures ({{count}})', { count: chips.length })}
                        aria-expanded={allChips}
                        onClick={() => setAllChips(!allChips)}
                    />
                </div>}
        </Panel>
    );
};

export default ClubKpisWidget;
