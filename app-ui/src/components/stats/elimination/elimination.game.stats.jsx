import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { Panel } from 'primereact/panel';

import PlayerService from '../../../services/player.service';
import ClubEliminationService from '../../../services/elimination.service';
import { QuickEliminationService, quickPlayersOf } from '../../../services/quick.game.service';
import QuickGameInvite from '../../quick/quick.game.invite';
import EveningGameActions from '../../quick/evening.game.actions';
import { nightOfGame } from '../../../utils/club.night';
import { GameStatsSkeleton } from '../../elements/skeletons';
import GameBadges from '../../badges/game.badges';
import GameResultHeader from '../common/game.result.header';
import GameResultActions from '../common/game.result.actions';
import MatchMoments from '../common/match.moments';
import { whenPlayed } from '../common/game.text';
import RoundsLineChart from '../charts/rounds.line.chart';
import HitsHeatmapChart from '../charts/hits.heatmap.chart';
import { ScoreRangesChart } from '../charts/simple.bar.charts';
import { PLAYER_COLORS } from '../charts/chart.theme';
import {
    replayElimination, eliminationFigures, eliminationRace, eliminationScoreRanges, eliminationHits, eliminationMoments,
} from '../../../utils/elimination.game.summary';
import { MatchUpLink, ToTheBracket } from '../common/match.links';
import { eliminationRematch } from '../../../utils/elimination.rematch';
import { t } from '../../../utils/i18n';
import { ELIMINATION_LEVEL, judgeLevel } from '../../../rules/levels.play';
import { GAME_COLORS } from '../../../utils/palette';
import { teamsOf } from '../../../rules/x01';
import { legsOf, legsWonLabel } from '../../../utils/legs';

// the key figures of every player in the header; for knock-outs suffered less is better
const FIGURES = [
    { key: 'average', label: t('Average per visit') },
    { key: 'highestVisit', label: t('Highest visit') },
    { key: 'tonPlus', label: t('100+ visits') },
    { key: 'eliminationsMade', label: t('Knock-outs made') },
    { key: 'timesEliminated', label: t('Knocked out'), lowerIsBetter: true },
    { key: 'pointsLost', label: t('Points lost to knock-outs'), lowerIsBetter: true },
    { key: 'dartsThrown', label: t('Darts thrown'), neutral: true },
];


// the colour of the game type, as on the dashboard and the profile
const GAME_COLOR = GAME_COLORS.elimination;
/**
 * The statistics of one Elimination game: the result with each player's key
 * figures, the moments of the game, the race to the target with every
 * knock-out, how the visits scored and where the darts landed.
 */
