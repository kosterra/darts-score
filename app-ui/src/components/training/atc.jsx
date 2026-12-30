import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Panel } from 'primereact/panel';
import { Toast } from 'primereact/toast';
import { Button } from 'primereact/button';
import { SelectButton } from 'primereact/selectbutton';

import PlayerPicker from '../game_config/config_components/player.picker';
import GameSetupMemory from '../game_config/config_components/game.setup.memory';
import GameSetupStart from '../game_config/config_components/game.setup.start';
import ATCScoreboard from './atc.scoreboard';
import ATCModeConfig from './atc.mode.config';
import ATCStopwatch from './atc.stopwatch';
import ATCTrainingLive from './atc.training.live';
import ATCDartsResult from './atc.darts.result';
import ATCTrainingSummary from './atc.training.summary';
import ATCService from "../../services/atc.service";
import ClubService from '../../services/club.service';
import { useAuth } from '../../utils/auth.context';
import ATCConfigOptions from './atc.config.options';
import Celebration from '../badges/celebration';
import NewBadges from '../badges/new.badges';
import { ClubBadgeNews } from '../badges/club.badges';
import PracticeGoalNews from '../goals/practice.goal.news';
import useStopwatch from '../../utils/use.stopwatch';
import useClockMoment from '../../utils/use.clock.moment';
import ClockMoment from '../games/common/clock.moments';
import useWakeLock from '../../utils/use.wake.lock';
import useCountdown from '../../utils/use.countdown';
import useAtcRound from '../../utils/use.atc.round';
import { roundResults } from '../../utils/atc.darts';
import { resultLine, scoreboardRows } from '../../utils/atc.scoreboard';
import { clearSetup, loadSetup, saveSetup } from '../../utils/setup.memory';
import { t } from '../../utils/i18n';
import { playLevelOf } from '../../utils/play.levels';
import useGameRules from '../games/common/game.rules';

const SCORINGS = [
    { label: t('Against the clock'), value: 'Time', description: t('Stop the clock with your last hit; the fastest time wins.') },
    { label: t('Fewest darts'), value: 'Darts', description: t('Tap Hit or Miss for every dart; 21 is perfect. Against others: an Around the Clock game.') },
];

const names = (players) => players.length > 1
    ? t('{{join}} and {{nickname}}', { join: players.slice(0, -1).map(player => player.nickname).join(', '), nickname: players.at(-1).nickname })
    : players[0]?.nickname ?? '';

