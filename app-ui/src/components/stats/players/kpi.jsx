import { useState } from 'react';
import { Button } from 'primereact/button';

import FigureValue from '../../elements/figure.value';
import { t } from '../../../utils/i18n';
import useMediaQuery from '../../../utils/use.media.query';
// Building blocks for a player's key figures: a ring for rates, a big
// number for averages and small chips for counts. "color" is the colour of
// the game type, so X01, Cricket and Elimination are told apart at a glance.

const RADIUS = 42;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * A rate as a ring that fills up, with the percentage in the middle.
 */
export const KpiRing = ({ label, part, whole, color, detail }) => {
    const ratio = whole ? Math.min(1, part / whole) : 0;
    return (
        <div className="kpi-ring" style={{ '--kpi-color': color }}>
            <svg viewBox="0 0 100 100" role="img" aria-label={`${label}: ${whole ? Math.round(ratio * 100) : 0} %`}>
                <circle className="kpi-ring-track" cx="50" cy="50" r={RADIUS} />
                <circle
                    className="kpi-ring-value"
                    cx="50"
                    cy="50"
                    r={RADIUS}
                    style={{ '--kpi-dash': CIRCUMFERENCE, '--kpi-offset': CIRCUMFERENCE * (1 - ratio) }}
                />
                <text x="50" y="50" className="kpi-ring-text">{whole ? `${Math.round(ratio * 100)}%` : '–'}</text>
            </svg>
            <span className="kpi-label">{label}</span>
            {detail && <span className="kpi-detail">{detail}</span>}
        </div>
    );
};

const heroSize = (value) => {
    const text = String(value ?? '');
    if (/\p{L}{3,}/u.test(text)) return 'is-word';
    return text.length > 6 ? 'is-long' : '';
};

/**
 * One headline number, like an average.
 */
export const KpiHero = ({ label, value, detail, color }) => (
    <div className="kpi-hero" style={{ '--kpi-color': color }}>
        {/* a long figure ("132 / 145") a size smaller on a phone, so it stays on one line;
            words ("Yesterday", "3 days ago") smaller still, and they may wrap */}
        <span className={`kpi-hero-value ${heroSize(value)}`}>{value == null ? '–' : <FigureValue value={value} />}</span>
        <span className="kpi-label">{label}</span>
        {detail && <span className="kpi-detail">{detail}</span>}
    </div>
);

/**
 * A small figure with an icon, and optionally a line under it ("detail"),
 * e.g. who it was and when.
 */
export const KpiChip = ({ icon: Icon, label, value, color, detail }) => (
    <div className="kpi-chip" style={{ '--kpi-color': color }}>
        <span className="kpi-chip-icon" aria-hidden="true"><Icon /></span>
        <span className="d-flex flex-column min-w-0">
            <span className="kpi-chip-value">{value == null ? '–' : <FigureValue value={value} />}</span>
            <span className="kpi-chip-label">{label}</span>
            {detail && <span className="kpi-chip-detail">{detail}</span>}
        </span>
    </div>
);

// the chips shown before "All figures" on a phone or tablet: a row or two; on a desktop all of them
const FIRST_CHIPS = 6;

/**
 * Small figures as chips, only those with a value (a value of null, 0 or ''
 * is left out, as "–" or "0" says nothing yet), the first ones at once and
 * the others behind "All figures (n)" (on a desktop all at once). chips: [{ icon, label, value, color,
 * detail?, empty? }] in the order of importance; "empty" marks one without a
 * value when its value is a formatted text ("0 darts").
 */
export const KpiChips = ({ chips, first = FIRST_CHIPS, className = '' }) => {
    const [open, setAll] = useState(false);
    const desktop = useMediaQuery('(min-width: 992px)');
    const all = open || desktop;
    const shown = chips.filter(chip => !chip.empty && chip.value != null && chip.value !== 0 && chip.value !== '0' && chip.value !== '');
    if (!shown.length) return null;
    return (
        <>
            <div className={`kpi-chips ${className}`}>
                {(all ? shown : shown.slice(0, first)).map(chip => <KpiChip key={chip.label} icon={chip.icon} label={chip.label} value={chip.value} color={chip.color} detail={chip.detail} />)}
            </div>
            {shown.length > first && !desktop &&
                <div className="d-flex justify-content-center mt-3">
                    <Button
                        type="button"
                        size="small"
                        text
                        icon={all ? 'pi pi-chevron-up' : 'pi pi-chevron-down'}
                        label={all ? t('Fewer figures') : t('All figures ({{count}})', { count: shown.length })}
                        aria-expanded={all}
                        onClick={() => setAll(!open)}
                    />
                </div>}
        </>
    );
};
