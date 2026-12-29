import { useId } from 'react';

import { t } from '../../../utils/i18n';

/**
 * The settings of a game below the quick formats, as a section whose title
 * folds it (as the sections of the navigation): closed, one faint line says
 * where the settings come from and how the game is set up; open, the
 * settings follow under the title.
 */
const SetupSettings = ({ line, open, onToggle, children }) => {
    const contentId = useId();
    return (
        <section className={`setup-settings ${open ? 'is-open' : ''}`}>
            <h2 className="m-0">
                <button type="button" className="game-setup-section-title setup-settings-toggle" onClick={onToggle} aria-expanded={open} aria-controls={contentId}>
                    <span>{t('Settings')}</span>
                    <i className={`pi ${open ? 'pi-chevron-up' : 'pi-chevron-down'} setup-settings-chevron`} aria-hidden="true" />
                </button>
            </h2>
            <p className="setup-settings-line text-faint fs-8">{line}</p>
            {/* kept while closed: a part such as the handicap goes on working (its suggestion follows the players) */}
            <div id={contentId} hidden={!open}>{children}</div>
        </section>
    );
};

export default SetupSettings;
