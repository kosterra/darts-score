import { useState, useRef } from 'react';
import { useNavigate } from "react-router-dom";
import { Toast } from 'primereact/toast';
import { Panel } from 'primereact/panel';
import { SelectButton } from 'primereact/selectbutton';

import PlayerPicker from '../config_components/player.picker';
import DoublesConfig from '../config_components/doubles.config';
import GameSetupStart from '../config_components/game.setup.start';
import FlyingDartsConfig from '../config_components/flying.darts.config';
import LegsConfig from '../config_components/legs.config';
import { legsSummary } from '../../../utils/legs';
import GameSetupMemory from '../config_components/game.setup.memory';
import { missingPlayers, playersSummary } from '../config_components/game.setup.summary';
import CricketModels from '../../../models/cricket.models';
import CricketService from '../../../services/cricket.service';
import { CRICKET_VARIANTS, DEFAULT_VARIANT } from '../../../utils/cricket.variants';
import { clearSetup, isFormat, loadSetup, saveSetup } from '../../../utils/setup.memory';
import useClubGameRules from '../club_rules/use.club.game.rules';
import QuickFormats from '../config_components/quick.formats';
import SetupSettings from '../config_components/setup.settings';
import useSetupSettings from '../config_components/use.setup.settings';
import { houseRuleLines } from '../../../utils/club.rules.labels';
import { FriendlyGame, HouseRules, NotPlayedHere, SettingTitle } from '../club_rules/club.rules.setup';
import { t } from '../../../utils/i18n';
import useLinkedPlayers from '../../../utils/use.linked.players';
import useGameRules from '../../games/common/game.rules';
import UpLink from '../../elements/up.link';

