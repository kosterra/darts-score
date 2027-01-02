import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useNavigationType, useParams } from 'react-router-dom';
import { noteLocation } from './utils/navigation.trail';
import { PrimeReactProvider } from 'primereact/api';
import { Button } from 'primereact/button';
import { loadPageTexts, t } from './utils/i18n';

import AppNavigation from './components/navigation/app.navigation';
import AppBanner from './components/banner/app.banner';
import { VisitBar } from './components/admin/visit.club';
import UnsentGamesNote from './components/offline/unsent.games.note';
import InstallHint from './components/install/install.hint';
import WelcomeTour from './components/onboarding/welcome.tour';
import SessionWatch from './components/session/session.watch';
import AppTooltip from './components/elements/app.tooltip';
import PageLoader from './components/elements/page.loader';
import AuthState from './utils/auth.state';
import { useAuth } from './utils/auth.context';
import { peekPendingEvening } from './utils/pending.evening';
import { peekPendingClaim } from './utils/pending.claim';
import MfaDueNotice from './components/mfa/mfa.due.notice';
import ErrorBoundary from './components/elements/error.boundary';
import { APPEARANCE_CHANGED } from './utils/appearance';

const Dashboard = lazy(() => import('./components/dashboard/_dashboard.page'));
const ClubPage = lazy(() => import('./components/dashboard/_club.page'));
const X01ConfigPage = lazy(() => import('./components/game_config/x01/_x01.config.page'));
const X01GamePage = lazy(() => import('./components/games/x01/_x01.game.page'));
const X01GameStats = lazy(() => import('./components/stats/x01/x01.game.stats'));
const CricketConfigPage = lazy(() => import('./components/game_config/cricket/_cricket.config.page'));
const CricketGamePage = lazy(() => import('./components/games/cricket/_cricket.game.page'));
const CricketGameStats = lazy(() => import('./components/stats/cricket/cricket.game.stats'));
const EliminationConfigPage = lazy(() => import('./components/game_config/elimination/_elimination.config.page'));
const EliminationGamePage = lazy(() => import('./components/games/elimination/_elimination.game.page'));
const EliminationGameStats = lazy(() => import('./components/stats/elimination/elimination.game.stats'));
const ClockConfigPage = lazy(() => import('./components/game_config/clock/_clock.config.page'));
const ClockGamePage = lazy(() => import('./components/games/clock/_clock.game.page'));
const ClockGameStats = lazy(() => import('./components/stats/clock/clock.game.stats'));
const MoreGamesPage = lazy(() => import('./components/rules/_more.games.page'));
const RulesGameSetup = lazy(() => import('./components/rules/rules.game.setup'));
const RulesGame = lazy(() => import('./components/rules/rules.game'));
const RulesGameStats = lazy(() => import('./components/rules/rules.game.stats'));
const RulesTraining = lazy(() => import('./components/rules/rules.training'));
const StatsPage = lazy(() => import('./components/stats/_stats.page'));
const TrainingPage = lazy(() => import('./components/training/_training.page'));
const X01BotPage = lazy(() => import('./components/training/x01.bot.page'));
// pages whose texts are in a part of their own (utils/i18n.js): loaded together
const withPageTexts = <T,>(page: Promise<T>) => Promise.all([page, loadPageTexts()]).then(([module]) => module);
const AboutPage = lazy(() => withPageTexts(import('./components/about/_about.page')));
const PlayerProfilePage = lazy(() => import('./components/players/_player.profile.page'));
const ClubListsPage = lazy(() => import('./components/admin/_club.lists.page'));
const AdminPage = lazy(() => import('./components/admin/_admin.page'));
const ScreenPage = lazy(() => import('./components/screen/_screen.page'));
const TvPage = lazy(() => import('./components/screen/_tv.page'));
const AdminDashboardPage = lazy(() => import('./components/admin/admin.dashboard.page'));
const BackupsPage = lazy(() => import('./components/admin/backups.page'));
const AdministrationPage = lazy(() => import('./components/administration/_administration.page'));
const FairPlayPage = lazy(() => import('./components/fairplay/_fair.play.page'));
const NotificationsPage = lazy(() => import('./components/notifications/_notifications.page'));
const MyPlayerPage = lazy(() => import('./components/players/_my.player.page'));
const PlayerEditPage = lazy(() => import('./components/players/_player.edit.page'));
const MyStatistics = lazy(() => import('./components/players/my.statistics'));
const ClubsPage = lazy(() => import('./components/clubs/_clubs.page'));
const ClubEditPage = lazy(() => import('./components/clubs/_club.edit.page'));
const ClubSetupWizard = lazy(() => import('./components/clubs/club.setup.wizard'));
const BadgesPage = lazy(() => import('./components/badges/_badges.page'));
const ProfilePage = lazy(() => import('./components/profile/_profile.page'));
const LoginPage = lazy(() => import('./components/auth/login.page'));
const LandingPage = lazy(() => import('./components/landing/_landing.page'));
const RegisterPage = lazy(() => import('./components/auth/register.page'));
const ForgotPasswordPage = lazy(() => import('./components/auth/forgot.password.page'));
const ResetPasswordPage = lazy(() => import('./components/auth/reset.password.page'));
const ClaimPage = lazy(() => import('./components/auth/claim.page'));
const UnsubscribePage = lazy(() => import('./components/auth/unsubscribe.page'));
const TournamentReplyPage = lazy(() => import('./components/auth/tournament.reply.page'));
const TournamentsPage = lazy(() => import('./components/tournaments/_tournaments.page'));
const TournamentPage = lazy(() => import('./components/tournaments/_tournament.page'));
const TournamentEditor = lazy(() => import('./components/tournaments/tournament.editor'));
const LeaguesPage = lazy(() => import('./components/leagues/_leagues.page'));
const LeaguePage = lazy(() => import('./components/leagues/_league.page'));
const LeagueEditor = lazy(() => import('./components/leagues/league.editor'));
const CalendarPage = lazy(() => import('./components/calendar/_calendar.page'));
const ClubNightPage = lazy(() => import('./components/calendar/_club.night.page'));
const YearPage = lazy(() => import('./components/year/_year.page'));
const ClubYearPage = lazy(() => import('./components/year/_club.year.page'));
const PrivacyPage = lazy(() => withPageTexts(import('./components/legal/_privacy.page')));
const SupportPage = lazy(() => withPageTexts(import('./components/legal/_support.page')));
const DartsTermsPage = lazy(() => withPageTexts(import('./components/terms/_darts.terms.page')));
const WhatsNewPage = lazy(() => withPageTexts(import('./components/whats.new/_whats.new.page')));
const ContactPage = lazy(() => withPageTexts(import('./components/legal/_contact.page')));
const QuickSetupPage = lazy(() => import('./components/quick/_quick.setup.page'));
const QuickGamePage = lazy(() => import('./components/quick/_quick.game.page'));
const EveningNewPage = lazy(() => import('./components/evening/evening.new.page'));
const EveningPage = lazy(() => import('./components/evening/_evening.page'));
const EveningClubPage = lazy(() => import('./components/evening/evening.club.page'));

