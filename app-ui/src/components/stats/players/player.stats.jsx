import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar } from 'primereact/avatar';
import { Button } from 'primereact/button';
import { Panel } from 'primereact/panel';
import { FaFire, FaBullseye, FaTrophy, FaStopwatch, FaFlagCheckered, FaHashtag, FaCrosshairs, FaBolt } from "react-icons/fa6";
import { GiDart } from "react-icons/gi";
import dayjs from 'dayjs';
import { DartSet } from '../../players/dart.side';
import { ShirtPicture } from '../../shirts/shirt.art';
import { useAuth } from '../../../utils/auth.context';
import { flightOf } from '../../../utils/flights';

import StatsService from '../../../services/stats.service';
import { PlayerStatsSkeleton } from '../../elements/skeletons';
import BadgeMedal from '../../badges/badge.medal';
import ShameMedal from '../../badges/shame.medal';
import PlayerStatsCharts from './player.stats.charts';
import ComparisonFilters, { FilterPanel } from './comparison.filters';
import FormBadge from './form.badge';
import FormFigures from './form.figures';
import { describeFilters } from './filter.summary';
import { KpiRing, KpiHero, KpiChip, KpiChips } from './kpi';
import PlayerLevel from '../../players/player.level';
import { averageLevelOf } from '../../../utils/average.levels';
import { useUrlFilters } from '../../../utils/use.url.state';
import { resolvePlayerImg, resolvePlayerInitials } from '../../../utils/image.utils';
import { locale, t, tn } from '../../../utils/i18n';
import CountryFlag from '../../elements/country.flag';
import { gameOf } from '../../../rules/games';
import { rulesIcon } from '../../rules/rules.icons';
import TrainingsPanel from './trainings.panel';
import FoldSection from '../../elements/fold.section';
import { formatDate } from '../../../utils/dates';
import CompareLink from '../compare/compare.link';
import { GAME_COLORS } from '../../../utils/palette';

const LATEST_BADGES = 5;

const formatNumber = (value) => new Intl.NumberFormat(locale()).format(value ?? 0);
const percent = (part, whole) => whole ? `${Math.round(part * 100 / whole)} %` : '–';
const weeks = (count) => tn(count, '{{count}} week', '{{count}} weeks');

const STREAK_FLAMES = 5;
// below this many rated games the club rating is still settling (as in app-api utils/compare.js)
const RATING_MIN_GAMES = 5;

// the profile opens with the selected club's games
const DEFAULT_FILTERS = {
    scope: 'club',
    period: 'All',
    range: null,
    lastGames: 'All',
    startingScore: 'All',
    format: 'all',
};

const formatLabel = ({ setMode, numberOfSets, legMode, numberOfLegs }) =>
    `${setMode} ${tn(numberOfSets, '{{count}} set', '{{count}} sets')} · ${legMode} ${tn(numberOfLegs, '{{count}} leg', '{{count}} legs')}`;

/**
 * What the server is asked for, from the filters above the statistics.
 */
const requestOf = (filters, formats) => {
    const [from, to] = filters.range ?? [];
    const day = (date) => date ? dayjs(date).format('YYYY-MM-DD') : undefined;
    const format = formats.find(entry => entry.value === filters.format)?.format;
    return {
        scope: filters.scope,
        period: filters.period,
        ...(filters.period === 'Custom' && { from: day(from), to: day(to ?? from) }),
        ...(filters.lastGames !== 'All' && { lastGames: filters.lastGames }),
        ...(filters.startingScore !== 'All' && { startingScore: filters.startingScore }),
        ...format,
    };
};

const isFiltered = (filters) => Object.entries(DEFAULT_FILTERS).some(([key, value]) => key !== 'range' && filters[key] !== value);

/**
 * The weekly streak as five flames: one lit per week in a row, the rest grey
 * until they are reached. From five weeks on all five burn.
 */
const StreakFlames = ({ weeks: count }) => (
    <span className="streak-flames" aria-hidden="true">
        {Array.from({ length: STREAK_FLAMES }, (_, index) => (
            <FaFire key={index} className={index < count ? 'is-lit' : ''} />
        ))}
    </span>
);

