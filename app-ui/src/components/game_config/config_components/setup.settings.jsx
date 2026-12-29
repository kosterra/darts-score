import { t } from '../../../utils/i18n';

/**
 * The settings of a game below the quick formats, closed to one line that says
 * how the game is set up (as the house rules): a setup on a phone is not a
 * long page of choices most players never change. Open, the settings follow.
 */
const SetupSettings = ({ line, open, onToggle, children }) => (
    <>
        <div className="setting-box setup-settings">
            <button type="button" className="house-rules-toggle" onClick={onToggle} aria-expanded={open}>
                <span className="d-flex flex-column align-items-start min-w-0">
                    <span className="text-default fw-semibold fs-7">{t('Settings')}</span>
                    <span className="text-faint fs-8 text-start">{open ? t('Starting score, checkout, sets and legs, house rules and the dart animation') : line}</span>
                </span>
                <i className={`pi ${open ? 'pi-chevron-up' : 'pi-chevron-down'}`} aria-hidden="true" />
            </button>
        </div>
        {open && children}
    </>
);

export default SetupSettings;
