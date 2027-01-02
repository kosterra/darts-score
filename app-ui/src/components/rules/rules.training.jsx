import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Panel } from 'primereact/panel';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { SelectButton } from 'primereact/selectbutton';
import { Toast } from 'primereact/toast';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';

import PlayerPicker from '../game_config/config_components/player.picker';
import GameSetupStart from '../game_config/config_components/game.setup.start';
import GameSetupMemory from '../game_config/config_components/game.setup.memory';
import DartBoard from '../games/common/dartboard';
import CoachCard from '../coach/coach.card';
import DartKeypad from '../games/common/dart.keypad';
import useInputMode, { INPUTS } from '../games/common/use.input.mode';
import useAutoSend from '../games/common/use.auto.send';
import useDartMarkers from '../games/common/use.dart.markers';
import useInputFit from '../games/common/use.input.fit';
import Celebration from '../badges/celebration';
import NewBadges from '../badges/new.badges';
import { ClubBadgeNews } from '../badges/club.badges';
import PracticeGoalNews from '../goals/practice.goal.news';
import UpLink from '../elements/up.link';
import RulesTrainingBoard from './rules.training.board';
import RulesDoubles from './rules.doubles';
import { bestLearned } from '../../utils/checkout.profile';
import RulesProgress from './rules.progress';
import { curveLength, hitRatePoints, usualHitRate } from '../../utils/hit.rate';
import LiveHero from '../games/common/live.hero';
import RouteLine from '../games/common/route.line';
import RulesService from '../../services/rules.service';
import { chosenLabels, trainingOf } from '../../rules/trainings';
import { replayTraining, settingsOf, trainingVisits } from '../../rules/engine';
import { parseDart } from '../../rules/darts';
import { clearSetup, loadSetup, saveSetup } from '../../utils/setup.memory';
import { t } from '../../utils/i18n';
import useGameRules from '../games/common/game.rules';
import GameResultHeader from '../stats/common/game.result.header';
import PlayLevelTag from '../elements/play.level.tag';
import { trainingStanding, usualFigure, usualMove } from '../../utils/training.standing';
import { judgeLevel } from '../../rules/levels.play';
import PlayerService from '../../services/player.service';
import { checkoutRoutes, formatRoute, scoringTip, setupSuggestions } from '../../utils/checkout.routes';
import useGamePreferences from '../../utils/use.game.preferences';
import FigureValue from '../elements/figure.value';
import ResumedNote from './resumed.note';
import OneEightyCelebration from '../games/common/one.eighty.celebration';
import { BigFish, BedAndBreakfast, BullFinish, PerfectLeg } from '../games/common/x01.moments';
import { trainingVisitMoment, trainingVisitTon } from '../../utils/training.moments';
import { deletesAt, expired } from '../../utils/unfinished.trainings';

// a training under way survives a reload of the page (also once over, until its result is saved);
// 30 days after its last dart it goes (see utils/unfinished.trainings.js)
const runningKey = (kind) => `oche.rulesTraining.${kind}`;

const readRunning = (kind) => {
    try {
        const saved = JSON.parse(localStorage.getItem(runningKey(kind)));
        if (!(saved && Array.isArray(saved.darts) && saved.player)) return null;
        if (expired(saved)) {
            localStorage.removeItem(runningKey(kind));
            return null;
        }
        return saved;
    } catch {
        return null;
    }
};
// touchedAt: the last dart thrown or taken back, not the page opened again
const dartsOf = (running) => (running?.darts?.length ?? 0) + (running?.pending?.length ?? 0);
const writeRunning = (kind, running) => {
    try {
        if (!running) {
            localStorage.removeItem(runningKey(kind));
            return;
        }
        const before = readRunning(kind);
        const touchedAt = before && dartsOf(before) === dartsOf(running) ? (before.touchedAt ?? running.touchedAt) : new Date().toISOString();
        localStorage.setItem(runningKey(kind), JSON.stringify({ ...running, touchedAt }));
    } catch {
        // storage unavailable: a reload starts again
    }
};

// changed: the labels whose values an undo just changed, flashing once (again with every undo: flash)
const Status = ({ items, changed = [], flash = 0 }) => (
    <div className="rules-status">
        {items.map(([label, value]) => (
            <div key={changed.includes(label) ? `${label}-${flash}` : label} className={`rules-status-item ${changed.includes(label) ? 'is-undone' : ''}`}>
                <span className="rules-status-value"><FigureValue value={value} /></span>
                <span className="rules-status-label">{label}</span>
            </div>
        ))}
    </div>
);

// a figure equal to the result itself (e.g. Points next to "697 points") is the result's label, not a second figure
const sameAsScore = (definition, score, value) => String(value) === String(score) || String(value) === definition.format(score);
// short figures as big numbers; a long one is smaller beside them
const SHORT = 9;

// a training with a layout of its own for its result (Shortest leg): the legs, three figures big
// against the player's usual (their latest ten with these settings before this one), the rest on
// one quiet line; at the end of the training and in the header once saved
const hasOverLayout = (definition, result) => Boolean(definition.over && result && (definition.over.available?.(result) ?? true));

// even rows of big figures, none alone on a row: 6 as 3 + 3, 5 as 3 + 2, 7 as 4 + 3
const kpiColumns = (count) => (count <= 4 ? Math.max(count, 1) : Math.ceil(count / Math.ceil(count / 4)));

const OverFigures = ({ definition, result, entries, playerId, settings }) => {
    // the other trainings: their figures big, the one that is the result itself left out (it is big under the player)
    if (!hasOverLayout(definition, result)) {
        const figures = definition.figures(result);
        const own = figures.find(([, value]) => sameAsScore(definition, result.score, value));
        const others = figures.filter(entry => entry !== own);
        if (!others.length) return null;
        return (
            <div className="rules-over-layout">
                <span className="rules-over-kpis" style={{ '--kpi-columns': kpiColumns(others.length), '--kpi-columns-phone': Math.min(others.length, 3) }}>
                    {others.map(([label, value]) => (
                        <span key={label} className={`rules-over-kpi ${String(value).length > SHORT ? 'is-long' : ''}`}>
                            <span className="rules-over-kpi-value tabular-nums"><FigureValue value={value} /></span>
                            <span className="rules-over-kpi-label">{label}</span>
                        </span>
                    ))}
                </span>
            </div>
        );
    }
    const legs = definition.over.legs?.(result) ?? [];
    const shortest = legs.length ? Math.min(...legs) : null;
    const facts = definition.over.facts?.(result) ?? [];
    return (
        <div className="rules-over-layout">
            {legs.length > 1 &&
                <span className="rules-over-legs">
                    <span className="rules-over-legs-label">{t('Legs')}</span>
                    {legs.map((darts, index) => <span key={index} className={`rules-over-leg tabular-nums ${darts === shortest ? 'is-best' : ''}`}>{darts}</span>)}
                </span>}
            <span className="rules-over-kpis">
                {definition.over.kpis.map(kpi => {
                    const value = kpi.of(result);
                    const usual = usualFigure(definition, entries, playerId, settings, kpi.of);
                    const moved = value != null && usual != null && kpi.format(Math.abs(value - usual)) !== kpi.format(0);
                    const detail = kpi.detail?.(result);
                    return (
                        <span key={kpi.label} className="rules-over-kpi">
                            <span className="rules-over-kpi-value tabular-nums">{value == null ? '–' : kpi.format(value)}</span>
                            <span className="rules-over-kpi-label">{kpi.label}</span>
                            {value != null && usual != null &&
                                <span className={`rules-over-kpi-move ${moved ? (value > usual ? 'is-up' : 'is-down') : ''}`}>
                                    {moved && <><i className={`pi ${value > usual ? 'pi-arrow-up' : 'pi-arrow-down'}`} aria-hidden="true" />{kpi.format(Math.abs(value - usual))}{' '}</>}
                                    <span className="text-faint">{t('usual {{value}}', { value: kpi.format(usual) })}</span>
                                </span>}
                            {detail && <span className="rules-over-kpi-detail">{detail}</span>}
                        </span>
                    );
                })}
            </span>
            {facts.length > 0 &&
                <span className="rules-over-facts">
                    {facts.map(([label, value]) => <span key={label}>{label}{' '}<strong className="tabular-nums">{value}</strong></span>)}
                </span>}
        </div>
    );
};

