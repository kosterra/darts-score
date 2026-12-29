import { useState } from 'react';

import { GAME_SETTINGS } from '../../../rules/club.rules';
import { isFormat } from '../../../utils/setup.memory';
import { t } from '../../../utils/i18n';

/**
 * The settings part of a game's setup (SetupSettings), the same in X01,
 * Cricket and Elimination:
 * - the club's defaults as the first quick format, Club default, when the
 *   club has defaults of its own (an app format with the same settings is
 *   left out, not to have two the same);
 * - a line saying where the settings come from (Club default, Like your
 *   last game, Your own settings) and how the game is set up (summary);
 * - whether the settings are open: closed while that line says it all (a
 *   quick format, the defaults, the last game), then as the player opened or
 *   closed them; a setting changed in them keeps them open (keepOpen).
 * game: the key of the club's rules ('x01'); club: useClubGameRules(game);
 * settings: the game as set up now; remembered: what the setup came back
 * with (loadSetup); builtIn: the app's formats; playerCount: the sides.
 */
const useSetupSettings = ({ game, club, settings, remembered, builtIn = [], playerCount, summary }) => {
    const keys = (GAME_SETTINGS[game] ?? []).map(setting => setting.key);
    // what a format has to say for the whole game: the settings that are not house rules
    const mainKeys = (GAME_SETTINGS[game] ?? []).filter(setting => !setting.house).map(setting => setting.key);
    // how the last game came back, while it is unchanged
    const [rememberedSettings] = useState(() => (remembered ? settings : null));
    const [open, setOpen] = useState(null);

    const ownDefaults = Object.keys(club.rules.games[game]?.defaults ?? {}).length > 0;
    const start = club.start();
    const clubDefault = { id: 'club-default', name: t('Club default'), club: true, settings: Object.fromEntries(keys.map(key => [key, start[key]])) };
    const sameAsClubDefault = (format) => mainKeys.every(key => key in format.settings)
        && Object.entries(format.settings).every(([key, value]) => !keys.includes(key) || clubDefault.settings[key] === value);
    const formats = ownDefaults
        ? [clubDefault, ...club.quickFormats(builtIn).filter(format => format.club || !sameAsClubDefault(format))]
        : club.quickFormats(builtIn);

    const inAFormat = formats.some(format => isFormat(settings, format, playerCount));
    const asDefault = isFormat(settings, clubDefault, playerCount);
    const asLastGame = Boolean(rememberedSettings) && keys.every(key => settings[key] === rememberedSettings[key]);
    const source = asDefault ? (ownDefaults ? t('Club default') : t('Default'))
        : asLastGame ? t('Like your last game')
        : inAFormat ? null : t('Your own settings');
    const shown = open ?? !(inAFormat || asDefault || asLastGame);

    return {
        formats,
        line: source ? `${source}: ${summary}` : summary,
        open: shown,
        toggle: () => setOpen(!shown),
        keepOpen: () => setOpen(current => current ?? true),
    };
};

export default useSetupSettings;
