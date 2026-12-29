import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

import { namePage, pageNameOf } from './navigation.trail';
import { t } from './i18n';

// the pages one comes back to, by their address, with the name their up link uses
const NAMES = {
    '/': () => t('Dashboard'),
    '/club': () => t('My club'),
    '/calendar': () => t('Calendar'),
    '/players': () => t('Players'),
    '/stats/players': () => t('Compare'),
    '/games': () => t('Games'),
    '/trainings': () => t('Trainings'),
    '/badges': () => t('Badges'),
    '/tournaments': () => t('Tournaments'),
    '/leagues': () => t('Leagues'),
    '/training': () => t('Training'),
    '/training/more': () => t('All trainings'),
    '/play': () => t('More games'),
    '/year': () => t('Year in darts'),
    '/my-clubs': () => t('My clubs'),
    '/fair-play': () => t('Fair play'),
    '/notifications': () => t('Notifications'),
    '/admin/dashboard': () => t('Administration'),
};
// detail pages before they have named themselves (still loading when left)
const PATTERNS = [
    [/^\/tournaments\/[^/]+$/, () => t('Tournament')],
    [/^\/leagues\/[^/]+$/, () => t('League')],
];

/**
 * The name of an entry of the history, for the up link of the next page: the
 * name the page gave itself, else the name of its address; null for a page
 * one does not go back to (a running game, a setup, an editor).
 */
export const nameOfEntry = ({ key, path }) => {
    const pathname = path.split('?')[0];
    const named = pageNameOf(key);
    if (named) return named;
    if (NAMES[pathname]) return NAMES[pathname]();
    return PATTERNS.find(([pattern]) => pattern.test(pathname))?.[1]() ?? null;
};

/**
 * Names the page for the up links of the pages opened from it: "Anna", "Summer
 * league". Pages with a title in the tab are named by it (usePageTitle).
 */
export const usePageName = (name) => {
    const { key } = useLocation();
    useEffect(() => {
        if (name) namePage(key, name);
    }, [key, name]);
};