// the colours of the game type tags
const COLORS = GAME_COLORS;

// a part further down the profile page: the badge collection or the Hall of Shame
const scrollTo = (id) => (event) => {
    const target = document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.history.replaceState(null, '', `#${id}`);
};
const scrollToBadges = scrollTo('badges');
const scrollToShame = scrollTo('hall-of-shame');
const scrollToRating = scrollTo('rating');

/**
 * The club rating as a fact of the header: the rating with the place on the
 * club's board, or that it is still settling. It always counts the club's
 * games, which a hint says when the page shows all clubs.
 */
const ratingFact = (rating, allClubs) => {
    if (!rating) return '–';
    const value = rating.provisional
        ? t('still settling ({{games}} of {{min}} games)', { games: rating.games, min: RATING_MIN_GAMES })
        : <a href="#rating" onClick={scrollToRating}>{rating.rank ? `${formatNumber(rating.rating)} · ${t('{{rank}} of {{count}}', { rank: rating.rank, count: rating.of })}` : formatNumber(rating.rating)}</a>;
    return (
        <>
            {value}
            {allClubs && <span className="d-block text-faint fs-9 fw-normal">{t("The club rating always counts this club's games.")}</span>}
        </>
    );
};

/**
 * A player's profile: who they are, how they are doing (games, wins, streak,
 * badges) and their detailed statistics, filtered by clubs, period, last games
 * and X01 starting score and format. Level, badges and streak always count
 * everything. "afterFigures" is shown between the key figures and the charts.
 */
