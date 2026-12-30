import dayjs from 'dayjs';

import { t } from '../../../utils/i18n';

// the heading of a day in a timeline: Today, Yesterday or its date
export const dayLabel = (date) => {
    const day = dayjs(date).startOf('day');
    const today = dayjs().startOf('day');
    if (day.isSame(today)) return t('Today');
    if (day.isSame(today.subtract(1, 'day'))) return t('Yesterday');
    return day.format('dddd, DD.MM.YYYY');
};