const ATC = () => {
    // the rules, opened from the title of the panel
    const [rulesButton, rules] = useGameRules('clock');
    const { user, activeClub } = useAuth();
    // the player the logged-in user plays as in this club, for "Mine" on the scoreboard
    const [myPlayerId, setMyPlayerId] = useState(null);
    // a round with the fewest darts survives a reload: the page comes back to it
    const roundState = useAtcRound();
    const active = roundState.active;
    // a favourite on the dashboard starts the training at once: { startAs: the player }, its setup remembered
    const location = useLocation();
    const navigate = useNavigate();
    const startAs = active ? null : location.state?.startAs ?? null;
    // the page starts set up like the last training
    const [remembered, setRemembered] = useState(() => active ? null : loadSetup('atc'));
    const [players, setPlayers] = useState(() => active?.players ?? (startAs ? [startAs] : []));
    const [scoring, setScoring] = useState(() => active ? 'Darts' : remembered?.settings?.scoring ?? 'Time');
    const [mode, setMode] = useState(() => active?.mode ?? remembered?.settings?.mode ?? ATCConfigOptions.modeOptions.default);
    const [atcEntries, setATCEntries] = useState([]);
    const [saving, setSaving] = useState(false);
    // the result of the round just played: { players, mode, results, order, saved, saving, error }
    const [finished, setFinished] = useState(null);
    // what to celebrate after a training: { title, subtitle, player, badgeGroups }
    const [celebration, setCelebration] = useState(null);
    // the badges the last training earned, shown under it
    const [earned, setEarned] = useState([]);
    // the club badges the last training tipped
    const [clubEarned, setClubEarned] = useState([]);
    // what the trainings just saved did for one's own weekly goals: { goals, reached }
    const [goalNews, setGoalNews] = useState(null);
    // shown once the new trainings have reached their places on the scoreboard
    const pendingCelebration = useRef(null);
    // the scoreboard has its own mode and scoring; it follows the setup and the training just saved
    const [scoreboardView, setScoreboardView] = useState(() => ({ period: 'all', list: 'best', mode, scoring }));
    // reloads the scoreboard, e.g. after a training was saved
    const [entriesVersion, setEntriesVersion] = useState(0);
    // the trainings just saved, shown moving up once the scoreboard has loaded them
    const pendingArrival = useRef(null);
    const entriesRequest = useRef(0);
    // whether the moment of the last dart covers the scoreboard, and the arrival waiting for it
    const momentCovers = useRef(false);
    const heldArrival = useRef(null);
    // the trainings just saved: they move up the scoreboard; { ids, entries }
    const [arrival, setArrival] = useState(null);
    const finishing = useRef(false);
    const toast = useRef(null);

    const [withCountdown, setWithCountdown] = useState(remembered?.settings?.countdown ?? true);
    const watch = useStopwatch();
    const countdown = useCountdown(watch.start);
    // players, scoring and mode stay as they are from the start until the training is saved or dropped
    const inProgress = watch.running || watch.elapsedMs > 0 || countdown.count !== null || Boolean(active);
    useWakeLock(inProgress);

    const darts = scoring === 'Darts';
    const player = players[0];
    // the setup, then the training: it stays after a time is saved or a round is
    // over, for the next attempt, until "Settings" goes back
    const [stage, setStage] = useState(() => active || startAs ? 'training' : 'setup');
    // started once: a reload or the way back does not start it again
    useEffect(() => {
        if (location.state?.startAs) navigate(location.pathname, { replace: true, state: null });
    }, [location, navigate]);
    const playing = stage === 'training' || inProgress || Boolean(finished);
    const panelRef = useRef(null);

    // the play area moves up when the setup folds: bring it into view
    useEffect(() => {
        if (!playing) return;
        const top = panelRef.current?.getBoundingClientRect().top ?? 0;
        if (top < 0) panelRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, [playing]);

    // a new mode or scoring in the setup: the scoreboard shows it too
    useEffect(() => {
        setScoreboardView(view => ({ ...view, mode, scoring }));
    }, [mode, scoring]);

    // the trainings loaded, with those just saved moving up to their places
    const show = useCallback((entries) => {
        setATCEntries(entries);
        if (!pendingArrival.current) return;
        const coming = pendingArrival.current;
        // "best per player" only lists personal bests: a training that is not
        // one would not be seen moving up, so the scoreboard shows all attempts
        setScoreboardView(view => {
            if (view.list !== 'best') return view;
            const listed = new Set(scoreboardRows(entries, view).map(row => row.entry.id));
            return coming.ids.every(id => listed.has(id)) ? view : { ...view, list: 'all' };
        });
        setArrival(coming);
        pendingArrival.current = null;
    }, []);

    useEffect(() => {
        const request = ++entriesRequest.current;
        if (!pendingArrival.current) setArrival(null);
        ATCService.loadATCEntries(scoreboardView.mode, scoreboardView.scoring).then(entries => {
            // only the answer to the latest request counts
            if (request !== entriesRequest.current) return;
            if (pendingArrival.current && momentCovers.current) {
                heldArrival.current = () => { if (request === entriesRequest.current) show(entries); };
                return;
            }
            show(entries);
        }).catch(() => {});
    }, [scoreboardView.mode, scoreboardView.scoring, entriesVersion, show]);

    // shows the trainings just saved on the scoreboard of their mode and scoring
    const showOnScoreboard = (savedMode, savedScoring, entries) => {
        pendingArrival.current = { ids: entries.map(entry => entry.id), entries };
        setScoreboardView(view => ({ ...view, mode: savedMode, scoring: savedScoring }));
        setEntriesVersion(version => version + 1);
    };

    const userId = user?.id;
    const clubId = activeClub?.id;
    useEffect(() => {
        if (!userId || !clubId) return;
        ClubService.findPlayerOfUser(clubId, userId).then(found => setMyPlayerId(found?.id ?? null)).catch(() => setMyPlayerId(null));
    }, [userId, clubId]);

    const rows = useMemo(() => scoreboardRows(atcEntries, { ...scoreboardView, myPlayerId }), [atcEntries, scoreboardView, myPlayerId]);

    // the big moments of a round with the fewest darts: the clock strikes twelve, on a roll
    const [clockMoment, endClockMoment] = useClockMoment(active?.round ?? null, {
        nameOf: (playerId) => active?.players.find(entry => entry.id === playerId)?.nickname ?? '',
        indexOf: (playerId) => active?.round.order.indexOf(playerId) ?? 0,
    });
    // on a narrow screen the scoreboard is under the round, where the moment of the last
    // dart plays over it: the trainings just saved wait for it, so they are seen moving up
    momentCovers.current = Boolean(clockMoment) && !window.matchMedia?.('(min-width: 1200px)').matches;
    useEffect(() => {
        if (clockMoment || !heldArrival.current) return;
        const release = heldArrival.current;
        heldArrival.current = null;
        release();
    }, [clockMoment]);

    // every player's personal best in the mode and scoring being played, from the
    // scoreboard (which follows the setup): the time in hundredths, or the fewest darts
    const bestOf = useCallback((wanted, playerId) => {
        if (scoreboardView.mode !== mode || scoreboardView.scoring !== wanted) return null;
        const values = atcEntries
            .filter(entry => entry.player?.id === playerId && (entry.mode ?? mode) === mode)
            .map(entry => wanted === 'Time' ? entry.timeMs : entry.darts)
            .filter(value => Number.isFinite(value) && value > 0);
        return values.length ? Math.min(...values) : null;
    }, [atcEntries, scoreboardView.mode, scoreboardView.scoring, mode]);

    // where the player of a round with the fewest darts stands in its mode, for the header: the
    // fewest darts, the usual darts of the latest ten rounds, the level played at most often in them
    const standing = useMemo(() => {
        const id = active?.players?.[0]?.id;
        if (!id || scoreboardView.mode !== active.mode || scoreboardView.scoring !== 'Darts') return null;
        const own = atcEntries
            .filter(entry => entry.player?.id === id && (entry.mode ?? active.mode) === active.mode && Number.isFinite(entry.darts) && entry.darts > 0)
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        if (!own.length) return { attempts: 0, best: null, usual: null, level: null };
        const recent = own.slice(0, 10);
        const counts = new Map();
        recent.forEach(entry => {
            const level = playLevelOf(entry, id)?.level;
            if (level) counts.set(level, (counts.get(level) ?? 0) + 1);
        });
        // the level reached most often, the newer first on a tie
        const level = [...counts.entries()].reduce((most, entry) => (!most || entry[1] > most[1] ? entry : most), null)?.[0] ?? null;
        return {
            attempts: own.length,
            best: Math.min(...own.map(entry => entry.darts)),
            usual: Math.round(recent.reduce((sum, entry) => sum + entry.darts, 0) / recent.length),
            level,
        };
    }, [active, atcEntries, scoreboardView.mode, scoreboardView.scoring]);

    // against the clock: where the time just saved ended up
    const timeResult = useMemo(() => {
        const saved = !darts && arrival?.entries?.[0];
        if (!saved) return null;
        const line = resultLine(rows, saved);
        return saved.isRecord ? [t('New personal best'), line].filter(Boolean).join(' · ') : line;
    }, [darts, arrival, rows]);

    const onArrived = (arrivedRows) => {
        const waiting = pendingCelebration.current;
        pendingCelebration.current = null;
        // after the podium moment, if there was one: its confetti has flown, the card comes alone
        const podium = arrivedRows.some(row => row.rank <= 3);
        if (waiting) setTimeout(() => setCelebration({ ...waiting, confetti: !podium }), podium ? 2200 : 400);
    };

    // records first, then new badges; nothing to celebrate gives null
    const celebrationFor = (savedTrainings) => {
        const records = savedTrainings.filter(({ saved }) => saved.isRecord);
        const badgeGroups = savedTrainings.filter(({ saved }) => saved.newBadges?.length > 0).map(({ player: who, saved }) => ({ player: who, badges: saved.newBadges }));
        setEarned(badgeGroups);
        setClubEarned(savedTrainings.flatMap(({ saved }) => saved.clubBadges ?? []));
        // only one's own training answers with the goals
        const own = savedTrainings.filter(({ saved }) => saved.practiceGoals);
        setGoalNews(own.length ? { goals: own.at(-1).saved.practiceGoals, reached: own.flatMap(({ saved }) => saved.goalsReached ?? []) } : null);
        if (!records.length && !badgeGroups.length) return null;
        const what = `${mode}${darts ? t(' with the fewest darts') : ''}`;
        return {
            title: records.length ? t('New personal best!') : t('New badge!'),
            subtitle: records.length
                ? t('A new personal best in {{what}}{{value}}', { what: what, value: savedTrainings.length > 1 ? ` for ${names(records.map(({ player: who }) => who))}` : '' })
                : t('Training complete'),
            player: (records[0] ?? savedTrainings.find(({ saved }) => saved.newBadges?.length > 0)).player,
            badgeGroups,
        };
    };

    const rememberSetup = () => saveSetup('atc', { settings: { mode, scoring, countdown: withCountdown }, players });

    const startFresh = () => {
        clearSetup('atc');
        setRemembered(null);
        setScoring('Time');
        setMode(ATCConfigOptions.modeOptions.default);
        setWithCountdown(true);
        setPlayers([]);
    };

    const changeScoring = (value) => {
        setScoring(value);
        setFinished(null);
    };

    const saveChallenge = async (timeMs) => {
        setSaving(true);
        rememberSetup();
        try {
            const saved = await ATCService.createATCEntry({ scoring: 'Time', timeMs, mode, player: { id: player.id } });
            watch.reset();
            pendingCelebration.current = celebrationFor([{ player, saved }]);
            showOnScoreboard(mode, 'Time', [saved]);
        } catch {
            toast.current.show({ severity: 'error', summary: t('Training not saved'), detail: t('The time is still here: try saving again.'), life: 4000 });
        } finally {
            setSaving(false);
        }
    };

    const startRound = (order = players) => {
        rememberSetup();
        setFinished(null);
        setArrival(null);
        roundState.start(order, mode);
    };

    // saves everybody's result in the order they finished; what is saved is noted
    // in the round, so trying again (or a reload) does not save anything twice
    const saveRound = async (result) => {
        setFinished({ ...result, saving: true, error: false });
        const saved = { ...result.saved };
        try {
            for (const id of result.order) {
                if (saved[id]) continue;
                const { darts: count, perTarget } = result.results.find(({ playerId }) => playerId === id);
                saved[id] = await ATCService.createATCEntry({
                    scoring: 'Darts', mode: result.mode, darts: count, dartsPerTarget: perTarget, session: result.session, player: { id },
                });
                roundState.update(() => ({ saved: { ...saved } }));
            }
        } catch {
            setFinished({ ...result, saved, saving: false, error: true });
            return;
        } finally {
            finishing.current = false;
        }
        roundState.end();
        setFinished({ ...result, saved, saving: false, error: false });
        const playerOf = (id) => result.players.find(({ id: playerId }) => playerId === id);
        pendingCelebration.current = celebrationFor(result.order.map(id => ({ player: playerOf(id), saved: saved[id] })));
        showOnScoreboard(result.mode, 'Darts', result.order.map(id => saved[id]));
    };

    // the last player is done: save the round
    useEffect(() => {
        if (!active?.round.done || finishing.current) return;
        finishing.current = true;
        saveRound({
            players: active.players,
            mode: active.mode,
            session: active.session,
            results: roundResults(active.round),
            order: active.round.finished,
            saved: active.saved ?? {},
        });
        // only the moment the round is done counts; finishing guards against a second save
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active?.round.done]);

    // play again: the same players, the first one throws last this time
    const playAgain = () => {
        const order = [...finished.players.slice(1), finished.players[0]];
        setPlayers(order);
        startRound(order);
    };

    const cancelRound = () => {
        roundState.end();
        setFinished(null);
    };

    // a round with the fewest darts as the other trainings: the header of the games, Hit and Miss,
    // the panel of the training (the scoreboard waits for the result)
    if (darts && active && !finished) {
        return (
            <div className="col-12">
                <ATCTrainingLive
                    active={active}
                    title={[t('Around the Clock'), active.mode, t('Fewest darts')].join(' · ')}
                    onDart={roundState.dart}
                    onUndo={roundState.undo}
                    onStop={cancelRound}
                    standing={standing}
                    resumed={roundState.resumed}
                />
                {celebration && <Celebration {...celebration} onClose={() => setCelebration(null)} />}
                <ClockMoment moment={clockMoment} onDone={endClockMoment} mode={active.mode} />
                <Toast ref={toast} position="bottom-right" />
            </div>
        );
    }

    return (
        <div className="col-12">
            <div className="row g-4">
                <div className="col-12 col-xl-6">
                    <div ref={panelRef} className="atc-panel-anchor">
                    <Panel header={t('Around the Clock')} icons={rulesButton}>
                        {rules}
                        <div className="container">
                            {playing &&
                                <ATCTrainingSummary
                                    players={active?.players ?? finished?.players ?? players}
                                    mode={active?.mode ?? finished?.mode ?? mode}
                                    scoring={scoring}
                                    onSettings={inProgress || finished?.saving ? undefined : () => { setFinished(null); setArrival(null); setEarned([]); setClubEarned([]); setGoalNews(null); setStage('setup'); }}
                                />
                            }
                            {!inProgress && <NewBadges groups={earned} className="mt-3" />}
                            {!inProgress && clubEarned.length > 0 && <div className="mt-3"><ClubBadgeNews badges={clubEarned} training /></div>}
                            {!inProgress && goalNews && <PracticeGoalNews {...goalNews} className="mt-3" />}
                            {!playing && <>
                            {remembered && <GameSetupMemory training onReset={startFresh} />}
                            <p className="game-setup-section-title">{t('Player')}</p>
                            {/* a fieldset locks every card while a training runs */}
                            <fieldset disabled={inProgress} className="atc-setup-lock">
                                <PlayerPicker
                                    single
                                    minPlayers={1}
                                    selected={players}
                                    onChange={setPlayers}
                                    initialIds={active ? [] : remembered?.playerIds}
                                    key={`${remembered ? 'remembered' : 'fresh'}-${darts ? 'darts' : 'time'}`}
                                />
                            </fieldset>

                            <p className="game-setup-section-title mt-4">{t('Training')}</p>
                            <div className="setting-box d-flex flex-column align-items-center gap-2">
                                <p className="setting-title align-self-stretch">{t('Scoring')}</p>
                                <SelectButton
                                    value={scoring}
                                    options={SCORINGS}
                                    onChange={(e) => e.value && changeScoring(e.value)}
                                    disabled={inProgress}
                                    className="p-selectbutton-pills flex-wrap justify-content-center"
                                    aria-label={t('Scoring')}
                                />
                                <span className="text-faint fs-8 text-center">{SCORINGS.find(option => option.value === scoring).description}</span>
                            </div>
                            <ATCModeConfig atcModeOption={mode} onATCModeChange={setMode} disabled={inProgress} />
                            {/* the setup only, started as every setup: the stopwatch or the round come once the training starts */}
                            <GameSetupStart
                                label={t('Start training')}
                                summary={[SCORINGS.find(option => option.value === scoring).label, mode, names(players)].filter(Boolean).join(' · ')}
                                missing={players.length ? null : t('Choose a player to start.')}
                                onStart={() => { rememberSetup(); setEarned([]); setClubEarned([]); setStage('training'); }}
                            />
                            </>}

                            {playing && <>
                            <p className="game-setup-section-title">{darts ? (finished ? t('Result') : t('Round')) : t('Stopwatch')}</p>
                            {darts
                                ? finished
                                    ? <ATCDartsResult
                                        finished={finished}
                                        // once the scoreboard has it (it may wait for the moment of the last dart)
                                        placeOf={(id) => finished.saved[id] && atcEntries.some(entry => entry.id === finished.saved[id].id) ? resultLine(rows, finished.saved[id]) : null}
                                        onRetry={() => saveRound(finished)}
                                        onPlayAgain={playAgain}
                                        onDone={() => setFinished(null)}
                                    />
                                    : !active &&
                                        <div className="atc-stopwatch">
                                            <div className="atc-stopwatch-actions">
                                                <Button type="button" label={t('Start round')} icon="pi pi-play" className="atc-stopwatch-main" disabled={!players.length} onClick={() => startRound()} />
                                            </div>
                                            <div className="text-faint fs-8 text-center mt-2">
                                                {players.length ? t('Tap Hit or Miss for every dart; H and M work on a keyboard.') : t('Choose a player to start.')}
                                            </div>
                                        </div>
                                : <>
                                    <ATCStopwatch
                                        watch={watch}
                                        countdown={countdown}
                                        withCountdown={withCountdown}
                                        onWithCountdownChange={setWithCountdown}
                                        canStart={Boolean(player)}
                                        onStart={() => setArrival(null)}
                                        saving={saving}
                                        onSave={saveChallenge}
                                        best={player ? bestOf('Time', player.id) : null}
                                    />
                                    {timeResult && !inProgress && <div className="atc-result" role="status">{timeResult}</div>}
                                </>
                            }
                            </>}
                        </div>
                    </Panel>
                    </div>
                </div>
                <div className="col-12 col-xl-6">
                    <ATCScoreboard
                        entries={atcEntries}
                        noun={scoreboardView.scoring === 'Darts' ? t('rounds') : t('times')}
                        arrival={arrival}
                        view={scoreboardView}
                        onViewChange={setScoreboardView}
                        defaults={{ mode, scoring }}
                        myPlayerId={myPlayerId}
                        onArrived={onArrived}
                    />
                </div>
            </div>
            {celebration && <Celebration {...celebration} onClose={() => setCelebration(null)} />}
            <ClockMoment moment={clockMoment} onDone={endClockMoment} mode={active?.mode ?? mode} />
            <Toast ref={toast} position="bottom-right" />
        </div>
    );
};

export default ATC;