const PlayerStats = ({ player, isOwn = false, afterFigures = null, afterFiguresTitle = t('Latest games') }) => {
    // the club shirt is the one of the club the profile is seen in
    const { activeClub } = useAuth();
    const [stats, setStats] = useState(null);
    const [badges, setBadges] = useState(null);
    // the filters live in the address: back from a game, the statistics are filtered as they were
    const [filters, setFilters] = useUrlFilters(DEFAULT_FILTERS);
    // reloading for other filters keeps the page and dims it
    const [refreshing, setRefreshing] = useState(false);

    // the X01 formats the player has played, from the last answer
    const formats = (stats?.filterOptions?.formats ?? []).map(format => ({ label: formatLabel(format), value: formatLabel(format), format }));
    const playsInSeveralClubs = (player.clubs?.length ?? 0) > 1;
    // a date range only counts once its first day is chosen
    const request = requestOf(filters, formats);
    const requestKey = filters.period === 'Custom' && !filters.range?.[0] ? null : JSON.stringify(request);

    useEffect(() => {
        StatsService.loadPlayerBadges(player.id).then(setBadges).catch(() => setBadges(null));
    }, [player.id]);

    // the form: the latest X01 games in this club against the ones before, whatever the filters
    const [form, setForm] = useState(null);
    useEffect(() => {
        StatsService.loadPlayersForm([player.id]).then(forms => setForm(forms?.[player.id] ?? null)).catch(() => setForm(null));
    }, [player.id]);

    useEffect(() => {
        if (requestKey === null) return undefined;
        let cancelled = false;
        setRefreshing(true);
        StatsService.loadPlayerStats(player.id, JSON.parse(requestKey))
            .catch(() => ({}))
            .then(loaded => {
                if (cancelled) return;
                setStats(loaded);
                setRefreshing(false);
            });
        return () => { cancelled = true; };
    }, [player.id, requestKey]);

    if (!stats) return <PlayerStatsSkeleton />;

    const { playedGames = {}, wonGames = {}, avg = {}, checkouts = {}, throwedDarts = {}, throwedPoints = {} } = stats;
    const games = playedGames.total ?? 0;
    const wins = wonGames.total ?? 0;
    const kpis = stats.kpis ?? {};
    const streak = badges?.weekStreak ?? { current: 0, best: 0 };
    const shame = badges?.shame ?? [];
    const heldShame = shame.filter(badge => badge.active);
    const latestBadges = (badges?.badges ?? [])
        .filter(badge => badge.earned)
        .sort((a, b) => new Date(b.earned.earnedAt) - new Date(a.earned.earnedAt))
        .slice(0, LATEST_BADGES);

    // the facts with something to say: no "–", no "0 weeks" (a fact without a value is left out)
    const facts = [
        player.createdAt && [t('Member since'), formatDate(player.createdAt)],
        [t('Games played'), formatNumber(games)],
        games > 0 && [t('Wins'), `${formatNumber(wins)} (${percent(wins, games)})`],
        streak.best > 0 && [t('Weekly streak'), (
            <span key="streak" className="d-inline-flex align-items-center gap-2">
                <StreakFlames weeks={streak.current} />
                {streak.current > 0 ? weeks(streak.current) : t('None right now')}
            </span>
        )],
        streak.best > 0 && [t('Best streak'), weeks(streak.best)],
        badges && [t('Badges'), <a key="badges" href="#badges" onClick={scrollToBadges}>{badges.earnedCount}{' '}{t('of')}{' '}{badges.total}</a>],
        stats.rating && [t('Club rating'), ratingFact(stats.rating, filters.scope === 'all')],
    ].filter(Boolean);

    const x01 = kpis.x01 ?? {};
    const cricket = kpis.cricket ?? {};
    const elimination = kpis.elimination ?? {};
    const clock = kpis.clock ?? {};
    // Shanghai, Killer, … and Bob's 27, 121 Checkout, … : per kind
    const rulesGames = Object.entries(kpis.rules ?? {}).filter(([kind]) => gameOf(kind));
    const twoDigits = (value) => value == null ? null : value.toFixed(2);
    // Cricket, Elimination, Around the Clock and More games: only those played, side by side,
    // three in a row or two by two, so none is left alone
    const otherGames = [playedGames.cricket > 0, elimination.games > 0, clock.games > 0, rulesGames.length > 0].filter(Boolean).length;
    const gameColumn = { 1: 'col-12', 2: 'col-12 col-xl-6', 3: 'col-12 col-xl-4' }[otherGames] ?? 'col-12 col-xl-6';
    // what the block of the games holds, named while it is folded
    const gameTitles = [
        form?.figures?.recent?.games > 0 && t('Current form'), playedGames.x01 > 0 && t('X01'), playedGames.cricket > 0 && t('Cricket'),
        elimination.games > 0 && t('Elimination'), clock.games > 0 && t('Around the Clock'), rulesGames.length > 0 && t('More games'),
    ].filter(Boolean);

    return (
        <>
            <header className="hero-header player-hero rounded-2 p-4 mb-4 d-flex flex-wrap align-items-start gap-4">
                <Avatar
                    label={resolvePlayerInitials(player.firstname, player.lastname)}
                    image={resolvePlayerImg(player.profileImg)}
                    shape="circle"
                    className="avatar-xl bg-surface-high"
                />
                <div className="player-hero-name d-flex flex-column gap-3" style={{ minWidth: 0, flex: '1 1 20rem' }}>
                    <div>
                        <h1 className="fs-2 fw-semibold text-default m-0 text-break">
                            {player.nickname}
                            {/* the flag goes with the smaller "(you)", centred on it */}
                            {(player.country || isOwn) && (
                                <span className="player-name-extras text-faint fs-5 fw-normal">
                                    <CountryFlag code={player.country} />
                                    {isOwn && <span>{t('(you)')}</span>}
                                </span>
                            )}
                        </h1>
                        <span className="text-subtle">{player.firstname} {player.lastname}</span>
                    </div>
                    <PlayerLevel level={stats.level} />
                    {!isOwn && <CompareLink vs={player.id} label={t('Compare with you')} className="align-self-start fs-8" />}
                    {/* the look back at the year, all year long (in the menu only in December and January) */}
                    {isOwn && <Link to="/year" className="align-self-start fs-8"><i className="pi pi-star me-1" aria-hidden="true" />{t('Your year in darts')}</Link>}
                </div>
                {/* the facts in one row across the header: on a wide screen under the picture, shirt, darts
                    and badges (order), on a phone right under the name, before the shirt and darts */}
                <dl className="hero-facts d-flex flex-wrap column-gap-5 row-gap-2 m-0 w-100 order-xl-1">
                    {facts.map(([label, value]) => (
                        <div key={label}>
                            <dt className="text-faint fs-8 fw-normal">{label}</dt>
                            <dd className="text-default fw-semibold m-0 tabular-nums">{value}</dd>
                        </div>
                    ))}
                </dl>
                {/* the shirt they play in: the club's, or from Pro on one of their own */}
                {player.shirt &&
                    <div className="player-hero-shirt d-flex flex-column gap-2">
                        <span className="text-faint fs-8">{isOwn ? t('Your shirt') : t('Their shirt')}</span>
                        <ShirtPicture {...player.shirt} nickname={player.nickname} club={activeClub} uid={`hero-shirt-${player.id}`} />
                    </div>}
                {/* the darts they throw with */}
                <div className="player-hero-dart d-flex flex-column gap-2">
                    <span className="text-faint fs-8">{isOwn ? t('Your darts') : t('Their darts')}</span>
                    <DartSet {...flightOf(player)} />
                </div>
                {(latestBadges.length > 0 || shame.length > 0) &&
                    <div className="player-hero-badges d-flex flex-column gap-3">
                        {latestBadges.length > 0 &&
                            <div className="d-flex flex-column gap-2">
                                <span className="text-faint fs-8">{t('Latest badges')}</span>
                                <a href="#badges" onClick={scrollToBadges} className="d-flex gap-2" aria-label={t('All badges of {{nickname}}', { nickname: player.nickname })}>
                                    {latestBadges.map(badge => <BadgeMedal key={badge.id} badge={badge} size="sm" />)}
                                </a>
                            </div>
                        }
                        {/* the badges nobody wants, held right now; only where the club has a Hall of Shame for this player */}
                        {shame.length > 0 &&
                            <div className="d-flex flex-column gap-2">
                                <span className="text-faint fs-8">{t('Hall of Shame')}</span>
                                <a href="#hall-of-shame" onClick={scrollToShame} className="d-flex align-items-center gap-2" aria-label={t('Hall of Shame of {{nickname}}', { nickname: player.nickname })}>
                                    {heldShame.length > 0
                                        ? heldShame.map(badge => <ShameMedal key={badge.id} badge={badge} size="sm" />)
                                        : <span className="fs-7 fw-semibold">{t('Clean slate')}</span>}
                                </a>
                            </div>
                        }
                    </div>
                }
                <div className="w-100 order-xl-2">
                    <FilterPanel {...describeFilters(filters, DEFAULT_FILTERS, { formats, withType: false, withOthers: false, withScope: true })}>
                        <ComparisonFilters
                            filters={filters}
                            onChange={setFilters}
                            formats={formats}
                            withType={false}
                            withOthers={false}
                            withScope
                            scopeHint={playsInSeveralClubs ? null : t('{{nickname}} plays only in this club, so both show the same games.', { nickname: player.nickname })}
                            lastGamesLabel={t('Last games')}
                        />
                    </FilterPanel>
                </div>
            </header>

            {games === 0
                ? (
                    <div className="d-flex flex-column gap-4">
                        <p className="text-subtle m-0">
                            {isFiltered(filters)
                                ? <>{t('No finished games match these filters.')}{' '}<Button label={t('Show all games')} link className="p-0 align-baseline" onClick={() => setFilters(DEFAULT_FILTERS)} /></>
                                : t('{{nickname}} has not finished a game yet. Statistics appear here after the first game.', { nickname: player.nickname })}
                        </p>
                        {afterFigures}
                    </div>
                )
                : (
                    <div className={`d-flex flex-column gap-4 ${refreshing ? 'is-refreshing' : ''}`}>
                        {/* the blocks fold, the same on every player's page (kept on this device), so it gets as short as wanted */}
                        <FoldSection id="stats.games" title={t('Games')} hint={gameTitles.join(' · ')} defaultOpen className="stats-block">
                        <div className="d-flex flex-column gap-4">
                        {form?.figures?.recent?.games > 0 &&
                            <Panel header={t('Current form')}>
                                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
                                    <span className="text-subtle fs-7">
                                        {t('The last')}{' '}{form.figures.recent.games}{' '}{t('X01 games in this club')}{form.figures.previous ? t(', against the {{games}} before', { games: form.figures.previous.games }) : ''}.
                                    </span>
                                    <FormBadge form={form} color={COLORS.x01} />
                                </div>
                                <FormFigures form={form} />
                            </Panel>
                        }
                        {playedGames.x01 > 0 &&
                            <Panel header={t('X01')}>
                                <div className="kpi-headline mb-4">
                                    <KpiRing label={t('Win rate')} part={wonGames.x01} whole={playedGames.x01} color={COLORS.x01} detail={t('{{formatNumber}} of {{formatNumber2}} games', { formatNumber: formatNumber(wonGames.x01), formatNumber2: formatNumber(playedGames.x01) })} />
                                    <KpiHero
                                        label={t('3-dart average')}
                                        value={avg.overallX01}
                                        color={COLORS.x01}
                                        detail={averageLevelOf(avg.overallX01) && avg.overallX01 > 0 && (
                                            <span style={{ color: averageLevelOf(avg.overallX01).color, fontWeight: 700 }}>{averageLevelOf(avg.overallX01).name}</span>
                                        )}
                                    />
                                    <KpiHero label={t('First 9 average')} value={x01.firstNineAverage} color={COLORS.x01} />
                                    <KpiRing label={t('Checkout rate')} part={checkouts.hit} whole={checkouts.total} color={COLORS.x01} detail={t('{{formatNumber}} of {{formatNumber2}} attempts', { formatNumber: formatNumber(checkouts.hit), formatNumber2: formatNumber(checkouts.total) })} />
                                </div>
                                {/* the game in figures, the most telling first; the score ranges under All figures
                                    (the chart of the score ranges below has them all) */}
                                <KpiChips chips={[
                                    { icon: FaFire, label: t('180s'), value: formatNumber(stats.num180s), color: COLORS.x01 },
                                    { icon: FaCrosshairs, label: t('Highest checkout'), value: checkouts.highest || null, color: COLORS.x01 },
                                    { icon: FaStopwatch, label: t('Best 501 leg'), value: x01.bestLeg ? t('{{bestLeg}} darts', { bestLeg: x01.bestLeg }) : null, color: COLORS.x01 },
                                    { icon: GiDart, label: t('Darts per leg'), value: avg.dartsPerLegX01 || null, color: COLORS.x01 },
                                    { icon: FaFlagCheckered, label: t('Legs won'), value: formatNumber(x01.legsWon), color: COLORS.x01 },
                                    { icon: FaBullseye, label: t('Darts thrown'), value: formatNumber(throwedDarts.x01), color: COLORS.x01 },
                                    { icon: FaBolt, label: '160+', value: formatNumber(stats.num160plus), color: COLORS.x01 },
                                    { icon: FaBolt, label: '140+', value: formatNumber(stats.num140plus), color: COLORS.x01 },
                                    { icon: FaHashtag, label: '120+', value: formatNumber(stats.num120plus), color: COLORS.x01 },
                                    { icon: FaHashtag, label: '100+', value: formatNumber(stats.num100plus), color: COLORS.x01 },
                                    { icon: FaTrophy, label: t('Points scored'), value: formatNumber(throwedPoints.x01), color: COLORS.x01 },
                                ]} />
                            </Panel>
                        }
                        <div className="row g-4">
                            {playedGames.cricket > 0 &&
                            <div className={gameColumn}>
                                <Panel header={t('Cricket')} className="h-100">
                                    <div className="kpi-headline mb-4">
                                        <KpiRing label={t('Win rate')} part={wonGames.cricket} whole={playedGames.cricket} color={COLORS.cricket} detail={t('{{formatNumber}} of {{formatNumber2}} games', { formatNumber: formatNumber(wonGames.cricket), formatNumber2: formatNumber(playedGames.cricket) })} />
                                        <KpiHero label={t('Marks per round')} value={twoDigits(cricket.marksPerRound)} color={COLORS.cricket} />
                                    </div>
                                    <KpiChips chips={[
                                        { icon: FaFire, label: t('Best game'), value: twoDigits(cricket.bestMarksPerRound), color: COLORS.cricket },
                                        { icon: FaTrophy, label: t('Points per game'), value: cricket.averagePoints, color: COLORS.cricket },
                                    ]} />
                                </Panel>
                            </div>}
                            {elimination.games > 0 &&
                            <div className={gameColumn}>
                                <Panel header={t('Elimination')} className="h-100">
                                    <div className="kpi-headline mb-4">
                                        <KpiRing label={t('Win rate')} part={elimination.wins} whole={elimination.games} color={COLORS.elimination} detail={t('{{formatNumber}} of {{formatNumber2}} games', { formatNumber: formatNumber(elimination.wins), formatNumber2: formatNumber(elimination.games) })} />
                                        <KpiHero label={t('Average per visit')} value={elimination.averageVisit} color={COLORS.elimination} />
                                    </div>
                                    <KpiChips chips={[
                                        { icon: FaFire, label: t('Best visit'), value: elimination.bestVisit, color: COLORS.elimination },
                                        { icon: FaBullseye, label: t('Darts thrown'), value: formatNumber(elimination.dartsThrown), color: COLORS.elimination },
                                    ]} />
                                </Panel>
                            </div>}
                            {clock.games > 0 &&
                            <div className={gameColumn}>
                                <Panel header={t('Around the Clock')} className="h-100">
                                    <div className="kpi-headline mb-4">
                                        <KpiRing label={t('Win rate')} part={clock.wins} whole={clock.games} color={COLORS.clock} detail={t('{{formatNumber}} of {{formatNumber2}} games', { formatNumber: formatNumber(clock.wins), formatNumber2: formatNumber(clock.games) })} />
                                        <KpiHero label={t('Hit rate')} value={clock.hitRate == null ? null : `${clock.hitRate} %`} color={COLORS.clock} />
                                    </div>
                                    <KpiChips chips={[
                                        { icon: FaStopwatch, label: t('Fewest darts'), value: clock.fewestDarts ? t('{{fewestDarts}} darts', { fewestDarts: clock.fewestDarts }) : null, color: COLORS.clock },
                                        { icon: GiDart, label: t('Darts per game'), value: clock.averageDarts, color: COLORS.clock },
                                        { icon: FaBullseye, label: t('Darts thrown'), value: formatNumber(clock.dartsThrown), color: COLORS.clock },
                                    ]} />
                                </Panel>
                            </div>}
                            {rulesGames.length > 0 &&
                                <div className={gameColumn}>
                                    <Panel header={t('More games')} className="h-100">
                                        <div className="kpi-headline mb-4">
                                            <KpiRing label={t('Win rate')} part={wonGames.rules ?? 0} whole={playedGames.rules ?? 0} color={COLORS.rules} detail={t('{{formatNumber}} of {{formatNumber2}} games', { formatNumber: formatNumber(wonGames.rules ?? 0), formatNumber2: formatNumber(playedGames.rules ?? 0) })} />
                                        </div>
                                        <div className="kpi-chips">
                                            {rulesGames.map(([kind, entry]) => (
                                                <KpiChip key={kind} icon={rulesIcon(kind)} label={gameOf(kind).title} value={t('{{wins}} of {{games}} won', { wins: entry.wins, games: entry.games })} color={COLORS.rules} />
                                            ))}
                                        </div>
                                    </Panel>
                                </div>
                            }
                        </div>
                        </div>
                        </FoldSection>
                        {stats.trainingSummary?.total > 0 &&
                            <FoldSection id="stats.training" title={t('Training')} hint={t('The trainings: results, bests and how often')} defaultOpen className="stats-block">
                                <TrainingsPanel summary={stats.trainingSummary} playerId={player.id} />
                            </FoldSection>
                        }
                        {afterFigures &&
                            <FoldSection id="stats.latest" title={afterFiguresTitle} hint={afterFiguresTitle} defaultOpen className="stats-block">
                                {afterFigures}
                            </FoldSection>
                        }
                        <FoldSection id="stats.charts" title={t('Charts')} hint={t('Average over time, form, rating, scoring and finishing, where the darts land, doubles and more')} defaultOpen className="stats-block">
                            <PlayerStatsCharts playerStats={stats} players={[player]} />
                        </FoldSection>
                    </div>
                )
            }
        </>
    );
};

export default PlayerStats;