/**
 * The result of a training in the header of a finished game: what was
 * trained, the player with the result big under them (a new personal best
 * glows gold, as a winner), the figures big beside them as at the end of the
 * training (OverFigures), and the next attempt
 * or the setup as the game's actions; how it stands against the best is the
 * line under the title.
 */
const TrainingResult = ({ definition, finished, actions }) => {
    const { score } = finished.result;
    const player = finished.saved?.player?.firstname ? finished.saved.player : finished.player ?? finished.saved?.player ?? {};
    const figures = definition.figures(finished.result);
    const own = figures.find(([, value]) => sameAsScore(definition, score, value));
    const saved = finished.saved;
    const best = finished.saving ? t('Saving…')
        : finished.error ? t('The training could not be saved.')
            : saved?.isRecord ? t('A new personal best!')
                : saved?.previousBest != null ? t('Your best: {{best}}', { best: definition.format(saved.previousBest) })
                    : t('Your first {{title}}: this is your best now.', { title: definition.title });
    // the usual result (the latest ten with these settings) with this attempt, and how it moved:
    // the arrow up (green) when it got better, in the training's own direction
    const usual = finished.saved && usualMove(definition, finished);
    const options = chosenLabels(definition, finished.settings);
    const id = player.id ?? 'player';
    const doubles = definition.doubles && finished.darts ? definition.doubles(replayTraining(definition, finished).state) : null;
    // the result big under the player (what it is under it), the figures big beside them
    // ("0 points" needs no "Points" under it)
    const ownLabel = own && !definition.format(score).toLowerCase().includes(own[0].toLowerCase()) ? own[0] : null;
    const scoreLabel = hasOverLayout(definition, finished.result) ? definition.over.label(finished.result) : ownLabel;

    return (
        <>
            <GameResultHeader
                // in a row with the panels: the row's gap is the space, as between the panels
                className="m-0"
                celebrate={Boolean(saved?.isRecord)}
                // a new personal best is the "winner": the gold of a won game
                game={{ playerModels: { [id]: { hasWonGame: Boolean(saved?.isRecord) } } }}
                players={[{ ...player, id }]}
                title={[definition.title, ...options].join(' · ')}
                subtitle={usual
                    ? <>{best}{' · '}<span title={t('Your usual result: the average of your latest 10 attempts with these settings, this one included. The arrow says how it moved with this attempt.')}>{t('Your usual: {{usual}}', { usual: definition.format(usual.value) })}{usual.move && <span className={`rules-usual-move ${usual.better ? 'is-better' : 'is-worse'}`}>{usual.better ? ' ▲ ' : ' ▼ '}{usual.move}</span>}</span></>
                    : best}
                scoreOf={() => definition.format(score)}
                scoreDetailOf={() => scoreLabel}
                levelOf={() => judgeLevel(definition.level, finished.result, finished.settings)}
                solo={<OverFigures definition={definition} result={finished.result} entries={finished.entries} playerId={player.id} settings={finished.settings} />}
                rows={[]}
                figures={{}}
                actions={actions}
                // what every double took
                footer={doubles && <RulesDoubles cells={doubles} label={definition.doublesLabel} className="mt-3" />}
            />
        </>
    );
};

/**
 * A training of the rules engine: set up (the player and the options), then
 * every dart (hit or miss, or the field on the board), and once it is over the
 * result, saved for the scoreboard of the club.
 */
// the usual way and this many others, as in X01
const OTHER_WAYS = 4;

/**
 * The ways out of a checkout training, as in X01: the usual way with the
 * darts left in the visit (the player's own doubles first) and a few others;
 * without a finish what to set up, or what to score on the way down (Shortest leg from 501).
 * ways: { routes, setup, tip, left, dartsLeft, profile }
 */
const TrainingWaysOut = ({ ways }) => {
    const { routes, setup, tip, left, dartsLeft, profile } = ways;
    const others = routes.slice(1, 1 + OTHER_WAYS);
    // too far for a plan: the treble to stay on, and the one to switch to when it is blocked
    const main = profile?.mainTreble === 'T19' || profile?.mainTreble === 'T18' ? profile.mainTreble : 'T20';
    const other = main === 'T20' ? 'T19' : 'T20';
    const status = left > 170
        ? t('{{score}} left: no finish in one visit (170 is the highest).', { score: left })
        : dartsLeft === 1 ? t('No finish for {{score}} with 1 dart and a double.', { score: left }) : t('No finish for {{score}} with {{darts}} darts and a double.', { score: left, darts: dartsLeft });
    return (
        <div className="x01-ways">
            {routes.length > 0 &&
                <div className="x01-ways-group">
                    <span className="x01-ways-label">{t('Usual way')}</span>
                    <div className="x01-ways-setup"><span className="x01-ways-route is-preferred">{formatRoute(routes[0])}</span></div>
                </div>
            }
            {others.length > 0 &&
                <div className="x01-ways-group">
                    <span className="x01-ways-label">{t('Other ways')}</span>
                    <div className="x01-ways-list">
                        {others.map(route => <span key={route.join()} className="x01-ways-route">{formatRoute(route)}</span>)}
                    </div>
                </div>
            }
            {setup &&
                <div className="x01-ways-group">
                    <span className="x01-ways-label">{t('Set up instead')}</span>
                    <div className="x01-ways-setup">
                        <span className="x01-ways-route is-preferred">{formatRoute(setup.darts)}</span>
                        <span className="x01-route-leaves text-subtle fs-8"><i className="pi pi-arrow-right" aria-hidden="true" />{t('leaves')}{' '}<strong className="text-default">{setup.leaves}</strong></span>
                    </div>
                </div>
            }
            {/* as in X01: on the way down what to score, far away the treble to stay on */}
            {tip?.darts &&
                <div className="x01-ways-group">
                    <span className="x01-ways-label">{t('Score')}</span>
                    <div className="x01-ways-setup">
                        <span className="x01-ways-route is-preferred">{formatRoute(tip.darts)}</span>
                        <span className="x01-route-leaves text-subtle fs-8"><i className="pi pi-arrow-right" aria-hidden="true" />{t('leaves')}{' '}<strong className="text-default">{tip.leaves}</strong></span>
                    </div>
                </div>
            }
            {tip && !tip.darts &&
                <div className="x01-ways-group">
                    <span className="x01-ways-label">{t('Aim at')}</span>
                    <div className="x01-ways-setup">
                        <span className="x01-ways-route is-preferred">{main}</span>
                        <span className="x01-ways-route">{other}</span>
                        <span className="text-subtle fs-8">{t('if the')}{' '}{main.slice(1)}{' '}{t('is blocked')}</span>
                    </div>
                </div>
            }
            {!routes.length && (setup || tip) &&
                <span className="x01-ways-note">{status}{tip?.darts ? (tip.advice ? ` ${tip.advice}` : t(' This leaves a finish for the next visit.')) : ''}</span>}
            {routes.length > 0 && profile?.doubleSource === 'set' &&
                <span className="x01-ways-note">
                    {(profile.favouriteDoubles?.length ?? 0) > 1
                    ? t('Your favourite doubles first: {{doubles}} (set in your settings).', { doubles: profile.favouriteDoubles.join(', ') })
                    : <>{t('Your favourite double first:')}{' '}{profile.favouriteDouble}{' '}{t('(set in your settings).')}</>}
                </span>}
            {routes.length > 0 && profile?.doubleSource === 'history' && bestLearned(profile) &&
                <span className="x01-ways-note">{t('Your best doubles first: {{double}} hit {{rate}} % of {{total}} darts in your games.', { double: bestLearned(profile).double, rate: bestLearned(profile).rate, total: bestLearned(profile).total })}</span>}
        </div>
    );
};

