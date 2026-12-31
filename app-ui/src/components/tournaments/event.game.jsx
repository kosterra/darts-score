import { Dropdown } from 'primereact/dropdown';
import { SelectButton } from 'primereact/selectbutton';

import { ELIMINATION_TARGETS } from '../../rules/tournaments';
import { CRICKET_VARIANTS } from '../../utils/cricket.variants';
import ATCConfigOptions from '../training/atc.config.options';
import SetsLegsConfigOptions from '../game_config/config_options/sets.legs.config.options';
import { LEG_COUNTS } from '../../rules/engine';
import { legsLabel } from '../../utils/legs';
import { t } from '../../utils/i18n';
import { EVENT_GAME_WORDS } from './tournament.words';

/**
 * The game every match of a tournament or league is played in: X01, Cricket,
 * Elimination or Around the Clock, as pills.
 */
export const EventGameChoice = ({ value, onChange, disabled = false }) => (
    <SelectButton
        value={value}
        options={Object.entries(EVENT_GAME_WORDS).map(([game, words]) => ({ value: game, label: words.label }))}
        onChange={(event) => event.value && onChange(event.value)}
        className="p-selectbutton-pills pills-inline flex-wrap"
        disabled={disabled}
        aria-label={t('Game')}
    />
);

const IN_MODES = SetsLegsConfigOptions.legInOptions.values.map(option => option.value);
const OUT_MODES = SetsLegsConfigOptions.legOutOptions.values.map(option => option.value);

/**
 * How many legs every match is played over: one, or Best of 3, 5, …
 */
const EventLegs = ({ rules, set, disabled }) => {
    const current = Number(rules.numberOfLegs) || 1;
    return (
        <div className="d-flex flex-column gap-1 mt-2">
            <span className="text-subtle fs-8">{t('Legs')}</span>
            <SelectButton value={current} options={LEG_COUNTS.map(count => ({ value: count, label: legsLabel(count) }))} optionLabel="label" onChange={(event) => event.value && set({ numberOfLegs: event.value })} className="p-selectbutton-pills pills-inline flex-wrap" disabled={disabled} aria-label={t('Legs')} />
            <span className="text-faint fs-8">{current > 1 ? t('Whoever wins {{count}} legs wins the match.', { count: Math.floor(current / 2) + 1 }) : t('Every match is one game.')}</span>
        </div>
    );
};

/**
 * The settings every match of Cricket, Elimination or Around the Clock is
 * played with: the variant, the target and how it starts and ends, or which
 * ring counts; and the legs.
 */
export const EventGameRules = ({ game, rules, onChange, disabled = false }) => {
    const set = (changes) => onChange({ ...rules, ...changes });
    if (!['cricket', 'clock', 'elimination'].includes(game)) return null;
    return (
        <>
            <EventGameSettings game={game} rules={rules} set={set} disabled={disabled} />
            <EventLegs rules={rules} set={set} disabled={disabled} />
        </>
    );
};

const EventGameSettings = ({ game, rules, set, disabled }) => {
    if (game === 'cricket') {
        return (
            <>
                <SelectButton value={rules.variant} options={CRICKET_VARIANTS} optionLabel="label" onChange={(event) => event.value && set({ variant: event.value })} className="p-selectbutton-pills pills-inline flex-wrap" disabled={disabled} aria-label={t('Variant')} />
                <span className="text-faint fs-8">{CRICKET_VARIANTS.find(option => option.value === rules.variant)?.description}</span>
            </>
        );
    }
    if (game === 'clock') {
        const modes = ATCConfigOptions.modeOptions.values;
        return (
            <>
                <SelectButton value={rules.mode} options={modes.map(option => ({ value: option.value, label: t(option.value) }))} onChange={(event) => event.value && set({ mode: event.value })} className="p-selectbutton-pills pills-inline flex-wrap" disabled={disabled} aria-label={t('Mode')} />
                <span className="text-faint fs-8">{modes.find(option => option.value === rules.mode)?.description}</span>
            </>
        );
    }
    if (game === 'elimination') {
        return (
            <div className="tournament-rules">
                <label className="d-flex flex-column gap-1">
                    <span className="text-subtle fs-8">{t('Target score')}</span>
                    <Dropdown value={Number(rules.targetScore)} options={ELIMINATION_TARGETS} onChange={(event) => set({ targetScore: event.value })} disabled={disabled} aria-label={t('Target score')} />
                </label>
                <label className="d-flex flex-column gap-1">
                    <span className="text-subtle fs-8">{t('In')}</span>
                    <Dropdown value={rules.gameInMode} options={IN_MODES.map(mode => ({ label: t(mode), value: mode }))} onChange={(event) => set({ gameInMode: event.value })} disabled={disabled} aria-label={t('In')} />
                </label>
                <label className="d-flex flex-column gap-1">
                    <span className="text-subtle fs-8">{t('Out')}</span>
                    <Dropdown value={rules.gameOutMode} options={OUT_MODES.map(mode => ({ label: t(mode), value: mode }))} onChange={(event) => set({ gameOutMode: event.value })} disabled={disabled} aria-label={t('Out')} />
                </label>
            </div>
        );
    }
    return null;
};
