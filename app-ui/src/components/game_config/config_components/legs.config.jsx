import { SelectButton } from 'primereact/selectbutton';
import { SettingTitle } from '../club_rules/club.rules.setup';
import { LEG_COUNTS } from '../../../rules/engine';
import { legsLabel } from '../../../utils/legs';
import { t } from '../../../utils/i18n';

/**
 * How many legs a game of Cricket, Elimination or Around the Clock is played
 * over (Best of), within the club's rules: the choices it offers, locked when
 * the club locked it.
 */
const LegsConfig = ({ club, value, onChange, className = '' }) => {
    const locked = club.locked('numberOfLegs');
    const current = Number(value) || 1;
    const all = LEG_COUNTS.map(count => ({ label: legsLabel(count), value: count }));
    return (
        <div className={className}>
            <SettingTitle locked={locked}>{t('Legs')}</SettingTitle>
            <div className="row mx-0 mt-0 setting-body">
                <div className="col d-flex flex-column align-items-center gap-2">
                    <SelectButton
                        value={current}
                        onChange={(event) => event.value && onChange(event.value)}
                        optionLabel="label"
                        options={locked ? all.filter(option => option.value === current) : club.options('numberOfLegs', all)}
                        disabled={locked}
                        className="p-selectbutton-pills flex-wrap justify-content-center"
                        aria-label={t('Legs')}
                    />
                    <span className="text-faint fs-8 text-center">{current > 1 ? t('Whoever wins {{count}} legs wins the game; every leg starts afresh, the next player first.', { count: Math.floor(current / 2) + 1 }) : t('One game, as it always was.')}</span>
                </div>
            </div>
        </div>
    );
};

export default LegsConfig;
