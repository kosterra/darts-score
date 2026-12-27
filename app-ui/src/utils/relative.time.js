import { currentLanguage } from './i18n';

const UNITS = [['day', 24 * 60 * 60], ['hour', 60 * 60], ['minute', 60]];

/**
 * How long ago (or how far ahead) a moment is, in words of the language:
 * "vor 3 Minuten", "in 2 hours", "now".
 */
export const relativeTime = (value, now = Date.now(), language = currentLanguage()) => {
    const seconds = Math.round((new Date(value).getTime() - now) / 1000);
    const format = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
    for (const [unit, size] of UNITS) {
        if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
    }
    return format.format(0, 'minute');
};

// local midnight of a moment: days are counted by the calendar, not by 24 hours
const dayOf = (value) => {
    const date = new Date(value);
    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

/**
 * How many calendar days ago a moment was, in words of the language and with a capital, for a big
 * figure: "Today", "Yesterday", "3 days ago", then weeks, months and years ("Vor 2 Wochen").
 */
export const relativeDay = (value, now = Date.now(), language = currentLanguage()) => {
    const days = Math.max(0, Math.round((dayOf(now) - dayOf(value)) / (24 * 60 * 60 * 1000)));
    const format = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
    const words = days < 14 ? format.format(-days, 'day')
        : days < 60 ? format.format(-Math.floor(days / 7), 'week')
            : days < 365 ? format.format(-Math.floor(days / 30), 'month')
                : format.format(-Math.floor(days / 365), 'year');
    return words.charAt(0).toLocaleUpperCase(language) + words.slice(1);
};