const CricketConfig = () => {
    // the rules of the game, opened from the title of the setup
    const [rulesButton, rules] = useGameRules('cricket');
    // the page starts set up like the last game
    const club = useClubGameRules('cricket');
    const [players, setPlayers] = useState([]);
    const [remembered, setRemembered] = useState(() => loadSetup('cricket'));
    // players chosen by a link, e.g. from the player comparison
    const linkedPlayers = useLinkedPlayers();
    // the variant and the house rules, within the club's rules
    const [settings, setSettings] = useState(() => club.start(remembered?.settings));
    const { variant } = settings;
    const change = (key, value) => setSettings(current => club.withLocks({ ...current, [key]: value }));
    const [flyingDarts, setFlyingDarts] = useState(remembered?.settings?.flyingDarts ?? 'players');
    const [friendlyChosen, setFriendlyChosen] = useState(Boolean(remembered?.friendly) && club.friendlyChoice);
    // doubles with four players: the teams follow the throwing order (see utils/doubles.js)
    const [doubles, setDoubles] = useState(Boolean(remembered?.doubles));
    const isDoubles = doubles && players.length === 4;
    // who play against each other: the two teams in doubles, otherwise the players
    const sides = isDoubles ? 2 : players.length;
    const clubFormat = club.formats.find(format => isFormat(settings, format, sides)) ?? null;
    const friendly = club.friendlyChoice ? friendlyChosen : Boolean(clubFormat?.friendly);
    const applyFormat = (formatSettings, format) => {
        setSettings(current => club.withLocks({ ...current, ...formatSettings }));
        if (format?.club && club.friendlyChoice) setFriendlyChosen(format.friendly);
    };
    const [starting, setStarting] = useState(false);
    // the variant and the house rules that differ from the usual ones
    const variantLabel = CRICKET_VARIANTS.find(option => option.value === variant)?.label ?? variant;
    const settingsPart = useSetupSettings({ game: 'cricket', club, settings, remembered, playerCount: sides, summary: [variantLabel, legsSummary(settings.numberOfLegs), isDoubles ? t('Doubles') : null, ...houseRuleLines('cricket', settings), friendly ? t('Friendly') : null].filter(Boolean).join(' · ') });
    const formats = settingsPart.formats;
    // a setting changed in the open settings keeps them open
    const changeSetting = (key, value) => {
        settingsPart.keepOpen();
        change(key, value);
    };

    const toast = useRef(null);
    const navigate = useNavigate();

    // doubles chosen before the players: four are needed
    const missing = (doubles && players.length !== 4 ? t('Doubles need four players') : null) || missingPlayers(players);

    const startFresh = () => {
        clearSetup('cricket');
        setRemembered(null);
        setSettings(club.start());
        setFlyingDarts('players');
        setFriendlyChosen(false);
        setDoubles(false);
        setPlayers([]);
    };

    const handleSubmit = async () => {
        if (missing) return;
        setStarting(true);
        saveSetup('cricket', { settings: { ...settings, flyingDarts }, players, friendly, doubles: isDoubles });
        const game = CricketModels.CricketGameModel;
        const playerIds = players.map(player => player.id);
        try {
            const newGame = await CricketService.createCricketGame({
                ...game,
                ...club.withLocks(settings),
                flyingDarts,
                ...(friendly ? { friendly: true } : {}),
                // in doubles the teams follow the throwing order: a1, b1, a2, b2
                ...(isDoubles ? { doubles: true } : {}),
                ...(clubFormat ? { format: clubFormat.id } : {}),
                isSoloGame: false,
                numberOfPlayers: playerIds.length,
                players: playerIds,
                currentPlayerTurn: playerIds[0],
                playerModels: Object.fromEntries(playerIds.map(playerId => [playerId, { ...CricketModels.CricketPlayerModel, score: Number(game.startingScore) }])),
            });
            navigate('/cricket/' + newGame.id);
        } catch (error) {
            toast.current.show({ severity: 'error', summary: t('Start game'), detail: t('Failed to create the game. ') + error.message, life: 4000 });
            setStarting(false);
        }
    };

    return (
        <>
            {/* the way back: to the page it was opened from, else its parent */}
            <div className="page-narrow"><UpLink to="/" label={t('Dashboard')} /></div>
            <Panel header={t('Cricket')} className="page-narrow" icons={rulesButton}>
                {rules}
                {!club.enabled ? <NotPlayedHere title={t('Cricket')} /> :
                <div className="container">
                    {remembered && <GameSetupMemory onReset={startFresh} />}
                    <p className="game-setup-section-title">{t('Players')}</p>
                    <PlayerPicker selected={players} onChange={setPlayers} minPlayers={doubles ? 4 : undefined} initialIds={linkedPlayers ?? remembered?.playerIds} key={linkedPlayers ? `linked-${linkedPlayers.join()}` : remembered ? 'remembered' : 'fresh'} />

                    <DoublesConfig players={players} doubles={doubles} onChange={setDoubles} onOrder={setPlayers} hint={t('Partners share their marks and score; each keeps their own darts and figures. The teams follow the throwing order: the first and third against the second and fourth.')} />

                    {/* without quick formats the settings are the section of the game */}
                    {formats.length > 0 && <p className="game-setup-section-title mt-4">{t('Game')}</p>}
                    {formats.length > 0 && <QuickFormats game="cricket" formats={formats} settings={settings} playerCount={sides} onApply={applyFormat} />}
                    <SetupSettings line={settingsPart.line} open={settingsPart.open} onToggle={settingsPart.toggle}>
                    <div>
                        <SettingTitle locked={club.locked('variant')}>{t('Variant')}</SettingTitle>
                        <div className="row mx-0 mt-0 setting-body">
                            <div className="col d-flex flex-column align-items-center gap-2">
                                <SelectButton
                                    value={variant}
                                    onChange={(e) => e.value && changeSetting('variant', e.value)}
                                    optionLabel="label"
                                    options={club.locked('variant') ? CRICKET_VARIANTS.filter(option => option.value === variant) : club.options('variant', CRICKET_VARIANTS)}
                                    disabled={club.locked('variant')}
                                    className="p-selectbutton-pills flex-wrap"
                                />
                                <span className="text-faint fs-8 text-center">{CRICKET_VARIANTS.find(option => option.value === variant)?.description}</span>
                            </div>
                        </div>
                    </div>
                    <LegsConfig club={club} value={settings.numberOfLegs} onChange={(value) => changeSetting('numberOfLegs', value)} />
                    <HouseRules game="cricket" club={club} settings={settings} onChange={changeSetting} />
                    <FlyingDartsConfig value={flyingDarts} onChange={(value) => { settingsPart.keepOpen(); setFlyingDarts(value); }} />
                    <FriendlyGame club={club} value={friendly} onChange={(value) => { settingsPart.keepOpen(); setFriendlyChosen(value); }} />
                    </SetupSettings>
                    <GameSetupStart summary={[t('Cricket{{value}} · {{playersSummary}}', { value: variant === DEFAULT_VARIANT ? '' : ` ${CRICKET_VARIANTS.find(option => option.value === variant)?.label ?? variant}`, playersSummary: playersSummary(players) }), legsSummary(settings.numberOfLegs), isDoubles ? t('Doubles') : null, friendly ? t('Friendly') : null].filter(Boolean).join(' · ')} missing={missing} loading={starting} onStart={handleSubmit} />
                </div>}
            </Panel>
            <Toast ref={toast} position="bottom-right" />
        </>
    );
};

export default CricketConfig;
