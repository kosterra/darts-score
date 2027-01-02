import { locale, t } from '../../utils/i18n';

const number = (value, digits) => new Intl.NumberFormat(locale(), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value);

/**
 * How a figure of a year moved on the year before: an arrow up (green) or
 * down (red) with the difference, "as in 2025" when it stayed; nothing
 * without a year before or a figure. digits: as the figure is shown.
 */
const YearChange = ({ now, before, year, digits = 0 }) => {
    if (now == null || before == null || !year) return null;
    const difference = Number((now - before).toFixed(digits));
    if (difference === 0) return <span className="year-change d-block">{t('as in {{year}}', { year })}</span>;
    const up = difference > 0;
    return (
        <span className={`year-change d-block ${up ? 'is-up' : 'is-down'}`}>
            <i className={`pi ${up ? 'pi-arrow-up' : 'pi-arrow-down'}`} aria-hidden="true" />
            {t('{{value}} on {{year}}', { value: number(Math.abs(difference), digits), year })}
        </span>
    );
};

export default YearChange;
