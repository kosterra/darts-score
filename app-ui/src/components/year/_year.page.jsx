import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { Message } from 'primereact/message';
import { Panel } from 'primereact/panel';
import { Toast } from 'primereact/toast';

import StatsService from '../../services/stats.service';
import { useAuth } from '../../utils/auth.context';
import { playerInClub, useMyPlayers } from '../../utils/use.my.players';
import { locale, t, tn } from '../../utils/i18n';
import { formatDate } from '../../utils/dates';
import { shareCard } from '../../utils/share.card';
import { KpiChip, KpiChips, KpiHero } from '../stats/players/kpi';
import { FaBolt, FaBullseye, FaCalendarDay, FaCalendarDays, FaCalendarWeek, FaCrosshairs, FaFire, FaFish, FaGem, FaHashtag, FaPercent, FaStopwatch, FaTrophy, } from 'react-icons/fa6';
import { MdSportsCricket } from 'react-icons/md';
import { BiTargetLock } from 'react-icons/bi';
import { PiClockClockwiseBold } from 'react-icons/pi';
import { rulesIcon } from '../rules/rules.icons';
import BadgeMedal from '../badges/badge.medal';
import { gameTitle } from '../admin/kind.titles';
import { Lines } from '../elements/skeletons';
import { ACCENT, GAME_COLORS } from '../../utils/palette';
import usePageTitle from '../../utils/use.page.title';
import UpLink from '../elements/up.link';
import { defaultYear } from '../../utils/year.in.darts';
import PlayLevelTag from '../elements/play.level.tag';
import YearChange from './year.change';
import { yearChangeText } from '../../utils/year.change.text';
import { averageLevelByKey } from '../../utils/average.levels';
import { trainingIcon, trainingTitle } from '../admin/kind.titles';
import { Avatar } from 'primereact/avatar';
import GameTypeIcon from '../elements/game.type.icon';
import StreakFlames from '../elements/streak.flames';
import { resolvePlayerImg, resolvePlayerInitials } from '../../utils/image.utils';

const trainingPath = (kind) => `/training/${kind}`;

const monthName = (month) => new Intl.DateTimeFormat(locale(), { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, month - 1, 15)));
const number = (value, digits = 0) => (value == null ? '–' : new Intl.NumberFormat(locale(), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value));

/**
 * A player of one's year as a tile: the picture, the nickname over what they
 * were to one, and the games won and lost against them at the right.
 */
const YearPerson = ({ person, label }) => {
    if (!person) return null;
    return (
        <li>
            <Link to={`/players/${person.id}`} className="year-person">
                <Avatar label={person.profileImg ? undefined : resolvePlayerInitials(person.firstname || person.nickname, person.lastname)} image={resolvePlayerImg(person.profileImg)} shape="circle" className="avatar-md bg-surface-high" />
                <span className="d-flex flex-column min-w-0">
                    <span className="text-default fw-semibold text-truncate">{person.nickname}</span>
                    <span className="text-subtle fs-8">{label}</span>
                </span>
                <span className="year-person-record ms-auto">
                    <span className="tabular-nums"><span className="is-won">{person.wins}</span>–<span className="is-lost">{person.losses}</span></span>
                    <span className="text-faint fs-8">{tn(person.games, '{{count}} game', '{{count}} games')}</span>
                </span>
            </Link>
        </li>
    );
};

/**
 * "Your year in darts": a player's year at a glance, for the look back each
 * December — the games and wins, the X01 records, the busiest month, the
 * rival, the trainings and badges — and a picture of it to share. Opens on
 * the player's own (from the menu and the dashboard) or on any player.
 */