const RulesTraining = () => {
    const { kind } = useParams();
    const definition = trainingOf(kind);
    const memoryKey = `rules.${kind}`;
    const [remembered, setRemembered] = useState(() => loadSetup(memoryKey));
    // { player, settings, darts, pending } while training; pending: the darts of the visit
    // tapped on the board or the keypad, not entered yet (as in a game)
    const [running, setRunning] = useState(() => readRunning(kind));
    // a training not finished last time, back when the page opens: said at the top, with the way
    // to a new one, until a dart is thrown
    const [resumed, setResumed] = useState(() => Boolean(readRunning(kind)));
    const [players, setPlayers] = useState([]);
    const [settings, setSettings] = useState(() => ({ ...(definition ? settingsOf(definition, {}) : {}), ...(remembered?.settings ?? {}) }));
    const [input, chooseInput] = useInputMode();
    // the training just finished: { saved, error, saving }
    const [finished, setFinished] = useState(null);
    const [celebration, setCelebration] = useState(null);
    // the last undo, so the restored state shows what changed: { count, status (before it) }
    const [undone, setUndone] = useState(null);
    // the scoreboard reloads after a training is saved
    const [boardVersion, setBoardVersion] = useState(0);
    const toast = useRef(null);
    // on a phone the board, the keypad or the buttons fully in view above the bars at the bottom
    const live = useRef(null);
    useInputFit(live);
    // the rules of the training: open from the start in the setup
    const [rulesButton, rules] = useGameRules(kind);

    useEffect(() => writeRunning(kind, running), [kind, running]);

    // a favourite on the dashboard starts the training at once: { startAs: the player }, with
    // its setup remembered; once only, so a reload or the way back does not start it again
    const location = useLocation();
    const navigate = useNavigate();
    const startAs = location.state?.startAs;
    useEffect(() => {
        if (!startAs) return;
        navigate(location.pathname, { replace: true, state: null });
        if (definition && !running) start(startAs);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [startAs]);
    // the coach's exercise: the training set up as it says ({ settings }), to start with one tap
    const preset = location.state?.settings;
    useEffect(() => {
        if (!preset || !definition) return;
        navigate(location.pathname, { replace: true, state: null });
        setSettings(current => settingsOf(definition, { ...current, ...preset }));
        setFinished(null);
        window.scrollTo?.({ top: 0 });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [preset]);

    // the Coach mode (Singles and Treble practice, Scoring): only the board, each dart with where it
    // landed; a visit is entered as a whole, as with the board in a game
    const coachBoard = Boolean(definition?.coachMode && running?.settings?.mode === 'coach');
    // with the board or the keypad a visit is entered as a whole ("Enter score"); Hit and Miss (or the
    // training's own buttons) count at once
    const quick = !coachBoard && (definition?.input === 'hitmiss' || definition?.input === 'buttons');
    const staged = !quick;
    const pending = useMemo(() => running?.pending ?? [], [running]);
    // the Coach mode: where the darts of the visit landed, not entered yet ([x, y], or null)
    const pendingPositions = running?.pendingPositions ?? [];
    // where the training stands with the darts of the visit already counted, so the figures and
    // the ways out follow every dart tapped
    const replay = useMemo(() => running && definition ? replayTraining(definition, { ...running, darts: [...running.darts, ...pending] }) : null, [running, pending, definition]);
    // a checkout attempt the darts of the visit ended (checked out, bust or its last dart): until
    // Enter score it stays in view as it stood at that dart, not the next finish already
    const before = useMemo(() => running && definition?.attemptOf && pending.length ? replayTraining(definition, { ...running, darts: [...running.darts, ...pending.slice(0, -1)] }) : null, [running, pending, definition]);
    const ended = Boolean(before && replay && !replay.done && definition.attemptOf(replay.state, { settings: replay.settings }) !== definition.attemptOf(before.state, { settings: before.settings }));
    // what the training shows: the ended attempt, or where it stands with the darts of the visit
    const view = ended ? before : replay;
    // a finish that can no longer be checked out with the darts the attempt has left (99 with two
    // darts): no more darts for it, Enter score counts the rest as misses and ends it
    const dartsLeft = staged && replay && !replay.done && !ended && definition?.attemptDartsLeft ? definition.attemptDartsLeft(replay.state, { settings: replay.settings }) : null;
    const hopeless = dartsLeft != null && dartsLeft > 0 && dartsLeft <= 3 && !checkoutRoutes(replay.state.left, { dartsLeft, outMode: 'Double Out' }).length;
    // the visit goes by itself after its third dart, when the player wants it (as in a game)
    useAutoSend(staged ? pending : []);
    // the big moments of a visit as in a game: a 180, a ton-plus finish, the Big Fish, a nine-darter…
    // once the visit is entered; not for darts already there (a training picked up again)
    const [visitMoment, setVisitMoment] = useState(null);
    // a visit of 100 to 179: a short "TON!" beside the score, as in X01
    const [ton, setTon] = useState(null);
    // gone once it has faded (1.8 s), so it is not left inside the score
    useEffect(() => {
        if (!ton) return undefined;
        const timer = setTimeout(() => setTon(null), 1900);
        return () => clearTimeout(timer);
    }, [ton]);
    const endVisitMoment = useCallback(() => setVisitMoment(null), []);
    const entered = useRef(null);
    useEffect(() => {
        const count = running?.darts.length ?? null;
        const grew = entered.current != null && count != null && count > entered.current;
        entered.current = count;
        if (!grew) return;
        const moment = trainingVisitMoment(definition, running);
        if (moment) setVisitMoment({ key: Date.now(), name: running.player?.nickname ?? '', playerIndex: 0, ...moment });
        const points = trainingVisitTon(definition, running);
        if (points) setTon({ key: Date.now(), text: points >= 140 ? t('TON-40!') : t('TON!') });
        // only when darts are entered
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [running?.darts.length]);
    // the board outside the Coach mode: where the darts of the visit were tapped, as in the games
    const { markers: boardMarkers, remember } = useDartMarkers([0, 1, 2].map(index => pending[index] ?? ''), running?.darts.length ?? 0);
    // Enter enters the visit, also after darts were tapped on the board
    useEffect(() => {
        if (!staged) return undefined;
        const enter = (e) => {
            if (e.key !== 'Enter' || e.target.closest?.('form, button, input, [role="dialog"]')) return;
            document.getElementById('submitThrows')?.click();
        };
        document.addEventListener('keyup', enter);
        return () => document.removeEventListener('keyup', enter);
    }, [staged]);
    // the ways out of a checkout training, as the player wants them in X01, with their own doubles
    const [preferences] = useGamePreferences();
    const [checkoutProfile, setCheckoutProfile] = useState(null);
    const playerId = running?.player?.id;
    const checksOut = Boolean(definition?.checkout);
    useEffect(() => {
        setCheckoutProfile(null);
        if (!checksOut || !playerId) return;
        PlayerService.loadCheckoutProfiles([playerId]).then(profiles => setCheckoutProfile(profiles?.[playerId] ?? null)).catch(() => {});
    }, [checksOut, playerId]);
    // the player's usual hit rate in a training that counts hits (Treble practice, Bull practice, …),
    // or their usual average (Scoring): the curve of this attempt is amber where it is below it
    const [hitEntries, setHitEntries] = useState(null);
    const averageCurve = definition?.curve === 'average';
    const countsHits = Boolean(definition?.hit) || averageCurve;
    // the saved attempts: the usual rate of the curve, and where the player stands in the header
    useEffect(() => {
        setHitEntries(null);
        if (!playerId) return undefined;
        let current = true;
        RulesService.loadTrainings(kind).then(loaded => { if (current) setHitEntries(loaded); }).catch(() => {});
        return () => { current = false; };
    }, [playerId, kind]);
    const usualRate = useMemo(() => (countsHits && replay ? usualHitRate(definition, hitEntries, playerId, replay.settings) : null),
        // the settings stay the same for an attempt
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [countsHits, hitEntries, playerId, definition, replay?.settings]);
    // the best, the usual result and the level with these settings, under the name in the header
    const standing = useMemo(() => (replay ? trainingStanding(definition, hitEntries, playerId, replay.settings) : null),
        // the settings stay the same for an attempt
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [hitEntries, playerId, definition, replay?.settings]);
    const ways = useMemo(() => {
        if (!replay || replay.done || ended || hopeless || !definition?.checkout || preferences.waysOut === 'off') return null;
        // nothing to check out yet (a leg from 501)
        const out = definition.checkout(replay.state, { settings: replay.settings });
        if (!out) return null;
        const { left, dartsLeft } = out;
        const throwing = { dartsLeft, outMode: 'Double Out', doubles: checkoutProfile?.doubleOrder ?? [], mainTreble: checkoutProfile?.mainTreble };
        const routes = checkoutRoutes(left, throwing);
        const setup = routes.length ? null : setupSuggestions(left, throwing)[0] ?? null;
        // neither a finish nor a setup: what to score, as in X01
        const tip = routes.length || setup ? null : scoringTip(left, throwing);
        return { routes, setup, tip, left, dartsLeft, profile: checkoutProfile };
    }, [replay, ended, hopeless, definition, preferences.waysOut, checkoutProfile]);

    const saveResult = useCallback(async (done, attempt) => {
        setFinished({ saving: true, result: done.result, player: attempt.player, settings: attempt.settings, darts: attempt.darts, positions: attempt.positions, entries: hitEntries });
        try {
            const saved = await RulesService.createTraining({
                kind,
                player: { id: attempt.player.id },
                score: done.result.score,
                result: done.result,
                settings: attempt.settings,
                darts: attempt.darts.map(String),
                ...(attempt.positions && { positions: attempt.positions }),
                startedAt: attempt.startedAt,
            });
            setFinished({ saved, result: done.result, player: attempt.player, settings: attempt.settings, darts: attempt.darts, positions: attempt.positions, entries: hitEntries });
            setBoardVersion(version => version + 1);
            const badgeGroups = saved.newBadges?.length ? [{ player: attempt.player, badges: saved.newBadges }] : [];
            if (saved.isRecord || badgeGroups.length) {
                setCelebration({
                    title: saved.isRecord ? t('New personal best!') : t('New badge!'),
                    subtitle: saved.isRecord ? `${definition.title} · ${definition.format(done.result.score)}` : definition.title,
                    player: attempt.player,
                    badgeGroups,
                });
            }
        } catch {
            setFinished({ error: true, result: done.result, player: attempt.player, settings: attempt.settings, darts: attempt.darts, positions: attempt.positions, entries: hitEntries });
        }
    }, [kind, definition, hitEntries]);

    if (!definition) return <Navigate replace to="/training/more" />;

    // over: saved only once the player confirms it (a dart entered wrong can still be undone), with
    // the darts of the visit that ended it
    const over = Boolean(running && replay?.done);
    const saveFinished = () => {
        if (!over) return;
        const darts = [...running.darts, ...pending];
        const attempt = { ...running, darts, pending: [], ...withPositions(darts.length) };
        delete attempt.pendingPositions;
        setUndone(null);
        setRunning(null);
        saveResult(replay, attempt);
    };

    const start = (player = players[0]) => {
        if (!player) return;
        const options = Object.fromEntries((definition.options ?? []).map(option => [option.key, settings[option.key]]));
        saveSetup(memoryKey, { settings: options, players: [player] });
        const prepared = definition.prepare ? definition.prepare(options) : options;
        setFinished(null);
        // when it started, for fair play (darts faster than they can be thrown)
        setRunning({ player, settings: prepared, darts: [], ...(definition.coachMode && prepared.mode === 'coach' && { positions: [] }), startedAt: new Date().toISOString() });
    };

    // the darts of the visit so far (an attempt of a checkout training may end before its third)
    const inVisitOf = (state, count) => (definition.inVisit ? definition.inVisit(state, { settings: replay.settings }) : count % 3);
    // the visit is complete: three darts, or the attempt (or the training) ended with fewer
    // the visit's last dart bust (Shortest leg): it is over, as in X01
    const busted = staged && pending.length > 0 && Boolean(definition?.bust?.(replay.state));
    const visitFull = staged && (hopeless || (pending.length > 0 && (replay.done || inVisitOf(replay.state, running.darts.length + pending.length) === 0)));

    // point: where the dart landed on the board (the Coach mode keeps it, [x, y] to a tenth)
    const throwDart = (value, point) => {
        if (!running || replay?.done || visitFull) return;
        const dart = definition.input === 'hitmiss' ? value : parseDart(String(value)).field;
        setUndone(null);
        setResumed(false);
        if (coachBoard) {
            const position = point ? [Math.round(point.x * 10) / 10, Math.round(point.y * 10) / 10] : null;
            setRunning({ ...running, pending: [...pending, dart], pendingPositions: [...pendingPositions, position] });
        } else if (staged) setRunning({ ...running, pending: [...pending, dart] });
        else setRunning({ ...running, darts: [...running.darts, dart] });
    };
    // Enter score, as in X01 at any time: the darts not thrown of the visit count as misses (up to
    // three, or fewer when the attempt ends before), as do those left for a finish out of reach
    const enterVisit = () => {
        if (!running || !staged || over) return;
        const darts = [...running.darts, ...pending];
        while (darts.length - running.darts.length < 3) {
            const after = replayTraining(definition, { ...running, darts });
            if (after.done || inVisitOf(after.state, darts.length) === 0) break;
            darts.push('0');
        }
        setUndone(null);
        setRunning({ ...running, darts, pending: [], ...withPositions(darts.length) });
    };
    // the Coach mode: the positions of the visit after the ones entered, null for a dart counted as a miss
    const withPositions = (count) => (running.positions
        ? { positions: [...running.positions, ...pendingPositions, ...Array(Math.max(0, count - running.positions.length - pendingPositions.length)).fill(null)].slice(0, count), pendingPositions: [] }
        : {});
    const undoDart = () => {
        if (!running?.darts.length && !pending.length) return;
        setUndone(last => ({ count: (last?.count ?? 0) + 1, status: definition.status(view.state, { settings: view.settings, visitDarts: staged ? pending.length : (definition.inVisit ? definition.inVisit(view.state, { settings: view.settings }) : running.darts.length % 3) }) }));
        if (pending.length) setRunning({ ...running, pending: pending.slice(0, -1), ...(running.pendingPositions && { pendingPositions: running.pendingPositions.slice(0, pending.length - 1) }) });
        else if (staged) {
            // as in X01: the visit entered last comes back into the fields, to be changed or cleared dart by dart
            const from = lastVisitStart();
            setRunning({
                ...running,
                darts: running.darts.slice(0, from),
                pending: running.darts.slice(from),
                ...(running.positions && { positions: running.positions.slice(0, from), pendingPositions: running.positions.slice(from) }),
            });
        } else setRunning({ ...running, darts: running.darts.slice(0, -1), ...(running.positions && { positions: running.positions.slice(0, running.darts.length - 1) }) });
    };
    // where the visit entered last starts: up to three darts back, after the visit before it ended
    // (three darts, a bust or an attempt that ended with fewer)
    const lastVisitStart = () => {
        const count = running.darts.length;
        for (let from = count - 1; from > Math.max(0, count - 3); from--) {
            const before = replayTraining(definition, { ...running, darts: running.darts.slice(0, from) });
            if (before.done || inVisitOf(before.state, from) === 0) return from;
        }
        return Math.max(0, count - 3);
    };
    // the × in a dart's field (as in X01): that dart out of the visit, the later ones move up
    const clearDart = (index) => {
        if (!running || index >= pending.length) return;
        setUndone(null);
        setRunning({ ...running, pending: pending.filter((_, at) => at !== index), ...(running.pendingPositions && { pendingPositions: running.pendingPositions.filter((_, at) => at !== index) }) });
    };
    const quit = () => {
        setUndone(null);
        setResumed(false);
        setRunning(null);
        setFinished(null);
    };
    // stopping throws the darts so far away: asked first, unless nothing was thrown yet
    const askToStop = () => {
        if (!running?.darts.length && !pending.length) { quit(); return; }
        confirmDialog({
            header: t('Stop the training?'),
            message: t('The darts so far are not saved.'),
            icon: 'pi pi-exclamation-triangle',
            acceptLabel: t('Stop'),
            rejectLabel: t('Go on'),
            acceptClassName: 'p-button-danger p-button-sm',
            rejectClassName: 'p-button-secondary p-button-sm',
            defaultFocus: 'reject',
            accept: quit,
        });
    };

    const header = <UpLink to="/training/more" label={t('All trainings')} />;

    // the training under way; once over it stays until the result is saved (or the last dart undone)
    if (running && replay) {
        // ended: the figures of an attempt the visit's darts ended count that last dart too
        // after: the state after that dart, for what the attempt scored (Catch 40's points, the checkouts)
        // entered: the darts entered, without those tapped for this visit (Singles practice at Random: its number)
        const ctx = { settings: replay.settings, ended, after: ended ? replay.state : null, entered: running.darts.length };
        // the darts of this visit: an attempt of a checkout training may end before its third
        const inVisit = definition.inVisit ? definition.inVisit(replay.state, ctx) : running.darts.length % 3;
        // visitDarts: the darts of this visit as they stand in its fields (with the board or the keypad
        // those tapped; an ended attempt keeps its last dart), for "Darts 2 / 3"
        ctx.visitDarts = staged ? pending.length : inVisit;
        // an ended attempt checked out or not, and a finish out of reach, in place of the way out
        const verdict = ended
            ? (view.state.done ?? 0) < (replay.state.done ?? 0) ? { kind: 'is-out', text: t('Checked out!') } : { kind: 'is-missed', text: t('Not checked out') }
            : hopeless ? { kind: 'is-missed', text: t('No checkout left') } : null;
        // with the board or the keypad: the darts tapped, not entered yet
        const visitDarts = staged ? pending : inVisit ? running.darts.slice(-inVisit) : [];
        // the last darts before this visit, to check a dart entered a moment ago (the tiles are empty again)
        const lastDarts = running.darts.slice(0, running.darts.length - (staged ? 0 : inVisit)).slice(-3);
        // in the colours of the darts on the scoreboard: the target green, the next best amber, a miss red
        const lastStart = running.darts.length - (staged ? 0 : inVisit) - lastDarts.length;
        const lastTone = (dart, index) => (dart === 'H' ? 'is-hit' : dart === 'M' || String(dart) === '0' ? 'is-miss'
            : definition.dartTone?.(dart, replay.settings, lastStart + index) ?? '');
        // on a phone, in the bar: the visit entered last, quiet above the darts of this one (with its
        // points where points count, as in Scoring)
        const lastVisit = staged && running.darts.length ? trainingVisits(definition, running).at(-1) ?? [] : [];
        const visitTotal = (darts) => (definition.visitTotal && darts.length ? definition.visitTotal(darts) : null);
        const canUndo = running.darts.length > 0 || pending.length > 0;
        const status = definition.status(view.state, ctx);
        // the average so far, where the training shows one (Shortest leg)
        const averageNow = status.find(([label]) => label === t('Average'))?.[1] ?? null;
        const changed = undone ? status.filter(([, value], index) => String(undone.status[index]?.[1]) !== String(value)).map(([label]) => label) : [];
        const target = definition.target(view.state, ctx);
        const doubles = definition.doubles ? definition.doubles(view.state, ctx) : null;
        const danger = definition.danger && !over ? definition.danger(view.state, ctx) : null;
        // the danger zone: Bob's 27 over, or a checkout attempt lost, without a hit in the darts left
        const dangerStrip = (className = '') => danger && (
            <div key={`${danger.double ?? danger.left}`} className={`rules-danger is-left-${danger.dartsLeft} ${className}`} role="status">
                <i className="pi pi-exclamation-triangle" aria-hidden="true" />
                <span>
                    <strong>{t('Danger zone')}</strong>
                    {' '}
                    {danger.text}
                </span>
                <span key={danger.dartsLeft} className="rules-danger-count tabular-nums" aria-hidden="true">{danger.dartsLeft}</span>
            </div>
        );
        // the training's own buttons (Treble, Single, …), and the name of a dart entered with one
        const buttons = definition.input === 'buttons' && !coachBoard ? definition.buttons(replay.settings, running.darts.length) : null;
        // the Coach mode: the darts of the visit where they landed (or of the last one, until the next dart)
        const marker = (dart, position) => (position ? { x: position[0], y: position[1], dart } : null);
        const shownDarts = coachBoard && !pending.length && running.darts.length ? 3 : 0;
        const coachMarkers = !coachBoard ? []
            : pending.length ? pending.map((dart, index) => marker(dart, pendingPositions[index]))
                : running.darts.slice(-shownDarts).map((dart, index) => marker(dart, running.positions?.[running.darts.length - shownDarts + index]));
        const buttonLabel = (dart) => buttons?.find(button => button.value === dart)?.label ?? dart;
        // the figures of the training big in the header, each on a tile over its name
        const heroFigures = definition.heroFigures &&
            <span className="rules-hero-figures">
                {definition.heroFigures(view.state, ctx).map(([label, value], index) => (
                    // the figure the training is judged by stands out (Single rate, Average, …)
                    <span key={label} className={`rules-hero-figure ${index === definition.heroMain ? 'is-main' : ''}`}>
                        <span className="tabular-nums"><FigureValue value={value} /></span>
                        <span className="rules-hero-figure-label">{label}</span>
                    </span>
                ))}
            </span>;
        // where the player stands with these settings: the best, the usual result, the level of the latest attempts
        const standingNote = standing && (standing.attempts
            ? <>
                {standing.best != null && <span className="x01-live-note-part">{t('Best')}{' '}<strong>{definition.format(standing.best)}</strong></span>}
                {standing.usual != null && <span className="x01-live-note-part">{t('Usual')}{' '}<strong>{definition.format(standing.usual)}</strong></span>}
                {standing.level && <PlayLevelTag estimate={{ level: standing.level }} compact title={t('The level you played at most often in your latest attempts with these settings: an estimate, not your level.')} />}
            </>
            : <span>{t('Your first attempt with these settings')}</span>);
        // once over: better than the best so far with these settings (saving it makes it the personal best)
        const newBest = Boolean(over && standing?.best != null && (definition.higherIsBetter === false ? replay.result.score < standing.best : replay.result.score > standing.best));
        const overRow = over && {
            player: running.player,
            isTurn: true,
            note: standingNote,
            tags: newBest ? <span className="rules-best-tag"><i className="pi pi-trophy" aria-hidden="true" />{t('New personal best')}</span> : null,
            score: definition.format(replay.result.score),
        };
        // a training with a layout of its own for the end (Shortest leg): the legs, three figures big
        // against the player's usual, the rest on one quiet line
        // a training with a layout of its own for the end (Shortest leg): the legs, three figures big
        // against the player's usual, the rest on one quiet line; the others their figures big
        const overLayout = over && hasOverLayout(definition, replay.result);
        const overFigures = over && <OverFigures definition={definition} result={replay.result} entries={hitEntries} playerId={playerId} settings={replay.settings} />;
        return (
            // x01-live: the gutters of a game, so nothing is wider than a phone
            <div ref={live} className="container-fluid bg-transparent border-0 x01-game-page x01-live rules-training-live">
                {resumed && !over && <ResumedNote startedAt={running.startedAt} deletesAt={deletesAt(readRunning(kind) ?? running)} onNew={askToStop} />}
                <LiveHero
                    playing={!over}
                    rulesId={kind}
                    title={[definition.title, ...chosenLabels(definition, replay.settings)].join(' · ')}
                    // the double to throw at is the big figure already: not again under the title
                    subtitle={over ? definition.over?.label(replay.result) ?? t('Result') : definition.heroTarget || definition.noteTarget ? undefined : target}
                    rows={overRow ? [overRow] : [{
                        player: running.player,
                        isTurn: true,
                        // the big figures say it all already
                        line: definition.heroFigures ? null : status.map(([label, value], index) => <span key={label}>{index > 0 && ' · '}{label}{' '}<strong>{value}</strong></span>),
                        // where the player stands with these settings: the best, the usual result, the level of the latest attempts
                        note: standingNote,
                        // the big figure, with its unit smaller beside it (Bob's 27: "441 points"); without
                        // one the figures on their tiles are the big part (Scoring)
                        // a bust (Shortest leg) says so in place of the score, as in X01, until the visit is entered
                        score: busted ? t('BUST') : definition.hero
                            ? definition.heroUnit
                                ? <>{definition.hero(view.state, ctx)}<span className="rules-hero-unit">{definition.heroUnit(view.state, ctx)}</span></>
                                // a finish just checked out counts down to 0 (until Enter score the attempt stays in view)
                                : verdict?.kind === 'is-out' ? 0 : definition.hero(view.state, ctx)
                            : heroFigures || target,
                        // the double to throw at in the accent, played again when it changes (also by an undo)
                        scoreClass: busted ? 'is-bust' : definition.heroTarget ? 'rules-hero-target' : '',
                        pop: ton,
                        scoreKey: definition.heroTarget ? `${target}-${undone?.count ?? 0}` : undefined,
                        // the way out to throw, as in X01; without one the target (or what the training stands at);
                        // then the figures on their tiles, when the big figure is something else
                        below: <>
                            {verdict ? <span className={`x01-live-route rules-attempt-verdict ${verdict.kind}`} role="status">{verdict.text}</span>
                                // a bust: no way out until the visit is entered, as in X01 (the line stays, the header does not jump)
                                : busted && ways ? <span className="x01-live-route" aria-hidden="true" />
                                : ways?.routes[0] ? <span className="x01-live-route"><RouteLine routes={ways.routes} /></span>
                                : ways?.setup ? <span className="x01-live-route is-setup">{formatRoute(ways.setup.darts)}</span>
                                : ways?.tip?.darts ? <span className="x01-live-route is-setup">{formatRoute(ways.tip.darts)}</span>
                                    : definition.noteTarget
                                        // the double to throw at under the points, in the accent (played again when it
                                        // changes, also by an undo), and the curve of the points so far
                                        ? <span className="rules-hero-below">
                                            <span key={`${target}-${undone?.count ?? 0}`} className="rules-hero-double">{definition.heroNote(view.state, ctx)}</span>
                                            {definition.progress && <RulesProgress points={definition.progress(view.state, ctx)} length={definition.progressLength} />}
                                        </span>
                                        : definition.heroNote
                                            // the score of the training (e.g. the darts so far): big and white, not a small way out
                                            ? <span className="x01-live-route rules-hero-note tabular-nums">{definition.heroNote(view.state, ctx)}</span>
                                            // nothing more when tiles or the double to throw at are the big part, but a
                                            // training with ways out keeps their line empty: the header does not jump
                                            // when there is no finish (Shortest leg on 501, a bogey number)
                                            : !heroFigures && !definition.heroTarget ? <span className="x01-live-route">{target}</span>
                                                : definition.checkout && <span className="x01-live-route" aria-hidden="true" />}
                            {definition.hero && heroFigures}
                            {/* the hit rate after every dart, under the figures (Treble practice, Bull practice, …),
                                or the average after every visit (Scoring) */}
                            {countsHits && <span className="rules-hero-rate">
                                <RulesProgress
                                    points={hitRatePoints(definition, [...running.darts, ...pending], replay.settings, usualRate)}
                                    length={curveLength(definition, replay.settings)}
                                    reference={usualRate}
                                    label={averageCurve
                                        ? usualRate == null ? t('Average after every visit') : t('Average after every visit, your usual average {{average}}', { average: Number(usualRate).toFixed(1) })
                                        : usualRate == null ? t('Hit rate after every dart') : t('Hit rate after every dart, your usual rate {{rate}} %', { rate: usualRate })}
                                />
                            </span>}
                        </>,
                    }]}
                />
                <div className="row g-4 justify-content-center x01-play">
                    <div className={over ? 'col-12' : 'col-12 col-lg-7'}>
                        {/* every double in turn: done in the colour of what it took, the one now in the accent */}
                        {doubles && <RulesDoubles cells={doubles} label={definition.doublesLabel} live className="mb-3" />}
                        {/* the danger zone above the input; on a phone it floats at the bottom instead (below) */}
                        {dangerStrip('d-none d-md-flex')}
                        {over
                            // the end, where the darts were entered: the result, saved once confirmed, or the last dart back
                            ? <div className={`rules-over ${newBest ? 'is-best' : ''}`} role="status">
                                <i className={`pi ${newBest ? 'pi-trophy' : 'pi-flag'} rules-over-icon`} aria-hidden="true" />
                                <span className="rules-over-title">{newBest ? t('New personal best!') : t('Training over')}</span>
                                {/* the result against the best so far, or the first one with these settings (with a
                                    layout of its own only a new best: the header says the best and the usual) */}
                                {(!overLayout || newBest) && <span className="rules-over-result">
                                    {newBest
                                        ? t('{{result}}: your best so far was {{best}}.', { result: definition.format(replay.result.score), best: definition.format(standing.best) })
                                        : standing?.attempts
                                            ? t('{{result}}: your best is {{best}}, usually {{usual}}.', { result: definition.format(replay.result.score), best: definition.format(standing.best), usual: definition.format(standing.usual) })
                                            : t('{{result}}: your first result with these settings.', { result: definition.format(replay.result.score) })}
                                </span>}
                                {overFigures}
                                <span className="rules-over-hint">{t('Save the result, or undo the last dart if it was entered wrong.')}</span>
                                <div className="rules-over-actions">
                                    <Button label={t('Save the result')} icon="pi pi-check" size="small" onClick={saveFinished} autoFocus />
                                    <Button label={t('Undo dart')} icon="pi pi-undo" size="small" severity="secondary" onClick={undoDart} />
                                    <Button label={t('Don\'t save')} size="small" text severity="secondary" onClick={askToStop} />
                                </div>
                            </div>
                        : definition.input === 'hitmiss'
                            ? <div className="rules-hitmiss">
                                <Button label={t('Hit')} icon="pi pi-check" onClick={() => throwDart('H')} />
                                <Button label={t('Miss')} icon="pi pi-times" severity="secondary" onClick={() => throwDart('M')} />
                            </div>
                            : coachBoard
                                ? <div className="x01-board-plain"><div className="x01-board-col"><DartBoard handleClick={(value, point) => throwDart(value, point)} canThrow={!visitFull} markers={coachMarkers} /></div></div>
                            : buttons
                                ? <div className={`rules-hitmiss is-${buttons.length}`}>
                                    {/* with a dart: the dart big, its word under it; otherwise an icon and the word */}
                                    {buttons.map(button => (button.dart
                                        ? <Button key={button.value} severity={button.severity} aria-label={button.label} className="rules-dart-button" onClick={() => throwDart(button.value)}>
                                            <span className="rules-dart-button-dart" aria-hidden="true">{button.dart}</span>
                                            <span className="rules-dart-button-word" aria-hidden="true">{button.label}</span>
                                        </Button>
                                        : <Button key={button.value} label={button.label} icon={button.icon} severity={button.severity} onClick={() => throwDart(button.value)} />))}
                                </div>
                            : input === 'keypad'
                                ? <DartKeypad canThrow={!visitFull} onDart={throwDart} onClearLast={undoDart} entered={pending.length} />
                                : <div className="x01-board-plain"><div className="x01-board-col"><DartBoard handleClick={(value, point) => { if (!visitFull) remember(value, point); throwDart(value); }} canThrow={!visitFull} markers={boardMarkers} /></div></div>}
                    </div>
                    {/* once over the card says it all: no visit to enter */}
                    {!over && <div className="col-12 col-lg-5 d-flex flex-column gap-4">
                        {/* the board or the keypad in the panel's header, as in the games; with them the
                            panel is the visit as in X01 ("Anna's visit") */}
                        <Panel header={staged ? <>{running.player?.nickname}{t('\'s visit')}</> : t('Training')} className={quick ? 'rules-quick-panel' : 'x01-input'} icons={quick || coachBoard ? null : (
                            <SelectButton
                                value={input}
                                options={INPUTS}
                                onChange={(e) => chooseInput(e.value)}
                                itemTemplate={(option) => <span className="d-inline-flex align-items-center gap-1"><i className={option.icon} aria-hidden="true" />{option.label}</span>}
                                className="p-selectbutton-pills pills-inline x01-input-switch"
                                aria-label={t('Enter the darts with')}
                            />
                        )}>
                            {/* the figures of the header again, unless they are all big there */}
                            {!definition.heroFigures && <Status items={status} changed={changed} flash={undone?.count} />}
                            {/* with the board or the keypad the three darts of the visit as the fields of X01,
                                each with its × (on a phone they are in the bar at the bottom) */}
                            {staged && !over &&
                                <div className={`x01-darts rules-visit-fields ${definition.heroFigures ? '' : 'mt-3'}`} aria-label={t('Darts of this visit')}>
                                    {/* after a bust only the darts thrown, as in X01 */}
                                    {[0, 1, 2].filter(index => !busted || index < pending.length).map(index => (
                                        <label key={index} className="x01-dart-field">
                                            <span className="x01-dart-label">{t('Dart')}{' '}{index + 1}</span>
                                            <span className="x01-dart-box">
                                                <InputText name={`d-${index + 1}`} value={visitDarts[index] ?? ''} readOnly tabIndex={-1} className="x01-dart-input" />
                                                {visitDarts[index] &&
                                                    <button type="button" className="x01-dart-clear" title={t('Clear this dart')} aria-label={t('Clear dart {{value}}', { value: index + 1 })} onClick={() => clearDart(index)}>
                                                        <i className="pi pi-times" aria-hidden="true" />
                                                    </button>}
                                            </span>
                                        </label>
                                    ))}
                                </div>}
                            {/* the three darts of the visit: hit or miss (or the field), the next one framed */}
                            {!staged && <ol className={`rules-visit ${staged ? 'is-staged' : ''} ${definition.heroFigures ? '' : 'mt-3'}`} aria-label={t('Darts of this visit')}>
                                {[0, 1, 2].map(index => {
                                    const dart = visitDarts[index];
                                    const kind = dart === 'H' ? 'is-hit' : dart === 'M' ? 'is-miss' : dart ? 'is-thrown' : index === visitDarts.length && !visitFull ? 'is-next' : 'is-empty';
                                    const flash = undone && index === visitDarts.length;
                                    return (
                                        <li key={flash ? `${index}-${undone.count}` : index} className={`rules-visit-dart ${kind} ${flash ? 'is-undone' : ''}`} aria-current={kind === 'is-next' ? 'step' : undefined}>
                                            <span className="rules-visit-number">{t('Dart {{number}}', { number: index + 1 })}</span>
                                            <span className="rules-visit-mark">
                                                {dart === 'H' ? <><i className="pi pi-check" aria-hidden="true" />{t('Hit')}</>
                                                    : dart === 'M' ? <><i className="pi pi-times" aria-hidden="true" />{t('Miss')}</>
                                                        : dart ? buttonLabel(dart) : '–'}
                                            </span>
                                        </li>
                                    );
                                })}
                            </ol>}
                            {lastDarts.length > 0 && !over &&
                                <p className={`rules-last-darts ${staged ? 'is-staged' : ''}`} aria-label={t('Last darts')}>
                                    <span className="text-faint">{t('Last darts')}</span>
                                    {lastDarts.map((dart, index) => (
                                        <span key={`${running.darts.length}-${index}`} className={`rules-last-dart ${lastTone(dart, index)}`}>
                                            {dart === 'H' ? t('Hit') : dart === 'M' ? t('Miss') : buttonLabel(dart)}
                                        </span>
                                    ))}
                                </p>}
                            {/* after an undo: where it stands again */}
                            {undone && <p key={undone.count} className="rules-undone" role="status"><i className="pi pi-undo" aria-hidden="true" />{t('Dart {{dart}} undone: {{target}} again', { dart: visitDarts.length + 1, target })}</p>}
                            {/* as in X01: the visit and what it leaves, Enter score over the width and Undo as a
                                small red square beside it (on a phone the bar at the bottom has them: not twice) */}
                            {staged && !over &&
                                <div className="x01-visit-bar rules-visit-desk">
                                    <div className={`x01-visit-total ${busted ? 'is-bust' : ''}`} aria-live="polite">
                                        {busted
                                            ? <span><strong>{t('Bust')}</strong>{' '}{t('· the score stays at')}{' '}{view.state.left}</span>
                                            : view.state.left != null
                                            ? <span>{t('Visit')}{' '}<strong>{visitDarts.reduce((sum, dart) => sum + parseDart(dart).points, 0)}</strong>{' '}{t('· leaves')}{' '}<strong>{view.state.out && visitDarts.length ? 0 : view.state.left}</strong>
                                                {/* the average so far where the training has one (Shortest leg) */}
                                                {averageNow != null && <>{' · '}{t('Average')}{' '}<strong>{averageNow}</strong></>}</span>
                                            : visitTotal(visitDarts) != null
                                                ? <span>{t('Visit')}{' '}<strong>{visitTotal(visitDarts)}</strong></span>
                                                : status.map(([label, value], index) => <span key={label}>{index > 0 && ' · '}{label}{' '}<strong>{value}</strong></span>)}
                                    </div>
                                    <div className="x01-visit-actions">
                                        <Button id="submitThrows" label={t('Enter score')} icon="pi pi-check" className="justify-content-center x01-enter" onClick={enterVisit} />
                                        <Button aria-label={t('Undo dart')} tooltip={t('Undo dart')} tooltipOptions={{ position: 'top' }} icon="pi pi-undo" severity="danger" className="x01-undo" disabled={!canUndo} onClick={undoDart} />
                                        <Button aria-label={t('Stop training')} tooltip={t('Stop training')} tooltipOptions={{ position: 'top' }} icon="pi pi-stop" severity="secondary" className="x01-undo rules-stop-square" onClick={askToStop} />
                                    </div>
                                </div>}
                            {/* Undo and Stop in one row (once over, Undo is beside Save the result); with the
                                board or the keypad Stop is a square beside Undo, on a phone here as the bar has no room */}
                            <div className={`d-flex flex-wrap gap-2 justify-content-center mt-3 ${staged && !over ? 'd-md-none' : ''}`}>
                                {!over && !staged && <Button label={t('Undo dart')} icon="pi pi-undo" severity="secondary" outlined disabled={!canUndo} onClick={undoDart} />}
                                {/* stopping drops the darts (after asking): the soft red of what cannot be undone, Undo dart beside it grey */}
                                <Button label={t('Stop training')} icon="pi pi-stop" severity="danger" onClick={askToStop} />
                            </div>
                        </Panel>
                        {/* the ways out in a panel of their own, as in X01 */}
                        {ways && <Panel header={t('Ways out')} className="x01-ways-panel">
                            {busted ? <p className="text-subtle fs-8 m-0">{t('Bust: the score stays as it was.')}</p> : <TrainingWaysOut ways={ways} />}
                        </Panel>}
                    </div>}
                </div>
                {/* on a phone the panel is below the board or the keypad: the darts of the visit,
                    where the training stands and Undo float above the menu bar, as in X01 */}
                {/* with Hit and Miss the danger zone floats on its own above the menu bar */}
                {quick && danger && <div className="rules-danger-dock d-md-none">{dangerStrip()}</div>}
                {/* once over, the result's buttons are where the board was: no bar */}
                {!quick && !over &&
                    // the danger zone on top of the bar, one piece with it
                    <div className={`x01-visit-bar is-floating rules-visit-bar d-md-none ${danger ? 'has-danger' : ''}`}>
                        {dangerStrip()}
                        {lastVisit.length > 0 &&
                            <p className="rules-bar-last" aria-label={t('Last visit')}>
                                <span>{t('Last visit')}</span>
                                <span className="rules-bar-last-darts">{lastVisit.join(' ')}</span>
                                {visitTotal(lastVisit) != null && <strong className="tabular-nums">{visitTotal(lastVisit)}</strong>}
                            </p>}
                        <div className="x01-visit-bar-darts" aria-hidden="true">
                            {[0, 1, 2].map(index => <span key={index} className={visitDarts[index] ? '' : 'is-empty'}>{visitDarts[index] ?? '–'}</span>)}
                            {visitTotal(visitDarts) != null && <strong className="rules-bar-total tabular-nums">{visitTotal(visitDarts)}</strong>}
                        </div>
                        <div className={`x01-visit-total ${busted ? 'is-bust' : ''}`} aria-live="polite">
                            {busted
                                ? <span><strong>{t('Bust')}</strong>{' '}{t('· the score stays at')}{' '}{view.state.left}</span>
                                : status.map(([label, value], index) => <span key={label}>{index > 0 && ' · '}{label}{' '}<strong>{value}</strong></span>)}
                        </div>
                        <div className="x01-visit-actions">
                            <Button label={t('Enter score')} icon="pi pi-check" className="justify-content-center x01-enter" onClick={enterVisit} />
                            <Button icon="pi pi-undo" severity="danger" className="x01-undo" aria-label={t('Undo dart')} disabled={!canUndo} onClick={undoDart} />
                        </div>
                    </div>
                }
                {/* a 180 and a high finish: the gold burst of a game; the other big moments their own scene */}
                <OneEightyCelebration celebration={visitMoment?.kind === 'oneEighty' ? visitMoment : visitMoment?.kind === 'checkout' ? { ...visitMoment, number: String(visitMoment.checkout), words: t('Checkout!'), sign: String(visitMoment.checkout) } : null} onDone={endVisitMoment} />
                <BigFish moment={visitMoment?.kind === 'bigFish' ? visitMoment : null} onDone={endVisitMoment} />
                <PerfectLeg moment={visitMoment?.kind === 'nineDarter' ? visitMoment : null} onDone={endVisitMoment} />
                <BullFinish moment={visitMoment?.kind === 'bull' ? visitMoment : null} onDone={endVisitMoment} />
                <BedAndBreakfast moment={visitMoment?.kind === 'bedAndBreakfast' ? visitMoment : null} onDone={endVisitMoment} />
                <Toast ref={toast} position="bottom-right" />
                <ConfirmDialog />
            </div>
        );
    }

    const missing = players.length ? null : t('Choose a player');
    const chosen = chosenLabels(definition, settings);

    return (
        <div className="container-fluid p-4 border-0">
            {/* the way up above the setup, in line with the panels below */}
            <div className="row justify-content-center">
                <div className="col-12 col-xl-10">{header}</div>
            </div>
            <div className="row g-4 justify-content-center">
                {finished &&
                    // as wide as the setup and the scoreboard below together
                    <div className="col-12 col-xl-10">
                        <TrainingResult
                            definition={definition}
                            finished={finished}
                            // as after a game: again on the left, the setup behind the divider
                            actions={<>
                                <div className="result-hero-again">
                                    <Button label={t('Again')} icon="pi pi-replay" size="small" onClick={() => start(finished.saved?.player ?? players[0])} disabled={!players[0] && !finished.saved} />
                                </div>
                                <span className="result-hero-actions-divider" aria-hidden="true" />
                                <Button label={t('Change the setup')} icon="pi pi-sliders-h" size="small" severity="secondary" text onClick={() => setFinished(null)} />
                            </>}
                        />
                    </div>
                }
                {/* the coach: where the darts went and what stands out, with a tip (Singles and Treble practice) */}
                {finished && definition.coachMode &&
                    <div className="col-12 col-xl-10">
                        <CoachCard kind={kind} training={finished} playerId={finished.player?.id} />
                    </div>
                }
                {/* what it did for one's own weekly goals, as wide as the result */}
                {(finished?.saved?.goalsReached?.length > 0 || finished?.saved?.practiceGoals?.some(goal => !goal.reached)) &&
                    <div className="col-12 col-xl-10">
                        <PracticeGoalNews goals={finished.saved.practiceGoals} reached={finished.saved.goalsReached ?? []} />
                    </div>
                }
                {(finished?.saved?.newBadges?.length > 0 || finished?.saved?.clubBadges?.length > 0) &&
                    // on a panel of their own, as wide as the result; the club's below the player's
                    <div className="col-12 col-xl-10">
                        <Panel header={t('New badges')}>
                            <div className="d-flex flex-column gap-4">
                                <NewBadges groups={[{ player: finished.saved.player, badges: finished.saved.newBadges ?? [] }]} heading={false} />
                                <ClubBadgeNews badges={finished.saved.clubBadges ?? []} training />
                            </div>
                        </Panel>
                    </div>
                }
                {/* after a training the scoreboard comes first on a narrow screen, where the new entry is seen */}
                <div className="col-12 col-xl-6 order-2 order-xl-1">
                    <Panel header={definition.title} icons={rulesButton}>
                        {rules}
                        {/* the open rules start with the description already */}
                        {!rules && <p className="text-subtle fs-7 mt-0">{definition.description}</p>}
                        {/* as the game setups: the last setup, with a way to start fresh */}
                        {remembered && <GameSetupMemory training onReset={() => { clearSetup(memoryKey); setRemembered(null); setSettings(settingsOf(definition, {})); setPlayers([]); }} />}
                        <p className="game-setup-section-title">{t('Player')}</p>
                        <PlayerPicker selected={players} onChange={setPlayers} initialIds={remembered?.playerIds} single minPlayers={1} key={remembered ? 'remembered' : 'fresh'} />
                        {/* as the other setups: the options under a section of their own */}
                        {(definition.options ?? []).length > 0 && <p className="game-setup-section-title mt-4">{t('Training')}</p>}
                        {/* two options side by side where there is room, as the in and out of a game's setup */}
                        <div className="row g-3">
                            {(definition.options ?? []).map(option => (
                                // an option alone beside a wide one (Scoring: the darts over the mode) takes the width too
                                <div className={definition.options.filter(other => !other.wide).length > 1 && !option.wide ? 'col-12 col-md-6' : 'col-12'} key={option.key}>
                                    <div className="setting-box h-100">
                                        <p className="setting-title">{option.label}</p>
                                        <div className="d-flex justify-content-center">
                                            <SelectButton
                                                value={settings[option.key]}
                                                onChange={(e) => e.value !== null && e.value !== undefined && setSettings({ ...settings, [option.key]: e.value })}
                                                options={option.values}
                                                // four or more short ones (the singles 20, 19, 18, 16): narrower, so they stay in one row on a phone
                                                className={`p-selectbutton-pills flex-wrap justify-content-center ${option.values.length >= 4 && option.values.every(value => String(value.label).length <= 3) ? 'pills-fit' : ''}`}
                                                aria-label={option.label}
                                            />
                                        </div>
                                        {/* what an option does, faint under it (the Coach mode) */}
                                        {option.hint && <p className="text-faint fs-8 text-center mt-2 mb-0">{option.hint}</p>}
                                    </div>
                                </div>
                            ))}
                        </div>
                        <GameSetupStart
                            summary={[definition.title, ...chosen, players[0]?.nickname].filter(Boolean).join(' · ')}
                            missing={missing}
                            onStart={() => start()}
                            label={t('Start training')}
                        />
                    </Panel>
                </div>
                <div className={`col-12 col-xl-4 ${finished ? 'order-1' : 'order-3'} order-xl-2`}>
                    <RulesTrainingBoard definition={definition} version={boardVersion} highlight={finished?.saved?.id} highlightRecord={Boolean(finished?.saved?.isRecord)} settings={settings} onPick={(picked) => setSettings(current => ({ ...current, ...picked }))} />
                </div>
            </div>
            {celebration && <Celebration {...celebration} onClose={() => setCelebration(null)} />}
            <Toast ref={toast} position="bottom-right" />
        </div>
    );
};

// a fresh page for each kind, so going from one training to another (the coach's exercise) starts clean
const RulesTrainingPage = () => {
    const { kind } = useParams();
    return <RulesTraining key={kind} />;
};

export default RulesTrainingPage;
