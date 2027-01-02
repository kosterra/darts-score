import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { Message } from 'primereact/message';
import { Panel } from 'primereact/panel';
import { Toast } from 'primereact/toast';
import { FaArrowTrendUp, FaBullseye, FaCalendarCheck, FaCalendarDay, FaCalendarDays, FaChartLine, FaCrosshairs, FaFire, FaFish, FaGem, FaHashtag, FaSpoon, FaTrophy } from 'react-icons/fa6';
import { MdSportsCricket } from 'react-icons/md';
import { BiTargetLock } from 'react-icons/bi';
import { PiClockClockwiseBold } from 'react-icons/pi';

import StatsService from '../../services/stats.service';
import { useAuth } from '../../utils/auth.context';
import { locale, t, tn } from '../../utils/i18n';
import { shareCard } from '../../utils/share.card';
import { KpiChip, KpiChips, KpiHero } from '../stats/players/kpi';
import GameTypeIcon from '../elements/game.type.icon';
import { rulesIcon } from '../rules/rules.icons';
import { gameTitle, trainingIcon, trainingTitle } from '../admin/kind.titles';
import YearChange from './year.change';
import { Avatar } from 'primereact/avatar';
import { resolvePlayerImg, resolvePlayerInitials } from '../../utils/image.utils';
import { Lines } from '../elements/skeletons';
import { ACCENT, GAME_COLORS } from '../../utils/palette';
import usePageTitle from '../../utils/use.page.title';
import UpLink from '../elements/up.link';
import { defaultYear } from '../../utils/year.in.darts';

const monthName = (month) => new Intl.DateTimeFormat(locale(), { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, month - 1, 15)));
// a day of the year as "14 November" (the year is the page's), so it wraps in a narrow chip
const dayName = (day) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
const number = (value, digits = 0) => (value == null ? '–' : new Intl.NumberFormat(locale(), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value));

// the awards of the year, as those of a darts evening: the icon of the same figure, the cup in gold
const AWARDS = {
    champion: { icon: FaTrophy, gold: true, title: t('Champion of the year'), value: (value) => tn(value, '{{count}} win', '{{count}} wins') },
    mostGames: { icon: FaHashtag, title: t('Most games played'), value: (value) => tn(value, '{{count}} game', '{{count}} games') },
    average: { icon: FaChartLine, title: t('Best average'), value: (value) => number(value, 2) },
    oneEighties: { icon: FaFire, title: t('Most 180s'), value: (value) => tn(value, '{{count}} × 180', '{{count}} × 180') },
    checkout: { icon: FaCrosshairs, title: t('Highest checkout'), value: (value) => String(value) },
    clubNights: { icon: FaCalendarCheck, title: t('Most club nights'), value: (value) => tn(value, '{{count}} night', '{{count}} nights') },
    improved: { icon: FaArrowTrendUp, title: t('Most improved'), value: (value) => t('+{{value}} average', { value: number(value, 1) }) },
    woodenSpoon: { icon: FaSpoon, title: t('Wooden spoon'), value: (value) => tn(value, '{{count}} win', '{{count}} wins') },
};
const TYPE_ICONS = { x01: FaBullseye, cricket: MdSportsCricket, elimination: BiTargetLock, clock: PiClockClockwiseBold };

/**
 * "The club's year": what the club played in a year, and its awards — the
 * champion, the most games, the best average, the most 180s, the highest
 * checkout, the most club nights and the wooden spoon — with a picture of
 * it to share. For the look back each December, and any year after it.
 */