const YearPage = () => {
    const { id } = useParams();
    const [params, setParams] = useSearchParams();
    const { activeClub } = useAuth();
    const myPlayers = useMyPlayers(!id);
    const mine = playerInClub(myPlayers, activeClub?.id);
    const playerId = id ?? mine?.id;
    const year = Number(params.get('year')) || defaultYear();
    const [review, setReview] = useState(null);
    const [error, setError] = useState('');
    const [sharing, setSharing] = useState(false);
    const toast = useRef(null);
    usePageTitle(t('Year in darts {{year}}', { year }));

    useEffect(() => {
        if (!playerId) return;
        setReview(null);
        StatsService.loadYear(playerId, year).then(setReview).catch(err => setError(err.message));
    }, [playerId, year]);

    // without a player of one's own in this club there is no year of one's own
    if (!id && myPlayers && !mine) return <Navigate replace to="/" />;
    if (error) return <div className="container-fluid p-4"><Message severity="error" text={error} /></div>;
    if (!review) return <div className="container-fluid p-4"><Lines count={8} /></div>;

    const own = !id || id === mine?.id;
    const nothing = review.games.total === 0;
    const x01 = review.x01;
    const previous = review.previous;
    const training = review.training;
    // the finishes to remember and the longest runs (those at 0 left out by KpiChips)
    const moments = [
        { icon: FaGem, label: t('Nine-darters'), value: review.moments?.nineDarters, color: ACCENT.gold },
        { icon: FaFire, label: t('180s'), value: x01?.oneEighties, color: ACCENT.gold },
        { icon: FaFish, label: t('Big Fish (170)'), value: review.moments?.bigFish, color: ACCENT.gold },
        { icon: FaCrosshairs, label: t('100+ finishes'), value: review.moments?.tonPlusFinishes, color: ACCENT.green },
        { icon: FaBullseye, label: t('Bull finishes'), value: review.moments?.bullFinishes, color: ACCENT.green },
        { icon: FaBolt, label: t('Wins in a row'), value: review.streaks?.wins > 1 ? review.streaks.wins : null, detail: t('your longest streak'), color: ACCENT.green },
        { icon: FaCalendarDay, label: t('Games in one day'), value: review.streaks?.bestDay?.games > 1 ? review.streaks.bestDay.games : null, detail: review.streaks?.bestDay && formatDate(`${review.streaks.bestDay.day}T12:00:00Z`), color: ACCENT.green },
        { icon: FaFire, label: t('Best weekly streak'), value: review.streaks?.weeksInARow && tn(review.streaks.weeksInARow.weeks, '{{count}} week', '{{count}} weeks'), detail: review.streaks?.weeksInARow && <><StreakFlames weeks={review.streaks.weeksInARow.weeks} /><span className="d-block">{t('from {{date}}', { date: formatDate(`${review.streaks.weeksInARow.from}T12:00:00Z`) })}</span></>, color: ACCENT.green },
        { icon: FaCalendarWeek, label: t('Days in a row at the board'), value: review.streaks?.daysInARow?.days, detail: review.streaks?.daysInARow && t('from {{date}}', { date: formatDate(`${review.streaks.daysInARow.from}T12:00:00Z`) }), color: ACCENT.green },
    ].filter(chip => chip.value);

    const share = async () => {
        setSharing(true);
        try {
            // six figures: the wins, the X01 ones, the longest weekly streak, the trainings (the days and badges where there is none)
            // nine figures: the wins, the X01 ones, the moments and runs, the trainings and badges
            const weeksRun = review.streaks?.weeksInARow?.weeks;
            const moments = review.moments ?? {};
            const figures = [
                { value: number(review.games.wins), label: t('wins') },
                ...(x01?.average ? [{ value: number(x01.average, 1), label: t('3-dart average') }] : []),
                ...(x01?.oneEighties ? [{ value: number(x01.oneEighties), label: t('180s') }] : []),
                ...(x01?.highestCheckout ? [{ value: number(x01.highestCheckout), label: t('Highest checkout') }] : []),
                ...(x01?.checkoutRate ? [{ value: `${number(x01.checkoutRate, 1)} %`, label: t('Checkout rate') }] : []),
                ...(x01?.bestLeg ? [{ value: t('{{bestLeg}} darts', { bestLeg: x01.bestLeg }), label: t('Best 501 leg') }] : []),
                ...(moments.nineDarters ? [{ value: number(moments.nineDarters), label: t('Nine-darters') }] : []),
                ...(moments.bigFish ? [{ value: number(moments.bigFish), label: t('Big Fish (170)') }] : []),
                ...(moments.tonPlusFinishes ? [{ value: number(moments.tonPlusFinishes), label: t('100+ finishes') }] : []),
                ...(weeksRun ? [{ value: tn(weeksRun, '{{count}} week', '{{count}} weeks'), label: t('Best weekly streak') }] : []),
                ...(review.streaks?.wins > 1 ? [{ value: number(review.streaks.wins), label: t('Wins in a row') }] : []),
                ...(review.trainings ? [{ value: number(review.trainings), label: tn(review.trainings, 'training', 'trainings') }] : []),
                ...(review.badges.count ? [{ value: number(review.badges.count), label: t('badges') }] : []),
                { value: number(review.days), label: t('days at the board') },
            ].slice(0, 9);
            // the highlights of the year in words
            const facts = [
                review.busiestMonth && { label: t('The busiest month'), value: monthName(review.busiestMonth.month).replace(/^./, letter => letter.toUpperCase()) },
                review.doubles && { label: t('Your favourite double'), value: `${review.doubles.double} · ${number(review.doubles.rate, 1)} %` },
                training?.mostTrained && { label: t('Trained most'), value: trainingTitle(training.mostTrained.kind) },
                training?.clubRecords?.length ? { label: t('Club records held'), value: number(training.clubRecords.length) }
                    : training?.personalBests ? { label: t('Personal bests'), value: number(training.personalBests) } : null,
                review.streaks?.daysInARow && { label: t('Days in a row at the board'), value: number(review.streaks.daysInARow.days) },
            ].filter(Boolean).slice(0, 4);
            const change = yearChangeText(review.games.total, previous?.games, previous?.year);
            const start = averageLevelByKey(review.levels?.start);
            const end = averageLevelByKey(review.levels?.end);
            const person = (entry, label) => entry && { label, name: entry.nickname, detail: t('{{wins}} won · {{losses}} lost', { wins: entry.wins, losses: entry.losses }), image: resolvePlayerImg(entry.profileImg), initials: resolvePlayerInitials(entry.firstname || entry.nickname, entry.lastname) };
            const result = await shareCard({
                eyebrow: t('Year in darts {{year}}', { year: review.year }),
                title: review.player.nickname,
                subtitle: [activeClub?.name, tn(review.days, '{{count}} day at the board', '{{count}} days at the board')].filter(Boolean).join(' · '),
                avatar: { image: resolvePlayerImg(review.player.profileImg), initials: resolvePlayerInitials(review.player.firstname || review.player.nickname, review.player.lastname) },
                tag: start && end ? (start.key === end.key ? `≈ ${end.name}` : `≈ ${start.name} → ≈ ${end.name}`) : null,
                hero: { value: number(review.games.total), label: tn(review.games.total, 'game played', 'games played'), detail: change?.text, up: change?.up },
                figures,
                facts,
                people: [person(review.opponent, t('Rival')), person(review.beaten, t('Beaten most')), person(review.nemesis, t('Nemesis'))],
            }, { filename: `legmate-${review.year}-${review.player.nickname}.png`, text: t('My year in darts {{year}}', { year: review.year }) });
            if (result === 'saved') toast.current?.show({ severity: 'success', summary: t('Year in darts {{year}}', { year: review.year }), detail: t('The picture is saved.'), life: 3000 });
        } finally {
            setSharing(false);
        }
    };

    // the games of each type, as chips with the icon and colour of the game
    const TYPE_ICONS = { x01: FaBullseye, cricket: MdSportsCricket, elimination: BiTargetLock, clock: PiClockClockwiseBold };
    const facts = [
        ...(review.firstGameAt ? [[t('First game of the year'), formatDate(review.firstGameAt)]] : []),
        [t('Days at the board'), number(review.days)],
        [t('Trainings'), number(review.trainings)],
        [t('Badges earned'), number(review.badges.count)],
    ];

    return (
        <div className="container-fluid p-4">
            <Toast ref={toast} position="bottom-right" />
            <div className="d-flex flex-column gap-4">
                {/* up to the player's statistics; one's own year (from the dashboard's note) up to the dashboard */}
                {id ? <UpLink to={`/players/${id}`} label={review.player.nickname} /> : <UpLink to="/" label={t('Dashboard')} />}
                {/* as the header of a player's statistics: the title, then a line of facts */}
                <header className="dashboard-header hero-header rounded-2 p-4 d-flex flex-wrap justify-content-between align-items-start gap-3">
                    <div className="d-flex flex-column gap-3 min-w-0">
                        <div className="d-flex align-items-center gap-3 gap-sm-4 min-w-0">
                        <Avatar label={review.player.profileImg ? undefined : resolvePlayerInitials(review.player.firstname || review.player.nickname, review.player.lastname)} image={resolvePlayerImg(review.player.profileImg)} shape="circle" className="avatar-lg bg-surface-high year-hero-avatar" />
                        <div className="d-flex flex-column gap-1 min-w-0">
                            <h1 className="fs-2 fw-semibold text-default m-0">{own ? t('Your year in darts {{year}}', { year: review.year }) : t('Year in darts {{year}}', { year: review.year })}</h1>
                            <span className="text-subtle">{review.player.nickname}{activeClub?.name ? ` · ${activeClub.name}` : ''}</span>
                        </div>
                        </div>
                        {!nothing &&
                            <dl className="hero-facts d-flex flex-wrap column-gap-5 row-gap-2 m-0">
                                {facts.map(([label, value]) => (
                                    <div key={label}>
                                        <dt className="text-faint fs-8 fw-normal">{label}</dt>
                                        <dd className="text-default fw-semibold m-0 tabular-nums">{value}</dd>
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
                    : <>
                        <div className="row g-4">
                        <div className={x01 ? 'col-12 col-xl-6' : 'col-12'}>
                        <Panel header={t('Games')} className="h-100">
                            <div className="kpi-headline mb-4">
                                <KpiHero label={t('Games played')} value={number(review.games.total)} detail={<YearChange now={review.games.total} before={previous?.games} year={previous?.year} />} color={ACCENT.green} />
                                <KpiHero label={t('Wins')} value={number(review.games.wins)} detail={<>
                                    {review.games.together ? <span className="d-block">{t('{{percent}} % of the games with others', { percent: review.games.winRate })}</span> : null}
                                    <YearChange now={review.games.wins} before={previous?.wins} year={previous?.year} />
                                </>} color={ACCENT.green} />
                            </div>
                            <div className="kpi-chips">
                                {Object.entries(review.games.byType).sort((a, b) => b[1] - a[1]).map(([kind, count]) => (
                                    <KpiChip key={kind} icon={TYPE_ICONS[kind] ?? rulesIcon(kind)} label={gameTitle(kind)} value={number(count)} color={GAME_COLORS[kind] ?? GAME_COLORS.rules ?? ACCENT.green} />
                                ))}
                            </div>
                        </Panel>
                        </div>

                        {x01 &&
                            <div className="col-12 col-xl-6">
                            <Panel header={t('X01')} className="h-100">
                                <div className="kpi-headline mb-4">
                                    <KpiHero label={t('3-dart average')} value={number(x01.average, 1)} detail={<>
                                        <span className="d-block">{tn(x01.games, '{{count}} game', '{{count}} games')}</span>
                                        <YearChange now={x01.average} before={previous?.average} year={previous?.year} digits={1} />
                                    </>} color={GAME_COLORS.x01} />
                                    <KpiHero label={t('Best game')} value={x01.bestGame ? number(x01.bestGame.average, 1) : null} detail={x01.bestGame ? formatDate(x01.bestGame.at) : null} color={GAME_COLORS.x01} />
                                </div>
                                <div className="kpi-chips">
                                    <KpiChip icon={FaFire} label={t('180s')} value={number(x01.oneEighties)} detail={<YearChange now={x01.oneEighties} before={previous?.oneEighties} year={previous?.year} />} color={GAME_COLORS.x01} />
                                    <KpiChip icon={FaHashtag} label="100+" value={number(x01.tonPlus)} color={GAME_COLORS.x01} />
                                    <KpiChip icon={FaCrosshairs} label={t('Highest checkout')} value={x01.highestCheckout ? number(x01.highestCheckout) : null} color={GAME_COLORS.x01} />
                                    <KpiChip icon={FaStopwatch} label={t('Best 501 leg')} value={x01.bestLeg ? t('{{bestLeg}} darts', { bestLeg: x01.bestLeg }) : null} color={GAME_COLORS.x01} />
                                    <KpiChip icon={FaBullseye} label={t('Darts thrown')} value={number(x01.darts)} color={GAME_COLORS.x01} />
                                    {x01.checkoutRate != null && <KpiChip icon={FaPercent} label={t('Checkout rate')} value={`${number(x01.checkoutRate, 1)} %`} color={GAME_COLORS.x01} />}
                                </div>
                                {/* the level of the first games of the year and of the last ones */}
                                {review.levels &&
                                    <div className="year-levels">
                                        <span className="text-subtle fs-7">{t('Your level over the year')}</span>
                                        <span className="d-inline-flex align-items-center gap-2 flex-wrap">
                                            <PlayLevelTag estimate={{ level: review.levels.start }} compact title={t('The level of your first X01 games of the year')} />
                                            <i className="pi pi-arrow-right text-faint" aria-hidden="true" />
                                            <PlayLevelTag estimate={{ level: review.levels.end }} compact title={t('The level of your last X01 games of the year')} />
                                        </span>
                                    </div>}
                            </Panel>
                            </div>}
                        </div>

                        <div className="row g-4">
                        <div className="col-12 col-xl-6">
                        <Panel header={t('Highlights')} className="h-100">
                            <div className="d-flex flex-column gap-3">
                                <KpiChips first={8} chips={[
                                    { icon: FaCalendarDays, label: t('The busiest month'), value: review.busiestMonth && <span className="text-capitalize">{monthName(review.busiestMonth.month)}</span>, detail: review.busiestMonth && tn(review.busiestMonth.games, '{{count}} game', '{{count}} games'), color: ACCENT.green },
                                    { icon: FaCrosshairs, label: t('Your favourite double'), value: review.doubles?.double, detail: review.doubles && t('{{rate}} % of {{darts}} darts', { rate: number(review.doubles.rate, 1), darts: number(review.doubles.total) }), color: ACCENT.green },
                                ]} />
                                {/* the players of the year: the rival, the one beaten most, the nemesis, each with the games won and lost against them */}
                                {(review.opponent || review.beaten || review.nemesis) &&
                                    <ul className="year-people list-unstyled m-0">
                                        <YearPerson person={review.opponent} label={t('Your rival of the year')} />
                                        <YearPerson person={review.beaten} label={t('Beaten most')} />
                                        <YearPerson person={review.nemesis} label={t('Your nemesis')} />
                                    </ul>}
                            </div>
                        </Panel>
                        </div>

                        <div className="col-12 col-xl-6">
                        <Panel header={t('Moments and streaks')} className="h-100">
                            {moments.length
                                ? <KpiChips first={8} chips={moments} />
                                : <p className="text-subtle fs-7 m-0">{t('No nine-darter, 170 or streak yet this year.')}</p>}
                        </Panel>
                        </div>
                        </div>

                        <div className="row g-4">
                        <div className={review.badges.count > 0 ? 'col-12 col-xl-6' : 'col-12'}>
                        <Panel header={t('Trainings')} className="h-100">
                            {review.trainings
                                ? (
                                    <div className="d-flex flex-column gap-4">
                                        <div className="kpi-headline">
                                            <KpiHero label={tn(review.trainings, 'training', 'trainings')} value={number(review.trainings)} detail={<YearChange now={review.trainings} before={previous?.trainings} year={previous?.year} />} color={ACCENT.green} />
                                            <KpiHero label={t('Personal bests')} value={number(training?.personalBests ?? 0)} detail={t('set this year')} color={ACCENT.green} />
                                            <KpiHero label={t('Club records held')} value={number(training?.clubRecords?.length ?? 0)} color="rgb(var(--bs-gold-rgb))" />
                                        </div>
                                        {training?.mostTrained &&
                                            <div className="year-trainings-row">
                                                <span className="stats-section-title">{t('Trained most')}</span>
                                                <Link to={trainingPath(training.mostTrained.kind)} className="year-training">
                                                    <GameTypeIcon type={trainingIcon(training.mostTrained.kind)} />
                                                    <span className="text-default fw-semibold">{trainingTitle(training.mostTrained.kind)}</span>
                                                    <span className="text-faint fs-8 ms-auto text-nowrap">{tn(training.mostTrained.count, '{{count}} time', '{{count}} times')}</span>
                                                </Link>
                                            </div>}
                                        {training?.clubRecords?.length > 0 &&
                                            <div className="year-trainings-row">
                                                <span className="stats-section-title">{t('Club records held')}</span>
                                                <ul className="year-records list-unstyled m-0">
                                                    {training.clubRecords.map(kind => (
                                                        <li key={kind}>
                                                            <Link to={trainingPath(kind)} className="year-training">
                                                                <GameTypeIcon type={trainingIcon(kind)} />
                                                                <span className="text-default fs-7 fw-semibold text-truncate">{trainingTitle(kind)}</span>
                                                                <FaTrophy className="text-gold ms-auto flex-shrink-0" aria-hidden="true" />
                                                            </Link>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>}
                                    </div>
                                )
                                : <p className="text-subtle fs-7 m-0">{t('No training in {{year}}.', { year: review.year })}</p>}
                        </Panel>
                        </div>

                        {review.badges.count > 0 &&
                            <div className="col-12 col-xl-6">
                            <Panel header={t('Badges')} className="h-100">
                                <span className="text-subtle fs-7 d-block mb-3">{tn(review.badges.count, '{{count}} badge earned', '{{count}} badges earned')}{review.badges.count > review.badges.latest.length ? ` · ${t('the latest')}` : ''}</span>
                                <ul className="year-badges list-unstyled m-0">
                                    {review.badges.latest.map(badge => (
                                        <li key={badge.id}>
                                            <BadgeMedal badge={badge} size="sm" />
                                            <span className="d-flex flex-column min-w-0">
                                                <span className="text-default fs-7 fw-semibold text-truncate">{badge.title}</span>
                                                <span className="text-faint fs-8">{formatDate(badge.earnedAt)}</span>
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                                {review.badges.count > review.badges.latest.length && <Link to="/badges" className="d-inline-block mt-3 fs-7">{t('All badges')}</Link>}
                            </Panel>
                            </div>}
                        </div>
                    </>}
            </div>
        </div>
    );
};

export default YearPage;
