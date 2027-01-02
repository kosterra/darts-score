import { locale, t } from './i18n';

const number = (value, digits) => new Intl.NumberFormat(locale(), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value);

/**
 * The change as words for a picture: { text: "↑ 34 on 2025", up } or null.
 */
export const yearChangeText = (now, before, year, digits = 0) => {
    if (now == null || before == null || !year) return null;
    const difference = Number((now - before).toFixed(digits));
    if (difference === 0) return { text: t('as in {{year}}', { year }), up: null };
    return { text: `${difference > 0 ? '↑' : '↓'} ${t('{{value}} on {{year}}', { value: number(Math.abs(difference), digits), year })}`, up: difference > 0 };
};
