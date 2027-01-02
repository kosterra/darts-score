import { pathInLanguage } from './language.path';

// the pages of logging in: never the page to come back to after logging in again
const AUTH_PAGES = ['/login', '/register', '/forgot-password', '/reset-password'];

/**
 * The page open when the session ended, to come back to after logging in
 * again: as the router knows it (without the language of the address,
 * /de/games → /games), null on a page of logging in (coming back to the
 * login would leave the page empty).
 */
export const returnPathOf = ({ pathname, search = '', hash = '' }) => {
    const page = pathInLanguage(pathname, null);
    return AUTH_PAGES.includes(page.replace(/\/+$/, '') || '/') ? null : `${page}${search}${hash}`;
};