// quick: a quick game of the start page or of a darts evening, the players only names and no badges
const EliminationGameStats = ({ quick = false }) => {
    const EliminationService = quick ? QuickEliminationService : ClubEliminationService;
    const { id } = useParams();
    const navigate = useNavigate();
    const [game, setGame] = useState(null);
    const [players, setPlayers] = useState(null);
    const [failed, setFailed] = useState(false);
    // set by the game page when this game was won a moment ago
    const [justFinished] = useState(Boolean(useLocation().state?.justFinished));

    useEffect(() => {
        // forget the marker, so reloading the page does not celebrate again
        if (justFinished) window.history.replaceState({ ...window.history.state, usr: null }, '');
    }, [justFinished]);

    useEffect(() => {
        const loadData = async () => {
            try {
                const gameData = await EliminationService.loadEliminationGameById(id);
                if (!gameData) return setFailed(true);
                const playerData = quick ? quickPlayersOf(gameData) : (await PlayerService.findPlayersByIds(gameData.players))
                    .filter(player => gameData.players.includes(player.id))
                    // doubles: the partners side by side
                    .sort((a, b) => (teamsOf(gameData)?.flat() ?? gameData.players).indexOf(a.id) - (teamsOf(gameData)?.flat() ?? gameData.players).indexOf(b.id));
                setGame(gameData);
                setPlayers(playerData);
            } catch (err) {
                console.error('Failed to load game data', err);
                setFailed(true);
            }
        };
        loadData();
        // the service follows "quick", which a page never changes
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    const replay = useMemo(() => game ? replayElimination(game) : null, [game]);
    const figures = useMemo(() => game && players && replay
        ? Object.fromEntries(players.map(player => [player.id, eliminationFigures(game, player.id, replay)]))
        : {}, [game, players, replay]);
    const race = useMemo(() => game && replay ? eliminationRace(game, replay) : [], [game, replay]);

    if (failed) return <div className="container-fluid p-4 text-subtle">{quick ? t('This quick game was not found on this device.') : t('This game could not be found in the selected club.')}</div>;
    if (!game || !players) return <GameStatsSkeleton players={game?.players?.length ?? 2} />;

    const indexOf = new Map(players.map((player, index) => [player.id, index]));
    const nameOf = (playerId) => players[indexOf.get(playerId)]?.nickname ?? '–';
    // the biggest knock-out names who was hit
    const moments = eliminationMoments(game, replay).map(moment => moment.victim
        ? { ...moment, detail: t('knocked out {{nameOf}} · {{detail}}', { nameOf: nameOf(moment.victim), detail: moment.detail }) }
        : moment);
    const target = Number(game.targetScore);

    const onRestartGame = async (switchPlayers = false, shuffle = false) => {
        const rematch = eliminationRematch(game, { switchPlayers, shuffle });
        const newGame = await EliminationService.createEliminationGame(quick ? { ...rematch, quickPlayers: game.quickPlayers, flyingDarts: 'off' } : rematch);
        navigate(quick ? `/quick/elimination/${newGame.id}` : `/elimination/${newGame.id}`);
    };

    // a game of a darts evening goes back to it; others offer a rematch
    // a tournament match: on to its bracket, no rematch
    const actions = game.tournament?.id ? <ToTheBracket tournamentId={game.tournament.id} /> : quick && game.evening
        ? <EveningGameActions eveningId={game.evening} />
        : !quick && game.hasWinner && nightOfGame(game.id)
            ? <EveningGameActions clubNight={nightOfGame(game.id)} />
            : <GameResultActions goOnTo={game.hasWinner ? null : quick ? `/quick/elimination/${game.id}` : `/elimination/${game.id}`} compare={!quick && players.length > 1 ? { players, type: 'elimination' } : null} playerCount={game.players.length} onRestart={onRestartGame} onNewGame={() => navigate(quick ? '/quick' : '/elimination', { replace: true })} />;

    const Who = ({ playerId }) => (
        <span className="d-inline-flex align-items-center text-nowrap">
            <span className="result-hero-dot" style={{ background: PLAYER_COLORS[indexOf.get(playerId)] }} aria-hidden="true" />
            {nameOf(playerId)}
        </span>
    );

    return (
        <div className="container-fluid p-4 border-0">
            <div className="game-stats-page">
                {!quick && <MatchUpLink game={game} to="/games" label={t('Games')} />}
                <GameResultHeader
                    celebrate={justFinished && game.hasWinner}
                    game={game}
                    players={players}
                    title={t('Elimination · first to {{target}}', { target: target })}
                    subtitle={`${teamsOf(game) ? `${t('Doubles')} · ` : ''}${game.gameInMode ?? 'Straight In'} / ${game.gameOutMode ?? 'Straight Out'}${legsOf(game) > 1 ? ` · ${t('Best of {{count}} legs', { count: legsOf(game) })}` : ''} · ${whenPlayed(game)}`}
                    // in a game of legs the legs won are the score
                    scoreOf={(player) => legsOf(game) > 1 ? game.playerModels[player.id]?.legsWon ?? 0 : figures[player.id]?.score ?? 0}
                    scoreDetailOf={(player) => legsOf(game) > 1 ? legsWonLabel(game.playerModels[player.id]?.legsWon ?? 0) : (figures[player.id]?.score ?? 0) >= target ? t('reached {{target}}', { target: target }) : t('{{value}} to go', { value: target - (figures[player.id]?.score ?? 0) })}
                    rows={FIGURES}
                    levelOf={(player) => judgeLevel(ELIMINATION_LEVEL, figures[player.id])}
                    figures={figures}
                    actions={actions}
                />

                {/* quick games earn no badges */}
                {quick && <QuickGameInvite />}
                {/* a quick game earns no badges, but its win is celebrated too */}
                <GameBadges
                    gameType="elimination"
                    gameId={game.id}
                    players={players}
                    winner={players.find(player => game.playerModels[player.id]?.hasWonGame)}
                    celebrate={justFinished && game.hasWinner}
                    withBadges={!quick}
                    className="mb-4"
                />

                <MatchMoments moments={moments} players={players} color={GAME_COLOR} />

                <div className="row g-4 mb-4">
                    <div className="col-12 col-xl-7">
                        <RoundsLineChart
                            title={t('Race to the target')}
                            description={t('Every player\'s score after each visit of the game. A drop to 0 is a knock-out: an opponent landed exactly on that score.')}
                            data={race}
                            players={players}
                            target={target}
                            unit="points"
                            step={t('Visit')}
                        />
                    </div>
                    <div className="col-12 col-xl-5">
                        <Panel header={t('Knock-outs')} className="h-100">
                            {replay.eliminations.length
                                ? (
                                    <div className="x01-legs-wrap">
                                        <table className="x01-legs">
                                            <thead>
                                                <tr>
                                                    <th scope="col">{t('Round')}</th>
                                                    <th scope="col">{t('By')}</th>
                                                    <th scope="col">{t('Knocked out')}</th>
                                                    <th scope="col" className="text-end">{t('Lost')}</th>
                                                </tr>
                                            </thead>
                                            <tbody className="is-static">
                                                {replay.eliminations.map(event => (
                                                    <tr key={`${event.visit}-${event.victim}`}>
                                                        <td className="fw-semibold">{event.turn}</td>
                                                        <td><Who playerId={event.by} /></td>
                                                        <td><Who playerId={event.victim} /></td>
                                                        <td className="text-end">{event.at}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )
                                : <p className="text-subtle m-0">{t('Nobody was knocked out in this game.')}</p>
                            }
                            <span className="d-block text-faint fs-8 mt-2">{t('Landing exactly on an opponent\'s score sends them back to 0; "Lost" is the score they had.')}</span>
                        </Panel>
                    </div>
                </div>

                <div className="row g-4">
                    <div className="col-12 col-xl-6">
                        <ScoreRangesChart data={eliminationScoreRanges(game.players, replay)} players={players} />
                    </div>
                    <div className="col-12 col-xl-6">
                        <HitsHeatmapChart hitsByPlayer={players.map(player => eliminationHits(player.id, replay))} players={players} gameName={t('this game')} />
                    </div>
                </div>
            </div>
        </div>
    );
};

export default EliminationGameStats;