import 'primeicons/primeicons.css';
import "./theme/dark/green/theme.scss";
import { prefetchGamePages } from './utils/prefetch.games';

// The old per-type game lists are one list with a type filter now
function GameListRedirect() {
    const { id } = useParams();
    return <Navigate replace to={`/games?type=${id}`} />;
}

// Pages that work without a selected club
const CLUBLESS_PATHS = ['/my-clubs', '/player-profile', '/clubs', '/profile', '/about', '/notifications', '/system-settings', '/administration', '/admin/dashboard', '/admin/backups', '/admin/clubs', '/admin/users', '/admin/players', '/admin/games', '/admin/trainings', '/admin/quick-games', '/admin/evenings', '/admin/alerts', '/admin/logs', '/admin/fair-play', '/admin/sessions', '/admin/usage'];

function AppContent() {
    // a new theme or accent colour: drawn again, for the colours set from scripts (charts, levels)
    const [, setLook] = useState(0);
    useEffect(() => {
        const redraw = () => setLook(count => count + 1);
        window.addEventListener(APPEARANCE_CHANGED, redraw);
        return () => window.removeEventListener(APPEARANCE_CHANGED, redraw);
    }, []);
    const { user, activeClub, isGlobalAdmin, loading, returnTo, loggedOut } = useAuth();
    // whether the start page of this login was already opened: set once a
    // page shows, so it is only the first page after logging in
    const startHandled = useRef(false);
    const location = useLocation();
    const { pathname } = location;
    useEffect(() => {
        startHandled.current = Boolean(user);
    }, [user]);
    // the pages to play, kept by the service worker for games without a connection
    useEffect(() => {
        if (user && activeClub && !isGlobalAdmin) prefetchGamePages();
    }, [user, activeClub, isGlobalAdmin]);

    // a new page starts at the top, e.g. a game after its long setup; going back
    // keeps where the browser was, and a link to a part of a page goes there
    const navigationType = useNavigationType();
    // which page came before, for the up links of the pages: noted while rendering, before the page and
    // its up link render (once per entry of the history)
    noteLocation(location, navigationType);
    // only when the page itself changes: a filter of a list changes the address too
    // (its query), and that must not jump to the top
    const lastPathname = useRef(pathname);
    useEffect(() => {
        if (lastPathname.current === pathname) return;
        lastPathname.current = pathname;
        if (navigationType === 'POP' || window.location.hash) return;
        window.scrollTo(0, 0);
    }, [pathname, navigationType]);

    if (loading) return <PageLoader full />;

    // Links from reset and invitation mails work whoever is logged in on this device
    if (pathname === '/reset-password') {
        return <Suspense fallback={<PageLoader />}><ResetPasswordPage /></Suspense>;
    }
    // so do the links to take over a player and to get no more mails
    if (pathname.startsWith('/claim/')) {
        return <Suspense fallback={<PageLoader />}><ClaimPage /></Suspense>;
    }
    if (pathname === '/unsubscribe') {
        return <Suspense fallback={<PageLoader />}><UnsubscribePage /></Suspense>;
    }
    // and the answers to a tournament invitation
    if (pathname === '/tournament-reply') {
        return <Suspense fallback={<PageLoader />}><TournamentReplyPage /></Suspense>;
    }
    // the big screen of a running game, without a login (a link made from the game)
    // a TV that shows the games sent to its code
    if (pathname === '/tv') {
        return <Suspense fallback={<PageLoader />}><TvPage /></Suspense>;
    }
    if (pathname.startsWith('/screen/')) {
        return (
            <Suspense fallback={<PageLoader />}>
                <Routes>
                    <Route path="/screen/:token" element={<ScreenPage />} />
                </Routes>
            </Suspense>
        );
    }
    // a darts evening and its games, logged in or not (making it a club needs the account)
    if (pathname.startsWith('/evening') || pathname.startsWith('/quick/')) {
        return (
            <Suspense fallback={<PageLoader />}>
                <Routes>
                    <Route path="/evening/new" element={<EveningNewPage />} />
                    <Route path="/evening/shared/:token" element={<EveningPage shared />} />
                    <Route path="/evening/:id/club" element={<EveningClubPage />} />
                    <Route path="/evening/:id" element={<EveningPage />} />
                    <Route path="/quick/:kind/:id" element={<QuickGamePage />} />
                    <Route path="/quick/stats/:kind/:id" element={<QuickGamePage stats />} />
                    <Route path="*" element={<Navigate replace to="/" />} />
                </Routes>
            </Suspense>
        );
    }
    // the privacy policy and imprint, for everyone
    if (pathname === '/privacy') {
        return <Suspense fallback={<PageLoader />}><PrivacyPage /></Suspense>;
    }
    // and the ways to support Legmate
    if (pathname === '/support') {
        return <Suspense fallback={<PageLoader />}><SupportPage /></Suspense>;
    }
    // the darts terms explained
    if (pathname === '/darts-terms') {
        return <Suspense fallback={<PageLoader />}><DartsTermsPage /></Suspense>;
    }
    // to write to the operator, or to GitHub
    if (pathname === '/contact') {
        return <Suspense fallback={<PageLoader />}><ContactPage /></Suspense>;
    }
    // what is new in Legmate
    if (pathname === '/whats-new') {
        return <Suspense fallback={<PageLoader />}><WhatsNewPage /></Suspense>;
    }

    if (!user) {
        return (
            <Suspense fallback={<PageLoader />}>
                <AppBanner />
                <InstallHint />
                <Routes>
                    <Route path="/" element={<LandingPage />} />
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/register" element={<RegisterPage />} />
                    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                    {/* quick games without an account */}
                    <Route path="/quick" element={<QuickSetupPage />} />
                    {/* after logging out: the public start page; otherwise the login */}
                    <Route path="*" element={<Navigate replace to={loggedOut ? '/' : '/login'} />} />
                </Routes>
            </Suspense>
        );
    }

    // logged in to make a darts evening a club: back to it
    const pendingEvening = peekPendingEvening();
    if (pendingEvening) {
        return <Navigate replace to={`/evening/${pendingEvening}/club`} />;
    }

    // logged in to take over a player with a claim link: back to the link
    const pendingClaim = peekPendingClaim();
    if (pendingClaim) {
        return <Navigate replace to={`/claim/${encodeURIComponent(pendingClaim)}`} />;
    }

    // logged in again after the session ran out: back to the page it ended on
    // (never to the login itself: that would draw nothing)
    if (pathname === '/login' && returnTo && !returnTo.startsWith('/login')) {
        return <Navigate replace to={returnTo} />;
    }

    // the start page the user chose, when the app opens on the dashboard after logging in
    if (!startHandled.current && user.startPage === 'myStatistics' && (pathname === '/' || pathname === '/login') && activeClub) {
        return <Navigate replace to="/me" />;
    }

    // Without a club there is nothing to play with yet: send the user to create one.
    // A global admin without a club of their own looks after the app instead.
    if (!activeClub && !CLUBLESS_PATHS.includes(pathname)) {
        return <Navigate replace to={isGlobalAdmin ? '/admin/dashboard' : '/my-clubs'} />;
    }

    return (
        <div className="d-flex pb-5 pb-md-0 app-shell">
            <AppNavigation />
            {/* warns before the session ends, and goes back to the login once it has */}
            <SessionWatch />
            {/* a new account: a few steps through the menu, once */}
            <WelcomeTour />
            {/* the banner sits on top of the pages, next to the menu */}
            <div className="app-content">
                <VisitBar />
                <AppBanner />
                <InstallHint loggedIn />
                <MfaDueNotice />
                {/* games scored without a connection, not sent yet */}
                <UnsentGamesNote />
                {/* Keyed by club so every page reloads its data after switching clubs */}
                <ErrorBoundary key={pathname} fallback={(error, retry) => <PageFailed retry={retry} />}>
                <Suspense fallback={<PageLoader />} key={activeClub?.id ?? 'no-club'}>
                <Routes>
                    <Route path="/" element={<Dashboard />} />
                    <Route path="/club" element={<ClubPage />} />
                    <Route path="/x01" element={<X01ConfigPage />} />
                    <Route path="/x01/:id" element={<X01GamePage />} />
                    <Route path="/cricket" element={<CricketConfigPage />} />
                    <Route path="/cricket/:id" element={<CricketGamePage />} />
                    <Route path="/elimination" element={<EliminationConfigPage />} />
                    <Route path="/elimination/:id" element={<EliminationGamePage />} />
                    <Route path="/clock" element={<ClockConfigPage />} />
                    <Route path="/clock/:id" element={<ClockGamePage />} />
                    {/* Shanghai, Killer, … of the rules engine */}
                    <Route path="/play" element={<MoreGamesPage />} />
                    <Route path="/play/:kind" element={<RulesGameSetup />} />
                    <Route path="/play/:kind/:id" element={<RulesGame />} />
                    <Route path="/stats" element={<Navigate replace to="/stats/players" />} />
                    <Route path="/stats/:id" element={<StatsPage />} />
                    <Route path="/stats/games/:id" element={<GameListRedirect />} />
                    <Route path="/players" element={<ClubListsPage list="players" />} />
                    <Route path="/players/:id" element={<PlayerProfilePage />} />
                    <Route path="/players/:id/edit" element={<PlayerEditPage />} />
                    <Route path="/games" element={<ClubListsPage list="games" />} />
                    <Route path="/trainings" element={<ClubListsPage list="trainings" />} />
                    <Route path="/stats/games/x01/:id" element={<X01GameStats />} />
                    <Route path="/stats/games/cricket/:id" element={<CricketGameStats />} />
                    <Route path="/stats/games/elimination/:id" element={<EliminationGameStats />} />
                    <Route path="/stats/games/clock/:id" element={<ClockGameStats />} />
                    <Route path="/stats/games/:kind/:id" element={<RulesGameStats />} />
                    <Route path="/training" element={<TrainingPage />} />
                    <Route path="/training/atc" element={<TrainingPage />} />
                    <Route path="/training/x01" element={<X01BotPage />} />
                    {/* Bob's 27, 121 Checkout, … of the rules engine */}
                    <Route path="/training/more" element={<MoreGamesPage trainings />} />
                    <Route path="/training/:kind" element={<RulesTraining />} />
                    <Route path="/training/x01/:id" element={<X01GamePage training />} />
                    <Route path="/stats/training/x01/:id" element={<X01GameStats training />} />
                    <Route path="/about" element={<AboutPage />} />
                    <Route path="/badges" element={<BadgesPage />} />
                    <Route path="/tournaments" element={<TournamentsPage />} />
                    <Route path="/tournaments/new" element={<TournamentEditor />} />
                    <Route path="/tournaments/:id" element={<TournamentPage />} />
                    <Route path="/tournaments/:id/edit" element={<TournamentEditor />} />
                    <Route path="/leagues" element={<LeaguesPage />} />
                    <Route path="/leagues/new" element={<LeagueEditor />} />
                    <Route path="/leagues/:id" element={<LeaguePage />} />
                    <Route path="/leagues/:id/edit" element={<LeagueEditor />} />
                    <Route path="/calendar" element={<CalendarPage />} />
                    <Route path="/club-night/:day" element={<ClubNightPage />} />
                    <Route path="/year" element={<YearPage />} />
                    <Route path="/club/year" element={<ClubYearPage />} />
                    <Route path="/players/:id/year" element={<YearPage />} />
                    <Route path="/badges/:id" element={<BadgesPage />} />
                    <Route path="/my-clubs" element={<ClubsPage />} />
                    <Route path="/my-clubs/:id" element={<ClubEditPage />} />
                    <Route path="/my-clubs/:id/setup" element={<ClubSetupWizard />} />
                    {/* the old address of My clubs */}
                    <Route path="/clubs" element={<Navigate replace to="/my-clubs" />} />
                    <Route path="/profile" element={<ProfilePage />} />
                    <Route path="/notifications" element={<NotificationsPage />} />
                    <Route path="/player-profile" element={<MyPlayerPage />} />
                    <Route path="/me" element={<MyStatistics />} />
                    <Route path="/system-settings" element={<AdministrationPage />} />
                    {/* the old address of the system settings */}
                    <Route path="/administration" element={<Navigate replace to="/system-settings" />} />
                    <Route path="/fair-play" element={<FairPlayPage />} />
                    <Route path="/admin/fair-play" element={<FairPlayPage all />} />
                    <Route path="/admin" element={<Navigate replace to="/admin/dashboard" />} />
                    <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
                    <Route path="/admin/backups" element={<BackupsPage />} />
                    <Route path="/admin/:id" element={<AdminPage />} />
                    <Route path="/admin/games/:id" element={<AdminPage />} />
                    <Route path="/admin/training/:id" element={<AdminPage />} />
                    <Route path="*" element={<Navigate replace to="/" />} />
                </Routes>
                </Suspense>
                </ErrorBoundary>
            </div>
        </div>
    );
}

// a page that failed to draw: what happened, and the ways on (the menu stays)
const PageFailed = ({ retry }: { retry?: () => void }) => (
    <div className="page-failed" role="alert">
        <i className="pi pi-exclamation-circle" aria-hidden="true" />
        <h1>{t('Something went wrong')}</h1>
        <p>{t('This page could not be shown. Reload it; if it happens again, tell the admins what you did just before.')}</p>
        <div className="d-flex flex-wrap gap-2 justify-content-center">
            <Button label={t('Reload')} icon="pi pi-refresh" size="small" onClick={() => window.location.reload()} />
            {retry && <Button label={t('Try again')} size="small" severity="secondary" outlined onClick={retry} />}
        </div>
    </div>
);

// basename: the language of the address, "/de" (see utils/language.path.js)
function App({ basename = '' }: { basename?: string }) {

    return (
        <PrimeReactProvider>
            <ErrorBoundary fallback={() => <PageFailed />}>
                <AuthState>
                    <Router basename={basename}>
                        <AppContent />
                        <AppTooltip />
                    </Router>
                </AuthState>
            </ErrorBoundary>
        </PrimeReactProvider>
    );
}

export default App;