const ClubYearPage = () => {
    const [params, setParams] = useSearchParams();
    const { activeClub } = useAuth();
    const year = Number(params.get('year')) || defaultYear();
    const [review, setReview] = useState(null);
    const [error, setError] = useState('');
    const [sharing, setSharing] = useState(false);
    const toast = useRef(null);
    usePageTitle(t('The club\'s year {{year}}', { year }));

    useEffect(() => {
        setReview(null);
        StatsService.loadClubYear(year).then(setReview).catch(err => setError(err.message));
    }, [year, activeClub?.id]);

    if (error) return <div className="container-fluid p-4"><Message severity="error" text={error} /></div>;
    if (!review) return <div className="container-fluid p-4"><Lines count={8} /></div>;

    const nothing = review.games.total === 0;
    const previous = review.previous;
    // the facts, each against the year before where there is one
    const facts = [
        [t('Games'), number(review.games.total), previous?.games],
        [t('Players'), number(review.players), previous?.players],
        [t('Days at the board'), number(review.days), previous?.days],
        ...(review.clubNights ? [[t('Club nights'), number(review.clubNights)]] : []),
        ...(review.oneEighties ? [[t('180s'), number(review.oneEighties), previous?.oneEighties]] : []),
    ];
    const raw = { [t('Games')]: review.games.total, [t('Players')]: review.players, [t('Days at the board')]: review.days, [t('180s')]: review.oneEighties };
    const trainings = review.trainings;
    const moments = review.moments ?? {};

    const share = async () => {
        setSharing(true);
        try {
            // the four awards of the board as tiles: who holds it, the award and its figure under it
            const figures = review.awards.filter(award => ['champion', 'average', 'oneEighties', 'checkout'].includes(award.id))
                .map(award => ({ value: award.player.nickname, label: `${AWARDS[award.id].title} · ${AWARDS[award.id].value(award.value)}` }));
            const result = await shareCard({
                eyebrow: t('The club\'s year {{year}}', { year: review.year }),
                title: review.club.name,
                subtitle: [tn(review.players, '{{count}} player', '{{count}} players'), tn(review.days, '{{count}} day at the board', '{{count}} days at the board')].join(' · '),
                hero: { value: number(review.games.total), label: tn(review.games.total, 'game played', 'games played') },
                figures,
            }, { filename: `legmate-${review.year}-${review.club.name}.png`, text: t('The club\'s year {{year}}', { year: review.year }), gold: true });
            if (result === 'saved') toast.current?.show({ severity: 'success', summary: t('The club\'s year {{year}}', { year: review.year }), detail: t('The picture is saved.'), life: 3000 });
        } finally {
            setSharing(false);
        }
    };

    return (
        <div className="container-fluid p-4">
            <Toast ref={toast} position="bottom-right" />
            <div className="d-flex flex-column gap-4">
                <UpLink to="/club" label={t('My club')} />
                <header className="dashboard-header hero-header rounded-2 p-4 d-flex flex-wrap justify-content-between align-items-start gap-3">
                    <div className="d-flex flex-column gap-3 min-w-0">
                        <div className="d-flex flex-column gap-1">
                            <h1 className="fs-2 fw-semibold text-default m-0">{t('The club\'s year {{year}}', { year: review.year })}</h1>
                            <span className="text-subtle">{review.club.name}</span>
                        </div>
                        {!nothing &&
                            <dl className="hero-facts d-flex flex-wrap column-gap-5 row-gap-2 m-0">
                                {facts.map(([label, value, before]) => (
                                    <div key={label}>
                                        <dt className="text-faint fs-8 fw-normal">{label}</dt>
                                        <dd className="text-default fw-semibold m-0 tabular-nums">{value}</dd>
                                        <YearChange now={raw[label]} before={before} year={previous?.year} />
                                    </div>
                                ))}
                            </dl>}
                    </div>
                    <div className="d-flex flex-wrap align-items-center gap-2">
                        {review.years.length > 1 &&
                            <Dropdown value={review.year} options={review.years.map(entry => ({ label: String(entry), value: entry }))} onChange={(event) => setParams({ year: event.value })} aria-label={t('Year')} className="beside-buttons" />}
                        {!nothing && <Button label={t('Share')} icon="pi pi-share-alt" size="small" loading={sharing} onClick={share} />}
                    </div>
                </header>

                {nothing
                    ? <p className="text-subtle m-0">{t('No finished game in {{year}} yet.', { year: review.year })}</p>
                    : (
                        // the awards over the full width, four in a row; then highlights and moments, trainings and games side by side
                        <div className="row g-4">
                            <div className="col-12">
                                <Panel header={t('Awards of the year')} className="h-100">
                                    {review.awards.length
                                        ? (
                                            <div className="kpi-chips kpi-chips-wide kpi-chips-fours">
                                                {review.awards.map(award => {
                                                    const words = AWARDS[award.id];
                                                    if (!words) return null;
                                                    return <KpiChip key={award.id} icon={words.icon} value={words.value(award.value)} label={words.title} detail={<Link to={`/players/${award.player.id}`}>{award.player.nickname}</Link>} color={words.gold ? ACCENT.gold : ACCENT.green} />;
                                                })}
                                            </div>
                                        )
                                        : <p className="text-subtle fs-7 m-0">{t('The awards go to the club\'s members for the club\'s own games; none of them played one yet.')}</p>}
                                </Panel>
                            </div>
                            <div className="col-12 col-xl-6">
                                <Panel header={t('Highlights')} className="h-100">
                                    <div className="d-flex flex-column gap-3">
                                        <KpiChips first={8} chips={[
                                            { icon: FaCalendarDays, label: t('The busiest month'), value: review.busiestMonth && <span className="text-capitalize">{monthName(review.busiestMonth.month)}</span>, detail: review.busiestMonth && tn(review.busiestMonth.games, '{{count}} game', '{{count}} games'), color: ACCENT.green },
                                            { icon: FaCalendarDay, label: t('The busiest day'), value: review.busiestDay && dayName(review.busiestDay.day), detail: review.busiestDay && tn(review.busiestDay.games, '{{count}} game', '{{count}} games'), color: ACCENT.green },
                                        ]} />
                                        {/* the two members who played each other most: each with the picture and their wins, face to face */}
                                        {review.rivalry &&
                                            <div className="year-rivalry">
                                                <span className="text-subtle fs-8">{t('The rivalry of the year')} · {tn(review.rivalry.games, '{{count}} game', '{{count}} games')}</span>
                                                <div className="year-rivalry-sides">
                                                    {review.rivalry.players.flatMap((player, index) => [
                                                        index > 0 && <span key="dash" className="year-rivalry-dash" aria-hidden="true">–</span>,
                                                        <Link key={player.id} to={`/players/${player.id}`} className={`year-rivalry-side ${index ? 'is-right' : ''}`}>
                                                            <Avatar label={player.profileImg ? undefined : resolvePlayerInitials(player.firstname || player.nickname, player.lastname)} image={resolvePlayerImg(player.profileImg)} shape="circle" className="avatar-md bg-surface-high" />
                                                            <span className="text-default fw-semibold text-truncate">{player.nickname}</span>
                                                            <span className="year-rivalry-wins tabular-nums">{player.wins}</span>
                                                        </Link>,
                                                    ])}
                                                </div>
                                            </div>}
                                    </div>
                                </Panel>
                            </div>
                            <div className="col-12 col-xl-6">
                                <Panel header={t('Moments')} className="h-100">
                                    {[moments.nineDarters, moments.bigFish, moments.tonPlusFinishes, moments.bullFinishes, moments.highestCheckout].some(Boolean)
                                        ? <KpiChips first={8} chips={[
                                            { icon: FaGem, label: t('Nine-darters'), value: moments.nineDarters, color: ACCENT.gold },
                                            { icon: FaFish, label: t('Big Fish (170)'), value: moments.bigFish, color: ACCENT.gold },
                                            { icon: FaCrosshairs, label: t('Highest checkout'), value: moments.highestCheckout, color: ACCENT.green },
                                            { icon: FaCrosshairs, label: t('100+ finishes'), value: moments.tonPlusFinishes, color: ACCENT.green },
                                            { icon: FaBullseye, label: t('Bull finishes'), value: moments.bullFinishes, color: ACCENT.green },
                                        ]} />
                                        : <p className="text-subtle fs-7 m-0">{t('No nine-darter or big finish yet this year.')}</p>}
                                </Panel>
                            </div>
                            <div className="col-12 col-xl-6">
                                <Panel header={t('Trainings')} className="h-100">
                                    {trainings?.total
                                        ? (
                                            <div className="d-flex flex-column gap-4">
                                                <div className="kpi-headline">
                                                    <KpiHero label={tn(trainings.total, 'training', 'trainings')} value={number(trainings.total)} detail={<YearChange now={trainings.total} before={previous?.trainings} year={previous?.year} />} color={ACCENT.green} />
                                                    <KpiHero label={t('Players training')} value={number(trainings.players)} color={ACCENT.green} />
                                                    <KpiHero label={t('Club records broken')} value={number(trainings.records ?? 0)} color={ACCENT.gold} />
                                                </div>
                                                {trainings.mostTrained &&
                                                    <div className="year-trainings-row">
                                                        <span className="stats-section-title">{t('Trained most')}</span>
                                                        <Link to={`/training/${trainings.mostTrained.kind}`} className="year-training">
                                                            <GameTypeIcon type={trainingIcon(trainings.mostTrained.kind)} />
                                                            <span className="text-default fw-semibold">{trainingTitle(trainings.mostTrained.kind)}</span>
                                                            <span className="text-faint fs-8 ms-auto text-nowrap">{tn(trainings.mostTrained.count, '{{count}} time', '{{count}} times')}</span>
                                                        </Link>
                                                    </div>}
                                            </div>
                                        )
                                        : <p className="text-subtle fs-7 m-0">{t('No training in {{year}}.', { year: review.year })}</p>}
                                </Panel>
                            </div>
                            <div className="col-12 col-xl-6">
                                <Panel header={t('Games')} className="h-100">
                                    <div className="kpi-chips">
                                        {Object.entries(review.games.byType).sort((a, b) => b[1] - a[1]).map(([kind, count]) => (
                                            <KpiChip key={kind} icon={TYPE_ICONS[kind] ?? rulesIcon(kind)} label={gameTitle(kind)} value={number(count)} color={GAME_COLORS[kind] ?? GAME_COLORS.rules ?? ACCENT.green} />
                                        ))}
                                    </div>
                                </Panel>
                            </div>
                        </div>
                    )}
            </div>
        </div>
    );
};

export default ClubYearPage;
