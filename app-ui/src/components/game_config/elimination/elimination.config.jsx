import { useState, useRef } from 'react';
import { useNavigate } from "react-router-dom";
import { Toast } from 'primereact/toast';
import { Panel } from 'primereact/panel';

import EliminationScoreConfig from '../config_components/elimination.score.config';
import EliminationInOutConfig from '../config_components/elimination.inout.config';
import PlayerPicker from '../config_components/player.picker';
import DoublesConfig from '../config_components/doubles.config';
import GameSetupStart from '../config_components/game.setup.start';
import FlyingDartsConfig from '../config_components/flying.darts.config';
import LegsConfig from '../config_components/legs.config';
import { legsSummary } from '../../../utils/legs';
import GameSetupMemory from '../config_components/game.setup.memory';
import { missingPlayers, playersSummary } from '../config_components/game.setup.summary';
import EliminationModels from '../../../models/elimination.models';
import EliminationService from '../../../services/elimination.service';
import { clearSetup, isFormat, loadSetup, saveSetup } from '../../../utils/setup.memory';
import ScoreConfigOptions from '../config_options/score.config.options';
import SetsLegsConfigOptions from '../config_options/sets.legs.config.options';
import QuickFormats from '../config_components/quick.formats';
import SetupSettings from '../config_components/setup.settings';
import useSetupSettings from '../config_components/use.setup.settings';
import useClubGameRules from '../club_rules/use.club.game.rules';
import { FriendlyGame, NotPlayedHere } from '../club_rules/club.rules.setup';
import { t } from '../../../utils/i18n';
import useLinkedPlayers from '../../../utils/use.linked.players';
import useGameRules from '../../games/common/game.rules';
import UpLink from '../../elements/up.link';

