/**
 * Which page came before each entry of the browser history, by the key of
 * the entry, and the name each page gave itself: the up link of a page goes
 * back to the page it was opened from and is named after it ("‹ Anna",
 * "‹ Dashboard"), so that page comes back as it was (filters, scroll). After
 * a reload nothing is known, and the up link opens the page's parent.
 */
const previousOf = new Map();
const nameOf = new Map();
let current = null;

// noted while the page renders (before its up link does), once per entry; a no-op when called again
export const noteLocation = (location, navigationType) => {
    if (current?.key === location.key) return;
    if (navigationType !== 'POP' && !previousOf.has(location.key)) {
        // a replaced entry keeps the page before the one it replaces
        previousOf.set(location.key, navigationType === 'REPLACE'
            ? previousOf.get(current?.key) ?? null
            : current ? { key: current.key, path: `${current.pathname}${current.search}` } : null);
    }
    current = location;
};

// the entry before this one: { key, path } or null
export const previousOfKey = (key) => previousOf.get(key) ?? null;
export const previousPathOf = (key) => previousOf.get(key)?.path ?? null;

// the name a page gave itself (usePageName), by the key of its entry
export const namePage = (key, name) => {
    if (name) nameOf.set(key, name);
    else nameOf.delete(key);
};
export const pageNameOf = (key) => nameOf.get(key) ?? null;