const EliminationConfig = () => {
    // the rules of the game, opened from the title of the setup
    const [rulesButton, rules] = useGameRules('elimination');
    // the page starts set up like the last game
    const club = useClubGameRules('elimination');
    const [remembered, setRemembered] = useState(() => loadSetup('elimination'));
    // players chosen by a link, e.g. from the player comparison
    const linkedPlayers = useLinkedPlayers();
    const [game, setGame] = useState(() => ({ ...EliminationModels.EliminationModel, ...club.start(remembered?.settings) }));
    const [players, setPlayers] = useState([]);
    const [friendlyChosen, setFriendlyChosen] = useState(Boolean(remembered?.friendly) && club.friendlyChoice);
    // doubles with four players: the teams follow the throwing order (see utils/doubles.js)
    const [doubles, setDoubles] = useState(Boolean(remembered?.doubles));
    const isDoubles = doubles && players.length === 4;
    // who play against each other: the two teams in doubles, otherwise the players
    const sides = isDoubles ? 2 : players.length;
    const clubFormat = club.formats.find(format => isFormat(game, format, sides)) ?? null;
    const friendly = club.friendlyChoice ? friendlyChosen : Boolean(clubFormat?.friendly);
    const applyFormat = (settings, format) => {
        setGame(current => club.withLocks({ ...current, ...settings }));
        if (format?.club && club.friendlyChoice) setFriendlyChosen(format.friendly);
    };
    const [starting, setStarting] = useState(false);
    // as X01 says it: Straight In goes without saying
    const settingsPart = useSetupSettings({ game: 'elimination', club, settings: game, remembered, playerCount: sides, summary: [game.targetScore, game.gameInMode === 'Straight In' ? game.gameOutMode : `${game.gameInMode} / ${game.gameOutMode}`, legsSummary(game.numberOfLegs), isDoubles ? t('Doubles') : null, friendly ? t('Friendly') : null].filter(Boolean).join(' · ') });
    const formats = settingsPart.formats;
    const toast = useRef(null);
    const navigate = useNavigate();

    // a setting changed in the open settings keeps them open
    const changeSetting = (name, value) => {
        settingsPart.keepOpen();
        handleConfigChange(name, value);
    };
    const handleConfigChange = (name, value) => {
        const next = ['gameInMode', 'gameOutMode', 'flyingDarts'].includes(name) ? value : Number(value);
        setGame(prev => club.withLocks({ ...prev, [name]: next }));
    };

    // doubles chosen before the players: four are needed
    const missing = (doubles && players.length !== 4 ? t('Doubles need four players') : null) || missingPlayers(players);

    const startFresh = () => {
        clearSetup('elimination');
        setRemembered(null);
        setGame({ ...EliminationModels.EliminationModel, ...club.start() });
        setDoubles(false);
        setPlayers([]);
        setFriendlyChosen(false);
    };
    const summary = [`${game.targetScore} · ${game.gameInMode} / ${game.gameOutMode}`, legsSummary(game.numberOfLegs), isDoubles ? t('Doubles') : null, friendly ? t('Friendly') : null, playersSummary(players)].filter(Boolean).join(' · ');

    const handleSubmit = async () => {
        if (missing) return;
        setStarting(true);
        saveSetup('elimination', { settings: { targetScore: game.targetScore, gameInMode: game.gameInMode, gameOutMode: game.gameOutMode, numberOfLegs: game.numberOfLegs, flyingDarts: game.flyingDarts }, players, friendly, doubles: isDoubles });
        const playerIds = players.map(p => p.id);
        const playerModels = {};
        playerIds.forEach(pid => {
            playerModels[pid] = { ...EliminationModels.EliminationPlayerModel };
        });

        try {
            const created = await EliminationService.createEliminationGame({
                ...club.withLocks(game),
                ...(friendly ? { friendly: true } : {}),
                // in doubles the teams follow the throwing order: a1, b1, a2, b2
                ...(isDoubles ? { doubles: true } : {}),
                ...(clubFormat ? { format: clubFormat.id } : {}),
                isSoloGame: false,
                numberOfPlayers: playerIds.length,
                players: playerIds,
                currentPlayerTurn: playerIds[0],
                startingPlayer: playerIds[0],
                playerModels
            });
            navigate('/elimination/' + created.id);
        } catch (err) {
            toast.current.show({
                severity: 'error',
                summary: t('Start game'),
                detail: t('Failed to create the game. ') + err.message,
                life: 4000
            });
            setStarting(false);
        }
    };

    return (
        <>
            {/* the way back: to the page it was opened from, else its parent */}
            <div className="page-narrow"><UpLink to="/" label={t('Dashboard')} /></div>
            <Panel header={t('Elimination')} className="page-narrow" icons={rulesButton}>
                {rules}
                {!club.enabled ? <NotPlayedHere title={t('Elimination')} /> :
                <div className="container">
                    {remembered && <GameSetupMemory onReset={startFresh} />}
                    <p className="game-setup-section-title">{t('Players')}</p>
                    <PlayerPicker selected={players} onChange={setPlayers} minPlayers={doubles ? 4 : undefined} initialIds={linkedPlayers ?? remembered?.playerIds} key={linkedPlayers ? `linked-${linkedPlayers.join()}` : remembered ? 'remembered' : 'fresh'} />

                    <DoublesConfig players={players} doubles={doubles} onChange={setDoubles} onOrder={setPlayers} hint={t('Partners share one score: landing on the other team\'s score sends both back to zero. Each keeps their own darts and figures. The teams follow the throwing order: the first and third against the second and fourth.')} />

                    {/* without quick formats the settings are the section of the game */}
                    {formats.length > 0 && <p className="game-setup-section-title mt-4">{t('Game')}</p>}
                    {formats.length > 0 && <QuickFormats game="elimination" formats={formats} settings={game} playerCount={sides} onApply={applyFormat} />}
                    <SetupSettings line={settingsPart.line} open={settingsPart.open} onToggle={settingsPart.toggle}>
                    <EliminationScoreConfig
                        scoreOption={game.targetScore}
                        onScoreChange={changeSetting}
                        options={club.options('targetScore', ScoreConfigOptions.gameScoreOptions.values)}
                        locked={club.locked('targetScore')}
                    />
                    <EliminationInOutConfig
                        gameInOption={game.gameInMode}
                        gameOutOption={game.gameOutMode}
                        onInOutChange={changeSetting}
                        inOptions={club.options('gameInMode', SetsLegsConfigOptions.legInOptions.values)}
                        outOptions={club.options('gameOutMode', SetsLegsConfigOptions.legOutOptions.values)}
                        inLocked={club.locked('gameInMode')}
                        outLocked={club.locked('gameOutMode')}
                    />
                    <LegsConfig club={club} value={game.numberOfLegs} onChange={(value) => changeSetting('numberOfLegs', value)} />
                    <FlyingDartsConfig value={game.flyingDarts} onChange={(value) => changeSetting('flyingDarts', value)} />
                    <FriendlyGame club={club} value={friendly} onChange={(value) => { settingsPart.keepOpen(); setFriendlyChosen(value); }} />
                    </SetupSettings>
                    <GameSetupStart summary={summary} missing={missing} loading={starting} onStart={handleSubmit} />
                </div>}
            </Panel>
            <Toast ref={toast} position="bottom-right" />
        </>
    );
};

export default EliminationConfig;
